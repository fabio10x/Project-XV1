import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  CITIES,
  PROMPT_CATALOG,
  computeAgeFromBirthdate,
  isAdultBirthdate,
  isMatchExpired,
  type ChatMessage,
  type Gender,
  type LikesSummaryResponse,
  type MatchSummary,
  type OwnProfile,
  type PhotoRecord,
  type ProfilePromptRecord,
  type PublicDeckProfile,
  type SwipeAction,
} from '../src/shared/domain';

export interface SupabaseEnv {
  url: string;
  anonKey: string;
  serviceRoleKey: string | null;
}

export function getSupabaseEnv(): SupabaseEnv | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return {
    url,
    anonKey,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || null,
  };
}

/**
 * Creates a per-request Supabase client using Clerk's Third-Party Auth integration.
 * Every query executes under Postgres RLS as `current_user_id()` (`auth.jwt()->>'sub'`).
 */
export function createClerkSupabaseClient(clerkToken: string): SupabaseClient {
  const cfg = getSupabaseEnv();
  if (!cfg) {
    throw new Error('Supabase environment variables are not configured.');
  }
  return createClient(cfg.url, cfg.anonKey, {
    accessToken: async () => clerkToken,
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createServiceRoleSupabaseClient(): SupabaseClient {
  const cfg = getSupabaseEnv();
  if (!cfg || !cfg.serviceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for administrative operations.');
  }
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function checkSupabaseReady(): Promise<{
  ready: boolean;
  hasDemoProfiles: boolean;
  error: string | null;
}> {
  const cfg = getSupabaseEnv();
  if (!cfg || !cfg.serviceRoleKey) {
    return { ready: false, hasDemoProfiles: false, error: 'Missing Supabase service credentials.' };
  }
  try {
    const admin = createServiceRoleSupabaseClient();
    const { data, error } = await admin
      .from('xv1_profiles')
      .select('id, is_demo')
      .eq('is_demo', true)
      .limit(1);
    if (error) {
      return { ready: false, hasDemoProfiles: false, error: error.message };
    }
    return {
      ready: true,
      hasDemoProfiles: Boolean(data && data.length > 0),
      error: null,
    };
  } catch (err) {
    return {
      ready: false,
      hasDemoProfiles: false,
      error: err instanceof Error ? err.message : 'Unable to reach Supabase.',
    };
  }
}

function getPromptText(promptId: string): string {
  return PROMPT_CATALOG.find((p) => p.id === promptId)?.text ?? 'Prompt';
}

interface DbProfileRow {
  id: string;
  display_name: string;
  birthdate: string;
  gender: Gender;
  interested_in: Gender[];
  bio: string;
  city: string;
  min_age: number;
  max_age: number;
  max_distance_km: number;
  is_premium: boolean;
  premium_until: string | null;
  super_likes: number;
  stripe_customer_id: string | null;
  is_demo: boolean;
  onboarding_complete: boolean;
  created_at: string;
}

export async function ensureSupabaseProfile(
  supabase: SupabaseClient,
  userId: string,
  email: string
): Promise<OwnProfile> {
  const { data: existing } = await supabase
    .from('xv1_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (!existing) {
    const { error: insertErr } = await supabase.from('xv1_profiles').insert({
      id: userId,
      display_name: '',
      birthdate: '1998-01-01',
      gender: 'woman',
      interested_in: ['woman', 'man', 'nonbinary'],
      bio: '',
      city: 'New York, NY',
      onboarding_complete: false,
    });
    if (insertErr) {
      throw new Error(`Unable to initialize Supabase profile: ${insertErr.message}`);
    }
  }

  return getSupabaseOwnProfile(supabase, userId, email);
}

export async function getSupabaseOwnProfile(
  supabase: SupabaseClient,
  userId: string,
  email = ''
): Promise<OwnProfile> {
  const { data: row, error } = await supabase
    .from('xv1_profiles')
    .select('*')
    .eq('id', userId)
    .single<DbProfileRow>();

  if (error || !row) {
    throw new Error(error?.message || 'Profile not found');
  }

  const [{ data: photoRows }, { data: promptRows }] = await Promise.all([
    supabase
      .from('xv1_photos')
      .select('id, profile_id, storage_path, position')
      .eq('profile_id', userId)
      .order('position', { ascending: true }),
    supabase
      .from('xv1_profile_prompts')
      .select('id, profile_id, prompt_id, answer, position')
      .eq('profile_id', userId)
      .order('position', { ascending: true }),
  ]);

  const photos: PhotoRecord[] = (photoRows ?? []).map((p) => ({
    id: String(p.id),
    profileId: String(p.profile_id),
    url: String(p.storage_path),
    position: Number(p.position),
  }));

  const prompts: ProfilePromptRecord[] = (promptRows ?? []).map((p) => ({
    id: String(p.id),
    profileId: String(p.profile_id),
    promptId: String(p.prompt_id),
    promptText: getPromptText(String(p.prompt_id)),
    answer: String(p.answer),
    position: Number(p.position),
  }));

  const matchedCity = CITIES.find((c) => c.name === row.city) ?? CITIES[0];

  return {
    id: row.id,
    email,
    displayName: row.display_name,
    birthdate: row.birthdate,
    age: computeAgeFromBirthdate(row.birthdate),
    gender: row.gender,
    interestedIn: row.interested_in,
    bio: row.bio,
    city: row.city,
    lat: matchedCity.lat,
    lng: matchedCity.lng,
    minAge: row.min_age,
    maxAge: row.max_age,
    maxDistanceKm: row.max_distance_km,
    isPremium: row.is_premium,
    premiumUntil: row.premium_until,
    superLikes: row.super_likes,
    stripeCustomerId: row.stripe_customer_id,
    isDemo: row.is_demo,
    onboardingComplete: row.onboarding_complete,
    photos,
    prompts,
    createdAt: row.created_at,
  };
}

export async function completeSupabaseOnboarding(
  supabase: SupabaseClient,
  userId: string,
  email: string,
  payload: {
    displayName: string;
    birthdate: string;
    gender: Gender;
    interestedIn: Gender[];
    bio: string;
    city: string;
    lat: number;
    lng: number;
    photos: Array<{ url: string }>;
    prompts: Array<{ promptId: string; answer: string }>;
  }
): Promise<OwnProfile> {
  if (!isAdultBirthdate(payload.birthdate)) {
    throw new Error('You must be 18 or older to join Romio & Julet');
  }

  const { error: updateErr } = await supabase
    .from('xv1_profiles')
    .update({
      display_name: payload.displayName.trim(),
      birthdate: payload.birthdate,
      gender: payload.gender,
      interested_in: payload.interestedIn,
      bio: payload.bio.trim(),
      city: payload.city.trim(),
      location: `SRID=4326;POINT(${payload.lng} ${payload.lat})`,
      onboarding_complete: true,
    })
    .eq('id', userId);

  if (updateErr) throw new Error(updateErr.message);

  await supabase.from('xv1_photos').delete().eq('profile_id', userId);
  await supabase.from('xv1_photos').insert(
    payload.photos.map((p, idx) => ({
      profile_id: userId,
      storage_path: p.url,
      position: idx,
    }))
  );

  await supabase.from('xv1_profile_prompts').delete().eq('profile_id', userId);
  await supabase.from('xv1_profile_prompts').insert(
    payload.prompts.map((p, idx) => ({
      profile_id: userId,
      prompt_id: p.promptId,
      answer: p.answer.trim(),
      position: idx,
    }))
  );

  // Seed a few incoming demo likes for new users if they have no incoming swipes yet
  if (getSupabaseEnv()?.serviceRoleKey) {
    const admin = createServiceRoleSupabaseClient();
    const { data: existingLikes } = await admin
      .from('xv1_swipes')
      .select('id')
      .eq('target_id', userId)
      .limit(1);
    if (!existingLikes || existingLikes.length === 0) {
      const { data: demos } = await admin
        .from('xv1_profiles')
        .select('id')
        .eq('is_demo', true)
        .limit(8);
      if (demos && demos.length > 0) {
        await admin.from('xv1_swipes').insert(
          demos.map((d, idx) => ({
            swiper_id: d.id,
            target_id: userId,
            action: idx === 0 ? 'super' : 'like',
            comment:
              idx % 2 === 0
                ? 'Your Sunday routine sounds dangerously close to mine.'
                : null,
          }))
        );
      }
    }
  }

  return getSupabaseOwnProfile(supabase, userId, email);
}

export async function updateSupabaseProfile(
  supabase: SupabaseClient,
  userId: string,
  email: string,
  data: {
    displayName?: string;
    gender?: Gender;
    interestedIn?: Gender[];
    bio?: string;
    city?: string;
    lat?: number;
    lng?: number;
    photos?: Array<{ url: string }>;
    prompts?: Array<{ promptId: string; answer: string }>;
  }
): Promise<OwnProfile> {
  const patch: Record<string, unknown> = {};
  if (data.displayName !== undefined) patch.display_name = data.displayName.trim();
  if (data.gender !== undefined) patch.gender = data.gender;
  if (data.interestedIn !== undefined) patch.interested_in = data.interestedIn;
  if (data.bio !== undefined) patch.bio = data.bio.trim();
  if (data.city !== undefined) patch.city = data.city.trim();
  if (typeof data.lat === 'number' && typeof data.lng === 'number') {
    patch.location = `SRID=4326;POINT(${data.lng} ${data.lat})`;
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase.from('xv1_profiles').update(patch).eq('id', userId);
    if (error) throw new Error(error.message);
  }

  if (data.photos) {
    await supabase.from('xv1_photos').delete().eq('profile_id', userId);
    await supabase.from('xv1_photos').insert(
      data.photos.map((p, idx) => ({
        profile_id: userId,
        storage_path: p.url,
        position: idx,
      }))
    );
  }

  if (data.prompts) {
    await supabase.from('xv1_profile_prompts').delete().eq('profile_id', userId);
    await supabase.from('xv1_profile_prompts').insert(
      data.prompts.map((p, idx) => ({
        profile_id: userId,
        prompt_id: p.promptId,
        answer: p.answer.trim(),
        position: idx,
      }))
    );
  }

  return getSupabaseOwnProfile(supabase, userId, email);
}

export async function resetSupabaseDemoSwipes(userId: string): Promise<void> {
  if (!getSupabaseEnv()?.serviceRoleKey) return;
  const admin = createServiceRoleSupabaseClient();
  const { data: demos } = await admin.from('xv1_profiles').select('id').eq('is_demo', true);
  const demoIds = (demos ?? []).map((d) => String(d.id));
  if (demoIds.length === 0) return;
  await admin
    .from('xv1_swipes')
    .delete()
    .eq('swiper_id', userId)
    .in('target_id', demoIds);
}

export async function getSupabaseDeck(
  supabase: SupabaseClient,
  limit = 20
): Promise<PublicDeckProfile[]> {
  const { data: candidates, error } = await supabase.rpc('xv1_get_deck', {
    p_limit: limit,
  });
  if (error) throw new Error(error.message);

  const rows = (candidates ?? []) as Array<{
    id: string;
    display_name: string;
    age: number;
    gender: Gender;
    bio: string;
    city: string;
    distance_km: number;
    is_demo: boolean;
  }>;

  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [{ data: photos }, { data: prompts }] = await Promise.all([
    supabase
      .from('xv1_photos')
      .select('id, profile_id, storage_path, position')
      .in('profile_id', ids)
      .order('position', { ascending: true }),
    supabase
      .from('xv1_profile_prompts')
      .select('id, profile_id, prompt_id, answer, position')
      .in('profile_id', ids)
      .order('position', { ascending: true }),
  ]);

  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    age: r.age,
    gender: r.gender,
    bio: r.bio,
    city: r.city,
    distanceKm: r.distance_km,
    isDemo: r.is_demo,
    photos: (photos ?? [])
      .filter((p) => p.profile_id === r.id)
      .map((p) => ({
        id: String(p.id),
        profileId: String(p.profile_id),
        url: String(p.storage_path),
        position: Number(p.position),
      })),
    prompts: (prompts ?? [])
      .filter((p) => p.profile_id === r.id)
      .map((p) => ({
        id: String(p.id),
        profileId: String(p.profile_id),
        promptId: String(p.prompt_id),
        promptText: getPromptText(String(p.prompt_id)),
        answer: String(p.answer),
        position: Number(p.position),
      })),
  }));
}

export async function performSupabaseSwipe(
  supabase: SupabaseClient,
  targetId: string,
  action: SwipeAction,
  likedItemType: 'photo' | 'prompt' | null = null,
  likedItemId: string | null = null,
  comment: string | null = null
): Promise<{ matched: boolean; matchId: string | null; superLikes: number }> {
  const { data, error } = await supabase.rpc('xv1_perform_swipe', {
    p_target_id: targetId,
    p_action: action,
    p_liked_item_type: likedItemType,
    p_liked_item_id: likedItemId,
    p_comment: comment,
  });
  if (error) throw new Error(error.message);
  const res = data as { matched: boolean; match_id: string | null; super_likes: number };
  return {
    matched: Boolean(res?.matched),
    matchId: res?.match_id ?? null,
    superLikes: Number(res?.super_likes ?? 0),
  };
}

export async function getSupabaseLikesSummary(
  supabase: SupabaseClient
): Promise<LikesSummaryResponse> {
  const { data, error } = await supabase.rpc('xv1_get_who_liked_me');
  if (error) throw new Error(error.message);
  const res = data as {
    count: number;
    is_premium: boolean;
    likers: Array<{
      swipe_id: string;
      profile_id: string;
      display_name: string;
      age: number;
      city: string;
      action: 'like' | 'super';
      comment: string | null;
      created_at: string;
    }>;
  };

  if (!res.is_premium) {
    return {
      count: res.count,
      isPremium: false,
      blurredSeeds: Array.from({ length: Math.min(12, res.count) }, (_, i) => ({
        id: `blurred_${i}`,
        hue: (i * 43 + 330) % 360,
        isSuper: false,
      })),
      likers: [],
    };
  }

  const ids = res.likers.map((l) => l.profile_id);
  const { data: photos } = ids.length
    ? await supabase
        .from('xv1_photos')
        .select('id, profile_id, storage_path, position')
        .in('profile_id', ids)
        .order('position', { ascending: true })
    : { data: [] };

  return {
    count: res.count,
    isPremium: true,
    blurredSeeds: [],
    likers: res.likers.map((l) => ({
      swipeId: l.swipe_id,
      action: l.action,
      likedItemType: null,
      likedItemPreview: null,
      comment: l.comment,
      createdAt: l.created_at,
      profile: {
        id: l.profile_id,
        displayName: l.display_name,
        age: l.age,
        gender: 'woman',
        bio: '',
        city: l.city,
        distanceKm: 5,
        isDemo: false,
        photos: (photos ?? [])
          .filter((p) => p.profile_id === l.profile_id)
          .map((p) => ({
            id: String(p.id),
            profileId: String(p.profile_id),
            url: String(p.storage_path),
            position: Number(p.position),
          })),
        prompts: [],
      },
    })),
  };
}

export async function getSupabaseMatches(
  supabase: SupabaseClient,
  userId: string
): Promise<MatchSummary[]> {
  const { data: rows, error } = await supabase
    .from('xv1_matches')
    .select('*')
    .or(`user_a.eq.${userId},user_b.eq.${userId}`)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  if (!rows || rows.length === 0) return [];

  const admin = getSupabaseEnv()?.serviceRoleKey
    ? createServiceRoleSupabaseClient()
    : supabase;

  const otherIds = rows.map((r) => (r.user_a === userId ? r.user_b : r.user_a));
  const matchIds = rows.map((r) => r.id);

  const [{ data: others }, { data: photos }, { data: messages }] = await Promise.all([
    admin.from('xv1_profiles').select('id, display_name, birthdate, gender, bio, city, is_demo').in('id', otherIds),
    supabase.from('xv1_photos').select('id, profile_id, storage_path, position').in('profile_id', otherIds).order('position', { ascending: true }),
    supabase.from('xv1_messages').select('*').in('match_id', matchIds).order('created_at', { ascending: false }),
  ]);

  const out: MatchSummary[] = [];
  for (const r of rows) {
    const otherId = r.user_a === userId ? r.user_b : r.user_a;
    const other = (others ?? []).find((o) => o.id === otherId);
    if (!other) continue;

    const matchMsgs = (messages ?? []).filter((m) => m.match_id === r.id);
    const last = matchMsgs[0] ?? null;
    const myLastRead = r.user_a === userId ? r.user_a_last_read_at : r.user_b_last_read_at;
    const unreadCount = matchMsgs.filter(
      (m) => m.sender_id !== userId && (!myLastRead || m.created_at > myLastRead)
    ).length;

    out.push({
      id: r.id,
      otherProfile: {
        id: other.id,
        displayName: other.display_name,
        age: computeAgeFromBirthdate(other.birthdate),
        gender: other.gender,
        bio: other.bio,
        city: other.city,
        distanceKm: 5,
        isDemo: other.is_demo,
        photos: (photos ?? [])
          .filter((p) => p.profile_id === other.id)
          .map((p) => ({
            id: String(p.id),
            profileId: String(p.profile_id),
            url: String(p.storage_path),
            position: Number(p.position),
          })),
        prompts: [],
      },
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      firstMessageAt: r.first_message_at,
      isExpired: isMatchExpired(r.expires_at, r.first_message_at),
      isPermanent: Boolean(r.first_message_at),
      context: r.context ?? null,
      lastMessage: last
        ? {
            id: last.id,
            matchId: last.match_id,
            senderId: last.sender_id,
            body: last.body,
            createdAt: last.created_at,
          }
        : null,
      unreadCount,
    });
  }

  return out;
}

export async function getSupabaseMessages(
  supabase: SupabaseClient,
  matchId: string,
  limit = 50,
  before?: string,
  since?: string
): Promise<ChatMessage[]> {
  let query = supabase
    .from('xv1_messages')
    .select('id, match_id, sender_id, body, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (before) query = query.lt('created_at', before);
  if (since) query = query.gt('created_at', since);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data ?? []).map((m) => ({
    id: String(m.id),
    matchId: String(m.match_id),
    senderId: String(m.sender_id),
    body: String(m.body),
    createdAt: String(m.created_at),
  }));
}

export async function sendSupabaseMessage(
  supabase: SupabaseClient,
  matchId: string,
  senderId: string,
  body: string,
  id?: string
): Promise<ChatMessage> {
  const payload: { id?: string; match_id: string; sender_id: string; body: string } = {
    match_id: matchId,
    sender_id: senderId,
    body,
    ...(id ? { id } : {}),
  };
  const { data, error } = await supabase
    .from('xv1_messages')
    .insert(payload)
    .select('id, match_id, sender_id, body, created_at')
    .single();
  if (error || !data) throw new Error(error?.message || 'Could not send message');
  return {
    id: String(data.id),
    matchId: String(data.match_id),
    senderId: String(data.sender_id),
    body: String(data.body),
    createdAt: String(data.created_at),
  };
}
