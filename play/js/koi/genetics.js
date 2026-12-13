// Koi genetics for the Sanctuary. Pure logic (no DOM): a genome is a small plain object that the
// art code turns into a unique fish, and that two parents pass on to their babies.
//
// Every koi has a body color, a pattern and a patch color, plus continuous genes (how much of
// the body the pattern covers, where its patches sit, a slight tint) and two inherited traits:
// a metallic sheen and long "butterfly" fins. The collection book tracks pattern x body color
// (14 x 8 = 112 varieties); the continuous genes make every individual different.

import { Rng, hashInt } from '../core/rng.js';

export const BODY_COLORS = [
  { key: 'snow', name: 'Snow', base: '#f3efe6', shade: '#c9c1b3' },
  { key: 'cream', name: 'Cream', base: '#f1dcad', shade: '#c8a96d' },
  { key: 'gold', name: 'Gold', base: '#f3b53a', shade: '#b97a12' },
  { key: 'orange', name: 'Orange', base: '#f07b2c', shade: '#ae4a10' },
  { key: 'crimson', name: 'Crimson', base: '#d6322d', shade: '#8f1717' },
  { key: 'ink', name: 'Ink', base: '#2a2c33', shade: '#101116' },
  { key: 'slate', name: 'Slate', base: '#6a86ad', shade: '#3c5578' },
  { key: 'lilac', name: 'Lilac', base: '#a98fd6', shade: '#6d55a0' },
];

export const PATCH_COLORS = [
  { key: 'red', name: 'red', color: '#d7302b' },
  { key: 'orange', name: 'orange', color: '#f27a22' },
  { key: 'black', name: 'black', color: '#1d1f25' },
  { key: 'gold', name: 'gold', color: '#f5c23c' },
  { key: 'white', name: 'white', color: '#f8f5ee' },
  { key: 'blue', name: 'blue', color: '#4b72b2' },
  { key: 'pink', name: 'pink', color: '#f08ab0' },
];

// Patch colors that stand out on each body color (a red patch on a crimson body would vanish).
const PATCH_FOR_BODY = [
  [0, 1, 2, 3, 5, 6], // snow
  [0, 1, 2, 5, 6], // cream
  [0, 2, 4, 5], // gold
  [2, 3, 4, 5], // orange
  [2, 3, 4], // crimson
  [0, 1, 3, 4, 6], // ink
  [0, 1, 3, 4], // slate
  [2, 3, 4, 6], // lilac
];

export const PATTERNS = [
  { key: 'solid', name: 'Solid', desc: 'One clean color from nose to tail' },
  { key: 'crown', name: 'Crown', desc: 'A single round spot on the head' },
  { key: 'patches', name: 'Patches', desc: 'Big soft patches along the back' },
  { key: 'spots', name: 'Spotted', desc: 'Round spots scattered across the body' },
  { key: 'twotone', name: 'Three-color', desc: 'Patches with small dark accents' },
  { key: 'saddle', name: 'Saddle', desc: 'One wide patch across the middle' },
  { key: 'stripes', name: 'Striped', desc: 'Bands curving across the back' },
  { key: 'netted', name: 'Netted', desc: 'A fine net of scales on the back' },
  { key: 'freckles', name: 'Freckled', desc: 'Dozens of tiny freckles' },
  { key: 'lightning', name: 'Lightning', desc: 'One zigzag bolt from head to tail' },
  { key: 'sakura', name: 'Sakura', desc: 'Petal-shaped blossoms', rare: true },
  { key: 'galaxy', name: 'Galaxy', desc: 'A night sky full of stars', rare: true },
  { key: 'dragon', name: 'Dragon', desc: 'Golden armour and a flowing mane', rare: true },
  { key: 'ghost', name: 'Ghost', desc: 'Pale, glassy and softly glowing', rare: true },
];
export const RARE_PATTERNS = PATTERNS.map((p, i) => (p.rare ? i : -1)).filter((i) => i >= 0);
const COMMON_PATTERNS = PATTERNS.map((p, i) => (p.rare ? -1 : i)).filter((i) => i >= 0);

export const BOOK_SIZE = PATTERNS.length * BODY_COLORS.length;

const NAMES = [
  'Mochi', 'Hana', 'Kumo', 'Yuki', 'Sora', 'Momo', 'Ume', 'Kin', 'Gin', 'Taro', 'Nori', 'Suzu', 'Hoshi', 'Kai', 'Rin',
  'Aki', 'Natsu', 'Haru', 'Fuyu', 'Mizu', 'Koko', 'Riku', 'Ren', 'Sumi', 'Tama', 'Yume', 'Hikari', 'Kiku', 'Matcha',
  'Dango', 'Sakura', 'Tofu', 'Miso', 'Pebble', 'Ripple', 'Lotus', 'Maple', 'Willow', 'Biscuit', 'Clover', 'Juniper',
  'Pip', 'Saffron', 'Indigo', 'Coral', 'Amber', 'Opal', 'Jade', 'Ember', 'Misty', 'Breeze', 'Poppy', 'Fig', 'Olive',
  'Basil', 'Peach', 'Plum', 'Cocoa', 'Honey', 'Truffle', 'Bubbles', 'Noodle', 'Sprout', 'Comet', 'Luna', 'Nova',
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const round2 = (v) => Math.round(v * 100) / 100;

function patchFor(body, rng) {
  const allowed = PATCH_FOR_BODY[body];
  return allowed[Math.floor(rng.float() * allowed.length)];
}

/** Makes sure a patch color shows on the body; otherwise picks one that does. */
function fixPatch(body, patch, rng) {
  return PATCH_FOR_BODY[body].includes(patch) ? patch : patchFor(body, rng);
}

/**
 * A new koi. opts.rare: chance of a rare pattern (default 3%); opts.metallic / opts.butterfly:
 * chances of those traits; opts.pattern / opts.body force a value.
 */
export function randomGenome(seed, opts = {}) {
  const rng = new Rng(hashInt(seed) || 1);
  const body = opts.body ?? Math.floor(rng.float() * BODY_COLORS.length);
  const rareRoll = rng.float() < (opts.rare ?? 0.03);
  let pattern = opts.pattern;
  if (pattern == null) {
    pattern = rareRoll
      ? RARE_PATTERNS[Math.floor(rng.float() * RARE_PATTERNS.length)]
      : COMMON_PATTERNS[Math.floor(rng.float() * COMMON_PATTERNS.length)];
  } else rng.float();
  return {
    body,
    patch: patchFor(body, rng),
    pattern,
    amount: round2(0.3 + rng.float() * 0.55),
    seed: hashInt(seed * 7 + 99991) % 1000000,
    tint: round2((rng.float() - 0.5) * 0.16),
    metallic: rng.float() < (opts.metallic ?? 0.06) ? 1 : 0,
    butterfly: rng.float() < (opts.butterfly ?? 0.08) ? 1 : 0,
  };
}

/** Chance that a baby of these parents gets a rare pattern. */
export function rareChance(a, b) {
  let p = 0.03;
  if (PATTERNS[a.pattern].rare) p += 0.04;
  if (PATTERNS[b.pattern].rare) p += 0.04;
  if (a.metallic && b.metallic) p += 0.02;
  return Math.min(0.15, p);
}

/** Recessive-style trait: likely when both parents carry it, possible with one, rare with none. */
function traitChance(x, y, both, one, none) {
  return x && y ? both : x || y ? one : none;
}

/** A baby of parents a and b. Same parents and seed always give the same baby. */
export function breed(a, b, seed) {
  const rng = new Rng(hashInt(seed + a.seed * 3 + b.seed * 5) || 1);
  const pick = (x, y) => (rng.float() < 0.5 ? x : y);
  // Body color: one parent's, or now and then a neighboring color (how new colors appear).
  let body = pick(a.body, b.body);
  if (rng.float() < 0.1) body = (body + (rng.float() < 0.5 ? 1 : BODY_COLORS.length - 1)) % BODY_COLORS.length;
  let patch = rng.float() < 0.08 ? patchFor(body, rng) : pick(a.patch, b.patch);
  patch = fixPatch(body, patch, rng);
  // Pattern: rare mutation first, then the parents' patterns, then a little variety.
  let pattern;
  const rareParents = [a, b].filter((g) => PATTERNS[g.pattern].rare).map((g) => g.pattern);
  if (rng.float() < rareChance(a, b)) {
    pattern = rareParents.length && rng.float() < 0.6
      ? rareParents[Math.floor(rng.float() * rareParents.length)]
      : RARE_PATTERNS[Math.floor(rng.float() * RARE_PATTERNS.length)];
  } else {
    const common = [a, b].filter((g) => !PATTERNS[g.pattern].rare).map((g) => g.pattern);
    const r = rng.float();
    if (r < 0.1 || !common.length) pattern = COMMON_PATTERNS[Math.floor(rng.float() * COMMON_PATTERNS.length)];
    else if (common.length === 2 && common[0] === common[1]) pattern = r < 0.85 ? common[0] : COMMON_PATTERNS[Math.floor(rng.float() * COMMON_PATTERNS.length)];
    else pattern = common[Math.floor(rng.float() * common.length)];
  }
  return {
    body,
    patch,
    pattern,
    amount: round2(clamp((a.amount + b.amount) / 2 + (rng.float() - 0.5) * 0.24, 0.2, 0.9)),
    seed: hashInt(seed * 13 + a.seed + b.seed * 7) % 1000000,
    tint: round2(clamp((a.tint + b.tint) / 2 + (rng.float() - 0.5) * 0.06, -0.1, 0.1)),
    metallic: rng.float() < traitChance(a.metallic, b.metallic, 0.75, 0.3, 0.04) ? 1 : 0,
    butterfly: rng.float() < traitChance(a.butterfly, b.butterfly, 0.7, 0.25, 0.03) ? 1 : 0,
  };
}

/** Key used by the collection book: one entry per pattern and body color. */
export function bookKey(g) {
  return `${g.pattern}:${g.body}`;
}

export function varietyName(g) {
  return `${BODY_COLORS[g.body].name} ${PATTERNS[g.pattern].name}`;
}

/** 0 common, 1 uncommon, 2 rare, 3 legendary. A rare pattern counts twice. */
export function rarity(g) {
  const score = (PATTERNS[g.pattern].rare ? 2 : 0) + (g.metallic ? 1 : 0) + (g.butterfly ? 1 : 0);
  return Math.min(3, score);
}
export const RARITY_NAMES = ['Common', 'Uncommon', 'Rare', 'Legendary'];

/** Short trait list for the koi card, e.g. "Metallic · Butterfly fins". */
export function traits(g) {
  const t = [];
  if (g.metallic) t.push('Metallic');
  if (g.butterfly) t.push('Butterfly fins');
  return t;
}

export function nameFor(seed, taken = []) {
  const rng = new Rng(hashInt(seed * 31 + 7) || 1);
  for (let i = 0; i < 8; i++) {
    const n = NAMES[Math.floor(rng.float() * NAMES.length)];
    if (!taken.includes(n)) return n;
  }
  return NAMES[Math.floor(rng.float() * NAMES.length)] + ' ' + (2 + Math.floor(rng.float() * 8));
}

// ---------- growth ----------

export const LEN_MIN = 6; // cm at hatching
export const LEN_MAX = 85;
export const GROW_TAU = 5 * 24 * 3600 * 1000; // a koi reaches about 63% of its full length in 5 days
export const ADULT_CM = 30;
const STAGES = [
  [0, 'Fry'],
  [15, 'Young'],
  [ADULT_CM, 'Adult'],
  [60, 'Grand'],
  [78, 'Elder'],
];

/** Length in cm after `ms` of growing (real time since hatching, plus feeding bonus). */
export function lengthAt(ms) {
  const t = Math.max(0, ms);
  return LEN_MIN + (LEN_MAX - LEN_MIN) * (1 - Math.exp(-t / GROW_TAU));
}

/** Growing time needed to reach `cm`. */
export function timeToLength(cm) {
  const f = (clamp(cm, LEN_MIN, LEN_MAX - 0.01) - LEN_MIN) / (LEN_MAX - LEN_MIN);
  return -GROW_TAU * Math.log(1 - f);
}

export function stageOf(cm) {
  let s = STAGES[0][1];
  for (const [min, name] of STAGES) if (cm >= min) s = name;
  return s;
}
