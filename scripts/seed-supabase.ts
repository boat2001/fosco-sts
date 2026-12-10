/**
 * STS Management System
 * Supabase Seed Script
 *
 * Populates:
 *   - Departments (6)
 *   - Programmes (55)
 *   - Schools (32 Assin South & Assin Central out-posts)
 *   - Admin account (admin@sts.edu) in Supabase Auth + users profile
 *
 * Run with:
 *   npx tsx scripts/seed-supabase.ts
 *
 * Requires .env with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
 */

import 'dotenv/config';
import { supabaseAdmin } from '../src/server/supabase';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_PROGRAMMES,
  INITIAL_SCHOOLS
} from '../src/server/dbStore';

const ADMIN_EMAIL = 'admin@sts.edu';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

async function seedDepartments() {
  const { error } = await supabaseAdmin
    .from('departments')
    .upsert(INITIAL_DEPARTMENTS.map(d => ({ id: d.id, name: d.name, code: d.code })), { onConflict: 'id' });
  if (error) throw new Error(`Failed to seed departments: ${error.message}`);
  console.log(`✓ Seeded ${INITIAL_DEPARTMENTS.length} departments`);
}

async function seedProgrammes() {
  const { error } = await supabaseAdmin
    .from('programmes')
    .upsert(INITIAL_PROGRAMMES.map(p => ({ id: p.id, department_id: p.departmentId, name: p.name, code: p.code })), { onConflict: 'id' });
  if (error) throw new Error(`Failed to seed programmes: ${error.message}`);
  console.log(`✓ Seeded ${INITIAL_PROGRAMMES.length} programmes`);
}

async function seedSchools() {
  const { error } = await supabaseAdmin
    .from('schools')
    .upsert(INITIAL_SCHOOLS.map(s => ({
      id: s.id,
      name: s.name,
      district: s.district,
      department_id: s.departmentId,
      department_name: s.departmentName,
      latitude: s.latitude,
      longitude: s.longitude,
      attendance_radius_meters: s.attendanceRadiusMeters,
      qr_code_token: s.qrCodeToken,
      status: s.status,
      created_at: s.createdAt,
      student_count: 0
    })), { onConflict: 'id' });
  if (error) throw new Error(`Failed to seed schools: ${error.message}`);
  console.log(`✓ Seeded ${INITIAL_SCHOOLS.length} schools`);
}

async function seedAdmin() {
  // Check if admin profile already exists
  const { data: existing } = await supabaseAdmin
    .from('users')
    .select('id')
    .eq('email', ADMIN_EMAIL)
    .maybeSingle();

  if (existing) {
    console.log('✓ Admin profile already exists, skipping');
    return;
  }

  // Create admin auth user
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    email_confirm: true,
    user_metadata: { firstName: 'System', lastName: 'Administrator', role: 'ADMIN' }
  });

  if (authError) {
    throw new Error(`Failed to create admin auth user: ${authError.message}`);
  }

  const authUserId = authData?.user?.id;
  if (!authUserId) {
    throw new Error('Failed to get admin auth user id');
  }

  const { error: profileError } = await supabaseAdmin.from('users').insert({
    id: authUserId,
    auth_id: authUserId,
    email: ADMIN_EMAIL,
    phone: '+233240001122',
    role: 'ADMIN',
    first_name: 'System',
    last_name: 'Administrator',
    status: 'APPROVED',
    created_at: new Date().toISOString()
  });

  if (profileError) {
    throw new Error(`Failed to create admin profile: ${profileError.message}`);
  }

  console.log(`✓ Seeded admin account: ${ADMIN_EMAIL}`);
}

async function main() {
  console.log('STS Out Programme — Supabase Seed Script\n');

  if (ADMIN_PASSWORD.length < 16) {
    throw new Error('Set ADMIN_PASSWORD to a unique value of at least 16 characters before seeding.');
  }

  try {
    await seedDepartments();
    await seedProgrammes();
    await seedSchools();
    await seedAdmin();

    console.log('\n✓ All Supabase seed data has been applied successfully.');
  } catch (err: any) {
    console.error('\n✗ Seed failed:', err.message);
    process.exit(1);
  }
}

main();

