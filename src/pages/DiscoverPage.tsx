import React, { useCallback, useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Heart,
  MapPin,
  MessageSquareHeart,
  MoreHorizontal,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { ResilientImage, SafetyModal, Skeleton, useToast } from '../components/UI';
import { apiFetch } from '../lib/api';
import type {
  LikedItemType,
  MatchSummary,
  OwnProfile,
  PublicDeckProfile,
  SwipeAction,
} from '../shared/domain';

interface DiscoverPageProps {
  profile: OwnProfile;
  onProfileUpdate: (profile: OwnProfile) => void;
  onMatchCreated: (match: MatchSummary) => void;
  onNavigate: (path: string) => void;
}

interface TargetedLikeTarget {
  type: LikedItemType;
  id: string;
  label: string;
  preview: string;
}

export function DiscoverPage({
  profile,
  onProfileUpdate,
  onMatchCreated,
  onNavigate,
}: DiscoverPageProps) {
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const [deck, setDeck] = useState<PublicDeckProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [expandedDetails, setExpandedDetails] = useState(false);
  const [swipingBusy, setSwipingBusy] = useState(false);

  // Modals / Sheets
  const [filterOpen, setFilterOpen] = useState(false);
  const [minAge, setMinAge] = useState(profile.minAge);
  const [maxAge, setMaxAge] = useState(profile.maxAge);
  const [maxDistanceKm, setMaxDistanceKm] = useState(profile.maxDistanceKm);
  const [savingFilters, setSavingFilters] = useState(false);

  const [likeTarget, setLikeTarget] = useState<TargetedLikeTarget | null>(null);
  const [likeComment, setLikeComment] = useState('');
  const [safetyTarget, setSafetyTarget] = useState<PublicDeckProfile | null>(null);

  // Full-screen "It's a match!" overlay
  const [activeMatch, setActiveMatch] = useState<MatchSummary | null>(null);
  const [matchOpener, setMatchOpener] = useState('');
  const [sendingOpener, setSendingOpener] = useState(false);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ profiles: PublicDeckProfile[] }>('/api/deck?limit=20');
      setDeck(res.profiles);
      setPhotoIndex(0);
      setExpandedDetails(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery deck.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeck();
  }, [loadDeck]);

  const currentCandidate = deck[0] ?? null;

  const triggerMatchCelebration = useCallback(
    (match: MatchSummary) => {
      setActiveMatch(match);
      setMatchOpener('');
      onMatchCreated(match);
      if (!prefersReducedMotion) {
        confetti({
          particleCount: 90,
          spread: 75,
          origin: { y: 0.55 },
          colors: ['#FF4D6D', '#FFB86B', '#7C5CFF', '#FFF7F0'],
        });
      }
    },
    [onMatchCreated, prefersReducedMotion]
  );

  const handleSwipe = useCallback(
    async (
      action: SwipeAction,
      itemType: LikedItemType | null = null,
      itemId: string | null = null,
      comment: string | null = null
    ) => {
      if (!currentCandidate || swipingBusy) return;
      if (action === 'super' && profile.superLikes <= 0) {
        showToast('Out of Super Likes! Grab a pack in Golden Hour Plus.', 'info');
        onNavigate('/upgrade');
        return;
      }

      setSwipingBusy(true);
      const swipedCandidate = currentCandidate;
      try {
        const res = await apiFetch<{
          matched: boolean;
          match: MatchSummary | null;
          superLikes: number;
        }>('/api/swipe', {
          method: 'POST',
          body: JSON.stringify({
            targetId: swipedCandidate.id,
            action,
            likedItemType: itemType,
            likedItemId: itemId,
            comment,
          }),
        });

        onProfileUpdate({ ...profile, superLikes: res.superLikes });
        setDeck((prev) => prev.slice(1));
        setPhotoIndex(0);
        setExpandedDetails(false);
        setLikeTarget(null);
        setLikeComment('');

        if (res.matched && res.match) {
          triggerMatchCelebration(res.match);
        } else if (action === 'super') {
          showToast(`Super Liked ${swipedCandidate.displayName}!`, 'success');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not record swipe.', 'error');
      } finally {
        setSwipingBusy(false);
      }
    },
    [
      currentCandidate,
      onNavigate,
      onProfileUpdate,
      profile,
      showToast,
      swipingBusy,
      triggerMatchCelebration,
    ]
  );

  // Keyboard support (ArrowLeft = Pass, ArrowRight = Like, ArrowUp = Super Like)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeMatch || filterOpen || likeTarget || safetyTarget) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSwipe('pass');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSwipe('like');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleSwipe('super');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMatch, filterOpen, handleSwipe, likeTarget, safetyTarget]);

  const handleSaveFilters = async (e: React.FormEvent) => {
    e.preventDefault();
    if (minAge > maxAge) {
      showToast('Minimum age cannot exceed maximum age.', 'error');
      return;
    }
    setSavingFilters(true);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ minAge, maxAge, maxDistanceKm }),
      });
      onProfileUpdate(res.profile);
      setFilterOpen(false);
      await loadDeck();
      showToast('Discovery filters updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update filters.', 'error');
    } finally {
      setSavingFilters(false);
    }
  };

  const handleWidenFilters = async () => {
    setMinAge(18);
    setMaxAge(65);
    setMaxDistanceKm(5000);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ minAge: 18, maxAge: 65, maxDistanceKm: 5000 }),
      });
      onProfileUpdate(res.profile);
      await loadDeck();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to widen filters.', 'error');
    }
  };

  const handleResetDemoDeck = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ profiles: PublicDeckProfile[] }>('/api/deck/reset-demo', {
        method: 'POST',
      });
      setDeck(res.profiles);
      setPhotoIndex(0);
      showToast('Demo deck refreshed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reset demo deck.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSendMatchOpener = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatch || !matchOpener.trim() || sendingOpener) return;
    setSendingOpener(true);
    try {
      await apiFetch(`/api/matches/${activeMatch.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          id: crypto.randomUUID(),
          body: matchOpener.trim(),
        }),
      });
      const matchId = activeMatch.id;
      setActiveMatch(null);
      onNavigate(`/chat/${matchId}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not send message.', 'error');
    } finally {
      setSendingOpener(false);
    }
  };

  return (
    <div className="px-4 pt-3 pb-4 space-y-3">
      {/* Compact Discovery Toolbar */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-muted font-medium">
          {profile.city} · {profile.minAge}–{profile.maxAge} yrs ·{' '}
          {profile.maxDistanceKm >= 4000 ? 'Anywhere' : `${profile.maxDistanceKm} km`}
        </div>
        <button
          type="button"
          onClick={() => setFilterOpen(true)}
          className="min-h-[40px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold flex items-center gap-1.5 hover:bg-surface-muted transition-colors"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
          Filters
        </button>
      </div>

      {/* States: Loading / Error / Empty / Card Stack */}
      {loading ? (
        <div className="space-y-3">
          <Skeleton className="w-full h-[480px] rounded-[28px]" />
          <div className="flex justify-center gap-5 pt-1">
            <Skeleton className="w-14 h-14 rounded-full" />
            <Skeleton className="w-14 h-14 rounded-full" />
            <Skeleton className="w-14 h-14 rounded-full" />
          </div>
        </div>
      ) : error ? (
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-4 mt-8">
          <p className="font-display font-bold text-lg">Something went sideways</p>
          <p className="text-sm text-muted">{error}</p>
          <button
            type="button"
            onClick={loadDeck}
            className="min-h-[44px] px-5 rounded-xl bg-primary text-white text-sm font-semibold"
          >
            Try Again
          </button>
        </div>
      ) : !currentCandidate ? (
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-5 mt-6">
          <div className="w-14 h-14 mx-auto rounded-full bg-secondary/20 flex items-center justify-center">
            <Heart className="w-7 h-7 text-primary" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-xl">You&apos;ve met everyone nearby</h2>
            <p className="text-sm text-muted">
              Widen your age or distance filters to discover more stories, or refresh the demo
              deck.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleWidenFilters}
              className="w-full min-h-[46px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors"
            >
              Widen Filters
            </button>
            <button
              type="button"
              onClick={handleResetDemoDeck}
              className="w-full min-h-[46px] rounded-2xl bg-surface-muted border border-border font-semibold text-sm flex items-center justify-center gap-2 hover:bg-border/60 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Replay Demo Profiles
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="relative">
            <AnimatePresence mode="wait">
              <SwipeCard
                key={currentCandidate.id}
                candidate={currentCandidate}
                photoIndex={photoIndex}
                onChangePhoto={setPhotoIndex}
                expandedDetails={expandedDetails}
                onToggleDetails={() => setExpandedDetails((v) => !v)}
                reducedMotion={Boolean(prefersReducedMotion)}
                onSwipeLeft={() => handleSwipe('pass')}
                onSwipeRight={() => handleSwipe('like')}
                onTargetedLike={(target) => {
                  setLikeTarget(target);
                  setLikeComment('');
                }}
                onOpenSafety={() => setSafetyTarget(currentCandidate)}
              />
            </AnimatePresence>
          </div>

          {/* Tactile Action Row */}
          <div
            className="flex items-center justify-center gap-5 pt-1"
            role="group"
            aria-label="Swipe actions"
          >
            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              disabled={swipingBusy}
              onClick={() => handleSwipe('pass')}
              aria-label={`Pass on ${currentCandidate.displayName}`}
              className="w-14 h-14 rounded-full bg-surface border border-border shadow-md flex items-center justify-center text-muted hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-50"
            >
              <X className="w-7 h-7 stroke-[2.4]" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              disabled={swipingBusy}
              onClick={() => handleSwipe('super')}
              aria-label={`Super Like ${currentCandidate.displayName} (${profile.superLikes} remaining)`}
              className="relative w-12 h-12 rounded-full bg-surface border border-secondary/50 shadow-md flex items-center justify-center text-secondary hover:bg-secondary/10 transition-colors disabled:opacity-50"
            >
              <Star className="w-6 h-6 fill-secondary text-secondary" />
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-foreground text-background text-[10px] font-bold tabular-nums flex items-center justify-center">
                {profile.superLikes}
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              disabled={swipingBusy}
              onClick={() => handleSwipe('like')}
              aria-label={`Like ${currentCandidate.displayName}`}
              className="w-15 h-15 rounded-full bg-primary text-white shadow-lg flex items-center justify-center hover:bg-primary-hover transition-colors disabled:opacity-50"
            >
              <Heart className="w-7 h-7 fill-white" />
            </motion.button>
          </div>
        </>
      )}

      {/* Targeted Like & Comment Sheet (Photo or Prompt) */}
      {likeTarget && currentCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Like ${currentCandidate.displayName}'s ${likeTarget.type}`}
        >
          <div className="w-full max-w-md rounded-3xl bg-surface text-foreground border border-border p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg flex items-center gap-2">
                <MessageSquareHeart className="w-5 h-5 text-primary" />
                Reply to {currentCandidate.displayName}
              </h3>
              <button
                type="button"
                onClick={() => setLikeTarget(null)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-surface-muted"
                aria-label="Close comment sheet"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {likeTarget.type === 'photo' ? (
              <div className="flex items-center gap-3 rounded-2xl bg-surface-muted p-3 border border-border">
                <ResilientImage
                  src={likeTarget.preview}
                  alt={likeTarget.label}
                  className="w-14 h-16 rounded-xl object-cover shrink-0"
                />
                <div className="text-sm font-medium">{likeTarget.label}</div>
              </div>
            ) : (
              <div className="rounded-2xl bg-surface-muted p-3.5 border border-border space-y-1">
                <div className="text-xs text-muted">{likeTarget.label}</div>
                <div className="text-sm font-semibold">{likeTarget.preview}</div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-1.5">
                Add an optional comment
              </label>
              <textarea
                rows={3}
                maxLength={240}
                value={likeComment}
                onChange={(e) => setLikeComment(e.target.value)}
                placeholder="Say something specific about this..."
                className="w-full p-3 rounded-xl border border-border bg-background text-sm"
                autoFocus
              />
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={swipingBusy}
                onClick={() =>
                  handleSwipe('super', likeTarget.type, likeTarget.id, likeComment || null)
                }
                className="min-h-[46px] px-4 rounded-xl border border-secondary text-foreground font-semibold text-sm flex items-center gap-1.5 hover:bg-secondary/15"
              >
                <Star className="w-4 h-4 fill-secondary text-secondary" />
                Super
              </button>
              <button
                type="button"
                disabled={swipingBusy}
                onClick={() =>
                  handleSwipe('like', likeTarget.type, likeTarget.id, likeComment || null)
                }
                className="flex-1 min-h-[46px] rounded-xl bg-primary text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-primary-hover"
              >
                <Heart className="w-4 h-4 fill-white" />
                {likeComment.trim() ? 'Send Like & Note' : 'Send Like'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Sheet */}
      {filterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Discovery filters"
        >
          <form
            onSubmit={handleSaveFilters}
            className="w-full max-w-md rounded-3xl bg-surface text-foreground border border-border p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">Discovery Filters</h3>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-surface-muted"
                aria-label="Close filters"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="font-medium">Age range</span>
                <span className="font-bold tabular-nums text-primary">
                  {minAge} – {maxAge}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted">Min age (18+)</label>
                  <input
                    type="number"
                    min={18}
                    max={99}
                    value={minAge}
                    onChange={(e) => setMinAge(Math.max(18, Number(e.target.value)))}
                    className="w-full min-h-[42px] px-3 mt-1 rounded-xl border border-border bg-background text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted">Max age</label>
                  <input
                    type="number"
                    min={18}
                    max={99}
                    value={maxAge}
                    onChange={(e) => setMaxAge(Math.min(99, Number(e.target.value)))}
                    className="w-full min-h-[42px] px-3 mt-1 rounded-xl border border-border bg-background text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="font-medium">Maximum distance</span>
                <span className="font-bold tabular-nums text-primary">
                  {maxDistanceKm >= 4000 ? 'Global (demo)' : `${maxDistanceKm} km`}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={5000}
                step={10}
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                className="w-full accent-primary"
              />
            </div>

            <button
              type="submit"
              disabled={savingFilters}
              className="w-full min-h-[48px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover"
            >
              {savingFilters ? 'Applying...' : 'Apply Filters'}
            </button>
          </form>
        </div>
      )}

      {/* Safety Modal */}
      {safetyTarget && (
        <SafetyModal
          open={Boolean(safetyTarget)}
          onClose={() => setSafetyTarget(null)}
          targetId={safetyTarget.id}
          targetName={safetyTarget.displayName}
          onCompleted={() => {
            setDeck((prev) => prev.filter((p) => p.id !== safetyTarget.id));
            setPhotoIndex(0);
          }}
        />
      )}

      {/* Full-Screen Coral-to-Violet "It's a Match!" Overlay */}
      {activeMatch && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-[90] bg-gradient-to-br from-primary via-[#D84B9A] to-accent text-white flex flex-col items-center justify-center p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="It is a match"
        >
          <div className="w-full max-w-md text-center space-y-6">
            <motion.div
              initial={prefersReducedMotion ? false : { scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-white/20 backdrop-blur-md"
            >
              <Heart className="w-8 h-8 fill-white text-white" />
            </motion.div>

            <div className="space-y-2">
              <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
                A love story begins!
              </h2>
              <p className="text-white/90 text-sm sm:text-base">
                You and {activeMatch.otherProfile.displayName} liked each other.
              </p>
            </div>

            {/* Dual Portraits */}
            <div className="flex items-center justify-center gap-4">
              <div className="w-28 h-36 rounded-3xl overflow-hidden border-2 border-white/80 shadow-xl -rotate-3">
                <ResilientImage
                  src={profile.photos[0]?.url || '/src/assets/images/real_portrait_mina_1796041536646.jpg'}
                  alt={profile.displayName}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="w-28 h-36 rounded-3xl overflow-hidden border-2 border-white/80 shadow-xl rotate-3">
                <ResilientImage
                  src={activeMatch.otherProfile.photos[0]?.url || ''}
                  alt={activeMatch.otherProfile.displayName}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {activeMatch.context?.comment && (
              <div className="rounded-2xl bg-white/15 backdrop-blur-md p-3.5 text-left text-sm">
                <div className="text-xs text-white/80 mb-0.5">Conversation spark</div>
                <div className="font-medium">&ldquo;{activeMatch.context.comment}&rdquo;</div>
              </div>
            )}

            <div className="inline-flex items-center gap-2 text-xs font-semibold text-white/95 bg-black/20 rounded-xl px-3.5 py-2">
              <Clock className="w-4 h-4" />
              Don&apos;t let this one end in tragedy — 24h to say hi
            </div>

            <form onSubmit={handleSendMatchOpener} className="space-y-3 pt-1">
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={500}
                  value={matchOpener}
                  onChange={(e) => setMatchOpener(e.target.value)}
                  placeholder={`Send a first note to ${activeMatch.otherProfile.displayName}...`}
                  className="flex-1 min-h-[48px] px-4 rounded-2xl bg-white text-foreground placeholder:text-muted text-sm font-medium focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!matchOpener.trim() || sendingOpener}
                  aria-label="Send opening message"
                  className="min-w-[48px] min-h-[48px] rounded-2xl bg-foreground text-white flex items-center justify-center disabled:opacity-60"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const id = activeMatch.id;
                    setActiveMatch(null);
                    onNavigate(`/chat/${id}`);
                  }}
                  className="flex-1 min-h-[46px] rounded-2xl bg-white text-primary font-bold text-sm"
                >
                  Open Chat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMatch(null)}
                  className="flex-1 min-h-[46px] rounded-2xl bg-white/20 text-white font-semibold text-sm hover:bg-white/25"
                >
                  Keep Discovering
                </button>
              </div>
            </form>
          </div>
        </motion.div>
      )}
    </div>
  );
}

// --- Spring-Physics Swipeable Card Component ---
function SwipeCard({
  candidate,
  photoIndex,
  onChangePhoto,
  expandedDetails,
  onToggleDetails,
  reducedMotion,
  onSwipeLeft,
  onSwipeRight,
  onTargetedLike,
  onOpenSafety,
}: {
  candidate: PublicDeckProfile;
  photoIndex: number;
  onChangePhoto: (idx: number) => void;
  expandedDetails: boolean;
  onToggleDetails: () => void;
  reducedMotion: boolean;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  onTargetedLike: (target: TargetedLikeTarget) => void;
  onOpenSafety: () => void;
}) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-14, 0, 14]);
  const likeOpacity = useTransform(x, [25, 110], [0, 1]);
  const nopeOpacity = useTransform(x, [-110, -25], [1, 0]);

  const photos = candidate.photos.length > 0 ? candidate.photos : [];
  const currentPhoto = photos[photoIndex] ?? photos[0];
  const featuredPrompt = candidate.prompts[0];

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.x > 110 || info.velocity.x > 520) {
      onSwipeRight();
    } else if (info.offset.x < -110 || info.velocity.x < -520) {
      onSwipeLeft();
    }
  };

  return (
    <motion.article
      style={reducedMotion ? undefined : { x, rotate }}
      drag={reducedMotion ? false : 'x'}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={handleDragEnd}
      initial={reducedMotion ? { opacity: 0 } : { scale: 0.96, opacity: 0 }}
      animate={reducedMotion ? { opacity: 1 } : { scale: 1, opacity: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
      className="rounded-[28px] bg-surface border border-border shadow-xl overflow-hidden select-none touch-pan-y"
    >
      {/* Photo Hero Area */}
      <div className="relative h-[475px] w-full bg-surface-muted overflow-hidden">
        <ResilientImage
          src={currentPhoto?.url || ''}
          alt={`${candidate.displayName}, photo ${photoIndex + 1}`}
          className="w-full h-full object-cover pointer-events-none"
          fallbackLabel={candidate.displayName}
        />

        {/* Photo Story Progress Bars */}
        {photos.length > 1 && (
          <div className="absolute top-3 left-3 right-3 z-20 flex gap-1.5">
            {photos.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangePhoto(idx)}
                aria-label={`View photo ${idx + 1} of ${photos.length}`}
                className="flex-1 py-2 -my-2 flex items-center"
              >
                <span
                  className={`block w-full h-1 rounded-full transition-colors ${
                    idx === photoIndex ? 'bg-white' : 'bg-white/40'
                  }`}
                />
              </button>
            ))}
          </div>
        )}

        {/* Left / Right Tap Zones for Cycling Photos */}
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={() =>
                onChangePhoto((photoIndex - 1 + photos.length) % photos.length)
              }
              aria-label="Previous photo"
              className="absolute inset-y-12 left-0 w-1/3 z-10 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => onChangePhoto((photoIndex + 1) % photos.length)}
              aria-label="Next photo"
              className="absolute inset-y-12 right-0 w-1/3 z-10 cursor-pointer"
            />
          </>
        )}

        {/* LIKE & NOPE Drag Stamps */}
        {!reducedMotion && (
          <>
            <motion.div
              style={{ opacity: likeOpacity }}
              className="pointer-events-none absolute top-10 left-6 z-20 border-4 border-primary text-primary font-display font-extrabold text-2xl px-3 py-1 rounded-xl -rotate-12 bg-white/85"
            >
              LIKE
            </motion.div>
            <motion.div
              style={{ opacity: nopeOpacity }}
              className="pointer-events-none absolute top-10 right-6 z-20 border-4 border-foreground text-foreground font-display font-extrabold text-2xl px-3 py-1 rounded-xl rotate-12 bg-white/85"
            >
              NOPE
            </motion.div>
          </>
        )}

        {/* Safety / Report menu + Comment on Photo trigger */}
        <div className="absolute top-7 right-3 z-20 flex items-center gap-1.5">
          {currentPhoto && (
            <button
              type="button"
              onClick={() =>
                onTargetedLike({
                  type: 'photo',
                  id: currentPhoto.id,
                  label: `Photo ${photoIndex + 1} of ${candidate.displayName}`,
                  preview: currentPhoto.url,
                })
              }
              aria-label="Like and comment on this photo"
              className="min-h-[40px] px-3 rounded-full bg-black/45 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-primary transition-colors"
            >
              <MessageSquareHeart className="w-3.5 h-3.5" />
              Comment
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSafety}
            aria-label={`Safety options for ${candidate.displayName}`}
            className="w-10 h-10 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/65 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>

        {/* Contrast Scrim & Primary Card Info */}
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-20 pb-4 px-5 text-white space-y-2.5">
          <div className="flex items-end justify-between gap-2">
            <div>
              <h2 className="font-display font-extrabold text-2xl leading-tight">
                {candidate.displayName}, <span className="tabular-nums">{candidate.age}</span>
              </h2>
              <p className="text-xs text-white/85 flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {candidate.city} · {candidate.distanceKm} km away
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDetails}
              aria-label={expandedDetails ? 'Collapse profile prompts' : 'Read full bio and prompts'}
              className="min-w-[44px] min-h-[44px] rounded-full bg-white/15 backdrop-blur-md flex items-center justify-center hover:bg-white/25 transition-colors"
            >
              {expandedDetails ? (
                <ChevronDown className="w-5 h-5" />
              ) : (
                <ChevronUp className="w-5 h-5" />
              )}
            </button>
          </div>

          {/* Frosted-Glass Prompt Chip over Photo */}
          {featuredPrompt && (
            <button
              type="button"
              onClick={() =>
                onTargetedLike({
                  type: 'prompt',
                  id: featuredPrompt.id,
                  label: featuredPrompt.promptText,
                  preview: featuredPrompt.answer,
                })
              }
              className="w-full text-left rounded-2xl bg-white/15 hover:bg-white/22 backdrop-blur-md border border-white/20 px-3.5 py-2.5 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-white/80 font-medium">
                <span>{featuredPrompt.promptText}</span>
                <span className="text-secondary font-semibold shrink-0">Tap to reply</span>
              </div>
              <p className="text-sm font-semibold text-white line-clamp-2 mt-0.5">
                {featuredPrompt.answer}
              </p>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Bio & All 3 Prompts */}
      {expandedDetails && (
        <div className="p-5 space-y-4 bg-surface border-t border-border">
          <div>
            <div className="text-xs text-muted font-medium mb-1">About {candidate.displayName}</div>
            <p className="text-sm leading-relaxed text-foreground">{candidate.bio}</p>
          </div>

          <div className="space-y-2.5">
            {candidate.prompts.map((prompt) => (
              <button
                key={prompt.id}
                type="button"
                onClick={() =>
                  onTargetedLike({
                    type: 'prompt',
                    id: prompt.id,
                    label: prompt.promptText,
                    preview: prompt.answer,
                  })
                }
                className="w-full text-left rounded-2xl bg-surface-muted hover:bg-border/50 border border-border p-3.5 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted mb-1">
                  <span>{prompt.promptText}</span>
                  <Heart className="w-3.5 h-3.5 text-primary shrink-0" />
                </div>
                <p className="text-sm font-medium text-foreground">{prompt.answer}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.article>
  );
}
