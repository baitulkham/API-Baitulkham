import 'dotenv/config';
import pg from 'pg';

const client = new pg.Client({
  connectionString: process.env.DIRECT_URL,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
const tables = await client.query(
  `select table_name from information_schema.tables where table_schema='public' order by 1`,
);
console.log('tables', tables.rows.map((r) => r.table_name).join(','));
const pub = await client.query(
  `select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`,
);
console.log('realtime', pub.rows.map((r) => r.tablename).join(',') || '(none)');
const cash = await client.query(`select id, opening_balance, balance from accounts`);
console.log('accounts', JSON.stringify(cash.rows));
await client.end();
