-- APPLIED PRODUCTION EXECUTION RECORD — 2026-12-05 UTC.
-- Target: production project vgqlqzjpwnckwvpubrvb.
-- The Notification Center prerequisite was separately approved, applied, and
-- verified.
-- The inspected products/promotions/wishlist columns and notification
-- event_key unique constraint match these migrations; the named feature
-- triggers/RPCs were absent before application. These three migration
-- sections were applied and verified in order at approximately 10:49-10:51
-- UTC. Migration 2 installed pg_net 0.20.4 into the existing extensions
-- schema; migration history was separately repaired for the four applied
-- versions. The scheduler was configured separately.
-- This file is an execution record; do not rerun it as a migration.
-- Do not change or repair the historical 20260718000000 migration entry.

-- 20261118103000_catalog_notification_events.sql
-- production-ready catalog notification events.  Inbox rows are created by the
-- database so recipient selection never happens in the mobile client.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS new_arrival_published_at timestamptz;

ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS notification_published_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_wishlist_product_customer
  ON public.wishlist (product_id, customer_id);

CREATE OR REPLACE FUNCTION public.create_catalog_notification_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'promotions' THEN
    IF NEW.is_active
       AND NEW.starts_at <= pg_catalog.now()
       AND NEW.ends_at > pg_catalog.now()
       AND NEW.notification_published_at IS NULL THEN
      UPDATE public.promotions
      SET notification_published_at = pg_catalog.now()
      WHERE id = NEW.id;

      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT p.id,
             'promotion_published',
             'promotion:' || NEW.id::text || ':published:' || p.id::text,
             'Special Offer!',
             NEW.message
      FROM public.profiles p
      WHERE p.role = 'customer'
      ON CONFLICT (event_key) DO NOTHING;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.is_active AND NEW.stock_quantity > 0
     AND NEW.new_arrival_published_at IS NULL THEN
    UPDATE public.products
    SET new_arrival_published_at = pg_catalog.now()
    WHERE id = NEW.id;

    INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
    SELECT p.id,
           'new_arrival',
           'product:' || NEW.id::text || ':new-arrival:' || p.id::text,
           'New Arrival!',
           NEW.name || ' is now available in Reloved Gold Collections.'
    FROM public.profiles p
    WHERE p.role = 'customer'
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.is_active AND NEW.stock_quantity > 0 THEN
    IF OLD.stock_quantity <= 0 THEN
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT w.customer_id,
             'wishlist_back_in_stock',
             'product:' || NEW.id::text || ':back-in-stock:' || NEW.updated_at::text || ':' || w.customer_id::text,
             'Back in Stock!',
             NEW.name || ' from your Wishlist is available again.'
      FROM public.wishlist w
      JOIN public.profiles p ON p.id = w.customer_id AND p.role = 'customer'
      WHERE w.product_id = NEW.id
      ON CONFLICT (event_key) DO NOTHING;
    END IF;

    IF NEW.price_php < OLD.price_php THEN
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT w.customer_id,
             'wishlist_price_drop',
             'product:' || NEW.id::text || ':price-drop:' || NEW.price_php::text || ':' || w.customer_id::text,
             'Your Wishlist Has a Price Drop!',
             NEW.name || ' is now available at a lower price.'
      FROM public.wishlist w
      JOIN public.profiles p ON p.id = w.customer_id AND p.role = 'customer'
      WHERE w.product_id = NEW.id
      ON CONFLICT (event_key) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.create_catalog_notification_events() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.create_catalog_notification_events() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_promotion_notification_events ON public.promotions;
CREATE TRIGGER trigger_promotion_notification_events
  AFTER INSERT OR UPDATE OF is_active, starts_at, ends_at ON public.promotions
  FOR EACH ROW EXECUTE FUNCTION public.create_catalog_notification_events();
DROP TRIGGER IF EXISTS trigger_product_notification_events ON public.products;
CREATE TRIGGER trigger_product_notification_events
  AFTER INSERT OR UPDATE OF is_active, stock_quantity, price_php ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.create_catalog_notification_events();

-- 20261118113000_catalog_notification_outbox.sql
-- Durable catalog notification outbox and scheduled-promotion publisher.
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Durable push-delivery claims used by direct and outbox sends.
CREATE TABLE IF NOT EXISTS public.notification_push_deliveries (
  event_key text PRIMARY KEY REFERENCES public.notifications(event_key) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('sending', 'accepted', 'failed')),
  expo_ticket_id text,
  error_code text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.notification_push_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_push_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_push_deliveries TO service_role;

CREATE OR REPLACE FUNCTION public.claim_notification_push(p_event_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only the notification service can claim a push event';
  END IF;
  INSERT INTO public.notification_push_deliveries (event_key, status)
  VALUES (p_event_key, 'sending') ON CONFLICT (event_key) DO NOTHING;
  IF FOUND THEN RETURN true; END IF;
  UPDATE public.notification_push_deliveries
  SET status = 'sending', expo_ticket_id = NULL, error_code = NULL,
      updated_at = pg_catalog.now()
  WHERE event_key = p_event_key
    AND (status = 'failed' OR (status = 'sending' AND updated_at < pg_catalog.now() - interval '10 minutes'));
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_push(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_push(text) TO service_role;



CREATE TABLE IF NOT EXISTS public.catalog_notification_outbox (
  event_key text PRIMARY KEY REFERENCES public.notifications(event_key) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed')),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  locked_at timestamptz,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_catalog_notification_outbox_ready
  ON public.catalog_notification_outbox (next_attempt_at, created_at)
  WHERE status = 'pending';

ALTER TABLE public.catalog_notification_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.catalog_notification_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.catalog_notification_outbox TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_catalog_notification_outbox()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.event_type IN (
    'promotion_published', 'new_arrival',
    'wishlist_back_in_stock', 'wishlist_price_drop'
  ) THEN
    INSERT INTO public.catalog_notification_outbox (event_key)
    VALUES (NEW.event_key)
    ON CONFLICT (event_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.enqueue_catalog_notification_outbox() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.enqueue_catalog_notification_outbox() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_catalog_notification_outbox ON public.notifications;
CREATE TRIGGER trigger_catalog_notification_outbox
  AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_catalog_notification_outbox();

CREATE OR REPLACE FUNCTION public.claim_catalog_notification_outbox(p_limit integer DEFAULT 100)
RETURNS TABLE (
  event_key text, user_id uuid, event_type text, title text, body text, attempt_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    FOR UPDATE SKIP LOCKED
    LIMIT greatest(1, least(p_limit, 250))
  ), claimed AS (
    UPDATE public.catalog_notification_outbox o
    SET status = 'processing', locked_at = pg_catalog.now(), attempt_count = o.attempt_count + 1,
        updated_at = pg_catalog.now(), last_error = NULL
    FROM candidates c
    WHERE o.event_key = c.event_key
    RETURNING o.event_key, o.attempt_count
  )
  SELECT n.event_key, n.user_id, n.event_type, n.title, n.body, c.attempt_count
  FROM claimed c
  JOIN public.notifications n ON n.event_key = c.event_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_catalog_notification_outbox(p_event_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Only the notification service can complete catalog outbox events'; END IF;
  UPDATE public.catalog_notification_outbox
  SET status = 'completed', completed_at = pg_catalog.now(), locked_at = NULL, updated_at = pg_catalog.now()
  WHERE event_key = p_event_key AND status = 'processing';
END;
$$;

CREATE OR REPLACE FUNCTION public.retry_catalog_notification_outbox(p_event_key text, p_error text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Only the notification service can retry catalog outbox events'; END IF;
  UPDATE public.catalog_notification_outbox
  SET status = 'pending', locked_at = NULL,
      next_attempt_at = pg_catalog.now() + least(interval '60 minutes', interval '1 minute' * power(2, least(attempt_count, 6))),
      last_error = left(coalesce(p_error, 'Unknown delivery failure'), 500), updated_at = pg_catalog.now()
  WHERE event_key = p_event_key AND status = 'processing';
END;
$$;

ALTER FUNCTION public.claim_catalog_notification_outbox(integer) OWNER TO postgres;
ALTER FUNCTION public.complete_catalog_notification_outbox(text) OWNER TO postgres;
ALTER FUNCTION public.retry_catalog_notification_outbox(text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.claim_catalog_notification_outbox(integer), public.complete_catalog_notification_outbox(text), public.retry_catalog_notification_outbox(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_catalog_notification_outbox(integer), public.complete_catalog_notification_outbox(text), public.retry_catalog_notification_outbox(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.publish_scheduled_promotions()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_promotion public.promotions; v_count integer := 0;
BEGIN
  FOR v_promotion IN
    SELECT * FROM public.promotions
    WHERE is_active AND starts_at <= pg_catalog.now() AND ends_at > pg_catalog.now()
      AND notification_published_at IS NULL
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.promotions SET notification_published_at = pg_catalog.now() WHERE id = v_promotion.id AND notification_published_at IS NULL;
    IF FOUND THEN
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT p.id, 'promotion_published', 'promotion:' || v_promotion.id::text || ':published:' || p.id::text,
             'Special Offer!', v_promotion.message
      FROM public.profiles p WHERE p.role = 'customer'
      ON CONFLICT (event_key) DO NOTHING;
      v_count := v_count + 1;
    END IF;
  END LOOP;
  RETURN v_count;
END;
$$;

ALTER FUNCTION public.publish_scheduled_promotions() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.publish_scheduled_promotions() FROM PUBLIC, anon, authenticated;

-- Worker URL and secret are configured in Vault as a deployment prerequisite;
-- secret values are never stored in this repository.
CREATE OR REPLACE FUNCTION public.kick_catalog_notification_worker()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text; v_secret text;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'catalog_notification_worker_url';
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'catalog_notification_worker_secret';
  IF v_url IS NULL OR v_secret IS NULL THEN RAISE EXCEPTION 'Catalog notification worker Vault secrets are not configured'; END IF;
  PERFORM net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-catalog-worker-secret', v_secret), body := '{}'::jsonb);
END;
$$;

ALTER FUNCTION public.kick_catalog_notification_worker() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.kick_catalog_notification_worker() FROM PUBLIC, anon, authenticated;

-- Scheduler creation is intentionally omitted. Configure production scheduling separately after the required services are approved.

-- 20261118123000_catalog_outbox_fencing.sql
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
