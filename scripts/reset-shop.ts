import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/lib/prisma.js';

type CatalogRow = {
  name: string;
  nameUr: string;
};

async function main() {
  const db = prisma();
  const admin = await db.user.findFirst({
    where: { role: { isAdmin: true } },
    orderBy: { createdAt: 'asc' },
  });
  if (!admin) throw new Error('Admin user not found. Database was not cleared.');

  await db.$transaction(async (tx) => {
    await tx.salePayment.deleteMany();
    await tx.saleLine.deleteMany();
    await tx.sale.deleteMany();
    await tx.saleHold.deleteMany();
    await tx.purchaseLine.deleteMany();
    await tx.batchMove.deleteMany();
    await tx.transactionLine.deleteMany();
    await tx.inventoryBatch.deleteMany();
    await tx.purchase.deleteMany();
    await tx.stockMove.deleteMany();
    await tx.recipeIngredient.deleteMany();
    await tx.productionRun.deleteMany();
    await tx.recipe.deleteMany();
    await tx.expense.deleteMany();
    await tx.shopTransaction.deleteMany();
    await tx.dayClose.deleteMany();
    await tx.deviceToken.deleteMany();
    await tx.product.deleteMany();
    await tx.vendor.deleteMany();
    await tx.customer.deleteMany({ where: { id: { not: 'c1' } } });
    await tx.account.deleteMany({ where: { id: { not: 'acc-cash' } } });
    await tx.user.deleteMany({ where: { id: { not: admin.id } } });
    await tx.productOnboarding.deleteMany();

    await tx.customer.upsert({
      where: { id: 'c1' },
      create: { id: 'c1', name: 'Walk-in', phone: '', balance: 0 },
      update: { name: 'Walk-in', phone: '', openingBalance: 0, balance: 0, creditLimit: 0, dueDate: '' },
    });
    await tx.account.upsert({
      where: { id: 'acc-cash' },
      create: {
        id: 'acc-cash',
        name: 'Cash',
        nameUr: 'کیش',
        type: 'CASH',
        openingBalance: 0,
        balance: 0,
        isDefault: true,
        active: true,
      },
      update: {
        name: 'Cash',
        nameUr: 'کیش',
        type: 'CASH',
        openingBalance: 0,
        balance: 0,
        isDefault: true,
        active: true,
      },
    });
    await tx.shopSetting.upsert({
      where: { id: 'shop' },
      create: { id: 'shop' },
      update: {
        shopName: 'Bait ul Hamd',
        shopNameUr: 'بیت الحمد',
        phone: '',
        address: '',
        logoUrl: '',
        invoiceFooter: '',
        invoiceFooterUr: '',
        nextInvoiceNo: 1,
        disabledAccountIds: '[]',
        defaultLowStockAt: 2,
      },
    });

    const file = join(dirname(fileURLToPath(import.meta.url)), 'onboarding-catalog.json');
    const rows = JSON.parse(readFileSync(file, 'utf8')) as CatalogRow[];
    await tx.productOnboarding.createMany({
      data: rows.map((row, index) => ({
        id: `onb-${String(index + 1).padStart(3, '0')}`,
        sortOrder: index + 1,
        sourcePage: 0,
        name: row.name,
        nameUr: row.nameUr,
        sku: '',
        segment: null,
        type: null,
        unit: '',
        salePrice: null,
        costPrice: null,
        wholesalePrice: null,
        qtyOnHand: null,
        lowStockAt: null,
        barcode: null,
        sizeLabel: '',
        note: '',
        uncertain: false,
        status: 'PENDING',
        productId: null,
      })),
    });
  });

  const [users, products, onboarding, customers, vendors, accounts, sales] = await Promise.all([
    db.user.count(),
    db.product.count(),
    db.productOnboarding.count(),
    db.customer.count(),
    db.vendor.count(),
    db.account.count(),
    db.sale.count(),
  ]);
  console.log(JSON.stringify({ admin: admin.id, users, products, onboarding, customers, vendors, accounts, sales }));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
