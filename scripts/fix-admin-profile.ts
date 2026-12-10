/**
 * Fix script — re-creates the missing ADMIN profile in public.users.
 *
 * This script links the existing auth user to a profile row in public.users.
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || '';
const SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

const ADMIN_EMAIL = 'admin@sts.edu';
const ADMIN_PHONE = '+233240001122';

const admin = createClient(URL, SECRET, { auth: { persistSession: false } });

async function main() {
  // 1. Find the existing admin auth user by email
  const { data: authUsers, error: listErr } = await admin.auth.admin.listUsers();
  if (listErr) throw new Error('Failed to list auth users: ' + listErr.message);

  let authUser = (authUsers?.users || []).find(u => (u.email || '').toLowerCase() === ADMIN_EMAIL);
  if (!authUser) {
    const password = process.env.ADMIN_PASSWORD || '';
    if (password.length < 16) {
      throw new Error('Set ADMIN_PASSWORD to a unique value of at least 16 characters before creating the admin account.');
    }
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { firstName: 'System', lastName: 'Administrator', role: 'ADMIN' }
    });
    if (createErr || !created.user) throw new Error('Failed to create admin auth user: ' + (createErr?.message || 'unknown error'));
    authUser = created.user;
    console.log('✓ Created admin Auth user');
  }
  console.log(`✓ Found admin auth user: ${authUser.email} | id=${authUser.id}`);

  // 2. Check if a profile already exists for this auth user
  const { data: existing } = await admin
    .from('users')
    .select('id')
    .eq('email', ADMIN_EMAIL)
    .maybeSingle();

  if (existing) {
    console.log('✓ Admin profile already exists (id=' + existing.id + '). Nothing to do.');
    return;
  }

  // 3. Insert the admin profile linked to the auth user id
  const { data: inserted, error: insertErr } = await admin
    .from('users')
    .insert({
      id: authUser.id,
      auth_id: authUser.id,
      email: ADMIN_EMAIL,
      phone: ADMIN_PHONE,
      role: 'ADMIN',
      first_name: 'System',
      last_name: 'Administrator',
      status: 'APPROVED',
      created_at: new Date().toISOString()
    })
    .select()
    .single();

  if (insertErr?.message.includes('auth_id')) {
    const retry = await admin.from('users').insert({
      id: authUser.id,
      auth_id: authUser.id,
      email: ADMIN_EMAIL,
      phone: ADMIN_PHONE,
      role: 'ADMIN',
      first_name: 'System',
      last_name: 'Administrator',
      status: 'APPROVED',
      created_at: new Date().toISOString()
    }).select().single();
    if (!retry.error) return console.log('Admin profile created successfully.');
  }

  if (insertErr) {
    throw new Error('Failed to insert admin profile: ' + insertErr.message);
  }

  console.log('Admin profile created successfully:', inserted.id);
}

main().catch(err => {
  console.error('✗ Fix failed:', err.message);
  process.exit(1);
});
