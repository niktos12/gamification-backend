import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { frontendCors } from '../src/lib/cors';

test('CORS permits both exact origins and checkout preflights, not lookalike domains', async () => {
  const app = express();
  app.use(frontendCors('https://a.example/, https://b.example', true));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const preflight = (origin: string) => fetch(`http://127.0.0.1:${addr.port}/api/orders/checkout`, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type,idempotency-key' },
    });
    for (const origin of ['https://a.example', 'https://b.example']) {
      const { headers, status } = await preflight(origin);
      assert.equal(status, 204);
      assert.equal(headers.get('access-control-allow-origin'), origin);
      assert.match(headers.get('access-control-allow-headers')!, /idempotency-key/i);
    }
    for (const origin of ['https://a.example.org', 'http://localhost:3000', 'null']) {
      assert.equal((await preflight(origin)).headers.get('access-control-allow-origin'), null);
    }
  } finally {
    server.close();
  }
});
