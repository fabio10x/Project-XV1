import React, { useCallback, useEffect, useState } from 'react';
import { Heart, Lock, Sparkles, Star, X } from 'lucide-react';
import { ResilientImage, Skeleton, useToast } from '../components/UI';
import { apiFetch } from '../lib/api';
import type { LikesSummaryResponse, MatchSummary, OwnProfile } from '../shared/domain';

interface LikesPageProps {
  profile: OwnProfile;
  onNavigate: (path: string) => void;
  onMatchCreated: (match: MatchSummary) => void;
  onLikesCountChange: (count: number) => void;
}

export function LikesPage({
  profile,
  onNavigate,
  onMatchCreated,
  onLikesCountChange,
}: LikesPageProps) {
  const { showToast } = useToast();
  const [data, setData] = useState<LikesSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadLikes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<LikesSummaryResponse>('/api/likes');
      setData(res);
      onLikesCountChange(res.count);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load likes.');
    } finally {
      setLoading(false);
    }
  }, [onLikesCountChange]);

  useEffect(() => {
    loadLikes();
  }, [loadLikes]);

  const handleRespond = async (targetId: string, action: 'like' | 'pass', name: string) => {
    setBusyId(targetId);
    try {
      const res = await apiFetch<{ matched: boolean; match: MatchSummary | null }>(
        '/api/swipe',
        {
          method: 'POST',
          body: JSON.stringify({ targetId, action }),
        }
      );
      if (res.matched && res.match) {
        onMatchCreated(res.match);
        showToast(`It's a match with ${name}!`, 'success');
        onNavigate(`/chat/${res.match.id}`);
      } else {
        await loadLikes();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="p-4 space-y-4">
        <Skeleton className="h-7 w-44" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-52 rounded-3xl" />
          <Skeleton className="h-52 rounded-3xl" />
          <Skeleton className="h-52 rounded-3xl" />
          <Skeleton className="h-52 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 text-center space-y-4 mt-8">
        <p className="font-display font-bold text-lg">Could not load Likes</p>
        <p className="text-sm text-muted">{error}</p>
        <button
          type="button"
          onClick={loadLikes}
          className="min-h-[44px] px-5 rounded-xl bg-primary text-white text-sm font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display font-bold text-xl">Who Liked You</h1>
          <p className="text-xs text-muted mt-0.5 tabular-nums">
            {data.count} {data.count === 1 ? 'person wants' : 'people want'} to start a story
          </p>
        </div>
      </div>

      {data.count === 0 ? (
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-3 mt-4">
          <Heart className="w-8 h-8 text-primary mx-auto" />
          <h2 className="font-display font-bold text-lg">No waiting likes right now</h2>
          <p className="text-sm text-muted">
            Keep swiping in Discover — anyone who likes your prompts or photos appears here.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/discover')}
            className="min-h-[44px] px-5 rounded-xl bg-primary text-white text-sm font-semibold"
          >
            Back to Discover
          </button>
        </div>
      ) : !profile.isPremium || !data.isPremium ? (
        <div className="space-y-4">
          {/* Free Tier: Count + Blurred Abstract Placeholders Only (zero photo URLs sent) */}
          <div className="rounded-3xl bg-gradient-to-br from-primary/15 via-secondary/15 to-accent/15 border border-border p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Sparkles className="w-4 h-4 text-accent" />
              See all {data.count} admirers instantly
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Upgrade to Golden Hour Plus to reveal everyone who liked you and match in one
              tap. Or keep swiping free in Discover!
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/upgrade')}
              className="w-full min-h-[46px] rounded-2xl bg-gradient-to-r from-primary to-accent text-white font-semibold text-sm hover:opacity-95 transition-opacity"
            >
              Unlock with Golden Hour Plus
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {data.blurredSeeds.map((seed) => (
              <div
                key={seed.id}
                className="relative aspect-[3/4] rounded-3xl overflow-hidden border border-border bg-surface"
              >
                <div
                  className="absolute inset-0 blur-xl scale-110"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, hsl(${seed.hue} 85% 68%), hsl(${
                      (seed.hue + 45) % 360
                    } 70% 48%))`,
                  }}
                />
                <div className="absolute inset-0 bg-black/25 backdrop-blur-md flex flex-col items-center justify-center p-3 text-white text-center gap-2">
                  <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center">
                    {seed.isSuper ? (
                      <Star className="w-5 h-5 fill-secondary text-secondary" />
                    ) : (
                      <Lock className="w-5 h-5" />
                    )}
                  </div>
                  <span className="text-xs font-semibold">
                    {seed.isSuper ? 'Super Liked you' : 'Liked your profile'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* Golden Hour Plus: Full Profiles & Comments */
        <div className="grid grid-cols-1 gap-4">
          {data.likers.map((item) => (
            <article
              key={item.swipeId}
              className="rounded-3xl bg-surface border border-border overflow-hidden shadow-sm"
            >
              <div className="flex gap-3.5 p-3.5">
                <div className="w-24 h-32 rounded-2xl overflow-hidden bg-surface-muted shrink-0">
                  <ResilientImage
                    src={item.profile.photos[0]?.url || ''}
                    alt={item.profile.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display font-bold text-base truncate">
                        {item.profile.displayName}, {item.profile.age}
                      </h2>
                      {item.action === 'super' && (
                        <Star className="w-4 h-4 fill-secondary text-secondary shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {item.profile.city} · {item.profile.distanceKm} km away
                    </p>
                    {item.comment && (
                      <p className="mt-2 text-xs font-medium text-primary bg-primary/10 rounded-xl px-3 py-2">
                        &ldquo;{item.comment}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex gap-2 pt-3">
                    <button
                      type="button"
                      disabled={busyId === item.profile.id}
                      onClick={() =>
                        handleRespond(item.profile.id, 'pass', item.profile.displayName)
                      }
                      aria-label={`Pass on ${item.profile.displayName}`}
                      className="min-h-[44px] px-4 rounded-xl border border-border text-muted hover:text-foreground flex items-center justify-center"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.profile.id}
                      onClick={() =>
                        handleRespond(item.profile.id, 'like', item.profile.displayName)
                      }
                      className="flex-1 min-h-[44px] rounded-xl bg-primary text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-primary-hover"
                    >
                      <Heart className="w-4 h-4 fill-white" />
                      Match Now
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
