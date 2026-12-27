import { Router } from 'express';
import { saveDeviceToken } from '../../lib/firebase.js';
import { asyncHandler } from '../../lib/http.js';
import { asRecord, oneOf, str } from '../../lib/validate.js';

export const devicesRouter = Router();

devicesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const token = str(body.token, 'token', { min: 20, max: 4096 });
    const platform = body.platform
      ? oneOf(body.platform, 'platform', ['web', 'android', 'ios'] as const)
      : 'web';
    await saveDeviceToken(req.user!.id, token, platform);
    res.status(201).json({ ok: true });
  }),
);
