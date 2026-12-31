-- ============================================================================
-- YUVA MART – PHASE 4 MIGRATION: PAYMENTS, REFUNDS, UTGST/CESS & CREDIT NOTES
-- Target path: supabase/migrations/phase4_payments_gst_invoices.sql
--
-- EXECUTION INSTRUCTIONS (Supabase Dashboard -> SQL Editor):
--   STEP 1 (Run each ALTER TYPE statement ALONE first):
--     ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'authorized';
--     ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'cancelled';
--   STEP 2: Run everything from "-- STEP 2" below to the end of the file.
-- ============================================================================

-- ============================================================================
-- STEP 2: ADDITIVE SCHEMA & TRUSTED RPCs
-- ============================================================================

-- 1. Tax Rates: optional UTGST & Cess rates
ALTER TABLE public.tax_rates
  ADD COLUMN IF NOT EXISTS utgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (utgst_rate >= 0 AND utgst_rate <= 100),
  ADD COLUMN IF NOT EXISTS cess_rate NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (cess_rate >= 0 AND cess_rate <= 100);

-- 2. Orders & Invoices: B2B GSTIN, Place of Supply, UTGST, Cess, Credit Notes
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_gstin TEXT;

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS customer_gstin TEXT,
  ADD COLUMN IF NOT EXISTS place_of_supply TEXT,
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS cess_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cess_amount >= 0),
  ADD COLUMN IF NOT EXISTS is_credit_note BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS parent_invoice_id UUID REFERENCES public.invoices(id) ON DELETE SET NULL;

ALTER TABLE public.invoice_items
  ADD COLUMN IF NOT EXISTS utgst_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS utgst_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (utgst_amount >= 0),
  ADD COLUMN IF NOT EXISTS cess_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cess_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cess_amount >= 0);

-- 3. Update generate_order_invoice to capture place_of_supply & customer_gstin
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
  v_utgst_sum NUMERIC(12, 2) := 0;
  v_cess_sum NUMERIC(12, 2) := 0;
  v_oi RECORD;
  v_items_json JSONB := '[]'::jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF auth.role() <> 'service_role'
     AND NOT public.is_active_admin()
     AND NOT (v_uid IS NOT NULL AND v_order.customer_id = public.current_customer_id()) THEN
    RAISE EXCEPTION 'Unauthorized: you do not have permission to access or generate an invoice for this order.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_existing
  FROM public.invoices
  WHERE order_id = p_order_id AND is_credit_note = false
  LIMIT 1;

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
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'igst_amount')::numeric, 0)), 0),
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'utgst_amount')::numeric, 0)), 0),
    COALESCE(SUM(COALESCE((oi.tax_components_snapshot->>'cess_amount')::numeric, 0)), 0)
  INTO v_taxable_sum, v_cgst_sum, v_sgst_sum, v_igst_sum, v_utgst_sum, v_cess_sum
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
    customer_gstin,
    place_of_supply,
    currency,
    subtotal_amount,
    discount_amount,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    utgst_amount,
    cess_amount,
    shipping_amount,
    cod_charge_amount,
    grand_total_amount,
    is_tax_invoice,
    is_credit_note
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
    v_order.customer_gstin,
    COALESCE(v_order.shipping_address_snapshot->>'state', v_tax_cfg.business_state, 'Karnataka'),
    'INR',
    v_order.subtotal_amount,
    v_order.discount_amount,
    v_taxable_sum,
    v_cgst_sum,
    v_sgst_sum,
    v_igst_sum,
    v_utgst_sum,
    v_cess_sum,
    v_order.shipping_amount,
    COALESCE(v_order.cod_charge_amount, 0),
    v_order.grand_total_amount,
    v_is_tax_inv,
    false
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
      utgst_rate,
      utgst_amount,
      cess_rate,
      cess_amount,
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
      COALESCE((v_oi.tax_components_snapshot->>'utgst_rate')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'utgst_amount')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'cess_rate')::numeric, 0),
      COALESCE((v_oi.tax_components_snapshot->>'cess_amount')::numeric, 0),
      v_oi.line_total_amount
    );
  END LOOP;

  SELECT * INTO v_existing FROM public.invoices WHERE id = v_invoice_id;
  SELECT COALESCE(jsonb_agg(row_to_json(ii)), '[]'::jsonb) INTO v_items_json
  FROM public.invoice_items ii WHERE ii.invoice_id = v_invoice_id;

  RETURN row_to_json(v_existing)::jsonb || jsonb_build_object('items', v_items_json, 'already_exists', false);
END;
$$;

-- 4. Credit Note Generation RPC for verified refunds
CREATE OR REPLACE FUNCTION public.generate_credit_note(
  p_order_id UUID,
  p_refund_amount NUMERIC,
  p_reason TEXT DEFAULT 'Order refund'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parent public.invoices%ROWTYPE;
  v_inv_cfg public.invoice_settings%ROWTYPE;
  v_cn_number TEXT;
  v_cn_id UUID;
  v_ratio NUMERIC(12, 6) := 1;
  v_result JSONB;
BEGIN
  IF auth.role() <> 'service_role' AND NOT public.is_active_admin() THEN
    RAISE EXCEPTION 'Unauthorized: admin or service_role required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_parent
  FROM public.invoices
  WHERE order_id = p_order_id AND is_credit_note = false
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_inv_cfg FROM public.invoice_settings WHERE singleton_key = true FOR UPDATE;
  v_cn_number := 'CN-' || COALESCE(NULLIF(trim(COALESCE(v_inv_cfg.invoice_prefix, '')), ''), 'YM-INV-')
    || LPAD(COALESCE(v_inv_cfg.next_sequence_number, 1)::text, 5, '0');

  IF v_inv_cfg.id IS NOT NULL THEN
    UPDATE public.invoice_settings
    SET next_sequence_number = COALESCE(next_sequence_number, 1) + 1
    WHERE id = v_inv_cfg.id;
  END IF;

  IF v_parent.grand_total_amount > 0 THEN
    v_ratio := LEAST(1, GREATEST(0, p_refund_amount / v_parent.grand_total_amount));
  END IF;

  INSERT INTO public.invoices (
    order_id,
    invoice_number,
    issue_date,
    seller_legal_name_snapshot,
    seller_gstin_snapshot,
    seller_address_snapshot,
    buyer_name_snapshot,
    buyer_address_snapshot,
    customer_gstin,
    place_of_supply,
    currency,
    subtotal_amount,
    discount_amount,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    utgst_amount,
    cess_amount,
    shipping_amount,
    cod_charge_amount,
    grand_total_amount,
    is_tax_invoice,
    is_credit_note,
    parent_invoice_id
  )
  VALUES (
    v_parent.order_id,
    v_cn_number,
    CURRENT_DATE,
    v_parent.seller_legal_name_snapshot,
    v_parent.seller_gstin_snapshot,
    v_parent.seller_address_snapshot,
    v_parent.buyer_name_snapshot,
    v_parent.buyer_address_snapshot,
    v_parent.customer_gstin,
    v_parent.place_of_supply,
    'INR',
    ROUND(v_parent.subtotal_amount * v_ratio, 2),
    ROUND(v_parent.discount_amount * v_ratio, 2),
    ROUND(v_parent.taxable_amount * v_ratio, 2),
    ROUND(v_parent.cgst_amount * v_ratio, 2),
    ROUND(v_parent.sgst_amount * v_ratio, 2),
    ROUND(v_parent.igst_amount * v_ratio, 2),
    ROUND(v_parent.utgst_amount * v_ratio, 2),
    ROUND(v_parent.cess_amount * v_ratio, 2),
    0,
    0,
    ROUND(p_refund_amount, 2),
    v_parent.is_tax_invoice,
    true,
    v_parent.id
  )
  RETURNING id INTO v_cn_id;

  SELECT row_to_json(i)::jsonb INTO v_result FROM public.invoices i WHERE i.id = v_cn_id;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_order_invoice(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_order_invoice(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_credit_note(UUID, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_credit_note(UUID, NUMERIC, TEXT) TO authenticated, service_role;

-- ============================================================================
-- ROLLBACK CONSIDERATIONS:
-- All new columns are nullable or carry safe defaults. To revert, drop the
-- added columns/functions cleanly. Enum values ('authorized', 'cancelled')
-- remain harmless on public.payment_status.
-- ============================================================================
