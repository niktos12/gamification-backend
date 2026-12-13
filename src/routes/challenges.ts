import { Router } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { challengeParticipations, challengeTasks, challenges, users } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, optionalStr, requireString } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

/* GET /api/challenges — все челленджи со счётчиками и личным прогрессом */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  const [challengeRows, taskRows, partRows] = await Promise.all([
    db.select().from(challenges).orderBy(desc(challenges.createdAt)),
    db.select().from(challengeTasks),
    db.select().from(challengeParticipations),
  ]);

  const taskCounts = new Map<number, number>();
  for (const t of taskRows) taskCounts.set(t.challengeId, (taskCounts.get(t.challengeId) ?? 0) + 1);

  const partCounts = new Map<number, number>();
  const myProgress = new Map<number, number>();
  for (const p of partRows) {
    partCounts.set(p.challengeId, (partCounts.get(p.challengeId) ?? 0) + 1);
    if (p.userId === meId) myProgress.set(p.challengeId, p.progress);
  }

  return ({
    challenges: challengeRows.map((c) => ({
      ...c,
      taskCount: taskCounts.get(c.id) ?? 0,
      participantCount: partCounts.get(c.id) ?? 0,
      myProgress: myProgress.get(c.id) ?? null,
    })),
  });
}));

/* GET /api/challenges/:id — детали челленджа с задачами и участниками */
router.get('/:id', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);

  const [challenge] = await db.select().from(challenges).where(eq(challenges.id, id)).limit(1);
  if (!challenge) notFound('Челлендж не найден');

  const [taskRows, partRows] = await Promise.all([
    db
      .select()
      .from(challengeTasks)
      .where(eq(challengeTasks.challengeId, id))
      .orderBy(asc(challengeTasks.id)),
    db
      .select()
      .from(challengeParticipations)
      .where(eq(challengeParticipations.challengeId, id))
      .orderBy(desc(challengeParticipations.progress)),
  ]);

  const claimed = await db.execute(sql`
    SELECT task_id FROM challenge_step_claims WHERE user_id = ${meId}
      AND task_id IN (SELECT id FROM challenge_tasks WHERE challenge_id = ${id})
  `);
  const completed = new Set(claimed.rows.map(row => Number(row.task_id)));
  const myPart = partRows.find((p) => p.userId === meId) ?? null;

  let participants: Array<{
    userId: number;
    firstName: string;
    lastName: string;
    position: string;
    department: string;
    avatarStyle: string;
    avatarUrl: string;
    progress: number;
  }> = [];

  if (partRows.length > 0) {
    const userRows = await db.select().from(users).where(inArray(users.id, partRows.map((p) => p.userId)));
    const byId = new Map(userRows.map((u) => [u.id, u]));
    participants = partRows.map((p) => {
      const u = byId.get(p.userId);
      return {
        userId: p.userId,
        firstName: u?.firstName ?? '',
        lastName: u?.lastName ?? '',
        position: u?.position ?? '',
        department: u?.department ?? '',
        avatarStyle: u?.avatarStyle ?? '',
        avatarUrl: u?.avatarUrl ?? '',
        progress: p.progress,
      };
    });
  }

  return ({
    challenge,
    tasks: taskRows.map(task => ({ ...task, completed: completed.has(task.id) })),
    participants,
    joined: myPart != null,
    myProgress: myPart ? myPart.progress : null,
  });
}));

/* POST /api/challenges/:id/join — присоединиться к челленджу */
router.post('/:id/join', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);

  const [challenge] = await db.select({ id: challenges.id, status: challenges.status }).from(challenges).where(eq(challenges.id, id)).limit(1);
  if (!challenge) notFound('Челлендж не найден');

  if (challenge.status !== 'active') badRequest('Челлендж завершён');
  const [existing] = await db
    .select({ id: challengeParticipations.id })
    .from(challengeParticipations)
    .where(and(eq(challengeParticipations.challengeId, id), eq(challengeParticipations.userId, meId)))
    .limit(1);

  if (!existing) {
    await db.insert(challengeParticipations).values({ challengeId: id, userId: meId, progress: 0 });
  }

  return ({ joined: true });
}));

/* POST /api/challenges/:id/tasks/:taskId/complete — выполнить шаг челленджа */
router.post('/:id/tasks/:taskId/complete', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);
  const taskId = parseId(req.params.taskId);

  const [part] = await db
    .select()
    .from(challengeParticipations)
    .where(and(eq(challengeParticipations.challengeId, id), eq(challengeParticipations.userId, meId)))
    .limit(1);
  if (!part) badRequest('Сначала присоединитесь к челленджу');

  const [challenge] = await db.select().from(challenges).where(eq(challenges.id, id)).limit(1);
  if (!challenge) notFound('Челлендж не найден');

  const [challengeTask] = await db
    .select()
    .from(challengeTasks)
    .where(and(eq(challengeTasks.id, taskId), eq(challengeTasks.challengeId, id)))
    .limit(1);
  if (!challengeTask) notFound('Задача челленджа не найдена');

  if (challenge.status !== 'active') badRequest('Челлендж завершён');
  const steps = await db.select({ id: challengeTasks.id }).from(challengeTasks).where(eq(challengeTasks.challengeId, id));
  if (part.progress >= steps.length) badRequest('Все шаги уже выполнены');
  const claim = await db.execute(sql`
    INSERT INTO challenge_step_claims (user_id, task_id) VALUES (${meId}, ${taskId})
    ON CONFLICT DO NOTHING RETURNING task_id
  `);
  if (!claim.rows.length) badRequest('Шаг уже выполнен');
  const [updatedPart] = await db
    .update(challengeParticipations)
    .set({ progress: sql`${challengeParticipations.progress} + 1` })
    .where(eq(challengeParticipations.id, part.id))
    .returning();

  const updatedUser = await changeBalance(
    meId,
    challengeTask.reward,
    'challenge',
    `Челлендж «${challenge.title}»: ${challengeTask.title}`,
  );

  return ({
    progress: updatedPart?.progress ?? part.progress + 1,
    earned: challengeTask.reward,
    balance: updatedUser.balance,
  });
}));

/* POST /api/challenges — создание челленджа с задачами (только админ) */
router.post('/', adminRequired, asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const title = requireString(body, 'title', 'Название', 200);
  const status = optionalStr(body, 'status') === 'finished' ? 'finished' : 'active';

  const [challenge] = await db
    .insert(challenges)
    .values({
      title,
      description: optionalStr(body, 'description'),
      status,
      startDate: optionalStr(body, 'startDate').slice(0, 30),
      endDate: optionalStr(body, 'endDate').slice(0, 30),
      prizeDescription: optionalStr(body, 'prizeDescription'),
    })
    .returning();

  const rawTasks: unknown[] = Array.isArray(body.tasks) ? (body.tasks as unknown[]) : [];
  const taskValues = rawTasks
    .map((t) => (typeof t === 'object' && t !== null ? (t as Record<string, unknown>) : null))
    .filter((t): t is Record<string, unknown> => t !== null && typeof t.title === 'string' && t.title.trim().length > 0)
    .map((t) => ({
      challengeId: challenge.id,
      title: (t.title as string).trim().slice(0, 200),
      reward: typeof t.reward === 'number' && Number.isInteger(t.reward) ? t.reward : 0,
    }));

  if (taskValues.length > 0) {
    await db.insert(challengeTasks).values(taskValues);
  }

  return ({ challenge });
}));

/* PUT /api/challenges/:id — обновление челленджа (только админ) */
router.put('/:id', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [existing] = await db.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, id)).limit(1);
  if (!existing) notFound('Челлендж не найден');

  const patch: Partial<{
    title: string;
    description: string;
    status: string;
    startDate: string;
    endDate: string;
    prizeDescription: string;
  }> = {};

  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 200);
  if (typeof body.description === 'string') patch.description = body.description.trim();
  if (body.status === 'active' || body.status === 'finished') patch.status = body.status;
  if (typeof body.startDate === 'string') patch.startDate = body.startDate.trim().slice(0, 30);
  if (typeof body.endDate === 'string') patch.endDate = body.endDate.trim().slice(0, 30);
  if (typeof body.prizeDescription === 'string') patch.prizeDescription = body.prizeDescription.trim();

  if (Object.keys(patch).length > 0) {
    await db.update(challenges).set(patch).where(eq(challenges.id, id));
  }

  const [updated] = await db.select().from(challenges).where(eq(challenges.id, id)).limit(1);
  return ({ challenge: updated });
}));

/* DELETE /api/challenges/:id — удаление челленджа со связями (только админ) */
router.delete('/:id', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);

  const [existing] = await db.select({ id: challenges.id }).from(challenges).where(eq(challenges.id, id)).limit(1);
  if (!existing) notFound('Челлендж не найден');

  await db.delete(challengeTasks).where(eq(challengeTasks.challengeId, id));
  await db.delete(challengeParticipations).where(eq(challengeParticipations.challengeId, id));
  await db.delete(challenges).where(eq(challenges.id, id));

  return ({ ok: true });
}));

export default router;
