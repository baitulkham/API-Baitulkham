import { hasFirebase, env } from '../config/env.js';
import { prisma } from './prisma.js';
import { num } from './num.js';

type MessagingLike = {
  sendEachForMulticast: (message: {
    tokens: string[];
    notification: { title: string; body: string };
    data?: Record<string, string>;
  }) => Promise<{ responses: Array<{ success: boolean }> }>;
};

let messaging: MessagingLike | null | undefined;

async function getMessagingClient(): Promise<MessagingLike | null> {
  if (messaging !== undefined) return messaging;
  if (!hasFirebase()) {
    messaging = null;
    return messaging;
  }

  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getMessaging } = await import('firebase-admin/messaging');
  if (getApps().length === 0) {
    initializeApp({
      credential: cert({
        projectId: env.firebase.projectId!,
        clientEmail: env.firebase.clientEmail!,
        privateKey: env.firebase.privateKey!,
      }),
    });
  }
  messaging = getMessaging();
  return messaging;
}

export async function saveDeviceToken(
  userId: string,
  token: string,
  platform: string,
): Promise<void> {
  await prisma().deviceToken.upsert({
    where: { token },
    create: { token, userId, platform },
    update: { userId, platform },
  });
}

export async function notifyPermission(
  permission: string,
  title: string,
  body: string,
  data: Record<string, string> = {},
): Promise<void> {
  const fcm = await getMessagingClient();
  if (!fcm) return;

  const users = await prisma().user.findMany({
    where: {
      active: true,
      OR: [
        { role: { isAdmin: true } },
        { role: { permissions: { some: { permission: { key: permission } } } } },
      ],
    },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return;

  const rows = await prisma().deviceToken.findMany({
    where: { userId: { in: ids } },
    select: { token: true },
  });
  const tokens = [...new Set(rows.map((r) => r.token))];
  if (tokens.length === 0) return;

  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    await fcm.sendEachForMulticast({
      tokens: chunk,
      notification: { title, body },
      data,
    });
  }
}

export async function notifyLowStock(): Promise<void> {
  const rows = await prisma().product.findMany();
  const items = rows
    .filter((p) => num(p.qtyOnHand) <= num(p.lowStockAt))
    .map((p) => ({ name: p.name, qty_on_hand: num(p.qtyOnHand), unit: p.unit }));
  if (items.length === 0) return;
  const preview = items
    .slice(0, 3)
    .map((p) => `${p.name} (${p.qty_on_hand} ${p.unit})`)
    .join(', ');
  await notifyPermission(
    'inventory',
    'Low stock — Bait ul Hamd',
    items.length > 3 ? `${preview} +${items.length - 3} more` : preview,
    { type: 'low_stock', count: String(items.length) },
  );
}
