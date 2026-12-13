import { Router } from 'express';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { products } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, optionalStr, requireInt, requireString } from '../lib/helpers.js';
import { adminRequired, authRequired } from '../lib/auth.js';

const router = Router();

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

function toInt(value: unknown): number | null {
  const num = typeof value === 'string' ? Number(value) : value;
  return typeof num === 'number' && Number.isInteger(num) ? num : null;
}

// Public storefront exposes only display fields for in-stock rewards.
router.get('/showcase', asyncHandler(async () => {
  const rows = await db.select({ id: products.id, title: products.title, price: products.price, imageUrl: products.imageUrl })
    .from(products).where(sql`${products.stock} > 0`).orderBy(asc(products.id)).limit(3);
  return { products: rows };
}));

/* GET /api/products — каталог с фильтрами ?category=&search= */
router.get('/', authRequired, asyncHandler(async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const conditions: SQL[] = [];
  if (category) conditions.push(eq(products.category, category));
  if (search) {
    const pattern = `%${search.toLowerCase()}%`;
    conditions.push(
      sql`(lower(${products.title}) like ${pattern} or lower(${products.description}) like ${pattern})`,
    );
  }

  const rows = conditions.length
    ? await db.select().from(products).where(and(...conditions)).orderBy(asc(products.id))
    : await db.select().from(products).orderBy(asc(products.id));

  const categoryRows = await db.selectDistinct({ category: products.category }).from(products);
  const categories = categoryRows
    .map((r) => r.category)
    .filter((c) => c.length > 0)
    .sort((a, b) => a.localeCompare(b));

  return ({ products: rows, categories });
}));

/* GET /api/products/:id — карточка товара */
router.get('/:id', authRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!product) notFound('Товар не найден');
  return ({ product });
}));

/* POST /api/products — создание товара (только админ) */
router.post('/', authRequired, adminRequired, asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const title = requireString(body, 'title', 'Название', 200);
  const price = requireInt(body, 'price', 'Цена');
  if (price < 0) badRequest('Цена не может быть отрицательной');

  const stock = toInt(body.stock);

  const [product] = await db
    .insert(products)
    .values({
      title,
      description: optionalStr(body, 'description'),
      price,
      category: optionalStr(body, 'category') || 'Прочее',
      stock: stock !== null && stock >= 0 ? stock : 10,
      imageUrl: optionalStr(body, 'imageUrl'),
    })
    .returning();

  return ({ product });
}));

/* PUT /api/products/:id — обновление товара (только админ) */
router.put('/:id', authRequired, adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [existing] = await db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
  if (!existing) notFound('Товар не найден');

  const patch: Partial<{
    title: string;
    description: string;
    price: number;
    category: string;
    stock: number;
    imageUrl: string;
  }> = {};

  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 200);
  if (typeof body.description === 'string') patch.description = body.description.trim();
  const price = toInt(body.price);
  if (price !== null && price >= 0) patch.price = price;
  if (typeof body.category === 'string' && body.category.trim()) {
    patch.category = body.category.trim().slice(0, 60);
  }
  const stock = toInt(body.stock);
  if (stock !== null && stock >= 0) patch.stock = stock;
  if (typeof body.imageUrl === 'string') patch.imageUrl = body.imageUrl.trim();

  if (Object.keys(patch).length > 0) {
    await db.update(products).set(patch).where(eq(products.id, id));
  }

  const [updated] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  return ({ product: updated });
}));

/* DELETE /api/products/:id — удаление товара (только админ) */
router.delete('/:id', authRequired, adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [existing] = await db.select({ id: products.id }).from(products).where(eq(products.id, id)).limit(1);
  if (!existing) notFound('Товар не найден');

  await db.delete(products).where(eq(products.id, id));
  return ({ ok: true });
}));

export default router;
