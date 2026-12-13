// Sanctuary decorations, bought with coins and placed anywhere around the pond. Drawn in code.
// layer: 'floor' sits under the koi, 'surface' floats over them, 'top' and 'canopy' stand above.

const TAU = Math.PI * 2;

export const DECOR = {
  lily: { name: 'Lily pads', price: 150, layer: 'surface', size: 1, desc: 'A raft of pads for the koi to hide under' },
  lotus: { name: 'Lotus', price: 300, layer: 'surface', size: 0.9, desc: 'A pink lotus in bloom' },
  stones: { name: 'River stones', price: 200, layer: 'floor', size: 1, desc: 'Smooth stones on the pond bed' },
  reeds: { name: 'Reeds', price: 250, layer: 'top', size: 1, desc: 'Cattails that sway in the breeze' },
  iris: { name: 'Water iris', price: 350, layer: 'top', size: 0.9, desc: 'Purple irises by the water' },
  floaty: { name: 'Floating lantern', price: 450, layer: 'surface', size: 0.8, light: true, desc: 'Drifts on the water and glows at night' },
  lantern: { name: 'Stone lantern', price: 600, layer: 'top', size: 1.1, light: true, desc: 'Lights up the pond after dark' },
  bamboo: { name: 'Bamboo fountain', price: 900, layer: 'top', size: 1.1, desc: 'A bamboo spout that tips and pours' },
  maple: { name: 'Maple tree', price: 1200, layer: 'canopy', size: 2.2, desc: 'Red leaves drift onto the water' },
  bridge: { name: 'Moon bridge', price: 1500, layer: 'top', size: 1.9, desc: 'A red arched bridge over the pond' },
  torii: { name: 'Torii gate', price: 2000, layer: 'top', size: 2, desc: 'A vermilion gate at the water’s edge' },
};
export const DECOR_ORDER = Object.keys(DECOR);
export const MAX_DECOR = 24;

function ellipse(ctx, x, y, rx, ry, rot, fill) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
}

function lilyPad(ctx, x, y, r, rot, fill = '#4f9e4e', edge = '#3a7c3b') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, 0.3, TAU - 0.05);
  ctx.closePath();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#79c46a');
  g.addColorStop(1, fill);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.18)';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = 0.7 + i * 0.95;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85);
  }
  ctx.stroke();
  ctx.restore();
}

function lotusFlower(ctx, x, y, r, now) {
  const bob = Math.sin(now / 1400 + x) * r * 0.03;
  ctx.save();
  ctx.translate(x, y + bob);
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 6 : 8;
    const rr = ring ? r * 0.55 : r * 0.85;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.3;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(rr * 0.5, 0, rr * 0.52, rr * 0.24, 0, 0, TAU);
      const g = ctx.createLinearGradient(0, 0, rr, 0);
      g.addColorStop(0, ring ? '#ffe6f0' : '#fbd3e3');
      g.addColorStop(1, ring ? '#f59ac0' : '#e8669b');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }
  }
  ellipse(ctx, 0, 0, r * 0.2, r * 0.2, 0, '#ffd34d');
  ctx.restore();
}

function stone(ctx, x, y, r, seed, light = '#c3c8c9', dark = '#6d777d') {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * TAU;
    const w = 0.85 + 0.15 * Math.sin(seed * 3.1 + i * 2.3);
    const px = Math.cos(a) * r * w;
    const py = Math.sin(a) * r * w * 0.8;
    if (!i) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.3, r * 0.35, r * 0.16, -0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function glow(ctx, x, y, r, a, color = '255,196,110') {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${a})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/**
 * Draws one decoration at (x, y) with base size `u` (px). night: 0 (day) .. 1 (night).
 * Returns nothing; lights are drawn separately by drawLight so they sit above the night tint.
 */
export function drawDecor(ctx, type, x, y, u, now, night, seed = 1) {
  switch (type) {
    case 'lily':
      lilyPad(ctx, x - u * 0.35, y + u * 0.1, u * 0.42, seed + now / 30000);
      lilyPad(ctx, x + u * 0.3, y - u * 0.15, u * 0.34, seed * 2 + 1 - now / 40000);
      lilyPad(ctx, x + u * 0.1, y + u * 0.42, u * 0.26, seed * 3 + 2);
      break;
    case 'lotus':
      lilyPad(ctx, x, y + u * 0.1, u * 0.46, seed);
      lotusFlower(ctx, x + u * 0.05, y, u * 0.38, now);
      break;
    case 'stones':
      stone(ctx, x - u * 0.3, y, u * 0.34, seed);
      stone(ctx, x + u * 0.25, y + u * 0.12, u * 0.26, seed + 1, '#b7bdb2', '#5f6b5f');
      stone(ctx, x + u * 0.05, y - u * 0.28, u * 0.2, seed + 2);
      break;
    case 'reeds': {
      const sway = Math.sin(now / 1300 + seed) * 0.06;
      for (let i = 0; i < 6; i++) {
        const bx = x + (i - 2.5) * u * 0.13;
        const h = u * (0.9 + (i % 3) * 0.2);
        const tip = bx + Math.sin(sway * (1 + i * 0.2)) * h;
        ctx.strokeStyle = i % 2 ? '#5a8f3c' : '#6fa84a';
        ctx.lineWidth = Math.max(1.5, u * 0.045);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.quadraticCurveTo(bx, y - h * 0.6, tip, y - h);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.fillStyle = '#7a4a2a';
          ctx.beginPath();
          ctx.ellipse(tip + (bx - tip) * 0.15, y - h * 0.82, u * 0.05, u * 0.14, sway, 0, TAU);
          ctx.fill();
        }
      }
      break;
    }
    case 'iris': {
      const sway = Math.sin(now / 1500 + seed) * 0.05;
      ctx.strokeStyle = '#4f8f3e';
      ctx.lineWidth = Math.max(1.5, u * 0.04);
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const bx = x + (i - 2) * u * 0.12;
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.quadraticCurveTo(bx + (i - 2) * u * 0.08, y - u * 0.5, bx + (i - 2) * u * 0.14 + sway * u, y - u * 0.85);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const fx = x + (i - 1) * u * 0.26 + sway * u;
        const fy = y - u * (0.75 + (i % 2) * 0.15);
        for (let p = 0; p < 3; p++) {
          const a = -Math.PI / 2 + (p - 1) * 1.1;
          ellipse(ctx, fx + Math.cos(a) * u * 0.07, fy + Math.sin(a) * u * 0.07, u * 0.09, u * 0.05, a, '#7b5bd6');
        }
        ellipse(ctx, fx, fy, u * 0.03, u * 0.03, 0, '#ffd34d');
      }
      break;
    }
    case 'floaty': {
      const dx = Math.sin(now / 5000 + seed) * u * 0.25;
      const dy = Math.cos(now / 6300 + seed) * u * 0.15;
      ellipse(ctx, x + dx + u * 0.06, y + dy + u * 0.08, u * 0.26, u * 0.16, 0, 'rgba(0,30,40,.25)');
      ctx.fillStyle = '#c0392b';
      ctx.beginPath();
      ctx.moveTo(x + dx - u * 0.22, y + dy + u * 0.1);
      ctx.lineTo(x + dx + u * 0.22, y + dy + u * 0.1);
      ctx.lineTo(x + dx + u * 0.18, y + dy - u * 0.2);
      ctx.lineTo(x + dx - u * 0.18, y + dy - u * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = night > 0.2 ? '#ffe7a8' : '#fff4d6';
      ctx.fillRect(x + dx - u * 0.13, y + dy - u * 0.15, u * 0.26, u * 0.2);
      break;
    }
    case 'lantern': {
      ellipse(ctx, x + u * 0.12, y + u * 0.05, u * 0.32, u * 0.12, 0, 'rgba(0,0,0,.18)');
      const g = (c1, c2, y0, y1) => {
        const gr = ctx.createLinearGradient(0, y0, 0, y1);
        gr.addColorStop(0, c1);
        gr.addColorStop(1, c2);
        return gr;
      };
      ctx.fillStyle = g('#c8c9c4', '#8d918c', y - u * 0.2, y);
      ctx.fillRect(x - u * 0.22, y - u * 0.16, u * 0.44, u * 0.16);
      ctx.fillStyle = '#9fa39d';
      ctx.fillRect(x - u * 0.07, y - u * 0.62, u * 0.14, u * 0.48);
      ctx.fillStyle = g('#c9cbc5', '#9a9e98', y - u * 0.9, y - u * 0.6);
      ctx.fillRect(x - u * 0.2, y - u * 0.9, u * 0.4, u * 0.3);
      ctx.fillStyle = night > 0.15 ? '#ffd27a' : '#4a4c48';
      ctx.fillRect(x - u * 0.1, y - u * 0.84, u * 0.2, u * 0.18);
      ctx.fillStyle = g('#b9bcb6', '#7e827c', y - u * 1.15, y - u * 0.9);
      ctx.beginPath();
      ctx.moveTo(x - u * 0.34, y - u * 0.9);
      ctx.quadraticCurveTo(x, y - u * 1.2, x + u * 0.34, y - u * 0.9);
      ctx.closePath();
      ctx.fill();
      ellipse(ctx, x, y - u * 1.12, u * 0.06, u * 0.06, 0, '#9a9e98');
      break;
    }
    case 'bamboo': {
      const cycle = (now / 1000 + seed) % 6;
      const tip = cycle > 4.6 && cycle < 5.4 ? 0.45 : 0;
      stone(ctx, x + u * 0.15, y + u * 0.05, u * 0.3, seed, '#a9aea8', '#6b716b');
      ctx.fillStyle = '#7fa65a';
      ctx.fillRect(x - u * 0.32, y - u * 0.7, u * 0.1, u * 0.72);
      ctx.fillRect(x - u * 0.05, y - u * 0.55, u * 0.08, u * 0.56);
      ctx.save();
      ctx.translate(x - u * 0.27, y - u * 0.55);
      ctx.rotate(-0.25 + tip);
      const bg = ctx.createLinearGradient(0, -u * 0.05, 0, u * 0.05);
      bg.addColorStop(0, '#a6cf72');
      bg.addColorStop(1, '#6d9447');
      ctx.fillStyle = bg;
      ctx.fillRect(0, -u * 0.05, u * 0.62, u * 0.1);
      ctx.fillStyle = '#4e6e31';
      ctx.fillRect(u * 0.3, -u * 0.05, u * 0.02, u * 0.1);
      ctx.restore();
      if (tip) {
        ctx.strokeStyle = 'rgba(200,240,255,.8)';
        ctx.lineWidth = Math.max(1, u * 0.03);
        ctx.beginPath();
        ctx.moveTo(x + u * 0.28, y - u * 0.35);
        ctx.quadraticCurveTo(x + u * 0.38, y - u * 0.15, x + u * 0.36, y + u * 0.05);
        ctx.stroke();
      }
      break;
    }
    case 'maple': {
      ellipse(ctx, x + u * 0.25, y + u * 0.3, u * 1.0, u * 0.42, 0, 'rgba(10,30,20,.18)');
      ctx.strokeStyle = '#5b3a24';
      ctx.lineWidth = u * 0.12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y + u * 0.3);
      ctx.quadraticCurveTo(x - u * 0.1, y - u * 0.1, x + u * 0.1, y - u * 0.35);
      ctx.stroke();
      const sway = Math.sin(now / 2200 + seed) * u * 0.03;
      const blobs = [[-0.45, -0.45, 0.42], [0.3, -0.55, 0.46], [-0.05, -0.85, 0.44], [0.6, -0.2, 0.34], [-0.6, -0.1, 0.3], [0.15, -0.25, 0.4]];
      for (const [bx, by, br] of blobs) {
        const cx = x + bx * u + sway;
        const cy = y + by * u;
        const gr = ctx.createRadialGradient(cx - br * u * 0.3, cy - br * u * 0.4, 2, cx, cy, br * u);
        gr.addColorStop(0, '#f47a4a');
        gr.addColorStop(0.7, '#d9452e');
        gr.addColorStop(1, '#a12d22');
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.arc(cx, cy, br * u, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'bridge': {
      const w = u * 1.3;
      const h = u * 0.42;
      ellipse(ctx, x + u * 0.1, y + u * 0.18, w * 1.02, h * 0.55, 0, 'rgba(0,25,35,.22)');
      ctx.save();
      ctx.translate(x, y);
      // deck
      ctx.beginPath();
      ctx.moveTo(-w, h * 0.35);
      ctx.quadraticCurveTo(0, -h * 1.1, w, h * 0.35);
      ctx.lineTo(w, h * 0.75);
      ctx.quadraticCurveTo(0, -h * 0.7, -w, h * 0.75);
      ctx.closePath();
      const dg = ctx.createLinearGradient(0, -h, 0, h);
      dg.addColorStop(0, '#d9a06a');
      dg.addColorStop(1, '#9c6236');
      ctx.fillStyle = dg;
      ctx.fill();
      // planks
      ctx.strokeStyle = 'rgba(70,40,20,.35)';
      ctx.lineWidth = Math.max(1, u * 0.02);
      for (let i = -6; i <= 6; i++) {
        const px = (i / 6.5) * w;
        const t = px / w;
        const yTop = h * 0.35 - h * 1.45 * (1 - t * t) * 0.5;
        ctx.beginPath();
        ctx.moveTo(px, yTop + h * 0.05);
        ctx.lineTo(px, yTop + h * 0.38);
        ctx.stroke();
      }
      // red rails
      ctx.strokeStyle = '#c8322b';
      ctx.lineWidth = u * 0.07;
      ctx.lineCap = 'round';
      for (const off of [-0.02, 0.62]) {
        ctx.beginPath();
        ctx.moveTo(-w, h * (0.15 + off));
        ctx.quadraticCurveTo(0, -h * (1.35 - off), w, h * (0.15 + off));
        ctx.stroke();
      }
      ctx.lineWidth = u * 0.05;
      for (let i = -3; i <= 3; i++) {
        const px = (i / 3.4) * w;
        const t = px / w;
        const yTop = h * 0.15 - h * 1.5 * (1 - t * t) * 0.5;
        ctx.beginPath();
        ctx.moveTo(px, yTop);
        ctx.lineTo(px, yTop + h * 0.32);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'torii': {
      const w = u * 0.95;
      ellipse(ctx, x + u * 0.12, y + u * 0.08, w * 0.9, u * 0.12, 0, 'rgba(0,25,35,.2)');
      ctx.fillStyle = '#c8322b';
      ctx.fillRect(x - w * 0.62, y - u * 1.3, u * 0.12, u * 1.32);
      ctx.fillRect(x + w * 0.62 - u * 0.12, y - u * 1.3, u * 0.12, u * 1.32);
      ctx.fillRect(x - w * 0.8, y - u * 1.05, w * 1.6, u * 0.1);
      ctx.fillStyle = '#2b2b2f';
      ctx.beginPath();
      ctx.moveTo(x - w, y - u * 1.42);
      ctx.quadraticCurveTo(x, y - u * 1.32, x + w, y - u * 1.42);
      ctx.lineTo(x + w * 0.95, y - u * 1.3);
      ctx.quadraticCurveTo(x, y - u * 1.2, x - w * 0.95, y - u * 1.3);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c8322b';
      ctx.fillRect(x - w * 0.88, y - u * 1.3, w * 1.76, u * 0.09);
      break;
    }
  }
}

/** Night glow of lights (drawn after the night tint so they stay bright). */
export function drawLight(ctx, type, x, y, u, now, night, seed = 1) {
  if (night < 0.05) return;
  const flick = 0.85 + 0.15 * Math.sin(now / 180 + seed * 7) * Math.sin(now / 310 + seed);
  if (type === 'lantern') glow(ctx, x, y - u * 0.76, u * 1.6, 0.55 * night * flick);
  if (type === 'floaty') {
    const dx = Math.sin(now / 5000 + seed) * u * 0.25;
    const dy = Math.cos(now / 6300 + seed) * u * 0.15;
    glow(ctx, x + dx, y + dy - u * 0.05, u * 1.1, 0.6 * night * flick, '255,180,90');
  }
}

/** Approximate tap target (centre offset and radius) for moving a decoration. */
export function decorHit(type, x, y, u) {
  const d = DECOR[type];
  const tall = d.layer === 'top' || d.layer === 'canopy';
  return { x, y: tall && type !== 'bridge' ? y - u * d.size * 0.35 : y, r: u * d.size * 0.6 };
}

/** Small preview for the shop. */
export function drawDecorIcon(ctx, type, w, h) {
  const big = ['maple', 'bridge', 'torii'].includes(type);
  const u = Math.min(w, h) * (big ? 0.36 : 0.62);
  const water = ctx.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, '#6fd0cf');
  water.addColorStop(1, '#2b8d9b');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);
  const layer = DECOR[type].layer;
  const y = layer === 'top' || layer === 'canopy' ? h * (big ? 0.8 : 0.85) : h / 2;
  drawDecor(ctx, type, w / 2, y, u, 0, 0, 3);
}
