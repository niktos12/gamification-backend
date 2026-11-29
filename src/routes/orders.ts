import { Router } from 'express';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { cartItems, orderItems, orders, products, settings, users } from '../db/schema';
import { asyncHandler, badRequest, notFound, optionalStr } from '../lib/helpers';
import { changeBalance } from '../lib/money';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth';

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

  res.json({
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

  const cartRows = await loadCart(meId);
  if (cartRows.length === 0) badRequest('Корзина пуста');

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
    await db
      .update(products)
      .set({ stock: sql`greatest(${products.stock} - ${row.quantity}, 0)` })
      .where(eq(products.id, row.productId));
  }

  await db.delete(cartItems).where(eq(cartItems.userId, meId));

  await changeBalance(meId, -total, 'purchase', `Заказ #${order.id}`);

  // Кэшбек за заказ
  const settingRows = await db.select().from(settings);
  const cashbackRaw = Number(settingRows.find((s) => s.key === 'cashbackPercent')?.value ?? '10');
  const percent = Number.isFinite(cashbackRaw) && cashbackRaw > 0 ? cashbackRaw : 10;
  const cashbackAmount = Math.floor((total * percent) / 100);
  if (cashbackAmount > 0) {
    await changeBalance(meId, cashbackAmount, 'cashback', `Кэшбек ${percent}% за заказ #${order.id}`);
  }

  const [meAfter] = await db.select().from(users).where(eq(users.id, meId)).limit(1);

  res.json({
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
  });
}));

/* GET /api/orders/:id — свой заказ (или любой заказ для админа) */
router.get('/:id', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const role = (req as AuthedRequest).userRole;
  const id = parseId(req.params.id);

  const [order] = await db.select().from(orders).where(eq(orders.id, id)).limit(1);
  if (!order || (order.userId !== meId && role !== 'admin')) notFound('Заказ не найден');

  const itemRows = await db.select().from(orderItems).where(eq(orderItems.orderId, id));

  res.json({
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

  res.json({ order: updated });
}));

export default router;
