import { Router } from 'express';
import { and, asc, eq, gte } from 'drizzle-orm';
import { db } from '../db/client';
import { pomodoroSessions } from '../db/schema';
import { asyncHandler, badRequest } from '../lib/helpers';
import { authRequired, AuthedRequest } from '../lib/auth';

const router = Router();

router.use(authRequired);

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/* GET /api/pomodoro/stats — статистика сессий за последние 7 дней */
router.get('/stats', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  const weekStart = new Date(startOfToday().getTime() - 6 * 86400000);
  const sessions = await db
    .select()
    .from(pomodoroSessions)
    .where(and(eq(pomodoroSessions.userId, meId), gte(pomodoroSessions.createdAt, weekStart)))
    .orderBy(asc(pomodoroSessions.createdAt));

  const dayKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    dayKeys.push(new Date(startOfToday().getTime() - i * 86400000).toISOString().slice(0, 10));
  }
  const minutesByDay = new Map<string, number>(dayKeys.map((d) => [d, 0]));

  const todayStart = startOfToday().getTime();
  let todayFocusCount = 0;
  let todayFocusMinutes = 0;
  let todayBreaks = 0;
  let totalFocusMinutes = 0;

  for (const session of sessions) {
    const dayKey = session.createdAt.toISOString().slice(0, 10);
    if (session.type === 'focus') {
      totalFocusMinutes += session.minutes;
      if (minutesByDay.has(dayKey)) {
        minutesByDay.set(dayKey, (minutesByDay.get(dayKey) ?? 0) + session.minutes);
      }
      if (session.createdAt.getTime() >= todayStart) {
        todayFocusCount += 1;
        todayFocusMinutes += session.minutes;
      }
    } else if (session.createdAt.getTime() >= todayStart) {
      todayBreaks += 1;
    }
  }

  res.json({
    todayFocusCount,
    todayFocusMinutes,
    todayBreaks,
    totalFocusMinutes,
    week: dayKeys.map((date) => ({ date, minutes: minutesByDay.get(date) ?? 0 })),
  });
}));

/* POST /api/pomodoro/sessions — зафиксировать сессию */
router.post('/sessions', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const body = req.body as Record<string, unknown>;

  const rawMinutes = body.minutes;
  const minutes = typeof rawMinutes === 'string' ? Number(rawMinutes) : rawMinutes;
  if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
    badRequest('Длительность должна быть целым числом от 1 до 120 минут');
  }

  const type = body.type === 'break' ? 'break' : 'focus';

  await db.insert(pomodoroSessions).values({ userId: meId, minutes, type });

  res.json({ ok: true });
}));

export default router;
