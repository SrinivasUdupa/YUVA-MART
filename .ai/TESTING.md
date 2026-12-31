# Testing
- **2026-12-03 | `npm run lint`** (`eslint src`): **Passed** — 0 errors, 2 fast-refresh warnings (`AuthContext.jsx`, `ToastContext.jsx`).
- **2026-12-03 | `npm test`** (`vitest run`, jsdom): **Passed** — 2 test files, 7/7 tests passed:
  - `src/lib/formatters.test.js` (6 tests): Markup %, Gross Margin %, target price calculations, MRP/selling/promo validation, INR formatting, slugification, deterministic variant option signatures.
  - `src/pages/LoginPage.test.jsx` (1 test): Renders Yuva Mart Admin Sign In without any public signup/registration links.
- **2026-12-03 | `npm run build`** (`vite build`): **Passed** — built production assets into `dist/` cleanly.
- **2026-12-03 | Static Secret Scan** (`Select-String` on `dist/assets/*.js`): **Passed** — 0 matches for `service_role`, `SUPABASE_SERVICE`, or `POSTGRES_PASSWORD`.

## Live Supabase Verification (2026-12-04)
- **RLS Check (`anon`):** Denied with PostgreSQL `42501: permission denied for table categories`.
- **10-Product Upload & Admin Query Verification (`verify_10_products.mjs`):** Passed — `totalProducts: 10`, `uniqueSkus: 10`, `uniqueSlugs: 10`, `distinctCategories: 10`, `adminsLoadedCount: 1`, and 10/10 public Storage image URLs returned HTTP `200` (`image/jpeg`).
- **300-Product Bulk Demo Verification (`verify_300_products.mjs`):** Passed — `totalProducts: 300`, `uniqueSkus: 300`, `uniqueSlugs: 300`, `demoSkuCount: 290`, `statuses: { draft: 300 }`, `totalBrands: 231`, `totalVariants: 600`, `totalProductImages: 300`, `imageHttp200Count: 300`, `imageHttpErrorCount: 0`, `30` products in each of the 10 target categories.
- **Post-fix `npm run lint` / `npm test` / `npm run build`:** Executed after fixing `contentSettingsService.js`.

## Phase 2 Customer Storefront Verification (2026-12-04)
- **`npm run lint` (`eslint src`):** Passed — 0 errors, 7 fast-refresh warnings across context files.
- **`npm test` (`vitest run`):** Passed — 4 test files, **12/12 tests passed** (`formatters.test.js` 6, `storefrontService.test.js` 3, `LoginPage.test.jsx` 1, `CustomerAuthPages.test.jsx` 2).
- **`npm run build` (`vite build`):** Passed — production bundle built to `dist/` with lazy-loaded `/admin/*` chunks.
- **Static Secret Scan (`dist/assets/*.js`):** Passed — 0 matches for `service_role`, `SUPABASE_SERVICE`, or `POSTGRES_PASSWORD`.
- **Pending Live Phase 2 E2E (Awaiting Owner SQL Execution):** Execute `phase2_customer_migration.sql`, publish active test products/availability, then verify the 20-step customer checkout/coupon/PIN/RLS journey against live Supabase.

## Phase 3 (Step 8) Verification (2026-12-10)
- **`CheckoutPayment.test.jsx`:** Covers empty cart, payment method requirement, Cash on Delivery flow, official Razorpay Test Mode checkout + verification, cancellation/failure redirect without clearing cart, `rzp_live_` key blocking, Checkout/Webhook HMAC-SHA256 signature verification, CORS allowlist (`VITE_APP_URL`), GST CGST+SGST & COD fee display, disabled COD eligibility, `InvoicePrintModal` (`TAX INVOICE` vs `ORDER RECEIPT`), and Admin revenue exclusion of `paid_test`, `demo_success`, and `pending` COD orders.
- **Pending Live E2E:** Run `phase3_complete_migration.sql` in Supabase SQL Editor, configure Vercel server env vars, and test live Razorpay Test Mode + COD + Invoice generation on `https://yuva-mart.vercel.app`.
