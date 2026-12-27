import { Router } from 'express';
import { listMappedExpenses, listMappedProduction, listProducts, listRecipes } from '../../lib/catalog.js';
import { invalidateCatalogs } from '../../lib/cache.js';
import { defer } from '../../lib/background.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { notifyLowStock } from '../../lib/firebase.js';
import { asyncHandler, parseLimit } from '../../lib/http.js';
import { newId } from '../../lib/ids.js';
import { postExpense, postProduction, postStockAdjustment } from '../../lib/posting.js';
import { prisma } from '../../lib/prisma.js';
import { mapBatch, mapExpense, mapProduction, mapRecipe, mapStockMove } from '../../lib/shop-map.js';
import { asRecord, idParam, int, optionalStr, qty, str } from '../../lib/validate.js';
import { requireFeature, requirePermission } from '../../middleware/auth.js';
import { requireOpenDay } from '../../middleware/open-day.js';

export const inventoryRouter = Router();
export const recipesRouter = Router();
export const productionRouter = Router();
export const expensesRouter = Router();

inventoryRouter.use(requireFeature('inventory'));
recipesRouter.use(requireFeature('recipes'));
productionRouter.use(requireFeature('production'));
expensesRouter.use(requireFeature('expenses'));

inventoryRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const products = await listProducts();
    const seg = typeof req.query.segment === 'string' ? req.query.segment : '';
    const filtered = (seg ? products.filter((p) => p.segment === seg) : products)
      .slice()
      .sort((a, b) => a.segment.localeCompare(b.segment) || a.name.localeCompare(b.name));
    const totalValue = filtered.reduce((sum, p) => sum + p.qtyOnHand * p.costPrice, 0);
    const [batches, stockMoves] = await Promise.all([
      prisma().inventoryBatch.findMany({ orderBy: { receivedAt: 'desc' }, take: 200 }),
      prisma().stockMove.findMany({ orderBy: { movedAt: 'desc' }, take: 40 }),
    ]);
    res.json({
      products: filtered,
      totalValue: Math.round(totalValue),
      batches: batches.map(mapBatch),
      stockMoves: stockMoves.map(mapStockMove),
    });
  }),
);

const ADJUST_REASONS = ['DAMAGED', 'EXPIRED', 'LOST', 'COUNT'] as const;

inventoryRouter.post(
  '/adjustments',
  requirePermission('products.write'),
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const direction = body.direction === 'OUT' ? 'OUT' : body.direction === 'IN' ? 'IN' : null;
    if (!direction) throw badRequest('direction must be IN or OUT');
    const reason = typeof body.reason === 'string' ? body.reason : '';
    if (!ADJUST_REASONS.includes(reason as (typeof ADJUST_REASONS)[number])) {
      throw badRequest('reason is invalid');
    }
    const result = await postStockAdjustment({
      productId: idParam(body.productId, 'productId'),
      direction,
      qty: qty(body.qty, 'qty'),
      reason,
      note: optionalStr(body.note, 'note', 300),
      userId: req.user!.id,
    });
    await invalidateCatalogs('products', 'dash');
    defer(notifyLowStock());
    res.status(201).json({ adjustment: result });
  }),
);

recipesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ recipes: await listRecipes() });
  }),
);

function recipeIngredients(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest('ingredients are required');
  }
  return value.map((row, i) => {
    const rec = asRecord(row);
    return {
      productId: idParam(rec.productId, `ingredients[${i}].productId`),
      qtyPerUnit: qty(rec.qtyPerUnit, `ingredients[${i}].qtyPerUnit`),
    };
  });
}

async function assertRecipeProducts(
  finishedProductId: string,
  ingredients: { productId: string; qtyPerUnit: number }[],
  recipeId?: string,
) {
  const finished = await prisma().product.findUnique({ where: { id: finishedProductId } });
  if (!finished) throw notFound('Finished product not found');
  if (finished.type !== 'FINISHED') {
    throw badRequest('Recipe finished product must be FINISHED');
  }
  const existing = await prisma().recipe.findFirst({
    where: {
      finishedProductId,
      ...(recipeId ? { id: { not: recipeId } } : {}),
    },
  });
  if (existing) throw conflict('This finished product already has a recipe');

  const ids = [...new Set(ingredients.map((ing) => ing.productId))];
  if (ids.length !== ingredients.length) {
    throw badRequest('Recipe ingredients must be unique');
  }
  const products = await prisma().product.findMany({ where: { id: { in: ids } } });
  if (products.length !== ids.length) throw notFound('Ingredient product not found');
  for (const product of products) {
    if (product.type !== 'RAW_MATERIAL') {
      throw badRequest(`${product.name} must be a raw material`);
    }
  }
}

recipesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const id = newId('r');
    const ingredients = recipeIngredients(body.ingredients);
    const finishedProductId = idParam(body.finishedProductId, 'finishedProductId');
    await assertRecipeProducts(finishedProductId, ingredients);
    await prisma().recipe.create({
      data: {
        id,
        name: str(body.name, 'name', { max: 120 }),
        nameUr: optionalStr(body.nameUr, 'nameUr', 120),
        finishedProductId,
        ingredients: { create: ingredients },
      },
    });
    await invalidateCatalogs('recipes');
    const recipe = await prisma().recipe.findUniqueOrThrow({
      where: { id },
      include: { ingredients: true },
    });
    res.status(201).json({ recipe: mapRecipe(recipe) });
  }),
);

recipesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const body = asRecord(req.body);
    const ingredients = recipeIngredients(body.ingredients);
    const existing = await prisma().recipe.findUnique({ where: { id } });
    if (!existing) throw notFound('Recipe not found');
    const finishedProductId = idParam(body.finishedProductId, 'finishedProductId');
    await assertRecipeProducts(finishedProductId, ingredients, id);
    await prisma().$transaction([
      prisma().recipe.update({
        where: { id },
        data: {
          name: str(body.name, 'name', { max: 120 }),
          nameUr: optionalStr(body.nameUr, 'nameUr', 120),
          finishedProductId,
        },
      }),
      prisma().recipeIngredient.deleteMany({ where: { recipeId: id } }),
      prisma().recipeIngredient.createMany({
        data: ingredients.map((ing) => ({ recipeId: id, ...ing })),
      }),
    ]);
    await invalidateCatalogs('recipes');
    const recipe = await prisma().recipe.findUniqueOrThrow({
      where: { id },
      include: { ingredients: true },
    });
    res.json({ recipe: mapRecipe(recipe) });
  }),
);

recipesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = idParam(req.params.id);
    const used = await prisma().productionRun.count({ where: { recipeId: id } });
    if (used > 0) throw conflict('Recipe already used in production');
    try {
      await prisma().recipe.delete({ where: { id } });
    } catch {
      throw notFound('Recipe not found');
    }
    await invalidateCatalogs('recipes');
    res.json({ ok: true });
  }),
);

productionRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 20, 50);
    res.json({ productionRuns: await listMappedProduction(limit) });
  }),
);

productionRouter.post(
  '/',
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const created = await postProduction({
      recipeId: idParam(body.recipeId, 'recipeId'),
      qty: qty(body.qtyProduced, 'qtyProduced'),
      userId: req.user!.id,
    });
    const run = await prisma().productionRun.findUniqueOrThrow({ where: { id: created.id } });
    await invalidateCatalogs('products', 'dash');
    defer(notifyLowStock());
    res.status(201).json({
      productionRun: { ...mapProduction(run), batchId: created.batchId },
    });
  }),
);

expensesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = parseLimit(req.query.limit, 30, 100);
    res.json({ expenses: await listMappedExpenses(limit) });
  }),
);

expensesRouter.post(
  '/',
  requireOpenDay,
  asyncHandler(async (req, res) => {
    const body = asRecord(req.body);
    const created = await postExpense({
      category: str(body.category, 'category', { max: 80 }),
      amount: int(body.amount, 'amount', { min: 1 }),
      note: optionalStr(body.note, 'note', 300),
      accountId: typeof body.accountId === 'string' ? body.accountId : null,
      date: typeof body.date === 'string' ? body.date : undefined,
      userId: req.user!.id,
    });
    const expense = await prisma().expense.findUniqueOrThrow({ where: { id: created.id } });
    const txn = await prisma().shopTransaction.findFirst({
      where: { type: 'EXPENSE', refType: 'expense', refId: expense.id },
    });
    await invalidateCatalogs('accounts', 'dash');
    res.status(201).json({ expense: mapExpense(expense, txn) });
  }),
);
