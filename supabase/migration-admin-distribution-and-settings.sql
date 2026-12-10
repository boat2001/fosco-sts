-- Add admin-controlled student distribution, account settings, and import audit support.
-- This migration is additive and does not modify existing student placements.

CREATE TABLE IF NOT EXISTS public.system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.system_settings (key, value)
VALUES
  ('student_default_password', '{"password":"STS@2026","mustChangeOnFirstLogin":true}'::jsonb),
  ('student_distribution', '{"enabled":true,"minimumPerLevel":13,"overflowPerLevel":14,"balanceDistribution":true}'::jsonb)
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_changed_at timestamptz,
  ADD COLUMN IF NOT EXISTS default_password_assigned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS academic_year text;

CREATE TABLE IF NOT EXISTS public.school_eligibility_rules (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  programme_category text,
  programme_id text,
  programme_name text,
  level integer,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, programme_category, programme_id, programme_name, level)
);

CREATE TABLE IF NOT EXISTS public.school_level_capacity (
  id text PRIMARY KEY,
  school_id text NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  level integer NOT NULL CHECK (level IN (100,200,300,400)),
  minimum_capacity integer NOT NULL DEFAULT 13,
  overflow_capacity integer NOT NULL DEFAULT 14,
  capacity integer,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, level)
);

CREATE TABLE IF NOT EXISTS public.student_import_batches (
  id text PRIMARY KEY,
  file_name text,
  status text NOT NULL DEFAULT 'PREVIEW',
  uploaded_by text,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.student_import_rows (
  id text PRIMARY KEY,
  batch_id text NOT NULL REFERENCES public.student_import_batches(id) ON DELETE CASCADE,
  index_number text,
  full_name text,
  programme_category text,
  programme_name text,
  level integer,
  proposed_school_id text,
  proposed_school_name text,
  status text NOT NULL,
  reason text,
  account_created boolean NOT NULL DEFAULT false,
  user_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.student_import_batches
  ADD COLUMN IF NOT EXISTS academic_year text,
  ADD COLUMN IF NOT EXISTS level integer,
  ADD COLUMN IF NOT EXISTS assignment_completed_at timestamptz;

ALTER TABLE public.student_import_rows
  ADD COLUMN IF NOT EXISTS academic_year text,
  ADD COLUMN IF NOT EXISTS department_name text,
  ADD COLUMN IF NOT EXISTS gender text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.users
    WHERE index_number IS NOT NULL
    GROUP BY upper(btrim(index_number))
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_normalized_index_number
      ON public.users (upper(btrim(index_number)))
      WHERE index_number IS NOT NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_school_eligibility_school
  ON public.school_eligibility_rules (school_id, active);
CREATE INDEX IF NOT EXISTS idx_school_capacity_school_level
  ON public.school_level_capacity (school_id, level, active);
CREATE INDEX IF NOT EXISTS idx_student_import_rows_batch
  ON public.student_import_rows (batch_id, status);
