import React from 'react';
import { Flame, Heart, MessageCircle, Moon, Sparkles, Sun, User } from 'lucide-react';
import { BrandLogo } from './UI';
import { useTheme } from '../lib/theme';
import type { OwnProfile } from '../shared/domain';

export type AppTab = 'discover' | 'likes' | 'matches' | 'profile';

interface AppShellProps {
  profile: OwnProfile;
  activeTab: AppTab;
  unreadMatchesCount: number;
  likesCount: number;
  headerAction?: React.ReactNode;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function AppShell({
  profile,
  activeTab,
  unreadMatchesCount,
  likesCount,
  headerAction,
  onNavigate,
  children,
}: AppShellProps) {
  const { theme, toggleTheme } = useTheme();

  const tabs: Array<{
    id: AppTab;
    label: string;
    path: string;
    icon: typeof Flame;
    badge?: number;
  }> = [
    { id: 'discover', label: 'Discover', path: '/discover', icon: Flame },
    {
      id: 'likes',
      label: 'Likes',
      path: '/likes',
      icon: Heart,
      badge: likesCount > 0 ? likesCount : undefined,
    },
    {
      id: 'matches',
      label: 'Matches',
      path: '/matches',
      icon: MessageCircle,
      badge: unreadMatchesCount > 0 ? unreadMatchesCount : undefined,
    },
    { id: 'profile', label: 'Profile', path: '/profile', icon: User },
  ];

  return (
    <div className="min-h-dvh bg-background text-foreground relative overflow-x-clip">
      {/* Tasteful decorative Sunset background on desktop */}
      <div
        className="pointer-events-none fixed inset-0 hidden lg:block overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-32 -left-32 w-[520px] h-[520px] rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-[460px] h-[460px] rounded-full bg-secondary/15 blur-3xl" />
        <div className="absolute -bottom-32 left-1/4 w-[480px] h-[480px] rounded-full bg-accent/10 blur-3xl" />
      </div>

      <div className="relative z-10 max-w-6xl mx-auto lg:px-8 lg:py-6 flex flex-col lg:flex-row lg:items-start lg:justify-center lg:gap-10 min-h-dvh">
        {/* Desktop left rail: quiet brand anchor & status */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:sticky lg:top-8 space-y-6 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('/discover')}
            className="text-left focus-visible:outline-2 focus-visible:outline-primary rounded-xl p-1 -ml-1"
          >
            <BrandLogo size="lg" />
            <p className="text-sm text-muted mt-1">Same story. Better ending.</p>
          </button>

          <nav className="space-y-1" aria-label="Desktop navigation">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigate(tab.path)}
                  className={`w-full min-h-[44px] px-4 rounded-2xl flex items-center justify-between text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-surface text-primary shadow-sm border border-border'
                      : 'text-muted hover:text-foreground hover:bg-surface/60'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className={`w-5 h-5 ${active ? 'fill-primary/20 text-primary' : ''}`} />
                    {tab.label}
                  </span>
                  {tab.badge !== undefined && (
                    <span className="text-xs font-bold tabular-nums text-primary">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Super Likes</span>
              <span className="font-bold tabular-nums text-foreground">
                {profile.superLikes} left
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted">Membership</span>
              <span className="font-semibold text-accent">
                {profile.isPremium ? 'Golden Hour Plus' : 'Free'}
              </span>
            </div>
            {!profile.isPremium && (
              <button
                type="button"
                onClick={() => onNavigate('/upgrade')}
                className="w-full min-h-[40px] rounded-xl bg-gradient-to-r from-primary to-accent text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Upgrade to Golden Hour Plus
              </button>
            )}
          </div>
        </aside>

        {/* Centered Phone-Width Stage */}
        <div className="w-full max-w-[440px] mx-auto lg:mx-0 flex flex-col min-h-dvh lg:min-h-[820px] lg:max-h-[880px] lg:rounded-[34px] lg:bg-background lg:border lg:border-border lg:shadow-2xl lg:overflow-hidden relative">
          {/* Compact Top App Bar (<= 52px on mobile) */}
          <header className="sticky top-0 z-30 h-13 px-4 bg-background/90 backdrop-blur-md border-b border-border flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/discover')}
              className="min-h-[44px] flex items-center focus-visible:outline-2 focus-visible:outline-primary rounded-lg"
            >
              <BrandLogo size="md" />
            </button>

            <div className="flex items-center gap-1">
              {headerAction}
              <button
                type="button"
                onClick={toggleTheme}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-muted hover:text-foreground hover:bg-surface-muted transition-colors"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 overflow-y-auto pb-20 lg:pb-20">{children}</main>

          {/* Mobile & Stage Fixed Bottom Tab Bar */}
          <nav
            aria-label="Primary navigation"
            className="fixed lg:absolute bottom-0 left-0 right-0 z-40 h-16 bg-surface/95 backdrop-blur-md border-t border-border grid grid-cols-4 items-center px-2"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigate(tab.path)}
                  className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                    active ? 'text-primary' : 'text-muted hover:text-foreground'
                  }`}
                >
                  <div className="relative">
                    <Icon
                      size={22}
                      className={active ? 'fill-primary/20 stroke-[2.3]' : 'stroke-[1.9]'}
                    />
                    {tab.badge !== undefined && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-primary text-white text-[10px] font-bold tabular-nums flex items-center justify-center">
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold tracking-tight leading-none">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Desktop right rail: keyboard hints & 24h rule reminder */}
        <aside className="hidden xl:flex xl:flex-col xl:w-64 xl:sticky xl:top-8 space-y-5 pt-2">
          <div className="rounded-2xl bg-surface border border-border p-5 space-y-3">
            <h2 className="font-display font-bold text-sm text-foreground">
              The 24-hour rule
            </h2>
            <p className="text-xs leading-relaxed text-muted">
              Every new match gives you 24 hours to start the conversation. Send one
              thoughtful message and the story becomes permanent.
            </p>
          </div>

          {activeTab === 'discover' && (
            <div className="rounded-2xl bg-surface border border-border p-5 space-y-3">
              <h2 className="font-display font-bold text-sm text-foreground">
                Keyboard shortcuts
              </h2>
              <div className="space-y-2 text-xs text-muted">
                <div className="flex items-center justify-between">
                  <span>Pass</span>
                  <kbd className="px-2 py-0.5 rounded-md bg-surface-muted border border-border font-mono text-foreground">
                    ←
                  </kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Like</span>
                  <kbd className="px-2 py-0.5 rounded-md bg-surface-muted border border-border font-mono text-foreground">
                    →
                  </kbd>
                </div>
                <div className="flex items-center justify-between">
                  <span>Super Like</span>
                  <kbd className="px-2 py-0.5 rounded-md bg-surface-muted border border-border font-mono text-foreground">
                    ↑
                  </kbd>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
