// Koi Sanctuary rules: growth over real time, eggs, breeding, food and the collection book.
// Pure logic on a plain object (save.sanctuary) and an explicit `now`, so it can be tested.
// Nothing here ever removes a koi: koi only grow, and every koi earned is kept.

import { randomGenome, breed, bookKey, lengthAt, timeToLength, stageOf, ADULT_CM, nameFor, rareChance, BOOK_SIZE } from './genetics.js';
import { hashInt } from '../core/rng.js';

const HOUR = 3600 * 1000;
export const LEVELS_PER_EGG = 5; // first-time level clears that earn a new koi
export const HATCH_MS = 4 * HOUR; // a bred egg hatches after this long
export const BREED_COOLDOWN = 12 * HOUR;
export const FOOD_MAX = 3;
export const FOOD_EVERY = 3 * HOUR; // one handful of food comes back every 3 hours
export const PELLET_BONUS = 90 * 60 * 1000; // each pellet a koi eats: 90 extra minutes of growth
export const MAX_EGGS = 3;

export function defaultSanctuary() {
  return {
    open: false,
    koi: [],
    eggs: [],
    nextId: 1,
    meter: 0,
    food: { n: FOOD_MAX, t: 0 },
    decor: [],
    lastSeen: 0,
    summaryDay: '',
    book: {},
  };
}

/** Fills in anything an older save is missing. */
export function ensure(s) {
  const d = defaultSanctuary();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  return s;
}

// ---------- koi ----------

export function growMs(k, now) {
  return Math.max(0, now - k.born) + (k.bonus || 0);
}
export function koiLength(k, now) {
  return lengthAt(growMs(k, now));
}
export function isAdult(k, now) {
  return koiLength(k, now) >= ADULT_CM;
}
/** Milliseconds until this koi can breed (0 = ready now). */
export function breedWait(k, now) {
  const grow = Math.max(0, timeToLength(ADULT_CM) - growMs(k, now));
  const rest = Math.max(0, (k.bred || 0) + BREED_COOLDOWN - now);
  return Math.max(grow, rest);
}

function remember(s, g) {
  const key = bookKey(g);
  const before = s.book[key] || 0;
  const after = before | 1 | (g.metallic ? 2 : 0);
  s.book[key] = after;
  return { newEntry: !before, newShiny: !(before & 2) && !!(after & 2) };
}

/**
 * Adds a koi. origin: 'starter' | 'level' | 'daily' | 'chest' | 'bred' | 'gift'.
 * extra: { ageMs, born, parents, day, seen }
 */
export function addKoi(s, g, origin, now, extra = {}) {
  const id = s.nextId++;
  const k = {
    id,
    g,
    name: nameFor(g.seed + id * 101, s.koi.map((x) => x.name)),
    born: extra.born ?? now - (extra.ageMs || 0),
    bonus: 0,
    bred: 0,
    seen: !!extra.seen,
    origin,
  };
  k.from = extra.from || FROM[origin] || '';
  if (extra.parents) k.parents = extra.parents;
  if (extra.day != null) k.day = extra.day;
  s.koi.push(k);
  const found = remember(s, g);
  k.wasNew = found.newEntry;
  return k;
}

const FROM = { starter: 'One of your first koi', gift: 'A welcome gift', bred: 'Hatched in your pond' };

export function findKoi(s, id) {
  return s.koi.find((k) => k.id === id);
}

let seedCounter = 0;
/** A fresh random seed (Math.random is fine here: these koi are not shared between players). */
export function freshSeed() {
  return (Math.floor(Math.random() * 1e9) + ++seedCounter) >>> 0;
}

/** The koi that every player gets for clearing the Daily Pond of `day` (Sundays bring a rare one). */
export function dailyGenome(day, weekday) {
  return randomGenome(hashInt(day * 7777 + 4242), { rare: weekday === 0 ? 1 : 0.15, metallic: 0.18, butterfly: 0.15 });
}

/** The pair every keeper starts with: a red-and-white patched koi and a metallic gold one. */
export function starterGenomes() {
  return [
    { body: 0, patch: 0, pattern: 2, amount: 0.55, seed: 4101, tint: 0, metallic: 0, butterfly: 0 },
    { body: 2, patch: 4, pattern: 0, amount: 0.4, seed: 7302, tint: 0.02, metallic: 1, butterfly: 0 },
  ];
}

/**
 * Opens the sanctuary with the starter pair (adults, so they can breed straight away), plus a
 * welcome koi for every 10 levels an existing player has already cleared (up to 6).
 */
export function openSanctuary(s, now, levelsCleared = 0) {
  if (s.open) return [];
  s.open = true;
  s.lastSeen = now;
  const added = starterGenomes().map((g) => addKoi(s, g, 'starter', now, { ageMs: 3 * 24 * HOUR }));
  const extra = Math.min(6, Math.floor(levelsCleared / 10));
  for (let i = 0; i < extra; i++) added.push(addKoi(s, randomGenome(freshSeed(), { rare: 0.05 }), 'gift', now, { ageMs: (12 + i * 10) * HOUR }));
  return added;
}

// ---------- level eggs ----------

/** Counts a first-time level clear. Returns how many new koi it earned (0 or 1). */
export function addMeter(s, n = 1) {
  s.meter += n;
  let earned = 0;
  while (s.meter >= LEVELS_PER_EGG) {
    s.meter -= LEVELS_PER_EGG;
    earned++;
  }
  return earned;
}

// ---------- breeding and eggs ----------

export function canBreed(s, a, b, now) {
  if (!a || !b || a.id === b.id) return false;
  if (s.eggs.length >= MAX_EGGS) return false;
  return breedWait(a, now) === 0 && breedWait(b, now) === 0;
}

/** Breeds two adults: returns the egg, or null if they cannot breed now. */
export function layEgg(s, a, b, now) {
  if (!canBreed(s, a, b, now)) return null;
  const seed = hashInt(now % 1e9 + a.id * 977 + b.id * 31 + s.nextId);
  const egg = { id: s.nextId++, g: breed(a.g, b.g, seed), laid: now, hatch: now + HATCH_MS, parents: [a.id, b.id] };
  a.bred = now;
  b.bred = now;
  s.eggs.push(egg);
  return egg;
}

/** Hatches every egg whose time has come; returns the new koi. */
export function hatchDue(s, now) {
  const out = [];
  const keep = [];
  for (const e of s.eggs) {
    if (e.hatch <= now) out.push(addKoi(s, e.g, 'bred', now, { born: e.hatch, parents: e.parents }));
    else keep.push(e);
  }
  s.eggs = keep;
  return out;
}

/** Hatch one egg right away (after a rewarded video). */
export function hatchNow(s, eggId, now) {
  const e = s.eggs.find((x) => x.id === eggId);
  if (!e) return [];
  e.hatch = Math.min(e.hatch, now);
  return hatchDue(s, now);
}

/** Possible babies of a pair (for the preview before breeding) and the rare-pattern chance. */
export function previewBabies(a, b, n = 3) {
  return { babies: Array.from({ length: n }, (_, i) => breed(a.g, b.g, 9001 + i * 7919 + a.id * 13 + b.id)), rare: rareChance(a.g, b.g) };
}

// ---------- food ----------

export function foodState(s, now) {
  const f = s.food;
  if (f.n >= FOOD_MAX) return { n: FOOD_MAX, nextIn: 0 };
  const back = Math.floor((now - f.t) / FOOD_EVERY);
  if (back > 0) {
    f.n = Math.min(FOOD_MAX, f.n + back);
    f.t += back * FOOD_EVERY;
  }
  return { n: f.n, nextIn: f.n >= FOOD_MAX ? 0 : f.t + FOOD_EVERY - now };
}

export function useFood(s, now) {
  const st = foodState(s, now);
  if (st.n <= 0) return false;
  if (s.food.n >= FOOD_MAX) s.food.t = now;
  s.food.n--;
  return true;
}

export function refillFood(s) {
  s.food.n = FOOD_MAX;
}

export function feed(k, pellets = 1) {
  k.bonus = (k.bonus || 0) + PELLET_BONUS * pellets;
}

// ---------- summaries ----------

/** What happened since the last visit: growth (largest first) and koi that hatched meanwhile. */
export function awaySummary(s, now) {
  const since = s.lastSeen || now;
  const grew = [];
  for (const k of s.koi) {
    if (k.born > since) continue;
    const before = lengthAt(Math.max(0, since - k.born) + (k.bonus || 0));
    const after = koiLength(k, now);
    if (after - before >= 0.5) grew.push({ k, cm: after - before, len: after, stageUp: stageOf(after) !== stageOf(before) ? stageOf(after) : null });
  }
  grew.sort((a, b) => b.cm - a.cm);
  const hatched = s.koi.filter((k) => k.born > since && k.origin === 'bred');
  return { grew, hatched, hours: (now - since) / HOUR };
}

export function bookFound(s) {
  return Object.keys(s.book).length;
}
export { BOOK_SIZE };
