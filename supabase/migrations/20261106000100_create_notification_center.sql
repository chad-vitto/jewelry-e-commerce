-- Persistent customer inbox records. Push delivery preferences remain separate.
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  event_key text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notifications_event_key_unique UNIQUE (event_key),
  CONSTRAINT notifications_event_type_not_blank CHECK (length(trim(event_type)) > 0),
  CONSTRAINT notifications_title_not_blank CHECK (length(trim(title)) > 0),
  CONSTRAINT notifications_body_not_blank CHECK (length(trim(body)) > 0)
);

CREATE INDEX IF NOT EXISTS notifications_user_created_at_idx
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_unread_user_created_at_idx
  ON public.notifications (user_id, created_at DESC)
  WHERE is_read = false;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_own_read_state" ON public.notifications;
CREATE POLICY "notifications_update_own_read_state"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Clients may only select notifications and change the read flag. There are
-- deliberately no client INSERT or DELETE grants/policies.
REVOKE ALL ON TABLE public.notifications FROM anon, authenticated;
GRANT SELECT, UPDATE (is_read) ON TABLE public.notifications TO authenticated;

-- Performs the authorized confirmed -> processing state transition and then
-- records the inbox event. The notification insert is isolated so a failure
-- never rolls back the status transition. A deterministic event key makes
-- retried calls safe.
CREATE OR REPLACE FUNCTION public.start_order_processing(p_order_id uuid)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Only admins can start order processing';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Only paid confirmed orders can begin processing';
  END IF;

  IF v_order.order_status = 'confirmed' THEN
    UPDATE public.orders
    SET
      order_status = 'processing',
      processing_at = COALESCE(processing_at, now()),
      updated_at = now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;
  ELSIF v_order.order_status <> 'processing' THEN
    RAISE EXCEPTION 'Only paid confirmed orders can begin processing';
  END IF;

  IF v_order.customer_id IS NULL THEN
    RAISE WARNING 'Order % moved to processing without an inbox record because it has no customer', p_order_id;
    RETURN v_order;
  END IF;

  BEGIN
    INSERT INTO public.notifications (
      user_id, order_id, event_type, event_key, title, body
    ) VALUES (
      v_order.customer_id,
      v_order.id,
      'fulfillment_started',
      'order:' || v_order.id::text || ':fulfillment_started',
      'Order Update ✨',
      'Your order is now being processed.'
    )
    ON CONFLICT (event_key) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Unable to create fulfillment-start notification for order %: %', p_order_id, SQLERRM;
  END;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.start_order_processing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_order_processing(uuid) TO authenticated;
