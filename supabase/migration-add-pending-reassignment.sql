alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check check (role in ('ADMIN', 'STUDENT', 'STAFF', 'ASSESSMENT_OFFICER'));

alter table public.users
  add column if not exists pending_reassignment boolean default false;

alter table public.users
  add column if not exists assigned_supervisor_name text;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'users'
      and column_name = 'assigned_school_id'
  ) then
    execute 'alter table public.users add column assigned_school_id text references public.schools(id)';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'users'
      and column_name = 'assigned_school_name'
  ) then
    execute 'alter table public.users add column assigned_school_name text';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'users'
      and column_name = 'level'
  ) then
    execute 'alter table public.users add column level integer check (level in (100, 200, 300, 400))';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'users'
      and column_name = 'semester'
  ) then
    execute 'alter table public.users add column semester text check (semester in (''First'', ''Second''))';
  end if;
end $$;

select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'users'
order by ordinal_position;

notify pgrst, 'reload schema';


