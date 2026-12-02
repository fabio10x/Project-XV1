import React, { useCallback, useEffect, useRef, useState } from 'react';
import { loadStripe, type StripeEmbeddedCheckout } from '@stripe/stripe-js';
import { ArrowLeft, Check, CreditCard, ExternalLink, Sparkles, Star, X } from 'lucide-react';
import { Skeleton, useToast } from '../components/UI';
import { apiFetch } from '../lib/api';
import type { AuthConfig, OwnProfile } from '../shared/domain';

interface UpgradePageProps {
  profile: OwnProfile;
  authConfig: AuthConfig;
  onProfileUpdate: (profile: OwnProfile) => void;
  onBack: () => void;
}

export function UpgradePage({
  profile,
  authConfig,
  onProfileUpdate,
  onBack,
}: UpgradePageProps) {
  const { showToast } = useToast();
  const [busyProduct, setBusyProduct] = useState<string | null>(null);
  const [verifyingSession, setVerifyingSession] = useState(false);
  const [purchaseConfirmed, setPurchaseConfirmed] = useState<string | null>(null);

  // Embedded Stripe Checkout modal state
  const [embeddedSession, setEmbeddedSession] = useState<{
    sessionId: string;
    clientSecret: string;
    product: 'superlikes_5' | 'premium_monthly';
  } | null>(null);
  const [embeddedLoading, setEmbeddedLoading] = useState(false);
  const [embeddedError, setEmbeddedError] = useState<string | null>(null);
  const [hostedUrl, setHostedUrl] = useState<string | null>(null);
  const checkoutContainerRef = useRef<HTMLDivElement | null>(null);
  const embeddedInstanceRef = useRef<StripeEmbeddedCheckout | null>(null);

  // Demo / fallback sandbox state
  const [sandboxProduct, setSandboxProduct] = useState<'superlikes_5' | 'premium_monthly' | null>(
    null
  );

  const search = typeof window !== 'undefined' ? window.location.search : '';
  const justCanceled = search.includes('canceled=1');

  const verifyCompletedSession = useCallback(
    async (sessionId: string) => {
      setVerifyingSession(true);
      try {
        const res = await apiFetch<{
          profile: OwnProfile;
          product: string;
          fulfilled: boolean;
        }>('/api/stripe/verify-session', {
          method: 'POST',
          body: JSON.stringify({ sessionId }),
        });
        onProfileUpdate(res.profile);
        const msg =
          res.product === 'superlikes_5'
            ? 'Added 5 Super Likes to your balance!'
            : 'Welcome to Golden Hour Plus!';
        setPurchaseConfirmed(msg);
        showToast(msg, 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to confirm payment status.',
          'error'
        );
      } finally {
        setVerifyingSession(false);
        setEmbeddedSession(null);
      }
    },
    [onProfileUpdate, showToast]
  );

  // Verify redirect return (?session_id=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const returnedSessionId = params.get('session_id');
    if (!returnedSessionId) return;

    params.delete('session_id');
    const cleanQuery = params.toString();
    const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`;
    window.history.replaceState({}, '', nextUrl);

    void verifyCompletedSession(returnedSessionId);
  }, [verifyCompletedSession]);

  // Mount Stripe Embedded Checkout inside modal
  useEffect(() => {
    if (!embeddedSession || !authConfig.stripePublishableKey || !checkoutContainerRef.current) {
      return;
    }

    let cancelled = false;
    setEmbeddedLoading(true);
    setEmbeddedError(null);

    (async () => {
      try {
        const stripe = await loadStripe(authConfig.stripePublishableKey!);
        if (!stripe) {
          throw new Error('Could not initialize Stripe.js in this browser.');
        }
        if (cancelled || !checkoutContainerRef.current) return;

        const checkout = await stripe.createEmbeddedCheckoutPage({
          clientSecret: embeddedSession.clientSecret,
          onComplete: () => {
            void verifyCompletedSession(embeddedSession.sessionId);
          },
        });

        if (cancelled || !checkoutContainerRef.current) {
          checkout.destroy();
          return;
        }
        embeddedInstanceRef.current = checkout;
        checkout.mount(checkoutContainerRef.current);
      } catch (err) {
        if (!cancelled) {
          setEmbeddedError(
            err instanceof Error ? err.message : 'Failed to load Stripe Checkout.'
          );
        }
      } finally {
        if (!cancelled) {
          setEmbeddedLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (embeddedInstanceRef.current) {
        embeddedInstanceRef.current.destroy();
        embeddedInstanceRef.current = null;
      }
    };
  }, [authConfig.stripePublishableKey, embeddedSession, verifyCompletedSession]);

  const startCheckout = async (product: 'superlikes_5' | 'premium_monthly') => {
    setBusyProduct(product);
    setHostedUrl(null);
    setEmbeddedError(null);
    try {
      const res = await apiFetch<{
        mode: 'stripe_embedded' | 'stripe' | 'sandbox';
        sessionId?: string;
        clientSecret?: string;
        url?: string;
      }>('/api/stripe/checkout', {
        method: 'POST',
        body: JSON.stringify({ product }),
      });

      if (res.mode === 'stripe_embedded' && res.clientSecret && res.sessionId) {
        setEmbeddedSession({
          sessionId: res.sessionId,
          clientSecret: res.clientSecret,
          product,
        });
        return;
      }

      if (res.mode === 'stripe' && res.url) {
        const isEmbeddedFrame = typeof window !== 'undefined' && window.self !== window.top;
        if (isEmbeddedFrame) {
          setHostedUrl(res.url);
        } else {
          window.location.href = res.url;
        }
        return;
      }

      // Demo Mode or unconfigured Stripe fallback
      setSandboxProduct(product);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setBusyProduct(null);
    }
  };

  const openHostedFallback = async (product: 'superlikes_5' | 'premium_monthly') => {
    setBusyProduct(product);
    try {
      const res = await apiFetch<{ mode: string; url?: string }>('/api/stripe/checkout', {
        method: 'POST',
        body: JSON.stringify({ product, uiMode: 'hosted' }),
      });
      if (res.url) {
        setEmbeddedSession(null);
        setHostedUrl(res.url);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open hosted checkout.', 'error');
    } finally {
      setBusyProduct(null);
    }
  };

  const confirmSandboxFulfill = async () => {
    if (!sandboxProduct) return;
    setBusyProduct(sandboxProduct);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/stripe/test-fulfill', {
        method: 'POST',
        body: JSON.stringify({ product: sandboxProduct }),
      });
      onProfileUpdate(res.profile);
      showToast(
        sandboxProduct === 'superlikes_5'
          ? 'Added 5 Super Likes to your balance!'
          : 'Welcome to Golden Hour Plus!',
        'success'
      );
      setSandboxProduct(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Test fulfillment failed.', 'error');
    } finally {
      setBusyProduct(null);
    }
  };

  return (
    <div className="p-4 space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-surface-muted"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display font-bold text-xl">Golden Hour Plus</h1>
      </div>

      {verifyingSession && (
        <div className="rounded-2xl bg-surface border border-border p-4 text-sm text-muted">
          Confirming your Stripe payment...
        </div>
      )}

      {purchaseConfirmed && (
        <div className="rounded-2xl bg-accent/15 border border-accent/30 p-4 text-sm font-medium text-foreground">
          {purchaseConfirmed}
        </div>
      )}

      {justCanceled && (
        <div className="rounded-2xl bg-surface-muted border border-border p-4 text-sm text-muted">
          Checkout was canceled — no charges were made.
        </div>
      )}

      {hostedUrl && (
        <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
          <div className="text-sm font-semibold">Continue to Stripe Checkout</div>
          <p className="text-xs text-muted">
            Stripe opens securely in a new tab so your payment finishes outside the preview frame.
          </p>
          <div className="flex items-center gap-2">
            <a
              href={hostedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              Open Stripe Checkout
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setHostedUrl(null)}
              className="min-h-[42px] px-3 rounded-xl border border-border text-xs font-medium"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Golden Hour Plus Subscription Card */}
      <div className="rounded-3xl bg-gradient-to-br from-primary via-[#D84B9A] to-accent text-white p-6 space-y-4 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-2 font-display font-bold text-xl">
            <Sparkles className="w-5 h-5" />
            Golden Hour Plus
          </div>
          <span className="font-display font-extrabold text-lg tabular-nums">$14.99/mo</span>
        </div>

        <ul className="space-y-2 text-sm text-white/95">
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            See everyone who liked you immediately
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            Unlimited likes in Discover
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            5 weekly Super Likes included
          </li>
        </ul>

        {profile.isPremium ? (
          <div className="rounded-2xl bg-white/20 px-4 py-3 text-center text-sm font-bold">
            Active on your account
          </div>
        ) : (
          <button
            type="button"
            disabled={busyProduct !== null || verifyingSession}
            onClick={() => startCheckout('premium_monthly')}
            className="w-full min-h-[48px] rounded-2xl bg-white text-primary font-bold text-sm hover:bg-white/95 transition-colors disabled:opacity-70"
          >
            {busyProduct === 'premium_monthly'
              ? 'Opening Checkout...'
              : 'Subscribe with Stripe'}
          </button>
        )}
      </div>

      {/* 5 Super Likes Pack */}
      <div className="rounded-3xl bg-surface border border-border p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-secondary/20 flex items-center justify-center">
              <Star className="w-5 h-5 fill-secondary text-secondary" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base">5 Super Likes Pack</h2>
              <p className="text-xs text-muted tabular-nums">
                Current balance: {profile.superLikes}
              </p>
            </div>
          </div>
          <span className="font-display font-bold text-base tabular-nums">$4.99</span>
        </div>

        <p className="text-sm text-muted">
          Stand out at the top of someone&apos;s Likes queue with a Golden Hour star.
        </p>

        <button
          type="button"
          disabled={busyProduct !== null || verifyingSession}
          onClick={() => startCheckout('superlikes_5')}
          className="w-full min-h-[46px] rounded-2xl bg-surface-muted border border-border font-semibold text-sm hover:bg-border/50 transition-colors disabled:opacity-70"
        >
          {busyProduct === 'superlikes_5' ? 'Preparing...' : 'Buy 5 Super Likes'}
        </button>
      </div>

      {/* Real Stripe Embedded Checkout Sheet */}
      {embeddedSession && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Stripe Checkout"
        >
          <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-3xl bg-surface border border-border shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-base">
                <CreditCard className="w-4 h-4 text-accent" />
                <span>
                  {embeddedSession.product === 'superlikes_5'
                    ? '5 Super Likes Pack · $4.99'
                    : 'Golden Hour Plus · $14.99/mo'}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close checkout"
                onClick={() => setEmbeddedSession(null)}
                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center hover:bg-surface-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3">
              {embeddedLoading && (
                <div className="space-y-3 py-4">
                  <Skeleton className="h-10 w-full rounded-xl" />
                  <Skeleton className="h-28 w-full rounded-xl" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              )}

              {embeddedError ? (
                <div className="rounded-2xl bg-primary/10 border border-primary/25 p-4 space-y-3 text-sm">
                  <p className="text-primary font-medium">{embeddedError}</p>
                  <button
                    type="button"
                    onClick={() => openHostedFallback(embeddedSession.product)}
                    className="w-full min-h-[42px] rounded-xl bg-accent text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    Open Hosted Stripe Checkout
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div ref={checkoutContainerRef} className="min-h-[340px]" />
              )}

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => openHostedFallback(embeddedSession.product)}
                  className="text-xs text-muted hover:text-foreground inline-flex items-center gap-1"
                >
                  Trouble viewing the form? Open in a new tab
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sandbox Fallback Modal (Demo Mode or when Stripe keys are unset) */}
      {sandboxProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Stripe test mode checkout"
        >
          <div className="w-full max-w-md rounded-3xl bg-surface border border-border p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 font-display font-bold text-lg">
              <CreditCard className="w-5 h-5 text-accent" />
              Stripe Checkout Preview
            </div>
            <p className="text-sm text-muted">
              Simulate test card <code className="font-mono">4242 4242 4242 4242</code> to preview
              the upgrade flow.
            </p>
            <div className="rounded-2xl bg-surface-muted p-3.5 text-sm flex justify-between font-medium">
              <span>
                {sandboxProduct === 'superlikes_5'
                  ? '5 Super Likes Pack'
                  : 'Golden Hour Plus (Monthly)'}
              </span>
              <span className="tabular-nums font-bold">
                {sandboxProduct === 'superlikes_5' ? '$4.99' : '$14.99/mo'}
              </span>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setSandboxProduct(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-border text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyProduct !== null}
                onClick={confirmSandboxFulfill}
                className="flex-1 min-h-[44px] rounded-xl bg-accent text-white text-sm font-semibold"
              >
                {busyProduct ? 'Processing...' : 'Complete Payment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
