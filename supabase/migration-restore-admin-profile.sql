
begin;

alter table public.users enable row level security;

drop policy if exists "Users can read own profile" on public.users;
create policy "Users can read own profile"
  on public.users
  for select
  to authenticated
  using (auth.uid() = auth_id);

do $$
declare
  existing_auth_user auth.users%rowtype;
begin
  select *
  into existing_auth_user
  from auth.users
  where lower(email) = 'admin@sts.edu';

  if not found then
    raise exception 'No existing Supabase Auth user found for admin@sts.edu. No profile was created.';
  end if;

  if exists (
    select 1
    from public.users
    where lower(email) = 'admin@sts.edu'
  ) then
    if exists (
      select 1
      from public.users
      where lower(email) = 'admin@sts.edu'
        and role = 'ADMIN'
        and id = existing_auth_user.id::text
        and auth_id = existing_auth_user.id
    ) then
      raise notice 'The admin profile is already linked. No profile changes were made.';
      return;
    end if;

    raise exception 'A profile already uses admin@sts.edu but does not match the existing Auth account. Resolve it manually; no profile changes were made.';
  end if;

  if exists (
    select 1
    from public.users
    where id = existing_auth_user.id::text
       or auth_id = existing_auth_user.id
  ) then
    raise exception 'The Auth account ID is already linked to another profile. Resolve it manually; no profile changes were made.';
  end if;

  insert into public.users (
    id,
    auth_id,
    email,
    phone,
    role,
    first_name,
    last_name,
    status,
    active,
    created_at
  ) values (
    existing_auth_user.id::text,
    existing_auth_user.id,
    existing_auth_user.email,
    existing_auth_user.phone,
    'ADMIN',
    coalesce(nullif(existing_auth_user.raw_user_meta_data ->> 'firstName', ''), 'System'),
    coalesce(nullif(existing_auth_user.raw_user_meta_data ->> 'lastName', ''), 'Administrator'),
    'APPROVED',
    true,
    now()
  );
end;
$$;

commit;