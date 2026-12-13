import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';

const directory = await mkdtemp(join(tmpdir(), 'dotify-test-'));
process.env.DATABASE_URL = '';
process.env.LOCAL_PG_DIR = directory;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-only-secret-not-for-production';
const { db } = await import('../src/db/client');
const { initDb } = await import('../src/db/init');
const { changeBalance } = await import('../src/lib/money');
const { hashPassword, verifyPassword, signToken, verifyToken } = await import('../src/lib/auth');
await initDb();
after(async () => {
  if ('close' in db.$client) await db.$client.close();
  await rm(directory, { recursive: true, force: true });
});

test('password verification and token validation', async () => {
  const hash = await hashPassword('test-password');
  assert.equal(await verifyPassword('test-password', hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
  assert.deepEqual(verifyToken(signToken({ userId: 1, role: 'employee' })), { userId: 1, role: 'employee' });
  assert.equal(verifyToken(signToken({ userId: -1, role: 'admin' })), null);
  assert.equal(verifyToken('invalid'), null);
});

test('competing debits never overspend and rejected debits leave no ledger entry', async () => {
  await db.execute(sql`INSERT INTO users (id,email,password_hash,first_name,balance) VALUES (100,'wallet@test.local','unused','Test',100)`);
  const results = await Promise.allSettled([
    changeBalance(100, -80, 'purchase', 'first'),
    changeBalance(100, -80, 'purchase', 'second'),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const balance = await db.execute(sql`SELECT balance FROM users WHERE id=100`);
  assert.equal(balance.rows[0].balance, 20);
  const ledger = await db.execute(sql`SELECT count(*)::int AS count FROM transactions WHERE user_id=100`);
  assert.equal(ledger.rows[0].count, 1);
  await assert.rejects(changeBalance(100, 0.5, 'admin', 'fractional'));
  await assert.rejects(changeBalance(999, 10, 'admin', 'missing'));
});

test('ledger failure rolls back the balance change', async () => {
  await db.execute(sql`INSERT INTO users (id,email,password_hash,first_name,balance) VALUES (101,'rollback@test.local','unused','Test',100)`);
  await db.execute(sql`ALTER TABLE transactions ADD CONSTRAINT test_reject CHECK (description <> 'reject')`);
  await assert.rejects(changeBalance(101, 50, 'admin', 'reject'));
  const result = await db.execute(sql`SELECT balance,total_earned FROM users WHERE id=101`);
  assert.equal(result.rows[0].balance, 100);
  assert.equal(result.rows[0].total_earned, 0);
  const credited = await changeBalance(101, 50, 'admin', 'allowed');
  assert.equal(credited.balance, 150);
  assert.equal(credited.totalEarned, 50);
});

test('checkout commits once, rolls back a failed ledger write, and respects deactivation', async () => {
  const { default: express } = await import('express');
  const { default: orders } = await import('../src/routes/orders');
  const { errorMiddleware } = await import('../src/lib/helpers');
  const app = express();
  app.use(express.json(), orders, errorMiddleware);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID(), Authorization: 'Bearer ' + signToken({ userId: 102, role: 'employee' }) };
    const checkout = () => fetch(`http://127.0.0.1:${addr.port}/checkout`, { method: 'POST', headers, body: '{}' });
    await db.execute(sql`INSERT INTO users (id,email,password_hash,first_name,balance) VALUES (102,'checkout@test.local','unused','Test',100)`);
    await db.execute(sql`INSERT INTO products (id,title,price,stock) VALUES (100,'Кружка',80,1)`);
    await db.execute(sql`INSERT INTO cart_items (user_id, product_id, quantity) VALUES (102,100,1)`);
    await db.execute(sql`ALTER TABLE transactions ADD CONSTRAINT test_cashback CHECK (user_id <> 102 OR type <> 'cashback')`);
    assert.equal((await checkout()).status, 500);
    const snapshot = () => db.execute(sql`SELECT (SELECT count(*)::int FROM orders WHERE user_id=102) AS orders, (SELECT balance FROM users WHERE id=102) AS balance, (SELECT stock FROM products WHERE id=100) AS stock, (SELECT count(*)::int FROM cart_items WHERE user_id=102) AS cart`);
    assert.deepEqual((await snapshot()).rows[0], { orders: 0, balance: 100, stock: 1, cart: 1 });
    await db.execute(sql`ALTER TABLE transactions DROP CONSTRAINT test_cashback`);
    const [a,b] = await Promise.all([checkout(), checkout()]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    assert.deepEqual(await a.json(), await b.json());
    assert.deepEqual((await snapshot()).rows[0], { orders: 1, balance: 28, stock: 0, cart: 0 });
    await db.execute(sql`UPDATE users SET is_active=false WHERE id=102`);
    assert.equal((await checkout()).status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

test('two acknowledgements of one challenge step award it once', async () => {
  const { default: express } = await import('express');
  const { default: challenges } = await import('../src/routes/challenges');
  const { errorMiddleware } = await import('../src/lib/helpers');
  const app = express();
  app.use(express.json(), challenges, errorMiddleware);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    await db.execute(sql`INSERT INTO users (id,email,password_hash,first_name) VALUES (103,'step@test.local','unused','Test')`);
    await db.execute(sql`INSERT INTO challenges (id,title) VALUES (101,'Team')`);
    await db.execute(sql`INSERT INTO challenge_tasks (id,challenge_id,title,reward) VALUES (105,101,'First',10),(106,101,'Second',10)`);
    await db.execute(sql`INSERT INTO challenge_participations (user_id,challenge_id) VALUES (103,101)`);
    const url = `http://127.0.0.1:${addr.port}/101/tasks/105/complete`;
    const claim = () => fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + signToken({ userId: 103, role: 'employee' }) } });
    const results = await Promise.all([claim(), claim()]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
    const result = await db.execute(sql`SELECT balance, (SELECT progress FROM challenge_participations WHERE user_id=103) AS progress FROM users WHERE id=103`);
    assert.deepEqual(result.rows[0], { balance: 10, progress: 1 });
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});

test('room rank, avatar unlock and wheel result match persisted user data', async () => {
  const { default: express } = await import('express');
  const { default: auth } = await import('../src/routes/auth');
  const { default: users } = await import('../src/routes/users');
  const { default: wheel } = await import('../src/routes/wheel');
  const { errorMiddleware } = await import('../src/lib/helpers');
  const app = express();
  app.use(express.json());
  app.use('/auth', auth);
  app.use('/users', users);
  app.use('/wheel', wheel);
  app.use(errorMiddleware);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    await db.execute(sql`INSERT INTO users (id,email,password_hash,first_name,total_earned)
      VALUES (104,'matrix@test.local','unused','Test',100000)`);
    const request = (path: string, method = 'GET', body?: object) => fetch(
      `http://127.0.0.1:${addr.port}${path}`, {
        method, body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signToken({ userId: 104, role: 'employee' }) },
      });
    const room = await (await request('/users/me/room')).json();
    assert.equal(room.rank, 1);
    const style = (avatarStyle: string) => request('/auth/me', 'PUT', { avatarStyle });
    assert.equal((await style('0:5')).status, 400);
    assert.equal((await style('1:0')).status, 400);
    await db.execute(sql`INSERT INTO user_badges (user_id,badge_id) VALUES (104,1)`);
    assert.equal((await style('1:3')).status, 200);
    assert.equal((await style('2:0')).status, 400);
    await db.execute(sql`INSERT INTO wheel_prizes (id,label,amount,weight)
      VALUES (110,'Same',0,0), (111,'Same',125,1)`);
    const spin = await (await request('/wheel/spin', 'POST')).json();
    assert.equal(spin.prize.id, 111);
    assert.equal((await request('/wheel/spin', 'POST')).status, 400);
    const info = await (await request('/wheel')).json();
    assert.equal(info.canSpin, false);
    assert.equal(info.lastSpin.prizeId, spin.prize.id);
    const { user } = await (await request('/auth/me')).json();
    assert.equal(user.balance, 125);
    assert.equal(user.avatarStyle, '1:3');
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});
