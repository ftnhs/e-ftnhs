-- ============================================================================
-- e-FTNHS MIGRATION 041: ECR Examination Breakdown (ST1, ST2, TE) & HPS Support
-- Target DB: https://ndwwoxsgcegdqiyoipvj.supabase.co
-- Standards: DepEd Order No. 9 & 15 s. 2026 (3-Term E-Class Record)
--   - class_records.ex_max_scores: [ST1_HPS, ST2_HPS, TE_HPS] (default {0,0,0})
--     JHS standard: {25, 25, 50}; SHS standard: {30, 30, 60}
--   - student_grades.ex_scores: [ST1_score, ST2_score, TE_score] (default {0,0,0})
-- ============================================================================

ALTER TABLE public.class_records
  ADD COLUMN IF NOT EXISTS ex_max_scores INTEGER[] NOT NULL DEFAULT '{0, 0, 0}';

ALTER TABLE public.student_grades
  ADD COLUMN IF NOT EXISTS ex_scores NUMERIC(5, 2)[] NOT NULL DEFAULT '{0, 0, 0}';
