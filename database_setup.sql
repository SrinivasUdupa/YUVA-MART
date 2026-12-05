-- ============================================================================
-- YUVA MART — CONSOLIDATED PHASE 1 DATABASE SETUP (SUPABASE / POSTGRESQL)
-- ============================================================================
-- File:         database_setup.sql
-- Purpose:      Complete relational schema, constraints, indexes, triggers,
--               RLS security policies, Storage bucket setup, idempotent seeds,
--               owner-only bootstrap instructions, and verification queries for
--               the Yuva Mart Admin Panel (Phase 1).
-- Safety:       - Non-destructive: NO DROP SCHEMA, NO broad CASCADE resets.
--               - Idempotent: Safe to review and re-run on a clean or partially
--                 initialized Yuva Mart Supabase database.
--               - Do NOT store secrets or credentials in this file.
-- Execution:    To be reviewed and executed MANUALLY by the project owner in
--               the Supabase Dashboard -> SQL Editor.
-- ============================================================================


-- ============================================================================
-- SECTION 1: HEADER, PURPOSE, PREREQUISITES & SAFETY
-- ============================================================================
-- Prerequisites:
--   1. Target is a Supabase PostgreSQL project (PostgreSQL 15+ recommended).
--   2. Execute as a privileged database role in Supabase SQL Editor.
--   3. Create the initial Owner/Admin Auth user in Supabase Dashboard ->
--      Authentication -> Users BEFORE running the Section 22 bootstrap snippet.
--
-- Scope Boundaries (Phase 1):
--   - Single-retailer, multi-brand store in Karnataka, India (INR, English).
--   - Supplier-direct fulfilment (no Yuva Mart-owned warehouse stock ledger).
--   - Tax/GST, invoice legal series, and shipping rules remain INACTIVE /
--     UNCONFIGURED until verified by the owner and a qualified Indian tax
--     professional.
--   - No payment gateway secrets, webhooks, or customer storefront policies.


-- ============================================================================
-- SECTION 2: REQUIRED EXTENSIONS
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- ============================================================================
-- SECTION 3: ENUMS & LOOKUPS
-- ============================================================================
-- Extension guide: To add new values to an existing PostgreSQL enum in future
-- phases, run: ALTER TYPE public.<enum_name> ADD VALUE IF NOT EXISTS '<val>';

DO $$ BEGIN
  CREATE TYPE public.entity_status AS ENUM ('draft', 'active', 'inactive', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.supplier_availability_status AS ENUM (
    'in_stock',
    'low_stock',
    'out_of_stock',
    'discontinued',
    'unverified'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.discount_type AS ENUM ('percentage', 'fixed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'pending_review',
    'confirmed',
    'forwarded_to_supplier',
    'partially_dispatched',
    'dispatched',
    'delivered',
    'cancelled',
    'return_requested',
    'returned',
    'refunded'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM (
    'unpaid',
    'pending',
    'paid',
    'partially_refunded',
    'refunded',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fulfilment_status AS ENUM (
    'pending',
    'forwarded',
    'accepted',
    'packed',
    'dispatched',
    'delivered',
    'cancelled',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.shipment_status AS ENUM (
    'label_created',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'delayed',
    'returned',
    'lost'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.order_request_type AS ENUM (
    'cancellation',
    'return',
    'refund',
    'replacement'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.order_request_status AS ENUM (
    'pending',
    'under_review',
    'approved',
    'rejected',
    'completed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.gst_registration_status AS ENUM (
    'unconfirmed',
    'unregistered',
    'registered',
    'pending_registration'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_status AS ENUM (
    'queued',
    'logged',
    'skipped',
    'failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ============================================================================
-- SECTION 4: SHARED TIMESTAMP & INTEGRITY TRIGGER FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_category_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_curr UUID;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A category cannot be its own parent.';
  END IF;

  v_curr := NEW.parent_id;
  WHILE v_curr IS NOT NULL LOOP
    IF v_curr = NEW.id THEN
      RAISE EXCEPTION 'Circular category hierarchy detected.';
    END IF;
    SELECT parent_id INTO v_curr FROM public.categories WHERE id = v_curr;
  END LOOP;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and cannot be updated or deleted.';
END;
$$;


-- ============================================================================
-- SECTION 5: PROFILES, ROLES, PERMISSIONS & MAPPINGS
-- ============================================================================
-- Note: Supabase Auth (auth.users) owns credentials. Never store passwords here.
--       An auth.users row alone grants zero admin privileges.

CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.admin_profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id)
);


-- ============================================================================
-- SECTION 6: BRANDS & CATEGORY HIERARCHY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_path TEXT,
  description TEXT,
  website_url TEXT,
  status public.entity_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  image_path TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  status public.entity_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_categories_no_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
);

DROP TRIGGER IF EXISTS trg_categories_prevent_cycle ON public.categories;
CREATE TRIGGER trg_categories_prevent_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.prevent_category_cycle();


-- ============================================================================
-- SECTION 7: PRODUCTS, IMAGES, ATTRIBUTES/OPTIONS & VARIANTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  tax_category_id UUID, -- FK to public.tax_categories added in Section 17
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL UNIQUE,
  short_description TEXT,
  description TEXT,
  status public.entity_status NOT NULL DEFAULT 'draft',
  has_variants BOOLEAN NOT NULL DEFAULT false,
  mrp NUMERIC(12, 2) CHECK (mrp IS NULL OR mrp >= 0),
  selling_price NUMERIC(12, 2) CHECK (selling_price IS NULL OR selling_price >= 0),
  promo_price NUMERIC(12, 2) CHECK (promo_price IS NULL OR promo_price >= 0),
  promo_start_at TIMESTAMPTZ,
  promo_end_at TIMESTAMPTZ,
  weight_grams NUMERIC(10, 2) CHECK (weight_grams IS NULL OR weight_grams >= 0),
  length_cm NUMERIC(10, 2) CHECK (length_cm IS NULL OR length_cm >= 0),
  width_cm NUMERIC(10, 2) CHECK (width_cm IS NULL OR width_cm >= 0),
  height_cm NUMERIC(10, 2) CHECK (height_cm IS NULL OR height_cm >= 0),
  warranty_info TEXT,
  return_info TEXT,
  created_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_products_price_rel CHECK (
    mrp IS NULL OR selling_price IS NULL OR selling_price <= mrp
  ),
  CONSTRAINT chk_products_promo_rel CHECK (
    promo_price IS NULL OR selling_price IS NULL OR promo_price <= selling_price
  ),
  CONSTRAINT chk_products_promo_dates CHECK (
    promo_start_at IS NULL OR promo_end_at IS NULL OR promo_end_at >= promo_start_at
  )
);

CREATE TABLE IF NOT EXISTS public.product_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, name)
);

CREATE TABLE IF NOT EXISTS public.product_option_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id UUID NOT NULL REFERENCES public.product_options(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (option_id, value)
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  option_signature TEXT NOT NULL,
  mrp NUMERIC(12, 2) CHECK (mrp IS NULL OR mrp >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  promo_price NUMERIC(12, 2) CHECK (promo_price IS NULL OR promo_price >= 0),
  promo_start_at TIMESTAMPTZ,
  promo_end_at TIMESTAMPTZ,
  weight_grams NUMERIC(10, 2) CHECK (weight_grams IS NULL OR weight_grams >= 0),
  status public.entity_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, option_signature),
  CONSTRAINT chk_variants_price_rel CHECK (mrp IS NULL OR selling_price <= mrp),
  CONSTRAINT chk_variants_promo_rel CHECK (promo_price IS NULL OR promo_price <= selling_price),
  CONSTRAINT chk_variants_promo_dates CHECK (
    promo_start_at IS NULL OR promo_end_at IS NULL OR promo_end_at >= promo_start_at
  )
);

CREATE TABLE IF NOT EXISTS public.variant_option_values (
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  option_value_id UUID NOT NULL REFERENCES public.product_option_values(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (variant_id, option_value_id)
);

CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  alt_text TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 8: SUPPLIERS, MAPPINGS & SUPPLIER-REPORTED AVAILABILITY
-- ============================================================================
-- Important: Suppliers are sourcing/fulfilment partners, NOT marketplace sellers.
--            Availability and reported_quantity reflect supplier-reported
--            status, NOT Yuva Mart-owned warehouse stock.

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_code TEXT NOT NULL UNIQUE,
  business_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address_line1 TEXT,
  address_line2 TEXT,
  city TEXT,
  district TEXT,
  state TEXT,
  pincode TEXT,
  gstin TEXT,
  notes TEXT,
  status public.entity_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supplier_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  supplier_sku TEXT,
  wholesale_cost NUMERIC(12, 2) NOT NULL CHECK (wholesale_cost >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  availability_status public.supplier_availability_status NOT NULL DEFAULT 'unverified',
  reported_quantity INTEGER CHECK (reported_quantity IS NULL OR reported_quantity >= 0),
  availability_source TEXT NOT NULL DEFAULT 'manual_admin_entry',
  last_checked_at TIMESTAMPTZ,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supplier_availability_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_product_id UUID NOT NULL REFERENCES public.supplier_products(id) ON DELETE CASCADE,
  previous_status public.supplier_availability_status,
  new_status public.supplier_availability_status NOT NULL,
  previous_quantity INTEGER,
  new_quantity INTEGER,
  source TEXT NOT NULL DEFAULT 'manual_admin_entry',
  notes TEXT,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 9: PRICING HISTORY, COUPONS & PROMOTIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES public.products(id) ON DELETE CASCADE,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE CASCADE,
  supplier_product_id UUID REFERENCES public.supplier_products(id) ON DELETE CASCADE,
  old_mrp NUMERIC(12, 2),
  new_mrp NUMERIC(12, 2),
  old_selling_price NUMERIC(12, 2),
  new_selling_price NUMERIC(12, 2),
  old_promo_price NUMERIC(12, 2),
  new_promo_price NUMERIC(12, 2),
  old_wholesale_cost NUMERIC(12, 2),
  new_wholesale_cost NUMERIC(12, 2),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  reason TEXT,
  changed_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_price_history_target CHECK (
    product_id IS NOT NULL OR variant_id IS NOT NULL OR supplier_product_id IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS public.promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  promotion_type TEXT NOT NULL DEFAULT 'campaign',
  description TEXT,
  discount_type public.discount_type,
  discount_value NUMERIC(12, 2) CHECK (discount_value IS NULL OR discount_value >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status public.entity_status NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_promotions_dates CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at
  )
);

CREATE TABLE IF NOT EXISTS public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id UUID REFERENCES public.promotions(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  discount_type public.discount_type NOT NULL,
  discount_value NUMERIC(12, 2) NOT NULL CHECK (discount_value > 0),
  min_order_amount NUMERIC(12, 2) CHECK (min_order_amount IS NULL OR min_order_amount >= 0),
  max_discount_amount NUMERIC(12, 2) CHECK (max_discount_amount IS NULL OR max_discount_amount >= 0),
  usage_limit INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  per_customer_limit INTEGER CHECK (per_customer_limit IS NULL OR per_customer_limit > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  status public.entity_status NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_coupons_pct_cap CHECK (
    discount_type <> 'percentage' OR discount_value <= 100
  ),
  CONSTRAINT chk_coupons_dates CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at
  )
);

CREATE TABLE IF NOT EXISTS public.coupon_eligibilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id UUID NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE CASCADE,
  brand_id UUID REFERENCES public.brands(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_coupon_elig_single_target CHECK (
    num_nonnulls(product_id, category_id, brand_id) = 1
  )
);


-- ============================================================================
-- SECTION 10: CUSTOMERS & ADDRESSES (ADMIN-ONLY RECORDS IN PHASE 1)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  status public.entity_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  label TEXT,
  recipient_name TEXT NOT NULL,
  phone TEXT,
  address_line1 TEXT NOT NULL,
  address_line2 TEXT,
  city TEXT NOT NULL,
  district TEXT,
  state TEXT NOT NULL DEFAULT 'Karnataka',
  pincode TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 11: ORDERS, ORDER ITEMS (IMMUTABLE SNAPSHOTS) & SUPPLIER FULFILMENT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name_snapshot TEXT NOT NULL,
  customer_email_snapshot TEXT,
  customer_phone_snapshot TEXT,
  shipping_address_snapshot JSONB NOT NULL,
  billing_address_snapshot JSONB,
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  shipping_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (grand_total_amount >= 0),
  coupon_code_snapshot TEXT,
  order_status public.order_status NOT NULL DEFAULT 'pending_review',
  payment_status public.payment_status NOT NULL DEFAULT 'unpaid',
  internal_notes TEXT,
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  variant_title_snapshot TEXT,
  brand_name_snapshot TEXT,
  sku_snapshot TEXT NOT NULL,
  supplier_name_snapshot TEXT,
  supplier_sku_snapshot TEXT,
  supplier_cost_snapshot NUMERIC(12, 2) CHECK (supplier_cost_snapshot IS NULL OR supplier_cost_snapshot >= 0),
  mrp_snapshot NUMERIC(12, 2) CHECK (mrp_snapshot IS NULL OR mrp_snapshot >= 0),
  unit_selling_price_snapshot NUMERIC(12, 2) NOT NULL CHECK (unit_selling_price_snapshot >= 0),
  discount_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_snapshot >= 0),
  tax_classification_snapshot TEXT,
  tax_components_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  tax_amount_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount_snapshot >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total_amount NUMERIC(12, 2) NOT NULL CHECK (line_total_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_fulfilments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name_snapshot TEXT NOT NULL,
  fulfilment_status public.fulfilment_status NOT NULL DEFAULT 'pending',
  supplier_reference TEXT,
  forwarded_at TIMESTAMPTZ,
  forwarded_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status public.order_status,
  new_status public.order_status NOT NULL,
  reason TEXT NOT NULL,
  changed_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  request_type public.order_request_type NOT NULL,
  status public.order_request_status NOT NULL DEFAULT 'pending',
  reason TEXT NOT NULL,
  requested_amount NUMERIC(12, 2) CHECK (requested_amount IS NULL OR requested_amount >= 0),
  resolution_notes TEXT,
  handled_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 12: PAYMENT & REFUND STATUS RECORDS (NO GATEWAY INTEGRATION)
-- ============================================================================
-- Note: Record-only tracking. Never store raw card numbers, CVV, or secrets.

CREATE TABLE IF NOT EXISTS public.order_payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  payment_method_label TEXT,
  payment_status public.payment_status NOT NULL,
  reference_number TEXT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  is_refund BOOLEAN NOT NULL DEFAULT false,
  reason TEXT,
  recorded_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 13: SHIPPING SETTINGS, SERVICEABLE PINS & TRACKING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.shipping_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key BOOLEAN NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  is_configured BOOLEAN NOT NULL DEFAULT false,
  default_pricing_model TEXT,
  flat_rate_inr NUMERIC(12, 2) CHECK (flat_rate_inr IS NULL OR flat_rate_inr >= 0),
  free_shipping_threshold_inr NUMERIC(12, 2) CHECK (free_shipping_threshold_inr IS NULL OR free_shipping_threshold_inr >= 0),
  split_shipment_policy TEXT,
  courier_notes TEXT,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.serviceable_pincodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pincode TEXT NOT NULL UNIQUE,
  area_name TEXT,
  city TEXT,
  district TEXT,
  state TEXT NOT NULL DEFAULT 'Karnataka',
  delivery_charge_override NUMERIC(12, 2) CHECK (delivery_charge_override IS NULL OR delivery_charge_override >= 0),
  estimated_days_label TEXT,
  is_serviceable BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_pincode_format CHECK (pincode ~ '^[0-9]{6}$')
);

CREATE TABLE IF NOT EXISTS public.shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  fulfilment_id UUID REFERENCES public.order_fulfilments(id) ON DELETE SET NULL,
  courier_name TEXT,
  tracking_number TEXT,
  tracking_url TEXT,
  shipment_status public.shipment_status NOT NULL DEFAULT 'label_created',
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shipment_tracking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  status_label TEXT NOT NULL,
  location TEXT,
  description TEXT,
  event_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 14: TAX CONFIGURATION & INVOICE SNAPSHOTS (INACTIVE BY DEFAULT)
-- ============================================================================
-- Important: Do NOT seed GSTIN, HSN codes, legal identity, or tax rates here.
--            All tax config remains unconfirmed/inactive until validated with
--            the owner and a qualified Indian tax professional.

CREATE TABLE IF NOT EXISTS public.tax_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key BOOLEAN NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  is_tax_configured BOOLEAN NOT NULL DEFAULT false,
  registration_status public.gst_registration_status NOT NULL DEFAULT 'unconfirmed',
  legal_business_name TEXT,
  trade_name TEXT,
  gstin TEXT,
  business_state TEXT,
  business_state_code TEXT,
  tax_professional_verified BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tax_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  hsn_sac_code TEXT,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tax_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_category_id UUID NOT NULL REFERENCES public.tax_categories(id) ON DELETE CASCADE,
  cgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (cgst_rate >= 0 AND cgst_rate <= 100),
  sgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (sgst_rate >= 0 AND sgst_rate <= 100),
  igst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (igst_rate >= 0 AND igst_rate <= 100),
  effective_from DATE NOT NULL,
  effective_to DATE,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_tax_rates_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE TABLE IF NOT EXISTS public.invoice_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key BOOLEAN NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  is_configured BOOLEAN NOT NULL DEFAULT false,
  invoice_prefix TEXT,
  next_sequence_number INTEGER NOT NULL DEFAULT 1 CHECK (next_sequence_number >= 1),
  seller_address TEXT,
  terms_and_conditions TEXT,
  footer_note TEXT,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  seller_legal_name_snapshot TEXT,
  seller_gstin_snapshot TEXT,
  seller_address_snapshot TEXT,
  buyer_name_snapshot TEXT NOT NULL,
  buyer_address_snapshot JSONB,
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  taxable_amount NUMERIC(12, 2) NOT NULL CHECK (taxable_amount >= 0),
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cgst_amount >= 0),
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (sgst_amount >= 0),
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (igst_amount >= 0),
  grand_total_amount NUMERIC(12, 2) NOT NULL CHECK (grand_total_amount >= 0),
  is_tax_invoice BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  order_item_id UUID REFERENCES public.order_items(id) ON DELETE SET NULL,
  description_snapshot TEXT NOT NULL,
  hsn_sac_snapshot TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_snapshot NUMERIC(12, 2) NOT NULL CHECK (unit_price_snapshot >= 0),
  taxable_amount NUMERIC(12, 2) NOT NULL CHECK (taxable_amount >= 0),
  cgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  igst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  igst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  line_total_amount NUMERIC(12, 2) NOT NULL CHECK (line_total_amount >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 15: BANNERS, STORE SETTINGS & NOTIFICATION LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot TEXT NOT NULL DEFAULT 'homepage_hero',
  title TEXT NOT NULL,
  subtitle TEXT,
  image_path TEXT,
  cta_label TEXT,
  cta_url TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_banners_dates CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at
  )
);

CREATE TABLE IF NOT EXISTS public.store_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key BOOLEAN NOT NULL DEFAULT true UNIQUE CHECK (singleton_key = true),
  store_name TEXT NOT NULL DEFAULT 'Yuva Mart',
  tagline TEXT NOT NULL DEFAULT 'Shop Smart. Live Better.',
  currency_code CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  primary_language TEXT NOT NULL DEFAULT 'English',
  support_email TEXT,
  support_phone TEXT,
  business_address TEXT,
  timezone TEXT,
  cod_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_by UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel TEXT NOT NULL,
  recipient_type TEXT NOT NULL,
  recipient_ref TEXT,
  event_type TEXT NOT NULL,
  subject TEXT,
  payload_summary TEXT,
  status public.notification_status NOT NULL DEFAULT 'logged',
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ============================================================================
-- SECTION 16: AUDIT LOGS & REPORTING SUPPORT
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.admin_profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity_table TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();


-- ============================================================================
-- SECTION 17: ADDITIONAL CONSTRAINTS, TRIGGERS & INDEXES
-- ============================================================================
DO $$ BEGIN
  ALTER TABLE public.products
    ADD CONSTRAINT fk_products_tax_category
    FOREIGN KEY (tax_category_id) REFERENCES public.tax_categories(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Partial unique indexes for primary product image & supplier product mapping
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_images_primary_per_product
  ON public.product_images (product_id)
  WHERE is_primary = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_products_product_only
  ON public.supplier_products (supplier_id, product_id)
  WHERE variant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_products_with_variant
  ON public.supplier_products (supplier_id, product_id, variant_id)
  WHERE variant_id IS NOT NULL;

-- Foreign key & lookup indexes
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON public.user_roles (role_id);

CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON public.categories (parent_id);
CREATE INDEX IF NOT EXISTS idx_categories_status_order ON public.categories (status, display_order);

CREATE INDEX IF NOT EXISTS idx_products_brand_id ON public.products (brand_id);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON public.products (status);
CREATE INDEX IF NOT EXISTS idx_products_created_at ON public.products (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_options_product_id ON public.product_options (product_id);
CREATE INDEX IF NOT EXISTS idx_product_option_values_option_id ON public.product_option_values (option_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON public.product_images (product_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_supplier_products_supplier_id ON public.supplier_products (supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_products_product_id ON public.supplier_products (product_id);
CREATE INDEX IF NOT EXISTS idx_supplier_products_variant_id ON public.supplier_products (variant_id);
CREATE INDEX IF NOT EXISTS idx_supplier_products_availability ON public.supplier_products (availability_status, last_checked_at);
CREATE INDEX IF NOT EXISTS idx_supplier_avail_hist_sp_id ON public.supplier_availability_history (supplier_product_id, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_price_history_product_id ON public.price_history (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_price_history_variant_id ON public.price_history (variant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_coupons_status_dates ON public.coupons (status, starts_at, ends_at);
CREATE INDEX IF NOT EXISTS idx_coupon_eligibilities_coupon_id ON public.coupon_eligibilities (coupon_id);

CREATE INDEX IF NOT EXISTS idx_customers_email ON public.customers (email);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);
CREATE INDEX IF NOT EXISTS idx_customer_addresses_customer_id ON public.customer_addresses (customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status_placed ON public.orders (order_status, placed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON public.orders (payment_status);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_supplier_id ON public.order_items (supplier_id);
CREATE INDEX IF NOT EXISTS idx_order_fulfilments_order_id ON public.order_fulfilments (order_id);
CREATE INDEX IF NOT EXISTS idx_order_fulfilments_supplier_id ON public.order_fulfilments (supplier_id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON public.order_status_history (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_requests_order_id ON public.order_requests (order_id, status);
CREATE INDEX IF NOT EXISTS idx_order_payment_records_order_id ON public.order_payment_records (order_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON public.shipments (order_id);
CREATE INDEX IF NOT EXISTS idx_shipment_tracking_events_shipment_id ON public.shipment_tracking_events (shipment_id, event_at DESC);

CREATE INDEX IF NOT EXISTS idx_tax_rates_category_dates ON public.tax_rates (tax_category_id, effective_from);
CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON public.invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON public.invoice_items (invoice_id);

CREATE INDEX IF NOT EXISTS idx_banners_slot_order ON public.banners (slot, display_order);
CREATE INDEX IF NOT EXISTS idx_notification_logs_order_created ON public.notification_logs (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_table, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- Attach updated_at triggers to all mutable tables
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_profiles', 'roles', 'user_roles', 'brands', 'categories',
    'products', 'product_options', 'product_variants', 'product_images',
    'suppliers', 'supplier_products', 'promotions', 'coupons',
    'customers', 'customer_addresses', 'orders', 'order_fulfilments',
    'order_requests', 'shipping_settings', 'serviceable_pincodes', 'shipments',
    'tax_settings', 'tax_categories', 'tax_rates', 'invoice_settings',
    'banners', 'store_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;


-- ============================================================================
-- SECTION 18: AUTHORIZATION HELPER FUNCTIONS & RLS ENABLEMENT
-- ============================================================================
-- Security note:
--   SECURITY DEFINER functions bypass RLS internally to inspect admin_profiles
--   and user_roles without causing infinite recursion in RLS policies.
--   search_path is pinned to public, pg_temp to prevent search_path hijacking.

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    JOIN public.user_roles ur ON ur.user_id = ap.id AND ur.is_active = true
    JOIN public.roles r ON r.id = ur.role_id AND r.is_active = true
    WHERE ap.id = auth.uid()
      AND ap.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_owner_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    JOIN public.user_roles ur ON ur.user_id = ap.id AND ur.is_active = true
    JOIN public.roles r ON r.id = ur.role_id AND r.is_active = true AND r.code = 'owner_admin'
    WHERE ap.id = auth.uid()
      AND ap.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_owner_admin() OR EXISTS (
    SELECT 1
    FROM public.admin_profiles ap
    JOIN public.user_roles ur ON ur.user_id = ap.id AND ur.is_active = true
    JOIN public.roles r ON r.id = ur.role_id AND r.is_active = true
    JOIN public.role_permissions rp ON rp.role_id = r.id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ap.id = auth.uid()
      AND ap.is_active = true
      AND p.code = p_permission_code
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_permission(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT) TO authenticated;

-- Enable Row-Level Security on EVERY client-accessible table
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_profiles', 'roles', 'permissions', 'role_permissions', 'user_roles',
    'brands', 'categories', 'products', 'product_options', 'product_option_values',
    'product_variants', 'variant_option_values', 'product_images',
    'suppliers', 'supplier_products', 'supplier_availability_history',
    'price_history', 'promotions', 'coupons', 'coupon_eligibilities',
    'customers', 'customer_addresses',
    'orders', 'order_items', 'order_fulfilments', 'order_status_history',
    'order_requests', 'order_payment_records',
    'shipping_settings', 'serviceable_pincodes', 'shipments', 'shipment_tracking_events',
    'tax_settings', 'tax_categories', 'tax_rates', 'invoice_settings',
    'invoices', 'invoice_items',
    'banners', 'store_settings', 'notification_logs', 'audit_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
  END LOOP;
END $$;


-- ============================================================================
-- SECTION 19: TABLE POLICIES & GRANTS
-- ============================================================================
-- Least-privilege baseline:
--   - Anonymous users (anon) have ZERO access to any table in Phase 1.
--   - Authenticated non-admin users have ZERO access to any table in Phase 1.
--   - Active admins/owner_admin access tables strictly through RLS policies.
--   - audit_logs allows SELECT and INSERT only (append-only).

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- Grant authenticated baseline table privileges (RLS still enforces row-level rules)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'admin_profiles', 'roles', 'permissions', 'role_permissions', 'user_roles',
    'brands', 'categories', 'products', 'product_options', 'product_option_values',
    'product_variants', 'variant_option_values', 'product_images',
    'suppliers', 'supplier_products', 'supplier_availability_history',
    'price_history', 'promotions', 'coupons', 'coupon_eligibilities',
    'customers', 'customer_addresses',
    'orders', 'order_items', 'order_fulfilments', 'order_status_history',
    'order_requests', 'order_payment_records',
    'shipping_settings', 'serviceable_pincodes', 'shipments', 'shipment_tracking_events',
    'tax_settings', 'tax_categories', 'tax_rates', 'invoice_settings',
    'invoices', 'invoice_items',
    'banners', 'store_settings', 'notification_logs'
  ]
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated;', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT ON public.audit_logs TO authenticated;

-- 19.1 Identity & RBAC Policies
DROP POLICY IF EXISTS admin_profiles_select_admin ON public.admin_profiles;
CREATE POLICY admin_profiles_select_admin ON public.admin_profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() AND public.is_active_admin() OR public.is_owner_admin());

DROP POLICY IF EXISTS admin_profiles_update_owner ON public.admin_profiles;
CREATE POLICY admin_profiles_update_owner ON public.admin_profiles
  FOR UPDATE TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS admin_profiles_insert_owner ON public.admin_profiles;
CREATE POLICY admin_profiles_insert_owner ON public.admin_profiles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS roles_select_admin ON public.roles;
CREATE POLICY roles_select_admin ON public.roles
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS roles_manage_owner ON public.roles;
CREATE POLICY roles_manage_owner ON public.roles
  FOR ALL TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS permissions_select_admin ON public.permissions;
CREATE POLICY permissions_select_admin ON public.permissions
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS role_permissions_select_admin ON public.role_permissions;
CREATE POLICY role_permissions_select_admin ON public.role_permissions
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS role_permissions_manage_owner ON public.role_permissions;
CREATE POLICY role_permissions_manage_owner ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

DROP POLICY IF EXISTS user_roles_select_admin ON public.user_roles;
CREATE POLICY user_roles_select_admin ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.is_active_admin() OR public.is_owner_admin());

DROP POLICY IF EXISTS user_roles_manage_owner ON public.user_roles;
CREATE POLICY user_roles_manage_owner ON public.user_roles
  FOR ALL TO authenticated
  USING (public.is_owner_admin())
  WITH CHECK (public.is_owner_admin());

-- 19.2 Admin-Only Operational Table Policies
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'brands', 'categories', 'products', 'product_options', 'product_option_values',
    'product_variants', 'variant_option_values', 'product_images',
    'suppliers', 'supplier_products', 'supplier_availability_history',
    'price_history', 'promotions', 'coupons', 'coupon_eligibilities',
    'customers', 'customer_addresses',
    'orders', 'order_items', 'order_fulfilments', 'order_status_history',
    'order_requests', 'order_payment_records',
    'shipping_settings', 'serviceable_pincodes', 'shipments', 'shipment_tracking_events',
    'tax_settings', 'tax_categories', 'tax_rates', 'invoice_settings',
    'invoices', 'invoice_items',
    'banners', 'store_settings', 'notification_logs'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_admin_all ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY %I_admin_all ON public.%I FOR ALL TO authenticated USING (public.is_active_admin()) WITH CHECK (public.is_active_admin());',
      t, t
    );
  END LOOP;
END $$;

-- 19.3 Audit Logs (SELECT + INSERT only for active admins; NO UPDATE/DELETE)
DROP POLICY IF EXISTS audit_logs_select_admin ON public.audit_logs;
CREATE POLICY audit_logs_select_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_active_admin());

DROP POLICY IF EXISTS audit_logs_insert_admin ON public.audit_logs;
CREATE POLICY audit_logs_insert_admin ON public.audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_admin());


-- ============================================================================
-- SECTION 20: STORAGE BUCKET & STORAGE POLICIES
-- ============================================================================
-- Decision: product-images allows public READ (ready for product imagery URLs)
--           while INSERT/UPDATE/DELETE remain strictly admin-only.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MiB per file
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS product_images_public_read ON storage.objects;
CREATE POLICY product_images_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS product_images_admin_insert ON storage.objects;
CREATE POLICY product_images_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND public.is_active_admin());

DROP POLICY IF EXISTS product_images_admin_update ON storage.objects;
CREATE POLICY product_images_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_active_admin())
  WITH CHECK (bucket_id = 'product-images' AND public.is_active_admin());

DROP POLICY IF EXISTS product_images_admin_delete ON storage.objects;
CREATE POLICY product_images_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'product-images' AND public.is_active_admin());


-- ============================================================================
-- SECTION 21: IDEMPOTENT INITIAL SEED RECORDS
-- ============================================================================
-- 21.1 Roles (owner_admin active; future staff roles inactive until approved)
INSERT INTO public.roles (code, name, description, is_system, is_active)
VALUES
  ('owner_admin', 'Owner / Super Admin', 'Full store owner and administrative access.', true, true),
  ('order_manager', 'Order Management (Future)', 'Future staff role — inactive pending owner approval.', true, false),
  ('product_manager', 'Product Management (Future)', 'Future staff role — inactive pending owner approval.', true, false),
  ('customer_support', 'Customer Support (Future)', 'Future staff role — inactive pending owner approval.', true, false),
  ('finance_manager', 'Finance (Future)', 'Future staff role — inactive pending owner approval.', true, false)
ON CONFLICT (code) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_system = EXCLUDED.is_system;

-- 21.2 Base Permissions
INSERT INTO public.permissions (code, module, description)
VALUES
  ('dashboard.view', 'dashboard', 'View admin overview and DB-derived metrics'),
  ('catalog.manage', 'catalog', 'Manage categories, brands, products, variants, and images'),
  ('suppliers.manage', 'suppliers', 'Manage suppliers, mappings, and supplier availability'),
  ('pricing.manage', 'pricing', 'Manage product/variant pricing and view price history'),
  ('promotions.manage', 'promotions', 'Manage promotions, coupons, and banners'),
  ('orders.manage', 'orders', 'View orders, record fulfilment/tracking, and manage requests'),
  ('customers.view', 'customers', 'View admin customer records'),
  ('settings.manage', 'settings', 'Manage store, tax, shipping, and invoice settings'),
  ('audit.view', 'audit', 'View append-only audit and notification logs'),
  ('staff.manage', 'staff', 'Manage admin/staff role assignments (owner-only)')
ON CONFLICT (code) DO UPDATE
SET
  module = EXCLUDED.module,
  description = EXCLUDED.description;

-- Map all base permissions to owner_admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.code = 'owner_admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 21.3 Confirmed 10 Main Categories & 29 Subcategories (Idempotent)
WITH main_cats(name, slug, display_order) AS (
  VALUES
    ('Electronics', 'electronics', 1),
    ('Fashion', 'fashion', 2),
    ('Home & Kitchen', 'home-and-kitchen', 3),
    ('Beauty', 'beauty', 4),
    ('Sports & Fitness', 'sports-and-fitness', 5),
    ('Grocery', 'grocery', 6),
    ('Toys & Games', 'toys-and-games', 7),
    ('Books & Stationery', 'books-and-stationery', 8),
    ('Automotive', 'automotive', 9),
    ('Bags & Accessories', 'bags-and-accessories', 10)
)
INSERT INTO public.categories (parent_id, name, slug, display_order, status)
SELECT NULL, mc.name, mc.slug, mc.display_order, 'active'::public.entity_status
FROM main_cats mc
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  display_order = EXCLUDED.display_order;

WITH sub_cats(parent_slug, name, slug, display_order) AS (
  VALUES
    -- Electronics
    ('electronics', 'Mobiles', 'electronics-mobiles', 1),
    ('electronics', 'Laptops', 'electronics-laptops', 2),
    ('electronics', 'Headphones', 'electronics-headphones', 3),
    ('electronics', 'Accessories', 'electronics-accessories', 4),
    -- Fashion
    ('fashion', 'Men''s Wear', 'fashion-mens-wear', 1),
    ('fashion', 'Women''s Wear', 'fashion-womens-wear', 2),
    ('fashion', 'Kids'' Wear', 'fashion-kids-wear', 3),
    ('fashion', 'Footwear', 'fashion-footwear', 4),
    -- Home & Kitchen
    ('home-and-kitchen', 'Appliances', 'home-kitchen-appliances', 1),
    ('home-and-kitchen', 'Cookware', 'home-kitchen-cookware', 2),
    ('home-and-kitchen', 'Home Decor', 'home-kitchen-home-decor', 3),
    -- Beauty
    ('beauty', 'Skincare', 'beauty-skincare', 1),
    ('beauty', 'Haircare', 'beauty-haircare', 2),
    ('beauty', 'Grooming Products', 'beauty-grooming-products', 3),
    -- Sports & Fitness
    ('sports-and-fitness', 'Gym Equipment', 'sports-fitness-gym-equipment', 1),
    ('sports-and-fitness', 'Sports Accessories', 'sports-fitness-sports-accessories', 2),
    -- Grocery
    ('grocery', 'Snacks', 'grocery-snacks', 1),
    ('grocery', 'Beverages', 'grocery-beverages', 2),
    ('grocery', 'Daily Essentials', 'grocery-daily-essentials', 3),
    -- Toys & Games
    ('toys-and-games', 'Educational Toys', 'toys-games-educational-toys', 1),
    ('toys-and-games', 'Games', 'toys-games-games', 2),
    -- Books & Stationery
    ('books-and-stationery', 'Books', 'books-stationery-books', 1),
    ('books-and-stationery', 'Notebooks', 'books-stationery-notebooks', 2),
    ('books-and-stationery', 'Office Supplies', 'books-stationery-office-supplies', 3),
    -- Automotive
    ('automotive', 'Bike Accessories', 'automotive-bike-accessories', 1),
    ('automotive', 'Car Accessories', 'automotive-car-accessories', 2),
    -- Bags & Accessories
    ('bags-and-accessories', 'Backpacks', 'bags-accessories-backpacks', 1),
    ('bags-and-accessories', 'Handbags', 'bags-accessories-handbags', 2),
    ('bags-and-accessories', 'Wallets', 'bags-accessories-wallets', 3)
)
INSERT INTO public.categories (parent_id, name, slug, display_order, status)
SELECT p.id, sc.name, sc.slug, sc.display_order, 'active'::public.entity_status
FROM sub_cats sc
JOIN public.categories p ON p.slug = sc.parent_slug
ON CONFLICT (slug) DO UPDATE
SET
  parent_id = EXCLUDED.parent_id,
  name = EXCLUDED.name,
  display_order = EXCLUDED.display_order;

-- 21.4 Neutral Singleton Settings (Legal/Tax/Shipping/Contact left blank/inactive)
INSERT INTO public.store_settings (
  singleton_key, store_name, tagline, currency_code, currency_symbol, primary_language, cod_enabled
)
VALUES (
  true, 'Yuva Mart', 'Shop Smart. Live Better.', 'INR', '₹', 'English', false
)
ON CONFLICT (singleton_key) DO NOTHING;

INSERT INTO public.tax_settings (singleton_key, is_tax_configured, registration_status, tax_professional_verified)
VALUES (true, false, 'unconfirmed', false)
ON CONFLICT (singleton_key) DO NOTHING;

INSERT INTO public.invoice_settings (singleton_key, is_configured, next_sequence_number)
VALUES (true, false, 1)
ON CONFLICT (singleton_key) DO NOTHING;

INSERT INTO public.shipping_settings (singleton_key, is_configured)
VALUES (true, false)
ON CONFLICT (singleton_key) DO NOTHING;


-- ============================================================================
-- SECTION 22: OWNER-ONLY ADMIN BOOTSTRAP INSTRUCTIONS (MANUAL STEP)
-- ============================================================================
-- DO NOT enable public signup or "first user becomes admin" triggers.
-- After running Sections 1–21 above:
--   1. Open Supabase Dashboard -> Authentication -> Users -> Add user -> Create
--      new user (enter owner email and strong password, confirm user).
--   2. Copy the newly created User UID (UUID).
--   3. Replace '<ACTUAL_OWNER_AUTH_UUID>' below and run ONLY this DO block in
--      Supabase SQL Editor:
--
-- DO $$
-- DECLARE
--   v_owner_id UUID := '<ACTUAL_OWNER_AUTH_UUID>';
--   v_owner_email TEXT;
--   v_role_id UUID;
-- BEGIN
--   SELECT email INTO v_owner_email FROM auth.users WHERE id = v_owner_id;
--   IF v_owner_email IS NULL THEN
--     RAISE EXCEPTION 'Auth user % not found in auth.users.', v_owner_id;
--   END IF;
--
--   INSERT INTO public.admin_profiles (id, email, full_name, is_active)
--   VALUES (v_owner_id, v_owner_email, 'Yuva Mart Owner', true)
--   ON CONFLICT (id) DO UPDATE
--   SET email = EXCLUDED.email, is_active = true;
--
--   SELECT id INTO v_role_id FROM public.roles WHERE code = 'owner_admin';
--   INSERT INTO public.user_roles (user_id, role_id, assigned_by, is_active)
--   VALUES (v_owner_id, v_role_id, v_owner_id, true)
--   ON CONFLICT (user_id, role_id) DO UPDATE
--   SET is_active = true;
-- END $$;


-- ============================================================================
-- SECTION 23: VERIFICATION QUERIES & EXPECTED OUTCOMES
-- ============================================================================
-- Run these read-only queries after executing the script to verify setup:

-- 1. Verify all public tables exist and have RLS enabled (expect 42 tables, all rowsecurity = true)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Verify policies on public tables and storage.objects
SELECT schemaname, tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
ORDER BY schemaname, tablename, policyname;

-- 3. Verify seeded categories (expect 10 main categories, 29 subcategories, 39 total)
SELECT
  COUNT(*) FILTER (WHERE parent_id IS NULL) AS main_categories,
  COUNT(*) FILTER (WHERE parent_id IS NOT NULL) AS subcategories,
  COUNT(*) AS total_categories
FROM public.categories;

-- 4. Verify seeded roles and owner_admin permission count (expect 5 roles, 10 permissions)
SELECT r.code, r.is_active, COUNT(rp.permission_id) AS assigned_permissions
FROM public.roles r
LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
GROUP BY r.code, r.is_active
ORDER BY r.code;

-- 5. Verify triggers and indexes
SELECT event_object_table AS table_name, trigger_name
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;

SELECT tablename, indexname
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;

-- 6. Verify Storage bucket (expect product-images, public = true)
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'product-images';

-- 7. Verify neutral singleton settings (tax_configured = false, shipping configured = false)
SELECT store_name, tagline, currency_code, primary_language, cod_enabled FROM public.store_settings;
SELECT is_tax_configured, registration_status, tax_professional_verified FROM public.tax_settings;
SELECT is_configured, next_sequence_number FROM public.invoice_settings;
SELECT is_configured FROM public.shipping_settings;
