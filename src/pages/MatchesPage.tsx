import React, { useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { Clock, Heart, MessageCircle, Sparkles } from 'lucide-react';
import { ResilientImage, Skeleton } from '../components/UI';
import type { MatchSummary } from '../shared/domain';

interface MatchesPageProps {
  matches: MatchSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenChat: (matchId: string) => void;
  onGoDiscover: () => void;
}

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function MatchesPage({
  matches,
  loading,
  error,
  onRetry,
  onOpenChat,
  onGoDiscover,
}: MatchesPageProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (loading) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-7 w-40" />
        <div className="flex gap-3">
          <Skeleton className="w-20 h-24 rounded-2xl" />
          <Skeleton className="w-20 h-24 rounded-2xl" />
          <Skeleton className="w-20 h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center space-y-4 mt-8">
        <p className="font-display font-bold text-lg">Could not load matches</p>
        <p className="text-sm text-muted">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] px-5 rounded-xl bg-primary text-white text-sm font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  if (matches.length === 0) {
    return (
      <div className="p-6">
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-4 mt-6">
          <div className="w-14 h-14 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
            <Heart className="w-7 h-7 text-primary" />
          </div>
          <div className="space-y-1.5">
            <h1 className="font-display font-bold text-xl">No active matches yet</h1>
            <p className="text-sm text-muted">
              Swipe in Discover and reply to a prompt or photo to start your first 24-hour
              love story.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoDiscover}
            className="min-h-[46px] px-6 rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors"
          >
            Go to Discover
          </button>
        </div>
      </div>
    );
  }

  const pendingFirstMessage = matches.filter((m) => !m.isPermanent);
  const activeConversations = matches.filter((m) => m.isPermanent);

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display font-bold text-xl">Matches</h1>
        <span className="text-xs text-muted tabular-nums">{matches.length} active</span>
      </div>

      {/* Expiring 24h Matches Carousel */}
      {pendingFirstMessage.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-primary" />
              Say hi before time runs out
            </h2>
            <span className="text-xs text-muted">24h timer</span>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2">
            {pendingFirstMessage.map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => onOpenChat(match.id)}
                className="w-28 shrink-0 text-left group focus-visible:outline-2 focus-visible:outline-primary rounded-2xl"
              >
                <div className="relative w-28 h-36 rounded-2xl overflow-hidden border-2 border-primary/70 bg-surface-muted">
                  <ResilientImage
                    src={match.otherProfile.photos[0]?.url || ''}
                    alt={match.otherProfile.displayName}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2 text-white">
                    <div className="text-xs font-bold truncate">
                      {match.otherProfile.displayName}
                    </div>
                    <div className="text-[11px] font-semibold text-secondary tabular-nums">
                      {formatCountdown(match.expiresAt, nowMs)}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">
            Don&apos;t let a good story end in tragedy — one message locks in your match.
          </p>
        </section>
      )}

      {/* Active Permanent Chats */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <MessageCircle className="w-4 h-4 text-accent" />
          Conversations
        </h2>

        {activeConversations.length === 0 ? (
          <div className="rounded-2xl bg-surface border border-border p-5 text-sm text-muted">
            Tap any new match above to send the opening line and make it permanent.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-3xl bg-surface border border-border overflow-hidden">
            {activeConversations.map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => onOpenChat(match.id)}
                className="w-full min-h-[72px] px-4 py-3 flex items-center gap-3.5 text-left hover:bg-surface-muted/70 transition-colors"
              >
                <div className="relative w-13 h-13 rounded-full overflow-hidden border border-border shrink-0">
                  <ResilientImage
                    src={match.otherProfile.photos[0]?.url || ''}
                    alt={match.otherProfile.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm truncate">
                      {match.otherProfile.displayName}
                    </span>
                    {match.lastMessage && (
                      <span className="text-[11px] text-muted tabular-nums shrink-0">
                        {formatDistanceToNowStrict(new Date(match.lastMessage.createdAt), {
                          addSuffix: false,
                        })}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted truncate mt-0.5">
                    {match.lastMessage?.body || 'Conversation started'}
                  </p>
                </div>

                {match.unreadCount > 0 ? (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-primary shrink-0"
                    aria-label={`${match.unreadCount} unread messages`}
                  />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-accent/50 shrink-0" />
                )}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
