create table if not exists public.sts_introduction_letters (
  id text primary key,
  school_id text not null references public.schools(id) on delete cascade,
  level integer not null check (level in (100, 200, 300, 400)),
  source_type text not null default 'TEXT' check (source_type in ('TEXT', 'PDF')),
  letter_text text not null default '',
  signatory_name text,
  signatory_designation text,
  file_name text not null default 'STS Introduction Letter',
  storage_path text,
  is_published boolean not null default false,
  uploaded_by text not null references public.users(id),
  uploaded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, level)
);

alter table public.sts_introduction_letters
  add column if not exists letter_text text not null default '',
  add column if not exists source_type text not null default 'TEXT',
  add column if not exists signatory_name text,
  add column if not exists signatory_designation text,
  alter column file_name set default 'STS Introduction Letter',
  alter column file_name drop not null,
  alter column storage_path drop not null;

alter table public.sts_introduction_letters
  drop constraint if exists sts_introduction_letters_source_type_check;
alter table public.sts_introduction_letters
  add constraint sts_introduction_letters_source_type_check check (source_type in ('TEXT', 'PDF'));

update public.sts_introduction_letters
set source_type = 'PDF'
where storage_path is not null
  and coalesce(letter_text, '') = '';

alter table public.sts_introduction_letters enable row level security;
revoke all on public.sts_introduction_letters from anon, authenticated;
grant all on public.sts_introduction_letters to service_role;

