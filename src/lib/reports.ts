import { env } from '../config/env.js';
import { badRequest } from './errors.js';
import { num } from './num.js';
import { prisma } from './prisma.js';
import { shopDayBounds } from './shop-day.js';
import { hasPermission, type AuthUser } from '../types/domain.js';

type Lot = { at: Date; amount: number };

type Aging = { d0to7: number; d8to30: number; d30plus: number };

function shopDayOf(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.shopTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function parseDay(value: unknown, fallback: string) {
  if (value == null || value === '') return fallback;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw badRequest('from and to must be YYYY-MM-DD');
  }
  return value;
}

export function reportRange(fromRaw: unknown, toRaw: unknown) {
  const today = shopDayBounds().day;
  const monthStart = `${today.slice(0, 8)}01`;
  const from = parseDay(fromRaw, monthStart);
  const to = parseDay(toRaw, today);
  const start = new Date(`${from}T00:00:00+05:00`);
  const end = new Date(new Date(`${to}T00:00:00+05:00`).getTime() + 24 * 60 * 60 * 1000);
  if (!(start.getTime() < end.getTime())) throw badRequest('from must be on or before to');
  return { from, to, start, end };
}

function take(lots: Lot[], amount: number) {
  let left = Math.max(0, amount);
  while (left > 0 && lots.length > 0) {
    const lot = lots[0]!;
    const use = Math.min(lot.amount, left);
    lot.amount -= use;
    left -= use;
    if (lot.amount <= 0) lots.shift();
  }
}

function ageLots(lots: Lot[], asOf: Date): Aging {
  const aging: Aging = { d0to7: 0, d8to30: 0, d30plus: 0 };
  for (const lot of lots) {
    if (lot.amount <= 0) continue;
    const days = Math.max(0, Math.floor((asOf.getTime() - lot.at.getTime()) / 86_400_000));
    if (days <= 7) aging.d0to7 += lot.amount;
    else if (days <= 30) aging.d8to30 += lot.amount;
    else aging.d30plus += lot.amount;
  }
  return aging;
}

function reconcile(lots: Lot[], balance: number, fallbackAt: Date) {
  const open = lots.reduce((sum, lot) => sum + lot.amount, 0);
  if (balance > open) lots.push({ at: fallbackAt, amount: balance - open });
  else if (balance < open) take(lots, open - balance);
}

function addName(
  map: Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>,
  id: string,
  name: string,
  nameUr: string,
  total: number,
  qty = 0,
  count = 1,
) {
  const row = map.get(id) ?? { id, name, nameUr, total: 0, qty: 0, count: 0 };
  row.total += total;
  row.qty += qty;
  row.count += count;
  map.set(id, row);
}

function sortedRows(
  map: Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>,
) {
  return [...map.values()].sort((a, b) => b.total - a.total || b.qty - a.qty);
}

export async function ownerReport(user: AuthUser, fromRaw: unknown, toRaw: unknown) {
  const { from, to, start, end } = reportRange(fromRaw, toRaw);
  const viewAll = hasPermission(user, 'sales.view_all');
  const saleWhere = {
    soldAt: { gte: start, lt: end },
    ...(viewAll ? {} : { soldByUserId: user.id }),
  };

  const [sales, saleReturns, expenses, products, customers, vendors, accounts, users, moves, txns] =
    await Promise.all([
      prisma().sale.findMany({
        where: saleWhere,
        include: { lines: true, payments: true, soldBy: true },
        orderBy: { soldAt: 'asc' },
      }),
      prisma().shopTransaction.findMany({
        where: {
          type: 'SALE_RETURN',
          status: 'POSTED',
          occurredAt: { gte: start, lt: end },
          ...(viewAll ? {} : { createdByUserId: user.id }),
        },
        include: { lines: true },
      }),
      viewAll
        ? prisma().expense.findMany({
            where: { spentAt: { gte: start, lt: end } },
            orderBy: { spentAt: 'desc' },
          })
        : Promise.resolve([]),
      prisma().product.findMany(),
      viewAll ? prisma().customer.findMany({ orderBy: { name: 'asc' } }) : Promise.resolve([]),
      viewAll ? prisma().vendor.findMany({ orderBy: { name: 'asc' } }) : Promise.resolve([]),
      prisma().account.findMany({ orderBy: { name: 'asc' } }),
      prisma().user.findMany({ select: { id: true, name: true } }),
      viewAll
        ? prisma().stockMove.findMany({
            where: { movedAt: { gte: start, lt: end } },
            include: { product: true },
            orderBy: { movedAt: 'desc' },
            take: 80,
          })
        : Promise.resolve([]),
      viewAll
        ? prisma().shopTransaction.findMany({
            where: {
              status: 'POSTED',
              OR: [{ customerId: { not: null } }, { vendorId: { not: null } }],
            },
            orderBy: { occurredAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);

  const productById = new Map(products.map((row) => [row.id, row]));
  const userById = new Map(users.map((row) => [row.id, row.name]));
  const accountById = new Map(accounts.map((row) => [row.id, row]));

  const returnTotal = saleReturns.reduce((sum, txn) => sum + txn.amount, 0);
  const salesTotal = Math.max(0, sales.reduce((sum, sale) => sum + sale.total, 0) - returnTotal);
  const salesPaid = sales.reduce((sum, sale) => sum + sale.paid, 0);
  const salesCredit = sales.reduce((sum, sale) => sum + Math.max(0, sale.total - sale.paid), 0);

  let cogs = 0;
  for (const sale of sales) {
    for (const line of sale.lines) {
      cogs += (productById.get(line.productId)?.costPrice ?? 0) * num(line.qty);
    }
  }
  for (const txn of saleReturns) {
    for (const line of txn.lines) {
      cogs -= (productById.get(line.productId)?.costPrice ?? 0) * num(line.qty);
    }
  }
  cogs = Math.max(0, Math.round(cogs));
  const expenseTotal = expenses.reduce((sum, row) => sum + row.amount, 0);
  const profit = salesTotal - cogs - expenseTotal;

  const byDay = new Map<string, { day: string; total: number; count: number }>();
  const byMonth = new Map<string, { month: string; total: number; count: number }>();
  const byEmployee = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const byCustomer = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const byProduct = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const byCategory = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const byCustomerProfit = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const byMethod = new Map<string, { id: string; name: string; nameUr: string; total: number; qty: number; count: number }>();
  const soldQty = new Map<string, number>();

  for (const sale of sales) {
    const day = shopDayOf(sale.soldAt);
    const month = day.slice(0, 7);
    const dayRow = byDay.get(day) ?? { day, total: 0, count: 0 };
    dayRow.total += sale.total;
    dayRow.count += 1;
    byDay.set(day, dayRow);
    const monthRow = byMonth.get(month) ?? { month, total: 0, count: 0 };
    monthRow.total += sale.total;
    monthRow.count += 1;
    byMonth.set(month, monthRow);

    const employeeId = sale.soldByUserId ?? 'unknown';
    addName(byEmployee, employeeId, sale.soldBy?.name ?? userById.get(employeeId) ?? 'Staff', '', sale.total);
    addName(byCustomer, sale.customerId ?? 'walk-in', sale.customerName || 'Walk-in', '', sale.total);
    let saleCogs = 0;
    for (const line of sale.lines) {
      saleCogs += (productById.get(line.productId)?.costPrice ?? 0) * num(line.qty);
    }
    addName(
      byCustomerProfit,
      sale.customerId ?? 'walk-in',
      sale.customerName || 'Walk-in',
      '',
      sale.total - Math.round(saleCogs),
    );

    const payments =
      sale.payments.length > 0
        ? sale.payments
        : sale.accountId && sale.paid > 0
          ? [{ accountId: sale.accountId, amount: sale.paid }]
          : [];
    for (const pay of payments) {
      const account = accountById.get(pay.accountId);
      addName(
        byMethod,
        pay.accountId,
        account?.name ?? 'Account',
        account?.nameUr ?? '',
        pay.amount,
        0,
        1,
      );
    }
    if (sale.total - sale.paid > 0) {
      addName(byMethod, 'udhaar', 'Udhaar', 'ادھار', sale.total - sale.paid);
    }

    for (const line of sale.lines) {
      const product = productById.get(line.productId);
      const qty = num(line.qty);
      const lineTotal = Math.max(0, Math.round(qty * line.unitPrice) - (line.discount ?? 0));
      soldQty.set(line.productId, (soldQty.get(line.productId) ?? 0) + qty);
      addName(
        byProduct,
        line.productId,
        product?.name ?? line.productId,
        product?.nameUr ?? '',
        lineTotal,
        qty,
        1,
      );
      const segment = product?.segment ?? 'ACCESSORY';
      addName(byCategory, segment, segment, '', lineTotal, qty, 1);
    }
  }

  for (const txn of saleReturns) {
    const day = shopDayOf(txn.occurredAt);
    const month = day.slice(0, 7);
    const dayRow = byDay.get(day);
    if (dayRow) dayRow.total = Math.max(0, dayRow.total - txn.amount);
    const monthRow = byMonth.get(month);
    if (monthRow) monthRow.total = Math.max(0, monthRow.total - txn.amount);
    for (const line of txn.lines) {
      soldQty.set(line.productId, (soldQty.get(line.productId) ?? 0) - num(line.qty));
    }
  }

  const asOf = new Date(end.getTime() - 1);
  const customerTxns = new Map<string, typeof txns>();
  const vendorTxns = new Map<string, typeof txns>();
  for (const txn of txns) {
    if (txn.customerId) {
      const list = customerTxns.get(txn.customerId) ?? [];
      list.push(txn);
      customerTxns.set(txn.customerId, list);
    }
    if (txn.vendorId) {
      const list = vendorTxns.get(txn.vendorId) ?? [];
      list.push(txn);
      vendorTxns.set(txn.vendorId, list);
    }
  }

  const customerOutstanding = customers
    .filter((row) => row.balance > 0)
    .map((row) => {
      const lots: Lot[] = [];
      for (const txn of customerTxns.get(row.id) ?? []) {
        if (txn.type === 'CUSTOMER_OPENING' && txn.amount > 0) lots.push({ at: txn.occurredAt, amount: txn.amount });
        if (txn.type === 'SALE' && txn.amount > 0 && txn.remaining > 0) {
          lots.push({ at: txn.occurredAt, amount: txn.remaining });
        }
        if (txn.type === 'CUSTOMER_PAYMENT') take(lots, txn.amount);
        if (txn.type === 'SALE_RETURN') take(lots, txn.remaining || txn.amount);
      }
      reconcile(lots, row.balance, row.createdAt);
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        balance: row.balance,
        aging: ageLots(lots, asOf),
      };
    })
    .sort((a, b) => b.balance - a.balance);

  const vendorOutstanding = vendors
    .filter((row) => row.balance > 0)
    .map((row) => {
      const lots: Lot[] = [];
      for (const txn of vendorTxns.get(row.id) ?? []) {
        if (txn.type === 'VENDOR_OPENING' && txn.amount > 0) lots.push({ at: txn.occurredAt, amount: txn.amount });
        if (txn.type === 'PURCHASE' && txn.remaining > 0) lots.push({ at: txn.occurredAt, amount: txn.remaining });
        if (txn.type === 'VENDOR_PAYMENT') take(lots, txn.amount);
        if (txn.type === 'PURCHASE_RETURN') take(lots, txn.remaining || txn.amount);
      }
      reconcile(lots, row.balance, row.createdAt);
      return {
        id: row.id,
        name: row.name,
        phone: row.phone,
        balance: row.balance,
        aging: ageLots(lots, asOf),
      };
    })
    .sort((a, b) => b.balance - a.balance);

  const stock = products.map((row) => ({
    id: row.id,
    name: row.name,
    nameUr: row.nameUr,
    sku: row.sku,
    segment: row.segment,
    type: row.type,
    unit: row.unit,
    qtyOnHand: num(row.qtyOnHand),
    lowStockAt: num(row.lowStockAt),
    costPrice: row.costPrice,
    value: Math.round(num(row.qtyOnHand) * row.costPrice),
  }));

  const fastItems = [...soldQty.entries()]
    .filter(([, qty]) => qty > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, qty]) => {
      const product = productById.get(id);
      return {
        id,
        name: product?.name ?? id,
        nameUr: product?.nameUr ?? '',
        qty,
        total: byProduct.get(id)?.total ?? 0,
      };
    });

  const slowItems = products
    .filter((row) => row.type !== 'RAW_MATERIAL' && num(row.qtyOnHand) > 0 && (soldQty.get(row.id) ?? 0) <= 0)
    .map((row) => ({
      id: row.id,
      name: row.name,
      nameUr: row.nameUr,
      qtyOnHand: num(row.qtyOnHand),
      value: Math.round(num(row.qtyOnHand) * row.costPrice),
    }))
    .slice(0, 30);

  return {
    from,
    to,
    summary: {
      salesTotal,
      salesCount: sales.length,
      salesPaid,
      salesCredit,
      returnTotal,
      cogs,
      expenses: expenseTotal,
      profit,
      receivables: customers.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
      payables: vendors.reduce((sum, row) => sum + Math.max(0, row.balance), 0),
      stockValue: stock.reduce((sum, row) => sum + row.value, 0),
    },
    sales: {
      byDay: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
      byMonth: [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month)),
      byEmployee: sortedRows(byEmployee),
      byCustomer: sortedRows(byCustomer),
      byCustomerProfit: sortedRows(byCustomerProfit),
      byProduct: sortedRows(byProduct),
      byCategory: sortedRows(byCategory),
      byMethod: sortedRows(byMethod),
    },
    expenses: expenses.map((row) => ({
      id: row.id,
      date: row.spentAt.toISOString(),
      category: row.category,
      amount: row.amount,
      note: row.note,
      accountId: row.accountId,
    })),
    customers: customerOutstanding,
    vendors: vendorOutstanding,
    stock: {
      current: stock,
      low: stock.filter((row) => row.lowStockAt > 0 && row.qtyOnHand <= row.lowStockAt),
      movement: moves.map((row) => ({
        id: row.id,
        date: row.movedAt.toISOString(),
        productId: row.productId,
        name: row.product.name,
        nameUr: row.product.nameUr,
        direction: row.direction,
        qty: num(row.qty),
        reason: row.reason,
      })),
      fast: fastItems,
      slow: slowItems,
    },
  };
}
