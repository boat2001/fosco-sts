-- Supervisor Assessment Module upgrade
alter table public.users add column if not exists promoted_to_supervisor_at timestamptz;
alter table public.users add column if not exists promoted_by_id text references public.users(id);
alter table public.users add column if not exists promoted_by_name text;
alter table public.users add column if not exists supervisor_status text;

alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role in ('ADMIN','STS_COORDINATOR','LECTURER','SUPERVISOR','STAFF','ASSESSMENT_OFFICER','STUDENT'));

create table if not exists public.supervisor_school_assignments (
  id text primary key,
  supervisor_id text not null references public.users(id) on delete cascade,
  school_id text not null references public.schools(id) on delete cascade,
  assigned_levels integer[] not null default '{}',
  promoted_by_id text references public.users(id),
  promoted_at timestamptz not null default now(),
  unique(supervisor_id, school_id)
);

create table if not exists public.weekly_report_assessments (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  supervisor_id text not null references public.users(id),
  school_id text not null references public.schools(id),
  academic_year text not null,
  level integer not null check (level in (100,200,300)),
  week_number integer not null check (week_number between 1 and 6),
  score numeric not null check (score >= 0 and score <= 5),
  comment text,
  evidence_path text,
  status text not null default 'IN_PROGRESS' check (status in ('PENDING','IN_PROGRESS','READY_FOR_SUBMISSION','SUBMITTED','RETURNED','APPROVED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(student_id, academic_year, week_number)
);

create table if not exists public.supervisor_assessment_submissions (
  id text primary key,
  student_id text not null references public.users(id) on delete cascade,
  supervisor_id text not null references public.users(id),
  school_id text not null references public.schools(id),
  academic_year text not null,
  level integer not null check (level in (100,200,300)),
  raw_weekly_score numeric not null check (raw_weekly_score between 0 and 30),
  converted_weekly_score numeric not null check (converted_weekly_score between 0 and 15),
  heading_introduction_score numeric not null check (heading_introduction_score between 0 and 2),
  clarity_score numeric not null check (clarity_score between 0 and 8),
  cohesion_score numeric not null check (cohesion_score between 0 and 10),
  organization_score numeric not null check (organization_score between 0 and 10),
  presentation_score numeric not null check (presentation_score between 0 and 30),
  combined_score numeric not null check (combined_score between 0 and 45),
  supervisor_remarks text,
  status text not null default 'SUBMITTED' check (status in ('SUBMITTED','RETURNED','APPROVED')),
  submitted_at timestamptz not null default now(),
  returned_at timestamptz,
  approved_at timestamptz,
  unique(student_id, academic_year)
);

create table if not exists public.supervisor_assessment_audit (
  id text primary key,
  submission_id text references public.supervisor_assessment_submissions(id) on delete cascade,
  action text not null,
  actor_id text references public.users(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.supervisor_school_assignments enable row level security;
alter table public.weekly_report_assessments enable row level security;
alter table public.supervisor_assessment_submissions enable row level security;
alter table public.supervisor_assessment_audit enable row level security;
