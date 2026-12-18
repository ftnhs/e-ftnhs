-- 049: Credit 240 mins/week (4 hrs/week) Class Advisory ancillary load to all section advisers across all terms
-- Matches DepEd SF7 Teaching-Related Assignments and e-FTNHS Faculty Loading Ancillary Load metrics.

BEGIN;

-- 1. Update existing HGP-* loads across all terms for sections with an assigned adviser
UPDATE public.teacher_subject_loads AS l
SET
  teacher_id = COALESCE(l.teacher_id, s.adviser_id),
  ancillary_minutes_weekly = 240,
  ancillary_description = COALESCE(
    NULLIF(BTRIM(l.ancillary_description), ''),
    'Class Adviser ' || s.grade_level::text || '-' || s.section_name
  )
FROM public.sections AS s
JOIN public.subjects_catalog AS sub
  ON sub.subject_code LIKE 'HGP-%'
WHERE l.section_id = s.id
  AND l.term_id = s.term_id
  AND l.subject_id = sub.id
  AND s.adviser_id IS NOT NULL
  AND (l.teacher_id IS NULL OR l.teacher_id = s.adviser_id);

-- 2. Safety net: ensure any section with an adviser that lacks an HGP-* load gets one with 240 mins/wk ancillary credit
INSERT INTO public.teacher_subject_loads (
  term_id,
  teacher_id,
  subject_id,
  section_id,
  room_id,
  teaching_minutes_weekly,
  session_minutes,
  ancillary_minutes_weekly,
  ancillary_description
)
SELECT
  s.term_id,
  s.adviser_id,
  sub.id,
  s.id,
  s.room_id,
  COALESCE(ts.minutes_per_week, sub.minutes_per_week, 60),
  CASE WHEN s.grade_level <= 10 THEN 50 ELSE 60 END,
  240,
  'Class Adviser ' || s.grade_level::text || '-' || s.section_name
FROM public.sections AS s
JOIN public.subjects_catalog AS sub
  ON sub.subject_code = ('HGP-' || s.grade_level::text)
LEFT JOIN public.term_subjects AS ts
  ON ts.term_id = s.term_id
  AND ts.subject_id = sub.id
WHERE s.adviser_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM public.teacher_subject_loads AS existing
    JOIN public.subjects_catalog AS esub ON esub.id = existing.subject_id
    WHERE existing.term_id = s.term_id
      AND existing.section_id = s.id
      AND esub.subject_code LIKE 'HGP-%'
  )
ON CONFLICT DO NOTHING;

COMMIT;
