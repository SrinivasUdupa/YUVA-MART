-- ============================================================================
-- YUVA MART – CHECKOUT QUOTE FIX + DEMO RAZORPAY PAYMENT MIGRATION
-- Run this script in Supabase Dashboard -> SQL Editor.
-- Safe & idempotent:
--   1. Adds 'demo_success' to public.payment_status enum.
--   2. Adds idempotency_key, payment_mode, payment_method to orders &
--      payment_mode, payment_method, gateway_provider, metadata to
--      order_payment_records.
--   3. Replaces public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT)
--      using %ROWTYPE for v_coupon, v_pin, v_variant, v_tax_rate, v_tax_settings,
--      and v_ship_settings so PostgreSQL 55000 ("record is not assigned yet")
--      never occurs with or without a coupon.
--   4. Updates public.place_customer_order with idempotency protection,
--      demo payment metadata, and order_payment_records logging while
--      strictly prohibiting demo payments from being marked as 'paid'.
-- ============================================================================

-- 1. Extend payment_status enum (must run outside a transaction block)
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'demo_success';

-- 2. Additive columns & indexes
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'DEMO',
  ADD COLUMN IF NOT EXISTS payment_method TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key
  ON public.orders(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.order_payment_records
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'DEMO',
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS gateway_provider TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Fix validate_coupon_and_calculate_quote (exact 4-arg signature)
DROP FUNCTION IF EXISTS public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.validate_coupon_and_calculate_quote(
  p_items JSONB,
  p_coupon_code TEXT DEFAULT NULL,
  p_pincode TEXT DEFAULT NULL,
  p_shipping_state TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item JSONB;
  v_product RECORD;
  v_variant public.product_variants%ROWTYPE;
  v_qty INTEGER;
  v_unit_price NUMERIC(12, 2);
  v_unit_mrp NUMERIC(12, 2);
  v_subtotal NUMERIC(12, 2) := 0;
  v_mrp_total NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := 0;
  v_shipping NUMERIC(12, 2) := 0;
  v_tax_total NUMERIC(12, 2) := 0;
  v_cgst_total NUMERIC(12, 2) := 0;
  v_sgst_total NUMERIC(12, 2) := 0;
  v_igst_total NUMERIC(12, 2) := 0;
  v_tax_settings public.tax_settings%ROWTYPE;
  v_ship_settings public.shipping_settings%ROWTYPE;
  v_pin public.serviceable_pincodes%ROWTYPE;
  v_coupon public.coupons%ROWTYPE;
  v_coupon_valid BOOLEAN := false;
  v_applied_coupon_code TEXT := NULL;
  v_coupon_message TEXT := NULL;
  v_eligible_subtotal NUMERIC(12, 2) := 0;
  v_has_elig_rules BOOLEAN := false;
  v_line_items JSONB := '[]'::jsonb;
  v_tax_rate public.tax_rates%ROWTYPE;
  v_item_tax NUMERIC(12, 2);
  v_item_tax_rate NUMERIC(5, 2);
  v_is_intrastate BOOLEAN := true;
  v_avail_status TEXT;
  v_is_purchasable BOOLEAN;
  v_all_purchasable BOOLEAN := true;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty.';
  END IF;

  SELECT * INTO v_tax_settings FROM public.tax_settings WHERE singleton_key = true LIMIT 1;
  SELECT * INTO v_ship_settings FROM public.shipping_settings WHERE singleton_key = true LIMIT 1;

  IF COALESCE(v_tax_settings.is_tax_configured, false) AND v_tax_settings.business_state IS NOT NULL AND p_shipping_state IS NOT NULL THEN
    v_is_intrastate := lower(trim(v_tax_settings.business_state)) = lower(trim(p_shipping_state));
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := COALESCE((v_item->>'quantity')::integer, 0);
    IF v_qty <= 0 OR v_qty > 50 THEN
      RAISE EXCEPTION 'Invalid quantity for product.';
    END IF;

    SELECT p.*, b.name AS brand_name
    INTO v_product
    FROM public.products p
    JOIN public.brands b ON b.id = p.brand_id
    WHERE p.id = (v_item->>'product_id')::uuid
      AND p.status = 'active';

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more products are unavailable or no longer active.';
    END IF;

    v_variant := NULL;
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant
      FROM public.product_variants pv
      WHERE pv.id = (v_item->>'variant_id')::uuid
        AND pv.product_id = v_product.id
        AND pv.status = 'active';

      IF NOT FOUND OR v_variant.id IS NULL THEN
        RAISE EXCEPTION 'Selected variant for "%" is unavailable.', v_product.name;
      END IF;
    ELSIF v_product.has_variants THEN
      RAISE EXCEPTION 'Please select a variant for "%".', v_product.name;
    END IF;

    -- Determine active price (promo_price if within schedule, else selling_price)
    IF v_variant.id IS NOT NULL THEN
      IF v_variant.promo_price IS NOT NULL
         AND (v_variant.promo_start_at IS NULL OR v_variant.promo_start_at <= now())
         AND (v_variant.promo_end_at IS NULL OR v_variant.promo_end_at >= now()) THEN
        v_unit_price := v_variant.promo_price;
      ELSE
        v_unit_price := v_variant.selling_price;
      END IF;
      v_unit_mrp := COALESCE(v_variant.mrp, v_unit_price);
    ELSE
      IF v_product.promo_price IS NOT NULL
         AND (v_product.promo_start_at IS NULL OR v_product.promo_start_at <= now())
         AND (v_product.promo_end_at IS NULL OR v_product.promo_end_at >= now()) THEN
        v_unit_price := v_product.promo_price;
      ELSE
        v_unit_price := COALESCE(v_product.selling_price, 0);
      END IF;
      v_unit_mrp := COALESCE(v_product.mrp, v_unit_price);
    END IF;

    -- Check supplier availability status safely
    SELECT COALESCE(
      CASE
        WHEN bool_or(sp.availability_status = 'in_stock') THEN 'in_stock'
        WHEN bool_or(sp.availability_status = 'low_stock') THEN 'low_stock'
        WHEN bool_or(sp.availability_status = 'out_of_stock') THEN 'out_of_stock'
        WHEN bool_or(sp.availability_status = 'discontinued') THEN 'discontinued'
        ELSE 'unverified'
      END,
      'unverified'
    )
    INTO v_avail_status
    FROM public.supplier_products sp
    JOIN public.suppliers s ON s.id = sp.supplier_id AND s.status = 'active'
    WHERE sp.is_active = true
      AND sp.product_id = v_product.id
      AND (sp.variant_id IS NULL OR (v_variant.id IS NOT NULL AND sp.variant_id = v_variant.id));

    v_is_purchasable := v_avail_status IN ('in_stock', 'low_stock');
    IF NOT v_is_purchasable THEN
      v_all_purchasable := false;
    END IF;

    -- Optional configured GST calculation (ONLY if tax_settings.is_tax_configured AND product has active tax_category + active rate)
    v_item_tax := 0;
    v_item_tax_rate := 0;
    v_tax_rate := NULL;
    IF COALESCE(v_tax_settings.is_tax_configured, false) AND COALESCE(v_tax_settings.tax_professional_verified, false) AND v_product.tax_category_id IS NOT NULL THEN
      SELECT tr.* INTO v_tax_rate
      FROM public.tax_rates tr
      JOIN public.tax_categories tc ON tc.id = tr.tax_category_id AND tc.is_active = true
      WHERE tr.tax_category_id = v_product.tax_category_id
        AND tr.is_active = true
        AND tr.effective_from <= CURRENT_DATE
        AND (tr.effective_to IS NULL OR tr.effective_to >= CURRENT_DATE)
      ORDER BY tr.effective_from DESC
      LIMIT 1;

      IF v_tax_rate.id IS NOT NULL THEN
        IF v_is_intrastate THEN
          v_item_tax_rate := v_tax_rate.cgst_rate + v_tax_rate.sgst_rate;
          v_cgst_total := v_cgst_total + ROUND((v_unit_price * v_qty) * (v_tax_rate.cgst_rate / 100.0), 2);
          v_sgst_total := v_sgst_total + ROUND((v_unit_price * v_qty) * (v_tax_rate.sgst_rate / 100.0), 2);
        ELSE
          v_item_tax_rate := v_tax_rate.igst_rate;
          v_igst_total := v_igst_total + ROUND((v_unit_price * v_qty) * (v_tax_rate.igst_rate / 100.0), 2);
        END IF;
        v_item_tax := ROUND((v_unit_price * v_qty) * (v_item_tax_rate / 100.0), 2);
        v_tax_total := v_tax_total + v_item_tax;
      END IF;
    END IF;

    v_subtotal := v_subtotal + (v_unit_price * v_qty);
    v_mrp_total := v_mrp_total + (v_unit_mrp * v_qty);

    v_line_items := v_line_items || jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'category_id', v_product.category_id,
      'brand_id', v_product.brand_id,
      'name', v_product.name,
      'variant_title', v_variant.title,
      'brand_name', v_product.brand_name,
      'sku', COALESCE(v_variant.sku, v_product.sku),
      'unit_mrp', v_unit_mrp,
      'unit_price', v_unit_price,
      'quantity', v_qty,
      'line_total', (v_unit_price * v_qty),
      'tax_amount', v_item_tax,
      'tax_rate', v_item_tax_rate,
      'availability_status', v_avail_status,
      'is_purchasable', v_is_purchasable
    );
  END LOOP;

  -- Coupon validation (never accesses unassigned v_coupon)
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' THEN
    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE upper(code) = upper(trim(p_coupon_code))
      AND status = 'active'
    LIMIT 1;

    IF NOT FOUND THEN
      v_coupon_message := 'Invalid or inactive coupon code.';
    ELSIF v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > now() THEN
      v_coupon_message := 'This coupon is not active yet.';
    ELSIF v_coupon.ends_at IS NOT NULL AND v_coupon.ends_at < now() THEN
      v_coupon_message := 'This coupon has expired.';
    ELSIF v_coupon.usage_limit IS NOT NULL AND v_coupon.used_count >= v_coupon.usage_limit THEN
      v_coupon_message := 'This coupon has reached its usage limit.';
    ELSIF v_coupon.min_order_amount IS NOT NULL AND v_subtotal < v_coupon.min_order_amount THEN
      v_coupon_message := format('Minimum order amount of INR %s required.', v_coupon.min_order_amount);
    ELSE
      SELECT EXISTS(SELECT 1 FROM public.coupon_eligibilities WHERE coupon_id = v_coupon.id)
      INTO v_has_elig_rules;

      IF NOT v_has_elig_rules THEN
        v_eligible_subtotal := v_subtotal;
      ELSE
        SELECT COALESCE(SUM((li->>'line_total')::numeric), 0)
        INTO v_eligible_subtotal
        FROM jsonb_array_elements(v_line_items) li
        WHERE EXISTS (
          SELECT 1 FROM public.coupon_eligibilities ce
          WHERE ce.coupon_id = v_coupon.id
            AND (
              ce.product_id = (li->>'product_id')::uuid
              OR ce.category_id = (li->>'category_id')::uuid
              OR ce.brand_id = (li->>'brand_id')::uuid
            )
        );
      END IF;

      IF v_eligible_subtotal <= 0 THEN
        v_coupon_message := 'Coupon does not apply to the items in your cart.';
      ELSE
        IF v_coupon.discount_type = 'percentage' THEN
          v_discount := ROUND(v_eligible_subtotal * (v_coupon.discount_value / 100.0), 2);
        ELSE
          v_discount := LEAST(v_coupon.discount_value, v_eligible_subtotal);
        END IF;
        IF v_coupon.max_discount_amount IS NOT NULL THEN
          v_discount := LEAST(v_discount, v_coupon.max_discount_amount);
        END IF;
        v_coupon_valid := true;
        v_applied_coupon_code := v_coupon.code;
        v_coupon_message := format('Coupon %s applied.', v_coupon.code);
      END IF;
    END IF;
  END IF;

  -- Shipping calculation ONLY if shipping_settings.is_configured = true
  IF COALESCE(v_ship_settings.is_configured, false) THEN
    IF p_pincode IS NOT NULL AND p_pincode ~ '^[0-9]{6}$' THEN
      SELECT * INTO v_pin FROM public.serviceable_pincodes WHERE pincode = p_pincode LIMIT 1;
    END IF;

    IF v_ship_settings.free_shipping_threshold_inr IS NOT NULL
       AND (v_subtotal - v_discount) >= v_ship_settings.free_shipping_threshold_inr THEN
      v_shipping := 0;
    ELSE
      v_shipping := COALESCE(v_pin.delivery_charge_override, v_ship_settings.flat_rate_inr, 0);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'currency', 'INR',
    'items', v_line_items,
    'mrp_total', v_mrp_total,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'shipping_amount', v_shipping,
    'tax_amount', v_tax_total,
    'cgst_amount', v_cgst_total,
    'sgst_amount', v_sgst_total,
    'igst_amount', v_igst_total,
    'grand_total', GREATEST(0, v_subtotal - v_discount + v_shipping + v_tax_total),
    'coupon_code', v_applied_coupon_code,
    'coupon_valid', v_coupon_valid,
    'coupon_message', v_coupon_message,
    'all_purchasable', v_all_purchasable,
    'is_tax_configured', COALESCE(v_tax_settings.is_tax_configured, false),
    'is_shipping_configured', COALESCE(v_ship_settings.is_configured, false)
  );
END;
$$;

-- 4. Replace place_customer_order (drop old 7-arg signature to avoid ambiguity)
DROP FUNCTION IF EXISTS public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_items JSONB,
  p_shipping_address JSONB,
  p_customer_name TEXT,
  p_customer_email TEXT,
  p_customer_phone TEXT,
  p_coupon_code TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_payment_mode TEXT DEFAULT 'DEMO',
  p_payment_method TEXT DEFAULT NULL,
  p_demo_status TEXT DEFAULT 'demo_success',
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
  v_payment_mode TEXT := upper(COALESCE(NULLIF(trim(COALESCE(p_payment_mode, '')), ''), 'DEMO'));
  v_payment_method TEXT := NULLIF(trim(COALESCE(p_payment_method, '')), '');
  v_payment_status public.payment_status := 'demo_success';
  v_order_status public.order_status := 'pending_review';
  v_txn_ref TEXT;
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
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id, order_number, order_status, payment_status, payment_mode, payment_method,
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

  IF v_payment_mode NOT IN ('DEMO', 'RAZORPAY_TEST', 'RAZORPAY_LIVE') THEN
    v_payment_mode := 'DEMO';
  END IF;

  -- Security rule: DEMO mode can NEVER mark an order as genuinely 'paid'.
  IF v_payment_mode = 'DEMO' THEN
    IF lower(COALESCE(p_demo_status, '')) = 'failed' THEN
      v_payment_status := 'failed'::public.payment_status;
      v_order_status := 'cancelled'::public.order_status;
    ELSIF lower(COALESCE(p_demo_status, '')) = 'pending' THEN
      v_payment_status := 'pending'::public.payment_status;
    ELSE
      v_payment_status := 'demo_success'::public.payment_status;
    END IF;
  ELSE
    -- Future Razorpay test/live mode requires server webhook/signature verification before 'paid'.
    v_payment_status := 'pending'::public.payment_status;
  END IF;

  v_txn_ref := COALESCE(
    NULLIF(trim(COALESCE(p_demo_txn_ref, '')), ''),
    'DEMO-RZP-' || to_char(now(), 'YYYYMMDDHH24MISS') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
  );

  v_pincode := p_shipping_address->>'pincode';
  v_state := p_shipping_address->>'state';

  v_quote := public.validate_coupon_and_calculate_quote(p_items, p_coupon_code, v_pincode, v_state);

  -- Require explicit coupon error abort if user supplied a coupon code that is invalid
  IF p_coupon_code IS NOT NULL AND trim(p_coupon_code) <> '' AND NOT (v_quote->>'coupon_valid')::boolean THEN
    RAISE EXCEPTION '%', COALESCE(v_quote->>'coupon_message', 'Invalid coupon code.');
  END IF;

  -- Check every item is purchasable (in_stock or low_stock)
  SELECT string_agg(li->>'name', ', ')
  INTO v_unpurchasable
  FROM jsonb_array_elements(v_quote->'items') li
  WHERE NOT COALESCE((li->>'is_purchasable')::boolean, false);

  IF v_unpurchasable IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot place order: the following item(s) are currently unavailable or awaiting supplier availability verification: %', v_unpurchasable;
  END IF;

  -- Resolve or create customer record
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
    CASE WHEN p_notes IS NOT NULL AND trim(p_notes) <> '' THEN 'Customer note: ' || trim(p_notes) ELSE 'Placed via Demo Razorpay storefront checkout (no real money transferred)' END
  )
  RETURNING id INTO v_order_id;

  SELECT * INTO v_tax_settings FROM public.tax_settings WHERE singleton_key = true LIMIT 1;

  -- Insert immutable order_items snapshots (including internal supplier cost snapshot)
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

  -- Record initial order status history
  INSERT INTO public.order_status_history (order_id, previous_status, new_status, reason, changed_by)
  VALUES (
    v_order_id,
    NULL,
    v_order_status,
    CASE
      WHEN v_payment_status = 'demo_success' THEN 'Order placed via Demo Razorpay checkout (no real money transferred)'
      WHEN v_payment_status = 'failed' THEN 'Demo payment attempt failed'
      ELSE 'Order placed via customer storefront checkout'
    END,
    NULL
  );

  -- Record payment entry in order_payment_records (zero card/CVV data stored)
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
    metadata
  )
  VALUES (
    v_order_id,
    CASE
      WHEN v_payment_mode = 'DEMO' THEN 'DEMO - ' || COALESCE(v_payment_method, 'Demo Checkout')
      ELSE COALESCE(v_payment_method, v_payment_mode)
    END,
    v_payment_status,
    v_txn_ref,
    (v_quote->>'grand_total')::numeric,
    'INR',
    false,
    CASE
      WHEN v_payment_mode = 'DEMO' THEN 'Simulated Demo Razorpay transaction (no real money transferred)'
      ELSE 'Checkout payment initiation'
    END,
    'Server-validated order total',
    v_payment_mode,
    v_payment_method,
    CASE WHEN v_payment_mode = 'DEMO' THEN 'demo_razorpay' ELSE 'razorpay' END,
    jsonb_build_object(
      'demo_mode', v_payment_mode = 'DEMO',
      'real_money_transferred', false
    )
  );

  -- Increment coupon used_count if applied and payment not failed
  IF v_payment_status <> 'failed'::public.payment_status
     AND (v_quote->>'coupon_valid')::boolean
     AND (v_quote->>'coupon_code') IS NOT NULL THEN
    SELECT id INTO v_coupon_id FROM public.coupons WHERE code = (v_quote->>'coupon_code') LIMIT 1;
    IF v_coupon_id IS NOT NULL THEN
      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon_id;
    END IF;
  END IF;

  -- Clear authenticated customer cart only when payment was not failed
  IF v_auth_uid IS NOT NULL AND v_payment_status <> 'failed'::public.payment_status THEN
    DELETE FROM public.cart_items
    WHERE cart_id IN (SELECT id FROM public.carts WHERE customer_id = v_customer_id);
  END IF;

  RETURN jsonb_build_object(
    'id', v_order_id,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'order_status', v_order_status,
    'payment_status', v_payment_status,
    'payment_mode', v_payment_mode,
    'payment_method', v_payment_method,
    'transaction_ref', v_txn_ref,
    'subtotal', (v_quote->>'subtotal')::numeric,
    'discount_amount', (v_quote->>'discount_amount')::numeric,
    'tax_amount', (v_quote->>'tax_amount')::numeric,
    'shipping_amount', (v_quote->>'shipping_amount')::numeric,
    'grand_total', (v_quote->>'grand_total')::numeric,
    'idempotent_replay', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
