import type { NextFunction, Request, Response } from 'express';
import { forbidden, unauthorized } from '../lib/errors.js';
import { asyncHandler } from '../lib/http.js';
import { verifyAccessToken } from '../lib/jwt.js';
import { loadAuthUser } from '../lib/rbac.js';
import { hasPermission, type AuthUser } from '../types/domain.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  const payload = await verifyAccessToken(header.slice(7));
  const user = await loadAuthUser(payload.sub);
  if (!user || !user.active) throw unauthorized('Account is inactive');
  if (user.tokenVersion !== payload.tv) throw unauthorized('Session expired');
  req.user = user;
  next();
});

export function requirePermission(key: string) {
  return requireAnyPermission(key);
}

export function requireAnyPermission(...keys: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user) {
      next(unauthorized());
      return;
    }
    if (!keys.some((key) => hasPermission(user, key))) {
      next(forbidden('You do not have access to this feature'));
      return;
    }
    next();
  };
}

export const requireFeature = requirePermission;
