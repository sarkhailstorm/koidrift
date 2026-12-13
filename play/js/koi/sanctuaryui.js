// The Koi Sanctuary screen: the pond, koi cards, breeding, eggs, the collection book and decorations.
// main.js passes in the app's services with initSanctuaryUI() and switches screens with
// enterSanctuary() / leaveSanctuary().

import * as K from './sanctuary.js';
import { PondScene } from './pond.js';
import { drawKoiPortrait, drawEggs } from './koiart.js';
import { DECOR, DECOR_ORDER, MAX_DECOR, drawDecorIcon } from './decor.js';
import { PATTERNS, BODY_COLORS, varietyName, rarity, RARITY_NAMES, traits, stageOf, BOOK_SIZE, randomGenome, ADULT_CM } from './genetics.js';

// Desktop players click; phone players tap.
const TAP = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Click' : 'Tap';

let X; // app services from main.js
let scene;
let active = false;
let feeding = false;
let decorating = false;
let tick = 0;
let saveTimer = 0;
const HOUR = 3600e3;
const REFILLS_PER_DAY = 3;

const $ = (s) => document.querySelector(s);
const sanct = () => X.save.sanctuary;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function fmtWait(ms) {
  const m = Math.max(1, Math.ceil(ms / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60 ? `${m % 60}m` : ''}`.trim();
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}
function fmtAge(ms) {
  const h = ms / HOUR;
  if (h < 1) return 'Just hatched';
  if (h < 24) return `${Math.floor(h)} hour${h >= 2 ? 's' : ''}`;
  const d = Math.floor(h / 24);
  return `${d} day${d > 1 ? 's' : ''}`;
}
function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}
function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => X.persist(), 800);
}

// ---------- canvases ----------

const DPR = () => Math.min(2, window.devicePixelRatio || 1);

/** A canvas of CSS size w x h, drawn by draw(ctx, now) once, or every frame while `live` and attached. */
export function koiCanvas(w, h, draw, live = false, cls = '') {
  const c = document.createElement('canvas');
  const dpr = DPR();
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  c.style.width = w + 'px';
  c.style.height = h + 'px';
  if (cls) c.className = cls;
  const ctx = c.getContext('2d');
  const frame = (now) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    draw(ctx, now);
  };
  if (!live) frame(0);
  else {
    let drawn = 0;
    const loop = (now) => {
      if (!c.isConnected && now > 2000 + (c._t0 ??= now)) return;
      // a pop-up on its way out keeps its last picture (the frames go to what opens next); at most
      // 60 pictures a second
      if (now - drawn >= 10 && c.isConnected && !c.closest('.modal-backdrop:not(.open)')) {
        drawn = now;
        frame(now);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  return c;
}

function water(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#5cc3c4');
  g.addColorStop(1, '#2a8592');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Swimming portrait of one koi. */
export function portrait(g, w = 280, h = 130, live = true) {
  return koiCanvas(w, h, (ctx, now) => {
    water(ctx, w, h);
    drawKoiPortrait(ctx, g, w, h, { phase: now / 160, angle: -0.1 + Math.sin(now / 1300) * 0.06, amp: 0.045, time: now });
  }, live, 'koi-portrait');
}

/** Small still picture of a koi (lists, the book). */
function thumb(g, w = 64, h = 40, silhouette = false) {
  return koiCanvas(w, h, (ctx) => {
    drawKoiPortrait(ctx, g, w, h, { phase: 1.2, angle: -0.08, time: 0, shadow: !silhouette });
    if (silhouette) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = 'rgba(120,140,140,0.9)';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over';
    }
  }, false, 'koi-thumb');
}

function rarityChip(g) {
  const r = rarity(g);
  return `<span class="rarity r${r}">${RARITY_NAMES[r]}</span>`;
}

// ---------- setup ----------

export function initSanctuaryUI(services) {
  X = services;
  // the pond is drawn on the game's canvas, under the Sanctuary; its own element takes the taps
  const canvas = $('#pond-canvas');
  scene = new PondScene($('#stage'), {
    koi: () => sanct().koi,
    eggs: () => sanct().eggs,
    decor: () => sanct().decor,
    lengthOf: (k) => K.koiLength(k, Date.now()),
    onEat: (id) => {
      const k = K.findKoi(sanct(), id);
      if (!k) return;
      const was = stageOf(K.koiLength(k, Date.now()));
      K.feed(k, 1);
      const now = stageOf(K.koiLength(k, Date.now()));
      X.sound.play('hold');
      X.haptic('tick');
      if (now !== was) X.ui.toast(`${k.name} grew into ${/^[AEIOU]/.test(now) ? 'an' : 'a'} ${now}!`);
      persistSoon();
    },
  });

  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || X.ui.anyModalOpen()) return;
    X.sound.unlock();
    const hit = scene.hit(e.clientX, e.clientY);
    down = { x: e.clientX, y: e.clientY, hit, t: performance.now() };
    if (hit.type === 'decor') {
      canvas.setPointerCapture(e.pointerId);
      scene.beginDrag(hit.index, e.clientX, e.clientY);
      X.haptic('tick');
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (scene.drag) scene.moveDrag(e.clientX, e.clientY);
  });
  const up = (e) => {
    if (!down) return;
    const d = down;
    down = null;
    if (scene.drag) {
      scene.endDrag();
      X.haptic('light');
      X.persist();
      return;
    }
    if (e.type === 'pointercancel' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14) return;
    onTap(d.hit, e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  $('#sanct-back').onclick = () => {
    X.sound.play('click');
    if (decorating) return stopDecorating();
    X.onBack();
  };
  for (const b of document.querySelectorAll('[data-sa]')) b.onclick = () => dockAction(b.dataset.sa);
  $('#decor-done').onclick = () => stopDecorating();
  $('#decor-more').onclick = () => openDecorShop();
  window.addEventListener('resize', () => active && requestAnimationFrame(updateInsets));
}

function updateInsets() {
  const top = $('.sanct-top').getBoundingClientRect().bottom + 30;
  const dock = decorating ? $('#sanct-decorbar') : $('.sanct-dock');
  const bottom = window.innerHeight - dock.getBoundingClientRect().top + 6;
  scene.setInsets(top, bottom);
}

// ---------- entering and leaving ----------

/** For local QA (window.__koi in dev builds). */
export const sanctuaryScene = () => scene;

/**
 * The Sanctuary laid out and its pond drawn once, unseen, while the title is up (see ui.prewarm
 * and PondScene.paintOnce), so its first opening is as quick as the next. Returns what puts it away.
 */
export function prewarmSanctuary() {
  const undo = X.ui.prewarm('#sanctuary');
  requestAnimationFrame(() => {
    if (active) return;
    updateInsets();
    scene.paintOnce();
  });
  return undo;
}

export function sanctuaryOpen() {
  return sanct().open;
}

/** Things worth a dot on the home screen: an egg ready, or a koi you haven't met. */
export function sanctuaryNews() {
  const s = sanct();
  if (!s.open) return false;
  const now = Date.now();
  return s.eggs.some((e) => e.hatch <= now) || s.koi.some((k) => !k.seen) || (now - (s.lastSeen || 0) > 8 * HOUR && s.koi.length > 0);
}

export function enterSanctuary() {
  const s = sanct();
  active = true;
  feeding = false;
  decorating = false;
  X.ui.show('#sanctuary');
  $('#sanctuary').classList.remove('decorating');
  const now = Date.now();
  const since = s.lastSeen || now;
  K.hatchDue(s, now);
  const away = K.awaySummary(s, now);
  s.lastSeen = now;
  X.persist();
  requestAnimationFrame(() => {
    updateInsets();
    scene.start();
  });
  refresh();
  clearInterval(tick);
  tick = setInterval(onTick, 1000);
  X.track('sanctuary_open', { koi: s.koi.length, found: K.bookFound(s) });
  const today = dayKey();
  const showSummary = s.summaryDay !== today && now - since > 2 * HOUR && (away.grew.length || away.hatched.length);
  const queue = [];
  if (showSummary) {
    s.summaryDay = today;
    queue.push(() => summarySheet(away));
  }
  // Several new koi at once (the first visit) meet you together; one new koi gets its own reveal.
  const unseen = s.koi.filter((k) => !k.seen);
  if (unseen.length > 1) queue.push(() => meetSheet(unseen));
  else if (unseen.length) queue.push(() => revealKoi(unseen[0]));
  runQueue(queue, 450);
}

export function leaveSanctuary() {
  if (!active) return;
  active = false;
  clearInterval(tick);
  scene.stop();
  sanct().lastSeen = Date.now();
  X.persist();
  X.ui.hide('#sanctuary');
}

function runQueue(queue, delay = 0) {
  const next = queue.shift();
  if (!next) return;
  setTimeout(() => {
    if (!active) return;
    const m = next();
    if (m?.onClosed) m.onClosed(() => runQueue(queue, 250));
    else runQueue(queue, 250);
  }, delay);
}

/** Wraps ui.modal so a queue can wait for it to close. */
function sheet(opts) {
  let after = null;
  const m = X.ui.modal({
    ...opts,
    className: (opts.center ? '' : 'sheet ') + (opts.className || ''),
    onClose: (r) => {
      opts.onClose?.(r);
      after?.();
    },
  });
  m.onClosed = (fn) => (after = fn);
  return m;
}

function onTick() {
  if (!active) return;
  const s = sanct();
  const born = K.hatchDue(s, Date.now());
  if (born.length) {
    scene.sync();
    X.persist();
    if (!X.ui.anyModalOpen()) runQueue(born.map((k) => () => revealKoi(k)));
  }
  refresh();
}

function refresh() {
  const s = sanct();
  const now = Date.now();
  $('#sanct-sub').textContent = `${s.koi.length} koi · ${K.bookFound(s)}/${BOOK_SIZE} in your book`;
  const left = K.LEVELS_PER_EGG - s.meter;
  $('#sanct-meter b').textContent = left === 1 ? 'A new koi after your next level' : `A new koi every ${K.LEVELS_PER_EGG} levels · ${left} to go`;
  $('#sanct-meter i').style.width = `${(s.meter / K.LEVELS_PER_EGG) * 100}%`;
  const food = K.foodState(s, now);
  const badge = $('#food-n');
  badge.textContent = food.n > 0 ? String(food.n) : fmtWait(food.nextIn);
  badge.classList.toggle('empty', food.n === 0);
  $('[data-sa="feed"]').classList.toggle('on', feeding);
  const ready = s.koi.filter((k) => K.breedWait(k, now) === 0).length;
  $('[data-sa="breed"] .badge').hidden = ready < 2 || s.eggs.length >= K.MAX_EGGS;
}

// ---------- taps ----------

function onTap(hit, x, y) {
  if (hit.type === 'koi') {
    X.sound.play('tap');
    X.haptic('light');
    const k = K.findKoi(sanct(), hit.id);
    if (k) koiCard(k);
  } else if (hit.type === 'egg') {
    X.haptic('light');
    const e = sanct().eggs.find((x) => x.id === hit.id);
    if (e) eggCard(e);
  } else if (hit.type === 'water') {
    if (feeding) return scatterFood(x, y);
    scene.splash(x, y, 0.7);
    scene.attract(x, y);
    X.sound.play('splash');
    X.haptic('tick');
  }
}

function dockAction(a) {
  X.sound.play('click');
  if (a === 'feed') return feedButton();
  feeding = false;
  if (a === 'breed') return breedStart();
  if (a === 'book') return openBook();
  if (a === 'decor') return openDecorShop();
}

// ---------- food ----------

function feedButton() {
  const s = sanct();
  const food = K.foodState(s, Date.now());
  if (feeding) {
    feeding = false;
    refresh();
    return;
  }
  if (food.n <= 0) return outOfFood(food.nextIn);
  feeding = true;
  refresh();
  X.ui.toast(`${TAP} the water to scatter food`);
}

function scatterFood(x, y) {
  const s = sanct();
  if (!K.useFood(s, Date.now())) return outOfFood(K.foodState(s, Date.now()).nextIn);
  feeding = false;
  scene.dropFood(x, y, 6);
  X.sound.play('splash');
  X.hapticSeq(['light', 'tick', 'tick']);
  X.persist();
  refresh();
  X.track('sanctuary_feed', {});
}

function outOfFood(nextIn) {
  const s = sanct();
  const today = dayKey();
  if (s.refills?.day !== today) s.refills = { day: today, n: 0 };
  const canAd = X.platform.rewardedAvailable() && s.refills.n < REFILLS_PER_DAY;
  sheet({
    title: 'Out of food',
    html: `<p>Food comes back on its own: one handful every 3 hours. The next one is ready in <b>${fmtWait(nextIn)}</b>.</p><p>Every pellet a koi eats helps it grow a little faster.</p>`,
    buttons: [
      ...(canAd ? [{
        label: 'Watch a video: refill all 3',
        cls: 'reward',
        icon: 'ad',
        onClick: async (close, btn) => {
          btn.disabled = true;
          X.track('ad_requested', { format: 'rewarded', placement: 'refill_food' });
          const ok = await X.platform.showRewarded('refill_food');
          if (!ok) return (btn.disabled = false);
          s.refills.n++;
          K.refillFood(s);
          X.persist();
          X.track('ad_shown', { format: 'rewarded', placement: 'refill_food' });
          close();
          X.sound.play('coin');
          refresh();
          X.ui.toast('Food refilled');
        },
      }] : []),
      { label: 'OK', cls: 'primary' },
    ],
  });
}

// ---------- koi card ----------

function koiCard(k) {
  const s = sanct();
  const now = Date.now();
  const len = K.koiLength(k, now);
  const wait = K.breedWait(k, now);
  const adult = len >= ADULT_CM;
  const t = traits(k.g);
  const parents = k.parents?.map((id) => K.findKoi(s, id)?.name).filter(Boolean);
  const html = `<div class="kc-portrait"></div>
    <div class="kc-name"><b>${esc(k.name)}</b><button class="kc-rename" aria-label="Rename ${esc(k.name)}">${X.ui.ICONS.brush}</button></div>
    <div class="kc-variety">${varietyName(k.g)} ${rarityChip(k.g)}</div>
    <div class="kc-stats">
      <div><small>Length</small><b>${len.toFixed(1)} cm</b></div>
      <div><small>Stage</small><b>${stageOf(len)}</b></div>
      <div><small>Age</small><b>${fmtAge(now - k.born)}</b></div>
    </div>
    ${t.length ? `<div class="kc-traits">${t.map((x) => `<span>${x}</span>`).join('')}</div>` : ''}
    <p class="kc-from">${esc(k.from || 'Lives in your sanctuary')}${parents?.length === 2 ? ` · child of ${esc(parents[0])} and ${esc(parents[1])}` : ''}</p>`;
  const breedLabel = !adult ? `Can breed in ${fmtWait(wait)}` : wait > 0 ? `Resting · ready in ${fmtWait(wait)}` : s.eggs.length >= K.MAX_EGGS ? 'The nest is full' : 'Breed';
  const m = sheet({
    className: 'koi-card',
    html,
    buttons: [
      { label: breedLabel, cls: 'primary', icon: 'heart', disabled: wait > 0 || s.eggs.length >= K.MAX_EGGS, onClick: (close) => { close(); pickPartner(k); } },
      { label: 'Close', cls: 'ghost' },
    ],
  });
  m.el.querySelector('.kc-portrait').append(portrait(k.g, 290, 130));
  m.el.querySelector('.kc-rename').onclick = () => {
    m.close();
    rename(k, () => koiCard(k));
  };
  return m;
}

function rename(k, after) {
  const m = sheet({
    title: 'Name your koi',
    html: `<input class="name-input" maxlength="14" value="${esc(k.name)}" aria-label="Koi name" autocomplete="off" />`,
    buttons: [
      {
        label: 'Save',
        cls: 'primary',
        onClick: (close) => {
          const v = m.el.querySelector('input').value.trim().replace(/\s+/g, ' ').slice(0, 14);
          if (v) k.name = v;
          X.persist();
          close();
          after?.();
        },
      },
      { label: 'Cancel', cls: 'ghost', onClick: (close) => { close(); after?.(); } },
    ],
  });
  const input = m.el.querySelector('input');
  setTimeout(() => {
    input.focus();
    input.select();
  }, 200);
  input.addEventListener('keydown', (e) => e.key === 'Enter' && m.el.querySelector('.modal-actions .btn').click());
}

// ---------- breeding ----------

function readyKoi(exceptId) {
  const now = Date.now();
  return sanct().koi.filter((k) => k.id !== exceptId && K.breedWait(k, now) === 0);
}

function breedStart() {
  const s = sanct();
  const now = Date.now();
  if (s.eggs.length >= K.MAX_EGGS) {
    return sheet({ title: 'The nest is full', html: `<p>You have ${K.MAX_EGGS} eggs waiting to hatch. Breed again once one hatches.</p>`, buttons: [{ label: 'OK', cls: 'primary' }] });
  }
  const ready = readyKoi(-1);
  if (ready.length < 2) {
    const soon = s.koi.map((k) => ({ k, w: K.breedWait(k, now) })).filter((x) => x.w > 0).sort((a, b) => a.w - b.w).slice(0, 3);
    return sheet({
      title: 'Breeding',
      html: `<p>Two grown koi (${ADULT_CM} cm or more) can have an egg together. Babies mix their parents' colors and patterns, with a small chance of a rare pattern.</p>
        ${soon.length ? `<div class="list-rows">${soon.map(({ k, w }) => `<div class="lr"><span class="lr-name">${esc(k.name)}</span><span class="lr-sub">${K.koiLength(k, now) < ADULT_CM ? 'Grown' : 'Rested'} in ${fmtWait(w)}</span></div>`).join('')}</div>` : ''}`,
      buttons: [{ label: 'OK', cls: 'primary' }],
    });
  }
  choose('Choose a parent', ready, (k) => pickPartner(k));
}

function choose(title, list, onPick, intro = '') {
  const m = sheet({ title, className: 'chooser', html: `${intro}<div class="pick-grid"></div>` });
  const grid = m.el.querySelector('.pick-grid');
  for (const k of list) {
    const b = document.createElement('button');
    b.className = 'pick';
    b.append(thumb(k.g, 96, 52));
    b.insertAdjacentHTML('beforeend', `<b>${esc(k.name)}</b><small>${varietyName(k.g)}</small>`);
    b.onclick = () => {
      X.sound.play('click');
      m.close();
      onPick(k);
    };
    grid.append(b);
  }
  return m;
}

function pickPartner(a) {
  const ready = readyKoi(a.id);
  if (!ready.length) {
    return sheet({ title: 'No partner ready', html: `<p>No other grown koi is ready right now. Koi rest for 12 hours after breeding, and babies grow up in about 2 days.</p>`, buttons: [{ label: 'OK', cls: 'primary' }] });
  }
  choose(`A partner for ${esc(a.name)}`, ready, (b) => breedPreview(a, b));
}

function breedPreview(a, b) {
  const s = sanct();
  const { babies, rare } = K.previewBabies(a, b, 3);
  const m = sheet({
    title: 'Breed these two?',
    className: 'breed-preview',
    html: `<div class="bp-parents"><div class="bp-p"></div><span class="bp-heart">${X.ui.ICONS.heart}</span><div class="bp-p"></div></div>
      <p class="bp-names"><b>${esc(a.name)}</b> and <b>${esc(b.name)}</b></p>
      <div class="bp-babies-title">Babies might look like</div>
      <div class="bp-babies"></div>
      <p class="bp-note">Rare pattern chance: <b>${Math.round(rare * 100)}%</b> · hatches in ${K.HATCH_MS / HOUR} hours</p>`,
    buttons: [
      {
        label: 'Breed',
        cls: 'primary shine',
        icon: 'heart',
        onClick: (close) => {
          const egg = K.layEgg(s, a, b, Date.now());
          if (!egg) return close();
          X.persist();
          close();
          const pa = scene.actors.get(a.id);
          const pb = scene.actors.get(b.id);
          if (pa && pb) scene.hearts((pa.x + pb.x) / 2, (pa.y + pb.y) / 2);
          X.sound.play('reveal');
          X.hapticSeq(['light', 'medium', 'success'], 120);
          X.ui.toast(`An egg! It hatches in ${K.HATCH_MS / HOUR} hours`);
          X.track('sanctuary_breed', { rare_parents: [a, b].filter((k) => PATTERNS[k.g.pattern].rare).length });
          refresh();
        },
      },
      { label: 'Not now', cls: 'ghost' },
    ],
  });
  const ps = m.el.querySelectorAll('.bp-p');
  ps[0].append(thumb(a.g, 110, 60));
  ps[1].append(thumb(b.g, 110, 60));
  const row = m.el.querySelector('.bp-babies');
  for (const g of babies) row.append(thumb(g, 84, 46));
}

// ---------- eggs and reveals ----------

function eggCard(e) {
  const s = sanct();
  const left = e.hatch - Date.now();
  const names = e.parents.map((id) => K.findKoi(s, id)?.name).filter(Boolean);
  const canAd = X.platform.rewardedAvailable();
  const m = sheet({
    title: 'Koi eggs',
    html: `<div class="egg-art"></div><p>${names.length === 2 ? `From ${esc(names[0])} and ${esc(names[1])}. ` : ''}Hatches in <b class="egg-left">${fmtWait(left)}</b>.</p>`,
    buttons: [
      ...(canAd ? [{
        label: 'Watch a video: hatch now',
        cls: 'reward',
        icon: 'ad',
        onClick: async (close, btn) => {
          btn.disabled = true;
          X.track('ad_requested', { format: 'rewarded', placement: 'hatch_now' });
          const ok = await X.platform.showRewarded('hatch_now');
          if (!ok) return (btn.disabled = false);
          X.track('ad_shown', { format: 'rewarded', placement: 'hatch_now' });
          close();
          const born = K.hatchNow(s, e.id, Date.now());
          X.persist();
          scene.sync();
          runQueue(born.map((k) => () => revealKoi(k)), 300);
        },
      }] : []),
      { label: 'OK', cls: 'primary' },
    ],
  });
  m.el.querySelector('.egg-art').append(koiCanvas(200, 110, (ctx, now) => {
    water(ctx, 200, 110);
    drawEggs(ctx, 100, 55, 16, e.g, Math.min(1, (Date.now() - e.laid) / (e.hatch - e.laid)), now);
  }, true));
  return m;
}

function revealKoi(k) {
  k.seen = true;
  X.persist();
  const r = rarity(k.g);
  const big = r >= 2;
  X.sound.play(big ? 'win' : 'reveal');
  X.hapticSeq(big ? ['medium', 'heavy', 'success'] : ['light', 'success'], 120);
  if (big) X.ui.confetti(60);
  const title = k.origin === 'bred' ? 'An egg hatched!' : k.origin === 'starter' ? 'Meet your koi' : 'A new koi arrived!';
  const m = sheet({
    title,
    center: true,
    className: 'reveal' + (big ? ' big' : ''),
    html: `<div class="kc-portrait"></div>
      ${k.wasNew ? '<div class="ribbon">New in your book!</div>' : ''}
      <div class="kc-name"><b>${esc(k.name)}</b></div>
      <div class="kc-variety">${varietyName(k.g)} ${rarityChip(k.g)}</div>
      ${traits(k.g).length ? `<div class="kc-traits">${traits(k.g).map((x) => `<span>${x}</span>`).join('')}</div>` : ''}`,
    buttons: [
      { label: 'Lovely', cls: 'primary' },
      { label: 'Give it a name', cls: 'ghost', onClick: (close) => { close(); rename(k); } },
    ],
  });
  m.el.querySelector('.kc-portrait').append(portrait(k.g, 290, 130));
  return m;
}

function meetSheet(list) {
  for (const k of list) k.seen = true;
  X.persist();
  X.sound.play('reveal');
  X.hapticSeq(['light', 'success'], 120);
  const m = sheet({
    title: 'Meet your koi',
    center: true,
    className: 'meet',
    html: `<p>They live here now, and they grow even while you're away. ${TAP} any koi in the pond to see it up close.</p><div class="pick-grid"></div>`,
    buttons: [{ label: 'Lovely', cls: 'primary' }],
  });
  const grid = m.el.querySelector('.pick-grid');
  list.forEach((k, i) => {
    const d = document.createElement('div');
    d.className = 'pick';
    d.style.animation = `rise .45s ${0.1 + i * 0.08}s var(--ease-out) both`;
    d.append(thumb(k.g, 96, 52));
    d.insertAdjacentHTML('beforeend', `<b>${esc(k.name)}</b><small>${varietyName(k.g)}</small>`);
    grid.append(d);
  });
  return m;
}

function summarySheet(away) {
  const rows = [];
  for (const k of away.hatched.slice(0, 3)) rows.push(`<div class="lr"><span class="lr-ico">🥚</span><span class="lr-name">${esc(k.name)} hatched</span><span class="lr-sub">${varietyName(k.g)}</span></div>`);
  for (const x of away.grew.slice(0, 4)) {
    rows.push(`<div class="lr"><span class="lr-ico">📏</span><span class="lr-name">${esc(x.k.name)}</span><span class="lr-sub">+${x.cm.toFixed(1)} cm${x.stageUp ? ` · now ${x.stageUp === 'Adult' || x.stageUp === 'Elder' ? 'an' : 'a'} ${x.stageUp}` : ''}</span></div>`);
  }
  const more = away.grew.length - 4;
  X.sound.play('reveal');
  X.haptic('light');
  return sheet({
    title: 'While you were away',
    center: true,
    className: 'summary',
    html: `<p>${Math.round(away.hours) >= 20 ? 'Overnight' : `In the last ${Math.max(2, Math.round(away.hours))} hours`}, your koi kept growing.</p><div class="list-rows">${rows.join('')}</div>${more > 0 ? `<p class="more">…and ${more} more grew too.</p>` : ''}`,
    buttons: [{ label: 'Say hello', cls: 'primary' }],
  });
}

// ---------- collection book ----------

function openBook() {
  const s = sanct();
  const found = K.bookFound(s);
  const shiny = Object.values(s.book).filter((v) => v & 2).length;
  const m = sheet({
    title: 'Collection book',
    className: 'book',
    html: `<p class="book-count"><b>${found}</b> of ${BOOK_SIZE} found${shiny ? ` · ✨ ${shiny} metallic` : ''}</p>
      <div class="book-bar"><i style="width:${(found / BOOK_SIZE) * 100}%"></i></div>
      <div class="book-rows"></div>
      <p class="book-hint">Every pattern comes in ${BODY_COLORS.length} body colors. Rare patterns turn up when you breed koi, especially rare ones.</p>`,
    buttons: [{ label: 'Close', cls: 'primary' }],
  });
  const rows = m.el.querySelector('.book-rows');
  // drawn in small batches so the sheet opens instantly
  let p = 0;
  const step = () => {
    if (!m.el.isConnected || p >= PATTERNS.length) return;
    const pat = PATTERNS[p];
    const row = document.createElement('div');
    row.className = 'book-row' + (pat.rare ? ' rare' : '');
    row.innerHTML = `<div class="br-head"><b>${pat.name}</b>${pat.rare ? '<span class="rarity r2">Rare</span>' : ''}<small>${pat.desc}</small></div><div class="br-cells"></div>`;
    const cells = row.querySelector('.br-cells');
    for (let b = 0; b < BODY_COLORS.length; b++) {
      const v = s.book[`${p}:${b}`] || 0;
      const g = randomGenome(9000 + p * 16 + b, { pattern: p, body: b, metallic: v & 2 ? 1 : 0, butterfly: 0 });
      const cell = document.createElement('button');
      cell.className = 'bc' + (v ? ' got' : '') + (v & 2 ? ' shiny' : '');
      cell.setAttribute('aria-label', v ? varietyName(g) : 'Not found yet');
      cell.append(thumb(g, 40, 26, !v));
      const pIdx = p;
      cell.onclick = () => {
        X.haptic('tick');
        X.ui.toast(v ? `${varietyName(g)}${v & 2 ? ' · metallic found' : ''}` : PATTERNS[pIdx].rare ? 'Not found yet: breed rare koi for a chance' : 'Not found yet');
      };
      cells.append(cell);
    }
    rows.append(row);
    p++;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  X.track('book_open', { found });
}

// ---------- decorations ----------

function openDecorShop() {
  const s = sanct();
  const m = sheet({
    title: 'Decorate',
    className: 'decor-shop',
    html: `<p>Make the pond your own. Buy with coins, then drag anything to move it.</p><div class="decor-list"></div>`,
    buttons: s.decor.length ? [{ label: 'Move decorations', cls: 'ghost', icon: 'brush', onClick: (close) => { close(); startDecorating(); } }] : [],
  });
  const list = m.el.querySelector('.decor-list');
  for (const type of DECOR_ORDER) {
    const d = DECOR[type];
    const owned = s.decor.filter((x) => x.type === type).length;
    const row = document.createElement('div');
    row.className = 'decor-item';
    row.append(koiCanvas(70, 54, (ctx) => drawDecorIcon(ctx, type, 70, 54), false, 'decor-ico'));
    row.insertAdjacentHTML('beforeend', `<div class="di-text"><b>${d.name}${owned ? ` <small>×${owned}</small>` : ''}</b><small>${d.desc}</small></div>
      <button class="btn small gold" ${X.save.coins < d.price || s.decor.length >= MAX_DECOR ? 'disabled' : ''}><span class="coin" style="width:18px;height:18px"></span>${d.price.toLocaleString()}</button>`);
    row.querySelector('button').onclick = () => {
      if (s.decor.length >= MAX_DECOR) return X.ui.toast('The pond is full of decorations');
      if (!X.spendCoins(d.price)) return X.ui.toast('Not enough coins');
      const item = placeNew(type);
      s.decor.push(item);
      X.persist();
      X.ui.setCoins(X.save.coins, true);
      X.sound.play('booster');
      X.hapticSeq(['medium', 'success'], 90);
      X.track('decor_buy', { type, price: d.price });
      m.close();
      startDecorating(s.decor.length - 1);
    };
    list.append(row);
  }
}

/** A sensible first spot: floating things on the water, standing things around the bank. */
function placeNew(type) {
  const d = DECOR[type];
  const seed = Math.floor(Math.random() * 1000);
  let u;
  let v;
  if (d.layer === 'surface' || d.layer === 'floor') {
    const t = Math.random() * Math.PI * 2;
    const r = 0.25 + Math.random() * 0.45;
    u = Math.cos(t) * r;
    v = Math.sin(t) * r;
  } else if (type === 'bridge') {
    u = 0;
    v = 0.1;
  } else {
    // the left or right bank, where tall things don't cover the koi or the buttons
    const t = (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.9;
    u = Math.cos(t) * 1.02;
    v = Math.sin(t) * 1.02 + 0.08;
  }
  return { id: sanct().nextId++, type, u, v, seed };
}

function startDecorating(select = -1) {
  decorating = true;
  feeding = false;
  scene.decorMode = true;
  scene.selected = select;
  $('#sanctuary').classList.add('decorating');
  requestAnimationFrame(updateInsets);
}

function stopDecorating() {
  decorating = false;
  scene.decorMode = false;
  scene.selected = -1;
  $('#sanctuary').classList.remove('decorating');
  X.persist();
  requestAnimationFrame(updateInsets);
}

// ---------- new koi from outside the sanctuary ----------

/**
 * Adds a koi earned elsewhere (a level, the Daily Pond, a chest). opts.seen marks it as already
 * shown (the win screen showed it). Returns the koi.
 */
export function giveKoi(g, origin, from, opts = {}) {
  const k = K.addKoi(sanct(), g, origin, Date.now(), { seen: !!opts.seen });
  k.from = from;
  X.persist();
  return k;
}
