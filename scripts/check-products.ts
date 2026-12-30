import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const rows = await prisma().product.findMany({
    select: { sku: true, name: true, nameUr: true },
    orderBy: { sku: 'asc' },
  });
  console.log(JSON.stringify(rows));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
