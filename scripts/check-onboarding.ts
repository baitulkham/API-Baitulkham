import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const db = prisma();
  const [onboarding, pending, withQty, withPrice, products] = await Promise.all([
    db.productOnboarding.count(),
    db.productOnboarding.count({ where: { status: 'PENDING' } }),
    db.productOnboarding.count({ where: { qtyOnHand: { not: null } } }),
    db.productOnboarding.count({
      where: {
        OR: [{ salePrice: { not: null } }, { costPrice: { not: null } }],
      },
    }),
    db.product.count(),
  ]);
  console.log(
    JSON.stringify({ onboarding, pending, withQty, withPrice, products }),
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
