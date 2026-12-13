// The Sanctuary pond: a calm garden scene, drawn on the game's canvas under the Sanctuary. Koi steer around the pond,
// come over when you tap the water, rush to food, and the light follows the real time of day
// (lanterns glow after dark). Only runs while the Sanctuary screen is open.

import { drawGenomeKoi, drawEggs } from './koiart.js';
import { offCanvas } from '../render/art.js';
import { DECOR, drawDecor, drawLight, decorHit } from './decor.js';
import { LEN_MIN, LEN_MAX, rarity } from './genetics.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function angleDelta(a, b) {
  return ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}
const MAX_ACTORS = 30;

function hash(n) {
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** 0 by day, 1 at night, ramping at dusk and dawn. */
export function nightAmount(h) {
  if (h >= 21 || h < 4.5) return 1;
  if (h >= 18.5) return (h - 18.5) / 2.5;
  if (h < 7) return 1 - (h - 4.5) / 2.5;
  return 0;
}
function duskAmount(h) {
  return clamp(Math.max(1 - Math.abs(h - 19) / 1.6, 1 - Math.abs(h - 6.2) / 1.3), 0, 1);
}

export class PondScene {
  /**
   * @param {HTMLCanvasElement} canvas the game's own canvas, which the pond borrows while it is
   *   shown (the game holds still then). A canvas of its own, made ready only as the pond first
   *   showed, was drawn in the phone's memory once the ads had started (their pages share the
   *   game's browser): 30 to 48 frames a second. The game's is on the graphics chip from launch
   *   on, as it is drawn from the start. Taps come to the pond's own element (see sanctuaryui).
   * @param {{ koi: () => object[], eggs: () => object[], decor: () => object[], lengthOf: (k) => number,
   *           onEat?: (koiId) => void }} src
   */
  constructor(canvas, src) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.src = src;
    this.actors = new Map();
    this.pellets = [];
    this.fx = [];
    this.leaves = [];
    this.running = false;
    this.insets = { top: 70, bottom: 110 };
    this.decorMode = false;
    this.selected = -1;
    this.drag = null;
    this.lastActive = 0;
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.hourOverride = Number(new URLSearchParams(location.search).get('hour')) || null;
    this._loop = this._loop.bind(this);
    this._onResize = () => this.resize();
    // the garden's picture is made now, at launch, when it is surely kept on the graphics chip
    this._fit();
  }

  /** Sizes the garden's picture as the canvas is (which the game sizes), only if that changed; returns the sharpness. */
  _fit() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.bg ||= offCanvas();
    if (this.bg.width !== w || this.bg.height !== h) {
      this.bg.width = w;
      this.bg.height = h;
    }
    return w / (window.innerWidth || 1);
  }

  // ---------- lifecycle ----------

  start() {
    if (this.running) return;
    this.running = true;
    window.addEventListener('resize', this._onResize);
    this.resize();
    this.sync(true);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this._loop);
    // drawn at once: the canvas still shows the game's last picture
    try {
      this._update(0, this.last);
      this._draw(this.last, 0);
    } catch (e) {
      console.error(e);
    }
  }

  /**
   * One frame drawn without starting, while the title covers the screen (see prewarmSanctuary):
   * the garden's picture is painted and the phone's graphics programs for the pond are made, a
   * 0.1 s stall of the first opening otherwise. The game draws over it at its next frame.
   */
  paintOnce() {
    if (this.running) return;
    this.resize();
    this.sync(true);
    const now = performance.now();
    this._update(0, now);
    this._draw(now, 0);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this._onResize);
    this.pellets = [];
    this.fx = [];
  }

  setInsets(top, bottom) {
    this.insets = { top, bottom };
    if (this.running) this.resize();
  }

  resize() {
    const dpr = this._fit();
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.dpr = dpr;
    this.W = W;
    this.H = H;
    const top = this.insets.top;
    const bottom = this.insets.bottom;
    const availH = H - top - bottom;
    this.cx = W / 2;
    this.cy = top + availH / 2;
    this.ry = availH * 0.47;
    this.rx = Math.min(W * 0.46, this.ry * 1.7);
    this.R = Math.min(this.rx, this.ry);
    this.U = this.R * 0.34; // decoration size unit
    // the garden is painted again only when the pond's shape or size changed
    const key = `${this.canvas.width}x${this.canvas.height}|${top}|${bottom}`;
    if (this.bgKey !== key) {
      this.bgKey = key;
      this._buildBackground();
    }
    // keep koi inside the new pond
    for (const a of this.actors.values()) {
      if (!this._inside(a.x, a.y, 0.8)) {
        a.x = this.cx + (Math.random() - 0.5) * this.rx * 0.6;
        a.y = this.cy + (Math.random() - 0.5) * this.ry * 0.6;
      }
    }
  }

  // ---------- geometry ----------

  _edge(t) {
    return 1 + 0.035 * Math.sin(3 * t + 0.7) + 0.025 * Math.sin(5 * t + 2.1) + 0.02 * Math.sin(2 * t);
  }

  _pondPath(ctx, scale = 1) {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const t = (i / 72) * TAU;
      const m = this._edge(t) * scale;
      const x = this.cx + Math.cos(t) * this.rx * m;
      const y = this.cy + Math.sin(t) * this.ry * m;
      if (!i) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  _inside(x, y, k = 0.8) {
    const dx = (x - this.cx) / this.rx;
    const dy = (y - this.cy) / this.ry;
    return dx * dx + dy * dy < k * k;
  }

  /** Screen position of a decoration stored in pond-relative units. */
  decorPos(d) {
    return { x: this.cx + d.u * this.rx, y: this.cy + d.v * this.ry };
  }

  koiPx(lenCm) {
    const f = clamp((lenCm - LEN_MIN) / (LEN_MAX - LEN_MIN), 0, 1);
    return this.R * (0.18 + 0.42 * f);
  }

  // ---------- background (drawn once per resize) ----------

  _buildBackground() {
    // (sized by _fit; the garden below covers all of it)
    const ctx = this.bg.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const W = this.W;
    const H = this.H;
    // garden
    const gg = ctx.createLinearGradient(0, 0, 0, H);
    gg.addColorStop(0, '#8cc277');
    gg.addColorStop(1, '#4e8b4b');
    ctx.fillStyle = gg;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 160; i++) {
      const x = hash(i * 3 + 1) * W;
      const y = hash(i * 7 + 2) * H;
      ctx.fillStyle = i % 3 ? 'rgba(40,90,40,0.12)' : 'rgba(255,255,220,0.08)';
      ctx.beginPath();
      ctx.ellipse(x, y, 10 + hash(i) * 30, 6 + hash(i + 9) * 16, hash(i + 4) * 3, 0, TAU);
      ctx.fill();
    }
    // grass tufts
    ctx.strokeStyle = 'rgba(40,96,42,0.5)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 220; i++) {
      const x = hash(i * 11 + 5) * W;
      const y = hash(i * 13 + 6) * H;
      if (this._inside(x, y, 1.12)) continue;
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(x + k * 2, y);
        ctx.lineTo(x + k * 4, y - 6 - hash(i + k) * 6);
      }
      ctx.stroke();
    }
    // little flowers in the grass
    const fl = ['#fff6e8', '#ffd1e3', '#fff2a8', '#d6c4ff'];
    for (let i = 0; i < 40; i++) {
      const x = hash(i * 17 + 3) * W;
      const y = hash(i * 19 + 8) * H;
      if (this._inside(x, y, 1.14)) continue;
      ctx.fillStyle = fl[i % 4];
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, 2, 0, TAU);
        ctx.fill();
      }
    }
    // damp earth around the water
    ctx.fillStyle = 'rgba(52,70,44,0.55)';
    this._pondPath(ctx, 1.06);
    ctx.fill();
    // water: shallow at the edge, deep in the middle
    this._pondPath(ctx);
    const wg = ctx.createRadialGradient(this.cx, this.cy, this.R * 0.1, this.cx, this.cy, Math.max(this.rx, this.ry));
    wg.addColorStop(0, '#1c6676');
    wg.addColorStop(0.65, '#2a8592');
    wg.addColorStop(1, '#58b8b4');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.save();
    this._pondPath(ctx);
    ctx.clip();
    // pond bed pebbles
    for (let i = 0; i < 90; i++) {
      const t = hash(i * 23 + 1) * TAU;
      const r = Math.sqrt(hash(i * 29 + 4)) * 0.95;
      const x = this.cx + Math.cos(t) * this.rx * r;
      const y = this.cy + Math.sin(t) * this.ry * r;
      ctx.fillStyle = `rgba(${200 + hash(i) * 40},${210 + hash(i + 1) * 30},${190},${0.05 + (1 - r) * 0.03 + r * 0.06})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + hash(i + 2) * 7, 2 + hash(i + 3) * 5, hash(i + 5) * 3, 0, TAU);
      ctx.fill();
    }
    // weed along the edges
    for (let i = 0; i < 26; i++) {
      const t = hash(i * 31 + 7) * TAU;
      const m = this._edge(t) * 0.93;
      const x = this.cx + Math.cos(t) * this.rx * m;
      const y = this.cy + Math.sin(t) * this.ry * m;
      ctx.fillStyle = 'rgba(46,110,70,0.35)';
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + hash(i) * 14, 4 + hash(i + 1) * 6, t + Math.PI / 2, 0, TAU);
      ctx.fill();
    }
    // the bank casts a soft shadow into the water
    ctx.lineWidth = this.R * 0.12;
    ctx.strokeStyle = 'rgba(8,40,48,0.32)';
    this._pondPath(ctx);
    ctx.stroke();
    ctx.restore();
    // rim stones
    const n = Math.round((Math.PI * (this.rx + this.ry)) / 24);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU + hash(i) * 0.05;
      const m = this._edge(t) * (1.0 + hash(i * 3) * 0.035);
      const x = this.cx + Math.cos(t) * this.rx * m;
      const y = this.cy + Math.sin(t) * this.ry * m;
      const r = 9 + hash(i * 5 + 1) * 9;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.ellipse(x + 2, y + 3, r, r * 0.78, t, 0, TAU);
      ctx.fill();
      const sg = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      const l = 175 + hash(i * 7) * 40;
      sg.addColorStop(0, `rgb(${l},${l + 4},${l - 6})`);
      sg.addColorStop(1, `rgb(${l - 80},${l - 74},${l - 84})`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.78, t, 0, TAU);
      ctx.fill();
      if (hash(i * 9) < 0.35) {
        ctx.fillStyle = 'rgba(96,150,70,0.55)';
        ctx.beginPath();
        ctx.ellipse(x + r * 0.3, y + r * 0.2, r * 0.45, r * 0.25, t, 0, TAU);
        ctx.fill();
      }
    }
  }

  // ---------- koi actors ----------

  /** Matches the swimming koi to the saved ones (new koi splash in). */
  sync(initial = false) {
    const all = this.src.koi();
    let list = all;
    if (all.length > MAX_ACTORS) {
      const ranked = [...all].sort((a, b) => rarity(b.g) - rarity(a.g) || b.born - a.born);
      list = ranked.slice(0, MAX_ACTORS);
    }
    const ids = new Set(list.map((k) => k.id));
    for (const id of [...this.actors.keys()]) if (!ids.has(id)) this.actors.delete(id);
    for (const k of list) {
      let a = this.actors.get(k.id);
      if (!a) {
        const t = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * 0.6;
        a = {
          id: k.id, k,
          x: this.cx + Math.cos(t) * this.rx * r,
          y: this.cy + Math.sin(t) * this.ry * r,
          a: Math.random() * TAU, phase: Math.random() * TAU, wob: Math.random() * TAU,
          sp: 0, bend: 0, tx: 0, ty: 0, retarget: 0, curious: 0, depth: Math.random(),
        };
        this.actors.set(k.id, a);
        if (!initial) this.splash(a.x, a.y, 1.4);
      }
      a.k = k;
    }
  }

  splash(x, y, big = 1) {
    const now = performance.now();
    for (let i = 0; i < 3; i++) this.fx.push({ kind: 'ring', x, y, r0: 6 * big, t0: now + i * 120, dur: 900 + i * 200 });
    this.lastActive = now;
  }

  /** Koi nearby turn toward a tapped spot, as real koi do when they expect food. */
  attract(x, y, radius = this.R * 0.7, seconds = 2.6) {
    for (const a of this.actors.values()) {
      if (Math.hypot(a.x - x, a.y - y) < radius) {
        a.tx = x + (Math.random() - 0.5) * 20;
        a.ty = y + (Math.random() - 0.5) * 20;
        a.curious = seconds;
      }
    }
  }

  dropFood(x, y, n = 6) {
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const t = Math.random() * TAU;
      const r = 6 + Math.random() * 22;
      this.pellets.push({ x: x + Math.cos(t) * r, y: y + Math.sin(t) * r, t0: now + i * 40, life: 30000 });
    }
    this.splash(x, y, 0.8);
    this.attract(x, y, this.R * 2, 6);
  }

  _update(dt, now) {
    const lengthOf = this.src.lengthOf;
    const alive = this.pellets.filter((p) => now >= p.t0);
    for (const a of this.actors.values()) {
      const L = this.koiPx(lengthOf(a.k));
      a.L += ((a.L ?? L) === L ? 0 : (L - a.L) * Math.min(1, dt * 2)) || 0;
      a.L = a.L || L;
      const headX = a.x + Math.cos(a.a) * a.L * 0.42;
      const headY = a.y + Math.sin(a.a) * a.L * 0.42;
      // food first
      let food = null;
      let best = this.R * 1.6;
      for (const p of alive) {
        const d = Math.hypot(p.x - headX, p.y - headY);
        if (d < best) {
          best = d;
          food = p;
        }
      }
      let speedK = 1;
      if (food) {
        a.tx = food.x;
        a.ty = food.y;
        speedK = 2.2;
        if (best < Math.max(5, a.L * 0.14)) {
          food.eaten = true;
          this.fx.push({ kind: 'ring', x: food.x, y: food.y, r0: 3, t0: now, dur: 500 });
          this.fx.push({ kind: 'spark', x: food.x, y: food.y, t0: now, dur: 600 });
          this.src.onEat?.(a.id);
        }
      } else if (a.curious > 0) {
        a.curious -= dt;
        speedK = 1.7;
      } else {
        a.retarget -= dt;
        if (a.retarget <= 0 || Math.hypot(a.tx - a.x, a.ty - a.y) < a.L * 0.5) {
          const t = Math.random() * TAU;
          const r = Math.sqrt(Math.random()) * 0.68;
          a.tx = this.cx + Math.cos(t) * this.rx * r;
          a.ty = this.cy + Math.sin(t) * this.ry * r;
          a.retarget = 4 + Math.random() * 6;
        }
      }
      // steering: toward the target, away from the bank and from close neighbours
      let want = Math.atan2(a.ty - a.y, a.tx - a.x);
      if (!this._inside(headX, headY, 0.84)) want = Math.atan2(this.cy - a.y, this.cx - a.x);
      for (const b of this.actors.values()) {
        if (b === a) continue;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        const min = (a.L + (b.L || a.L)) * 0.32;
        if (d < min && d > 0.01) want += angleDelta(want, Math.atan2(dy, dx)) * 0.25 * (1 - d / min);
      }
      const turn = angleDelta(a.a, want);
      const maxTurn = (speedK > 1 ? 2.4 : 1.1) * dt;
      a.a += clamp(turn, -maxTurn, maxTurn);
      a.bend += (clamp(-turn * 0.18, -0.16, 0.16) - a.bend) * Math.min(1, dt * 4);
      a.wob += dt;
      const target = a.L * (0.34 + 0.14 * Math.sin(a.wob * 0.7 + a.id)) * speedK;
      a.sp += (target - a.sp) * Math.min(1, dt * 2);
      a.x += Math.cos(a.a) * a.sp * dt;
      a.y += Math.sin(a.a) * a.sp * dt;
      a.phase += dt * (3.2 + (a.sp / a.L) * 7);
      a.depth = 0.5 + 0.5 * Math.sin(a.wob * 0.11 + a.id * 1.7);
    }
    this.pellets = this.pellets.filter((p) => !p.eaten && now - p.t0 < p.life);
    if (this.pellets.length) this.lastActive = now;
  }

  // ---------- input ----------

  /** What is under a tap: a koi, an egg, a decoration (in decorate mode) or water. */
  hit(x, y) {
    if (this.decorMode) {
      const list = this.src.decor();
      for (let i = list.length - 1; i >= 0; i--) {
        const p = this.decorPos(list[i]);
        const h = decorHit(list[i].type, p.x, p.y, this.U);
        if (Math.hypot(x - h.x, y - h.y) < h.r) return { type: 'decor', index: i };
      }
      return { type: 'none' };
    }
    const eggs = this.src.eggs();
    for (let i = 0; i < eggs.length; i++) {
      const p = this.eggPos(i);
      if (Math.hypot(x - p.x, y - p.y) < this.R * 0.13 + 8) return { type: 'egg', id: eggs[i].id };
    }
    const order = [...this.actors.values()].sort((a, b) => b.depth - a.depth);
    let bestA = null;
    let best = Infinity;
    for (const a of order) {
      const d = Math.hypot(x - a.x, y - a.y);
      const r = Math.max(22, a.L * 0.5);
      if (d < r && d < best) {
        best = d;
        bestA = a;
      }
    }
    if (bestA) return { type: 'koi', id: bestA.id };
    if (this._inside(x, y, 1)) return { type: 'water', x, y };
    return { type: 'ground', x, y };
  }

  eggPos(i) {
    const t = 2.35 + i * 0.32;
    return { x: this.cx + Math.cos(t) * this.rx * 0.74, y: this.cy + Math.sin(t) * this.ry * 0.74 };
  }

  beginDrag(index, x, y) {
    const d = this.src.decor()[index];
    const p = this.decorPos(d);
    this.drag = { index, ox: p.x - x, oy: p.y - y };
    this.selected = index;
    this.lastActive = performance.now();
  }

  moveDrag(x, y) {
    if (!this.drag) return;
    const d = this.src.decor()[this.drag.index];
    d.u = clamp((x + this.drag.ox - this.cx) / this.rx, -(this.cx - 16) / this.rx, (this.W - this.cx - 16) / this.rx);
    d.v = clamp((y + this.drag.oy - this.cy) / this.ry, -(this.cy - this.insets.top) / this.ry, (this.H - this.insets.bottom - this.cy) / this.ry);
    this.lastActive = performance.now();
  }

  endDrag() {
    const was = this.drag;
    this.drag = null;
    return was;
  }

  // ---------- drawing ----------

  _loop(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this._loop);
    // A calm scene doesn't need 60 frames a second: drop to 30 when nobody is touching it. Never
    // more than 60 (a 120 Hz screen draws every other frame).
    const idle = now - this.lastActive > 4000 && !this.drag && !this.pellets.length;
    if (now - this.last < (idle ? 30 : 10)) return;
    const dt = Math.min(0.06, (now - this.last) / 1000);
    this.last = now;
    try {
      this._update(dt, now);
      this._draw(now, dt);
    } catch (e) {
      console.error(e);
    }
  }

  _hour() {
    if (this.hourOverride != null) return this.hourOverride;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  }

  /** One frame, leaving the canvas's settings as the game left them (it is the game's canvas). */
  _draw(now, dt) {
    const ctx = this.ctx;
    ctx.save();
    try {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      this._paint(now, dt);
    } finally {
      ctx.restore();
    }
  }

  _paint(now, dt) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.drawImage(this.bg, 0, 0, this.W, this.H);
    const hour = this._hour();
    const night = nightAmount(hour);
    const dusk = duskAmount(hour);
    const decor = this.src.decor();
    const U = this.U;

    // light dancing on the pond bed
    ctx.save();
    this._pondPath(ctx);
    ctx.clip();
    if (!this.reduced) {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 6; i++) {
        const x = this.cx + this.rx * 0.8 * Math.sin(now / (6000 + i * 900) + i * 1.7);
        const y = this.cy + this.ry * 0.8 * Math.cos(now / (7000 + i * 800) + i * 2.3);
        const r = this.R * (0.35 + (i % 3) * 0.12);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,255,240,${0.07 * (1 - night * 0.7)})`);
        g.addColorStop(1, 'rgba(255,255,240,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    for (const d of decor) if (DECOR[d.type]?.layer === 'floor') this._decor(ctx, d, now, night);
    // koi: deeper ones first, and a little faded by the water above them
    const actors = [...this.actors.values()].sort((a, b) => b.depth - a.depth);
    for (const a of actors) {
      drawGenomeKoi(ctx, a.k.g, a.x, a.y, a.L, a.a, {
        phase: a.phase, amp: 0.05 + clamp(a.sp / a.L, 0, 1) * 0.05, bend: a.bend, time: now, alpha: 1 - a.depth * 0.22,
      });
    }
    // eggs
    const eggs = this.src.eggs();
    eggs.forEach((e, i) => {
      const p = this.eggPos(i);
      const prog = clamp((Date.now() - e.laid) / (e.hatch - e.laid), 0, 1);
      ctx.fillStyle = 'rgba(70,140,70,0.85)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.R * 0.12, 0.3, TAU - 0.1);
      ctx.lineTo(p.x, p.y);
      ctx.fill();
      drawEggs(ctx, p.x, p.y, this.R * 0.07, e.g, prog, now);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.R * 0.12 + 5, -Math.PI / 2, -Math.PI / 2 + prog * TAU);
      ctx.stroke();
    });
    // food pellets
    for (const p of this.pellets) {
      if (now < p.t0) continue;
      const bob = Math.sin(now / 300 + p.x) * 0.6;
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.arc(p.x + 1.5, p.y + 2 + bob, 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#c98a3d';
      ctx.beginPath();
      ctx.arc(p.x, p.y + bob, 3, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,0.7)';
      ctx.beginPath();
      ctx.arc(p.x - 1, p.y - 1 + bob, 1.1, 0, TAU);
      ctx.fill();
    }
    for (const d of decor) if (DECOR[d.type]?.layer === 'surface') this._decor(ctx, d, now, night);
    // sky reflected on the water
    if (!this.reduced) {
      const sx = this.cx + Math.sin(now / 9000) * this.rx * 0.3;
      const sy = this.cy - this.ry * 0.45;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, this.R * 0.7);
      g.addColorStop(0, `rgba(255,255,255,${0.1 * (1 - night)})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - this.R, sy - this.R, this.R * 2, this.R * 2);
    }
    ctx.restore();

    // things that stand above the water, back to front
    const tall = decor.map((d, i) => ({ d, i })).filter(({ d }) => ['top', 'canopy'].includes(DECOR[d.type]?.layer));
    tall.sort((a, b) => (DECOR[a.d.type].layer === 'canopy') - (DECOR[b.d.type].layer === 'canopy') || a.d.v - b.d.v);
    for (const { d } of tall) this._decor(ctx, d, now, night);

    this._drawFx(ctx, now);
    this._drawFalling(ctx, now, dt, night, decor);

    // time of day
    if (dusk > 0) {
      ctx.fillStyle = `rgba(255,130,70,${0.13 * dusk})`;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if (night > 0) {
      ctx.fillStyle = `rgba(10,18,52,${0.5 * night})`;
      ctx.fillRect(0, 0, this.W, this.H);
      // moon on the water
      const mx = this.cx + this.rx * 0.35;
      const my = this.cy - this.ry * 0.3;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, this.R * 0.3);
      mg.addColorStop(0, `rgba(235,240,255,${0.35 * night})`);
      mg.addColorStop(1, 'rgba(235,240,255,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - this.R * 0.3, my - this.R * 0.3, this.R * 0.6, this.R * 0.6);
      ctx.globalCompositeOperation = 'lighter';
      for (const d of decor) if (DECOR[d.type]?.light) {
        const p = this.decorPos(d);
        drawLight(ctx, d.type, p.x, p.y, U * DECOR[d.type].size, now, night, d.seed || 1);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    if (this.decorMode) {
      decor.forEach((d, i) => {
        const p = this.decorPos(d);
        const h = decorHit(d.type, p.x, p.y, U);
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -now / 60;
        ctx.strokeStyle = i === this.selected ? '#ffe27a' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = i === this.selected ? 3 : 2;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
      });
    }
  }

  _decor(ctx, d, now, night) {
    const p = this.decorPos(d);
    drawDecor(ctx, d.type, p.x, p.y, this.U * DECOR[d.type].size, now, night, d.seed || 1);
  }

  _drawFx(ctx, now) {
    const keep = [];
    for (const f of this.fx) {
      const t = (now - f.t0) / f.dur;
      if (t >= 1) continue;
      keep.push(f);
      if (t < 0) continue;
      if (f.kind === 'ring') {
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - t)})`;
        ctx.lineWidth = 2 * (1 - t) + 0.5;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, f.r0 + t * 34, (f.r0 + t * 34) * 0.8, 0, 0, TAU);
        ctx.stroke();
      } else if (f.kind === 'spark') {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU + f.x;
          const r = 4 + t * 16;
          ctx.fillStyle = `rgba(255,236,150,${1 - t})`;
          ctx.beginPath();
          ctx.arc(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r - t * 8, 2 * (1 - t) + 0.5, 0, TAU);
          ctx.fill();
        }
      } else if (f.kind === 'heart') {
        const y = f.y - t * 50;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = '#ff6f91';
        const s = 7 + t * 4;
        ctx.beginPath();
        ctx.moveTo(f.x, y + s * 0.9);
        ctx.bezierCurveTo(f.x - s * 1.3, y - s * 0.1, f.x - s * 0.6, y - s * 1.1, f.x, y - s * 0.4);
        ctx.bezierCurveTo(f.x + s * 0.6, y - s * 1.1, f.x + s * 1.3, y - s * 0.1, f.x, y + s * 0.9);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    this.fx = keep;
  }

  hearts(x, y) {
    const now = performance.now();
    for (let i = 0; i < 6; i++) this.fx.push({ kind: 'heart', x: x + (Math.random() - 0.5) * 50, y: y + (Math.random() - 0.5) * 20, t0: now + i * 140, dur: 1400 });
    this.lastActive = now;
  }

  _drawFalling(ctx, now, dt, night, decor) {
    if (this.reduced) return;
    const maple = decor.some((d) => d.type === 'maple');
    const want = night > 0.5 ? 14 : maple ? 14 : 9;
    while (this.leaves.length < want) {
      this.leaves.push({ x: Math.random() * this.W, y: Math.random() * this.H, vx: 8 + Math.random() * 14, vy: 14 + Math.random() * 16, rot: Math.random() * TAU, seed: Math.random() * 100 });
    }
    for (const p of this.leaves) {
      if (night > 0.5) {
        // fireflies
        p.x += Math.cos(p.seed + now / 1400) * 10 * dt;
        p.y += Math.sin(p.seed * 2 + now / 1700) * 8 * dt;
        const gl = (Math.sin(now / 420 + p.seed * 9) + 1) / 2;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 9);
        g.addColorStop(0, `rgba(255,243,161,${(0.4 + gl * 0.6) * night})`);
        g.addColorStop(1, 'rgba(255,243,161,0)');
        ctx.fillStyle = g;
        ctx.fillRect(p.x - 9, p.y - 9, 18, 18);
      } else {
        p.x += (p.vx + Math.sin(now / 800 + p.seed) * 10) * dt;
        p.y += p.vy * dt;
        p.rot += dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = maple && p.seed > 40 ? '#e0602f' : '#ffd6e5';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.5, 2.8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (p.y > this.H + 10 || p.x > this.W + 10 || p.x < -10 || p.y < -10) {
        p.x = Math.random() * this.W * 0.8;
        p.y = -8;
      }
    }
  }
}
