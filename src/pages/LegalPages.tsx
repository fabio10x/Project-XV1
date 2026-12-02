import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../components/UI';

export function LegalPage({
  type,
  onBack,
}: {
  type: 'terms' | 'privacy';
  onBack: () => void;
}) {
  const isTerms = type === 'terms';
  return (
    <div className="min-h-dvh bg-background text-foreground px-5 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] inline-flex items-center gap-2 text-sm text-muted hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <BrandLogo size="md" />
        </div>

        <article className="rounded-3xl bg-surface border border-border p-7 sm:p-9 space-y-5">
          <h1 className="font-display font-bold text-2xl sm:text-3xl">
            {isTerms ? 'Terms of Service' : 'Privacy Policy'}
          </h1>
          <p className="text-xs text-muted">Effective November 2026 · Placeholder Legal Text</p>

          {isTerms ? (
            <div className="space-y-4 text-sm text-muted leading-relaxed">
              <p>
                <strong className="text-foreground">1. Adults 18+ Only:</strong> You must be at
                least 18 years old to create an account or use Romio &amp; Julet. Age checks are
                enforced at onboarding and on the server.
              </p>
              <p>
                <strong className="text-foreground">2. Respectful Conduct:</strong> Harassment,
                impersonation, spam, or non-consensual content is prohibited. Users can block or
                report any profile or conversation at any time.
              </p>
              <p>
                <strong className="text-foreground">3. 24-Hour Matches &amp; Billing:</strong>{' '}
                Unmessaged matches expire automatically after 24 hours. Super Like packs and
                Golden Hour Plus subscriptions are processed in Stripe test mode during development.
              </p>
            </div>
          ) : (
            <div className="space-y-4 text-sm text-muted leading-relaxed">
              <p>
                <strong className="text-foreground">1. Location &amp; Birthdate Privacy:</strong>{' '}
                Your exact birthdate and geographic coordinates are stored strictly for eligibility
                and distance filtering. Other users see only your calculated age and rounded
                distance.
              </p>
              <p>
                <strong className="text-foreground">2. Photos &amp; Messages:</strong> Photos are
                compressed before upload. Chat messages are visible only to the two participants in
                an active, non-blocked match.
              </p>
              <p>
                <strong className="text-foreground">3. Account Deletion:</strong> You can delete
                your account and all associated photos, swipes, matches, and messages permanently from
                Settings.
              </p>
            </div>
          )}
        </article>
      </div>
    </div>
  );
}
