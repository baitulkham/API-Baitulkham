import type {
  Account,
  Customer,
  Expense,
  InventoryBatch,
  Product,
  ProductionRun,
  Purchase,
  Recipe,
  Sale,
  ShopTransaction,
  StockMove,
  Vendor,
} from '../generated/prisma/client.js';
import { num } from './num.js';

export function mapProduct(row: Product) {
  return {
    id: row.id,
    name: row.name,
    nameUr: row.nameUr,
    sku: row.sku,
    segment: row.segment,
    type: row.type,
    unit: row.unit,
    salePrice: row.salePrice,
    costPrice: row.costPrice,
    qtyOnHand: num(row.qtyOnHand),
    lowStockAt: num(row.lowStockAt),
    barcode: row.barcode ?? '',
    wholesalePrice: row.wholesalePrice ?? 0,
    sizeLabel: row.sizeLabel ?? '',
    parentId: row.parentId ?? null,
  };
}

export function mapVendor(row: Vendor) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    city: row.city,
    openingBalance: row.openingBalance,
    balance: row.balance,
    active: row.active,
  };
}

export function mapCustomer(row: Customer) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    openingBalance: row.openingBalance,
    balance: row.balance,
    creditLimit: row.creditLimit ?? 0,
    dueDate: row.dueDate ?? '',
  };
}

export function mapAccount(row: Account) {
  return {
    id: row.id,
    name: row.name,
    nameUr: row.nameUr,
    type: row.type,
    openingBalance: row.openingBalance,
    balance: row.balance,
    isDefault: row.isDefault,
    active: row.active,
  };
}

export function mapSale(
  row: Sale & {
    lines: { productId: string; qty: unknown; unitPrice: number; discount?: number }[];
    payments?: { accountId: string; amount: number }[];
  },
) {
  return {
    id: row.id,
    date: row.soldAt.toISOString(),
    customerId: row.customerId,
    customerName: row.customerName,
    accountId: row.accountId,
    total: row.total,
    paid: row.paid,
    discount: row.discount ?? 0,
    wholesale: row.wholesale ?? false,
    invoiceNo: row.invoiceNo ?? 0,
    note: row.note,
    soldByUserId: row.soldByUserId,
    payments: (row.payments ?? []).map((pay) => ({
      accountId: pay.accountId,
      amount: pay.amount,
    })),
    lines: row.lines.map((line) => ({
      productId: line.productId,
      qty: num(line.qty),
      unitPrice: line.unitPrice,
      discount: line.discount ?? 0,
    })),
  };
}

export function mapPurchase(
  row: Purchase & { lines: { id: string; productId: string; qty: unknown; unitPrice: number }[] },
) {
  return {
    id: row.id,
    date: row.purchasedAt.toISOString(),
    vendorId: row.vendorId,
    accountId: row.accountId,
    total: row.total,
    paid: row.paid,
    note: row.note,
    lines: row.lines.map((line) => ({
      id: line.id,
      productId: line.productId,
      qty: num(line.qty),
      unitPrice: line.unitPrice,
    })),
  };
}

export function mapExpense(
  row: Expense,
  txn?: Pick<
    ShopTransaction,
    'id' | 'accountOpeningBalance' | 'accountClosingBalance'
  > | null,
) {
  return {
    id: row.id,
    date: row.spentAt.toISOString(),
    category: row.category,
    amount: row.amount,
    note: row.note,
    accountId: row.accountId,
    txnId: txn?.id ?? null,
    accountOpeningBalance: txn?.accountOpeningBalance ?? null,
    accountClosingBalance: txn?.accountClosingBalance ?? null,
  };
}

export function mapRecipe(
  row: Recipe & { ingredients: { productId: string; qtyPerUnit: unknown }[] },
) {
  return {
    id: row.id,
    name: row.name,
    nameUr: row.nameUr,
    finishedProductId: row.finishedProductId,
    ingredients: row.ingredients.map((ing) => ({
      productId: ing.productId,
      qtyPerUnit: num(ing.qtyPerUnit),
    })),
  };
}

export function mapProduction(row: ProductionRun) {
  return {
    id: row.id,
    date: row.producedAt.toISOString(),
    recipeId: row.recipeId,
    qtyProduced: num(row.qtyProduced),
    totalRawCost: row.totalRawCost,
  };
}

export function mapStockMove(row: StockMove) {
  return {
    id: row.id,
    date: row.movedAt.toISOString(),
    productId: row.productId,
    direction: row.direction,
    qty: num(row.qty),
    reason: row.reason,
    refId: row.refId,
  };
}

export function mapBatch(row: InventoryBatch) {
  return {
    id: row.id,
    productId: row.productId,
    vendorId: row.vendorId,
    purchaseId: row.purchaseId,
    source: row.source,
    qtyReceived: num(row.qtyReceived),
    qtyRemaining: num(row.qtyRemaining),
    unitCost: row.unitCost,
    receivedAt: row.receivedAt.toISOString(),
  };
}

export function mapTxn(
  row: ShopTransaction & {
    lines?: { id: string; productId: string; qty: unknown; unitPrice: number; lineTotal: number; batchId: string | null }[];
  },
) {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    date: row.occurredAt.toISOString(),
    vendorId: row.vendorId,
    customerId: row.customerId,
    accountId: row.accountId,
    amount: row.amount,
    paid: row.paid,
    remaining: row.remaining,
    vendorOpeningBalance: row.vendorOpeningBalance,
    vendorClosingBalance: row.vendorClosingBalance,
    customerOpeningBalance: row.customerOpeningBalance,
    customerClosingBalance: row.customerClosingBalance,
    accountOpeningBalance: row.accountOpeningBalance,
    accountClosingBalance: row.accountClosingBalance,
    refType: row.refType,
    refId: row.refId,
    note: row.note,
    createdByUserId: row.createdByUserId,
    lines: (row.lines ?? []).map((line) => ({
      id: line.id,
      productId: line.productId,
      qty: num(line.qty),
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      batchId: line.batchId,
    })),
  };
}
