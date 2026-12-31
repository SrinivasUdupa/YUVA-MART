# Architecture
Status: Phase 1 Admin Panel + Phase 2 Customer Storefront + Phase 3 (Step 8) Razorpay Serverless API, COD, GST, Invoices & Shipping Settings.

## Route & Security Separation (`src/App.jsx`)
- **Customer Storefront (`/*` wrapped in `StorefrontLayout`, `CustomerAuthProvider`, `CartProvider`, `WishlistProvider`, `RecentlyViewedProvider`):**
  - Public: `/`, `/shop`, `/category/:slug`, `/search`, `/product/:slug`, `/cart`, `/wishlist`, `/checkout`, `/payment/success`, `/payment/failure`, `/login`, `/register`, `/auth/callback`, `/forgot-password`, `/reset-password`, `/track-order`, `/support`, `/policies/:type`.
  - Customer Protected (`CustomerProtectedRoute`): `/account`, `/account/orders/:id`.
- **Admin Panel (Lazy-loaded, `/admin/login` & `/admin/*` wrapped in `ProtectedRoute` + `AdminLayout`):**
  - Protected via DB-verified `isAuthorizedAdmin` (`admin_profiles` + `user_roles`).
- **Serverless Backend (`api/razorpay/*.js` on Vercel):**
  - `POST /api/razorpay/create-order` — reads server-calculated `orders.grand_total_amount` from Supabase and creates Razorpay Order via Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`).
  - `POST /api/razorpay/verify-payment` — verifies HMAC-SHA256 signature & Razorpay Payments API, updates `orders` (`paid_test` in test mode / `paid` in live mode), logs `order_payment_records`, increments coupon usage, clears cart, generates invoice (if configured), and dispatches/logs confirmation email.
  - `POST /api/razorpay/webhook` — verifies `x-razorpay-signature` and deduplicates via `webhook_event_id` (`payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`).
  - `POST /api/razorpay/refund`, `POST /api/razorpay/reconcile`, `GET /api/razorpay/status` — Admin-JWT-protected endpoints (`verifyAdminJwt`) for Razorpay refunds, reconciliation, and masked connection status.
- **Admin Payments Dashboard:** `/admin/payments` (`PaymentsPage.jsx`) with search, filters, date range, CSV export, reconciliation, and refund modal.
- **Shared UI & Services:**
  - `src/lib/razorpaySdk.js` — loads official `https://checkout.razorpay.com/v1/checkout.js`.
  - `src/components/ui/InvoicePrintModal.jsx` — printable/PDF Tax Invoice & Order Receipt viewer shared by Customer and Admin order detail pages.
