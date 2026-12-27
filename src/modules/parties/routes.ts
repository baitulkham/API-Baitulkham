import { Router } from 'express';
import { listCustomers, listMappedSales, listVendors } from '../../lib/catalog.js';
import { invalidateCatalogs } from '../../lib/cache.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import {
  createCustomerOpening,
  createVendorOpening,
  postCustomerPayment,
  postVendorPayment,
} from '../../lib/posting.js';
import { prisma } from '../../lib/prisma.js';
import { mapCustomer, mapVendor } from '../../lib/shop-map.js';
import { asRecord, idParam, int, optionalStr, str } from '../../lib/validate.js';
import { requireFeature, requirePermission } from '../../middleware/auth.js';
import { requireOpenDay } from '../../middleware/open-day.js';

export const customersRouter = Router();
export const vendorsRouter = Router();

function dueDateOf(value: unknown) {
  const day = optionalStr(value, 'dueDate', 10);
  if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw badRequest('dueDate must be YYYY-MM-DD');
  return day;
}

customersRouter.use(requireFeature('customers'));
vendorsRouter.use(requireFeature('vendors'));

customersRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ customers: await listCustomers() });
  }),
);

customersRouter.get(
  '/:id/sales',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const customer = await prisma().customer.findUnique({ where: { id } });
    if (!customer) throw notFound('Customer not found');
    const user = req.user!;
    const sales = await listMappedSales(
      50,
      user.role.isAdmin || user.permissions.includes('sales.view_all') ? undefined : user.id,
      id,
    );
    res.json({ sales });
  }),
);

customersRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const customer = await createCustomerOpening({
      name: str(body.name, 'name', { max: 120 }),
      phone: optionalStr(body.phone, 'phone', 30),
      openingBalance:
        body.openingBalance != null
          ? int(body.openingBalance, 'openingBalance', { min: -1_000_000_000 })
          : body.balance == null
            ? 0
            : int(body.balance, 'balance', { min: -1_000_000_000 }),
      creditLimit:
        body.creditLimit == null || body.creditLimit === ''
          ? 0
          : int(body.creditLimit, 'creditLimit', { min: 0 }),
      dueDate: dueDateOf(body.dueDate),
      userId: req.user!.id,
    });
    await invalidateCatalogs('customers', 'dash');
    res.status(201).json({ customer: mapCustomer(customer) });
  }),
);

customersRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    try {
      const customer = await prisma().customer.update({
        where: { id },
        data: {
          name: str(body.name, 'name', { max: 120 }),
          phone: optionalStr(body.phone, 'phone', 30),
          creditLimit:
            body.creditLimit == null || body.creditLimit === ''
              ? 0
              : int(body.creditLimit, 'creditLimit', { min: 0 }),
          dueDate: dueDateOf(body.dueDate),
        },
      });
      await invalidateCatalogs('customers', 'dash');
      res.json({ customer: mapCustomer(customer) });
    } catch {
      throw notFound('Customer not found');
    }
  }),
);

customersRouter.post(
  '/:id/payments',
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const payment = await postCustomerPayment({
      customerId: idParam(req.params.id),
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('customers', 'accounts', 'dash');
    res.status(201).json({ payment });
  }),
);

customersRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    if (id === 'c1') throw conflict('Walk-in cannot be deleted');
    const sales = await prisma().sale.count({ where: { customerId: id } });
    if (sales > 0) throw conflict('Customer has sales');
    const extra = await prisma().shopTransaction.count({
      where: { customerId: id, type: { not: 'CUSTOMER_OPENING' } },
    });
    if (extra > 0) throw conflict('Customer has transactions');
    try {
      await prisma().shopTransaction.deleteMany({ where: { customerId: id } });
      await prisma().customer.delete({ where: { id } });
    } catch {
      throw notFound('Customer not found');
    }
    await invalidateCatalogs('customers', 'dash');
    res.json({ ok: true });
  }),
);

vendorsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ vendors: await listVendors() });
  }),
);

vendorsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const vendor = await createVendorOpening({
      name: str(body.name, 'name', { max: 120 }),
      phone: optionalStr(body.phone, 'phone', 30),
      city: optionalStr(body.city, 'city', 80),
      openingBalance:
        body.openingBalance != null
          ? int(body.openingBalance, 'openingBalance', { min: -1_000_000_000 })
          : body.balance == null
            ? 0
            : int(body.balance, 'balance', { min: -1_000_000_000 }),
      userId: req.user!.id,
    });
    await invalidateCatalogs('vendors', 'dash');
    res.status(201).json({ vendor: mapVendor(vendor) });
  }),
);

vendorsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    try {
      const vendor = await prisma().vendor.update({
        where: { id },
        data: {
          name: str(body.name, 'name', { max: 120 }),
          phone: optionalStr(body.phone, 'phone', 30),
          city: optionalStr(body.city, 'city', 80),
          active: body.active == null ? undefined : Boolean(body.active),
        },
      });
      await invalidateCatalogs('vendors', 'dash');
      res.json({ vendor: mapVendor(vendor) });
    } catch {
      throw notFound('Vendor not found');
    }
  }),
);

vendorsRouter.post(
  '/:id/payments',
  requirePermission('vendors'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const payment = await postVendorPayment({
      vendorId: idParam(req.params.id),
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('vendors', 'accounts', 'dash');
    res.status(201).json({ payment });
  }),
);

vendorsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const purchases = await prisma().purchase.count({ where: { vendorId: id } });
    if (purchases > 0) throw conflict('Vendor has purchases');
    const extra = await prisma().shopTransaction.count({
      where: { vendorId: id, type: { not: 'VENDOR_OPENING' } },
    });
    if (extra > 0) throw conflict('Vendor has transactions');
    try {
      await prisma().shopTransaction.deleteMany({ where: { vendorId: id } });
      await prisma().vendor.delete({ where: { id } });
    } catch {
      throw notFound('Vendor not found');
    }
    await invalidateCatalogs('vendors', 'dash');
    res.json({ ok: true });
  }),
);
