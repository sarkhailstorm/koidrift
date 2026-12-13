// Hint solver: a depth-first search from the current position for an order of taps that wins.
// Positions already proven lost are remembered, so the search stays small even on big ponds.
// Turtles are treated as absent (you can always wait for one to pass), like the generator does.

import { BOWL_SIZE } from './game.js';

/** A compact key for a position: which koi are where, what the hold holds, and the bowl counts. */
function keyOf(g) {
  let k = '';
  for (const f of g.fish) k += f.loc === 'pond' ? (f.ice ? String.fromCharCode(65 + f.ice) : f.spin ? String.fromCharCode(97 + f.dir) : 'p') : f.loc === 'hold' ? 'h' : 'x';
  const hold = g.hold.filter((h) => h >= 0).map((h) => g.fish[h].color).sort().join('');
  const act = g.active.map((id) => (id < 0 ? '-' : `${g.bowls[id].color}:${g.bowls[id].count}`)).join(',');
  return `${k}|${hold}|${act}|${g.nextBowl}`;
}

/**
 * Moves worth trying first: koi that go straight into a bowl, then koi whose color is coming
 * soon, then the rest. Koi that would only fill the waiting row go last.
 */
function orderedMoves(g) {
  const free = g.fish.filter((f) => g.isFree(f));
  const soon = new Map();
  for (let i = g.nextBowl, d = 1; i < g.bowls.length && d <= 4; i++, d++) if (!soon.has(g.bowls[i].color)) soon.set(g.bowls[i].color, d);
  const score = (f) => {
    const k = g.bowlSlotFor(f.color);
    if (k >= 0) return 100 + g.bowls[g.active[k]].count * 10;
    return 50 - (soon.get(f.color) ?? 10) * 5;
  };
  return free.sort((a, b) => score(b) - score(a)).map((f) => f.id);
}

/**
 * Search for a winning line from `game`. Returns { path, nodes, complete }: `path` is the list of
 * koi ids to tap in order (null if none was found), `complete` says whether the search covered
 * every possibility (so a null path really means the position is lost).
 */
export function solve(game, budget = 30000) {
  const dead = new Set();
  let nodes = 0;
  let cut = false;
  const path = [];
  const rec = (g) => {
    if (g.status === 'won') return true;
    if (g.status !== 'playing') return false;
    if (++nodes > budget) {
      cut = true;
      return false;
    }
    const key = keyOf(g);
    if (dead.has(key)) return false;
    const moves = orderedMoves(g);
    for (const id of moves) {
      const c = g.clone();
      const r = c.tap(id);
      if (!r.ok) continue;
      path.push(id);
      if (rec(c)) return true;
      path.pop();
      if (cut) return false;
    }
    if (!cut) dead.add(key);
    return false;
  };
  const start = game.clone();
  // a jam the game has not flagged yet still counts as lost
  if (start.status === 'playing' && start.isJammed()) return { path: null, nodes: 0, complete: true };
  const ok = rec(start);
  return { path: ok ? path.slice() : null, nodes, complete: ok || !cut };
}

/**
 * The hint for the current position: the koi to tap next, koi that would lose the level if
 * tapped now ("traps"), and how many moves to undo when the position is already lost.
 */
export function findHint(game, budget = 30000) {
  const res = solve(game, budget);
  if (res.path && res.path.length) {
    const next = res.path[0];
    // traps: free koi that would send the level into a lost position (checked cheaply)
    const traps = [];
    for (const f of game.fish) {
      if (f.id === next || !game.isFree(f)) continue;
      const c = game.clone();
      if (!c.tap(f.id).ok || c.status !== 'playing') {
        traps.push(f.id);
        continue;
      }
      const sub = solve(c, Math.max(2000, budget / 8));
      if (sub.complete && !sub.path) traps.push(f.id);
    }
    return { kind: 'move', id: next, traps, reason: reasonFor(game, next) };
  }
  if (!res.complete) {
    // too big to finish: fall back to the most sensible free koi
    const moves = orderedMoves(game);
    if (moves.length) return { kind: 'move', id: moves[0], traps: [], reason: reasonFor(game, moves[0]) };
  }
  // lost: find how far back the game can still be won
  for (let k = 1; k <= Math.min(game.history.length, 6); k++) {
    const back = game.cloneBack(k);
    if (!back) break;
    const r = solve(back, budget / 2);
    if (r.path) return { kind: 'undo', steps: k, id: r.path[0] };
  }
  return { kind: 'none' };
}

function reasonFor(g, id) {
  const f = g.fish[id];
  const k = g.bowlSlotFor(f.color);
  if (k >= 0) {
    const left = BOWL_SIZE - g.bowls[g.active[k]].count;
    return left === 1 ? 'This koi fills its bowl.' : 'This koi swims straight into its bowl.';
  }
  const unblocks = g.fish.filter((o) => o.loc === 'pond' && o.id !== id && g.blocker(o)?.id === id).length;
  if (unblocks) return unblocks === 1 ? 'Moving this koi frees another one.' : `Moving this koi frees ${unblocks} others.`;
  return 'Park this koi on a lily pad for now.';
}
