// The level map: a trail of stepping stones winding through a garden, one section per pond,
// with a chest at the end of each pond. Each pond has its own scenery (bamboo, sakura, maples,
// temple lanterns...) and a stream that the trail crosses. Pure DOM building; main.js wires taps.
import { PONDS, PER_POND, MAX_LEVEL, pondRange, pondCount, pondReward } from './chapters.js';
import { levelTier } from './core/levels.js';
import { ICONS } from './ui.js';

const NODE_GAP = 86; // vertical distance between level stones, px
const SWAY = 0.3; // horizontal sway of the path, as a share of the width
const TOP = 60;

function nodeX(i) {
  // gentle S-curve: 0..1 across the section
  return 0.5 + SWAY * Math.sin(i * 0.9);
}
/** The stream meanders against the trail, so the trail crosses it on stepping stones. */
function streamX(t) {
  return 0.5 - 0.34 * Math.sin(t * 0.9 + 0.5);
}

/** State of level n for a player whose next level is `next`. */
export function levelState(n, next) {
  if (n < next) return 'done';
  if (n === next) return 'current';
  return 'locked';
}

function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// ---------- scenery stamps (small inline SVGs, 60x60, anchored at the bottom center) ----------

const S = (body, w = 60, h = 60) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
const tree = (leaf, dark, light) =>
  S(`<ellipse cx="30" cy="57" rx="18" ry="3" fill="rgba(0,0,0,.15)"/><path d="M28 57 L29 36 L31 36 L32 57 Z" fill="#7a5233"/>
    <circle cx="20" cy="30" r="12" fill="${dark}"/><circle cx="40" cy="30" r="12" fill="${dark}"/><circle cx="30" cy="20" r="15" fill="${leaf}"/>
    <circle cx="19" cy="27" r="9" fill="${leaf}"/><circle cx="41" cy="27" r="9" fill="${leaf}"/><circle cx="25" cy="15" r="6" fill="${light}"/>`);
const STAMPS = {
  tree: tree('#6cbf5a', '#3f8f3f', '#a6e08e'),
  sakura: tree('#ffb7d0', '#f17fa9', '#ffe1ec'),
  maple: tree('#f08a3c', '#c4542a', '#ffc07a'),
  jade: tree('#39b08f', '#1f7f68', '#8fe0c4'),
  pine: S(`<ellipse cx="30" cy="57" rx="14" ry="3" fill="rgba(0,0,0,.15)"/><rect x="28" y="46" width="4" height="11" fill="#6b4a2e"/>
    <path d="M30 6 L44 30 L37 30 L48 47 L12 47 L23 30 L16 30 Z" fill="#2f7d55"/><path d="M30 6 L37 18 L30 17 Z" fill="#5fb487"/>`),
  bamboo: S(`<g stroke-linecap="round"><path d="M20 58 V8" stroke="#5aa83c" stroke-width="5"/><path d="M31 58 V2" stroke="#73c04f" stroke-width="5"/><path d="M42 58 V14" stroke="#4d9433" stroke-width="5"/>
    <path d="M17 24h6M17 40h6M28 18h6M28 36h6M39 30h6M39 46h6" stroke="#2f6d22" stroke-width="1.5"/></g>
    <path d="M31 14 q10 -6 16 -2 q-8 4 -16 2z M20 20 q-9 -5 -14 0 q7 3 14 0z M42 26 q9 -4 13 1 q-7 2 -13 -1z" fill="#7fcf58"/>`),
  reeds: S(`<g stroke="#5c8f3a" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M22 58 Q20 34 16 18"/><path d="M30 58 V10"/><path d="M38 58 Q40 36 45 22"/></g>
    <rect x="13.5" y="12" width="5" height="13" rx="2.5" fill="#7a4b2a"/><rect x="27.5" y="6" width="5" height="14" rx="2.5" fill="#8a5631"/><rect x="42.5" y="16" width="5" height="12" rx="2.5" fill="#7a4b2a"/>`),
  rocks: S(`<ellipse cx="30" cy="57" rx="22" ry="3" fill="rgba(0,0,0,.15)"/><path d="M8 57 Q10 40 22 38 Q32 36 36 46 Q40 40 48 44 Q55 48 54 57 Z" fill="#9aa3a6"/>
    <path d="M14 46 Q18 40 24 41" stroke="#d7dde0" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M40 48 Q44 45 48 47" stroke="#d7dde0" stroke-width="2" fill="none" stroke-linecap="round"/>
    <ellipse cx="44" cy="54" rx="6" ry="2" fill="#7fae5c" opacity=".7"/>`),
  flowers: S(`<g fill="#4f9a45"><path d="M18 58 q-2 -10 2 -16" stroke="#4f9a45" stroke-width="2" fill="none"/><path d="M32 58 q1 -12 -1 -20" stroke="#4f9a45" stroke-width="2" fill="none"/><path d="M44 58 q2 -8 -1 -13" stroke="#4f9a45" stroke-width="2" fill="none"/></g>
    <g><circle cx="20" cy="40" r="5" fill="#fff"/><circle cx="20" cy="40" r="2" fill="#ffd34d"/><circle cx="31" cy="36" r="6" fill="#ffb7cf"/><circle cx="31" cy="36" r="2.2" fill="#ffd34d"/><circle cx="43" cy="43" r="5" fill="#c9b6ff"/><circle cx="43" cy="43" r="2" fill="#fff3a1"/></g>`),
  grass: S(`<g stroke="#4f9a45" stroke-width="2.4" stroke-linecap="round" fill="none"><path d="M24 58 Q22 46 16 40"/><path d="M28 58 Q28 44 26 34"/><path d="M32 58 Q34 46 38 38"/><path d="M36 58 Q40 50 46 46"/></g>`),
  lantern: S(`<ellipse cx="30" cy="57" rx="13" ry="3" fill="rgba(0,0,0,.15)"/><rect x="20" y="50" width="20" height="7" rx="1.5" fill="#a7aeb1"/><rect x="26" y="38" width="8" height="12" fill="#b9c0c3"/>
    <path d="M14 28 L30 18 L46 28 Z" fill="#8e979b"/><rect x="21" y="28" width="18" height="11" fill="#c5ccce"/><rect x="26" y="30" width="8" height="7" fill="#ffe08a"/><circle cx="30" cy="15" r="3" fill="#8e979b"/>`),
  torii: S(`<rect x="15" y="20" width="5" height="38" fill="#d9453b"/><rect x="40" y="20" width="5" height="38" fill="#d9453b"/>
    <path d="M6 14 Q30 8 54 14 L54 19 Q30 13 6 19 Z" fill="#c23a30"/><rect x="5" y="12" width="50" height="3" rx="1.5" fill="#2e2a2a"/><rect x="11" y="25" width="38" height="4" fill="#c23a30"/>`),
  mountain: S(`<path d="M0 58 L22 18 L32 32 L40 22 L60 58 Z" fill="#8aa1b8"/><path d="M22 18 L28 29 L24 27 L19 30 Z M40 22 L45 31 L41 29 L37 32 Z" fill="#f2f6fb"/>
    <path d="M0 50 Q15 44 30 50 T60 48 L60 58 L0 58 Z" fill="rgba(255,255,255,.55)"/>`, 60, 60),
  lily: S(`<ellipse cx="30" cy="40" rx="20" ry="11" fill="#4a9448"/><path d="M30 40 L50 36 A20 11 0 0 0 46 32 Z" fill="#2f6d32"/><ellipse cx="30" cy="40" rx="20" ry="11" fill="none" stroke="#2f6d32" stroke-width="1.5"/>
    <g transform="translate(24 32)"><ellipse cx="0" cy="-4" rx="3" ry="6" fill="#ffd6e7"/><ellipse cx="-5" cy="-1" rx="3" ry="6" transform="rotate(-50 -5 -1)" fill="#ffc2d9"/><ellipse cx="5" cy="-1" rx="3" ry="6" transform="rotate(50 5 -1)" fill="#ffc2d9"/><circle cx="0" cy="0" r="2" fill="#ffd34d"/></g>`),
  lotus: S(`<ellipse cx="30" cy="44" rx="19" ry="9" fill="#4a9448"/><g transform="translate(30 36)"><ellipse cx="0" cy="-6" rx="4.5" ry="9" fill="#f7a8d0"/><ellipse cx="-7" cy="-3" rx="4" ry="8" transform="rotate(-40 -7 -3)" fill="#f28cbf"/><ellipse cx="7" cy="-3" rx="4" ry="8" transform="rotate(40 7 -3)" fill="#f28cbf"/><circle r="2.4" fill="#ffd34d"/></g>`),
  moon: S(`<circle cx="30" cy="22" r="14" fill="#fff6cf"/><circle cx="36" cy="18" r="12" fill="rgba(40,52,110,.9)"/>`),
  koi: S(`<g><path d="M12 30 L4 24 Q7 30 4 36 Z" fill="#ff8f80"/><path d="M50 30 C48 22 34 20 26 21 C18 22 12 26 10 30 C12 34 18 38 26 39 C34 40 48 38 50 30 Z" fill="#ef4b4b"/><ellipse cx="30" cy="26" rx="6" ry="3" fill="#fff" opacity=".85"/></g>`),
};

// What grows around each pond, in order of how often it appears.
const SCENERY = [
  { land: ['tree', 'flowers', 'reeds', 'grass', 'rocks'], water: ['lily', 'lily', 'koi'] },
  { land: ['bamboo', 'bamboo', 'rocks', 'grass', 'tree'], water: ['lily', 'koi'] },
  { land: ['sakura', 'sakura', 'lantern', 'flowers', 'grass'], water: ['lily', 'koi'] },
  { land: ['maple', 'maple', 'rocks', 'grass', 'pine'], water: ['koi', 'lily'] },
  { land: ['reeds', 'flowers', 'tree', 'grass'], water: ['lotus', 'lotus', 'lily', 'koi'] },
  { land: ['reeds', 'reeds', 'rocks', 'grass'], water: ['lily', 'koi'], moon: true, night: true },
  { land: ['jade', 'jade', 'lantern', 'rocks', 'bamboo'], water: ['lily', 'koi'] },
  { land: ['pine', 'pine', 'mountain', 'rocks'], water: ['koi'], mist: true },
  { land: ['torii', 'lantern', 'pine', 'lantern', 'flowers'], water: ['lotus', 'koi'] },
  { land: ['torii', 'maple', 'rocks', 'rocks', 'pine'], water: ['koi', 'lily'] },
];

function scenery(p, a, h) {
  const sc = SCENERY[p % SCENERY.length];
  const r = rng(p * 7919 + 31);
  const out = [];
  const pathXAt = (y) => {
    const t = a + (y - TOP) / NODE_GAP;
    return nodeX(t);
  };
  // land pieces: left and right margins, and open ground away from the trail
  let tries = 0;
  const placed = [];
  while (placed.length < 26 && tries++ < 260) {
    const y = 30 + r() * (h - 70);
    const side = r() < 0.5;
    const x = side ? 0.04 + r() * 0.2 : 0.76 + r() * 0.2;
    if (Math.abs(x - pathXAt(y)) < 0.17 || Math.abs(x - streamX(a + (y - TOP) / NODE_GAP)) < 0.13) continue;
    if (placed.some((q) => Math.abs(q.y - y) < 40 && Math.abs(q.x - x) < 0.12)) continue;
    const kind = sc.land[Math.floor(Math.pow(r(), 1.4) * sc.land.length)];
    const size = kind === 'mountain' ? 90 + r() * 30 : kind === 'tree' || kind === 'sakura' || kind === 'maple' || kind === 'jade' || kind === 'pine' ? 58 + r() * 22 : 40 + r() * 16;
    placed.push({ x, y, kind, size });
  }
  placed.sort((p1, p2) => p1.y - p2.y);
  for (const q of placed) out.push(`<i class="sc sc-${q.kind}" style="left:${(q.x * 100).toFixed(1)}%;top:${q.y.toFixed(0)}px;width:${q.size.toFixed(0)}px;height:${q.size.toFixed(0)}px">${STAMPS[q.kind]}</i>`);
  // things on the water
  for (let i = 0; i < 6; i++) {
    const t = a + 0.5 + i * 3.1 + r() * 1.5;
    const y = TOP + (t - a) * NODE_GAP;
    if (y > h - 60) break;
    const x = streamX(t) + (r() - 0.5) * 0.05;
    if (Math.abs(x - nodeX(t)) < 0.14) continue;
    const kind = sc.water[Math.floor(r() * sc.water.length)];
    out.push(`<i class="sc sc-water sc-${kind}" style="left:${(x * 100).toFixed(1)}%;top:${y.toFixed(0)}px;width:${kind === 'koi' ? 34 : 46}px;height:${kind === 'koi' ? 34 : 46}px;--d:${(r() * 4).toFixed(1)}s">${STAMPS[kind]}</i>`);
  }
  if (sc.moon) out.push(`<i class="sc sc-moon" style="left:84%;top:40px;width:70px;height:70px">${STAMPS.moon}</i>`);
  return out.join('');
}

/** The stream as an SVG path in the section's 0..100 x h space. */
function streamPath(a, h) {
  let d = '';
  const steps = Math.ceil(h / 24);
  for (let i = 0; i <= steps; i++) {
    const y = -20 + i * 24;
    const t = a + (y - TOP) / NODE_GAP;
    d += `${i ? 'L' : 'M'}${(streamX(t) * 100).toFixed(2)} ${y} `;
  }
  return d;
}

const SOON = `<section class="pond-sec soon"><div class="soon-card"><div class="soon-koi"></div><b>More ponds coming soon</b><p>New ponds arrive in updates. Until then, go back and earn 3 stars on every level!</p></div></section>`;

// a pond's scenery never changes: made once
const sceneryMade = new Map();
function sceneryOf(p, a, h) {
  let html = sceneryMade.get(p);
  if (html == null) sceneryMade.set(p, (html = scenery(p, a, h)));
  return html;
}

const nextLevel = (save) => Math.min(save.level, MAX_LEVEL + 1);

/** Everything pond p's section shows that can change: where the player is, its stars, its chest. */
function pondKey(p, save, next) {
  const [a, b] = pondRange(p);
  const stars = [];
  for (let n = a; n <= b; n++) stars.push(save.stars[n] || 0);
  return `${Math.max(a - 1, Math.min(b + 1, next))}|${stars.join('')}|${save.pondsClaimed.includes(p) ? 1 : 0}`;
}

const PATH_H = PER_POND * NODE_GAP + 150; // height of a pond's trail card, filled or not

/** What is on pond p's trail card: the stream, its scenery, the trail, its level stones and chest. */
function pondInner(p, save, next) {
  const [a, b] = pondRange(p);
  const h = PATH_H;
  const complete = next > b;
  const claimed = save.pondsClaimed.includes(p);
  let path = '';
  let donePath = '';
  const nodes = [];
  for (let i = 0; i < PER_POND; i++) {
    const n = a + i;
    const x = nodeX(n);
    const y = TOP + i * NODE_GAP;
    const seg = `${i ? 'L' : 'M'}${(x * 100).toFixed(2)} ${y} `;
    path += seg;
    if (n <= next) donePath += seg;
    const st = levelState(n, next);
    const tier = levelTier(n);
    const s = save.stars[n] || 0;
    const starRow = st === 'done' ? `<span class="n-stars">${[1, 2, 3].map((k) => `<i class="${k <= s ? 'on' : ''}">${ICONS.star}</i>`).join('')}</span>` : '';
    const tag = tier !== 'normal' ? `<span class="n-tag">${tier === 'superhard' ? `${CROWN}SUPER` : `${FLAME}HARD`}</span>` : '';
    nodes.push(
      `<button class="node ${st} ${tier} ${st === 'done' && s === 3 ? 'perfect' : ''}" data-level="${n}" style="left:${(x * 100).toFixed(2)}%;top:${y}px" aria-label="Level ${n}${tier !== 'normal' ? `, ${tier === 'superhard' ? 'super hard' : 'hard'}` : ''}${st === 'locked' ? ', locked' : st === 'done' ? `, ${s} stars` : ''}">` +
        `<span class="n-num">${st === 'locked' ? ICONS.lock : n}</span>${tag}${starRow}` +
        (st === 'current' ? `<span class="n-you ${x > 0.5 ? 'on-left' : 'on-right'}" aria-hidden="true"></span>` : '') +
        `</button>`,
    );
  }
  const cx = nodeX(b + 1);
  const cy = TOP + PER_POND * NODE_GAP - 10;
  path += `L${(cx * 100).toFixed(2)} ${cy}`;
  if (complete) donePath += `L${(cx * 100).toFixed(2)} ${cy}`;
  const chestState = claimed ? 'claimed' : complete ? 'ready' : 'locked';
  const reward = pondReward(p);
  nodes.push(
    `<button class="chest ${chestState}" data-chest="${p}" style="left:${(cx * 100).toFixed(2)}%;top:${cy}px" aria-label="Pond chest: ${reward.coins} coins">` +
      `<span class="chest-lid"></span><span class="chest-box"></span>` +
      `<span class="chest-label">${claimed ? 'Opened' : complete ? 'Open!' : `${reward.coins}`}</span></button>`,
  );
  const stream = streamPath(a, h);
  return `<svg class="map-stream" viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="ms-bank" d="${stream}"/><path class="ms-water" d="${stream}"/><path class="ms-shine" d="${stream}"/></svg>
          <div class="map-scenery" aria-hidden="true">${sceneryOf(p, a, h)}</div>
          <svg class="path-line" viewBox="0 0 100 ${h}" preserveAspectRatio="none" aria-hidden="true"><path class="pl-trail" d="${path}" /><path class="pl-stones" d="${path}" />${donePath ? `<path class="pl-done" d="${donePath}" />` : ''}</svg>
          ${nodes.join('')}`;
}

/**
 * Pond p's section: its header and its trail card. The card is filled only when asked (`fill`);
 * an empty one has the same height, so filling it later moves nothing on the map.
 */
function pondHtml(p, save, next, key, fill) {
  const [a, b] = pondRange(p);
  const pond = PONDS[p];
  const stars = Array.from({ length: PER_POND }, (_, i) => save.stars[a + i] || 0).reduce((x, y) => x + y, 0);
  const doneCount = Math.max(0, Math.min(PER_POND, next - a));
  const unlocked = next >= a;
  const complete = next > b;
  const sc = SCENERY[p % SCENERY.length];
  return `<section class="pond-sec ${unlocked ? '' : 'locked'} ${complete ? 'complete' : ''} ${sc.night ? 'night' : ''} ${sc.mist ? 'mist' : ''}" style="--pc:${pond.color}" data-pond="${p}" data-key="${key}">
        <header class="pond-head">
          <span class="ph-icon">${pond.icon}</span>
          <span class="ph-text"><b>Pond ${p + 1} · ${pond.name}</b><small>Levels ${a}–${b} · ${doneCount}/${PER_POND} cleared</small><i class="ph-bar"><i style="width:${(doneCount / PER_POND) * 100}%"></i></i></span>
          <span class="ph-stars">${ICONS.star}<b>${stars}/${PER_POND * 3}</b></span>
        </header>
        <div class="pond-path" style="height:${PATH_H}px"${fill ? '' : ' data-empty'}>${fill ? pondInner(p, save, next) : ''}</div>
      </section>`;
}

/**
 * Where the map opens: the pond of the player's level (else of a chest waiting to be opened) and
 * the stone's place on its trail (0 at the top, PER_POND for the chest at the bottom).
 */
function focusOf(save, next) {
  for (let p = 0; p < pondCount(); p++) {
    const [a, b] = pondRange(p);
    if (next >= a && next <= b) return { p, i: next - a };
  }
  for (let p = 0; p < pondCount(); p++) if (next > pondRange(p)[1] && !save.pondsClaimed.includes(p)) return { p, i: PER_POND };
  return { p: pondCount() - 1, i: PER_POND };
}

let builds = 0; // bumped by each buildMap, so a prebuild under way knows to stop
const filling = new WeakMap(); // scroller -> its observer and the save it draws from

/**
 * Builds the map into `el`, or brings an earlier build up to date. Every pond has its section,
 * but only the trail cards around the player's pond are filled; the rest fill as they scroll near
 * (and empty again on the next visit), so the map opens quickly however long it gets. A pond is
 * made again only when its state changed. save: the player's save. Returns the element of the
 * level to scroll to.
 */
export function buildMap(el, save) {
  builds++;
  const next = nextLevel(save);
  const count = pondCount();
  const { p: focus, i: at } = focusOf(save, next);
  // the map opens with the stone a little above the middle of the screen: the pond above shows
  // only when the stone is near its trail's top, the pond below only when it is near the bottom
  const near = (p) => p === focus || (p === focus - 1 && at < 5) || (p === focus + 1 && at > 13);
  let secs = el.querySelectorAll(':scope > .pond-sec[data-pond]');
  if (secs.length !== count || !el.lastElementChild?.classList.contains('soon')) {
    const parts = [];
    for (let p = 0; p < count; p++) parts.push(pondHtml(p, save, next, pondKey(p, save, next), near(p)));
    el.innerHTML = parts.join('') + SOON;
  } else {
    for (let p = 0; p < count; p++) {
      const key = pondKey(p, save, next);
      const card = secs[p].querySelector('.pond-path');
      if (secs[p].dataset.key === key) {
        // a card near the player fills; a filled one stays so (off screen it costs nothing, as the
        // browser skips it; emptying it only had the scroll watcher fill it again at once)
        if (near(p) && card.hasAttribute('data-empty')) {
          card.innerHTML = pondInner(p, save, next);
          card.removeAttribute('data-empty');
        }
        continue;
      }
      const t = document.createElement('template');
      t.innerHTML = pondHtml(p, save, next, key, near(p));
      secs[p].replaceWith(t.content);
    }
    // what a visit leaves behind: a pressed or shaking stone, the unlock glow, a hop under way
    for (const n of el.querySelectorAll('.node.opening, .node.nope, .node.just')) n.classList.remove('opening', 'nope', 'just');
    for (const h of el.querySelectorAll('.map-hop')) h.remove();
    for (const y of el.querySelectorAll('.n-you[style]')) y.style.visibility = '';
  }
  // empty cards fill as they scroll near
  let f = filling.get(el);
  if (!f) {
    f = { save, io: null };
    f.io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const card = e.target;
          if (!e.isIntersecting || !card.hasAttribute('data-empty') || !card.isConnected) continue;
          const p = Number(card.parentElement.dataset.pond);
          card.innerHTML = pondInner(p, f.save, nextLevel(f.save));
          card.removeAttribute('data-empty');
        }
      },
      { root: el, rootMargin: '900px 0px' },
    );
    filling.set(el, f);
  }
  f.save = save;
  f.io.disconnect();
  for (const card of el.querySelectorAll(':scope > .pond-sec > .pond-path[data-empty]')) f.io.observe(card);
  secs = el.querySelectorAll(':scope > .pond-sec[data-pond]');
  return secs[focus]?.querySelector('.node.current, [data-chest].ready') || el.querySelector('.soon');
}

/**
 * Builds the map into `el` ahead of time, in an idle moment (the map is hidden meanwhile, so this
 * costs no layout), so the first visit to the map opens at once. Does nothing once built.
 */
export function prebuildMap(el, save) {
  if (el.lastElementChild?.classList.contains('soon')) return;
  const mine = builds;
  idle(() => {
    if (builds === mine) buildMap(el, save);
    warmHeads(el);
  });
}

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2500 }) : setTimeout(fn, 50));

/**
 * Lays out a copy of each pond's header off screen, one per idle moment. Their emoji icons are
 * costly the first time (the emoji font loads and each one is shaped); this way that happens
 * ahead, not as the map opens.
 */
function warmHeads(el) {
  const heads = [...el.querySelectorAll('.pond-head')];
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:0;top:0;width:360px;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
  document.body.appendChild(box);
  let i = 0;
  const step = () => {
    if (i >= heads.length) return box.remove();
    const copy = heads[i++].cloneNode(true);
    box.appendChild(copy);
    copy.getBoundingClientRect();
    idle(step);
  };
  idle(step);
}

const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 5 6 5 11a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3-1-3 0-6 1-9.5z" fill="currentColor"/></svg>';
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/></svg>';
