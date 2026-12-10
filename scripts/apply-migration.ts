/**
 * STS Management System
 * Apply the pending_reassignment hotfix migration to Supabase via the
 * Management API (the only programmatic way to run DDL with a token).
 *
 * Requires a Supabase PERSONAL ACCESS TOKEN (not the service_role key):
 *   Supabase Dashboard → Account → Access Tokens → Generate new token
 *
 * Usage:
 *   $env:SUPABASE_ACCESS_TOKEN="sbp_xxxx"   (PowerShell)
 *   npx tsx scripts/apply-migration.ts
 */

const PROJECT_REF = 'grjbofoykcwkdmxfkfnm'; // from SUPABASE_URL
const API = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`;

const SQL = `
-- 1. users role and pending_reassignment (critical production fixes)
alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check check (role in ('ADMIN', 'STUDENT', 'STAFF', 'ASSESSMENT_OFFICER'));

alter table public.users
  add column if not exists pending_reassignment boolean default false;

-- 2. defensive: ensure assigned_school_id / assigned_school_name exist
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'assigned_school_id'
  ) then
    execute 'alter table public.users add column assigned_school_id text references public.schools(id)';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'assigned_school_name'
  ) then
    execute 'alter table public.users add column assigned_school_name text';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'level'
  ) then
    execute 'alter table public.users add column level integer check (level in (100,200,300))';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'semester'
  ) then
    execute 'alter table public.users add column semester text check (semester in (''First'',''Second''))';
  end if;
end $$;

-- verify
select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'users'
order by ordinal_position;
`;

async function main() {
  const token = process.env.SUPABASE_ACCESS_TOKEN || '';
  if (!token) {
    console.error(
      '❌ SUPABASE_ACCESS_TOKEN is not set.\n' +
      'Generate one at Supabase Dashboard → Account → Access Tokens, then:\n' +
      '  $env:SUPABASE_ACCESS_TOKEN="sbp_xxxx"\n' +
      'then re-run this script.'
    );
    process.exit(1);
  }

  console.log('Applying migration to project:', PROJECT_REF);
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query: SQL })
  });

  const text = await res.text();
  console.log('HTTP', res.status);
  console.log(text);

  if (res.ok) {
    console.log('\n✅ Migration applied. Output above lists the users table columns.');
    console.log('Now re-assign the affected student from the admin portal.');
  } else {
    console.error('\n❌ Migration failed. See response above.');
    process.exit(1);
  }
}

main().catch(err => { console.error('Fatal:', err); process.exit(1); });
