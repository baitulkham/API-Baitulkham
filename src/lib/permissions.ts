export type PermissionKind = 'MENU' | 'FEATURE';

export interface PermissionDef {
  key: string;
  name: string;
  nameUr: string;
  kind: PermissionKind;
  groupKey: string;
  sortOrder: number;
}

export const PERMISSIONS: readonly PermissionDef[] = [
  { key: 'dashboard', name: 'Dashboard', nameUr: 'ڈیش بورڈ', kind: 'MENU', groupKey: 'shop', sortOrder: 10 },
  { key: 'sales', name: 'Sales', nameUr: 'فروخت', kind: 'MENU', groupKey: 'shop', sortOrder: 20 },
  { key: 'purchases', name: 'Purchases', nameUr: 'خریداری', kind: 'MENU', groupKey: 'shop', sortOrder: 30 },
  { key: 'products', name: 'Products', nameUr: 'مصنوعات', kind: 'MENU', groupKey: 'stock', sortOrder: 40 },
  { key: 'inventory', name: 'Inventory', nameUr: 'اسٹاک', kind: 'MENU', groupKey: 'stock', sortOrder: 50 },
  { key: 'recipes', name: 'Recipes', nameUr: 'ریسپی', kind: 'MENU', groupKey: 'stock', sortOrder: 60 },
  { key: 'production', name: 'Production', nameUr: 'پروڈکشن', kind: 'MENU', groupKey: 'stock', sortOrder: 70 },
  { key: 'customers', name: 'Customers', nameUr: 'گاہک', kind: 'MENU', groupKey: 'parties', sortOrder: 80 },
  { key: 'vendors', name: 'Vendors', nameUr: 'سپلائر', kind: 'MENU', groupKey: 'parties', sortOrder: 90 },
  { key: 'accounts', name: 'Accounts', nameUr: 'اکاؤنٹس', kind: 'MENU', groupKey: 'parties', sortOrder: 95 },
  { key: 'expenses', name: 'Expenses', nameUr: 'خرچہ', kind: 'MENU', groupKey: 'shop', sortOrder: 100 },
  { key: 'reports', name: 'Reports', nameUr: 'رپورٹس', kind: 'MENU', groupKey: 'shop', sortOrder: 110 },
  { key: 'closing', name: 'Day closing', nameUr: 'دن بند', kind: 'MENU', groupKey: 'shop', sortOrder: 112 },
  { key: 'settings', name: 'Settings', nameUr: 'ترتیبات', kind: 'MENU', groupKey: 'admin', sortOrder: 115 },
  { key: 'onboarding', name: 'Onboarding', nameUr: 'آن بورڈنگ', kind: 'MENU', groupKey: 'admin', sortOrder: 118 },
  { key: 'users', name: 'Users', nameUr: 'صارفین', kind: 'MENU', groupKey: 'admin', sortOrder: 120 },
  { key: 'roles', name: 'Roles & access', nameUr: 'رولز', kind: 'MENU', groupKey: 'admin', sortOrder: 130 },
  { key: 'sales.create', name: 'Create sale', nameUr: 'سیل لکھیں', kind: 'FEATURE', groupKey: 'sales', sortOrder: 200 },
  { key: 'sales.view_all', name: 'View all sales', nameUr: 'تمام سیلز', kind: 'FEATURE', groupKey: 'sales', sortOrder: 210 },
  { key: 'products.write', name: 'Edit products', nameUr: 'مصنوعات تبدیل', kind: 'FEATURE', groupKey: 'stock', sortOrder: 220 },
  { key: 'accounts.write', name: 'Manage accounts', nameUr: 'اکاؤنٹ کنٹرول', kind: 'FEATURE', groupKey: 'parties', sortOrder: 225 },
  { key: 'users.write', name: 'Manage users', nameUr: 'صارفین کنٹرول', kind: 'FEATURE', groupKey: 'admin', sortOrder: 230 },
  { key: 'roles.write', name: 'Manage roles', nameUr: 'رولز کنٹرول', kind: 'FEATURE', groupKey: 'admin', sortOrder: 240 },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

export const DEFAULT_ROLES = [
  {
    id: 'role-admin',
    slug: 'admin',
    name: 'Admin',
    nameUr: 'ایڈمن',
    isSystem: true,
    isAdmin: true,
    permissions: PERMISSION_KEYS,
  },
  {
    id: 'role-manager',
    slug: 'manager',
    name: 'Manager',
    nameUr: 'منیجر',
    isSystem: true,
    isAdmin: false,
    permissions: [
      'dashboard',
      'sales',
      'purchases',
      'products',
      'inventory',
      'recipes',
      'production',
      'customers',
      'vendors',
      'accounts',
      'expenses',
      'reports',
      'closing',
      'settings',
      'sales.create',
      'sales.view_all',
      'products.write',
      'accounts.write',
    ],
  },
  {
    id: 'role-salesman',
    slug: 'salesman',
    name: 'Salesman',
    nameUr: 'سیلزمین',
    isSystem: true,
    isAdmin: false,
    permissions: ['dashboard', 'sales', 'customers', 'sales.create'],
  },
] as const;
