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
- Status: implemented in Phase 2 (`phase2_customer_migration.sql`). Checkout calls `place_customer_order` RPC setting `payment_status = 'pending'` without simulating a paid gateway transaction; `submit_product_review` enforces verified purchases and inserts with `moderation_status = 'pending'`.
## Pending Owner Decisions
- GST registration status, legal seller identity, GSTIN, HSN classifications, tax-professional-validated rates, invoice numbering series, courier partners/shipping charges, and final staff role matrix.
