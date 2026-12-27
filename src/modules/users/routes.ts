import { Router } from 'express';
import { invalidateCatalogs } from '../../lib/cache.js';
import { hashPin } from '../../lib/crypto.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { newId } from '../../lib/ids.js';
import { prisma } from '../../lib/prisma.js';
import { invalidateAuthUser, toAuthUser } from '../../lib/rbac.js';
import { asRecord, bool, idParam, optionalStr, pin, str } from '../../lib/validate.js';
import { requirePermission } from '../../middleware/auth.js';

export const usersRouter = Router();
usersRouter.use(requirePermission('users'));

const userInclude = {
  role: {
    include: {
      permissions: { include: { permission: { select: { key: true } } } },
    },
  },
} as const;

function mapListed(row: Parameters<typeof toAuthUser>[0]) {
  const user = toAuthUser(row);
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    active: user.active,
    roleId: user.role.id,
    role: user.role,
  };
}

async function adminCount(): Promise<number> {
  return prisma().user.count({
    where: { active: true, role: { isAdmin: true } },
  });
}

usersRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await prisma().user.findMany({
      orderBy: { name: 'asc' },
      include: userInclude,
    });
    res.json({ users: rows.map(mapListed) });
  }),
);

usersRouter.post(
  '/',
  requirePermission('users.write'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const roleId = idParam(body.roleId, 'roleId');
    const role = await prisma().role.findUnique({ where: { id: roleId } });
    if (!role) throw badRequest('roleId is invalid');

    const row = await prisma().user.create({
      data: {
        id: newId('u'),
        name: str(body.name, 'name', { max: 80 }),
        phone: optionalStr(body.phone, 'phone', 30),
        pinHash: await hashPin(pin(body.pin)),
        roleId,
        active: bool(body.active, 'active', true),
      },
      include: userInclude,
    });
    await invalidateCatalogs('users');
    res.status(201).json({ user: mapListed(row) });
  }),
);

usersRouter.patch(
  '/:id',
  requirePermission('users.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    const current = await prisma().user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!current) throw notFound('User not found');

    const roleId = body.roleId == null ? current.roleId : idParam(body.roleId, 'roleId');
    const nextRole = await prisma().role.findUnique({ where: { id: roleId } });
    if (!nextRole) throw badRequest('roleId is invalid');

    const nextActive = bool(body.active, 'active', current.active);
    if (current.role.isAdmin && (!nextRole.isAdmin || !nextActive) && (await adminCount()) <= 1) {
      throw conflict('At least one active admin is required');
    }

    const data: {
      name: string;
      phone: string;
      roleId: string;
      active: boolean;
      pinHash?: string;
      tokenVersion?: { increment: number };
    } = {
      name: str(body.name, 'name', { max: 80 }),
      phone: optionalStr(body.phone, 'phone', 30),
      roleId,
      active: nextActive,
    };

    if (body.pin != null && body.pin !== '') {
      data.pinHash = await hashPin(pin(body.pin));
      data.tokenVersion = { increment: 1 };
    } else if (current.roleId !== roleId || current.active !== nextActive) {
      data.tokenVersion = { increment: 1 };
    }

    const row = await prisma().user.update({
      where: { id },
      data,
      include: userInclude,
    });
    await invalidateAuthUser(id);
    await invalidateCatalogs('users');
    res.json({ user: mapListed(row) });
  }),
);

usersRouter.delete(
  '/:id',
  requirePermission('users.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    if (id === req.user!.id) throw conflict('You cannot delete your own account');
    const current = await prisma().user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!current) throw notFound('User not found');
    if (current.role.isAdmin && current.active && (await adminCount()) <= 1) {
      throw conflict('Cannot delete the only admin');
    }
    await prisma().user.delete({ where: { id } });
    await invalidateAuthUser(id);
    await invalidateCatalogs('users');
    res.json({ ok: true });
  }),
);
