-- Migration 043: Add manual_grades JSONB column to sf9_adviser_records
-- Allows Advisers and Super Admin to input previous-school term grades in SF9
-- exclusively for learners with enrollment_status = 'Transferred In'.

ALTER TABLE public.sf9_adviser_records
  ADD COLUMN IF NOT EXISTS manual_grades JSONB NOT NULL DEFAULT '{}'::jsonb;
