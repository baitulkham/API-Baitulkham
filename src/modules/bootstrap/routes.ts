import { Router } from 'express';
import {
  counterProducts,
  listAccounts,
  listCustomers,
  listMappedExpenses,
  listMappedProduction,
  listMappedPurchases,
  listMappedSales,
  listProducts,
  listRecipes,
  listVendors,
} from '../../lib/catalog.js';
import { asyncHandler } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import {
  mapBatch,
  mapStockMove,
} from '../../lib/shop-map.js';
import { isShopDayClosed } from '../../lib/closing.js';
import { loadSettings } from '../../lib/settings.js';
import { hasPermission } from '../../types/domain.js';

export const bootstrapRouter = Router();

bootstrapRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const products = await listProducts();
    const payload: Record<string, unknown> = {
      user,
      products:
        hasPermission(user, 'inventory') || hasPermission(user, 'products')
          ? products
          : counterProducts(products),
      customers: await listCustomers(),
      dayClosed: await isShopDayClosed(),
      settings: await loadSettings(),
    };

    if (hasPermission(user, 'vendors')) payload.vendors = await listVendors();
    if (hasPermission(user, 'recipes')) payload.recipes = await listRecipes();
    if (
      hasPermission(user, 'accounts') ||
      hasPermission(user, 'sales') ||
      hasPermission(user, 'purchases') ||
      hasPermission(user, 'expenses')
    ) {
      payload.accounts = await listAccounts();
    }
    if (hasPermission(user, 'sales')) {
      payload.sales = await listMappedSales(
        50,
        hasPermission(user, 'sales.view_all') ? undefined : user.id,
      );
    }
    if (hasPermission(user, 'purchases')) {
      payload.purchases = await listMappedPurchases(50);
    }
    if (hasPermission(user, 'expenses')) {
      payload.expenses = await listMappedExpenses(50);
    }
    if (hasPermission(user, 'production')) {
      payload.productionRuns = await listMappedProduction(50);
    }
    if (hasPermission(user, 'inventory') || hasPermission(user, 'production')) {
      const [moves, batches] = await Promise.all([
        hasPermission(user, 'inventory')
          ? prisma().stockMove.findMany({ orderBy: { movedAt: 'desc' }, take: 50 })
          : Promise.resolve([]),
        prisma().inventoryBatch.findMany({ orderBy: { receivedAt: 'desc' }, take: 200 }),
      ]);
      if (hasPermission(user, 'inventory')) payload.stockMoves = moves.map(mapStockMove);
      payload.batches = batches.map(mapBatch);
    }

    res.json(payload);
  }),
);
