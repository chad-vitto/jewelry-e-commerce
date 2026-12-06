ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS notifications_user_visible_created_at_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE deleted_at IS NULL;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND deleted_at IS NULL);

CREATE OR REPLACE FUNCTION public.soft_delete_notification(p_notification_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_read boolean;
  v_deleted boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.notifications
  SET deleted_at = pg_catalog.now()
  WHERE id = p_notification_id
    AND user_id = auth.uid()
    AND deleted_at IS NULL
  RETURNING is_read INTO v_is_read;

  v_deleted := FOUND;
  RETURN jsonb_build_object(
    'deleted', v_deleted,
    'deleted_unread', v_deleted AND NOT COALESCE(v_is_read, true)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_delete_notifications(p_notification_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted_ids uuid[] := ARRAY[]::uuid[];
  v_deleted_unread_count integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  WITH deleted AS (
    UPDATE public.notifications
    SET deleted_at = pg_catalog.now()
    WHERE user_id = auth.uid()
      AND deleted_at IS NULL
      AND id = ANY(COALESCE(p_notification_ids, ARRAY[]::uuid[]))
    RETURNING id, is_read
  )
  SELECT
    COALESCE(array_agg(id), ARRAY[]::uuid[]),
    COALESCE((count(*) FILTER (WHERE is_read = false))::integer, 0)
  INTO v_deleted_ids, v_deleted_unread_count
  FROM deleted;

  RETURN jsonb_build_object(
    'deleted_ids', v_deleted_ids,
    'deleted_unread_count', v_deleted_unread_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_delete_all_notifications()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deleted_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  WITH deleted AS (
    UPDATE public.notifications
    SET deleted_at = pg_catalog.now()
    WHERE user_id = auth.uid()
      AND deleted_at IS NULL
    RETURNING id
  )
  SELECT count(*) INTO v_deleted_count
  FROM deleted;

  RETURN v_deleted_count;
END;
$$;

ALTER FUNCTION public.soft_delete_notification(uuid) OWNER TO postgres;
ALTER FUNCTION public.soft_delete_notifications(uuid[]) OWNER TO postgres;
ALTER FUNCTION public.soft_delete_all_notifications() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.soft_delete_notification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soft_delete_notification(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.soft_delete_notifications(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soft_delete_notifications(uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION public.soft_delete_all_notifications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.soft_delete_all_notifications() TO authenticated;
