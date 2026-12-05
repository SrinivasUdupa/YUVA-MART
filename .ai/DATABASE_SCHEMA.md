# Database Schema
- **Phase 1 (`database_setup.sql`):** Executed by owner in Supabase (42 RLS-enabled tables, 39 seeded categories/subcategories, `owner_admin` bootstrapped, `product-images` bucket active).
- **Phase 2 (`phase2_customer_migration.sql`):** Generated, **awaiting owner execution** in Supabase SQL Editor.

## Phase 2 Additive Schema (`phase2_customer_migration.sql`)
1. **New Tables (7 tables, all RLS-enabled):**
   - `carts`, `cart_items` (unique product/variant lines, quantity 1–50)
   - `wishlists`, `wishlist_items` (unique product/variant lines)
   - `product_reviews` (rating 1–5, `is_verified_purchase`, `moderation_status`: `pending`/`approved`/`rejected`, unique `(product_id, customer_id)`)
   - `support_requests` (`customer_id` nullable, `order_number`, `name`, `email`, `subject`, `message`, `status`)
   - `newsletter_subscribers` (`email` unique, `consent_accepted`, `is_active`)
2. **Scoped Public & Customer RLS Policies:**
   - Public `SELECT` strictly limited to `status = 'active'` on `brands`, `categories`, `products`, `product_variants`, `product_options`, `product_option_values`, `variant_option_values`, `product_images`, schedule-active `banners`/`promotions`, `serviceable_pincodes`, and `moderation_status = 'approved'` on `product_reviews`.
   - Customer self-service CRUD strictly scoped via `auth_user_id = auth.uid()` and `public.current_customer_id()` on `customers`, `customer_addresses`, `carts`, `cart_items`, `wishlists`, `wishlist_items`; read-only self-service `SELECT` on `orders`, `order_items`, `order_status_history`, `shipments`, `shipment_tracking_events`, `order_requests`.
   - `suppliers`, `supplier_products` (`wholesale_cost`), `admin_profiles`, `roles`, `user_roles`, and `audit_logs` remain strictly inaccessible to `anon` and customers.
3. **Trusted `SECURITY DEFINER` RPCs (`SET search_path = public, pg_temp`):**
   - `get_public_store_config()`, `get_public_product_availability(uuid[])`, `get_public_product_ratings(uuid[])`, `get_public_active_coupons()`, `check_pincode_serviceability(text)`, `validate_coupon_and_calculate_quote(jsonb, text, text, text)`, `place_customer_order(...)` (sets `payment_status = 'pending'`, writes immutable `order_items` snapshots + `supplier_cost_snapshot`, increments coupon `used_count`, clears DB cart), `lookup_guest_order(text, text)`, `submit_product_review(...)`, `submit_customer_order_request(...)`.
4. **Rollback Strategy:** All Phase 2 tables/functions/policies are purely additive and can be dropped independently without altering Phase 1 tables or data.
