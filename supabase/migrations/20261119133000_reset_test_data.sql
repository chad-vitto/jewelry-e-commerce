CREATE TABLE IF NOT EXISTS public.reset_test_data_requests (
  id uuid PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('customer', 'global')),
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'partial', 'failed')),
  db_result jsonb,
  final_result jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (actor_id, scope, id)
);

CREATE TABLE IF NOT EXISTS public.reset_test_data_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('customer', 'global')),
  status text NOT NULL CHECK (status IN ('completed', 'partial', 'failed')),
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.reset_test_data_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reset_test_data_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.reset_test_data_requests, public.reset_test_data_audit
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reset_test_data_requests, public.reset_test_data_audit
  TO service_role;

CREATE OR REPLACE FUNCTION public.preview_reset_test_data(p_scope text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_scope text;
  v_orders integer := 0;
  v_order_items integer := 0;
  v_payment_proofs integer := 0;
  v_payments integer := 0;
  v_payments_has_order_id boolean := false;
  v_reservations integer := 0;
  v_cart_items integer := 0;
  v_wishlist integer := 0;
  v_inquiries integer := 0;
  v_notifications integer := 0;
  v_push_deliveries integer := 0;
  v_outbox integer := 0;
  v_receipts integer := 0;
  v_unsafe integer := 0;
  v_delivered_reserved integer := 0;
  v_product_count integer := 0;
  v_status_column boolean := false;
  v_released_column boolean := false;
  v_consumed_column boolean := false;
  v_active_pred text;
  v_scope_pred text;
  v_receipt_paths jsonb := '[]'::jsonb;
  v_blockers jsonb := '[]'::jsonb;
  v_request_user_exists boolean := false;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_scope IS NULL OR p_scope NOT IN ('customer', 'global') THEN
    RAISE EXCEPTION 'Invalid reset scope';
  END IF;
  v_scope := p_scope;

  IF v_scope = 'global' THEN
    IF NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only administrators can preview a global reset';
    END IF;
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM auth.users WHERE id = v_actor
  ) INTO v_request_user_exists;
  IF NOT v_request_user_exists THEN
    RAISE EXCEPTION 'Authenticated user not found';
  END IF;

  IF v_scope = 'customer' THEN
    SELECT count(*) INTO v_orders
    FROM public.orders WHERE customer_id = v_actor;
    SELECT count(*) INTO v_order_items
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.customer_id = v_actor;
    SELECT count(*) INTO v_payment_proofs
    FROM public.payment_proofs pp
    JOIN public.orders o ON o.id = pp.order_id
    WHERE o.customer_id = v_actor;
    SELECT coalesce(jsonb_agg(pp.storage_path), '[]'::jsonb)
    INTO v_receipt_paths
    FROM public.payment_proofs pp
    JOIN public.orders o ON o.id = pp.order_id
    WHERE o.customer_id = v_actor;
  ELSE
    SELECT count(*) INTO v_orders FROM public.orders;
    SELECT count(*) INTO v_order_items FROM public.order_items;
    SELECT count(*) INTO v_payment_proofs FROM public.payment_proofs;
    SELECT coalesce(jsonb_agg(pp.storage_path), '[]'::jsonb)
    INTO v_receipt_paths
    FROM public.payment_proofs pp;
  END IF;
  v_receipts := jsonb_array_length(v_receipt_paths);

  IF to_regclass('public.payments') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.payments'::regclass
        AND attname = 'order_id' AND attnum > 0 AND NOT attisdropped
    ) INTO v_payments_has_order_id;
    IF NOT v_payments_has_order_id THEN
      v_unsafe := v_unsafe + 1;
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'table', 'payments',
        'reason', 'payments_table_missing_order_id_scope'
      ));
    ELSIF v_scope = 'customer' THEN
      EXECUTE 'SELECT count(*) FROM public.payments p JOIN public.orders o ON o.id = p.order_id WHERE o.customer_id = $1'
        INTO v_payments USING v_actor;
    ELSE
      SELECT count(*) INTO v_payments FROM public.payments;
    END IF;
  END IF;

  IF to_regclass('public.inventory_reservations') IS NOT NULL THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_reservations
      FROM public.inventory_reservations ir
      JOIN public.orders o ON o.id = ir.order_id
      WHERE o.customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_reservations FROM public.inventory_reservations;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'status' AND attnum > 0 AND NOT attisdropped
    ) INTO v_status_column;
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'released_at' AND attnum > 0 AND NOT attisdropped
    ) INTO v_released_column;
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'consumed_at' AND attnum > 0 AND NOT attisdropped
    ) INTO v_consumed_column;

    IF v_status_column THEN
      -- Only genuinely reserved inventory can be restored. Consumed and
      -- released reservations must never increase stock during a reset.
      v_active_pred := 'ir.status = ''reserved''';
    ELSIF v_released_column AND v_consumed_column THEN
      v_active_pred := 'ir.released_at IS NULL AND ir.consumed_at IS NULL';
    ELSE
      v_active_pred := 'false';
    END IF;
    IF v_scope = 'customer' THEN
      v_scope_pred := 'o.customer_id = ' || quote_literal(v_actor::text);
    ELSE
      v_scope_pred := 'true';
    END IF;

    -- Fail closed if the reservation ledger shape is unfamiliar.
    IF NOT v_status_column AND NOT (v_released_column AND v_consumed_column) THEN
      v_unsafe := v_unsafe + 1;
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'table', 'inventory_reservations',
        'reason', 'unrecognized_reservation_status_schema'
      ));
    END IF;

    -- Delivered orders with outstanding reservations indicate inventory drift.
    EXECUTE format(
      'SELECT count(*) FROM public.inventory_reservations ir
       JOIN public.orders o ON o.id = ir.order_id
       WHERE (%s) AND (%s) AND o.order_status = ''delivered''',
      v_active_pred, v_scope_pred
    ) INTO v_delivered_reserved;

    IF v_delivered_reserved > 0 THEN
      v_unsafe := v_unsafe + v_delivered_reserved;
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
        'table', 'inventory_reservations',
        'reason', 'delivered_reserved',
        'count', v_delivered_reserved
      ));
    END IF;

    IF v_status_column THEN
      IF v_scope = 'customer' THEN
        SELECT count(*) INTO v_product_count
        FROM (
          SELECT ir.product_id
          FROM public.inventory_reservations ir
          JOIN public.orders o ON o.id = ir.order_id
          WHERE ir.status = 'reserved'
            AND o.customer_id = v_actor
            AND o.order_status IN ('pending', 'confirmed', 'cancelled')
          GROUP BY ir.product_id
        ) safe_products;
      ELSE
        SELECT count(*) INTO v_product_count
        FROM (
          SELECT ir.product_id
          FROM public.inventory_reservations ir
          JOIN public.orders o ON o.id = ir.order_id
          WHERE ir.status = 'reserved'
            AND o.order_status IN ('pending', 'confirmed', 'cancelled')
          GROUP BY ir.product_id
        ) safe_products;
      END IF;
    END IF;
  ELSE
    v_unsafe := v_unsafe + 1;
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object(
      'table', 'inventory_reservations',
      'reason', 'inventory_reservations_table_missing'
    ));
  END IF;

  IF to_regclass('public.cart_items') IS NOT NULL THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_cart_items FROM public.cart_items WHERE customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_cart_items FROM public.cart_items;
    END IF;
  END IF;

  IF to_regclass('public.wishlist') IS NOT NULL THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_wishlist FROM public.wishlist WHERE customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_wishlist FROM public.wishlist;
    END IF;
  END IF;

  IF to_regclass('public.inquiries') IS NOT NULL THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_inquiries
      FROM public.inquiries
      WHERE customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_inquiries FROM public.inquiries;
    END IF;
  END IF;

  IF v_scope = 'customer' THEN
    SELECT count(*) INTO v_notifications
    FROM public.notifications n
    JOIN public.orders o ON o.id = n.order_id
    WHERE o.customer_id = v_actor;
  ELSE
    SELECT count(*) INTO v_notifications
    FROM public.notifications
    WHERE order_id IS NOT NULL;
  END IF;

  IF to_regclass('public.notification_push_deliveries') IS NOT NULL
     AND v_notifications > 0 THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_push_deliveries
      FROM public.notification_push_deliveries d
      JOIN public.notifications n ON n.event_key = d.event_key
      JOIN public.orders o ON o.id = n.order_id
      WHERE o.customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_push_deliveries
      FROM public.notification_push_deliveries d
      JOIN public.notifications n ON n.event_key = d.event_key
      WHERE n.order_id IS NOT NULL;
    END IF;
  END IF;

  IF to_regclass('public.catalog_notification_outbox') IS NOT NULL
     AND v_notifications > 0 THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_outbox
      FROM public.catalog_notification_outbox x
      JOIN public.notifications n ON n.event_key = x.event_key
      JOIN public.orders o ON o.id = n.order_id
      WHERE o.customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_outbox
      FROM public.catalog_notification_outbox x
      JOIN public.notifications n ON n.event_key = x.event_key
      WHERE n.order_id IS NOT NULL;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'scope', v_scope,
    'actor_id', v_actor,
    'orders', v_orders,
    'order_items', v_order_items,
    'payment_proofs', v_payment_proofs,
    'payments', v_payments,
    'inventory_reservations', v_reservations,
    'cart_items', v_cart_items,
    'wishlist_entries', v_wishlist,
    'inquiries', v_inquiries,
    'order_notifications', v_notifications,
    'notification_push_deliveries', v_push_deliveries,
    'catalog_notification_outbox', v_outbox,
    'receipt_files', v_receipts,
    'receipt_paths', v_receipt_paths,
    'safe_to_reset', v_unsafe = 0,
    'unsafe_blocker_count', v_unsafe,
    'unsafe_reserved_delivered_count', v_delivered_reserved,
    'affected_products', v_product_count,
    'inventory_blockers', v_blockers,
    'preserved', jsonb_build_array(
      'auth_users', 'profiles', 'avatars', 'shipping_addresses',
      'notification_preferences', 'device_tokens', 'products',
      'product_images', 'categories', 'promotions',
      'unrelated_catalog_notifications'
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_test_data(
  p_scope text,
  p_confirmation text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.reset_test_data_requests;
  v_preview jsonb;
  v_scope text;
  v_status_column boolean := false;
  v_released_column boolean := false;
  v_consumed_column boolean := false;
  v_active_pred text;
  v_scope_pred text;
  v_unsafe integer := 0;
  v_expected_product_count integer := 0;
  v_updated_product_count integer := 0;
  v_orders integer := 0;
  v_order_items integer := 0;
  v_payment_proofs integer := 0;
  v_payments integer := 0;
  v_payments_has_order_id boolean := false;
  v_reservations integer := 0;
  v_cart_items integer := 0;
  v_wishlist integer := 0;
  v_inquiries integer := 0;
  v_notifications integer := 0;
  v_push_deliveries integer := 0;
  v_outbox integer := 0;
  v_receipts integer := 0;
  v_restored_reservations integer := 0;
  v_receipt_paths jsonb := '[]'::jsonb;
  v_result jsonb;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_scope IS NULL OR p_scope NOT IN ('customer', 'global') THEN
    RAISE EXCEPTION 'Invalid reset scope';
  END IF;
  IF p_confirmation IS DISTINCT FROM 'RESET TEST DATA' THEN
    RAISE EXCEPTION 'Reset confirmation phrase is incorrect';
  END IF;
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Reset request ID is required';
  END IF;
  v_scope := p_scope;

  IF v_scope = 'global' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only administrators can perform a global reset';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    CASE WHEN v_scope = 'global' THEN 915731
         ELSE pg_catalog.hashtextextended(v_actor::text, 915731)
    END
  );

  SELECT * INTO v_existing
  FROM public.reset_test_data_requests
  WHERE id = p_request_id
    AND actor_id = v_actor
    AND scope = v_scope;

  IF FOUND THEN
    IF v_existing.status IN ('completed', 'partial') THEN
      RETURN coalesce(v_existing.db_result, jsonb_build_object(
        'success', true,
        'idempotent', true,
        'request_id', p_request_id
      ));
    END IF;
    RAISE EXCEPTION 'This reset request is already being processed';
  END IF;

  -- Serialize against checkout/cancellation before taking the reset snapshot.
  -- Checkout locks products before inserting its order; cancellation locks its order
  -- before restoring product stock. Use the same order-then-products sequence here.
  IF v_scope = 'customer' THEN
    PERFORM o.id
    FROM public.orders o
    WHERE o.customer_id = v_actor
    ORDER BY o.id
    FOR UPDATE;
  ELSE
    PERFORM o.id
    FROM public.orders o
    ORDER BY o.id
    FOR UPDATE;
  END IF;

  -- Lock the catalog in a stable order so no checkout can change stock/reservations
  -- while the reset reconciles the reservation ledger.
  PERFORM p.id
  FROM public.products p
  ORDER BY p.id
  FOR UPDATE;

  INSERT INTO public.reset_test_data_requests (
    id, actor_id, scope, status
  ) VALUES (
    p_request_id, v_actor, v_scope, 'pending'
  );

  v_preview := public.preview_reset_test_data(v_scope);
  IF NOT coalesce((v_preview->>'safe_to_reset')::boolean, false) THEN
    IF coalesce((v_preview->>'unsafe_reserved_delivered_count')::integer, 0) > 0 THEN
      RAISE EXCEPTION 'RESET_BLOCKED_DELIVERED_RESERVATIONS';
    END IF;
    RAISE EXCEPTION 'RESET_BLOCKED_UNSAFE_PREVIEW';
  END IF;

  PERFORM pg_catalog.set_config('app.reset_test_data', 'true', true);

  IF v_scope = 'customer' THEN
    SELECT count(*) INTO v_orders FROM public.orders WHERE customer_id = v_actor;
    SELECT count(*) INTO v_order_items
    FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
    WHERE o.customer_id = v_actor;
    SELECT count(*) INTO v_payment_proofs
    FROM public.payment_proofs pp JOIN public.orders o ON o.id = pp.order_id
    WHERE o.customer_id = v_actor;
    SELECT coalesce(jsonb_agg(pp.storage_path), '[]'::jsonb)
    INTO v_receipt_paths
    FROM public.payment_proofs pp JOIN public.orders o ON o.id = pp.order_id
    WHERE o.customer_id = v_actor;
  ELSE
    SELECT count(*) INTO v_orders FROM public.orders;
    SELECT count(*) INTO v_order_items FROM public.order_items;
    SELECT count(*) INTO v_payment_proofs FROM public.payment_proofs;
    SELECT coalesce(jsonb_agg(pp.storage_path), '[]'::jsonb)
    INTO v_receipt_paths FROM public.payment_proofs pp;
  END IF;
  v_receipts := jsonb_array_length(v_receipt_paths);

  IF to_regclass('public.payments') IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.payments'::regclass
        AND attname = 'order_id' AND attnum > 0 AND NOT attisdropped
    ) INTO v_payments_has_order_id;
    IF NOT v_payments_has_order_id THEN
      RAISE EXCEPTION 'RESET_BLOCKED_UNSCOPED_PAYMENTS_TABLE';
    ELSIF v_scope = 'customer' THEN
      EXECUTE 'SELECT count(*) FROM public.payments p JOIN public.orders o ON o.id = p.order_id WHERE o.customer_id = $1'
        INTO v_payments USING v_actor;
    ELSE
      SELECT count(*) INTO v_payments FROM public.payments;
    END IF;
  END IF;

  IF to_regclass('public.inventory_reservations') IS NOT NULL THEN
    IF v_scope = 'customer' THEN
      SELECT count(*) INTO v_reservations
      FROM public.inventory_reservations ir
      JOIN public.orders o ON o.id = ir.order_id
      WHERE o.customer_id = v_actor;
    ELSE
      SELECT count(*) INTO v_reservations FROM public.inventory_reservations;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'status' AND attnum > 0 AND NOT attisdropped
    ) INTO v_status_column;
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'released_at' AND attnum > 0 AND NOT attisdropped
    ) INTO v_released_column;
    SELECT EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = 'public.inventory_reservations'::regclass
        AND attname = 'consumed_at' AND attnum > 0 AND NOT attisdropped
    ) INTO v_consumed_column;

    IF v_status_column THEN
      -- Only genuinely reserved inventory can be restored. Consumed and
      -- released reservations must never increase stock during a reset.
      v_active_pred := 'ir.status = ''reserved''';
    ELSIF v_released_column AND v_consumed_column THEN
      v_active_pred := 'ir.released_at IS NULL AND ir.consumed_at IS NULL';
    ELSE
      v_active_pred := 'false';
    END IF;
    v_scope_pred := CASE
      WHEN v_scope = 'customer' THEN 'o.customer_id = ' || quote_literal(v_actor::text)
      ELSE 'true'
    END;

    IF NOT v_status_column AND NOT (v_released_column AND v_consumed_column) THEN
      RAISE EXCEPTION 'RESET_BLOCKED_UNRECOGNIZED_RESERVATION_SCHEMA';
    END IF;

    -- Recheck the delivered-order guard inside the reset transaction.
    EXECUTE format(
      'SELECT count(*) FROM public.inventory_reservations ir
       JOIN public.orders o ON o.id = ir.order_id
       WHERE (%s) AND (%s) AND o.order_status = ''delivered''',
      v_active_pred, v_scope_pred
    ) INTO v_unsafe;

    IF v_unsafe > 0 THEN
      RAISE EXCEPTION 'RESET_BLOCKED_DELIVERED_RESERVATIONS';
    END IF;

    EXECUTE format(
      'SELECT ir.id
       FROM public.inventory_reservations ir
       JOIN public.orders o ON o.id = ir.order_id
       WHERE (%s) AND (%s)
       FOR UPDATE OF ir',
      v_active_pred, v_scope_pred
    );

    CREATE TEMP TABLE IF NOT EXISTS reset_restore_products (
      product_id uuid PRIMARY KEY,
      quantity integer NOT NULL
    ) ON COMMIT DROP;
    TRUNCATE reset_restore_products;

    EXECUTE format(
      'INSERT INTO pg_temp.reset_restore_products (product_id, quantity)
       SELECT ir.product_id, sum(ir.quantity)::integer
       FROM public.inventory_reservations ir
       JOIN public.orders o ON o.id = ir.order_id
       WHERE (%s) AND (%s)
         AND o.order_status IN (''pending'', ''confirmed'', ''cancelled'')
       GROUP BY ir.product_id
       ON CONFLICT (product_id) DO UPDATE SET quantity = reset_restore_products.quantity + EXCLUDED.quantity',
      v_active_pred, v_scope_pred
    );

    EXECUTE format(
      'SELECT count(*) FROM public.inventory_reservations ir
       JOIN public.orders o ON o.id = ir.order_id
       WHERE (%s) AND (%s)
         AND o.order_status IN (''pending'', ''confirmed'', ''cancelled'')',
      v_active_pred, v_scope_pred
    ) INTO v_restored_reservations;

    SELECT count(*) INTO v_expected_product_count
    FROM pg_temp.reset_restore_products;

    UPDATE public.products p
    SET stock_quantity = coalesce(p.stock_quantity, 0) + r.quantity,
        updated_at = pg_catalog.now()
    FROM pg_temp.reset_restore_products r
    WHERE p.id = r.product_id;
    GET DIAGNOSTICS v_updated_product_count = ROW_COUNT;

    IF v_updated_product_count <> v_expected_product_count THEN
      RAISE EXCEPTION 'RESET_BLOCKED_PRODUCT_STOCK_RESTORE_MISMATCH';
    END IF;

    -- The reservation ledger belongs to the test orders being removed.
    IF v_scope = 'customer' THEN
      DELETE FROM public.inventory_reservations ir
      USING public.orders o
      WHERE ir.order_id = o.id AND o.customer_id = v_actor;
    ELSE
      DELETE FROM public.inventory_reservations WHERE true;
    END IF;
  END IF;

  IF v_scope = 'customer' THEN
    SELECT count(*) INTO v_notifications
    FROM public.notifications n JOIN public.orders o ON o.id = n.order_id
    WHERE o.customer_id = v_actor;
    IF to_regclass('public.notification_push_deliveries') IS NOT NULL THEN
      SELECT count(*) INTO v_push_deliveries
      FROM public.notification_push_deliveries d
      JOIN public.notifications n ON n.event_key = d.event_key
      JOIN public.orders o ON o.id = n.order_id
      WHERE o.customer_id = v_actor;
    END IF;
    IF to_regclass('public.catalog_notification_outbox') IS NOT NULL THEN
      SELECT count(*) INTO v_outbox
      FROM public.catalog_notification_outbox x
      JOIN public.notifications n ON n.event_key = x.event_key
      JOIN public.orders o ON o.id = n.order_id
      WHERE o.customer_id = v_actor;
    END IF;
  ELSE
    SELECT count(*) INTO v_notifications
    FROM public.notifications WHERE order_id IS NOT NULL;
    IF to_regclass('public.notification_push_deliveries') IS NOT NULL THEN
      SELECT count(*) INTO v_push_deliveries
      FROM public.notification_push_deliveries d
      JOIN public.notifications n ON n.event_key = d.event_key
      WHERE n.order_id IS NOT NULL;
    END IF;
    IF to_regclass('public.catalog_notification_outbox') IS NOT NULL THEN
      SELECT count(*) INTO v_outbox
      FROM public.catalog_notification_outbox x
      JOIN public.notifications n ON n.event_key = x.event_key
      WHERE n.order_id IS NOT NULL;
    END IF;
  END IF;

  IF v_scope = 'customer' THEN
    IF to_regclass('public.cart_items') IS NOT NULL THEN
      SELECT count(*) INTO v_cart_items
      FROM public.cart_items WHERE customer_id = v_actor;
    END IF;
    IF to_regclass('public.wishlist') IS NOT NULL THEN
      SELECT count(*) INTO v_wishlist
      FROM public.wishlist WHERE customer_id = v_actor;
    END IF;
    IF to_regclass('public.inquiries') IS NOT NULL THEN
      SELECT count(*) INTO v_inquiries
      FROM public.inquiries WHERE customer_id = v_actor;
    END IF;

    IF to_regclass('public.notification_push_deliveries') IS NOT NULL THEN
      DELETE FROM public.notification_push_deliveries d
      USING public.notifications n, public.orders o
      WHERE d.event_key = n.event_key
        AND n.order_id = o.id
        AND o.customer_id = v_actor;
    END IF;
    IF to_regclass('public.catalog_notification_outbox') IS NOT NULL THEN
      DELETE FROM public.catalog_notification_outbox x
      USING public.notifications n, public.orders o
      WHERE x.event_key = n.event_key
        AND n.order_id = o.id
        AND o.customer_id = v_actor;
    END IF;

    DELETE FROM public.notifications n
    USING public.orders o
    WHERE n.order_id = o.id AND o.customer_id = v_actor;

    IF to_regclass('public.cart_items') IS NOT NULL THEN
      DELETE FROM public.cart_items WHERE customer_id = v_actor;
    END IF;
    IF to_regclass('public.wishlist') IS NOT NULL THEN
      DELETE FROM public.wishlist WHERE customer_id = v_actor;
    END IF;
    IF to_regclass('public.inquiries') IS NOT NULL THEN
      DELETE FROM public.inquiries WHERE customer_id = v_actor;
    END IF;

    IF to_regclass('public.payments') IS NOT NULL THEN
      DELETE FROM public.payments p
      USING public.orders o
      WHERE p.order_id = o.id AND o.customer_id = v_actor;
    END IF;

    DELETE FROM public.payment_proofs pp
    USING public.orders o
    WHERE pp.order_id = o.id AND o.customer_id = v_actor;

    DELETE FROM public.order_items oi
    USING public.orders o
    WHERE oi.order_id = o.id AND o.customer_id = v_actor;

    DELETE FROM public.orders WHERE customer_id = v_actor;
  ELSE
    IF to_regclass('public.notification_push_deliveries') IS NOT NULL THEN
      DELETE FROM public.notification_push_deliveries d
      USING public.notifications n
      WHERE d.event_key = n.event_key
        AND n.order_id IS NOT NULL;
    END IF;
    IF to_regclass('public.catalog_notification_outbox') IS NOT NULL THEN
      DELETE FROM public.catalog_notification_outbox x
      USING public.notifications n
      WHERE x.event_key = n.event_key
        AND n.order_id IS NOT NULL;
    END IF;

    DELETE FROM public.notifications WHERE order_id IS NOT NULL;

    IF to_regclass('public.cart_items') IS NOT NULL THEN
      SELECT count(*) INTO v_cart_items FROM public.cart_items;
      DELETE FROM public.cart_items WHERE true;
    END IF;
    IF to_regclass('public.wishlist') IS NOT NULL THEN
      SELECT count(*) INTO v_wishlist FROM public.wishlist;
      DELETE FROM public.wishlist WHERE true;
    END IF;
    IF to_regclass('public.inquiries') IS NOT NULL THEN
      SELECT count(*) INTO v_inquiries FROM public.inquiries;
      DELETE FROM public.inquiries WHERE true;
    END IF;

    IF to_regclass('public.payments') IS NOT NULL THEN
      DELETE FROM public.payments WHERE true;
    END IF;
    DELETE FROM public.payment_proofs WHERE true;
    DELETE FROM public.order_items WHERE true;
    DELETE FROM public.orders WHERE true;
  END IF;

  v_result := jsonb_build_object(
    'success', true,
    'request_id', p_request_id,
    'scope', v_scope,
    'deleted_orders', v_orders,
    'deleted_order_items', v_order_items,
    'deleted_payment_proofs', v_payment_proofs,
    'deleted_payments', v_payments,
    'deleted_inventory_reservations', v_reservations,
    'restored_reservations', v_restored_reservations,
    'deleted_cart_items', v_cart_items,
    'deleted_wishlist_entries', v_wishlist,
    'deleted_inquiries', v_inquiries,
    'deleted_order_notifications', v_notifications,
    'deleted_push_deliveries', v_push_deliveries,
    'deleted_catalog_outbox', v_outbox,
    'receipt_paths', v_receipt_paths,
    'receipt_files', v_receipts,
    'idempotent', false
  );

  UPDATE public.reset_test_data_requests
  SET status = 'completed',
      db_result = v_result,
      final_result = v_result,
      updated_at = pg_catalog.now()
  WHERE id = p_request_id;

  INSERT INTO public.reset_test_data_audit (
    request_id, actor_id, scope, status, result
  ) VALUES (
    p_request_id, v_actor, v_scope, 'completed', v_result
  );

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_reset_test_data_result(
  p_request_id uuid,
  p_status text,
  p_result jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request public.reset_test_data_requests;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Only the reset service can record reset results';
  END IF;
  IF p_status NOT IN ('completed', 'partial', 'failed') THEN
    RAISE EXCEPTION 'Invalid reset result status';
  END IF;
  SELECT * INTO v_request
  FROM public.reset_test_data_requests
  WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reset request not found';
  END IF;

  UPDATE public.reset_test_data_requests
  SET status = p_status,
      final_result = p_result,
      updated_at = pg_catalog.now()
  WHERE id = p_request_id;

  INSERT INTO public.reset_test_data_audit (
    request_id, actor_id, scope, status, result
  ) VALUES (
    p_request_id, v_request.actor_id, v_request.scope, p_status, p_result
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_catalog_notification_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(pg_catalog.current_setting('app.reset_test_data', true), 'false') = 'true' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'promotions' THEN
    IF NEW.is_active
       AND NEW.starts_at <= pg_catalog.now()
       AND NEW.ends_at > pg_catalog.now()
       AND NEW.notification_published_at IS NULL THEN
      UPDATE public.promotions
      SET notification_published_at = pg_catalog.now()
      WHERE id = NEW.id;
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT p.id, 'promotion_published',
             'promotion:' || NEW.id::text || ':published:' || p.id::text,
             'Special Offer!', NEW.message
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
    SELECT p.id, 'new_arrival',
           'product:' || NEW.id::text || ':new-arrival:' || p.id::text,
           'New Arrival!', NEW.name || ' is now available in Reloved Gold Collections.'
    FROM public.profiles p
    WHERE p.role = 'customer'
    ON CONFLICT (event_key) DO NOTHING;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.is_active AND NEW.stock_quantity > 0 THEN
    IF OLD.stock_quantity <= 0 THEN
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT w.customer_id, 'wishlist_back_in_stock',
             'product:' || NEW.id::text || ':back-in-stock:' || NEW.updated_at::text || ':' || w.customer_id::text,
             'Back in Stock!', NEW.name || ' from your Wishlist is available again.'
      FROM public.wishlist w
      JOIN public.profiles p ON p.id = w.customer_id AND p.role = 'customer'
      WHERE w.product_id = NEW.id
      ON CONFLICT (event_key) DO NOTHING;
    END IF;
    IF NEW.price_php < OLD.price_php THEN
      INSERT INTO public.notifications (user_id, event_type, event_key, title, body)
      SELECT w.customer_id, 'wishlist_price_drop',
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

ALTER FUNCTION public.preview_reset_test_data(text) OWNER TO postgres;
ALTER FUNCTION public.reset_test_data(text, text, uuid) OWNER TO postgres;
ALTER FUNCTION public.record_reset_test_data_result(uuid, text, jsonb) OWNER TO postgres;
ALTER FUNCTION public.create_catalog_notification_events() OWNER TO postgres;

REVOKE ALL ON FUNCTION public.preview_reset_test_data(text),
  public.reset_test_data(text, text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_reset_test_data(text),
  public.reset_test_data(text, text, uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.record_reset_test_data_result(uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_reset_test_data_result(uuid, text, jsonb)
  TO service_role;
