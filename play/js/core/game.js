// Koi Rush rules engine. Pure logic: no DOM, no timing. Every action returns a list of
// events that the renderer turns into animation and the audio layer turns into sound.

export const DR = [-1, 0, 1, 0]; // up, right, down, left
export const DC = [0, 1, 0, -1];
export const EMPTY = -1;
export const STONE = -2;
export const BOWL_SIZE = 3;

export class Game {
  /**
   * @param {object} level  output of generateLevel()
   * @param {{recordHistory?: boolean}} opts
   */
  constructor(level, opts = {}) {
    this.level = level;
    this.recordHistory = opts.recordHistory !== false;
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

  /** First thing in the fish's way, or null if the path to the edge is clear. */
  blocker(f) {
    let [r, c] = this.rc(f.cell);
    let dist = 0;
    for (;;) {
      r += DR[f.dir];
      c += DC[f.dir];
      dist++;
      if (r < 0 || c < 0 || r >= this.rows || c >= this.cols) return null;
      const v = this.cells[r * this.cols + c];
      if (v !== EMPTY) return { cell: r * this.cols + c, dist, id: v };
    }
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

  isFree(f) {
    return f.loc === 'pond' && f.ice === 0 && !this.blocker(f);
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
    const b = this.blocker(f);
    if (b) return { ok: false, reason: 'blocked', events: [{ type: 'bump', id, dist: b.dist, blockerId: b.id }] };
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
    b.done = true;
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
