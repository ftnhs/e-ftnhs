-- ============================================================================
-- e-FTNHS MIGRATION 040: Adviser Role & Subject-Teacher Consolidated Grades RLS
-- Target DB: https://ndwwoxsgcegdqiyoipvj.supabase.co
-- Enables:
--   1. Dedicated 'Adviser' institutional role in profiles & admin_create_user
--   2. Allows Teachers/Advisers who handle a subject in a section to READ
--      consolidated class_records and student_grades for that section, while
--      keeping SF9 printing/editing strictly restricted to Class Advisers.
-- ============================================================================

-- 1. Expand profiles_role_check constraint to include 'Adviser'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_role_check'
  ) THEN
    ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
  END IF;

  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('Super Admin', 'School Head', 'Master Teacher', 'Adviser', 'Teacher', 'Non-Teaching'));
END $$;

-- 2. Update admin_create_user RPC to allow 'Adviser' role
CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_email text,
  p_password text,
  p_full_name text,
  p_role text,
  p_department text DEFAULT NULL,
  p_designation text DEFAULT NULL,
  p_status text DEFAULT 'Approved'
)
RETURNS UUID AS $$
DECLARE
  v_user_id UUID;
  v_existing_id UUID;
  v_effective_pwd text;
BEGIN
  IF NOT public.is_admin_or_principal() THEN
    RAISE EXCEPTION 'Unauthorized: Only Super Admins and School Heads can create users.';
  END IF;

  IF p_role NOT IN ('Super Admin', 'School Head', 'Master Teacher', 'Adviser', 'Teacher', 'Non-Teaching') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;

  v_effective_pwd := COALESCE(NULLIF(TRIM(p_password), ''), 'FTNHS@2026');

  SELECT id INTO v_existing_id FROM auth.users WHERE LOWER(email) = LOWER(TRIM(p_email)) LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    v_user_id := v_existing_id;
    IF p_password IS NOT NULL AND length(p_password) >= 6 THEN
      UPDATE auth.users
      SET encrypted_password = extensions.crypt(v_effective_pwd, extensions.gen_salt('bf')),
          raw_user_meta_data = raw_user_meta_data || jsonb_build_object('full_name', p_full_name),
          updated_at = NOW()
      WHERE id = v_user_id;
    END IF;
  ELSE
    v_user_id := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_user_id,
      'authenticated',
      'authenticated',
      LOWER(TRIM(p_email)),
      extensions.crypt(v_effective_pwd, extensions.gen_salt('bf')),
      NOW(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', p_full_name),
      NOW(),
      NOW(),
      ''
    );
  END IF;

  INSERT INTO public.profiles (
    id, email, full_name, role, department, designation, status, active, created_at, updated_at
  ) VALUES (
    v_user_id,
    LOWER(TRIM(p_email)),
    p_full_name,
    p_role,
    p_department,
    p_designation,
    p_status,
    (p_status = 'Approved'),
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    department = EXCLUDED.department,
    designation = EXCLUDED.designation,
    status = EXCLUDED.status,
    active = EXCLUDED.active,
    updated_at = NOW();

  RETURN v_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Helper function to check whether a teacher handles any subject in a section (across SY terms)
CREATE OR REPLACE FUNCTION public.is_section_subject_teacher(
  p_section_id UUID,
  p_user_id UUID
)
RETURNS BOOLEAN AS $$
DECLARE
  v_grade INT;
  v_sec_name TEXT;
  v_school_year TEXT;
BEGIN
  IF p_section_id IS NULL OR p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT s.grade_level, s.section_name, t.school_year
  INTO v_grade, v_sec_name, v_school_year
  FROM public.sections s
  JOIN public.academic_terms t ON t.id = s.term_id
  WHERE s.id = p_section_id;

  IF v_grade IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.sections s2
    JOIN public.academic_terms t2 ON t2.id = s2.term_id
    WHERE s2.grade_level = v_grade
      AND s2.section_name = v_sec_name
      AND t2.school_year = v_school_year
      AND (
        s2.adviser_id = p_user_id
        OR EXISTS (
          SELECT 1 FROM public.section_subjects ss
          WHERE ss.section_id = s2.id AND ss.teacher_id = p_user_id
        )
        OR EXISTS (
          SELECT 1 FROM public.teacher_subject_loads tsl
          WHERE tsl.section_id = s2.id AND tsl.teacher_id = p_user_id
        )
        OR EXISTS (
          SELECT 1 FROM public.schedule_entries se
          WHERE se.section_id = s2.id AND se.teacher_id = p_user_id
        )
      )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION public.is_section_subject_teacher(UUID, UUID) TO authenticated;

-- 4. Allow subject teachers handling a section to read consolidated class_records & student_grades
ALTER POLICY "class_records_select_policy" ON public.class_records
  USING (
    teacher_id = (select auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role IN ('Super Admin', 'School Head')
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = class_records.section_id AND s.adviser_id = (select auth.uid())
    )
    OR public.is_section_subject_teacher(class_records.section_id, (select auth.uid()))
  );

ALTER POLICY "student_grades_select_policy" ON public.student_grades
  USING (
    EXISTS (
      SELECT 1 FROM public.class_records cr
      WHERE cr.id = student_grades.class_record_id
      AND (
        cr.teacher_id = (select auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = (select auth.uid()) AND p.role IN ('Super Admin', 'School Head')
        )
        OR EXISTS (
          SELECT 1 FROM public.sections s
          WHERE s.id = cr.section_id AND s.adviser_id = (select auth.uid())
        )
        OR public.is_section_subject_teacher(cr.section_id, (select auth.uid()))
      )
    )
  );
