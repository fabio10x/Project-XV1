import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CITIES,
  PROMPT_CATALOG,
  computeAgeFromBirthdate,
  computeRoundedDistanceKm,
  isAdultBirthdate,
  isMatchExpired,
  type ChatMessage,
  type Gender,
  type LikerItem,
  type LikesSummaryResponse,
  type MatchContext,
  type MatchSummary,
  type OwnProfile,
  type PhotoRecord,
  type ProfilePromptRecord,
  type PublicDeckProfile,
  type SwipeAction,
} from '../src/shared/domain.ts';
export interface StoredUserAuth {
  id: string;
  email: string;
  passwordHash: string;
  salt: string;
  tokenVersion?: number;
}

export interface StoredSwipe {
  id: string;
  swiperId: string;
  targetId: string;
  action: SwipeAction;
  likedItemType: 'photo' | 'prompt' | null;
  likedItemId: string | null;
  comment: string | null;
  createdAt: string;
}

export interface StoredMatch {
  id: string;
  userA: string;
  userB: string;
  createdAt: string;
  expiresAt: string;
  firstMessageAt: string | null;
  context: MatchContext | null;
  userALastReadAt: string | null;
  userBLastReadAt: string | null;
}

export interface StoredBlock {
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface StoredReport {
  id: string;
  reporterId: string;
  reportedId: string;
  reason: string;
  details: string | null;
  createdAt: string;
}

export interface StoredStripeEvent {
  id: string;
  type: string;
  processedAt: string;
}

export interface DatabaseState {
  users: Record<string, StoredUserAuth>;
  profiles: Record<string, OwnProfile>;
  swipes: StoredSwipe[];
  matches: StoredMatch[];
  messages: ChatMessage[];
  blocks: StoredBlock[];
  reports: StoredReport[];
  stripeEvents: Record<string, StoredStripeEvent>;
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')): {
  hash: string;
  salt: string;
} {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function getPromptText(promptId: string): string {
  return PROMPT_CATALOG.find((p) => p.id === promptId)?.text ?? 'Prompt';
}

export class RomioEngine {
  private state: DatabaseState;
  private dbFilePath: string | null;

  constructor(options?: { dbFilePath?: string | null }) {
    this.dbFilePath = options?.dbFilePath ?? null;
    this.state = {
      users: {},
      profiles: {},
      swipes: [],
      matches: [],
      messages: [],
      blocks: [],
      reports: [],
      stripeEvents: {},
    };

    if (this.dbFilePath && fs.existsSync(this.dbFilePath)) {
      try {
        const raw = fs.readFileSync(this.dbFilePath, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        this.state = {
          users: parsed.users ?? {},
          profiles: parsed.profiles ?? {},
          swipes: parsed.swipes ?? [],
          matches: parsed.matches ?? [],
          messages: parsed.messages ?? [],
          blocks: parsed.blocks ?? [],
          reports: parsed.reports ?? [],
          stripeEvents: parsed.stripeEvents ?? {},
        };
      } catch {
        // Ignore unreadable state and start empty
      }
    }
  }

  private persist(): void {
    if (!this.dbFilePath) return;
    const dir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.dbFilePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.dbFilePath);
  }

  public createUser(email: string, password: string): OwnProfile {
    const normalizedEmail = email.trim().toLowerCase();
    const duplicate = Object.values(this.state.users).find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      throw new Error('An account with that email already exists');
    }

    const id = `user_${crypto.randomUUID().slice(0, 12)}`;
    const { hash, salt } = hashPassword(password);
    this.state.users[id] = {
      id,
      email: normalizedEmail,
      passwordHash: hash,
      salt,
      tokenVersion: 1,
    };

    const nyc = CITIES[0];
    const profile: OwnProfile = {
      id,
      email: normalizedEmail,
      displayName: '',
      birthdate: '1998-01-01',
      age: computeAgeFromBirthdate('1998-01-01'),
      gender: 'woman',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: '',
      city: nyc.name,
      lat: nyc.lat,
      lng: nyc.lng,
      minAge: 18,
      maxAge: 55,
      maxDistanceKm: 4500,
      isPremium: false,
      premiumUntil: null,
      superLikes: 3,
      stripeCustomerId: null,
      onboardingComplete: false,
      photos: [],
      prompts: [],
      createdAt: new Date().toISOString(),
    };
    this.state.profiles[id] = profile;
    this.persist();
    return this.getOwnProfile(id)!;
  }

  public ensureExternalUser(userId: string, email: string): OwnProfile {
    const existing = this.state.profiles[userId];
    if (existing) {
      return this.getOwnProfile(userId)!;
    }
    const nyc = CITIES[0];
    const profile: OwnProfile = {
      id: userId,
      email: email.trim().toLowerCase(),
      displayName: '',
      birthdate: '1998-01-01',
      age: computeAgeFromBirthdate('1998-01-01'),
      gender: 'woman',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: '',
      city: nyc.name,
      lat: nyc.lat,
      lng: nyc.lng,
      minAge: 18,
      maxAge: 55,
      maxDistanceKm: 4500,
      isPremium: false,
      premiumUntil: null,
      superLikes: 3,
      stripeCustomerId: null,
      onboardingComplete: false,
      photos: [],
      prompts: [],
      createdAt: new Date().toISOString(),
    };
    this.state.profiles[userId] = profile;
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public getTokenVersion(userId: string): number {
    return this.state.users[userId]?.tokenVersion ?? 1;
  }

  public changePassword(userId: string, currentPassword: string, newPassword: string): number {
    const user = this.state.users[userId];
    if (!user) {
      throw new Error('Password management is handled by Clerk for this account.');
    }
    if (!verifyPassword(currentPassword, user.passwordHash, user.salt)) {
      throw new Error('Current password is incorrect.');
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.salt = salt;
    user.tokenVersion = (user.tokenVersion ?? 1) + 1;
    this.persist();
    return user.tokenVersion;
  }

  public revokeOtherSessions(userId: string): number {
    const user = this.state.users[userId];
    if (!user) return 1;
    user.tokenVersion = (user.tokenVersion ?? 1) + 1;
    this.persist();
    return user.tokenVersion;
  }

  public authenticateUser(email: string, password: string): OwnProfile {
    const normalizedEmail = email.trim().toLowerCase();
    const user = Object.values(this.state.users).find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (!user || !verifyPassword(password, user.passwordHash, user.salt)) {
      throw new Error('Invalid email or password');
    }
    return this.getOwnProfile(user.id)!;
  }

  public getOwnProfile(userId: string): OwnProfile | null {
    const profile = this.state.profiles[userId];
    if (!profile) return null;
    return {
      ...profile,
      age: computeAgeFromBirthdate(profile.birthdate),
    };
  }

  public completeOnboarding(
    userId: string,
    payload: {
      displayName: string;
      birthdate: string;
      gender: Gender;
      interestedIn: Gender[];
      bio: string;
      city: string;
      lat: number;
      lng: number;
      photos: Array<{ id?: string; url: string }>;
      prompts: Array<{ promptId: string; answer: string }>;
    }
  ): OwnProfile {
    const existing = this.state.profiles[userId];
    if (!existing) throw new Error('Profile not found');
    if (!isAdultBirthdate(payload.birthdate)) {
      throw new Error('You must be 18 or older to join Romio & Julet');
    }

    const photos: PhotoRecord[] = payload.photos.map((p, idx) => ({
      id: p.id || `${userId}_photo_${idx}_${crypto.randomUUID().slice(0, 6)}`,
      profileId: userId,
      url: p.url,
      position: idx,
    }));

    const prompts: ProfilePromptRecord[] = payload.prompts.map((p, idx) => ({
      id: `${userId}_prompt_${idx}`,
      profileId: userId,
      promptId: p.promptId,
      promptText: getPromptText(p.promptId),
      answer: p.answer.trim(),
      position: idx,
    }));

    const updated: OwnProfile = {
      ...existing,
      displayName: payload.displayName.trim(),
      birthdate: payload.birthdate,
      age: computeAgeFromBirthdate(payload.birthdate),
      gender: payload.gender,
      interestedIn: payload.interestedIn,
      bio: payload.bio.trim(),
      city: payload.city.trim(),
      lat: payload.lat,
      lng: payload.lng,
      photos,
      prompts,
      onboardingComplete: true,
    };

    this.state.profiles[userId] = updated;
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public updateProfile(
    userId: string,
    updates: Partial<{
      displayName: string;
      gender: Gender;
      interestedIn: Gender[];
      bio: string;
      city: string;
      lat: number;
      lng: number;
      photos: Array<{ id?: string; url: string }>;
      prompts: Array<{ promptId: string; answer: string }>;
    }>
  ): OwnProfile {
    const existing = this.state.profiles[userId];
    if (!existing) throw new Error('Profile not found');

    const photos: PhotoRecord[] = updates.photos
      ? updates.photos.map((p, idx) => ({
          id: p.id || `${userId}_photo_${idx}_${crypto.randomUUID().slice(0, 6)}`,
          profileId: userId,
          url: p.url,
          position: idx,
        }))
      : existing.photos;

    const prompts: ProfilePromptRecord[] = updates.prompts
      ? updates.prompts.map((p, idx) => ({
          id: `${userId}_prompt_${idx}`,
          profileId: userId,
          promptId: p.promptId,
          promptText: getPromptText(p.promptId),
          answer: p.answer.trim(),
          position: idx,
        }))
      : existing.prompts;

    const updated: OwnProfile = {
      ...existing,
      displayName: updates.displayName?.trim() ?? existing.displayName,
      gender: updates.gender ?? existing.gender,
      interestedIn: updates.interestedIn ?? existing.interestedIn,
      bio: updates.bio?.trim() ?? existing.bio,
      city: updates.city?.trim() ?? existing.city,
      lat: updates.lat ?? existing.lat,
      lng: updates.lng ?? existing.lng,
      photos,
      prompts,
    };

    this.state.profiles[userId] = updated;
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public updatePreferences(
    userId: string,
    prefs: { minAge: number; maxAge: number; maxDistanceKm: number; interestedIn?: Gender[] }
  ): OwnProfile {
    const existing = this.state.profiles[userId];
    if (!existing) throw new Error('Profile not found');
    if (prefs.minAge < 18 || prefs.minAge > prefs.maxAge) {
      throw new Error('Invalid age range');
    }

    existing.minAge = prefs.minAge;
    existing.maxAge = prefs.maxAge;
    existing.maxDistanceKm = prefs.maxDistanceKm;
    if (prefs.interestedIn && prefs.interestedIn.length > 0) {
      existing.interestedIn = prefs.interestedIn;
    }
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public isBlockedEitherWay(userA: string, userB: string): boolean {
    return this.state.blocks.some(
      (b) =>
        (b.blockerId === userA && b.blockedId === userB) ||
        (b.blockerId === userB && b.blockedId === userA)
    );
  }

  private toPublicProfile(candidate: OwnProfile, viewer: OwnProfile): PublicDeckProfile {
    return {
      id: candidate.id,
      displayName: candidate.displayName,
      age: computeAgeFromBirthdate(candidate.birthdate),
      gender: candidate.gender,
      bio: candidate.bio,
      city: candidate.city,
      distanceKm: computeRoundedDistanceKm(viewer.lat, viewer.lng, candidate.lat, candidate.lng),
      photos: candidate.photos,
      prompts: candidate.prompts,
    };
  }

  public getDeck(userId: string, limit = 20): PublicDeckProfile[] {
    const me = this.state.profiles[userId];
    if (!me || !me.onboardingComplete) return [];
    const myAge = computeAgeFromBirthdate(me.birthdate);
    const swipedIds = new Set(
      this.state.swipes.filter((s) => s.swiperId === userId).map((s) => s.targetId)
    );

    const candidates = Object.values(this.state.profiles)
      .filter((p) => {
        if (p.id === userId || !p.onboardingComplete) return false;
        if (swipedIds.has(p.id)) return false;
        if (this.isBlockedEitherWay(userId, p.id)) return false;
        if (!me.interestedIn.includes(p.gender)) return false;
        if (!p.interestedIn.includes(me.gender)) return false;
        const pAge = computeAgeFromBirthdate(p.birthdate);
        if (pAge < me.minAge || pAge > me.maxAge) return false;
        if (myAge < p.minAge || myAge > p.maxAge) return false;
        const dist = computeRoundedDistanceKm(me.lat, me.lng, p.lat, p.lng);
        if (dist > me.maxDistanceKm) return false;
        return true;
      })
      .sort((a, b) => {
        const dA = computeRoundedDistanceKm(me.lat, me.lng, a.lat, a.lng);
        const dB = computeRoundedDistanceKm(me.lat, me.lng, b.lat, b.lng);
        return dA - dB;
      })
      .slice(0, Math.min(limit, 50));

    return candidates.map((c) => this.toPublicProfile(c, me));
  }

  public performSwipe(
    swiperId: string,
    targetId: string,
    action: SwipeAction,
    likedItemType: 'photo' | 'prompt' | null = null,
    likedItemId: string | null = null,
    comment: string | null = null,
    nowMs = Date.now()
  ): {
    matched: boolean;
    match: MatchSummary | null;
    superLikes: number;
  } {
    const me = this.state.profiles[swiperId];
    const target = this.state.profiles[targetId];
    if (!me || !target) throw new Error('Profile not found');
    if (swiperId === targetId) throw new Error('Cannot swipe on yourself');
    if (this.isBlockedEitherWay(swiperId, targetId)) {
      throw new Error('User is blocked');
    }

    const existingSwipe = this.state.swipes.find(
      (s) => s.swiperId === swiperId && s.targetId === targetId
    );
    if (existingSwipe) {
      throw new Error('You have already swiped on this profile');
    }

    if (action === 'super') {
      if (me.superLikes <= 0) {
        throw new Error('Insufficient Super Likes');
      }
      me.superLikes -= 1;
    }

    const cleanComment = comment?.trim() ? comment.trim().slice(0, 240) : null;
    const newSwipe: StoredSwipe = {
      id: crypto.randomUUID(),
      swiperId,
      targetId,
      action,
      likedItemType: action === 'pass' ? null : likedItemType,
      likedItemId: action === 'pass' ? null : likedItemId,
      comment: action === 'pass' ? null : cleanComment,
      createdAt: new Date(nowMs).toISOString(),
    };
    this.state.swipes.push(newSwipe);

    let createdMatch: StoredMatch | null = null;
    if (action === 'like' || action === 'super') {
      const reverse = this.state.swipes.find(
        (s) =>
          s.swiperId === targetId &&
          s.targetId === swiperId &&
          (s.action === 'like' || s.action === 'super')
      );

      if (reverse) {
        const [userA, userB] = swiperId < targetId ? [swiperId, targetId] : [targetId, swiperId];
        const existingMatch = this.state.matches.find(
          (m) => m.userA === userA && m.userB === userB
        );
        if (!existingMatch) {
          const itemType = newSwipe.likedItemType ?? reverse.likedItemType;
          const itemId = newSwipe.likedItemId ?? reverse.likedItemId;
          const itemComment = newSwipe.comment ?? reverse.comment;
          const initiatorProfile = newSwipe.comment ? me : target;
          const preview = this.resolveLikedItemPreview(initiatorProfile, itemType, itemId) ??
            this.resolveLikedItemPreview(target, itemType, itemId) ??
            this.resolveLikedItemPreview(me, itemType, itemId);

          createdMatch = {
            id: crypto.randomUUID(),
            userA,
            userB,
            createdAt: new Date(nowMs).toISOString(),
            expiresAt: new Date(nowMs + 24 * 60 * 60 * 1000).toISOString(),
            firstMessageAt: null,
            context:
              itemType || itemComment
                ? {
                    likedItemType: itemType,
                    likedItemId: itemId,
                    likedItemPreview: preview,
                    comment: itemComment,
                    initiatorId: newSwipe.comment ? swiperId : reverse.swiperId,
                  }
                : null,
            userALastReadAt: null,
            userBLastReadAt: null,
          };
          this.state.matches.push(createdMatch);
        }
      }
    }

    this.persist();
    return {
      matched: Boolean(createdMatch),
      match: createdMatch ? this.formatMatchSummary(createdMatch, swiperId, nowMs) : null,
      superLikes: me.superLikes,
    };
  }

  private resolveLikedItemPreview(
    profile: OwnProfile,
    itemType: 'photo' | 'prompt' | null,
    itemId: string | null
  ): string | null {
    if (!itemType || !itemId) return null;
    if (itemType === 'photo') {
      const photo = profile.photos.find((p) => p.id === itemId);
      return photo?.url ?? null;
    }
    const prompt = profile.prompts.find((p) => p.id === itemId);
    return prompt ? `${prompt.promptText} â€” "${prompt.answer}"` : null;
  }

  private formatMatchSummary(
    match: StoredMatch,
    viewerId: string,
    nowMs = Date.now()
  ): MatchSummary | null {
    const otherId = match.userA === viewerId ? match.userB : match.userA;
    const viewer = this.state.profiles[viewerId];
    const other = this.state.profiles[otherId];
    if (!viewer || !other) return null;

    const matchMessages = this.state.messages
      .filter((m) => m.matchId === match.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const lastMessage = matchMessages.length > 0 ? matchMessages[matchMessages.length - 1] : null;

    const myLastReadAt = match.userA === viewerId ? match.userALastReadAt : match.userBLastReadAt;
    const unreadCount = matchMessages.filter(
      (m) =>
        m.senderId !== viewerId &&
        (!myLastReadAt || new Date(m.createdAt).getTime() > new Date(myLastReadAt).getTime())
    ).length;

    const expired = isMatchExpired(match.expiresAt, match.firstMessageAt, nowMs);
    return {
      id: match.id,
      otherProfile: this.toPublicProfile(other, viewer),
      createdAt: match.createdAt,
      expiresAt: match.expiresAt,
      firstMessageAt: match.firstMessageAt,
      isExpired: expired,
      isPermanent: Boolean(match.firstMessageAt),
      context: match.context,
      lastMessage,
      unreadCount,
    };
  }

  public getMatches(userId: string, nowMs = Date.now()): MatchSummary[] {
    return this.state.matches
      .filter((m) => {
        if (m.userA !== userId && m.userB !== userId) return false;
        const otherId = m.userA === userId ? m.userB : m.userA;
        if (this.isBlockedEitherWay(userId, otherId)) return false;
        if (isMatchExpired(m.expiresAt, m.firstMessageAt, nowMs)) return false;
        return true;
      })
      .map((m) => this.formatMatchSummary(m, userId, nowMs))
      .filter((m): m is MatchSummary => Boolean(m))
      .sort((a, b) => {
        const tA = a.lastMessage?.createdAt ?? a.createdAt;
        const tB = b.lastMessage?.createdAt ?? b.createdAt;
        return tB.localeCompare(tA);
      });
  }

  public getMatchById(matchId: string, userId: string, nowMs = Date.now()): MatchSummary | null {
    const match = this.state.matches.find((m) => m.id === matchId);
    if (!match) return null;
    if (match.userA !== userId && match.userB !== userId) return null;
    const otherId = match.userA === userId ? match.userB : match.userA;
    if (this.isBlockedEitherWay(userId, otherId)) return null;
    return this.formatMatchSummary(match, userId, nowMs);
  }

  public getMatchParticipants(matchId: string): [string, string] | null {
    const match = this.state.matches.find((m) => m.id === matchId);
    if (!match) return null;
    return [match.userA, match.userB];
  }

  public getMessages(
    matchId: string,
    userId: string,
    options?: { limit?: number; before?: string; since?: string }
  ): ChatMessage[] {
    const match = this.state.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('Match not found');
    if (match.userA !== userId && match.userB !== userId) throw new Error('Forbidden');
    const otherId = match.userA === userId ? match.userB : match.userA;
    if (this.isBlockedEitherWay(userId, otherId)) throw new Error('User is blocked');

    let msgs = this.state.messages
      .filter((m) => m.matchId === matchId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (options?.since) {
      msgs = msgs.filter((m) => m.createdAt > options.since!);
    }
    if (options?.before) {
      msgs = msgs.filter((m) => m.createdAt < options.before!);
    }
    const limit = Math.min(options?.limit ?? 50, 100);
    return msgs.slice(-limit);
  }

  public sendMessage(
    matchId: string,
    senderId: string,
    body: string,
    clientMessageId?: string,
    nowMs = Date.now()
  ): { message: ChatMessage; match: MatchSummary } {
    const match = this.state.matches.find((m) => m.id === matchId);
    if (!match) throw new Error('Match not found');
    if (match.userA !== senderId && match.userB !== senderId) {
      throw new Error('Forbidden');
    }
    const otherId = match.userA === senderId ? match.userB : match.userA;
    if (this.isBlockedEitherWay(senderId, otherId)) {
      throw new Error('Cannot message a blocked user');
    }
    if (isMatchExpired(match.expiresAt, match.firstMessageAt, nowMs)) {
      throw new Error('This match expired after 24 hours without a message');
    }

    const trimmed = body.trim();
    if (!trimmed || trimmed.length > 2000) {
      throw new Error('Message must be between 1 and 2000 characters');
    }

    if (clientMessageId) {
      const dup = this.state.messages.find(
        (m) => m.id === clientMessageId && m.matchId === matchId
      );
      if (dup) {
        return {
          message: dup,
          match: this.formatMatchSummary(match, senderId, nowMs)!,
        };
      }
    }

    const createdAt = new Date(nowMs).toISOString();
    const message: ChatMessage = {
      id: clientMessageId || crypto.randomUUID(),
      matchId,
      senderId,
      body: trimmed,
      createdAt,
    };
    this.state.messages.push(message);

    if (!match.firstMessageAt) {
      match.firstMessageAt = createdAt;
    }
    if (match.userA === senderId) {
      match.userALastReadAt = createdAt;
    } else {
      match.userBLastReadAt = createdAt;
    }

    this.persist();
    return {
      message,
      match: this.formatMatchSummary(match, senderId, nowMs)!,
    };
  }

  public markMatchRead(matchId: string, userId: string): void {
    const match = this.state.matches.find((m) => m.id === matchId);
    if (!match) return;
    if (match.userA !== userId && match.userB !== userId) return;
    const now = new Date().toISOString();
    if (match.userA === userId) {
      match.userALastReadAt = now;
    } else {
      match.userBLastReadAt = now;
    }
    this.persist();
  }

  public getWhoLikedMe(userId: string): LikesSummaryResponse {
    const me = this.state.profiles[userId];
    if (!me) throw new Error('Profile not found');

    const mySwipedTargets = new Set(
      this.state.swipes.filter((s) => s.swiperId === userId).map((s) => s.targetId)
    );

    const incoming = this.state.swipes
      .filter((s) => {
        if (s.targetId !== userId) return false;
        if (s.action !== 'like' && s.action !== 'super') return false;
        if (mySwipedTargets.has(s.swiperId)) return false;
        if (this.isBlockedEitherWay(userId, s.swiperId)) return false;
        return Boolean(this.state.profiles[s.swiperId]);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    if (!me.isPremium) {
      // Strictly never send real photo URLs or profile details of likers to free users
      return {
        count: incoming.length,
        isPremium: false,
        blurredSeeds: incoming.slice(0, 12).map((s, i) => ({
          id: `blurred_${i}`,
          hue: (i * 43 + 330) % 360,
          isSuper: s.action === 'super',
        })),
        likers: [],
      };
    }

    const likers: LikerItem[] = incoming.map((s) => {
      const likerProfile = this.state.profiles[s.swiperId]!;
      return {
        swipeId: s.id,
        profile: this.toPublicProfile(likerProfile, me),
        action: s.action as 'like' | 'super',
        likedItemType: s.likedItemType,
        likedItemPreview: this.resolveLikedItemPreview(me, s.likedItemType, s.likedItemId),
        comment: s.comment,
        createdAt: s.createdAt,
      };
    });

    return {
      count: incoming.length,
      isPremium: true,
      blurredSeeds: [],
      likers,
    };
  }

  public resetSkippedProfiles(userId: string): number {
    const before = this.state.swipes.length;
    this.state.swipes = this.state.swipes.filter(
      (s) => !(s.swiperId === userId && s.action === 'pass')
    );
    const removed = before - this.state.swipes.length;
    this.persist();
    return removed;
  }

  public blockUser(blockerId: string, blockedId: string): void {
    if (blockerId === blockedId) throw new Error('Cannot block yourself');
    const exists = this.state.blocks.some(
      (b) => b.blockerId === blockerId && b.blockedId === blockedId
    );
    if (!exists) {
      this.state.blocks.push({
        blockerId,
        blockedId,
        createdAt: new Date().toISOString(),
      });
    }
    this.persist();
  }

  public reportUser(
    reporterId: string,
    reportedId: string,
    reason: string,
    details?: string
  ): void {
    if (reporterId === reportedId) throw new Error('Cannot report yourself');
    this.state.reports.push({
      id: crypto.randomUUID(),
      reporterId,
      reportedId,
      reason,
      details: details?.trim() || null,
      createdAt: new Date().toISOString(),
    });
    this.persist();
  }

  public unmatch(userId: string, matchId: string): void {
    const idx = this.state.matches.findIndex((m) => m.id === matchId);
    if (idx === -1) throw new Error('Match not found');
    const match = this.state.matches[idx];
    if (match.userA !== userId && match.userB !== userId) {
      throw new Error('Forbidden');
    }
    this.state.matches.splice(idx, 1);
    this.state.messages = this.state.messages.filter((m) => m.matchId !== matchId);
    this.persist();
  }

  public deleteAccount(userId: string): void {
    delete this.state.users[userId];
    delete this.state.profiles[userId];
    this.state.swipes = this.state.swipes.filter(
      (s) => s.swiperId !== userId && s.targetId !== userId
    );
    const removedMatchIds = new Set(
      this.state.matches
        .filter((m) => m.userA === userId || m.userB === userId)
        .map((m) => m.id)
    );
    this.state.matches = this.state.matches.filter((m) => !removedMatchIds.has(m.id));
    this.state.messages = this.state.messages.filter(
      (m) => m.senderId !== userId && !removedMatchIds.has(m.matchId)
    );
    this.state.blocks = this.state.blocks.filter(
      (b) => b.blockerId !== userId && b.blockedId !== userId
    );
    this.state.reports = this.state.reports.filter(
      (r) => r.reporterId !== userId && r.reportedId !== userId
    );
    this.persist();
  }

  public processStripeEvent(
    eventId: string,
    eventType: string,
    applyFn: () => void
  ): { duplicate: boolean } {
    if (this.state.stripeEvents[eventId]) {
      return { duplicate: true };
    }
    this.state.stripeEvents[eventId] = {
      id: eventId,
      type: eventType,
      processedAt: new Date().toISOString(),
    };
    applyFn();
    this.persist();
    return { duplicate: false };
  }

  public grantSuperLikes(userId: string, count: number): OwnProfile {
    const profile = this.state.profiles[userId];
    if (!profile) throw new Error('Profile not found');
    profile.superLikes += count;
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public setPremiumStatus(
    userId: string,
    isPremium: boolean,
    stripeCustomerId?: string | null
  ): OwnProfile {
    const profile = this.state.profiles[userId];
    if (!profile) throw new Error('Profile not found');
    profile.isPremium = isPremium;
    profile.premiumUntil = isPremium
      ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      : null;
    if (isPremium) {
      profile.superLikes += 5; // Weekly/welcome Super Like allowance perk
    }
    if (stripeCustomerId !== undefined) {
      profile.stripeCustomerId = stripeCustomerId;
    }
    this.persist();
    return this.getOwnProfile(userId)!;
  }

  public findUserIdByStripeCustomer(customerId: string): string | null {
    const found = Object.values(this.state.profiles).find(
      (p) => p.stripeCustomerId === customerId
    );
    return found?.id ?? null;
  }
}
