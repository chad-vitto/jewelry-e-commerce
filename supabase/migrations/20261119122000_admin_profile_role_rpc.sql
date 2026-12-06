CREATE OR REPLACE FUNCTION public.admin_set_profile_role(
  p_user_id uuid,
  p_new_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_current_role text;
  v_admin_count bigint;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(1941506011);

  SELECT role
  INTO v_actor_role
  FROM public.profiles
  WHERE id = v_actor_id
  FOR UPDATE;

  IF v_actor_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Only admins can change profile roles';
  END IF;

  IF p_user_id = v_actor_id THEN
    RAISE EXCEPTION 'Admins cannot change their own role';
  END IF;

  IF p_new_role IS NULL OR p_new_role NOT IN ('customer', 'staff', 'admin') THEN
    RAISE EXCEPTION 'Unsupported profile role';
  END IF;

  SELECT role
  INTO v_current_role
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  IF v_current_role = 'admin' AND p_new_role <> 'admin' THEN
    SELECT count(*)
    INTO v_admin_count
    FROM public.profiles
    WHERE role = 'admin';

    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'The final admin cannot be demoted';
    END IF;
  END IF;

  UPDATE public.profiles
  SET role = p_new_role,
      updated_at = pg_catalog.now()
  WHERE id = p_user_id;
END;
$$;

ALTER FUNCTION public.admin_set_profile_role(uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_set_profile_role(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_role(uuid, text)
  TO authenticated;

REVOKE UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT UPDATE (full_name, phone_number, avatar_url)
  ON TABLE public.profiles TO authenticated;
