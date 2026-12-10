alter table public.checkin_settings
  add column if not exists level integer,
  add column if not exists school_id text,
  add column if not exists programme_id text,
  add column if not exists week_number integer,
  add column if not exists is_unlocked boolean not null default false,
  add column if not exists scheduled_date text,
  add column if not exists check_in_window_duration_seconds integer default 1800,
  add column if not exists checkout_duration_seconds integer default 3600,
  add column if not exists checkout_duration_minutes integer default 60,
  add column if not exists session_id text;

update public.checkin_settings
set week_number = active_week
where week_number is null;

update public.checkin_settings
set is_unlocked = true
where enabled = true and is_unlocked = false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'checkin_settings_level_check'
  ) then
    alter table public.checkin_settings
      add constraint checkin_settings_level_check check (level is null or level in (100, 200, 300, 400));
  end if;
end $$;

create index if not exists idx_checkin_settings_level_week
  on public.checkin_settings (level, week_number, updated_at desc);