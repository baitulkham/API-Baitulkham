import { cacheDel, CacheKeys, currentGen, cached, invalidateCatalogs } from './cache.js';
import { prisma } from './prisma.js';
import type { AuthUser } from '../types/domain.js';

const userInclude = {
  role: {
    include: {
      permissions: {
        include: { permission: { select: { key: true } } },
      },
    },
  },
} as const;

export function toAuthUser(row: {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  tokenVersion: number;
  role: {
    id: string;
    slug: string;
    name: string;
    nameUr: string;
    isAdmin: boolean;
    permissions: Array<{ permission: { key: string } }>;
  };
}): AuthUser {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    active: row.active,
    tokenVersion: row.tokenVersion,
    role: {
      id: row.role.id,
      slug: row.role.slug,
      name: row.role.name,
      nameUr: row.role.nameUr,
      isAdmin: row.role.isAdmin,
    },
    permissions: row.role.isAdmin
      ? ['*']
      : row.role.permissions.map((item) => item.permission.key),
  };
}

export async function loadAuthUser(id: string): Promise<AuthUser | null> {
  const cachedUser = await cached(CacheKeys.user(id), 45, async () => {
    const row = await prisma().user.findUnique({
      where: { id },
      include: userInclude,
    });
    return row ? toAuthUser(row) : null;
  });
  return cachedUser;
}

export async function invalidateAuthUser(id: string): Promise<void> {
  await cacheDel(CacheKeys.user(id));
}

export async function invalidateRoleUsers(roleId: string): Promise<void> {
  const users = await prisma().user.findMany({
    where: { roleId },
    select: { id: true },
  });
  await Promise.all(users.map((user) => cacheDel(CacheKeys.user(user.id))));
  await invalidateCatalogs('users');
}

export async function listLoginUsers() {
  const gen = await currentGen('users');
  return cached(CacheKeys.loginUsers(gen), 30, async () => {
    const users = await prisma().user.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        role: { select: { slug: true, name: true, nameUr: true } },
      },
    });
    return users.map((user) => ({
      id: user.id,
      name: user.name,
      role: user.role.slug,
      roleName: user.role.name,
      roleNameUr: user.role.nameUr,
    }));
  });
}

export function publicUser(user: AuthUser) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone,
    active: user.active,
    role: user.role,
    permissions: user.permissions,
    menu: user.role.isAdmin
      ? undefined
      : user.permissions.filter((key) => !key.includes('.')),
  };
}
