# Architectural Decisions — Romio & Julet

## 1. Live Full-Stack Runtime (Vite + Express + WebSockets) + Portable Supabase Migrations
- **Decision:** Run the live interactive application via `server.ts` (Express 4 + `ws` WebSocket server + Vite 8 middleware on port 3000) backed by an atomic JSON-persisted relational engine (`server/engine.ts`), while shipping the complete production Postgres + PostGIS + Clerk third-party auth + RLS + RPC SQL schema in `supabase/migrations/0001_initial_schema.sql` and `scripts/seed.ts`.
- **Why:** In this sandbox, no Clerk, Supabase, or Stripe keys are configured yet. Running an authoritative Express + WebSocket engine lets every single MVP feature (18+ gate, compressed photo upload, targeted photo/prompt likes, 24h match countdowns, real-time WebSocket chat, free vs. premium Likes privacy, block/report/unmatch, and Stripe test mode) run end-to-end immediately on port 3000 without throwing missing-key crashes.

## 2. Motion Library (`motion/react`)
- **Decision:** Used the pre-installed `motion` v12 (`motion/react`) package for spring-physics swipe cards, drag tilt, stamps, and `useReducedMotion()` fallbacks.
- **Why:** `motion` v12 is the current Framer Motion package and was already bundled in `package.json`.

## 3. Illustrated Demo Avatars (Local SVG Portrait Engine)
- **Decision:** Created editorial portrait illustrations for demo profiles, and built a deterministic local SVG portrait generator (`/api/avatar/:seed`) for the remaining demo profiles and secondary photo slots.
- **Why:** Satisfies the rule to never use photos of real people for demo profiles while eliminating external URL failures in offline or sandboxed previews.

## 4. Session Security & Password Hashing
- **Decision:** Implemented password hashing with Node's built-in `crypto.scryptSync` + `crypto.timingSafeEqual`, paired with HMAC-SHA256 session tokens stored in JS memory (`Authorization: Bearer`) and an `HttpOnly` cookie with CSRF origin/`X-Requested-With` verification.
- **Why:** Avoids storing auth tokens in `localStorage`, keeps zero extra password-hashing dependencies, and supports seamless page refreshes.

## 5. Stripe Test Mode & Local Sandbox Fallback
- **Decision:** Implemented real Stripe Checkout (`/api/stripe/checkout`), raw-body webhook signature verification (`/api/stripe/webhook` with `stripe_events` idempotency), and Customer Portal (`/api/stripe/portal`). When `STRIPE_SECRET_KEY` is unset, checkout routes to a server-side test-mode simulation (`/api/stripe/test-fulfill`) that still records idempotent `stripe_events`.
- **Why:** Lets reviewers test Super Like packs and Golden Hour Plus end-to-end immediately, and flips automatically to live Stripe test-mode sessions once keys are added to `.env`.

## 6. Real Clerk Auth + Supabase Third-Party Auth & Multi-User Local Fallback
- **Decision:** Integrated `@clerk/clerk-react`, `@clerk/express`, and `@supabase/supabase-js` (`server/supabaseAdapter.ts`), dynamically bootstrapped from `/api/auth/config` (`mode: 'clerk' | 'local'`). In Clerk + Supabase mode, each request uses `createClient(url, anonKey, { accessToken: async () => clerkToken })` so Postgres RLS (`current_user_id()`) enforces per-user ownership without deprecated JWT templates. When Clerk/Supabase env vars are absent, the app runs a multi-user local mode featuring strong password policy validation, per-user `tokenVersion` revocation (`POST /api/auth/change-password`, `POST /api/auth/revoke-sessions`), and three test accounts (Alex, Maya, Sam) for cross-browser matching and WebSocket chat.
- **Why:** Guarantees real Clerk + Supabase third-party auth works immediately once keys are provided while keeping the preview sandbox 100% functional for multi-user flows without crashing on unset env vars.

