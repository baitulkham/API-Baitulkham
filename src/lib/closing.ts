import { conflict } from './errors.js';
import { newId } from './ids.js';
import { prisma } from './prisma.js';
import { shopDayBounds } from './shop-day.js';

function cashDelta(open: number | null, close: number | null) {
  if (open == null || close == null) return 0;
  return close - open;
}

export async function isShopDayClosed(day = shopDayBounds().day) {
  const row = await prisma().dayClose.findUnique({ where: { day } });
  return row?.status === 'CLOSED';
}

export async function assertShopDayOpen() {
  if (await isShopDayClosed()) {
    throw conflict('Shop day is closed');
  }
}

export async function dayCloseSummary(day = shopDayBounds().day) {
  const start = new Date(`${day}T00:00:00+05:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const cashAccounts = await prisma().account.findMany({
    where: { type: 'CASH', active: true },
  });
  const cashIds = cashAccounts.map((row) => row.id);

  let openingCash = 0;
  for (const account of cashAccounts) {
    const last = await prisma().shopTransaction.findFirst({
      where: {
        accountId: account.id,
        status: 'POSTED',
        occurredAt: { lt: start },
        accountClosingBalance: { not: null },
      },
      orderBy: { occurredAt: 'desc' },
    });
    if (last?.accountClosingBalance != null) {
      openingCash += last.accountClosingBalance;
      continue;
    }
    const today = await prisma().shopTransaction.findMany({
      where: {
        accountId: account.id,
        status: 'POSTED',
        occurredAt: { gte: start, lt: end },
      },
    });
    const net = today.reduce(
      (sum, txn) => sum + cashDelta(txn.accountOpeningBalance, txn.accountClosingBalance),
      0,
    );
    openingCash += account.balance - net;
  }

  const txns = cashIds.length
    ? await prisma().shopTransaction.findMany({
        where: {
          accountId: { in: cashIds },
          status: 'POSTED',
          occurredAt: { gte: start, lt: end },
        },
      })
    : [];

  let cashSales = 0;
  let collections = 0;
  let purchases = 0;
  let expenses = 0;
  let supplierPays = 0;
  let drawings = 0;
  let otherIn = 0;
  let otherOut = 0;

  for (const txn of txns) {
    const delta = cashDelta(txn.accountOpeningBalance, txn.accountClosingBalance);
    if (txn.type === 'SALE') cashSales += Math.max(0, delta);
    else if (txn.type === 'CUSTOMER_PAYMENT') collections += Math.max(0, delta);
    else if (txn.type === 'PURCHASE') purchases += Math.max(0, -delta);
    else if (txn.type === 'EXPENSE') expenses += Math.max(0, -delta);
    else if (txn.type === 'VENDOR_PAYMENT') supplierPays += Math.max(0, -delta);
    else if (txn.type === 'OWNER_DRAWING') drawings += Math.max(0, -delta);
    else if (delta > 0) otherIn += delta;
    else if (delta < 0) otherOut += -delta;
  }

  const expectedCash =
    openingCash + cashSales + collections + otherIn - purchases - expenses - supplierPays - drawings - otherOut;

  const saved = await prisma().dayClose.findUnique({ where: { day } });
  return {
    day,
    closed: saved?.status === 'CLOSED',
    openingCash,
    cashSales,
    collections,
    purchases,
    expenses,
    supplierPays,
    drawings,
    otherIn,
    otherOut,
    expectedCash,
    countedCash: saved?.countedCash ?? expectedCash,
    difference: saved?.difference ?? 0,
    note: saved?.note ?? '',
    closedAt: saved?.closedAt?.toISOString() ?? null,
    cashOnHand: cashAccounts.reduce((sum, row) => sum + row.balance, 0),
  };
}

export async function closeShopDay(input: {
  countedCash: number;
  note: string;
  userId: string;
}) {
  const summary = await dayCloseSummary();
  if (summary.closed) throw conflict('Shop day is already closed');
  const difference = input.countedCash - summary.expectedCash;
  const existing = await prisma().dayClose.findUnique({ where: { day: summary.day } });
  const data = {
    status: 'CLOSED' as const,
    openingCash: summary.openingCash,
    cashSales: summary.cashSales,
    collections: summary.collections,
    purchases: summary.purchases,
    expenses: summary.expenses,
    supplierPays: summary.supplierPays,
    drawings: summary.drawings,
    otherIn: summary.otherIn,
    otherOut: summary.otherOut,
    expectedCash: summary.expectedCash,
    countedCash: input.countedCash,
    difference,
    note: input.note,
    closedAt: new Date(),
    closedByUserId: input.userId,
    reopenedAt: null,
    reopenedByUserId: null,
  };
  if (existing) {
    await prisma().dayClose.update({ where: { day: summary.day }, data });
  } else {
    await prisma().dayClose.create({
      data: { id: newId('day'), day: summary.day, ...data },
    });
  }
  return dayCloseSummary();
}

export async function reopenShopDay(userId: string) {
  const { day } = shopDayBounds();
  const existing = await prisma().dayClose.findUnique({ where: { day } });
  if (!existing || existing.status !== 'CLOSED') {
    throw conflict('Shop day is not closed');
  }
  await prisma().dayClose.update({
    where: { day },
    data: {
      status: 'REOPENED',
      reopenedAt: new Date(),
      reopenedByUserId: userId,
    },
  });
  return dayCloseSummary();
}
