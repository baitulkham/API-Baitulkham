import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const db = prisma();

  await db.account.upsert({
    where: { id: 'acc-cash' },
    create: {
      id: 'acc-cash',
      name: 'Cash',
      nameUr: 'نقد',
      type: 'CASH',
      openingBalance: 0,
      balance: 0,
      isDefault: true,
      active: true,
    },
    update: { name: 'Cash', nameUr: 'نقد', isDefault: true, active: true },
  });

  await db.customer.upsert({
    where: { id: 'c1' },
    create: {
      id: 'c1',
      name: 'Walk-in Customer',
      phone: '-',
      openingBalance: 0,
      balance: 0,
    },
    update: { name: 'Walk-in Customer', phone: '-' },
  });

  console.log('Shop defaults ready: cash account and walk-in customer.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma().$disconnect();
  });
