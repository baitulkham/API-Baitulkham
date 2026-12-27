import { Router } from 'express';
import { closeShopDay, dayCloseSummary, reopenShopDay } from '../../lib/closing.js';
import { forbidden } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { asRecord, int, optionalStr } from '../../lib/validate.js';
import { requireFeature } from '../../middleware/auth.js';

export const closingRouter = Router();
closingRouter.use(requireFeature('closing'));

closingRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ closing: await dayCloseSummary() });
  }),
);

closingRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const closing = await closeShopDay({
      countedCash: int(body.countedCash, 'countedCash', { min: 0 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    res.status(201).json({ closing });
  }),
);

closingRouter.post(
  '/reopen',
  asyncHandler(async (req, res) => {
    if (!req.user!.role.isAdmin) throw forbidden('Only admin can reopen the shop day');
    res.json({ closing: await reopenShopDay(req.user!.id) });
  }),
);
