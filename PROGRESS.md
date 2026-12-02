# Build Progress — Romio & Julet

- [x] **Step 0 — Project Setup:** Installed `zod`, `canvas-confetti`, `@types/canvas-confetti`, `date-fns`, `ws`, `@types/ws`, `stripe`; configured `package.json` scripts (`dev`, `start`, `build`, `lint`, `test`).
- [x] **Step 1 — Foundation:** Configured Sunset light/dark theme tokens (`src/index.css`), Google Fonts (`Plus Jakarta Sans` + `DM Sans`), responsive `AppShell` with bottom tab bar, shared UI primitives, toast notifications, and `.env.example`.
- [x] **Step 2 — Database & Seed:** Wrote `supabase/migrations/0001_initial_schema.sql` (PostGIS, `current_user_id()`, RLS on all tables, `perform_swipe`, `get_deck`, `get_who_liked_me`, triggers, storage policies, 25 seeded prompts), `scripts/seed.ts` (30 illustrated demo profiles), authoritative `server/engine.ts`, and `tests/core.test.ts` (6 passing unit tests).
- [x] **Step 3 — Auth:** Implemented `/sign-in`, `/sign-up`, 1-click Demo Login (`demo@romiojulet.app`), session bootstrap, and strict onboarding gate.
- [x] **Step 4 — Onboarding & Profile:** Built 3-step onboarding with 18+ age gate, GPS + city picker fallback, client-side WebP/JPEG image compression (max 1080px), 3–6 photos, 3 prompt answers, and `/profile` + `/profile/edit`.
- [x] **Step 5 — Discovery & Swiping:** Built spring-physics `SwipeCard` with drag LIKE/NOPE stamps, keyboard arrows, `prefers-reduced-motion` fade fallback, targeted photo/prompt liking with comments, distance/age filters, empty state, and full-screen "It's a match!" confetti screen.
- [x] **Step 6 — Matches & Real-Time Chat:** Built `/matches` with 24h countdowns and unread dots, plus WebSocket-powered `/chat/:matchId` with optimistic UUID dedupe, retry state, upward pagination, context spark card, plain-text safety, and Block/Report/Unmatch.
- [x] **Step 7 — Likes & Premium Gating:** Built `/likes` ensuring free users only receive count + abstract blurred placeholders (zero liker photo URLs leaked) and Golden Hour Plus users see full profiles & comments.
- [x] **Step 8 — Stripe Test Mode:** Built `/upgrade`, `/api/stripe/checkout`, `/api/stripe/webhook` (idempotent `stripe_events`), and `/api/stripe/portal`.
- [x] **Step 9 — Settings & Account Deletion:** Built `/settings` with discovery preferences, billing portal link, sign out, and permanent account + photo deletion.
- [x] **Step 10 — Finish:** Added `/terms`, `/privacy`, `SETUP.md`, `DECISIONS.md`, and `README.md`; verified tests, TypeScript lint, and production build.
