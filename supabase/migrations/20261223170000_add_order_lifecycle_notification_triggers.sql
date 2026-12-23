
-- Create in-app notifications for order placement and cancellation.

CREATE OR REPLACE FUNCTION public.notify_order_placed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id,
      order_id,
      event_type,
      event_key,
      title,
      body
    )
    VALUES (
      NEW.customer_id,
      NEW.id,
      'order_placed',
      'order:' || NEW.id::text || ':order_placed',
      'Order Placed',
      'We''ve received your order! Thank you for shopping with Reloved Gold.'
    )
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_order_cancelled()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.customer_id IS NOT NULL
     AND OLD.order_status IS DISTINCT FROM 'cancelled'
     AND NEW.order_status = 'cancelled' THEN

    INSERT INTO public.notifications (
      user_id,
      order_id,
      event_type,
      event_key,
      title,
      body
    )
    VALUES (
      NEW.customer_id,
      NEW.id,
      'order_cancelled',
      'order:' || NEW.id::text || ':order_cancelled',
      'Order Cancelled',
      'Your order has been cancelled successfully.'
    )
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_order_placed_notification
ON public.orders;

CREATE TRIGGER trigger_order_placed_notification
AFTER INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.notify_order_placed();

DROP TRIGGER IF EXISTS trigger_order_cancelled_notification
ON public.orders;

CREATE TRIGGER trigger_order_cancelled_notification
AFTER UPDATE OF order_status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.notify_order_cancelled();