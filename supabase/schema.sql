drop table if exists public.class_members cascade;
drop table if exists public.programme_history cascade;
drop table if exists public.checkin_settings cascade;
drop table if exists public.semesters cascade;
drop table if exists public.notifications cascade;
drop table if exists public.audit_logs cascade;
drop table if exists public.attendance_records cascade;
drop table if exists public.student_assignments cascade;
drop table if exists public.users cascade;
drop table if exists public.schools cascade;
drop table if exists public.programmes cascade;
drop table if exists public.departments cascade;

drop sequence if exists public.student_id_seq cascade;
drop function if exists public.get_next_student_number() cascade;
drop function if exists public.update_school_student_count(text) cascade;

create table if not exists public.departments (
  id text primary key,
  name text not null,
  code text not null
);

create table if not exists public.programmes (
  id text primary key,
  department_id text not null references public.departments(id) on delete cascade,
  name text not null,
  code text not null
);

create table if not exists public.schools (
  id text primary key,
  name text not null,
  district text,
  department_id text not null references public.departments(id) on delete cascade,
  department_name text,
  latitude double precision not null,
  longitude double precision not null,
  attendance_radius_meters integer not null default 100,
  qr_code_token text unique not null,
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  student_count integer not null default 0
);

create table if not exists public.users (
  id text primary key,               
                                       
  email text unique not null,
  phone text,
  role text not null check (role in ('ADMIN', 'STUDENT', 'STAFF', 'ASSESSMENT_OFFICER')),
  first_name text not null,
  middle_name text,
  last_name text not null,
  student_id text unique,
  status text not null default 'PENDING APPROVAL'
    check (status in ('PENDING APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED')),
  profile_photo_url text,
  index_number text unique,
  department_id text references public.departments(id),
  department_name text,
  programme_id text references public.programmes(id),
  programme_name text,
  gender text check (gender in ('Male', 'Female', 'Other')),
  date_of_birth text,
  semester text check (semester in ('First', 'Second')),
  level integer check (level in (100, 200, 300, 400)),
assigned_school_id text references public.schools(id),
  assigned_school_name text,
  pending_reassignment boolean not null default false,  
  created_at timestamptz not null default now(),
  auth_id uuid unique                    
  ,registration_request_id text unique
);

create table if not exists public.student_assignments (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  student_name text not null,
  school_id text not null references public.schools(id) on delete cascade,
  school_name text not null,
  department_name text,
  programme_name text,
  assigned_date timestamptz not null default now(),
  assigned_by text
);

create table if not exists public.attendance_records (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  student_name text not null,
  school_id text not null references public.schools(id) on delete cascade,
  school_name text not null,
  week_number integer,
  date text not null,                
  time text,                          
  timestamp timestamptz not null default now(),
  check_in_timestamp timestamptz not null default now(),
  check_out_timestamp timestamptz,
  check_out_available_at timestamptz not null default (now() + interval '6 hours'),
  latitude double precision,
  longitude double precision,
  check_out_latitude double precision,
  check_out_longitude double precision,
  distance_meters integer,
  gps_verified boolean not null default true,
  check_out_gps_verified boolean not null default false,
  face_match_score double precision,
  liveness_verified boolean not null default true,
  selfie_photo_url text,
  status text not null check (status in ('PRESENT', 'LATE', 'REJECTED', 'ABSENT', 'INCOMPLETE', 'COMPLETED', 'CHECKED_IN', 'CHECKED_OUT')),
  rejection_reason text,
  marks_awarded integer not null default 0
);

create index if not exists idx_attendance_student_date on public.attendance_records (student_id, date);
create index if not exists idx_attendance_school on public.attendance_records (school_id);
create unique index if not exists idx_attendance_one_present_per_day
  on public.attendance_records (student_id, date)
  where status = 'PRESENT';
create unique index if not exists idx_attendance_one_active_session_per_day
  on public.attendance_records (student_id, date)
  where status = 'INCOMPLETE';

create table if not exists public.audit_logs (
  id text primary key,
  user_id text,
  user_name text not null,
  user_role text not null,
  action text not null,
  details text,
  ip_address text,
  timestamp timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  title text not null,
  message text,
  is_read boolean not null default false,
  type text not null default 'SYSTEM' check (type in ('APPROVAL', 'ATTENDANCE', 'SYSTEM', 'ASSIGNMENT')),
  created_at timestamptz not null default now()
);

create table if not exists public.semesters (
  id text primary key,
  name text not null check (name in ('First', 'Second')),
  academic_year text not null,
  status text not null default 'CLOSED' check (status in ('OPEN', 'CLOSED')),
  created_at timestamptz not null default now()
);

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

create table if not exists public.checkin_settings (
  id text primary key,
  level integer check (level is null or level in (100, 200, 300, 400)),
  school_id text,
  programme_id text,
  enabled boolean not null default false,
  weekday text not null default 'Monday'
    check (weekday in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')),
  start_time text not null default '08:00',
  duration_minutes integer not null default 60,
  timer_started_at timestamptz,
  timer_ends_at timestamptz,
  active_week integer not null default 1,
  week_number integer not null default 1,
  is_unlocked boolean not null default false,
  scheduled_date text,
  check_in_window_duration_seconds integer default 1800,
  checkout_duration_seconds integer default 3600,
  checkout_duration_minutes integer default 60,
  session_id text,
  updated_at timestamptz not null default now()
);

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

create sequence if not exists public.student_id_seq start 1;


create or replace function public.get_next_student_number()
returns integer
language plpgsql
security definer
as $$
declare next_num integer;
begin
  next_num := nextval('public.student_id_seq');
  return next_num;
end;
$$;

alter table public.departments enable row level security;
alter table public.programmes enable row level security;
alter table public.schools enable row level security;
alter table public.users enable row level security;
alter table public.student_assignments enable row level security;
alter table public.attendance_records enable row level security;
alter table public.audit_logs enable row level security;
alter table public.notifications enable row level security;


create policy "Public can read departments" on public.departments for select using (true);
create policy "Public can read programmes" on public.programmes for select using (true);
create policy "Public can read schools" on public.schools for select using (true);


create policy "Users can read own profile" on public.users for select to authenticated using (auth.uid() = auth_id);

create or replace function public.update_school_student_count(school_id text)
returns void
language plpgsql
as $$
begin
  update public.schools
  set student_count = (
    select count(*) from public.users
    where assigned_school_id = school_id and role = 'STUDENT' and status = 'APPROVED'
  )
  where id = school_id;
end;
$$;

