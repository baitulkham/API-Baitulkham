import { Router } from 'express';
import { defer } from '../../lib/background.js';
import { invalidateCatalogs } from '../../lib/cache.js';
import { notifyLowStock } from '../../lib/firebase.js';
import { asyncHandler, parseLimit } from '../../lib/http.js';
import { listMappedSales } from '../../lib/catalog.js';
import { mapSale } from '../../lib/shop-map.js';
import { createSaleHold, deleteSaleHold, listSaleHolds } from '../../lib/holds.js';
import { postSale, postSaleExchange, postSaleReturn } from '../../lib/posting.js';
import { asRecord, idParam, int, linesOf, optionalStr, paymentsOf, qty } from '../../lib/validate.js';
import { requireFeature, requirePermission } from '../../middleware/auth.js';
import { requireOpenDay } from '../../middleware/open-day.js';
import { hasPermission, type AuthUser } from '../../types/domain.js';
import { forbidden, notFound } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';

export const salesRouter = Router();
salesRouter.use(requireFeature('sales'));

salesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const limit = parseLimit(req.query.limit, 20, 50);
    const sales = await listMappedSales(
      limit,
      hasPermission(user, 'sales.view_all') ? undefined : user.id,
    );
    res.json({ sales });
  }),
);

salesRouter.get(
  '/holds',
  asyncHandler(async (req, res) => {
    res.json({ holds: await listSaleHolds(req.user!) });
  }),
);

salesRouter.post(
  '/holds',
  requirePermission('sales.create'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const hold = await createSaleHold(req.user!, {
      customerId: typeof body.customerId === 'string' && body.customerId ? body.customerId : 'c1',
      customerName: optionalStr(body.customerName, 'customerName', 120) || 'Walk-in Customer',
      discount: body.discount == null || body.discount === '' ? 0 : int(body.discount, 'discount', { min: 0 }),
      wholesale: Boolean(body.wholesale),
      note: optionalStr(body.note, 'note', 300),
      lines: linesOf(body.lines),
      payments: paymentsOf(body.payments),
    });
    res.status(201).json({ hold });
  }),
);

salesRouter.delete(
  '/holds/:id',
  requirePermission('sales.create'),
  asyncHandler(async (req, res) => {
    await deleteSaleHold(req.user!, idParam(req.params.id));
    res.status(204).end();
  }),
);

salesRouter.post(
  '/',
  requirePermission('sales.create'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const sale = await postSale({
      customerId:
        typeof body.customerId === 'string' && body.customerId ? body.customerId : 'c1',
      customerName: optionalStr(body.customerName, 'customerName', 120) || 'Walk-in Customer',
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      lines: linesOf(body.lines),
      paid: int(body.paid ?? 0, 'paid', { min: 0 }),
      discount: body.discount == null || body.discount === '' ? 0 : int(body.discount, 'discount', { min: 0 }),
      payments: paymentsOf(body.payments),
      allowFullDiscount: hasPermission(req.user!, 'sales.view_all'),
      wholesale: Boolean(body.wholesale),
      note: optionalStr(body.note, 'note', 300),
      soldByUserId: req.user!.id,
    });
    await invalidateCatalogs('products', 'customers', 'accounts', 'dash');
    defer(notifyLowStock());
    const created = await prisma().sale.findUnique({
      where: { id: sale.id },
      include: { lines: true, payments: true },
    });
    res.status(201).json({ sale: created ? mapSale(created) : sale });
  }),
);

function returnLinesOf(value: unknown) {
  const lines = Array.isArray(value) ? value : [];
  return lines.map((row, i) => {
    const rec = asRecord(row);
    return {
      productId: idParam(rec.productId, `lines[${i}].productId`),
      qty: qty(rec.qty, `lines[${i}].qty`),
    };
  });
}

async function assertSaleAccess(saleId: string, user: AuthUser) {
  const sale = await prisma().sale.findUnique({ where: { id: saleId } });
  if (!sale) throw notFound('Sale not found');
  if (!hasPermission(user, 'sales.view_all') && sale.soldByUserId !== user.id) {
    throw forbidden('You can only return your own sales');
  }
  return sale;
}

salesRouter.post(
  '/:id/returns',
  requirePermission('sales.create'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const saleId = idParam(req.params.id);
    await assertSaleAccess(saleId, req.user!);
    const result = await postSaleReturn({
      saleId,
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      lines: returnLinesOf(body.lines),
      refundCash: Boolean(body.refundCash),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('products', 'customers', 'accounts', 'dash');
    res.status(201).json({ saleReturn: result });
  }),
);

salesRouter.post(
  '/:id/exchange',
  requirePermission('sales.create'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const saleId = idParam(req.params.id);
    await assertSaleAccess(saleId, req.user!);
    const result = await postSaleExchange({
      saleId,
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      returnLines: returnLinesOf(body.returnLines ?? body.lines),
      newLines: linesOf(body.newLines),
      paid: int(body.paid ?? 0, 'paid', { min: 0 }),
      refundCash: Boolean(body.refundCash),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('products', 'customers', 'accounts', 'dash');
    defer(notifyLowStock());
    res.status(201).json({ exchange: result });
  }),
);
