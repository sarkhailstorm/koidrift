// Canvas renderer. The rules engine is authoritative and changes state instantly; the renderer
// turns its event stream into timed animation (swim out, leap, bowl departures and arrivals).

import { drawKoi, drawSymbol, drawStone, drawIce, drawSpin, drawLilyPad, drawBowl, drawTurtle, drawLotus, roundRect, KOI_COLORS, trimKoiCache, drawBowlCached, flushPictureCache, drawKoiShadow, koiSkin, drawIceCached, drawLotusCached, drawCrownCached, CROWN, drawLilyPadCached, drawTextCached, drawSpinCached, warmKoi, warmCover, warmBowl, pictureCache, withPictures, pictureGen, pictureBudget, warmKoiSteps, picturesMade, notePainted, paintRoom, paceIdle, PAINT_IDLE, offCanvas } from './art.js';
import { DR, DC, TURTLE } from '../core/game.js';
import { floorSteps, paintLight, lightTile, paintShelf } from './water.js';
import { CONFIG } from '../config.js';

const DIR_ANGLE = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const TAU = Math.PI * 2;
// the home pond's koi sizes, one per place in its list (the look of the old random 54 to 80)
const ATTRACT_SIZES = [62, 74, 56, 70, 58, 78, 66, 60];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const clamp01 = (t) => clamp(t, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const easeIn = (t) => t * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.5;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
// a ballistic arc is a quadratic Bezier walked at constant speed; a touch of smoothstep softens the catch
const leapEase = (t) => t * 0.82 + t * t * (3 - 2 * t) * 0.18;
/** Blend two #rrggbb colors; t = 0 gives a, 1 gives b. */
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
// damped spring: starts at 1, wobbles around 0, settles
const spring = (t, k = 5, f = 2.5) => Math.exp(-t * k) * Math.cos(t * Math.PI * f);
function angleDelta(a, b) {
  return ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

/** The waiting row: n spots centered under the bowls. */
function holdLayout(L, n) {
  const spacing = Math.min(60, (L.colW - 28) / n, L.holdH * 1.1);
  L.holdR = spacing * 0.42;
  L.holdX = [];
  const start = L.x0 + L.colW / 2 - (spacing * (n - 1)) / 2;
  for (let i = 0; i < n; i++) L.holdX.push(start + i * spacing);
  L.holdSpacing = spacing;
}

/**
 * Make every picture koi f needs while it rests (see warmKoi in art.js): both faces of a mystery
 * koi, its ice and its lotus bud too. opts: the koi's own drawing options, kept by the renderer.
 */
/** Paints koi f's pictures, a pose at a time (see warmKoiSteps), for drawing with `opts`. */
function* warmFish(f, opts, base, dpr, cell) {
  opts.seed = f.id * 7 + 1;
  opts.base = base;
  opts.dpr = dpr;
  // a mystery koi shows its question mark first: that look is the one left on opts
  for (const mystery of f.mystery && !f.revealed ? [false, true] : [false]) {
    // its own copy while painting: the koi may be drawn (and its options set) in between
    yield* warmKoiSteps(f.color, { ...opts, mystery });
    opts.mystery = mystery;
  }
  if (f.ice > 0 || f.lotus >= 0 || f.royal || f.spin) warmCover(cell, f.ice, f.lotus, dpr, f.royal, !!f.spin);
}

// the shortest gap between two pictures drawn: a little under a 90 Hz frame (11.1 ms), so 120 Hz
// screens draw every other frame (60 a second) and 60 or 90 Hz screens every frame
export const FRAME_MIN_MS = 10; // (calm scenes: see _loop)
// pictures painted a frame while a level opens (about a millisecond of the graphics chip each)
const INTRO_PICTURES = 8;
// the smoothness guard's one step down from 2 (lower looks blurry on a phone's screen)
const DPR_FLOOR = 1.5;
const DPR_KEY = 'koi.dpr';

// Pond floors are painted in a worker (see floorworker.js), where the browser has one.
let painter = null;
let painterOff = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || !('transferToImageBitmap' in OffscreenCanvas.prototype);
let jobN = 0;
const jobs = new Map();
function paintAway(o) {
  if (painterOff) return null;
  if (!painter) {
    try {
      painter = new Worker(new URL('./floorworker.js', import.meta.url), { type: 'module' });
      painter.onmessage = (e) => {
        const done = jobs.get(e.data.id);
        jobs.delete(e.data.id);
        done?.(e.data);
      };
      // a worker that cannot start or fails: floors are painted here again
      painter.onerror = () => {
        painterOff = true;
        for (const done of jobs.values()) done({ error: 'worker' });
        jobs.clear();
      };
    } catch {
      painterOff = true;
      return null;
    }
  }
  return new Promise((done) => {
    const id = ++jobN;
    jobs.set(id, done);
    painter.postMessage({ id, o });
  });
}
// and behind the title cover as the app starts (nothing shows: the more the sooner)
const BOOT_PICTURES = 24;
// idle moments can be scarce while the screen animates: painting ahead goes on at least this often
const IDLE_AT_LEAST = { timeout: 250 };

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
    // levels being painted ahead (in idle moments), the ones already done or under way, and their
    // pond floors and shelves waiting for them to open
    this._warmQ = [];
    this._warmIdle = 0;
    this._warmed = new WeakMap(); // level -> the picture cache it was painted into
    this._ready = new Map();
    // the home pond's koi keep pictures of their own: they never crowd out a level's, and come
    // back at once whenever the home screen does
    this.attractPics = pictureCache();
    this.insets = { top: 64, bottom: 96, right: 0 };
    this.busyUntil = 0;
    this.slotFreeAt = [];
    this.flashHoldAt = -1e9;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.L = {};
    // the sharpest the pond is drawn (canvas pixels per screen pixel); a phone that cannot keep
    // up at 2 gets 1.5, remembered on the device until the next version of the game (which may
    // well keep up: see _watchFrames). Phones with little memory (and with it a modest graphics
    // chip) start at 1.5.
    const mem = navigator.deviceMemory;
    let cap = mem && mem < 6 ? 1.5 : 2;
    try {
      // (versions up to 1.3.3 could lower it to 1 for good, after a few slow seconds)
      localStorage.removeItem('koi.dprCap');
      const [v, c] = (localStorage.getItem(DPR_KEY) || '').split(':');
      if (v === CONFIG.version && +c) cap = +c;
    } catch {}
    this.dprCap = Math.min(2, Math.max(DPR_FLOOR, cap));
    this.fwN = 0;
    this.fwT = 0;
    this.fwLate = 0;
    this.fwBad = 0;
    this.watchFrom = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._loop = this._loop.bind(this);
    this.last = performance.now();
    this.paused = false;
    this.raf = requestAnimationFrame(this._loop);
  }

  /** Stops drawing while another screen covers the pond (saves battery); resume() picks up again. */
  pause() {
    if (this.paused) return;
    this.paused = true;
    cancelAnimationFrame(this.raf);
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.last = performance.now();
    this.watchFrom = this.last + 1500;
    this.raf = requestAnimationFrame(this._loop);
  }

  // ---------- setup ----------

  setTheme(theme) {
    this.theme = theme;
    this.ambient = [];
    this._ready.clear();
    this.pondLayer = null;
    this.homeLayer = null;
    this._deco = null;
  }

  /** Brief camera shake (penalties, a full waiting row). */
  shake(amp = 6, dur = 320) {
    if (this.reducedMotion) return;
    this.shakeFx = { t0: performance.now(), amp, dur };
  }

  /** A streak of quick moves reached a milestone: golden sparks and a ring where the koi was. */
  praiseBurst(x, y, level = 0) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const now = performance.now();
    this._sparkle(x, y, level >= 2 ? '#ffd34d' : '#fff3b0', this.reducedMotion ? 4 : 8 + level * 3, now);
    this._ring(x, y, (this.L.cell || 40) * 0.3, 'rgba(255,214,90,.85)', now, 600);
  }

  /** Ripple where the player tapped the water. */
  tapRipple(x, y) {
    const now = performance.now();
    this._ring(x, y, (this.L.cell || 40) * 0.22, 'rgba(255,255,255,.55)', now, 450);
  }

  /** Bigger celebration: confetti plus bursts of light (pond completed). */
  celebrate() {
    this.confetti();
    const now = performance.now();
    for (let i = 0; i < 5; i++) {
      const x = this.W * (0.2 + Math.random() * 0.6);
      const y = this.H * (0.2 + Math.random() * 0.4);
      const color = KOI_COLORS[i % KOI_COLORS.length].fill;
      this._sparkle(x, y, color, 16, now + i * 180);
      this._sparkle(x, y, '#fff7c2', 8, now + i * 180);
      this._ring(x, y, 12, 'rgba(255,255,255,.8)', now + i * 180, 700);
    }
  }

  /** right > 0 means the landscape layout: boosters sit in a column on the right. */
  setInsets(top, bottom, right = 0) {
    this.insets = { top, bottom, right };
    this.layout();
  }

  resize() {
    const dpr = Math.min(this.dprCap, window.devicePixelRatio || 1);
    // new pictures get made at the new size: give that a moment before judging smoothness
    this.watchFrom = performance.now() + 2500;
    const w = window.innerWidth;
    const h = window.innerHeight;
    // only if its size changed: once the ads start, the phone's browser makes a re-sized canvas
    // a software one (much slower), so it keeps the one it got at launch
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (this.canvas.width !== cw) this.canvas.width = cw;
    if (this.canvas.height !== ch) this.canvas.height = ch;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.dpr = dpr;
    // cached pictures are made for this sharpness
    this.picDpr = dpr;
    this.W = w;
    this.H = h;
    this.layout();
    if (!this.game) this._initAttract();
  }

  layout() {
    this.L = this._layoutFor(this.game, true);
  }

  /** Where everything goes for game g. apply: g is the game on screen (sets the page's layout too). */
  _layoutFor(g, apply, ins = this.insets) {
    const W = this.W;
    const H = this.H;
    const top = ins.top;
    // Landscape (desktop browsers, web portals): `right` is the width of the booster dock. The bowls
    // and waiting spots, the pond and the dock then sit side by side as one centered set, with the
    // pond at full height so big late-game ponds stay large enough to click.
    const dockW = ins.right || 0;
    const side = dockW > 0;
    const availH = H - top - ins.bottom;
    const bowlH = clamp(availH * (side ? 0.24 : 0.18), 78, 124);
    const holdH = clamp(availH * (side ? 0.12 : 0.09), 46, 64);
    const gap = 8;
    const pondBottom = H - ins.bottom - (side ? 18 : 10);
    let colW = side ? clamp(W * 0.25, 220, 330) : Math.min(W, 540);
    let x0 = side ? 12 : (W - colW) / 2;
    let colTop = top;
    let pondTop = top + bowlH + gap + holdH + gap * 2;
    let pondX = x0;
    let pondW = colW;
    let cell;
    if (side && g) {
      const GAP = 22;
      pondTop = top + 6;
      const maxW = W - 24 - colW - GAP * 2 - dockW;
      cell = Math.min((maxW - 24) / (g.cols + 0.6), (pondBottom - pondTop) / (g.rows + 0.6), 96);
      pondW = Math.min(maxW, cell * (g.cols + 0.6) + 24);
      x0 = Math.max(12, (W - (colW + GAP + pondW + GAP + dockW)) / 2);
      pondX = x0 + colW + GAP;
      // the bowls line up with the top of the pond's rim
      const gridTop = pondTop + (pondBottom - pondTop - cell * g.rows) / 2;
      colTop = Math.max(top, gridTop - cell * 0.28 - 7);
      if (apply) {
        const css = document.documentElement.style;
        css.setProperty('--dock-x', `${Math.round(pondX + pondW + GAP)}px`);
        css.setProperty('--col-x', `${Math.round(x0)}px`);
        css.setProperty('--col-w', `${Math.round(colW)}px`);
        css.setProperty('--coach-y', `${Math.round(colTop + bowlH + gap + holdH + 18)}px`);
        this.group = { x: x0, r: pondX + pondW + GAP + dockW, top: colTop };
      }
    } else if (apply) this.group = null;
    const L = { x0, colW, top: colTop, bowlH, holdH, bowlY: colTop + bowlH / 2, holdY: colTop + bowlH + gap + holdH / 2 };
    if (!g) return L;
    if (!side) cell = Math.min((colW - 24) / (g.cols + 0.6), (pondBottom - pondTop) / (g.rows + 0.6), 84);
    // a window can be tiny or 0x0 for a moment (a portal iframe still loading, a hidden tab)
    L.cell = cell = Math.max(4, cell);
    L.gridW = cell * g.cols;
    L.gridH = cell * g.rows;
    L.gx = pondX + (pondW - L.gridW) / 2;
    L.gy = pondTop + (pondBottom - pondTop - L.gridH) / 2;
    const K = g.activeCount;
    const fr = K === 1 ? [0.42] : K === 2 ? [0.3, 0.6] : [0.2, 0.45, 0.7];
    L.bowlX = fr.map((f) => x0 + colW * f);
    L.bowlR = Math.min(bowlH * 0.42, colW * (K === 3 ? 0.1 : 0.12));
    L.queueX = x0 + colW * 0.88;
    holdLayout(L, g.holdSize);
    return L;
  }

  layoutHold() {
    if (this.game) holdLayout(this.L, this.game.holdSize);
  }

  // ---------- pictures painted before they are needed ----------

  /**
   * Paint ahead, in idle moments, the pictures game g's koi and bowls will need (the level coming
   * next), so it opens with everything ready. Never touches the game on screen.
   */
  /**
   * Paints game g's pond floor, koi and bowls in idle moments; `insets` are the pond's edges it
   * will have. The newest request goes first (it is for the screen showing now), except that one
   * the player is about to open (`first`) stays ahead of the ones only likely to come next.
   */
  prewarm(g, insets = this.insets, first = false) {
    if (!g || !this.W || this.game?.level === g.level) return;
    const q = this._warmQ;
    const at = () => (first ? 0 : q.filter((w) => w.first).length);
    const had = q.findIndex((w) => w.level === g.level);
    if (had >= 0) {
      const [w] = q.splice(had, 1);
      w.first ||= first;
      q.splice(at(), 0, w);
      return;
    }
    // the game on screen is over (nothing of it moves now): a full cache can start over first
    if (this.game && this.game.status !== 'playing') trimKoiCache(3);
    if (this._warmed.get(g.level) === pictureGen()) return;
    this._warmed.set(g.level, pictureGen());
    const L = this._layoutFor(g, false, insets);
    const w = { level: g.level, first, jobs: this._warmJobs(g, L, Math.max(L.cell * 0.9, L.holdR * 1.95, L.bowlR * 0.66) || 40, null, true) };
    q.splice(at(), 0, w);
    // a few at most: the oldest gives way
    if (q.length > 3) q.length = 3;
    if (this._warmIdle) return;
    const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, IDLE_AT_LEAST) : (fn) => setTimeout(() => fn({ timeRemaining: () => 6 }), 40);
    const step = (dl) => {
      // a few pictures a frame, only while the screen has nothing else to do
      const end = performance.now() + Math.min(8, Math.max(2, dl.timeRemaining()));
      const per = this.booting ? BOOT_PICTURES : PAINT_IDLE;
      while (q.length && performance.now() < end && paintRoom(per) > 0) if (q[0].jobs.next().done) q.shift();
      if (!q.length) this._warmIdle = 0;
      else if (paintRoom(per) <= 0) this._warmIdle = setTimeout(() => (this._warmIdle = idle(step)), 16);
      else this._warmIdle = idle(step);
    };
    this._warmIdle = idle(step);
  }

  /** One unit of painting at a time (a koi, a bowl color) for game g laid out as L. */
  *_warmJobs(g, L, base, fvs, scene = false) {
    const dpr = this.picDpr;
    // the pond's floor (painted in the worker, or here a part at a time) and the bowl shelf
    if (scene && this.theme) {
      const key = this._pondKey(g, L);
      if (!this._orderFloor(g, L) && this.pondLayer?.key !== key && !this._ready.has(key)) {
        const steps = this._pondSteps(g, L);
        let s;
        while (!(s = steps.next()).done) {
          // the floor and the rim are a few pictures' worth of painting each
          notePainted(PAINT_IDLE);
          yield;
        }
        notePainted(PAINT_IDLE);
        this._keepReady(s.value);
      }
      const sk = this._shelfKey(L);
      if (this.shelf?.key !== sk && !this._ready.has(sk)) this._keepReady(this._makeShelf(L));
      // the labels' pictures (drawn once, out of sight)
      this._queueLabels((this._scratch ||= new OffscreenCanvas(1, 1).getContext('2d')), g, L);
      yield;
    }
    for (const f of g.fish) {
      const v = fvs?.get(f.id);
      yield* warmFish(f, v ? (v.ko ||= {}) : {}, base, dpr, L.cell);
      yield;
    }
    for (const color of new Set(g.bowls.map((b) => b.color))) {
      for (let filled = 0; filled <= 3; filled++) warmBowl(L.bowlR, color, filled, dpr);
      // and as the small "next" bowls beside the shelf
      warmBowl(L.bowlR * 0.4, color, undefined, dpr);
      yield;
    }
  }

  /** The name of game g's pond floor laid out as L (a new name means a new floor). */
  _pondKey(g, L) {
    const pad = L.cell * 0.28;
    const x = L.gx - pad, y = L.gy - pad, w = L.gridW + pad * 2, h = L.gridH + pad * 2;
    return `${Math.round(x)},${Math.round(y)},${Math.round(w)},${Math.round(h)},${this.theme.name},${this.dpr},${g.level.n},${g.level.daily ?? ''}`;
  }

  /** Game g's pond floor for layout L, as plain data (see floorSteps). */
  _floorSpec(g, L) {
    const t = this.theme;
    const pad = L.cell * 0.28;
    const x = L.gx - pad, y = L.gy - pad, w = L.gridW + pad * 2, h = L.gridH + pad * 2;
    const at = (cell) => ({ x: L.gx + ((cell % g.cols) + 0.5) * L.cell, y: L.gy + (Math.floor(cell / g.cols) + 0.5) * L.cell });
    const lanes = g.turtles.map((tt) => {
      const c0 = at(tt.cells[0]);
      const c1 = at(tt.cells[tt.cells.length - 1]);
      return { x: Math.min(c0.x, c1.x) - L.cell / 2 - pad, y: Math.min(c0.y, c1.y) - L.cell / 2, w: Math.abs(c1.x - c0.x) + L.cell + pad * 2, h: Math.abs(c1.y - c0.y) + L.cell };
    });
    const stones = g.level.stones.map((s) => ({ ...at(s), size: L.cell, seed: s }));
    return {
      x, y, w, h, r: L.cell * 0.5, dpr: this.dpr, seed: (g.level.n || 1) * 13 + 5, lanes, stones, cell: L.cell,
      theme: { water: t.water, dark: !!t.dark, rim: t.rim, rimDark: t.rimDark },
      grid: { gx: L.gx, gy: L.gy, cols: g.cols, rows: g.rows, cell: L.cell },
    };
  }

  /** Paints game g's pond floor for layout L here, a part at a time; its value is the finished floor. */
  *_pondSteps(g, L) {
    const layer = yield* floorSteps(this._floorSpec(g, L));
    return { key: this._pondKey(g, L), ...layer };
  }

  /**
   * Orders game g's pond floor for layout L from the paint worker, unless it is ready or on its
   * way. False where there is no worker (then it is painted here).
   */
  _orderFloor(g, L) {
    const key = this._pondKey(g, L);
    const coming = (this._coming ||= new Set());
    if (this.pondLayer?.key === key || this._ready.has(key) || coming.has(key)) return true;
    const job = paintAway(this._floorSpec(g, L));
    if (!job) return false;
    coming.add(key);
    job.then((m) => {
      coming.delete(key);
      if (m.bmp) this._keepReady({ key, canvas: m.bmp, x: m.x, y: m.y, w: m.w, h: m.h });
    });
    return true;
  }

  /** "NEXT" over the waiting bowls and "+N" under them for the ones after (`which`: one of them only). */
  _queueLabels(ctx, g, L, prev = g.queuePreview(2), which = '') {
    const mini = L.bowlR * 0.4;
    const dark = this.theme.dark;
    const labelPx = Math.round(clamp(mini * 0.6, 10, 12));
    if (which !== 'more') drawTextCached(ctx, 'NEXT', L.queueX, L.bowlY - mini * 2.35, labelPx, 900, dark ? 'rgba(255,255,255,.75)' : 'rgba(20,60,55,.65)', 1.5, this.picDpr);
    const more = g.bowlsRemaining() - prev.length;
    if (which !== 'next' && more > 0) drawTextCached(ctx, `+${more}`, L.queueX, L.bowlY + mini * 2.6, labelPx, 700, dark ? 'rgba(255,255,255,.7)' : 'rgba(20,60,55,.6)', 0, this.picDpr);
  }

  /** Keeps a floor or shelf painted ahead until its level opens (the last few only). */
  _keepReady(o) {
    this._ready.delete(o.key);
    this._ready.set(o.key, o);
    if (this._ready.size > 4) {
      const old = this._ready.keys().next().value;
      this._ready.get(old).canvas?.close?.();
      this._ready.delete(old);
    }
  }

  _shelfKey(L) {
    return `${L.x0 + 10},${L.top + 2},${L.colW - 20},${L.bowlH - 6},${this.theme.name},${this.dpr}`;
  }

  /** The wooden bowl shelf for layout L, painted once. */
  _makeShelf(L) {
    const sw = L.colW - 20, sh = L.bowlH - 6;
    const c = offCanvas();
    c.width = Math.ceil((sw + 12) * this.dpr);
    c.height = Math.ceil((sh + 14) * this.dpr);
    const sc = c.getContext('2d');
    sc.scale(this.dpr, this.dpr);
    paintShelf(sc, 4, 2, sw, sh, 22, this.theme.dark);
    return { key: this._shelfKey(L), c };
  }

  /** The level's opening paint, some milliseconds each frame (little else moves yet) until it is done. */
  _warmStep(now) {
    // the opening's first frame already lays out the new screen and draws its shelf and labels:
    // the koi's pictures start on the next one
    if (!this.intro.started) {
      this.intro.started = true;
      return;
    }
    // nothing moves yet, so the opening may paint more a frame than idle moments do (still paced
    // by count: on Android each picture is painted by the processor when the frame is sent)
    const end = performance.now() + 11;
    const n0 = picturesMade();
    while (performance.now() < end && picturesMade() - n0 < INTRO_PICTURES) {
      if (this.intro.jobs.next().done) {
        this._introDone(now);
        return;
      }
    }
  }

  /** Every picture is ready: the koi pop in and the bowls arrive, from this frame on. */
  _introDone(now) {
    this.intro = null;
    for (const v of this.fv.values()) if (v.pop && v.pop.t0 === Infinity) v.pop.t0 = now + v.pop.lag;
    for (const bv of this.bv.values()) {
      if (bv.arriveAt !== Infinity) continue;
      bv.arriveAt = now + 150 + bv.k * 120;
      bv.readyAt = bv.arriveAt + bv.arriveDur;
    }
    this.busyUntil = now + 700;
    this.watchFrom = now + 2000;
    this._warmSwims();
  }

  /**
   * Once the koi are in, their swimming poses are painted in idle moments (koi free to swim now
   * first), so a tap never waits on them.
   */
  _warmSwims() {
    const g = this.game;
    if (!g) return;
    const free = new Set(g.freeFish().map((f) => f.id));
    const order = [...g.fish].sort((a, b) => free.has(b.id) - free.has(a.id));
    const fv = this.fv;
    const jobs = (function* () {
      for (const f of order) {
        const ko = fv.get(f.id)?.ko;
        // its options are set (painted for the opening): the same pictures, now the swimming poses
        if (ko?.base) yield* warmKoiSteps(f.color, { ...ko, swim: true });
      }
    })();
    paceIdle(jobs, PAINT_IDLE, () => this.game === g);
  }

  setGame(game) {
    this.game = game;
    // a cache grown past a few sheets starts over between levels, unless this level's pictures
    // were just painted ahead into it; painting other levels ahead stops (the player chose)
    if (this._warmed.get(game.level) !== pictureGen()) trimKoiCache(3);
    this._warmQ.length = 0;
    this.watchFrom = performance.now() + 2500;
    this.fv.clear();
    this.bv.clear();
    this.particles = [];
    this.scoopMode = false;
    this.pondLayer = null;
    this.hint = null;
    this.tv = game.turtles.map(() => ({ hideAt: -1e9, phase: Math.random() * TAU, lastTo: -1 }));
    this.surface = [];
    this.layout();
    const now = performance.now();
    for (const f of game.fish) {
      const t = this._target(f, now);
      const [r, c] = game.rc(f.cell);
      this.fv.set(f.id, {
        x: t.x, y: t.y, a: t.a, s: t.s, alpha: 1,
        phase: Math.random() * TAU, anim: null, fx: null,
        // starts once the level's pictures are painted (_introDone)
        pop: { t0: Infinity, lag: 80 + (r + c) * 28, dur: 420, kind: 'in' },
      });
    }
    this.slotFreeAt = new Array(game.activeCount).fill(0);
    game.active.forEach((id, k) => {
      if (id >= 0) this._addBowl(id, k, Infinity, 480);
    });
    // Before anything appears, every picture the koi and bowls need is painted, a few milliseconds
    // a frame (usually all of it in a frame or two when the level was painted ahead). The koi then
    // pop in smoothly instead of stalling on their first frames and appearing all at once.
    // (the pond floor too, when it was not painted ahead: all at once it took a phone a tenth of a
    // second, in one frame)
    this.intro = { jobs: this._warmJobs(game, this.L, this.koiBase(), this.fv, true) };
    this.busyUntil = Infinity;
  }

  clearGame() {
    this.game = null;
    this.intro = null;
    this.fv.clear();
    this.bv.clear();
    this.particles = [];
    this.pondLayer = null;
    this.hint = null;
    this._initAttract();
  }

  /**
   * Show a hint: a glowing ring on koi `id`, its swim path, and red rings on `traps`
   * (koi that would cost you the level). Clears itself when that koi moves or after `ms`.
   */
  showHint(id, traps = [], ms = 9000) {
    this.hint = { id, traps, t0: performance.now(), until: performance.now() + ms };
  }

  clearHint() {
    this.hint = null;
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

  /** The size a level's koi pictures are made at: the largest a koi is shown at while it rests. */
  koiBase() {
    const L = this.L;
    return Math.max(L.cell * 0.9, L.holdR * 1.95, L.bowlR * 0.66) || 40;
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
          if (v) v.fx = { type: 'bump', t0: now, dur: 460, dx: DC[f.dir], dy: DR[f.dir], amp: this.L.cell * Math.min(0.38, ev.dist - 0.55) };
          const b = this.fv.get(ev.blockerId);
          if (b) b.fx = { type: 'push', t0: now + 105, dur: 480, dx: DC[f.dir], dy: DR[f.dir], amp: this.L.cell * 0.09 };
          else if (ev.blockerId === TURTLE) {
            const p = this.cellCenter(ev.cell);
            this._ring(p.x, p.y, this.L.cell * 0.35, 'rgba(255,255,255,.8)', now + 110);
            // the turtle pulls into its shell for a moment
            for (const tv of this.tv || []) tv.hideAt = now + 100;
          } else if (ev.blockerId === -2) {
            // stone: small dust ripple at the stone
            const f2 = g.fish[ev.id];
            const [r, c] = g.rc(f2.cell);
            const cell = (r + DR[f2.dir] * ev.dist) * g.cols + (c + DC[f2.dir] * ev.dist);
            const p = this.cellCenter(cell);
            this._ring(p.x, p.y, this.L.cell * 0.3, 'rgba(255,255,255,.7)', now + 110);
          }
          break;
        }
        case 'frozen':
        case 'royal':
        case 'locked': {
          const v = this.fv.get(ev.id);
          if (v) v.fx = { type: 'shake', t0: now, dur: 300, amp: this.L.cell * 0.07 };
          break;
        }
        case 'bloom': {
          // buds open once the bowl has flown off
          let at = now;
          for (const bv of this.bv.values()) if (bv.color === ev.color && bv.departAt < Infinity) at = Math.max(at, bv.departAt);
          for (const id of ev.ids) {
            const v = this.fv.get(id);
            if (!v) continue;
            v.bloom = { t0: at + 120, dur: 900, color: ev.color };
            this._sparkle(v.x, v.y, KOI_COLORS[ev.color].fill, 10, at + 300);
            this._sparkle(v.x, v.y, '#fff3b0', 6, at + 300);
          }
          this.onBloom?.(at + 120 - now);
          this._busy(at + 500);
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
          if (v) v.fx = { type: 'bump', t0: now, dur: 520, dx: DC[f.dir], dy: DR[f.dir], amp: this.L.cell * 0.45 };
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

  /** A koi lands: a ring and a few drops, then its body squashes and springs back. */
  _land(v, tgt, now) {
    this._ring(tgt.x, tgt.y, tgt.s * 0.35, 'rgba(255,255,255,.85)', now, 480);
    this._ring(tgt.x, tgt.y, tgt.s * 0.25, 'rgba(255,255,255,.4)', now + 120, 600);
    if (!this.reducedMotion) {
      for (let i = 0; i < 4; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
        const sp = 50 + Math.random() * 50;
        this.particles.push({ kind: 'drop', x: tgt.x, y: tgt.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, color: '#ffffff', t0: now, dur: 380, r: 1.4 + Math.random() * 1.4 });
      }
    }
    v.pop = { t0: now, dur: 520, kind: 'land' };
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

  /** A koi leaving the water: a crown of drops thrown up and out, a ring, and a burst of foam. */
  _splash(x, y, color, t0) {
    const n = this.reducedMotion ? 4 : 12;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const sp = 80 + Math.random() * 110;
      this.particles.push({ kind: 'drop', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color, t0: t0 + Math.random() * 40, dur: 520 + Math.random() * 160, r: 1.4 + Math.random() * 2.4 });
    }
    this.particles.push({ kind: 'foam', x, y, r0: this.L.cell * 0.32, t0, dur: 520 });
    this._ring(x, y, this.L.cell * 0.25, 'rgba(255,255,255,.8)', t0, 560);
    this._ring(x, y, this.L.cell * 0.18, 'rgba(255,255,255,.45)', t0 + 140, 700);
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
    const list = [];
    this.attract = list;
    const n = Math.max(6, Math.round((this.W * this.H) / 60000));
    const dpr = this.picDpr;
    const pics = this.attractPics;
    // a koi's size goes with its place in the list (and its color), so each visit home draws the
    // same pictures; only where they swim is new
    const known = pics.spr.size > 0 && this._attractDpr === dpr;
    this._attractDpr = dpr;
    for (let i = 0; i < n; i++) {
      const size = ATTRACT_SIZES[i % ATTRACT_SIZES.length];
      list.push({
        x: Math.random() * this.W, y: Math.random() * this.H, a: Math.random() * TAU,
        sp: 22 + Math.random() * 22, color: i % 8, phase: Math.random() * TAU, wob: Math.random() * TAU,
        size, ready: known, seen: known ? 1 : 0, opts: { swim: true, seed: (i % 8) + 3, base: size, dpr, alpha: 0 },
      });
    }
    // the first time, each koi's pictures are painted in idle moments and it fades in once they
    // are ready, so the home screen never stalls painting a pond's worth of koi in one frame
    const jobs = (function* () {
      for (const k of list) {
        // a pose at a time, each into the home pond's own pictures
        const steps = warmKoiSteps(k.color, k.opts);
        while (!withPictures(pics, () => steps.next()).done) yield;
        k.ready = true;
        yield;
      }
    })();
    // (faster while the title still covers the screen: nothing shows yet)
    paceIdle(jobs, () => (this.booting ? BOOT_PICTURES : PAINT_IDLE), () => this.attract === list);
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
    if (this.paused) return;
    // While koi swim off, bowls come and go or a level opens, every frame the screen has is drawn
    // (120 a second on a 120 Hz phone: quick motion looks fluid). A calm pond or the home screen
    // (slow motion, which looks the same) gets 60 at most: the phone does half the work, so it
    // stays cooler and the battery lasts. 60 and 90 Hz screens draw every frame anyway. Behind the
    // title as the app starts, a few a second only: the graphics chip is left to painting ahead.
    const lively = this.game && (now < this.busyUntil + 250 || now < this.livelyUntil || this.particles.length > 0);
    if (now - this.last < (this.booting ? 100 : lively ? 0 : FRAME_MIN_MS)) {
      this.raf = requestAnimationFrame(this._loop);
      return;
    }
    if (this.game && !document.hidden) this._watchFrames(now, now - this.last);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    try {
      this._frame(now, dt);
    } catch (e) {
      console.error(e);
    }
    this.raf = requestAnimationFrame(this._loop);
  }

  _frame(now, dt) {
    const ctx = this.ctx;
    // a koi needing poses not made yet gets one this frame, the rest over the next ones
    pictureBudget(3);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    const sh = this.shakeFx;
    if (sh) {
      const k = (now - sh.t0) / sh.dur;
      if (k >= 1) this.shakeFx = null;
      else {
        const a = sh.amp * (1 - k) * (1 - k);
        ctx.translate(Math.sin(now / 22) * a, Math.cos(now / 29) * a * 0.6);
      }
    }
    if (this.intro) this._warmStep(now);
    if (!this.booting && !this._kindsWarm) this._warmKinds();
    this._drawAmbient(now, dt, false);
    if (!this.game) {
      this._drawAttractPond(now, dt);
    } else {
      if (this.group) this._drawBackdrop(now);
      this._drawBowlRow(now);
      this._drawHoldRow(now);
      this._drawPond(now);
      this._drawHint(now, false);
      this._drawTurtles(now, dt);
      this._drawFish(now, dt);
      this._drawHint(now, true);
    }
    this._drawParticles(now);
    this._drawAmbient(now, dt, true);
    if (this.winFxAt && now >= this.winFxAt) {
      this.winFxAt = 0;
      this.confetti();
    }
    flushPictureCache();
    pictureBudget(null);
  }

  /**
   * Smoothness guard. Frame gaps are counted in windows of 2 seconds (or 120 frames) during play;
   * a window where over 15% of the frames came late (over 25 ms: a visible stutter, whatever the
   * screen's refresh rate, and never just a 120 Hz screen dropping to 60) counts as bad. Two bad
   * windows in a row (seconds of struggling, not a one-off hiccup) lower the drawing resolution
   * from 2 to 1.5 from the next launch on: fewer pixels to fill, same smooth motion. A gap over a second is a pause
   * (the app in the background, a dialog), not a slow frame, and is left out.
   */
  _watchFrames(now, gap) {
    if (now < this.watchFrom) {
      this.fwN = this.fwT = this.fwLate = 0;
      return;
    }
    if (gap > 1000) return;
    this.fwN++;
    this.fwT += gap;
    if (gap > 25) this.fwLate++;
    if (this.fwN < 120 && this.fwT < 2000) return;
    const bad = this.fwLate > this.fwN * 0.15;
    this.fwN = this.fwT = this.fwLate = 0;
    this.fwBad = bad ? this.fwBad + 1 : 0;
    if (this.fwBad < 2) return;
    this.fwBad = 0;
    const now0 = Math.min(this.dprCap, window.devicePixelRatio || 1);
    if (now0 <= DPR_FLOOR + 0.01 || this.dprLowered) return;
    // from the next launch on: re-sizing the canvas now would make it a software one (see
    // resize), far slower than the sharper picture it saves
    this.dprLowered = true;
    try {
      localStorage.setItem(DPR_KEY, `${CONFIG.version}:${DPR_FLOOR}`);
    } catch {}
  }

  /** Levels still being painted ahead. */
  warming() {
    return this._warmQ.length > 0;
  }

  /** Everything the screen shows is painted: a level's opening, or the home pond's koi. */
  ready() {
    if (this.paused) return true;
    if (this.game) return !this.intro;
    return this.attract.every((k) => k.ready);
  }

  /** Something changed outside the renderer (a tap): what follows is drawn at the full frame rate. */
  wake() {
    this.livelyUntil = performance.now() + 600;
  }

  /** Wide screens: soft light on the middle, and a garden (bushes, stones, grass) in the margins. */
  _drawBackdrop(now) {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const t = this.theme;
    if (!t) return;
    ctx.save();
    const vg = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.3, W / 2, H * 0.5, Math.hypot(W, H) * 0.6);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(1, t.dark ? 'rgba(0,0,0,.32)' : 'rgba(20,60,45,.14)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    const key = `${W}x${H}:${Math.round(this.group.x)}:${t.name}`;
    if (this._deco?.key !== key) this._deco = { key, items: this._makeDeco() };
    const base = t.ground || t.bg[1];
    const body = mixHex(base, t.dark ? '#000000' : '#1f5a35', t.dark ? 0.2 : 0.55);
    const mid = mixHex(base, t.dark ? '#000000' : '#2f7a45', t.dark ? 0.05 : 0.3);
    const hi = mixHex(base, '#ffffff', t.dark ? 0.1 : 0.22);
    for (const d of this._deco.items) {
      if (d.kind === 'stone') drawStone(ctx, d.x, d.y, d.r * 2.2, d.seed);
      else if (d.kind === 'grass') {
        ctx.strokeStyle = body;
        ctx.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          const bx = d.x + (i - 3) * d.r * 0.22;
          const len = d.r * (0.9 + ((d.seed * (i + 3)) % 7) / 10);
          const sway = this.reducedMotion ? 0 : Math.sin(now / 1300 + d.seed + i * 0.6) * d.r * 0.12;
          ctx.lineWidth = Math.max(2, d.r * 0.08);
          ctx.beginPath();
          ctx.moveTo(bx, d.y);
          ctx.quadraticCurveTo(bx + (i - 3) * d.r * 0.1, d.y - len * 0.6, bx + (i - 3) * d.r * 0.2 + sway, d.y - len);
          ctx.stroke();
        }
      } else {
        // a bush: a soft shadow, a darker body, lighter tops, and a few flowers
        ctx.fillStyle = 'rgba(0,30,20,.12)';
        ctx.beginPath();
        ctx.ellipse(d.x, d.y + d.r * 0.55, d.r * 1.35, d.r * 0.32, 0, 0, TAU);
        ctx.fill();
        for (const [ox, oy, rr] of d.lobes) {
          ctx.fillStyle = body;
          ctx.beginPath();
          ctx.arc(d.x + ox, d.y + oy, rr, 0, TAU);
          ctx.fill();
        }
        for (const [ox, oy, rr] of d.lobes) {
          ctx.fillStyle = mid;
          ctx.beginPath();
          ctx.arc(d.x + ox - rr * 0.1, d.y + oy - rr * 0.14, rr * 0.8, 0, TAU);
          ctx.fill();
        }
        for (const [ox, oy, rr] of d.lobes) {
          ctx.fillStyle = hi;
          ctx.globalAlpha = 0.7;
          ctx.beginPath();
          ctx.arc(d.x + ox - rr * 0.25, d.y + oy - rr * 0.3, rr * 0.42, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        for (const [fx, fy, fc] of d.flowers) {
          ctx.fillStyle = fc;
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * TAU;
            ctx.beginPath();
            ctx.arc(d.x + fx + Math.cos(a) * 3.2, d.y + fy + Math.sin(a) * 3.2, 2.6, 0, TAU);
            ctx.fill();
          }
          ctx.fillStyle = '#ffd34d';
          ctx.beginPath();
          ctx.arc(d.x + fx, d.y + fy, 1.9, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  /** Garden pieces for the margins either side of the board, placed once per screen size. */
  _makeDeco() {
    const W = this.W;
    const H = this.H;
    const gr = this.group;
    const t = this.theme;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const items = [];
    const flowerColors = t.dark ? ['#fff3a1', '#c9d6ff'] : ['#ffffff', '#ffb7cf', '#ffd1e3'];
    const fits = (x, r) => x + r < gr.x - 14 || x - r > gr.r + 14;
    const bush = (x, y, r) => {
      if (!fits(x, r * 1.3)) return;
      const lobes = [];
      for (let i = 0; i < 5; i++) lobes.push([(rnd() - 0.5) * r * 1.3, (rnd() - 0.6) * r * 0.55, r * (0.45 + rnd() * 0.3)]);
      const flowers = [];
      const n = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) flowers.push([(rnd() - 0.5) * r * 1.1, (rnd() - 0.8) * r * 0.5, flowerColors[Math.floor(rnd() * flowerColors.length)]]);
      items.push({ kind: 'bush', x, y, r, lobes, flowers });
    };
    const R = clamp(Math.min(W, H) * 0.1, 36, 96);
    for (const side of [0, 1]) {
      const X = (f) => (side ? W - f : f);
      bush(X(R * 0.55), H - R * 0.45, R * 1.3);
      bush(X(R * 1.9), H - R * 0.05, R * 0.95);
      bush(X(R * 0.15), H * 0.5, R * 1.0);
      bush(X(R * 0.3), H * 0.16, R * 0.7);
      if (fits(X(R * 1.55), R * 0.4)) items.push({ kind: 'stone', x: X(R * 1.55), y: H * 0.72, r: R * 0.3, seed: 3 + side });
      if (fits(X(R * 1.25), R * 0.5)) items.push({ kind: 'grass', x: X(R * 1.25), y: H * 0.38, r: R * 0.5, seed: 5 + side * 4 });
      if (fits(X(R * 1.6), R * 0.4)) items.push({ kind: 'grass', x: X(R * 1.6), y: H * 0.9, r: R * 0.42, seed: 9 + side * 2 });
    }
    // behind first so bushes overlap stones and grass
    return items.sort((a, b) => (a.kind === 'bush') - (b.kind === 'bush') || a.y - b.y);
  }

  /**
   * The home pond's water and its light, painted once: each frame copies this one picture instead
   * of filling the whole screen three times (the water, then two drifting layers of light, which
   * were most of a phone's graphics work on the home screen). The light holds still, as in levels.
   */
  _attractWater() {
    const t = this.theme;
    const key = `${this.W},${this.H},${this.dpr},${t.name}`;
    if (this._attractBg?.key === key) return this._attractBg.c;
    const m = 14;
    const c = offCanvas();
    c.width = Math.round(this.W * this.dpr);
    c.height = Math.round(this.H * this.dpr);
    const g = c.getContext('2d');
    g.scale(this.dpr, this.dpr);
    roundRect(g, m, m, this.W - m * 2, this.H - m * 2, 36);
    const fill = g.createLinearGradient(0, 0, 0, this.H);
    fill.addColorStop(0, t.water[0]);
    fill.addColorStop(1, t.water[1]);
    g.fillStyle = fill;
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.clip();
    this._waterLight(0, 0, 0, this.W, this.H, 80, g);
    this._attractBg = { key, c };
    return c;
  }

  _drawAttractPond(now, dt) {
    const ctx = this.ctx;
    const m = 14;
    ctx.drawImage(this._attractWater(), 0, 0, this.W, this.H);
    ctx.save();
    roundRect(ctx, m, m, this.W - m * 2, this.H - m * 2, 36);
    ctx.clip();
    this._updateAttract(dt, now);
    withPictures(this.attractPics, () => {
      for (const k of this.attract) {
        if (!k.ready) continue;
        k.seen = Math.min(1, k.seen + dt * 2.2);
        k.opts.phase = k.phase;
        k.opts.alpha = k.seen;
        k.opts.time = now;
        drawKoi(ctx, k.x, k.y, k.size, k.a, k.color, k.opts);
      }
      flushPictureCache();
    });
    // floating lily pads
    for (let i = 0; i < 5; i++) {
      const x = (this.W * (0.15 + i * 0.19) + Math.sin(now / 4000 + i) * 10) % this.W;
      const y = this.H * (i % 2 ? 0.2 : 0.82) + Math.cos(now / 5000 + i) * 8;
      drawLilyPadCached(ctx, x, y, 26 + (i % 3) * 8, i + now / 20000, { alpha: 0.95 }, this.picDpr);
    }
    ctx.restore();
  }

  _drawBowlRow(now) {
    const ctx = this.ctx;
    const g = this.game;
    const L = this.L;
    // shelf
    const sx = L.x0 + 10, sy = L.top + 2, sw = L.colW - 20, sh = L.bowlH - 6;
    const skey = this._shelfKey(L);
    if (this.shelf?.key !== skey) {
      // painted ahead with the level, or now
      this.shelf = this._ready.get(skey) || this._makeShelf(L);
      this._ready.delete(skey);
    }
    ctx.drawImage(this.shelf.c, sx - 4, sy - 2, sw + 12, sh + 14);

    // queue preview
    const prev = g.queuePreview(2);
    const mini = L.bowlR * 0.4;
    const dark = this.theme.dark;
    this._queueLabels(ctx, g, L, prev, 'next');
    prev.forEach((color, i) => {
      drawBowlCached(ctx, L.queueX, L.bowlY - mini * 1.1 + i * mini * 2.3, mini, color, { alpha: i ? 0.6 : 0.95, symbol: this.colorblind }, this.picDpr);
    });
    if (!prev.length) {
      ctx.globalAlpha = 0.5;
      drawTextCached(ctx, '—', L.queueX, L.bowlY + mini * 0.3, Math.round(mini * 0.9), 700, dark ? '#fff' : '#1b4a44', 0, this.picDpr);
      ctx.globalAlpha = 1;
    }
    this._queueLabels(ctx, g, L, prev, 'more');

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
        this.onBowlDepart?.(bv, st.x / this.W);
      }
      const filled = g.bowls[id].count;
      drawBowlCached(ctx, st.x, st.y, L.bowlR, bv.color, { scale: st.scale, alpha: st.alpha, symbol: this.colorblind, filled: st.phase === 'idle' || st.phase === 'arrive' ? Math.min(filled, this._landedCount(id, now)) : 3 }, this.picDpr);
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
    // the strip (shadow, water, rim) is a cached picture; only its light moves
    const bx = rect.x - 14;
    const by = rect.y;
    const bw = rect.w + 28;
    const bh = rect.h + 4;
    const key = `${rect.x},${rect.y},${rect.w},${rect.h},${this.theme.name},${this.dpr}`;
    if (this.holdBg?.key !== key) {
      const c = offCanvas();
      c.width = Math.ceil(bw * this.dpr);
      c.height = Math.ceil(bh * this.dpr);
      const hc = c.getContext('2d');
      hc.setTransform(this.dpr, 0, 0, this.dpr, -bx * this.dpr, -by * this.dpr);
      roundRect(hc, rect.x - 10, rect.y + 6, rect.w + 20, rect.h - 8, (rect.h - 8) / 2);
      hc.fillStyle = 'rgba(0,30,30,.2)';
      hc.fill();
      roundRect(hc, rect.x - 10, rect.y + 4, rect.w + 20, rect.h - 8, (rect.h - 8) / 2);
      const wg = hc.createLinearGradient(0, rect.y, 0, rect.y + rect.h);
      wg.addColorStop(0, mixHex(this.theme.water[1], '#000000', 0.15));
      wg.addColorStop(1, this.theme.water[0]);
      hc.fillStyle = wg;
      hc.globalAlpha = 0.85;
      hc.fill();
      hc.globalAlpha = 1;
      hc.strokeStyle = this.theme.rimDark;
      hc.lineWidth = 4;
      hc.stroke();
      hc.strokeStyle = this.theme.rim;
      hc.lineWidth = 2;
      hc.stroke();
      this.holdBg = { key, c };
    }
    ctx.drawImage(this.holdBg.c, bx, by, this.holdBg.c.width / this.dpr, this.holdBg.c.height / this.dpr);
    ctx.save();
    roundRect(ctx, rect.x - 8, rect.y + 6, rect.w + 16, rect.h - 12, (rect.h - 12) / 2);
    ctx.clip();
    this._waterLight(now, rect.x - 10, rect.y + 4, rect.w + 20, rect.h - 8, this.L.cell || 40);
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
      drawLilyPadCached(ctx, p.x, p.y, L.holdR, 0.6 + i * 1.3, { warn: warn > 0.05 ? warn : 0, alpha: empty ? 0.75 : 1 }, this.picDpr);
    }
  }

  /** The pond: a cached picture of floor, rim, lanes and stones, with moving caustics on top. */
  _drawPond(now) {
    const ctx = this.ctx;
    const g = this.game;
    const L = this.L;
    const pad = L.cell * 0.28;
    const x = L.gx - pad;
    const y = L.gy - pad;
    const w = L.gridW + pad * 2;
    const h = L.gridH + pad * 2;
    const r = L.cell * 0.5;
    const key = this._pondKey(g, L);
    if (this.pondLayer?.key !== key) {
      // painted ahead with the level, or on its way from the paint worker (the water shows until it
      // is here, then it fades in), or (no worker) painted here, in the level's opening a part at
      // a time (see _warmJobs) or all at once
      const ready = this._ready.get(key);
      if (!ready) {
        if (this._orderFloor(g, L) || this.intro) {
          this._floorWait = key;
          return;
        }
        const steps = this._pondSteps(g, L);
        let s;
        while (!(s = steps.next()).done);
        this.pondLayer = s.value;
      } else {
        this._ready.delete(key);
        this.pondLayer = ready;
      }
      this.pondLayer.shownAt = this._floorWait === key ? now : -1e9;
      this._floorWait = null;
    }
    const P = this.pondLayer;
    // the floor with its light and rim already painted in: one picture
    const fade = Math.min(1, (now - P.shownAt) / 200);
    if (fade < 1) ctx.globalAlpha = fade;
    ctx.drawImage(P.canvas, P.x, P.y, P.w, P.h);
    ctx.globalAlpha = 1;
  }

  /**
   * Draws once, as the home first shows, the kinds of drawing a level uses that the home does not:
   * the water light (a pattern added as light), also inside the rounded edge of the holding spots'
   * strip, and the glint on an iced koi (a small filled shape). The first drawing of each kind
   * sets up new work on the phone's graphics chip (15-20 ms), which fell on the first level's
   * opening. Drawn at 1/255 strength for one frame: nothing shows. (Drawn behind the title, it did
   * not help: the chip set up its work again for the screen as it is once the title lifts.)
   */
  _warmKinds() {
    const ctx = this.ctx;
    const pat = this._lPat || (this._lPat = ctx.createPattern(lightTile(), 'repeat'));
    if (!pat) return;
    this._kindsWarm = true;
    ctx.save();
    ctx.globalAlpha = 1 / 255;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = pat;
    ctx.save();
    ctx.scale(1.4, 1.4);
    ctx.fillRect(0, 0, 48, 48);
    ctx.restore();
    roundRect(ctx, 2, 70, 120, 40, 20);
    ctx.clip();
    ctx.translate(0, 68);
    ctx.scale(1.4, 1.4);
    ctx.fillRect(0, 0, 90, 32);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 1 / 255;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(32, 32, 16, 4, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Soft dappled light drifting slowly across the water: the same seamless texture twice, at two
   * scales, moving in different directions. Gentle enough to stay in the background.
   */
  _waterLight(now, x, y, w, h, cell, into) {
    const ctx = into || this.ctx;
    if (!into && !this._lPat) this._lPat = ctx.createPattern(lightTile(), 'repeat');
    paintLight(ctx, x, y, w, h, cell, this.theme.dark, this.reducedMotion ? 0 : now / 1000, into ? null : this._lPat);
  }

  /** Turtles paddling along their lanes; each leaves a soft wake. */
  _drawTurtles(now, dt) {
    const g = this.game;
    if (!g.turtles.length) return;
    const ctx = this.ctx;
    const L = this.L;
    g.turtles.forEach((tt, i) => {
      const st = g.turtleState(i);
      const tv = this.tv[i] || (this.tv[i] = { hideAt: -1e9, phase: 0, lastTo: -1 });
      const a = this.cellCenter(tt.cells[Math.floor(st.pos)]);
      const b = this.cellCenter(tt.cells[Math.min(tt.cells.length - 1, Math.floor(st.pos) + 1)]);
      const f = st.pos - Math.floor(st.pos);
      const x = lerp(a.x, b.x, f);
      const y = lerp(a.y, b.y, f);
      const ang = tt.axis === 'row' ? (st.dir > 0 ? 0 : Math.PI) : st.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      tv.ang = tv.ang == null ? ang : tv.ang + angleDelta(tv.ang, ang) * Math.min(1, dt * 8);
      tv.phase += dt * (st.gliding ? 9 : 2.2);
      if (st.gliding && !this.reducedMotion && now - (tv.wake || 0) > 160) {
        tv.wake = now;
        this._ring(x - Math.cos(tv.ang) * L.cell * 0.3, y - Math.sin(tv.ang) * L.cell * 0.3, L.cell * 0.12, 'rgba(255,255,255,.4)', now, 700);
      }
      const ht = (now - tv.hideAt) / 900;
      const hide = ht < 0 || ht > 1 ? 0 : ht < 0.15 ? ht / 0.15 : 1 - clamp01((ht - 0.6) / 0.4);
      // the cell the turtle is heading into is blocked: a soft warning disc under it
      if (st.gliding) {
        const c = this.cellCenter(tt.cells[st.to]);
        ctx.save();
        ctx.globalAlpha = 0.18 * (1 - st.u);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(c.x, c.y, L.cell * 0.4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      drawTurtle(ctx, x, y + Math.sin(now / 700 + i) * L.cell * 0.015, L.cell * 0.95, tv.ang, tv.phase, hide, this.picDpr);
    });
  }

  /** A broad, slow sheen of sky on the water's surface, above the koi. */
  /**
   * The hint: a golden ring with rays on the koi to tap and a dotted line along its swim path
   * (drawn under the koi); red dashed rings on koi to avoid (drawn over).
   */
  _drawHint(now, front) {
    const h = this.hint;
    const g = this.game;
    if (!h) return;
    const f = g.fish[h.id];
    if (!f || f.loc !== 'pond' || now > h.until) {
      this.hint = null;
      return;
    }
    const ctx = this.ctx;
    const L = this.L;
    const fade = Math.min(1, (now - h.t0) / 250, (h.until - now) / 600);
    const pulse = (Math.sin(now / 220) + 1) / 2;
    const p = this.cellCenter(f.cell);
    ctx.save();
    ctx.globalAlpha = fade;
    if (!front) {
      // dotted swim path out of the pond
      const [r0, c0] = g.rc(f.cell);
      let r = r0;
      let c = c0;
      ctx.fillStyle = 'rgba(255,236,150,.85)';
      let k = 0;
      while (r >= 0 && c >= 0 && r < g.rows && c < g.cols) {
        r += DR[f.dir];
        c += DC[f.dir];
        k++;
        const q = { x: L.gx + (c + 0.5) * L.cell, y: L.gy + (r + 0.5) * L.cell };
        const bob = ((now / 400 - k * 0.35) % 1 + 1) % 1;
        ctx.globalAlpha = fade * (0.45 + 0.55 * Math.sin(bob * Math.PI));
        ctx.beginPath();
        ctx.arc(q.x, q.y, L.cell * 0.07, 0, TAU);
        ctx.fill();
        if (k > 30) break;
      }
      ctx.globalAlpha = fade;
      const gr = ctx.createRadialGradient(p.x, p.y, L.cell * 0.2, p.x, p.y, L.cell * 0.75);
      gr.addColorStop(0, `rgba(255,224,110,${0.35 + pulse * 0.25})`);
      gr.addColorStop(1, 'rgba(255,224,110,0)');
      ctx.fillStyle = gr;
      ctx.fillRect(p.x - L.cell, p.y - L.cell, L.cell * 2, L.cell * 2);
    } else {
      // the glow is a wide faint ring under the bright one (a canvas shadow blur is a whole extra
      // GPU pass every frame)
      const rr = L.cell * (0.48 + pulse * 0.05);
      const lw = Math.max(2, L.cell * 0.06);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rr, 0, TAU);
      ctx.strokeStyle = 'rgba(255,200,60,.22)';
      ctx.lineWidth = lw * 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,200,60,.35)';
      ctx.lineWidth = lw * 2.2;
      ctx.stroke();
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = lw;
      ctx.stroke();
      // little rays turning around the ring
      ctx.lineWidth = Math.max(1.5, L.cell * 0.035);
      for (let i = 0; i < 8; i++) {
        const a = now / 1200 + (i / 8) * TAU;
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(a) * L.cell * 0.58, p.y + Math.sin(a) * L.cell * 0.58);
        ctx.lineTo(p.x + Math.cos(a) * L.cell * 0.68, p.y + Math.sin(a) * L.cell * 0.68);
        ctx.stroke();
      }
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(255,90,90,.9)';
      ctx.lineWidth = Math.max(1.5, L.cell * 0.04);
      for (const id of h.traps) {
        const tf = g.fish[id];
        if (!tf || tf.loc !== 'pond') continue;
        const q = this.cellCenter(tf.cell);
        ctx.beginPath();
        ctx.arc(q.x, q.y, L.cell * 0.44, 0, TAU);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /**
   * Shadows of the koi resting in the pond, drawn into one picture and reused until one of them
   * moves (a koi still settling, bumped, hovered or in a lotus casts its own, with drawKoi).
   */
  _drawFish(now, dt) {
    const ctx = this.ctx;
    const g = this.game;
    const flying = [];
    const bowlFish = [];
    const rest = [];
    const live = [];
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
            const x = t / a.d1;
            let p;
            if (a.scoop) {
              p = easeOutCubic(x);
              v.stretch = -0.08 * Math.sin(x * Math.PI);
            } else {
              // a short wind-up (the body coils back), then a hard kick forward
              const W = 0.2;
              if (x < W) {
                const w = Math.sin((x / W) * Math.PI);
                p = (-0.1 * w) / Math.max(1, Math.abs(a.ex - a.sx) + Math.abs(a.ey - a.sy)) * this.L.cell;
                v.stretch = -0.1 * w;
              } else {
                const u = (x - W) / (1 - W);
                p = easeIn(u);
                v.stretch = 0.13 * Math.min(1, u * 1.6);
                if (!this.reducedMotion && now - (a.wake || 0) > 55) {
                  a.wake = now;
                  this._ring(v.x - DC[a.dir] * this.L.cell * 0.32, v.y - DR[a.dir] * this.L.cell * 0.32, this.L.cell * 0.1, 'rgba(255,255,255,.5)', now, 460);
                }
              }
            }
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
              this.onFishLeap?.(a.ex / this.W);
            }
            const u = clamp01((t - a.d1) / a.d2);
            const e = leapEase(u);
            v.stretch = 0.1 * (1 - u) * (1 - u) - 0.04 * Math.sin(u * Math.PI);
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
              v.stretch = 0;
              this._land(v, tgt, now);
              this.onFishLand?.(f, v.x / this.W);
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
            const e = leapEase(u);
            v.stretch = 0.08 * (1 - u) * (1 - u);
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
              v.stretch = 0;
              this._land(v, tgt, now);
              this.onFishLand?.(f, v.x / this.W);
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
      else if (
        f.loc === 'pond' &&
        !v.pop &&
        !v.fx &&
        !v.bloom &&
        !this.scoopMode &&
        this.hoverId !== f.id &&
        !((v.hl || 0) > 0.01) &&
        Math.abs(tgt.x - v.x) < 0.4 &&
        Math.abs(tgt.y - v.y) < 0.4 &&
        Math.abs(tgt.s - v.s) < 0.3 &&
        Math.abs(angleDelta(v.a, tgt.a)) < 0.01
      ) {
        v.x = tgt.x;
        v.y = tgt.y;
        v.a = tgt.a;
        v.s = tgt.s;
        rest.push([f, v, alpha]);
      } else live.push([f, v, swim, alpha]);
    }
    this._drawResting(rest, now);
    for (const [f, v, swim, alpha] of live) {
      v.layerShadow = false;
      this._drawOneFish(f, v, now, 0, swim, alpha);
    }
    for (const [f, v, lift, swim, alpha] of bowlFish) this._drawOneFish(f, v, now, lift, swim, alpha);
    for (const [f, v, lift, swim, alpha] of flying) {
      v.phase += dt * 10;
      this._drawOneFish(f, v, now, lift, swim, alpha);
    }
  }

  /**
   * Koi at rest in the pond: all their shadows first (under every koi), then the koi, straight
   * onto the screen from the cached pictures. (1.3.3 painted them into a picture of their own and
   * drew that: on Android such a picture may be kept in the phone's memory while the pictures it
   * is painted from live on the graphics chip, and then every change read whole sheets of
   * pictures back from the chip, a tenth of a second and more at each tap.)
   */
  _drawResting(rest, now) {
    const ctx = this.ctx;
    const base = this.koiBase();
    for (const [f, v] of rest) if (f.lotus < 0) drawKoiShadow(ctx, v.x, v.y, v.s, v.a, base, this.picDpr);
    for (const [f, v, alpha] of rest) {
      v.layerShadow = f.lotus < 0;
      this._drawOneFish(f, v, now, 0, false, alpha);
    }
  }

  _drawOneFish(f, v, now, lift, swim, alpha, into) {
    const ctx = into || this.ctx;
    let x = v.x;
    let y = v.y;
    let s = v.s;
    let a = v.a;
    let stretch = v.anim ? v.stretch || 0 : 0;
    if (v.fx) {
      const t = (now - v.fx.t0) / v.fx.dur;
      if (t >= 1) v.fx = null;
      else if (t > 0) {
        if (v.fx.type === 'bump') {
          // lunge to the blocker, squash on contact, bounce back past rest and settle
          const TC = 0.24;
          let o;
          if (t < TC) {
            const u = t / TC;
            o = 1 - (1 - u) * (1 - u);
            stretch += 0.1 * u;
          } else {
            const u = (t - TC) / (1 - TC);
            o = spring(u, 5.5, 2.2);
            stretch -= 0.16 * Math.exp(-u * 9);
          }
          x += v.fx.dx * o * v.fx.amp;
          y += v.fx.dy * o * v.fx.amp;
        } else if (v.fx.type === 'push') {
          // the koi that was hit gets shoved along the hit and wobbles back
          const o = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * spring(t, 4.5, 1.6);
          x += v.fx.dx * o * v.fx.amp;
          y += v.fx.dy * o * v.fx.amp;
          a += Math.sin(t * Math.PI * 3) * 0.12 * (1 - t);
        } else {
          x += Math.sin(t * 46) * v.fx.amp * (1 - t);
        }
      }
    }
    if (v.pop) {
      const t = (now - v.pop.t0) / v.pop.dur;
      if (t >= 1) v.pop = null;
      else if (v.pop.kind === 'in') s *= t <= 0 ? 0 : easeOutBack(clamp01(t));
      else if (v.pop.kind === 'land') {
        if (t > 0) {
          const k = spring(t, 5, 2.6);
          s *= 1 - 0.12 * k;
          stretch += 0.1 * k;
        }
      } else if (t > 0) s *= 1 + Math.sin(t * Math.PI) * 0.22;
    }
    if (s <= 0.5) return;
    const mystery = f.loc === 'pond' && !f.revealed;
    if (f.loc === 'pond' && f.lotus >= 0 && (v.bloom ? now < v.bloom.t0 + v.bloom.dur * 0.3 : this.game.isLocked(f))) alpha *= 0.55;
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
    const hover = this.hoverId === f.id && f.loc === 'pond' && !v.anim ? 1 : 0;
    v.hl = (v.hl || 0) + (hover - (v.hl || 0)) * 0.25;
    if (v.hl > 0.01) {
      const gr = ctx.createRadialGradient(x, y, 0, x, y, s * 0.8);
      gr.addColorStop(0, `rgba(255,255,255,${0.65 * v.hl * alpha})`);
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(x, y, s * 0.8, 0, TAU);
      ctx.fill();
      s *= 1 + 0.09 * v.hl;
    }
    // every koi of the level, resting or on the move, is drawn from cached pictures made once at
    // the largest size it is shown at (the pond, the hold row or a bowl) and drawn smaller as needed
    const base = this.koiBase();
    // one options object per koi, kept between frames: it also remembers the koi's cached pictures
    const opts = (v.ko ||= {});
    // a koi waiting in the pond holds one pose of its own (its pictures are made once)
    // (close to the straight pose, which is always made: a still pond needs no new pictures)
    opts.phase = f.loc === 'pond' && !v.anim ? 0.9 + (((f.id * 0.618) % 1) - 0.5) * 0.5 : v.phase;
    opts.swim = swim;
    opts.seed = f.id * 7 + 1;
    opts.mystery = mystery;
    opts.alpha = alpha;
    opts.lift = lift;
    opts.base = base;
    opts.dpr = this.picDpr;
    opts.noShadow = !!v.layerShadow && f.loc === 'pond' && !v.anim;
    if (Math.abs(stretch) > 0.004) {
      // squash and stretch along the body, not the screen
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.scale(1 + stretch, 1 - stretch * 0.7);
      ctx.rotate(-a);
      ctx.translate(-x, -y);
      drawKoi(ctx, x, y, s, a, f.color, opts);
      ctx.restore();
    } else drawKoi(ctx, x, y, s, a, f.color, opts);
    if (f.loc === 'pond' && f.spin && !into) drawSpinCached(ctx, x, y, this.L.cell, now, alpha, this.picDpr);
    if (f.loc === 'pond' && f.ice > 0) drawIceCached(ctx, x, y, this.L.cell, f.ice, now, this.picDpr);
    if (f.loc === 'pond' && f.lotus >= 0) {
      const locked = this.game.isLocked(f);
      const b = v.bloom;
      if (b) {
        const bt = (now - b.t0) / b.dur;
        if (bt >= 1) v.bloom = null;
        else drawLotus(ctx, x, y, this.L.cell, f.lotus, bt <= 0 ? 0 : easeOutCubic(bt), now);
      } else if (locked) drawLotusCached(ctx, x, y, this.L.cell, f.lotus, now, this.picDpr);
    }
    // a royal koi wears a crown in the corner of its cell: lit once its bowl is ready
    if (f.loc === 'pond' && f.royal) {
      const c = this.L.cell;
      drawCrownCached(ctx, x + c * 0.28, y - c * 0.3, c * CROWN, !this.game.isProud(f), this.picDpr);
    }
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
        case 'spark': {
          const x = p.x + p.vx * sec;
          const y = p.y + p.vy * sec + 30 * sec * sec;
          ctx.globalAlpha = 1 - t;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, p.r * (1 - t * 0.5), 0, TAU);
          ctx.fill();
          break;
        }
        case 'drop': {
          // water drops: stretched along their flight, with a bright core
          const x = p.x + p.vx * sec;
          const vy = p.vy + 520 * sec;
          const y = p.y + p.vy * sec + 260 * sec * sec;
          const sp = Math.hypot(p.vx, vy) || 1;
          const r = p.r * (1 - t * 0.4);
          ctx.globalAlpha = (1 - t) * 0.9;
          ctx.translate(x, y);
          ctx.rotate(Math.atan2(vy, p.vx));
          ctx.fillStyle = p.color === '#ffffff' ? 'rgba(230,248,255,.95)' : p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, r * (1 + Math.min(1.4, sp / 260)), r, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.9)';
          ctx.beginPath();
          ctx.arc(-r * 0.2, -r * 0.3, r * 0.35, 0, TAU);
          ctx.fill();
          break;
        }
        case 'foam': {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r0 * (1 + t));
          g.addColorStop(0, `rgba(255,255,255,${0.55 * (1 - t)})`);
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r0 * (1 + t), 0, TAU);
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
    const want = t.particle === 'firefly' ? 16 : t.particle === 'snow' ? 28 : t.particle === 'sparkle' ? 18 : 12;
    if (!front) {
      while (this.ambient.length < want) this.ambient.push(this._newAmbient(true));
      return;
    }
    const ctx = this.ctx;
    for (let i = 0; i < this.ambient.length; i++) {
      const p = this.ambient[i];
      p.life += dt;
      ctx.save();
      // (each look is painted once and drawn as a picture: a shape filled anew every frame cost a
      // phone's graphics thread more than the rest of the home screen together)
      if (t.particle === 'snow') {
        p.x += (p.vx * 0.3 + Math.sin(now / 900 + p.seed) * 10) * dt;
        p.y += p.vy * 0.75 * dt;
        ctx.globalAlpha = 0.9;
        const r = 1.6 + (p.seed % 3);
        const pic = this._ambPic('snow', 10, (g) => {
          g.beginPath();
          g.arc(0, 0, 5, 0, TAU);
          g.fill();
        });
        ctx.drawImage(pic, p.x - r, p.y - r, r * 2, r * 2);
      } else if (t.particle === 'sparkle') {
        p.y -= (8 + (p.seed % 7)) * dt;
        p.x += Math.sin(now / 1100 + p.seed) * 6 * dt;
        const tw = (Math.sin(now / 300 + p.seed * 5) + 1) / 2;
        const r = 2 + tw * 4;
        ctx.globalAlpha = 0.35 + tw * 0.65;
        const pic = this._ambPic('sparkle', 12, (g) => {
          g.beginPath();
          g.moveTo(0, -6);
          g.quadraticCurveTo(0, 0, 6, 0);
          g.quadraticCurveTo(0, 0, 0, 6);
          g.quadraticCurveTo(0, 0, -6, 0);
          g.quadraticCurveTo(0, 0, 0, -6);
          g.fill();
        });
        ctx.drawImage(pic, p.x - r, p.y - r, r * 2, r * 2);
      } else if (t.particle === 'firefly') {
        p.x += Math.cos(p.a) * 14 * dt;
        p.y += Math.sin(p.a) * 14 * dt;
        p.a += Math.sin(now / 900 + p.seed) * dt;
        const glow = (Math.sin(now / 500 + p.seed * 9) + 1) / 2;
        if (!this.fireflyImg || this.fireflyImg.dpr !== this.dpr) {
          const c = offCanvas();
          c.width = c.height = Math.ceil(20 * this.dpr);
          const fc = c.getContext('2d');
          fc.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
          const gr = fc.createRadialGradient(10, 10, 0, 10, 10, 10);
          gr.addColorStop(0, 'rgba(255,243,161,1)');
          gr.addColorStop(1, 'rgba(255,243,161,0)');
          fc.fillStyle = gr;
          fc.fillRect(0, 0, 20, 20);
          this.fireflyImg = { c, dpr: this.dpr };
        }
        ctx.globalAlpha = 0.5 + glow * 0.5;
        ctx.drawImage(this.fireflyImg.c, p.x - 10, p.y - 10, 20, 20);
      } else {
        p.x += (p.vx + Math.sin(now / 700 + p.seed) * 12) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = 0.85;
        const leaf = t.particle === 'leaf';
        const pic = this._ambPic(leaf ? 'leaf' : 'petal', 16, (g) => {
          g.beginPath();
          if (leaf) {
            g.moveTo(-7, 0);
            g.quadraticCurveTo(0, -6, 7, 0);
            g.quadraticCurveTo(0, 6, -7, 0);
          } else {
            g.ellipse(0, 0, 5, 3, 0, 0, TAU);
          }
          g.fill();
        });
        ctx.drawImage(pic, -8, -8, 16, 16);
      }
      ctx.restore();
      if (p.y > this.H + 20 || p.x < -30 || p.x > this.W + 30 || p.y < -60 || p.life > 40) this.ambient[i] = this._newAmbient(false);
    }
  }

  /** A drifting particle's look (`size` across, centered), painted once in the theme's color. */
  _ambPic(kind, size, paint) {
    const key = `${kind}|${this.theme.particleColor}|${this.dpr}`;
    const pics = (this._ambPics ||= new Map());
    let c = pics.get(key);
    if (!c) {
      c = offCanvas();
      c.width = c.height = Math.ceil(size * this.dpr);
      const g = c.getContext('2d');
      g.setTransform(this.dpr, 0, 0, this.dpr, (c.width / 2), (c.height / 2));
      g.fillStyle = this.theme.particleColor;
      paint(g);
      if (pics.size > 8) pics.clear();
      pics.set(key, c);
    }
    return c;
  }

  _newAmbient(initial) {
    const t = this.theme;
    if (t.particle === 'sparkle') {
      return { x: Math.random() * this.W, y: initial ? Math.random() * this.H : this.H + 10, seed: Math.random() * 100, life: 0 };
    }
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
