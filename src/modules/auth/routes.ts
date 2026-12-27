import { Router } from 'express';
import { rateLimit } from '../../lib/cache.js';
import { hashPin, verifyPin } from '../../lib/crypto.js';
import { unauthorized, tooMany } from '../../lib/errors.js';
import { asyncHandler, clientIp, requireConfigured } from '../../lib/http.js';
import { signAccessToken } from '../../lib/jwt.js';
import { prisma } from '../../lib/prisma.js';
import {
  invalidateAuthUser,
  listLoginUsers,
  publicUser,
  toAuthUser,
} from '../../lib/rbac.js';
import { asRecord, idParam, pin } from '../../lib/validate.js';
import { requireAuth } from '../../middleware/auth.js';

export const authRouter = Router();

const dummyHash =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

authRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    requireConfigured();
    const allowed = await rateLimit(`login-users:${clientIp(req)}`, 60, 60);
    if (!allowed) throw tooMany();
    res.json({ users: await listLoginUsers() });
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    requireConfigured();
    const body = asRecord(req.body);
    const userId = idParam(body.userId, 'userId');
    const userPin = pin(body.pin);
    const allowed = await rateLimit(`login:${clientIp(req)}:${userId}`, 8, 600);
    if (!allowed) throw tooMany('Too many login attempts');

    const row = await prisma().user.findUnique({
      where: { id: userId },
      include: {
        role: {
          include: {
            permissions: { include: { permission: { select: { key: true } } } },
          },
        },
      },
    });

    const ok = await verifyPin(userPin, row?.pinHash ?? dummyHash);
    if (!row || !row.active || !ok) throw unauthorized('Wrong PIN or user');

    const user = toAuthUser(row);
    const token = await signAccessToken({
      sub: user.id,
      role: user.role.slug,
      tv: user.tokenVersion,
    });

    res.json({ token, user: publicUser(user) });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({ user: publicUser(req.user!) });
  }),
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    await prisma().user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
    });
    await invalidateAuthUser(user.id);
    res.json({ ok: true });
  }),
);

authRouter.post(
  '/pin',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const nextPin = pin(body.pin);
    const user = req.user!;
    await prisma().user.update({
      where: { id: user.id },
      data: {
        pinHash: await hashPin(nextPin),
        tokenVersion: { increment: 1 },
      },
    });
    await invalidateAuthUser(user.id);
    res.json({ ok: true });
  }),
);
