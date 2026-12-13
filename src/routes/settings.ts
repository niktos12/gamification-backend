import { Router } from 'express';
import { db } from '../db/client.js';
import { settings } from '../db/schema.js';
import { asyncHandler, badRequest } from '../lib/helpers.js';
import { adminRequired, authRequired } from '../lib/auth.js';

const router = Router();

async function readSettings(): Promise<Record<string, string>> {
  const rows = await db.select().from(settings);
  const result: Record<string, string> = {};
  for (const row of rows) result[row.key] = row.value;
  return result;
}

/* GET /api/settings — публичные настройки сайта (без авторизации) */
router.get('/', asyncHandler(async (_req, res) => {
  return ({ settings: await readSettings() });
}));

/* PUT /api/settings — обновление настроек (только админ) */
router.put('/', authRequired, adminRequired, asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const incoming = body.settings;
  if (typeof incoming !== 'object' || incoming === null || Array.isArray(incoming)) {
    badRequest('Ожидается объект настроек');
  }

  const entries = Object.entries(incoming as Record<string, unknown>);
  for (const [rawKey, rawValue] of entries) {
    const key = rawKey.slice(0, 100);
    const value = typeof rawValue === 'string' ? rawValue : String(rawValue);
    await db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } });
  }

  return ({ settings: await readSettings() });
}));

export default router;
