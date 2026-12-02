import React, { useState } from 'react';
import { ClerkFailed, ClerkLoaded, ClerkLoading, SignIn, SignUp } from '@clerk/clerk-react';
import { ArrowLeft, Check, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { BrandLogo, Skeleton, useToast } from '../components/UI';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuthConfig, OwnProfile } from '../shared/domain';

interface AuthPageProps {
  mode: 'sign-in' | 'sign-up';
  authConfig: AuthConfig;
  onNavigate: (path: string) => void;
  onAuthenticated: (profile: OwnProfile) => void;
}

export function AuthPage({
  mode,
  authConfig,
  onNavigate,
  onAuthenticated,
}: AuthPageProps) {
  const { showToast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignUp = mode === 'sign-up';

  // Real Clerk SignIn / SignUp UI (includes Continue with Google + email/password)
  if (authConfig.mode === 'clerk') {
    const isEmbeddedFrame = typeof window !== 'undefined' && window.self !== window.top;
    const oauthFlow = isEmbeddedFrame ? 'popup' : 'auto';

    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col justify-center px-5 py-10">
        <div className="w-full max-w-md mx-auto space-y-5">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2 text-sm text-muted hover:text-foreground min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to home
          </button>

          <div className="flex flex-col items-center space-y-4">
            <BrandLogo size="lg" />
            <ClerkLoading>
              <div className="w-full rounded-3xl bg-surface border border-border p-7 space-y-4">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-11 w-full rounded-xl" />
              </div>
            </ClerkLoading>
            <ClerkFailed>
              <div className="w-full rounded-3xl bg-surface border border-border p-7 space-y-4 text-center">
                <h1 className="font-display font-bold text-lg">Unable to load Clerk sign-in</h1>
                <p className="text-sm text-muted leading-relaxed">
                  Your browser blocked or failed to reach Clerk&apos;s authentication script. Disable
                  ad-blockers for this preview or reload the page.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="w-full min-h-[44px] rounded-2xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover"
                >
                  Reload Page
                </button>
              </div>
            </ClerkFailed>
            <ClerkLoaded>
              {isSignUp ? (
                <SignUp
                  routing="hash"
                  signInUrl="/sign-in"
                  fallbackRedirectUrl="/"
                  oauthFlow={oauthFlow}
                  appearance={{
                    variables: {
                      colorPrimary: '#FF4D6D',
                      borderRadius: '1rem',
                    },
                  }}
                />
              ) : (
                <SignIn
                  routing="hash"
                  signUpUrl="/sign-up"
                  fallbackRedirectUrl="/"
                  oauthFlow={oauthFlow}
                  appearance={{
                    variables: {
                      colorPrimary: '#FF4D6D',
                      borderRadius: '1rem',
                    },
                  }}
                />
              )}
            </ClerkLoaded>
          </div>
        </div>
      </div>
    );
  }

  const passwordChecks = {
    length: password.length >= 8,
    upper: /[A-Z]/.test(password),
    lower: /[a-z]/.test(password),
    digit: /\d/.test(password),
  };
  const passwordStrong =
    passwordChecks.length &&
    passwordChecks.upper &&
    passwordChecks.lower &&
    passwordChecks.digit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSignUp) {
      if (!passwordStrong) {
        setError('Use at least 8 characters with uppercase, lowercase, and a number.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      const endpoint = isSignUp ? '/api/auth/signup' : '/api/auth/signin';
      const res = await apiFetch<{ profile: OwnProfile; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.profile);
      showToast(isSignUp ? 'Account created! Complete your profile.' : 'Welcome back!', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col justify-center px-5 py-10">
      <div className="w-full max-w-md mx-auto space-y-6">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-2 text-sm text-muted hover:text-foreground min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to home
        </button>

        <div className="rounded-3xl bg-surface border border-border p-7 sm:p-8 shadow-lg space-y-6">
          <div className="space-y-2">
            <BrandLogo size="lg" />
            <h1 className="font-display font-bold text-2xl tracking-tight pt-2">
              {isSignUp ? 'Create your account' : 'Sign in to your story'}
            </h1>
            <p className="text-sm text-muted">
              {isSignUp
                ? 'Adults 18+ only. Every account and session is strictly isolated.'
                : 'Sign in with your personal email and password.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl bg-primary/10 border border-primary/25 px-4 py-3 text-sm text-primary font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-border bg-background text-sm focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={isSignUp ? 8 : 1}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignUp ? '8+ chars, upper/lower/number' : 'Your password'}
                  className="w-full min-h-[46px] pl-10 pr-12 rounded-xl border border-border bg-background text-sm focus-visible:outline-2 focus-visible:outline-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-muted hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {isSignUp && password.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 mt-2 text-xs">
                  {[
                    [passwordChecks.length, '8+ characters'],
                    [passwordChecks.upper, 'Uppercase letter'],
                    [passwordChecks.lower, 'Lowercase letter'],
                    [passwordChecks.digit, 'Number (0-9)'],
                  ].map(([ok, label], i) => (
                    <div
                      key={i}
                      className={`flex items-center gap-1.5 ${
                        ok ? 'text-accent font-medium' : 'text-muted'
                      }`}
                    >
                      <Check className={`w-3.5 h-3.5 ${ok ? 'opacity-100' : 'opacity-30'}`} />
                      <span>{label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isSignUp && (
              <div>
                <label htmlFor="auth-confirm-password" className="block text-sm font-medium mb-1.5">
                  Confirm password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full min-h-[46px] pl-10 pr-4 rounded-xl border border-border bg-background text-sm focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors disabled:opacity-60"
            >
              {busy ? 'Please wait...' : isSignUp ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          <p className="text-center text-sm text-muted">
            {isSignUp ? 'Already have an account?' : 'New to Romio & Julet?'}{' '}
            <button
              type="button"
              onClick={() => onNavigate(isSignUp ? '/sign-in' : '/sign-up')}
              className="text-primary font-semibold hover:underline"
            >
              {isSignUp ? 'Sign in' : 'Create one'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
