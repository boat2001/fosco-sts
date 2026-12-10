
alter table public.attendance_records
  add column if not exists week_number integer;

create index if not exists idx_attendance_week_number
  on public.attendance_records (week_number);

notify pgrst, 'reload schema';
