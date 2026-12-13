import { Router } from 'express';
import { desc, eq, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { tasks, users } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, optionalStr, requireInt, requireString } from '../lib/helpers.js';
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

function fullName(u: { firstName: string; lastName: string } | undefined): string {
  if (!u) return '';
  return `${u.firstName} ${u.lastName}`.trim();
}

function lastNameFirst(u: { firstName: string; lastName: string } | undefined): string {
  if (!u) return '';
  return `${u.lastName} ${u.firstName}`.trim();
}

/* GET /api/tasks — задачи, видимые текущему пользователю */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const rows = await db
    .select()
    .from(tasks)
    .where(or(eq(tasks.scope, 'public'), eq(tasks.assignedToId, meId)))
    .orderBy(desc(tasks.createdAt));

  const userRows = await db.select().from(users);
  const byId = new Map(userRows.map((u) => [u.id, u]));

  return ({
    tasks: rows.map((t) => ({
      ...t,
      assignedToName: t.assignedToId != null ? lastNameFirst(byId.get(t.assignedToId)) : '',
      claimedByName: t.claimedById != null ? fullName(byId.get(t.claimedById)) : '',
    })),
  });
}));

/* POST /api/tasks — создание задачи (только админ) */
router.post('/', adminRequired, asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const body = req.body as Record<string, unknown>;
  const title = requireString(body, 'title', 'Название', 200);
  const reward = requireInt(body, 'reward', 'Награда');
  if (reward < 0) badRequest('Награда не может быть отрицательной');

  const scope = typeof body.scope === 'string' && body.scope === 'personal' ? 'personal' : 'public';

  let assignedToId: number | null = null;
  if (scope === 'personal') {
    const raw = body.assignedToId;
    const num = typeof raw === 'string' ? Number(raw) : raw;
    if (typeof num !== 'number' || !Number.isInteger(num)) {
      badRequest('Для личной задачи нужно указать корректного сотрудника');
    }
    const [assignee] = await db.select({ id: users.id }).from(users).where(eq(users.id, num)).limit(1);
    if (!assignee) badRequest('Сотрудник для назначения не найден');
    assignedToId = num;
  }

  const difficulty =
    typeof body.difficulty === 'string' && ['easy', 'medium', 'hard'].includes(body.difficulty)
      ? body.difficulty
      : 'easy';

  const [task] = await db
    .insert(tasks)
    .values({
      title,
      description: optionalStr(body, 'description'),
      reward,
      category: optionalStr(body, 'category') || 'Общее',
      difficulty,
      scope,
      assignedToId,
      deadline: optionalStr(body, 'deadline').slice(0, 30),
      createdById: meId,
    })
    .returning();

  return ({ task });
}));

/* POST /api/tasks/:id/claim — взять задачу в работу (публичную или назначенную лично) */
router.post('/:id/claim', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!task) notFound('Задача не найдена');
  const allowedPersonal = task.scope === 'personal' && task.assignedToId === meId;
  if (task.status !== 'open' || (task.scope !== 'public' && !allowedPersonal)) {
    badRequest('Задача уже занята или недоступна');
  }

  const [updated] = await db
    .update(tasks)
    .set({ status: 'in_progress', claimedById: meId })
    .where(eq(tasks.id, id))
    .returning();

  return ({ task: updated });
}));

/* POST /api/tasks/:id/submit — сдать задачу на проверку */
router.post('/:id/submit', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!task) notFound('Задача не найдена');
  if (task.claimedById !== meId || task.status !== 'in_progress') {
    badRequest('Задачу нужно взять в работу, прежде чем сдавать её');
  }

  const [updated] = await db.update(tasks).set({ status: 'submitted' }).where(eq(tasks.id, id)).returning();
  return ({ task: updated });
}));

/* POST /api/tasks/:id/review — проверка сданной задачи (только админ) */
router.post('/:id/review', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;
  const approve = body.approve === true;

  const [task] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1);
  if (!task) notFound('Задача не найдена');
  if (task.status !== 'submitted') badRequest('Задача не находится на проверке');

  const [updated] = await db
    .update(tasks)
    .set(
      approve
        ? { status: 'completed', completedAt: new Date() }
        : { status: 'open', claimedById: null },
    )
    .where(eq(tasks.id, id))
    .returning();

  if (approve && task.claimedById != null) {
    await changeBalance(task.claimedById, task.reward, 'task_reward', `Задача «${task.title}» — принято`);
  }

  return ({ task: updated });
}));

/* DELETE /api/tasks/:id — удаление задачи (только админ) */
router.delete('/:id', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  await db.delete(tasks).where(eq(tasks.id, id));
  return ({ ok: true });
}));

export default router;
