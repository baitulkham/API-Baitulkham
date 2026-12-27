import { Router } from 'express';
import { env } from '../../config/env.js';
import { unauthorized } from '../../lib/errors.js';
import { notifyLowStock } from '../../lib/firebase.js';
import { asyncHandler } from '../../lib/http.js';

export const cronRouter = Router();

const runLowStock = asyncHandler(async (req, res) => {
  const secret = env.cronSecret;
  const header = req.headers.authorization;
  if (!secret || header !== `Bearer ${secret}`) throw unauthorized();
  await notifyLowStock();
  res.json({ ok: true });
});

cronRouter.get('/low-stock', runLowStock);
cronRouter.post('/low-stock', runLowStock);
