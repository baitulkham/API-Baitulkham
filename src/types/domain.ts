export type Segment = 'PERFUME' | 'RAW' | 'CAPS' | 'TASBEEH' | 'ACCESSORY';
export type ProductType = 'RAW_MATERIAL' | 'FINISHED' | 'TRADE_ITEM';
export type Feature =
  | 'dashboard'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'production'
  | 'recipes'
  | 'vendors'
  | 'customers'
  | 'expenses'
  | 'users'
  | 'products'
  | 'reports'
  | 'closing'
  | 'settings'
  | 'roles';

export const SEGMENTS: readonly Segment[] = [
  'PERFUME',
  'RAW',
  'CAPS',
  'TASBEEH',
  'ACCESSORY',
];

export const PRODUCT_TYPES: readonly ProductType[] = [
  'RAW_MATERIAL',
  'FINISHED',
  'TRADE_ITEM',
];

export interface AuthRole {
  id: string;
  slug: string;
  name: string;
  nameUr: string;
  isAdmin: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: AuthRole;
  permissions: string[];
  active: boolean;
  tokenVersion: number;
}

export function hasPermission(user: AuthUser, key: string): boolean {
  return user.role.isAdmin || user.permissions.includes(key);
}

export interface Product {
  id: string;
  name: string;
  nameUr: string;
  sku: string;
  segment: Segment;
  type: ProductType;
  unit: string;
  salePrice: number;
  costPrice: number;
  qtyOnHand: number;
  lowStockAt: number;
}

export interface Vendor {
  id: string;
  name: string;
  phone: string;
  city: string;
  balance: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  balance: number;
}

export interface SaleLine {
  productId: string;
  qty: number;
  unitPrice: number;
}

export interface Sale {
  id: string;
  date: string;
  customerId: string | null;
  customerName: string;
  lines: SaleLine[];
  total: number;
  paid: number;
  note: string;
  soldByUserId: string | null;
}

export interface Purchase {
  id: string;
  date: string;
  vendorId: string;
  lines: SaleLine[];
  total: number;
  paid: number;
  note: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  amount: number;
  note: string;
}

export interface RecipeIngredient {
  productId: string;
  qtyPerUnit: number;
}

export interface Recipe {
  id: string;
  name: string;
  nameUr: string;
  finishedProductId: string;
  ingredients: RecipeIngredient[];
}

export interface ProductionRun {
  id: string;
  date: string;
  recipeId: string;
  qtyProduced: number;
  totalRawCost: number;
}

export interface StockMove {
  id: string;
  date: string;
  productId: string;
  direction: 'IN' | 'OUT';
  qty: number;
  reason: 'SALE' | 'PURCHASE' | 'PRODUCTION' | 'ADJUSTMENT';
  refId: string;
}

export interface ShopUserPublic {
  id: string;
  name: string;
  phone: string;
  roleId: string;
  role: AuthRole;
  active: boolean;
}
