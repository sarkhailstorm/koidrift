// Sanctuary koi, drawn from their genome. The body is a flexible spine that bends as the fish
// swims; patches are laid out in body space (along the spine, across the body) and mapped onto
// the bent body, so the patterns bend with the fish like real markings. No images are used.

import { BODY_COLORS, PATCH_COLORS, PATTERNS } from './genetics.js';
import { Rng, hashInt } from '../core/rng.js';

const TAU = Math.PI * 2;
const N = 16; // spine segments
const PROF_S = [0, 0.03, 0.08, 0.16, 0.26, 0.38, 0.52, 0.66, 0.8, 0.9, 1];
const PROF_W = [0.64, 0.76, 0.86, 0.95, 1, 0.97, 0.84, 0.62, 0.4, 0.27, 0.19];

function widthAt(s) {
  for (let i = 1; i < PROF_S.length; i++) {
    if (s <= PROF_S[i]) {
      const t = (s - PROF_S[i - 1]) / (PROF_S[i] - PROF_S[i - 1]);
      return PROF_W[i - 1] + (PROF_W[i] - PROF_W[i - 1]) * t;
    }
  }
  return PROF_W[PROF_W.length - 1];
}
const WIDTHS = Array.from({ length: N + 1 }, (_, i) => widthAt(i / N));

/** Mixes a #rrggbb color toward white (amt > 0) or black (amt < 0). */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255;
  const k = Math.abs(amt);
  r = Math.round(r + (t - r) * k);
  g = Math.round(g + (t - g) * k);
  b = Math.round(b + (t - b) * k);
  return `rgb(${r},${g},${b})`;
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------- pattern layout (body space) ----------

const layoutCache = new Map();

function layoutOf(g) {
  const key = `${g.seed}|${g.pattern}|${g.amount}|${g.body}|${g.patch}`;
  const hit = layoutCache.get(key);
  if (hit) return hit;
  const rng = new Rng(hashInt(g.seed * 17 + g.pattern * 1013 + 5) || 1);
  const r = () => rng.float();
  const P = PATCH_COLORS[g.patch].color;
  const dark = g.body === 5 ? '#f4f1ea' : '#1c1e24';
  const amt = g.amount;
  const shapes = [];
  const fx = {};
  const blob = (s, v, rs, rv, color, irr = 0.4, alpha = 1) =>
    shapes.push({ k: 'blob', s, v, rs, rv, color, alpha, pts: Array.from({ length: 10 }, () => 1 - irr / 2 + r() * irr) });
  const dot = (s, v, rad, color, alpha = 1) => shapes.push({ k: 'dot', s, v, r: rad, color, alpha });
  switch (PATTERNS[g.pattern].key) {
    case 'crown':
      blob(0.12, (r() - 0.5) * 0.1, 0.07 + amt * 0.035, 0.5 + amt * 0.2, P, 0.12);
      break;
    case 'patches': {
      const n = 2 + Math.round(amt * 3);
      for (let i = 0; i < n; i++) {
        const s = 0.08 + ((i + 0.2 + r() * 0.6) / n) * 0.74;
        blob(s, (r() - 0.5) * 0.7, 0.06 + amt * 0.08 + r() * 0.03, 0.55 + r() * 0.65, P, 0.5);
      }
      break;
    }
    case 'twotone': {
      const n = 2 + Math.round(amt * 2);
      for (let i = 0; i < n; i++) {
        const s = 0.1 + ((i + 0.2 + r() * 0.6) / n) * 0.7;
        blob(s, (r() - 0.5) * 0.6, 0.06 + amt * 0.07, 0.5 + r() * 0.6, P, 0.5);
      }
      const k = 3 + Math.round(r() * 4);
      for (let i = 0; i < k; i++) blob(0.22 + r() * 0.62, (r() - 0.5) * 1.6, 0.018 + r() * 0.025, 0.18 + r() * 0.2, P === '#1d1f25' ? '#f8f5ee' : dark, 0.5);
      break;
    }
    case 'spots': {
      const n = 4 + Math.round(amt * 8);
      for (let i = 0; i < n; i++) blob(0.1 + r() * 0.78, (r() - 0.5) * 1.5, 0.02 + r() * 0.03, 0.22 + r() * 0.22, P, 0.15);
      break;
    }
    case 'saddle':
      blob(0.46 + (r() - 0.5) * 0.08, 0, 0.13 + amt * 0.1, 1.35, P, 0.3);
      if (r() < 0.6) blob(0.1, 0, 0.05, 0.45, P, 0.2);
      break;
    case 'stripes': {
      const n = 4 + Math.round(amt * 4);
      for (let i = 0; i < n; i++) {
        shapes.push({ k: 'band', s: 0.16 + (i / Math.max(1, n - 1)) * 0.66, w: 0.022 + amt * 0.022, curve: 0.04 + r() * 0.05, color: P, alpha: 0.95 });
      }
      break;
    }
    case 'netted':
      fx.net = P === '#1d1f25' ? '#f8f5ee' : '#24324a';
      for (let i = 0; i < 4; i++) {
        const s = 0.2 + i * 0.17 + r() * 0.05;
        blob(s, -1.05, 0.08, 0.45 + amt * 0.25, P, 0.3);
        blob(s + 0.03, 1.05, 0.08, 0.45 + amt * 0.25, P, 0.3);
      }
      break;
    case 'freckles': {
      const n = 20 + Math.round(amt * 32);
      for (let i = 0; i < n; i++) dot(0.08 + r() * 0.82, (r() - 0.5) * 1.7, 0.006 + r() * 0.01, P);
      break;
    }
    case 'lightning': {
      const pts = [];
      const n = 6 + Math.round(r() * 3);
      for (let i = 0; i <= n; i++) pts.push([0.1 + (i / n) * 0.78, (i % 2 ? 1 : -1) * (0.25 + r() * 0.25)]);
      shapes.push({ k: 'zig', pts, w: 0.18 + amt * 0.22, color: P, alpha: 1 });
      break;
    }
    case 'sakura': {
      const n = 3 + Math.round(amt * 5);
      for (let i = 0; i < n; i++) shapes.push({ k: 'flower', s: 0.12 + r() * 0.72, v: (r() - 0.5) * 1.3, r: 0.03 + r() * 0.022, rot: r() * TAU, color: '#f7a8c4', alpha: 1 });
      for (let i = 0; i < 5; i++) blob(0.1 + r() * 0.8, (r() - 0.5) * 1.6, 0.012, 0.12, '#ffd6e5', 0.3);
      break;
    }
    case 'galaxy': {
      fx.galaxy = true;
      const neb = ['#7d5bd6', '#3b6fd8', '#d45ba3'];
      for (let i = 0; i < 4; i++) blob(0.15 + r() * 0.7, (r() - 0.5) * 1.2, 0.08 + r() * 0.08, 0.6 + r() * 0.6, neb[i % 3], 0.7, 0.45);
      for (let i = 0; i < 26; i++) dot(0.06 + r() * 0.86, (r() - 0.5) * 1.6, 0.003 + r() * 0.005, '#ffffff', 0.9);
      fx.stars = Array.from({ length: 4 }, () => ({ s: 0.15 + r() * 0.7, v: (r() - 0.5) * 1.2, r: 0.016 + r() * 0.01, ph: r() * TAU }));
      break;
    }
    case 'dragon':
      fx.scales = '#ffd75e';
      fx.barbels = true;
      shapes.push({ k: 'zig', pts: Array.from({ length: 9 }, (_, i) => [0.08 + i * 0.1, Math.sin(i * 1.3) * 0.12]), w: 0.22, color: P === '#f5c23c' ? '#d7302b' : P, alpha: 0.95 });
      break;
    case 'ghost':
      fx.ghost = true;
      for (let i = 0; i < 3; i++) blob(0.15 + r() * 0.7, (r() - 0.5) * 0.8, 0.08 + amt * 0.06, 0.6 + r() * 0.5, P, 0.5, 0.28);
      break;
    default:
      break; // solid
  }
  const out = { shapes, fx };
  if (layoutCache.size > 400) layoutCache.delete(layoutCache.keys().next().value);
  layoutCache.set(key, out);
  return out;
}

// ---------- spine ----------

const SP = { x: new Float32Array(N + 1), y: new Float32Array(N + 1), nx: new Float32Array(N + 1), ny: new Float32Array(N + 1), hw: new Float32Array(N + 1) };

/**
 * Builds the spine from the head backward. The swimming wave grows toward the tail; `bend`
 * curls the whole body (turning).
 */
function buildSpine(hx, hy, ang, L, W, phase, amp, bend) {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const lat = L * (amp * Math.pow(s, 1.6) * Math.sin(phase - s * 5.6) + bend * s * s);
    const lx = -s * L;
    SP.x[i] = hx + lx * ca - lat * sa;
    SP.y[i] = hy + lx * sa + lat * ca;
    SP.hw[i] = W * WIDTHS[i];
  }
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(N, i + 1);
    let dx = SP.x[a] - SP.x[b];
    let dy = SP.y[a] - SP.y[b];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d;
    dy /= d;
    // normal points to the fish's left
    SP.nx[i] = -dy;
    SP.ny[i] = dx;
  }
}

/** Point at body coordinates (s along the spine 0..1, v across -1..1). */
function at(s, v, out) {
  const f = Math.max(0, Math.min(N, s * N));
  const i = Math.min(N - 1, Math.floor(f));
  const t = f - i;
  const x = SP.x[i] + (SP.x[i + 1] - SP.x[i]) * t;
  const y = SP.y[i] + (SP.y[i + 1] - SP.y[i]) * t;
  const nx = SP.nx[i] + (SP.nx[i + 1] - SP.nx[i]) * t;
  const ny = SP.ny[i] + (SP.ny[i + 1] - SP.ny[i]) * t;
  const hw = SP.hw[i] + (SP.hw[i + 1] - SP.hw[i]) * t;
  out[0] = x + nx * v * hw;
  out[1] = y + ny * v * hw;
  return out;
}
const tmp = [0, 0];

function angleAt(s) {
  const i = Math.max(0, Math.min(N - 1, Math.floor(s * N)));
  return Math.atan2(SP.y[i] - SP.y[i + 1], SP.x[i] - SP.x[i + 1]);
}

function smoothPoly(ctx, pts) {
  const n = pts.length;
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

function outlinePath(ctx, dx = 0, dy = 0) {
  ctx.beginPath();
  // a blunt, rounded snout: start on the right cheek and curve around the nose to the left
  const fx = SP.x[0] - SP.x[1];
  const fy = SP.y[0] - SP.y[1];
  const fl = Math.hypot(fx, fy) || 1;
  const reach = SP.hw[0] * 0.9;
  const ux = fx / fl;
  const uy = fy / fl;
  const h0 = SP.hw[0];
  const nose = [SP.x[0] + ux * reach + dx, SP.y[0] + uy * reach + dy];
  const r0 = [SP.x[0] - SP.nx[0] * h0 + dx, SP.y[0] - SP.ny[0] * h0 + dy];
  const l0 = [SP.x[0] + SP.nx[0] * h0 + dx, SP.y[0] + SP.ny[0] * h0 + dy];
  const k = 0.56;
  ctx.moveTo(r0[0], r0[1]);
  ctx.bezierCurveTo(r0[0] + ux * reach * k, r0[1] + uy * reach * k, nose[0] - SP.nx[0] * h0 * k, nose[1] - SP.ny[0] * h0 * k, nose[0], nose[1]);
  ctx.bezierCurveTo(nose[0] + SP.nx[0] * h0 * k, nose[1] + SP.ny[0] * h0 * k, l0[0] + ux * reach * k, l0[1] + uy * reach * k, l0[0], l0[1]);
  // left side, head to tail
  let px = l0[0];
  let py = l0[1];
  for (let i = 1; i <= N; i++) {
    const x = SP.x[i] + SP.nx[i] * SP.hw[i] + dx;
    const y = SP.y[i] + SP.ny[i] * SP.hw[i] + dy;
    ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    px = x;
    py = y;
  }
  // round the tail stem across to the right side
  for (let i = N; i >= 0; i--) {
    const x = SP.x[i] - SP.nx[i] * SP.hw[i] + dx;
    const y = SP.y[i] - SP.ny[i] * SP.hw[i] + dy;
    ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
    px = x;
    py = y;
  }
  ctx.lineTo(r0[0], r0[1]);
  ctx.closePath();
}

// ---------- fins ----------

function finColor(g) {
  if (PATTERNS[g.pattern].key === 'ghost') return 'rgba(235,245,255,0.28)';
  const b = BODY_COLORS[g.body].base;
  return rgba(b, g.butterfly ? 0.5 : 0.62);
}

function drawPectorals(ctx, g, L, phase, s, scale) {
  const fly = g.butterfly;
  const len = L * (fly ? 0.27 : 0.15) * scale;
  const wid = L * (fly ? 0.11 : 0.065) * scale;
  const col = finColor(g);
  const edge = rgba(BODY_COLORS[g.body].shade, 0.45);
  const ang = angleAt(s);
  for (const side of [1, -1]) {
    at(s, side * 0.82, tmp);
    ctx.save();
    ctx.translate(tmp[0], tmp[1]);
    ctx.rotate(ang);
    ctx.scale(1, side);
    ctx.rotate(Math.PI * 0.78 + Math.sin(phase * 0.55 + side) * (fly ? 0.2 : 0.14));
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.35, -wid * 1.2, len, -wid * 0.55 + (fly ? Math.sin(phase * 0.8) * wid * 0.3 : 0));
    ctx.quadraticCurveTo(len * 0.75, wid * 0.55, 0, wid * 0.32);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(0.6, L * 0.006);
    ctx.stroke();
    // fin rays
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = Math.max(0.5, L * 0.004);
    ctx.beginPath();
    for (let k = 1; k <= 3; k++) {
      ctx.moveTo(len * 0.05, wid * 0.1);
      ctx.lineTo(len * (0.55 + k * 0.13), -wid * (0.75 - k * 0.22));
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawTail(ctx, g, L, phase, amp) {
  const fly = g.butterfly;
  const len = L * (fly ? 0.42 : 0.24);
  const spread = L * (fly ? 0.28 : 0.17);
  const ang = Math.atan2(SP.y[N] - SP.y[N - 2], SP.x[N] - SP.x[N - 2]) + Math.sin(phase - 6.4) * amp * 1.8;
  ctx.save();
  ctx.translate(SP.x[N], SP.y[N]);
  ctx.rotate(ang);
  const w = fly ? Math.sin(phase * 0.9) * spread * 0.12 : 0;
  ctx.beginPath();
  ctx.moveTo(-L * 0.02, 0);
  ctx.bezierCurveTo(len * 0.3, -spread * 0.25, len * 0.75, -spread * 1.05 + w, len, -spread + w);
  ctx.quadraticCurveTo(len * 0.7, -spread * 0.2, len * 0.62, 0);
  ctx.quadraticCurveTo(len * 0.7, spread * 0.2, len, spread - w);
  ctx.bezierCurveTo(len * 0.75, spread * 1.05 - w, len * 0.3, spread * 0.25, -L * 0.02, 0);
  ctx.closePath();
  ctx.fillStyle = finColor(g);
  ctx.fill();
  ctx.strokeStyle = rgba(BODY_COLORS[g.body].shade, 0.4);
  ctx.lineWidth = Math.max(0.6, L * 0.006);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = Math.max(0.5, L * 0.004);
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) {
    if (!k) continue;
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, (k * spread) / 5, len * 0.92, (k * spread) / 2.4);
  }
  ctx.stroke();
  ctx.restore();
}

// ---------- body markings ----------

const ptsBuf = Array.from({ length: 12 }, () => [0, 0]);

function drawShapes(ctx, lay, L, now) {
  for (const sh of lay.shapes) {
    ctx.globalAlpha = sh.alpha ?? 1;
    ctx.fillStyle = sh.color;
    if (sh.k === 'blob') {
      const pts = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU;
        const f = sh.pts[k];
        pts.push(at(sh.s + Math.cos(a) * sh.rs * f, sh.v + Math.sin(a) * sh.rv * f, ptsBuf[k]).slice());
      }
      ctx.beginPath();
      smoothPoly(ctx, pts);
      ctx.fill();
    } else if (sh.k === 'dot') {
      at(sh.s, sh.v, tmp);
      ctx.beginPath();
      ctx.arc(tmp[0], tmp[1], Math.max(0.5, sh.r * L), 0, TAU);
      ctx.fill();
    } else if (sh.k === 'band') {
      const left = [];
      const right = [];
      for (let k = 0; k <= 6; k++) {
        const v = -1.3 + (k / 6) * 2.6;
        const s = sh.s + sh.curve * (1 - v * v * 0.5);
        left.push(at(s - sh.w / 2, v, [0, 0]));
        right.push(at(s + sh.w / 2, v, [0, 0]));
      }
      ctx.beginPath();
      smoothPoly(ctx, left.concat(right.reverse()));
      ctx.fill();
    } else if (sh.k === 'zig') {
      const left = [];
      const right = [];
      for (const [s, v] of sh.pts) {
        left.push(at(s, v - sh.w, [0, 0]));
        right.push(at(s, v + sh.w, [0, 0]));
      }
      ctx.beginPath();
      smoothPoly(ctx, left.concat(right.reverse()));
      ctx.fill();
    } else if (sh.k === 'flower') {
      at(sh.s, sh.v, tmp);
      const cx = tmp[0];
      const cy = tmp[1];
      const rr = sh.r * L;
      for (let p = 0; p < 5; p++) {
        const a = sh.rot + (p / 5) * TAU;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * rr * 0.55, cy + Math.sin(a) * rr * 0.55, rr * 0.5, rr * 0.32, a, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#fff2a8';
      ctx.beginPath();
      ctx.arc(cx, cy, rr * 0.22, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const fx = lay.fx;
  if (fx.stars) {
    for (const st of fx.stars) {
      at(st.s, st.v, tmp);
      const tw = 0.5 + 0.5 * Math.sin(now / 380 + st.ph);
      const rr = st.r * L * (0.7 + tw * 0.5);
      ctx.globalAlpha = 0.5 + tw * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(tmp[0], tmp[1] - rr);
      ctx.quadraticCurveTo(tmp[0], tmp[1], tmp[0] + rr, tmp[1]);
      ctx.quadraticCurveTo(tmp[0], tmp[1], tmp[0], tmp[1] + rr);
      ctx.quadraticCurveTo(tmp[0], tmp[1], tmp[0] - rr, tmp[1]);
      ctx.quadraticCurveTo(tmp[0], tmp[1], tmp[0], tmp[1] - rr);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/** Scale arcs across the back (netted pattern, dragon armour, metallic shine). */
function drawScales(ctx, L, color, alpha, big = false) {
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = Math.max(0.5, L * (big ? 0.008 : 0.005));
  const step = big ? 0.075 : 0.055;
  const rr = L * (big ? 0.045 : 0.03);
  ctx.beginPath();
  for (let s = 0.16; s < 0.86; s += step) {
    const row = Math.round(s / step);
    for (let v = -0.7; v <= 0.71; v += big ? 0.45 : 0.35) {
      at(s, v + (row % 2 ? 0.17 : 0), tmp);
      const a = angleAt(s) + Math.PI;
      ctx.moveTo(tmp[0] + Math.cos(a - 1.1) * rr, tmp[1] + Math.sin(a - 1.1) * rr);
      ctx.arc(tmp[0], tmp[1], rr, a - 1.1, a + 1.1);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawBarbels(ctx, L, phase) {
  const ang = angleAt(0.02);
  ctx.save();
  ctx.translate(SP.x[0], SP.y[0]);
  ctx.rotate(ang);
  ctx.strokeStyle = 'rgba(255,215,94,0.9)';
  ctx.lineWidth = Math.max(0.8, L * 0.008);
  ctx.lineCap = 'round';
  for (const side of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(L * 0.02, side * L * 0.02);
    ctx.quadraticCurveTo(L * 0.04, side * L * (0.1 + Math.sin(phase * 0.7) * 0.02), -L * 0.08, side * L * 0.16);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- main ----------

/**
 * Draws a koi centred at (x, y), `L` px long, heading `angle`.
 * opts: { phase, amp (0 still .. 0.12 fast), bend (turning curl), time, shadow, alpha, lift }
 */
export function drawGenomeKoi(ctx, g, x, y, L, angle, opts = {}) {
  const phase = opts.phase || 0;
  const amp = opts.amp ?? 0.06;
  const bend = opts.bend || 0;
  const now = opts.time ?? 0;
  const pat = PATTERNS[g.pattern].key;
  const body = BODY_COLORS[g.body];
  const base = shade(body.base, g.tint || 0);
  const W = L * 0.13;
  const hx = x + Math.cos(angle) * L * 0.46;
  const hy = y + Math.sin(angle) * L * 0.46;
  buildSpine(hx, hy, angle, L, W, phase, amp, bend);
  const lay = layoutOf(g);

  ctx.save();
  if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
  const a0 = ctx.globalAlpha;

  if (opts.shadow !== false) {
    const lift = opts.lift || 0;
    ctx.fillStyle = `rgba(3,28,38,${0.2 - lift * 0.08})`;
    outlinePath(ctx, L * (0.05 + lift * 0.08), L * (0.09 + lift * 0.14));
    ctx.fill();
  }

  drawTail(ctx, g, L, phase, amp);
  drawPectorals(ctx, g, L, phase, 0.52, 0.55); // pelvic fins
  drawPectorals(ctx, g, L, phase, 0.2, 1);

  // body
  outlinePath(ctx);
  if (pat === 'ghost') ctx.globalAlpha = a0 * 0.62;
  ctx.fillStyle = base;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (lay.fx.galaxy) {
    // night-sky body: deep at the edges, the body color along the back
    ctx.fillStyle = 'rgba(14,16,48,0.72)';
    ctx.fillRect(x - L, y - L, L * 2, L * 2);
  }
  if (pat === 'ghost') {
    const pg = ctx.createLinearGradient(hx, hy, SP.x[N], SP.y[N]);
    pg.addColorStop(0, 'rgba(255,255,255,0.55)');
    pg.addColorStop(0.5, 'rgba(190,230,255,0.25)');
    pg.addColorStop(1, 'rgba(255,220,255,0.45)');
    ctx.fillStyle = pg;
    ctx.fillRect(x - L, y - L, L * 2, L * 2);
  }
  drawShapes(ctx, lay, L, now);
  if (lay.fx.net) drawScales(ctx, L, lay.fx.net, 0.4);
  if (lay.fx.scales) drawScales(ctx, L, lay.fx.scales, 0.75, true);
  if (g.metallic && !lay.fx.scales) drawScales(ctx, L, '#ffffff', 0.22);
  // depth: darker along the flanks, light along the back
  ctx.globalAlpha = a0;
  ctx.lineJoin = 'round';
  outlinePath(ctx);
  ctx.strokeStyle = pat === 'ghost' ? 'rgba(20,40,60,0.06)' : 'rgba(18,22,30,0.12)';
  ctx.lineWidth = W * 1.1;
  ctx.stroke();
  ctx.strokeStyle = rgba(body.shade, pat === 'ghost' ? 0.1 : 0.3);
  ctx.lineWidth = W * 0.45;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineCap = 'round';
  ctx.lineWidth = W * 0.55;
  ctx.beginPath();
  ctx.moveTo(SP.x[1], SP.y[1]);
  for (let i = 2; i <= Math.round(N * 0.8); i++) ctx.lineTo(SP.x[i], SP.y[i]);
  ctx.stroke();
  // metallic and ghost koi catch the light: a band that glides along the body
  if (g.metallic || pat === 'ghost' || pat === 'dragon') {
    const k = ((now / 2200 + (g.seed % 97) / 97) % 1.6) - 0.3;
    at(Math.min(1, Math.max(0, k)), 0, tmp);
    const r = L * 0.22;
    const sg = ctx.createRadialGradient(tmp[0], tmp[1], 0, tmp[0], tmp[1], r);
    sg.addColorStop(0, g.metallic ? 'rgba(255,250,220,0.7)' : 'rgba(255,255,255,0.5)');
    sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(tmp[0] - r, tmp[1] - r, r * 2, r * 2);
  }
  ctx.restore();
  // dorsal fin ridge
  ctx.strokeStyle = rgba(body.shade, 0.35);
  ctx.lineWidth = Math.max(0.6, L * 0.012);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(SP.x[5], SP.y[5]);
  for (let i = 6; i <= 10; i++) ctx.lineTo(SP.x[i], SP.y[i]);
  ctx.stroke();
  // eyes
  ctx.globalAlpha = a0;
  for (const side of [1, -1]) {
    at(0.05, side * 0.7, tmp);
    ctx.fillStyle = '#16181d';
    ctx.beginPath();
    ctx.arc(tmp[0], tmp[1], Math.max(0.8, L * 0.014), 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(tmp[0] - L * 0.004, tmp[1] - L * 0.005, Math.max(0.3, L * 0.006), 0, TAU);
    ctx.fill();
  }
  if (lay.fx.barbels) drawBarbels(ctx, L, phase);
  ctx.restore();
}

/** A koi egg cluster (seen from above), gently wobbling when it is close to hatching. */
export function drawEggs(ctx, x, y, r, g, progress, now) {
  const wob = progress > 0.85 ? Math.sin(now / 90) * 0.12 * (progress - 0.85) / 0.15 : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(wob);
  const tint = g ? BODY_COLORS[g.body].base : '#ffd9a8';
  const spots = [[0, 0], [-0.55, -0.35], [0.55, -0.3], [-0.45, 0.5], [0.5, 0.45], [0, -0.7], [0.05, 0.75]];
  for (const [ex, ey] of spots) {
    const gr = ctx.createRadialGradient(ex * r - r * 0.12, ey * r - r * 0.12, 1, ex * r, ey * r, r * 0.42);
    gr.addColorStop(0, '#fffdf4');
    gr.addColorStop(0.6, shade(tint, 0.55));
    gr.addColorStop(1, shade(tint, 0.2));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(ex * r, ey * r, r * 0.38, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(40,30,20,0.55)';
    ctx.beginPath();
    ctx.arc(ex * r + r * 0.06, ey * r + r * 0.04, r * 0.06, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Still koi for cards and the collection book, fitted inside a w x h box. */
export function drawKoiPortrait(ctx, g, w, h, opts = {}) {
  const L = Math.min(w * 0.78, h * 2.4);
  drawGenomeKoi(ctx, g, w / 2 - L * 0.03, h / 2, L, opts.angle ?? -0.12, { phase: opts.phase ?? 1.2, amp: opts.amp ?? 0.035, time: opts.time ?? 0, shadow: opts.shadow ?? true });
}
