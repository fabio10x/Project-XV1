import React, { createContext, useCallback, useContext, useState } from 'react';
import { Flag, Heart, ShieldAlert, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { apiFetch } from '../lib/api';

// --- Brand Logo: "Romio & Julet" with the ampersand styled as a small heart ---
export function BrandLogo({
  className = '',
  size = 'md',
}: {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const textSize =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';
  const heartSize = size === 'lg' ? 18 : size === 'sm' ? 13 : 15;
  return (
    <span
      className={`inline-flex items-center gap-1 font-display font-extrabold tracking-tight text-foreground whitespace-nowrap shrink-0 ${textSize} ${className}`}
    >
      <span>Romio</span>
      <Heart
        size={heartSize}
        className="text-primary fill-primary shrink-0 -mx-0.5"
        aria-label="and"
      />
      <span>Julet</span>
    </span>
  );
}

// --- Resilient Image with Sunset Fallback ---
export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-secondary/40 via-primary/25 to-accent/30 text-foreground/80 ${className}`}
      >
        <Heart className="w-8 h-8 text-primary/70 mb-1" />
        {fallbackLabel && (
          <span className="text-xs font-medium px-3 text-center">{fallbackLabel}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

// --- Toast System ---
interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

interface ToastContextValue {
  showToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              className={`pointer-events-auto rounded-2xl px-4 py-3 text-sm font-medium shadow-lg border backdrop-blur-md flex items-center justify-between gap-3 ${
                t.tone === 'error'
                  ? 'bg-primary text-white border-primary/40'
                  : t.tone === 'success'
                  ? 'bg-surface text-foreground border-accent/40'
                  : 'bg-surface text-foreground border-border'
              }`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="opacity-70 hover:opacity-100 min-w-[28px] min-h-[28px] flex items-center justify-center"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// --- Skeleton Block ---
export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl bg-surface-muted ${className}`}
      aria-hidden="true"
    />
  );
}

// --- Safety Modal (Block & Report) ---
export function SafetyModal({
  open,
  onClose,
  targetId,
  targetName,
  matchId,
  onCompleted,
}: {
  open: boolean;
  onClose: () => void;
  targetId: string;
  targetName: string;
  matchId?: string;
  onCompleted: (action: 'block' | 'report' | 'unmatch') => void;
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'menu' | 'report'>('menu');
  const [reason, setReason] = useState<
    'harassment' | 'spam_scam' | 'inappropriate_photos' | 'underage_concern' | 'impersonation' | 'other'
  >('harassment');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleBlock = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ blockedId: targetId }),
      });
      showToast(`${targetName} has been blocked.`, 'success');
      onCompleted('block');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not block user.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnmatch = async () => {
    if (!matchId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/matches/${matchId}`, { method: 'DELETE' });
      showToast(`Unmatched with ${targetName}.`, 'info');
      onCompleted('unmatch');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not unmatch.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ reportedId: targetId, reason, details }),
      });
      await apiFetch('/api/blocks', {
        method: 'POST',
        body: JSON.stringify({ blockedId: targetId }),
      });
      showToast(`Report submitted and ${targetName} blocked.`, 'success');
      onCompleted('report');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Safety options for ${targetName}`}
    >
      <div className="w-full max-w-md rounded-3xl bg-surface text-foreground border border-border p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold font-display">
            {mode === 'menu' ? `Safety & ${targetName}` : `Report ${targetName}`}
          </h3>
          <button
            type="button"
            onClick={() => {
              setMode('menu');
              onClose();
            }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-surface-muted"
            aria-label="Close safety dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {mode === 'menu' ? (
          <div className="space-y-3">
            {matchId && (
              <button
                type="button"
                disabled={busy}
                onClick={handleUnmatch}
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-surface-muted hover:bg-border text-left font-medium flex items-center justify-between transition-colors"
              >
                <span>Unmatch {targetName}</span>
                <span className="text-xs text-muted">Ends chat</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={handleBlock}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-surface-muted hover:bg-border text-left font-medium flex items-center gap-3 transition-colors"
            >
              <ShieldAlert className="w-5 h-5 text-primary shrink-0" />
              <div>
                <div>Block {targetName}</div>
                <div className="text-xs text-muted">You will never see each other again</div>
              </div>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMode('report')}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-primary/10 hover:bg-primary/15 text-primary text-left font-medium flex items-center gap-3 transition-colors"
            >
              <Flag className="w-5 h-5 shrink-0" />
              <div>
                <div>Report & Block {targetName}</div>
                <div className="text-xs opacity-80">Flag harmful or fake behavior</div>
              </div>
            </button>
          </div>
        ) : (
          <form onSubmit={handleReportSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-2">Reason</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as typeof reason)}
                className="w-full rounded-xl border border-border bg-background px-3 py-3 text-sm"
              >
                <option value="harassment">Harassment or unwanted messages</option>
                <option value="spam_scam">Spam, solicitation, or scam</option>
                <option value="inappropriate_photos">Inappropriate photos</option>
                <option value="underage_concern">Underage concern (under 18)</option>
                <option value="impersonation">Fake profile or impersonation</option>
                <option value="other">Other safety concern</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Details (optional)</label>
              <textarea
                rows={3}
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Share any context that helps..."
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setMode('menu')}
                className="flex-1 min-h-[44px] rounded-xl border border-border font-medium text-sm"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors"
              >
                {busy ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
