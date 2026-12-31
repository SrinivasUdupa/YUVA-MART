# Tasks
## Phase 2 — Customer Storefront
- [x] Phases A–N: Complete Customer Storefront, Auth RBAC, Logout 403 fix, 50 unique product images, and `v_coupon` RPC fix.

## Phase 3 (Step 8) — Razorpay, COD, GST, Invoices, Shipping & Production
- [x] Author additive `phase3_complete_migration.sql` with rollback notes.
- [x] Harden `api/razorpay/` serverless endpoints (CORS, `razorpay_mode` gating, HMAC verification, Payments API validation, webhook deduplication, invoice generation, Resend/notification logging).
- [x] Complete `CheckoutPage.jsx`, `PaymentSuccessPage.jsx`, `PaymentFailurePage.jsx`, and `CustomerOrderDetailPage.jsx` invoice download.
- [x] Complete Admin `BusinessSettingsPage.jsx`, `TaxSettingsPage.jsx`, `ShippingSettingsPage.jsx`, and `OrderDetailPage.jsx` (`Mark COD Collected`, `InvoicePrintModal`).
- [x] Expand `CheckoutPayment.test.jsx` and run `npm run lint`, `npm test`, `npm run build`.
- [ ] Owner runs `phase3_complete_migration.sql` in Supabase SQL Editor, configures Vercel + Razorpay credentials, and runs live Test Mode + COD E2E verification.
