import { Router } from 'express';
import { and, count, desc, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { badges, tasks, transactions, userBadges, users } from '../db/schema';
import { asyncHandler, badRequest, notFound, publicUser } from '../lib/helpers';
import { authRequired } from '../lib/auth';

const router = Router();

router.use(authRequired);

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

async function badgesForUser(userId: number) {
  return db
    .select({
      id: badges.id,
      code: badges.code,
      title: badges.title,
      description: badges.description,
      icon: badges.icon,
      color: badges.color,
      awardedAt: userBadges.awardedAt,
    })
    .from(userBadges)
    .innerJoin(badges, eq(userBadges.badgeId, badges.id))
    .where(eq(userBadges.userId, userId))
    .orderBy(desc(userBadges.awardedAt));
}

/* GET /api/users — список активных сотрудников (по убыванию баланса) */
router.get('/', asyncHandler(async (_req, res) => {
  const rows = await db.select().from(users).where(eq(users.isActive, true)).orderBy(desc(users.balance));
  res.json({ users: rows.map((u) => publicUser(u)) });
}));

/* GET /api/users/:id — профиль пользователя с бейджами, активностью и статистикой */
router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!user) notFound('Пользователь не найден');

  const [badgeRows, activity, tasksAgg] = await Promise.all([
    badgesForUser(id),
    db
      .select({
        id: transactions.id,
        amount: transactions.amount,
        type: transactions.type,
        description: transactions.description,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .where(eq(transactions.userId, id))
      .orderBy(desc(transactions.createdAt))
      .limit(12),
    db
      .select({ value: count() })
      .from(tasks)
      .where(and(eq(tasks.claimedById, id), eq(tasks.status, 'completed'))),
  ]);

  res.json({
    user: publicUser(user),
    badges: badgeRows,
    activity,
    stats: {
      tasksCompleted: Number(tasksAgg[0]?.value ?? 0),
      totalEarned: user.totalEarned,
    },
  });
}));

/* GET /api/users/:id/badges — бейджи пользователя */
router.get('/:id/badges', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
  if (!user) notFound('Пользователь не найден');
  res.json({ badges: await badgesForUser(id) });
}));

export default router;
