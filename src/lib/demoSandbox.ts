import {
  computeAgeFromBirthdate,
  computeRoundedDistanceKm,
  isMatchExpired,
  PROMPT_CATALOG,
  type ChatMessage,
  type Gender,
  type LikedItemType,
  type LikerItem,
  type LikesSummaryResponse,
  type MatchContext,
  type MatchSummary,
  type OwnProfile,
  type PublicDeckProfile,
  type SwipeAction,
} from '../shared/domain';

interface DemoSwipe {
  id: string;
  swiperId: string;
  targetId: string;
  action: SwipeAction;
  likedItemType: LikedItemType | null;
  likedItemId: string | null;
  comment: string | null;
  createdAt: string;
}

interface DemoMatch {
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

interface DemoState {
  active: boolean;
  sessionId: string;
  currentUserId: string;
  profiles: OwnProfile[];
  swipes: DemoSwipe[];
  matches: DemoMatch[];
  messages: ChatMessage[];
  blocks: Array<{ blockerId: string; blockedId: string }>;
}

const PROMPT_TEXT = new Map(PROMPT_CATALOG.map((p) => [p.id, p.text]));

const DEMO_REPLIES: Record<string, string[]> = {
  'demo-user-maya': [
    'Haha yes! Honestly if someone brings good coffee I am already sold.',
    'Wait tell me your favorite spot in the neighborhood so I can compare notes.',
  ],
  'demo-user-julian': [
    'Glad we matched! What is your go-to coffee order when you need a reset?',
    'Deal—winner picks the next taco truck stop.',
  ],
  'demo-user-marcus': [
    'Beat the clock! Okay, best late-night spot in Oakland is a tie—ready for a debate?',
    'Love that. Are you free for a coffee walk or show sometime this week?',
  ],
  'demo-user-amara': [
    'Hey! Thanks for matching—did you get out into the sun at all today?',
    'That sounds amazing. I am wrapping up a glaze batch at the studio right now.',
  ],
  'demo-user-clara': [
    'Yes! Count me in—Saturday morning pastry crawl feels very necessary.',
    'Perfect, send me the spot name whenever you pick one!',
  ],
};

function makeDemoProfiles(): OwnProfile[] {
  const nowIso = new Date().toISOString();

  const specs: Array<{
    id: string;
    email: string;
    displayName: string;
    birthdate: string;
    gender: Gender;
    interestedIn: Gender[];
    bio: string;
    city: string;
    lat: number;
    lng: number;
    superLikes: number;
    photos: string[];
    prompts: Array<[string, string]>;
  }> = [
    // Active demo user profile
    {
      id: 'demo-user-self',
      email: 'alex.demo@romiojulet.app',
      displayName: 'Alex',
      birthdate: '1999-04-12',
      gender: 'woman',
      interestedIn: ['man', 'woman', 'nonbinary'],
      bio: 'Art director who believes every good Sunday starts with cardamom buns, film cameras, and a walk by the water.',
      city: 'San Francisco, CA',
      lat: 37.7749,
      lng: -122.4194,
      superLikes: 5,
      photos: [
        '/src/assets/images/real_portrait_mina_1796041536646.jpg',
        '/src/assets/images/demo_portrait_1_1796039911781.jpg',
        '/src/assets/images/real_hero_couple_1796041535347.jpg',
      ],
      prompts: [
        ['p-sunday', 'Iced oat latte, farmer’s market peaches, and golden-hour sketchbook time.'],
        ['p-first-round', 'You can name your favorite obscure diner or bakery in the city.'],
        ['p-green-flag', 'Leaving thoughtful voice notes instead of dry one-word texts.'],
      ],
    },
    // 5 demo users in the ecosystem
    {
      id: 'demo-user-maya',
      email: 'maya@romiojulet.app',
      displayName: 'Maya',
      birthdate: '2000-08-21',
      gender: 'woman',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: 'Architectural lighting designer. Always hunting for rooftops with warm string lights and spicy Thai noodles.',
      city: 'San Francisco, CA',
      lat: 37.7812,
      lng: -122.4112,
      superLikes: 5,
      photos: [
        '/src/assets/images/real_portrait_clara_1796041536378.jpg',
        '/src/assets/images/demo_portrait_2_1796039912183.jpg',
        '/src/assets/images/hero_sunset_couple_1796039911876.jpg',
      ],
      prompts: [
        ['p-ending', 'Two strangers reaching for the exact same vintage vinyl at a weekend flea market.'],
        ['p-soundtrack', 'Khruangbin on vinyl while trying not to burn garlic.'],
        ['p-together', 'Turn a rainy Tuesday night into a homemade pasta cook-off.'],
      ],
    },
    {
      id: 'demo-user-julian',
      email: 'julian@romiojulet.app',
      displayName: 'Julian',
      birthdate: '1997-11-03',
      gender: 'man',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: 'Product builder and amateur espresso nerd. Equally happy debugging side projects or biking across the bridge at dusk.',
      city: 'San Francisco, CA',
      lat: 37.7694,
      lng: -122.4862,
      superLikes: 5,
      photos: [
        '/src/assets/images/real_portrait_julian_1796041536163.jpg',
        '/src/assets/images/demo_portrait_3_1796039913403.jpg',
        '/src/assets/images/real_hero_couple_1796041535347.jpg',
      ],
      prompts: [
        ['p-win-over', 'Debate the best movie soundtrack of the last decade over tacos.'],
        ['p-hobby', 'Dialing in single-origin espresso until my kitchen looks like a lab.'],
        ['p-ask-me', 'Why I switched from marathons to midnight coastal bike rides.'],
      ],
    },
    {
      id: 'demo-user-marcus',
      email: 'marcus@romiojulet.app',
      displayName: 'Marcus',
      birthdate: '1998-02-17',
      gender: 'man',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: 'Music producer & weekend trail runner. Looking for someone who laughs easily and loves live jazz rooms.',
      city: 'Oakland, CA',
      lat: 37.8044,
      lng: -122.2712,
      superLikes: 5,
      photos: [
        '/src/assets/images/real_portrait_marcus_1796041537052.jpg',
        '/src/assets/images/demo_portrait_4_1796039913551.jpg',
        '/src/assets/images/hero_sunset_couple_1796039911876.jpg',
      ],
      prompts: [
        ['p-karaoke', 'Anything Stevie Wonder—bonus points if you take the high harmony.'],
        ['p-late-night', 'Crispy scallion pancakes and extra chili oil at 11 PM.'],
        ['p-love-language', 'Making a custom playlist for every road trip we plan.'],
      ],
    },
    {
      id: 'demo-user-amara',
      email: 'amara@romiojulet.app',
      displayName: 'Amara',
      birthdate: '2001-06-09',
      gender: 'nonbinary',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: 'Botanical ceramicist and bookstore browser. My studio shelf has more half-read poetry books than mugs.',
      city: 'Berkeley, CA',
      lat: 37.8715,
      lng: -122.273,
      superLikes: 5,
      photos: [
        '/src/assets/images/real_portrait_amara_1796041537152.jpg',
        '/src/assets/images/demo_portrait_5_1796039914523.jpg',
        '/src/assets/images/real_hero_couple_1796041535347.jpg',
      ],
      prompts: [
        ['p-rainy-day', 'Throwing stoneware bowls while thunder rolls outside.'],
        ['p-obsession', 'Tiny neighborhood libraries with handwritten book recommendations.'],
        ['p-neighborhood', 'The botanical garden bench right above campus at sunset.'],
      ],
    },
    {
      id: 'demo-user-clara',
      email: 'clara@romiojulet.app',
      displayName: 'Clara',
      birthdate: '1998-09-15',
      gender: 'woman',
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: 'Pastry obsessive and architectural photographer. Forever chasing morning fog and warm croissants.',
      city: 'San Francisco, CA',
      lat: 37.7599,
      lng: -122.4148,
      superLikes: 5,
      photos: [
        '/src/assets/images/demo_portrait_2_1796039912183.jpg',
        '/src/assets/images/real_portrait_clara_1796041536378.jpg',
        '/src/assets/images/hero_sunset_couple_1796039911876.jpg',
      ],
      prompts: [
        ['p-coffee-order', 'Cortado outside regardless of how windy the sidewalk is.'],
        ['p-travel', 'Lisbon for tiled hills and custard tarts at 8 AM.'],
        ['p-win-over', 'Spontaneous Saturday morning bakery detours.'],
      ],
    },
  ];

  return specs.map((s) => ({
    id: s.id,
    email: s.email,
    displayName: s.displayName,
    birthdate: s.birthdate,
    age: computeAgeFromBirthdate(s.birthdate),
    gender: s.gender,
    interestedIn: s.interestedIn,
    bio: s.bio,
    city: s.city,
    lat: s.lat,
    lng: s.lng,
    minAge: 18,
    maxAge: 60,
    maxDistanceKm: 150,
    isPremium: false,
    premiumUntil: null,
    superLikes: s.superLikes,
    stripeCustomerId: null,
    isDemo: false,
    onboardingComplete: true,
    photos: s.photos.map((url, idx) => ({
      id: `${s.id}-photo-${idx + 1}`,
      profileId: s.id,
      url,
      position: idx,
    })),
    prompts: s.prompts.map(([promptId, answer], idx) => ({
      id: `${s.id}-prompt-${idx + 1}`,
      profileId: s.id,
      promptId,
      promptText: PROMPT_TEXT.get(promptId) ?? 'My ideal Sunday is...',
      answer,
      position: idx,
    })),
    createdAt: nowIso,
  }));
}

function createFreshDemoState(active = false): DemoState {
  const now = Date.now();
  const minAgo45 = new Date(now - 45 * 60 * 1000).toISOString();
  const minAgo30 = new Date(now - 30 * 60 * 1000).toISOString();
  const minAgo12 = new Date(now - 12 * 60 * 1000).toISOString();
  const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const fourHoursAgo = new Date(now - 4 * 60 * 60 * 1000).toISOString();
  const expires22h = new Date(now + 22 * 60 * 60 * 1000).toISOString();
  const expires20h = new Date(now + 20 * 60 * 60 * 1000).toISOString();

  const profiles = makeDemoProfiles();

  // Authentic real-user replica state across 5 demo users:
  // - Discover deck: Julian, Maya, Amara (Maya & Amara already liked you -> instant match!)
  // - Likes tab: 2 incoming likes (Maya + Amara with real prompt/photo comments)
  // - Matches (24h clock): Marcus (~22h remaining, awaiting first message)
  // - Conversations (Permanent): Clara (active conversation with real message history)
  const swipes: DemoSwipe[] = [
    {
      id: 'demo-swp-maya-self',
      swiperId: 'demo-user-maya',
      targetId: 'demo-user-self',
      action: 'like',
      likedItemType: 'prompt',
      likedItemId: 'demo-user-self-prompt-1',
      comment: 'Cardamom buns + peaches sounds like an unbeatable Sunday morning.',
      createdAt: twoHoursAgo,
    },
    {
      id: 'demo-swp-amara-self',
      swiperId: 'demo-user-amara',
      targetId: 'demo-user-self',
      action: 'super',
      likedItemType: 'photo',
      likedItemId: 'demo-user-self-photo-1',
      comment: 'Love the warm golden-hour light in this portrait!',
      createdAt: oneHourAgo,
    },
    {
      id: 'demo-swp-marcus-self',
      swiperId: 'demo-user-marcus',
      targetId: 'demo-user-self',
      action: 'like',
      likedItemType: 'prompt',
      likedItemId: 'demo-user-self-prompt-2',
      comment: 'I know a hidden late-night bakery in Oakland you need to try.',
      createdAt: twoHoursAgo,
    },
    {
      id: 'demo-swp-self-marcus',
      swiperId: 'demo-user-self',
      targetId: 'demo-user-marcus',
      action: 'like',
      likedItemType: 'prompt',
      likedItemId: 'demo-user-marcus-prompt-1',
      comment: null,
      createdAt: oneHourAgo,
    },
    {
      id: 'demo-swp-clara-self',
      swiperId: 'demo-user-clara',
      targetId: 'demo-user-self',
      action: 'like',
      likedItemType: 'photo',
      likedItemId: 'demo-user-self-photo-2',
      comment: 'Okay, seriously—where did you shoot this?',
      createdAt: fourHoursAgo,
    },
    {
      id: 'demo-swp-self-clara',
      swiperId: 'demo-user-self',
      targetId: 'demo-user-clara',
      action: 'like',
      likedItemType: 'prompt',
      likedItemId: 'demo-user-clara-prompt-3',
      comment: 'Always down for a Saturday bakery crawl.',
      createdAt: fourHoursAgo,
    },
  ];

  const [marcusA, marcusB] = ['demo-user-self', 'demo-user-marcus'].sort();
  const [claraA, claraB] = ['demo-user-self', 'demo-user-clara'].sort();

  const matches: DemoMatch[] = [
    {
      id: 'demo-match-self-marcus',
      userA: marcusA,
      userB: marcusB,
      createdAt: oneHourAgo,
      expiresAt: expires22h,
      firstMessageAt: null,
      context: {
        likedItemType: 'prompt',
        likedItemId: 'demo-user-self-prompt-2',
        likedItemPreview:
          'First round is on me if you... — You can name your favorite obscure diner or bakery in the city.',
        comment: 'I know a hidden late-night bakery in Oakland you need to try.',
        initiatorId: 'demo-user-marcus',
      },
      userALastReadAt: null,
      userBLastReadAt: null,
    },
    {
      id: 'demo-match-self-clara',
      userA: claraA,
      userB: claraB,
      createdAt: fourHoursAgo,
      expiresAt: expires20h,
      firstMessageAt: minAgo45,
      context: {
        likedItemType: 'prompt',
        likedItemId: 'demo-user-clara-prompt-3',
        likedItemPreview:
          'The way to win me over is... — Spontaneous Saturday morning bakery detours.',
        comment: 'Always down for a Saturday bakery crawl.',
        initiatorId: 'demo-user-self',
      },
      userALastReadAt: minAgo30,
      userBLastReadAt: minAgo30,
    },
  ];

  const messages: ChatMessage[] = [
    {
      id: 'demo-msg-clara-1',
      matchId: 'demo-match-self-clara',
      senderId: 'demo-user-self',
      body: 'Wait—you mentioned croissants in your bio. Do you have a #1 bakery in SF?',
      createdAt: minAgo45,
    },
    {
      id: 'demo-msg-clara-2',
      matchId: 'demo-match-self-clara',
      senderId: 'demo-user-clara',
      body: 'Arsicault for classic butter, Tartine if it is warm out and we are near the park!',
      createdAt: minAgo30,
    },
    {
      id: 'demo-msg-clara-3',
      matchId: 'demo-match-self-clara',
      senderId: 'demo-user-clara',
      body: 'Have you tried their cardamom morning buns yet?',
      createdAt: minAgo12,
    },
  ];

  return {
    active,
    sessionId: crypto.randomUUID(),
    currentUserId: profiles[0].id,
    profiles,
    swipes,
    matches,
    messages,
    blocks: [],
  };
}

let state: DemoState = createFreshDemoState(false);

type DemoListener = (payload: unknown) => void;
const listeners = new Set<DemoListener>();

function emitDemoEvent(payload: unknown): void {
  for (const fn of listeners) {
    try {
      fn(payload);
    } catch {
      // ignore listener errors
    }
  }
}

export function isDemoSandboxActive(): boolean {
  return state.active;
}

export function enterDemoSandbox(): OwnProfile {
  state = createFreshDemoState(true);
  return getDemoCurrentProfile()!;
}

export function exitDemoSandbox(): void {
  state = createFreshDemoState(false);
}

export function getDemoCurrentProfile(): OwnProfile | null {
  if (!state.active) return null;
  const found = state.profiles.find((p) => p.id === state.currentUserId);
  return found ? cloneProfile(found) : null;
}

function cloneProfile(p: OwnProfile): OwnProfile {
  return {
    ...p,
    interestedIn: [...p.interestedIn],
    photos: p.photos.map((ph) => ({ ...ph })),
    prompts: p.prompts.map((pr) => ({ ...pr })),
  };
}

function toPublicProfile(me: OwnProfile, candidate: OwnProfile): PublicDeckProfile {
  return {
    id: candidate.id,
    displayName: candidate.displayName,
    age: candidate.age,
    gender: candidate.gender,
    bio: candidate.bio,
    city: candidate.city,
    distanceKm: computeRoundedDistanceKm(me.lat, me.lng, candidate.lat, candidate.lng),
    isDemo: false,
    photos: candidate.photos.map((ph) => ({ ...ph })),
    prompts: candidate.prompts.map((pr) => ({ ...pr })),
  };
}

function isBlockedBetween(a: string, b: string): boolean {
  return state.blocks.some(
    (bl) => (bl.blockerId === a && bl.blockedId === b) || (bl.blockerId === b && bl.blockedId === a)
  );
}

function resolveLikedPreview(
  target: OwnProfile,
  itemType: LikedItemType | null,
  itemId: string | null
): string | null {
  if (!itemType || !itemId) return null;
  if (itemType === 'photo') {
    const ph = target.photos.find((p) => p.id === itemId);
    return ph?.url ?? target.photos[0]?.url ?? null;
  }
  const pr = target.prompts.find((p) => p.id === itemId);
  return pr ? `${pr.promptText} — ${pr.answer}` : null;
}

function getDemoDeck(me: OwnProfile, limit = 20): PublicDeckProfile[] {
  const swipedTargets = new Set(
    state.swipes.filter((s) => s.swiperId === me.id).map((s) => s.targetId)
  );
  const incomingLikes = new Set(
    state.swipes
      .filter((s) => s.targetId === me.id && (s.action === 'like' || s.action === 'super'))
      .map((s) => s.swiperId)
  );

  const candidates = state.profiles.filter((c) => {
    if (c.id === me.id) return false;
    if (swipedTargets.has(c.id)) return false;
    if (isBlockedBetween(me.id, c.id)) return false;
    if (!me.interestedIn.includes(c.gender)) return false;
    if (!c.interestedIn.includes(me.gender)) return false;
    if (c.age < me.minAge || c.age > me.maxAge) return false;
    const dist = computeRoundedDistanceKm(me.lat, me.lng, c.lat, c.lng);
    if (dist > me.maxDistanceKm) return false;
    return true;
  });

  // Put a fresh profile first (Julian) or incoming likers cleanly like a real deck
  candidates.sort((a, b) => {
    const aLiked = incomingLikes.has(a.id) ? 0 : 1;
    const bLiked = incomingLikes.has(b.id) ? 0 : 1;
    if (aLiked !== bLiked) return aLiked - bLiked;
    return (
      computeRoundedDistanceKm(me.lat, me.lng, a.lat, a.lng) -
      computeRoundedDistanceKm(me.lat, me.lng, b.lat, b.lng)
    );
  });

  return candidates.slice(0, limit).map((c) => toPublicProfile(me, c));
}

function toMatchSummary(me: OwnProfile, m: DemoMatch): MatchSummary | null {
  const otherId = m.userA === me.id ? m.userB : m.userA;
  if (isBlockedBetween(me.id, otherId)) return null;
  const expired = isMatchExpired(m.expiresAt, m.firstMessageAt);
  if (expired) return null;
  const other = state.profiles.find((p) => p.id === otherId);
  if (!other) return null;

  const msgs = state.messages
    .filter((msg) => msg.matchId === m.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lastMessage = msgs.length > 0 ? { ...msgs[msgs.length - 1] } : null;
  const lastReadAt = m.userA === me.id ? m.userALastReadAt : m.userBLastReadAt;
  const unreadCount = msgs.filter(
    (msg) => msg.senderId !== me.id && (!lastReadAt || msg.createdAt > lastReadAt)
  ).length;

  return {
    id: m.id,
    otherProfile: toPublicProfile(me, other),
    createdAt: m.createdAt,
    expiresAt: m.expiresAt,
    firstMessageAt: m.firstMessageAt,
    isExpired: expired,
    isPermanent: Boolean(m.firstMessageAt),
    context: m.context ? { ...m.context } : null,
    lastMessage,
    unreadCount,
  };
}

function getDemoMatches(me: OwnProfile): MatchSummary[] {
  return state.matches
    .filter((m) => m.userA === me.id || m.userB === me.id)
    .map((m) => toMatchSummary(me, m))
    .filter((m): m is MatchSummary => Boolean(m))
    .sort((a, b) => {
      const ta = a.lastMessage?.createdAt ?? a.createdAt;
      const tb = b.lastMessage?.createdAt ?? b.createdAt;
      return tb.localeCompare(ta);
    });
}

function getDemoLikes(me: OwnProfile): LikesSummaryResponse {
  const mySwipedIds = new Set(
    state.swipes.filter((s) => s.swiperId === me.id).map((s) => s.targetId)
  );
  const incoming = state.swipes.filter(
    (s) =>
      s.targetId === me.id &&
      (s.action === 'like' || s.action === 'super') &&
      !mySwipedIds.has(s.swiperId) &&
      !isBlockedBetween(me.id, s.swiperId)
  );

  const likers: LikerItem[] = [];
  for (const s of incoming) {
    const swiper = state.profiles.find((p) => p.id === s.swiperId);
    if (!swiper) continue;
    likers.push({
      swipeId: s.id,
      profile: toPublicProfile(me, swiper),
      action: s.action === 'super' ? 'super' : 'like',
      likedItemType: s.likedItemType,
      likedItemPreview: resolveLikedPreview(me, s.likedItemType, s.likedItemId),
      comment: s.comment,
      createdAt: s.createdAt,
    });
  }

  return {
    count: likers.length,
    isPremium: me.isPremium,
    blurredSeeds: likers.map((l, idx) => ({
      id: l.swipeId,
      hue: (idx * 55 + 340) % 360,
      isSuper: l.action === 'super',
    })),
    likers: me.isPremium ? likers : [],
  };
}

function performDemoSwipe(
  me: OwnProfile,
  body: {
    targetId: string;
    action: SwipeAction;
    likedItemType?: LikedItemType | null;
    likedItemId?: string | null;
    comment?: string | null;
  }
): { matched: boolean; match: MatchSummary | null; superLikes: number } {
  const target = state.profiles.find((p) => p.id === body.targetId);
  if (!target) throw new Error('Profile not found.');

  if (body.action === 'super') {
    if (me.superLikes <= 0) throw new Error('No Super Likes remaining.');
    me.superLikes -= 1;
  }

  const nowIso = new Date().toISOString();
  const existingIdx = state.swipes.findIndex(
    (s) => s.swiperId === me.id && s.targetId === target.id
  );
  const swipe: DemoSwipe = {
    id: `demo-swp-${crypto.randomUUID()}`,
    swiperId: me.id,
    targetId: target.id,
    action: body.action,
    likedItemType: body.likedItemType ?? null,
    likedItemId: body.likedItemId ?? null,
    comment: body.comment?.trim() || null,
    createdAt: nowIso,
  };
  if (existingIdx >= 0) state.swipes[existingIdx] = swipe;
  else state.swipes.push(swipe);

  if (body.action === 'pass') {
    return { matched: false, match: null, superLikes: me.superLikes };
  }

  const reciprocal = state.swipes.find(
    (s) =>
      s.swiperId === target.id &&
      s.targetId === me.id &&
      (s.action === 'like' || s.action === 'super')
  );

  if (!reciprocal) {
    return { matched: false, match: null, superLikes: me.superLikes };
  }

  const [userA, userB] = [me.id, target.id].sort();
  let matchRow = state.matches.find((m) => m.userA === userA && m.userB === userB);
  if (!matchRow) {
    const contextSource = reciprocal.comment || !swipe.comment ? reciprocal : swipe;
    const contextTarget = contextSource.swiperId === me.id ? target : me;
    matchRow = {
      id: `demo-match-${crypto.randomUUID()}`,
      userA,
      userB,
      createdAt: nowIso,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      firstMessageAt: null,
      context: {
        likedItemType: contextSource.likedItemType,
        likedItemId: contextSource.likedItemId,
        likedItemPreview: resolveLikedPreview(
          contextTarget,
          contextSource.likedItemType,
          contextSource.likedItemId
        ),
        comment: contextSource.comment,
        initiatorId: contextSource.swiperId,
      },
      userALastReadAt: null,
      userBLastReadAt: null,
    };
    state.matches.push(matchRow);
  }

  const summary = toMatchSummary(me, matchRow);
  emitDemoEvent({ type: 'match:created', matchId: matchRow.id });
  return { matched: true, match: summary, superLikes: me.superLikes };
}

function scheduleDemoReply(sessionId: string, matchId: string, otherUserId: string): void {
  if (typeof window === 'undefined') return;
  const pool = DEMO_REPLIES[otherUserId];
  if (!pool || pool.length === 0) return;

  const sentCountFromOther = state.messages.filter(
    (m) => m.matchId === matchId && m.senderId === otherUserId
  ).length;
  // Cap scripted auto-replies to keep conversations realistic & non-repetitive
  if (sentCountFromOther >= pool.length) return;
  const replyText = pool[sentCountFromOther];

  window.setTimeout(() => {
    if (!state.active || state.sessionId !== sessionId) return;
    const match = state.matches.find((m) => m.id === matchId);
    if (!match || isBlockedBetween(match.userA, match.userB)) return;

    const replyMsg: ChatMessage = {
      id: crypto.randomUUID(),
      matchId,
      senderId: otherUserId,
      body: replyText,
      createdAt: new Date().toISOString(),
    };
    state.messages.push(replyMsg);
    if (!match.firstMessageAt) match.firstMessageAt = replyMsg.createdAt;
    emitDemoEvent({
      type: 'message:created',
      matchId,
      message: replyMsg,
      firstMessageAt: match.firstMessageAt,
    });
  }, 1200);
}

export async function handleDemoApiFetch<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const me = state.profiles.find((p) => p.id === state.currentUserId);
  if (!me) {
    throw new Error('Session expired.');
  }

  const method = (options.method ?? 'GET').toUpperCase();
  const parsedUrl = new URL(url, 'http://demo.local');
  const path = parsedUrl.pathname;
  const body =
    typeof options.body === 'string' && options.body.trim().length > 0
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  if (path === '/api/auth/me') {
    return { profile: cloneProfile(me), token: 'demo-session' } as T;
  }

  if (path === '/api/auth/signout') {
    exitDemoSandbox();
    return { ok: true } as T;
  }

  if (path === '/api/auth/change-password' || path === '/api/auth/revoke-sessions') {
    return { ok: true } as T;
  }

  if (path === '/api/deck' && method === 'GET') {
    const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit')) || 20, 1), 50);
    return { profiles: getDemoDeck(me, limit) } as T;
  }

  if (path === '/api/deck/reset-demo' && method === 'POST') {
    // Restore unseen profiles while keeping existing matches intact
    const matchedIds = new Set(
      state.matches
        .filter((m) => m.userA === me.id || m.userB === me.id)
        .map((m) => (m.userA === me.id ? m.userB : m.userA))
    );
    state.swipes = state.swipes.filter(
      (s) => s.swiperId !== me.id || matchedIds.has(s.targetId)
    );
    return { profiles: getDemoDeck(me, 20) } as T;
  }

  if (path === '/api/swipe' && method === 'POST') {
    return performDemoSwipe(me, body as Parameters<typeof performDemoSwipe>[1]) as T;
  }

  if (path === '/api/matches' && method === 'GET') {
    return { matches: getDemoMatches(me) } as T;
  }

  if (path === '/api/likes' && method === 'GET') {
    return getDemoLikes(me) as T;
  }

  const matchMessagesRe = /^\/api\/matches\/([^/]+)\/messages$/;
  const matchReadRe = /^\/api\/matches\/([^/]+)\/read$/;
  const matchSingleRe = /^\/api\/matches\/([^/]+)$/;

  const msgMatch = matchMessagesRe.exec(path);
  if (msgMatch) {
    const matchId = msgMatch[1];
    const m = state.matches.find((row) => row.id === matchId);
    if (!m || (m.userA !== me.id && m.userB !== me.id)) {
      throw new Error('Match not found.');
    }
    if (method === 'GET') {
      const since = parsedUrl.searchParams.get('since');
      const before = parsedUrl.searchParams.get('before');
      const limit = Math.min(Math.max(Number(parsedUrl.searchParams.get('limit')) || 50, 1), 100);
      let list = state.messages
        .filter((msg) => msg.matchId === matchId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (since) list = list.filter((msg) => msg.createdAt > since);
      if (before) list = list.filter((msg) => msg.createdAt < before);
      return { messages: list.slice(-limit) } as T;
    }
    if (method === 'POST') {
      const text = String(body.body || '').trim();
      if (!text) throw new Error('Message cannot be empty.');
      const msgId = typeof body.id === 'string' && body.id ? body.id : crypto.randomUUID();
      const existing = state.messages.find((item) => item.id === msgId);
      const createdAt = existing?.createdAt ?? new Date().toISOString();
      const message: ChatMessage = existing ?? {
        id: msgId,
        matchId,
        senderId: me.id,
        body: text,
        createdAt,
      };
      if (!existing) {
        state.messages.push(message);
        if (!m.firstMessageAt) m.firstMessageAt = createdAt;
        if (m.userA === me.id) m.userALastReadAt = createdAt;
        else m.userBLastReadAt = createdAt;

        const otherId = m.userA === me.id ? m.userB : m.userA;
        scheduleDemoReply(state.sessionId, matchId, otherId);
      }
      const summary = toMatchSummary(me, m)!;
      emitDemoEvent({
        type: 'message:created',
        matchId,
        message,
        firstMessageAt: m.firstMessageAt,
      });
      return { message, match: summary } as T;
    }
  }

  const readMatch = matchReadRe.exec(path);
  if (readMatch && method === 'POST') {
    const m = state.matches.find((row) => row.id === readMatch[1]);
    if (m) {
      const nowIso = new Date().toISOString();
      if (m.userA === me.id) m.userALastReadAt = nowIso;
      else if (m.userB === me.id) m.userBLastReadAt = nowIso;
    }
    return { ok: true } as T;
  }

  const singleMatch = matchSingleRe.exec(path);
  if (singleMatch) {
    const matchId = singleMatch[1];
    const m = state.matches.find((row) => row.id === matchId);
    if (!m || (m.userA !== me.id && m.userB !== me.id)) {
      throw new Error('Match not found or expired.');
    }
    if (method === 'GET') {
      const summary = toMatchSummary(me, m);
      if (!summary) throw new Error('Match not found or expired.');
      return { match: summary } as T;
    }
    if (method === 'DELETE') {
      state.matches = state.matches.filter((row) => row.id !== matchId);
      state.messages = state.messages.filter((msg) => msg.matchId !== matchId);
      emitDemoEvent({ type: 'match:removed', matchId });
      return { ok: true } as T;
    }
  }

  if (path === '/api/preferences' && method === 'PATCH') {
    if (typeof body.minAge === 'number') me.minAge = Math.max(18, body.minAge);
    if (typeof body.maxAge === 'number') me.maxAge = Math.min(99, body.maxAge);
    if (typeof body.maxDistanceKm === 'number') me.maxDistanceKm = body.maxDistanceKm;
    if (Array.isArray(body.interestedIn) && body.interestedIn.length > 0) {
      me.interestedIn = body.interestedIn as Gender[];
    }
    return { profile: cloneProfile(me) } as T;
  }

  if (path === '/api/profile' && method === 'PATCH') {
    if (typeof body.displayName === 'string') me.displayName = body.displayName.trim();
    if (typeof body.gender === 'string') me.gender = body.gender as Gender;
    if (Array.isArray(body.interestedIn)) me.interestedIn = body.interestedIn as Gender[];
    if (typeof body.bio === 'string') me.bio = body.bio.trim();
    if (typeof body.city === 'string') me.city = body.city.trim();
    if (typeof body.lat === 'number') me.lat = body.lat;
    if (typeof body.lng === 'number') me.lng = body.lng;
    if (Array.isArray(body.photos)) {
      me.photos = (body.photos as Array<{ id?: string; url: string }>).map((ph, idx) => ({
        id: ph.id || `${me.id}-photo-${idx + 1}-${crypto.randomUUID().slice(0, 6)}`,
        profileId: me.id,
        url: ph.url,
        position: idx,
      }));
    }
    if (Array.isArray(body.prompts)) {
      me.prompts = (body.prompts as Array<{ promptId: string; answer: string }>).map((pr, idx) => ({
        id: `${me.id}-prompt-${idx + 1}`,
        profileId: me.id,
        promptId: pr.promptId,
        promptText: PROMPT_TEXT.get(pr.promptId) ?? 'My ideal Sunday is...',
        answer: pr.answer.trim(),
        position: idx,
      }));
    }
    return { profile: cloneProfile(me) } as T;
  }

  if (path === '/api/photos/upload' && method === 'POST') {
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    if (!dataUrl.startsWith('data:image/')) {
      throw new Error('Invalid image format.');
    }
    return { url: dataUrl } as T;
  }

  if (path === '/api/blocks' && method === 'POST') {
    const blockedId = typeof body.blockedId === 'string' ? body.blockedId : '';
    if (blockedId && !isBlockedBetween(me.id, blockedId)) {
      state.blocks.push({ blockerId: me.id, blockedId });
      emitDemoEvent({ type: 'user:blocked', userId: blockedId });
    }
    return { ok: true } as T;
  }

  if (path === '/api/reports' && method === 'POST') {
    return { ok: true } as T;
  }

  if (path === '/api/stripe/checkout' && method === 'POST') {
    return { mode: 'sandbox', product: body.product } as T;
  }

  if (path === '/api/stripe/test-fulfill' && method === 'POST') {
    if (body.product === 'superlikes_5') {
      me.superLikes += 5;
    } else {
      me.isPremium = true;
      me.premiumUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    }
    return { profile: cloneProfile(me), fulfilled: true } as T;
  }

  if (path === '/api/stripe/portal' && method === 'POST') {
    return {
      mode: 'sandbox',
      message: 'Local Stripe test-mode simulation active.',
    } as T;
  }

  if (path === '/api/account' && method === 'DELETE') {
    exitDemoSandbox();
    return { deleted: true } as T;
  }

  throw new Error(`Unsupported action (${method} ${path}).`);
}

export function createDemoChatWebSocket(): WebSocket {
  let closed = false;
  const fakeSocket = {
    readyState: 1,
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
    send: (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as { type?: string };
        if (parsed.type === 'ping' && !closed && fakeSocket.onmessage) {
          fakeSocket.onmessage(new MessageEvent('message', { data: JSON.stringify({ type: 'pong' }) }));
        }
      } catch {
        // ignore
      }
    },
    close: () => {
      if (closed) return;
      closed = true;
      listeners.delete(onEvent);
    },
  } as unknown as WebSocket;

  const onEvent = (payload: unknown) => {
    if (closed || !fakeSocket.onmessage) return;
    fakeSocket.onmessage(new MessageEvent('message', { data: JSON.stringify(payload) }));
  };

  listeners.add(onEvent);
  window.setTimeout(() => {
    if (closed) return;
    fakeSocket.onopen?.(new Event('open'));
    fakeSocket.onmessage?.(
      new MessageEvent('message', {
        data: JSON.stringify({ type: 'ws:ready', userId: state.currentUserId }),
      })
    );
  }, 10);

  return fakeSocket;
}
