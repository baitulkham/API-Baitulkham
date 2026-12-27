import { Router } from 'express';
import { invalidateCatalogs } from '../../lib/cache.js';
import { asyncHandler, parseLimit } from '../../lib/http.js';
import { postPurchase, postPurchaseReturn } from '../../lib/posting.js';
import { listMappedPurchases } from '../../lib/catalog.js';
import { asRecord, idParam, int, linesOf, optionalStr, qty } from '../../lib/validate.js';
import { requireFeature } from '../../middleware/auth.js';
import { requireOpenDay } from '../../middleware/open-day.js';

export const purchasesRouter = Router();
purchasesRouter.use(requireFeature('purchases'));

purchasesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 20, 50);
    res.json({ purchases: await listMappedPurchases(limit) });
  }),
);

purchasesRouter.post(
  '/',
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const purchase = await postPurchase({
      vendorId: idParam(body.vendorId, 'vendorId'),
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      lines: linesOf(body.lines),
      paid: int(body.paid ?? 0, 'paid', { min: 0 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('products', 'vendors', 'accounts', 'dash');
    res.status(201).json({ purchase });
  }),
);

purchasesRouter.post(
  '/:id/returns',
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const lines = Array.isArray(body.lines) ? body.lines : [];
    const result = await postPurchaseReturn({
      purchaseId: idParam(req.params.id),
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      lines: lines.map((row, i) => {
        const rec = asRecord(row);
        return {
          productId: idParam(rec.productId, `lines[${i}].productId`),
          qty: qty(rec.qty, `lines[${i}].qty`),
        };
      }),
      refundCash: Boolean(body.refundCash),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('products', 'vendors', 'accounts', 'dash');
    res.status(201).json({ purchaseReturn: result });
  }),
);
