# Database Schema
- **Phase 1 (`database_setup.sql`):** Executed by owner in Supabase (42 RLS-enabled tables).
- **Phase 2 (`phase2_customer_migration.sql` & `phase2_checkout_payment_fix.sql`):** Executed in Supabase (`validate_coupon_and_calculate_quote` fixed; `demo_success` + `place_customer_order` live).
- **Phase 3 (`phase3_complete_migration.sql`):** Generated, **awaiting owner execution** in Supabase SQL Editor.

## Phase 3 Additive Schema (`phase3_complete_migration.sql`)
1. **Enum Extension (Step 1 standalone):**
   - `ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'paid_test';`
2. **Orders & Payment Records (`orders`, `order_payment_records`):**
   - `orders`: `idempotency_key` (unique partial index), `payment_mode`, `payment_method`, `razorpay_order_id` (unique partial index), `razorpay_payment_id`, `transaction_reference`, `cod_charge_amount`.
   - `order_payment_records`: `payment_mode`, `payment_method`, `gateway_provider`, `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature_verified`, `webhook_event_id` (unique partial index), `metadata`.
3. **Settings & Tax Extensions:**
   - `store_settings`: `cod_min_order_inr`, `cod_max_order_inr`, `cod_charge_inr`, `razorpay_mode` (`'test' | 'live'`).
   - `serviceable_pincodes`: `cod_allowed`.
   - `tax_settings`: `tax_pricing_mode` (`'exclusive' | 'inclusive'`), `shipping_tax_enabled`, `shipping_tax_rate`.
   - `product_variants`: `tax_category_id`.
   - `invoices`: `shipping_amount`, `cod_charge_amount`, plus customer read-only RLS policies on `invoices` and `invoice_items`.
4. **Updated & New `SECURITY DEFINER` RPCs:**
   - `get_public_store_config()`, `validate_coupon_and_calculate_quote(jsonb, text, text, text, text)` (inclusive/exclusive GST, CGST/SGST/IGST, shipping GST, COD rules/fee), `place_customer_order(...)`, `get_order_payment_status(uuid, text)`, `generate_order_invoice(uuid)`.
5. **Rollback:** All columns are additive with safe defaults; functions can be restored to Phase 2 definitions independently.
