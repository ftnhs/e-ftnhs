-- Migration 047: Support unassigned faculty subject loads (teacher_id IS NULL)
-- and populate all remaining Term 3 curriculum subjects across matching Term 3 sections.

BEGIN;

-- 1. Allow unassigned subject loads (teacher_id = NULL) so every curriculum subject
--    listed for a term can be loaded even when no teacher has been assigned yet.
ALTER TABLE public.teacher_subject_loads
  ALTER COLUMN teacher_id DROP NOT NULL;

-- Prevent duplicate unassigned (teacher_id IS NULL) rows for the same term/subject/section.
CREATE UNIQUE INDEX IF NOT EXISTS unique_term_unassigned_subject_section
  ON public.teacher_subject_loads (term_id, subject_id, section_id)
  WHERE teacher_id IS NULL;

-- 2. Populate all missing Term 3 subjects from term_subjects into teacher_subject_loads
--    as unassigned Draft loads, respecting Grade Level and SHS Track/Strand.
INSERT INTO public.teacher_subject_loads (
  term_id,
  teacher_id,
  subject_id,
  section_id,
  room_id,
  teaching_minutes_weekly,
  target_minutes_weekly,
  ancillary_minutes_weekly,
  ancillary_description,
  status
)
SELECT DISTINCT
  ts.term_id,
  NULL::uuid AS teacher_id,
  ts.subject_id,
  s.id AS section_id,
  s.room_id,
  COALESCE(sub.minutes_per_week, 240) AS teaching_minutes_weekly,
  COALESCE(sub.minutes_per_week, 240) AS target_minutes_weekly,
  0 AS ancillary_minutes_weekly,
  NULL::text AS ancillary_description,
  'Draft'::text AS status
FROM public.term_subjects ts
JOIN public.subjects_catalog sub ON sub.id = ts.subject_id
JOIN public.sections s ON s.term_id = ts.term_id AND s.grade_level = sub.grade_level
WHERE ts.term_id = 'bf139e5c-df95-4e49-af7a-2f62f778be59'
  -- Ensure ICT-tagged subjects like PHILO-12ICT only match ICT sections
  AND (
    UPPER(sub.subject_code) NOT LIKE '%ICT%'
    OR UPPER(s.section_name) LIKE '%ICT%'
  )
  -- Track / Strand compatibility check
  AND (
    COALESCE(TRIM(sub.track_strand), '') = ''
    OR UPPER(TRIM(sub.track_strand)) IN ('JHS', 'SHS')
    OR (UPPER(sub.track_strand) LIKE '%HUMSS%' AND UPPER(s.section_name) LIKE '%HUMSS%')
    OR (UPPER(sub.track_strand) LIKE '%TECHPRO%' AND UPPER(s.section_name) LIKE '%TECHPRO%')
    OR (
      UPPER(sub.track_strand) LIKE '%ICT%'
      AND UPPER(sub.track_strand) NOT LIKE '%TECHPRO%'
      AND (UPPER(s.section_name) = 'ICT' OR UPPER(s.track_strand) LIKE '%TVL - ICT%')
    )
    OR (UPPER(sub.track_strand) LIKE '%ACADEMIC%' AND UPPER(s.track_strand) LIKE '%ACADEMIC%')
  )
  -- Only add if this section doesn't already have a load for this subject in Term 3
  AND NOT EXISTS (
    SELECT 1
    FROM public.teacher_subject_loads existing
    WHERE existing.term_id = ts.term_id
      AND existing.subject_id = ts.subject_id
      AND existing.section_id = s.id
  )
ON CONFLICT DO NOTHING;

COMMIT;
