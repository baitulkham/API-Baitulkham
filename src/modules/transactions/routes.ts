import { Router } from 'express';
import { asyncHandler, parseLimit } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { mapTxn } from '../../lib/shop-map.js';
import { requireAnyPermission } from '../../middleware/auth.js';

export const transactionsRouter = Router();
transactionsRouter.use(
  requireAnyPermission('reports', 'vendors', 'customers', 'accounts', 'purchases', 'sales', 'expenses'),
);

transactionsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 50, 200);
    const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId : '';
    const customerId = typeof req.query.customerId === 'string' ? req.query.customerId : '';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : '';
    const rows = await prisma().shopTransaction.findMany({
      where: {
        ...(vendorId ? { vendorId } : {}),
        ...(customerId ? { customerId } : {}),
        ...(accountId ? { accountId } : {}),
      },
      include: { lines: true },
      orderBy: { occurredAt: 'desc' },
      take: limit,
    });
    res.json({ transactions: rows.map(mapTxn) });
  }),
);
