-- Remove an unused plaintext credential column. Take a verified backup first.
alter table public.users drop column if exists credential_password;