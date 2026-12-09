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

function bodyPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(0.44, 0);
  ctx.bezierCurveTo(0.42, -0.15, 0.16, -0.215, -0.04, -0.2);
  ctx.bezierCurveTo(-0.2, -0.185, -0.3, -0.11, -0.35, -0.045);
  ctx.lineTo(-0.35, 0.045);
  ctx.bezierCurveTo(-0.3, 0.11, -0.2, 0.185, -0.04, 0.2);
  ctx.bezierCurveTo(0.16, 0.215, 0.42, 0.15, 0.44, 0);
  ctx.closePath();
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

/**
 * Draw a koi seen from above. Head points along +x before rotation.
 * opts: { phase, swim, seed, mystery, alpha, lift }
 */
export function drawKoi(ctx, x, y, size, angle, colorIdx, opts = {}) {
  const c = opts.mystery ? MYSTERY : KOI_COLORS[colorIdx] || MYSTERY;
  const phase = opts.phase || 0;
  const wag = Math.sin(phase) * (opts.swim ? 0.42 : 0.16);
  const lift = opts.lift || 0; // 0 in water, 1 in the air
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size, size);
  if (opts.alpha != null) ctx.globalAlpha *= opts.alpha;

  // shadow on the water / ground
  ctx.save();
  ctx.translate(0.05 + lift * 0.12, 0.08 + lift * 0.22);
  ctx.globalAlpha *= 0.2 - lift * 0.08;
  ctx.fillStyle = '#05303a';
  bodyPath(ctx);
  ctx.fill();
  ctx.restore();

  // tail fin
  ctx.save();
  ctx.translate(-0.31, 0);
  ctx.rotate(wag);
  ctx.beginPath();
  ctx.moveTo(0.02, 0);
  ctx.quadraticCurveTo(-0.1, -0.06, -0.27, -0.21);
  ctx.quadraticCurveTo(-0.19, -0.02, -0.25, 0.0);
  ctx.quadraticCurveTo(-0.19, 0.02, -0.27, 0.21);
  ctx.quadraticCurveTo(-0.1, 0.06, 0.02, 0);
  ctx.fillStyle = c.fill;
  ctx.globalAlpha *= 0.92;
  ctx.fill();
  ctx.lineWidth = 0.022;
  ctx.strokeStyle = c.dark;
  ctx.stroke();
  ctx.restore();

  // pectoral fins
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(0.14, 0.15 * side);
    ctx.rotate(side * (0.85 + Math.sin(phase * 1.3 + side) * 0.18));
    ctx.beginPath();
    ctx.ellipse(-0.04, 0, 0.1, 0.045, 0, 0, Math.PI * 2);
    ctx.fillStyle = c.fill;
    ctx.globalAlpha *= 0.85;
    ctx.fill();
    ctx.lineWidth = 0.018;
    ctx.strokeStyle = c.dark;
    ctx.stroke();
    ctx.restore();
  }

  // body
  bodyPath(ctx);
  ctx.fillStyle = c.fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (!opts.mystery) {
    ctx.fillStyle = c.patch;
    ctx.globalAlpha *= colorIdx === 7 ? 0.9 : 0.55;
    for (const p of patchesFor(opts.seed || 0)) {
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, p.a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha /= colorIdx === 7 ? 0.9 : 0.55;
  }
  // back highlight
  ctx.globalAlpha *= 0.28;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0.06, -0.05, 0.28, 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  bodyPath(ctx);
  ctx.lineWidth = 0.026;
  ctx.strokeStyle = c.dark;
  ctx.stroke();

  // eyes
  ctx.fillStyle = '#1b1d22';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(0.3, 0.085 * side, 0.026, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (opts.mystery) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(size * 0.36)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x, y + size * 0.01);
    ctx.restore();
  }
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

export function drawStone(ctx, x, y, size, seed) {
  ctx.save();
  ctx.translate(x, y);
  const r = size * 0.4;
  ctx.fillStyle = 'rgba(3,40,50,.25)';
  ctx.beginPath();
  ctx.ellipse(r * 0.12, r * 0.2, r * 1.02, r * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  const pts = 9;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wob = 0.86 + 0.14 * Math.sin(seed * 3.7 + i * 2.1);
    const px = Math.cos(a) * r * wob;
    const py = Math.sin(a) * r * wob * 0.9;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, '#b9c0c4');
  g.addColorStop(1, '#6d7880');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#4f5960';
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.35, r * 0.18, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(90,150,80,.55)'; // moss
  ctx.beginPath();
  ctx.ellipse(r * 0.35, r * 0.3, r * 0.22, r * 0.14, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawIce(ctx, x, y, size, n, t) {
  const s = size * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(214,240,255,.62)';
  ctx.strokeStyle = 'rgba(255,255,255,.95)';
  ctx.lineWidth = Math.max(1.5, size * 0.04);
  roundRect(ctx, -s * 0.9, -s * 0.9, s * 1.8, s * 1.8, s * 0.3);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.7)';
  ctx.lineWidth = Math.max(1, size * 0.02);
  ctx.beginPath();
  ctx.moveTo(-s * 0.6, -s * 0.2);
  ctx.lineTo(-s * 0.2, -s * 0.5);
  ctx.moveTo(s * 0.3, s * 0.55);
  ctx.lineTo(s * 0.6, s * 0.2);
  ctx.stroke();
  const glint = (Math.sin(t / 700 + x) + 1) / 2;
  ctx.fillStyle = `rgba(255,255,255,${0.25 + glint * 0.35})`;
  ctx.beginPath();
  ctx.ellipse(-s * 0.45, -s * 0.55, s * 0.3, s * 0.08, -0.6, 0, Math.PI * 2);
  ctx.fill();
  // counter badge
  const br = size * 0.17;
  ctx.fillStyle = '#1f6fb2';
  ctx.beginPath();
  ctx.arc(s * 0.72, -s * 0.72, br, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(1.5, size * 0.03);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = `800 ${Math.round(br * 1.25)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(n), s * 0.72, -s * 0.72 + br * 0.05);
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

export function drawLilyPad(ctx, x, y, r, rot, opts = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, 0.35, Math.PI * 2 - 0.05);
  ctx.closePath();
  ctx.fillStyle = opts.warn ? `rgba(240,90,90,${0.55 + opts.warn * 0.35})` : opts.fill || '#5fae5b';
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.fill();
  ctx.strokeStyle = opts.warn ? '#b83232' : '#3e7f3d';
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = 0.8 + i * 1.05;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
  }
  ctx.stroke();
  ctx.restore();
}

/** Porcelain bowl seen from above, with a colored band identifying the koi it wants. */
export function drawBowl(ctx, x, y, r, colorIdx, opts = {}) {
  const c = KOI_COLORS[colorIdx];
  ctx.save();
  ctx.translate(x, y);
  if (opts.scale) ctx.scale(opts.scale, opts.scale);
  ctx.globalAlpha *= opts.alpha ?? 1;
  ctx.fillStyle = 'rgba(0,40,40,.22)';
  ctx.beginPath();
  ctx.ellipse(r * 0.06, r * 0.14, r * 1.02, r * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#dfe4e6');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b9c3c7';
  ctx.lineWidth = Math.max(1, r * 0.04);
  ctx.stroke();
  // color band
  ctx.strokeStyle = c.fill;
  ctx.lineWidth = r * 0.13;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.83, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = Math.max(1, r * 0.025);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.765, 0, Math.PI * 2);
  ctx.stroke();
  // water
  const w = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.05, 0, 0, r * 0.75);
  w.addColorStop(0, '#bff0ef');
  w.addColorStop(1, '#5cc0c4');
  ctx.fillStyle = w;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.75, 0, Math.PI * 2);
  ctx.fill();
  // empty slot hints
  if (opts.filled != null) {
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = i < opts.filled ? c.fill : 'rgba(255,255,255,.55)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.83, Math.sin(a) * r * 0.83, r * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  if (opts.symbol) drawSymbol(ctx, x, y - r * 0.83 * (opts.scale || 1), r * 0.13, colorIdx);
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
