// Procedural, deterministic, guaranteed-solvable level generation with bot-based difficulty
// calibration. See docs/GAME_DESIGN.md §3 for the approach.

import { Rng, hashInt } from './rng.js';
import { Game, DR, DC, BOWL_SIZE, EMPTY } from './game.js';
import { LEVEL_DATA } from './leveldata.js';

export const COLOR_COUNT = 8;
// Players see the two bowls waiting after the active ones (the NEXT shelf). Planned waits only
// ever wait for those, so a level never needs knowledge a player doesn't have, and the bots that
// stand in for players see no further either.
export const SEEN = 2;
// Each feature gets a gentle level of its own the first time it appears (with a tip).
export const INTRO = { 8: 'stones', 11: 'spinner', 14: 'ice', 22: 'mystery', 27: 'turtle', 33: 'lotus', 47: 'royal' };
const UNLOCK = { stones: 8, spinner: 11, ice: 14, mystery: 22, turtle: 27, lotus: 33, royal: 47 };

/**
 * Every hard and super hard level has a twist: one feature (or a pair) pushed much further than
 * usual, so the hard levels feel different from each other instead of just bigger. New twists keep
 * arriving all the way to level 105, each on the first hard level after it unlocks.
 */
export const TWISTS = {
  maze: { name: 'Rock Maze', from: 10, desc: 'Stones everywhere and koi packed tight. Find the one way out.' },
  whirl: { name: 'Whirlpool', from: 15, desc: 'Spinner koi all over the pond. Free each one while it faces open water.' },
  freeze: { name: 'Deep Freeze', from: 20, desc: 'Thick ice on many koi. Plan which ones melt first.' },
  fog: { name: 'Fog', from: 25, desc: 'Most koi hide their color until their way is clear.' },
  turtle: { name: 'Turtle Crossing', from: 30, desc: 'Turtles patrol the pond. Time every move.' },
  lotus: { name: 'Lotus Lock', from: 35, desc: 'Lotus buds open only when a bowl of their color is filled.' },
  gates: { name: 'Stone Gates', from: 45, desc: 'A wall of stones splits the pond. Koi behind it must wait for the gate to clear.' },
  court: { name: 'Royal Court', from: 55, desc: 'Royal koi everywhere. They only swim into their own bowl, so plan the bowl order.' },
  roots: { name: 'Deep Roots', from: 65, desc: 'Koi buried in long lines. Dig out the right line first.' },
  frostfog: { name: 'Frozen Fog', from: 75, desc: 'Ice and fog together. Melt, reveal, then decide.' },
  clockwork: { name: 'Clockwork Maze', from: 85, desc: 'Spinners turning among the rocks. Count every move.' },
  narrow: { name: 'Narrow Stream', from: 90, superOnly: true, desc: 'Only two waiting spots. Every parked koi counts.' },
  garden: { name: 'Royal Garden', from: 105, desc: 'Royal koi under lotus buds. Open the right bloom first.' },
};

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

/** The twist of a hard or super hard level (null for normal levels). */
export function levelTwist(n) {
  const tier = levelTier(n);
  if (tier === 'normal') return null;
  const keys = Object.keys(TWISTS).filter((k) => n >= TWISTS[k].from && (!TWISTS[k].superOnly || tier === 'superhard'));
  // a new twist shows up on the first hard level after it unlocks
  const fresh = keys.find((k) => TWISTS[k].from > n - 5);
  if (fresh) return fresh;
  // then they take turns: a fixed shuffle per stretch of 60 levels, so every twist comes round
  // before any repeats, but the order isn't the same every time
  const order = new Rng(hashInt(Math.floor(n / 60) * 977 + keys.length)).shuffle(keys.slice());
  return order[Math.floor(n / 5) % order.length];
}

const FEATURES = ['stones', 'spinner', 'ice', 'mystery', 'turtle', 'lotus', 'royal'];

/**
 * The pond's shape. Normal levels go through every shape in a shuffled round of seven, so two
 * neighbours never look alike; feature intros and the first levels keep scattered stones.
 */
function shapeFor(n, twist, cols) {
  if (twist === 'gates') return 'wall';
  if (twist) return 'scatter';
  // a small pond has no cells to spare for a shape
  if (n < 16 || INTRO[n] || cols < 6) return 'scatter';
  const order = new Rng(hashInt(Math.floor(n / SHAPES.length) * 4099 + 13)).shuffle(SHAPES.slice());
  return order[n % SHAPES.length];
}

const lerp = (a, b, k) => a + (b - a) * k;

export function levelParams(n) {
  const base = { holdSize: 5, stones: 0, ice: 0, mystery: 0, spinners: 0, maxIce: 0, turtles: 0, lotus: 0, royal: 0, turtlePeriod: 1000, intro: INTRO[n] || null, twist: null, shape: 'scatter' };
  if (TUTORIALS[n]) return { ...base, ...TUTORIALS[n], tier: 'normal', band: null, t: 0 };

  const tier = levelTier(n);
  const hard = tier === 'hard';
  const sup = tier === 'superhard';
  const tough = hard || sup;
  const twist = levelTwist(n);
  const intro = INTRO[n] || null;
  const t = Math.min(1, (n - 4) / 56); // the main ramp, complete by level 60
  const t2 = Math.max(0, Math.min(1, (n - 60) / 140)); // a second, slower ramp to level 200
  const late = Math.max(0, Math.min(1, (n - 20) / 180)); // how far through the game, for the targets
  // the level after a super hard one is a breather: still a puzzle, a little kinder
  const breather = !tough && n > 20 && n % 10 === 1;

  // Hard levels get a wider pond than their neighbours: more koi buried behind others.
  let cols = Math.min(7, 5 + Math.floor((n - 4) / 12) + (tough ? 1 : 0));
  let rows = Math.min(9, cols + 1 + (n >= 40 ? 1 : 0));
  // From level 44 normal ponds come in different sizes, so a run of levels never looks the same
  if (!tough && !intro && n >= 44) [cols, rows] = [[7, 9], [7, 8], [6, 8], [7, 9], [6, 9], [7, 8]][hashInt(n * 613 + 11) % 6];
  const shape = shapeFor(n, twist, cols);

  // Feature amounts before the level's own mix is applied.
  const amount = {
    stones: n >= UNLOCK.stones ? 1 + Math.floor(t * 3) : 0,
    spinner: n >= UNLOCK.spinner ? 1 + Math.floor(t * 3 + t2 * 2) : 0,
    ice: n >= UNLOCK.ice ? 1 + Math.floor(t * 3 + t2 * 2) : 0,
    mystery: n >= UNLOCK.mystery ? 2 + Math.floor(t * 4 + t2 * 4) : 0,
    turtle: n >= UNLOCK.turtle ? 1 : 0,
    lotus: n >= UNLOCK.lotus ? 1 + Math.floor(t * 2 + t2 * 2) : 0,
    royal: n >= UNLOCK.royal ? 1 + Math.floor(t * 2 + t2 * 3) : 0,
  };
  // From level 24 each normal level leans on one or two features and keeps the rest small, so
  // neighbouring levels play differently. Hard levels push their twist instead.
  const open = FEATURES.filter((f) => amount[f] > 0);
  const mult = Object.fromEntries(FEATURES.map((f) => [f, 1]));
  if (intro) {
    for (const f of open) mult[f] = f === intro ? 1 : 0.5;
  } else if (!tough && n >= 24 && open.length >= 3) {
    const h = hashInt(n * 4241 + 77);
    const main = open[h % open.length];
    let second = open[(h >> 4) % open.length];
    if (second === main) second = open[(open.indexOf(main) + 1) % open.length];
    for (const f of open) mult[f] = f === main ? 1.7 : f === second ? 1.1 : 0.45;
  } else if (tough) {
    for (const f of open) mult[f] = 0.85;
  }
  const amt = (f) => Math.round(amount[f] * mult[f]);

  let stones = shape === 'scatter' ? amt('stones') : 0;
  let spinners = amt('spinner');
  let ice = amt('ice');
  let mystery = amt('mystery');
  let lotus = amt('lotus');
  let royal = amt('royal');
  // A turtle lane is big (a whole row), so turtles come only when the mix leans on them.
  // (An empty lane also opens the pond up, so hard levels only get one as their twist.)
  let turtles = n >= UNLOCK.turtle && !tough && (intro === 'turtle' || mult.turtle >= 1.1) ? 1 : 0;
  let maxIce = 3 + Math.floor(t * 4);
  // Lily pads: 5 while learning, then 4, and 3 on hard levels. From level 50 some normal levels
  // are "tight": three pads, and every one of them counts.
  const tight = !tough && !intro && !breather && n >= 50 && hashInt(n * 389 + 7) % 5 === 0;
  let holdSize = n < 7 ? 5 : tough || tight ? 3 : 4;
  let density = 0.56 + 0.12 * t + 0.02 * t2 + (tough ? 0.03 : 0);
  let turtlePeriod = Math.round(1100 - 250 * t - 150 * t2 - (hard ? 100 : sup ? 180 : 0));
  // Thinking knobs. chain buries koi behind each other, minPath keeps koi from facing straight
  // out of the pond (so few start free), deviation sends koi to wait on a lily pad for a bowl on
  // the NEXT shelf, and slack is how many may wait at once in the planned solution.
  let chain = n < 7 ? 0 : Math.min(1, 0.5 + 0.5 * t + (tough ? 0.15 : 0));
  let minPath = n < 7 ? 0 : t < 0.5 ? 1 : 2;
  let deviation = Math.min(0.75, (n < 7 ? 0.15 : 0.32) + 0.25 * t + 0.1 * t2 + (hard ? 0.06 : sup ? 0.1 : 0));
  let slack = n < 7 ? 2 : n < 10 ? 3 : holdSize;

  if (n === UNLOCK.ice) ice = 2;
  if (n === UNLOCK.spinner) spinners = 2;
  if (n === UNLOCK.mystery) mystery = 3;
  if (n === UNLOCK.lotus) lotus = 2;
  if (n === UNLOCK.royal) royal = 2;
  if (n === UNLOCK.turtle) turtlePeriod = 1200;

  switch (twist) {
    case 'maze':
      stones += 3;
      density += 0.03;
      break;
    case 'whirl':
      spinners = Math.max(4, spinners * 2 + 1);
      break;
    case 'freeze':
      ice = Math.max(4, ice * 2 + 1);
      maxIce += 2;
      break;
    case 'fog':
      mystery = Math.max(8, mystery * 2 + 2);
      break;
    case 'turtle':
      turtles = 1;
      turtlePeriod = Math.round(turtlePeriod * (sup ? 0.72 : 0.82));
      spinners += 2;
      break;
    case 'lotus':
      lotus = Math.max(4, lotus * 2 + 1);
      break;
    case 'gates':
      chain = 1;
      break;
    case 'court':
      royal = Math.max(5, royal * 2 + 1);
      break;
    case 'roots':
      chain = 1;
      minPath = 2;
      density += 0.03;
      break;
    case 'frostfog':
      ice = Math.max(4, ice * 2);
      mystery = Math.max(6, mystery * 2);
      break;
    case 'clockwork':
      spinners = Math.max(5, spinners * 2);
      stones += 3;
      break;
    case 'narrow':
      holdSize = 2;
      slack = 2;
      break;
    case 'garden':
      royal = Math.max(4, royal * 2);
      lotus = Math.max(3, lotus * 2);
      break;
  }
  turtlePeriod = Math.max(520, turtlePeriod);
  stones = Math.min(8, stones);
  spinners = Math.min(9, spinners);
  slack = Math.min(slack, holdSize);

  // packed tighter than this, most layouts can't be built at all
  density = Math.min(density, turtles ? 0.74 : 0.78);
  const lane = turtles * cols; // turtle lanes are kept free of koi
  const fish = Math.max(9, Math.min(45, 3 * Math.round(((rows * cols - stones - lane) * density) / 3)));
  // with two bowls open and only three colors nearly every koi fits a bowl, so colors come in
  // quickly over the first levels (4 by level 7, 6 by 19), then slowly
  const colors = Math.min(sup || n >= 120 ? 8 : 7, Math.max(3 + Math.floor((n - 4) / 8), Math.min(6, 3 + Math.floor((n - 1) / 6))) + (tough ? 1 : 0));

  // Targets. "careful" is the share of games won by a player who never plans ahead (takes any koi
  // that fits a bowl, otherwise parks the koi needed soonest): it falls with every stretch of
  // levels, so playing on autopilot stops working. "smart" is the share won by a player who thinks
  // three moves ahead: normal levels stay winnable by thinking, hard ones take more, and super
  // hard ones beat even that player now and then.
  let band;
  let smart;
  if (intro) [band, smart] = [[0.55, 0.95], [1, 1]];
  else if (n < 7) [band, smart] = [[0.75, 1], [1, 1]];
  else if (n < 10) [band, smart] = [[0.5, 0.85], [1, 1]];
  // the first hard and super hard levels are a gentler step up from their neighbours
  else if (sup && n < 30) [band, smart] = [[0.03, 0.22], [0.55, 0.95]];
  else if (hard && n < 20) [band, smart] = [[0.2, 0.45], [0.85, 1]];
  else if (sup) [band, smart] = [[0, lerp(0.15, 0.06, late)], [lerp(0.4, 0.25, late), lerp(0.85, 0.65, late)]];
  else if (hard) [band, smart] = [[lerp(0.1, 0.03, late), lerp(0.35, 0.15, late)], [lerp(0.7, 0.5, late), lerp(1, 0.9, late)]];
  else if (n < 20) [band, smart] = [[0.35, 0.65], [0.95, 1]];
  else {
    const lift = breather ? 0.15 : tight ? -0.03 : 0;
    band = [lerp(0.25, 0.06, late) + lift, lerp(0.55, 0.28, late) + lift];
    smart = [lerp(0.95, 0.8, late), 1];
  }

  return {
    ...base, tier, twist, intro, t, t2, rows, cols, shape, stones, fish, density, colors, activeCount: 2, holdSize,
    deviation, slack, chain, minPath, block: 0.9, ice, maxIce, mystery, spinners, turtles, turtlePeriod, lotus, royal,
    band, smart, breather, tight,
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
 * Pond shapes: stones laid out in a figure, so ponds differ in more than size. A wall with a gate
 * or two (koi behind it must find the way round), an island in the middle, two short channels,
 * four pillars, a broken ring with a pocket inside, or a staircase across the pond.
 * 'scatter' leaves the stones to the scattered placement in buildLayout.
 */
export const SHAPES = ['scatter', 'wall', 'island', 'channel', 'pillars', 'ring', 'steps'];

function shapedStones(p, rng, rows, cols, lane) {
  const out = [];
  const add = (r, c) => {
    if (r < 0 || c < 0 || r >= rows || c >= cols) return;
    const cell = r * cols + c;
    if (!lane[cell] && !out.includes(cell)) out.push(cell);
  };
  const laneRow = (r) => lane[r * cols];
  const midR = Math.floor((rows - 1) / 2) + (rows % 2 === 0 && rng.float() < 0.5 ? 1 : 0);
  const midC = Math.floor((cols - 1) / 2);
  const flip = rng.float() < 0.5;
  switch (p.shape) {
    case 'wall': {
      // across the pond, two or three rows from an edge, leaving one or two gates
      let r = flip ? 2 + Math.floor(rng.float() * 2) : rows - 3 - Math.floor(rng.float() * 2);
      while (laneRow(r) && r > 1) r--;
      const gates = new Set([1 + Math.floor(rng.float() * (cols - 2))]);
      if (cols >= 7 && rng.float() < 0.6) gates.add(rng.pick([0, cols - 1]));
      for (let c = 0; c < cols; c++) if (!gates.has(c)) add(r, c);
      break;
    }
    case 'island': {
      // a block of stones in the middle: koi on either side cannot see past it
      const h = rows >= 8 ? 2 : 1;
      const w = cols >= 6 ? 2 : 1;
      const r0 = Math.max(1, midR - (h > 1 ? Math.floor(rng.float() * 2) : 0));
      const c0 = Math.max(1, midC - (w > 1 && cols % 2 === 0 ? 0 : Math.floor(rng.float() * 2)));
      for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) add(r, c);
      break;
    }
    case 'channel': {
      // two short walls down the pond: koi between them can only swim up or down
      const len = Math.min(4, rows - 4);
      const r0 = 1 + Math.floor(rng.float() * (rows - len - 1));
      const cA = Math.max(1, midC - 1 - (cols >= 7 ? 1 : 0));
      const cB = Math.min(cols - 2, midC + 1 + (cols >= 7 && cols % 2 === 0 ? 1 : 0));
      for (let r = r0; r < r0 + len; r++) {
        add(r, cA);
        add(r, cB);
      }
      break;
    }
    case 'pillars': {
      const a = 1 + (rows >= 8 ? 1 : 0);
      const b = 1 + (cols >= 7 ? 1 : 0);
      for (const [r, c] of [[a, b], [a, cols - 1 - b], [rows - 1 - a, b], [rows - 1 - a, cols - 1 - b]]) add(r, c);
      if (rows >= 9) add(midR, midC);
      break;
    }
    case 'ring': {
      // a ring round one cell with two gaps: the koi inside waits for a gate to clear
      const r = Math.max(1, Math.min(rows - 2, midR));
      const c = Math.max(1, Math.min(cols - 2, midC));
      const ring = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];
      const sides = [1, 3, 5, 7]; // the gaps sit on the sides, never the corners
      const gapA = rng.pick(sides);
      const gapB = sides[(sides.indexOf(gapA) + 2) % 4];
      ring.forEach(([dr, dc], i) => i !== gapA && i !== gapB && add(r + dr, c + dc));
      break;
    }
    case 'steps': {
      // a staircase across the pond, every other step left out
      const n = Math.min(rows, cols) - 2;
      for (let i = 0; i < n; i += 1) if (i % 2 === 0 || i === n - 1) add(1 + i, flip ? cols - 2 - i : 1 + i);
      break;
    }
  }
  return out;
}

/**
 * Reverse construction: each new koi needs a clear path past every koi placed before it.
 * Reversing the placement order gives a valid escape order, so the layout is always clearable.
 */
function buildLayout(p, rng) {
  const { rows, cols } = p;
  const N = rows * cols;
  const occ = new Array(N).fill(-1);
  // Turtle lanes: whole rows, away from the edges and at least two rows apart. Koi and stones stay
  // out of them, but koi paths may cross them (the player waits for the turtle to pass).
  const turtles = [];
  const lane = new Uint8Array(N);
  if (p.turtles > 0) {
    const cand = rng.shuffle([...Array(rows).keys()].filter((r) => r >= 2 && r <= rows - 3));
    for (const r of cand) {
      if (turtles.length >= p.turtles) break;
      if (turtles.some((t) => Math.abs(t.index - r) < 3)) continue;
      turtles.push({ axis: 'row', index: r, period: p.turtlePeriod, offset: Math.floor(rng.float() * p.turtlePeriod * 2 * (cols - 1)) });
      for (let c = 0; c < cols; c++) lane[r * cols + c] = 1;
    }
    if (turtles.length < p.turtles) return null;
  }
  const stones = shapedStones(p, rng, rows, cols, lane);
  for (const s of stones) occ[s] = -2;
  const order = rng.shuffle([...Array(N).keys()]);
  for (const cell of order) {
    if (stones.length >= p.stones) break;
    const r = Math.floor(cell / cols);
    const c = cell % cols;
    if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1 || lane[cell] || occ[cell] !== -1) continue;
    // keep scattered stones apart so they don't form walls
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

  const empties = [...Array(N).keys()].filter((c) => occ[c] === -1 && !lane[c]);
  // with a density set, a pond shape that took more cells for stones holds fewer koi
  const want = p.density ? Math.max(9, Math.min(p.fish, 3 * Math.round((empties.length * p.density) / 3))) : p.fish;
  const placed = [];
  const onPath = new Uint8Array(N); // cells that would block an already placed koi
  // koi with nothing placed in their way yet: they will start free unless a later koi covers them
  const exposed = new Set();
  const owners = new Map(); // cell -> placed koi whose way out passes it
  while (placed.length < want && empties.length) {
    let ei = Math.floor(rng.float() * empties.length);
    if (p.chain > 0 && exposed.size && rng.float() < p.chain) {
      // bury a koi that is still free: koi end up in chains, each waiting on the one in front
      const cover = [];
      for (let i = 0; i < empties.length; i++) {
        const o = owners.get(empties[i]);
        if (o && o.some((k) => exposed.has(k))) cover.push(i);
      }
      if (cover.length) ei = rng.pick(cover);
    } else if (p.block > 0 && rng.float() < p.block) {
      const blocking = [];
      for (let i = 0; i < empties.length; i++) if (onPath[empties[i]]) blocking.push(i);
      if (blocking.length) ei = rng.pick(blocking);
    }
    const cell = empties[ei];
    let dirs = [0, 1, 2, 3].filter((d) => pathClear(occ, rows, cols, cell, d));
    if (!dirs.length) {
      // only more koi get added from here on, so this cell can never open up again
      empties.splice(ei, 1);
      continue;
    }
    // a koi on the rim facing straight out can never be blocked: it starts free whatever else
    // happens. Thinking levels keep those few, so most koi wait on another.
    if (p.minPath) {
      const longer = dirs.filter((d) => pathLen(rows, cols, cell, d) >= p.minPath);
      if (longer.length) dirs = longer;
    }
    let dir;
    if (rng.float() < (p.long ?? 0.55)) {
      // prefer the longest swim: long paths make koi depend on each other
      dir = dirs.reduce((a, b) => (pathLen(rows, cols, cell, b) > pathLen(rows, cols, cell, a) ? b : a));
    } else dir = rng.pick(dirs);
    const k = placed.length;
    occ[cell] = k;
    placed.push({ cell, dir });
    empties.splice(ei, 1);
    for (const o of owners.get(cell) || []) exposed.delete(o);
    exposed.add(k);
    let r = Math.floor(cell / cols);
    let c = cell % cols;
    for (;;) {
      r += DR[dir];
      c += DC[dir];
      if (r < 0 || c < 0 || r >= rows || c >= cols) break;
      const at = r * cols + c;
      onPath[at] = 1;
      if (owners.has(at)) owners.get(at).push(k);
      else owners.set(at, [k]);
    }
  }
  if (placed.length < want) return null;
  return { stones, turtles, escapeOrder: placed.reverse() };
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
      for (let q = next; q < Math.min(m, next + SEEN); q++) {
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
  const { stones, turtles, escapeOrder } = layout;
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
    twist: p.twist,
    intro: p.intro,
    rows: p.rows,
    cols: p.cols,
    stones,
    turtles,
    fish,
    bowls: queue,
    activeCount: p.activeCount,
    holdSize: p.holdSize,
    solution: escapeOrder.map((_, i) => i),
  };

  // Lotus buds: replay the planned order to see when each color's first bowl is filled. A koi that
  // leaves after that moment can wait under a bud of that color, so the planned order still wins.
  if (p.lotus > 0) {
    const g = new Game(level, { recordHistory: false });
    const firstDone = new Map(); // color -> escape step at which its first bowl is filled
    for (let i = 0; i < level.solution.length; i++) {
      const r = g.tap(level.solution[i]);
      for (const e of r.events) if (e.type === 'bowlDone') {
        const c = g.bowls[e.bowlId].color;
        if (!firstDone.has(c)) firstDone.set(c, i);
      }
    }
    const cands = rng.shuffle(fish.filter((f) => !f.ice && !f.spin && f.id >= 4));
    let placedLotus = 0;
    for (const f of cands) {
      if (placedLotus >= p.lotus) break;
      // the tightest key: the color whose first bowl fills last before this koi's turn
      let best = -1;
      let bestAt = -1;
      for (const [c, at] of firstDone) if (at < f.id && c !== f.color && at > bestAt) {
        best = c;
        bestAt = at;
      }
      if (best < 0) continue;
      f.lotus = best;
      placedLotus++;
    }
  }

  // Royal koi: only koi that the planned order sends straight into a bowl can be royal, since a
  // royal koi never waits on a lily pad. The best ones stand in other koi's way at the start: the
  // koi behind have to wait until the royal koi's bowl comes up.
  if (p.royal > 0) {
    const g = new Game(level, { recordHistory: false });
    const direct = new Set();
    for (const id of level.solution) {
      const r = g.tap(id);
      if (r.events.some((e) => e.type === 'toBowl' && e.id === id)) direct.add(id);
    }
    const g0 = new Game(level, { recordHistory: false });
    const blocks = new Map();
    for (const f of g0.fish) {
      const b = g0.blocker(f);
      if (b && b.id >= 0) blocks.set(b.id, (blocks.get(b.id) || 0) + 1);
    }
    const cands = fish
      .filter((f) => direct.has(f.id) && !f.spin && !f.ice && f.id >= 2)
      .map((f) => ({ f, s: (blocks.get(f.id) || 0) * 2 + (g0.blocker(g0.fish[f.id]) ? 0 : 1) + rng.float() * 2.5 }))
      .sort((a, b) => b.s - a.s);
    for (const { f } of cands.slice(0, p.royal)) f.royal = true;
  }

  // Mystery koi: hide colors of koi that start blocked.
  if (p.mystery > 0) {
    const g = new Game(level, { recordHistory: false });
    const blocked = rng.shuffle(g.fish.filter((f) => g.blocker(f) && !f.spin && !(f.lotus >= 0) && !f.royal).map((f) => f.id));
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

/** How soon a color's bowl comes, as far as a player can see: past the NEXT shelf it is unknown. */
function seenDistance(g, color) {
  return Math.min(SEEN, queueDistance(g, color));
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
        const sc = -seenDistance(g, f.color) * 10 + unblockScore(g, f);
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
        const d = seenDistance(g, f.color);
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

/**
 * How good a position looks to a player who thinks ahead: progress, room left on the lily pads,
 * koi that can go straight into a bowl, and koi parked for a long wait count against it.
 */
function positionValue(g) {
  if (g.status === 'won') return 1e6;
  if (g.status !== 'playing' || g.isJammed()) return -1e6;
  let v = g.removed * 10 + g.holdFree() * 22;
  for (const h of g.hold) if (h >= 0) v -= seenDistance(g, g.fish[h].color) * 6;
  for (const f of g.fish) {
    if (!g.isFree(f)) continue;
    v += g.bowlSlotFor(f.color) >= 0 ? 12 : 3;
  }
  return v;
}

/** Best value reachable from `g` in `depth` more moves, trying the `width` likeliest moves. */
function lookAhead(g, depth, width) {
  if (depth <= 0 || g.status !== 'playing') return positionValue(g);
  const free = g.freeFish();
  if (!free.length) return positionValue(g);
  // likeliest first: koi that go straight into a bowl, then koi whose bowl is coming soon
  free.sort((a, b) => (g.bowlSlotFor(b.color) >= 0) - (g.bowlSlotFor(a.color) >= 0) || seenDistance(g, a.color) - seenDistance(g, b.color));
  let best = -Infinity;
  for (const f of free.slice(0, width)) {
    const c = g.clone();
    if (!c.tap(f.id).ok && c.status === 'playing') continue;
    best = Math.max(best, lookAhead(c, depth - 1, width));
    if (best >= 1e6) break;
  }
  return best === -Infinity ? positionValue(g) : best;
}

/**
 * Plays like a player who thinks a few moves ahead: every free koi is tried, and the one whose
 * best follow-up (`depth` moves deep) looks best is taken. Used to check that a level the careful
 * bot often loses can still be won by planning, so tough levels stay fair.
 */
export function smartPlay(level, rng, depth = 3, width = 5) {
  const g = new Game(level, { recordHistory: false });
  let guard = 0;
  while (g.status === 'playing' && guard++ < 400) {
    const free = g.freeFish();
    if (!free.length) break;
    let best = -Infinity;
    const bests = [];
    for (const f of free) {
      const c = g.clone();
      c.tap(f.id);
      const v = lookAhead(c, depth - 1, width);
      if (v > best + 1e-9) {
        best = v;
        bests.length = 0;
      }
      if (Math.abs(v - best) <= 1e-9) bests.push(f);
    }
    g.tap(rng.pick(bests).id);
  }
  return g.status === 'won';
}

/**
 * Share of `runs` games won. `who` is 'careful' (calibration), 'smart' (three moves ahead),
 * 'quick' (two moves ahead: cheap enough to check a pond made on a phone) or 'casual'.
 */
export function estimateWinRate(level, runs, seed, who = 'careful', slip = 0) {
  const rng = new Rng(seed);
  let wins = 0;
  for (let i = 0; i < runs; i++) {
    const won = who === 'casual' ? botPlay(level, rng) : who === 'smart' ? smartPlay(level, rng) : who === 'quick' ? smartPlay(level, rng, 2, 6) : carefulPlay(level, rng, slip);
    if (won) wins++;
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
  const holdSize = Math.max(Math.min(3, p0.holdSize), p0.holdSize + (adj <= -3 ? 1 : adj >= 4 ? -1 : 0));
  return {
    ...p0,
    block: clamp(p0.block + 0.15 * adj, 0, 0.95),
    chain: clamp((p0.chain || 0) + 0.12 * adj, 0, 1),
    deviation: clamp(p0.deviation + 0.06 * adj, 0, p0.tier === 'normal' ? 0.6 : 0.78),
    colors: clamp(p0.colors + (adj >= 2 ? 1 : adj <= -2 ? -1 : 0), 2, COLOR_COUNT),
    holdSize,
    slack: clamp(p0.slack + (adj <= -3 ? 1 : adj >= 2 ? 1 : 0), 0, holdSize),
  };
}

/** A level made elsewhere (the level worker) joins the cache, so generateLevel(n) returns it. */
export function storeLevel(n, lvl) {
  if (!lvl || cache.has(n)) return;
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(n, lvl);
}

export function hasLevel(n) {
  return cache.has(n);
}

// Levels in the shipped data were designed ahead of time (tools/design-levels.mjs) with a far
// longer search than a phone could afford; they are stored compactly, a few characters per koi.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const enc = (v) => B64[v];
const dec = (ch) => B64.indexOf(ch);

/** A level as one compact record (the inverse of decodeLevel). */
export function encodeLevel(L) {
  let fish = '';
  let lotus = '';
  for (const f of L.fish) {
    fish += enc(f.cell) + enc((f.dir & 3) | (f.color << 2) | (f.mystery ? 32 : 0)) + enc((f.ice & 15) | (f.spin ? 16 : 0) | (f.royal ? 32 : 0));
    if (f.lotus >= 0) lotus += enc(f.id) + f.lotus;
  }
  return [
    L.rows, L.cols, L.holdSize, L.activeCount, L.stones.map(enc).join(''),
    (L.turtles || []).map((t) => [t.index, t.period, t.offset]), L.bowls.join(''), fish, lotus, L.solution.map(enc).join(''),
    Math.round((L.botWinRate ?? 1) * 100), Math.round((L.smartWinRate ?? 1) * 100), L.think || 0,
  ];
}

export function decodeLevel(n, r) {
  const [rows, cols, holdSize, activeCount, stones, turtles, bowls, fs, lotus, sol, careful, smart, think] = r;
  const fish = [];
  for (let i = 0; i < fs.length; i += 3) {
    const b = dec(fs[i + 1]);
    const c = dec(fs[i + 2]);
    const f = { id: i / 3, cell: dec(fs[i]), dir: b & 3, color: (b >> 2) & 7, ice: c & 15, mystery: !!(b & 32), spin: !!(c & 16) };
    if (c & 32) f.royal = true;
    fish.push(f);
  }
  for (let i = 0; i < lotus.length; i += 2) fish[dec(lotus[i])].lotus = Number(lotus[i + 1]);
  return {
    n, tier: levelTier(n), twist: levelTwist(n), intro: INTRO[n] || null, rows, cols,
    stones: [...stones].map(dec), turtles: turtles.map(([index, period, offset]) => ({ axis: 'row', index, period, offset })),
    fish, bowls: [...bowls].map(Number), activeCount, holdSize, solution: [...sol].map(dec),
    botWinRate: careful / 100, smartWinRate: smart / 100, think,
  };
}

export function generateLevel(n) {
  if (cache.has(n)) return cache.get(n);
  const best = LEVEL_DATA[n] ? decodeLevel(n, LEVEL_DATA[n]) : generateFrom(n, levelParams(n), n);
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(n, best);
  return best;
}

// The Daily Pond borrows the rules of a level from the middle of the game, picked by weekday
// (gentle on Monday, a hard pond on Saturday, relaxed on Sunday). Mystery koi stay out, so the
// pond only uses features a player has met by level 15, when it unlocks.
const DAILY_TEMPLATE = [38, 26, 33, 39, 44, 49, 55]; // Sunday..Saturday
const dailyCache = new Map();

/** The Daily Pond for day `day` (1 = 1 Dec 2026): the same pond for every player that day. */
export function storeDaily(day, lvl) {
  if (!lvl || dailyCache.has(day)) return;
  if (dailyCache.size > 4) dailyCache.delete(dailyCache.keys().next().value);
  dailyCache.set(day, lvl);
}

export function hasDaily(day) {
  return dailyCache.has(day);
}

export function generateDaily(day, weekday) {
  if (dailyCache.has(day)) return dailyCache.get(day);
  const n = DAILY_TEMPLATE[weekday];
  const p0 = { ...levelParams(n), mystery: 0, turtles: 0, lotus: 0, intro: null };
  const lvl = { ...generateFrom(n, p0, 500000 + day * 7), daily: day };
  if (dailyCache.size > 4) dailyCache.delete(dailyCache.keys().next().value);
  dailyCache.set(day, lvl);
  return lvl;
}

function generateFrom(n, p0, base) {
  let best = null;
  let bestDist = Infinity;
  const near = []; // every pond built, for the fairness check below
  // Hard ponds are rarer in the random search, so they get more tries.
  const tries = p0.tier === 'superhard' ? 34 : p0.tier === 'hard' ? 28 : 20;
  for (let shrink = 0; shrink < 6; shrink++) {
    // A smaller pond only helps when nothing was built yet or the best level is still too hard.
    if (best && (bestDist <= 0.05 || best.botWinRate >= p0.band[0])) break;
    let adj = 0;
    for (let attempt = 0; attempt < tries; attempt++) {
      // Shrinking never takes a real level below 12 koi.
      const p = { ...tweak(p0, adj), fish: Math.max(Math.min(p0.fish, 12), p0.fish - shrink * 3) };
      const rng = new Rng(hashInt(base * 1000003 + attempt * 7919 + shrink * 31337 + 17));
      const lvl = buildCandidate(n, p, rng);
      if (!lvl) continue;
      if (!p.band) {
        best = lvl;
        bestDist = 0;
        break;
      }
      // more runs on hard levels, where a few lucky games would hide an easy pond
      lvl.botWinRate = estimateWinRate(lvl, p0.tier === 'normal' ? 40 : 64, hashInt(base * 31 + attempt));
      const [lo, hi] = p.band;
      // A level the careful bot never wins is a poor pick even when it is "close" to the band.
      const d = (lvl.botWinRate < lo ? lo - lvl.botWinRate : lvl.botWinRate > hi ? lvl.botWinRate - hi : 0) + (lvl.botWinRate === 0 ? 0.6 : 0);
      lvl.dist = d;
      near.push(lvl);
      if (d < bestDist) {
        best = lvl;
        bestDist = d;
      }
      if (d === 0) break;
      adj = Math.max(-4, Math.min(4, adj + (lvl.botWinRate < lo ? -1 : 1)));
    }
  }
  if (!p0.smart || !near.length) return best;
  // Fairness: a pond that a player thinking ahead can't win often enough is passed over for the
  // next nearest one, so a pond made on the phone is never a trap (two moves ahead, a few games).
  near.sort((a, b) => a.dist - b.dist);
  const need = p0.tier === 'superhard' ? 1 / 6 : p0.tier === 'hard' ? 2 / 6 : 4 / 6;
  let fairest = null;
  for (const lvl of near.slice(0, 6)) {
    lvl.smartWinRate = estimateWinRate(lvl, 6, hashInt(base * 37 + lvl.fish.length), 'quick');
    if (lvl.smartWinRate >= need - 1e-9) return lvl;
    if (!fairest || lvl.smartWinRate > fairest.smartWinRate) fairest = lvl;
  }
  return fairest;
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
 * Levels that need thinking get time for it. Speed combos (main.js) earn time back, so 3 stars take
 * both planning and pace.
 */
export function timeLimit(level) {
  const n = level.n;
  if (n < TIMER_FROM) return 0;
  const t = Math.min(1, (n - TIMER_FROM) / 55);
  const t2 = Math.max(0, Math.min(1, (n - 60) / 140));
  let perKoi = 2.8 - 1.05 * t - 0.2 * t2;
  if (level.tier === 'hard') perKoi *= 0.82;
  else if (level.tier === 'superhard') perKoi *= 0.72;
  if (level.intro) perKoi *= 1.15;
  const extras = level.fish.filter((f) => f.ice > 0 || f.mystery || f.spin || f.lotus >= 0 || f.royal).length;
  // a moment where one wrong koi would lose the level deserves a moment's thought (counted when the
  // level was designed); tough levels give a little less of it
  const think = (level.think || 0) * (level.tier === 'superhard' ? 1.2 : level.tier === 'hard' ? 1.5 : 2);
  // waiting for turtles takes a little time too
  const s = 6 + level.fish.length * perKoi + extras * 1.4 + think + (level.turtles?.length || 0) * 5;
  return Math.ceil(s / 5) * 5;
}

/** Seconds lost for tapping a blocked, frozen or locked koi: more on super hard levels. */
export function penaltyFor(level) {
  return level.tier === 'superhard' ? 3 : 2;
}

/** Stars for a win: 3 with at least half the time left, 2 with a quarter, otherwise 1. */
export function starsFor(secondsLeft, limit) {
  if (!limit) return 0;
  const f = secondsLeft / limit;
  return f >= 0.5 ? 3 : f >= 0.25 ? 2 : 1;
}

// A win pays a modest amount, so a pond theme takes many levels to earn (see docs/GAME_DESIGN.md
// §4). Tough levels pay two to three times as much as normal ones.
export function coinsForLevel(n) {
  const tier = levelTier(n);
  return tier === 'superhard' ? 42 : tier === 'hard' ? 28 : 14;
}
