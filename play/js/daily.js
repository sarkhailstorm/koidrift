// Daily Pond: one puzzle per calendar day, the same for every player, plus a forgiving streak.
// Pure logic on a plain object (save.dailyPond) so it can be tested with any date.
//
// The streak forgives in two ways:
//  - Weekend grace: one missed Saturday or Sunday per weekend never breaks it.
//  - Streak freezes: earned every 7 days of streak (hold up to 2); each covers one missed day.
// Forgiven days keep the streak alive but don't add to it.

const DAY = 86400000;
const EPOCH = Date.UTC(2026, 11, 1); // Daily Pond #1 is 1 December 2026
export const DAILY_UNLOCK = 15; // the Daily Pond opens once level 15 is cleared
export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7;
export const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];

/** Daily Pond number for a local calendar date (#1 = 1 Dec 2026). */
export function dayIndex(d = new Date()) {
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - EPOCH) / DAY) + 1;
}
/** 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(day) {
  return new Date(EPOCH + (day - 1) * DAY).getUTCDay();
}
export function dayLabel(day) {
  return new Date(EPOCH + (day - 1) * DAY).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' });
}
/** Milliseconds until the next local midnight (when a new pond appears). */
export function msToTomorrow(now = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return t - now;
}

export function defaultDaily() {
  return { last: 0, streak: 0, best: 0, freezes: 0, graceWeekends: [], total: 0, results: {}, tries: { day: 0, n: 0 } };
}
export function ensureDaily(st) {
  const d = defaultDaily();
  for (const k of Object.keys(d)) if (st[k] === undefined) st[k] = d[k];
  return st;
}

/** The weekend a day belongs to (the Saturday's number), or null on weekdays. */
function weekendOf(day) {
  const wd = weekdayOf(day);
  return wd === 6 ? day : wd === 0 ? day - 1 : null;
}

/**
 * What clearing `today` would do to the streak, without changing anything.
 * { alive, broken, covered: [{day, by: 'grace'|'freeze'}], freezesUsed }
 */
export function streakCheck(st, today) {
  if (!st.streak || !st.last) return { alive: false, broken: false, covered: [], freezesUsed: 0 };
  if (st.last >= today - 1) return { alive: true, broken: false, covered: [], freezesUsed: 0 };
  const used = new Set(st.graceWeekends);
  let freezes = st.freezes;
  const covered = [];
  for (let d = st.last + 1; d < today; d++) {
    const w = weekendOf(d);
    if (w != null && !used.has(w)) {
      used.add(w);
      covered.push({ day: d, by: 'grace', weekend: w });
    } else if (freezes > 0) {
      freezes--;
      covered.push({ day: d, by: 'freeze' });
    } else {
      return { alive: false, broken: true, covered: [], freezesUsed: 0 };
    }
  }
  return { alive: true, broken: false, covered, freezesUsed: st.freezes - freezes };
}

/** The streak as it stands today, for display. */
export function streakStatus(st, today) {
  const done = st.last === today;
  const chk = streakCheck(st, today);
  return {
    done,
    streak: done || chk.alive ? st.streak : 0,
    lost: chk.broken ? st.streak : 0,
    covered: done ? [] : chk.covered,
    freezes: st.freezes - (done ? 0 : chk.freezesUsed),
    best: st.best,
  };
}

/** Records today's clear. Returns what changed (for the celebration). */
export function recordClear(st, today) {
  if (st.last === today) return { already: true, streak: st.streak, covered: [], earnedFreeze: false, milestone: false, lost: 0 };
  const chk = streakCheck(st, today);
  let lost = 0;
  if (chk.alive) {
    st.freezes -= chk.freezesUsed;
    for (const c of chk.covered) if (c.by === 'grace') st.graceWeekends.push(c.weekend);
    st.streak += 1;
  } else {
    lost = chk.broken ? st.streak : 0;
    st.streak = 1;
  }
  st.graceWeekends = st.graceWeekends.slice(-6);
  st.last = today;
  st.total++;
  st.best = Math.max(st.best, st.streak);
  let earnedFreeze = false;
  if (st.streak % FREEZE_EVERY === 0 && st.freezes < MAX_FREEZES) {
    st.freezes++;
    earnedFreeze = true;
  }
  return { already: false, streak: st.streak, covered: chk.covered, earnedFreeze, milestone: MILESTONES.includes(st.streak), lost };
}

/** Coins for clearing the Daily Pond: more as the streak grows (up to day 10), plus milestone gifts. */
export function dailyCoins(streak) {
  const base = 30 + 3 * Math.min(10, streak);
  const m = MILESTONES.indexOf(streak);
  return { base, milestone: m >= 0 ? 70 * (m + 1) : 0 };
}

/** Attempts at today's pond (the share card says "try 2" after a retry). */
export function addTry(st, today) {
  if (st.tries.day !== today) st.tries = { day: today, n: 0 };
  st.tries.n++;
  return st.tries.n;
}

export function saveResult(st, today, result) {
  if (!st.results[today]) st.results[today] = result;
  const days = Object.keys(st.results).map(Number).sort((a, b) => a - b);
  while (days.length > 30) delete st.results[days.shift()];
}

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The spoiler-free result card. `site` is left out on web portals, which don't allow links elsewhere. `bowls` has one letter per filled bowl, in order:
 * 'g' = all three koi swam straight in, 'y' = at least one waited on a lily pad first.
 */
export function shareText(r, site = 'koirush.fernpal.com') {
  const lines = [`Koi Rush 🎏 Daily Pond #${r.day}`];
  const tries = r.tries > 1 ? ` · try ${r.tries}` : '';
  lines.push(`${'⭐'.repeat(r.stars)} ${fmt(r.timeLeft)} left${tries}${r.streak > 1 ? ` · 🔥${r.streak}` : ''}`);
  const cells = [...r.bowls].map((c) => (c === 'g' ? '🟩' : '🟨'));
  for (let i = 0; i < cells.length; i += 6) lines.push(cells.slice(i, i + 6).join(''));
  const extra = [];
  if (r.penalties) extra.push(`❌${r.penalties}`);
  if (r.boosters) extra.push(`🪄${r.boosters}`);
  if (extra.length) lines.push(extra.join(' '));
  if (site) lines.push(site);
  return lines.join('\n');
}
