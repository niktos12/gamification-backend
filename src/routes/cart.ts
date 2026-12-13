import { Router } from 'express';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { cartItems, products } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, requireInt } from '../lib/helpers.js';
import { authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

async function loadCart(userId: number) {
  const rows = await db
    .select({
      id: cartItems.id,
      quantity: cartItems.quantity,
      productId: products.id,
      title: products.title,
      description: products.description,
      price: products.price,
      imageUrl: products.imageUrl,
      category: products.category,
      stock: products.stock,
    })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .where(eq(cartItems.userId, userId))
    .orderBy(asc(cartItems.id));

  const items = rows.map((row) => ({
    id: row.id,
    quantity: row.quantity,
    product: {
      id: row.productId,
      title: row.title,
      description: row.description,
      price: row.price,
      imageUrl: row.imageUrl,
      category: row.category,
      stock: row.stock,
    },
  }));

  const total = rows.reduce((sum, row) => sum + row.price * row.quantity, 0);
  return { items, total };
}

/* GET /api/cart — текущая корзина пользователя */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  return (await loadCart(meId));
}));

/* POST /api/cart — добавить товар в корзину (или увеличить количество) */
router.post('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const body = req.body as Record<string, unknown>;
  const productId = requireInt(body, 'productId', 'ID товара');

  const [product] = await db.select({ stock: products.stock }).from(products).where(eq(products.id, productId)).limit(1);
  if (!product) notFound('Товар не найден');

  let quantity = 1;
  const rawQty = body.quantity;
  if (rawQty !== undefined && rawQty !== null && rawQty !== '') {
    const num = typeof rawQty === 'string' ? Number(rawQty) : rawQty;
    if (typeof num !== 'number' || !Number.isInteger(num) || num < 1 || num > 99) {
      badRequest('Количество должно быть целым числом от 1 до 99');
    }
    quantity = num;
  }

  const [existing] = await db
    .select({ id: cartItems.id, quantity: cartItems.quantity })
    .from(cartItems)
    .where(and(eq(cartItems.userId, meId), eq(cartItems.productId, productId)))
    .limit(1);

  const totalQuantity = (existing?.quantity ?? 0) + quantity;
  if (totalQuantity > product.stock) badRequest('Недостаточно товара на складе');
  if (totalQuantity > 99) badRequest('В корзине может быть до 99 единиц одного товара');

  if (existing) {
    await db
      .update(cartItems)
      .set({ quantity: sql`${cartItems.quantity} + ${quantity}` })
      .where(eq(cartItems.id, existing.id));
  } else {
    await db.insert(cartItems).values({ userId: meId, productId, quantity });
  }

  return (await loadCart(meId));
}));

/* PUT /api/cart/:itemId — изменить количество позиции */
router.put('/:itemId', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const itemId = parseId(req.params.itemId);
  const body = req.body as Record<string, unknown>;

  const rawQty = body.quantity;
  const quantity = typeof rawQty === 'string' ? Number(rawQty) : rawQty;
  if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    badRequest('Количество должно быть целым числом от 1 до 99');
  }

  const [item] = await db
    .select({ stock: products.stock })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .where(and(eq(cartItems.id, itemId), eq(cartItems.userId, meId)))
    .limit(1);
  if (!item) notFound('Позиция корзины не найдена');
  if (quantity > item.stock) badRequest('Недостаточно товара на складе');

  await db.update(cartItems).set({ quantity }).where(eq(cartItems.id, itemId));

  return (await loadCart(meId));
}));

/* DELETE /api/cart/:itemId — удалить позицию из корзины */
router.delete('/:itemId', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const itemId = parseId(req.params.itemId);

  const [item] = await db
    .select({ id: cartItems.id })
    .from(cartItems)
    .where(and(eq(cartItems.id, itemId), eq(cartItems.userId, meId)))
    .limit(1);
  if (!item) notFound('Позиция корзины не найдена');

  await db.delete(cartItems).where(eq(cartItems.id, itemId));

  return (await loadCart(meId));
}));

export default router;
