import type { ErrorRequestHandler } from 'express';
import { AppError } from '../lib/errors.js';

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  if (message.startsWith('Missing env ')) {
    res.status(503).json({ error: 'API is not configured', code: 'NOT_CONFIGURED' });
    return;
  }

  console.error('[error]', message);
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL' });
};
