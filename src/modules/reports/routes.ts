import { Router } from 'express';
import { asyncHandler } from '../../lib/http.js';
import { notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { ownerReport } from '../../lib/reports.js';
import { mapCustomer, mapTxn, mapVendor } from '../../lib/shop-map.js';
import { idParam } from '../../lib/validate.js';
import { requireFeature } from '../../middleware/auth.js';

export const reportsRouter = Router();
reportsRouter.use(requireFeature('reports'));

reportsRouter.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const report = await ownerReport(req.user!, req.query.from, req.query.to);
    res.json({ report });
  }),
);

reportsRouter.get(
  '/customers/:id/ledger',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const customer = await prisma().customer.findUnique({ where: { id } });
    if (!customer) throw notFound('Customer not found');
    const rows = await prisma().shopTransaction.findMany({
      where: { customerId: id },
      include: { lines: true },
      orderBy: { occurredAt: 'asc' },
    });
    res.json({ customer: mapCustomer(customer), transactions: rows.map(mapTxn) });
  }),
);

reportsRouter.get(
  '/vendors/:id/ledger',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const vendor = await prisma().vendor.findUnique({ where: { id } });
    if (!vendor) throw notFound('Vendor not found');
    const rows = await prisma().shopTransaction.findMany({
      where: { vendorId: id },
      include: { lines: true },
      orderBy: { occurredAt: 'asc' },
    });
    res.json({ vendor: mapVendor(vendor), transactions: rows.map(mapTxn) });
  }),
);

reportsRouter.get(
  '/accounts/:id/ledger',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const account = await prisma().account.findUnique({ where: { id } });
    if (!account) throw notFound('Account not found');
    const rows = await prisma().shopTransaction.findMany({
      where: { accountId: id, status: 'POSTED' },
      include: { lines: true },
      orderBy: { occurredAt: 'asc' },
    });
    res.json({
      account: {
        id: account.id,
        name: account.name,
        nameUr: account.nameUr,
        type: account.type,
        openingBalance: account.openingBalance,
        balance: account.balance,
      },
      transactions: rows.map(mapTxn),
    });
  }),
);
