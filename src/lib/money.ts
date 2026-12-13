import { sql } from 'drizzle-orm';
import { db } from '../db/client.js';

export type BalanceChangeType =
  | 'task_reward' | 'wheel' | 'challenge' | 'quest' | 'survey'
  | 'purchase' | 'cashback' | 'auction' | 'admin';

/** Atomic debit/credit and ledger write, supported by Neon HTTP and PGlite. */
export async function changeBalance(userId: number, amount: number, type: BalanceChangeType, description: string) {
  if (!Number.isSafeInteger(amount) || Math.abs(amount) > 2147483647) {
    throw Object.assign(new Error('Сумма должна быть целым числом в допустимом диапазоне'), { status: 400 });
  }
  const result = await db.execute(sql`
    WITH updated AS (
      UPDATE users
      SET balance = balance + ${amount},
          total_earned = total_earned + ${Math.max(amount, 0)}
      WHERE id = ${userId} AND balance + ${amount} >= 0
      RETURNING id, balance, total_earned
    ), recorded AS (
      INSERT INTO transactions (user_id, amount, type, description)
      SELECT id, ${amount}, ${type}, ${description} FROM updated
      RETURNING user_id
    )
    SELECT updated.id, updated.balance, updated.total_earned AS "totalEarned"
    FROM updated JOIN recorded ON recorded.user_id = updated.id
  `);
  const updated = result.rows[0] as { id: number; balance: number; totalEarned: number } | undefined;
  if (!updated) {
    const existing = await db.execute(sql`SELECT id FROM users WHERE id = ${userId}`);
    throw Object.assign(new Error(existing.rows.length ? 'Недостаточно коинов на балансе' : 'Пользователь не найден'), { status: existing.rows.length ? 400 : 404 });
  }
  return updated;
}
