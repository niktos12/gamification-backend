import { Router } from 'express';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users, wheelPrizes, wheelSpins } from '../db/schema.js';
import { asyncHandler, badRequest } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function hasSpinToday(userId: number): Promise<boolean> {
  const rows = await db
    .select({ id: wheelSpins.id })
    .from(wheelSpins)
    .where(and(eq(wheelSpins.userId, userId), gte(wheelSpins.createdAt, startOfToday())))
    .limit(1);
  return rows.length > 0;
}

/* GET /api/wheel — призы, возможность крутить и история вращений */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  const [prizes, history, spunToday] = await Promise.all([
    db.select().from(wheelPrizes).orderBy(asc(wheelPrizes.sortOrder)),
    db
      .select()
      .from(wheelSpins)
      .where(eq(wheelSpins.userId, meId))
      .orderBy(desc(wheelSpins.createdAt))
      .limit(10),
    hasSpinToday(meId),
  ]);

  return ({
    prizes,
    canSpin: !spunToday,
    lastSpin: history[0] ?? null,
    history,
  });
}));

/* POST /api/wheel/spin — вращение колеса фортуны (раз в день) */
router.post('/spin', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  if (await hasSpinToday(meId)) badRequest('Крутить колесо можно раз в день');

  const prizes = await db.select().from(wheelPrizes).orderBy(asc(wheelPrizes.sortOrder));
  if (prizes.length === 0) badRequest('Призы для колеса ещё не настроены');

  const totalWeight = prizes.reduce((sum, prize) => sum + prize.weight, 0);
  if (totalWeight <= 0) badRequest('Призы для колеса ещё не настроены');

  // Взвешенный случайный выбор приза
  let roll = Math.random() * totalWeight;
  let picked = prizes[prizes.length - 1];
  for (const prize of prizes) {
    roll -= prize.weight;
    if (roll < 0) {
      picked = prize;
      break;
    }
  }

  await db.insert(wheelSpins).values({
    userId: meId,
    prizeId: picked.id,
    prizeLabel: picked.label,
    amount: picked.amount,
  });

  let balance: number;
  if (picked.amount > 0) {
    const updated = await changeBalance(meId, picked.amount, 'wheel', `Колесо фортуны: ${picked.label}`);
    balance = updated.balance;
  } else {
    const [me] = await db.select({ balance: users.balance }).from(users).where(eq(users.id, meId)).limit(1);
    balance = me?.balance ?? 0;
  }

  return ({ prize: { id: picked.id, label: picked.label, amount: picked.amount, color: picked.color }, balance });
}));

export default router;
