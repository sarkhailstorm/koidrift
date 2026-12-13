// Player progress + economy rules. Stored locally (no server costs).
import { defaultSanctuary, ensure as ensureSanctuary } from './koi/sanctuary.js';
import { defaultDaily, ensureDaily } from './daily.js';

const KEY = 'koidrift.save.v1';
// Where progress is kept: this browser's localStorage, or on CrazyGames their Data module, which
// syncs it to the player's CrazyGames account (see useStorage).
let store = null;
const storage = () => store || localStorage;

export const BOOSTER_COST = { undo: 60, scoop: 120, slot: 90 };
export const CONTINUE_COST = 150;
export const DAILY_REWARDS = [15, 20, 30, 40, 55, 70, 100];
export const AD_COINS = 50;
export const AD_COINS_PER_DAY = 5;
export const MAX_HOLD = 7;
// Hints: a few free ones to start, one more with every daily gift (three on day 7), two in every
// pond chest; more for a rewarded ad or coins.
export const HINT_COST = 80;
export const HINT_PACK = { n: 3, cost: 200 };

const DEFAULT = () => ({
  level: 1,
  coins: 100,
  boosters: { undo: 2, scoop: 2, slot: 2 },
  hints: 3,
  themes: ['spring'],
  theme: 'spring',
  skins: ['classic'],
  skin: 'classic',
  stars: {}, // best stars per level, e.g. { 12: 3 }
  pondsClaimed: [], // ponds whose completion chest was opened
  settings: { sfx: true, music: true, ambience: true, haptics: true, colorblind: false },
  noAds: false,
  starterBought: false,
  starterOffered: false,
  daily: { last: null, streak: 0 },
  adCoins: { date: '', n: 0 },
  stats: { wins: 0, fails: 0, sessions: 0, firstSeen: Date.now() },
  seenTips: {},
  sanctuary: defaultSanctuary(),
  dailyPond: defaultDaily(),
});

function load() {
  try {
    const raw = storage().getItem(KEY);
    if (!raw) return DEFAULT();
    const d = DEFAULT();
    const s = JSON.parse(raw);
    // Saves from before 1.1.3 have no stars: count every level already cleared as 1 star,
    // so the new map doesn't look empty (replaying can still earn the other two).
    if (!s.stars) {
      s.stars = {};
      for (let n = 1; n < (s.level || 1); n++) s.stars[n] = 1;
    }
    return {
      ...d, ...s,
      boosters: { ...d.boosters, ...s.boosters }, settings: { ...d.settings, ...s.settings }, daily: { ...d.daily, ...s.daily }, stats: { ...d.stats, ...s.stats },
      sanctuary: ensureSanctuary(s.sanctuary || {}),
      dailyPond: ensureDaily(s.dailyPond || {}),
    };
  } catch {
    return DEFAULT();
  }
}

export const save = load();

/**
 * Keeps progress in another localStorage-like store from now on (CrazyGames' Data module).
 * Progress this browser already had is copied over once. Returns false, and keeps using
 * localStorage, if the store is not available (e.g. the Data module is not enabled).
 */
export function useStorage(s) {
  try {
    if (s.getItem(KEY) == null) {
      let local = null;
      try {
        local = localStorage.getItem(KEY);
      } catch {}
      if (local) s.setItem(KEY, local);
    }
    store = s;
  } catch (e) {
    console.warn('Progress stays in this browser', e);
    return false;
  }
  const fresh = load();
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, fresh);
  return true;
}

export function persist() {
  try {
    storage().setItem(KEY, JSON.stringify(save));
  } catch {
    /* storage full or blocked: progress stays in memory for this session */
  }
}

export function resetSave() {
  const fresh = DEFAULT();
  for (const k of Object.keys(save)) delete save[k];
  Object.assign(save, fresh);
  persist();
}

export function addCoins(n) {
  save.coins = Math.max(0, save.coins + n);
  persist();
}

export function spendCoins(n) {
  if (save.coins < n) return false;
  save.coins -= n;
  persist();
  return true;
}

/** Every ad-free player gets Kin, the golden thank-you koi, however they went ad-free. */
export function grantKoi(key) {
  if (!save.grantedKoi?.includes(key)) (save.grantedKoi ||= []).push(key);
}

export function grant(g) {
  if (g.noAds) {
    save.noAds = true;
    grantKoi('kin');
  }
  if (g.koi) grantKoi(g.koi);
  if (g.coins) save.coins += g.coins;
  if (g.hints) save.hints = (save.hints || 0) + g.hints;
  if (g.boosters) for (const k of Object.keys(save.boosters)) save.boosters[k] += g.boosters;
  if (g.theme && !save.themes.includes(g.theme)) save.themes.push(g.theme);
  if (g.skin && !save.skins.includes(g.skin)) save.skins.push(g.skin);
  persist();
}

/** Records a win; returns how many stars are new (above the level's previous best). */
export function recordStars(n, stars) {
  const prev = save.stars[n] || 0;
  if (stars > prev) save.stars[n] = stars;
  persist();
  return Math.max(0, stars - prev);
}

export function totalStars() {
  return Object.values(save.stars).reduce((a, b) => a + b, 0);
}

// ---------- daily gift ----------

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dailyState() {
  const today = dayKey();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = dayKey(y);
  const { last, streak } = save.daily;
  if (last === today) return { available: false, day: streak, reward: DAILY_REWARDS[(streak - 1 + 7) % 7] };
  const day = last === yesterday ? (streak % 7) + 1 : 1;
  return { available: true, day, reward: DAILY_REWARDS[day - 1] };
}

export function claimDaily(multiplier = 1) {
  const st = dailyState();
  if (!st.available) return 0;
  save.daily = { last: dayKey(), streak: st.day };
  const coins = st.reward * multiplier;
  save.coins += coins;
  if (st.day === 7) for (const k of Object.keys(save.boosters)) save.boosters[k] += 1;
  save.hints = (save.hints || 0) + (st.day === 7 ? 3 : 1);
  persist();
  return coins;
}

export function adCoinsLeft() {
  const today = dayKey();
  if (save.adCoins.date !== today) return AD_COINS_PER_DAY;
  return Math.max(0, AD_COINS_PER_DAY - save.adCoins.n);
}

export function useAdCoins() {
  const today = dayKey();
  if (save.adCoins.date !== today) save.adCoins = { date: today, n: 0 };
  save.adCoins.n++;
  save.coins += AD_COINS;
  persist();
}
