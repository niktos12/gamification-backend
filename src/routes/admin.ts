import { Router } from 'express';
import { count, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import {
  auctions,
  cartItems,
  challengeParticipations,
  challenges,
  orderItems,
  orders,
  pomodoroSessions,
  products,
  questCompletions,
  surveyVotes,
  surveys,
  tasks,
  transactions,
  userBadges,
  users,
  wheelSpins,
} from '../db/schema.js';
import { asyncHandler, badRequest, notFound, publicUser } from '../lib/helpers.js';
import { changeBalance } from '../lib/money.js';
import { adminRequired, authRequired, AuthedRequest } from '../lib/auth.js';

const router = Router();

router.use(authRequired, adminRequired);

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

async function loadUsersMap(): Promise<Map<number, typeof users.$inferSelect>> {
  const rows = await db.select().from(users);
  return new Map(rows.map((u) => [u.id, u]));
}

/* GET /api/admin/stats — сводная статистика для панели администратора */
router.get('/stats', asyncHandler(async (_req, res) => {
  const [
    [usersAgg],
    [tasksOpenAgg],
    [tasksInProgressAgg],
    [tasksSubmittedAgg],
    [tasksCompletedAgg],
    [challengesActiveAgg],
    [auctionsActiveAgg],
    [surveysActiveAgg],
    [ordersNewAgg],
    [productsAgg],
    [cartItemsAgg],
  ] = await Promise.all([
    db.select({ value: count() }).from(users),
    db.select({ value: count() }).from(tasks).where(eq(tasks.status, 'open')),
    db.select({ value: count() }).from(tasks).where(eq(tasks.status, 'in_progress')),
    db.select({ value: count() }).from(tasks).where(eq(tasks.status, 'submitted')),
    db.select({ value: count() }).from(tasks).where(eq(tasks.status, 'completed')),
    db.select({ value: count() }).from(challenges).where(eq(challenges.status, 'active')),
    db.select({ value: count() }).from(auctions).where(eq(auctions.status, 'active')),
    db.select({ value: count() }).from(surveys).where(eq(surveys.isActive, true)),
    db.select({ value: count() }).from(orders).where(eq(orders.status, 'new')),
    db.select({ value: count() }).from(products),
    db.select({ value: count() }).from(cartItems),
  ]);

  const balanceRows = await db.select({ balance: users.balance }).from(users);
  const coinsInCirculation = balanceRows.reduce((sum, row) => sum + row.balance, 0);

  return ({
    usersCount: Number(usersAgg?.value ?? 0),
    tasksOpen: Number(tasksOpenAgg?.value ?? 0),
    tasksInProgress: Number(tasksInProgressAgg?.value ?? 0),
    tasksSubmitted: Number(tasksSubmittedAgg?.value ?? 0),
    tasksCompleted: Number(tasksCompletedAgg?.value ?? 0),
    activeChallenges: Number(challengesActiveAgg?.value ?? 0),
    activeAuctions: Number(auctionsActiveAgg?.value ?? 0),
    activeSurveys: Number(surveysActiveAgg?.value ?? 0),
    ordersNew: Number(ordersNewAgg?.value ?? 0),
    coinsInCirculation,
    productsCount: Number(productsAgg?.value ?? 0),
    cartItemsCount: Number(cartItemsAgg?.value ?? 0),
  });
}));

/* GET /api/admin/users — все пользователи с email */
router.get('/users', asyncHandler(async (_req, res) => {
  const rows = await db.select().from(users).orderBy(desc(users.createdAt));
  return ({ users: rows.map((u) => publicUser(u)) });
}));

/* PUT /api/admin/users/:id — обновление профиля и корректировка баланса */
router.put('/users/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id);
  const body = req.body as Record<string, unknown>;

  const [existing] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!existing) notFound('Пользователь не найден');

  const patch: Partial<{
    firstName: string;
    lastName: string;
    role: string;
    position: string;
    department: string;
    isActive: boolean;
  }> = {};

  if (typeof body.firstName === 'string' && body.firstName.trim()) {
    patch.firstName = body.firstName.trim().slice(0, 100);
  }
  if (typeof body.lastName === 'string') patch.lastName = body.lastName.trim().slice(0, 100);
  if (typeof body.role === 'string') {
    if (body.role !== 'employee' && body.role !== 'admin') badRequest('Недопустимая роль');
    patch.role = body.role;
  }
  if (typeof body.position === 'string') patch.position = body.position.trim().slice(0, 120);
  if (typeof body.department === 'string') patch.department = body.department.trim().slice(0, 120);
  if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;

  if (Object.keys(patch).length > 0) {
    await db.update(users).set(patch).where(eq(users.id, id));
  }

  const adjust =
    typeof body.balanceAdjust === 'object' && body.balanceAdjust !== null
      ? (body.balanceAdjust as Record<string, unknown>)
      : null;
  if (adjust) {
    const amount = typeof adjust.amount === 'number' ? adjust.amount : Number(adjust.amount);
    if (!Number.isInteger(amount) || amount === 0) badRequest('Некорректная сумма корректировки');
    const description =
      typeof adjust.description === 'string' && adjust.description.trim()
        ? adjust.description.trim()
        : 'Корректировка от администратора';
    await changeBalance(id, amount, 'admin', description);
  }

  const [updated] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return ({ user: publicUser(updated) });
}));

/* DELETE /api/admin/users/:id — удаление пользователя со связанными данными */
router.delete('/users/:id', asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const id = parseId(req.params.id);

  if (id === meId) badRequest('Нельзя удалить себя');

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.id, id)).limit(1);
  if (!existing) notFound('Пользователь не найден');

  await db.delete(transactions).where(eq(transactions.userId, id));
  await db.delete(cartItems).where(eq(cartItems.userId, id));
  await db.delete(challengeParticipations).where(eq(challengeParticipations.userId, id));
  await db.delete(surveyVotes).where(eq(surveyVotes.userId, id));
  await db.delete(userBadges).where(eq(userBadges.userId, id));
  await db.delete(wheelSpins).where(eq(wheelSpins.userId, id));
  await db.delete(questCompletions).where(eq(questCompletions.userId, id));
  await db.delete(pomodoroSessions).where(eq(pomodoroSessions.userId, id));
  await db.delete(users).where(eq(users.id, id));

  return ({ ok: true });
}));

/* GET /api/admin/orders — все заказы с именами покупателей и составом */
router.get('/orders', asyncHandler(async (_req, res) => {
  const [orderRows, userRows] = await Promise.all([
    db.select().from(orders).orderBy(desc(orders.createdAt)),
    loadUsersMap(),
  ]);
  const itemRows =
    orderRows.length > 0
      ? await db.select().from(orderItems).where(inArray(orderItems.orderId, orderRows.map((o) => o.id)))
      : [];

  return ({
    orders: orderRows.map((o) => ({
      id: o.id,
      userId: o.userId,
      userName: fullName(userRows.get(o.userId)),
      total: o.total,
      comment: o.comment,
      status: o.status,
      createdAt: o.createdAt,
      items: itemRows
        .filter((it) => it.orderId === o.id)
        .map((it) => ({ title: it.title, price: it.price, quantity: it.quantity })),
    })),
  });
}));

/* GET /api/admin/tasks — все задачи с именами исполнителей */
router.get('/tasks', asyncHandler(async (_req, res) => {
  const [taskRows, userRows] = await Promise.all([
    db.select().from(tasks).orderBy(desc(tasks.createdAt)),
    loadUsersMap(),
  ]);

  return ({
    tasks: taskRows.map((t) => ({
      ...t,
      assignedToName: t.assignedToId != null ? lastNameFirst(userRows.get(t.assignedToId)) : '',
      claimedByName: t.claimedById != null ? fullName(userRows.get(t.claimedById)) : '',
    })),
  });
}));

export default router;
