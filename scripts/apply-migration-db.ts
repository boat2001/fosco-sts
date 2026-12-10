/**
 * STS Management System
 * Apply the pending_reassignment hotfix migration directly to the Postgres
 * database using the SUPABASE database connection string (DATABASE_URL).
 *
 * Requires the `pg` client and a DATABASE_URL connection string:
 *   Supabase Dashboard → Project Settings → Database → Connection string
 *   (URI) → postgres://postgres.[ref]:[password]@aws-0-...pooler.supabase.com:6543/postgres
 *
 * Usage (PowerShell):
 *   $env:DATABASE_URL="postgres://postgres.xxxx:password@aws-0-region.pooler.supabase.com:6543/postgres"
 *   npm install pg          # one-time
 *   npx tsx scripts/apply-migration-db.ts
 */

import 'dotenv/config';
import fs from 'fs';
import path from 'path';

const OUT = path.join(process.cwd(), 'scripts', 'apply-migration-db-output.txt');
const log = (msg: string) => {
  console.log(msg);
  fs.appendFileSync(OUT, msg + '\n', 'utf-8');
};

const migrationFiles = [
  'migration-add-admin-coordinator-roles.sql',
  'migration-admin-distribution-and-settings.sql'
];

async function main() {
  fs.writeFileSync(OUT, '=== Apply migration via DATABASE_URL ===\n', 'utf-8');

  const connectionString = process.env.DATABASE_URL || '';
  if (!connectionString) {
    log('❌ DATABASE_URL is not set.');
    log('Set it in the workspace .env or process environment:');
    log('DATABASE_URL=postgresql://postgres.<ref>:<percent-encoded-password>@<pooler-host>:6543/postgres');
    process.exit(1);
  }

  // Load pg dynamically
  let pg: any;
  try {
    pg = await import('pg');
  } catch {
    log('❌ The "pg" package is required. Run:  npm install pg');
    process.exit(1);
  }

  const { Client } = pg;
  const client = new Client({ connectionString });
  await client.connect();
  log('✅ Connected to Postgres via DATABASE_URL.');

  try {
    await client.query('BEGIN');
    for (const fileName of migrationFiles) {
      const sql = fs.readFileSync(path.join(process.cwd(), 'supabase', fileName), 'utf8');
      log(`Running ${fileName}...`);
      await client.query(sql);
    }

    const verification = await client.query(`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name in (
          'system_settings',
          'school_eligibility_rules',
          'school_level_capacity',
          'student_import_batches',
          'student_import_rows'
        )
      order by table_name
    `);

    await client.query('COMMIT');
    log('Migration executed successfully.');
    log('\nRequired tables:');
    for (const row of verification.rows) log(`  - ${row.table_name}`);
    log('\n✅ Done. The new super-admin and import features are ready for database use.');
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => undefined);
    log('❌ Migration failed: ' + err.message);
    throw err;
  } finally {
    await client.end();
  }
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });
