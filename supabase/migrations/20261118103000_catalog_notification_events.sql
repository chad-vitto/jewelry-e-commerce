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
