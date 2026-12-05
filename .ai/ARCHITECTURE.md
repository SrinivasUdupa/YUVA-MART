# Architecture
Status: Phase 1 Admin Panel + Phase 2 Customer Storefront implemented in a single React + Vite + Tailwind CSS + Supabase codebase.

## Route & Security Separation (`src/App.jsx`)
- **Customer Storefront (`/*` wrapped in `StorefrontLayout`, `CustomerAuthProvider`, `CartProvider`, `WishlistProvider`, `RecentlyViewedProvider`):**
  - Public: `/`, `/shop`, `/category/:slug`, `/search`, `/product/:slug`, `/cart`, `/wishlist`, `/checkout` (guest & authenticated), `/login`, `/register`, `/forgot-password`, `/reset-password`, `/track-order`, `/support`, `/policies/:type`.
  - Customer Protected (`CustomerProtectedRoute`): `/account`, `/account/orders/:id`.
- **Admin Panel (Lazy-loaded, `/admin/login` & `/admin/*` wrapped in `ProtectedRoute` + `AdminLayout`):**
  - Completely preserved Phase 1 admin routes; customer accounts cannot pass `isAuthorizedAdmin` (`admin_profiles` + `user_roles`).
- **Storefront Service & Context Layer:**
  - `src/services/storefrontService.js` — active-only catalogue queries, safe `SECURITY DEFINER` RPC calls (`get_public_store_config`, `get_public_product_availability`, `get_public_product_ratings`, `get_public_active_coupons`, `check_pincode_serviceability`, `validate_coupon_and_calculate_quote`, `place_customer_order`, `lookup_guest_order`, `submit_product_review`, `submit_customer_order_request`), customer addresses, orders, support, and newsletter.
  - `src/components/storefront/` — `StorefrontLayout`, `ProductCard`, `QuickViewModal`, `CartDrawer`, `CustomerProtectedRoute`.
