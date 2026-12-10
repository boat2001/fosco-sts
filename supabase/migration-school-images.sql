alter table public.schools
  add column if not exists image_path text;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.users
    where auth_id = auth.uid()
      and role = 'ADMIN'
      and coalesce(active, true) = true
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('school-images', 'school-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Public can read school images'
  ) then
    create policy "Public can read school images"
      on storage.objects for select
      using (bucket_id = 'school-images');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Admins can upload school images'
  ) then
    create policy "Admins can upload school images"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'school-images' and public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Admins can update school images'
  ) then
    create policy "Admins can update school images"
      on storage.objects for update to authenticated
      using (bucket_id = 'school-images' and public.is_admin())
      with check (bucket_id = 'school-images' and public.is_admin());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'Admins can delete school images'
  ) then
    create policy "Admins can delete school images"
      on storage.objects for delete to authenticated
      using (bucket_id = 'school-images' and public.is_admin());
  end if;
end;
$$;
