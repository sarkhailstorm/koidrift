// Player progress + economy rules. Stored locally (no server costs).

const KEY = 'koidrift.save.v1';

export const BOOSTER_COST = { undo: 60, scoop: 120, slot: 90 };
export const CONTINUE_COST = 150;
export const DAILY_REWARDS = [20, 30, 40, 60, 80, 100, 150];
export const AD_COINS = 50;
export const AD_COINS_PER_DAY = 5;
export const MAX_HOLD = 7;

const DEFAULT = () => ({
  level: 1,
  coins: 100,
  boosters: { undo: 2, scoop: 2, slot: 2 },
  themes: ['spring'],
  theme: 'spring',
  settings: { sfx: true, music: true, haptics: true, colorblind: false },
  noAds: false,
  starterBought: false,
  starterOffered: false,
  daily: { last: null, streak: 0 },
  adCoins: { date: '', n: 0 },
  stats: { wins: 0, fails: 0, sessions: 0, firstSeen: Date.now() },
  seenTips: {},
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT();
    const d = DEFAULT();
    const s = JSON.parse(raw);
    return { ...d, ...s, boosters: { ...d.boosters, ...s.boosters }, settings: { ...d.settings, ...s.settings }, daily: { ...d.daily, ...s.daily }, stats: { ...d.stats, ...s.stats } };
  } catch {
    return DEFAULT();
  }
}

export const save = load();

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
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

export function grant(g) {
  if (g.noAds) save.noAds = true;
  if (g.coins) save.coins += g.coins;
  if (g.boosters) for (const k of Object.keys(save.boosters)) save.boosters[k] += g.boosters;
  persist();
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
