// Koi Rush rules engine. Pure logic: no DOM, no timing. Every action returns a list of
// events that the renderer turns into animation and the audio layer turns into sound.

export const DR = [-1, 0, 1, 0]; // up, right, down, left
export const DC = [0, 1, 0, -1];
export const EMPTY = -1;
export const STONE = -2;
export const TURTLE = -3; // a turtle paddling along its lane (never stored in `cells`)
export const BOWL_SIZE = 3;
// A turtle moves one cell every `period` ms: it glides for the first part of the step, then rests.
export const TURTLE_GLIDE = 0.45;

/** Cells of a turtle lane: a whole row or a whole column of the pond, kept free of koi and stones. */
export function laneCells(t, rows, cols) {
  const out = [];
  if (t.axis === 'row') for (let c = 0; c < cols; c++) out.push(t.index * cols + c);
  else for (let r = 0; r < rows; r++) out.push(r * cols + t.index);
  return out;
}

export class Game {
  /**
   * @param {object} level  output of generateLevel()
   * @param {{recordHistory?: boolean, live?: boolean}} opts  live: turtles block taps as they pass
   *   (the real game). Without it the rules are timeless: a turtle lane can always be crossed by
   *   waiting, which is how the generator, the bots and the hint solver see it.
   */
  constructor(level, opts = {}) {
    this.level = level;
    this.recordHistory = opts.recordHistory !== false;
    this.live = !!opts.live;
    this.clock = 0; // ms of turtle time (advanced by the game while the level is on screen)
    this.turtles = (level.turtles || []).map((t) => ({ ...t, cells: laneCells(t, level.rows, level.cols) }));
    this.reset();
  }

  reset() {
    const L = this.level;
    this.rows = L.rows;
    this.cols = L.cols;
    this.cells = new Array(L.rows * L.cols).fill(EMPTY);
    for (const s of L.stones) this.cells[s] = STONE;
    this.fish = L.fish.map((f) => ({
      id: f.id,
      cell: f.cell,
      dir: f.dir,
      color: f.color,
      ice: f.ice || 0,
      mystery: !!f.mystery,
      spin: !!f.spin, // turns a quarter clockwise each time another koi leaves the pond
      lotus: f.lotus ?? -1, // closed lotus bud: opens once a bowl of this color is filled
      royal: !!f.royal, // swims only straight into a bowl of its color, never onto a lily pad
      revealed: !f.mystery,
      loc: 'pond', // pond | hold | bowl | done
      bowl: -1,
      slot: -1,
    }));
    for (const f of this.fish) this.cells[f.cell] = f.id;
    this.bowls = L.bowls.map((color, i) => ({ id: i, color, count: 0, done: false }));
    this.activeCount = L.activeCount;
    this.nextBowl = 0;
    this.active = [];
    for (let k = 0; k < this.activeCount; k++) {
      this.active.push(this.nextBowl < this.bowls.length ? this.nextBowl++ : -1);
    }
    this.holdSize = L.holdSize;
    this.hold = new Array(this.holdSize).fill(EMPTY);
    this.removed = 0;
    this.moves = 0;
    this.status = 'playing'; // playing | won | failed
    this.failReason = null;
    this.history = [];
    this._updateReveal([]);
  }

  // ---------- queries ----------

  rc(cell) {
    return [Math.floor(cell / this.cols), cell % this.cols];
  }

  /**
   * First thing in the fish's way, or null if the path to the edge is clear. With `now` set (a live
   * game), a turtle that is in the way at this moment blocks too.
   */
  blocker(f, now = false) {
    let [r, c] = this.rc(f.cell);
    let dist = 0;
    const tc = now && this.live && this.turtles.length ? this.turtleCells() : null;
    for (;;) {
      r += DR[f.dir];
      c += DC[f.dir];
      dist++;
      if (r < 0 || c < 0 || r >= this.rows || c >= this.cols) return null;
      const cell = r * this.cols + c;
      const v = this.cells[cell];
      if (v !== EMPTY) return { cell, dist, id: v };
      if (tc && tc.has(cell)) return { cell, dist, id: TURTLE };
    }
  }

  // ---------- turtles ----------

  /** Advance turtle time (ms). */
  advance(ms) {
    this.clock += ms;
  }

  /** Where turtle i is: `from`/`to` lane positions, `u` 0..1 through the glide, and its heading. */
  turtleState(i, clock = this.clock) {
    const t = this.turtles[i];
    const m = t.cells.length;
    const cyc = 2 * (m - 1);
    const time = Math.max(0, clock + t.offset);
    const s = Math.floor(time / t.period);
    const frac = (time % t.period) / t.period;
    const at = (k) => {
      const q = ((k % cyc) + cyc) % cyc;
      return q < m ? q : cyc - q;
    };
    const from = at(s);
    const to = at(s + 1);
    const u = Math.min(1, frac / TURTLE_GLIDE);
    return { from, to, u, gliding: frac < TURTLE_GLIDE, dir: to > from ? 1 : -1, pos: from + (to - from) * u };
  }

  /** Cells turtles block right now: both cells while one glides, its own cell while it rests. */
  turtleCells() {
    const out = new Set();
    this.turtles.forEach((t, i) => {
      const st = this.turtleState(i);
      out.add(t.cells[st.to]);
      if (st.gliding) out.add(t.cells[st.from]);
    });
    return out;
  }

  /** A lotus-locked koi waits until a bowl of the lotus color has been filled. */
  isLocked(f) {
    if (f.lotus < 0) return false;
    for (const b of this.bowls) if (b.done && b.color === f.lotus) return false;
    return true;
  }

  /** Cells to travel until outside the pond. */
  exitDistance(f) {
    const [r, c] = this.rc(f.cell);
    switch (f.dir) {
      case 0: return r + 1;
      case 1: return this.cols - c;
      case 2: return this.rows - r;
      default: return c + 1;
    }
  }

  /** A royal koi waits in the pond until a bowl of its color is active: it never waits on a lily pad. */
  isProud(f) {
    return f.royal && this.bowlSlotFor(f.color) < 0;
  }

  /** The koi can be tapped out right now. */
  isFree(f) {
    return f.loc === 'pond' && f.ice === 0 && !this.isLocked(f) && !this.isProud(f) && !this.blocker(f);
  }

  freeFish() {
    return this.fish.filter((f) => this.isFree(f));
  }

  pondCount() {
    let n = 0;
    for (const f of this.fish) if (f.loc === 'pond') n++;
    return n;
  }

  /** Index of the active bowl slot that would take this color, or -1. */
  bowlSlotFor(color) {
    for (let k = 0; k < this.active.length; k++) {
      const id = this.active[k];
      if (id >= 0 && this.bowls[id].color === color && this.bowls[id].count < BOWL_SIZE) return k;
    }
    return -1;
  }

  destinationFor(color) {
    const k = this.bowlSlotFor(color);
    if (k >= 0) return { kind: 'bowl', k };
    const slot = this.hold.indexOf(EMPTY);
    if (slot >= 0) return { kind: 'hold', slot };
    return null;
  }

  holdFree() {
    let n = 0;
    for (const h of this.hold) if (h === EMPTY) n++;
    return n;
  }

  /** Colors of the next `n` bowls waiting in the queue. */
  queuePreview(n) {
    const out = [];
    for (let i = this.nextBowl; i < this.bowls.length && out.length < n; i++) out.push(this.bowls[i].color);
    return out;
  }

  bowlsRemaining() {
    return this.bowls.length - this.nextBowl;
  }

  // ---------- actions ----------

  tap(id) {
    if (this.status !== 'playing') return { ok: false, events: [] };
    const f = this.fish[id];
    if (!f || f.loc !== 'pond') return { ok: false, events: [] };
    if (f.ice > 0) return { ok: false, reason: 'frozen', events: [{ type: 'frozen', id }] };
    if (this.isLocked(f)) return { ok: false, reason: 'locked', events: [{ type: 'locked', id, color: f.lotus }] };
    const b = this.blocker(f, true);
    if (b) return { ok: false, reason: 'blocked', events: [{ type: 'bump', id, dist: b.dist, blockerId: b.id, cell: b.cell }] };
    if (this.isProud(f)) return { ok: false, reason: 'royal', events: [{ type: 'royal', id, color: f.color }] };
    const dest = this.destinationFor(f.color);
    if (!dest) {
      this.status = 'failed';
      this.failReason = 'full';
      return { ok: false, reason: 'full', events: [{ type: 'noRoom', id }, { type: 'fail', reason: 'full' }] };
    }
    return this._extract(f, dest, 'exit');
  }

  /** Booster: lift any koi out of the pond, even if blocked or frozen. */
  scoop(id) {
    if (this.status !== 'playing') return { ok: false, events: [] };
    const f = this.fish[id];
    if (!f || f.loc !== 'pond') return { ok: false, events: [] };
    const dest = this.destinationFor(f.color);
    if (!dest) return { ok: false, reason: 'full', events: [] };
    return this._extract(f, dest, 'scoop');
  }

  /** Booster / continue: add holding spots. Also clears a 'failed' state. */
  addSlots(n) {
    this.holdSize += n;
    for (let i = 0; i < n; i++) this.hold.push(EMPTY);
    for (const h of this.history) {
      h.holdSize = this.holdSize;
      while (h.hold.length < this.holdSize) h.hold.push(EMPTY);
    }
    if (this.status === 'failed') {
      this.status = 'playing';
      this.failReason = null;
    }
    return { ok: true, events: [{ type: 'slots', n }] };
  }

  /** True when koi are left in the pond but none of them can swim out. */
  isJammed() {
    return this.status === 'playing' && this.pondCount() > 0 && !this.fish.some((f) => this.isFree(f));
  }

  /** Marks a jammed pond as failed. Returns true if it was jammed. */
  checkJam() {
    if (!this.isJammed()) return false;
    this.status = 'failed';
    this.failReason = 'jammed';
    return true;
  }

  /** Continue a jammed pond (the player then scoops a koi out). */
  unjam() {
    if (this.status !== 'failed' || this.failReason !== 'jammed') return false;
    this.status = 'playing';
    this.failReason = null;
    return true;
  }

  /** The level clock ran out (the clock itself lives in the UI layer). */
  timeUp() {
    if (this.status !== 'playing') return { ok: false, events: [] };
    this.status = 'failed';
    this.failReason = 'time';
    return { ok: true, events: [{ type: 'fail', reason: 'time' }] };
  }

  /** Continue after the clock ran out. */
  revive() {
    if (this.status !== 'failed' || this.failReason !== 'time') return false;
    this.status = 'playing';
    this.failReason = null;
    return true;
  }

  canUndo() {
    return this.history.length > 0;
  }

  undo() {
    if (!this.history.length) return false;
    const s = this.history.pop();
    this.cells = s.cells;
    this.fish = s.fish;
    this.bowls = s.bowls;
    this.active = s.active;
    this.nextBowl = s.nextBowl;
    this.hold = s.hold;
    while (this.hold.length < this.holdSize) this.hold.push(EMPTY);
    this.removed = s.removed;
    this.moves = s.moves;
    this.status = 'playing';
    this.failReason = null;
    return true;
  }

  /** An independent copy of the current position, without history (hints and solvers). */
  clone() {
    const g = Object.create(Game.prototype);
    g.level = this.level;
    g.recordHistory = false;
    g.live = false;
    g.clock = this.clock;
    g.turtles = this.turtles;
    g.rows = this.rows;
    g.cols = this.cols;
    g.cells = this.cells.slice();
    g.fish = this.fish.map((f) => ({ ...f }));
    g.bowls = this.bowls.map((b) => ({ ...b }));
    g.activeCount = this.activeCount;
    g.nextBowl = this.nextBowl;
    g.active = this.active.slice();
    g.holdSize = this.holdSize;
    g.hold = this.hold.slice();
    g.removed = this.removed;
    g.moves = this.moves;
    g.status = this.status;
    g.failReason = this.failReason;
    g.history = [];
    return g;
  }

  /** The position `k` moves ago, as a clone (k <= history length). */
  cloneBack(k) {
    const g = this.clone();
    const s = this.history[this.history.length - k];
    if (!s) return null;
    g.cells = s.cells.slice();
    g.fish = s.fish.map((f) => ({ ...f }));
    g.bowls = s.bowls.map((b) => ({ ...b }));
    g.active = s.active.slice();
    g.nextBowl = s.nextBowl;
    g.hold = s.hold.slice();
    while (g.hold.length < g.holdSize) g.hold.push(EMPTY);
    g.removed = s.removed;
    g.moves = s.moves;
    g.status = 'playing';
    g.failReason = null;
    return g;
  }

  // ---------- internals ----------

  _snapshot() {
    if (!this.recordHistory) return;
    this.history.push({
      cells: this.cells.slice(),
      fish: this.fish.map((f) => ({ ...f })),
      bowls: this.bowls.map((b) => ({ ...b })),
      active: this.active.slice(),
      nextBowl: this.nextBowl,
      hold: this.hold.slice(),
      holdSize: this.holdSize,
      removed: this.removed,
      moves: this.moves,
    });
    if (this.history.length > 60) this.history.shift();
  }

  _extract(f, dest, how) {
    this._snapshot();
    const events = [];
    const dist = this.exitDistance(f);
    this.cells[f.cell] = EMPTY;
    this.removed++;
    this.moves++;
    f.revealed = true;
    f.ice = 0;
    events.push({ type: how, id: f.id, dist, dir: f.dir, cell: f.cell });
    if (dest.kind === 'bowl') this._intoBowl(f, dest.k, events);
    else {
      f.loc = 'hold';
      f.slot = dest.slot;
      f.bowl = -1;
      this.hold[dest.slot] = f.id;
      events.push({ type: 'toHold', id: f.id, slot: dest.slot });
    }
    this._tickIce(events);
    this._turnSpinners(events);
    this._updateReveal(events);
    this._checkEnd(events);
    return { ok: true, events };
  }

  _intoBowl(f, k, events) {
    const b = this.bowls[this.active[k]];
    f.loc = 'bowl';
    f.bowl = b.id;
    f.slot = b.count;
    b.count++;
    events.push({ type: 'toBowl', id: f.id, bowlId: b.id, k, slot: f.slot });
    if (b.count >= BOWL_SIZE) this._completeBowl(k, events);
  }

  _completeBowl(k, events) {
    const b = this.bowls[this.active[k]];
    const first = !this.bowls.some((o) => o.done && o.color === b.color);
    b.done = true;
    if (first) {
      const ids = this.fish.filter((fi) => fi.loc === 'pond' && fi.lotus === b.color).map((fi) => fi.id);
      if (ids.length) events.push({ type: 'bloom', ids, color: b.color });
    }
    for (const fi of this.fish) if (fi.bowl === b.id) fi.loc = 'done';
    events.push({ type: 'bowlDone', bowlId: b.id, k });
    if (this.nextBowl >= this.bowls.length) {
      this.active[k] = -1;
      return;
    }
    const nb = this.bowls[this.nextBowl++];
    this.active[k] = nb.id;
    events.push({ type: 'bowlArrive', bowlId: nb.id, k });
    for (let s = 0; s < this.hold.length && nb.count < BOWL_SIZE; s++) {
      const hid = this.hold[s];
      if (hid >= 0 && this.fish[hid].color === nb.color) {
        this.hold[s] = EMPTY;
        const hf = this.fish[hid];
        hf.loc = 'bowl';
        hf.bowl = nb.id;
        hf.slot = nb.count;
        nb.count++;
        events.push({ type: 'holdToBowl', id: hid, fromSlot: s, bowlId: nb.id, k, slot: hf.slot });
      }
    }
    if (nb.count >= BOWL_SIZE) this._completeBowl(k, events);
  }

  _tickIce(events) {
    for (const f of this.fish) {
      if (f.loc === 'pond' && f.ice > 0) {
        f.ice--;
        if (f.ice === 0) events.push({ type: 'thaw', id: f.id });
      }
    }
  }

  _turnSpinners(events) {
    const ids = [];
    for (const f of this.fish) {
      if (f.loc === 'pond' && f.spin) {
        f.dir = (f.dir + 1) % 4;
        ids.push(f.id);
      }
    }
    if (ids.length) events.push({ type: 'spin', ids });
  }

  _updateReveal(events) {
    for (const f of this.fish) {
      if (f.loc === 'pond' && !f.revealed && !this.blocker(f)) {
        f.revealed = true;
        events.push({ type: 'reveal', id: f.id });
      }
    }
  }

  _checkEnd(events) {
    if (this.fish.every((f) => f.loc !== 'pond')) {
      this.status = 'won';
      events.push({ type: 'win' });
      return;
    }
    if (this.hold.indexOf(EMPTY) === -1) {
      const anyMatch = this.fish.some((f) => this.isFree(f) && this.bowlSlotFor(f.color) >= 0);
      if (!anyMatch) {
        this.status = 'failed';
        this.failReason = 'stuck';
        events.push({ type: 'fail', reason: 'stuck' });
        return;
      }
    }
    if (this.checkJam()) events.push({ type: 'fail', reason: 'jammed' });
  }
}
