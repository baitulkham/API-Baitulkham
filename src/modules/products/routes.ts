import { Router } from 'express';
import { counterProducts, listProducts } from '../../lib/catalog.js';
import { invalidateCatalogs } from '../../lib/cache.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { asyncHandler } from '../../lib/http.js';
import { createProductWithOpening } from '../../lib/posting.js';
import { prisma } from '../../lib/prisma.js';
import { mapBatch, mapProduct, mapStockMove } from '../../lib/shop-map.js';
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
import { requireFeature } from '../../middleware/auth.js';

export const productsRouter = Router();

async function assertParent(parentId: string | null, selfId?: string) {
  if (!parentId) return;
  if (selfId && parentId === selfId) throw badRequest('Product cannot be its own fragrance');
  const parent = await prisma().product.findUnique({ where: { id: parentId } });
  if (!parent) throw notFound('Fragrance not found');
  if (parent.parentId) throw badRequest('Size cannot sit under another size');
  if (selfId) {
    const kids = await prisma().product.count({ where: { parentId: selfId } });
    if (kids > 0) throw badRequest('A fragrance with sizes cannot be a size');
  }
}

productsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const products = await listProducts();
    if (!user.role.isAdmin && !user.permissions.includes('inventory') && !user.permissions.includes('products')) {
      res.json({
        products: counterProducts(products),
      });
      return;
    }
    const seg = typeof req.query.segment === 'string' ? req.query.segment : '';
    res.json({
      products: seg ? products.filter((p) => p.segment === seg) : products,
    });
  }),
);

productsRouter.get(
  '/:id',
  requireFeature('inventory'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const product = await prisma().product.findUnique({ where: { id } });
    if (!product) throw notFound('Product not found');
    const [moves, batches] = await Promise.all([
      prisma().stockMove.findMany({
        where: { productId: id },
        orderBy: { movedAt: 'desc' },
        take: 50,
      }),
      prisma().inventoryBatch.findMany({
        where: { productId: id },
        orderBy: { receivedAt: 'desc' },
      }),
    ]);
    res.json({
      product: mapProduct(product),
      stockMoves: moves.map(mapStockMove),
      batches: batches.map(mapBatch),
    });
  }),
);

productsRouter.post(
  '/',
  requireFeature('products.write'),
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const barcode = optionalStr(body.barcode, 'barcode', 64) || null;
    if (barcode) {
      const taken = await prisma().product.findFirst({ where: { barcode } });
      if (taken) throw conflict('Barcode already used');
    }
    const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null;
    await assertParent(parentId);
    const product = await createProductWithOpening({
      name: str(body.name, 'name', { max: 120 }),
      nameUr: optionalStr(body.nameUr, 'nameUr', 120),
      sku: str(body.sku, 'sku', { max: 40 }),
      segment: segment(body.segment),
      type: productType(body.type),
      unit: str(body.unit, 'unit', { max: 20 }),
      salePrice: int(body.salePrice, 'salePrice', { min: 0 }),
      costPrice: int(body.costPrice, 'costPrice', { min: 0 }),
      qtyOnHand: qtyNonNeg(body.qtyOnHand ?? 0, 'qtyOnHand'),
      lowStockAt: qtyNonNeg(body.lowStockAt ?? 0, 'lowStockAt'),
      barcode,
      wholesalePrice:
        body.wholesalePrice == null || body.wholesalePrice === ''
          ? 0
          : int(body.wholesalePrice, 'wholesalePrice', { min: 0 }),
      sizeLabel: optionalStr(body.sizeLabel, 'sizeLabel', 20),
      parentId,
    });
    await invalidateCatalogs('products', 'dash');
    res.status(201).json({ product: mapProduct(product) });
  }),
);

productsRouter.patch(
  '/:id',
  requireFeature('products.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    const barcode = optionalStr(body.barcode, 'barcode', 64) || null;
    if (barcode) {
      const taken = await prisma().product.findFirst({ where: { barcode, NOT: { id } } });
      if (taken) throw conflict('Barcode already used');
    }
    const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null;
    await assertParent(parentId, id);
    try {
      const product = await prisma().product.update({
        where: { id },
        data: {
          name: str(body.name, 'name', { max: 120 }),
          nameUr: optionalStr(body.nameUr, 'nameUr', 120),
          sku: str(body.sku, 'sku', { max: 40 }),
          segment: segment(body.segment),
          type: productType(body.type),
          unit: str(body.unit, 'unit', { max: 20 }),
          salePrice: int(body.salePrice, 'salePrice', { min: 0 }),
          lowStockAt: qtyNonNeg(body.lowStockAt ?? 0, 'lowStockAt'),
          barcode,
          wholesalePrice:
            body.wholesalePrice == null || body.wholesalePrice === ''
              ? 0
              : int(body.wholesalePrice, 'wholesalePrice', { min: 0 }),
          sizeLabel: optionalStr(body.sizeLabel, 'sizeLabel', 20),
          parentId,
        },
      });
      await invalidateCatalogs('products', 'dash');
      res.json({ product: mapProduct(product) });
    } catch {
      throw notFound('Product not found');
    }
  }),
);

productsRouter.delete(
  '/:id',
  requireFeature('products.write'),
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const used = await prisma().recipeIngredient.count({ where: { productId: id } });
    const finished = await prisma().recipe.count({ where: { finishedProductId: id } });
    if (used > 0 || finished > 0) throw conflict('Product used in a recipe');
    const moved = await prisma().stockMove.count({ where: { productId: id } });
    if (moved > 0) throw conflict('Product has stock history');
    const sizes = await prisma().product.count({ where: { parentId: id } });
    if (sizes > 0) throw conflict('Product has size rows');
    await prisma().inventoryBatch.deleteMany({ where: { productId: id } });
    try {
      await prisma().product.delete({ where: { id } });
    } catch {
      throw notFound('Product not found');
    }
    await invalidateCatalogs('products', 'dash');
    res.json({ ok: true });
  }),
);
