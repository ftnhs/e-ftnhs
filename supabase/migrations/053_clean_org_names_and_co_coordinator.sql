-- Clean organization names (remove role titles like Coordinator/Adviser/Incharge/Manager/Designate/Officer)
-- and add co_coordinator_id so organizations like Career Advocacy Program can have 2 advocates on 1 org.

-- 1. Add optional co-coordinator / second advocate column.
ALTER TABLE public.coordinatorship_units
  ADD COLUMN IF NOT EXISTS co_coordinator_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 2. Merge CAREER-FM and CAREER-WC into ONE Career Advocacy Program org with 2 advocates.
UPDATE public.coordinatorship_units
SET unit_code = 'CAREER',
    unit_name = 'Career Advocacy Program',
    description = 'Career guidance advocacy, SHS track orientation, and pathway planning.',
    co_coordinator_id = (SELECT id FROM public.profiles WHERE full_name = 'Warren Clarito' LIMIT 1)
WHERE unit_code = 'CAREER-FM';

DELETE FROM public.coordinatorship_units
WHERE unit_code = 'CAREER-WC'
  AND NOT EXISTS (SELECT 1 FROM public.coordinatorship_files f WHERE f.unit_id = coordinatorship_units.id);

-- 3. Rename all units to clean organization/program/department names (no Coordinator/Adviser/etc.).
UPDATE public.coordinatorship_units AS u
SET unit_name = v.clean_name
FROM (
  VALUES
    ('4PS',        'Pantawid Pamilyang Pilipino Program (4Ps)'),
    ('ADM',        'Alternative Delivery Mode (ADM)'),
    ('AP',         'Araling Panlipunan (AP)'),
    ('ARAL',       'ARAL Program'),
    ('ARH',        'Adolescent Reproductive Health (ARH)'),
    ('ARTS',       'Arts Club'),
    ('BKD',        'Barkada Kontra Droga (BKD)'),
    ('BRIGADA',    'Brigada Eskwela & Adopt-A-School'),
    ('CANTEEN',    'School Canteen'),
    ('CAREER',     'Career Advocacy Program'),
    ('CI',         'Continuous Improvement (CI) Program'),
    ('CLINIC',     'School Clinic'),
    ('DRRM',       'Disaster Risk Reduction & Management (DRRM)'),
    ('ENGLISH',    'English Department'),
    ('FEEDING',    'School-Based Feeding Program (SBFP)'),
    ('FILIPINO',   'Filipino Department'),
    ('GAD',        'Gender and Development (GAD)'),
    ('GSP',        'Girl Scouts of the Philippines (GSP)'),
    ('GUIDANCE',   'Guidance & Counseling (SHS)'),
    ('GULAYAN',    'Gulayan sa Paaralan Program'),
    ('ICT',        'Information & Communications Technology (ICT)'),
    ('JHS',        'Junior High School (JHS)'),
    ('JOURNALISM', 'School Paper & Campus Journalism'),
    ('LAC',        'Learning Action Cell (LAC)'),
    ('LFO-JHS',    'Learner Formation (JHS)'),
    ('LFO-SHS',    'Learner Formation (SHS)'),
    ('LIBRARY',    'School Library'),
    ('LR',         'Learning Resource (LR)'),
    ('MAPEH',      'MAPEH Department'),
    ('MATH',       'Mathematics Department'),
    ('PERF-ARTS',  'Performing Arts Guild'),
    ('RCY',        'Red Cross Youth (RCY)'),
    ('READING',    'Phil-IRI & Reading Program'),
    ('RESEARCH',   'School Research & Innovation'),
    ('SCIENCE',    'Science Department'),
    ('SCOUTING',   'Boy Scouts of the Philippines (BSP)'),
    ('SHS',        'Senior High School (SHS)'),
    ('SNED',       'Special Needs Education (SNED)'),
    ('SPORTS',     'Sports & Athletics'),
    ('SSLG',       'Supreme Secondary Learner Government (SSLG)'),
    ('SWM',        'Solid Waste Management (SWM)'),
    ('TLE',        'TLE Department'),
    ('TREASURY',   'School Treasury & Fiscal Management'),
    ('VALUES',     'Values Education'),
    ('WINS',       'WASH in Schools (WinS)'),
    ('YES-O',      'Youth for Environment in Schools (YES-O)')
) AS v(unit_code, clean_name)
WHERE u.unit_code = v.unit_code;

-- 4. Update RLS policies so co_coordinator_id has the same edit/upload/delete rights as coordinator_id.
DROP POLICY IF EXISTS coord_units_update_policy ON public.coordinatorship_units;
CREATE POLICY coord_units_update_policy ON public.coordinatorship_units
  FOR UPDATE
  USING (
    coordinator_id = auth.uid()
    OR co_coordinator_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  )
  WITH CHECK (
    coordinator_id = auth.uid()
    OR co_coordinator_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  );

DROP POLICY IF EXISTS coord_files_select_policy ON public.coordinatorship_files;
CREATE POLICY coord_files_select_policy ON public.coordinatorship_files
  FOR SELECT
  USING (
    visibility = ANY (ARRAY['Public'::text, 'Internal'::text])
    OR uploader_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND (u.coordinator_id = auth.uid() OR u.co_coordinator_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  );

DROP POLICY IF EXISTS coord_files_insert_policy ON public.coordinatorship_files;
CREATE POLICY coord_files_insert_policy ON public.coordinatorship_files
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND (u.coordinator_id = auth.uid() OR u.co_coordinator_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  );

DROP POLICY IF EXISTS coord_files_update_policy ON public.coordinatorship_files;
CREATE POLICY coord_files_update_policy ON public.coordinatorship_files
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND (u.coordinator_id = auth.uid() OR u.co_coordinator_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  );

DROP POLICY IF EXISTS coord_files_delete_policy ON public.coordinatorship_files;
CREATE POLICY coord_files_delete_policy ON public.coordinatorship_files
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND (u.coordinator_id = auth.uid() OR u.co_coordinator_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = ANY (ARRAY['Super Admin'::text, 'School Head'::text])
    )
  );
