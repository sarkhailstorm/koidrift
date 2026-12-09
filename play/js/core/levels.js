// Procedural, deterministic, guaranteed-solvable level generation with bot-based difficulty
// calibration. See docs/GAME_DESIGN.md §3 for the approach.

import { Rng, hashInt } from './rng.js';
import { Game, DR, DC, BOWL_SIZE, EMPTY } from './game.js';

export const COLOR_COUNT = 8;
export const INTRO = { 8: 'stones', 11: 'spinner', 14: 'ice', 22: 'mystery' };

const TUTORIALS = {
  1: { rows: 4, cols: 4, fish: 3, colors: 1, activeCount: 1, deviation: 0, slack: 0 },
  2: { rows: 5, cols: 4, fish: 6, colors: 2, activeCount: 2, deviation: 0, slack: 0 },
  3: { rows: 5, cols: 5, fish: 9, colors: 3, activeCount: 2, deviation: 0.6, slack: 1 },
};

export function levelTier(n) {
  if (n < 10 || INTRO[n]) return 'normal';
  if (n % 10 === 0 && n >= 20) return 'superhard';
  if (n % 5 === 0) return 'hard';
  return 'normal';
}

export function levelParams(n) {
  const base = { holdSize: 5, stones: 0, ice: 0, mystery: 0, spinners: 0, maxIce: 0, intro: INTRO[n] || null };
  if (TUTORIALS[n]) return { ...base, ...TUTORIALS[n], tier: 'normal', band: null, t: 0 };

  const tier = levelTier(n);
  const hard = tier === 'hard';
  const sup = tier === 'superhard';
  const t = Math.min(1, (n - 4) / 56); // ramps to 1 by level 60, then plateaus
  const wave = hashInt(n * 9176 + 3) % 3; // small per-level variety

  // Hard levels get a wider pond than their neighbours: more koi buried behind others.
  const cols = Math.min(7, 5 + Math.floor((n - 4) / 12) + (hard || sup ? 1 : 0));
  const rows = Math.min(9, cols + 1 + (n >= 40 ? 1 : 0));
  const stones = n >= 8 ? Math.min(6, 1 + Math.floor(t * 3) + (wave === 0 ? 1 : 0)) : 0;
  const density = 0.52 + 0.24 * t + (hard ? 0.04 : sup ? 0.07 : 0);
  const fish = Math.max(9, Math.min(45, 3 * Math.round(((rows * cols - stones) * density) / 3)));
  const colors = Math.min(sup ? 8 : 7, 3 + Math.floor((n - 4) / 8) + (hard || sup ? 1 : 0));
  const deviation = Math.min(0.6, 0.12 + 0.26 * t + (hard ? 0.08 : sup ? 0.14 : 0));
  // Lily pads are the planning resource: 5 while learning, then 4, and only 3 on hard levels.
  const holdSize = n < 10 ? 5 : hard || sup ? 3 : 4;
  const slack = Math.min(holdSize, hard || sup ? 3 : n < 12 ? 2 : 3);
  const block = Math.min(0.95, 0.35 + 0.55 * t + (hard ? 0.1 : sup ? 0.2 : 0));
  const ice = n >= 14 ? (n === 14 ? 2 : 1 + Math.floor(t * 3) + (wave === 1 ? 1 : 0)) : 0;
  const maxIce = 3 + Math.floor(t * 4);
  const mystery = n >= 22 ? (n === 22 ? 3 : 2 + Math.floor(t * 5) + wave) : 0;
  // Spinner koi turn a quarter clockwise every time another koi leaves: you have to time them.
  const spinners = n >= 11 ? (n === 11 ? 2 : Math.min(6, 1 + Math.floor(t * 3) + (hard ? 1 : sup ? 2 : 0) + (wave === 2 ? 1 : 0))) : 0;

  // Target win rates for the careful bot (carefulPlay), which plans like an attentive player but
  // has no clock. Real players also race the timer, so they win less often than this.
  let band;
  if (base.intro) band = [0.7, 1];
  else if (n < 10) band = [0.8, 1];
  else if (sup) band = [0.08, 0.35];
  else if (hard) band = [0.2, 0.55];
  else if (n < 20) band = [0.55, 0.9];
  else band = [0.45, 0.85];

  return {
    ...base, tier, t, rows, cols, stones, fish, colors, activeCount: 2, holdSize,
    deviation, slack, block, ice, maxIce, mystery, spinners, band,
  };
}

// ---------- layout ----------

function pathClear(occ, rows, cols, cell, dir) {
  let r = Math.floor(cell / cols);
  let c = cell % cols;
  for (;;) {
    r += DR[dir];
    c += DC[dir];
    if (r < 0 || c < 0 || r >= rows || c >= cols) return true;
    if (occ[r * cols + c] !== -1) return false;
  }
}

function pathLen(rows, cols, cell, dir) {
  const r = Math.floor(cell / cols);
  const c = cell % cols;
  return [r, cols - 1 - c, rows - 1 - r, c][dir];
}

/**
 * Reverse construction: each new koi needs a clear path past every koi placed before it.
 * Reversing the placement order gives a valid escape order, so the layout is always clearable.
 */
function buildLayout(p, rng) {
  const { rows, cols } = p;
  const N = rows * cols;
  const occ = new Array(N).fill(-1);
  const stones = [];
  const order = rng.shuffle([...Array(N).keys()]);
  for (const cell of order) {
    if (stones.length >= p.stones) break;
    const r = Math.floor(cell / cols);
    const c = cell % cols;
    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) continue;
    // keep stones apart so they don't form walls
    let near = false;
    for (const s of stones) {
      const sr = Math.floor(s / cols);
      const sc = s % cols;
      if (Math.abs(sr - r) <= 1 && Math.abs(sc - c) <= 1) near = true;
    }
    if (near) continue;
    stones.push(cell);
    occ[cell] = -2;
  }

  const empties = [...Array(N).keys()].filter((c) => occ[c] === -1);
  const placed = [];
  const onPath = new Uint8Array(N); // cells that would block an already placed koi
  while (placed.length < p.fish && empties.length) {
    let ei = Math.floor(rng.float() * empties.length);
    if (p.block > 0 && rng.float() < p.block) {
      const blocking = [];
      for (let i = 0; i < empties.length; i++) if (onPath[empties[i]]) blocking.push(i);
      if (blocking.length) ei = rng.pick(blocking);
    }
    const cell = empties[ei];
    const dirs = [0, 1, 2, 3].filter((d) => pathClear(occ, rows, cols, cell, d));
    if (!dirs.length) {
      // only more koi get added from here on, so this cell can never open up again
      empties.splice(ei, 1);
      continue;
    }
    let dir;
    if (rng.float() < 0.55) {
      // prefer the longest swim: long paths make koi depend on each other
      dir = dirs.reduce((a, b) => (pathLen(rows, cols, cell, b) > pathLen(rows, cols, cell, a) ? b : a));
    } else dir = rng.pick(dirs);
    occ[cell] = placed.length;
    placed.push({ cell, dir });
    empties.splice(ei, 1);
    let r = Math.floor(cell / cols);
    let c = cell % cols;
    for (;;) {
      r += DR[dir];
      c += DC[dir];
      if (r < 0 || c < 0 || r >= rows || c >= cols) break;
      onPath[r * cols + c] = 1;
    }
  }
  if (placed.length < p.fish) return null;
  return { stones, escapeOrder: placed.reverse() };
}

// ---------- colors ----------

function arrangeQueue(colors, rng, window) {
  let best = null;
  let bestScore = Infinity;
  for (let tries = 0; tries < 24; tries++) {
    const q = rng.shuffle(colors.slice());
    let score = 0;
    for (let i = 1; i < q.length; i++) {
      for (let j = Math.max(0, i - window + 1); j < i; j++) if (q[j] === q[i]) score++;
    }
    if (score < bestScore) {
      best = q;
      bestScore = score;
      if (score === 0) break;
    }
  }
  return best;
}

/**
 * Assign colors while replaying the real game rules along the escape order.
 * A "deviation" koi belongs to a future bowl and must wait in holding; the number of koi
 * planned to wait at once is capped at `slack`, so the escape order always wins.
 */
function assignColors(p, escapeOrder, rng) {
  const n = escapeOrder.length;
  const m = n / BOWL_SIZE;
  const K = p.activeCount;
  const palette = rng.shuffle([...Array(COLOR_COUNT).keys()]).slice(0, Math.min(p.colors, m));
  const perColor = palette.map(() => 1);
  for (let i = palette.length; i < m; i++) perColor[rng.int(0, palette.length - 1)]++;
  const flat = [];
  palette.forEach((c, i) => {
    for (let j = 0; j < perColor[i]; j++) flat.push(c);
  });
  const queue = arrangeQueue(flat, rng, K);

  const count = new Array(m).fill(0);
  const slots = new Array(K).fill(-1);
  let next = 0;
  for (let k = 0; k < K; k++) if (next < m) slots[k] = next++;
  const hold = new Map(); // color -> waiting count
  let holdTotal = 0;
  const futureBowls = new Map(); // color -> bowls not yet activated
  for (let i = next; i < m; i++) futureBowls.set(queue[i], (futureBowls.get(queue[i]) || 0) + 1);

  const activate = (k) => {
    for (;;) {
      if (next >= m) {
        slots[k] = -1;
        return;
      }
      const a = next++;
      const c = queue[a];
      futureBowls.set(c, futureBowls.get(c) - 1);
      slots[k] = a;
      const pull = Math.min(BOWL_SIZE, hold.get(c) || 0);
      count[a] = pull;
      hold.set(c, (hold.get(c) || 0) - pull);
      holdTotal -= pull;
      if (count[a] < BOWL_SIZE) return;
    }
  };

  const colorOf = new Array(n);
  for (let i = 0; i < n; i++) {
    const activeColors = new Set(slots.filter((j) => j >= 0).map((j) => queue[j]));
    let color = -1;
    if (p.deviation > 0 && holdTotal < p.slack && i > 0 && rng.float() < p.deviation) {
      const cands = [];
      for (let q = next; q < Math.min(m, next + 3); q++) {
        const c = queue[q];
        if (activeColors.has(c) || cands.includes(c)) continue;
        const cap = (futureBowls.get(c) || 0) * BOWL_SIZE - (hold.get(c) || 0);
        if (cap > 0) cands.push(c);
      }
      if (cands.length) color = rng.pick(cands);
    }
    if (color >= 0) {
      hold.set(color, (hold.get(color) || 0) + 1);
      holdTotal++;
      colorOf[i] = color;
      continue;
    }
    const live = [];
    for (let k = 0; k < K; k++) if (slots[k] >= 0) live.push(k);
    color = queue[slots[rng.pick(live)]];
    // the real game fills the first slot with this color
    let k = 0;
    while (!(slots[k] >= 0 && queue[slots[k]] === color && count[slots[k]] < BOWL_SIZE)) k++;
    count[slots[k]]++;
    colorOf[i] = color;
    if (count[slots[k]] === BOWL_SIZE) activate(k);
  }
  return { queue, colorOf };
}

// ---------- assembly ----------

function buildCandidate(n, p, rng) {
  const layout = buildLayout(p, rng);
  if (!layout) return null;
  const { stones, escapeOrder } = layout;
  const { queue, colorOf } = assignColors(p, escapeOrder, rng);

  const fish = escapeOrder.map((f, i) => ({ id: i, cell: f.cell, dir: f.dir, color: colorOf[i], ice: 0, mystery: false, spin: false }));

  // Ice: koi at escape position i has i koi removed before it, so a counter <= i always thaws in time.
  if (p.ice > 0) {
    const cands = rng.shuffle(fish.filter((f) => f.id >= 3).map((f) => f.id));
    for (const id of cands.slice(0, p.ice)) fish[id].ice = rng.int(2, Math.max(2, Math.min(id, p.maxIce)));
  }

  // Spinners: the koi at escape position i has turned i times when its turn comes, so start it
  // i quarter turns back from its escape direction. Prefer koi that need at least one turn.
  if (p.spinners > 0) {
    const pool = fish.filter((f) => f.id >= 1 && !f.ice);
    const turning = rng.shuffle(pool.filter((f) => f.id % 4 !== 0));
    const rest = rng.shuffle(pool.filter((f) => f.id % 4 === 0));
    for (const f of [...turning, ...rest].slice(0, p.spinners)) {
      f.spin = true;
      f.dir = (f.dir - (f.id % 4) + 4) % 4;
    }
  }

  const level = {
    n,
    tier: p.tier,
    intro: p.intro,
    rows: p.rows,
    cols: p.cols,
    stones,
    fish,
    bowls: queue,
    activeCount: p.activeCount,
    holdSize: p.holdSize,
    solution: escapeOrder.map((_, i) => i),
  };

  // Mystery koi: hide colors of koi that start blocked.
  if (p.mystery > 0) {
    const g = new Game(level, { recordHistory: false });
    const blocked = rng.shuffle(g.fish.filter((f) => g.blocker(f) && !f.spin).map((f) => f.id));
    for (const id of blocked.slice(0, p.mystery)) fish[id].mystery = true;
  }

  // Shuffle ids so the escape order is not visible in the data.
  const perm = rng.shuffle(fish.map((f) => f.id));
  const remap = new Array(fish.length);
  perm.forEach((oldId, newId) => (remap[oldId] = newId));
  level.fish = fish.map((f) => ({ ...f, id: remap[f.id] })).sort((a, b) => a.id - b.id);
  level.solution = level.solution.map((oldId) => remap[oldId]);

  if (!verifySolution(level)) return null;
  return level;
}

/** Replays the stored solution with the real rules engine. */
export function verifySolution(level) {
  const g = new Game(level, { recordHistory: false });
  for (const id of level.solution) {
    const r = g.tap(id);
    if (!r.ok) return false;
  }
  return g.status === 'won';
}

// ---------- difficulty bot ----------

function queueDistance(g, color) {
  for (let i = g.nextBowl; i < g.bowls.length; i++) if (g.bowls[i].color === color) return i - g.nextBowl;
  return 99;
}

/** How much removing koi `f` helps: free koi it opens up, matching ones counting triple. */
function unblockScore(g, f) {
  const saved = g.cells[f.cell];
  g.cells[f.cell] = EMPTY;
  let s = 0;
  for (const o of g.fish) {
    if (o === f || o.loc !== 'pond' || o.ice > 0) continue;
    if (!g.blocker(o)) s += g.bowlSlotFor(o.color) >= 0 ? 3 : 1;
  }
  g.cells[f.cell] = saved;
  return s;
}

/**
 * Plays like an attentive player: always takes a matching koi, and when none matches it parks
 * the koi needed soonest, preferring one that opens up the pond. Used to calibrate difficulty.
 */
/** Would taking koi `f` leave koi in the pond with none able to move (spinners turned, ice ticked)? */
function wouldJam(g, f) {
  const saved = g.cells[f.cell];
  g.cells[f.cell] = EMPTY;
  let left = 0;
  let canMove = false;
  for (const o of g.fish) {
    if (o === f || o.loc !== 'pond') continue;
    left++;
    if (o.ice > 1) continue;
    const d = o.dir;
    if (o.spin) o.dir = (d + 1) % 4;
    canMove = !g.blocker(o);
    o.dir = d;
    if (canMove) break;
  }
  g.cells[f.cell] = saved;
  return left > 0 && !canMove;
}

export function carefulPlay(level, rng, slip = 0) {
  const g = new Game(level, { recordHistory: false });
  const spinners = level.fish.some((f) => f.spin);
  let guard = 0;
  while (g.status === 'playing' && guard++ < 400) {
    let free = g.freeFish();
    if (!free.length) break;
    // An attentive player sees a move that jams the pond on the spot and avoids it if possible.
    if (spinners) {
      const safe = free.filter((f) => !wouldJam(g, f));
      if (safe.length) free = safe;
    }
    const match = free.filter((f) => g.bowlSlotFor(f.color) >= 0);
    let pick;
    if (slip > 0 && rng.float() < slip) pick = rng.pick(free); // an occasional hasty tap
    else if (match.length) pick = rng.pick(match);
    else {
      let best = -Infinity;
      const bests = [];
      for (const f of free) {
        const sc = -queueDistance(g, f.color) * 10 + unblockScore(g, f);
        if (sc > best) {
          best = sc;
          bests.length = 0;
        }
        if (sc === best) bests.push(f);
      }
      pick = rng.pick(bests);
    }
    g.tap(pick.id);
  }
  return g.status === 'won';
}

/** Plays like a sensible casual player: takes matching koi, otherwise the koi needed soonest. */
export function botPlay(level, rng, skill = 0.75) {
  const g = new Game(level, { recordHistory: false });
  let guard = 0;
  while (g.status === 'playing' && guard++ < 400) {
    const free = g.freeFish();
    if (!free.length) break;
    const match = free.filter((f) => g.bowlSlotFor(f.color) >= 0);
    let pick;
    if (match.length) pick = rng.pick(match);
    else if (rng.float() < skill) {
      let best = Infinity;
      const bests = [];
      for (const f of free) {
        const d = queueDistance(g, f.color);
        if (d < best) {
          best = d;
          bests.length = 0;
        }
        if (d === best) bests.push(f);
      }
      pick = rng.pick(bests);
    } else pick = rng.pick(free);
    g.tap(pick.id);
  }
  return g.status === 'won';
}

/** Share of `runs` games won. `who` is 'careful' (calibration) or 'casual'. */
export function estimateWinRate(level, runs, seed, who = 'careful', slip = 0) {
  const rng = new Rng(seed);
  let wins = 0;
  for (let i = 0; i < runs; i++) {
    if (who === 'casual' ? botPlay(level, rng) : carefulPlay(level, rng, slip)) wins++;
  }
  return wins / runs;
}

// ---------- public ----------

const cache = new Map();

/** Nudge difficulty knobs: adj > 0 makes the level harder, adj < 0 easier. */
function tweak(p0, adj) {
  if (!adj) return p0;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // Harder: more planned waiting (slack) and, at the top end, one waiting spot fewer.
  const holdSize = Math.max(3, p0.holdSize + (adj <= -3 ? 1 : adj >= 4 ? -1 : 0));
  return {
    ...p0,
    block: clamp(p0.block + 0.15 * adj, 0, 0.95),
    deviation: clamp(p0.deviation + 0.06 * adj, 0, 0.6),
    colors: clamp(p0.colors + (adj >= 2 ? 1 : adj <= -2 ? -1 : 0), 2, COLOR_COUNT),
    holdSize,
    slack: clamp(p0.slack + (adj <= -3 ? 1 : adj >= 2 ? 1 : 0), 0, holdSize),
  };
}

export function generateLevel(n) {
  if (cache.has(n)) return cache.get(n);
  const p0 = levelParams(n);
  let best = null;
  let bestDist = Infinity;
  for (let shrink = 0; shrink < 6; shrink++) {
    // A smaller pond only helps when nothing was built yet or the best level is still too hard.
    if (best && (bestDist <= 0.05 || best.botWinRate >= p0.band[0])) break;
    let adj = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      // Shrinking never takes a real level below 12 koi.
      const p = { ...tweak(p0, adj), fish: Math.max(Math.min(p0.fish, 12), p0.fish - shrink * 3) };
      const rng = new Rng(hashInt(n * 1000003 + attempt * 7919 + shrink * 31337 + 17));
      const lvl = buildCandidate(n, p, rng);
      if (!lvl) continue;
      if (!p.band) {
        best = lvl;
        bestDist = 0;
        break;
      }
      lvl.botWinRate = estimateWinRate(lvl, 40, hashInt(n * 31 + attempt));
      const [lo, hi] = p.band;
      // A level the careful bot never wins is a poor pick even when it is "close" to the band.
      const d = (lvl.botWinRate < lo ? lo - lvl.botWinRate : lvl.botWinRate > hi ? lvl.botWinRate - hi : 0) + (lvl.botWinRate === 0 ? 0.6 : 0);
      if (d < bestDist) {
        best = lvl;
        bestDist = d;
      }
      if (d === 0) break;
      adj = Math.max(-4, Math.min(4, adj + (lvl.botWinRate < lo ? -1 : 1)));
    }
  }
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(n, best);
  return best;
}

// exposed for tools/tune.mjs
export const __buildCandidate = buildCandidate;
export function __freeAtStart(level) {
  const g = new Game(level, { recordHistory: false });
  return g.freeFish().length;
}

// ---------- timer ----------

export const TIMER_FROM = 5;

/**
 * Seconds to clear the level, or 0 for untimed levels (the tutorial and the booster intro).
 * Starts at 2.8 s per koi and tightens to 1.75 s per koi by level 60. Hard levels get a little less
 * time per koi; ice, mystery and spinner koi and feature intro levels get a little more.
 * Quick move combos (main.js) earn time back, so 3 stars take both speed and accuracy.
 */
export function timeLimit(level) {
  const n = level.n;
  if (n < TIMER_FROM) return 0;
  const t = Math.min(1, (n - TIMER_FROM) / 55);
  let perKoi = 2.8 - 1.05 * t;
  if (level.tier === 'hard') perKoi *= 0.85;
  else if (level.tier === 'superhard') perKoi *= 0.8;
  if (level.intro) perKoi *= 1.15;
  const extras = level.fish.filter((f) => f.ice > 0 || f.mystery || f.spin).length;
  const s = 6 + level.fish.length * perKoi + extras * 1.5;
  return Math.ceil(s / 5) * 5;
}

/** Stars for a win: 3 with at least half the time left, 2 with a quarter, otherwise 1. */
export function starsFor(secondsLeft, limit) {
  if (!limit) return 0;
  const f = secondsLeft / limit;
  return f >= 0.5 ? 3 : f >= 0.25 ? 2 : 1;
}

export function coinsForLevel(n) {
  const tier = levelTier(n);
  return tier === 'superhard' ? 60 : tier === 'hard' ? 40 : 20;
}
