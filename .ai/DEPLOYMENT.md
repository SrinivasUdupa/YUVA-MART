# Deployment
- **Production URL (Canonical `VITE_APP_URL`):** `https://yuva-mart.vercel.app`
- **Hosting:** Vercel (`vercel.json` passes `/api/*` directly to Serverless Functions and rewrites `/((?!api/).*)` to `/index.html`).
- **Local Development:** `http://localhost:5173` (via `npm run dev` — `vite.config.js` includes `razorpayLocalApiPlugin` to serve `/api/razorpay/*` locally using `.env.local`) or `vercel dev`.

## Environment Variables
### Browser-Safe (`VITE_*` — safe for frontend bundle)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key
- `VITE_APP_URL` — Canonical production origin (`https://yuva-mart.vercel.app`)

### Server-Only (Vercel Project Settings -> Environment Variables — NEVER prefix with `VITE_`!)
- `RAZORPAY_KEY_ID` — Razorpay Test Mode key (`rzp_test_...`)
- `RAZORPAY_KEY_SECRET` — Razorpay Test Mode secret
- `RAZORPAY_WEBHOOK_SECRET` — Razorpay Webhook signing secret
- `RAZORPAY_LIVE_ENABLED` — `false` (must remain `false` until owner approves live launch)
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase `service_role` key for `/api/razorpay/*` verification & webhooks
- `RESEND_API_KEY` & `EMAIL_FROM` — Optional transactional email sender for order/payment confirmations

## Manual Dashboard Steps Required from Owner
1. **Supabase SQL Editor:** Run Step 1 (`ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'paid_test';`) alone, then run Step 2 of `phase3_complete_migration.sql`.
2. **Supabase Auth -> URL Configuration:** Confirm Site URL is `https://yuva-mart.vercel.app` and Redirect URLs include `https://yuva-mart.vercel.app/**` and `http://localhost:5173/**`.
3. **Vercel Dashboard:** Add the Server-Only environment variables above and redeploy.
4. **Razorpay Dashboard (Test Mode):** Add Webhook URL `https://yuva-mart.vercel.app/api/razorpay/webhook` subscribed to `payment.captured`, `payment.failed`, and `order.paid`.

## Build & Verification Commands
- Install: `npm install`
- Dev server: `npm run dev`
- Production build: `npm run build` (outputs to `dist/`)
- Lint / Test: `npm run lint`, `npm test`
