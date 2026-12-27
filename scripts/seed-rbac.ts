import 'dotenv/config';
import { hashPin } from '../src/lib/crypto.js';
import { DEFAULT_ROLES, PERMISSIONS } from '../src/lib/permissions.js';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const db = prisma();

  for (const permission of PERMISSIONS) {
    await db.permission.upsert({
      where: { key: permission.key },
      create: {
        id: `perm-${permission.key}`,
        key: permission.key,
        name: permission.name,
        nameUr: permission.nameUr,
        kind: permission.kind,
        groupKey: permission.groupKey,
        sortOrder: permission.sortOrder,
      },
      update: {
        name: permission.name,
        nameUr: permission.nameUr,
        kind: permission.kind,
        groupKey: permission.groupKey,
        sortOrder: permission.sortOrder,
      },
    });
  }

  const permissionRows = await db.permission.findMany({
    select: { id: true, key: true },
  });
  const permissionId = new Map(permissionRows.map((row) => [row.key, row.id]));

  for (const role of DEFAULT_ROLES) {
    await db.role.upsert({
      where: { id: role.id },
      create: {
        id: role.id,
        slug: role.slug,
        name: role.name,
        nameUr: role.nameUr,
        isSystem: role.isSystem,
        isAdmin: role.isAdmin,
      },
      update: {
        name: role.name,
        nameUr: role.nameUr,
        isSystem: role.isSystem,
        isAdmin: role.isAdmin,
      },
    });

    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    const ids = role.permissions
      .map((key) => permissionId.get(key))
      .filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      await db.rolePermission.createMany({
        data: ids.map((id) => ({ roleId: role.id, permissionId: id })),
      });
    }
  }

  const userCount = await db.user.count();
  if (userCount === 0) {
    const adminPin = process.env.ADMIN_PIN?.trim() ?? '';
    if (!/^\d{4,8}$/.test(adminPin)) {
      throw new Error('Set ADMIN_PIN to a 4-8 digit PIN before creating the first admin user');
    }
    await db.user.create({
      data: {
        id: 'u-admin',
        name: 'Shop Admin',
        phone: '',
        pinHash: await hashPin(adminPin),
        roleId: 'role-admin',
        active: true,
      },
    });
    console.log('Created first admin user u-admin.');
  }

  console.log('RBAC seed complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
