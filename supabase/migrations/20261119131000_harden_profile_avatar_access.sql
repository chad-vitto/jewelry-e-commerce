ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_staff_update" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
DROP POLICY IF EXISTS "select_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "update_own_profile" ON public.profiles;

CREATE POLICY profiles_select_self_or_staff
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_staff());

CREATE POLICY profiles_insert_self_as_customer
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid() AND role = 'customer');

CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

REVOKE ALL ON TABLE public.profiles
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT INSERT (id, full_name, email, phone_number, role)
  ON TABLE public.profiles TO authenticated;
GRANT UPDATE (full_name, phone_number, avatar_url)
  ON TABLE public.profiles TO authenticated;

DROP POLICY IF EXISTS "Give users authenticated access to folder 1oj01fe_1"
  ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder 1oj01fe_2"
  ON storage.objects;
DROP POLICY IF EXISTS "Give users authenticated access to folder 1oj01fe_3"
  ON storage.objects;
DROP POLICY IF EXISTS avatars_storage_owner_insert ON storage.objects;
DROP POLICY IF EXISTS avatars_storage_owner_update ON storage.objects;
DROP POLICY IF EXISTS avatars_storage_owner_delete ON storage.objects;

CREATE POLICY avatars_storage_owner_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY avatars_storage_owner_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY avatars_storage_owner_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
