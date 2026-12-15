-- Migration 044: Add MATATAG JHS MAPEH component subjects (Grades 7-10)
-- Breaks down MAPEH into "Music and Arts" (MA) and "Physical Education and Health" (PEH)

INSERT INTO public.subjects_catalog (subject_code, subject_name, grade_level, category)
SELECT v.subject_code, v.subject_name, v.grade_level, v.category
FROM (
  VALUES
    ('MA-7',   'Music and Arts 7',                7,  'Core'),
    ('PEH-7',  'Physical Education and Health 7', 7,  'Core'),
    ('MA-8',   'Music and Arts 8',                8,  'Core'),
    ('PEH-8',  'Physical Education and Health 8', 8,  'Core'),
    ('MA-9',   'Music and Arts 9',                9,  'Core'),
    ('PEH-9',  'Physical Education and Health 9', 9,  'Core'),
    ('MA-10',  'Music and Arts 10',               10, 'Core'),
    ('PEH-10', 'Physical Education and Health 10',10, 'Core')
) AS v(subject_code, subject_name, grade_level, category)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.subjects_catalog sc
  WHERE sc.subject_code = v.subject_code
);
