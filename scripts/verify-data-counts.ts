import 'dotenv/config';
import { supabaseAdmin } from '../src/server/supabase';

async function count(table: string) {
  const { count, error } = await supabaseAdmin
    .from(table)
    .select('*', { count: 'exact', head: true });
  return { table, count, error: error?.message || null };
}

async function main() {
  const results = await Promise.all([
    count('departments'),
    count('programmes'),
    count('schools'),
    count('users'),
    count('attendance_records'),
    count('audit_logs'),
    count('notifications'),
    count('student_assignments')
  ]);
  console.log('=== Row Counts ===');
  for (const r of results) {
    console.log(`${r.table}: ${r.count ?? 'ERR'}${r.error ? ' (' + r.error + ')' : ''}`);
  }
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });
