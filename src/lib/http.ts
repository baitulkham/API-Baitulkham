import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from './errors.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void fn(req, res, next).catch(next);
  };
}

export function parseLimit(raw: unknown, fallback = 20, max = 100): number {
  const n = Number(raw ?? fallback);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(1, Math.trunc(n)));
}

export function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.ip ?? 'unknown';
}

export function requireConfigured(): void {
  if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
    throw new AppError(503, 'API is not configured', 'NOT_CONFIGURED');
  }
}
