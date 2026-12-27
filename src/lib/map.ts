import type {
  Customer,
  Expense,
  Product,
  ProductionRun,
  Purchase,
  Recipe,
  Sale,
  ShopUserPublic,
  StockMove,
  Vendor,
} from '../types/domain.js';

type Row = Record<string, unknown>;

function n(value: unknown): number {
  return typeof value === 'number' ? value : Number(value ?? 0);
}

function s(value: unknown): string {
  return value == null ? '' : String(value);
}

export function mapProduct(row: Row): Product {
  return {
    id: s(row.id),
    name: s(row.name),
    nameUr: s(row.name_ur),
    sku: s(row.sku),
    segment: row.segment as Product['segment'],
    type: row.type as Product['type'],
    unit: s(row.unit),
    salePrice: n(row.sale_price),
    costPrice: n(row.cost_price),
    qtyOnHand: n(row.qty_on_hand),
    lowStockAt: n(row.low_stock_at),
  };
}

export function mapVendor(row: Row): Vendor {
  return {
    id: s(row.id),
    name: s(row.name),
    phone: s(row.phone),
    city: s(row.city),
    balance: n(row.balance),
  };
}

export function mapCustomer(row: Row): Customer {
  return {
    id: s(row.id),
    name: s(row.name),
    phone: s(row.phone),
    balance: n(row.balance),
  };
}

export function mapUser(row: Row): ShopUserPublic {
  const role = (row.role ?? {}) as Record<string, unknown>;
  return {
    id: s(row.id),
    name: s(row.name),
    phone: s(row.phone),
    roleId: s(row.role_id ?? role.id),
    role: {
      id: s(role.id),
      slug: s(role.slug),
      name: s(role.name),
      nameUr: s(role.nameUr ?? role.name_ur),
      isAdmin: Boolean(role.isAdmin ?? role.is_admin),
    },
    active: Boolean(row.active),
  };
}

export function mapExpense(row: Row): Expense {
  return {
    id: s(row.id),
    date: s(row.spent_at),
    category: s(row.category),
    amount: n(row.amount),
    note: s(row.note),
  };
}

export function mapStockMove(row: Row): StockMove {
  return {
    id: s(row.id),
    date: s(row.moved_at),
    productId: s(row.product_id),
    direction: row.direction as StockMove['direction'],
    qty: n(row.qty),
    reason: row.reason as StockMove['reason'],
    refId: s(row.ref_id),
  };
}

export function mapProductionRun(row: Row): ProductionRun {
  return {
    id: s(row.id),
    date: s(row.produced_at),
    recipeId: s(row.recipe_id),
    qtyProduced: n(row.qty_produced),
    totalRawCost: n(row.total_raw_cost),
  };
}

export function mapRecipe(row: Row): Recipe {
  const ingredients = Array.isArray(row.recipe_ingredients)
    ? (row.recipe_ingredients as Row[])
    : [];
  return {
    id: s(row.id),
    name: s(row.name),
    nameUr: s(row.name_ur),
    finishedProductId: s(row.finished_product_id),
    ingredients: ingredients.map((ing) => ({
      productId: s(ing.product_id),
      qtyPerUnit: n(ing.qty_per_unit),
    })),
  };
}

export function mapSale(row: Row): Sale {
  const lines = Array.isArray(row.sale_lines) ? (row.sale_lines as Row[]) : [];
  return {
    id: s(row.id),
    date: s(row.sold_at),
    customerId: row.customer_id == null ? null : s(row.customer_id),
    customerName: s(row.customer_name),
    total: n(row.total),
    paid: n(row.paid),
    note: s(row.note),
    soldByUserId: row.sold_by_user_id == null ? null : s(row.sold_by_user_id),
    lines: lines.map((line) => ({
      productId: s(line.product_id),
      qty: n(line.qty),
      unitPrice: n(line.unit_price),
    })),
  };
}

export function mapPurchase(row: Row): Purchase {
  const lines = Array.isArray(row.purchase_lines) ? (row.purchase_lines as Row[]) : [];
  return {
    id: s(row.id),
    date: s(row.purchased_at),
    vendorId: s(row.vendor_id),
    total: n(row.total),
    paid: n(row.paid),
    note: s(row.note),
    lines: lines.map((line) => ({
      productId: s(line.product_id),
      qty: n(line.qty),
      unitPrice: n(line.unit_price),
    })),
  };
}

export const COLS = {
  product:
    'id,name,name_ur,sku,segment,type,unit,sale_price,cost_price,qty_on_hand,low_stock_at',
  vendor: 'id,name,phone,city,balance',
  customer: 'id,name,phone,balance',
  user: 'id,name,phone,role,active,token_version',
  userPublic: 'id,name,phone,role,active',
  expense: 'id,spent_at,category,amount,note',
  stockMove: 'id,moved_at,product_id,direction,qty,reason,ref_id',
  production: 'id,produced_at,recipe_id,qty_produced,total_raw_cost',
  recipe: 'id,name,name_ur,finished_product_id,recipe_ingredients(product_id,qty_per_unit)',
  sale: 'id,sold_at,customer_id,customer_name,total,paid,note,sold_by_user_id,sale_lines(product_id,qty,unit_price)',
  purchase:
    'id,purchased_at,vendor_id,total,paid,note,purchase_lines(product_id,qty,unit_price)',
} as const;
