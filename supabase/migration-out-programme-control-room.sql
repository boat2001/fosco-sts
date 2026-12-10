CREATE TABLE IF NOT EXISTS public.out_programme_school_controls (
  school_id text PRIMARY KEY REFERENCES public.schools(id) ON DELETE CASCADE,
  capacity_jhs integer NOT NULL DEFAULT 0 CHECK (capacity_jhs >= 0),
  capacity_pri integer NOT NULL DEFAULT 0 CHECK (capacity_pri >= 0),
  allowed_programme_ids text[] NOT NULL DEFAULT '{}',
  is_locked boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.out_programme_school_controls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.out_programme_school_controls FROM anon, authenticated;
GRANT ALL ON TABLE public.out_programme_school_controls TO service_role;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS out_programme_placement_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_out_programme_assigned_students
  ON public.users (assigned_school_id, level, role);

CREATE OR REPLACE FUNCTION public.select_out_programme_school(p_student_id text, p_school_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  student_record public.users%ROWTYPE;
  school_record public.schools%ROWTYPE;
  control_record public.out_programme_school_controls%ROWTYPE;
  category text;
  category_capacity integer;
  assigned_count integer;
  placement_time timestamptz := now();
BEGIN
  SELECT * INTO student_record
  FROM public.users
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND OR student_record.role <> 'STUDENT' OR student_record.status <> 'APPROVED' OR student_record.level <> 300 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Only approved Level 300 students can select an Out Programme school.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.semesters WHERE name = 'Second' AND status = 'OPEN') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Out Programme school selection is closed until the Second Semester is opened.');
  END IF;

  IF student_record.assigned_school_id IS NOT NULL AND COALESCE(student_record.pending_reassignment, false) = false THEN
    RETURN jsonb_build_object('success', false, 'message', 'You already have an assigned school.');
  END IF;

  category := upper(split_part(COALESCE(student_record.index_number, ''), '/', 2));
  IF category NOT IN ('JHS', 'PRI') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Your index number does not identify a JHS or PRI category.');
  END IF;

  SELECT * INTO school_record
  FROM public.schools
  WHERE id = p_school_id AND status = 'ACTIVE';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'This school is not available for Out Programme selection.');
  END IF;

  SELECT * INTO control_record
  FROM public.out_programme_school_controls
  WHERE school_id = p_school_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'This school has not been configured by the administrator.');
  END IF;
  IF control_record.is_locked THEN
    RETURN jsonb_build_object('success', false, 'message', 'This school has been locked by the administrator.');
  END IF;
  IF student_record.programme_id IS NULL OR NOT (student_record.programme_id = ANY(control_record.allowed_programme_ids)) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Your programme is not eligible for this school.');
  END IF;

  category_capacity := CASE WHEN category = 'JHS' THEN control_record.capacity_jhs ELSE control_record.capacity_pri END;
  SELECT count(*) INTO assigned_count
  FROM public.users assigned_student
  WHERE assigned_student.assigned_school_id = p_school_id
    AND assigned_student.role = 'STUDENT'
    AND assigned_student.level = 300
    AND upper(split_part(COALESCE(assigned_student.index_number, ''), '/', 2)) = category;

  IF assigned_count >= category_capacity THEN
    RETURN jsonb_build_object('success', false, 'message', 'This school has reached its capacity for your school category.');
  END IF;

  UPDATE public.users
  SET assigned_school_id = school_record.id,
      assigned_school_name = school_record.name,
      semester = 'Second',
      pending_reassignment = false,
      out_programme_placement_at = placement_time
  WHERE id = p_student_id;

  INSERT INTO public.student_assignments (
    id, student_id, student_name, school_id, school_name, department_name, programme_name, assigned_date, assigned_by
  ) VALUES (
    'out-programme-' || p_student_id || '-' || floor(extract(epoch FROM placement_time))::text,
    p_student_id,
    concat_ws(' ', student_record.first_name, student_record.last_name),
    school_record.id,
    school_record.name,
    COALESCE(student_record.department_name, 'General'),
    COALESCE(student_record.programme_name, 'General'),
    placement_time,
    'Out Programme Student Selection'
  );

  INSERT INTO public.class_members (
    id, student_id, student_name, school_id, school_name, level, semester, assigned_date, assigned_by
  ) VALUES (
    'out-programme-' || p_student_id || '-' || floor(extract(epoch FROM placement_time))::text,
    p_student_id,
    concat_ws(' ', student_record.first_name, student_record.last_name),
    school_record.id,
    school_record.name,
    300,
    'Second',
    placement_time,
    'Out Programme Student Selection'
  ) ON CONFLICT (student_id, school_id, level, semester) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'message', 'You have been placed at ' || school_record.name || '.');
END;
$$;

REVOKE ALL ON FUNCTION public.select_out_programme_school(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.select_out_programme_school(text, text) TO service_role;