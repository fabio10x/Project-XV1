import React, { useState } from 'react';
import { Camera, Check, LocateFixed, MapPin, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BrandLogo, ResilientImage, useToast } from '../components/UI';
import { apiFetch } from '../lib/api';
import { compressImageForUpload } from '../lib/imageCompression';
import {
  CITIES,
  PROMPT_CATALOG,
  isAdultBirthdate,
  type Gender,
  type OwnProfile,
} from '../shared/domain';

interface OnboardingPageProps {
  profile: OwnProfile;
  onComplete: (profile: OwnProfile) => void;
  onSignOut: () => void;
}

const STARTER_PHOTOS = [
  '/src/assets/images/real_portrait_clara_1796041536378.jpg',
  '/src/assets/images/real_portrait_julian_1796041536163.jpg',
  '/src/assets/images/real_portrait_mina_1796041536646.jpg',
  '/src/assets/images/real_portrait_marcus_1796041537052.jpg',
  '/src/assets/images/real_portrait_amara_1796041537152.jpg',
  '/src/assets/images/real_hero_couple_1796041535347.jpg',
];

export function OnboardingPage({ profile, onComplete, onSignOut }: OnboardingPageProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [birthdate, setBirthdate] = useState('');
  const [gender, setGender] = useState<Gender>(profile.gender || 'woman');
  const [interestedIn, setInterestedIn] = useState<Gender[]>(
    profile.interestedIn.length > 0 ? profile.interestedIn : ['woman', 'man', 'nonbinary']
  );
  const [bio, setBio] = useState(profile.bio || '');
  const [selectedCity, setSelectedCity] = useState(profile.city || CITIES[0].name);
  const [lat, setLat] = useState(profile.lat || CITIES[0].lat);
  const [lng, setLng] = useState(profile.lng || CITIES[0].lng);
  const [photos, setPhotos] = useState<Array<{ id?: string; url: string }>>(
    profile.photos.map((p) => ({ id: p.id, url: p.url }))
  );
  const [prompts, setPrompts] = useState<Array<{ promptId: string; answer: string }>>([
    { promptId: PROMPT_CATALOG[0].id, answer: '' },
    { promptId: PROMPT_CATALOG[2].id, answer: '' },
    { promptId: PROMPT_CATALOG[3].id, answer: '' },
  ]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);

  const toggleInterested = (g: Gender) => {
    setInterestedIn((prev) =>
      prev.includes(g) ? (prev.length > 1 ? prev.filter((x) => x !== g) : prev) : [...prev, g]
    );
  };

  const handleCitySelect = (cityName: string) => {
    setSelectedCity(cityName);
    const found = CITIES.find((c) => c.name === cityName);
    if (found) {
      setLat(found.lat);
      setLng(found.lng);
    }
  };

  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      showToast('Location unavailable here — pick your city below.', 'info');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(4)));
        setLng(Number(pos.coords.longitude.toFixed(4)));
        setSelectedCity('Current Location');
        setLocating(false);
        showToast('Location updated.', 'success');
      },
      () => {
        setLocating(false);
        showToast('Location permission declined — choose a city from the list.', 'info');
      },
      { timeout: 6000 }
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
      showToast('Photo compressed and uploaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleAddIllustration = (url: string) => {
    if (photos.length >= 6) {
      showToast('Maximum 6 photos reached.', 'info');
      return;
    }
    if (photos.some((p) => p.url === url)) return;
    setPhotos((prev) => [...prev, { url }]);
  };

  const handleNextStep1 = () => {
    if (displayName.trim().length < 2) {
      showToast('Please enter your first name.', 'error');
      return;
    }
    if (!birthdate || !isAdultBirthdate(birthdate)) {
      showToast('You must be 18 or older to join Romio & Julet.', 'error');
      return;
    }
    if (bio.trim().length < 10) {
      showToast('Write at least 10 characters for your bio.', 'error');
      return;
    }
    setStep(2);
  };

  const handleNextStep2 = () => {
    if (photos.length < 3) {
      showToast('Add at least 3 photos to continue.', 'error');
      return;
    }
    setStep(3);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompts.some((p) => p.answer.trim().length < 3)) {
      showToast('Please answer all 3 prompts (at least 3 characters each).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ profile: OwnProfile }>('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          displayName,
          birthdate,
          gender,
          interestedIn,
          bio,
          city: selectedCity,
          lat,
          lng,
          photos,
          prompts,
        }),
      });
      showToast('Profile ready! Let the story begin.', 'success');
      onComplete(res.profile);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not complete onboarding.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground py-8 px-4">
      <div className="max-w-lg mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo size="md" />
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs font-medium text-muted hover:text-foreground min-h-[40px] px-2"
          >
            Sign out
          </button>
        </div>

        {/* Step Progress Indicator */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Step {step} of 3</span>
            <span>
              {step === 1
                ? 'Basics & 18+ Check'
                : step === 2
                ? 'Photos & Location'
                : '3 Conversation Prompts'}
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-primary to-accent transition-all duration-300"
              style={{ width: `${(step / 3) * 100}%` }}
            />
          </div>
        </div>

        <div className="rounded-3xl bg-surface border border-border p-6 sm:p-7 shadow-lg">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl">Introduce yourself</h1>
                <p className="text-sm text-muted mt-1">
                  Adults 18+ only. Your exact birthdate stays private—only your age is shown.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">First name</label>
                <input
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How should matches call you?"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-border bg-background text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1.5">
                  Date of birth (18+ required)
                </label>
                <input
                  type="date"
                  value={birthdate}
                  onChange={(e) => setBirthdate(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-border bg-background text-sm"
                />
                {birthdate && !isAdultBirthdate(birthdate) && (
                  <p className="text-xs text-primary font-medium mt-1.5">
                    You must be 18 or older to join Romio &amp; Julet.
                  </p>
                )}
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
                      className={`min-h-[44px] rounded-xl text-sm font-medium border transition-colors ${
                        gender === val
                          ? 'bg-primary text-white border-primary'
                          : 'bg-background border-border text-foreground hover:bg-surface-muted'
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
                        className={`min-h-[44px] rounded-xl text-sm font-medium border flex items-center justify-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-accent/15 text-accent border-accent'
                            : 'bg-background border-border text-muted hover:text-foreground'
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
                <label className="block text-sm font-medium mb-1.5">Short bio</label>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Weekend obsession, favorite diner, or what you are looking for..."
                  className="w-full p-3.5 rounded-xl border border-border bg-background text-sm"
                />
              </div>

              <button
                type="button"
                onClick={handleNextStep1}
                className="w-full min-h-[48px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors"
              >
                Continue to Photos &amp; City
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl">City &amp; 3–6 photos</h1>
                <p className="text-sm text-muted mt-1">
                  Photos are compressed in your browser before upload. Exact coordinates stay private.
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-sm font-medium">Your city</label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <MapPin className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <select
                      value={selectedCity}
                      onChange={(e) => handleCitySelect(e.target.value)}
                      className="w-full min-h-[46px] pl-10 pr-3 rounded-xl border border-border bg-background text-sm"
                    >
                      {selectedCity === 'Current Location' && (
                        <option value="Current Location">Current Location (GPS)</option>
                      )}
                      {CITIES.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={locating}
                    onClick={handleGeolocate}
                    className="min-h-[46px] px-3.5 rounded-xl border border-border bg-surface-muted hover:bg-border text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <LocateFixed className="w-4 h-4 text-primary" />
                    {locating ? 'Locating...' : 'Use GPS'}
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">Your photos ({photos.length}/6)</span>
                  <span className="text-xs text-muted">Minimum 3</span>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {photos.map((photo, idx) => (
                    <div
                      key={`${photo.url}-${idx}`}
                      className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-border bg-surface-muted"
                    >
                      <ResilientImage
                        src={photo.url}
                        alt={`Uploaded portrait ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-primary transition-colors"
                        aria-label={`Remove photo ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {photos.length < 6 && (
                    <label className="aspect-[3/4] rounded-2xl border-2 border-dashed border-border hover:border-primary/60 flex flex-col items-center justify-center gap-1.5 cursor-pointer text-muted hover:text-primary transition-colors">
                      <Camera className="w-6 h-6" />
                      <span className="text-xs font-medium">
                        {uploading ? 'Uploading...' : 'Upload'}
                      </span>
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

                <div className="rounded-2xl bg-surface-muted p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
                    <Sparkles className="w-3.5 h-3.5 text-secondary" />
                    Quick-pick starter portraits (for instant testing)
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {STARTER_PHOTOS.map((url, idx) => (
                      <button
                        key={url}
                        type="button"
                        onClick={() => handleAddIllustration(url)}
                        className="relative w-12 h-16 rounded-xl overflow-hidden border border-border shrink-0 hover:ring-2 hover:ring-primary transition-all"
                        aria-label={`Add starter photo ${idx + 1}`}
                      >
                        <ResilientImage src={url} alt="" className="w-full h-full object-cover" />
                        <span className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-primary text-white flex items-center justify-center">
                          <Plus className="w-3 h-3" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[48px] px-5 rounded-2xl border border-border font-semibold text-sm"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleNextStep2}
                  className="flex-1 min-h-[48px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors"
                >
                  Continue to Prompts
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <form onSubmit={handleFinish} className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl">Pick 3 prompts</h1>
                <p className="text-sm text-muted mt-1">
                  Matches can like and reply directly to any of your answers.
                </p>
              </div>

              <div className="space-y-4">
                {prompts.map((item, idx) => (
                  <div key={idx} className="rounded-2xl bg-surface-muted p-4 space-y-2.5 border border-border">
                    <select
                      value={item.promptId}
                      onChange={(e) => {
                        const next = [...prompts];
                        next[idx] = { ...next[idx], promptId: e.target.value };
                        setPrompts(next);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-border bg-surface text-sm font-semibold"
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
                      placeholder="Write something specific enough to invite a reply..."
                      className="w-full p-3 rounded-xl border border-border bg-surface text-sm"
                    />
                  </div>
                ))}
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[48px] px-5 rounded-2xl border border-border font-semibold text-sm"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 min-h-[48px] rounded-2xl bg-primary text-white font-semibold text-sm hover:bg-primary-hover transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Saving Profile...' : 'Enter Discover'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
