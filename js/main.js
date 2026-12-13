// Koi Rush website: navigation, reveals, the screenshot strip, the gameplay clip, and two live koi
// ponds drawn with the game's own koi and lily pads (from /play/). Nothing here is needed to read
// the page: without JavaScript every section still shows, just without motion.

document.body.classList.remove('no-js');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const conn = navigator.connection || {};
// on a slow or data-saving connection the clip stays a still picture
const lightData = !!conn.saveData || /(^|-)2g|3g/.test(conn.effectiveType || '');

// ---------- navigation ----------
const nav = document.getElementById('nav');
const menuBtn = document.getElementById('menu-btn');
const onScroll = () => nav.classList.toggle('solid', scrollY > 24 || nav.classList.contains('open'));
addEventListener('scroll', onScroll, { passive: true });
onScroll();
menuBtn.addEventListener('click', () => {
  const open = !nav.classList.contains('open');
  nav.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close the menu' : 'Open the menu');
  onScroll();
});
nav.addEventListener('click', (e) => {
  if (e.target.closest('ul a, .btn') && nav.classList.contains('open')) menuBtn.click();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) menuBtn.click();
});

// ---------- reveal on scroll ----------
const revealer = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('in');
      revealer.unobserve(en.target);
    }
  },
  { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
);
document.querySelectorAll('[data-reveal]').forEach((el) => revealer.observe(el));

// ---------- screenshots ----------
const gallery = document.getElementById('gallery');
document.querySelectorAll('.arrows button').forEach((b) =>
  b.addEventListener('click', () => {
    const fig = gallery.querySelector('figure');
    const step = fig ? fig.getBoundingClientRect().width + 26 : 280;
    gallery.scrollBy({ left: Number(b.dataset.dir) * step * Math.max(1, Math.floor(gallery.clientWidth / step) - 1), behavior: reduceMotion ? 'auto' : 'smooth' });
  }),
);

document.getElementById('year').textContent = String(new Date().getFullYear());

// ---------- the gameplay clip in the hero phone ----------
// It is fetched only after the page has loaded and once the phone is on screen, and plays only
// while it is on screen. Until then (and for reduced motion or slow connections) the phone shows
// the home screen picture.
const video = document.getElementById('hero-video');
let videoVisible = false;
let pageReady = false;
function syncVideo() {
  if (!video || reduceMotion || lightData || !pageReady) return;
  if (videoVisible && !video.src) {
    video.src = video.dataset.src;
    video.addEventListener('playing', () => video.classList.add('on'), { once: true });
  }
  if (!video.src) return;
  if (videoVisible) video.play().catch(() => {});
  else video.pause();
}
if (video) {
  new IntersectionObserver(([en]) => {
    videoVisible = en.isIntersecting;
    syncVideo();
  }, { threshold: 0.25 }).observe(video);
  const ready = () => {
    const go = () => { pageReady = true; syncVideo(); };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2500 });
    else setTimeout(go, 800);
  };
  if (document.readyState === 'complete') ready();
  else addEventListener('load', ready, { once: true });
}

// ---------- live koi ponds ----------
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angleDelta = (a, b) => ((((b - a) % TAU) + TAU * 1.5) % TAU) - Math.PI;

// A hand-picked school, so every visit shows a mix of classic and rare koi.
const SCHOOL = [
  { seed: 11, body: 0, pattern: 2 }, // snow with red patches
  { seed: 23, body: 2, pattern: 12 }, // gold dragon
  { seed: 37, body: 4, pattern: 1 }, // crimson crown
  { seed: 41, body: 5, pattern: 11 }, // ink galaxy
  { seed: 58, body: 0, pattern: 10 }, // snow sakura
  { seed: 64, body: 3, pattern: 4 }, // orange three-color
  { seed: 72, body: 6, pattern: 7 }, // slate netted
  { seed: 89, body: 7, pattern: 13 }, // lilac ghost
  { seed: 95, body: 1, pattern: 9 }, // cream lightning
  { seed: 103, body: 0, pattern: 5 }, // snow saddle
];

class Pond {
  constructor(canvas, art, opts) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.art = art;
    this.opts = opts;
    this.koi = [];
    this.pads = [];
    this.food = [];
    this.ripples = [];
    this.visible = false;
    this.running = false;
    this.last = 0;
    this.slow = 0;
    this.dprCap = 1.75;
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([en]) => {
      this.visible = en.isIntersecting;
      this.toggle();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.toggle());
    const host = canvas.parentElement;
    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('a, button, .phone, .chip, .store, h1, h2, p')) return;
      const r = canvas.getBoundingClientRect();
      this.drop(e.clientX - r.left, e.clientY - r.top);
    });
  }

  // The words on top of the pond: koi and lily pads keep mostly clear of them.
  quietZones(r) {
    const sel = this.c.dataset.quiet;
    if (!sel) return [];
    return [...this.c.parentElement.querySelectorAll(sel)].map((el) => {
      const q = el.getBoundingClientRect();
      return { x0: q.left - r.left - 30, y0: q.top - r.top - 20, x1: q.right - r.left + 30, y1: q.bottom - r.top + 20 };
    });
  }

  isQuiet(x, y, pad = 0) {
    return this.quiet.some((q) => x > q.x0 - pad && x < q.x1 + pad && y > q.y0 - pad && y < q.y1 + pad);
  }

  /** A spot on the water, away from the words when there is room for it. */
  spot(mx, my, pad = 0) {
    let x = 0, y = 0;
    for (let i = 0; i < 12; i++) {
      x = this.w * (mx + Math.random() * (1 - 2 * mx));
      y = this.h * (my + Math.random() * (1 - 2 * my));
      if (!this.isQuiet(x, y, pad)) break;
    }
    return { x, y };
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.quiet = this.quietZones(r);
    const small = r.width < 700;
    this.small = small;
    // phones: a little lower resolution keeps the pond smooth (it sits under the words anyway)
    const dpr = Math.min(devicePixelRatio || 1, small ? Math.min(1.5, this.dprCap) : this.dprCap);
    this.w = r.width;
    this.h = r.height;
    this.dpr = dpr;
    this.c.width = Math.round(r.width * dpr);
    this.c.height = Math.round(r.height * dpr);
    const want = small ? this.opts.small : this.opts.count;
    const base = clamp(r.width * (small ? 0.2 : 0.085), 64, 132);
    while (this.koi.length < want) {
      const i = this.koi.length;
      const s = SCHOOL[(i + this.opts.offset) % SCHOOL.length];
      const g = this.art.randomGenome(s.seed, { body: s.body, pattern: s.pattern });
      this.koi.push({
        g, id: i, L: 0, size: 0.72 + ((i * 37) % 10) / 22,
        x: 0, y: 0, a: Math.random() * TAU,
        sp: 0, bend: 0, phase: Math.random() * 10, wob: Math.random() * 10, tx: 0, ty: 0, retarget: 0, depth: Math.random(),
      });
    }
    this.koi.length = want;
    for (const k of this.koi) {
      k.L = base * k.size;
      if (!k.placed || k.x > r.width || k.y > r.height) {
        const p = this.spot(0.05, 0.08);
        k.x = p.x;
        k.y = p.y;
        k.placed = true;
        k.retarget = 0;
      }
    }
    // a few lily pads drifting slowly near the edges
    const padCount = small ? 3 : this.opts.pads;
    const R = clamp(r.width * (small ? 0.1 : 0.045), 34, 70);
    this.pads = [];
    for (let i = 0; i < padCount; i++) {
      const pr = R * (0.8 + ((i * 13) % 7) / 14);
      // spread out: not on top of another pad
      let p = this.spot(0.02, 0.06, pr);
      for (let n = 0; n < 30 && this.pads.some((o) => Math.hypot(o.hx - p.x, o.hy - p.y) < (o.r + pr) * 1.6); n++) p = this.spot(0.02, 0.06, pr);
      this.pads.push( { hx: p.x, hy: p.y, x: p.x, y: p.y, r: pr, rot: i * 1.7, flower: i % 3 === 1, t: i * 2.1 });
    }
    if (!this.running) this.frame(performance.now(), true);
  }

  toggle() {
    const on = this.visible && !document.hidden && !reduceMotion;
    if (on && !this.running) {
      this.running = true;
      this.last = performance.now();
      requestAnimationFrame((t) => this.loop(t));
    } else if (!on) this.running = false;
  }

  loop(t) {
    if (!this.running) return;
    const dt = Math.min(0.05, (t - this.last) / 1000);
    // if this device struggles, draw at a lower resolution rather than stutter
    this.slow = this.slow * 0.95 + (t - this.last > 24 ? 1 : 0) * 0.05;
    this.last = t;
    if (this.slow > 0.5 && this.dprCap > 1) {
      this.dprCap = 1;
      this.slow = 0;
      this.resize();
    }
    this.step(dt, t);
    this.frame(t);
    requestAnimationFrame((n) => this.loop(n));
  }

  drop(x, y) {
    this.ripples.push({ x, y, t: 0 });
    for (let i = 0; i < 4; i++) {
      this.food.push({ x: x + (Math.random() - 0.5) * 34, y: y + (Math.random() - 0.5) * 34, life: 9, eaten: false, r: 3 + Math.random() * 1.5 });
    }
    if (this.food.length > 40) this.food.splice(0, this.food.length - 40);
    if (reduceMotion) this.frame(performance.now());
  }

  step(dt, now) {
    const { w, h } = this;
    for (const k of this.koi) {
      // the nearest food pulls a koi over, as in the Sanctuary
      let food = null;
      let best = 420 * 420;
      for (const f of this.food) {
        if (f.eaten) continue;
        const d = (f.x - k.x) ** 2 + (f.y - k.y) ** 2;
        if (d < best) { best = d; food = f; }
      }
      let speedK = 1;
      if (food) {
        k.tx = food.x;
        k.ty = food.y;
        speedK = 2.3;
        const mx = k.x + Math.cos(k.a) * k.L * 0.45;
        const my = k.y + Math.sin(k.a) * k.L * 0.45;
        if ((food.x - mx) ** 2 + (food.y - my) ** 2 < (k.L * 0.16) ** 2) food.eaten = true;
      } else if ((k.retarget -= dt) <= 0 || (k.tx - k.x) ** 2 + (k.ty - k.y) ** 2 < (k.L * 0.8) ** 2) {
        // mostly away from the words, but now and then a koi wanders under them
        const p = Math.random() < 0.85 ? this.spot(0.06, 0.08, k.L * 0.5) : { x: w * Math.random(), y: h * Math.random() };
        k.tx = p.x;
        k.ty = p.y;
        k.retarget = 6 + Math.random() * 8;
      }
      const want = Math.atan2(k.ty - k.y, k.tx - k.x);
      const turn = angleDelta(k.a, want);
      const maxTurn = (speedK > 1 ? 2.4 : 1.0) * dt;
      k.a += clamp(turn, -maxTurn, maxTurn);
      k.bend += (clamp(-turn * 0.18, -0.16, 0.16) - k.bend) * Math.min(1, dt * 4);
      k.wob += dt;
      const target = k.L * (0.36 + 0.14 * Math.sin(k.wob * 0.7 + k.id)) * speedK;
      k.sp += (target - k.sp) * Math.min(1, dt * 2);
      k.x += Math.cos(k.a) * k.sp * dt;
      k.y += Math.sin(k.a) * k.sp * dt;
      k.phase += dt * (3.2 + (k.sp / k.L) * 7);
      k.depth = 0.5 + 0.5 * Math.sin(k.wob * 0.11 + k.id * 1.7);
    }
    for (const f of this.food) f.life -= dt;
    this.food = this.food.filter((f) => !f.eaten && f.life > 0);
    for (const r of this.ripples) r.t += dt;
    this.ripples = this.ripples.filter((r) => r.t < 1.6);
    // lily pads bob gently around their spot
    for (const p of this.pads) {
      p.t += dt;
      p.x = p.hx + Math.sin(p.t * 0.21) * p.r * 0.25;
      p.y = p.hy + Math.cos(p.t * 0.17) * p.r * 0.18;
      p.rot += dt * 0.025;
    }
  }

  frame(now) {
    const { ctx, w, h, dpr } = this;
    if (!w) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const t = now / 1000;
    // soft light dancing on the water (computers only: on phones it costs more than it shows)
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (this.small ? 0 : 4); i++) {
      const x = w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.07 + i * 1.9)));
      const y = h * (0.2 + 0.6 * (0.5 + 0.5 * Math.cos(t * 0.05 + i * 2.7)));
      const r = Math.max(w, h) * (0.22 + (i % 2) * 0.08);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(160,255,235,0.07)');
      g.addColorStop(1, 'rgba(160,255,235,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
    // ripples
    for (const r of this.ripples) {
      const k = r.t / 1.6;
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - k)})`;
      ctx.lineWidth = 2;
      for (const m of [1, 0.6]) {
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, 12 + k * 90 * m, (12 + k * 90 * m) * 0.62, 0, 0, TAU);
        ctx.stroke();
      }
    }
    // food
    for (const f of this.food) {
      ctx.fillStyle = `rgba(214,150,70,${Math.min(1, f.life)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }
    // koi, deeper ones first and a little faded by the water above them
    const order = [...this.koi].sort((a, b) => b.depth - a.depth);
    for (const k of order) {
      this.art.drawGenomeKoi(ctx, k.g, k.x, k.y, k.L, k.a, {
        phase: k.phase, amp: 0.05 + clamp(k.sp / k.L, 0, 1) * 0.05, bend: k.bend, time: now, alpha: 1 - k.depth * 0.3,
      });
    }
    // lily pads float on top
    for (const p of this.pads) this.art.drawLilyPad(ctx, p.x, p.y, p.r, p.rot, { flower: p.flower });
  }
}

async function startPonds() {
  let art;
  try {
    const [koi, gen, lily] = await Promise.all([
      import('../play/js/koi/koiart.js'),
      import('../play/js/koi/genetics.js'),
      import('../play/js/render/art.js'),
    ]);
    art = { drawGenomeKoi: koi.drawGenomeKoi, randomGenome: gen.randomGenome, drawLilyPad: lily.drawLilyPad };
  } catch {
    return; // the page still looks complete with its painted water
  }
  const hero = document.getElementById('hero-pond');
  const final = document.getElementById('final-pond');
  if (hero) new Pond(hero, art, { count: 9, small: 5, pads: 5, offset: 0 });
  if (final) new Pond(final, art, { count: 6, small: 4, pads: 4, offset: 5 });
}
startPonds();
