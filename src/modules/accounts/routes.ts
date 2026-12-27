import { Router } from 'express';
import { listAccounts } from '../../lib/catalog.js';
import { invalidateCatalogs } from '../../lib/cache.js';
import { conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { createAccountOpening, postAccountDeposit, postAccountTransfer, postOwnerDrawing } from '../../lib/posting.js';
import { prisma } from '../../lib/prisma.js';
import { mapAccount } from '../../lib/shop-map.js';
import { asRecord, idParam, int, oneOf, optionalStr, str } from '../../lib/validate.js';
import { requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { requireOpenDay } from '../../middleware/open-day.js';

const ACCOUNT_TYPES = ['CASH', 'BANK', 'WALLET'] as const;

export const accountsRouter = Router();
accountsRouter.use(requireAnyPermission('accounts', 'sales', 'purchases', 'expenses', 'vendors'));

accountsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ accounts: await listAccounts() });
  }),
);

accountsRouter.post(
  '/',
  requirePermission('accounts.write'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const account = await createAccountOpening({
      name: str(body.name, 'name', { max: 120 }),
      nameUr: optionalStr(body.nameUr, 'nameUr', 120),
      type: oneOf(body.type ?? 'CASH', 'type', ACCOUNT_TYPES),
      openingBalance: body.openingBalance == null ? 0 : int(body.openingBalance, 'openingBalance', { min: 0 }),
      userId: req.user!.id,
    });
    await invalidateCatalogs('accounts', 'dash');
    res.status(201).json({ account: mapAccount(account) });
  }),
);

accountsRouter.patch(
  '/:id',
  requirePermission('accounts.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    const account = await prisma().account.update({
      where: { id },
      data: {
        name: str(body.name, 'name', { max: 120 }),
        nameUr: optionalStr(body.nameUr, 'nameUr', 120),
        type: oneOf(body.type ?? 'CASH', 'type', ACCOUNT_TYPES),
        active: body.active == null ? undefined : Boolean(body.active),
      },
    }).catch(() => null);
    if (!account) throw notFound('Account not found');
    await invalidateCatalogs('accounts', 'dash');
    res.json({ account: mapAccount(account) });
  }),
);

accountsRouter.post(
  '/transfers',
  requirePermission('accounts.write'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const result = await postAccountTransfer({
      fromAccountId: idParam(body.fromAccountId, 'fromAccountId'),
      toAccountId: idParam(body.toAccountId, 'toAccountId'),
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('accounts', 'dash');
    res.status(201).json({ transfer: result });
  }),
);

accountsRouter.post(
  '/:id/drawings',
  requirePermission('accounts.write'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const account = await postOwnerDrawing({
      accountId: idParam(req.params.id),
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('accounts', 'dash');
    res.status(201).json({ account: mapAccount(account) });
  }),
);

accountsRouter.post(
  '/:id/deposits',
  requirePermission('accounts.write'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const account = await postAccountDeposit({
      accountId: idParam(req.params.id),
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('accounts', 'dash');
    res.status(201).json({ account: mapAccount(account) });
  }),
);

accountsRouter.delete(
  '/:id',
  requirePermission('accounts.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const account = await prisma().account.findUnique({ where: { id } });
    if (!account) throw notFound('Account not found');
    if (account.isDefault) throw conflict('Default cash account cannot be deleted');
    const used = await prisma().shopTransaction.count({
      where: { accountId: id, type: { not: 'ACCOUNT_OPENING' } },
    });
    if (used > 0) throw conflict('Account has transactions');
    await prisma().shopTransaction.deleteMany({ where: { accountId: id } });
    await prisma().account.delete({ where: { id } });
    await invalidateCatalogs('accounts', 'dash');
    res.json({ ok: true });
  }),
);
