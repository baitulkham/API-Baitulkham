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
  const existing = await db.productOnboarding.count();
  if (existing > 0) {
    console.log(`Onboarding already has ${existing} rows. Left unchanged.`);
    return;
  }

  const file = join(dirname(fileURLToPath(import.meta.url)), 'onboarding-catalog.json');
  const rows = JSON.parse(readFileSync(file, 'utf8')) as CatalogRow[];

  await db.productOnboarding.createMany({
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
    })),
  });

  console.log(`Seeded ${rows.length} onboarding names. Other fields left empty.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
