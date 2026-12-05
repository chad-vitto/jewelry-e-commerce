
-- Fencing corrections for the catalog outbox. Scheduler activation is configured
-- separately after production-specific extension and secret prerequisites are met.

ALTER TABLE public.catalog_notification_outbox
  ADD COLUMN IF NOT EXISTS claim_token uuid;

-- The old signatures did not fence stale workers. They have no SQL dependants.
DROP FUNCTION IF EXISTS public.claim_catalog_notification_outbox(integer);
DROP FUNCTION IF EXISTS public.complete_catalog_notification_outbox(text);
DROP FUNCTION IF EXISTS public.retry_catalog_notification_outbox(text, text);

CREATE OR REPLACE FUNCTION public.claim_catalog_notification_outbox(p_limit integer DEFAULT 100)
RETURNS TABLE (
  event_key text, user_id uuid, event_type text, title text, body text,
  attempt_count integer, claim_token uuid
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only the notification service can claim catalog outbox events';
  END IF;
  RETURN QUERY
  WITH candidates AS (
    SELECT o.event_key
    FROM public.catalog_notification_outbox o
    WHERE (o.status = 'pending' AND o.next_attempt_at <= pg_catalog.now())
       OR (o.status = 'processing' AND o.locked_at < pg_catalog.now() - interval '10 minutes')
    ORDER BY o.created_at
    LIMIT greatest(1, least(p_limit, 250))
    FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.catalog_notification_outbox o
    SET status = 'processing', locked_at = pg_catalog.now(), claim_token = pg_catalog.gen_random_uuid(),
        attempt_count = o.attempt_count + 1, updated_at = pg_catalog.now(), last_error = NULL
    FROM candidates c
    WHERE o.event_key = c.event_key
    RETURNING o.event_key, o.attempt_count, o.claim_token
  )
  SELECT n.event_key, n.user_id, n.event_type, n.title, n.body, c.attempt_count, c.claim_token
  FROM claimed c JOIN public.notifications n ON n.event_key = c.event_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_catalog_notification_outbox(p_event_key text, p_claim_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Only the notification service can complete catalog outbox events'; END IF;
  UPDATE public.catalog_notification_outbox
  SET status = 'completed', completed_at = pg_catalog.now(), locked_at = NULL, claim_token = NULL, updated_at = pg_catalog.now()
  WHERE event_key = p_event_key AND status = 'processing' AND claim_token = p_claim_token;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.retry_catalog_notification_outbox(p_event_key text, p_claim_token uuid, p_error text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Only the notification service can retry catalog outbox events'; END IF;
  UPDATE public.catalog_notification_outbox
  SET status = 'pending', locked_at = NULL, claim_token = NULL,
      next_attempt_at = pg_catalog.now() + least(interval '60 minutes', interval '1 minute' * power(2, least(attempt_count, 6))),
      last_error = left(coalesce(p_error, 'Unknown delivery failure'), 500), updated_at = pg_catalog.now()
  WHERE event_key = p_event_key AND status = 'processing' AND claim_token = p_claim_token;
  RETURN FOUND;
END;
$$;

ALTER FUNCTION public.claim_catalog_notification_outbox(integer) OWNER TO postgres;
ALTER FUNCTION public.complete_catalog_notification_outbox(text, uuid) OWNER TO postgres;
ALTER FUNCTION public.retry_catalog_notification_outbox(text, uuid, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.claim_catalog_notification_outbox(integer), public.complete_catalog_notification_outbox(text, uuid), public.retry_catalog_notification_outbox(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_catalog_notification_outbox(integer), public.complete_catalog_notification_outbox(text, uuid), public.retry_catalog_notification_outbox(text, uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION public.run_catalog_notification_schedule()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.publish_scheduled_promotions();
  PERFORM public.kick_catalog_notification_worker();
END;
$$;

ALTER FUNCTION public.run_catalog_notification_schedule() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.run_catalog_notification_schedule() FROM PUBLIC, anon, authenticated;

-- Scheduler creation is intentionally omitted. Configure production scheduling separately after the required services are approved.
