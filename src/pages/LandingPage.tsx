import React from 'react';
import { ArrowRight, Clock, Heart, MessageSquareHeart, Moon, ShieldCheck, Sparkles, Sun } from 'lucide-react';
import { BrandLogo, ResilientImage } from '../components/UI';
import { useTheme } from '../lib/theme';
import type { AuthConfig, OwnProfile } from '../shared/domain';

interface LandingPageProps {
  authConfig: AuthConfig;
  onNavigate: (path: string) => void;
  onTryDemo: () => void;
  onAuthenticated: (profile: OwnProfile) => void;
}

export function LandingPage({ authConfig, onNavigate, onTryDemo }: LandingPageProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8 border-b border-border">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="whitespace-nowrap shrink-0"
        >
          <BrandLogo size="md" />
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-muted">
          <a href="#how-it-works" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            How It Works
          </a>
          <a href="#prompts" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Prompts
          </a>
          <a href="#timer" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            24h Timer
          </a>
          <a href="#safety" className="hover:text-foreground transition-colors whitespace-nowrap shrink-0">
            Safety
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-muted hover:text-foreground hover:bg-surface-muted transition-colors"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/sign-in')}
            className="min-h-[40px] px-5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover transition-colors whitespace-nowrap shrink-0"
          >
            Sign In
          </button>
        </div>
      </header>

      {/* Hero Split Section */}
      <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h1
              className="font-display font-extrabold tracking-tight text-foreground leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.75rem)', textWrap: 'balance' }}
            >
              Same story. <span className="text-primary">Better ending.</span>
            </h1>

            <p className="text-base sm:text-lg text-muted leading-relaxed max-w-xl">
              Skip the dead-end "hey" messages. Romio &amp; Julet pairs quick, tactile
              swiping with prompt replies and a 24-hour match clock so real conversations
              actually begin.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/sign-up')}
                className="min-h-[48px] px-6 rounded-2xl bg-primary text-white font-semibold text-sm flex items-center gap-2 hover:bg-primary-hover transition-colors shadow-sm whitespace-nowrap shrink-0"
              >
                Create Your Profile
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTryDemo}
                className="min-h-[48px] px-5 rounded-2xl bg-surface border border-border text-foreground font-semibold text-sm hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0"
              >
                Try Demo
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/sign-in')}
                className="min-h-[48px] px-3 text-sm font-semibold text-muted hover:text-foreground transition-colors whitespace-nowrap shrink-0"
              >
                {authConfig.mode === 'clerk' ? 'Google / Email Sign In' : 'Sign In'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-muted pt-1">
              <span>Adults 18+ only</span>
              <span aria-hidden="true">·</span>
              <span>30 curated profiles ready</span>
              <span aria-hidden="true">·</span>
              <span>24-hour match clock</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] sm:min-h-[360px] rounded-[28px] overflow-hidden border border-border bg-surface shadow-lg">
              <ResilientImage
                src="/src/assets/images/real_hero_couple_1796041535347.jpg"
                alt="Two people sharing coffee on a sunlit rooftop at golden hour"
                className="w-full h-full object-cover lg:h-full"
                fallbackLabel="Golden hour coffee on a sunlit rooftop"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 text-white space-y-1">
                <p className="text-xs font-medium text-white/85">
                  Act I · Prompt reply matched
                </p>
                <p className="font-display font-bold text-lg">
                  "Two strangers reaching for the last almond croissant at 8:15 AM."
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric Bento Feature Section */}
      <section
        id="how-it-works"
        className="max-w-6xl mx-auto px-5 sm:px-8 py-12 border-t border-border"
      >
        <div className="max-w-xl mb-8">
          <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight">
            Built to turn matches into actual dates
          </h2>
          <p className="text-muted mt-2 text-sm sm:text-base">
            Three simple mechanics that replace endless silent queues with momentum.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          <div
            id="prompts"
            className="md:col-span-2 rounded-3xl bg-surface border border-border p-6 sm:p-8 flex flex-col justify-between gap-6"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <MessageSquareHeart className="w-5 h-5" />
              </div>
              <h3 className="font-display font-bold text-xl">
                01. Like a specific photo or prompt
              </h3>
              <p className="text-sm sm:text-base text-muted leading-relaxed max-w-xl">
                Tap any photo or prompt card to attach an optional note before you swipe.
                When it is mutual, your comment opens the chat so neither person has to
                invent an icebreaker from scratch.
              </p>
            </div>
            <div className="rounded-2xl bg-surface-muted p-4 border border-border text-sm">
              <div className="text-xs text-muted mb-1">My ideal Sunday is...</div>
              <div className="font-medium text-foreground">
                "Iced oat latte, farmer&apos;s market peaches, and two hours reading in the park."
              </div>
              <div className="mt-2 pt-2 border-t border-border text-xs text-primary font-medium">
                Note attached: "If you bring the peaches, I know the best bakery nearby."
              </div>
            </div>
          </div>

          <div
            id="timer"
            className="rounded-3xl bg-surface border border-border p-6 sm:p-8 flex flex-col justify-between gap-5"
          >
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-secondary/20 text-foreground flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <h3 className="font-display font-bold text-xl">
                02. 24-hour clock
              </h3>
              <p className="text-sm text-muted leading-relaxed">
                Don&apos;t let a good match end in tragedy. Send one message within 24 hours
                to make the match permanent.
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-primary to-accent text-white p-4">
              <div className="text-xs opacity-90">Time to say hi</div>
              <div className="font-display font-extrabold text-2xl tabular-nums mt-0.5">
                23h 59m
              </div>
            </div>
          </div>

          <div
            id="safety"
            className="rounded-3xl bg-surface border border-border p-6 sm:p-8 space-y-3"
          >
            <div className="w-10 h-10 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h3 className="font-display font-bold text-xl">
              03. Privacy &amp; 18+ safety
            </h3>
            <p className="text-sm text-muted leading-relaxed">
              Exact birthdates and coordinates never leave the server. Block or report any
              profile or chat in two taps, and delete your account anytime.
            </p>
          </div>

          <div className="md:col-span-2 rounded-3xl bg-surface border border-border p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2 max-w-md">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                <Sparkles className="w-4 h-4" />
                Golden Hour Plus
              </div>
              <h3 className="font-display font-bold text-xl">
                See everyone who liked you first
              </h3>
              <p className="text-sm text-muted">
                Browse for free with full swiping and chat, or upgrade to Golden Hour Plus
                for Super Like packs and instant Like reveals.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/sign-up')}
              className="min-h-[48px] px-6 rounded-2xl bg-foreground text-background font-semibold text-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              Join Free (18+)
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="max-w-6xl mx-auto px-5 sm:px-8 py-8 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted">
        <div className="flex items-center gap-2">
          <Heart className="w-3.5 h-3.5 text-primary fill-primary" />
          <span>Romio &amp; Julet — Adults 18+ only</span>
        </div>
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onNavigate('/terms')}
            className="hover:text-foreground transition-colors"
          >
            Terms of Service
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/privacy')}
            className="hover:text-foreground transition-colors"
          >
            Privacy Policy
          </button>
        </div>
      </footer>
    </div>
  );
}
