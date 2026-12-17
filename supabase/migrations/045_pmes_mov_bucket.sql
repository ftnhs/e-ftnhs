-- Migration 045: Create Storage Bucket & RLS Policies for PMES MOV Supporting Documents
-- Supports PDFs, Office Documents (.doc/.docx/.xls/.xlsx/.ppt/.pptx), and Images (.jpg/.png/.webp)

INSERT INTO storage.buckets (id, name, public)
VALUES ('pmes-movs', 'pmes-movs', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "pmes_movs_authenticated_read" ON storage.objects;
CREATE POLICY "pmes_movs_authenticated_read"
ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'pmes-movs');

DROP POLICY IF EXISTS "pmes_movs_owner_insert" ON storage.objects;
CREATE POLICY "pmes_movs_owner_insert"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'pmes-movs' AND (
    (storage.foldername(name))[1] = (select auth.uid())::text OR
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid())
      AND p.role IN ('Super Admin', 'School Head')
    )
  )
);

DROP POLICY IF EXISTS "pmes_movs_owner_delete" ON storage.objects;
CREATE POLICY "pmes_movs_owner_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'pmes-movs' AND (
    (storage.foldername(name))[1] = (select auth.uid())::text OR
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = (select auth.uid())
      AND p.role IN ('Super Admin', 'School Head')
    )
  )
);
