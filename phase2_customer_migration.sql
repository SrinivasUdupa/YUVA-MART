-- ============================================================================
-- YUVA MART — PHASE 2 CUSTOMER WEBSITE ADDITIVE MIGRATION (SUPABASE / PGSQL)
-- ============================================================================
-- File:         phase2_customer_migration.sql
-- Purpose:      Additive, idempotent Phase 2 customer database layer extending
--               the Phase 1 schema in database_setup.sql without modifying or
--               removing Phase 1 Admin Panel functionality.
-- Contents:
--   1. New customer-facing tables: carts, cart_items, wishlists, wishlist_items,
--      product_reviews, support_requests, newsletter_subscribers.
--   2. Safe public read views & helper functions (no wholesale costs or
--      supplier identities exposed).
--   3. Least-privilege public & customer RLS policies and grants.
--   4. Trusted SECURITY DEFINER RPCs for PIN check, server-side coupon &
--      checkout quote validation, atomic order placement with immutable
--      snapshots, guest order lookup, review submission, and order requests.
-- Safety:       Non-destructive, idempotent. Run AFTER database_setup.sql.
--               Review and execute manually in Supabase Dashboard -> SQL Editor.
-- ============================================================================


-- ============================================================================
-- SECTION 1: PHASE 2 ENUMS
-- ============================================================================
DO $$ BEGIN
  CREATE TYPE public.review_moderation_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.support_request_status AS ENUM ('open', 'in_progress', 'resolved', 'closed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ============================================================================
-- SECTION 2: CUSTOMER CARTS, WISHLISTS, REVIEWS, SUPPORT & NEWSLETTER TABLES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 50),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cart_items_product_only
  ON public.cart_items (cart_id, product_id)
  WHERE variant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_cart_items_with_variant
  ON public.cart_items (cart_id, product_id, variant_id)
  WHERE variant_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.wishlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wishlist_id UUID NOT NULL REFERENCES public.wishlists(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_wishlist_items_product_only
  ON public.wishlist_items (wishlist_id, product_id)
  WHERE variant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_wishlist_items_with_variant
  ON public.wishlist_items (wishlist_id, product_id, variant_id)
  WHERE variant_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  order_item_id UUID REFERENCES public.order_items(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  title TEXT,
  comment TEXT,
  is_verified_purchase BOOLEAN NOT NULL DEFAULT false,
  moderation_status public.review_moderation_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, customer_id)
);

CREATE TABLE IF NOT EXISTS public.support_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  order_number TEXT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status public.support_request_status NOT NULL DEFAULT 'open',
  admin_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  consent_accepted BOOLEAN NOT NULL DEFAULT true,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes & updated_at triggers
CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON public.cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_items_wishlist_id ON public.wishlist_items (wishlist_id);
CREATE INDEX IF NOT EXISTS idx_product_reviews_product_status ON public.product_reviews (product_id, moderation_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_requests_customer ON public.support_requests (customer_id, created_at DESC);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['carts', 'cart_items', 'wishlists', 'product_reviews', 'support_requests']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;


-- ============================================================================
-- SECTION 3: CUSTOMER AUTH HELPERS & PUBLIC SAFE VIEWS / FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_customer_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT id FROM public.customers WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_customer_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_customer_id() TO authenticated;

-- Public Storefront Info (no admin audit or internal fields)
CREATE OR REPLACE FUNCTION public.get_public_store_config()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'store_name', COALESCE(ss.store_name, 'Yuva Mart'),
    'tagline', COALESCE(ss.tagline, 'Shop Smart. Live Better.'),
    'currency_code', COALESCE(ss.currency_code, 'INR'),
    'currency_symbol', COALESCE(ss.currency_symbol, '₹'),
    'primary_language', COALESCE(ss.primary_language, 'English'),
    'support_email', ss.support_email,
    'support_phone', ss.support_phone,
    'cod_enabled', COALESCE(ss.cod_enabled, false),
    'is_tax_configured', COALESCE(ts.is_tax_configured, false),
    'tax_registration_status', COALESCE(ts.registration_status::text, 'unconfirmed'),
    'business_state', ts.business_state,
    'is_shipping_configured', COALESCE(shs.is_configured, false),
    'default_pricing_model', shs.default_pricing_model,
    'flat_rate_inr', shs.flat_rate_inr,
    'free_shipping_threshold_inr', shs.free_shipping_threshold_inr
  )
  FROM public.store_settings ss
  LEFT JOIN public.tax_settings ts ON ts.singleton_key = true
  LEFT JOIN public.shipping_settings shs ON shs.singleton_key = true
  WHERE ss.singleton_key = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_store_config() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_store_config() TO anon, authenticated;

-- Safe Public Product Availability (NEVER exposes supplier identity or wholesale_cost)
CREATE OR REPLACE FUNCTION public.get_public_product_availability(p_product_ids UUID[])
RETURNS TABLE (
  product_id UUID,
  variant_id UUID,
  availability_status TEXT,
  is_purchasable BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH active_mappings AS (
    SELECT
      sp.product_id,
      sp.variant_id,
      sp.availability_status::text AS status_text
    FROM public.supplier_products sp
    JOIN public.suppliers s ON s.id = sp.supplier_id AND s.status = 'active'
    WHERE sp.is_active = true
      AND sp.product_id = ANY(p_product_ids)
  )
  SELECT
    p.id AS product_id,
    am.variant_id,
    COALESCE(
      CASE
        WHEN bool_or(am.status_text = 'in_stock') THEN 'in_stock'
        WHEN bool_or(am.status_text = 'low_stock') THEN 'low_stock'
        WHEN bool_or(am.status_text = 'unverified') THEN 'unverified'
        WHEN bool_or(am.status_text = 'out_of_stock') THEN 'out_of_stock'
        WHEN bool_or(am.status_text = 'discontinued') THEN 'discontinued'
        ELSE 'unverified'
      END,
      'unverified'
    ) AS availability_status,
    -- When no supplier mapping is configured yet (unverified), allow draft-test / unverified check only if explicitly in_stock or low_stock;
    -- wait: if zero supplier_products exist for a newly published active product, report 'unverified' & allow/mark per availability rule:
    COALESCE(bool_or(am.status_text IN ('in_stock', 'low_stock')), false) AS is_purchasable
  FROM public.products p
  LEFT JOIN active_mappings am ON am.product_id = p.id
  WHERE p.id = ANY(p_product_ids)
    AND p.status = 'active'
  GROUP BY p.id, am.variant_id;
$$;

REVOKE ALL ON FUNCTION public.get_public_product_availability(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_product_availability(UUID[]) TO anon, authenticated;

-- Safe Public Rating Summary (approved reviews only)
CREATE OR REPLACE FUNCTION public.get_public_product_ratings(p_product_ids UUID[])
RETURNS TABLE (
  product_id UUID,
  review_count BIGINT,
  average_rating NUMERIC(3, 2)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    pr.product_id,
    COUNT(*)::bigint AS review_count,
    ROUND(AVG(pr.rating)::numeric, 2) AS average_rating
  FROM public.product_reviews pr
  WHERE pr.product_id = ANY(p_product_ids)
    AND pr.moderation_status = 'approved'
  GROUP BY pr.product_id;
$$;

REVOKE ALL ON FUNCTION public.get_public_product_ratings(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_product_ratings(UUID[]) TO anon, authenticated;

-- Safe Public Active Coupons (for offer display)
CREATE OR REPLACE FUNCTION public.get_public_active_coupons()
RETURNS TABLE (
  id UUID,
  code TEXT,
  description TEXT,
  discount_type public.discount_type,
  discount_value NUMERIC(12, 2),
  min_order_amount NUMERIC(12, 2),
  max_discount_amount NUMERIC(12, 2),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    c.id, c.code, c.description, c.discount_type, c.discount_value,
    c.min_order_amount, c.max_discount_amount, c.starts_at, c.ends_at
  FROM public.coupons c
  WHERE c.status = 'active'
    AND (c.starts_at IS NULL OR c.starts_at <= now())
    AND (c.ends_at IS NULL OR c.ends_at >= now())
    AND (c.usage_limit IS NULL OR c.used_count < c.usage_limit)
  ORDER BY c.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_public_active_coupons() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_active_coupons() TO anon, authenticated;

-- Delivery PIN Code Serviceability Check
CREATE OR REPLACE FUNCTION public.check_pincode_serviceability(p_pincode TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pin RECORD;
  v_ship RECORD;
BEGIN
  IF p_pincode IS NULL OR p_pincode !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'valid_format', false,
      'status', 'invalid',
      'message', 'Enter a valid 6-digit Indian PIN code.'
    );
  END IF;

  SELECT * INTO v_ship FROM public.shipping_settings WHERE singleton_key = true LIMIT 1;
  SELECT * INTO v_pin FROM public.serviceable_pincodes WHERE pincode = p_pincode LIMIT 1;

  IF v_pin IS NULL THEN
    RETURN jsonb_build_object(
      'valid_format', true,
      'pincode', p_pincode,
      'status', 'unknown',
      'is_serviceable', false,
      'is_shipping_configured', COALESCE(v_ship.is_configured, false),
      'message', 'Serviceability for this PIN code has not been confirmed yet.'
    );
  END IF;

  IF NOT v_pin.is_serviceable THEN
    RETURN jsonb_build_object(
      'valid_format', true,
      'pincode', p_pincode,
      'area_name', v_pin.area_name,
      'city', v_pin.city,
      'state', v_pin.state,
      'status', 'unavailable',
      'is_serviceable', false,
      'is_shipping_configured', COALESCE(v_ship.is_configured, false),
      'message', 'Delivery is currently unavailable for this PIN code.'
    );
  END IF;

  RETURN jsonb_build_object(
    'valid_format', true,
    'pincode', p_pincode,
    'area_name', v_pin.area_name,
    'city', v_pin.city,
    'district', v_pin.district,
    'state', v_pin.state,
    'status', 'available',
    'is_serviceable', true,
    'delivery_charge', COALESCE(v_pin.delivery_charge_override, v_ship.flat_rate_inr),
    'estimated_days_label', v_pin.estimated_days_label,
    'is_shipping_configured', COALESCE(v_ship.is_configured, false),
    'message', 'Delivery available to ' || COALESCE(v_pin.city || ', ', '') || v_pin.state || '.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_pincode_serviceability(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_pincode_serviceability(TEXT) TO anon, authenticated;


-- ============================================================================
-- SECTION 4: SERVER-SIDE CART QUOTE, COUPON VALIDATION & ORDER PLACEMENT RPCS
-- ============================================================================
-- Computes authoritative INR totals from live DB prices, coupons, tax config,
-- and shipping config. Never trusts browser-supplied prices or discounts.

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

    IF v_product IS NULL THEN
      RAISE EXCEPTION 'One or more products are unavailable or no longer active.';
    END IF;

    v_variant := NULL;
    IF (v_item->>'variant_id') IS NOT NULL AND (v_item->>'variant_id') <> '' THEN
      SELECT * INTO v_variant
      FROM public.product_variants pv
      WHERE pv.id = (v_item->>'variant_id')::uuid
        AND pv.product_id = v_product.id
        AND pv.status = 'active';

      IF v_variant.id IS NULL THEN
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

  -- Coupon validation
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

REVOKE ALL ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_coupon_and_calculate_quote(JSONB, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Atomic Order Placement (Payment Gateway Excluded in Phase 2 -> payment_status = 'pending')
CREATE OR REPLACE FUNCTION public.place_customer_order(
  p_items JSONB,
  p_shipping_address JSONB,
  p_customer_name TEXT,
  p_customer_email TEXT,
  p_customer_phone TEXT,
  p_coupon_code TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pincode TEXT;
  v_state TEXT;
  v_quote JSONB;
  v_li JSONB;
  v_customer_id UUID;
  v_auth_uid UUID := auth.uid();
  v_order_id UUID;
  v_order_number TEXT;
  v_supplier_row RECORD;
  v_unpurchasable TEXT;
  v_coupon_id UUID;
  v_tax_settings RECORD;
BEGIN
  IF p_customer_name IS NULL OR trim(p_customer_name) = '' THEN
    RAISE EXCEPTION 'Customer name is required.';
  END IF;
  IF (p_customer_email IS NULL OR trim(p_customer_email) = '') AND (p_customer_phone IS NULL OR trim(p_customer_phone) = '') THEN
    RAISE EXCEPTION 'Customer email or phone is required.';
  END IF;
  IF p_shipping_address IS NULL OR (p_shipping_address->>'address_line1') IS NULL OR (p_shipping_address->>'pincode') !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'Valid shipping address with 6-digit PIN code is required.';
  END IF;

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
    coupon_code_snapshot, order_status, payment_status, internal_notes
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
    'pending_review',
    'pending', -- Payment gateway not integrated in Phase 2
    CASE WHEN p_notes IS NOT NULL AND trim(p_notes) <> '' THEN 'Customer note: ' || trim(p_notes) ELSE 'Placed via Phase 2 storefront (payment gateway pending Phase 3+)' END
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
  VALUES (v_order_id, NULL, 'pending_review', 'Customer order placed (payment gateway pending integration)', NULL);

  -- Increment coupon used_count if applied
  IF (v_quote->>'coupon_valid')::boolean AND (v_quote->>'coupon_code') IS NOT NULL THEN
    SELECT id INTO v_coupon_id FROM public.coupons WHERE code = (v_quote->>'coupon_code') LIMIT 1;
    IF v_coupon_id IS NOT NULL THEN
      UPDATE public.coupons SET used_count = used_count + 1 WHERE id = v_coupon_id;
    END IF;
  END IF;

  -- Clear authenticated customer cart after successful order creation
  IF v_auth_uid IS NOT NULL THEN
    DELETE FROM public.cart_items
    WHERE cart_id IN (SELECT id FROM public.carts WHERE customer_id = v_customer_id);
  END IF;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'order_status', 'pending_review',
    'payment_status', 'pending',
    'grand_total', (v_quote->>'grand_total')::numeric
  );
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Guest Order Lookup (requires matching order_number AND email/phone)
CREATE OR REPLACE FUNCTION public.lookup_guest_order(p_order_number TEXT, p_contact TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order RECORD;
  v_items JSONB;
  v_history JSONB;
  v_shipments JSONB;
BEGIN
  IF p_order_number IS NULL OR p_contact IS NULL OR trim(p_order_number) = '' OR trim(p_contact) = '' THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE upper(order_number) = upper(trim(p_order_number))
    AND (
      lower(COALESCE(customer_email_snapshot, '')) = lower(trim(p_contact))
      OR regexp_replace(COALESCE(customer_phone_snapshot, ''), '[^0-9]', '', 'g') = regexp_replace(trim(p_contact), '[^0-9]', '', 'g')
    )
  LIMIT 1;

  IF v_order IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'product_name_snapshot', oi.product_name_snapshot,
    'variant_title_snapshot', oi.variant_title_snapshot,
    'brand_name_snapshot', oi.brand_name_snapshot,
    'sku_snapshot', oi.sku_snapshot,
    'quantity', oi.quantity,
    'unit_selling_price_snapshot', oi.unit_selling_price_snapshot,
    'line_total_amount', oi.line_total_amount
  )), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi WHERE oi.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'new_status', osh.new_status,
    'reason', osh.reason,
    'created_at', osh.created_at
  ) ORDER BY osh.created_at ASC), '[]'::jsonb)
  INTO v_history
  FROM public.order_status_history osh WHERE osh.order_id = v_order.id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'courier_name', s.courier_name,
    'tracking_number', s.tracking_number,
    'tracking_url', s.tracking_url,
    'shipment_status', s.shipment_status,
    'dispatched_at', s.dispatched_at,
    'delivered_at', s.delivered_at
  )), '[]'::jsonb)
  INTO v_shipments
  FROM public.shipments s WHERE s.order_id = v_order.id;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'placed_at', v_order.placed_at,
    'order_status', v_order.order_status,
    'payment_status', v_order.payment_status,
    'subtotal_amount', v_order.subtotal_amount,
    'discount_amount', v_order.discount_amount,
    'shipping_amount', v_order.shipping_amount,
    'tax_amount', v_order.tax_amount,
    'grand_total_amount', v_order.grand_total_amount,
    'items', v_items,
    'status_history', v_history,
    'shipments', v_shipments
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_guest_order(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_guest_order(TEXT, TEXT) TO anon, authenticated;

-- Verified-Purchase Review Submission RPC
CREATE OR REPLACE FUNCTION public.submit_product_review(
  p_product_id UUID,
  p_rating INTEGER,
  p_title TEXT DEFAULT NULL,
  p_comment TEXT DEFAULT NULL
)
RETURNS public.product_reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id UUID;
  v_order_item_id UUID;
  v_row public.product_reviews;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to submit a product review.';
  END IF;
  IF p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'Rating must be between 1 and 5.';
  END IF;

  SELECT id INTO v_customer_id FROM public.customers WHERE auth_user_id = auth.uid() LIMIT 1;
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer profile not found.';
  END IF;

  -- Check verified purchase (any non-cancelled order containing this product)
  SELECT oi.id INTO v_order_item_id
  FROM public.order_items oi
  JOIN public.orders o ON o.id = oi.order_id
  WHERE o.customer_id = v_customer_id
    AND oi.product_id = p_product_id
    AND o.order_status NOT IN ('cancelled')
  ORDER BY o.placed_at DESC
  LIMIT 1;

  IF v_order_item_id IS NULL THEN
    RAISE EXCEPTION 'Only verified purchasers of this product can submit a review.';
  END IF;

  INSERT INTO public.product_reviews (
    product_id, customer_id, order_item_id, rating, title, comment, is_verified_purchase, moderation_status
  )
  VALUES (
    p_product_id, v_customer_id, v_order_item_id, p_rating, NULLIF(trim(p_title), ''), NULLIF(trim(p_comment), ''), true, 'pending'
  )
  ON CONFLICT (product_id, customer_id) DO UPDATE
  SET
    rating = EXCLUDED.rating,
    title = EXCLUDED.title,
    comment = EXCLUDED.comment,
    moderation_status = 'pending',
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_product_review(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_product_review(UUID, INTEGER, TEXT, TEXT) TO authenticated;

-- Customer Cancellation / Return / Refund Request RPC
CREATE OR REPLACE FUNCTION public.submit_customer_order_request(
  p_order_id UUID,
  p_request_type public.order_request_type,
  p_reason TEXT
)
RETURNS public.order_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_customer_id UUID;
  v_order RECORD;
  v_req public.order_requests;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_reason IS NULL OR trim(p_reason) = '' THEN
    RAISE EXCEPTION 'Please provide a reason for your request.';
  END IF;

  SELECT id INTO v_customer_id FROM public.customers WHERE auth_user_id = auth.uid() LIMIT 1;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id AND customer_id = v_customer_id LIMIT 1;

  IF v_order IS NULL THEN
    RAISE EXCEPTION 'Order not found or access denied.';
  END IF;

  INSERT INTO public.order_requests (order_id, request_type, status, reason)
  VALUES (v_order.id, p_request_type, 'pending', trim(p_reason))
  RETURNING * INTO v_req;

  RETURN v_req;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_customer_order_request(UUID, public.order_request_type, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_customer_order_request(UUID, public.order_request_type, TEXT) TO authenticated;


-- ============================================================================
-- SECTION 5: RLS ENABLEMENT, GRANTS & SCOPED PUBLIC/CUSTOMER POLICIES
-- ============================================================================
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Grants for new tables & public-readable catalogue tables
GRANT SELECT ON public.brands, public.categories, public.products, public.product_images,
  public.product_options, public.product_option_values, public.product_variants,
  public.variant_option_values, public.banners, public.promotions,
  public.serviceable_pincodes, public.product_reviews
  TO anon, authenticated;

GRANT INSERT ON public.support_requests, public.newsletter_subscribers TO anon, authenticated;
GRANT SELECT ON public.support_requests TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.carts, public.cart_items,
  public.wishlists, public.wishlist_items, public.product_reviews TO authenticated;

-- Also ensure authenticated customers have scoped SELECT on their own orders/tracking (Phase 1 already granted CRUD on these to authenticated; RLS restricts rows!)
-- Note: Phase 1 granted SELECT/INSERT/UPDATE/DELETE to authenticated with admin-only RLS.
-- Here we add strict customer-scoped RLS policies for self-service only.

-- 5.1 Public active-only catalogue & banner policies (anon + authenticated)
DROP POLICY IF EXISTS brands_public_active_select ON public.brands;
CREATE POLICY brands_public_active_select ON public.brands
  FOR SELECT TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS categories_public_active_select ON public.categories;
CREATE POLICY categories_public_active_select ON public.categories
  FOR SELECT TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS products_public_active_select ON public.products;
CREATE POLICY products_public_active_select ON public.products
  FOR SELECT TO anon, authenticated
  USING (status = 'active');

DROP POLICY IF EXISTS product_images_public_active_select ON public.product_images;
CREATE POLICY product_images_public_active_select ON public.product_images
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_images.product_id AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS product_options_public_active_select ON public.product_options;
CREATE POLICY product_options_public_active_select ON public.product_options
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_options.product_id AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS product_option_values_public_active_select ON public.product_option_values;
CREATE POLICY product_option_values_public_active_select ON public.product_option_values
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.product_options po
      JOIN public.products p ON p.id = po.product_id
      WHERE po.id = product_option_values.option_id AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS product_variants_public_active_select ON public.product_variants;
CREATE POLICY product_variants_public_active_select ON public.product_variants
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_variants.product_id AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS variant_option_values_public_active_select ON public.variant_option_values;
CREATE POLICY variant_option_values_public_active_select ON public.variant_option_values
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
      WHERE pv.id = variant_option_values.variant_id AND pv.status = 'active' AND p.status = 'active'
    )
  );

DROP POLICY IF EXISTS banners_public_active_select ON public.banners;
CREATE POLICY banners_public_active_select ON public.banners
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

DROP POLICY IF EXISTS promotions_public_active_select ON public.promotions;
CREATE POLICY promotions_public_active_select ON public.promotions
  FOR SELECT TO anon, authenticated
  USING (
    status = 'active'
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

DROP POLICY IF EXISTS serviceable_pincodes_public_select ON public.serviceable_pincodes;
CREATE POLICY serviceable_pincodes_public_select ON public.serviceable_pincodes
  FOR SELECT TO anon, authenticated
  USING (true);

-- 5.2 Customer Profile & Address Self-Service RLS
DROP POLICY IF EXISTS customers_self_select ON public.customers;
CREATE POLICY customers_self_select ON public.customers
  FOR SELECT TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS customers_self_insert ON public.customers;
CREATE POLICY customers_self_insert ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (auth_user_id = auth.uid() AND status = 'active');

DROP POLICY IF EXISTS customers_self_update ON public.customers;
CREATE POLICY customers_self_update ON public.customers
  FOR UPDATE TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid() AND status = 'active');

DROP POLICY IF EXISTS customer_addresses_self_all ON public.customer_addresses;
CREATE POLICY customer_addresses_self_all ON public.customer_addresses
  FOR ALL TO authenticated
  USING (customer_id = public.current_customer_id())
  WITH CHECK (customer_id = public.current_customer_id());

-- 5.3 Cart & Wishlist Self-Service RLS
DROP POLICY IF EXISTS carts_self_all ON public.carts;
CREATE POLICY carts_self_all ON public.carts
  FOR ALL TO authenticated
  USING (customer_id = public.current_customer_id() OR public.is_active_admin())
  WITH CHECK (customer_id = public.current_customer_id() OR public.is_active_admin());

DROP POLICY IF EXISTS cart_items_self_all ON public.cart_items;
CREATE POLICY cart_items_self_all ON public.cart_items
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.customer_id = public.current_customer_id())
    OR public.is_active_admin()
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_items.cart_id AND c.customer_id = public.current_customer_id())
    OR public.is_active_admin()
  );

DROP POLICY IF EXISTS wishlists_self_all ON public.wishlists;
CREATE POLICY wishlists_self_all ON public.wishlists
  FOR ALL TO authenticated
  USING (customer_id = public.current_customer_id() OR public.is_active_admin())
  WITH CHECK (customer_id = public.current_customer_id() OR public.is_active_admin());

DROP POLICY IF EXISTS wishlist_items_self_all ON public.wishlist_items;
CREATE POLICY wishlist_items_self_all ON public.wishlist_items
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.wishlists w WHERE w.id = wishlist_items.wishlist_id AND w.customer_id = public.current_customer_id())
    OR public.is_active_admin()
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.wishlists w WHERE w.id = wishlist_items.wishlist_id AND w.customer_id = public.current_customer_id())
    OR public.is_active_admin()
  );

-- 5.4 Customer Orders & Tracking Read-Only RLS (mutations via trusted RPCs only)
DROP POLICY IF EXISTS orders_customer_self_select ON public.orders;
CREATE POLICY orders_customer_self_select ON public.orders
  FOR SELECT TO authenticated
  USING (customer_id = public.current_customer_id());

DROP POLICY IF EXISTS order_items_customer_self_select ON public.order_items;
CREATE POLICY order_items_customer_self_select ON public.order_items
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS order_status_history_customer_self_select ON public.order_status_history;
CREATE POLICY order_status_history_customer_self_select ON public.order_status_history
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_status_history.order_id AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS shipments_customer_self_select ON public.shipments;
CREATE POLICY shipments_customer_self_select ON public.shipments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = shipments.order_id AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS shipment_tracking_events_customer_self_select ON public.shipment_tracking_events;
CREATE POLICY shipment_tracking_events_customer_self_select ON public.shipment_tracking_events
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.shipments s
      JOIN public.orders o ON o.id = s.order_id
      WHERE s.id = shipment_tracking_events.shipment_id AND o.customer_id = public.current_customer_id()
    )
  );

DROP POLICY IF EXISTS order_requests_customer_self_select ON public.order_requests;
CREATE POLICY order_requests_customer_self_select ON public.order_requests
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_requests.order_id AND o.customer_id = public.current_customer_id()
    )
  );

-- 5.5 Reviews, Support & Newsletter RLS
DROP POLICY IF EXISTS product_reviews_public_approved_select ON public.product_reviews;
CREATE POLICY product_reviews_public_approved_select ON public.product_reviews
  FOR SELECT TO anon, authenticated
  USING (
    moderation_status = 'approved'
    OR customer_id = public.current_customer_id()
    OR public.is_active_admin()
  );

DROP POLICY IF EXISTS product_reviews_customer_delete ON public.product_reviews;
CREATE POLICY product_reviews_customer_delete ON public.product_reviews
  FOR DELETE TO authenticated
  USING (customer_id = public.current_customer_id() OR public.is_active_admin());

DROP POLICY IF EXISTS product_reviews_admin_update ON public.product_reviews;
CREATE POLICY product_reviews_admin_update ON public.product_reviews
  FOR UPDATE TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS support_requests_public_insert ON public.support_requests;
CREATE POLICY support_requests_public_insert ON public.support_requests
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'open'
    AND (customer_id IS NULL OR customer_id = public.current_customer_id())
  );

DROP POLICY IF EXISTS support_requests_self_or_admin_select ON public.support_requests;
CREATE POLICY support_requests_self_or_admin_select ON public.support_requests
  FOR SELECT TO authenticated
  USING (customer_id = public.current_customer_id() OR public.is_active_admin());

DROP POLICY IF EXISTS support_requests_admin_manage ON public.support_requests;
CREATE POLICY support_requests_admin_manage ON public.support_requests
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

DROP POLICY IF EXISTS newsletter_public_insert ON public.newsletter_subscribers;
CREATE POLICY newsletter_public_insert ON public.newsletter_subscribers
  FOR INSERT TO anon, authenticated
  WITH CHECK (consent_accepted = true AND is_active = true);

DROP POLICY IF EXISTS newsletter_admin_manage ON public.newsletter_subscribers;
CREATE POLICY newsletter_admin_manage ON public.newsletter_subscribers
  FOR ALL TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());


-- ============================================================================
-- SECTION 6: VERIFICATION QUERIES
-- ============================================================================
-- SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN (
--   'carts', 'cart_items', 'wishlists', 'wishlist_items', 'product_reviews', 'support_requests', 'newsletter_subscribers'
-- );
-- SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN (
--   'get_public_store_config', 'get_public_product_availability', 'get_public_product_ratings',
--   'get_public_active_coupons', 'check_pincode_serviceability', 'validate_coupon_and_calculate_quote',
--   'place_customer_order', 'lookup_guest_order', 'submit_product_review', 'submit_customer_order_request'
-- );
