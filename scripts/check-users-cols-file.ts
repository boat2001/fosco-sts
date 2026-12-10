import 'dotenv/config';
import { supabaseAdmin } from '../src/server/supabase';
import fs from 'fs';
import path from 'path';

const OUT = path.join(process.cwd(), 'scripts', 'users-cols-output.txt');
const log = (msg: string) => {
  console.log(msg);
  fs.appendFileSync(OUT, msg + '\n', 'utf-8');
};

async function main() {
  fs.writeFileSync(OUT, '=== Users column diagnostic ===\n', 'utf-8');

  const { data: students } = await supabaseAdmin
    .from('users')
    .select('id, email, status')
    .eq('role', 'STUDENT')
    .limit(1);
  const sid = students?.[0]?.id;
  log('Sample student id: ' + (sid ?? 'NONE'));
  log('Sample student: ' + JSON.stringify(students?.[0] ?? null));

  if (sid) {
    const toggles: Array<[string, any]> = [
      ['assigned_school_id', 'sch-2'],
      ['assigned_school_name', 'Christian Home International School'],
      ['pending_reassignment', false],
      ['status', 'APPROVED']
    ];
    for (const [col, val] of toggles) {
      const update: any = {};
      update[col] = val;
      const { error } = await supabaseAdmin.from('users').update(update).eq('id', sid);
      log(`update users.${col}: ${error ? '✗ ' + error.message : '✓ OK'}`);
    }
  }

  const { data: d2, error: e2 } = await supabaseAdmin.from('users').select('assigned_school_id').limit(1);
  log('\nselect assigned_school_id: ' + (e2 ? '✗ ' + e2.message : JSON.stringify(d2)));

  const { data: d3, error: e3 } = await supabaseAdmin.from('users').select('assigned_school_name').limit(1);
  log('select assigned_school_name: ' + (e3 ? '✗ ' + e3.message : JSON.stringify(d3)));

  const { data: d4, error: e4 } = await supabaseAdmin.from('users').select('pending_reassignment').limit(1);
  log('select pending_reassignment: ' + (e4 ? '✗ ' + e4.message : JSON.stringify(d4)));

  const { data: d5, error: e5 } = await supabaseAdmin.from('users').select('level').limit(1);
  log('select level: ' + (e5 ? '✗ ' + e5.message : JSON.stringify(d5)));

  const { data: d6, error: e6 } = await supabaseAdmin.from('users').select('semester').limit(1);
  log('select semester: ' + (e6 ? '✗ ' + e6.message : JSON.stringify(d6)));

  log('\n=== DONE ===');
}

main().catch(err => { fs.appendFileSync(OUT, 'Fatal: ' + err.message + '\n', 'utf-8'); console.error('Fatal:', err); process.exit(1); });
