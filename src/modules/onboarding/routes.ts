import { Router } from 'express';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { newId } from '../../lib/ids.js';
import { prisma } from '../../lib/prisma.js';
import {
  asRecord,
  idParam,
  int,
  optionalStr,
  productType,
  qtyNonNeg,
  segment,
} from '../../lib/validate.js';
import { requirePermission } from '../../middleware/auth.js';

export const onboardingRouter = Router();

function mapRow(row: {
  id: string;
  sortOrder: number;
  sourcePage: number;
  name: string;
  nameUr: string;
  sku: string;
  segment: string | null;
  type: string | null;
  unit: string;
  salePrice: number | null;
  costPrice: number | null;
  wholesalePrice: number | null;
  qtyOnHand: { toString(): string } | null;
  lowStockAt: { toString(): string } | null;
  barcode: string | null;
  sizeLabel: string;
  note: string;
  uncertain: boolean;
  status: string;
  productId: string | null;
}) {
  return {
    id: row.id,
    sortOrder: row.sortOrder,
    sourcePage: row.sourcePage,
    name: row.name,
    nameUr: row.nameUr,
    sku: row.sku,
    segment: row.segment ?? '',
    type: row.type ?? '',
    unit: row.unit,
    salePrice: row.salePrice,
    costPrice: row.costPrice,
    wholesalePrice: row.wholesalePrice,
    qtyOnHand: row.qtyOnHand == null ? null : Number(row.qtyOnHand),
    lowStockAt: row.lowStockAt == null ? null : Number(row.lowStockAt),
    barcode: row.barcode ?? '',
    sizeLabel: row.sizeLabel,
    note: row.note,
    uncertain: row.uncertain,
    status: row.status,
    productId: row.productId,
  };
}

function optionalInt(value: unknown, field: string): number | null {
  if (value == null || value === '') return null;
  return int(value, field, { min: 0 });
}

function optionalQty(value: unknown, field: string): number | null {
  if (value == null || value === '') return null;
  return qtyNonNeg(value, field);
}

function optionalSegment(value: unknown) {
  if (value == null || value === '') return null;
  return segment(value);
}

function optionalType(value: unknown) {
  if (value == null || value === '') return null;
  return productType(value);
}

function readDraft(body: Record<string, unknown>) {
  return {
    name: optionalStr(body.name, 'name', 120),
    nameUr: optionalStr(body.nameUr, 'nameUr', 120),
    sku: optionalStr(body.sku, 'sku', 40),
    segment: optionalSegment(body.segment),
    type: optionalType(body.type),
    unit: optionalStr(body.unit, 'unit', 20),
    salePrice: optionalInt(body.salePrice, 'salePrice'),
    costPrice: optionalInt(body.costPrice, 'costPrice'),
    wholesalePrice: optionalInt(body.wholesalePrice, 'wholesalePrice'),
    qtyOnHand: optionalQty(body.qtyOnHand, 'qtyOnHand'),
    lowStockAt: optionalQty(body.lowStockAt, 'lowStockAt'),
    barcode: optionalStr(body.barcode, 'barcode', 64) || null,
    sizeLabel: optionalStr(body.sizeLabel, 'sizeLabel', 20),
    note: optionalStr(body.note, 'note', 500),
    uncertain: Boolean(body.uncertain),
  };
}

onboardingRouter.get(
  '/',
  requirePermission('onboarding'),
  asyncHandler(async (_req, res) => {
    const rows = await prisma().productOnboarding.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    res.json({ rows: rows.map(mapRow) });
  }),
);

onboardingRouter.post(
  '/',
  requirePermission('onboarding'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const draft = readDraft({
      name: '',
      nameUr: '',
      sku: '',
      segment: '',
      type: '',
      unit: '',
      ...body,
    });
    const last = await prisma().productOnboarding.findFirst({
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });
    const row = await prisma().productOnboarding.create({
      data: {
        id: newId('onb'),
        sortOrder: (last?.sortOrder ?? 0) + 1,
        sourcePage: 0,
        ...draft,
        status: 'PENDING',
      },
    });
    res.status(201).json({ row: mapRow(row) });
  }),
);

onboardingRouter.patch(
  '/:id',
  requirePermission('onboarding'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const current = await prisma().productOnboarding.findUnique({ where: { id } });
    if (!current) throw notFound('Onboarding row not found');
    if (current.status === 'SAVED') throw conflict('This product is already saved');
    const draft = readDraft(asRecord(req.body));
    const row = await prisma().productOnboarding.update({
      where: { id },
      data: draft,
    });
    res.json({ row: mapRow(row) });
  }),
);

onboardingRouter.post(
  '/:id/save-product',
  requirePermission('onboarding'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = req.body && typeof req.body === 'object' ? asRecord(req.body) : {};
    const current = await prisma().productOnboarding.findUnique({ where: { id } });
    if (!current) throw notFound('Onboarding row not found');
    if (current.status === 'SAVED') throw conflict('This product is already saved');

    const draft = Object.keys(body).length > 0 ? readDraft({ ...mapRow(current), ...body }) : readDraft(mapRow(current));
    if (!draft.name.trim()) throw badRequest('English name is required');
    if (!draft.nameUr.trim()) throw badRequest('Urdu name is required');
    if (!draft.sku.trim()) throw badRequest('SKU is required');
    if (!draft.type) throw badRequest('Type is required');
    if (!draft.segment) throw badRequest('Segment is required');
    if (!draft.unit.trim()) throw badRequest('Unit is required');
    if (draft.qtyOnHand == null) throw badRequest('Quantity is required');
    if (draft.costPrice == null) throw badRequest('Cost price is required');
    if (draft.salePrice == null) throw badRequest('Sale price is required');

    const row = await prisma().productOnboarding.update({
      where: { id },
      data: {
        ...draft,
        status: 'SAVED',
        productId: null,
        uncertain: false,
      },
    });
    res.json({ row: mapRow(row) });
  }),
);
