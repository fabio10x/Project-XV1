import { z } from 'zod';

export type Gender = 'woman' | 'man' | 'nonbinary';
export type SwipeAction = 'like' | 'pass' | 'super';
export type LikedItemType = 'photo' | 'prompt';

export interface PromptCatalogItem {
  id: string;
  text: string;
}

export const PROMPT_CATALOG: PromptCatalogItem[] = [
  { id: 'p-sunday', text: 'My ideal Sunday is...' },
  { id: 'p-truths', text: 'Two truths and a lie' },
  { id: 'p-win-over', text: 'The way to win me over is...' },
  { id: 'p-ending', text: 'If our story were a play, the first scene would be...' },
  { id: 'p-weird-hill', text: 'A hill I will happily die on' },
  { id: 'p-first-round', text: 'First round is on me if you...' },
  { id: 'p-green-flag', text: 'My biggest green flag' },
  { id: 'p-soundtrack', text: 'The song I play when cooking dinner' },
  { id: 'p-obsession', text: 'A strangely specific thing I love' },
  { id: 'p-spontaneous', text: 'Most spontaneous thing I did this year' },
  { id: 'p-coffee-order', text: 'My coffee or tea order says I am...' },
  { id: 'p-rainy-day', text: 'Best rainy-day ritual' },
  { id: 'p-book-film', text: 'A book or movie I keep recommending' },
  { id: 'p-travel', text: 'Next stamp I want in my passport' },
  { id: 'p-dinner-guest', text: 'Secret talent nobody expects' },
  { id: 'p-love-language', text: 'How I show someone I care' },
  { id: 'p-late-night', text: 'Late-night snack of choice' },
  { id: 'p-hobby', text: 'Weekend hobby I take a little too seriously' },
  { id: 'p-unpopular', text: 'My harmless unpopular opinion' },
  { id: 'p-together', text: 'Together, we could...' },
  { id: 'p-pet-peeve', text: 'Tiny joy that always brightens my week' },
  { id: 'p-playlist', text: 'Two artists always on my road-trip playlist' },
  { id: 'p-neighborhood', text: 'Favorite corner of my city' },
  { id: 'p-karaoke', text: 'My go-to karaoke duet' },
  { id: 'p-ask-me', text: 'Ask me about...' },
];

export interface CityOption {
  name: string;
  lat: number;
  lng: number;
}

export const CITIES: CityOption[] = [
  { name: 'New York, NY', lat: 40.7128, lng: -74.006 },
  { name: 'Brooklyn, NY', lat: 40.6782, lng: -73.9442 },
  { name: 'San Francisco, CA', lat: 37.7749, lng: -122.4194 },
  { name: 'Los Angeles, CA', lat: 34.0522, lng: -118.2437 },
  { name: 'Chicago, IL', lat: 41.8781, lng: -87.6298 },
  { name: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { name: 'Seattle, WA', lat: 47.6062, lng: -122.3321 },
  { name: 'Boston, MA', lat: 42.3601, lng: -71.0589 },
  { name: 'London, UK', lat: 51.5072, lng: -0.1276 },
  { name: 'Berlin, DE', lat: 52.52, lng: 13.405 },
  { name: 'Paris, FR', lat: 48.8566, lng: 2.3522 },
  { name: 'Toronto, ON', lat: 43.6532, lng: -79.3832 },
];

export interface PhotoRecord {
  id: string;
  profileId: string;
  url: string;
  position: number;
}

export interface ProfilePromptRecord {
  id: string;
  profileId: string;
  promptId: string;
  promptText: string;
  answer: string;
  position: number;
}

export interface OwnProfile {
  id: string;
  email: string;
  displayName: string;
  birthdate: string; // YYYY-MM-DD
  age: number;
  gender: Gender;
  interestedIn: Gender[];
  bio: string;
  city: string;
  lat: number;
  lng: number;
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  isPremium: boolean;
  premiumUntil: string | null;
  superLikes: number;
  stripeCustomerId: string | null;
  isDemo: boolean;
  onboardingComplete: boolean;
  photos: PhotoRecord[];
  prompts: ProfilePromptRecord[];
  createdAt: string;
}

export interface PublicDeckProfile {
  id: string;
  displayName: string;
  age: number;
  gender: Gender;
  bio: string;
  city: string;
  distanceKm: number; // always rounded, never exact coords
  isDemo: boolean;
  photos: PhotoRecord[];
  prompts: ProfilePromptRecord[];
}

export interface MatchContext {
  likedItemType: LikedItemType | null;
  likedItemId: string | null;
  likedItemPreview: string | null;
  comment: string | null;
  initiatorId: string;
}

export interface MatchSummary {
  id: string;
  otherProfile: PublicDeckProfile;
  createdAt: string;
  expiresAt: string;
  firstMessageAt: string | null;
  isExpired: boolean;
  isPermanent: boolean;
  context: MatchContext | null;
  lastMessage: ChatMessage | null;
  unreadCount: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  senderId: string;
  body: string;
  createdAt: string;
  clientStatus?: 'sending' | 'sent' | 'failed';
}

export interface LikerItem {
  swipeId: string;
  profile: PublicDeckProfile;
  action: 'like' | 'super';
  likedItemType: LikedItemType | null;
  likedItemPreview: string | null;
  comment: string | null;
  createdAt: string;
}

export interface LikesSummaryResponse {
  count: number;
  isPremium: boolean;
  blurredSeeds: Array<{ id: string; hue: number; isSuper: boolean }>;
  likers: LikerItem[];
}

export function computeAgeFromBirthdate(birthdate: string, now: Date = new Date()): number {
  const parts = birthdate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return 0;
  }
  const [year, month, day] = parts;
  let age = now.getUTCFullYear() - year;
  const monthDiff = now.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age -= 1;
  }
  return age;
}

export function isAdultBirthdate(birthdate: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate)) {
    return false;
  }
  const parsed = new Date(`${birthdate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed > now) {
    return false;
  }
  const age = computeAgeFromBirthdate(birthdate, now);
  return age >= 18 && age <= 115;
}

export function computeRoundedDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(1, Math.round(R * c));
}

export function isMatchExpired(
  expiresAt: string,
  firstMessageAt: string | null,
  nowMs: number = Date.now()
): boolean {
  if (firstMessageAt) return false;
  return new Date(expiresAt).getTime() <= nowMs;
}

// --- Zod validation schemas ---

export const genderSchema = z.enum(['woman', 'man', 'nonbinary']);

export interface AuthConfig {
  mode: 'clerk' | 'local';
  clerkPublishableKey: string | null;
  supabaseConfigured: boolean;
  supabaseReady?: boolean;
  stripeEnabled?: boolean;
  stripePublishableKey?: string | null;
}

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .refine((val) => /[a-z]/.test(val) && /[A-Z]/.test(val) && /\d/.test(val), {
    message: 'Include uppercase, lowercase, and at least one number',
  });

export const signUpSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: passwordPolicySchema,
});

export const signInSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordPolicySchema,
});

export const onboardingSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(40, 'Name must be 40 characters or fewer'),
  birthdate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
    .refine((val) => isAdultBirthdate(val), {
      message: 'You must be 18 or older to join Romio & Julet',
    }),
  gender: genderSchema,
  interestedIn: z.array(genderSchema).min(1, 'Select at least one preference'),
  bio: z
    .string()
    .trim()
    .min(10, 'Write a short bio (at least 10 characters)')
    .max(400, 'Bio must be 400 characters or fewer'),
  city: z.string().trim().min(2, 'Please pick your city').max(80),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  photos: z
    .array(
      z.object({
        id: z.string().optional(),
        url: z.string().min(1),
      })
    )
    .min(3, 'Add at least 3 photos')
    .max(6, 'Maximum 6 photos allowed'),
  prompts: z
    .array(
      z.object({
        promptId: z.string().min(1),
        answer: z
          .string()
          .trim()
          .min(3, 'Prompt answer is too short')
          .max(240, 'Keep prompt answers under 240 characters'),
      })
    )
    .length(3, 'Answer 3 prompts to help spark real conversations'),
});

export const profileUpdateSchema = onboardingSchema.omit({ birthdate: true }).partial();

export const preferencesSchema = z.object({
  minAge: z.number().int().min(18).max(99),
  maxAge: z.number().int().min(18).max(99),
  maxDistanceKm: z.number().int().min(5).max(5000),
  interestedIn: z.array(genderSchema).min(1).optional(),
}).refine((val) => val.minAge <= val.maxAge, {
  message: 'Minimum age cannot exceed maximum age',
});

export const performSwipeSchema = z.object({
  targetId: z.string().min(1),
  action: z.enum(['like', 'pass', 'super']),
  likedItemType: z.enum(['photo', 'prompt']).nullable().optional(),
  likedItemId: z.string().nullable().optional(),
  comment: z.string().trim().max(240, 'Comment max 240 characters').nullable().optional(),
});

export const sendMessageSchema = z.object({
  id: z.string().uuid().optional(),
  body: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(2000, 'Message cannot exceed 2000 characters'),
});

export const reportSchema = z.object({
  reportedId: z.string().min(1),
  reason: z.enum([
    'harassment',
    'spam_scam',
    'inappropriate_photos',
    'underage_concern',
    'impersonation',
    'other',
  ]),
  details: z.string().trim().max(500).optional(),
});
