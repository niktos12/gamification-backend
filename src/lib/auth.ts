import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-dotify';

export interface TokenPayload {
  userId: number;
  role: string;
}

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10);
}

export function verifyPassword(plain: string, hash: string): boolean {
  return bcrypt.compareSync(plain, hash);
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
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
  (req as AuthedRequest).userId = payload.userId;
  (req as AuthedRequest).userRole = payload.role;
  next();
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
