import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/client';
import { users } from '../db/schema';
import { eq } from 'drizzle-orm';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-dotify';
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || JWT_SECRET === 'dev-secret-dotify' || JWT_SECRET.length < 32)) {
  throw new Error('Production requires a unique JWT_SECRET of at least 32 characters');
}

export interface TokenPayload {
  userId: number;
  role: string;
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || !Number.isSafeInteger(payload.userId) || payload.userId <= 0 || !['admin', 'employee'].includes(payload.role)) return null;
    return { userId: payload.userId, role: payload.role };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  userId?: number;
  userRole?: string;
}

export function authRequired(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : header;
  const payload = token ? verifyToken(token) : null;
  if (!payload) {
    next(new UnauthorizedError());
    return;
  }
  db.select({ id: users.id, role: users.role, email: users.email, isActive: users.isActive })
    .from(users).where(eq(users.id, payload.userId)).limit(1)
    .then(([user]) => {
      if (!user || !user.isActive || (process.env.NODE_ENV === 'production' && user.email.endsWith('@dotify.local'))) throw new UnauthorizedError('Аккаунт недоступен');
      (req as AuthedRequest).userId = user.id;
      (req as AuthedRequest).userRole = user.role;
      next();
    }).catch(next);
}

export function adminRequired(req: Request, _res: Response, next: NextFunction): void {
  const authed = req as AuthedRequest;
  if (!authed.userId) {
    next(new UnauthorizedError());
    return;
  }
  if (authed.userRole !== 'admin') {
    next(new ForbiddenError());
    return;
  }
  next();
}

export class UnauthorizedError extends Error {
  status = 401;
  constructor(message = 'Требуется авторизация') {
    super(message);
  }
}

export class ForbiddenError extends Error {
  status = 403;
  constructor(message = 'Недостаточно прав') {
    super(message);
  }
}
