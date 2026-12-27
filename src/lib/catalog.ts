import { CacheKeys, cached, currentGen } from './cache.js';
import { prisma } from './prisma.js';
import {
  mapAccount,
  mapCustomer,
  mapExpense,
  mapProduct,
  mapProduction,
  mapPurchase,
  mapRecipe,
  mapSale,
  mapVendor,
} from './shop-map.js';
import { num } from './num.js';

export async function listProducts() {
  const gen = await currentGen('products');
  return cached(CacheKeys.catalog('products', gen), 60, async () => {
    const rows = await prisma().product.findMany({ orderBy: { name: 'asc' } });
    return rows.map(mapProduct);
  });
}

export async function listCustomers() {
  const gen = await currentGen('customers');
  return cached(CacheKeys.catalog('customers', gen), 45, async () => {
    const rows = await prisma().customer.findMany({ orderBy: { name: 'asc' } });
    return rows.map(mapCustomer);
  });
}

export async function listVendors() {
  const gen = await currentGen('vendors');
  return cached(CacheKeys.catalog('vendors', gen), 45, async () => {
    const rows = await prisma().vendor.findMany({ orderBy: { name: 'asc' } });
    return rows.map(mapVendor);
  });
}

export async function listAccounts() {
  const gen = await currentGen('accounts');
  return cached(CacheKeys.catalog('accounts', gen), 45, async () => {
    const rows = await prisma().account.findMany({ orderBy: { name: 'asc' } });
    return rows.map(mapAccount);
  });
}

export async function listMappedExpenses(limit = 50) {
  const rows = await prisma().expense.findMany({
    where: { amount: { gt: 0 } },
    orderBy: { spentAt: 'desc' },
    take: limit,
  });
  if (rows.length === 0) return [];
  const txns = await prisma().shopTransaction.findMany({
    where: {
      type: 'EXPENSE',
      status: 'POSTED',
      refType: 'expense',
      refId: { in: rows.map((row) => row.id) },
    },
  });
  const byRef = new Map(txns.map((txn) => [txn.refId, txn]));
  return rows.map((row) => mapExpense(row, byRef.get(row.id)));
}

export async function listMappedProduction(limit = 50) {
  const rows = await prisma().productionRun.findMany({
    orderBy: { producedAt: 'desc' },
    take: limit,
  });
  if (rows.length === 0) return [];
  const moves = await prisma().batchMove.findMany({
    where: {
      refId: { in: rows.map((row) => row.id) },
      reason: 'PRODUCTION',
      direction: 'IN',
    },
  });
  const batchByRun = new Map(moves.map((move) => [move.refId, move.batchId]));
  return rows.map((row) => ({
    ...mapProduction(row),
    batchId: batchByRun.get(row.id) ?? null,
  }));
}

export function counterProducts<
  T extends { id: string; type: string; salePrice: number; parentId?: string | null },
>(products: T[]) {
  const parentsWithSizes = new Set(
    products.filter((row) => row.parentId).map((row) => row.parentId as string),
  );
  return products.filter((row) => {
    if (row.type === 'RAW_MATERIAL') return false;
    if (row.salePrice > 0) return true;
    return parentsWithSizes.has(row.id);
  });
}

export async function listMappedSales(
  limit = 50,
  soldByUserId?: string,
  customerId?: string,
) {
  const where = {
    ...(soldByUserId ? { soldByUserId } : {}),
    ...(customerId ? { customerId } : {}),
  };
  const sales = await prisma().sale.findMany({
    where: Object.keys(where).length ? where : undefined,
    include: { lines: true, payments: true },
    orderBy: { soldAt: 'desc' },
    take: limit,
  });
  if (sales.length === 0) return [];

  const returns = await prisma().shopTransaction.findMany({
    where: {
      type: 'SALE_RETURN',
      status: 'POSTED',
      refType: 'sale',
      refId: { in: sales.map((row) => row.id) },
    },
    include: { lines: true },
  });

  const returnedQty = new Map<string, number>();
  const returnedTotal = new Map<string, number>();
  const returnedCash = new Map<string, number>();
  const returnCredit = new Map<string, number>();
  for (const txn of returns) {
    returnedTotal.set(txn.refId, (returnedTotal.get(txn.refId) ?? 0) + txn.amount);
    returnedCash.set(txn.refId, (returnedCash.get(txn.refId) ?? 0) + txn.paid);
    returnCredit.set(txn.refId, (returnCredit.get(txn.refId) ?? 0) + txn.remaining);
    for (const line of txn.lines) {
      const key = `${txn.refId}:${line.productId}`;
      returnedQty.set(key, (returnedQty.get(key) ?? 0) + num(line.qty));
    }
  }

  return sales.map((row) => {
    const mapped = mapSale(row);
    const returned = returnedTotal.get(row.id) ?? 0;
    const creditCut = returnCredit.get(row.id) ?? 0;
    return {
      ...mapped,
      returnedTotal: returned,
      returnedCash: returnedCash.get(row.id) ?? 0,
      returnedCredit: creditCut,
      creditLeft: Math.max(0, row.total - row.paid - creditCut),
      lines: mapped.lines.map((line) => {
        const qtyBack = returnedQty.get(`${row.id}:${line.productId}`) ?? 0;
        return {
          ...line,
          returnedQty: qtyBack,
          qtyReturnable: Math.max(0, line.qty - qtyBack),
        };
      }),
    };
  });
}

export async function listMappedPurchases(limit = 50) {
  const purchases = await prisma().purchase.findMany({
    include: { lines: true },
    orderBy: { purchasedAt: 'desc' },
    take: limit,
  });
  if (purchases.length === 0) return [];

  const vendorIds = [...new Set(purchases.map((row) => row.vendorId))];
  const vendorPurchases = await prisma().purchase.findMany({
    where: { vendorId: { in: vendorIds } },
    orderBy: { purchasedAt: 'asc' },
  });
  const [vendors, returns, payments] = await Promise.all([
    prisma().vendor.findMany({ where: { id: { in: vendorIds } } }),
    prisma().shopTransaction.findMany({
      where: {
        type: 'PURCHASE_RETURN',
        status: 'POSTED',
        refType: 'purchase',
        refId: { in: vendorPurchases.map((row) => row.id) },
      },
      include: { lines: true },
    }),
    prisma().shopTransaction.findMany({
      where: { type: 'VENDOR_PAYMENT', status: 'POSTED', vendorId: { in: vendorIds } },
      orderBy: { occurredAt: 'asc' },
    }),
  ]);

  const vendorById = new Map(vendors.map((row) => [row.id, row]));
  const returnCredit = new Map<string, number>();
  const returnedQty = new Map<string, number>();
  for (const txn of returns) {
    returnCredit.set(txn.refId, (returnCredit.get(txn.refId) ?? 0) + txn.remaining);
    for (const line of txn.lines) {
      const key = `${txn.refId}:${line.productId}`;
      returnedQty.set(key, (returnedQty.get(key) ?? 0) + num(line.qty));
    }
  }

  const creditLeft = new Map<string, number>();
  for (const vendorId of vendorIds) {
    const bills = vendorPurchases.filter((row) => row.vendorId === vendorId);
    const openingLeft = vendorById.get(vendorId)?.openingBalance ?? 0;
    const remaining = bills.map((bill) =>
      Math.max(0, bill.total - bill.paid - (returnCredit.get(bill.id) ?? 0)),
    );
    let payLeft = payments
      .filter((txn) => txn.vendorId === vendorId)
      .reduce((sum, txn) => sum + txn.amount, 0);
    const openingCut = Math.min(openingLeft, payLeft);
    payLeft -= openingCut;
    remaining.forEach((value, index) => {
      const cut = Math.min(value, payLeft);
      remaining[index] = value - cut;
      payLeft -= cut;
    });
    bills.forEach((bill, index) => creditLeft.set(bill.id, remaining[index] ?? 0));
  }

  return purchases.map((row) => {
    const mapped = mapPurchase(row);
    return {
      ...mapped,
      creditLeft: creditLeft.get(row.id) ?? Math.max(0, row.total - row.paid),
      lines: mapped.lines.map((line) => {
        const returned = returnedQty.get(`${row.id}:${line.productId}`) ?? 0;
        return {
          ...line,
          returnedQty: returned,
          qtyReturnable: Math.max(0, line.qty - returned),
        };
      }),
    };
  });
}

export async function listRecipes() {
  const gen = await currentGen('recipes');
  return cached(CacheKeys.catalog('recipes', gen), 90, async () => {
    const rows = await prisma().recipe.findMany({
      orderBy: { name: 'asc' },
      include: { ingredients: true },
    });
    return rows.map(mapRecipe);
  });
}

export async function listUsers() {
  const { toAuthUser } = await import('./rbac.js');
  const rows = await prisma().user.findMany({
    orderBy: { name: 'asc' },
    include: {
      role: {
        include: { permissions: { include: { permission: { select: { key: true } } } } },
      },
    },
  });
  return rows.map((row) => {
    const user = toAuthUser(row);
    return {
      id: user.id,
      name: user.name,
      phone: user.phone,
      roleId: user.role.id,
      role: user.role,
      active: user.active,
    };
  });
}
