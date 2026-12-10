alter table public.attendance_records
  add column if not exists check_in_timestamp timestamptz not null default now(),
  add column if not exists check_out_timestamp timestamptz,
  add column if not exists check_out_available_at timestamptz not null default (now() + interval '6 hours'),
  add column if not exists check_out_latitude double precision,
  add column if not exists check_out_longitude double precision,
  add column if not exists check_out_gps_verified boolean not null default false;

alter table public.attendance_records drop constraint if exists attendance_records_status_check;
alter table public.attendance_records add constraint attendance_records_status_check
  check (status in ('PRESENT', 'LATE', 'REJECTED', 'ABSENT', 'INCOMPLETE', 'COMPLETED', 'CHECKED_IN', 'CHECKED_OUT'));

create unique index if not exists idx_attendance_one_active_session_per_day
  on public.attendance_records (student_id, date) where status = 'INCOMPLETE';