import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { transactions } from '../db/schema.js';
import { asyncHandler } from '../lib/helpers.js';
import { authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

/* GET /api/transactions/my — последние 50 операций текущего пользователя */
router.get('/my', authRequired, asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const rows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.userId, meId))
    .orderBy(desc(transactions.createdAt))
    .limit(50);
  return ({ transactions: rows });
}));

export default router;
