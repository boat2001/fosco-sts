alter table public.checkin_settings add column if not exists level integer;
do $$
begin
	if not exists (
		select 1 from pg_constraint
		where conrelid = 'public.checkin_settings'::regclass
			and conname = 'checkin_settings_level_check'
	) then
		alter table public.checkin_settings
			add constraint checkin_settings_level_check check (level is null or level in (100, 200, 300, 400));
	end if;
end;
$$;
create index if not exists idx_checkin_settings_level_updated on public.checkin_settings (level, updated_at desc);
