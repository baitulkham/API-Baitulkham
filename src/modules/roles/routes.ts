import { Router } from 'express';
import { invalidateCatalogs } from '../../lib/cache.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { newId } from '../../lib/ids.js';
import { PERMISSION_KEYS } from '../../lib/permissions.js';
import { prisma } from '../../lib/prisma.js';
import { invalidateRoleUsers } from '../../lib/rbac.js';
import { asRecord, idParam, optionalStr, str } from '../../lib/validate.js';
import { requireAnyPermission, requirePermission } from '../../middleware/auth.js';

export const rolesRouter = Router();

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (!slug) throw badRequest('slug is invalid');
  return slug.slice(0, 40);
}

function isUniqueConflict(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002',
  );
}

function permissionKeys(value: unknown): string[] {
  if (!Array.isArray(value)) throw badRequest('permissionKeys must be an array');
  const keys = [...new Set(value.map((item) => str(item, 'permissionKeys', { max: 60 })))];
  for (const key of keys) {
    if (!PERMISSION_KEYS.includes(key)) throw badRequest(`Unknown permission ${key}`);
  }
  return keys;
}

async function permissionIds(keys: string[]): Promise<string[]> {
  if (keys.length === 0) return [];
  const rows = await prisma().permission.findMany({
    where: { key: { in: keys } },
    select: { id: true, key: true },
  });
  if (rows.length !== keys.length) throw badRequest('One or more permissions are invalid');
  return rows.map((row) => row.id);
}

function mapRole(role: {
  id: string;
  slug: string;
  name: string;
  nameUr: string;
  isSystem: boolean;
  isAdmin: boolean;
  permissions: Array<{ permission: { key: string } }>;
  _count?: { users: number };
}) {
  return {
    id: role.id,
    slug: role.slug,
    name: role.name,
    nameUr: role.nameUr,
    isSystem: role.isSystem,
    isAdmin: role.isAdmin,
    permissionKeys: role.isAdmin
      ? [...PERMISSION_KEYS]
      : role.permissions.map((item) => item.permission.key),
    userCount: role._count?.users ?? 0,
  };
}

const roleInclude = {
  permissions: { include: { permission: { select: { key: true } } } },
  _count: { select: { users: true } },
} as const;

rolesRouter.get(
  '/permissions',
  requireAnyPermission('roles', 'users'),
  asyncHandler(async (_req, res) => {
    const permissions = await prisma().permission.findMany({
      orderBy: [{ sortOrder: 'asc' }, { key: 'asc' }],
    });
    res.json({ permissions });
  }),
);

rolesRouter.get(
  '/',
  requireAnyPermission('roles', 'users'),
  asyncHandler(async (_req, res) => {
    const roles = await prisma().role.findMany({
      orderBy: { name: 'asc' },
      include: roleInclude,
    });
    res.json({ roles: roles.map(mapRole) });
  }),
);

rolesRouter.post(
  '/',
  requirePermission('roles'),
  requirePermission('roles.write'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const name = str(body.name, 'name', { max: 60 });
    const slug = slugify(typeof body.slug === 'string' && body.slug ? body.slug : name);
    if (slug === 'admin') throw conflict('admin is a reserved role');
    const keys = permissionKeys(body.permissionKeys ?? []);
    const ids = await permissionIds(keys);

    try {
      const role = await prisma().role.create({
        data: {
          id: newId('role'),
          slug,
          name,
          nameUr: optionalStr(body.nameUr, 'nameUr', 60),
          isSystem: false,
          isAdmin: false,
          permissions: {
            create: ids.map((permissionId) => ({ permissionId })),
          },
        },
        include: roleInclude,
      });
      await invalidateCatalogs('users');
      res.status(201).json({ role: mapRole(role) });
    } catch (err) {
      if (isUniqueConflict(err)) throw conflict('A role with this name already exists');
      throw err;
    }
  }),
);

rolesRouter.patch(
  '/:id',
  requirePermission('roles'),
  requirePermission('roles.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    const current = await prisma().role.findUnique({ where: { id } });
    if (!current) throw notFound('Role not found');
    if (current.isAdmin) throw conflict('Admin role permissions cannot be reduced');

    const keys = body.permissionKeys == null ? null : permissionKeys(body.permissionKeys);
    const ids = keys ? await permissionIds(keys) : null;

    const role = await prisma().$transaction(async (tx) => {
      if (ids) {
        await tx.rolePermission.deleteMany({ where: { roleId: id } });
        if (ids.length > 0) {
          await tx.rolePermission.createMany({
            data: ids.map((permissionId) => ({ roleId: id, permissionId })),
          });
        }
      }
      return tx.role.update({
        where: { id },
        data: {
          name: body.name == null ? current.name : str(body.name, 'name', { max: 60 }),
          nameUr:
            body.nameUr == null ? current.nameUr : optionalStr(body.nameUr, 'nameUr', 60),
        },
        include: roleInclude,
      });
    });

    await invalidateRoleUsers(id);
    res.json({ role: mapRole(role) });
  }),
);

rolesRouter.delete(
  '/:id',
  requirePermission('roles'),
  requirePermission('roles.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const current = await prisma().role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!current) throw notFound('Role not found');
    if (current.isSystem) throw conflict('System roles cannot be deleted');
    if (current._count.users > 0) throw conflict('Role is assigned to users');
    await prisma().role.delete({ where: { id } });
    res.json({ ok: true });
  }),
);
