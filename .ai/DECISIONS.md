# Decisions
## DEC-001 — Yuva Mart brand palette
- Status: confirmed. Orange `#FF6500`, white `#FFFFFF`, charcoal `#222222`, light grey `#F7F7F7`.
## DEC-002 — Initial retailer model
- Status: confirmed. Single-retailer storefront with suppliers as fulfilment/source partners; no marketplace seller accounts at launch.
## DEC-003 — Approved technology stack
- Status: confirmed. React + Vite + JavaScript + HTML/CSS + Tailwind CSS + Supabase (Auth, PostgreSQL, RLS, Storage).
## DEC-004 — `product-images` Storage bucket visibility
- Status: owner confirmed. `public = true` for reads; `INSERT`/`UPDATE`/`DELETE` strictly admin-only.
## DEC-005 — Pricing input workflow & formulas
- Status: owner confirmed. Manual MRP/selling/promo entry + Markup % / Gross Margin % calculator.
## DEC-006 — Initial order status vocabulary
- Status: owner confirmed. `pending_review`, `confirmed`, `forwarded_to_supplier`, `partially_dispatched`, `dispatched`, `delivered`, `cancelled`, `return_requested`, `returned`, `refunded`.
## DEC-007 — Staff accounts & Expense table deferral
- Status: deferred pending owner role matrix and expense workflow approval.
## DEC-008 — Phase 2 Route Separation (`/login` vs `/admin/login`)
- Status: implemented in Phase 2. Storefront mounted at `/` with Customer Login at `/login`; Admin Panel login moved to `/admin/login` (with `ProtectedRoute` and `AdminLayout` logout updated accordingly).
## DEC-009 — Phase 2 Non-Payment Boundary & Review Moderation
- Status: superseded in Phase 3 by DEC-010 for checkout payments; review moderation remains `moderation_status = 'pending'`.
## DEC-010 — Phase 3 Razorpay Test/Live Mode, COD, Inclusive/Exclusive GST & Invoices
- Status: implemented in code (`phase3_complete_migration.sql`, `api/razorpay/*`, `CheckoutPage.jsx`, `TaxSettingsPage.jsx`, `BusinessSettingsPage.jsx`, `ShippingSettingsPage.jsx`, `OrderDetailPage.jsx`, `InvoicePrintModal.jsx`). Razorpay Live Mode remains strictly gated behind `store_settings.razorpay_mode = 'live'` AND `RAZORPAY_LIVE_ENABLED = 'true'`; test transactions use `payment_status = 'paid_test'` and are excluded from real collected revenue.
## Pending Owner Decisions
- Razorpay Test Mode credentials (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`), `SUPABASE_SERVICE_ROLE_KEY`, GST registration status/GSTIN/HSN classifications, tax-professional verification, invoice prefix/sequence, COD min/max/fee policy, shipping flat rate/threshold, Resend/SMTP sender credentials, and final staff role matrix.
