import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { surveyOptions, surveys, surveyVotes } from '../db/schema.js';
import { asyncHandler, badRequest, notFound, optionalStr, requireString } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired);

const VOTE_REWARD = 25;

function parseId(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) badRequest('Некорректный идентификатор');
  return id;
}

function parseOptions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
    .map((o) => o.trim().slice(0, 300));
}

/* GET /api/surveys — все опросы с вариантами, счётчиками голосов и личным выбором */
router.get('/', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;

  const [surveyRows, optionRows, voteRows] = await Promise.all([
    db.select().from(surveys).orderBy(desc(surveys.createdAt)),
    db.select().from(surveyOptions).orderBy(asc(surveyOptions.sortOrder)),
    db.select().from(surveyVotes),
  ]);

  const votesByOption = new Map<number, number>();
  const totalBySurvey = new Map<number, number>();
  const myVoteBySurvey = new Map<number, number>();
  for (const vote of voteRows) {
    votesByOption.set(vote.optionId, (votesByOption.get(vote.optionId) ?? 0) + 1);
    totalBySurvey.set(vote.surveyId, (totalBySurvey.get(vote.surveyId) ?? 0) + 1);
    if (vote.userId === meId) myVoteBySurvey.set(vote.surveyId, vote.optionId);
  }

  const optionsBySurvey = new Map<number, typeof optionRows>();
  for (const option of optionRows) {
    const list = optionsBySurvey.get(option.surveyId) ?? [];
    list.push(option);
    optionsBySurvey.set(option.surveyId, list);
  }

  return ({
    surveys: surveyRows.map((s) => ({
      ...s,
      options: (optionsBySurvey.get(s.id) ?? []).map((o) => ({
        id: o.id,
        text: o.text,
        votes: votesByOption.get(o.id) ?? 0,
      })),
      totalVotes: totalBySurvey.get(s.id) ?? 0,
      myOptionId: myVoteBySurvey.get(s.id) ?? null,
    })),
  });
}));

/* POST /api/surveys/:id/vote — проголосовать и получить 25 коинов */
router.post('/:id/vote', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const optionId = typeof body.optionId === 'number' ? body.optionId : Number(body.optionId);
  if (!Number.isInteger(optionId)) badRequest('Укажите вариант ответа');

  const [survey] = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
  if (!survey) notFound('Опрос не найден');
  if (!survey.isActive) badRequest('Опрос завершён');

  const [option] = await db
    .select({ id: surveyOptions.id })
    .from(surveyOptions)
    .where(and(eq(surveyOptions.id, optionId), eq(surveyOptions.surveyId, id)))
    .limit(1);
  if (!option) badRequest('Указанный вариант не относится к этому опросу');

  const [existing] = await db
    .select({ id: surveyVotes.id })
    .from(surveyVotes)
    .where(and(eq(surveyVotes.surveyId, id), eq(surveyVotes.userId, meId)))
    .limit(1);
  if (existing) badRequest('Вы уже голосовали');

  await db.insert(surveyVotes).values({ surveyId: id, optionId, userId: meId });

  const updated = await changeBalance(meId, VOTE_REWARD, 'survey', `Голосование: ${survey.title}`);
  return ({ ok: true, balance: updated.balance });
}));

/* POST /api/surveys — создание опроса с вариантами (только админ) */
router.post('/', adminRequired, asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const title = requireString(body, 'title', 'Название', 200);
  const options = parseOptions(body.options);
  if (options.length === 0) badRequest('Добавьте хотя бы один вариант ответа');

  const [survey] = await db
    .insert(surveys)
    .values({ title, question: optionalStr(body, 'question'), isActive: true })
    .returning();

  await db
    .insert(surveyOptions)
    .values(options.map((text, index) => ({ surveyId: survey.id, text, sortOrder: index })));

  return ({ survey });
}));

/* PUT /api/surveys/:id — обновление опроса, с заменой вариантов (только админ) */
router.put('/:id', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [existing] = await db.select({ id: surveys.id }).from(surveys).where(eq(surveys.id, id)).limit(1);
  if (!existing) notFound('Опрос не найден');

  const patch: Partial<{ title: string; question: string; isActive: boolean }> = {};
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim().slice(0, 200);
  if (typeof body.question === 'string') patch.question = body.question.trim();
  if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;

  if (Object.keys(patch).length > 0) {
    await db.update(surveys).set(patch).where(eq(surveys.id, id));
  }

  if (Array.isArray(body.options)) {
    const options = parseOptions(body.options);
    await db.delete(surveyOptions).where(eq(surveyOptions.surveyId, id));
    if (options.length > 0) {
      await db
        .insert(surveyOptions)
        .values(options.map((text, index) => ({ surveyId: id, text, sortOrder: index })));
    }
  }

  const [updated] = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
  return ({ survey: updated });
}));

/* DELETE /api/surveys/:id — удаление опроса с вариантами и голосами (только админ) */
router.delete('/:id', adminRequired, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);

  const [existing] = await db.select({ id: surveys.id }).from(surveys).where(eq(surveys.id, id)).limit(1);
  if (!existing) notFound('Опрос не найден');

  await db.delete(surveyVotes).where(eq(surveyVotes.surveyId, id));
  await db.delete(surveyOptions).where(eq(surveyOptions.surveyId, id));
  await db.delete(surveys).where(eq(surveys.id, id));

  return ({ ok: true });
}));

export default router;
