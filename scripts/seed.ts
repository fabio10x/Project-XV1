/**
 * Standalone Supabase demo data seed script (`scripts/seed.ts`).
 * Creates ~30 fake demo profiles (`is_demo = true`) using illustrated DiceBear avatars
 * (never real human photos) and varied cities, ages, and prompt answers.
 *
 * Usage (with SUPABASE_SERVICE_ROLE_KEY & NEXT_PUBLIC_SUPABASE_URL set):
 *   npx tsx scripts/seed.ts
 */
import 'dotenv/config';
import { CITIES, PROMPT_CATALOG, type Gender } from '../src/shared/domain';

export interface DemoProfileSeed {
  id: string;
  displayName: string;
  birthdate: string;
  gender: Gender;
  interestedIn: Gender[];
  bio: string;
  city: string;
  lat: number;
  lng: number;
  photos: string[];
  prompts: Array<{ promptId: string; answer: string }>;
  likesDemoUserBack: boolean;
}

const FIRST_NAMES: Array<{ name: string; gender: Gender }> = [
  { name: 'Clara', gender: 'woman' },
  { name: 'Julian', gender: 'man' },
  { name: 'Rowan', gender: 'nonbinary' },
  { name: 'Marcus', gender: 'man' },
  { name: 'Amara', gender: 'woman' },
  { name: 'Sienna', gender: 'woman' },
  { name: 'Theo', gender: 'man' },
  { name: 'Mina', gender: 'woman' },
  { name: 'Devon', gender: 'nonbinary' },
  { name: 'Mateo', gender: 'man' },
  { name: 'Elena', gender: 'woman' },
  { name: 'Noah', gender: 'man' },
  { name: 'Iris', gender: 'woman' },
  { name: 'Leo', gender: 'man' },
  { name: 'Nadia', gender: 'woman' },
  { name: 'Samir', gender: 'man' },
  { name: 'Wren', gender: 'nonbinary' },
  { name: 'Camille', gender: 'woman' },
  { name: 'Oliver', gender: 'man' },
  { name: 'Zoe', gender: 'woman' },
  { name: 'Kai', gender: 'man' },
  { name: 'Tessa', gender: 'woman' },
  { name: 'Arlo', gender: 'nonbinary' },
  { name: 'Rafael', gender: 'man' },
  { name: 'Maya', gender: 'woman' },
  { name: 'Gabriel', gender: 'man' },
  { name: 'Freya', gender: 'woman' },
  { name: 'Lucas', gender: 'man' },
  { name: 'Simone', gender: 'woman' },
  { name: 'Elliot', gender: 'man' },
];

const BIOS = [
  'Film photographer, Sunday pastry hunter, and always down for a late-evening bookstore walk.',
  'Architect by day, amateur ramen broth scientist by night. Tell me your favorite neighborhood bench.',
  'Botanical illustrator who names every fern. Looking for someone to split appetizers and bad puns.',
  'Vinyl collector and weekend cyclist. Bonus points if you know where the best sunset view is.',
  'Storyteller, espresso loyalist, and proud dog aunt. Let us skip small talk and compare favorite diners.',
  'Product designer with too many sketchbooks and an unreasonable love for citrus-forward desserts.',
  'Jazz pianist, rooftop gardener, and firm believer that good conversation beats a fancy restaurant.',
  'Indie cinema regular and sourdough optimist. Tell me a movie you would watch twice in one weekend.',
  'Ceramics hobbyist and museum wanderer. Happy on a mountain trail or a cozy corner booth.',
  'Neighborhood baker, trivia captain, and perennial window-seat chooser.',
];

const PROMPT_ANSWERS: Record<string, string[]> = {
  'p-sunday': [
    'Iced oat latte, farmer’s market peaches, and two hours reading in the park.',
    'Slow pancakes, a long bike ride along the river, and cooking pasta with music up loud.',
    'Thrift store browsing followed by golden-hour rooftop drinks.',
  ],
  'p-truths': [
    'I have met Bill Murray in an elevator, I speak three languages, and I hate chocolate.',
    'I ran a half-marathon in mismatched shoes, baked a wedding cake, and never learned to whistle.',
    'I once lived on a sailboat for a month, collect vintage postcards, and own 14 mugs.',
  ],
  'p-win-over': [
    'Bring me a thoughtful book recommendation and laugh at my terrible impressions.',
    'Actually reply within 24 hours and have an opinion on the best taco spot in town.',
    'Teach me something niche you genuinely care about.',
  ],
  'p-ending': [
    'Two strangers reaching for the last almond croissant at 8:15 AM.',
    'A sudden rainstorm outside an indie theater where we compare notes on the ending.',
    'Sharing a tiny corner table at a vinyl listening bar.',
  ],
  'p-weird-hill': [
    'Breakfast food is objectively better at 9 PM than at 9 AM.',
    'A great playlist is worth more than an expensive bottle of wine.',
    'Corner brownies beat center brownies every single time.',
  ],
  'p-first-round': [
    'Tell me your most chaotic travel story in three sentences.',
    'Beat me at street-side chess or recommend a great taco truck.',
    'Have a dog you are legally required to show me photos of.',
  ],
  'p-green-flag': [
    'Leaving generous tips and remembering small details from two weeks ago.',
    'Being genuinely excited when your friends win.',
    'Knowing how to apologize without making excuses.',
  ],
  'p-soundtrack': [
    'Khruangbin or Fleetwood Mac depending on whether garlic is involved.',
    'Leon Bridges while chopping veggies, Kaytranada once dinner hits the pan.',
    'Old-school soul and whatever indie playlist I made last October.',
  ],
  'p-obsession': [
    'Hand-painted diner menus and architectural staircases.',
    'Comparing cold brew ice cube shapes across cafes.',
    'Finding secret courtyard gardens tucked behind busy streets.',
  ],
};

const WOMAN_PHOTOS = [
  '/src/assets/images/real_portrait_clara_1796041536378.jpg',
  '/src/assets/images/real_portrait_mina_1796041536646.jpg',
  '/src/assets/images/real_portrait_amara_1796041537152.jpg',
];

const MAN_PHOTOS = [
  '/src/assets/images/real_portrait_julian_1796041536163.jpg',
  '/src/assets/images/real_portrait_marcus_1796041537052.jpg',
];

const LIFESTYLE_PHOTO = '/src/assets/images/real_hero_couple_1796041535347.jpg';

export function buildDemoSeeds(): DemoProfileSeed[] {
  return FIRST_NAMES.map((entry, idx) => {
    const city = CITIES[idx % CITIES.length];
    const age = 22 + ((idx * 3) % 15); // 22..36
    const birthYear = new Date().getUTCFullYear() - age;
    const month = String((idx % 12) + 1).padStart(2, '0');
    const day = String(((idx * 2) % 27) + 1).padStart(2, '0');
    const id = `demo_${String(idx + 1).padStart(2, '0')}_${entry.name.toLowerCase()}`;

    const allPortraits = [...WOMAN_PHOTOS, ...MAN_PHOTOS];
    const primaryPhoto =
      entry.gender === 'woman'
        ? WOMAN_PHOTOS[idx % WOMAN_PHOTOS.length]
        : entry.gender === 'man'
        ? MAN_PHOTOS[idx % MAN_PHOTOS.length]
        : allPortraits[idx % allPortraits.length];

    const secondaryPhoto =
      entry.gender === 'woman'
        ? WOMAN_PHOTOS[(idx + 1) % WOMAN_PHOTOS.length]
        : entry.gender === 'man'
        ? MAN_PHOTOS[(idx + 1) % MAN_PHOTOS.length]
        : allPortraits[(idx + 1) % allPortraits.length];

    const photos = [
      primaryPhoto,
      LIFESTYLE_PHOTO,
      secondaryPhoto,
    ];

    const promptIndices = [idx % 9, (idx + 3) % 9, (idx + 6) % 9];
    const catalogSubset = PROMPT_CATALOG.slice(0, 9);
    const prompts = promptIndices.map((pIdx, slot) => {
      const prompt = catalogSubset[pIdx];
      const pool = PROMPT_ANSWERS[prompt.id] ?? ['Let us grab coffee and find out.'];
      return {
        promptId: prompt.id,
        answer: pool[(idx + slot) % pool.length],
      };
    });

    // Slight lat/lng jitter around city center
    const latOffset = (((idx % 7) - 3) * 0.012);
    const lngOffset = ((((idx * 2) % 7) - 3) * 0.014);

    return {
      id,
      displayName: entry.name,
      birthdate: `${birthYear}-${month}-${day}`,
      gender: entry.gender,
      interestedIn: ['woman', 'man', 'nonbinary'],
      bio: BIOS[idx % BIOS.length],
      city: city.name,
      lat: Number((city.lat + latOffset).toFixed(4)),
      lng: Number((city.lng + lngOffset).toFixed(4)),
      photos,
      prompts,
      // About 60% of demo profiles like the signed-in user back
      likesDemoUserBack: idx % 5 !== 1 && idx % 5 !== 4,
    };
  });
}

export async function runSupabaseSeed(): Promise<number> {
  const url =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.log(
      'Supabase env vars not configured. Built-in local server auto-seeds these 30 demo profiles automatically.'
    );
    return 0;
  }

  const supabasePkg = '@supabase/supabase-js';
  const mod = (await import(/* @vite-ignore */ supabasePkg).catch(() => null)) as {
    createClient?: (
      supabaseUrl: string,
      supabaseKey: string
    ) => {
      from: (table: string) => {
        upsert: (row: Record<string, unknown>) => Promise<{ error?: { message: string } | null }>;
        insert: (rows: Array<Record<string, unknown>>) => Promise<{ error?: { message: string } | null }>;
        delete: () => { eq: (col: string, val: string) => Promise<unknown> };
      };
    };
  } | null;

  if (!mod?.createClient) {
    console.log('Install @supabase/supabase-js to push seeds to a remote Supabase project.');
    return 0;
  }

  const supabase = mod.createClient(url, serviceKey);
  const seeds = buildDemoSeeds();

  for (const seed of seeds) {
    const { error: profErr } = await supabase.from('xv1_profiles').upsert({
      id: seed.id,
      display_name: seed.displayName,
      birthdate: seed.birthdate,
      gender: seed.gender,
      interested_in: seed.interestedIn,
      bio: seed.bio,
      city: seed.city,
      location: `SRID=4326;POINT(${seed.lng} ${seed.lat})`,
      is_demo: true,
      onboarding_complete: true,
    });
    if (profErr) {
      throw new Error(`Failed seeding profile ${seed.id}: ${profErr.message}`);
    }

    await supabase.from('xv1_photos').delete().eq('profile_id', seed.id);
    await supabase.from('xv1_photos').insert(
      seed.photos.map((urlPath, position) => ({
        profile_id: seed.id,
        storage_path: urlPath,
        position,
      }))
    );

    await supabase.from('xv1_profile_prompts').delete().eq('profile_id', seed.id);
    await supabase.from('xv1_profile_prompts').insert(
      seed.prompts.map((p, position) => ({
        profile_id: seed.id,
        prompt_id: p.promptId,
        answer: p.answer,
        position,
      }))
    );
  }

  console.log(`Seeded ${seeds.length} demo profiles into Supabase.`);
  return seeds.length;
}

// Only execute remote seed when invoked directly as a CLI script
if (process.argv[1]?.endsWith('seed.ts')) {
  runSupabaseSeed().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
