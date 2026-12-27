import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { env } from '../config/env.js';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

function createPool(): Pool {
  const pool = new Pool({
    connectionString: env.databaseUrl,
    max: 1,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    ssl: { rejectUnauthorized: false },
  });

  if (env.isVercel) {
    void import('@vercel/functions')
      .then(({ attachDatabasePool }) => {
        attachDatabasePool(pool);
      })
      .catch(() => {
        // Local/runtime without the helper still uses a tiny pool.
      });
  }

  return pool;
}

export function prisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const pool = globalForPrisma.pgPool ?? createPool();
    globalForPrisma.pgPool = pool;
    globalForPrisma.prisma = new PrismaClient({
      adapter: new PrismaPg(pool),
      transactionOptions: {
        maxWait: 10_000,
        timeout: 25_000,
      },
    });
  }
  return globalForPrisma.prisma;
}
