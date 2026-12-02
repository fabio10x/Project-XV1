import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Clock,
  MoreVertical,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { ResilientImage, SafetyModal, Skeleton, useToast } from '../components/UI';
import { apiFetch, createChatWebSocketAsync } from '../lib/api';
import type { ChatMessage, MatchSummary, OwnProfile } from '../shared/domain';

interface ChatPageProps {
  matchId: string;
  profile: OwnProfile;
  onBack: () => void;
  onMatchChanged: () => void;
}

function formatCountdown(expiresAt: string, nowMs: number): string {
  const diffMs = Math.max(0, new Date(expiresAt).getTime() - nowMs);
  const totalMinutes = Math.floor(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

export function ChatPage({ matchId, profile, onBack, onMatchChanged }: ChatPageProps) {
  const { showToast } = useToast();
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreOlder, setHasMoreOlder] = useState(true);

  const [draft, setDraft] = useState('');
  const [wsStatus, setWsStatus] = useState<'connected' | 'reconnecting'>('connected');
  const [showNewMessagesPill, setShowNewMessagesPill] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const lastTimestampRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
    setShowNewMessagesPill(false);
  }, []);

  const markAsRead = useCallback(() => {
    apiFetch(`/api/matches/${matchId}/read`, { method: 'POST' })
      .then(() => onMatchChanged())
      .catch(() => {});
  }, [matchId, onMatchChanged]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchRes, msgRes] = await Promise.all([
        apiFetch<{ match: MatchSummary }>(`/api/matches/${matchId}`),
        apiFetch<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/messages?limit=50`),
      ]);
      setMatch(matchRes.match);
      setMessages(msgRes.messages);
      setHasMoreOlder(msgRes.messages.length >= 50);
      if (msgRes.messages.length > 0) {
        lastTimestampRef.current = msgRes.messages[msgRes.messages.length - 1].createdAt;
      }
      markAsRead();
      window.setTimeout(() => scrollToBottom(false), 30);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    } finally {
      setLoading(false);
    }
  }, [markAsRead, matchId, scrollToBottom]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // WebSocket Realtime subscription with auto-reconnect and gap-fill refetch
  useEffect(() => {
    let closedByUnmount = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let hasConnectedOnce = false;

    const connect = async () => {
      if (closedByUnmount) return;
      const socket = await createChatWebSocketAsync();
      if (closedByUnmount) {
        socket.close();
        return;
      }
      ws = socket;

      ws.onopen = async () => {
        setWsStatus('connected');
        if (hasConnectedOnce && lastTimestampRef.current) {
          // Refetch missed messages since last known timestamp
          try {
            const res = await apiFetch<{ messages: ChatMessage[] }>(
              `/api/matches/${matchId}/messages?since=${encodeURIComponent(lastTimestampRef.current)}`
            );
            if (res.messages.length > 0) {
              setMessages((prev) => {
                const seen = new Set(prev.map((m) => m.id));
                const additions = res.messages.filter((m) => !seen.has(m.id));
                if (additions.length === 0) return prev;
                const merged = [...prev, ...additions].sort((a, b) =>
                  a.createdAt.localeCompare(b.createdAt)
                );
                lastTimestampRef.current = merged[merged.length - 1].createdAt;
                return merged;
              });
            }
          } catch {
            // Silent gap-fill retry next time
          }
        }
        hasConnectedOnce = true;
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data)) as {
            type: string;
            matchId?: string;
            message?: ChatMessage;
            firstMessageAt?: string | null;
          };

          if (payload.type === 'message:created' && payload.matchId === matchId && payload.message) {
            const incoming = payload.message;
            setMessages((prev) => {
              const existingIdx = prev.findIndex((m) => m.id === incoming.id);
              if (existingIdx !== -1) {
                const next = [...prev];
                next[existingIdx] = { ...incoming, clientStatus: 'sent' };
                return next;
              }
              return [...prev, { ...incoming, clientStatus: 'sent' }];
            });
            lastTimestampRef.current = incoming.createdAt;
            setMatch((prev) =>
              prev && !prev.firstMessageAt && payload.firstMessageAt
                ? { ...prev, firstMessageAt: payload.firstMessageAt, isPermanent: true }
                : prev
            );

            if (isAtBottomRef.current || incoming.senderId === profile.id) {
              window.setTimeout(() => scrollToBottom(true), 20);
              markAsRead();
            } else {
              setShowNewMessagesPill(true);
            }
          } else if (
            (payload.type === 'match:removed' && payload.matchId === matchId) ||
            payload.type === 'user:blocked'
          ) {
            showToast('This conversation is no longer active.', 'info');
            onMatchChanged();
            onBack();
          }
        } catch {
          // Ignore invalid socket frame
        }
      };

      ws.onclose = () => {
        if (closedByUnmount) return;
        setWsStatus('reconnecting');
        reconnectTimer = window.setTimeout(connect, 2000);
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [markAsRead, matchId, onBack, onMatchChanged, profile.id, scrollToBottom, showToast]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 48;
    isAtBottomRef.current = atBottom;
    if (atBottom && showNewMessagesPill) {
      setShowNewMessagesPill(false);
      markAsRead();
    }
  };

  const handleLoadOlder = async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) return;
    setLoadingOlder(true);
    const oldest = messages[0].createdAt;
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/matches/${matchId}/messages?limit=50&before=${encodeURIComponent(oldest)}`
      );
      if (res.messages.length < 50) {
        setHasMoreOlder(false);
      }
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !seen.has(m.id));
        return [...older, ...prev];
      });
    } catch {
      showToast('Could not load earlier messages.', 'error');
    } finally {
      setLoadingOlder(false);
    }
  };

  const sendOptimisticMessage = async (id: string, body: string, isRetry = false) => {
    if (!isRetry) {
      const optimistic: ChatMessage = {
        id,
        matchId,
        senderId: profile.id,
        body,
        createdAt: new Date().toISOString(),
        clientStatus: 'sending',
      };
      setMessages((prev) => [...prev, optimistic]);
      window.setTimeout(() => scrollToBottom(true), 20);
    } else {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, clientStatus: 'sending' } : m))
      );
    }

    try {
      const res = await apiFetch<{ message: ChatMessage; match: MatchSummary }>(
        `/api/matches/${matchId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ id, body }),
        }
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...res.message, clientStatus: 'sent' } : m))
      );
      setMatch(res.match);
      lastTimestampRef.current = res.message.createdAt;
      onMatchChanged();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) => (m.id === id ? { ...m, clientStatus: 'failed' } : m))
      );
      showToast(err instanceof Error ? err.message : 'Message failed to send.', 'error');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !match || match.isExpired) return;
    setDraft('');
    sendOptimisticMessage(crypto.randomUUID(), trimmed);
  };

  if (loading) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-14 w-2/3 ml-auto" />
        <Skeleton className="h-14 w-2/3" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="p-6 text-center space-y-4 mt-8">
        <p className="font-display font-bold text-lg">Conversation unavailable</p>
        <p className="text-sm text-muted">{error || 'This match may have expired.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-5 rounded-xl bg-primary text-white text-sm font-semibold"
        >
          Back to Matches
        </button>
      </div>
    );
  }

  const expired =
    match.isExpired ||
    (!match.firstMessageAt && new Date(match.expiresAt).getTime() <= nowMs);

  return (
    <div className="flex flex-col h-[calc(100dvh-7.5rem)] lg:h-[740px]">
      {/* Chat Header */}
      <div className="px-3 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to matches"
            className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-surface-muted"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-10 h-10 rounded-full overflow-hidden border border-border shrink-0">
            <ResilientImage
              src={match.otherProfile.photos[0]?.url || ''}
              alt={match.otherProfile.displayName}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm truncate">
              {match.otherProfile.displayName}, {match.otherProfile.age}
            </h1>
            <p className="text-[11px] text-muted truncate">{match.otherProfile.city}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSafetyOpen(true)}
          aria-label="Safety, block, report, or unmatch"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-surface-muted text-muted hover:text-foreground"
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </div>

      {/* Reconnecting State */}
      {wsStatus === 'reconnecting' && (
        <div className="bg-secondary/20 text-foreground text-xs font-medium px-4 py-1.5 text-center border-b border-border">
          Reconnecting to live chat...
        </div>
      )}

      {/* 24-Hour Banner */}
      {!match.isPermanent && !expired && (
        <div className="bg-gradient-to-r from-primary/15 to-secondary/20 px-4 py-2 text-xs font-medium flex items-center justify-between border-b border-border shrink-0">
          <span className="flex items-center gap-1.5 text-foreground">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
            Say hi before this story ends
          </span>
          <span className="font-bold text-primary tabular-nums">
            {formatCountdown(match.expiresAt, nowMs)}
          </span>
        </div>
      )}

      {match.isPermanent && (
        <div className="bg-accent/10 px-4 py-1.5 text-[11px] font-medium text-accent flex items-center justify-center gap-1.5 border-b border-border shrink-0">
          <Sparkles className="w-3 h-3" />
          Conversation started — this match never expires
        </div>
      )}

      {/* Message Feed */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-4 space-y-3 relative"
      >
        {hasMoreOlder && messages.length >= 50 && (
          <div className="text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={handleLoadOlder}
              className="text-xs font-semibold text-primary hover:underline py-1"
            >
              {loadingOlder ? 'Loading...' : 'Load earlier messages'}
            </button>
          </div>
        )}

        {/* Match Spark Context Card */}
        {match.context && (
          <div className="rounded-2xl bg-surface border border-border p-3.5 space-y-1.5 text-xs">
            <div className="text-muted font-medium">
              How you matched ({match.context.likedItemType || 'like'})
            </div>
            {match.context.likedItemPreview &&
              (match.context.likedItemType === 'photo' ? (
                <div className="w-16 h-20 rounded-xl overflow-hidden border border-border">
                  <ResilientImage
                    src={match.context.likedItemPreview}
                    alt="Liked photo"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="font-medium text-foreground">
                  {match.context.likedItemPreview}
                </div>
              ))}
            {match.context.comment && (
              <div className="pt-1 text-primary font-semibold">
                &ldquo;{match.context.comment}&rdquo;
              </div>
            )}
          </div>
        )}

        {messages.length === 0 && (
          <div className="text-center py-8 text-sm text-muted">
            Break the ice with something specific from {match.otherProfile.displayName}&apos;s
            prompts!
          </div>
        )}

        {messages.map((msg, idx) => {
          const isMine = msg.senderId === profile.id;
          const prev = messages[idx - 1];
          const showTime =
            !prev ||
            new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() >
              5 * 60_000;

          return (
            <div key={msg.id} className="space-y-1">
              {showTime && (
                <div className="text-center text-[11px] text-muted py-1 tabular-nums">
                  {format(new Date(msg.createdAt), 'MMM d, h:mm a')}
                </div>
              )}

              <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                <div className="max-w-[78%] space-y-1">
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap ${
                      isMine
                        ? 'bg-primary text-white rounded-br-sm'
                        : 'bg-surface border border-border text-foreground rounded-bl-sm'
                    }`}
                  >
                    {msg.body}
                  </div>
                  {isMine && msg.clientStatus === 'sending' && (
                    <div className="text-[10px] text-muted text-right">Sending...</div>
                  )}
                  {isMine && msg.clientStatus === 'failed' && (
                    <button
                      type="button"
                      onClick={() => sendOptimisticMessage(msg.id, msg.body, true)}
                      className="text-[11px] text-primary font-semibold flex items-center gap-1 ml-auto hover:underline"
                    >
                      <AlertCircle className="w-3 h-3" />
                      Failed, tap to retry
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* New Messages Pill when Scrolled Up */}
      {showNewMessagesPill && (
        <div className="flex justify-center -mt-10 mb-2 relative z-10">
          <button
            type="button"
            onClick={() => {
              scrollToBottom(true);
              markAsRead();
            }}
            className="px-3.5 py-1.5 rounded-full bg-accent text-white text-xs font-semibold shadow-lg flex items-center gap-1"
          >
            <ArrowDown className="w-3.5 h-3.5" />
            New messages
          </button>
        </div>
      )}

      {/* Composer or Expired Notice */}
      {expired ? (
        <div className="p-4 bg-surface border-t border-border text-center text-sm text-muted shrink-0">
          This match expired after 24 hours without a message.
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="p-3 bg-surface border-t border-border flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            maxLength={2000}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message ${match.otherProfile.displayName}...`}
            aria-label={`Message ${match.otherProfile.displayName}`}
            className="flex-1 min-h-[44px] px-4 rounded-2xl border border-border bg-background text-sm focus-visible:outline-2 focus-visible:outline-primary"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] rounded-2xl bg-primary text-white flex items-center justify-center hover:bg-primary-hover transition-colors disabled:opacity-45"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      )}

      <SafetyModal
        open={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        targetId={match.otherProfile.id}
        targetName={match.otherProfile.displayName}
        matchId={match.id}
        onCompleted={() => {
          onMatchChanged();
          onBack();
        }}
      />
    </div>
  );
}
