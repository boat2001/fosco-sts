import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || '';
const KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const admin = createClient(URL, KEY, { auth: { persistSession: false } });

async function main() {
  console.log('=== Check users table assignment columns ===');
  const { data, error } = await admin
    .from('users')
    .select('id, email, role, status, assigned_school_id, assigned_school_name, pending_reassignment')
    .limit(100);
  if (error) {
    console.log('ERROR (column missing?):', error.message);
  } else {
    console.log('Rows returned:', data.length);
    console.log(JSON.stringify(data, null, 2));
  }

  // Check schools table
  console.log('\n=== Schools table ===');
  const { data: schools, error: schErr } = await admin
    .from('schools')
    .select('id, name, qr_code_token, status')
    .limit(5);
  if (schErr) {
    console.log('ERROR:', schErr.message);
  } else {
    console.log(JSON.stringify(schools, null, 2));
  }

  // Check student_assignments
  console.log('\n=== student_assignments table ===');
  const { data: asgn, error: asgnErr } = await admin
    .from('student_assignments')
    .select('*')
    .order('assigned_date', { ascending: false })
    .limit(5);
  if (asgnErr) {
    console.log('ERROR:', asgnErr.message);
  } else {
    console.log(JSON.stringify(asgn, null, 2));
  }
}

main().catch(err => { console.error('Fatal:', err.message); process.exit(1); });

