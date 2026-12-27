import type { NextFunction, Request, Response } from 'express';
import { assertShopDayOpen } from '../lib/closing.js';

export function requireOpenDay(_req: Request, _res: Response, next: NextFunction) {
  void assertShopDayOpen()
    .then(() => next())
    .catch(next);
}
