-- Add the new administrative roles and account metadata without changing existing records.
-- Existing ADMIN accounts remain the super-administrator accounts.

DO $$
DECLARE
  role_constraint text;
BEGIN
  SELECT conname INTO role_constraint
  FROM pg_constraint
  WHERE conrelid = 'public.users'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) ILIKE '%role%';

  IF role_constraint IS NOT NULL THEN
    EXECUTE format('alter table public.users drop constraint %I', role_constraint);
  END IF;
END $$;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS default_password_assigned boolean NOT NULL DEFAULT false;

ALTER TABLE public.users
  ADD CONSTRAINT users_role_check
  CHECK (role IN (
    'ADMIN',
    'STS_COORDINATOR',
    'STUDENT',
    'STAFF',
    'LECTURER',
    'ASSESSMENT_OFFICER'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_normalized_index_number
  ON public.users (upper(btrim(index_number)))
  WHERE index_number IS NOT NULL;
