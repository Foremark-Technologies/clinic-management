// Explicit, one-time initialization of a separate, empty Neon demo branch.
import { Pool } from '@neondatabase/serverless';
import { readFileSync } from 'node:fs';
import { files, insertLogins, type Seed } from './database';
import { requestSchema } from '../migrations/003_appointment_requests';
if (
  process.env.INIT_EMPTY_DEMO !== 'yes' ||
  !process.env.DATABASE_URL?.startsWith('postgres') ||
  !process.env.CSRF_SECRET ||
  process.env.CSRF_SECRET.length < 32 ||
  process.env.CSRF_SECRET === process.env.SESSION_SECRET
)
  throw Error('Set distinct secrets and INIT_EMPTY_DEMO=yes for an empty demo branch.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  if ((await client.query("SELECT 1 FROM pg_tables WHERE schemaname='public' LIMIT 1")).rowCount)
    throw Error('Use an empty database.');
  for (const file of files) await client.query(readFileSync(file, 'utf8'));
  await client.query(requestSchema);
  await insertLogins(
    { query: async (sql, args) => (await client.query(sql, args)).rows },
    process.env as unknown as Seed,
  );
  await client.query('COMMIT');
  console.log('Demo ready.');
} catch (e) {
  await client.query('ROLLBACK');
  throw e;
} finally {
  client.release();
  await pool.end();
}
