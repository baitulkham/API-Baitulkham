import { Router } from 'express';
import { invalidateCatalogs } from '../../lib/cache.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { newId } from '../../lib/ids.js';
import { createProductWithOpening } from '../../lib/posting.js';
import { prisma } from '../../lib/prisma.js';
import { mapProduct } from '../../lib/shop-map.js';
import {
  asRecord,
  idParam,
  int,
  optionalStr,
  productType,
  qtyNonNeg,
  segment,
  str,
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
  segment: string;
  type: string;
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
    segment: row.segment,
    type: row.type,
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

function readDraft(body: Record<string, unknown>) {
  return {
    name: optionalStr(body.name, 'name', 120),
    nameUr: optionalStr(body.nameUr, 'nameUr', 120),
    sku: optionalStr(body.sku, 'sku', 40),
    segment: segment(body.segment),
    type: productType(body.type),
    unit: str(body.unit ?? 'pcs', 'unit', { max: 20 }),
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
      segment: 'PERFUME',
      type: 'TRADE_ITEM',
      unit: 'pcs',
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
    if (draft.qtyOnHand == null) throw badRequest('Quantity is required');
    if (draft.costPrice == null) throw badRequest('Cost price is required');
    if (draft.salePrice == null) throw badRequest('Sale price is required');

    const skuTaken = await prisma().product.findUnique({ where: { sku: draft.sku } });
    if (skuTaken) throw conflict('SKU already used');
    if (draft.barcode) {
      const barcodeTaken = await prisma().product.findFirst({ where: { barcode: draft.barcode } });
      if (barcodeTaken) throw conflict('Barcode already used');
    }

    const product = await createProductWithOpening({
      name: draft.name,
      nameUr: draft.nameUr,
      sku: draft.sku,
      segment: draft.segment,
      type: draft.type,
      unit: draft.unit,
      salePrice: draft.salePrice,
      costPrice: draft.costPrice,
      qtyOnHand: draft.qtyOnHand,
      lowStockAt: draft.lowStockAt ?? 0,
      barcode: draft.barcode,
      wholesalePrice: draft.wholesalePrice ?? 0,
      sizeLabel: draft.sizeLabel,
    });

    const row = await prisma().productOnboarding.update({
      where: { id },
      data: {
        ...draft,
        status: 'SAVED',
        productId: product.id,
        uncertain: false,
      },
    });
    await invalidateCatalogs('products', 'dash');
    res.json({ row: mapRow(row), product: mapProduct(product) });
  }),
);
