// scripts/migrate-incomplete.js
// Run with `node scripts/migrate-incomplete.js`
// Requires Supabase client initialized with admin service key.

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Missing Supabase URL or service key in .env');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function fixIncompleteRecords() {
  const { data, error } = await supabase
    .from('attendance_records')
    .select('id, status, marks_awarded')
    .eq('marks_awarded', 1);

  if (error) {
    console.error('Error fetching records:', error.message);
    return;
  }

  const toUpdate = data?.filter(rec => rec.status !== 'COMPLETED') ?? [];
  console.log(`Found ${toUpdate.length} records to fix.`);

  for (const rec of toUpdate) {
    const { error: updError } = await supabase
      .from('attendance_records')
      .update({ status: 'COMPLETED' })
      .eq('id', rec.id);
    if (updError) {
      console.error(`Failed to update ${rec.id}:`, updError.message);
    } else {
      console.log(`Updated record ${rec.id} to COMPLETED`);
    }
  }
}

fixIncompleteRecords().then(() => {
  console.log('Migration finished.');
  process.exit(0);
});

