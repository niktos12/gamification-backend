import { sql, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users, transactions } from '../db/schema';

export type BalanceChangeType =
  | 'task_reward'
  | 'wheel'
  | 'challenge'
  | 'quest'
  | 'survey'
  | 'purchase'
  | 'cashback'
  | 'auction'
  | 'admin';

/**
 * Adjusts a user balance and records a transaction entry.
 * Positive amount increases balance (and totalEarned), negative decreases it.
 * Returns the updated user record.
 */
export async function changeBalance(
  userId: number,
  amount: number,
  type: BalanceChangeType,
  description: string
) {
  const patch: Record<string, unknown> = {
    balance: sql`${users.balance} + ${amount}`,
  };
  if (amount > 0) {
    patch.totalEarned = sql`${users.totalEarned} + ${amount}`;
  }

  const [updated] = await db
    .update(users)
    .set(patch)
    .where(eq(users.id, userId))
    .returning();

  if (!updated) throw Object.assign(new Error('Пользователь не найден'), { status: 404 });
  if (updated.balance < 0) {
    // roll back to keep balance non-negative
    await db
      .update(users)
      .set({ balance: sql`${users.balance} - ${amount}` })
      .where(eq(users.id, userId));
    throw Object.assign(new Error('Недостаточно коинов на балансе'), { status: 400 });
  }

  await db.insert(transactions).values({
    userId,
    amount,
    type,
    description,
  });

  return updated;
}
