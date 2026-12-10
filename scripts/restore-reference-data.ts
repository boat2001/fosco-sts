import 'dotenv/config';
import { supabaseAdmin, supabaseConfigured } from '../src/server/supabase';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_PROGRAMMES,
  INITIAL_SCHOOLS
} from '../src/server/dbStore';

const applyChanges = process.argv.includes('--apply');
const CHUNK_SIZE = 1;

async function upsertInChunks<T extends object>(
  tableName: string,
  rows: T[],
  mapper: (row: T) => Record<string, unknown>
): Promise<number> {
  let inserted = 0;
  for (let index = 0; index < rows.length; index += CHUNK_SIZE) {
    const chunk = rows.slice(index, index + CHUNK_SIZE).map(mapper);
    const { data, error } = await supabaseAdmin
      .from(tableName)
      .upsert(chunk, { onConflict: 'id', ignoreDuplicates: true })
      .select('id');

    if (error) {
      throw new Error(`Failed to restore ${tableName} batch ${Math.floor(index / CHUNK_SIZE) + 1}: ${error.message}`);
    }

    inserted += data?.length || 0;
    console.log(`Restored ${tableName}: batch ${Math.floor(index / CHUNK_SIZE) + 1}/${Math.ceil(rows.length / CHUNK_SIZE)} (${chunk.length} rows)`);
  }
  return inserted;
}

async function main() {
  console.log('Reference-data recovery only');
  console.log(`Departments: ${INITIAL_DEPARTMENTS.length}`);
  console.log(`Programmes: ${INITIAL_PROGRAMMES.length}`);
  console.log(`Schools: ${INITIAL_SCHOOLS.length}`);
  console.log('Users, passwords, attendance, assignments, and notifications will not be changed.');

  if (!applyChanges) {
    console.log('Dry run only. Add --apply to upsert the reference data.');
    return;
  }

  if (!supabaseConfigured()) {
    throw new Error('Set SUPABASE_URL and a service-role/secret key before applying changes.');
  }

  const insertedDepartments = await upsertInChunks('departments', INITIAL_DEPARTMENTS, department => ({
    id: department.id,
    name: department.name,
    code: department.code
  }));

  const insertedProgrammes = await upsertInChunks('programmes', INITIAL_PROGRAMMES, programme => ({
    id: programme.id,
    department_id: programme.departmentId,
    name: programme.name,
    code: programme.code
  }));

  const insertedSchools = await upsertInChunks('schools', INITIAL_SCHOOLS, school => ({
    id: school.id,
    name: school.name,
    district: school.district,
    department_id: school.departmentId,
    department_name: school.departmentName,
    latitude: school.latitude,
    longitude: school.longitude,
    attendance_radius_meters: school.attendanceRadiusMeters,
    qr_code_token: school.qrCodeToken,
    status: school.status,
    created_at: school.createdAt
  }));

  console.log(`Inserted ${insertedDepartments} missing departments.`);
  console.log(`Inserted ${insertedProgrammes} missing programmes.`);
  console.log(`Inserted ${insertedSchools} missing schools.`);
  console.log('Existing reference rows and school student counts were left unchanged.');
}

main().catch(error => {
  console.error('Reference-data restore failed:', error.message);
  process.exitCode = 1;
});