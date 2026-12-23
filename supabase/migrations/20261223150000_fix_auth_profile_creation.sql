-- ============================================================
-- MAIN: Automatic Auth Profile Creation
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    INSERT INTO public.profiles (
      id,
      full_name,
      email,
      phone_number,
      role
    )
    VALUES (
      NEW.id,
      COALESCE(
        NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
        'Customer'
      ),
      NEW.email,
      NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'phone_number'), ''),
      'customer'
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.handle_new_auth_user() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.handle_new_auth_user()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;

CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Remove the redundant permissive INSERT policy.
DROP POLICY IF EXISTS insert_own_profile ON public.profiles;