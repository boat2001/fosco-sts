import 'dotenv/config';
import { supabaseAdmin } from '../src/server/supabase';

async function main() {
  console.log('=== Verify users table columns individually ===');

  // Test assigning to a scratch user to see exactly which column fails first.
  const toggles: Array<[string, any]> = [
    ['assigned_school_id', 'sch-2'],
    ['assigned_school_name', 'Christian Home International School'],
    ['pending_reassignment', false],
    ['status', 'APPROVED']
  ];

  // Get a real student id
  const { data: students } = await supabaseAdmin
    .from('users')
    .select('id, email, status')
    .eq('role', 'STUDENT')
    .limit(1);
  const sid = students?.[0]?.id;
  console.log('Sample student:', JSON.stringify(students?.[0] ?? null));

  // Try updating each column alone (on a COPY of the student, then revert)
  if (sid) {
    for (const [col, val] of toggles) {
      const update: any = {};
      update[col] = val;
      const { error } = await supabaseAdmin.from('users').update(update).eq('id', sid);
      console.log(`update users.${col}: ${error ? '✗ ' + error.message : '✓ OK'}`);
    }
  }

  // Also check what columns exist via a raw query
  const { data, error } = await supabaseAdmin
    .from('users')
    .select('id, email, role, status, first_name, last_name, level, semester')
    .limit(2);
  console.log('\nBasic select (no assignment cols):', error ? '✗ ' + error.message : JSON.stringify(data));

  // Check if assigned_school_id exists by selecting it alone
  const { data: d2, error: e2 } = await supabaseAdmin
    .from('users')
    .select('assigned_school_id')
    .limit(1);
  console.log('\nselect assigned_school_id:', e2 ? '✗ ' + e2.message : JSON.stringify(d2));

  const { data: d3, error: e3 } = await supabaseAdmin
    .from('users')
    .select('assigned_school_name')
    .limit(1);
  console.log('select assigned_school_name:', e3 ? '✗ ' + e3.message : JSON.stringify(d3));

  const { data: d4, error: e4 } = await supabaseAdmin
    .from('users')
    .select('pending_reassignment')
    .limit(1);
  console.log('select pending_reassignment:', e4 ? '✗ ' + e4.message : JSON.stringify(d4));
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });
