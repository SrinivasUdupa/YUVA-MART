-- ============================================================================
-- YUVA MART – PHASE 3 / STEP 8 AUDITED MIGRATION
-- Target path: supabase/migrations/phase3_complete_migration.sql
--
-- PREREQUISITE (already executed separately; keep outside transaction):
--   ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'paid_test';
--
-- Verified against:
--   - database_setup.sql (42 tables, enums, is_active_admin(), order_items)
--   - phase2_customer_migration.sql (7 tables, current_customer_id(), RPCs)
-- ============================================================================

-- 1. Orders & Payment Records additive columns & indexes
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'test',
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT,
  ADD COLUMN IF NOT EXISTS transaction_reference TEXT,
  ADD COLUMN IF NOT EXISTS cod_charge_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cod_charge_amount >= 0);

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

-- 2. Store, COD, Razorpay Mode, Shipping PINs, Tax & Invoice additive columns
ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS cod_min_order_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cod_min_order_inr >= 0),
  ADD COLUMN IF NOT EXISTS cod_max_order_inr NUMERIC(12, 2) CHECK (cod_max_order_inr IS NULL OR cod_max_order_inr >= 0),
  ADD COLUMN IF NOT EXISTS cod_charge_inr NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cod_charge_inr >= 0),
  ADD COLUMN IF NOT EXISTS razorpay_mode TEXT NOT NULL DEFAULT 'test' CHECK (razorpay_mode IN ('test', 'live'));

ALTER TABLE public.serviceable_pincodes
  ADD COLUMN IF NOT EXISTS cod_allowed BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.tax_settings
  ADD COLUMN IF NOT EXISTS tax_pricing_mode TEXT NOT NULL DEFAULT 'exclusive' CHECK (tax_pricing_mode IN ('exclusive', 'inclusive')),
  ADD COLUMN IF NOT EXISTS shipping_tax_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shipping_tax_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (shipping_tax_rate >= 0 AND shipping_tax_rate <= 100);

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS tax_category_id UUID REFERENCES public.tax_categories(id) ON DELETE SET NULL;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS shipping_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  ADD COLUMN IF NOT EXISTS cod_charge_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cod_charge_amount >= 0);

-- 3. Customer read-only RLS for their own invoices & invoice_items
DO $$ BEGIN
  CREATE POLICY customer_select_own_invoices ON public.invoices
    FOR SELECT TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = invoices.order_id
          AND o.customer_id = public.current_customer_id()
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE POLICY customer_select_own_invoice_items ON public.invoice_items
    FOR SELECT TO authenticated
    USING (
      EXISTS (
        SELECT 1 FROM public.invoices inv
        JOIN public.orders o ON o.id = inv.order_id
        WHERE inv.id = invoice_items.invoice_id
          AND o.customer_id = public.current_customer_id()
      )
    );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Update get_public_store_config() to expose COD policy safely (never secrets)
CREATE OR REPLACE FUNCTION public.get_public_store_config()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_store public.store_settings%ROWTYPE;
BEGIN
  SELECT * INTO v_store FROM public.store_settings WHERE singleton_key = true LIMIT 1;
  RETURN jsonb_build_object(
    'store_name', COALESCE(v_store.store_name, 'Yuva Mart'),
    'tagline', COALESCE(v_store.tagline, 'Shop Smart. Live Better.'),
    'currency_code', COALESCE(v_store.currency_code, 'INR'),
    'currency_symbol', COALESCE(v_store.currency_symbol, '₹'),
    'support_email', v_store.support_email,
    'support_phone', v_store.support_phone,
    'business_address', v_store.business_address,
    'cod_enabled', COALESCE(v_store.cod_enabled, false),
    'cod_min_order_inr', COALESCE(v_store.cod_min_order_inr, 0),
    'cod_max_order_inr', v_store.cod_max_order_inr,
    'cod_charge_inr', COALESCE(v_store.cod_charge_inr, 0),
    'razorpay_mode', COALESCE(v_store.razorpay_mode, 'test')
  );
END;
$$;

-- 5. Update validate_coupon_and_calculate_quote (5-arg backwards compatible with 4-arg callers)
DROP FUNCTION IF EXISTS public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.validate_coupon_and_calculate_quote(
  p_items JSONB,
  p_coupon_code TEXT DEFAULT NULL,
  p_pincode TEXT DEFAULT NULL,
  p_shipping_state TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT NULL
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
  v_line_gross NUMERIC(12, 2);
  v_subtotal NUMERIC(12, 2) := 0;
  v_mrp_total NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := 0;
  v_shipping NUMERIC(12, 2) := 0;
  v_cod_charge NUMERIC(12, 2) := 0;
  v_cod_eligible BOOLEAN := false;
  v_cod_reason TEXT := NULL;
  v_tax_total NUMERIC(12, 2) := 0;
  v_cgst_total NUMERIC(12, 2) := 0;
  v_sgst_total NUMERIC(12, 2) := 0;
  v_igst_total NUMERIC(12, 2) := 0;
  v_taxable_total NUMERIC(12, 2) := 0;
  v_tax_settings public.tax_settings%ROWTYPE;
  v_ship_settings public.shipping_settings%ROWTYPE;
  v_store_settings public.store_settings%ROWTYPE;
  v_pin public.serviceable_pincodes%ROWTYPE;
  v_pin_found BOOLEAN := false;
  v_coupon public.coupons%ROWTYPE;
  v_coupon_valid BOOLEAN := false;
  v_applied_coupon_code TEXT := NULL;
  v_coupon_message TEXT := NULL;
  v_eligible_subtotal NUMERIC(12, 2) := 0;
  v_has_elig_rules BOOLEAN := false;
  v_line_items JSONB := '[]'::jsonb;
  v_effective_tax_cat_id UUID;
  v_discount_ratio NUMERIC(12, 6) := 1;
  v_is_intrastate BOOLEAN := true;
  v_is_inclusive BOOLEAN := false;
  v_avail_status TEXT;
  v_is_purchasable BOOLEAN;
  v_all_purchasable BOOLEAN := true;
  v_shipping_tax NUMERIC(12, 2) := 0;
  v_grand_total NUMERIC(12, 2) := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty.';
  END IF;

  SELECT * INTO v_tax_settings FROM public.tax_settings WHERE singleton_key = true LIMIT 1;
  SELECT * INTO v_ship_settings FROM public.shipping_settings WHERE singleton_key = true LIMIT 1;
  SELECT * INTO v_store_settings FROM public.store_settings WHERE singleton_key = true LIMIT 1;

  v_is_inclusive := COALESCE(v_tax_settings.tax_pricing_mode, 'exclusive') = 'inclusive';

  IF COALESCE(v_tax_settings.is_tax_configured, false)
     AND v_tax_settings.business_state IS NOT NULL
     AND p_shipping_state IS NOT NULL THEN
    v_is_intrastate := lower(trim(v_tax_settings.business_state)) = lower(trim(p_shipping_state));
  END IF;

  -- First pass: validate items, prices, availability, and build raw line items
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

    v_line_gross := ROUND(v_unit_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_gross;
    v_mrp_total := v_mrp_total + ROUND(v_unit_mrp * v_qty, 2);
    v_effective_tax_cat_id := COALESCE(v_variant.tax_category_id, v_product.tax_category_id);

    v_line_items := v_line_items || jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'category_id', v_product.category_id,
      'brand_id', v_product.brand_id,
      'tax_category_id', v_effective_tax_cat_id,
      'name', v_product.name,
      'variant_title', v_variant.title,
      'brand_name', v_product.brand_name,
      'sku', COALESCE(v_variant.sku, v_product.sku),
      'unit_mrp', v_unit_mrp,
      'unit_price', v_unit_price,
      'quantity', v_qty,
      'line_total', v_line_gross,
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

  -- Second pass: compute GST on post-discount line totals (inclusive & exclusive) + capture HSN
  IF v_subtotal > 0 THEN
    v_discount_ratio := GREATEST(0, (v_subtotal - v_discount) / v_subtotal);
  END IF;

  v_line_items := (
    SELECT COALESCE(jsonb_agg(enriched_li), '[]'::jsonb)
    FROM (
      SELECT
        li || jsonb_build_object(
          'hsn_sac_code', calc.hsn_code,
          'taxable_value', COALESCE(calc.taxable_val, ROUND((li->>'line_total')::numeric * v_discount_ratio, 2)),
          'tax_rate', COALESCE(calc.eff_rate, 0),
          'cgst_rate', COALESCE(calc.cgst_r, 0),
          'sgst_rate', COALESCE(calc.sgst_r, 0),
          'igst_rate', COALESCE(calc.igst_r, 0),
          'cgst_amount', COALESCE(calc.cgst_amt, 0),
          'sgst_amount', COALESCE(calc.sgst_amt, 0),
          'igst_amount', COALESCE(calc.igst_amt, 0),
          'tax_amount', COALESCE(calc.total_tax, 0)
        ) AS enriched_li
      FROM jsonb_array_elements(v_line_items) li
      LEFT JOIN LATERAL (
        SELECT
          tc.hsn_sac_code AS hsn_code,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND NULLIF(li->>'tax_category_id', '') IS NOT NULL
            THEN
              CASE WHEN v_is_intrastate THEN tr.cgst_rate + tr.sgst_rate ELSE tr.igst_rate END
            ELSE 0
          END AS eff_rate,
          CASE WHEN v_is_intrastate AND COALESCE(v_tax_settings.is_tax_configured, false) AND COALESCE(v_tax_settings.tax_professional_verified, false) AND tr.id IS NOT NULL THEN tr.cgst_rate ELSE 0 END AS cgst_r,
          CASE WHEN v_is_intrastate AND COALESCE(v_tax_settings.is_tax_configured, false) AND COALESCE(v_tax_settings.tax_professional_verified, false) AND tr.id IS NOT NULL THEN tr.sgst_rate ELSE 0 END AS sgst_r,
          CASE WHEN NOT v_is_intrastate AND COALESCE(v_tax_settings.is_tax_configured, false) AND COALESCE(v_tax_settings.tax_professional_verified, false) AND tr.id IS NOT NULL THEN tr.igst_rate ELSE 0 END AS igst_r,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND tr.id IS NOT NULL
                 AND v_is_inclusive
            THEN ROUND(
              ((li->>'line_total')::numeric * v_discount_ratio)
              / (1.0 + ((CASE WHEN v_is_intrastate THEN tr.cgst_rate + tr.sgst_rate ELSE tr.igst_rate END) / 100.0)),
              2
            )
            ELSE ROUND((li->>'line_total')::numeric * v_discount_ratio, 2)
          END AS taxable_val,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND tr.id IS NOT NULL
                 AND v_is_intrastate
            THEN ROUND(
              (CASE WHEN v_is_inclusive
                THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + ((tr.cgst_rate + tr.sgst_rate) / 100.0))
                ELSE ((li->>'line_total')::numeric * v_discount_ratio)
              END) * (tr.cgst_rate / 100.0),
              2
            )
            ELSE 0
          END AS cgst_amt,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND tr.id IS NOT NULL
                 AND v_is_intrastate
            THEN ROUND(
              (CASE WHEN v_is_inclusive
                THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + ((tr.cgst_rate + tr.sgst_rate) / 100.0))
                ELSE ((li->>'line_total')::numeric * v_discount_ratio)
              END) * (tr.sgst_rate / 100.0),
              2
            )
            ELSE 0
          END AS sgst_amt,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND tr.id IS NOT NULL
                 AND NOT v_is_intrastate
            THEN ROUND(
              (CASE WHEN v_is_inclusive
                THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + (tr.igst_rate / 100.0))
                ELSE ((li->>'line_total')::numeric * v_discount_ratio)
              END) * (tr.igst_rate / 100.0),
              2
            )
            ELSE 0
          END AS igst_amt,
          CASE
            WHEN COALESCE(v_tax_settings.is_tax_configured, false)
                 AND COALESCE(v_tax_settings.tax_professional_verified, false)
                 AND tr.id IS NOT NULL
            THEN
              CASE WHEN v_is_intrastate THEN
                ROUND((CASE WHEN v_is_inclusive THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + ((tr.cgst_rate + tr.sgst_rate) / 100.0)) ELSE ((li->>'line_total')::numeric * v_discount_ratio) END) * (tr.cgst_rate / 100.0), 2)
                + ROUND((CASE WHEN v_is_inclusive THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + ((tr.cgst_rate + tr.sgst_rate) / 100.0)) ELSE ((li->>'line_total')::numeric * v_discount_ratio) END) * (tr.sgst_rate / 100.0), 2)
              ELSE
                ROUND((CASE WHEN v_is_inclusive THEN ((li->>'line_total')::numeric * v_discount_ratio) / (1.0 + (tr.igst_rate / 100.0)) ELSE ((li->>'line_total')::numeric * v_discount_ratio) END) * (tr.igst_rate / 100.0), 2)
              END
            ELSE 0
          END AS total_tax
        FROM public.tax_rates tr
        JOIN public.tax_categories tc ON tc.id = tr.tax_category_id AND tc.is_active = true
        WHERE tr.tax_category_id = NULLIF(li->>'tax_category_id', '')::uuid
          AND tr.is_active = true
          AND tr.effective_from <= CURRENT_DATE
          AND (tr.effective_to IS NULL OR tr.effective_to >= CURRENT_DATE)
        ORDER BY tr.effective_from DESC
        LIMIT 1
      ) calc ON true
    ) sub
  );

  SELECT
    COALESCE(SUM((li->>'taxable_value')::numeric), 0),
    COALESCE(SUM((li->>'cgst_amount')::numeric), 0),
    COALESCE(SUM((li->>'sgst_amount')::numeric), 0),
    COALESCE(SUM((li->>'igst_amount')::numeric), 0),
    COALESCE(SUM((li->>'tax_amount')::numeric), 0)
  INTO v_taxable_total, v_cgst_total, v_sgst_total, v_igst_total, v_tax_total
  FROM jsonb_array_elements(v_line_items) li;

  -- Shipping & PIN code lookup
  IF p_pincode IS NOT NULL AND p_pincode ~ '^[0-9]{6}$' THEN
    SELECT * INTO v_pin FROM public.serviceable_pincodes WHERE pincode = p_pincode LIMIT 1;
    v_pin_found := FOUND;
  END IF;

  IF COALESCE(v_ship_settings.is_configured, false) THEN
    IF v_ship_settings.free_shipping_threshold_inr IS NOT NULL
       AND (v_subtotal - v_discount) >= v_ship_settings.free_shipping_threshold_inr THEN
      v_shipping := 0;
    ELSE
      v_shipping := COALESCE(v_pin.delivery_charge_override, v_ship_settings.flat_rate_inr, 0);
    END IF;
  END IF;

  -- Optional Shipping GST
  IF COALESCE(v_tax_settings.is_tax_configured, false)
     AND COALESCE(v_tax_settings.tax_professional_verified, false)
     AND COALESCE(v_tax_settings.shipping_tax_enabled, false)
     AND COALESCE(v_tax_settings.shipping_tax_rate, 0) > 0
     AND v_shipping > 0 THEN
    v_shipping_tax := ROUND(v_shipping * (v_tax_settings.shipping_tax_rate / 100.0), 2);
    IF v_is_intrastate THEN
      v_cgst_total := v_cgst_total + ROUND(v_shipping_tax / 2.0, 2);
      v_sgst_total := v_sgst_total + (v_shipping_tax - ROUND(v_shipping_tax / 2.0, 2));
    ELSE
      v_igst_total := v_igst_total + v_shipping_tax;
    END IF;
    v_tax_total := v_tax_total + v_shipping_tax;
  END IF;

  -- COD Eligibility & Charge
  IF COALESCE(v_store_settings.cod_enabled, false) THEN
    v_cod_eligible := true;
    IF v_pin_found AND NOT COALESCE(v_pin.cod_allowed, true) THEN
      v_cod_eligible := false;
      v_cod_reason := 'Cash on Delivery is not available for this PIN code.';
    ELSIF (v_subtotal - v_discount) < COALESCE(v_store_settings.cod_min_order_inr, 0) THEN
      v_cod_eligible := false;
      v_cod_reason := format('Minimum order of ₹%s required for Cash on Delivery.', v_store_settings.cod_min_order_inr);
    ELSIF v_store_settings.cod_max_order_inr IS NOT NULL AND (v_subtotal - v_discount) > v_store_settings.cod_max_order_inr THEN
      v_cod_eligible := false;
      v_cod_reason := format('Cash on Delivery is available up to ₹%s.', v_store_settings.cod_max_order_inr);
    END IF;
  ELSE
    v_cod_eligible := false;
    v_cod_reason := 'Cash on Delivery is currently disabled.';
  END IF;

  IF lower(COALESCE(p_payment_method, '')) = 'cod' AND v_cod_eligible THEN
    v_cod_charge := COALESCE(v_store_settings.cod_charge_inr, 0);
  END IF;

  IF v_is_inclusive THEN
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount) + v_shipping + v_shipping_tax + v_cod_charge, 2));
  ELSE
    v_grand_total := GREATEST(0, ROUND((v_subtotal - v_discount) + v_shipping + v_tax_total + v_cod_charge, 2));
  END IF;

  RETURN jsonb_build_object(
    'currency', 'INR',
    'items', v_line_items,
    'mrp_total', v_mrp_total,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'taxable_amount', v_taxable_total,
    'shipping_amount', v_shipping,
    'shipping_tax_amount', v_shipping_tax,
    'cod_charge_amount', v_cod_charge,
    'cod_eligible', v_cod_eligible,
    'cod_reason', v_cod_reason,
    'tax_amount', v_tax_total,
    'cgst_amount', v_cgst_total,
    'sgst_amount', v_sgst_total,
    'igst_amount', v_igst_total,
    'tax_pricing_mode', COALESCE(v_tax_settings.tax_pricing_mode, 'exclusive'),
    'is_intrastate', v_is_intrastate,
    'grand_total', v_grand_total,
    'coupon_code', v_applied_coupon_code,
    'coupon_valid', v_coupon_valid,
    'coupon_message', v_coupon_message,
    'all_purchasable', v_all_purchasable,
    'is_tax_configured', COALESCE(v_tax_settings.is_tax_configured, false),
    'is_shipping_configured', COALESCE(v_ship_settings.is_configured, false)
  );
END;
$$;

-- 6. Update place_customer_order to enforce COD rules & store HSN + GST snapshots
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
  IF v_idempotency_key IS NOT NULL THEN
    SELECT id, order_number, order_status, payment_status, payment_mode, payment_method,
           razorpay_order_id, razorpay_payment_id, transaction_reference,
           subtotal_amount, discount_amount, tax_amount, shipping_amount, cod_charge_amount, grand_total_amount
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
        'cod_charge_amount', v_existing_order.cod_charge_amount,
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

  IF v_payment_method = 'cod' THEN
    v_payment_mode := 'cod';
    v_payment_status := 'pending'::public.payment_status;
    v_order_status := 'confirmed'::public.order_status;
  ELSE
    v_payment_method := 'razorpay';
    IF v_payment_mode NOT IN ('test', 'live') THEN
      v_payment_mode := 'test';
    END IF;
    v_payment_status := 'pending'::public.payment_status;
    v_order_status := 'pending_review'::public.order_status;
  END IF;

  v_pincode := p_shipping_address->>'pincode';
  v_state := p_shipping_address->>'state';

  v_quote := public.validate_coupon_and_calculate_quote(p_items, p_coupon_code, v_pincode, v_state, v_payment_method);

  IF v_payment_method = 'cod' AND NOT COALESCE((v_quote->>'cod_eligible')::boolean, false) THEN
    RAISE EXCEPTION '%', COALESCE(v_quote->>'cod_reason', 'Cash on Delivery is not available for this order.');
  END IF;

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
    currency, subtotal_amount, discount_amount, shipping_amount, tax_amount, cod_charge_amount, grand_total_amount,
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
    COALESCE((v_quote->>'cod_charge_amount')::numeric, 0),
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
      jsonb_build_object(
        'hsn_sac_code', NULLIF(v_li->>'hsn_sac_code', ''),
        'rate', (v_li->>'tax_rate')::numeric,
        'cgst_rate', (v_li->>'cgst_rate')::numeric,
        'sgst_rate', (v_li->>'sgst_rate')::numeric,
        'igst_rate', (v_li->>'igst_rate')::numeric,
        'cgst_amount', (v_li->>'cgst_amount')::numeric,
        'sgst_amount', (v_li->>'sgst_amount')::numeric,
        'igst_amount', (v_li->>'igst_amount')::numeric,
        'taxable_value', (v_li->>'taxable_value')::numeric
      ),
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
    'cod_charge_amount', COALESCE((v_quote->>'cod_charge_amount')::numeric, 0),
    'grand_total', (v_quote->>'grand_total')::numeric,
    'idempotent_replay', false
  );
END;
$$;

-- 7. Secure order payment status lookup (strict ownership & zero unauthenticated PII exposure)
DROP FUNCTION IF EXISTS public.get_order_payment_status(UUID, TEXT);
DROP FUNCTION IF EXISTS public.get_order_payment_status(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.get_order_payment_status(
  p_order_id UUID,
  p_order_number TEXT DEFAULT NULL,
  p_contact TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := public.is_active_admin();
  v_order RECORD;
  v_contact_verified BOOLEAN := false;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT o.id, o.order_number, o.placed_at, o.order_status, o.payment_status,
         o.payment_mode, o.payment_method, o.razorpay_order_id, o.razorpay_payment_id,
         o.transaction_reference, o.grand_total_amount, o.subtotal_amount,
         o.discount_amount, o.tax_amount, o.shipping_amount, o.cod_charge_amount,
         o.customer_name_snapshot, o.customer_email_snapshot, o.customer_phone_snapshot,
         c.auth_user_id
  INTO v_order
  FROM public.orders o
  LEFT JOIN public.customers c ON c.id = o.customer_id
  WHERE o.id = p_order_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Authenticated access: allow only active admins or the owning customer
  IF v_uid IS NOT NULL THEN
    IF NOT v_is_admin AND v_order.auth_user_id IS DISTINCT FROM v_uid THEN
      RETURN NULL;
    END IF;
    v_contact_verified := true;
  ELSE
    -- Unauthenticated / guest access:
    -- 1. Never allow access to an authenticated customer's order without login.
    -- 2. Require BOTH exact UUID p_order_id AND matching p_order_number.
    IF v_order.auth_user_id IS NOT NULL
       OR p_order_number IS NULL
       OR upper(v_order.order_number) <> upper(trim(p_order_number)) THEN
      RETURN NULL;
    END IF;

    -- 3. Only include guest PII if p_contact also matches email or phone.
    IF p_contact IS NOT NULL AND trim(p_contact) <> '' THEN
      v_contact_verified :=
        lower(COALESCE(v_order.customer_email_snapshot, '')) = lower(trim(p_contact))
        OR regexp_replace(COALESCE(v_order.customer_phone_snapshot, ''), '[^0-9]', '', 'g')
           = regexp_replace(trim(p_contact), '[^0-9]', '', 'g');
    END IF;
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
    'cod_charge_amount', v_order.cod_charge_amount,
    'customer_name', CASE WHEN v_contact_verified THEN v_order.customer_name_snapshot ELSE NULL END,
    'customer_email', CASE WHEN v_contact_verified THEN v_order.customer_email_snapshot ELSE NULL END,
    'customer_phone', CASE WHEN v_contact_verified THEN v_order.customer_phone_snapshot ELSE NULL END
  );
END;
$$;

-- 8. Immutable Invoice Generation RPC (strict owner/admin/service_role authorization)
CREATE OR REPLACE FUNCTION public.generate_order_invoice(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.invoices%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_inv_cfg public.invoice_settings%ROWTYPE;
  v_tax_cfg public.tax_settings%ROWTYPE;
  v_store_cfg public.store_settings%ROWTYPE;
  v_invoice_number TEXT;
  v_invoice_id UUID;
  v_is_tax_inv BOOLEAN := false;
  v_taxable_sum NUMERIC(12, 2) := 0;
  v_cgst_sum NUMERIC(12, 2) := 0;
  v_sgst_sum NUMERIC(12, 2) := 0;
  v_igst_sum NUMERIC(12, 2) := 0;
  v_oi RECORD;
  v_items_json JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  -- Authorization guard: only service_role, active admin, or owning authenticated customer
  IF auth.role() <> 'service_role'
     AND NOT public.is_active_admin()
     AND NOT (v_uid IS NOT NULL AND v_order.customer_id = public.current_customer_id()) THEN
    RAISE EXCEPTION 'Unauthorized: you do not have permission to access or generate an invoice for this order.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing FROM public.invoices WHERE order_id = p_order_id LIMIT 1;
  IF FOUND THEN
    SELECT COALESCE(jsonb_agg(row_to_json(ii)), '[]'::jsonb) INTO v_items_json
    FROM public.invoice_items ii WHERE ii.invoice_id = v_existing.id;
    RETURN row_to_json(v_existing)::jsonb || jsonb_build_object('items', v_items_json, 'already_exists', true);
  END IF;

  SELECT * INTO v_inv_cfg FROM public.invoice_settings WHERE singleton_key = true FOR UPDATE;
  SELECT * INTO v_tax_cfg FROM public.tax_settings WHERE singleton_key = true LIMIT 1;
  SELECT * INTO v_store_cfg FROM public.store_settings WHERE singleton_key = true LIMIT 1;

  v_is_tax_inv := COALESCE(v_tax_cfg.is_tax_configured, false)
    AND COALESCE(v_tax_cfg.tax_professional_verified, false)
    AND COALESCE(v_tax_cfg.registration_status::text, '') = 'registered'
    AND NULLIF(trim(COALESCE(v_tax_cfg.gstin, '')), '') IS NOT NULL;

  v_invoice_number := COALESCE(NULLIF(trim(COALESCE(v_inv_cfg.invoice_prefix, '')), ''), 'YM-INV-')
    || LPAD(COALESCE(v_inv_cfg.next_sequence_number, 1)::text, 5, '0');

  IF v_inv_cfg.id IS NOT NULL THEN
    UPDATE public.invoice_settings
    SET next_sequence_number = COALESCE(next_sequence_number, 1) + 1
    WHERE id = v_inv_cfg.id;
  END IF;

  SELECT
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'taxable_value')::numeric, oi.line_total_amount)), 0),
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'cgst_amount')::numeric, 0)), 0),
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'sgst_amount')::numeric, 0)), 0),
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'igst_amount')::numeric, 0)), 0)
  INTO v_taxable_sum, v_cgst_sum, v_sgst_sum, v_igst_sum
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id;

  INSERT INTO public.invoices (
    order_id,
    invoice_number,
    issue_date,
    seller_legal_name_snapshot,
    seller_gstin_snapshot,
    seller_address_snapshot,
    buyer_name_snapshot,
    buyer_address_snapshot,
    currency,
    subtotal_amount,
    discount_amount,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    shipping_amount,
    cod_charge_amount,
    grand_total_amount,
    is_tax_invoice
  )
  VALUES (
    v_order.id,
    v_invoice_number,
    CURRENT_DATE,
    COALESCE(NULLIF(v_tax_cfg.legal_business_name, ''), v_store_cfg.store_name, 'Yuva Mart'),
    CASE WHEN v_is_tax_inv THEN v_tax_cfg.gstin ELSE NULL END,
    COALESCE(NULLIF(v_inv_cfg.seller_address, ''), v_store_cfg.business_address),
    v_order.customer_name_snapshot,
    v_order.shipping_address_snapshot,
    'INR',
    v_order.subtotal_amount,
    v_order.discount_amount,
    v_taxable_sum,
    v_cgst_sum,
    v_sgst_sum,
    v_igst_sum,
    v_order.shipping_amount,
    COALESCE(v_order.cod_charge_amount, 0),
    v_order.grand_total_amount,
    v_is_tax_inv
  )
  RETURNING id INTO v_invoice_id;

  FOR v_oi IN
    SELECT oi.*, COALESCE(NULLIF(oi.tax_components_snapshot->>'hsn_sac_code', ''), tc.hsn_sac_code) AS resolved_hsn
    FROM public.order_items oi
    LEFT JOIN public.products p ON p.id = oi.product_id
    LEFT JOIN public.tax_categories tc ON tc.id = p.tax_category_id
    WHERE oi.order_id = p_order_id
  LOOP
    INSERT INTO public.invoice_items (
      invoice_id,
      order_item_id,
      description_snapshot,
      hsn_sac_snapshot,
      quantity,
      unit_price_snapshot,
      taxable_amount,
      cgst_rate,
      cgst_amount,
      sgst_rate,
      sgst_amount,
      igst_rate,
      igst_amount,
      line_total_amount
    )
    VALUES (
      v_invoice_id,
      v_oi.id,
      v_oi.product_name_snapshot || COALESCE(' (' || v_oi.variant_title_snapshot || ')', ''),
      v_oi.resolved_hsn,
      v_oi.quantity,
      v_oi.unit_selling_price_snapshot,
      COALESCE((v_oi.tax_components_snapshot->>'taxable_value')::numeric, v_oi.line_total_amount),
      COALESCE((v_oi.tax_components_snapshot->>'cgst_rate')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'cgst_amount')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'sgst_rate')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'sgst_amount')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'igst_rate')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'igst_amount')::numeric, 0),
      v_oi.line_total_amount
    );
  END LOOP;

  SELECT * INTO v_existing FROM public.invoices WHERE id = v_invoice_id;
  SELECT COALESCE(jsonb_agg(row_to_json(ii)), '[]'::jsonb) INTO v_items_json
  FROM public.invoice_items ii WHERE ii.invoice_id = v_invoice_id;

  RETURN row_to_json(v_existing)::jsonb || jsonb_build_object('items', v_items_json, 'already_exists', false);
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_store_config() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_store_config() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_order_payment_status(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_payment_status(UUID, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.generate_order_invoice(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_order_invoice(UUID) TO authenticated, service_role;
