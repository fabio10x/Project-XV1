# External Services Setup Guide (`SETUP.md`)

Romio & Julet runs immediately out of the box in **multi-user local mode** with an embedded server, WebSocket chat, 30 seeded demo profiles, a test-card checkout simulator, and three pre-seeded multi-user test accounts (`demo@romiojulet.app`, `maya@romiojulet.app`, `sam@romiojulet.app`, password `SunsetDemo2026!`) plus real email/password sign-up.

To switch authentication and persistence to **Clerk + Supabase** (and **Stripe Test Mode**):

## 1. Environment Variables
Copy `.env.example` to `.env` (or configure secrets in your hosting environment):
- `APP_URL` / `NEXT_PUBLIC_APP_URL`: Your app origin (e.g. `http://localhost:3000`).
- `VITE_CLERK_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`) and `CLERK_SECRET_KEY`: From your Clerk Dashboard.
- `VITE_SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`), `VITE_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`), and `SUPABASE_SERVICE_ROLE_KEY`: From your Supabase project settings.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_SUPERLIKES_5`, `STRIPE_PRICE_PREMIUM_MONTHLY`: From your Stripe Dashboard (Test Mode).

When `CLERK_*` keys are set, `/api/auth/config` automatically flips the frontend into `<ClerkProvider>` + `<SignIn />` / `<SignUp />` mode, and `server.ts` verifies Clerk session tokens via `@clerk/express`. When `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` are also set, requests run against Supabase Postgres using per-request Clerk JWT third-party auth + RLS.

## 2. Supabase Database & Clerk Integration
1. Enable the **Third-Party Auth → Clerk** integration in your Supabase Dashboard under **Authentication → Sign In / Providers** (do not use deprecated JWT templates).
2. Run the SQL migration in `supabase/migrations/0001_initial_schema.sql` via the Supabase SQL Editor or CLI (`supabase db push`).
3. Seed the 30 demo profiles into Postgres:
   ```bash
   npx tsx scripts/seed.ts
   ```

## 3. Stripe Test Mode Setup
1. In Stripe Dashboard (**Test Mode**), create two products:
   - **5 Super Likes Pack** (one-time price) → copy Price ID to `STRIPE_PRICE_SUPERLIKES_5`.
   - **Golden Hour Plus** (monthly recurring price) → copy Price ID to `STRIPE_PRICE_PREMIUM_MONTHLY`.
2. Point a webhook endpoint (or `stripe listen --forward-to localhost:3000/api/stripe/webhook`) to `/api/stripe/webhook` for:
   - `checkout.session.completed`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
3. Copy the signing secret (`whsec_...`) into `STRIPE_WEBHOOK_SECRET`.
