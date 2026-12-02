import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { clerkMiddleware, createClerkClient, getAuth, verifyToken } from '@clerk/express';
import express, { type NextFunction, type Request, type Response } from 'express';
import Stripe from 'stripe';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { renderAvatarSvg } from './server/avatarSvg';
import { RomioEngine } from './server/engine';
import {
  checkSupabaseReady,
  completeSupabaseOnboarding,
  createClerkSupabaseClient,
  createServiceRoleSupabaseClient,
  ensureSupabaseProfile,
  getSupabaseDeck,
  getSupabaseEnv,
  getSupabaseLikesSummary,
  getSupabaseMatches,
  getSupabaseMessages,
  getSupabaseOwnProfile,
  performSupabaseSwipe,
  resetSupabaseDemoSwipes,
  sendSupabaseMessage,
  updateSupabaseProfile,
} from './server/supabaseAdapter';
import { runSupabaseSeed } from './scripts/seed';
import {
  changePasswordSchema,
  onboardingSchema,
  performSwipeSchema,
  preferencesSchema,
  profileUpdateSchema,
  reportSchema,
  sendMessageSchema,
  signInSchema,
  signUpSchema,
} from './src/shared/domain';

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  APP_URL: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_SUPERLIKES_5: z.string().optional(),
  STRIPE_PRICE_PREMIUM_MONTHLY: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
});

const env = envSchema.parse(process.env);
const SESSION_SECRET = env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const CLERK_PUBLISHABLE_KEY =
  process.env.VITE_CLERK_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
  process.env.CLERK_PUBLISHABLE_KEY ||
  '';
const CLERK_SECRET_KEY = process.env.CLERK_SECRET_KEY || '';
const CLERK_ENABLED = Boolean(
  CLERK_PUBLISHABLE_KEY.startsWith('pk_') && CLERK_SECRET_KEY.startsWith('sk_')
);
const clerkClient = CLERK_ENABLED
  ? createClerkClient({
      publishableKey: CLERK_PUBLISHABLE_KEY,
      secretKey: CLERK_SECRET_KEY,
    })
  : null;

const SUPABASE_ENV = getSupabaseEnv();
let supabaseSchemaReady = false;
let supabaseSeedAttempted = false;

function isSupabaseActive(): boolean {
  return Boolean(CLERK_ENABLED && SUPABASE_ENV && supabaseSchemaReady);
}

async function refreshSupabaseReadiness(): Promise<{ ready: boolean; error: string | null }> {
  if (!SUPABASE_ENV) {
    supabaseSchemaReady = false;
    return { ready: false, error: 'Supabase environment variables are not configured.' };
  }
  const status = await checkSupabaseReady();
  supabaseSchemaReady = status.ready;
  if (status.ready && !status.hasDemoProfiles && !supabaseSeedAttempted) {
    supabaseSeedAttempted = true;
    try {
      await runSupabaseSeed();
    } catch (err) {
      console.error('Supabase auto-seed warning:', err);
    }
  }
  return { ready: status.ready, error: status.error };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const engine = new RomioEngine({ dbFilePath: DB_FILE, seedDemo: true });

const STRIPE_PUBLISHABLE_KEY =
  process.env.VITE_STRIPE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
  process.env.STRIPE_PUBLISHABLE_KEY ||
  '';

const stripeClient =
  env.STRIPE_SECRET_KEY && env.STRIPE_SECRET_KEY.startsWith('sk_')
    ? new Stripe(env.STRIPE_SECRET_KEY)
    : null;

function resolveRequestOrigin(req: Request): string {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && /^https?:\/\//i.test(originHeader)) {
    return originHeader.replace(/\/$/, '');
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (typeof forwardedHost === 'string' ? forwardedHost : req.get('host')) || '';
  if (host) {
    const proto =
      (typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim()
        : req.protocol) || 'https';
    return `${proto}://${host}`;
  }
  return (env.APP_URL || env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}

async function ensureStripeCustomerId(
  userId: string,
  email: string,
  existingCustomerId: string | null
): Promise<string | undefined> {
  if (!stripeClient) return undefined;
  if (existingCustomerId && existingCustomerId.startsWith('cus_') && !existingCustomerId.startsWith('cus_test_')) {
    return existingCustomerId;
  }
  const customer = await stripeClient.customers.create({
    email: email || undefined,
    metadata: { userId },
  });
  if (isSupabaseActive() && SUPABASE_ENV?.serviceRoleKey) {
    const admin = createServiceRoleSupabaseClient();
    await admin
      .from('xv1_profiles')
      .update({ stripe_customer_id: customer.id })
      .eq('id', userId);
  } else if (engine.getOwnProfile(userId)) {
    const prof = engine.getOwnProfile(userId)!;
    if (prof) {
      engine.setPremiumStatus(userId, prof.isPremium, customer.id);
    }
  }
  return customer.id;
}

async function fulfillStripeCheckoutIdempotent(opts: {
  idempotencyKey: string;
  eventType: string;
  userId: string;
  product: string;
  customerId: string | null;
}): Promise<{ duplicate: boolean }> {
  const { idempotencyKey, eventType, userId, product, customerId } = opts;

  if (isSupabaseActive() && SUPABASE_ENV?.serviceRoleKey) {
    const admin = createServiceRoleSupabaseClient();
    const { error: idempErr } = await admin
      .from('xv1_stripe_events')
      .insert({ id: idempotencyKey, type: eventType });
    if (idempErr) {
      return { duplicate: true };
    }

    const { data: prof } = await admin
      .from('xv1_profiles')
      .select('super_likes, stripe_customer_id')
      .eq('id', userId)
      .single();

    if (product === 'superlikes_5') {
      await admin
        .from('xv1_profiles')
        .update({
          super_likes: (prof?.super_likes ?? 0) + 5,
          ...(customerId && !prof?.stripe_customer_id ? { stripe_customer_id: customerId } : {}),
        })
        .eq('id', userId);
    } else if (product === 'premium_monthly') {
      await admin
        .from('xv1_profiles')
        .update({
          is_premium: true,
          premium_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          super_likes: (prof?.super_likes ?? 0) + 5,
          ...(customerId ? { stripe_customer_id: customerId } : {}),
        })
        .eq('id', userId);
    }
    return { duplicate: false };
  }

  return engine.processStripeEvent(idempotencyKey, eventType, () => {
    if (product === 'superlikes_5') {
      engine.grantSuperLikes(userId, 5);
    } else if (product === 'premium_monthly') {
      engine.setPremiumStatus(userId, true, customerId);
    }
  });
}

// --- Local HMAC-SHA256 Session Token Helpers (with tokenVersion revocation) ---

interface SessionPayload {
  sub: string;
  ver: number;
  exp: number;
}

function signSessionToken(userId: string): string {
  const payload: SessionPayload = {
    sub: userId,
    ver: engine.getTokenVersion(userId),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyLocalSessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    const currentVersion = engine.getTokenVersion(payload.sub);
    if ((payload.ver ?? 1) !== currentVersion) {
      return null;
    }
    return payload.sub;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function extractBearerToken(req: http.IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function extractLocalAuthUserId(req: http.IncomingMessage): string | null {
  const bearer = extractBearerToken(req);
  if (bearer) {
    const uid = verifyLocalSessionToken(bearer);
    if (uid) return uid;
  }
  const cookies = parseCookies(req.headers.cookie);
  return verifyLocalSessionToken(cookies.rj_session);
}

function setSessionCookie(res: Response, token: string): void {
  const isHttps = (env.APP_URL ?? '').startsWith('https://');
  const flags = [
    `rj_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(res: Response): void {
  const isHttps = (env.APP_URL ?? '').startsWith('https://');
  const flags = [
    'rj_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', flags.join('; '));
}

// --- Sliding-window rate limiter ---
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

interface AuthedRequest extends Request {
  userId?: string;
  clerkToken?: string;
}

async function resolveRequestAuth(req: AuthedRequest): Promise<{ userId: string; clerkToken?: string } | null> {
  if (CLERK_ENABLED) {
    const clerkAuth = getAuth(req);
    if (clerkAuth?.userId) {
      const token =
        extractBearerToken(req) ||
        (await clerkAuth.getToken().catch(() => null)) ||
        undefined;
      return { userId: clerkAuth.userId, clerkToken: token };
    }
    const bearer = extractBearerToken(req);
    if (bearer) {
      try {
        const verified = await verifyToken(bearer, { secretKey: CLERK_SECRET_KEY });
        if (verified.sub) {
          return { userId: verified.sub, clerkToken: bearer };
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  const localUserId = extractLocalAuthUserId(req);
  if (!localUserId || !engine.getOwnProfile(localUserId)) {
    return null;
  }
  return { userId: localUserId };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const resolved = await resolveRequestAuth(req);
  if (!resolved) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  // CSRF check when relying on cookie auth for state-changing methods
  const hasBearer = Boolean(extractBearerToken(req));
  if (!hasBearer && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host) as string | undefined;
    const xRequestedWith = req.headers['x-requested-with'];
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host && xRequestedWith !== 'XMLHttpRequest') {
          res.status(403).json({ error: 'Cross-origin request rejected.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Invalid request origin.' });
        return;
      }
    } else if (xRequestedWith !== 'XMLHttpRequest') {
      res.status(403).json({ error: 'Missing request verification header.' });
      return;
    }
  }

  req.userId = resolved.userId;
  req.clerkToken = resolved.clerkToken;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.set('etag', false);

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Stripe Webhook MUST receive raw body BEFORE express.json()
  app.post(
    '/api/stripe/webhook',
    express.raw({ type: 'application/json' }),
    async (req: Request, res: Response) => {
      if (!stripeClient || !env.STRIPE_WEBHOOK_SECRET) {
        res.status(503).json({ error: 'Stripe webhook secret not configured.' });
        return;
      }
      const signature = req.headers['stripe-signature'];
      if (typeof signature !== 'string') {
        res.status(400).json({ error: 'Missing stripe-signature header.' });
        return;
      }

      let event: Stripe.Event;
      try {
        event = stripeClient.webhooks.constructEvent(
          req.body,
          signature,
          env.STRIPE_WEBHOOK_SECRET
        );
      } catch (err) {
        res.status(400).json({
          error: `Webhook signature verification failed: ${err instanceof Error ? err.message : 'unknown'}`,
        });
        return;
      }

      if (
        event.type === 'checkout.session.completed' ||
        event.type === 'checkout.session.async_payment_succeeded'
      ) {
        const session = event.data.object as Stripe.Checkout.Session;
        const isPaid =
          session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
        if (!isPaid) {
          res.json({ received: true, duplicate: false, pending: true });
          return;
        }
        const userId = session.metadata?.userId || session.client_reference_id;
        const product = session.metadata?.product;
        const customerId = typeof session.customer === 'string' ? session.customer : null;

        if (!userId || !product) {
          res.json({ received: true, duplicate: false });
          return;
        }
        const result = await fulfillStripeCheckoutIdempotent({
          idempotencyKey: `checkout_session_${session.id}`,
          eventType: event.type,
          userId,
          product,
          customerId,
        });
        res.json({ received: true, duplicate: result.duplicate });
        return;
      }

      if (isSupabaseActive() && SUPABASE_ENV?.serviceRoleKey) {
        const admin = createServiceRoleSupabaseClient();
        const { error: idempErr } = await admin
          .from('xv1_stripe_events')
          .insert({ id: event.id, type: event.type });
        if (idempErr) {
          res.json({ received: true, duplicate: true });
          return;
        }
        if (
          event.type === 'customer.subscription.updated' ||
          event.type === 'customer.subscription.deleted'
        ) {
          const sub = event.data.object as Stripe.Subscription;
          const customerId = typeof sub.customer === 'string' ? sub.customer : null;
          if (customerId) {
            const active =
              event.type !== 'customer.subscription.deleted' &&
              (sub.status === 'active' || sub.status === 'trialing');
            const periodEndSec = sub.items?.data?.[0]?.current_period_end;
            const premiumUntil =
              active && typeof periodEndSec === 'number'
                ? new Date(periodEndSec * 1000).toISOString()
                : active
                ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
                : null;
            await admin
              .from('xv1_profiles')
              .update({ is_premium: active, premium_until: premiumUntil })
              .eq('stripe_customer_id', customerId);
          }
        }
        res.json({ received: true, duplicate: false });
        return;
      }

      const result = engine.processStripeEvent(event.id, event.type, () => {
        if (event.type === 'customer.subscription.updated') {
          const sub = event.data.object as Stripe.Subscription;
          const customerId = typeof sub.customer === 'string' ? sub.customer : null;
          const userId =
            sub.metadata?.userId ||
            (customerId ? engine.findUserIdByStripeCustomer(customerId) : null);
          if (userId) {
            const active = sub.status === 'active' || sub.status === 'trialing';
            engine.setPremiumStatus(userId, active, customerId);
          }
        } else if (event.type === 'customer.subscription.deleted') {
          const sub = event.data.object as Stripe.Subscription;
          const customerId = typeof sub.customer === 'string' ? sub.customer : null;
          const userId =
            sub.metadata?.userId ||
            (customerId ? engine.findUserIdByStripeCustomer(customerId) : null);
          if (userId) {
            engine.setPremiumStatus(userId, false, customerId);
          }
        }
      });

      res.json({ received: true, duplicate: result.duplicate });
    }
  );

  app.use(express.json({ limit: '2mb' }));

  if (CLERK_ENABLED) {
    app.use(
      clerkMiddleware({
        publishableKey: CLERK_PUBLISHABLE_KEY,
        secretKey: CLERK_SECRET_KEY,
      })
    );
  }

  // Public auth configuration endpoint (safe public keys only)
  app.get('/api/auth/config', (_req: Request, res: Response) => {
    const stripeEnabled = Boolean(stripeClient && STRIPE_PUBLISHABLE_KEY.startsWith('pk_'));
    res.json({
      mode: CLERK_ENABLED ? 'clerk' : 'local',
      clerkPublishableKey: CLERK_ENABLED ? CLERK_PUBLISHABLE_KEY : null,
      supabaseConfigured: Boolean(SUPABASE_ENV),
      supabaseReady: supabaseSchemaReady,
      stripeEnabled,
      stripePublishableKey: stripeEnabled ? STRIPE_PUBLISHABLE_KEY : null,
    });
  });

  app.post('/api/supabase/recheck', requireAuth, async (_req: AuthedRequest, res: Response) => {
    const status = await refreshSupabaseReadiness();
    res.json({
      supabaseConfigured: Boolean(SUPABASE_ENV),
      supabaseReady: status.ready,
      error: status.error,
    });
  });

  // Local illustrated SVG fallback endpoint
  app.get('/api/avatar/:seed', (req: Request, res: Response) => {
    const seed = String(req.params.seed || 'default').slice(0, 80);
    const svg = renderAvatarSvg(seed);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(svg);
  });

  // Safe uploaded photo serving (strict path confinement)
  app.get('/api/uploads/:userId/:filename', (req: Request, res: Response) => {
    const safeUserId = String(req.params.userId).replace(/[^a-zA-Z0-9_-]/g, '');
    const safeFilename = path.basename(String(req.params.filename));
    const resolved = path.resolve(UPLOAD_DIR, safeUserId, safeFilename);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.sendFile(resolved);
  });

  // --- Clerk First-Sign-In Profile Sync ---
  app.post('/api/auth/clerk-sync', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!CLERK_ENABLED || !clerkClient) {
      res.status(400).json({ error: 'Clerk mode is not enabled.' });
      return;
    }
    try {
      const user = await clerkClient.users.getUser(req.userId!);
      const primaryEmail =
        user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ||
        user.emailAddresses[0]?.emailAddress ||
        '';

      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const profile = await ensureSupabaseProfile(supabase, req.userId!, primaryEmail);
        res.json({ profile });
        return;
      }

      const profile = engine.ensureExternalUser(req.userId!, primaryEmail);
      res.json({ profile });
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to sync Clerk user.';
      const friendly =
        raw.toLowerCase().includes('jwt') || raw.toLowerCase().includes('jws') || raw.toLowerCase().includes('row-level security')
          ? 'Supabase rejected the Clerk session token. Make sure Clerk is enabled under Supabase → Authentication → Sign In / Providers → Third-Party Auth.'
          : raw;
      res.status(500).json({ error: friendly });
    }
  });

  // --- Local Multi-User Auth Routes ---
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    if (CLERK_ENABLED) {
      res.status(400).json({ error: 'Sign-up is handled via Clerk.' });
      return;
    }
    const parsed = signUpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      return;
    }
    try {
      const profile = engine.createUser(parsed.data.email, parsed.data.password);
      const token = signSessionToken(profile.id);
      setSessionCookie(res, token);
      res.status(201).json({ profile, token });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Unable to create account',
      });
    }
  });

  app.post('/api/auth/signin', (req: Request, res: Response) => {
    if (CLERK_ENABLED) {
      res.status(400).json({ error: 'Sign-in is handled via Clerk.' });
      return;
    }
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' });
      return;
    }
    try {
      const profile = engine.authenticateUser(parsed.data.email, parsed.data.password);
      const token = signSessionToken(profile.id);
      setSessionCookie(res, token);
      res.json({ profile, token });
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid email or password',
      });
    }
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    if (CLERK_ENABLED) {
      res.status(400).json({ error: 'Manage your password in your Clerk account settings.' });
      return;
    }
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input' });
      return;
    }
    try {
      engine.changePassword(req.userId!, parsed.data.currentPassword, parsed.data.newPassword);
      const token = signSessionToken(req.userId!);
      setSessionCookie(res, token);
      res.json({ ok: true, token });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not change password.',
      });
    }
  });

  app.post('/api/auth/revoke-sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    if (CLERK_ENABLED) {
      res.json({ ok: true });
      return;
    }
    engine.revokeOtherSessions(req.userId!);
    const token = signSessionToken(req.userId!);
    setSessionCookie(res, token);
    res.json({ ok: true, token });
  });

  app.post('/api/auth/signout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req: AuthedRequest, res: Response) => {
    const resolved = await resolveRequestAuth(req);
    if (!resolved) {
      if (!CLERK_ENABLED) clearSessionCookie(res);
      res.json({ profile: null, token: null });
      return;
    }

    if (isSupabaseActive() && resolved.clerkToken) {
      try {
        const supabase = createClerkSupabaseClient(resolved.clerkToken);
        const user = clerkClient ? await clerkClient.users.getUser(resolved.userId) : null;
        const email =
          user?.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress || '';
        const profile = await ensureSupabaseProfile(supabase, resolved.userId, email);
        res.json({ profile, token: resolved.clerkToken });
        return;
      } catch {
        res.json({ profile: null, token: null });
        return;
      }
    }

    if (CLERK_ENABLED) {
      const user = clerkClient ? await clerkClient.users.getUser(resolved.userId).catch(() => null) : null;
      const email =
        user?.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress || '';
      const profile = engine.ensureExternalUser(resolved.userId, email);
      res.json({ profile, token: resolved.clerkToken ?? null });
      return;
    }

    const profile = engine.getOwnProfile(resolved.userId);
    if (!profile) {
      clearSessionCookie(res);
      res.json({ profile: null, token: null });
      return;
    }
    const token = signSessionToken(profile.id);
    res.json({ profile, token });
  });

  // --- Onboarding & Profile ---
  app.post('/api/onboarding', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid onboarding details' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const profile = await completeSupabaseOnboarding(
          supabase,
          req.userId!,
          '',
          parsed.data
        );
        res.json({ profile });
        return;
      }
      const profile = engine.completeOnboarding(req.userId!, parsed.data);
      res.json({ profile });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Onboarding failed',
      });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile update' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const profile = await updateSupabaseProfile(supabase, req.userId!, '', parsed.data);
        res.json({ profile });
        return;
      }
      const profile = engine.updateProfile(req.userId!, parsed.data);
      res.json({ profile });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  app.patch('/api/preferences', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid preferences' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        await supabase
          .from('xv1_profiles')
          .update({
            min_age: parsed.data.minAge,
            max_age: parsed.data.maxAge,
            max_distance_km: parsed.data.maxDistanceKm,
          })
          .eq('id', req.userId!);
        const profile = await getSupabaseOwnProfile(supabase, req.userId!);
        res.json({ profile });
        return;
      }
      const profile = engine.updatePreferences(req.userId!, parsed.data);
      res.json({ profile });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
    }
  });

  // Photo upload (browser compresses to <= 1080px WebP/JPEG; server enforces mime & size)
  const uploadSchema = z.object({
    dataUrl: z.string().min(20).max(900_000, 'Image is too large after compression (max ~650 KB)'),
  });

  app.post('/api/photos/upload', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid image upload' });
      return;
    }

    const match = /^data:(image\/(webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(
      parsed.data.dataUrl
    );
    if (!match) {
      res.status(400).json({ error: 'Only WebP, JPEG, and PNG images are supported.' });
      return;
    }

    const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
    const buf = Buffer.from(match[3], 'base64');
    if (buf.byteLength > 600 * 1024) {
      res.status(400).json({ error: 'Compressed image must be 600 KB or smaller.' });
      return;
    }

    if (isSupabaseActive() && req.clerkToken) {
      try {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const storagePath = `${req.userId!}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('xv1-profile-photos')
          .upload(storagePath, buf, { contentType: match[1], upsert: false });
        if (upErr) throw new Error(upErr.message);
        const { data: signed } = await supabase.storage
          .from('xv1-profile-photos')
          .createSignedUrl(storagePath, 60 * 60 * 24 * 30);
        res.status(201).json({ url: signed?.signedUrl || storagePath });
        return;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Storage upload failed.' });
        return;
      }
    }

    const safeUserId = req.userId!.replace(/[^a-zA-Z0-9_-]/g, '');
    const userUploadDir = path.resolve(UPLOAD_DIR, safeUserId);
    if (!userUploadDir.startsWith(UPLOAD_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload directory.' });
      return;
    }
    if (!fs.existsSync(userUploadDir)) {
      fs.mkdirSync(userUploadDir, { recursive: true });
    }

    const filename = `${crypto.randomUUID()}.${ext}`;
    const targetPath = path.resolve(userUploadDir, filename);
    if (!targetPath.startsWith(userUploadDir + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    fs.writeFileSync(targetPath, buf);
    res.status(201).json({ url: `/api/uploads/${safeUserId}/${filename}` });
  });

  app.delete('/api/account', requireAuth, async (req: AuthedRequest, res: Response) => {
    const userId = req.userId!;

    if (isSupabaseActive() && SUPABASE_ENV?.serviceRoleKey) {
      const admin = createServiceRoleSupabaseClient();
      const { data: objs } = await admin.storage.from('xv1-profile-photos').list(userId);
      if (objs && objs.length > 0) {
        await admin.storage
          .from('xv1-profile-photos')
          .remove(objs.map((o) => `${userId}/${o.name}`));
      }
      await admin.from('xv1_profiles').delete().eq('id', userId);
    }

    if (CLERK_ENABLED && clerkClient) {
      await clerkClient.users.deleteUser(userId).catch(() => {});
    }

    const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    const userUploadDir = path.resolve(UPLOAD_DIR, safeUserId);
    if (userUploadDir.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(userUploadDir)) {
      fs.rmSync(userUploadDir, { recursive: true, force: true });
    }
    engine.deleteAccount(userId);
    clearSessionCookie(res);
    res.json({ deleted: true });
  });

  // --- Discovery & Swipes ---
  app.get('/api/deck', requireAuth, async (req: AuthedRequest, res: Response) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    if (isSupabaseActive() && req.clerkToken) {
      try {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const profiles = await getSupabaseDeck(supabase, limit);
        res.json({ profiles });
        return;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to load deck' });
        return;
      }
    }
    const me = engine.getOwnProfile(req.userId!);
    if (!me?.onboardingComplete) {
      res.status(403).json({ error: 'Complete onboarding first.' });
      return;
    }
    const profiles = engine.getDeck(req.userId!, limit);
    res.json({ profiles });
  });

  app.post('/api/deck/reset-demo', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (isSupabaseActive() && req.clerkToken) {
      try {
        await resetSupabaseDemoSwipes(req.userId!);
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const profiles = await getSupabaseDeck(supabase, 20);
        res.json({ profiles });
        return;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to reset deck' });
        return;
      }
    }
    engine.resetDemoDeck(req.userId!);
    engine.seedIncomingDemoLikes(req.userId!);
    const profiles = engine.getDeck(req.userId!, 20);
    res.json({ profiles });
  });

  // WebSocket server & connection registry
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const userSockets = new Map<string, Set<WebSocket>>();

  function broadcastToUsers(userIds: string[], event: unknown): void {
    const payload = JSON.stringify(event);
    for (const uid of userIds) {
      const sockets = userSockets.get(uid);
      if (!sockets) continue;
      for (const sock of sockets) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(payload);
        }
      }
    }
  }

  wss.on('connection', async (ws, req) => {
    let userId: string | null = null;
    let queryToken: string | null = null;
    try {
      const url = new URL(req.url ?? '', 'http://localhost');
      queryToken = url.searchParams.get('token');
    } catch {
      queryToken = null;
    }

    if (CLERK_ENABLED) {
      const bearer = queryToken || extractBearerToken(req);
      if (bearer) {
        try {
          const verified = await verifyToken(bearer, { secretKey: CLERK_SECRET_KEY });
          userId = verified.sub || null;
        } catch {
          userId = null;
        }
      }
    } else {
      userId = queryToken ? verifyLocalSessionToken(queryToken) : null;
      if (!userId) {
        userId = extractLocalAuthUserId(req);
      }
      if (userId && !engine.getOwnProfile(userId)) {
        userId = null;
      }
    }

    if (!userId) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId)!.add(ws);

    ws.send(JSON.stringify({ type: 'ws:ready', userId }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string };
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(userId!);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(userId!);
        }
      }
    });
  });

  app.post('/api/swipe', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkRateLimit(`swipe:${req.userId}`, 90, 60_000)) {
      res.status(429).json({ error: 'Slow down a little — take a moment to read each profile.' });
      return;
    }
    const parsed = performSwipeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid swipe' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const sbRes = await performSupabaseSwipe(
          supabase,
          parsed.data.targetId,
          parsed.data.action,
          parsed.data.likedItemType ?? null,
          parsed.data.likedItemId ?? null,
          parsed.data.comment ?? null
        );
        let matchSummary = null;
        if (sbRes.matched && sbRes.matchId) {
          const all = await getSupabaseMatches(supabase, req.userId!);
          matchSummary = all.find((m) => m.id === sbRes.matchId) ?? null;
          broadcastToUsers([req.userId!, parsed.data.targetId], {
            type: 'match:created',
            matchId: sbRes.matchId,
          });
        }
        res.json({ matched: sbRes.matched, match: matchSummary, superLikes: sbRes.superLikes });
        return;
      }

      const result = engine.performSwipe(
        req.userId!,
        parsed.data.targetId,
        parsed.data.action,
        parsed.data.likedItemType ?? null,
        parsed.data.likedItemId ?? null,
        parsed.data.comment ?? null
      );

      if (result.matched && result.match) {
        broadcastToUsers([req.userId!, parsed.data.targetId], {
          type: 'match:created',
          matchId: result.match.id,
        });
      }
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Swipe failed' });
    }
  });

  // --- Matches & Chat ---
  app.get('/api/matches', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (isSupabaseActive() && req.clerkToken) {
      const supabase = createClerkSupabaseClient(req.clerkToken);
      const matches = await getSupabaseMatches(supabase, req.userId!);
      res.json({ matches });
      return;
    }
    const matches = engine.getMatches(req.userId!);
    res.json({ matches });
  });

  app.get('/api/matches/:matchId', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.matchId);
    if (isSupabaseActive() && req.clerkToken) {
      const supabase = createClerkSupabaseClient(req.clerkToken);
      const all = await getSupabaseMatches(supabase, req.userId!);
      const match = all.find((m) => m.id === matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found or expired.' });
        return;
      }
      res.json({ match });
      return;
    }
    const match = engine.getMatchById(matchId, req.userId!);
    if (!match) {
      res.status(404).json({ error: 'Match not found or expired.' });
      return;
    }
    res.json({ match });
  });

  app.get('/api/matches/:matchId/messages', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.matchId);
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const messages = await getSupabaseMessages(
          supabase,
          matchId,
          Number(req.query.limit) || 50,
          typeof req.query.before === 'string' ? req.query.before : undefined,
          typeof req.query.since === 'string' ? req.query.since : undefined
        );
        res.json({ messages });
        return;
      }
      const messages = engine.getMessages(matchId, req.userId!, {
        limit: Number(req.query.limit) || 50,
        before: typeof req.query.before === 'string' ? req.query.before : undefined,
        since: typeof req.query.since === 'string' ? req.query.since : undefined,
      });
      res.json({ messages });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Cannot read messages' });
    }
  });

  app.post('/api/matches/:matchId/messages', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkRateLimit(`msg:${req.userId}`, 40, 60_000)) {
      res.status(429).json({ error: 'Sending messages too quickly. Please pause briefly.' });
      return;
    }
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid message' });
      return;
    }

    const matchId = String(req.params.matchId);
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        const message = await sendSupabaseMessage(
          supabase,
          matchId,
          req.userId!,
          parsed.data.body,
          parsed.data.id
        );
        const all = await getSupabaseMatches(supabase, req.userId!);
        const match = all.find((m) => m.id === matchId) ?? null;
        if (match) {
          broadcastToUsers([req.userId!, match.otherProfile.id], {
            type: 'message:created',
            matchId,
            message,
            firstMessageAt: match.firstMessageAt,
          });
        }
        res.status(201).json({ message, match });
        return;
      }

      const { message, match } = engine.sendMessage(
        matchId,
        req.userId!,
        parsed.data.body,
        parsed.data.id
      );

      const participants = engine.getMatchParticipants(matchId);
      if (participants) {
        broadcastToUsers(participants, {
          type: 'message:created',
          matchId,
          message,
          firstMessageAt: match.firstMessageAt,
        });
      }
      res.status(201).json({ message, match });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send message' });
    }
  });

  app.post('/api/matches/:matchId/read', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.matchId);
    if (isSupabaseActive() && req.clerkToken) {
      const supabase = createClerkSupabaseClient(req.clerkToken);
      const { data: row } = await supabase
        .from('xv1_matches')
        .select('user_a, user_b')
        .eq('id', matchId)
        .single();
      if (row) {
        const field = row.user_a === req.userId ? 'user_a_last_read_at' : 'user_b_last_read_at';
        await supabase.from('xv1_matches').update({ [field]: new Date().toISOString() }).eq('id', matchId);
      }
      res.json({ ok: true });
      return;
    }
    engine.markMatchRead(matchId, req.userId!);
    res.json({ ok: true });
  });

  app.delete('/api/matches/:matchId', requireAuth, async (req: AuthedRequest, res: Response) => {
    const matchId = String(req.params.matchId);
    if (isSupabaseActive() && req.clerkToken) {
      const supabase = createClerkSupabaseClient(req.clerkToken);
      const { data: row } = await supabase
        .from('xv1_matches')
        .select('user_a, user_b')
        .eq('id', matchId)
        .maybeSingle();
      await supabase.from('xv1_matches').delete().eq('id', matchId);
      if (row) {
        broadcastToUsers([String(row.user_a), String(row.user_b)], { type: 'match:removed', matchId });
      }
      res.json({ ok: true });
      return;
    }
    const participants = engine.getMatchParticipants(matchId);
    try {
      engine.unmatch(req.userId!, matchId);
      if (participants) {
        broadcastToUsers(participants, { type: 'match:removed', matchId });
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Unmatch failed' });
    }
  });

  // --- Likes & Safety ---
  app.get('/api/likes', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (isSupabaseActive() && req.clerkToken) {
      const supabase = createClerkSupabaseClient(req.clerkToken);
      const summary = await getSupabaseLikesSummary(supabase);
      res.json(summary);
      return;
    }
    const summary = engine.getWhoLikedMe(req.userId!);
    res.json(summary);
  });

  app.post('/api/blocks', requireAuth, async (req: AuthedRequest, res: Response) => {
    const targetId = typeof req.body?.blockedId === 'string' ? req.body.blockedId : '';
    if (!targetId) {
      res.status(400).json({ error: 'Target user ID required.' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        await supabase.from('xv1_blocks').insert({ blocker_id: req.userId!, blocked_id: targetId });
        broadcastToUsers([req.userId!, targetId], { type: 'user:blocked', userId: targetId });
        res.json({ ok: true });
        return;
      }
      engine.blockUser(req.userId!, targetId);
      broadcastToUsers([req.userId!, targetId], {
        type: 'user:blocked',
        userId: targetId,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Block failed' });
    }
  });

  app.post('/api/reports', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid report' });
      return;
    }
    try {
      if (isSupabaseActive() && req.clerkToken) {
        const supabase = createClerkSupabaseClient(req.clerkToken);
        await supabase.from('xv1_reports').insert({
          reporter_id: req.userId!,
          reported_id: parsed.data.reportedId,
          reason: parsed.data.reason,
          details: parsed.data.details || null,
        });
        res.status(201).json({ ok: true });
        return;
      }
      engine.reportUser(
        req.userId!,
        parsed.data.reportedId,
        parsed.data.reason,
        parsed.data.details
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Report failed' });
    }
  });

  // --- Stripe Test Mode Checkout, Session Verification & Portal ---
  const checkoutBodySchema = z.object({
    product: z.enum(['superlikes_5', 'premium_monthly']),
    uiMode: z.enum(['embedded_page', 'hosted']).optional(),
  });

  app.post('/api/stripe/checkout', requireAuth, async (req: AuthedRequest, res: Response) => {
    const parsed = checkoutBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product selected.' });
      return;
    }
    const profile =
      isSupabaseActive() && req.clerkToken
        ? await getSupabaseOwnProfile(createClerkSupabaseClient(req.clerkToken), req.userId!)
        : engine.getOwnProfile(req.userId!);

    if (!profile) {
      res.status(404).json({ error: 'Complete onboarding before starting checkout.' });
      return;
    }

    if (parsed.data.product === 'premium_monthly' && profile.isPremium) {
      res.status(400).json({ error: 'Golden Hour Plus is already active on your account.' });
      return;
    }

    const baseUrl = resolveRequestOrigin(req);

    const configuredPriceId =
      parsed.data.product === 'superlikes_5'
        ? env.STRIPE_PRICE_SUPERLIKES_5
        : env.STRIPE_PRICE_PREMIUM_MONTHLY;

    if (stripeClient) {
      try {
        const customerId = await ensureStripeCustomerId(
          profile.id,
          profile.email,
          profile.stripeCustomerId
        );

        const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
          ? { price: configuredPriceId, quantity: 1 }
          : parsed.data.product === 'superlikes_5'
          ? {
              price_data: {
                currency: 'usd',
                unit_amount: 499,
                product_data: {
                  name: '5 Super Likes Pack',
                  description: 'Stand out at the top of someone’s Likes queue.',
                },
              },
              quantity: 1,
            }
          : {
              price_data: {
                currency: 'usd',
                unit_amount: 1499,
                recurring: { interval: 'month' },
                product_data: {
                  name: 'Golden Hour Plus',
                  description: 'See everyone who liked you plus weekly Super Likes.',
                },
              },
              quantity: 1,
            };

        const preferEmbedded =
          parsed.data.uiMode !== 'hosted' && STRIPE_PUBLISHABLE_KEY.startsWith('pk_');

        const isSubscription = parsed.data.product === 'premium_monthly';
        const baseParams: Stripe.Checkout.SessionCreateParams = {
          mode: isSubscription ? 'subscription' : 'payment',
          customer: customerId,
          customer_email: customerId ? undefined : profile.email || undefined,
          client_reference_id: profile.id,
          line_items: [lineItem],
          metadata: {
            userId: profile.id,
            product: parsed.data.product,
          },
          ...(isSubscription
            ? {
                subscription_data: {
                  metadata: {
                    userId: profile.id,
                    product: parsed.data.product,
                  },
                },
              }
            : {}),
        };

        if (preferEmbedded) {
          const session = await stripeClient.checkout.sessions.create({
            ...baseParams,
            ui_mode: 'embedded_page',
            redirect_on_completion: 'if_required',
            return_url: `${baseUrl}/upgrade?session_id={CHECKOUT_SESSION_ID}`,
          });
          res.json({
            mode: 'stripe_embedded',
            sessionId: session.id,
            clientSecret: session.client_secret,
          });
          return;
        }

        const session = await stripeClient.checkout.sessions.create({
          ...baseParams,
          success_url: `${baseUrl}/upgrade?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${baseUrl}/upgrade?canceled=1`,
        });
        res.json({ mode: 'stripe', sessionId: session.id, url: session.url });
        return;
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to start Stripe Checkout.',
        });
        return;
      }
    }

    res.json({ mode: 'sandbox', product: parsed.data.product });
  });

  const verifySessionSchema = z.object({
    sessionId: z.string().min(5),
  });

  app.post('/api/stripe/verify-session', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!stripeClient) {
      res.status(400).json({ error: 'Stripe is not configured on the server.' });
      return;
    }
    const parsed = verifySessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Stripe session ID.' });
      return;
    }
    try {
      const session = await stripeClient.checkout.sessions.retrieve(parsed.data.sessionId);
      const ownerId = session.metadata?.userId || session.client_reference_id;
      if (ownerId !== req.userId) {
        res.status(403).json({ error: 'This checkout session belongs to another account.' });
        return;
      }
      if (
        session.payment_status !== 'paid' &&
        session.payment_status !== 'no_payment_required'
      ) {
        res.status(402).json({ error: 'Payment has not completed yet.' });
        return;
      }

      const product = session.metadata?.product || 'superlikes_5';
      const customerId = typeof session.customer === 'string' ? session.customer : null;
      const result = await fulfillStripeCheckoutIdempotent({
        idempotencyKey: `checkout_session_${session.id}`,
        eventType: 'checkout.session.completed',
        userId: req.userId!,
        product,
        customerId,
      });

      const profile =
        isSupabaseActive() && req.clerkToken
          ? await getSupabaseOwnProfile(createClerkSupabaseClient(req.clerkToken), req.userId!)
          : engine.getOwnProfile(req.userId!)!;

      res.json({
        profile,
        product,
        fulfilled: true,
        duplicate: result.duplicate,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not verify Stripe session.',
      });
    }
  });

  app.post('/api/stripe/test-fulfill', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (stripeClient) {
      res.status(403).json({ error: 'Direct test fulfillment disabled while Stripe Test Mode is active.' });
      return;
    }
    const parsed = checkoutBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid product.' });
      return;
    }
    if (isSupabaseActive() && SUPABASE_ENV?.serviceRoleKey && req.clerkToken) {
      const admin = createServiceRoleSupabaseClient();
      if (parsed.data.product === 'superlikes_5') {
        const { data: prof } = await admin.from('xv1_profiles').select('super_likes').eq('id', req.userId!).single();
        await admin
          .from('xv1_profiles')
          .update({ super_likes: (prof?.super_likes ?? 0) + 5 })
          .eq('id', req.userId!);
      } else {
        await admin
          .from('xv1_profiles')
          .update({
            is_premium: true,
            premium_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
            stripe_customer_id: `cus_test_${req.userId}`,
          })
          .eq('id', req.userId!);
      }
      const profile = await getSupabaseOwnProfile(createClerkSupabaseClient(req.clerkToken), req.userId!);
      res.json({ profile, fulfilled: true });
      return;
    }

    const eventId = `test_evt_${crypto.randomUUID()}`;
    engine.processStripeEvent(eventId, 'checkout.session.completed', () => {
      if (parsed.data.product === 'superlikes_5') {
        engine.grantSuperLikes(req.userId!, 5);
      } else {
        engine.setPremiumStatus(req.userId!, true, `cus_test_${req.userId}`);
      }
    });
    const profile = engine.getOwnProfile(req.userId!);
    res.json({ profile, fulfilled: true });
  });

  app.post('/api/stripe/portal', requireAuth, async (req: AuthedRequest, res: Response) => {
    const profile =
      isSupabaseActive() && req.clerkToken
        ? await getSupabaseOwnProfile(createClerkSupabaseClient(req.clerkToken), req.userId!)
        : engine.getOwnProfile(req.userId!);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    const baseUrl = resolveRequestOrigin(req);

    if (stripeClient) {
      if (!profile.stripeCustomerId || profile.stripeCustomerId.startsWith('cus_test_')) {
        res.json({
          mode: 'no_customer',
          message: 'Complete a purchase or subscription in Upgrades first to manage billing in Stripe.',
        });
        return;
      }
      try {
        const portal = await stripeClient.billingPortal.sessions.create({
          customer: profile.stripeCustomerId,
          return_url: `${baseUrl}/settings`,
        });
        res.json({ mode: 'stripe', url: portal.url });
        return;
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Unable to open Stripe portal.',
        });
        return;
      }
    }

    res.json({
      mode: 'sandbox',
      message: 'Local Stripe test-mode simulation active. Add STRIPE_SECRET_KEY to open the live Stripe Customer Portal.',
    });
  });

  // Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    // Ensure HTML and Vite dev TS/TSX modules are never cached stale by browser/proxy
    app.use((req: Request, res: Response, next: NextFunction) => {
      const reqPath = req.path || '';
      const isHtmlOrSource =
        !reqPath.startsWith('/api/') &&
        !reqPath.startsWith('/src/assets/') &&
        (!path.extname(reqPath) || /\.(html|tsx?|jsx?|css)$/.test(reqPath));
      if (isHtmlOrSource) {
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          if (name.toLowerCase() === 'cache-control') {
            return origSetHeader(name, 'no-store, no-cache, must-revalidate, proxy-revalidate');
          }
          if (name.toLowerCase() === 'etag') {
            return res;
          }
          return origSetHeader(name, value);
        }) as Response['setHeader'];
        origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        origSetHeader('Pragma', 'no-cache');
        origSetHeader('Expires', '0');
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  await refreshSupabaseReadiness();

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `Romio & Julet listening on http://localhost:${env.PORT} [auth=${CLERK_ENABLED ? 'clerk' : 'local-multiuser'}, db=${isSupabaseActive() ? 'supabase' : 'local-engine'}]`
    );
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
