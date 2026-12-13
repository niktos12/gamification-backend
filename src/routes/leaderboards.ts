import { Router } from 'express';
import { and, count, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pomodoroSessions, tasks, users } from '../db/schema.js';
import { asyncHandler, notFound } from '../lib/helpers.js';
import { authRequired } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

interface BoardDef {
  slug: string;
  title: string;
  description: string;
  metric: 'total_earned' | 'balance' | 'tasks_completed' | 'pomodoro_minutes';
}

const BOARDS: BoardDef[] = [
  {
    slug: 'bonuses',
    title: 'ТОП по бонусам',
    description: 'Кто заработал больше всего коинов за всё время',
    metric: 'total_earned',
  },
  {
    slug: 'balance',
    title: 'Богатейшие сотрудники',
    description: 'Текущий баланс внутреннего кошелька',
    metric: 'balance',
  },
  {
    slug: 'tasks',
    title: 'Мастера задач',
    description: 'Количество выполненных задач с биржи',
    metric: 'tasks_completed',
  },
  {
    slug: 'focus',
    title: 'Мастера фокуса',
    description: 'Минуты фокуса за всё время',
    metric: 'pomodoro_minutes',
  },
];

/* GET /api/leaderboards — список доступных лидербордов */
router.get('/', asyncHandler(async (_req, res) => {
  return ({ boards: BOARDS });
}));

/* GET /api/leaderboards/:slug — топ-20 активных сотрудников по метрике */
router.get('/:slug', asyncHandler(async (req, res) => {
  const def = BOARDS.find((b) => b.slug === req.params.slug);
  if (!def) notFound('Лидерборд не найден');

  const userRows = await db.select().from(users).where(eq(users.isActive, true));
  const valueByUser = new Map<number, number>();

  if (def.metric === 'balance' || def.metric === 'total_earned') {
    for (const u of userRows) {
      valueByUser.set(u.id, def.metric === 'balance' ? u.balance : u.totalEarned);
    }
  } else if (def.metric === 'tasks_completed') {
    const rows = await db
      .select({ userId: tasks.claimedById, value: count() })
      .from(tasks)
      .where(and(eq(tasks.status, 'completed'), isNotNull(tasks.claimedById)))
      .groupBy(tasks.claimedById);
    for (const row of rows) {
      if (row.userId != null) valueByUser.set(row.userId, Number(row.value ?? 0));
    }
  } else {
    const rows = await db
      .select({
        userId: pomodoroSessions.userId,
        value: sql<number>`coalesce(sum(${pomodoroSessions.minutes}), 0)`.mapWith(Number),
      })
      .from(pomodoroSessions)
      .where(eq(pomodoroSessions.type, 'focus'))
      .groupBy(pomodoroSessions.userId);
    for (const row of rows) {
      valueByUser.set(row.userId, Number(row.value ?? 0));
    }
  }

  const entries = userRows
    .map((u) => ({
      userId: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      position: u.position,
      department: u.department,
      avatarUrl: u.avatarUrl,
      avatarStyle: u.avatarStyle,
      value: valueByUser.get(u.id) ?? 0,
    }))
    .sort((a, b) => b.value - a.value || a.userId - b.userId)
    .slice(0, 20)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

  return ({
    board: { slug: def.slug, title: def.title, description: def.description, metric: def.metric },
    entries,
  });
}));

export default router;
