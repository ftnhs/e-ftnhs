-- 050: Store per-teacher non-teaching activities for blank periods (shown in By Teacher Grid & DepEd SF7)

CREATE TABLE IF NOT EXISTS public.teacher_vacant_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id UUID NOT NULL REFERENCES public.academic_terms(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  time_slot_id UUID NOT NULL REFERENCES public.time_slots(id) ON DELETE CASCADE,
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday')),
  activity_text TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (term_id, teacher_id, time_slot_id, day_of_week)
);

CREATE INDEX IF NOT EXISTS idx_teacher_vacant_activities_term_teacher
  ON public.teacher_vacant_activities (term_id, teacher_id);

ALTER TABLE public.teacher_vacant_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read teacher_vacant_activities" ON public.teacher_vacant_activities;
CREATE POLICY "Authenticated users can read teacher_vacant_activities"
  ON public.teacher_vacant_activities FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Teachers and admins can insert teacher_vacant_activities" ON public.teacher_vacant_activities;
CREATE POLICY "Teachers and admins can insert teacher_vacant_activities"
  ON public.teacher_vacant_activities FOR INSERT
  TO authenticated
  WITH CHECK (
    teacher_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('Super Admin', 'School Head')
    )
  );

DROP POLICY IF EXISTS "Teachers and admins can update teacher_vacant_activities" ON public.teacher_vacant_activities;
CREATE POLICY "Teachers and admins can update teacher_vacant_activities"
  ON public.teacher_vacant_activities FOR UPDATE
  TO authenticated
  USING (
    teacher_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('Super Admin', 'School Head')
    )
  )
  WITH CHECK (
    teacher_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('Super Admin', 'School Head')
    )
  );

DROP POLICY IF EXISTS "Teachers and admins can delete teacher_vacant_activities" ON public.teacher_vacant_activities;
CREATE POLICY "Teachers and admins can delete teacher_vacant_activities"
  ON public.teacher_vacant_activities FOR DELETE
  TO authenticated
  USING (
    teacher_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('Super Admin', 'School Head')
    )
  );
