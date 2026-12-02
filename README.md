# Romio & Julet

*Same story. Better ending.*

A mobile-first dating web app combining tactile spring-physics swiping, Hinge-style photo and prompt replies, and a 24-hour match conversation timer.

## Tech Stack
- **Frontend:** React 19, TypeScript, Tailwind CSS v4 (Sunset Light & Dark tokens), `motion` (Framer Motion), `lucide-react`, `canvas-confetti`, `date-fns`
- **Backend & Real-Time:** Express 4, `ws` WebSockets, `zod`, Stripe SDK (Test Mode)
- **Production Database Blueprint:** Supabase Postgres + PostGIS migration (`supabase/migrations/0001_initial_schema.sql`) with Clerk Third-Party Auth RLS & RPCs

## Architecture Note
The live server (`server.ts`) mounts Vite in development (or `dist/` in production) alongside REST APIs, a WebSocket chat server on `/ws`, and an authoritative relational engine (`server/engine.ts`) persisted in `data/db.json`. All core SQL logic—`current_user_id()`, RLS policies, `perform_swipe`, `get_deck`, `get_who_liked_me`, and 24-hour expiry triggers—is mirrored in `supabase/migrations/0001_initial_schema.sql` for Postgres + PostGIS deployment.

## Security & Privacy Highlights
- **18+ Gate:** Enforced in the UI, `zod` schemas, backend engine, and Postgres `CHECK` constraint.
- **Location & Age Privacy:** Exact birthdates and coordinates are never returned to other users; `get_deck` returns only computed age and rounded km distance.
- **Free-Tier Likes Isolation:** `/api/likes` returns only the count and abstract gradient seeds to free users—real liker photo URLs are never sent unless `isPremium` is true on the server.
- **Plain-Text Chat & Block Isolation:** Messages render as plain text (no `dangerouslySetInnerHTML`, no auto-linking). Blocking immediately hides both users from discovery, likes, and chat.
- **Stripe Webhook Idempotency:** Event IDs are recorded in `stripe_events` before applying Super Likes or Golden Hour Plus status.

## Running Locally
1. Install dependencies: `npm install`
2. Run unit tests: `npm test`
3. Start the full-stack server on port 3000: `npm run dev`

## Demo Login & Testing
- **1-Click Demo Login:** Click **Try Demo Account** on `/` or **1-Click Demo Login (Alex)** on `/sign-in` (or use `demo@romiojulet.app` / `SunsetDemo2026!`).
- **Demo Profiles Notice:** The 30 discovery profiles (`is_demo = true`) are synthetic demo characters using illustrated gouache/SVG artwork—never photos of real people. Roughly 60% like the demo user back so you can test the full-screen match celebration right away.
- **Stripe Test Card:** When testing Stripe Checkout in Test Mode, use card `4242 4242 4242 4242` with any future expiry and CVC.

## Honest Limitations
- Uses 30 seeded demo profiles (`is_demo = true`) rather than live local singles.
- No live human moderation team reviews submitted reports in v1; reports automatically block the reported profile for the reporter.
- Typing indicators, read receipts, voice prompts, and Top Picks are intentionally deferred to v2.
