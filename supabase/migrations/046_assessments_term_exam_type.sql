-- ============================================================================
-- e-FTNHS MIGRATION 046: Replace 'Quarterly Exam' with 'Term Exam'
-- Target DB: public.assessments
-- Safety: Drops assessment_type CHECK constraint, migrates legacy rows,
--         and enforces ('Diagnostic', 'Summative', 'Term Exam', 'Formative').
-- ============================================================================

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.assessments'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%assessment_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.assessments DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

UPDATE public.assessments
SET assessment_type = 'Term Exam'
WHERE assessment_type = 'Quarterly Exam';

ALTER TABLE public.assessments
  ADD CONSTRAINT assessments_assessment_type_check
  CHECK (assessment_type IN ('Diagnostic', 'Summative', 'Term Exam', 'Formative'));
