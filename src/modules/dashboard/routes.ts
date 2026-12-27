import { Router } from 'express';
import { env } from '../../config/env.js';
import { CacheKeys, cached, currentGen } from '../../lib/cache.js';
import { asyncHandler } from '../../lib/http.js';
import { num } from '../../lib/num.js';
import { prisma } from '../../lib/prisma.js';
import { requireFeature } from '../../middleware/auth.js';
import { hasPermission } from '../../types/domain.js';

export const dashboardRouter = Router();
dashboardRouter.use(requireFeature('dashboard'));

function dayBounds(tz: string) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const start = new Date(`${day}T00:00:00+05:00`);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { day, start, end };
}

dashboardRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const gen = await currentGen('dash');
    const { day, start, end } = dayBounds(env.shopTz);
    const viewAll = hasPermission(user, 'sales.view_all');

    const metrics = await cached(
      CacheKeys.dashboard(gen, user.role.slug, user.id, day),
      12,
      async () => {
        const weekStart = new Date(start.getTime() - 6 * 24 * 60 * 60 * 1000);
        const sales = await prisma().sale.findMany({
          where: {
            soldAt: { gte: start, lt: end },
            ...(viewAll ? {} : { soldByUserId: user.id }),
          },
          include: { lines: true, payments: true },
        });
        const weekSales = viewAll
          ? await prisma().sale.findMany({
              where: { soldAt: { gte: weekStart, lt: end } },
              select: { soldAt: true, total: true },
            })
          : [];
        const returns = await prisma().shopTransaction.findMany({
          where: {
            type: 'SALE_RETURN',
            status: 'POSTED',
            occurredAt: { gte: start, lt: end },
            ...(viewAll ? {} : { createdByUserId: user.id }),
          },
        });
        const returnTotal = returns.reduce((a, txn) => a + txn.amount, 0);
        const returnCash = returns.reduce((a, txn) => a + txn.paid, 0);
        const returnCredit = returns.reduce((a, txn) => a + txn.remaining, 0);
        const todaySales = Math.max(0, sales.reduce((a, s) => a + s.total, 0) - returnTotal);
        const todayCash = Math.max(0, sales.reduce((a, s) => a + s.paid, 0) - returnCash);
        const todayCredit = Math.max(
          0,
          sales.reduce((a, s) => a + Math.max(0, s.total - s.paid), 0) - returnCredit,
        );
        if (!viewAll) {
          return {
            todaySales,
            todaySalesCount: sales.length,
            todayCash,
            todayCredit,
            myTodaySales: todaySales,
            myTodayCount: sales.length,
          };
        }

        const expenses = await prisma().expense.findMany({
          where: { spentAt: { gte: start, lt: end } },
          orderBy: { spentAt: 'desc' },
        });
        const products = await prisma().product.findMany();
        const vendors = await prisma().vendor.findMany();
        const customers = await prisma().customer.findMany();
        const accounts = await prisma().account.findMany();
        let todayCogs = 0;
        const productQty = new Map<string, { qty: number; total: number }>();
        const methods = new Map<string, number>();
        for (const sale of sales) {
          for (const line of sale.lines) {
            const product = products.find((p) => p.id === line.productId);
            todayCogs += (product?.costPrice ?? 0) * num(line.qty);
            const row = productQty.get(line.productId) ?? { qty: 0, total: 0 };
            row.qty += num(line.qty);
            row.total += Math.round(num(line.qty) * line.unitPrice) - (line.discount ?? 0);
            productQty.set(line.productId, row);
          }
          const payments =
            sale.payments.length > 0
              ? sale.payments
              : sale.accountId && sale.paid > 0
                ? [{ accountId: sale.accountId, amount: sale.paid }]
                : [];
          for (const pay of payments) {
            methods.set(pay.accountId, (methods.get(pay.accountId) ?? 0) + pay.amount);
          }
          if (sale.total - sale.paid > 0) {
            methods.set('udhaar', (methods.get('udhaar') ?? 0) + (sale.total - sale.paid));
          }
        }
        const last7: { day: string; total: number }[] = [];
        for (let i = 6; i >= 0; i -= 1) {
          const dayStart = new Date(start.getTime() - i * 24 * 60 * 60 * 1000);
          const day = new Intl.DateTimeFormat('en-CA', {
            timeZone: env.shopTz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(dayStart);
          last7.push({ day, total: 0 });
        }
        for (const sale of weekSales) {
          const day = new Intl.DateTimeFormat('en-CA', {
            timeZone: env.shopTz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(sale.soldAt);
          const row = last7.find((item) => item.day === day);
          if (row) row.total += sale.total;
        }
        const todayExpense = expenses.reduce((a, e) => a + e.amount, 0);
        const todayGrossHint = todaySales - Math.round(todayCogs);
        return {
          todaySales,
          todaySalesCount: sales.length,
          todayCash,
          todayCredit,
          todayExpense,
          todayGrossHint,
          todayProfit: todayGrossHint - todayExpense,
          inventoryValue: Math.round(
            products.reduce((a, p) => a + num(p.qtyOnHand) * p.costPrice, 0),
          ),
          vendorPayable: vendors.reduce((a, v) => a + Math.max(0, v.balance), 0),
          customerReceivable: customers.reduce((a, c) => a + Math.max(0, c.balance), 0),
          accountBalance: accounts.reduce((a, acc) => a + acc.balance, 0),
          last7,
          topProducts: [...productQty.entries()]
            .sort((a, b) => b[1].total - a[1].total)
            .slice(0, 5)
            .map(([id, row]) => {
              const product = products.find((p) => p.id === id);
              return {
                id,
                name: product?.name ?? id,
                nameUr: product?.nameUr ?? '',
                qty: row.qty,
                total: row.total,
              };
            }),
          paymentMethods: [...methods.entries()].map(([id, total]) => {
            const account = accounts.find((a) => a.id === id);
            return {
              id,
              name: id === 'udhaar' ? 'Udhaar' : (account?.name ?? 'Account'),
              nameUr: id === 'udhaar' ? 'ادھار' : (account?.nameUr ?? ''),
              total,
            };
          }),
          expenses: expenses.slice(0, 6).map((row) => ({
            id: row.id,
            category: row.category,
            amount: row.amount,
            note: row.note,
          })),
        };
      },
    );

    res.json({ metrics });
  }),
);
