alter table public.users add column if not exists previous_level integer;
alter table public.users add column if not exists previous_assigned_school_id text;
alter table public.users add column if not exists previous_assigned_school_name text;
alter table public.users add column if not exists pending_reassignment boolean not null default false;
alter table public.users add column if not exists auth_id uuid;
alter table public.users add column if not exists assigned_supervisor_name text;

alter table public.student_assignments add column if not exists level integer;

do $$
begin
  if to_regclass('public.programme_history') is not null
     and to_regclass('public.class_members') is not null then
    execute $backfill$
      with prior_placements as (
        select
          u.id as student_id,
          max(prior.level) as previous_level,
          (array_agg(prior.school_id order by prior.level desc)
            filter (where prior.school_id is not null))[1] as previous_school_id,
          (array_agg(prior.school_name order by prior.level desc)
            filter (where prior.school_name is not null))[1] as previous_school_name
        from public.users u
        left join lateral (
          select ph.level, null::text as school_id, ph.school_name
          from public.programme_history ph
          where ph.student_id = u.id and ph.level < u.level
          union all
          select cm.level, cm.school_id, cm.school_name
          from public.class_members cm
          where cm.student_id = u.id and cm.level < u.level
          union all
          select sa.level, sa.school_id, sa.school_name
          from public.student_assignments sa
          where sa.student_id = u.id and sa.level < u.level
        ) prior on true
        where u.role = 'STUDENT' and u.level is not null
        group by u.id
      )
      update public.users u
      set previous_level = coalesce(u.previous_level, p.previous_level),
          previous_assigned_school_id = coalesce(u.previous_assigned_school_id, u.assigned_school_id, p.previous_school_id),
          previous_assigned_school_name = coalesce(u.previous_assigned_school_name, u.assigned_school_name, p.previous_school_name),
          assigned_school_id = null,
          assigned_school_name = null,
          pending_reassignment = true
      from prior_placements p
      where p.student_id = u.id
        and u.role = 'STUDENT'
        and u.status = 'APPROVED'
        and (
          u.pending_reassignment = true
          or (
            p.previous_level is not null
            and not exists (
              select 1
              from public.class_members current_placement
              where current_placement.student_id = u.id
                and current_placement.level = u.level
                and current_placement.school_id = u.assigned_school_id
            )
          )
        )
    $backfill$;
  end if;
end $$;

notify pgrst, 'reload schema';

update public.schools s
set student_count = (
  select count(*)::integer
  from public.users u
  where u.role = 'STUDENT' and u.assigned_school_id = s.id
);

create table if not exists public.attendance_override_requests (
  id text primary key,
  student_id text,
  student_name text not null default '',
  index_number text,
  school_id text,
  school_name text not null default '',
  level integer,
  programme_name text,
  date text not null default to_char(now(), 'YYYY-MM-DD'),
  issue text not null default 'GENERAL',
  problem_description text not null default '',
  latitude double precision,
  longitude double precision,
  distance_meters integer,
  face_attempts integer,
  network_issue boolean not null default false,
  status text not null default 'PENDING',
  admin_id text,
  admin_notes text,
  is_read boolean not null default false,
  resolved_at timestamptz,
  archived_at timestamptz,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  messages jsonb not null default '[]'::jsonb
);

alter table public.attendance_override_requests add column if not exists id text;
alter table public.attendance_override_requests add column if not exists student_id text;
alter table public.attendance_override_requests add column if not exists student_name text not null default '';
alter table public.attendance_override_requests add column if not exists school_id text;
alter table public.attendance_override_requests add column if not exists school_name text not null default '';
alter table public.attendance_override_requests add column if not exists date text not null default to_char(now(), 'YYYY-MM-DD');
alter table public.attendance_override_requests add column if not exists issue text not null default 'GENERAL';
alter table public.attendance_override_requests add column if not exists problem_description text not null default '';
alter table public.attendance_override_requests add column if not exists latitude double precision;
alter table public.attendance_override_requests add column if not exists longitude double precision;
alter table public.attendance_override_requests add column if not exists distance_meters integer;
alter table public.attendance_override_requests add column if not exists face_attempts integer;
alter table public.attendance_override_requests add column if not exists network_issue boolean not null default false;
alter table public.attendance_override_requests add column if not exists status text not null default 'PENDING';
alter table public.attendance_override_requests add column if not exists admin_id text;
alter table public.attendance_override_requests add column if not exists admin_notes text;
alter table public.attendance_override_requests add column if not exists submitted_at timestamptz not null default now();
alter table public.attendance_override_requests add column if not exists reviewed_at timestamptz;
alter table public.attendance_override_requests add column if not exists index_number text;
alter table public.attendance_override_requests add column if not exists level integer;
alter table public.attendance_override_requests add column if not exists programme_name text;
alter table public.attendance_override_requests add column if not exists is_read boolean not null default false;
alter table public.attendance_override_requests add column if not exists resolved_at timestamptz;
alter table public.attendance_override_requests add column if not exists archived_at timestamptz;
alter table public.attendance_override_requests add column if not exists messages jsonb not null default '[]'::jsonb;

update public.attendance_override_requests
set id = 'legacy-concern-' || ctid::text
where id is null;

create unique index if not exists idx_attendance_override_id
  on public.attendance_override_requests (id);

do $$
declare status_constraint record;
begin
  for status_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.attendance_override_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.attendance_override_requests drop constraint %I', status_constraint.conname);
  end loop;
end $$;

create index if not exists idx_attendance_override_student_submitted
  on public.attendance_override_requests (student_id, submitted_at desc);
create index if not exists idx_attendance_override_status_submitted
  on public.attendance_override_requests (status, submitted_at desc);

alter table public.attendance_override_requests enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'attendance_override_requests'
      and policyname = 'Students and admins can read concerns'
  ) then
    create policy "Students and admins can read concerns"
      on public.attendance_override_requests for select
      using (
        exists (
          select 1 from public.users u
          where u.id = public.attendance_override_requests.student_id
            and (u.id = auth.uid()::text or u.auth_id = auth.uid())
        )
        or exists (
          select 1 from public.users u
          where u.auth_id = auth.uid() and u.role = 'ADMIN'
        )
      );
  end if;
end $$;
