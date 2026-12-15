-- ============================================================================
-- e-FTNHS MIGRATION 042: Restrict Adviser Write/SF9 Access to Super Admin Only
-- Target DB: https://ndwwoxsgcegdqiyoipvj.supabase.co
-- Ensures School Head retains read-only summary oversight while adviser
-- operations (SF1 learner management, section subject connections, and SF9
-- adviser records) are restricted to Super Admin and assigned section Advisers.
-- ============================================================================

-- 1. Restrict learners write management to Super Admin + assigned Section Adviser
DROP POLICY IF EXISTS "learners_manage_policy" ON public.learners;
CREATE POLICY "learners_manage_policy" ON public.learners
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = learners.section_id AND s.adviser_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = learners.section_id AND s.adviser_id = (select auth.uid())
    )
  );

-- 2. Restrict section_subjects write management to Super Admin + assigned Section Adviser
DROP POLICY IF EXISTS "section_subjects_manage_policy" ON public.section_subjects;
CREATE POLICY "section_subjects_manage_policy" ON public.section_subjects
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = section_subjects.section_id AND s.adviser_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = section_subjects.section_id AND s.adviser_id = (select auth.uid())
    )
  );

-- 3. Restrict sf9_adviser_records access to Super Admin + assigned Section Adviser
DROP POLICY IF EXISTS "sf9_adviser_select_policy" ON public.sf9_adviser_records;
CREATE POLICY "sf9_adviser_select_policy" ON public.sf9_adviser_records
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = sf9_adviser_records.section_id AND s.adviser_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "sf9_adviser_manage_policy" ON public.sf9_adviser_records;
CREATE POLICY "sf9_adviser_manage_policy" ON public.sf9_adviser_records
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = sf9_adviser_records.section_id AND s.adviser_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid()) AND p.role = 'Super Admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.sections s
      WHERE s.id = sf9_adviser_records.section_id AND s.adviser_id = (select auth.uid())
    )
  );
