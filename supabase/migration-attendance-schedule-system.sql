alter table public.checkin_settings
  add column if not exists check_in_window_duration_seconds integer default 1800,
  add column if not exists checkout_duration_seconds integer default 3600,
  add column if not exists checkout_duration_minutes integer default 60,
  add column if not exists school_id text,
  add column if not exists programme_id text;


alter table public.attendance_records
  add column if not exists week_number integer,
  add column if not exists scheduled_day text,
  add column if not exists scheduled_date text,
  add column if not exists scheduled_start_time text,
  add column if not exists check_in_window_duration_seconds integer,
  add column if not exists checkout_duration_seconds integer;


alter table public.attendance_records drop constraint if exists attendance_records_status_check;
alter table public.attendance_records add constraint attendance_records_status_check
  check (status in ('PRESENT', 'LATE', 'REJECTED', 'ABSENT', 'INCOMPLETE', 'COMPLETED', 'CHECKED_IN', 'CHECKED_OUT'));


create unique index if not exists idx_attendance_student_week
  on public.attendance_records (student_id, week_number)
  where week_number is not null;

create index if not exists idx_attendance_week_number
  on public.attendance_records (week_number);

notify pgrst, 'reload schema';

