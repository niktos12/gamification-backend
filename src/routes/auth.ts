import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { transactions, users } from '../db/schema';
import { asyncHandler, badRequest, HttpError, notFound, publicUser } from '../lib/helpers';
import { authRequired, hashPassword, signToken, verifyPassword, AuthedRequest } from '../lib/auth';

const router = Router();

const WELCOME_BONUS = 300;

/* POST /api/auth/register — регистрация нового сотрудника */
router.post('/register', asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 255) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim().slice(0, 100) : '';
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim().slice(0, 100) : '';

  if (!email || !email.includes('@')) badRequest('Укажите корректный email');
  if (password.length < 6) badRequest('Пароль должен содержать минимум 6 символов');
  if (!firstName) badRequest('Укажите имя');

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) badRequest('Этот email уже зарегистрирован');

  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash: hashPassword(password),
      firstName,
      lastName,
      role: 'employee',
      balance: WELCOME_BONUS,
      totalEarned: WELCOME_BONUS,
    })
    .returning();

  await db.insert(transactions).values({
    userId: created.id,
    amount: WELCOME_BONUS,
    type: 'quest',
    description: 'Приветственный бонус за регистрацию',
  });

  res.json({ token: signToken({ userId: created.id, role: created.role }), user: publicUser(created) });
}));

/* POST /api/auth/login — вход в систему */
router.post('/login', asyncHandler(async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !password) badRequest('Укажите email и пароль');

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    throw new HttpError(401, 'Неверный email или пароль');
  }

  res.json({ token: signToken({ userId: user.id, role: user.role }), user: publicUser(user) });
}));

/* GET /api/auth/me — текущий пользователь */
router.get('/me', authRequired, asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const [user] = await db.select().from(users).where(eq(users.id, meId)).limit(1);
  if (!user) notFound('Пользователь не найден');
  res.json({ user: publicUser(user) });
}));

/* PUT /api/auth/me — обновление профиля */
router.put('/me', authRequired, asyncHandler(async (req, res) => {
  const meId = (req as AuthedRequest).userId!;
  const body = req.body as Record<string, unknown>;

  const patch: Partial<{
    firstName: string;
    lastName: string;
    phone: string;
    birthDate: string;
    telegram: string;
    bio: string;
    position: string;
  }> = {};

  if (typeof body.firstName === 'string') patch.firstName = body.firstName.trim().slice(0, 100);
  if (typeof body.lastName === 'string') patch.lastName = body.lastName.trim().slice(0, 100);
  if (typeof body.phone === 'string') patch.phone = body.phone.trim().slice(0, 40);
  if (typeof body.birthDate === 'string') patch.birthDate = body.birthDate.trim().slice(0, 20);
  if (typeof body.telegram === 'string') patch.telegram = body.telegram.trim().slice(0, 100);
  if (typeof body.bio === 'string') patch.bio = body.bio.trim().slice(0, 2000);
  if (typeof body.position === 'string') patch.position = body.position.trim().slice(0, 120);

  const [current] = await db.select().from(users).where(eq(users.id, meId)).limit(1);
  if (!current) notFound('Пользователь не найден');

  let updated = current;
  if (Object.keys(patch).length > 0) {
    const [row] = await db.update(users).set(patch).where(eq(users.id, meId)).returning();
    if (row) updated = row;
  }

  res.json({ user: publicUser(updated) });
}));

export default router;
