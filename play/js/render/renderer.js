// Canvas renderer. The rules engine is authoritative and changes state instantly; the renderer
// turns its event stream into timed animation (swim out, leap, bowl departures and arrivals).

import { drawKoi, drawSymbol, drawStone, drawIce, drawSpin, drawLilyPad, drawBowl, roundRect, KOI_COLORS } from './art.js';
import { DR, DC } from '../core/game.js';

const DIR_ANGLE = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => clamp(t, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (t) => t * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutBack = (t) => {
  const c1 = 1.5;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
function angleDelta(a, b) {
  return ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.game = null;
    this.theme = null;
    this.colorblind = false;
    this.scoopMode = false;
    this.fv = new Map(); // fish visuals
    this.bv = new Map(); // bowl visuals
    this.particles = [];
    this.ambient = [];
    this.attract = [];
    this.insets = { top: 64, bottom: 96 };
    this.busyUntil = 0;
    this.slotFreeAt = [];
    this.flashHoldAt = -1e9;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.L = {};
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._loop = this._loop.bind(this);
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  // ---------- setup ----------

  setTheme(theme) {
    this.theme = theme;
    this.ambient = [];
  }

  setInsets(top, bottom) {
    this.insets = { top, bottom };
    this.layout();
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.dpr = dpr;
    this.W = w;
    this.H = h;
    this.layout();
    if (!this.game) this._initAttract();
  }

  layout() {
    const W = this.W;
    const H = this.H;
    const colW = Math.min(W, 540);
    const x0 = (W - colW) / 2;
    const top = this.insets.top;
    const availH = H - top - this.insets.bottom;
    const bowlH = clamp(availH * 0.18, 78, 124);
    const holdH = clamp(availH * 0.09, 46, 64);
    const gap = 8;
    const L = (this.L = { x0, colW, top, bowlH, holdH, bowlY: top + bowlH / 2, holdY: top + bowlH + gap + holdH / 2 });
    const g = this.game;
    if (!g) return;
    const pondTop = top + bowlH + gap + holdH + gap * 2;
    const pondBottom = H - this.insets.bottom - 10;
    const cell = Math.min((colW - 24) / (g.cols + 0.6), (pondBottom - pondTop) / (g.rows + 0.6), 84);
    L.cell = cell;
    L.gridW = cell * g.cols;
    L.gridH = cell * g.rows;
    L.gx = x0 + (colW - L.gridW) / 2;
    L.gy = pondTop + (pondBottom - pondTop - L.gridH) / 2;
    const K = g.activeCount;
    const fr = K === 1 ? [0.42] : K === 2 ? [0.3, 0.6] : [0.2, 0.45, 0.7];
    L.bowlX = fr.map((f) => x0 + colW * f);
    L.bowlR = Math.min(bowlH * 0.42, colW * (K === 3 ? 0.1 : 0.12));
    L.queueX = x0 + colW * 0.88;
    this.layoutHold();
  }

  layoutHold() {
    const g = this.game;
    if (!g) return;
    const L = this.L;
    const n = g.holdSize;
    const spacing = Math.min(60, (L.colW - 28) / n, L.holdH * 1.1);
    L.holdR = spacing * 0.42;
    L.holdX = [];
    const start = L.x0 + L.colW / 2 - (spacing * (n - 1)) / 2;
    for (let i = 0; i < n; i++) L.holdX.push(start + i * spacing);
    L.holdSpacing = spacing;
  }

  setGame(game) {
    this.game = game;
    this.fv.clear();
    this.bv.clear();
    this.particles = [];
    this.scoopMode = false;
    this.layout();
    const now = performance.now();
    for (const f of game.fish) {
      const t = this._target(f, now);
      const [r, c] = game.rc(f.cell);
      this.fv.set(f.id, {
        x: t.x, y: t.y, a: t.a, s: t.s, alpha: 1,
        phase: Math.random() * TAU, anim: null, fx: null,
        pop: { t0: now + 80 + (r + c) * 28, dur: 420, kind: 'in' },
      });
    }
    this.slotFreeAt = new Array(game.activeCount).fill(0);
    game.active.forEach((id, k) => {
      if (id >= 0) this._addBowl(id, k, now + 150 + k * 120, 480);
    });
    this.busyUntil = now + 700;
  }

  clearGame() {
    this.game = null;
    this.fv.clear();
    this.bv.clear();
    this.particles = [];
    this._initAttract();
  }

  /** Re-sync visuals after undo / continue / booster without a transition script. */
  resync() {
    const g = this.game;
    if (!g) return;
    const now = performance.now();
    const activeIds = new Set(g.active.filter((i) => i >= 0));
    for (const id of [...this.bv.keys()]) if (!activeIds.has(id)) this.bv.delete(id);
    g.active.forEach((id, k) => {
      if (id < 0) return;
      const bv = this.bv.get(id);
      if (!bv) this._addBowl(id, k, now, 320);
      else {
        bv.k = k;
        bv.departAt = Infinity;
        bv.sparkled = false;
        if (bv.arriveAt > now) bv.arriveAt = now;
      }
    });
    this.slotFreeAt = this.slotFreeAt.map(() => 0);
    for (const v of this.fv.values()) {
      v.anim = null;
      v.fx = null;
    }
    this.layoutHold();
    this.busyUntil = now + 300;
  }

  _addBowl(id, k, at, dur) {
    const b = this.game.bowls[id];
    const bv = { id, k, color: b.color, arriveAt: at, arriveDur: dur, departAt: Infinity, departDur: 460, readyAt: at + dur, sparkled: false };
    this.bv.set(id, bv);
    return bv;
  }

  // ---------- geometry ----------

  cellCenter(cell) {
    const g = this.game;
    const r = Math.floor(cell / g.cols);
    const c = cell % g.cols;
    return { x: this.L.gx + (c + 0.5) * this.L.cell, y: this.L.gy + (r + 0.5) * this.L.cell };
  }

  holdPos(slot) {
    return { x: this.L.holdX[slot] ?? this.L.x0 + this.L.colW / 2, y: this.L.holdY };
  }

  holdFishSize() {
    return this.L.holdR * 1.95;
  }

  bowlState(bv, now) {
    const L = this.L;
    const bx = L.bowlX[bv.k];
    const by = L.bowlY;
    if (now < bv.arriveAt) return { x: L.queueX, y: by, scale: 0.4, alpha: 0, phase: 'pending' };
    if (now < bv.arriveAt + bv.arriveDur) {
      const t = (now - bv.arriveAt) / bv.arriveDur;
      const e = easeOutBack(t);
      return { x: lerp(L.queueX, bx, e), y: by - Math.sin(t * Math.PI) * L.bowlR * 0.35, scale: lerp(0.42, 1, easeOutCubic(t)), alpha: clamp01(t * 3), phase: 'arrive' };
    }
    if (now < bv.departAt) return { x: bx, y: by, scale: 1, alpha: 1, phase: 'idle' };
    const t = clamp01((now - bv.departAt) / bv.departDur);
    const bounce = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) * 0.08 : 0;
    return { x: bx, y: by - easeIn(clamp01((t - 0.2) / 0.8)) * L.bowlR * 1.8, scale: 1 + bounce + t * 0.1, alpha: 1 - clamp01((t - 0.35) / 0.65), phase: t >= 1 ? 'gone' : 'depart' };
  }

  bowlFishPos(bv, slot, now, st = this.bowlState(bv, now)) {
    const ang = now / 1500 + (slot * TAU) / 3 + bv.id * 1.7;
    const rr = this.L.bowlR * 0.4 * st.scale;
    return { x: st.x + Math.cos(ang) * rr, y: st.y + Math.sin(ang) * rr, a: ang + Math.PI / 2, s: this.L.bowlR * 0.66 * st.scale, alpha: st.alpha };
  }

  _target(f, now) {
    switch (f.loc) {
      case 'pond': {
        const p = this.cellCenter(f.cell);
        return { x: p.x, y: p.y, a: DIR_ANGLE[f.dir], s: this.L.cell * 0.9, alpha: 1 };
      }
      case 'hold': {
        const p = this.holdPos(f.slot);
        return { x: p.x, y: p.y, a: -Math.PI / 2, s: this.holdFishSize(), alpha: 1 };
      }
      default: {
        const bv = this.bv.get(f.bowl);
        if (!bv) return null;
        return this.bowlFishPos(bv, f.slot, now);
      }
    }
  }

  // ---------- input helpers ----------

  hitTest(x, y) {
    const g = this.game;
    if (!g || !this.L.cell) return -1;
    const c = Math.floor((x - this.L.gx) / this.L.cell);
    const r = Math.floor((y - this.L.gy) / this.L.cell);
    if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) return -1;
    const v = g.cells[r * g.cols + c];
    return v >= 0 ? v : -1;
  }

  fishScreenPos(id) {
    const v = this.fv.get(id);
    return v ? { x: v.x, y: v.y, size: v.s } : null;
  }

  holdRowRect() {
    const L = this.L;
    const w = L.holdSpacing * (this.game?.holdSize || 5);
    return { x: L.x0 + L.colW / 2 - w / 2, y: L.holdY - L.holdH / 2, w, h: L.holdH };
  }

  idleDelay() {
    return Math.max(0, this.busyUntil - performance.now());
  }

  _busy(t) {
    if (t > this.busyUntil) this.busyUntil = t;
  }

  // ---------- event handling ----------

  handle(events) {
    const g = this.game;
    if (!g) return;
    const now = performance.now();
    const arrival = new Map();
    for (const ev of events) {
      switch (ev.type) {
        case 'exit':
        case 'scoop': {
          const end = this._startExit(ev, now);
          arrival.set(ev.id, end);
          this._busy(end);
          break;
        }
        case 'toBowl': {
          const bv = this.bv.get(ev.bowlId);
          const v = this.fv.get(ev.id);
          let end = arrival.get(ev.id) ?? now;
          if (bv && v.anim) {
            const minEnd = bv.arriveAt + bv.arriveDur + 80;
            if (end < minEnd) {
              v.anim.d2 += minEnd - end;
              end = minEnd;
            }
          }
          if (bv) bv.readyAt = Math.max(bv.readyAt, end);
          arrival.set(ev.id, end);
          this._busy(end);
          break;
        }
        case 'bowlDone': {
          const bv = this.bv.get(ev.bowlId);
          if (bv) {
            bv.departAt = Math.max(bv.readyAt, bv.arriveAt + bv.arriveDur) + 110;
            this.slotFreeAt[ev.k] = bv.departAt + 150;
            this._busy(bv.departAt + bv.departDur);
          }
          break;
        }
        case 'bowlArrive': {
          const at = Math.max(now, this.slotFreeAt[ev.k] || 0);
          this._addBowl(ev.bowlId, ev.k, at, 380);
          this._busy(at + 380);
          break;
        }
        case 'holdToBowl': {
          const bv = this.bv.get(ev.bowlId);
          const v = this.fv.get(ev.id);
          if (!bv || !v) break;
          if (v.anim && v.anim.type === 'exit') {
            const minEnd = bv.arriveAt + bv.arriveDur + 80;
            const end = this._animEnd(v.anim);
            if (end < minEnd) v.anim.d2 += minEnd - end;
            bv.readyAt = Math.max(bv.readyAt, end, minEnd);
          } else {
            const start = Math.max(bv.arriveAt + 200, v.anim ? this._animEnd(v.anim) : 0);
            const hp = this.holdPos(ev.fromSlot);
            v.anim = { type: 'move', t0: start, dur: 400, sx: hp.x, sy: hp.y, sa: -Math.PI / 2, ss: this.holdFishSize() };
            bv.readyAt = Math.max(bv.readyAt, start + 400);
          }
          this._busy(bv.readyAt);
          break;
        }
        case 'bump': {
          const v = this.fv.get(ev.id);
          const f = g.fish[ev.id];
          if (v) v.fx = { type: 'bump', t0: now, dur: 300, dx: DC[f.dir], dy: DR[f.dir], amp: this.L.cell * Math.min(0.38, ev.dist - 0.55) };
          const b = this.fv.get(ev.blockerId);
          if (b) b.fx = { type: 'shake', t0: now + 110, dur: 260, amp: this.L.cell * 0.06 };
          else if (ev.blockerId === -2) {
            // stone: small dust ripple at the stone
            const f2 = g.fish[ev.id];
            const [r, c] = g.rc(f2.cell);
            const cell = (r + DR[f2.dir] * ev.dist) * g.cols + (c + DC[f2.dir] * ev.dist);
            const p = this.cellCenter(cell);
            this._ring(p.x, p.y, this.L.cell * 0.3, 'rgba(255,255,255,.7)', now + 110);
          }
          break;
        }
        case 'frozen': {
          const v = this.fv.get(ev.id);
          if (v) v.fx = { type: 'shake', t0: now, dur: 300, amp: this.L.cell * 0.07 };
          break;
        }
        case 'spin':
          for (const id of ev.ids) {
            const v = this.fv.get(id);
            if (v) this._ring(v.x, v.y, this.L.cell * 0.3, 'rgba(214,196,255,.85)', now + 120, 420);
          }
          break;
        case 'thaw':
        case 'reveal': {
          const v = this.fv.get(ev.id);
          if (v) {
            v.pop = { t0: now + 150, dur: 380, kind: 'pop' };
            this._sparkle(v.x, v.y, ev.type === 'thaw' ? '#d9f3ff' : '#ffffff', 8, now + 150);
          }
          break;
        }
        case 'noRoom': {
          const v = this.fv.get(ev.id);
          const f = g.fish[ev.id];
          if (v) v.fx = { type: 'bump', t0: now, dur: 420, dx: DC[f.dir], dy: DR[f.dir], amp: this.L.cell * 0.45 };
          this.flashHoldAt = now;
          break;
        }
        case 'slots':
          this.layoutHold();
          for (let i = 0; i < g.holdSize; i++) {
            const p = this.holdPos(i);
            if (i >= g.holdSize - ev.n) this._sparkle(p.x, p.y, '#bff7c4', 8, now);
          }
          break;
        case 'win':
          this.winFxAt = Math.max(now, this.busyUntil) + 100;
          break;
      }
    }
  }

  _startExit(ev, now) {
    const v = this.fv.get(ev.id);
    const cell = this.L.cell;
    const scoop = ev.type === 'scoop';
    const d1 = scoop ? 260 : Math.min(460, 110 + ev.dist * 60);
    const ex = scoop ? v.x : v.x + DC[ev.dir] * (ev.dist + 0.2) * cell;
    const ey = scoop ? v.y - cell * 0.7 : v.y + DR[ev.dir] * (ev.dist + 0.2) * cell;
    v.anim = { type: 'exit', t0: now, d1, d2: 440, sx: v.x, sy: v.y, ex, ey, sa: v.a, ss: v.s, dir: ev.dir, scoop, splashed: false };
    if (scoop) this._ring(v.x, v.y, cell * 0.35, 'rgba(255,255,255,.8)', now);
    return now + d1 + 440;
  }

  _animEnd(a) {
    return a.type === 'exit' ? a.t0 + a.d1 + a.d2 : a.t0 + a.dur;
  }

  // ---------- particles ----------

  _ring(x, y, r0, color, t0 = performance.now(), dur = 600) {
    this.particles.push({ kind: 'ring', x, y, r0, color, t0, dur });
  }

  _sparkle(x, y, color, n, t0 = performance.now()) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.4;
      const sp = 60 + Math.random() * 90;
      this.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, t0, dur: 520 + Math.random() * 200, r: 2 + Math.random() * 2.5 });
    }
  }

  _splash(x, y, color, t0) {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const sp = 70 + Math.random() * 80;
      this.particles.push({ kind: 'drop', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, t0, dur: 480, r: 1.8 + Math.random() * 2 });
    }
    this._ring(x, y, this.L.cell * 0.25, 'rgba(255,255,255,.75)', t0, 520);
  }

  confetti() {
    const now = performance.now();
    const colors = KOI_COLORS.map((c) => c.fill);
    for (let i = 0; i < 90; i++) {
      this.particles.push({
        kind: 'confetti', x: this.W * Math.random(), y: -20 - Math.random() * this.H * 0.3,
        vx: (Math.random() - 0.5) * 60, vy: 120 + Math.random() * 140, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
        color: colors[i % colors.length], t0: now + Math.random() * 300, dur: 2600, w: 6 + Math.random() * 5, h: 3 + Math.random() * 3,
      });
    }
  }

  // ---------- attract mode (home screen) ----------

  _initAttract() {
    this.attract = [];
    const n = Math.max(6, Math.round((this.W * this.H) / 60000));
    for (let i = 0; i < n; i++) {
      this.attract.push({
        x: Math.random() * this.W, y: Math.random() * this.H, a: Math.random() * TAU,
        sp: 22 + Math.random() * 22, color: i % 8, phase: Math.random() * TAU, wob: Math.random() * TAU,
        size: 54 + Math.random() * 26,
      });
    }
  }

  _updateAttract(dt, now) {
    for (const k of this.attract) {
      k.wob += dt * 0.6;
      k.a += Math.sin(k.wob + k.phase) * dt * 0.5;
      const m = 60;
      const cx = this.W / 2 - k.x;
      const cy = this.H / 2 - k.y;
      if (k.x < m || k.x > this.W - m || k.y < m || k.y > this.H - m) {
        k.a += angleDelta(k.a, Math.atan2(cy, cx)) * dt * 1.6;
      }
      k.x += Math.cos(k.a) * k.sp * dt;
      k.y += Math.sin(k.a) * k.sp * dt;
      k.phase += dt * 5;
    }
  }

  // ---------- main loop ----------

  _loop(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    try {
      this._frame(now, dt);
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame(this._loop);
  }

  _frame(now, dt) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    this._drawAmbient(now, dt, false);
    if (!this.game) {
      this._drawAttractPond(now, dt);
    } else {
      this._drawBowlRow(now);
      this._drawHoldRow(now);
      this._drawPond(now);
      this._drawFish(now, dt);
    }
    this._drawParticles(now);
    this._drawAmbient(now, dt, true);
    if (this.winFxAt && now >= this.winFxAt) {
      this.winFxAt = 0;
      this.confetti();
    }
  }

  _drawAttractPond(now, dt) {
    const ctx = this.ctx;
    const t = this.theme;
    const m = 14;
    ctx.save();
    roundRect(ctx, m, m, this.W - m * 2, this.H - m * 2, 36);
    const g = ctx.createLinearGradient(0, 0, 0, this.H);
    g.addColorStop(0, t.water[0]);
    g.addColorStop(1, t.water[1]);
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.clip();
    this._caustics(now, 0, 0, this.W, this.H);
    this._updateAttract(dt, now);
    for (const k of this.attract) drawKoi(ctx, k.x, k.y, k.size, k.a, k.color, { phase: k.phase, swim: true, seed: k.color + 3 });
    // floating lily pads
    for (let i = 0; i < 5; i++) {
      const x = (this.W * (0.15 + i * 0.19) + Math.sin(now / 4000 + i) * 10) % this.W;
      const y = this.H * (i % 2 ? 0.2 : 0.82) + Math.cos(now / 5000 + i) * 8;
      drawLilyPad(ctx, x, y, 26 + (i % 3) * 8, i + now / 20000, { alpha: 0.95 });
    }
    ctx.restore();
  }

  _caustics(now, x, y, w, h) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const cx = x + w * (0.5 + 0.42 * Math.sin(now / (5200 + i * 900) + i * 1.7));
      const cy = y + h * (0.5 + 0.42 * Math.cos(now / (6100 + i * 700) + i * 2.3));
      const r = Math.max(w, h) * (0.18 + (i % 3) * 0.05);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.10)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  _drawBowlRow(now) {
    const ctx = this.ctx;
    const g = this.game;
    const L = this.L;
    // shelf
    ctx.save();
    ctx.fillStyle = this.theme.dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.28)';
    roundRect(ctx, L.x0 + 10, L.top + 2, L.colW - 20, L.bowlH - 4, 22);
    ctx.fill();
    ctx.restore();

    // queue preview
    const prev = g.queuePreview(2);
    const mini = L.bowlR * 0.4;
    ctx.save();
    ctx.fillStyle = this.theme.dark ? 'rgba(255,255,255,.75)' : 'rgba(20,60,55,.65)';
    ctx.font = `700 ${Math.round(clamp(mini * 0.62, 10, 13))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('NEXT', L.queueX, L.bowlY - mini * 2.35);
    ctx.restore();
    prev.forEach((color, i) => {
      drawBowl(ctx, L.queueX, L.bowlY - mini * 1.1 + i * mini * 2.3, mini, color, { alpha: i ? 0.6 : 0.95, symbol: this.colorblind });
    });
    if (!prev.length) {
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = this.theme.dark ? '#fff' : '#1b4a44';
      ctx.font = `700 ${Math.round(mini * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('—', L.queueX, L.bowlY + mini * 0.3);
      ctx.restore();
    }
    const more = g.bowlsRemaining() - prev.length;
    if (more > 0) {
      ctx.save();
      ctx.fillStyle = this.theme.dark ? 'rgba(255,255,255,.7)' : 'rgba(20,60,55,.6)';
      ctx.font = `700 ${Math.round(clamp(mini * 0.6, 10, 12))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`+${more}`, L.queueX, L.bowlY + mini * 2.6);
      ctx.restore();
    }

    // active and departing bowls
    for (const [id, bv] of this.bv) {
      const st = this.bowlState(bv, now);
      bv.st = st;
      if (st.phase === 'gone') {
        this.bv.delete(id);
        continue;
      }
      if (st.phase === 'pending') continue;
      if (st.phase === 'depart' && !bv.sparkled) {
        bv.sparkled = true;
        this._sparkle(st.x, st.y, KOI_COLORS[bv.color].fill, 14, now);
        this._sparkle(st.x, st.y, '#fff7c2', 8, now);
        this.onBowlDepart?.(bv);
      }
      const filled = g.bowls[id].count;
      drawBowl(ctx, st.x, st.y, L.bowlR, bv.color, { scale: st.scale, alpha: st.alpha, symbol: this.colorblind, filled: st.phase === 'idle' || st.phase === 'arrive' ? Math.min(filled, this._landedCount(id, now)) : 3 });
    }
  }

  _landedCount(bowlId, now) {
    let n = 0;
    for (const f of this.game.fish) {
      if (f.bowl !== bowlId) continue;
      const v = this.fv.get(f.id);
      if (v && !v.anim) n++;
    }
    return n;
  }

  _drawHoldRow(now) {
    const ctx = this.ctx;
    const g = this.game;
    const L = this.L;
    const rect = this.holdRowRect();
    ctx.save();
    roundRect(ctx, rect.x - 10, rect.y + 4, rect.w + 20, rect.h - 8, (rect.h - 8) / 2);
    ctx.fillStyle = this.theme.water[1];
    ctx.globalAlpha = 0.45;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = this.theme.rim;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    const free = g.holdFree();
    const flash = clamp01(1 - (now - this.flashHoldAt) / 900);
    const pulse = (Math.sin(now / 160) + 1) / 2;
    for (let i = 0; i < g.holdSize; i++) {
      const p = this.holdPos(i);
      const empty = g.hold[i] < 0;
      let warn = 0;
      if (flash > 0) warn = flash * (0.6 + pulse * 0.4);
      else if (g.status === 'playing' && free <= 1 && empty) warn = 0.35 + pulse * 0.4;
      drawLilyPad(ctx, p.x, p.y, L.holdR, 0.6 + i * 1.3, { warn: warn > 0.05 ? warn : 0, alpha: empty ? 0.75 : 1 });
    }
  }

  _drawPond(now) {
    const ctx = this.ctx;
    const g = this.game;
    const L = this.L;
    const t = this.theme;
    const pad = L.cell * 0.28;
    const x = L.gx - pad;
    const y = L.gy - pad;
    const w = L.gridW + pad * 2;
    const h = L.gridH + pad * 2;
    const r = L.cell * 0.5;
    ctx.save();
    ctx.fillStyle = 'rgba(0,30,30,.18)';
    roundRect(ctx, x - 6, y + 2, w + 12, h + 14, r + 8);
    ctx.fill();
    roundRect(ctx, x - 7, y - 7, w + 14, h + 14, r + 7);
    ctx.fillStyle = t.rim;
    ctx.fill();
    ctx.strokeStyle = t.rimDark;
    ctx.lineWidth = 2;
    ctx.stroke();
    roundRect(ctx, x, y, w, h, r);
    const wg = ctx.createLinearGradient(0, y, 0, y + h);
    wg.addColorStop(0, t.water[0]);
    wg.addColorStop(1, t.water[1]);
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.clip();
    this._caustics(now, x, y, w, h);
    // grid dots
    ctx.fillStyle = 'rgba(255,255,255,.13)';
    for (let rr = 0; rr < g.rows; rr++) {
      for (let cc = 0; cc < g.cols; cc++) {
        ctx.beginPath();
        ctx.arc(L.gx + (cc + 0.5) * L.cell, L.gy + (rr + 0.5) * L.cell, L.cell * 0.06, 0, TAU);
        ctx.fill();
      }
    }
    // inner shade along the top edge
    const sg = ctx.createLinearGradient(0, y, 0, y + L.cell * 0.6);
    sg.addColorStop(0, 'rgba(0,0,0,.18)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(x, y, w, L.cell * 0.6);
    ctx.restore();
    for (const s of this.game.level.stones) {
      const p = this.cellCenter(s);
      drawStone(ctx, p.x, p.y, L.cell, s);
    }
  }

  _drawFish(now, dt) {
    const ctx = this.ctx;
    const g = this.game;
    const flying = [];
    const bowlFish = [];
    const k = 1 - Math.exp(-dt * 14);
    for (const f of g.fish) {
      const v = this.fv.get(f.id);
      if (!v) continue;
      const tgt = this._target(f, now);
      if (!tgt) {
        v.hidden = true;
        continue;
      }
      v.hidden = false;
      let lift = 0;
      let swim = false;
      let alpha = tgt.alpha ?? 1;
      if (v.anim) {
        const a = v.anim;
        if (a.type === 'exit') {
          const t = now - a.t0;
          if (t < a.d1) {
            const p = a.scoop ? easeOutCubic(t / a.d1) : easeIn(t / a.d1);
            v.x = lerp(a.sx, a.ex, p);
            v.y = lerp(a.sy, a.ey, p);
            v.a = a.scoop ? a.sa : DIR_ANGLE[a.dir];
            v.s = a.ss * (a.scoop ? 1 + 0.15 * p : 1);
            swim = true;
            lift = a.scoop ? p * 0.6 : 0;
            alpha = 1;
          } else {
            if (!a.splashed) {
              a.splashed = true;
              if (!a.scoop) this._splash(a.ex, a.ey, '#ffffff', now);
              this.onFishLeap?.();
            }
            const u = clamp01((t - a.d1) / a.d2);
            const e = easeInOut(u);
            const p0 = { x: a.ex, y: a.ey };
            const p2 = tgt;
            const p1 = { x: (p0.x + p2.x) / 2 + DC[a.dir] * this.L.cell * 0.8, y: Math.min(p0.y, p2.y) - this.L.cell * 1.3 };
            const om = 1 - e;
            v.x = om * om * p0.x + 2 * om * e * p1.x + e * e * p2.x;
            v.y = om * om * p0.y + 2 * om * e * p1.y + e * e * p2.y;
            const dx = 2 * om * (p1.x - p0.x) + 2 * e * (p2.x - p1.x);
            const dy = 2 * om * (p1.y - p0.y) + 2 * e * (p2.y - p1.y);
            if (Math.abs(dx) + Math.abs(dy) > 0.01) v.a = Math.atan2(dy, dx);
            if (u > 0.85) v.a = v.a + angleDelta(v.a, tgt.a) * ((u - 0.85) / 0.15);
            v.s = lerp(a.ss * (a.scoop ? 1.15 : 1), tgt.s, e);
            lift = Math.sin(u * Math.PI);
            swim = true;
            alpha = u > 0.9 ? lerp(1, tgt.alpha ?? 1, (u - 0.9) / 0.1) : 1;
            if (u >= 1) {
              v.anim = null;
              this._ring(tgt.x, tgt.y, tgt.s * 0.35, 'rgba(255,255,255,.8)', now, 450);
              this.onFishLand?.(f);
            }
          }
          flying.push([f, v, lift, swim, alpha]);
          continue;
        } else if (a.type === 'move') {
          if (now < a.t0) {
            v.x = a.sx;
            v.y = a.sy;
            v.a = a.sa;
            v.s = a.ss;
            alpha = 1;
          } else {
            const u = clamp01((now - a.t0) / a.dur);
            const e = easeInOut(u);
            const p1 = { x: (a.sx + tgt.x) / 2, y: Math.min(a.sy, tgt.y) - this.L.cell * 0.9 };
            const om = 1 - e;
            v.x = om * om * a.sx + 2 * om * e * p1.x + e * e * tgt.x;
            v.y = om * om * a.sy + 2 * om * e * p1.y + e * e * tgt.y;
            const dx = 2 * om * (p1.x - a.sx) + 2 * e * (tgt.x - p1.x);
            const dy = 2 * om * (p1.y - a.sy) + 2 * e * (tgt.y - p1.y);
            if (Math.abs(dx) + Math.abs(dy) > 0.01) v.a = Math.atan2(dy, dx);
            v.s = lerp(a.ss, tgt.s, e);
            lift = Math.sin(u * Math.PI);
            swim = true;
            alpha = 1;
            if (u >= 1) {
              v.anim = null;
              this._ring(tgt.x, tgt.y, tgt.s * 0.35, 'rgba(255,255,255,.8)', now, 450);
              this.onFishLand?.(f);
            }
            flying.push([f, v, lift, swim, alpha]);
            continue;
          }
        }
      } else {
        v.x += (tgt.x - v.x) * k;
        v.y += (tgt.y - v.y) * k;
        if (f.loc === 'bowl' || f.loc === 'done') {
          v.x = tgt.x;
          v.y = tgt.y;
          v.a = tgt.a;
          swim = true;
        } else v.a += angleDelta(v.a, tgt.a) * k;
        v.s += (tgt.s - v.s) * k;
      }
      v.phase += dt * (swim ? 9 : 3.2);
      if (f.loc === 'bowl' || f.loc === 'done') bowlFish.push([f, v, 0, true, alpha]);
      else this._drawOneFish(f, v, now, 0, swim, alpha);
    }
    for (const [f, v, lift, swim, alpha] of bowlFish) this._drawOneFish(f, v, now, lift, swim, alpha);
    for (const [f, v, lift, swim, alpha] of flying) {
      v.phase += dt * 10;
      this._drawOneFish(f, v, now, lift, swim, alpha);
    }
  }

  _drawOneFish(f, v, now, lift, swim, alpha) {
    const ctx = this.ctx;
    let x = v.x;
    let y = v.y;
    let s = v.s;
    if (v.fx) {
      const t = (now - v.fx.t0) / v.fx.dur;
      if (t >= 1) v.fx = null;
      else if (t > 0) {
        if (v.fx.type === 'bump') {
          const o = Math.sin(t * Math.PI) * v.fx.amp;
          x += v.fx.dx * o;
          y += v.fx.dy * o;
        } else {
          x += Math.sin(t * 46) * v.fx.amp * (1 - t);
        }
      }
    }
    if (v.pop) {
      const t = (now - v.pop.t0) / v.pop.dur;
      if (t >= 1) v.pop = null;
      else if (v.pop.kind === 'in') s *= t <= 0 ? 0 : easeOutBack(clamp01(t));
      else if (t > 0) s *= 1 + Math.sin(t * Math.PI) * 0.22;
    }
    if (s <= 0.5) return;
    const mystery = f.loc === 'pond' && !f.revealed;
    if (this.scoopMode && f.loc === 'pond') {
      const pulse = (Math.sin(now / 180) + 1) / 2;
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.35 + pulse * 0.5})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, this.L.cell * 0.44, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    drawKoi(this.ctx, x, y, s, v.a, f.color, { phase: v.phase, swim, seed: f.id * 7 + 1, mystery, alpha, lift });
    if (f.loc === 'pond' && f.spin) drawSpin(ctx, x, y, this.L.cell, now, alpha);
    if (f.loc === 'pond' && f.ice > 0) drawIce(ctx, x, y, this.L.cell, f.ice, now);
    if (this.colorblind && !mystery && s > 14) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      drawSymbol(ctx, x, y, Math.max(4, s * 0.1), f.color);
      ctx.restore();
    }
  }

  _drawParticles(now) {
    const ctx = this.ctx;
    const keep = [];
    for (const p of this.particles) {
      const t = (now - p.t0) / p.dur;
      if (t >= 1) continue;
      keep.push(p);
      if (t < 0) continue;
      const sec = (now - p.t0) / 1000;
      ctx.save();
      switch (p.kind) {
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = 1 - t;
          ctx.lineWidth = 2.5 * (1 - t) + 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r0 * (1 + t * 1.6), 0, TAU);
          ctx.stroke();
          break;
        case 'spark':
        case 'drop': {
          const x = p.x + p.vx * sec;
          const y = p.y + p.vy * sec + (p.kind === 'drop' ? 260 * sec * sec : 30 * sec * sec);
          ctx.globalAlpha = 1 - t;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, p.r * (1 - t * 0.5), 0, TAU);
          ctx.fill();
          break;
        }
        case 'confetti': {
          const x = p.x + p.vx * sec + Math.sin(sec * 3 + p.rot) * 12;
          const y = p.y + p.vy * sec;
          ctx.translate(x, y);
          ctx.rotate(p.rot + p.vr * sec);
          ctx.globalAlpha = t > 0.8 ? (1 - t) / 0.2 : 1;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          break;
        }
      }
      ctx.restore();
    }
    this.particles = keep;
  }

  _drawAmbient(now, dt, front) {
    const t = this.theme;
    if (!t || this.reducedMotion) return;
    const want = t.particle === 'firefly' ? 16 : 12;
    if (!front) {
      while (this.ambient.length < want) this.ambient.push(this._newAmbient(true));
      return;
    }
    const ctx = this.ctx;
    for (let i = 0; i < this.ambient.length; i++) {
      const p = this.ambient[i];
      p.life += dt;
      ctx.save();
      if (t.particle === 'firefly') {
        p.x += Math.cos(p.a) * 14 * dt;
        p.y += Math.sin(p.a) * 14 * dt;
        p.a += Math.sin(now / 900 + p.seed) * dt;
        const glow = (Math.sin(now / 500 + p.seed * 9) + 1) / 2;
        const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 10);
        gr.addColorStop(0, `rgba(255,243,161,${0.5 + glow * 0.5})`);
        gr.addColorStop(1, 'rgba(255,243,161,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(p.x - 10, p.y - 10, 20, 20);
      } else {
        p.x += (p.vx + Math.sin(now / 700 + p.seed) * 12) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = t.particleColor;
        ctx.beginPath();
        if (t.particle === 'leaf') {
          ctx.moveTo(-7, 0);
          ctx.quadraticCurveTo(0, -6, 7, 0);
          ctx.quadraticCurveTo(0, 6, -7, 0);
        } else {
          ctx.ellipse(0, 0, 5, 3, 0, 0, TAU);
        }
        ctx.fill();
      }
      ctx.restore();
      if (p.y > this.H + 20 || p.x < -30 || p.x > this.W + 30 || p.y < -60 || p.life > 40) this.ambient[i] = this._newAmbient(false);
    }
  }

  _newAmbient(initial) {
    const t = this.theme;
    if (t.particle === 'firefly') {
      return { x: Math.random() * this.W, y: Math.random() * this.H, a: Math.random() * TAU, seed: Math.random() * 100, life: 0 };
    }
    return {
      x: Math.random() * this.W, y: initial ? Math.random() * this.H : -20,
      vx: 10 + Math.random() * 18, vy: 22 + Math.random() * 26, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 2,
      seed: Math.random() * 100, life: 0,
    };
  }
}
