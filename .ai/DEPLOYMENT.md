# Deployment
Status: Local Phase 1 Admin Panel built; **NOT deployed**. Database SQL (`database_setup.sql`) is **generated, awaiting owner execution**.

## Required Environment Variables (Browser-Safe Only)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable/anon key (`VITE_SUPABASE_ANON_KEY` also supported as fallback)

**Never** expose `service_role` keys, Supabase secret keys, or PostgreSQL passwords in `VITE_*` variables, client source, Git, or built bundles.

## Build & Preview Commands
- Install: `npm install`
- Dev server: `npm run dev`
- Production build: `npm run build` (outputs to `dist/`)
- Lint / Test: `npm run lint`, `npm test`
