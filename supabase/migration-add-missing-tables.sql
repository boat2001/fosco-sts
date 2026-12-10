-- ============================================================================
-- STS Management System
-- INCREMENTAL MIGRATION — add missing tables/columns (NON-DESTRUCTIVE)
--
-- The full schema.sql is destructive (drops and recreates every STS table).
-- This migration ONLY ADDS the newer tables and columns required by the
-- semester / class-member / check-in / level-dashboard / programme-history
-- features, while preserving all existing data (departments, programmes,
-- schools, users, attendance records, audit logs, notifications, etc.).
--
-- Root cause it fixes:
--   "Failed to create semester" (HTTP 500) occurs because the production
--   Supabase database is missing the `semesters` table. This migration adds:
--     • semesters            (missing table)
--     • class_members        (missing table)
--     • checkin_settings     (missing table)
--     • programme_history    (missing table)
--     • users.level          (missing column)
--     • users.semester       (missing column)
--     • users.auth_id        (missing column)
--
-- Run this file in: Supabase Dashboard → SQL Editor → New query → Run
-- (Safe to run multiple times — all statements are idempotent.)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. STUDENT ID SEQUENCE (required by registration)
-- ---------------------------------------------------------------------------
create sequence if not exists public.student_id_seq start 1;

create or replace function public.get_next_student_number()
returns integer
language plpgsql
security definer
as $$
begin
  return nextval('public.student_id_seq');
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. SEMESTERS (Admin-controlled open/close)
-- ---------------------------------------------------------------------------
create table if not exists public.semesters (
  id text primary key,
  name text not null check (name in ('First', 'Second')),
  academic_year text not null,
  status text not null default 'CLOSED' check (status in ('OPEN', 'CLOSED')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. CLASS MEMBERS (level-based student groups per school)
-- ---------------------------------------------------------------------------
create table if not exists public.class_members (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  student_name text not null,
  school_id text not null references public.schools(id) on delete cascade,
  school_name text not null,
  level integer not null check (level in (100, 200, 300, 400)),
  semester text not null check (semester in ('First', 'Second')),
  assigned_date timestamptz not null default now(),
  assigned_by text,
  unique(student_id, school_id, level, semester)
);

create index if not exists idx_class_members_school_level on public.class_members (school_id, level);

-- ---------------------------------------------------------------------------
-- 3. CHECK-IN SETTINGS (weekly schedule + countdown timer managed by admin)
-- ---------------------------------------------------------------------------
create table if not exists public.checkin_settings (
  id text primary key,
  enabled boolean not null default false,
  weekday text not null default 'Monday'
    check (weekday in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
  start_time text not null default '08:00',
  duration_minutes integer not null default 60,
  timer_started_at timestamptz,
  timer_ends_at timestamptz,
  active_week integer not null default 1,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. PROGRAMME HISTORY (auto-archived completion records / framed certificates)
-- ---------------------------------------------------------------------------
create table if not exists public.programme_history (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  student_name text not null,
  index_number text,
  programme_name text,
  department_name text,
  level integer not null check (level in (100, 200, 300, 400)),
  semester text not null check (semester in ('First', 'Second')),
  school_name text,
  total_marks integer not null default 0,
  completed_weeks integer not null default 0,
  attendance_percentage double precision not null default 0,
  completed_at timestamptz not null default now(),
  certificate_frame text not null default 'gold',
  status text not null default 'COMPLETED' check (status in ('COMPLETED'))
);

create index if not exists idx_programme_history_student on public.programme_history (student_id);
create index if not exists idx_programme_history_level on public.programme_history (level);

-- ---------------------------------------------------------------------------
-- 5. USERS — add missing columns (idempotent)
-- ---------------------------------------------------------------------------
-- The original users table allowed only ADMIN and STUDENT, but staff profiles
-- are stored in the same table and require the STAFF role.
alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check check (role in ('ADMIN', 'STUDENT', 'STAFF', 'ASSESSMENT_OFFICER'));

alter table public.users add column if not exists level integer check (level in (100, 200, 300, 400));
alter table public.users add column if not exists semester text check (semester in ('First', 'Second'));
alter table public.users add column if not exists auth_id uuid;
-- Flag for students who completed a semester and are awaiting admin
-- reassignment to a different school for the next semester.
alter table public.users add column if not exists pending_reassignment boolean default false;

-- ---------------------------------------------------------------------------
-- 6. STAFF AND PRESENTATION ASSESSMENTS
-- ---------------------------------------------------------------------------
alter table public.users add column if not exists active boolean default true;
alter table public.users add column if not exists assigned_levels integer[] default '{}';
alter table public.users add column if not exists staff_id text;
alter table public.users add column if not exists registration_request_id text unique;

create table if not exists public.presentation_assessments (
  id text primary key,
  level integer not null check (level in (100, 200, 300, 400)),
  title text not null,
  total_maximum_mark numeric not null check (total_maximum_mark >= 0),
  items jsonb not null default '[]'::jsonb,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null references public.users(id)
);

create table if not exists public.presentation_results (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  staff_id text not null references public.users(id),
  school_id text not null references public.schools(id),
  level integer not null check (level in (100, 200, 300, 400)),
  assessment_id text not null references public.presentation_assessments(id),
  item_marks jsonb not null default '{}'::jsonb,
  total_mark numeric not null check (total_mark >= 0),
  maximum_mark numeric not null check (maximum_mark >= 0),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(student_id, assessment_id)
);

create table if not exists public.presentation_result_corrections (
  id text primary key,
  result_id text not null references public.presentation_results(id) on delete cascade,
  admin_id text not null references public.users(id),
  student_id text not null references public.users(id),
  item_id text not null,
  previous_mark numeric not null,
  new_mark numeric not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY for the new tables
--    (The backend uses the service-role key, which bypasses RLS, so admin
--    writes continue to work. Public read policies are added for the
--    reference-like tables to match the existing departments/programmes/
--    schools pattern.)
-- ---------------------------------------------------------------------------
alter table public.semesters enable row level security;
alter table public.class_members enable row level security;
alter table public.checkin_settings enable row level security;
alter table public.programme_history enable row level security;
alter table public.presentation_assessments enable row level security;

-- Seed the official editable FOSCO presentation rubric for every supported level.
insert into public.presentation_assessments (id, level, title, total_maximum_mark, items, active, created_by)
select
  'assessment-official-' || level,
  level,
  'OFFICIAL FOSCO FINAL PRESENTATION RUBRIC',
  30,
  '[{"id":"heading-introduction","title":"A. HEADING & INTRODUCTION","maximumMark":2,"order":1},{"id":"clarity","title":"B. CLARITY","maximumMark":8,"order":2},{"id":"cohesion","title":"C. COHESION","maximumMark":10,"order":3},{"id":"organization","title":"D. ORGANIZATION","maximumMark":10,"order":4}]'::jsonb,
  true,
  (select id from public.users where role = 'ADMIN' order by created_at asc limit 1)
from (values (100),(200),(300),(400)) as levels(level)
where exists (select 1 from public.users where role = 'ADMIN')
on conflict (id) do nothing;
alter table public.presentation_results enable row level security;
alter table public.presentation_result_corrections enable row level security;

drop policy if exists "Public can read semesters" on public.semesters;
create policy "Public can read semesters" on public.semesters for select using (true);
drop policy if exists "Public can read checkin settings" on public.checkin_settings;
create policy "Public can read checkin settings" on public.checkin_settings for select using (true);

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================

create unique index if not exists idx_attendance_one_present_per_day
  on public.attendance_records (student_id, date)
  where status = 'PRESENT';

