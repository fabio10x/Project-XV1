import React, { useCallback, useEffect, useState } from 'react';
import { ClerkProvider, useAuth } from '@clerk/clerk-react';
import { AppShell, type AppTab } from './components/AppShell';
import { Skeleton, ToastProvider } from './components/UI';
import { apiFetch, createChatWebSocketAsync, setAuthToken, setTokenProvider } from './lib/api';
import {
  enterDemoSandbox,
  exitDemoSandbox,
  getDemoCurrentProfile,
} from './lib/demoSandbox';
import { ThemeProvider } from './lib/theme';
import { AuthPage } from './pages/AuthPages';
import { ChatPage } from './pages/ChatPage';
import { DiscoverPage } from './pages/DiscoverPage';
import { LandingPage } from './pages/LandingPage';
import { LegalPage } from './pages/LegalPages';
import { LikesPage } from './pages/LikesPage';
import { MatchesPage } from './pages/MatchesPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { ProfileEditPage, ProfilePage, SettingsPage } from './pages/ProfilePages';
import { UpgradePage } from './pages/UpgradePage';
import type { AuthConfig, LikesSummaryResponse, MatchSummary, OwnProfile } from './shared/domain';

interface ClerkBridgeState {
  enabled: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  syncNonce: number;
  signOut: () => Promise<void>;
}

const DEFAULT_LOCAL_BRIDGE: ClerkBridgeState = {
  enabled: false,
  isLoaded: true,
  isSignedIn: false,
  userId: null,
  syncNonce: 0,
  signOut: async () => {},
};

function AppRouter({
  authConfig,
  clerkState,
  onRecheckSupabase,
}: {
  authConfig: AuthConfig;
  clerkState: ClerkBridgeState;
  onRecheckSupabase: () => Promise<void>;
}) {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const [booting, setBooting] = useState(true);
  const [demoMode, setDemoMode] = useState(false);
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [retrySyncCount, setRetrySyncCount] = useState(0);

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [likesCount, setLikesCount] = useState(0);

  const navigate = useCallback((nextPath: string) => {
    const clean = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (window.location.pathname + window.location.search !== clean) {
      window.history.pushState({}, '', clean);
    }
    setPathname(clean.split('?')[0]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshCountsAndMatches = useCallback(async () => {
    setMatchesLoading(true);
    setMatchesError(null);
    try {
      const [mRes, lRes] = await Promise.all([
        apiFetch<{ matches: MatchSummary[] }>('/api/matches'),
        apiFetch<LikesSummaryResponse>('/api/likes'),
      ]);
      setMatches(mRes.matches);
      setLikesCount(lRes.count);
    } catch (err) {
      setMatchesError(err instanceof Error ? err.message : 'Unable to load matches.');
    } finally {
      setMatchesLoading(false);
    }
  }, []);

  // Bootstrap authenticated session (strictly isolated per userId; Demo Mode never reads real user data)
  useEffect(() => {
    let active = true;

    if (demoMode) {
      const demoProfile = getDemoCurrentProfile();
      setProfile(demoProfile);
      setSyncError(null);
      setBooting(false);
      return () => {
        active = false;
      };
    }

    if (clerkState.enabled) {
      if (!clerkState.isLoaded) {
        return () => {
          active = false;
        };
      }
      if (!clerkState.isSignedIn || !clerkState.userId) {
        setAuthToken(null);
        setProfile(null);
        setMatches([]);
        setLikesCount(0);
        setSyncError(null);
        setBooting(false);
        return () => {
          active = false;
        };
      }
      // Wipe any prior user's cached view state before syncing the new Clerk userId
      setProfile(null);
      setMatches([]);
      setLikesCount(0);
      setSyncError(null);
      setBooting(true);

      apiFetch<{ profile: OwnProfile }>('/api/auth/clerk-sync', { method: 'POST' })
        .then((res) => {
          if (!active) return;
          setProfile(res.profile);
          setSyncError(null);
        })
        .catch((err) => {
          if (!active) return;
          setProfile(null);
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Unable to sync your account with the database.'
          );
        })
        .finally(() => {
          if (active) setBooting(false);
        });
      return () => {
        active = false;
      };
    }

    apiFetch<{ profile: OwnProfile | null; token: string | null }>('/api/auth/me')
      .then((res) => {
        if (!active) return;
        setAuthToken(res.token);
        setProfile(res.profile);
      })
      .catch(() => {
        if (!active) return;
        setProfile(null);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [
    demoMode,
    clerkState.enabled,
    clerkState.isLoaded,
    clerkState.isSignedIn,
    clerkState.userId,
    clerkState.syncNonce,
    retrySyncCount,
  ]);

  // Fetch matches & likes once onboarded
  useEffect(() => {
    if (profile?.onboardingComplete) {
      refreshCountsAndMatches();
    }
  }, [profile?.id, profile?.onboardingComplete, refreshCountsAndMatches]);

  // Listen for WebSocket match/message updates while signed in
  useEffect(() => {
    if (!profile?.onboardingComplete) return;
    let closed = false;
    let socket: WebSocket | null = null;
    createChatWebSocketAsync()
      .then((ws) => {
        if (closed) {
          ws.close();
          return;
        }
        socket = ws;
        ws.onmessage = (ev) => {
          try {
            const data = JSON.parse(String(ev.data)) as { type?: string };
            if (
              data.type === 'match:created' ||
              data.type === 'match:removed' ||
              data.type === 'message:created' ||
              data.type === 'user:blocked'
            ) {
              refreshCountsAndMatches();
            }
          } catch {
            // Ignore
          }
        };
      })
      .catch(() => {});

    return () => {
      closed = true;
      socket?.close();
    };
  }, [profile?.id, profile?.onboardingComplete, refreshCountsAndMatches]);

  const handleEnterDemo = () => {
    const demoProfile = enterDemoSandbox();
    setDemoMode(true);
    setMatches([]);
    setLikesCount(0);
    setSyncError(null);
    setProfile(demoProfile);
    navigate('/discover');
  };

  const handleExitDemo = () => {
    exitDemoSandbox();
    setDemoMode(false);
    setProfile(null);
    setMatches([]);
    setLikesCount(0);
    setSyncError(null);
    navigate('/');
  };

  const handleAuthenticated = (nextProfile: OwnProfile) => {
    setMatches([]);
    setLikesCount(0);
    setProfile(nextProfile);
    if (!nextProfile.onboardingComplete) {
      navigate('/onboarding');
    } else {
      navigate('/discover');
    }
  };

  const handleSignOut = async () => {
    if (demoMode) {
      handleExitDemo();
      return;
    }
    await apiFetch('/api/auth/signout', { method: 'POST' }).catch(() => {});
    if (clerkState.enabled) {
      await clerkState.signOut().catch(() => {});
    }
    setAuthToken(null);
    setProfile(null);
    setMatches([]);
    setLikesCount(0);
    setSyncError(null);
    navigate('/');
  };

  if (booting) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-4">
          <Skeleton className="h-10 w-40 mx-auto" />
          <Skeleton className="h-[420px] w-full rounded-[28px]" />
        </div>
      </div>
    );
  }

  // Public Legal routes accessible anytime
  if (pathname === '/terms') {
    return <LegalPage type="terms" onBack={() => navigate(profile ? '/settings' : '/')} />;
  }
  if (pathname === '/privacy') {
    return <LegalPage type="privacy" onBack={() => navigate(profile ? '/settings' : '/')} />;
  }

  // Clerk is signed in, but profile sync failed (e.g., Supabase Third-Party Auth needs enabling)
  if (clerkState.enabled && clerkState.isSignedIn && !profile && syncError) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-surface border border-border p-7 space-y-4 shadow-lg">
          <h1 className="font-display font-bold text-xl">Finish Connecting Auth &amp; Database</h1>
          <p className="text-sm text-muted leading-relaxed">{syncError}</p>
          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRetrySyncCount((c) => c + 1)}
              className="flex-1 min-h-[44px] rounded-2xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] px-4 rounded-2xl border border-border text-sm font-semibold hover:bg-surface-muted"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated routes
  if (!profile) {
    if (pathname === '/sign-in') {
      return (
        <AuthPage
          mode="sign-in"
          authConfig={authConfig}
          onNavigate={navigate}
          onAuthenticated={handleAuthenticated}
        />
      );
    }
    if (pathname === '/sign-up') {
      return (
        <AuthPage
          mode="sign-up"
          authConfig={authConfig}
          onNavigate={navigate}
          onAuthenticated={handleAuthenticated}
        />
      );
    }
    return (
      <LandingPage
        authConfig={authConfig}
        onNavigate={navigate}
        onTryDemo={handleEnterDemo}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  // Strict Onboarding Gate: cannot reach Discover or any app tab until onboardingComplete === true
  if (!profile.onboardingComplete) {
    return (
      <OnboardingPage
        profile={profile}
        onComplete={(completed) => {
          setProfile(completed);
          navigate('/discover');
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  // Redirect auth/landing paths to Discover when already signed in & onboarded
  const effectivePath =
    pathname === '/' || pathname === '/sign-in' || pathname === '/sign-up' || pathname === '/onboarding'
      ? '/discover'
      : pathname;

  const unreadMatchesCount = matches.reduce(
    (sum, m) => sum + (m.unreadCount > 0 || !m.isPermanent ? 1 : 0),
    0
  );

  let activeTab: AppTab = 'discover';
  if (effectivePath.startsWith('/likes')) activeTab = 'likes';
  else if (effectivePath.startsWith('/matches') || effectivePath.startsWith('/chat/'))
    activeTab = 'matches';
  else if (
    effectivePath.startsWith('/profile') ||
    effectivePath.startsWith('/settings') ||
    effectivePath.startsWith('/upgrade')
  )
    activeTab = 'profile';

  const chatMatchId = effectivePath.startsWith('/chat/')
    ? effectivePath.replace('/chat/', '').split('/')[0]
    : null;

  return (
    <AppShell
      profile={profile}
      activeTab={activeTab}
      unreadMatchesCount={unreadMatchesCount}
      likesCount={likesCount}
      onNavigate={navigate}
    >
      {chatMatchId ? (
        <ChatPage
          key={`${profile.id}-${chatMatchId}`}
          matchId={chatMatchId}
          profile={profile}
          onBack={() => navigate('/matches')}
          onMatchChanged={refreshCountsAndMatches}
        />
      ) : effectivePath === '/likes' ? (
        <LikesPage
          key={profile.id}
          profile={profile}
          onNavigate={navigate}
          onMatchCreated={() => refreshCountsAndMatches()}
          onLikesCountChange={setLikesCount}
        />
      ) : effectivePath === '/matches' ? (
        <MatchesPage
          matches={matches}
          loading={matchesLoading}
          error={matchesError}
          onRetry={refreshCountsAndMatches}
          onOpenChat={(id) => navigate(`/chat/${id}`)}
          onGoDiscover={() => navigate('/discover')}
        />
      ) : effectivePath === '/profile/edit' ? (
        <ProfileEditPage
          key={profile.id}
          profile={profile}
          onSave={setProfile}
          onBack={() => navigate('/profile')}
        />
      ) : effectivePath === '/settings' ? (
        <SettingsPage
          key={profile.id}
          profile={profile}
          authConfig={authConfig}
          onSave={setProfile}
          onRecheckSupabase={onRecheckSupabase}
          onSignOut={handleSignOut}
          onAccountDeleted={async () => {
            if (demoMode) {
              handleExitDemo();
              return;
            }
            if (clerkState.enabled) {
              await clerkState.signOut().catch(() => {});
            }
            setAuthToken(null);
            setProfile(null);
            setMatches([]);
            setLikesCount(0);
            navigate('/');
          }}
          onBack={() => navigate('/profile')}
          onNavigate={navigate}
        />
      ) : effectivePath === '/upgrade' ? (
        <UpgradePage
          key={profile.id}
          profile={profile}
          authConfig={authConfig}
          onProfileUpdate={setProfile}
          onBack={() => navigate('/profile')}
        />
      ) : effectivePath === '/profile' ? (
        <ProfilePage key={profile.id} profile={profile} onNavigate={navigate} />
      ) : (
        <DiscoverPage
          key={profile.id}
          profile={profile}
          onProfileUpdate={setProfile}
          onMatchCreated={() => refreshCountsAndMatches()}
          onNavigate={navigate}
        />
      )}
    </AppShell>
  );
}

function ClerkSessionBridge({
  authConfig,
  onRecheckSupabase,
}: {
  authConfig: AuthConfig;
  onRecheckSupabase: () => Promise<void>;
}) {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const [syncNonce, setSyncNonce] = useState(0);

  useEffect(() => {
    setTokenProvider(async () => {
      if (!isSignedIn) return null;
      return getToken();
    });
    if (isSignedIn && userId) {
      getToken()
        .then((tok) => {
          if (tok) setAuthToken(tok);
          setSyncNonce((n) => n + 1);
        })
        .catch(() => {});
    } else {
      setAuthToken(null);
    }
    return () => setTokenProvider(null);
  }, [isSignedIn, userId, getToken]);

  return (
    <AppRouter
      authConfig={authConfig}
      onRecheckSupabase={onRecheckSupabase}
      clerkState={{
        enabled: true,
        isLoaded,
        isSignedIn: Boolean(isSignedIn),
        userId: userId ?? null,
        syncNonce,
        signOut: async () => {
          await signOut();
        },
      }}
    />
  );
}

function RootBootstrap() {
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await apiFetch<AuthConfig>('/api/auth/config', { cache: 'no-store' });
      setAuthConfig(cfg);
    } catch {
      setAuthConfig({
        mode: 'local',
        clerkPublishableKey: null,
        supabaseConfigured: false,
        supabaseReady: false,
      });
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleRecheckSupabase = useCallback(async () => {
    await apiFetch('/api/supabase/recheck', { method: 'POST' }).catch(() => {});
    await loadConfig();
  }, [loadConfig]);

  const handleClerkNavigate = useCallback((to: string, replace: boolean) => {
    try {
      const url = new URL(to, window.location.origin);
      if (url.origin !== window.location.origin) {
        window.location.assign(to);
        return;
      }
      const relative = `${url.pathname}${url.search}${url.hash}`;
      if (replace) {
        window.history.replaceState({}, '', relative);
      } else {
        window.history.pushState({}, '', relative);
      }
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      window.location.assign(to);
    }
  }, []);

  if (!authConfig) {
    return (
      <div className="min-h-dvh bg-background flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-4">
          <Skeleton className="h-10 w-40 mx-auto" />
          <Skeleton className="h-[420px] w-full rounded-[28px]" />
        </div>
      </div>
    );
  }

  if (authConfig.mode === 'clerk' && authConfig.clerkPublishableKey) {
    return (
      <ClerkProvider
        publishableKey={authConfig.clerkPublishableKey}
        signInUrl="/sign-in"
        signUpUrl="/sign-up"
        routerPush={(to) => handleClerkNavigate(to, false)}
        routerReplace={(to) => handleClerkNavigate(to, true)}
      >
        <ClerkSessionBridge
          authConfig={authConfig}
          onRecheckSupabase={handleRecheckSupabase}
        />
      </ClerkProvider>
    );
  }

  return (
    <AppRouter
      authConfig={authConfig}
      clerkState={DEFAULT_LOCAL_BRIDGE}
      onRecheckSupabase={handleRecheckSupabase}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <RootBootstrap />
      </ToastProvider>
    </ThemeProvider>
  );
}
