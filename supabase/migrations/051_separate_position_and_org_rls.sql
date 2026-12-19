-- 051: Separate Position (designation) from Coordinatorships & enforce org CRUD/upload RLS

-- 1. Clean up profiles.designation to store Position only (coordinatorships live in public.coordinatorship_units)
UPDATE public.profiles
SET designation = BTRIM(SPLIT_PART(designation, '/', 1))
WHERE designation IS NOT NULL
  AND designation LIKE '%/%';

-- 2. Update RLS on coordinatorship_units:
--    SELECT: all authenticated users
--    INSERT / DELETE: Super Admin & School Head only
--    UPDATE: Super Admin & School Head, OR the assigned coordinator editing their own unit
DROP POLICY IF EXISTS "coord_units_all_policy" ON public.coordinatorship_units;
DROP POLICY IF EXISTS "coord_units_select_policy" ON public.coordinatorship_units;
DROP POLICY IF EXISTS "coord_units_insert_policy" ON public.coordinatorship_units;
DROP POLICY IF EXISTS "coord_units_update_policy" ON public.coordinatorship_units;
DROP POLICY IF EXISTS "coord_units_delete_policy" ON public.coordinatorship_units;

CREATE POLICY "coord_units_select_policy"
  ON public.coordinatorship_units FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "coord_units_insert_policy"
  ON public.coordinatorship_units FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );

CREATE POLICY "coord_units_update_policy"
  ON public.coordinatorship_units FOR UPDATE
  TO authenticated
  USING (
    coordinator_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  )
  WITH CHECK (
    coordinator_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );

CREATE POLICY "coord_units_delete_policy"
  ON public.coordinatorship_units FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );

-- 3. Tighten RLS on coordinatorship_files:
--    INSERT / UPDATE / DELETE: Super Admin & School Head, OR the assigned coordinator of that unit
--    Other teachers can only SELECT/view documents.
DROP POLICY IF EXISTS "coord_files_insert_policy" ON public.coordinatorship_files;
DROP POLICY IF EXISTS "coord_files_update_policy" ON public.coordinatorship_files;
DROP POLICY IF EXISTS "coord_files_delete_policy" ON public.coordinatorship_files;

CREATE POLICY "coord_files_insert_policy"
  ON public.coordinatorship_files FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND u.coordinator_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );

CREATE POLICY "coord_files_update_policy"
  ON public.coordinatorship_files FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND u.coordinator_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );

CREATE POLICY "coord_files_delete_policy"
  ON public.coordinatorship_files FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.coordinatorship_units u
      WHERE u.id = coordinatorship_files.unit_id
        AND u.coordinator_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('Super Admin', 'School Head')
    )
  );
