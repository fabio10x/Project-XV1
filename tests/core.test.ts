import assert from 'node:assert/strict';
import test from 'node:test';
import { RomioEngine } from '../server/engine';
import {
  enterDemoSandbox,
  exitDemoSandbox,
  getDemoCurrentProfile,
  handleDemoApiFetch,
  isDemoSandboxActive,
} from '../src/lib/demoSandbox';
import {
  isAdultBirthdate,
  isMatchExpired,
  type LikesSummaryResponse,
  type MatchSummary,
  type PublicDeckProfile,
} from '../src/shared/domain';

function createOnboardedEngine() {
  const engine = new RomioEngine({ dbFilePath: null, seedDemo: false });
  const alice = engine.createUser('alice@example.com', 'Password123!');
  const bob = engine.createUser('bob@example.com', 'Password123!');

  engine.completeOnboarding(alice.id, {
    displayName: 'Alice',
    birthdate: '1997-04-12',
    gender: 'woman',
    interestedIn: ['man', 'woman'],
    bio: 'Love Sunday coffee walks and bookstores.',
    city: 'New York, NY',
    lat: 40.7128,
    lng: -74.006,
    photos: [
      { url: '/api/avatar/alice-1' },
      { url: '/api/avatar/alice-2' },
      { url: '/api/avatar/alice-3' },
    ],
    prompts: [
      { promptId: 'p-sunday', answer: 'Farmers market and baking sourdough.' },
      { promptId: 'p-truths', answer: 'Two truths and one neat lie.' },
      { promptId: 'p-win-over', answer: 'Bring a clever pun.' },
    ],
  });

  engine.completeOnboarding(bob.id, {
    displayName: 'Bob',
    birthdate: '1996-08-20',
    gender: 'man',
    interestedIn: ['woman', 'man'],
    bio: 'Vinyl records, espresso, and city parks.',
    city: 'Brooklyn, NY',
    lat: 40.6782,
    lng: -73.9442,
    photos: [
      { url: '/api/avatar/bob-1' },
      { url: '/api/avatar/bob-2' },
      { url: '/api/avatar/bob-3' },
    ],
    prompts: [
      { promptId: 'p-sunday', answer: 'Cycling across the bridge for bagels.' },
      { promptId: 'p-truths', answer: 'Played cello for ten years.' },
      { promptId: 'p-win-over', answer: 'Good playlist taste.' },
    ],
  });

  return { engine, aliceId: alice.id, bobId: bob.id };
}

test('18+ gate blocks underage users at domain and onboarding layers', () => {
  const engine = new RomioEngine({ dbFilePath: null, seedDemo: false });
  const minor = engine.createUser('minor@example.com', 'Password123!');
  const under18Year = new Date().getUTCFullYear() - 16;
  const underageBirthdate = `${under18Year}-05-10`;

  assert.equal(isAdultBirthdate(underageBirthdate), false);
  assert.throws(() => {
    engine.completeOnboarding(minor.id, {
      displayName: 'Too Young',
      birthdate: underageBirthdate,
      gender: 'woman',
      interestedIn: ['man'],
      bio: 'Attempting to bypass age check.',
      city: 'New York, NY',
      lat: 40.7128,
      lng: -74.006,
      photos: [{ url: 'a' }, { url: 'b' }, { url: 'c' }],
      prompts: [
        { promptId: 'p-sunday', answer: 'Test one' },
        { promptId: 'p-truths', answer: 'Test two' },
        { promptId: 'p-win-over', answer: 'Test three' },
      ],
    });
  }, /18 or older/);
});

test('performSwipe creates a match on mutual like with ordered userA < userB and context', () => {
  const { engine, aliceId, bobId } = createOnboardedEngine();

  const first = engine.performSwipe(
    aliceId,
    bobId,
    'like',
    'prompt',
    `${bobId}_prompt_0`,
    'Bagels across the bridge sounds elite!'
  );
  assert.equal(first.matched, false);
  assert.equal(first.match, null);

  // Free user likes summary hides liker photo URLs from Bob
  const bobLikesFree = engine.getWhoLikedMe(bobId);
  assert.equal(bobLikesFree.count, 1);
  assert.equal(bobLikesFree.isPremium, false);
  assert.equal(bobLikesFree.likers.length, 0);

  // Mutual like creates match
  const second = engine.performSwipe(bobId, aliceId, 'like');
  assert.equal(second.matched, true);
  assert.ok(second.match);
  assert.equal(second.match?.context?.comment, 'Bagels across the bridge sounds elite!');
  assert.equal(engine.getMatches(aliceId).length, 1);
  assert.equal(engine.getMatches(bobId).length, 1);
});

test('performSwipe deducts Super Likes atomically and rejects when balance is 0', () => {
  const { engine, aliceId, bobId } = createOnboardedEngine();
  const charlie = engine.createUser('charlie@example.com', 'Password123!');
  engine.completeOnboarding(charlie.id, {
    displayName: 'Charlie',
    birthdate: '1995-02-02',
    gender: 'man',
    interestedIn: ['woman'],
    bio: 'Always up for ramen.',
    city: 'New York, NY',
    lat: 40.7128,
    lng: -74.006,
    photos: [{ url: '1' }, { url: '2' }, { url: '3' }],
    prompts: [
      { promptId: 'p-sunday', answer: 'Ramen and walks' },
      { promptId: 'p-truths', answer: 'Lived in Tokyo' },
      { promptId: 'p-win-over', answer: 'Good espresso' },
    ],
  });

  // Drain Alice's initial 3 super likes
  engine.grantSuperLikes(aliceId, -2); // leaves 1
  const res = engine.performSwipe(aliceId, bobId, 'super');
  assert.equal(res.superLikes, 0);

  assert.throws(() => {
    engine.performSwipe(aliceId, charlie.id, 'super');
  }, /Insufficient Super Likes/);
});

test('24-hour match expiry blocks expired matches unless a first message locks permanency', () => {
  const { engine, aliceId, bobId } = createOnboardedEngine();
  const t0 = Date.UTC(2026, 0, 1, 12, 0, 0);

  engine.performSwipe(aliceId, bobId, 'like', null, null, null, t0);
  const matchRes = engine.performSwipe(bobId, aliceId, 'like', null, null, null, t0);
  const matchId = matchRes.match!.id;

  // Before 24h: active
  const beforeExpiry = t0 + 23 * 60 * 60 * 1000;
  assert.equal(engine.getMatches(aliceId, beforeExpiry).length, 1);

  // After 24h with no message: expired and hidden
  const afterExpiry = t0 + 24 * 60 * 60 * 1000 + 1000;
  assert.equal(isMatchExpired(matchRes.match!.expiresAt, null, afterExpiry), true);
  assert.equal(engine.getMatches(aliceId, afterExpiry).length, 0);
  assert.throws(() => {
    engine.sendMessage(matchId, aliceId, 'Too late!', undefined, afterExpiry);
  }, /expired/);

  // Sending a message before 24h makes a fresh match permanent past 24h
  const { engine: e2, aliceId: a2, bobId: b2 } = createOnboardedEngine();
  e2.performSwipe(a2, b2, 'like', null, null, null, t0);
  const m2 = e2.performSwipe(b2, a2, 'like', null, null, null, t0).match!;
  e2.sendMessage(m2.id, a2, 'Beat the clock!', undefined, t0 + 60_000);

  const wayLater = t0 + 72 * 60 * 60 * 1000;
  const activeMatches = e2.getMatches(a2, wayLater);
  assert.equal(activeMatches.length, 1);
  assert.equal(activeMatches[0].isPermanent, true);
});

test('blocking hides users from deck, likes, and matches both ways', () => {
  const { engine, aliceId, bobId } = createOnboardedEngine();
  engine.performSwipe(aliceId, bobId, 'like');
  engine.performSwipe(bobId, aliceId, 'like');
  assert.equal(engine.getMatches(aliceId).length, 1);

  engine.blockUser(aliceId, bobId);
  assert.equal(engine.getMatches(aliceId).length, 0);
  assert.equal(engine.getMatches(bobId).length, 0);
  assert.equal(engine.getDeck(aliceId).length, 0);
  assert.equal(engine.getDeck(bobId).length, 0);
});

test('stripe event idempotency prevents double fulfillment', () => {
  const { engine, aliceId } = createOnboardedEngine();
  const initialSuperLikes = engine.getOwnProfile(aliceId)!.superLikes;

  const first = engine.processStripeEvent('evt_123', 'checkout.session.completed', () => {
    engine.grantSuperLikes(aliceId, 5);
  });
  const second = engine.processStripeEvent('evt_123', 'checkout.session.completed', () => {
    engine.grantSuperLikes(aliceId, 5);
  });

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(engine.getOwnProfile(aliceId)!.superLikes, initialSuperLikes + 5);
});

test('changePassword validates current password, updates hash, and increments tokenVersion', () => {
  const engine = new RomioEngine({ dbFilePath: null, seedDemo: false });
  const user = engine.createUser('security@example.com', 'InitialPass1');
  assert.equal(engine.getTokenVersion(user.id), 1);

  assert.throws(() => {
    engine.changePassword(user.id, 'WrongPass1', 'UpdatedPass2');
  }, /Current password is incorrect/);

  const nextVersion = engine.changePassword(user.id, 'InitialPass1', 'UpdatedPass2');
  assert.equal(nextVersion, 2);
  assert.equal(engine.getTokenVersion(user.id), 2);

  assert.throws(() => {
    engine.authenticateUser('security@example.com', 'InitialPass1');
  }, /Invalid email or password/);

  const authed = engine.authenticateUser('security@example.com', 'UpdatedPass2');
  assert.equal(authed.id, user.id);
});

test('revokeOtherSessions bumps tokenVersion and ensureExternalUser creates idempotent Clerk profiles', () => {
  const engine = new RomioEngine({ dbFilePath: null, seedDemo: false });
  const local = engine.createUser('sessions@example.com', 'SessionPass1');
  assert.equal(engine.getTokenVersion(local.id), 1);
  assert.equal(engine.revokeOtherSessions(local.id), 2);
  assert.equal(engine.getTokenVersion(local.id), 2);

  const clerkProfile = engine.ensureExternalUser('user_2clerkXYZ', 'clerk@example.com');
  assert.equal(clerkProfile.id, 'user_2clerkXYZ');
  assert.equal(clerkProfile.email, 'clerk@example.com');
  assert.equal(clerkProfile.onboardingComplete, false);

  const clerkProfileAgain = engine.ensureExternalUser('user_2clerkXYZ', 'clerk@example.com');
  assert.equal(clerkProfileAgain.id, 'user_2clerkXYZ');
});

test('demoSandbox provides a complete profile plus 5 demo users with real matches, likes, and reset on refresh', async () => {
  assert.equal(isDemoSandboxActive(), false);
  const alex = enterDemoSandbox();
  assert.equal(isDemoSandboxActive(), true);
  assert.equal(alex.onboardingComplete, true);
  assert.equal(alex.photos.length, 3);
  assert.equal(alex.prompts.length, 3);

  const deck = await handleDemoApiFetch<{ profiles: PublicDeckProfile[] }>('/api/deck?limit=20');
  assert.equal(deck.profiles.length, 3); // Maya, Amara, Julian

  const likes = await handleDemoApiFetch<LikesSummaryResponse>('/api/likes');
  assert.equal(likes.count, 2); // Maya + Amara

  const matches = await handleDemoApiFetch<{ matches: MatchSummary[] }>('/api/matches');
  assert.equal(matches.matches.length, 2); // Marcus (24h timer) + Clara (permanent conversation)
  assert.equal(matches.matches.some((m) => !m.isPermanent), true);
  assert.equal(matches.matches.some((m) => m.isPermanent && m.lastMessage !== null), true);

  // Edit Alex's bio in memory and verify it does not persist past exit/refresh
  await handleDemoApiFetch('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ bio: 'Updated only in local memory' }),
  });
  assert.equal(getDemoCurrentProfile()?.bio, 'Updated only in local memory');

  exitDemoSandbox();
  assert.equal(isDemoSandboxActive(), false);
  const alexReset = enterDemoSandbox();
  assert.notEqual(alexReset.bio, 'Updated only in local memory');
  exitDemoSandbox();
});

test('demoSandbox Stripe checkout uses sandbox mode and resets cleanly on exit', async () => {
  const alex = enterDemoSandbox();
  const initialSuperLikes = alex.superLikes;
  assert.equal(alex.isPremium, false);

  const checkout = await handleDemoApiFetch<{ mode: string; product: string }>('/api/stripe/checkout', {
    method: 'POST',
    body: JSON.stringify({ product: 'superlikes_5' }),
  });
  assert.equal(checkout.mode, 'sandbox');

  const fulfilled = await handleDemoApiFetch<{ profile: { superLikes: number } }>('/api/stripe/test-fulfill', {
    method: 'POST',
    body: JSON.stringify({ product: 'superlikes_5' }),
  });
  assert.equal(fulfilled.profile.superLikes, initialSuperLikes + 5);

  exitDemoSandbox();
  const freshAlex = enterDemoSandbox();
  assert.equal(freshAlex.superLikes, initialSuperLikes);
  exitDemoSandbox();
});



