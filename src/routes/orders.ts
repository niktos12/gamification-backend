import { Router } from 'express';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { cartItems, orderItems, orders, products, settings, users } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, optionalStr } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

const ORDER_STATUSES = ['new', 'processing', 'completed', 'cancelled'];

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

async function loadCart(userId: number) {
  return db
    .select({
      id: cartItems.id,
      quantity: cartItems.quantity,
      productId: products.id,
      title: products.title,
      price: products.price,
      stock: products.stock,
    })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.id));
}

/* GET /api/orders — заказы текущего пользователя */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const orderRows = await db.select().from(orders).where(eq(orders.userId, meId)).orderBy(desc(orders.createdAt));
  const itemRows =
    orderRows.length > 0
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderRows.map((o) => o.id)))
      : [];

  return ({
    orders: orderRows.map((o) => ({
      id: o.id,
      total: o.total,
      comment: o.comment,
      status: o.status,
      createdAt: o.createdAt,
      items: itemRows
        .filter((it) => it.orderId === o.id)
        .map((it) => ({ title: it.title, price: it.price, quantity: it.quantity })),
    })),
  });
}));

/* POST /api/orders/checkout — оформить заказ из корзины с кэшбеком */
router.post('/checkout', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const body = req.body as Record<string, unknown>;
  const comment = optionalStr(body, 'comment');

  const key = req.get('Idempotency-Key');
  if (key) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key)) badRequest('Некорректный ключ заказа');
    const previous = await db.execute(sql`SELECT receipt FROM checkout_receipts WHERE user_id = ${meId} AND request_key = ${key}`);
    if (previous.rows[0]) return previous.rows[0].receipt;
  }
  const cartRows = await loadCart(meId);
  if (cartRows.length === 0) badRequest('Корзина пуста');
  if (cartRows.some(row => row.quantity <= 0 || row.price < 0 || row.quantity > row.stock)) badRequest('Недостаточно товара на складе. Обновите корзину.');

  const total = cartRows.reduce((sum, row) => sum + row.price * row.quantity, 0);

  const [me] = await db.select().from(users).where(eq(users.id, meId)).limit(1);
  if (!me) notFound('Пользователь не найден');
  if (me.balance < total) badRequest('Недостаточно коинов на балансе');

  const [order] = await db
    .insert(orders)
    .values({ userId: meId, total, comment, status: 'new' })
    .returning();

  await db.insert(orderItems).values(
    cartRows.map((row) => ({
      orderId: order.id,
      productId: row.productId,
      title: row.title,
      price: row.price,
      quantity: row.quantity,
    })),
  );

  for (const row of cartRows) {
    const reserved = await db
      .update(products)
      .set({ stock: sql`${products.stock} - ${row.quantity}` })
      .where(and(eq(products.id, row.productId), gte(products.stock, row.quantity)))
      .returning();
    if (!reserved.length) badRequest('Недостаточно товара на складе');
  }

  await db.delete(cartItems).where(eq(cartItems.userId, meId));

  await changeBalance(meId, -total, 'purchase', `Заказ #${order.id}`);

  // Кэшбек за заказ
  const settingRows = await db.select().from(settings);
  const cashbackRaw = Number(settingRows.find((s) => s.key === 'cashbackPercent')?.value ?? '10');
  const percent = Number.isFinite(cashbackRaw) ? Math.min(100, Math.max(0, cashbackRaw)) : 10;
  const cashbackAmount = Math.floor((total * percent) / 100);
  if (cashbackAmount > 0) {
    await changeBalance(meId, cashbackAmount, 'cashback', `Кэшбек ${percent}% за заказ #${order.id}`);
  }

  const [meAfter] = await db.select().from(users).where(eq(users.id, meId)).limit(1);

  const receipt = {
    order: {
      id: order.id,
      total: order.total,
      status: order.status,
      comment: order.comment,
      createdAt: order.createdAt,
      items: cartRows.map((row) => ({ title: row.title, price: row.price, quantity: row.quantity })),
    },
    balance: meAfter?.balance ?? 0,
    cashback: cashbackAmount,
  };
  if (key) await db.execute(sql`INSERT INTO checkout_receipts (user_id, request_key, receipt) VALUES (${meId}, ${key}, ${JSON.stringify(receipt)}::jsonb)`);
  return receipt;
}));

/* GET /api/orders/:id — свой заказ (или любой заказ для админа) */
router.get('/:id', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const role = (req as AuthedRequest).userRole;
  const id = parseId(req.params.id);

  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order || (order.userId !== meId && role !== 'admin')) notFound('Заказ не найден');

  const itemRows = await db.select().from(orderItems).where(eq(orderItems.orderId, id));

  return ({
    order: {
      ...order,
      items: itemRows.map((it) => ({ title: it.title, price: it.price, quantity: it.quantity })),
    },
  });
}));

/* PUT /api/orders/:id/status — смена статуса заказа (только админ) */
router.put('/:id/status', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;
  const status = typeof body.status === 'string' ? body.status : '';
  if (!ORDER_STATUSES.includes(status)) badRequest('Недопустимый статус заказа');

  const [updated] = await db.update(orders).set({ status }).where(eq(orders.id, id)).returning();
  if (!updated) notFound('Заказ не найден');

  return ({ order: updated });
}));

export default router;
