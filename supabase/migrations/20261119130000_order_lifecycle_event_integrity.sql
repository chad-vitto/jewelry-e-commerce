CREATE OR REPLACE FUNCTION public.verify_payment_proof(p_proof_id uuid)
RETURNS public.payment_proofs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_proof public.payment_proofs;
  v_order public.orders;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can verify payment proofs';
  END IF;

  SELECT * INTO v_proof
  FROM public.payment_proofs
  WHERE id = p_proof_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment proof not found';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = v_proof.order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.order_status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot verify payment for a cancelled order';
  END IF;

  IF v_proof.status IS DISTINCT FROM 'submitted' THEN
    RAISE EXCEPTION 'Payment proof is not available for verification';
  END IF;

  UPDATE public.payment_proofs
  SET status = 'verified',
      verified_by = auth.uid(),
      verified_at = pg_catalog.now(),
      rejection_reason = NULL,
      updated_at = pg_catalog.now()
  WHERE id = p_proof_id
  RETURNING * INTO v_proof;

  UPDATE public.orders
  SET payment_status = 'paid',
      order_status = 'confirmed',
      updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  IF v_order.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, order_id, event_type, event_key, title, body
    )
    VALUES (
      v_order.customer_id,
      v_order.id,
      'payment_verified',
      'order:' || v_order.id::text || ':payment_verified',
      'Payment Verified',
      'Your payment has been verified. Your order is confirmed.'
    )
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  RETURN v_proof;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_order_fulfillment(
  p_order_id uuid,
  p_next_status text,
  p_tracking_number text DEFAULT NULL,
  p_shipping_carrier text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders;
  v_tracking text := nullif(pg_catalog.btrim(p_tracking_number), '');
  v_carrier text := nullif(pg_catalog.btrim(p_shipping_carrier), '');
  v_event_type text;
  v_title text;
  v_body text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only admins can advance order fulfillment';
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF p_next_status = 'processing' THEN
    IF v_order.payment_status IS DISTINCT FROM 'paid'
       OR (
         v_order.order_status IS DISTINCT FROM 'confirmed'
         AND v_order.order_status IS DISTINCT FROM 'processing'
       ) THEN
      RAISE EXCEPTION 'Only paid confirmed orders can begin processing';
    END IF;

    UPDATE public.orders
    SET order_status = 'processing',
        processing_at = coalesce(processing_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    v_event_type := 'fulfillment_started';
    v_title := 'Order Update';
    v_body := 'Your order is now being processed.';
  ELSIF p_next_status = 'shipped' THEN
    IF v_order.order_status IS DISTINCT FROM 'processing' THEN
      RAISE EXCEPTION 'Only processing orders can be shipped';
    END IF;
    IF v_tracking IS NULL THEN
      RAISE EXCEPTION 'A tracking number is required before shipping';
    END IF;

    UPDATE public.orders
    SET order_status = 'shipped',
        tracking_number = v_tracking,
        shipping_carrier = v_carrier,
        shipped_at = coalesce(shipped_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    v_event_type := 'order_shipped';
    v_title := 'Order Shipped';
    v_body := 'Your order has been shipped. Your tracking information is available.';
  ELSIF p_next_status = 'delivered' THEN
    IF v_order.order_status IS DISTINCT FROM 'shipped' THEN
      RAISE EXCEPTION 'Only shipped orders can be marked delivered';
    END IF;

    UPDATE public.orders
    SET order_status = 'delivered',
        delivered_at = coalesce(delivered_at, pg_catalog.now()),
        updated_at = pg_catalog.now()
    WHERE id = p_order_id
    RETURNING * INTO v_order;

    v_event_type := 'order_delivered';
    v_title := 'Order Delivered';
    v_body := 'Your order has been delivered. We hope you enjoy your purchase!';
  ELSE
    RAISE EXCEPTION 'Unsupported fulfillment status';
  END IF;

  IF v_order.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id, order_id, event_type, event_key, title, body
    )
    VALUES (
      v_order.customer_id,
      v_order.id,
      v_event_type,
      'order:' || v_order.id::text || ':' || v_event_type,
      v_title,
      v_body
    )
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  RETURN v_order;
END;
$$;

ALTER FUNCTION public.verify_payment_proof(uuid) OWNER TO postgres;
ALTER FUNCTION public.advance_order_fulfillment(uuid, text, text, text) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.verify_payment_proof(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_payment_proof(uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.advance_order_fulfillment(uuid, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_order_fulfillment(uuid, text, text, text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_order(uuid),
  public.reject_payment_proof(uuid, text),
  public.refund_order(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_order(uuid),
  public.reject_payment_proof(uuid, text),
  public.refund_order(uuid)
  TO authenticated;
