// Pond surfaces painted once into offscreen canvases and reused every frame: the pebbled pond
// floor seen through the water, a natural stone rim, and a seamless caustics texture (the web of
// light that sunlight throws on the bottom of shallow water). Painting these once keeps the frame
// cost low, which matters for battery life.

import { drawStone, roundRect, offCanvas } from './art.js';

const TAU = Math.PI * 2;

function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function seeded(seed) {
  let s = Math.max(1, Math.floor(seed) % 2147483646);
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

let lightCanvas = null;
/**
 * A 256 px seamless tile of soft, dappled light: large blurry patches rather than a sharp net
 * of lines, so the water feels alive without pulling the eye away from the koi. Built once.
 */
export function lightTile() {
  if (lightCanvas) return lightCanvas;
  const S = 256;
  const c = offCanvas();
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const rnd = seeded(57);
  for (let i = 0; i < 16; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 28 + rnd() * 60;
    const a = 0.45 + rnd() * 0.55;
    // stretched a little along one direction, like light through a gently moving surface
    const sx = 1 + rnd() * 0.6;
    for (const dx of [-S, 0, S]) {
      for (const dy of [-S, 0, S]) {
        ctx.save();
        ctx.translate(x + dx, y + dy);
        ctx.scale(sx, 1 / sx);
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        g.addColorStop(0, `rgba(255,255,240,${a})`);
        g.addColorStop(0.5, `rgba(255,255,240,${a * 0.4})`);
        g.addColorStop(1, 'rgba(255,255,240,0)');
        ctx.fillStyle = g;
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      }
    }
  }
  lightCanvas = c;
  return c;
}

/**
 * Paints the pond floor: pebbles, sand and dark weed under the theme's water color, deeper in the
 * middle, with the shade the rim casts along the top. Into `ctx`, inside rect x, y, w, h.
 */
/**
 * A soft-edged ellipse: solid in the middle, fading out over its last part. Looks like a blurred
 * shape, but is one gradient fill (a canvas blur filter costs a phone's GPU a whole pass per shape:
 * the floor once took about 0.8 s to appear that way).
 */
function softBlob(ctx, px, py, rx, ry, rot, color, alpha, solid) {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(solid, color);
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
  ctx.restore();
}

const rgba = (hex, a = 1) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function paintBed(ctx, x, y, w, h, r, theme, seed, lanes) {
  const rnd = seeded(seed * 7919 + 13);
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const deep = mix(theme.water[1], '#06303c', theme.dark ? 0.25 : 0.35);
  ctx.fillStyle = deep;
  ctx.fillRect(x, y, w, h);
  // the floor, far below: a few broad, soft patches of sand and weed, no busy speckles
  const area = w * h;
  for (let i = 0; i < area / 7000; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    const rr = 26 + rnd() * 50;
    const sand = rnd() < 0.55;
    const ry = rr * (0.5 + rnd() * 0.4);
    // (as wide as the old blurred shape: its 8 px of blur reached past the edge)
    softBlob(ctx, px, py, rr + 10, ry + 10, rnd() * TAU, sand ? 'rgba(230,214,168,1)' : 'rgba(13,74,58,1)', 0.22, 0.45);
  }
  // a scatter of smooth pebbles, softened by the depth
  const pebbles = ['#c9b994', '#9a8d70', '#8a958c', '#b5aa90'];
  for (let i = 0; i < area / 2600; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    const rr = 2.5 + rnd() * 5;
    const a = 0.14 + rnd() * 0.1;
    const col = rgba(pebbles[Math.floor(rnd() * pebbles.length)]);
    softBlob(ctx, px, py, rr + 1.6, rr * (0.6 + rnd() * 0.3) + 1.6, rnd() * TAU, col, a, 0.6);
  }
  ctx.globalAlpha = 1;
  // the water itself: clear and even, lighter near the surface at the top
  const wg = ctx.createLinearGradient(0, y, 0, y + h);
  wg.addColorStop(0, theme.water[0]);
  wg.addColorStop(1, theme.water[1]);
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = wg;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  // depth: the middle is deeper and a touch darker; the shallows by the stones are lighter
  const cx = x + w / 2;
  const cy = y + h / 2;
  const dg = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.15, cx, cy, Math.max(w, h) * 0.7);
  dg.addColorStop(0, 'rgba(0,30,50,.16)');
  dg.addColorStop(0.65, 'rgba(0,30,50,0)');
  dg.addColorStop(1, 'rgba(255,255,255,.08)');
  ctx.fillStyle = dg;
  ctx.fillRect(x, y, w, h);
  // turtle lanes: a slightly deeper channel
  for (const L of lanes) {
    const lg = ctx.createLinearGradient(0, L.y, 0, L.y + L.h);
    lg.addColorStop(0, 'rgba(0,30,55,0)');
    lg.addColorStop(0.5, 'rgba(0,30,55,.14)');
    lg.addColorStop(1, 'rgba(0,30,55,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(L.x, L.y, L.w, L.h);
  }
  // the rim's shadow falls on the water along the top and left edges
  const sh = Math.min(36, h * 0.1);
  const sg = ctx.createLinearGradient(0, y, 0, y + sh);
  sg.addColorStop(0, 'rgba(0,20,30,.26)');
  sg.addColorStop(1, 'rgba(0,20,30,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(x, y, w, sh);
  const sw = Math.min(22, w * 0.07);
  const lg2 = ctx.createLinearGradient(x, 0, x + sw, 0);
  lg2.addColorStop(0, 'rgba(0,20,30,.14)');
  lg2.addColorStop(1, 'rgba(0,20,30,0)');
  ctx.fillStyle = lg2;
  ctx.fillRect(x, y, sw, h);
  // where the water meets the stones on the far (lower) side, it catches a soft line of light
  // (a wide faint line under a narrow one: the look of a blurred line, without a blur pass)
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, Math.max(2, r - 3));
  ctx.strokeStyle = 'rgba(255,255,255,.09)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.17)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

/**
 * Natural stones laid around the pond edge, tinted by the theme's rim colors, with moss and the
 * odd tuft of grass. The stones sit half over the water's edge.
 */
function paintRim(ctx, x, y, w, h, r, theme, sR, seed) {
  const rnd = seeded(seed * 31 + 7);
  const pts = [];
  // walk the rounded rectangle's outline
  const perim = [];
  const steps = Math.max(24, Math.round((2 * (w + h)) / (sR * 1.35)));
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    let d = t * 2 * (w + h);
    let px;
    let py;
    if (d < w) {
      px = x + d;
      py = y;
    } else if ((d -= w) < h) {
      px = x + w;
      py = y + d;
    } else if ((d -= h) < w) {
      px = x + w - d;
      py = y + h;
    } else {
      d -= w;
      px = x;
      py = y + h - d;
    }
    // pull corners in to follow the rounded corners
    const cxr = Math.min(Math.max(px, x + r), x + w - r);
    const cyr = Math.min(Math.max(py, y + r), y + h - r);
    const dx = px - cxr;
    const dy = py - cyr;
    const dl = Math.hypot(dx, dy);
    if (dl > r) {
      px = cxr + (dx / dl) * r;
      py = cyr + (dy / dl) * r;
    }
    perim.push([px, py]);
  }
  for (const [px, py] of perim) pts.push({ x: px + (rnd() - 0.5) * sR * 0.4, y: py + (rnd() - 0.5) * sR * 0.4, r: sR * (0.85 + rnd() * 0.45), s: rnd() });
  // one shadow under the whole ring
  ctx.save();
  ctx.strokeStyle = 'rgba(0,30,25,.22)';
  ctx.lineWidth = sR * 2.4;
  roundRect(ctx, x + sR * 0.2, y + sR * 0.5, w, h, r);
  ctx.stroke();
  ctx.restore();
  const base = theme.rim;
  const darkS = theme.rimDark;
  const tints = [mix(base, darkS, 0.35), mix(base, darkS, 0.6), mix(base, '#8a8f88', 0.45), mix(darkS, '#6d7268', 0.3)];
  pts.sort((a, b) => a.y - b.y);
  for (const p of pts) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.s * TAU);
    ctx.beginPath();
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const wob = 0.86 + 0.14 * Math.sin(p.s * 40 + i * 2.3);
      const px = Math.cos(a) * p.r * wob;
      const py = Math.sin(a) * p.r * wob * 0.82;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.rotate(-p.s * TAU);
    const tint = tints[Math.floor(p.s * tints.length) % tints.length];
    const g = ctx.createRadialGradient(-p.r * 0.35, -p.r * 0.45, p.r * 0.1, 0, 0, p.r * 1.1);
    g.addColorStop(0, mix(base, '#ffffff', 0.35));
    g.addColorStop(0.55, tint);
    g.addColorStop(1, mix(darkS, '#000000', 0.25));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,35,.35)';
    ctx.lineWidth = Math.max(1, p.r * 0.08);
    ctx.stroke();
    if (p.s > 0.72) {
      ctx.fillStyle = theme.dark ? 'rgba(70,110,80,.45)' : 'rgba(96,150,72,.6)';
      ctx.beginPath();
      ctx.ellipse(p.r * 0.2, p.r * 0.25, p.r * 0.45, p.r * 0.25, 0.4, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.beginPath();
    ctx.ellipse(-p.r * 0.32, -p.r * 0.36, p.r * 0.3, p.r * 0.13, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // grass tufts on the outer side of a few stones
  ctx.strokeStyle = theme.dark ? 'rgba(90,140,100,.75)' : '#4f9a45';
  ctx.lineCap = 'round';
  for (const p of pts) {
    if (p.s > 0.18) continue;
    const ox = p.x - (x + w / 2);
    const oy = p.y - (y + h / 2);
    const ol = Math.hypot(ox, oy) || 1;
    const bx = p.x + (ox / ol) * p.r * 0.9;
    const by = p.y + (oy / ol) * p.r * 0.9;
    ctx.lineWidth = Math.max(1.2, sR * 0.12);
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(bx + k * sR * 0.12, by);
      ctx.quadraticCurveTo(bx + k * sR * 0.22, by - sR * 0.6, bx + k * sR * 0.38, by - sR * (0.9 + Math.abs(k) * -0.1));
      ctx.stroke();
    }
  }
  // the wet line where water meets stone
  ctx.strokeStyle = 'rgba(0,30,40,.35)';
  ctx.lineWidth = Math.max(1, sR * 0.18);
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
}

/**
 * Builds the static pond picture (floor, water tint, lanes, rim) for a pond at x, y, w, h (CSS px).
 * Returns { canvas, x, y } where x, y is where to draw the canvas, in CSS px.
 */
export function buildPondLayer(o) {
  const steps = pondLayerSteps(o);
  let s;
  while (!(s = steps.next()).done);
  return s.value;
}

/** buildPondLayer a part at a time (it pauses after the floor, the rim and the stones): for idle moments. */
export function* pondLayerSteps({ x, y, w, h, r, theme, dpr, seed = 1, lanes = [], stones = [], cell = 40, rim = true }) {
  const sR = Math.max(6, Math.min(15, cell * 0.2));
  const m = rim ? Math.ceil(sR * 2.6 + 6) : 2;
  const c = offCanvas();
  c.width = Math.ceil((w + m * 2) * dpr);
  c.height = Math.ceil((h + m * 2) * dpr);
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(m - x, m - y);
  paintBed(ctx, x, y, w, h, r, theme, seed, lanes);
  yield;
  if (rim) {
    paintRim(ctx, x, y, w, h, r, theme, sR, seed);
    yield;
  }
  let over = null;
  if (stones.length) {
    over = offCanvas();
    over.width = c.width;
    over.height = c.height;
    const o = over.getContext('2d');
    o.scale(dpr, dpr);
    o.translate(m - x, m - y);
    for (const s of stones) drawStone(o, s.x, s.y, s.size, s.seed);
  }
  return { canvas: c, over, x: x - m, y: y - m, w: w + m * 2, h: h + m * 2 };
}

/**
 * A level's whole pond floor, a part at a time: the bed, the rim and the stones (pondLayerSteps),
 * then faint grid marks, the water's light and the sky's sheen. Its value is the floor:
 * { canvas, x, y, w, h }. o: pondLayerSteps' options, plus grid { gx, gy, cols, rows, cell }.
 * Plain data in, so it also runs in the paint worker (floorworker.js).
 */
export function* floorSteps(o) {
  const layer = yield* pondLayerSteps(o);
  const { x, y, w, h, r, theme, dpr, grid } = o;
  const lc = layer.canvas.getContext('2d');
  lc.setTransform(dpr, 0, 0, dpr, -layer.x * dpr, -layer.y * dpr);
  // faint grid marks on the floor help read the rows and columns
  if (grid) {
    lc.fillStyle = 'rgba(255,255,255,.1)';
    lc.beginPath();
    const d = Math.max(1, grid.cell * 0.05);
    for (let rr = 0; rr < grid.rows; rr++) {
      for (let cc = 0; cc < grid.cols; cc++) {
        const cx = grid.gx + (cc + 0.5) * grid.cell;
        const cy = grid.gy + (rr + 0.5) * grid.cell;
        lc.moveTo(cx + d, cy);
        lc.arc(cx, cy, d, 0, TAU);
      }
    }
    lc.fill();
  }
  // The water light and the sky's sheen, then the stones, painted into the floor once: drawn every
  // frame (two moving layers, a sheen and the rim, each over the whole pond) they were most of
  // what a phone's graphics chip had to fill each frame. The light holds still.
  lc.save();
  roundRect(lc, x, y, w, h, r);
  lc.clip();
  paintLight(lc, x, y, w, h, o.cell, theme.dark);
  const sx = x + w * 0.3;
  const sg = lc.createRadialGradient(sx, y + h * 0.15, 0, sx, y + h * 0.15, w * 0.7);
  sg.addColorStop(0, theme.dark ? 'rgba(200,220,255,.04)' : 'rgba(255,255,255,.08)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  lc.fillStyle = sg;
  lc.fillRect(x, y, w, h);
  lc.restore();
  if (layer.over) {
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.drawImage(layer.over, 0, 0, layer.canvas.width, layer.canvas.height);
    layer.over = null;
  }
  return layer;
}

/** floorSteps all at once. */
export function paintFloor(o) {
  const steps = floorSteps(o);
  let s;
  while (!(s = steps.next()).done);
  return s.value;
}

/**
 * The soft dappled light on the water, at rest (two layers of the light tile at two scales), over
 * x, y, w, h of ctx; t (seconds) drifts it.
 */
export function paintLight(ctx, x, y, w, h, cell, dark, t = 0, pat = null) {
  pat ||= ctx.createPattern(lightTile(), 'repeat');
  if (!pat) return;
  const sc = Math.min(1.6, Math.max(0.7, cell / 60));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const layers = [
    [sc * 1.4, t * 3.2, t * 1.8, dark ? 0.045 : 0.075],
    [sc * 2.1, -t * 2.2, t * 2.6, dark ? 0.035 : 0.06],
  ];
  for (const [s2, dx, dy, a] of layers) {
    ctx.globalAlpha = a;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s2, s2);
    ctx.fillStyle = pat;
    // move the pattern, not the rectangle: the lit area always covers the pond
    const ox = (dx / s2) % 256;
    const oy = (dy / s2) % 256;
    ctx.translate(ox, oy);
    ctx.fillRect(-ox - 1, -oy - 1, w / s2 + 2, h / s2 + 2);
    ctx.restore();
  }
  ctx.restore();
}

/** The bowl shelf: a wooden tray, lighter on top, with grain. Into ctx at x, y, w, h. */
export function paintShelf(ctx, x, y, w, h, r, dark) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,30,25,.2)';
  roundRect(ctx, x + 2, y + 5, w, h, r);
  ctx.fill();
  roundRect(ctx, x, y, w, h, r);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, dark ? '#6b5240' : '#e9c99a');
  g.addColorStop(1, dark ? '#4a3729' : '#c99a62');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  // planks and grain
  const rnd = seeded(Math.round(w + h * 3));
  const planks = Math.max(2, Math.round(h / 22));
  for (let i = 1; i < planks; i++) {
    const py = y + (h / planks) * i;
    ctx.fillStyle = dark ? 'rgba(0,0,0,.25)' : 'rgba(110,70,30,.25)';
    ctx.fillRect(x, py - 1, w, 2);
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(x, py + 1, w, 1);
  }
  ctx.strokeStyle = dark ? 'rgba(0,0,0,.14)' : 'rgba(120,80,40,.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i < w / 9; i++) {
    const gy = y + rnd() * h;
    const gx = x + rnd() * w;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.bezierCurveTo(gx + 20, gy + (rnd() - 0.5) * 3, gx + 40, gy + (rnd() - 0.5) * 3, gx + 60 + rnd() * 40, gy);
    ctx.stroke();
  }
  // a soft inner lip
  const lip = ctx.createLinearGradient(0, y, 0, y + h);
  lip.addColorStop(0, 'rgba(255,255,255,.35)');
  lip.addColorStop(0.08, 'rgba(255,255,255,0)');
  lip.addColorStop(0.92, 'rgba(0,0,0,0)');
  lip.addColorStop(1, 'rgba(0,0,0,.2)');
  ctx.fillStyle = lip;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
  ctx.strokeStyle = dark ? 'rgba(0,0,0,.4)' : 'rgba(120,80,40,.5)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();
}
