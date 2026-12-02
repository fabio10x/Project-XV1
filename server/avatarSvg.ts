/**
 * Deterministic local SVG editorial portrait generator.
 * Produces stylized illustrated avatars (never real photos, zero external URLs)
 * tailored to Romio & Julet's Sunset palette.
 */
function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const BACKDROPS = [
  ['#FFB86B', '#FF4D6D'],
  ['#FF8A7A', '#7C5CFF'],
  ['#FFD3A5', '#FD6585'],
  ['#F6D365', '#FDA085'],
  ['#C471F5', '#FA71CD'],
  ['#FF9A9E', '#FAD0C4'],
];

const SKIN_TONES = ['#F6D0B1', '#E7B089', '#C68652', '#8D5524', '#F3C6A5', '#D69971'];
const HAIR_COLORS = ['#2B1B2E', '#5A2D2C', '#9E472A', '#D49A48', '#1F1B24', '#6E4C7A'];
const OUTFITS = ['#FF4D6D', '#7C5CFF', '#2B1B2E', '#E07A5F', '#3D405B', '#D97757'];

export function renderAvatarSvg(seed: string): string {
  const h = hashString(seed);
  const [bgA, bgB] = BACKDROPS[h % BACKDROPS.length];
  const skin = SKIN_TONES[(h >> 3) % SKIN_TONES.length];
  const hair = HAIR_COLORS[(h >> 6) % HAIR_COLORS.length];
  const outfit = OUTFITS[(h >> 9) % OUTFITS.length];
  const hairStyle = (h >> 12) % 4;
  const hasGlasses = (h >> 15) % 3 === 0;
  const hasEarrings = (h >> 17) % 2 === 0;
  const sceneVariant = (h >> 19) % 3;

  const hairBack =
    hairStyle === 0
      ? `<ellipse cx="200" cy="185" rx="74" ry="86" fill="${hair}" />`
      : hairStyle === 1
      ? `<circle cx="150" cy="175" r="38" fill="${hair}" /><circle cx="250" cy="175" r="38" fill="${hair}" /><ellipse cx="200" cy="160" rx="68" ry="62" fill="${hair}" />`
      : hairStyle === 2
      ? `<path d="M134 195 Q132 105 200 105 Q268 105 266 195 L258 255 Q200 245 142 255 Z" fill="${hair}" />`
      : `<ellipse cx="200" cy="155" rx="64" ry="54" fill="${hair}" />`;

  const hairFront =
    hairStyle === 0
      ? `<path d="M138 175 Q165 122 205 130 Q242 124 262 175 Q235 146 200 150 Q162 146 138 175 Z" fill="${hair}" />`
      : hairStyle === 1
      ? `<path d="M142 162 Q175 112 215 125 Q248 125 258 164 Q225 140 198 145 Q166 140 142 162 Z" fill="${hair}" />`
      : hairStyle === 2
      ? `<path d="M140 165 Q200 120 260 165 Q228 148 200 148 Q170 148 140 165 Z" fill="${hair}" />`
      : `<path d="M145 155 Q172 118 206 122 Q242 122 256 156 Q224 136 198 138 Q168 136 145 155 Z" fill="${hair}" />`;

  const glasses = hasGlasses
    ? `<g stroke="#2B1B2E" stroke-width="3.2" fill="rgba(255,255,255,0.18)">
         <circle cx="177" cy="195" r="16" />
         <circle cx="223" cy="195" r="16" />
         <line x1="193" y1="195" x2="207" y2="195" />
       </g>`
    : '';

  const earrings = hasEarrings
    ? `<circle cx="143" cy="212" r="5" fill="#FFB86B" />
       <circle cx="257" cy="212" r="5" fill="#FFB86B" />`
    : '';

  const sceneDecor =
    sceneVariant === 0
      ? `<circle cx="315" cy="95" r="42" fill="#FFF7F0" opacity="0.28" />
         <path d="M0 440 Q120 390 240 430 T400 410 L400 520 L0 520 Z" fill="#2B1B2E" opacity="0.14" />`
      : sceneVariant === 1
      ? `<rect x="42" y="54" width="110" height="148" rx="55" fill="#FFF7F0" opacity="0.18" />
         <circle cx="88" cy="110" r="24" fill="#FFB86B" opacity="0.55" />`
      : `<circle cx="75" cy="115" r="34" fill="#FFF7F0" opacity="0.24" />
         <circle cx="330" cy="360" r="56" fill="#2B1B2E" opacity="0.10" />`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520" role="img" aria-label="Illustrated portrait">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bgA}" />
      <stop offset="100%" stop-color="${bgB}" />
    </linearGradient>
  </defs>
  <rect width="400" height="520" fill="url(#sky)" />
  ${sceneDecor}
  ${hairBack}
  <!-- Shoulders & Outfit -->
  <path d="M84 520 C90 365 135 332 200 332 C265 332 310 365 316 520 Z" fill="${outfit}" />
  <path d="M168 332 Q200 364 232 332 L222 365 Q200 382 178 365 Z" fill="#FFF7F0" opacity="0.85" />
  <!-- Neck -->
  <rect x="178" y="255" width="44" height="86" rx="22" fill="${skin}" />
  <path d="M178 275 Q200 292 222 275" fill="rgba(43,27,46,0.12)" />
  <!-- Ears -->
  <circle cx="145" cy="200" r="13" fill="${skin}" />
  <circle cx="255" cy="200" r="13" fill="${skin}" />
  ${earrings}
  <!-- Face -->
  <rect x="148" y="138" width="104" height="134" rx="52" fill="${skin}" />
  <!-- Rosy Cheeks -->
  <ellipse cx="168" cy="212" rx="11" ry="6" fill="#FF4D6D" opacity="0.22" />
  <ellipse cx="232" cy="212" rx="11" ry="6" fill="#FF4D6D" opacity="0.22" />
  <!-- Eyes & Brows -->
  <path d="M167 179 Q177 173 187 178" stroke="#2B1B2E" stroke-width="3" stroke-linecap="round" fill="none" />
  <path d="M213 178 Q223 173 233 179" stroke="#2B1B2E" stroke-width="3" stroke-linecap="round" fill="none" />
  <circle cx="177" cy="195" r="4.8" fill="#2B1B2E" />
  <circle cx="223" cy="195" r="4.8" fill="#2B1B2E" />
  <!-- Nose & Smile -->
  <path d="M200 194 L196 210 L204 212" stroke="rgba(43,27,46,0.38)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
  <path d="M182 228 Q200 245 218 228" stroke="#2B1B2E" stroke-width="3.2" stroke-linecap="round" fill="none" />
  ${glasses}
  ${hairFront}
</svg>`;
}
