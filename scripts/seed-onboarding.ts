import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../src/lib/prisma.js';

type CatalogRow = {
  page: number;
  name: string;
  nameUr: string;
  type: 'RAW_MATERIAL' | 'TRADE_ITEM' | 'FINISHED';
  segment: 'PERFUME' | 'RAW' | 'CAPS' | 'TASBEEH' | 'ACCESSORY';
  unit: string;
  uncertain: boolean;
  note: string;
  sizeLabel?: string;
};

function skuFor(index: number, type: CatalogRow['type']) {
  const prefix = type === 'RAW_MATERIAL' ? 'RAW' : type === 'FINISHED' ? 'FIN' : 'TRD';
  return `${prefix}-${String(index).padStart(3, '0')}`;
}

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
      sourcePage: row.page,
      name: row.name,
      nameUr: row.nameUr,
      sku: skuFor(index + 1, row.type),
      segment: row.segment,
      type: row.type,
      unit: row.unit,
      salePrice: null,
      costPrice: null,
      wholesalePrice: null,
      qtyOnHand: null,
      lowStockAt: null,
      barcode: null,
      sizeLabel: row.sizeLabel ?? '',
      note: row.note,
      uncertain: row.uncertain,
      status: 'PENDING',
    })),
  });

  console.log(`Seeded ${rows.length} onboarding rows. Quantity and price left empty.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
