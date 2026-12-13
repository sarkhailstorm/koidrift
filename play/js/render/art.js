// Vector art drawn in code: no licensed assets, tiny download, crisp at any resolution.

export const KOI_COLORS = [
  { name: 'Red', fill: '#ef4b4b', dark: '#a8262b', patch: '#ff8f80' },
  { name: 'Orange', fill: '#ff922b', dark: '#b85c10', patch: '#ffc98b' },
  { name: 'Yellow', fill: '#ffd43b', dark: '#b78a00', patch: '#fff1a8' },
  { name: 'Green', fill: '#3fbf5f', dark: '#22753a', patch: '#9be8aa' },
  { name: 'Blue', fill: '#3a8ff0', dark: '#1a4f9c', patch: '#a9d4ff' },
  { name: 'Purple', fill: '#9d68e0', dark: '#5b36a8', patch: '#d6c4ff' },
  { name: 'Pink', fill: '#f77fb0', dark: '#b42a63', patch: '#ffd6e7' },
  { name: 'Pearl', fill: '#f6f4ef', dark: '#3d3f44', patch: '#2f3136' },
];
const MYSTERY = { fill: '#8d9db3', dark: '#4a586c', patch: '#a9b7c9' };

export const SYMBOLS = ['circle', 'triangle', 'square', 'diamond', 'star', 'plus', 'heart', 'moon'];

// The body outline in unit space (head at +x). `bend` flexes the back half sideways the way a
// swimming koi curves: the head stays steady and the curve grows toward the tail.
const bendAt = (x, bend) => (x < 0.12 ? bend * Math.pow((0.12 - x) / 0.47, 2) * 0.1 : 0);
function bodyPath(ctx, bend = 0) {
  const P = (x, y) => [x, y + bendAt(x, bend)];
  const pts = [
    P(0.44, 0), P(0.42, -0.15), P(0.16, -0.215), P(-0.04, -0.2), P(-0.2, -0.185), P(-0.3, -0.11), P(-0.35, -0.045),
    P(-0.35, 0.045), P(-0.3, 0.11), P(-0.2, 0.185), P(-0.04, 0.2), P(0.16, 0.215), P(0.42, 0.15),
  ];
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  ctx.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
  ctx.bezierCurveTo(pts[4][0], pts[4][1], pts[5][0], pts[5][1], pts[6][0], pts[6][1]);
  ctx.lineTo(pts[7][0], pts[7][1]);
  ctx.bezierCurveTo(pts[8][0], pts[8][1], pts[9][0], pts[9][1], pts[10][0], pts[10][1]);
  ctx.bezierCurveTo(pts[11][0], pts[11][1], pts[12][0], pts[12][1], pts[0][0], pts[0][1]);
  ctx.closePath();
}

// Koi skin used when drawKoi gets no `skin` option (the player's chosen skin).
let SKIN = 'classic';
/** The koi skin in use (for pictures that must be painted again when it changes). */
export function koiSkin() {
  return SKIN;
}
export function setKoiSkin(key) {
  SKIN = key || 'classic';
}

function rng(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
}

const dotCache = new Map();
function dotsFor(seed) {
  if (dotCache.has(seed)) return dotCache.get(seed);
  const rnd = rng(seed + 11);
  const out = [];
  for (let i = 0; i < 9; i++) out.push({ x: -0.28 + rnd() * 0.62, y: -0.15 + rnd() * 0.3, r: 0.022 + rnd() * 0.03 });
  dotCache.set(seed, out);
  return out;
}

// Half the body's width at x (unit space, no bend), sampled once from the outline curves; used to
// keep the twinkling stars inside the body without clipping every frame.
let HALF = null;
function halfWidthAt(x) {
  if (!HALF) {
    const segs = [
      [[0.44, 0], [0.42, -0.15], [0.16, -0.215], [-0.04, -0.2]],
      [[-0.04, -0.2], [-0.2, -0.185], [-0.3, -0.11], [-0.35, -0.045]],
    ];
    HALF = [];
    for (const [p0, p1, p2, p3] of segs) {
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        const u = 1 - t;
        const bx = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
        const by = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
        HALF.push([bx, -by]);
      }
    }
    HALF.sort((a, b) => a[0] - b[0]);
  }
  if (x <= HALF[0][0]) return HALF[0][1];
  for (let i = 1; i < HALF.length; i++) {
    if (HALF[i][0] >= x) {
      const [x0, y0] = HALF[i - 1];
      const [x1, y1] = HALF[i];
      return x1 > x0 ? y0 + ((x - x0) / (x1 - x0)) * (y1 - y0) : y1;
    }
  }
  return HALF[HALF.length - 1][1];
}

const starCache = new Map();
function starsFor(seed) {
  if (starCache.has(seed)) return starCache.get(seed);
  const rnd = rng(seed + 29);
  const out = [];
  for (let i = 0; i < 5; i++) {
    // clear of the eyes, and fully inside the body even at full twinkle
    const x = -0.24 + rnd() * 0.44;
    const r = 0.03 + rnd() * 0.025;
    const lim = Math.max(0, halfWidthAt(x) - r * 1.2 - 0.02);
    const y = Math.max(-lim, Math.min(lim, -0.13 + rnd() * 0.26));
    out.push({ x, y, r, ph: rnd() * 6.28 });
  }
  starCache.set(seed, out);
  return out;
}

function sparkleShape(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
}

/** Scale arcs across the body (shimmer and royal skins). */
function scaleArcs(ctx, color, alpha) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.014;
  for (let row = -2; row <= 2; row++) {
    for (let col = -3; col <= 4; col++) {
      const x = col * 0.08 + (row % 2 ? 0.04 : 0);
      const y = row * 0.055;
      ctx.beginPath();
      ctx.arc(x, y, 0.045, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

const patchCache = new Map();
function patchesFor(seed) {
  if (patchCache.has(seed)) return patchCache.get(seed);
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
  const n = 2 + Math.floor(rnd() * 2);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({ x: -0.25 + rnd() * 0.55, y: -0.12 + rnd() * 0.24, rx: 0.07 + rnd() * 0.08, ry: 0.05 + rnd() * 0.06, a: rnd() * Math.PI });
  }
  patchCache.set(seed, out);
  return out;
}

const sweepAt = (now, seed) => ((now / 1600 + seed * 0.37) % 1.6) - 0.5;
function sweepBand(ctx, skin, sweep) {
  const g = ctx.createLinearGradient(sweep - 0.15, -0.2, sweep + 0.15, 0.2);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, skin === 'royal' ? 'rgba(255,236,160,0.75)' : 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-0.4, -0.25, 0.9, 0.5);
}

/**
 * The body pattern for a skin, drawn inside the body clip. With anim false the moving parts (the
 * shimmer sweep, the twinkling stars) are left out: a cached koi draws those on top each frame.
 */
function drawPattern(ctx, skin, c, colorIdx, seed, now, anim = true) {
  const pearl = colorIdx === 7;
  ctx.save();
  const a0 = ctx.globalAlpha;
  if (skin === 'dots') {
    ctx.fillStyle = c.patch;
    ctx.globalAlpha *= pearl ? 0.9 : 0.75;
    for (const d of dotsFor(seed)) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (skin === 'tiger') {
    ctx.strokeStyle = c.dark;
    ctx.globalAlpha *= 0.55;
    ctx.lineWidth = 0.04;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const x = -0.22 + i * 0.11;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + 0.02, side * 0.22);
        ctx.quadraticCurveTo(x - 0.03, side * 0.12, x + 0.01, side * 0.04);
        ctx.stroke();
      }
    }
  } else if (skin === 'shimmer' || skin === 'royal') {
    if (skin === 'royal') {
      ctx.fillStyle = c.patch;
      ctx.globalAlpha *= pearl ? 0.9 : 0.5;
      for (const p of patchesFor(seed)) {
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.rx, p.ry, p.a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = a0;
    }
    scaleArcs(ctx, skin === 'royal' ? '#ffe08a' : '#ffffff', skin === 'royal' ? 0.55 : 0.4);
    // a band of light that sweeps along the body
    if (anim) sweepBand(ctx, skin, sweepAt(now, seed));
    if (skin === 'royal') {
      ctx.globalAlpha = a0 * 0.9;
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.moveTo(-0.3, 0);
      ctx.quadraticCurveTo(0.05, -0.02, 0.36, 0);
      ctx.stroke();
    }
  } else if (skin === 'starry') {
    ctx.fillStyle = c.patch;
    ctx.globalAlpha *= pearl ? 0.6 : 0.35;
    for (const p of patchesFor(seed)) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, p.a, 0, Math.PI * 2);
      ctx.fill();
    }
    if (anim) for (const st of starsFor(seed)) {
      const tw = 0.55 + 0.45 * Math.sin(now / 260 + st.ph);
      ctx.globalAlpha = a0 * tw;
      ctx.fillStyle = pearl ? '#ffd34d' : '#ffffff';
      sparkleShape(ctx, st.x, st.y, st.r * (0.8 + tw * 0.4));
      ctx.fill();
    }
  } else {
    ctx.fillStyle = c.patch;
    ctx.globalAlpha *= pearl ? 0.9 : 0.55;
    for (const p of patchesFor(seed)) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, p.a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ---------- koi ----------
// A koi is drawn in parts, in its own unit space (head along +x, body length about 1): its shadow on
// the floor, the tail, two pectoral fins, and the body with its pattern, shading and eyes. drawKoi
// paints them as curves, or (given opts.base, the koi's resting size) reuses a cached picture of
// each part, so a pond of 40 koi costs a few image draws per koi instead of hundreds of curves.
// The cached koi looks the same and still moves: the tail beats, the fins scull, the body flexes,
// and the shimmer sweep, the twinkling stars and the royal glow animate on top.

const SIDES = [-1, 1];
// body flex is cached in steps of 3 BEND_STEPs (drawKoiCached): the tail and fins, which move
// most, follow the swim exactly
const BEND_STEP = 0.0625;
const finAngle = (phase, side) => side * (0.85 + Math.sin(phase * 1.3 + side) * 0.2);

function koiTail(ctx, c, fancy, finEdge, detail, flex, a0) {
  ctx.beginPath();
  if (fancy) {
    ctx.moveTo(0.02, 0);
    ctx.bezierCurveTo(-0.12, -0.1, -0.3, -0.34 + flex, -0.44, -0.3);
    ctx.quadraticCurveTo(-0.3, -0.06, -0.4, 0);
    ctx.quadraticCurveTo(-0.3, 0.06, -0.44, 0.3);
    ctx.bezierCurveTo(-0.3, 0.34 - flex, -0.12, 0.1, 0.02, 0);
  } else {
    ctx.moveTo(0.02, 0);
    ctx.quadraticCurveTo(-0.1, -0.07, -0.28, -0.22 + flex);
    ctx.quadraticCurveTo(-0.2, -0.03, -0.255, 0);
    ctx.quadraticCurveTo(-0.2, 0.03, -0.28, 0.22 + flex);
    ctx.quadraticCurveTo(-0.1, 0.07, 0.02, 0);
  }
  ctx.globalAlpha = a0 * (fancy ? 0.7 : 0.82);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.lineWidth = 0.02;
  ctx.strokeStyle = finEdge;
  ctx.stroke();
  if (detail) {
    ctx.globalAlpha = a0 * 0.35;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.009;
    ctx.beginPath();
    const reach = fancy ? 0.36 : 0.24;
    for (const k of [-0.75, -0.4, 0, 0.4, 0.75]) {
      ctx.moveTo(-0.03, k * 0.02);
      ctx.quadraticCurveTo(-reach * 0.5, k * 0.09, -reach, k * (fancy ? 0.24 : 0.17));
    }
    ctx.stroke();
  }
}

/** A pectoral fin, translucent, with rays; drawn at its root. */
function koiFin(ctx, c, fancy, finEdge, detail, a0) {
  ctx.beginPath();
  if (fancy) ctx.ellipse(-0.08, 0, 0.17, 0.07, 0, 0, Math.PI * 2);
  else ctx.ellipse(-0.045, 0, 0.105, 0.05, 0, 0, Math.PI * 2);
  ctx.globalAlpha = a0 * (fancy ? 0.66 : 0.78);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.lineWidth = 0.016;
  ctx.strokeStyle = finEdge;
  ctx.stroke();
  if (detail) {
    ctx.globalAlpha = a0 * 0.35;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.008;
    ctx.beginPath();
    for (const k of [-0.5, 0, 0.5]) {
      ctx.moveTo(0.04, 0);
      ctx.lineTo(fancy ? -0.22 : -0.13, k * (fancy ? 0.07 : 0.045));
    }
    ctx.stroke();
  }
}

/** The royal skin's warm glow, k strong at its middle. */
function koiGlow(ctx, k) {
  const g = ctx.createRadialGradient(0.02, 0, 0.05, 0.02, 0, 0.5);
  g.addColorStop(0, `rgba(255,214,90,${k})`);
  g.addColorStop(1, 'rgba(255,214,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-0.5, -0.5, 1, 1);
}

/** Pelvic fins, then the body: pattern, roundness, scales, light, outline, eyes and whiskers. */
function koiBody(ctx, c, skin, colorIdx, seed, now, bend, phase, detail, whiskers, mystery, fancy, a0, anim) {
  // pelvic fins, smaller and further back
  if (detail && !fancy) {
    ctx.globalAlpha = a0 * 0.7;
    ctx.fillStyle = c.fill;
    for (const side of SIDES) {
      ctx.beginPath();
      ctx.ellipse(-0.12, side * 0.165 + bendAt(-0.12, bend), 0.06, 0.025, side * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = a0;
  bodyPath(ctx, bend);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (!mystery) drawPattern(ctx, skin, c, colorIdx, seed, now, anim);
  // roundness: the flanks fall into shade, the back catches the light
  const vol = ctx.createLinearGradient(0, -0.22, 0, 0.22);
  vol.addColorStop(0, 'rgba(0,0,0,0.26)');
  vol.addColorStop(0.3, 'rgba(0,0,0,0)');
  vol.addColorStop(0.7, 'rgba(0,0,0,0)');
  vol.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = vol;
  ctx.fillRect(-0.4, -0.25, 0.9, 0.5);
  if (detail && skin !== 'shimmer' && skin !== 'royal') scaleArcs(ctx, '#ffffff', 0.12);
  // light along the spine
  ctx.globalAlpha = a0 * 0.32;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0.08, -0.035, 0.27, 0.055, 0, 0, Math.PI * 2);
  ctx.fill();
  // the head is a shade darker toward the snout
  ctx.globalAlpha = a0 * 0.18;
  const head = ctx.createLinearGradient(0.2, 0, 0.45, 0);
  head.addColorStop(0, 'rgba(0,0,0,0)');
  head.addColorStop(1, c.dark);
  ctx.fillStyle = head;
  ctx.fillRect(0.2, -0.22, 0.26, 0.44);
  ctx.restore();
  bodyPath(ctx, bend);
  ctx.lineWidth = 0.024;
  ctx.strokeStyle = c.dark;
  ctx.stroke();
  if (detail) {
    // dorsal ridge and gill line
    ctx.globalAlpha = a0 * 0.4;
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.moveTo(0.14, 0);
    ctx.quadraticCurveTo(-0.05, bendAt(-0.05, bend) * 0.6, -0.22, bendAt(-0.22, bend));
    ctx.stroke();
    ctx.globalAlpha = a0 * 0.3;
    ctx.lineWidth = 0.012;
    for (const side of SIDES) {
      ctx.beginPath();
      ctx.arc(0.33, 0, 0.13, side > 0 ? 2.2 : -2.65, side > 0 ? 2.65 : -2.2);
      ctx.stroke();
    }
    ctx.globalAlpha = a0;
  }
  // eyes, with a catch light
  for (const side of SIDES) {
    ctx.fillStyle = '#16181d';
    ctx.beginPath();
    ctx.arc(0.3, 0.088 * side, 0.027, 0, Math.PI * 2);
    ctx.fill();
    if (detail) {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath();
      ctx.arc(0.306, 0.088 * side - 0.009, 0.009, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (whiskers) {
    // barbels: koi have little whiskers at the mouth
    ctx.strokeStyle = c.dark;
    ctx.globalAlpha = a0 * 0.55;
    ctx.lineWidth = 0.01;
    ctx.lineCap = 'round';
    for (const side of SIDES) {
      ctx.beginPath();
      ctx.moveTo(0.42, 0.04 * side);
      ctx.quadraticCurveTo(0.47, 0.07 * side, 0.46 + Math.sin(phase * 0.7) * 0.01, 0.11 * side);
      ctx.stroke();
    }
  }
}

function mysteryMark(ctx, x, y, size, lineWidth) {
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(40,52,70,.6)';
  ctx.lineWidth = lineWidth;
  ctx.font = `900 ${Math.round(size * 0.36)}px Nunito, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText('?', x, y + size * 0.01);
  ctx.fillText('?', x, y + size * 0.01);
}

/**
 * Draw a koi seen from above. Head points along +x before rotation.
 * opts: { phase, swim, seed, mystery, alpha, lift, skin, time, base, dpr }
 * base (with dpr): the koi's resting size on screen; when given, and the koi is in the water,
 * it is drawn from cached pictures made at that size (it may be drawn a little smaller or larger).
 */
export function drawKoi(ctx, x, y, size, angle, colorIdx, opts = {}) {
  if (opts.base > 0) {
    drawKoiCached(ctx, x, y, size, angle, colorIdx, opts);
    return;
  }
  const c = opts.mystery ? MYSTERY : KOI_COLORS[colorIdx] || MYSTERY;
  const skin = opts.skin || SKIN;
  const fancy = skin === 'butterfly' || skin === 'royal';
  const finEdge = skin === 'royal' ? '#e8b923' : c.dark;
  const now = opts.time ?? (typeof performance !== 'undefined' ? performance.now() : 0);
  const phase = opts.phase || 0;
  const swimAmt = opts.swim ? 1 : 0.35;
  // the body flexes a little behind the tail beat, which is what makes a swim look fluid
  const bend = Math.sin(phase - 0.9) * 0.55 * swimAmt;
  const wag = Math.sin(phase) * 0.42 * swimAmt;
  const lift = opts.lift || 0; // 0 in water, 1 in the air
  const detail = size > 34; // fine detail only where it can be seen
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;
  const a0 = ctx.globalAlpha;

  // shadow on the pond floor: further away and softer as the koi rises
  ctx.save();
  ctx.translate(0.06 + lift * 0.14, 0.1 + lift * 0.26);
  ctx.scale(1 - lift * 0.08, 1 - lift * 0.08);
  ctx.globalAlpha = a0 * (0.22 - lift * 0.1);
  ctx.fillStyle = '#03262e';
  bodyPath(ctx, bend);
  ctx.fill();
  ctx.restore();

  // tail fin: translucent, with rays
  ctx.save();
  ctx.translate(-0.31, bendAt(-0.33, bend));
  ctx.rotate(wag + bend * 0.5);
  koiTail(ctx, c, fancy, finEdge, detail, fancy ? Math.sin(phase * 1.4) * 0.03 : Math.sin(phase - 0.8) * 0.03 * swimAmt, a0);
  ctx.restore();

  // pectoral fins: sculling slowly
  for (const side of SIDES) {
    ctx.save();
    ctx.translate(0.15, 0.155 * side);
    ctx.rotate(finAngle(phase, side));
    koiFin(ctx, c, fancy, finEdge, detail, a0);
    ctx.restore();
  }
  ctx.globalAlpha = a0;

  if (skin === 'royal' && !opts.mystery) {
    ctx.save();
    koiGlow(ctx, 0.28 + (0.5 + 0.5 * Math.sin(now / 700 + (opts.seed || 0))) * 0.18);
    ctx.restore();
  }
  koiBody(ctx, c, skin, colorIdx, opts.seed || 0, now, bend, phase, detail, detail && size > 50, opts.mystery, fancy, a0, true);
  ctx.restore();

  if (opts.mystery) {
    ctx.save();
    mysteryMark(ctx, x, y, size, Math.max(1.5, size * 0.03));
    ctx.restore();
  }
}

// ---------- picture cache ----------
// Cached pictures live packed on sheets of 512px. Each sheet is drawn from as an ImageBitmap; a
// picture added since the last bitmap is drawn from the sheet itself until the next one is ready
// (flushPictureCache, once a frame). On Android a sheet is kept in the phone's memory and copied
// whole to the graphics chip after every change, so sheets are small: a new picture costs a
// 1 MB copy, not 4 (measured on a phone: half the late frames of 1024px sheets while playing).

const SHEET = 512;
const MAX_SHEETS = 24; // 24 MB of pictures at most; past that the cache starts over
let sheets = [];
let SPR = new Map();
let fontsReady = typeof document === 'undefined' || !document.fonts;
if (!fontsReady) document.fonts.ready.then(() => (fontsReady = true));

/**
 * A canvas for a picture made off screen. An OffscreenCanvas where there is one: made at launch,
 * Android keeps it on the graphics chip, like the screen's canvas. But once the ads have started
 * (their pages share the game's browser), every canvas made or re-sized after is kept in the
 * phone's memory instead: painting it, and drawing it onto the screen, costs the game's own thread
 * (a tenth of a second for a pond floor), and drawing pictures from the chip into it reads them
 * back from the chip, which is slower still. So the canvases drawn every frame are made at launch
 * and never re-sized (the game's, the Sanctuary's), and see withPictures for the previews.
 */
export function offCanvas(w = 1, h = 1) {
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
}

/** A canvas for the cache in use, and its context: kept in memory for a page's cache (see pictureCache). */
function cacheCanvas(w, h) {
  const cv = fromSheets ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : offCanvas(w, h);
  return { cv, g: cv.getContext('2d', fromSheets ? PAGE_2D : undefined) };
}

function newSheet() {
  const { cv, g } = cacheCanvas(SHEET, SHEET);
  const s = { cv, g, x: 0, y: 0, rowH: 0, ver: 0, at: 0, bmp: null, bmpVer: 0, busy: false };
  sheets.push(s);
  return s;
}

let GEN = 1; // bumped whenever the cache starts over
function resetPictures() {
  sheets = [];
  SPR = new Map();
  GEN++;
}

/**
 * A picture cache of its own, for koi drawn outside the game (the Style previews); see withPictures.
 * page: for pictures drawn on a small canvas of the page (a preview, a tip's picture), not the
 * game's. A small canvas is drawn in the phone's memory, and drawing a picture from the graphics
 * chip on it copies the picture back first, every time: 4 ms a picture, waiting on the chip (the
 * Shop's one swimming koi, 7 pictures a frame, cost a second of the game's thread as the panel
 * opened). So such a cache's sheets are kept in memory too (PAGE_2D), and drawn from straight
 * (no bitmaps), and so is the canvas they are drawn on: give it PAGE_2D as well.
 */
export const PAGE_2D = { willReadFrequently: true };

export function pictureCache(page = false) {
  return { sheets: [], spr: new Map(), page };
}

// the cache in use is one for the page (see pictureCache)
let fromSheets = false;

/** Runs fn with `cache` as the picture cache: what it draws is made into, and drawn from, that cache. */
export function withPictures(cache, fn) {
  const s0 = sheets;
  const p0 = SPR;
  const f0 = fromSheets;
  sheets = cache.sheets;
  SPR = cache.spr;
  fromSheets = !!cache.page;
  try {
    return fn();
  } finally {
    cache.sheets = sheets;
    cache.spr = SPR;
    sheets = s0;
    SPR = p0;
    fromSheets = f0;
  }
}

/** Frees a cache made by pictureCache (its bitmaps and sheets) straight away. */
export function dropPictures(cache) {
  for (const s of cache.sheets) {
    s.bmp?.close?.();
    s.bmp = null;
    s.cv.width = 1;
    s.cv.height = 1;
  }
  cache.sheets = [];
  cache.spr = new Map();
}

/** Which start of the picture cache this is: it changes whenever the cache starts over. */
export function pictureGen() {
  return GEN;
}

/** The cached pictures' names (for testing). */
export function pictureKeys() {
  return [...SPR.keys()];
}

/** How full the picture cache is (for testing). */
export function pictureStats() {
  const by = {};
  for (const [k, p] of SPR) {
    const t = (by[k[0]] ||= { n: 0, px: 0 });
    t.n++;
    t.px += (p.sw || 0) * (p.sh || 0);
  }
  return { sheets: sheets.length, pictures: SPR.size, gen: GEN, by };
}

/** Start the picture cache over if its sheets hold over `keep` million pixels, 4 MB each (call between levels). */
export function trimKoiCache(keep = 2) {
  if (sheets.length * SHEET * SHEET > keep * 1024 * 1024) resetPictures();
}

/**
 * Turns a sheet that gained pictures into a fresh bitmap (call once a frame). One sheet a frame,
 * once it has had no new picture for a moment: making a bitmap copies the whole sheet on the
 * game's thread (a few milliseconds when a level opens and every sheet is gaining pictures).
 * Until then its new pictures are drawn from the sheet itself.
 */
export function flushPictureCache() {
  if (fromSheets || typeof createImageBitmap === 'undefined') return;
  const now = performance.now();
  for (const s of sheets) {
    if (s.busy || s.ver === s.bmpVer || now - s.at < 150) continue;
    s.busy = true;
    const v = s.ver;
    createImageBitmap(s.cv).then(
      (b) => {
        s.bmp?.close?.();
        s.bmp = b;
        s.bmpVer = v;
        s.busy = false;
        // a full sheet gets no more pictures: once its bitmap has them all, free the sheet itself
        if (s.full && v === s.ver) {
          s.cv.width = 1;
          s.cv.height = 1;
        }
      },
      () => (s.busy = false),
    );
    return;
  }
}

/** A free W x H spot on a sheet (shelf packing). */
function place(W, H) {
  let s = sheets[sheets.length - 1] || newSheet();
  if (s.x + W > SHEET) {
    s.x = 0;
    s.y += s.rowH;
    s.rowH = 0;
  }
  if (s.y + H > SHEET) {
    s.full = true;
    if (sheets.length >= MAX_SHEETS) resetPictures();
    s = newSheet();
  }
  const at = { s, sx: s.x, sy: s.y };
  s.x += W;
  s.rowH = Math.max(s.rowH, H);
  return at;
}

/**
 * A cached picture of the box (x0, y0, w, h) in some unit space, at R pixels per unit, painted
 * once by paint(ctx, ox, oy) with that unit transform set (ox, oy: the unit origin in pixels).
 * Drawn back with blit() in the same unit space.
 */
function sprite(key, x0, y0, w, h, R, paint) {
  let p = SPR.get(key);
  if (p) return p;
  if (waitNew) return null;
  madeNow++;
  made++;
  const pad = 2;
  const W = Math.max(1, Math.ceil(w * R) + pad * 2);
  const H = Math.max(1, Math.ceil(h * R) + pad * 2);
  let s;
  let sx = 0;
  let sy = 0;
  if (W > SHEET / 2 || H > SHEET / 2) {
    // too big to share a sheet: a canvas of its own
    const { cv, g } = cacheCanvas(W, H);
    s = { cv, g, ver: 1, bmp: null, bmpVer: 0, own: true };
  } else {
    ({ s, sx, sy } = place(W + 1, H + 1));
  }
  const g = s.g;
  const ox = sx + pad - x0 * R;
  const oy = sy + pad - y0 * R;
  g.save();
  g.beginPath();
  g.rect(sx, sy, W, H);
  g.clip();
  g.setTransform(R, 0, 0, R, ox, oy);
  paint(g, ox, oy);
  g.restore();
  if (!s.own) {
    s.ver++;
    s.at = performance.now();
  }
  p = { s, sx, sy, sw: W, sh: H, ver: s.ver, x: x0 - pad / R, y: y0 - pad / R, w: W / R, h: H / R };
  SPR.set(key, p);
  return p;
}

function blit(ctx, p, dx = 0, dy = 0) {
  const s = p.s;
  ctx.drawImage(s.bmp && !fromSheets && p.ver <= s.bmpVer ? s.bmp : s.cv, p.sx, p.sy, p.sw, p.sh, p.x + dx, p.y + dy, p.w, p.h);
}

// unit-space boxes of each part, with room for outlines
const BODY_BOX = [-0.38, -0.26, 0.88, 0.52];
const SHADOW_BOX = [-0.37, -0.24, 0.83, 0.48];
const TAIL_BOX = [-0.3, -0.27, 0.34, 0.54];
const TAIL_BOX_FANCY = [-0.47, -0.39, 0.51, 0.78];
// one picture of a pectoral fin per koi color, turned as it sculls (and used for both sides)
const FIN_BOX = [-0.17, -0.07, 0.25, 0.14];
const FIN_BOX_FANCY = [-0.27, -0.09, 0.38, 0.18];

// The koi's own transform, set straight onto the context for each part (no save/restore: on a
// phone those cost more than the picture itself).
let FA = 1, FB = 0, FC = 0, FD = 1, FE = 0, FF = 0;
function partAt(ctx, tx, ty, rot, k = 1) {
  const e = FA * tx + FC * ty + FE;
  const f = FB * tx + FD * ty + FF;
  if (k !== 1) ctx.setTransform(FA * k, FB * k, FC * k, FD * k, e, f);
  else if (!rot) ctx.setTransform(FA, FB, FC, FD, e, f);
  else {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    ctx.setTransform(FA * c + FC * s, FB * c + FD * s, FC * c - FA * s, FD * c - FB * s, e, f);
  }
}

/**
 * The cached pictures one koi uses, kept on its opts object between frames so a frame looks
 * nothing up. Rebuilt when the koi's look or size changes, or the cache starts over.
 */
function koiParts(opts, ci, skin, pk, R, dk, wk) {
  const P = opts.__parts;
  if (P && P.gen === GEN && P.ci === ci && P.skin === skin && P.pk === pk && P.R === R && P.dk === dk && P.wk === wk) return P;
  return (opts.__parts = { gen: GEN, ci, skin, pk, R, dk, wk, body: [], shadow: [], tail: [], band: [], fin: null, glow: null, star: null, mark: null });
}

// ---------- pacing the painting for the graphics chip ----------
// A picture costs a phone's graphics chip about a millisecond to paint, but the page only a tenth
// of that to ask for. A budget timed on the page therefore let dozens through in one frame, and
// the frame then waited on the graphics chip: a visible hitch (up to a tenth of a second as a
// level opened). Painting is paced by count instead: at most so many pictures in any 16 ms.

let made = 0; // pictures painted so far (a big painting counts as several: notePainted)
const win = { t: -1e9, n: 0 };

/** All the pictures painted so far. */
export function picturesMade() {
  return made;
}

/** A painting outside the picture cache (a pond floor) counts as n pictures for the pacing. */
export function notePainted(n) {
  made += n;
}

/** How many more pictures fit in the current 16 ms window, at `per` a window. */
export function paintRoom(per) {
  const now = performance.now();
  if (now - win.t >= 16) {
    win.t = now;
    win.n = made;
  }
  return per - (made - win.n);
}

// pictures a frame: painting ahead in idle moments, and on demand during play
export const PAINT_IDLE = 3;
const PAINT_PLAY = 4;

/**
 * Runs a generator of painting jobs in idle moments, at most `per` pictures a frame (a number, or
 * a function giving it), while alive() holds; onDone() once all are done.
 */
export function paceIdle(jobs, per = PAINT_IDLE, alive = () => true, onDone = null) {
  const idle = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 250 }) : (fn) => setTimeout(() => fn({ timeRemaining: () => 6 }), 40);
  const n = typeof per === 'function' ? per : () => per;
  const step = (dl) => {
    if (!alive()) return;
    const end = performance.now() + Math.min(8, Math.max(2, dl.timeRemaining()));
    while (performance.now() < end && paintRoom(n()) > 0) {
      if (jobs.next().done) {
        onDone?.();
        return;
      }
    }
    // the frame's share is used: on in the next frame
    if (paintRoom(n()) <= 0) setTimeout(() => idle(step), 16);
    else idle(step);
  };
  idle(step);
}

// A frame of play makes one new koi pose at most (a pose takes a phone some milliseconds): a koi
// that needs another this frame is drawn in the nearest pose there is, and gets it next frame.
let budgetEnd = Infinity;
let madeNow = 0;
let waitNew = false;

/** From now on this frame may make new poses for `ms` milliseconds, and always one; none: no limit. */
export function pictureBudget(ms) {
  budgetEnd = ms == null ? Infinity : performance.now() + ms;
  madeNow = 0;
}

/** Can a pose be made now (else it waits a frame)? */
function mayPaint() {
  return madeNow === 0 || budgetEnd === Infinity || (performance.now() < budgetEnd && paintRoom(PAINT_PLAY) > 0);
}

/** Pose `q` of a koi part if it can be had now, else the nearest pose made (towards the straight one, which is always made). */
function nearestPose(q, step, get) {
  waitNew = !mayPaint();
  try {
    for (;;) {
      if (q === 0) waitNew = false;
      const p = get(q);
      if (p) return p;
      q -= Math.sign(q) * Math.min(step, Math.abs(q));
    }
  } finally {
    waitNew = false;
  }
}

function shadowPicture(R, bq) {
  return sprite(`s|${R}|${bq}`, ...SHADOW_BOX, R, (g) => {
    g.fillStyle = '#03262e';
    bodyPath(g, bq * BEND_STEP);
    g.fill();
  });
}

function tailPicture(P, c, ci, fk, dk, R, fq, fancy, finEdge, detail) {
  return (P.tail[fq + 4] ||= sprite(`t|${ci}|${fk}|${dk}|${R}|${fq}`, ...(fancy ? TAIL_BOX_FANCY : TAIL_BOX), R, (g) => koiTail(g, c, fancy, finEdge, detail, fq * 0.01, 1)));
}

function finPicture(P, c, ci, fk, dk, R, fancy, finEdge, detail) {
  return (P.fin ||= sprite(`f|${ci}|${fk}|${dk}|${R}`, ...(fancy ? FIN_BOX_FANCY : FIN_BOX), R, (g) => koiFin(g, c, fancy, finEdge, detail, 1)));
}

function bodyPicture(P, c, ci, skin, pk, dk, whiskers, R, bq, colorIdx, seed, now, detail, mystery, fancy) {
  return (P.body[bq + 12] ||= sprite(`b|${ci}|${skin}|${pk}|${dk}${whiskers ? 1 : 0}|${R}|${bq}`, ...BODY_BOX, R, (g) =>
    koiBody(g, c, skin, colorIdx, seed, now, bq * BEND_STEP, 0, detail, whiskers, mystery, fancy, 1, false),
  ));
}

function glowPicture(P, R) {
  return (P.glow ||= sprite(`g|${R}`, -0.5, -0.5, 1, 1, R, (g) => koiGlow(g, 1)));
}

function starPicture(P, R, pearl) {
  return (P.star ||= sprite(`*|${pearl ? 1 : 0}|${R}`, -1, -1, 2, 2, Math.max(4, R * 0.07), (g) => {
    g.fillStyle = pearl ? '#ffd34d' : '#ffffff';
    sparkleShape(g, 0, 0, 1);
    g.fill();
  }));
}

function markPicture(P, R, dpr) {
  const mark = (P.mark ||= sprite(`?|${R}|${fontsReady ? 1 : 0}`, -0.2, -0.23, 0.4, 0.48, R, (g, ox, oy) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    mysteryMark(g, ox, oy, R, Math.max(1.5 * dpr, R * 0.03));
  }));
  // made before the font loaded: made again once it has
  if (!fontsReady) P.mark = null;
  return mark;
}

/**
 * Paint ahead every picture drawKoi needs for a koi at rest or, with opts.swim, swimming in place
 * (opts as drawKoi gets them), drawing nothing: its body in each bend with their shadows, its tail
 * beats, its fin and the extras of its skin. A koi at rest gets its swimming bends as it swims off.
 */
export function warmKoi(colorIdx, opts) {
  const steps = warmKoiSteps(colorIdx, opts);
  while (!steps.next().done);
}

/** warmKoi a pose at a time (it pauses after each body pose it paints): for idle moments. */
export function* warmKoiSteps(colorIdx, opts) {
  const mystery = !!opts.mystery || !KOI_COLORS[colorIdx];
  const c = mystery ? MYSTERY : KOI_COLORS[colorIdx];
  const ci = mystery ? 'm' : colorIdx;
  const skin = opts.skin || SKIN;
  const fancy = skin === 'butterfly' || skin === 'royal';
  const base = opts.base;
  const R = Math.max(8, Math.round(base * (opts.dpr || 1)));
  const detail = base > 34;
  const whiskers = detail && base > 50;
  const seed = opts.seed || 0;
  const dk = detail ? 1 : 0;
  const pk = mystery || skin === 'tiger' || skin === 'shimmer' ? 0 : seed;
  const P = koiParts(opts, ci, skin, pk, R, dk, whiskers);
  const fk = skin === 'royal' ? 'r' : fancy ? 'f' : 'n';
  const finEdge = skin === 'royal' ? '#e8b923' : c.dark;
  const now = performance.now();
  // at rest the body bends at most one step either way, swimming three (see drawKoiCached)
  const bend = opts.swim ? 9 : 3;
  for (let bq = -bend; bq <= bend; bq += 3) {
    P.shadow[bq + 12] ||= shadowPicture(R, bq);
    if (P.body[bq + 12]) continue;
    bodyPicture(P, c, ci, skin, pk, dk, whiskers, R, bq, colorIdx, seed, now, detail, mystery, fancy);
    yield;
  }
  const beat = fancy || opts.swim ? 3 : 1;
  for (let fq = -beat; fq <= beat; fq++) {
    if (P.tail[fq + 4]) continue;
    tailPicture(P, c, ci, fk, dk, R, fq, fancy, finEdge, detail);
    yield;
  }
  finPicture(P, c, ci, fk, dk, R, fancy, finEdge, detail);
  if (skin === 'royal' && !mystery) glowPicture(P, R);
  if (skin === 'starry' && !mystery) starPicture(P, R, colorIdx === 7);
  if (opts.mystery) markPicture(P, R, opts.dpr || 1);
}

/**
 * Just the shadow a koi at rest casts on the pond floor (what drawKoi draws first), for a layer
 * of shadows drawn once and reused while the koi stay put (then drawKoi gets noShadow).
 */
export function drawKoiShadow(ctx, x, y, size, angle, base, dpr) {
  const R = Math.max(8, Math.round(base * (dpr || 1)));
  const p = shadowPicture(R, 0);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  ctx.globalAlpha *= 0.22;
  blit(ctx, p, 0.06, 0.1);
  ctx.restore();
}

function drawKoiCached(ctx, x, y, size, angle, colorIdx, opts) {
  const mystery = !!opts.mystery || !KOI_COLORS[colorIdx];
  const c = mystery ? MYSTERY : KOI_COLORS[colorIdx];
  const ci = mystery ? 'm' : colorIdx;
  const skin = opts.skin || SKIN;
  const fancy = skin === 'butterfly' || skin === 'royal';
  const now = opts.time ?? performance.now();
  const phase = opts.phase || 0;
  const swimAmt = opts.swim ? 1 : 0.35;
  const bendNow = Math.sin(phase - 0.9) * 0.55 * swimAmt;
  // the body flex in steps of 3 BEND_STEPs: 3 pictures at rest, 7 while swimming, made once per koi
  const bq = Math.round(bendNow / (BEND_STEP * 3)) * 3;
  const wag = Math.sin(phase) * 0.42 * swimAmt;
  const base = opts.base;
  const R = Math.max(8, Math.round(base * (opts.dpr || 1)));
  const detail = base > 34;
  const whiskers = detail && base > 50;
  const seed = opts.seed || 0;
  const dk = detail ? 1 : 0;
  // patterns that do not depend on the koi's seed are shared by every koi of that color
  const pk = mystery || skin === 'tiger' || skin === 'shimmer' ? 0 : seed;
  const P = koiParts(opts, ci, skin, pk, R, dk, whiskers);
  const fk = skin === 'royal' ? 'r' : fancy ? 'f' : 'n';
  const finEdge = skin === 'royal' ? '#e8b923' : c.dark;

  const m = ctx.getTransform();
  const ma = m.a, mb = m.b, mc = m.c, md = m.d, me = m.e, mf = m.f;
  const alpha0 = ctx.globalAlpha;
  const a0 = opts.alpha != null ? alpha0 * opts.alpha : alpha0;
  const cs = Math.cos(angle) * size;
  const sn = Math.sin(angle) * size;
  FA = ma * cs + mc * sn;
  FB = mb * cs + md * sn;
  FC = mc * cs - ma * sn;
  FD = md * cs - mb * sn;
  FE = ma * x + mc * y + me;
  FF = mb * x + md * y + mf;

  if (!opts.noShadow) {
    // on the pond floor: further away, smaller and fainter as the koi rises out of the water
    const lift = opts.lift || 0;
    const shadow = P.shadow[bq + 12] || nearestPose(bq, 3, (q) => (P.shadow[q + 12] ||= shadowPicture(R, q)));
    ctx.globalAlpha = a0 * (0.22 - lift * 0.1);
    partAt(ctx, 0.06 + lift * 0.14, 0.1 + lift * 0.26, 0, 1 - lift * 0.08);
    blit(ctx, shadow);
    ctx.globalAlpha = a0;
  }

  const fq = Math.round((fancy ? Math.sin(phase * 1.4) * 0.03 : Math.sin(phase - 0.8) * 0.03 * swimAmt) / 0.01);
  const tail = P.tail[fq + 4] || nearestPose(fq, 1, (q) => tailPicture(P, c, ci, fk, dk, R, q, fancy, finEdge, detail));
  partAt(ctx, -0.31, bendAt(-0.33, bendNow), wag + bendNow * 0.5);
  blit(ctx, tail);

  const fin = finPicture(P, c, ci, fk, dk, R, fancy, finEdge, detail);
  partAt(ctx, 0.15, -0.155, finAngle(phase, -1));
  blit(ctx, fin);
  partAt(ctx, 0.15, 0.155, finAngle(phase, 1));
  blit(ctx, fin);
  partAt(ctx, 0, 0, 0);
  if (skin === 'royal' && !mystery) {
    const glow = glowPicture(P, R);
    ctx.globalAlpha = a0 * (0.28 + (0.5 + 0.5 * Math.sin(now / 700 + seed)) * 0.18);
    blit(ctx, glow);
    ctx.globalAlpha = a0;
  }

  const body = P.body[bq + 12] || nearestPose(bq, 3, (q) => bodyPicture(P, c, ci, skin, pk, dk, whiskers, R, q, colorIdx, seed, now, detail, mystery, fancy));
  blit(ctx, body);

  if (!mystery && (skin === 'shimmer' || skin === 'royal')) {
    // the band of light sweeping along the body: pictures of it at 81 steps, cut to the body
    const i = Math.round((sweepAt(now, seed) + 0.5) / 0.02);
    const band = (P.band[i] ||= sprite(`w|${skin}|${R}|${i}`, ...BODY_BOX, R, (g) => {
      bodyPath(g, 0);
      g.fillStyle = '#ffffff';
      g.fill();
      g.globalCompositeOperation = 'source-in';
      sweepBand(g, skin, i * 0.02 - 0.5);
    }));
    blit(ctx, band);
  } else if (!mystery && skin === 'starry') {
    const star = starPicture(P, R, colorIdx === 7);
    const src = star.s.bmp && !fromSheets && star.ver <= star.s.bmpVer ? star.s.bmp : star.s.cv;
    for (const st of starsFor(seed)) {
      const tw = 0.55 + 0.45 * Math.sin(now / 260 + st.ph);
      const r = st.r * (0.8 + tw * 0.4);
      ctx.globalAlpha = a0 * tw;
      ctx.drawImage(src, star.sx, star.sy, star.sw, star.sh, st.x + star.x * r, st.y + star.y * r, star.w * r, star.h * r);
    }
  }
  ctx.globalAlpha = alpha0;

  if (opts.mystery) {
    // the question mark stays upright and is not faded with the koi
    const mark = markPicture(P, R, opts.dpr || 1);
    ctx.setTransform(ma * size, mb * size, mc * size, md * size, FE, FF);
    blit(ctx, mark);
  }
  ctx.setTransform(ma, mb, mc, md, me, mf);
}

export function drawSymbol(ctx, x, y, r, symIdx, fill = '#fff', stroke = 'rgba(0,0,0,.55)') {
  const sym = SYMBOLS[symIdx];
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  switch (sym) {
    case 'circle':
      ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
      break;
    case 'triangle':
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.92, r * 0.72);
      ctx.lineTo(-r * 0.92, r * 0.72);
      ctx.closePath();
      break;
    case 'square':
      ctx.rect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5);
      break;
    case 'diamond':
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.8, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r * 0.8, 0);
      ctx.closePath();
      break;
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      break;
    case 'plus': {
      const w = r * 0.36;
      ctx.rect(-w, -r, w * 2, r * 2);
      ctx.rect(-r, -w, r * 2, w * 2);
      break;
    }
    case 'heart':
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.6, -r * 1.1, 0, -r * 0.4);
      ctx.bezierCurveTo(r * 0.6, -r * 1.1, r * 1.3, -r * 0.1, 0, r * 0.9);
      break;
    default: // moon
      ctx.arc(0, 0, r * 0.85, Math.PI * 0.3, Math.PI * 1.7);
      ctx.arc(r * 0.35, 0, r * 0.6, Math.PI * 1.45, Math.PI * 0.55, true);
      ctx.closePath();
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.5, r * 0.28);
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill(sym === 'plus' ? 'nonzero' : 'nonzero');
  ctx.restore();
}

/** A wet river stone sitting in the water, lit from the top left. */
export function drawStone(ctx, x, y, size, seed) {
  ctx.save();
  ctx.translate(x, y);
  const r = size * 0.4;
  const rnd = rng(Math.round(seed * 97) + 3);
  // where the stone meets the water: a dark contact ring and a light ripple line
  ctx.fillStyle = 'rgba(2,36,46,.28)';
  ctx.beginPath();
  ctx.ellipse(r * 0.12, r * 0.22, r * 1.08, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.08, r * 1.12, r * 1.0, 0, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.beginPath();
  const pts = 11;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wob = 0.84 + 0.16 * Math.sin(seed * 3.7 + i * 2.1) + 0.04 * Math.sin(seed + i * 5.3);
    const px = Math.cos(a) * r * wob;
    const py = Math.sin(a) * r * wob * 0.9;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.15);
  g.addColorStop(0, '#c9cfd2');
  g.addColorStop(0.55, '#8c979e');
  g.addColorStop(1, '#55616a');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // grain: small flecks of lighter and darker mineral
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.16)' : 'rgba(30,40,45,.16)';
    ctx.beginPath();
    ctx.arc((rnd() - 0.5) * r * 1.7, (rnd() - 0.5) * r * 1.5, r * (0.03 + rnd() * 0.05), 0, Math.PI * 2);
    ctx.fill();
  }
  // a darker, wet band at the waterline
  const wet = ctx.createLinearGradient(0, r * 0.3, 0, r);
  wet.addColorStop(0, 'rgba(20,40,50,0)');
  wet.addColorStop(1, 'rgba(20,40,50,.35)');
  ctx.fillStyle = wet;
  ctx.fillRect(-r, 0, r * 2, r);
  // moss
  ctx.fillStyle = 'rgba(86,140,70,.6)';
  ctx.beginPath();
  ctx.ellipse(r * 0.35, r * 0.32, r * 0.3, r * 0.17, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,170,80,.45)';
  ctx.beginPath();
  ctx.ellipse(r * 0.28, r * 0.26, r * 0.14, r * 0.08, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(45,55,62,.85)';
  ctx.lineWidth = Math.max(1, size * 0.022);
  ctx.stroke();
  // a wet shine
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, -r * 0.38, r * 0.3, r * 0.12, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath();
  ctx.arc(-r * 0.46, -r * 0.42, r * 0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A block of ice around a frozen koi, with the number of koi still to leave before it melts. */
export function drawIce(ctx, x, y, size, n, t, withGlint = true) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(x, y);
  roundRect(ctx, -s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.3);
  const g = ctx.createLinearGradient(-s, -s, s, s);
  g.addColorStop(0, 'rgba(240,250,255,.78)');
  g.addColorStop(0.5, 'rgba(200,232,250,.55)');
  g.addColorStop(1, 'rgba(160,210,240,.7)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // frost along the edges
  const fr = ctx.createRadialGradient(0, 0, s * 0.4, 0, 0, s * 1.3);
  fr.addColorStop(0, 'rgba(255,255,255,0)');
  fr.addColorStop(1, 'rgba(255,255,255,.55)');
  ctx.fillStyle = fr;
  ctx.fillRect(-s, -s, s * 2, s * 2);
  // cracks
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = Math.max(1, size * 0.018);
  ctx.beginPath();
  ctx.moveTo(-s * 0.75, -s * 0.1);
  ctx.lineTo(-s * 0.35, -s * 0.32);
  ctx.lineTo(-s * 0.12, -s * 0.62);
  ctx.moveTo(-s * 0.35, -s * 0.32);
  ctx.lineTo(-s * 0.45, -s * 0.7);
  ctx.moveTo(s * 0.25, s * 0.7);
  ctx.lineTo(s * 0.5, s * 0.35);
  ctx.lineTo(s * 0.78, s * 0.28);
  ctx.stroke();
  ctx.restore();
  // bevel: bright top-left edge, darker bottom-right edge
  ctx.lineWidth = Math.max(1.5, size * 0.045);
  ctx.strokeStyle = 'rgba(255,255,255,.95)';
  roundRect(ctx, -s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.3);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.strokeStyle = 'rgba(90,150,190,.55)';
  roundRect(ctx, -s * 0.8, -s * 0.8, s * 1.6, s * 1.6, s * 0.24);
  ctx.stroke();
  if (withGlint) iceGlint(ctx, 0, 0, s, (Math.sin(t / 700 + x) + 1) / 2);
  // counter badge
  const br = size * 0.17;
  const bg = ctx.createLinearGradient(0, -s * 0.72 - br, 0, -s * 0.72 + br);
  bg.addColorStop(0, '#3a8fd8');
  bg.addColorStop(1, '#1a5f9e');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(s * 0.72, -s * 0.72, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(1.5, size * 0.03);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${Math.round(br * 1.25)}px Nunito, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), s * 0.72, -s * 0.72 + br * 0.05);
  ctx.restore();
}

function iceGlint(ctx, x, y, s, glint) {
  ctx.fillStyle = `rgba(255,255,255,${0.35 + glint * 0.45})`;
  ctx.beginPath();
  ctx.ellipse(x - s * 0.45, y - s * 0.58, s * 0.32, s * 0.08, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A pond turtle seen from above, paddling. `angle` is its heading, `phase` drives the flippers,
 * `hide` (0..1) pulls its head and flippers into the shell (after a koi bumps into it).
 */
export function drawTurtle(ctx, x, y, size, angle, phase, hide = 0, dpr = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  const out = 1 - hide * 0.75;
  const skin = '#8fae5a';
  const skinDark = '#4f6b2a';
  // shadow
  ctx.fillStyle = 'rgba(2,30,40,.25)';
  ctx.beginPath();
  ctx.ellipse(0.05, 0.08, 0.36, 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  // flippers: front pair sweeps, back pair kicks out of phase
  const flip = (fx, fy, len, wid, base, swing) => {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(fx * out, fy * side);
      ctx.rotate(side * (base + Math.sin(phase + (fx < 0 ? Math.PI : 0)) * swing));
      ctx.beginPath();
      ctx.ellipse(0, side * len * 0.45 * out, wid, len * 0.5 * out, 0, 0, Math.PI * 2);
      ctx.fillStyle = skin;
      ctx.fill();
      ctx.strokeStyle = skinDark;
      ctx.lineWidth = 0.02;
      ctx.stroke();
      ctx.restore();
    }
  };
  flip(0.16, 0.2, 0.26, 0.07, 0.5, 0.45);
  flip(-0.2, 0.2, 0.16, 0.05, -0.5, 0.3);
  // tail
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(-0.3, -0.03);
  ctx.lineTo(-0.3 - 0.1 * out, 0);
  ctx.lineTo(-0.3, 0.03);
  ctx.fill();
  // head
  const hx = 0.32 + 0.08 * out;
  ctx.beginPath();
  ctx.ellipse(hx, 0, 0.1, 0.08, 0, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.strokeStyle = skinDark;
  ctx.lineWidth = 0.02;
  ctx.stroke();
  if (out > 0.5) {
    ctx.fillStyle = '#1b1d22';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(hx + 0.04, side * 0.045, 0.017, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // shell: it never changes, so a turtle drawn every frame (dpr given) uses a cached picture
  if (dpr) {
    const R = Math.max(8, Math.round(size * dpr));
    blit(ctx, sprite(`shell|${R}`, -0.36, -0.3, 0.72, 0.6, R, (g) => turtleShell(g)));
  } else turtleShell(ctx);
  ctx.restore();
}

function turtleShell(ctx) {
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.34, 0.28, 0, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-0.08, -0.08, 0.02, 0, 0, 0.36);
  g.addColorStop(0, '#8a9a45');
  g.addColorStop(0.6, '#5e7330');
  g.addColorStop(1, '#3d4f1d');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#2f3d16';
  ctx.lineWidth = 0.025;
  ctx.stroke();
  // scutes: a center row of plates and a ring of side plates
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.34, 0.28, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(40,52,20,.75)';
  ctx.lineWidth = 0.016;
  const hex = (cx, cy, r) => {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const px = cx + Math.cos(a) * r * 1.15;
      const py = cy + Math.sin(a) * r;
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  };
  for (const cx of [-0.16, 0, 0.16]) hex(cx, 0, 0.075);
  ctx.beginPath();
  for (const cx of [-0.16, 0, 0.16]) {
    for (const side of [-1, 1]) {
      ctx.moveTo(cx, side * 0.075);
      ctx.lineTo(cx, side * 0.3);
    }
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,220,.22)';
  ctx.beginPath();
  ctx.ellipse(-0.08, -0.1, 0.16, 0.06, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * A lotus bud of color `colorIdx` holding a koi. `open` 0 is a closed bud, 1 a full bloom about
 * to vanish (the bloom animation). The bud's color says which bowl opens it.
 */
export function drawLotus(ctx, x, y, size, colorIdx, open = 0, t = 0) {
  const c = KOI_COLORS[colorIdx] || KOI_COLORS[6];
  const r = size * 0.3;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= open > 0.6 ? 1 - (open - 0.6) / 0.4 : 1;
  const sway = Math.sin(t / 900 + x * 0.05) * 0.05;
  ctx.rotate(sway + open * 0.6);
  const spread = 1 + open * 0.9;
  // a ring in the key color, so it reads even at a glance
  ctx.strokeStyle = c.fill;
  ctx.lineWidth = Math.max(2, size * 0.06);
  ctx.globalAlpha *= 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.18 * spread, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha /= 0.9;
  const petal = (len, wid, a, fillA, fillB) => {
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(wid, -len * 0.25, wid * 0.8, -len * 0.8, 0, -len);
    ctx.bezierCurveTo(-wid * 0.8, -len * 0.8, -wid, -len * 0.25, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, fillA);
    g.addColorStop(1, fillB);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = c.dark;
    ctx.lineWidth = Math.max(0.8, size * 0.014);
    ctx.stroke();
    ctx.restore();
  };
  for (let k = 0; k < 6; k++) petal(r * 1.05 * spread, r * 0.42, (k / 6) * Math.PI * 2, '#ffffff', c.fill);
  for (let k = 0; k < 5; k++) petal(r * 0.75 * (1 + open * 0.5), r * 0.32, (k / 5) * Math.PI * 2 + 0.6, '#fff7fb', c.patch);
  // the center: a tight bud tip when closed, a golden seed pod when open
  ctx.fillStyle = open > 0.2 ? '#ffd34d' : c.patch;
  ctx.beginPath();
  ctx.arc(0, 0, r * (0.18 + open * 0.15), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Spinner koi marker: two curved arrows circling clockwise around the koi, the way it will turn.
 * `t` (ms) drives a slow rotation; pass 0 for a still picture.
 */
export function drawSpin(ctx, x, y, size, t, alpha = 1) {
  const r = size * 0.47;
  const w = Math.max(2, size * 0.07);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((t / 2600) % (Math.PI * 2));
  ctx.globalAlpha *= alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let k = 0; k < 2; k++) {
    const a0 = k * Math.PI + 0.35;
    const a1 = a0 + Math.PI * 0.62;
    const tip = [Math.cos(a1) * r, Math.sin(a1) * r];
    // tangent pointing clockwise (increasing angle) at the arrow tip
    const tx = -Math.sin(a1);
    const ty = Math.cos(a1);
    const nx = Math.cos(a1);
    const ny = Math.sin(a1);
    const h = size * 0.14;
    const head = () => {
      ctx.beginPath();
      ctx.moveTo(tip[0] + tx * h * 0.9, tip[1] + ty * h * 0.9);
      ctx.lineTo(tip[0] - tx * h * 0.3 + nx * h * 0.75, tip[1] - ty * h * 0.3 + ny * h * 0.75);
      ctx.lineTo(tip[0] - tx * h * 0.3 - nx * h * 0.75, tip[1] - ty * h * 0.3 - ny * h * 0.75);
      ctx.closePath();
    };
    ctx.strokeStyle = '#5b36a8';
    ctx.lineWidth = w + Math.max(2, size * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    head();
    ctx.lineWidth = Math.max(2, size * 0.04);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a1);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    head();
    ctx.fill();
  }
  ctx.restore();
}

/** A lily pad, with veins and a lighter center; `warn` tints it red (the waiting row is filling). */
export function drawLilyPad(ctx, x, y, r, rot, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (opts.squash) ctx.scale(1 + opts.squash, 1 + opts.squash);
  ctx.rotate(rot);
  ctx.globalAlpha *= opts.alpha ?? 1;
  // shadow on the water
  ctx.fillStyle = 'rgba(0,40,40,.18)';
  ctx.beginPath();
  ctx.ellipse(r * 0.08, r * 0.12, r, r * 0.96, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, 0.35, Math.PI * 2 - 0.05);
  ctx.closePath();
  if (opts.warn) {
    ctx.fillStyle = `rgba(240,90,90,${0.6 + opts.warn * 0.35})`;
  } else {
    const g = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.05, 0, 0, r);
    g.addColorStop(0, opts.fill ? opts.fill : '#86c86f');
    g.addColorStop(1, opts.fill ? opts.fill : '#4a9448');
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = opts.warn ? '#b83232' : '#2f6d32';
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.stroke();
  // veins
  ctx.strokeStyle = 'rgba(255,255,255,.26)';
  ctx.lineWidth = Math.max(1, r * 0.045);
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = 0.65 + i * 0.84;
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a + 0.15) * r * 0.5, Math.sin(a + 0.15) * r * 0.5, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
  }
  ctx.stroke();
  // a curled, lighter rim catching the light
  ctx.strokeStyle = 'rgba(220,255,200,.35)';
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, Math.PI * 1.05, Math.PI * 1.6);
  ctx.stroke();
  if (opts.flower) {
    ctx.fillStyle = '#ffd6e7';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(r * 0.35 + Math.cos(a) * r * 0.16, -r * 0.3 + Math.sin(a) * r * 0.16, r * 0.14, r * 0.07, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.arc(r * 0.35, -r * 0.3, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Glazed porcelain bowl seen from above, with a colored band naming the koi it wants. */
export function drawBowl(ctx, x, y, r, colorIdx, opts = {}) {
  const c = KOI_COLORS[colorIdx];
  ctx.save();
  ctx.translate(x, y);
  if (opts.scale) ctx.scale(opts.scale, opts.scale);
  if (opts.wobble) ctx.scale(1 + opts.wobble, 1 - opts.wobble * 0.6);
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.fillStyle = 'rgba(0,40,40,.26)';
  ctx.beginPath();
  ctx.ellipse(r * 0.08, r * 0.18, r * 1.04, r * 1.0, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.08, 0, 0, r * 1.02);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#eef2f3');
  g.addColorStop(1, '#c9d2d6');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#aab6bb';
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.stroke();
  // glazed color band with a light streak
  ctx.strokeStyle = c.fill;
  ctx.lineWidth = r * 0.14;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.83, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = r * 0.04;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.86, Math.PI * 1.05, Math.PI * 1.45);
  ctx.stroke();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = Math.max(1, r * 0.025);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
  ctx.stroke();
  // water inside, with the bowl's inner wall shading it
  const w = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.05, 0, 0, r * 0.75);
  w.addColorStop(0, '#c8f3f1');
  w.addColorStop(0.7, '#62c3c6');
  w.addColorStop(1, '#3f9ea6');
  ctx.fillStyle = w;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
  if (opts.ripple) {
    ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - opts.ripple)})`;
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.beginPath();
    ctx.arc(0, 0, r * (0.2 + opts.ripple * 0.5), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.24, r * 0.08, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // empty slot hints
  if (opts.filled != null) {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = i < opts.filled ? c.fill : 'rgba(255,255,255,.6)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.83, Math.sin(a) * r * 0.83, r * 0.08, 0, Math.PI * 2);
      ctx.fill();
      if (i < opts.filled) {
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = Math.max(1, r * 0.025);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  if (opts.symbol) drawSymbol(ctx, x, y - r * 0.83 * (opts.scale || 1), r * 0.13, colorIdx);
}

/**
 * drawBowl from a cached picture, for bowls drawn every frame (dpr: the canvas's pixel ratio).
 * Same options as drawBowl; a ripple or wobble is drawn as curves.
 */
function bowlPicture(rk, colorIdx, filled, dpr) {
  return sprite(`bowl|${colorIdx}|${rk}|${dpr}|${filled ?? 'n'}`, -1.06 * rk, -1.06 * rk, 2.2 * rk, 2.27 * rk, dpr, (g) => drawBowl(g, 0, 0, rk, colorIdx, { filled }));
}

/** Make a bowl's picture ahead of time (see drawBowlCached). */
export function warmBowl(r, colorIdx, filled, dpr) {
  if (r > 0) bowlPicture(Math.round(r * 4) / 4 || r, colorIdx, filled, dpr);
}

export function drawBowlCached(ctx, x, y, r, colorIdx, opts, dpr) {
  if (opts.ripple || opts.wobble || !(r > 0)) {
    drawBowl(ctx, x, y, r, colorIdx, opts);
    return;
  }
  const rk = Math.round(r * 4) / 4 || r;
  const p = bowlPicture(rk, colorIdx, opts.filled, dpr);
  ctx.save();
  ctx.translate(x, y);
  const sc = (opts.scale || 1) * (r / rk);
  if (sc !== 1) ctx.scale(sc, sc);
  ctx.globalAlpha *= opts.alpha ?? 1;
  blit(ctx, p);
  ctx.restore();
  if (opts.symbol) drawSymbol(ctx, x, y - r * 0.83 * (opts.scale || 1), r * 0.13, colorIdx);
}

// sizes of cached pictures snap to quarter pixels; the small difference is made up when drawing
const snap = (v) => Math.round(v * 4) / 4 || v;

function drawPicture(ctx, p, x, y, rot, scale) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (scale !== 1) ctx.scale(scale, scale);
  blit(ctx, p);
  ctx.restore();
}

/** drawIce from a cached picture, its glint still moving. */
function icePicture(k, n, dpr) {
  return sprite(`ice|${k}|${n}|${dpr}|${fontsReady ? 1 : 0}`, -0.5 * k, -0.56 * k, 1.08 * k, 1.06 * k, dpr, (g) => drawIce(g, 0, 0, k, n, 0, false));
}

function lotusPicture(k, colorIdx, dpr) {
  return sprite(`lotus|${k}|${colorIdx}|${dpr}`, -0.42 * k, -0.42 * k, 0.84 * k, 0.84 * k, dpr, (g) => drawLotus(g, 0, 0, k, colorIdx, 0, 0));
}

/**
 * A royal koi's crown, `size` wide. Lit (gold, with a soft glow) when the koi's bowl is ready and
 * it can swim; dim (pale and grey) while it has to wait.
 */
export function drawCrown(ctx, x, y, size, lit = true) {
  const w = size;
  const h = size * 0.66;
  ctx.save();
  ctx.translate(x, y);
  if (lit) {
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.85);
    glow.addColorStop(0, 'rgba(255,226,110,.55)');
    glow.addColorStop(1, 'rgba(255,226,110,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }
  const outline = () => {
    ctx.beginPath();
    ctx.moveTo(-w / 2, h * 0.5);
    ctx.lineTo(-w / 2, -h * 0.22);
    ctx.lineTo(-w * 0.24, h * 0.08);
    ctx.lineTo(0, -h * 0.5);
    ctx.lineTo(w * 0.24, h * 0.08);
    ctx.lineTo(w / 2, -h * 0.22);
    ctx.lineTo(w / 2, h * 0.5);
    ctx.closePath();
  };
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, lit ? '#fff0a0' : '#eceae4');
  g.addColorStop(1, lit ? '#f0a400' : '#a9a497');
  ctx.lineJoin = 'round';
  outline();
  ctx.lineWidth = Math.max(1.5, w * 0.16);
  ctx.strokeStyle = lit ? '#8a4f00' : '#6d6a62';
  ctx.stroke();
  ctx.fillStyle = g;
  ctx.fill();
  // the band and three jewels
  ctx.fillStyle = lit ? 'rgba(138,79,0,.35)' : 'rgba(80,78,72,.3)';
  ctx.fillRect(-w / 2 + w * 0.06, h * 0.22, w - w * 0.12, h * 0.12);
  for (const [jx, jy, c] of [[-w / 2, -h * 0.22, '#e5484d'], [0, -h * 0.5, '#3fa7ff'], [w / 2, -h * 0.22, '#e5484d']]) {
    ctx.beginPath();
    ctx.arc(jx, jy, Math.max(1.2, w * 0.1), 0, Math.PI * 2);
    ctx.fillStyle = lit ? c : '#cfccc4';
    ctx.fill();
  }
  ctx.restore();
}

function crownPicture(k, lit, dpr) {
  return sprite(`crown|${k}|${lit ? 1 : 0}|${dpr}`, -0.9 * k, -0.9 * k, 1.8 * k, 1.8 * k, dpr, (g) => drawCrown(g, 0, 0, k, lit));
}

/** drawCrown from a cached picture. */
export function drawCrownCached(ctx, x, y, size, lit, dpr) {
  const k = snap(size);
  drawPicture(ctx, crownPicture(k, lit, dpr), x, y, 0, size / k);
}

/** Make the pictures of a koi's ice (every thickness down to 1), lotus bud and crown ahead of time. */
export function warmCover(size, ice, lotus, dpr, royal = false, spin = false) {
  const k = snap(size);
  if (spin) spinPicture(k, dpr);
  for (let n = ice; n >= 1; n--) icePicture(k, n, dpr);
  if (lotus >= 0) lotusPicture(k, lotus, dpr);
  if (royal) {
    const c = snap(size * CROWN);
    crownPicture(c, true, dpr);
    crownPicture(c, false, dpr);
  }
}

/** A crown is this share of a pond cell wide. */
export const CROWN = 0.34;

export function drawIceCached(ctx, x, y, size, n, t, dpr) {
  const k = snap(size);
  const p = icePicture(k, n, dpr);
  drawPicture(ctx, p, x, y, 0, size / k);
  iceGlint(ctx, x, y, size * 0.5, (Math.sin(t / 700 + x) + 1) / 2);
}

function spinPicture(k, dpr) {
  return sprite(`spin|${k}|${dpr}`, -0.66 * k, -0.66 * k, 1.32 * k, 1.32 * k, dpr, (g) => drawSpin(g, 0, 0, k, 0));
}

/** drawSpin from a cached picture, turning (the arrows' strokes were re-traced every frame). */
export function drawSpinCached(ctx, x, y, size, t, alpha, dpr) {
  const k = snap(size);
  const p = spinPicture(k, dpr);
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * alpha;
  drawPicture(ctx, p, x, y, (t / 2600) % (Math.PI * 2), size / k);
  ctx.globalAlpha = a0;
}

/** A closed lotus bud (drawLotus with open 0) from a cached picture, still swaying. */
export function drawLotusCached(ctx, x, y, size, colorIdx, t, dpr) {
  const k = snap(size);
  const p = lotusPicture(k, colorIdx, dpr);
  drawPicture(ctx, p, x, y, Math.sin(t / 900 + x * 0.05) * 0.05, size / k);
}

/** drawLilyPad from a cached picture (a warning pad is drawn as curves: its color pulses). */
export function drawLilyPadCached(ctx, x, y, r, rot, opts, dpr) {
  if (opts.warn || !(r > 0)) {
    drawLilyPad(ctx, x, y, r, rot, opts);
    return;
  }
  const k = snap(r);
  const p = sprite(`pad|${k}|${dpr}|${opts.fill || ''}|${opts.flower ? 1 : 0}`, -1.1 * k, -1.1 * k, 2.26 * k, 2.3 * k, dpr, (g) => drawLilyPad(g, 0, 0, k, 0, { fill: opts.fill, flower: opts.flower }));
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * (opts.alpha ?? 1);
  drawPicture(ctx, p, x, y, rot, (r / k) * (1 + (opts.squash || 0)));
  ctx.globalAlpha = a0;
}

/** One line of text from a cached picture, centered on x with its baseline at y. */
export function drawTextCached(ctx, text, x, y, px, weight, color, spacing, dpr) {
  const w = text.length * px * 1.05 + spacing * text.length + 8;
  const p = sprite(`txt|${text}|${px}|${weight}|${color}|${spacing}|${dpr}|${fontsReady ? 1 : 0}`, -w / 2, -px * 1.1, w, px * 1.5, dpr, (g) => {
    g.font = `${weight} ${px}px Nunito, system-ui, sans-serif`;
    g.fillStyle = color;
    g.textAlign = 'center';
    if (spacing && 'letterSpacing' in g) g.letterSpacing = `${spacing}px`;
    g.fillText(text, 0, 0);
  });
  ctx.drawImage(p.s.bmp && !fromSheets && p.ver <= p.s.bmpVer ? p.s.bmp : p.s.cv, p.sx, p.sy, p.sw, p.sh, x + p.x, y + p.y, p.w, p.h);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
