-- Migration 048: Support per-term weekly minutes on term_subjects
-- and synchronize existing teacher_subject_loads.teaching_minutes_weekly with plotted schedule hours.

BEGIN;

-- 1. Allow each academic term to assign its own weekly minutes for a subject
--    without overwriting other terms or the global subjects_catalog default.
ALTER TABLE public.term_subjects
  ADD COLUMN IF NOT EXISTS minutes_per_week integer NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.term_subjects'::regclass
      AND conname = 'term_subjects_minutes_per_week_check'
  ) THEN
    ALTER TABLE public.term_subjects
      ADD CONSTRAINT term_subjects_minutes_per_week_check
      CHECK (minutes_per_week IS NULL OR minutes_per_week > 0);
  END IF;
END $$;

-- 2. Recompute teaching_minutes_weekly on every load that already has plotted schedule_entries
--    so database loading minutes match plotted schedule hours across all terms.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT DISTINCT se.load_id
    FROM public.schedule_entries se
    WHERE se.load_id IS NOT NULL
  LOOP
    PERFORM public.recalculate_load_teaching_minutes(r.load_id);
  END LOOP;
END $$;

COMMIT;
