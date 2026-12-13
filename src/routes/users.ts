import { Router } from 'express';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { badges, tasks, transactions, userBadges, users } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, publicUser } from '../lib/helpers.js';
import { authRequired, type AuthedRequest } from '../lib/auth.js';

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
  return ({ users: rows.map((u) => publicUser(u)) });
}));

// Widget counts only. Avoid loading all employee records, bids and votes in the room.
router.get('/me/room', asyncHandler(async (req) => {
  const id = (req as AuthedRequest).userId!;
  const today = new Date().toISOString().slice(0, 10);
  const result = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM users WHERE is_active) AS employees,
      (SELECT count(*)::int FROM tasks WHERE status = 'open'
        AND (scope = 'public' OR assigned_to_id = ${id})) AS tasks,
      (SELECT count(*)::int FROM surveys s WHERE is_active AND NOT EXISTS
        (SELECT 1 FROM survey_votes v WHERE v.survey_id = s.id AND v.user_id = ${id})) AS surveys,
      (SELECT count(*)::int FROM auctions WHERE status = 'active'
        AND (ends_at = '' OR ends_at >= ${today})) AS auctions,
      (SELECT place FROM (
        SELECT id, row_number() OVER (ORDER BY total_earned DESC, id)::int AS place
        FROM users WHERE is_active
      ) ranked WHERE id = ${id}) AS rank
  `);
  return result.rows[0];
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

  return ({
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
  return ({ badges: await badgesForUser(id) });
}));

export default router;
