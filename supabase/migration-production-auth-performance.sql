
create or replace function public.validate_student_index_number_format()
returns trigger
language plpgsql
as $$
begin
    if new.role = 'STUDENT'
      and (new.index_number is null or new.index_number !~ '^FSCE/(JHS|PRI)/[0-9]{2}/[0-9]{4}$') then
    raise exception using
      errcode = '23514',
      message = 'Student index number format is invalid';
  end if;

  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.users'::regclass
      and tgname = 'validate_student_index_number_format'
      and not tgisinternal
  ) then
    execute 'create trigger validate_student_index_number_format
      before insert or update of index_number, role on public.users
      for each row
      execute function public.validate_student_index_number_format()';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_index i
    join pg_attribute a
      on a.attrelid = i.indrelid
      and a.attname = 'index_number'
      and a.attnum = i.indkey[0]
      and not a.attisdropped
    where i.indrelid = 'public.users'::regclass
      and i.indisunique
      and i.indnkeyatts = 1
  ) then
    if exists (
      select 1
      from public.users
      where index_number is not null
      group by index_number
      having count(*) > 1
    ) then
      raise exception 'Duplicate student index numbers exist; resolve them before adding the unique index.';
    end if;

    execute 'create unique index idx_users_index_number_unique on public.users (index_number)';
  end if;
end;
$$;

create index if not exists idx_users_phone_lookup
  on public.users (phone)
  where phone is not null;

create index if not exists idx_users_school_level_students
  on public.users (assigned_school_id, level)
  where role = 'STUDENT';

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);
