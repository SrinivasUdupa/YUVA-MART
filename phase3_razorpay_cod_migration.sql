-- ============================================================================
-- YUVA MART – RAZORPAY TEST MODE + CASH ON DELIVERY (COD) MIGRATION
-- IMPORTANT: Run Step 1 alone first in Supabase Dashboard -> SQL Editor,
-- then run Step 2.
-- ============================================================================

-- ============================================================================
-- STEP 1 (Run this single line ALONE first):
--   ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'paid_test';
-- ============================================================================

-- ============================================================================
-- STEP 2 (Run everything below after Step 1 succeeds):
-- ============================================================================

-- 1. Additive columns & indexes on orders and order_payment_records
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS transaction_reference TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON public.orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_order_id
  ON public.orders(razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

ALTER TABLE public.order_payment_records
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS gateway_provider TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_signature_verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS webhook_event_id TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_opr_webhook_event_id
  ON public.order_payment_records(webhook_event_id)
  WHERE webhook_event_id IS NOT NULL;

-- 2. Update place_customer_order for Razorpay TEST MODE & Cash on Delivery (COD)
DROP FUNCTION IF EXISTS public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_items JSONB,
  p_shipping_address JSONB,
  p_customer_name TEXT,
  p_customer_email TEXT,
  p_customer_phone TEXT,
  p_coupon_code TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_payment_mode TEXT DEFAULT 'test',
  p_payment_method TEXT DEFAULT 'razorpay',
  p_demo_status TEXT DEFAULT NULL,
  p_demo_txn_ref TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_customer_id UUID;
  v_existing_order RECORD;
  v_idempotency_key TEXT := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  v_payment_method TEXT := lower(COALESCE(NULLIF(trim(COALESCE(p_payment_method, '')), ''), 'razorpay'));
  v_payment_mode TEXT := lower(COALESCE(NULLIF(trim(COALESCE(p_payment_mode, '')), ''), 'test'));
  v_payment_status public.payment_status := 'pending';
  v_order_status public.order_status := 'pending_review';
  v_quote JSONB;
  v_pincode TEXT;
  v_state TEXT;
  v_order_id UUID;
  v_order_number TEXT;
  v_li JSONB;
  v_supplier_row RECORD;
  v_unpurchasable TEXT;
  v_coupon_id UUID;
  v_tax_settings public.tax_settings%ROWTYPE;
BEGIN
  -- Idempotency guard: return existing order instead of creating duplicates
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id, order_number, order_status, payment_status, payment_mode, payment_method,
           razorpay_order_id, razorpay_payment_id, transaction_reference,
           subtotal_amount, discount_amount, tax_amount, shipping_amount, grand_total_amount
    INTO v_existing_order
    FROM public.orders
    WHERE idempotency_key = v_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'id', v_existing_order.id,
        'order_id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'order_status', v_existing_order.order_status,
        'payment_status', v_existing_order.payment_status,
        'payment_mode', v_existing_order.payment_mode,
        'payment_method', v_existing_order.payment_method,
        'razorpay_order_id', v_existing_order.razorpay_order_id,
        'razorpay_payment_id', v_existing_order.razorpay_payment_id,
        'transaction_ref', v_existing_order.transaction_reference,
        'subtotal', v_existing_order.subtotal_amount,
        'discount_amount', v_existing_order.discount_amount,
        'tax_amount', v_existing_order.tax_amount,
        'shipping_amount', v_existing_order.shipping_amount,
        'grand_total', v_existing_order.grand_total_amount,
        'idempotent_replay', true
      );
    END IF;
  END IF;

  IF p_shipping_address IS NULL OR jsonb_typeof(p_shipping_address) <> 'object' THEN
    RAISE EXCEPTION 'Shipping address is required.';
  END IF;
  IF trim(COALESCE(p_customer_name, '')) = '' THEN
    RAISE EXCEPTION 'Customer name is required.';
  END IF;
  IF trim(COALESCE(p_customer_email, '')) = '' AND trim(COALESCE(p_customer_phone, '')) = '' THEN
    RAISE EXCEPTION 'Customer email or mobile number is required.';
  END IF;

  -- Enforce valid payment methods & modes (never trust client to set 'paid' or 'paid_test')
  IF v_payment_method = 'cod' THEN
    v_payment_mode := 'cod';
    v_payment_status := 'pending'::public.payment_status;
    v_order_status := 'confirmed'::public.order_status;
  ELSE
    v_payment_method := 'razorpay';
    IF v_payment_mode NOT IN ('test', 'live') THEN
      v_payment_mode := 'test';
    END IF;
    -- Razorpay orders ALWAYS start as pending until backend verifies signature
    v_payment_status := 'pending'::public.payment_status;
    v_order_status := 'pending_review'::public.order_status;
  END IF;

  v_pincode := p_shipping_address->>'pincode';
  v_state := p_shipping_address->>'state';

  v_quote := public.validate_coupon_and_calculate_quote(p_items, p_coupon_code, v_pincode, v_state);

  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' AND NOT (v_quote->>'coupon_valid')::boolean THEN
    RAISE EXCEPTION '%', COALESCE(v_quote->>'coupon_message', 'Invalid coupon code.');
  END IF;

  SELECT string_agg(li->>'name', ', ')
  INTO v_unpurchasable
  FROM jsonb_array_elements(v_quote->'items') li
  WHERE NOT COALESCE((li->>'is_purchasable')::boolean, false);

  IF v_unpurchasable IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot place order: the following item(s) are currently unavailable or awaiting supplier availability verification: %', v_unpurchasable;
  END IF;

  IF v_auth_uid IS NOT NULL THEN
    SELECT id INTO v_customer_id FROM public.customers WHERE auth_user_id = v_auth_uid LIMIT 1;
    IF v_customer_id IS NULL THEN
      INSERT INTO public.customers (auth_user_id, full_name, email, phone, status)
      VALUES (v_auth_uid, trim(p_customer_name), lower(trim(p_customer_email)), trim(p_customer_phone), 'active')
      RETURNING id INTO v_customer_id;
    END IF;
  ELSE
    INSERT INTO public.customers (auth_user_id, full_name, email, phone, status, notes)
    VALUES (NULL, trim(p_customer_name), lower(trim(p_customer_email)), trim(p_customer_phone), 'active', 'Guest checkout customer')
    RETURNING id INTO v_customer_id;
  END IF;

  v_order_number := 'YM-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.orders (
    order_number, customer_id,
    customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot,
    shipping_address_snapshot, billing_address_snapshot,
    currency, subtotal_amount, discount_amount, shipping_amount, tax_amount, grand_total_amount,
    coupon_code_snapshot, order_status, payment_status, payment_mode, payment_method, idempotency_key, internal_notes
  )
  VALUES (
    v_order_number, v_customer_id,
    trim(p_customer_name), lower(trim(p_customer_email)), trim(p_customer_phone),
    p_shipping_address, p_shipping_address,
    'INR',
    (v_quote->>'subtotal')::numeric,
    (v_quote->>'discount_amount')::numeric,
    (v_quote->>'shipping_amount')::numeric,
    (v_quote->>'tax_amount')::numeric,
    (v_quote->>'grand_total')::numeric,
    v_quote->>'coupon_code',
    v_order_status,
    v_payment_status,
    v_payment_mode,
    v_payment_method,
    v_idempotency_key,
    CASE
      WHEN v_payment_method = 'cod' THEN 'Cash on Delivery order (payment due upon delivery)'
      ELSE 'Razorpay online checkout initiated (awaiting server signature verification)'
    END
  )
  RETURNING id INTO v_order_id;

  SELECT * INTO v_tax_settings FROM public.tax_settings WHERE singleton_key = true LIMIT 1;

  FOR v_li IN SELECT * FROM jsonb_array_elements(v_quote->'items')
  LOOP
    SELECT sp.supplier_id, s.display_name AS supplier_name, sp.supplier_sku, sp.wholesale_cost
    INTO v_supplier_row
    FROM public.supplier_products sp
    JOIN public.suppliers s ON s.id = sp.supplier_id AND s.status = 'active'
    WHERE sp.is_active = true
      AND sp.product_id = (v_li->>'product_id')::uuid
      AND (sp.variant_id IS NULL OR sp.variant_id = (v_li->>'variant_id')::uuid)
      AND sp.availability_status IN ('in_stock', 'low_stock')
    ORDER BY sp.wholesale_cost ASC
    LIMIT 1;

    INSERT INTO public.order_items (
      order_id, product_id, variant_id, supplier_id,
      product_name_snapshot, variant_title_snapshot, brand_name_snapshot, sku_snapshot,
      supplier_name_snapshot, supplier_sku_snapshot, supplier_cost_snapshot,
      mrp_snapshot, unit_selling_price_snapshot, discount_snapshot,
      tax_classification_snapshot, tax_components_snapshot, tax_amount_snapshot,
      quantity, line_total_amount
    )
    VALUES (
      v_order_id,
      (v_li->>'product_id')::uuid,
      NULLIF(v_li->>'variant_id', '')::uuid,
      v_supplier_row.supplier_id,
      v_li->>'name',
      NULLIF(v_li->>'variant_title', ''),
      v_li->>'brand_name',
      v_li->>'sku',
      v_supplier_row.supplier_name,
      v_supplier_row.supplier_sku,
      v_supplier_row.wholesale_cost,
      (v_li->>'unit_mrp')::numeric,
      (v_li->>'unit_price')::numeric,
      0,
      CASE WHEN COALESCE(v_tax_settings.is_tax_configured, false) THEN 'GST Configured' ELSE 'Unconfigured' END,
      jsonb_build_object('rate', (v_li->>'tax_rate')::numeric),
      (v_li->>'tax_amount')::numeric,
      (v_li->>'quantity')::integer,
      (v_li->>'line_total')::numeric
    );
  END LOOP;

  INSERT INTO public.order_status_history (order_id, previous_status, new_status, reason, changed_by)
  VALUES (
    v_order_id,
    NULL,
    v_order_status,
    CASE
      WHEN v_payment_method = 'cod' THEN 'COD order confirmed (payment pending collection on delivery)'
      ELSE 'Order created; awaiting Razorpay payment verification'
    END,
    NULL
  );

  -- Record initial payment entry for COD; Razorpay verification adds verified record on callback/webhook
  IF v_payment_method = 'cod' THEN
    INSERT INTO public.order_payment_records (
      order_id,
      payment_method_label,
      payment_status,
      reference_number,
      amount,
      currency,
      is_refund,
      reason,
      notes,
      payment_mode,
      payment_method,
      gateway_provider,
      razorpay_signature_verified,
      metadata
    )
    VALUES (
      v_order_id,
      'Cash on Delivery (COD)',
      'pending'::public.payment_status,
      'COD-' || v_order_number,
      (v_quote->>'grand_total')::numeric,
      'INR',
      false,
      'Cash on Delivery — payment to be collected upon delivery',
      'Server-validated COD order',
      'cod',
      'cod',
      'cod',
      false,
      jsonb_build_object('cod', true, 'collected', false)
    );

    IF (v_quote->>'coupon_valid')::boolean AND (v_quote->>'coupon_code') IS NOT NULL THEN
      SELECT id INTO v_coupon_id FROM public.coupons WHERE code = (v_quote->>'coupon_code') LIMIT 1;
      IF v_coupon_id IS NOT NULL THEN
        UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon_id;
      END IF;
    END IF;

    -- Clear authenticated cart immediately for confirmed COD orders
    IF v_auth_uid IS NOT NULL THEN
      DELETE FROM public.cart_items
      WHERE cart_id IN (SELECT id FROM public.carts WHERE customer_id = v_customer_id);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'order_status', v_order_status,
    'payment_status', v_payment_status,
    'payment_mode', v_payment_mode,
    'payment_method', v_payment_method,
    'subtotal', (v_quote->>'subtotal')::numeric,
    'discount_amount', (v_quote->>'discount_amount')::numeric,
    'tax_amount', (v_quote->>'tax_amount')::numeric,
    'shipping_amount', (v_quote->>'shipping_amount')::numeric,
    'grand_total', (v_quote->>'grand_total')::numeric,
    'idempotent_replay', false
  );
END;
$$;

-- 3. Secure order payment summary lookup for /payment/success and /payment/failure
CREATE OR REPLACE FUNCTION public.get_order_payment_status(
  p_order_id UUID,
  p_order_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_order RECORD;
BEGIN
  SELECT o.id, o.order_number, o.placed_at, o.order_status, o.payment_status,
         o.payment_mode, o.payment_method, o.razorpay_order_id, o.razorpay_payment_id,
         o.transaction_reference, o.grand_total_amount, o.subtotal_amount,
         o.discount_amount, o.tax_amount, o.shipping_amount,
         o.customer_name_snapshot, o.customer_email_snapshot, o.customer_phone_snapshot,
         c.auth_user_id
  INTO v_order
  FROM public.orders o
  LEFT JOIN public.customers c ON c.id = o.customer_id
  WHERE o.id = p_order_id
    AND (
      (v_uid IS NOT NULL AND c.auth_user_id = v_uid)
      OR (p_order_number IS NOT NULL AND upper(o.order_number) = upper(trim(p_order_number)))
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'placed_at', v_order.placed_at,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'payment_mode', v_order.payment_mode,
    'payment_method', v_order.payment_method,
    'razorpay_order_id', v_order.razorpay_order_id,
    'razorpay_payment_id', v_order.razorpay_payment_id,
    'transaction_reference', v_order.transaction_reference,
    'grand_total_amount', v_order.grand_total_amount,
    'subtotal_amount', v_order.subtotal_amount,
    'discount_amount', v_order.discount_amount,
    'tax_amount', v_order.tax_amount,
    'shipping_amount', v_order.shipping_amount,
    'customer_name', v_order.customer_name_snapshot,
    'customer_email', v_order.customer_email_snapshot,
    'customer_phone', v_order.customer_phone_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_order_payment_status(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_payment_status(UUID, TEXT) TO anon, authenticated;
