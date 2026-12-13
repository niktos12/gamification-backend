import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { User } from '../db/schema.js';
import { withTransaction } from '../db/client.js';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

/** Wraps an async route handler so thrown errors reach the error middleware. */
export function asyncHandler(fn: AsyncHandler, transactional = false): RequestHandler {
  return (req, res, next) => {
    const work = () => fn(req, res, next);
    const result = transactional || !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
      ? withTransaction(work) : Promise.resolve().then(work);
    // Send only after COMMIT; a failed commit must never appear successful.
    result.then(body => res.json(body)).catch(next);
  };
}

export const transactionalHandler = (fn: AsyncHandler) => asyncHandler(fn, true);

export function errorMiddleware(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const status =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message = status < 500 && err instanceof Error ? err.message : 'Внутренняя ошибка сервера';
  if (status >= 500) console.error('[api:error]', err);
  res.status(status).json({ error: message });
}

export function badRequest(message: string): never {
  throw new HttpError(400, message);
}

export function notFound(message = 'Не найдено'): never {
  throw new HttpError(404, message);
}

/** Removes sensitive fields from a user record. */
export function publicUser(user: User): Omit<User, 'passwordHash'> {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function requireString(body: Record<string, unknown>, field: string, label: string, maxLen = 500): string {
  const value = body[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new HttpError(400, `Поле «${label}» обязательно`);
  }
  return value.trim().slice(0, maxLen);
}

export function requireInt(body: Record<string, unknown>, field: string, label: string): number {
  const value = body[field];
  const num = typeof value === 'string' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num) || !Number.isInteger(num)) {
    throw new HttpError(400, `Поле «${label}» должно быть числом`);
  }
  return num;
}

export function optionalStr(body: Record<string, unknown>, field: string, fallback = ''): string {
  const value = body[field];
  return typeof value === 'string' ? value.trim() : fallback;
}
