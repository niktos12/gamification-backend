import { Router } from 'express';
import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { questCompletions, quests, users } from '../db/schema.js';
import { asyncHandler, badRequest, notFound } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

async function completedQuestIds(userId: number): Promise<Set<number>> {
  const rows = await db
    .select({ questId: questCompletions.questId })
    .from(questCompletions)
    .where(eq(questCompletions.userId, userId));
  return new Set(rows.map((r) => r.questId));
}

/* GET /api/quests — все квесты с отметками о выполнении и общим прогрессом */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  const [questRows, completionRows] = await Promise.all([
    db.select().from(quests).orderBy(asc(quests.sortOrder)),
    db.select().from(questCompletions).where(eq(questCompletions.userId, meId)),
  ]);

  const completedAtByQuest = new Map<number, Date>();
  for (const completion of completionRows) {
    completedAtByQuest.set(completion.questId, completion.completedAt);
  }

  const list = questRows.map((q) => {
    const completedAt = completedAtByQuest.get(q.id) ?? null;
    return { ...q, completed: completedAt !== null, completedAt };
  });

  const total = list.length;
  const completedCount = list.filter((q) => q.completed).length;
  const progressPercent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

  return ({ quests: list, completedCount, total, progressPercent });
}));

/* POST /api/quests/:id/complete — выполнить квест (награда начисляется один раз) */
router.post('/:id/complete', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);

  const [quest] = await db.select().from(quests).where(eq(quests.id, id)).limit(1);
  if (!quest) notFound('Квест не найден');

  const [existing] = await db
    .select()
    .from(questCompletions)
    .where(and(eq(questCompletions.questId, id), eq(questCompletions.userId, meId)))
    .limit(1);

  let completedAt: Date;
  let balance: number;

  if (existing) {
    // Уже выполнен — возвращаем состояние без повторной награды
    completedAt = existing.completedAt;
    const [me] = await db.select({ balance: users.balance }).from(users).where(eq(users.id, meId)).limit(1);
    balance = me?.balance ?? 0;
  } else {
    const [inserted] = await db
      .insert(questCompletions)
      .values({ questId: id, userId: meId })
      .returning();
    completedAt = inserted.completedAt;
    const updated = await changeBalance(meId, quest.reward, 'quest', `Квест: ${quest.title}`);
    balance = updated.balance;
  }

  const allQuestRows = await db.select({ id: quests.id }).from(quests);
  const done = await completedQuestIds(meId);
  const allCompleted = allQuestRows.length > 0 && allQuestRows.every((q) => done.has(q.id));

  return ({
    quest: { ...quest, completed: true, completedAt },
    allCompleted,
    balance,
  });
}));

export default router;
