import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  CreditCard,
  Edit3,
  ExternalLink,
  KeyRound,
  LocateFixed,
  LogOut,
  MapPin,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { ResilientImage, useToast } from '../components/UI';
import { apiFetch, setAuthToken } from '../lib/api';
import { compressImageForUpload } from '../lib/imageCompression';
import { CITIES, PROMPT_CATALOG, type AuthConfig, type Gender, type OwnProfile } from '../shared/domain';

// --- Profile Overview (/profile) ---
export function ProfilePage({
  profile,
  onNavigate,
}: {
  profile: OwnProfile;
  onNavigate: (path: string) => void;
}) {
  return (
    <div className="p-4 space-y-5">
      <div className="rounded-3xl bg-surface border border-border p-5 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-primary shrink-0">
            <ResilientImage
              src={profile.photos[0]?.url || '/src/assets/images/real_portrait_mina_1796041536646.jpg'}
              alt={profile.displayName}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-display font-bold text-xl truncate">
              {profile.displayName}, {profile.age}
            </h1>
            <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
              <MapPin className="w-3.5 h-3.5" />
              {profile.city}
            </p>
            <div className="flex items-center gap-2 mt-2 text-xs font-semibold">
              <span className="text-secondary flex items-center gap-1 tabular-nums">
                <Star className="w-3.5 h-3.5 fill-secondary text-secondary" />
                {profile.superLikes} Super Likes
              </span>
              <span className="text-muted">·</span>
              <span className={profile.isPremium ? 'text-accent' : 'text-muted'}>
                {profile.isPremium ? 'Golden Hour Plus' : 'Free Plan'}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('/profile/edit')}
            className="min-h-[44px] px-4 rounded-2xl bg-surface-muted border border-border text-sm font-semibold flex items-center justify-center gap-2 hover:bg-border/50"
          >
            <Edit3 className="w-4 h-4 text-primary" />
            Edit Profile
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            className="min-h-[44px] px-4 rounded-2xl bg-surface-muted border border-border text-sm font-semibold flex items-center justify-center gap-2 hover:bg-border/50"
          >
            <Settings className="w-4 h-4 text-muted" />
            Settings
          </button>
        </div>
      </div>

      {!profile.isPremium && (
        <div className="rounded-3xl bg-gradient-to-br from-primary to-accent text-white p-5 space-y-3">
          <div className="flex items-center gap-2 font-display font-bold text-lg">
            <Sparkles className="w-5 h-5" />
            Golden Hour Plus
          </div>
          <p className="text-xs text-white/90 leading-relaxed">
            See everyone who liked you, get weekly Super Likes, and never miss a spark.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/upgrade')}
            className="w-full min-h-[44px] rounded-2xl bg-white text-primary font-bold text-sm"
          >
            Explore Upgrades
          </button>
        </div>
      )}

      {/* Profile Preview */}
      <div className="rounded-3xl bg-surface border border-border p-5 space-y-4">
        <h2 className="font-display font-bold text-sm text-muted">How others see you</h2>
        <div className="grid grid-cols-3 gap-2">
          {profile.photos.map((p, idx) => (
            <div
              key={p.id}
              className="aspect-[3/4] rounded-2xl overflow-hidden border border-border bg-surface-muted"
            >
              <ResilientImage
                src={p.url}
                alt={`Profile photo ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </div>

        <div>
          <div className="text-xs text-muted mb-1">Bio</div>
          <p className="text-sm leading-relaxed">{profile.bio}</p>
        </div>

        <div className="space-y-2.5">
          {profile.prompts.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl bg-surface-muted border border-border p-3.5 space-y-1"
            >
              <div className="text-xs text-muted">{p.promptText}</div>
              <div className="text-sm font-medium">{p.answer}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- Edit Profile (/profile/edit) ---
export function ProfileEditPage({
  profile,
  onSave,
  onBack,
}: {
  profile: OwnProfile;
  onSave: (profile: OwnProfile) => void;
  onBack: () => void;
}) {
  const { showToast } = useToast();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [gender, setGender] = useState<Gender>(profile.gender);
  const [interestedIn, setInterestedIn] = useState<Gender[]>(profile.interestedIn);
  const [bio, setBio] = useState(profile.bio);
  const [city, setCity] = useState(profile.city);
  const [lat, setLat] = useState(profile.lat);
  const [lng, setLng] = useState(profile.lng);
  const [photos, setPhotos] = useState<Array<{ id?: string; url: string }>>(
    profile.photos.map((p) => ({ id: p.id, url: p.url }))
  );
  const [prompts, setPrompts] = useState(
    profile.prompts.map((p) => ({ promptId: p.promptId, answer: p.answer }))
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggleInterested = (g: Gender) => {
    setInterestedIn((prev) =>
      prev.includes(g) ? (prev.length > 1 ? prev.filter((x) => x !== g) : prev) : [...prev, g]
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (photos.length + files.length > 6) {
      showToast('Maximum 6 photos allowed.', 'error');
      return;
    }
    setUploading(true);
    try {
      for (const file of files) {
        const compressed = await compressImageForUpload(file);
        const res = await apiFetch<{ url: string }>('/api/photos/upload', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: compressed }),
        });
        setPhotos((prev) => [...prev, { url: res.url }]);
      }
      showToast('Photo uploaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (photos.length < 3) {
      showToast('Keep at least 3 photos on your profile.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName,
          gender,
          interestedIn,
          bio,
          city,
          lat,
          lng,
          photos,
          prompts,
        }),
      });
      onSave(res.profile);
      showToast('Profile saved.', 'success');
      onBack();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-4 space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="font-display font-bold text-lg">Edit Profile</h1>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-hover"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </div>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-4">
        <div className="text-sm font-semibold">Photos ({photos.length}/6)</div>
        <div className="grid grid-cols-3 gap-2.5">
          {photos.map((p, idx) => (
            <div
              key={`${p.url}-${idx}`}
              className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-border bg-surface-muted"
            >
              <ResilientImage src={p.url} alt="" className="w-full h-full object-cover" />
              {photos.length > 3 && (
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center"
                  aria-label="Remove photo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {photos.length < 6 && (
            <label className="aspect-[3/4] rounded-2xl border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 cursor-pointer text-muted hover:text-primary">
              <Camera className="w-5 h-5" />
              <span className="text-xs font-medium">{uploading ? '...' : 'Add'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          )}
        </div>
      </div>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">First name</label>
          <input
            type="text"
            required
            maxLength={40}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">City</label>
          <div className="flex gap-2">
            <select
              value={city}
              onChange={(e) => {
                const name = e.target.value;
                setCity(name);
                const found = CITIES.find((c) => c.name === name);
                if (found) {
                  setLat(found.lat);
                  setLng(found.lng);
                }
              }}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-border bg-background text-sm"
            >
              {!CITIES.some((c) => c.name === city) && <option value={city}>{city}</option>}
              {CITIES.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                navigator.geolocation?.getCurrentPosition((pos) => {
                  setLat(Number(pos.coords.latitude.toFixed(4)));
                  setLng(Number(pos.coords.longitude.toFixed(4)));
                  setCity('Current Location');
                  showToast('Location updated.', 'success');
                });
              }}
              className="min-h-[44px] px-3 rounded-xl border border-border bg-surface-muted text-xs font-medium flex items-center gap-1"
            >
              <LocateFixed className="w-4 h-4 text-primary" />
              GPS
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">I am</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['woman', 'Woman'],
                ['man', 'Man'],
                ['nonbinary', 'Non-binary'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setGender(val)}
                className={`min-h-[42px] rounded-xl text-xs font-semibold border ${
                  gender === val
                    ? 'bg-primary text-white border-primary'
                    : 'bg-background border-border'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Show me</label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['woman', 'Women'],
                ['man', 'Men'],
                ['nonbinary', 'Non-binary'],
              ] as const
            ).map(([val, label]) => {
              const active = interestedIn.includes(val);
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => toggleInterested(val)}
                  className={`min-h-[42px] rounded-xl text-xs font-semibold border flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-accent/15 text-accent border-accent'
                      : 'bg-background border-border text-muted'
                  }`}
                >
                  {active && <Check className="w-3.5 h-3.5" />}
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">Bio</label>
          <textarea
            rows={3}
            maxLength={400}
            required
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full p-3 rounded-xl border border-border bg-background text-sm"
          />
        </div>
      </div>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-3">
        <div className="text-sm font-semibold">Prompts</div>
        {prompts.map((item, idx) => (
          <div key={idx} className="space-y-1.5 rounded-2xl bg-surface-muted p-3 border border-border">
            <select
              value={item.promptId}
              onChange={(e) => {
                const next = [...prompts];
                next[idx] = { ...next[idx], promptId: e.target.value };
                setPrompts(next);
              }}
              className="w-full min-h-[40px] px-2.5 rounded-xl border border-border bg-surface text-xs font-semibold"
            >
              {PROMPT_CATALOG.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.text}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              maxLength={240}
              required
              value={item.answer}
              onChange={(e) => {
                const next = [...prompts];
                next[idx] = { ...next[idx], answer: e.target.value };
                setPrompts(next);
              }}
              className="w-full p-2.5 rounded-xl border border-border bg-surface text-sm"
            />
          </div>
        ))}
      </div>
    </form>
  );
}

// --- Settings & Account Deletion (/settings) ---
export function SettingsPage({
  profile,
  authConfig,
  onSave,
  onRecheckSupabase,
  onSignOut,
  onAccountDeleted,
  onBack,
  onNavigate,
}: {
  profile: OwnProfile;
  authConfig: AuthConfig;
  onSave: (profile: OwnProfile) => void;
  onRecheckSupabase?: () => Promise<void>;
  onSignOut: () => void;
  onAccountDeleted: () => void;
  onBack: () => void;
  onNavigate: (path: string) => void;
}) {
  const { showToast } = useToast();
  const [minAge, setMinAge] = useState(profile.minAge);
  const [maxAge, setMaxAge] = useState(profile.maxAge);
  const [maxDistanceKm, setMaxDistanceKm] = useState(profile.maxDistanceKm);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [resettingSkipped, setResettingSkipped] = useState(false);
  const [checkingSupabase, setCheckingSupabase] = useState(false);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ minAge, maxAge, maxDistanceKm }),
      });
      onSave(res.profile);
      showToast('Preferences saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenBillingPortal = async () => {
    try {
      const res = await apiFetch<{ mode: string; url?: string; message?: string }>(
        '/api/stripe/portal',
        { method: 'POST' }
      );
      if (res.url) {
        const isEmbeddedFrame = typeof window !== 'undefined' && window.self !== window.top;
        if (isEmbeddedFrame) {
          setPortalUrl(res.url);
        } else {
          window.location.href = res.url;
        }
      } else {
        showToast(res.message || 'Billing portal unavailable right now.', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open billing portal.', 'error');
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await apiFetch('/api/account', { method: 'DELETE' });
      showToast('Your account and all data have been permanently deleted.', 'info');
      onAccountDeleted();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Account deletion failed.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    setChangingPassword(true);
    try {
      const res = await apiFetch<{ ok: boolean; token?: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (res.token) setAuthToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast('Password updated and older sessions signed out.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update password.', 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleResetSkipped = async () => {
    if (!window.confirm('Bring back every profile you skipped? Your matches and likes stay as they are.')) {
      return;
    }
    setResettingSkipped(true);
    try {
      const res = await apiFetch<{ ok: boolean; removed: number }>('/api/deck/reset-skipped', {
        method: 'POST',
      });
      showToast(
        res.removed > 0
          ? `Restored ${res.removed} skipped profile${res.removed === 1 ? '' : 's'}.`
          : 'No skipped profiles to restore.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reset skipped profiles.', 'error');
    } finally {
      setResettingSkipped(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setRevokingSessions(true);
    try {
      const res = await apiFetch<{ ok: boolean; token?: string }>('/api/auth/revoke-sessions', {
        method: 'POST',
      });
      if (res.token) setAuthToken(res.token);
      showToast('Signed out of all other sessions.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to revoke sessions.', 'error');
    } finally {
      setRevokingSessions(false);
    }
  };

  return (
    <div className="p-4 space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to profile"
          className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-surface-muted"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="font-display font-bold text-xl">Settings</h1>
      </div>

      <form
        onSubmit={handleSavePrefs}
        className="rounded-3xl bg-surface border border-border p-5 space-y-4"
      >
        <h2 className="font-display font-bold text-base">Discovery preferences</h2>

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

        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-muted">Max distance</span>
            <span className="font-semibold tabular-nums">
              {maxDistanceKm >= 4000 ? 'Anywhere' : `${maxDistanceKm} km`}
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
          disabled={saving}
          className="w-full min-h-[44px] rounded-2xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover"
        >
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-3">
        <h2 className="font-display font-bold text-base">Discovery reset</h2>
        <p className="text-xs text-muted leading-relaxed">
          Profiles you skipped are hidden from your deck. Restore them to see everyone again.
          Your likes and matches are not affected.
        </p>
        <button
          type="button"
          disabled={resettingSkipped}
          onClick={handleResetSkipped}
          className="w-full min-h-[42px] rounded-2xl bg-surface-muted border border-border text-xs font-semibold hover:bg-border/50 disabled:opacity-60"
        >
          {resettingSkipped ? 'Restoring profiles...' : 'Reset Skipped Profiles'}
        </button>
      </div>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            Account &amp; Security
          </h2>
          <span className="text-[11px] font-semibold text-accent">
            {authConfig.mode === 'clerk'
              ? authConfig.supabaseReady
                ? 'Clerk + Supabase'
                : 'Clerk Auth'
              : 'Standard Auth'}
          </span>
        </div>

        <div className="rounded-2xl bg-surface-muted border border-border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
          <span className="text-muted">Signed in as</span>
          <span className="font-semibold truncate">{profile.email || 'Clerk account'}</span>
        </div>

        {authConfig.mode === 'clerk' ? (
          <div className="space-y-2.5">
            <p className="text-xs text-muted leading-relaxed">
              Your login, email verification, and multi-device sessions are managed securely by Clerk.
            </p>
            {authConfig.supabaseConfigured && !authConfig.supabaseReady && (
              <div className="rounded-2xl bg-secondary/15 border border-secondary/40 p-3 space-y-2 text-xs">
                <div className="font-semibold text-foreground">
                  Supabase schema setup pending
                </div>
                <p className="text-muted leading-relaxed">
                  Run <code className="font-mono">supabase/migrations/0001_initial_schema.sql</code> in
                  your Supabase SQL Editor and enable Clerk under Third-Party Auth. Using local
                  storage automatically until ready.
                </p>
                {onRecheckSupabase && (
                  <button
                    type="button"
                    disabled={checkingSupabase}
                    onClick={async () => {
                      setCheckingSupabase(true);
                      try {
                        await onRecheckSupabase();
                      } finally {
                        setCheckingSupabase(false);
                      }
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-surface border border-border font-semibold hover:bg-surface-muted"
                  >
                    {checkingSupabase ? 'Checking...' : 'Re-check Supabase Connection'}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            <form onSubmit={handleChangePassword} className="space-y-2.5 pt-1">
              <div className="text-xs font-semibold text-muted flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Change password
              </div>
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-border bg-background text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="New password (8+ chars, upper/lower/number)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-border bg-background text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-border bg-background text-sm"
              />
              <button
                type="submit"
                disabled={changingPassword}
                className="w-full min-h-[42px] rounded-2xl bg-surface-muted border border-border text-xs font-semibold hover:bg-border/50 disabled:opacity-60"
              >
                {changingPassword ? 'Updating password...' : 'Update Password'}
              </button>
            </form>

            <button
              type="button"
              disabled={revokingSessions}
              onClick={handleRevokeOtherSessions}
              className="w-full min-h-[42px] px-4 rounded-2xl border border-border text-xs font-semibold text-muted hover:text-foreground hover:bg-surface-muted disabled:opacity-60"
            >
              {revokingSessions ? 'Signing out other browsers...' : 'Sign Out of All Other Sessions'}
            </button>
          </>
        )}
      </div>

      <div className="rounded-3xl bg-surface border border-border p-5 space-y-3">
        <h2 className="font-display font-bold text-base">Billing &amp; Legal</h2>
        <button
          type="button"
          onClick={handleOpenBillingPortal}
          className="w-full min-h-[44px] px-4 rounded-2xl bg-surface-muted border border-border text-sm font-medium flex items-center justify-between"
        >
          <span className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-accent" />
            Manage Stripe Subscription
          </span>
          <span className="text-xs text-muted">Portal</span>
        </button>

        {portalUrl && (
          <div className="rounded-2xl bg-surface-muted border border-border p-3 space-y-2 text-xs">
            <div className="font-semibold">Stripe Billing Portal Ready</div>
            <div className="flex items-center gap-2">
              <a
                href={portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[36px] px-3 rounded-xl bg-accent text-white font-semibold flex items-center justify-center gap-1.5"
              >
                Open Billing Portal
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setPortalUrl(null)}
                className="min-h-[36px] px-3 rounded-xl border border-border"
              >
                Close
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-4 pt-1 text-xs text-muted">
          <button type="button" onClick={() => onNavigate('/terms')} className="hover:underline">
            Terms of Service
          </button>
          <button type="button" onClick={() => onNavigate('/privacy')} className="hover:underline">
            Privacy Policy
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[46px] rounded-2xl bg-surface border border-border text-sm font-semibold flex items-center justify-center gap-2 hover:bg-surface-muted"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>

        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="w-full min-h-[46px] rounded-2xl bg-primary/10 text-primary text-sm font-semibold hover:bg-primary/15"
          >
            Delete Account &amp; All Data
          </button>
        ) : (
          <div className="rounded-2xl bg-primary/10 border border-primary/30 p-4 space-y-3">
            <p className="text-xs text-foreground font-medium">
              This permanently removes your profile, photos, swipes, matches, and messages.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 min-h-[42px] rounded-xl border border-border bg-surface text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAccount}
                className="flex-1 min-h-[42px] rounded-xl bg-primary text-white text-xs font-semibold"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
