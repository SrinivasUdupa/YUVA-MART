# Yuva Mart — Manual Supabase Setup Guide

> **Database SQL Status:** `database_setup.sql` has been **generated, awaiting owner execution** ("Not executed by agent — awaiting owner").
> Do not treat the database as live until you have executed [database_setup.sql](file:///c:/E-Commerce/database_setup.sql) in your Supabase project and verified the outputs below.

---

## Step-by-Step Setup Instructions

1. **Open or create your Supabase project**
   - Sign in to [Supabase Dashboard](https://supabase.com/dashboard) and select (or create) the Yuva Mart project in your preferred region (e.g., Mumbai `ap-south-1`).

2. **Open the SQL Editor**
   - In the left sidebar, click **SQL Editor** -> **New query**.

3. **Review and manually execute `database_setup.sql`**
   - Open [database_setup.sql](file:///c:/E-Commerce/database_setup.sql) from the repository root, review Sections 1–21, paste the contents into the Supabase SQL Editor, and run Sections 1–21 (you may run the entire file up to Section 21, or run the full file; Section 22 is commented instructions and Section 23 is read-only verification queries).

4. **Check SQL Editor output**
   - Confirm the execution finishes with no errors. If any error appears, resolve it before proceeding to application login.

5. **Verify tables, indexes, RLS, policies, triggers, and Storage**
   - Run the queries in **Section 23** of `database_setup.sql` and compare with expected outcomes:
     - **42 tables** in `public` schema, all with `rowsecurity = true`.
     - Explicit RLS policies on all `public` tables and `storage.objects`.
     - **39 categories** seeded (`10` main categories + `29` subcategories).
     - **5 roles** (`owner_admin` active; 4 future staff roles inactive) and **10 base permissions** mapped to `owner_admin`.
     - Storage bucket `product-images` created (`public = true`, 5 MiB limit, JPEG/PNG/WebP).
     - `store_settings` seeded (`Yuva Mart`, `Shop Smart. Live Better.`, `INR`, `English`).
     - `tax_settings`, `invoice_settings`, and `shipping_settings` present and **inactive/unconfigured**.

6. **Create the first Owner/Admin Auth user in Supabase Dashboard**
   - Go to **Authentication** -> **Users** -> **Add user** -> **Create new user**.
   - Enter the owner email and a strong password, and check **Auto Confirm User**.
   - Copy the created **User UID** (UUID).
   - *(Note: Creating an Auth user alone does NOT grant admin access, and public admin signup is intentionally disabled.)*

7. **Assign the `owner_admin` role using the Owner-Only Bootstrap**
   - Copy the `DO $$ ... END $$;` block from **Section 22** of `database_setup.sql`.
   - Replace `<ACTUAL_OWNER_AUTH_UUID>` with the real Auth User UID from Step 6.
   - Run that `DO` block once in the **SQL Editor**.

8. **Configure frontend environment variables**
   - Copy `.env.example` to `.env.local` in `c:/E-Commerce/`:
     ```env
     VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
     VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
     ```
   - Find these values in Supabase Dashboard -> **Project Settings** -> **API** (or **Connect**). (`VITE_SUPABASE_ANON_KEY` is also supported as a fallback.)

9. **Security rules for environment variables**
   - **NEVER** put `service_role` keys, secret keys, or database passwords in `.env.local`, `VITE_*` variables, source code, or Git.
   - Browser builds bundle all `VITE_*` variables into client JavaScript.

10. **Run verification queries and test Admin login**
    - Start the local Vite dev server (`npm run dev`), sign in at `/admin/login` with the Owner/Admin email & password created in Step 6, and confirm the Dashboard loads live counts from Supabase.
    - If Storage bucket settings (e.g., CORS or file size) need adjustment in hosted Supabase, verify **Storage** -> **Buckets** -> `product-images` in the Dashboard.

---

## Phase 2 Customer Storefront Migration (`phase2_customer_migration.sql`)

> **Phase 2 SQL Status:** `phase2_customer_migration.sql` has been **generated, awaiting owner execution** (*Not executed by agent — awaiting owner*).

After Phase 1 (`database_setup.sql`) is verified:
1. Open Supabase Dashboard -> **SQL Editor** -> **New query**.
2. Review and execute the entire [phase2_customer_migration.sql](file:///c:/E-Commerce/phase2_customer_migration.sql) script.
3. Verify the 7 new tables (`carts`, `cart_items`, `wishlists`, `wishlist_items`, `product_reviews`, `support_requests`, `newsletter_subscribers`) have `rowsecurity = true` and all Phase 2 RPC functions (`get_public_store_config`, `get_public_product_availability`, `get_public_product_ratings`, `get_public_active_coupons`, `check_pincode_serviceability`, `validate_coupon_and_calculate_quote`, `place_customer_order`, `lookup_guest_order`, `submit_product_review`, `submit_customer_order_request`) exist.
4. Note: Only products with `status = 'active'` appear on the public storefront (`/`, `/shop`, `/category/:slug`). Draft products (`status = 'draft'`) remain hidden until published in the Admin Panel.

---

## Custom SMTP (Resend) & Email Rate Limits

Supabase's built-in email service is intended for initial testing only and enforces a strict **~2 emails/hour** limit, which triggers `"Email rate limit exceeded"` (`429 over_email_send_rate_limit`). Custom SMTP **cannot** be configured in frontend React code or `.env.local` (SMTP passwords/API keys must never be exposed in `VITE_*` variables); it must be configured in **Supabase Dashboard** and **Resend**.

### 1. Resend Setup (External)
1. Create an account at **Resend** and open **Domains -> Add Domain**.
2. Add the **DNS records** Resend generates for your domain (`SPF` TXT, `DKIM` TXT/CNAME, and optional `DMARC` TXT) at your domain DNS provider and wait for **Verified** status.
3. Open **API Keys -> Create API Key** (Sending access) and copy the key (`re_...`) securely.

### 2. Supabase Dashboard -> Authentication -> SMTP Settings
1. Enable **Custom SMTP** and enter:
   - **Sender email:** `<your-verified-sender@yourdomain.com>`
   - **Sender name:** `Yuva Mart`
   - **Host:** `smtp.resend.com`
   - **Port number:** `465` (SSL/TLS)
   - **Username:** `resend`
   - **Password:** *(your Resend API key)*
   - **Minimum interval per user:** `60` seconds (matches the frontend 60s resend cooldown)
2. Open **Authentication -> Rate Limits** and increase **Rate limit for sending emails** (default increases from 2/hr to 30+/hr or higher depending on your Resend plan).
3. Open **Authentication -> URL Configuration** and verify:
   - **Site URL:** `https://yuva-mart.vercel.app`
   - **Redirect URLs:**
     - `https://yuva-mart.vercel.app/auth/callback`
     - `http://localhost:5173/auth/callback`
