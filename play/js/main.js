import { generateLevel, generateDaily, storeLevel, storeDaily, hasLevel, hasDaily, coinsForLevel, levelTier, INTRO, TWISTS, timeLimit, starsFor, penaltyFor } from './core/levels.js';
import { Game, TURTLE, DC } from './core/game.js';
import { Renderer, FRAME_MIN_MS } from './render/renderer.js';
import { drawKoi, drawStone, drawIce, drawSpin, drawTurtle, drawLotus, drawCrown, setKoiSkin, warmKoi, pictureCache, withPictures, dropPictures, PAGE_2D } from './render/art.js';
import { sound } from './audio.js';
import { findHint } from './core/solver.js';
import { save, persist, addCoins, spendCoins, grant, grantKoi, resetSave, BOOSTER_COST, CONTINUE_COST, MAX_HOLD, HINT_COST, HINT_PACK, DAILY_REWARDS, AD_COINS, dailyState, claimDaily, adCoinsLeft, useAdCoins, recordStars, totalStars, useStorage } from './save.js';
import { THEMES, SKINS, applyThemeToDocument } from './themes.js';
import { PONDS, PER_POND, MAX_LEVEL, pondOf, pondRange, pondReward } from './chapters.js';
import { buildMap, prebuildMap } from './map.js';
import { platform, initPlatform, onGrant, onAd, onForcedMute, track } from './platform.js';
import { CONFIG } from './config.js';
import * as ui from './ui.js';
import * as K from './koi/sanctuary.js';
import { randomGenome, varietyName, rarity, RARITY_NAMES } from './koi/genetics.js';
import { initSanctuaryUI, enterSanctuary, leaveSanctuary, sanctuaryNews, giveKoi, portrait, sanctuaryScene, prewarmSanctuary } from './koi/sanctuaryui.js';
import * as D from './daily.js';
import { initDailyUI, openDailyPond, dailyWinModal, dailyCardState, today } from './dailyui.js';

const SANCT_UNLOCK = 5; // the Koi Sanctuary opens when level 5 is cleared
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Koi that come with a purchase (see CONFIG.products), delivered to the sanctuary once it is open.
const SPECIAL_KOI = {
  kin: { name: 'Kin', from: 'A thank-you for going ad-free', g: { body: 2, patch: 4, pattern: 1, amount: 0.5, seed: 777, tint: 0.03, metallic: 1, butterfly: 1 } },
};
const STARTER_HOURS = 72; // the Starter Pack stays in the shop this long after it is first offered

const BOOSTER_NAMES = { undo: 'Undo', scoop: 'Scoop', slot: '+1 Spot' };
const BOOSTER_HELP = {
  undo: 'Take back your last move.',
  scoop: 'Lift any koi out of the pond, even a blocked or frozen one.',
  slot: 'Add one more waiting spot for this level.',
};

// Desktop players click with a mouse; phone players tap. Hints use the right word.
const MOUSE = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;
const TAP = MOUSE ? 'Click' : 'Tap';
const CONTINUE_MS = 20000; // "+20 seconds" after time runs out
const START_GRACE_MS = 1000; // the clock waits while the pond fills in
// Speed combos. A move that comes within FAST_MS of the last one keeps a combo going; a slower
// move, a pause or a tap on a blocked koi ends it. Nothing pops up for a single quick move: words
// appear only when a combo reaches a tier, each tier louder than the last, and the bigger tiers
// add time to the clock. Past the last tier, every 5 more moves in a row is another "Legendary!".
const FAST_MS = 1400;
const COMBO_SHOW = 3; // the combo counter appears from this many moves in a row
const COMBO_TIERS = [
  { at: 3, word: 'Quick!', bonus: 0 },
  { at: 5, word: 'Speedy!', bonus: 1 },
  { at: 8, word: 'Lightning!', bonus: 2 },
  { at: 12, word: 'Unstoppable!', bonus: 2 },
  { at: 16, word: 'Koi Frenzy!', bonus: 3 },
  { at: 20, word: 'Legendary!', bonus: 3 },
];
const COMBO_BUMP = [{ transform: 'none' }, { transform: 'scale(1.18)', offset: 0.45 }, { transform: 'none' }];
const COMBO_BURST = [{ transform: 'none' }, { transform: 'scale(1.55) rotate(-8deg)', offset: 0.3 }, { transform: 'scale(.95)', offset: 0.6 }, { transform: 'none' }];
const COMBO_FADE = [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-6px) scale(.85)', opacity: 0 }];
const COMBO_DROP = [{ transform: 'none' }, { transform: 'translateX(-4px) rotate(-6deg)', offset: 0.2 }, { transform: 'translateX(4px) rotate(6deg)', offset: 0.45 }, { transform: 'translateY(6px) scale(.8)', opacity: 0 }];

const canvas = document.getElementById('stage');
const renderer = new Renderer(canvas);

const S = {
  // level clock (0 limit = untimed level)
  limit: 0,
  timeLeft: 0,
  grace: 0,
  timeAdded: false,
  shownSec: -1,
  adShowing: false,
  // quick-move combo
  combo: 0,
  comboLeft: 0,
  bestCombo: 0,
  screen: 'loading',
  n: 1,
  level: null,
  game: null,
  busy: false,
  scoop: false,
  adContinues: 0,
  boostersUsed: 0,
  startedAt: 0,
  sessionWins: 0,
  winsSinceAd: 0,
  lastInterstitial: 0,
  tutorial: null,
  dailyShown: false,
  daily: null, // the Daily Pond being played: { day, wd, tries, log, penalties }
  sanctAnnounce: false,
};

// ---------- boot ----------

async function boot() {
  // The sound output starts while the title still covers the screen: the first time an app opens
  // it, a phone can take up to half a second, and nothing else may run meanwhile.
  setTimeout(() => sound.prepare(), 0);
  renderer.booting = true;
  ui.injectIcons();
  // the level's bar and banner are painted unseen with the next level's own words and pond emoji:
  // the first painting of a colour emoji, and of the tier label, sets up new drawing on the
  // graphics chip (20 ms), which otherwise fell on the first level's opening
  {
    const n = Math.max(1, Math.min(save.level, MAX_LEVEL));
    const pond = PONDS[pondOf(n)];
    const tier = levelTier(n);
    ui.$('#hud-level').textContent = ui.$('#lb-level').textContent = `Level ${n}`;
    ui.$('#lb-pond').textContent = pond ? `${pond.icon} ${pond.name}` : '';
    for (const t of [ui.$('#hud-tier'), ui.$('#lb-tier')]) {
      t.hidden = tier === 'normal';
      t.className = 'tier ' + tier;
      t.textContent = tier === 'superhard' ? 'SUPER HARD' : 'HARD';
    }
  }
  // (with the clock and the combo counter, hidden until a level shows them)
  putAway.push(ui.prewarm('#hud', '#hud-timer', '#hud-combo', '#boosters', '#level-banner'));
  ui.setModalFeedback((kind) => {
    sound.play(kind);
    if (kind === 'swipe') haptic('light');
    // the garden sounds muffled while a pop-up is up (checked after the pop-up list updates)
    setTimeout(() => sound.setMuffle(ui.anyModalOpen()), 0);
  });
  // the home pond holds still while a sheet covers it (its frames go to the sheet), and swims
  // on as the sheet starts to leave
  ui.onModalsChange(() => {
    if (S.screen !== 'home') return;
    if (ui.sheetOpen()) renderer.pause();
    else renderer.resume();
  });
  applySettings();
  applyTheme(save.theme);
  setKoiSkin(save.skin);
  wireUI();
  const services = { save, persist, ui, sound, haptic, hapticSeq, platform, track, spendCoins, onBack: () => showHome() };
  initSanctuaryUI(services);
  initDailyUI(services);

  onGrant((g, sku) => {
    const fresh = sku === 'royal_pond' && !save.skins.includes('royal');
    grant(g);
    deliverGrantedKoi();
    if (sku === 'starter_pack') save.starterBought = true;
    if (fresh) {
      // wear the new look straight away
      save.theme = 'royal';
      save.skin = 'royal';
      applyTheme('royal');
      setKoiSkin('royal');
    }
    persist();
    ui.setCoins(save.coins, true);
    refreshBoosters();
    sound.play('coin');
    haptic('success');
    ui.toast(fresh ? 'Welcome to the Royal Pond!' : 'Purchase complete. Thank you!');
    if (fresh) {
      ui.$('#shop-dot').hidden = true;
      ui.confetti();
      if (S.screen === 'home') renderer.celebrate();
    }
    track('iap_purchase', { sku });
  });
  onAd(
    () => {
      S.adShowing = true;
      ui.hideToast();
      sound.suspend();
    },
    () => {
      S.adShowing = false;
      sound.resume();
    },
    () => ui.toast('No video available right now'),
    // a video loading on demand: the screen holds still (an ad's scripts make anything moving stutter)
    (on) => {
      if (on) {
        S.adWaitPaused = !renderer.paused;
        renderer.pause();
        ui.toast('Loading ad…', 8000);
      } else {
        if (S.adWaitPaused && !(S.screen === 'home' && ui.sheetOpen())) renderer.resume();
        S.adWaitPaused = false;
        ui.hideToast();
      }
    },
  );
  onForcedMute((on) => sound.setForcedMute(on));
  requestAnimationFrame(clockFrame);

  const name = await initPlatform();
  if (platform.storage && useStorage(platform.storage)) {
    // Progress may now come from the player's CrazyGames account: show its settings and looks.
    applySettings();
    applyTheme(save.theme);
    setKoiSkin(save.skin);
  }
  migrateFeatures();
  // Counted after the line above, so on CrazyGames it lands in the player's account save too.
  save.stats.sessions++;
  persist();
  track('session_start', { platform: name, level: save.level });
  if (name === 'web' && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  platform.loadingDone();
  let qa = false;
  try {
    // the test copy of the app (com.koidrift.game.qa) is switched to measuring over USB
    qa = localStorage.getItem('koi.qa') === '1';
  } catch {}
  if (name === 'dev' || qa) {
    // QA hook for local testing only (the dev server, or the test copy switched on over USB; a
    // store or portal install never has the switch)
    window.__koi = {
      S, renderer, startLevel, save, scene: sanctuaryScene, startDaily, showHome, openMap, openShop, openStyle, openDaily, openSettings, prefetchLevel,
      tapFish: (id) => {
        const p = renderer.cellCenter(S.game.fish[id].cell);
        onBoardTap(p.x, p.y);
      },
    };
  }
  // Brand-new players go straight into the tutorial level (portal guideline, and fewer drop-offs).
  if (save.level === 1 && save.stats.wins === 0) startLevel(1);
  else showHome();
  liftLoading();
}

// ---------- the first moments ----------
// The first second of the app is its heaviest: the phone's graphics chip prepares its shaders for
// every kind of drawing the first time it is used, the sound output starts up, and the first
// pond's koi are painted. All of that happens behind the still title (nothing on it moves, so
// nothing can be seen to stutter), which fades away once the screen behind it is ready and its
// frames come smoothly. Pop-ups that greet the player wait for it.

let bootDone;
const booted = new Promise((r) => (bootDone = r));

// parts of the page painted unseen while the title is up (see ui.prewarm), put away as it lifts
const putAway = [];
function liftLoading() {
  const el = document.getElementById('loading');
  const t0 = performance.now();
  let last = 0;
  let smooth = 0;
  // the first ads load behind the title too (their scripts would make the screen stutter)
  let ads = false;
  platform.adsSettled().then(() => (ads = true));
  const check = (now) => {
    const gap = last ? now - last : 0;
    last = now;
    smooth = gap && gap < 21 ? smooth + 1 : 0;
    // on the home screen, the level "Play" opens is painted ahead too
    const ready = ads && renderer.ready() && sound.ready() && (S.screen !== 'home' || (S.levelPrepared && !renderer.warming()));
    // ready and steady for a moment (a sixth of a second), or after 6 s whatever happens
    if ((ready && smooth >= 20) || now - t0 > 6000) {
      renderer.booting = false;
      performance.mark('koi-ready');
      for (const undo of putAway.splice(0)) undo();
      el.classList.add('done');
      setTimeout(() => el.remove(), 400);
      bootDone();
      return;
    }
    requestAnimationFrame(check);
  };
  requestAnimationFrame(check);
}

/** Players who were past level 5 before the Sanctuary existed get it open, with a welcome gift. */
function migrateFeatures() {
  const s = save.sanctuary;
  if (!s.open && save.level > SANCT_UNLOCK) {
    K.openSanctuary(s, Date.now(), save.level - 1);
    S.sanctAnnounce = true;
  }
  if (save.starterOffered && !save.starterOfferedAt) save.starterOfferedAt = Date.now();
  // players who went ad-free before 1.2 get Kin too
  if (save.noAds) grantKoi('kin');
  deliverGrantedKoi();
  persist();
}

function deliverGrantedKoi() {
  if (!save.sanctuary.open) return;
  save.deliveredKoi ||= [];
  for (const key of save.grantedKoi || []) {
    const sp = SPECIAL_KOI[key];
    if (!sp || save.deliveredKoi.includes(key)) continue;
    const k = giveKoi(sp.g, 'gift', sp.from);
    k.name = sp.name;
    save.deliveredKoi.push(key);
  }
  persist();
}

function applySettings() {
  sound.setSfx(save.settings.sfx);
  sound.setMusic(save.settings.music);
  sound.setAmbience(save.settings.ambience);
  renderer.colorblind = save.settings.colorblind;
}

function applyTheme(key) {
  const t = THEMES[key] || THEMES.spring;
  applyThemeToDocument(t);
  renderer.setTheme(t);
  // the pond's wildlife follows the scene: birds by day, crickets at night, wind in the snow
  sound.setScene(t.dark ? 'night' : t.particle === 'snow' ? 'winter' : 'day');
}

function haptic(kind) {
  if (save.settings.haptics) platform.haptic(kind);
}

/** A rhythm of haptics, e.g. ['light', 'light', 'medium'] with `gap` ms between them. */
function hapticSeq(kinds, gap = 70) {
  kinds.forEach((k, i) => setTimeout(() => haptic(k), i * gap));
}

// ---------- wiring ----------

function wireUI() {
  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (S.screen === 'play') onBoardTap(e.clientX, e.clientY);
  });
  // mouse: the koi under the pointer lifts and the cursor shows it can be clicked
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const id = S.screen === 'play' && S.game?.status === 'playing' && !ui.anyModalOpen() ? renderer.hitTest(e.clientX, e.clientY) : -1;
    renderer.hoverId = id;
    canvas.style.cursor = id >= 0 ? 'pointer' : '';
  });
  canvas.addEventListener('pointerleave', () => {
    renderer.hoverId = -1;
    canvas.style.cursor = '';
  });
  // keyboard: Z undoes the last move (Escape is left alone: browsers use it to leave fullscreen)
  document.addEventListener('keydown', (e) => {
    if (S.screen !== 'play' || ui.anyModalOpen() || e.altKey || e.repeat) return;
    if (e.key !== 'z' && e.key !== 'Z') return;
    const b = ui.$('.booster[data-b="undo"]');
    if (b && !b.disabled && !ui.$('#boosters').hidden) {
      e.preventDefault();
      b.click();
    }
  });
  if (MOUSE) ui.$('.booster[data-b="undo"]').title = 'Undo (Z)';
  document.addEventListener('pointerdown', () => sound.unlock(), { once: true });
  // every button press gets a soft tick
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.('button');
    if (b && !b.disabled) haptic('tick');
  });

  ui.$('#btn-play').onclick = () => {
    sound.play('click');
    startLevel(save.level);
  };
  ui.$('#home-settings').onclick = () => openSettings();
  ui.$('#btn-menu').onclick = () => openMenu();
  ui.$('#btn-daily').onclick = () => openDaily();
  ui.$('#btn-themes').onclick = () => openStyle();
  ui.$('#btn-map').onclick = () => openMap();
  ui.$('#pond-card').onclick = () => openMap();
  ui.$('#card-sanct').onclick = () => openSanctuaryScreen();
  ui.$('#card-daily').onclick = () => dailyCard();
  ui.$('#map-back').onclick = () => {
    sound.play('click');
    showHome();
  };
  ui.$('#map-scroll').addEventListener('click', onMapTap);
  for (const el of document.querySelectorAll('[data-action="shop"]')) el.onclick = () => openShop();
  for (const el of document.querySelectorAll('.booster')) el.onclick = () => onBooster(el.dataset.b);

  window.addEventListener('resize', () => {
    if (S.screen === 'play') requestAnimationFrame(updateInsets);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.suspend();
    else {
      sound.resume();
      if (S.screen === 'home') renderHomeCards();
    }
  });

  renderer.onFishLand = (f, x) => {
    if (S.screen !== 'play') return;
    const pan = stereo(x);
    // a soft tap as each koi lands: lighter in a bowl, a little firmer on a waiting lily pad
    if (f.loc === 'bowl' || f.loc === 'done') {
      sound.play('deposit', f.slot, pan);
      haptic('tick');
    } else if (f.loc === 'hold') {
      sound.play('hold', 0, pan);
      haptic('light');
    }
  };
  renderer.onFishLeap = (x) => sound.play('splash', 0, stereo(x));
  renderer.onBowlDepart = (bv, x) => {
    sound.play('bowlDone', 0, stereo(x));
    hapticSeq(['medium', 'light']);
  };
}

/** The pond's edges as the top bar and the booster bar on screen now leave them. */
function measureInsets() {
  const top = ui.$('#hud').getBoundingClientRect().bottom + 2;
  const b = ui.$('#boosters').getBoundingClientRect();
  // Wide screens put the boosters in a column beside the pond; the renderer places it (see the landscape CSS).
  return b.height > b.width ? { top, bottom: 0, right: b.width } : { top, bottom: window.innerHeight - b.top + 2, right: 0 };
}

// the pond's edges for a level with a timer and for one without (its top bar is taller), kept per
// window size: koi painted ahead of a level must be the size that level will draw them
const playInsets = new Map();
// the window's size, read when it changes (reading it while the page has changed makes the browser lay it out)
let viewSize = `${window.innerWidth}x${window.innerHeight}`;
window.addEventListener('resize', () => (viewSize = `${window.innerWidth}x${window.innerHeight}`));
const insetsKey = (timed) => `${timed ? 1 : 0}|${viewSize}`;

function updateInsets() {
  const ins = measureInsets();
  playInsets.set(insetsKey(ui.$('.hud-row').classList.contains('timed')), ins);
  const now = renderer.insets;
  if (ins.top !== now.top || ins.bottom !== now.bottom || ins.right !== now.right) renderer.setInsets(ins.top, ins.bottom, ins.right);
}

/**
 * As a level opens: the pond's edges as measured before for this kind of top bar (asking the
 * browser now would make it lay out the whole new screen early), checked again once it is drawn.
 */
function openInsets() {
  const ins = playInsets.get(insetsKey(!!S.limit));
  if (!ins) return updateInsets();
  renderer.setInsets(ins.top, ins.bottom, ins.right);
  requestAnimationFrame(() => setTimeout(() => S.screen === 'play' && updateInsets(), 0));
}

/** The pond's edges level `lvl` will have; the bars are laid out unseen to find them the first time. */
function insetsFor(lvl) {
  const timed = !!timeLimit(lvl);
  const key = insetsKey(timed);
  if (!playInsets.has(key)) {
    const hud = ui.$('#hud'), bar = ui.$('#boosters'), row = ui.$('.hud-row'), clock = ui.$('#hud-timer');
    const was = [hud.hidden, bar.hidden, row.classList.contains('timed'), clock.hidden];
    hud.style.visibility = bar.style.visibility = 'hidden';
    hud.hidden = bar.hidden = false;
    row.classList.toggle('timed', timed);
    clock.hidden = !timed;
    playInsets.set(key, measureInsets());
    [hud.hidden, bar.hidden] = was;
    row.classList.toggle('timed', was[2]);
    clock.hidden = was[3];
    hud.style.visibility = bar.style.visibility = '';
  }
  return playInsets.get(key);
}

/** Paint level `lvl` in idle moments, at the size it will be drawn; `first`: the player is about to open it. */
function prewarmLevel(lvl, first = false) {
  renderer.prewarm(new Game(lvl), insetsFor(lvl), first);
  if (!lvl.daily && lvl.n >= 1) warmBanner(PONDS[pondOf(lvl.n)]?.icon);
}

// The first time a pond's emoji is laid out at the banner's size, the browser searches its fonts
// for it: on a phone that is tens of milliseconds, just as the level appears. Done ahead, unseen.
const bannerWarm = new Set();
function warmBanner(icon) {
  if (!icon || bannerWarm.has(icon)) return;
  bannerWarm.add(icon);
  const run = () => {
    const b = ui.$('#level-banner').cloneNode(true);
    for (const x of [b, ...b.querySelectorAll('[id]')]) x.removeAttribute('id');
    b.hidden = false;
    b.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;animation:none';
    b.querySelector('small').textContent = `${icon} ${icon}`;
    document.body.appendChild(b);
    void b.offsetWidth;
    b.remove();
  };
  if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 200);
}

// ---------- screens ----------

function showHome() {
  leaveSanctuary();
  renderer.resume();
  S.levelReq = (S.levelReq || 0) + 1; // a level still on its way no longer opens
  S.screen = 'home';
  S.daily = null;
  S.game = null;
  S.scoop = false;
  renderer.scoopMode = false;
  renderer.clearGame();
  ui.hide('#hud');
  ui.hide('#boosters');
  ui.hide('#map');
  ui.hideCoach();
  ui.hideHand();
  ui.show('#home');
  const finished = save.level > MAX_LEVEL;
  ui.$('#play-label').textContent = finished ? 'Level map' : save.level === 1 ? 'Play' : `Level ${save.level}`;
  renderPondCard();
  ui.$('#star-total').textContent = totalStars();
  ui.$('#shop-dot').hidden = !(platform.iapAvailable() && !save.skins.includes('royal') && save.level > 5);
  ui.setCoins(save.coins);
  renderHomeCards();
  const daily = dailyState();
  ui.$('#btn-daily .dot').hidden = !daily.available;
  // "Play" opens the current level: have it made before the tap (at once while the title still
  // covers the screen: its first paint of each kind costs the graphics chip most, unseen there)
  setTimeout(() => S.screen === 'home' && prepareLevel(Math.min(save.level, MAX_LEVEL), 'home'), renderer.booting ? 0 : 400);
  // the map is made ahead too, so the first visit opens at once: while the title is up it is also
  // painted (unseen), at the current level, as it will open; later, in idle moments
  if (renderer.booting) putAway.push(prewarmMap());
  else setTimeout(() => S.screen === 'home' && prebuildMap(ui.$('#map-scroll'), save), 1200);
  // and the pop-ups opened most, for their first opening (see ui.prewarmModal)
  if (renderer.booting) {
    putAway.push(
      ui.prewarmModal('shop sheet', shopHtml(true)),
      ui.prewarmModal('themes style sheet', styleHtml('scenes')),
      ui.prewarmModal('sheet', settingsHtml()),
      ui.prewarmModal('', dailyHtml(dailyState()), `<button class="btn reward">${ui.ICONS.ad}<span>Claim</span></button><button class="btn primary"><span>Claim</span></button>`),
    );
  }
  // and the Sanctuary, once it is open to the player
  if (renderer.booting && save.sanctuary.open) putAway.push(prewarmSanctuary());
  // (greetings wait for the title to lift)
  if (S.sanctAnnounce && !save.seenTips.sanctuary) {
    S.sanctAnnounce = false;
    booted.then(() => setTimeout(() => S.screen === 'home' && !ui.anyModalOpen() && announceSanctuary(), 500));
  } else if (daily.available && save.level > 3 && !S.dailyShown) {
    S.dailyShown = true;
    booted.then(() => setTimeout(() => S.screen === 'home' && !ui.anyModalOpen() && openDaily(), 500));
  }
}

const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function renderHomeCards() {
  const s = save.sanctuary;
  const sc = ui.$('#card-sanct');
  sc.classList.toggle('locked', !s.open);
  ui.$('#fc-sanct-sub').textContent = s.open
    ? `${s.koi.length} koi${s.eggs.length ? ` · ${s.eggs.length} egg${s.eggs.length > 1 ? 's' : ''}` : ''}`
    : `After level ${SANCT_UNLOCK}`;
  sc.querySelector('.dot').hidden = !sanctuaryNews();
  const art = ui.$('#fc-sanct-art');
  art.textContent = '';
  if (s.open && s.koi.length) {
    const star = [...s.koi].sort((a, b) => rarity(b.g) - rarity(a.g) || a.born - b.born)[0];
    art.append(portrait(star.g, 56, 42, false));
  } else art.innerHTML = s.open ? ui.ICONS.koi : ui.ICONS.lock;
  const dc = dailyCardState();
  const t = today();
  const card = ui.$('#card-daily');
  card.classList.toggle('locked', !dc.unlocked);
  card.classList.toggle('done', dc.done);
  ui.$('#fc-daily-wd').textContent = WD[t.wd];
  ui.$('#fc-daily-n').textContent = String(new Date().getDate());
  ui.$('#fc-daily-sub').textContent = !dc.unlocked
    ? `After level ${D.DAILY_UNLOCK}`
    : dc.done ? `Cleared${dc.streak ? ` · 🔥 ${dc.streak}` : ''}` : dc.streak ? `🔥 ${dc.streak} · play` : 'Play today';
  card.querySelector('.dot').hidden = !dc.unlocked || dc.done;
}

function announceSanctuary() {
  save.seenTips.sanctuary = true;
  persist();
  const s = save.sanctuary;
  const star = s.koi.find((k) => k.g.metallic) || s.koi[0];
  sound.play('reveal');
  hapticSeq(['light', 'success'], 120);
  const m = ui.modal({
    title: 'New: Koi Sanctuary',
    className: 'announce',
    html: `<div class="kc-portrait"></div><p>Your own calm pond. Every koi you earn lives here, grows while you're away, and can have babies with new colors and patterns.</p><p><b>${s.koi.length} koi</b> are already waiting for you, a thank-you for the levels you've cleared.</p>`,
    buttons: [
      { label: 'Visit the sanctuary', cls: 'primary shine', icon: 'koi', onClick: (close) => { close(); openSanctuaryScreen(); } },
      { label: 'Later', cls: 'ghost' },
    ],
  });
  if (star) m.el.querySelector('.kc-portrait').append(portrait(star.g, 280, 120));
}

function openSanctuaryScreen() {
  if (!save.sanctuary.open) {
    sound.play('bump');
    haptic('warning');
    return ui.toast(`Clear level ${SANCT_UNLOCK} to open your Koi Sanctuary`);
  }
  sound.play('click');
  ui.closeAllModals();
  S.screen = 'sanctuary';
  S.game = null;
  S.daily = null;
  renderer.clearGame();
  renderer.pause();
  ui.away('#home');
  ui.hide('#hud');
  ui.hide('#boosters');
  ui.hide('#map');
  ui.hideCoach();
  ui.hideHand();
  ui.setCoins(save.coins);
  enterSanctuary();
  if (!save.seenTips.sanctTip) {
    save.seenTips.sanctTip = true;
    persist();
  }
}

function dailyCard() {
  if (!dailyCardState().unlocked) {
    sound.play('bump');
    haptic('warning');
    return ui.toast(`Clear level ${D.DAILY_UNLOCK} to unlock the Daily Pond`);
  }
  const t = today();
  // made off the main thread, then its koi painted while the player reads the card
  prefetchLevel(0, { day: t.day, wd: t.wd }).then((ok) => ok && S.screen === 'home' && prewarmLevel(generateDaily(t.day, t.wd), true));
  openDailyPond(startDaily);
}

function startDaily() {
  const t = today();
  const tries = D.addTry(save.dailyPond, t.day);
  persist();
  startLevel(0, { daily: { day: t.day, wd: t.wd, tries, log: [], penalties: 0 } });
}

function restart() {
  track('level_restart', { level: S.n, daily: !!S.daily });
  if (S.daily) startDaily();
  else startLevel(S.n);
}

/** One letter per filled bowl for the share card: g = every koi swam straight in, y = one waited first. */
function dailyBowls() {
  const waited = new Set();
  const inBowl = new Map();
  for (const evs of S.daily.log) {
    for (const e of evs) {
      if (e.type === 'toHold') waited.add(e.id);
      else if (e.type === 'toBowl' || e.type === 'holdToBowl') {
        if (!inBowl.has(e.bowlId)) inBowl.set(e.bowlId, []);
        inBowl.get(e.bowlId).push(e.id);
      }
    }
  }
  return S.game.bowls.map((b) => ((inBowl.get(b.id) || []).some((id) => waited.has(id)) ? 'y' : 'g')).join('');
}

function renderPondCard() {
  const n = Math.min(save.level, MAX_LEVEL);
  const p = pondOf(n);
  const [a] = pondRange(p);
  const done = save.level > MAX_LEVEL ? PER_POND : n - a;
  ui.$('#pc-icon').textContent = PONDS[p].icon;
  ui.$('#pc-name').textContent = `Pond ${p + 1} · ${PONDS[p].name}`;
  ui.$('#pc-fill').style.width = `${(done / PER_POND) * 100}%`;
  ui.$('#pond-card').style.setProperty('--pc', PONDS[p].color);
  ui.$('#pc-sub').textContent = save.level > MAX_LEVEL ? 'Every pond cleared!' : `${done}/${PER_POND} levels cleared`;
}

// ---------- levels made ahead, off the main thread ----------
// Making a level plays practice games to check its difficulty: up to a few hundred milliseconds
// on a phone. A worker makes each level before it is needed (the next one while this one is
// played, the current one on the home screen and the map), so opening a level never freezes the
// screen. Where workers are not available the level is made on the spot, as before.

let lvWorker; // undefined: not started yet; null: not available here
const lvJobs = new Map(); // key -> { promise, resolve }

function levelWorker() {
  if (lvWorker !== undefined) return lvWorker;
  lvWorker = null;
  try {
    const w = new Worker(new URL('./core/levelworker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const { key, lvl } = e.data || {};
      const job = lvJobs.get(key);
      if (!job) return;
      lvJobs.delete(key);
      if (lvl) {
        if (key[0] === 'd') storeDaily(Number(key.slice(1)), lvl);
        else storeLevel(Number(key), lvl);
      }
      job.resolve(!!lvl);
    };
    // a worker that cannot start (old WebView, blocked script) hands every job back unfinished
    w.onerror = () => {
      lvWorker = null;
      for (const job of lvJobs.values()) job.resolve(false);
      lvJobs.clear();
    };
    lvWorker = w;
  } catch {}
  return lvWorker;
}

// ---------- hints worked out ahead ----------
// Most hints take a millisecond or two, but on a few big ponds one can take a few hundred on a
// phone. A worker of its own (so a level being made never holds it up) works out the hint for the
// position on the board whenever the player pauses, so the hint button answers at once.

let hintWorker; // undefined: not started yet; null: not available here
const hintJobs = new Map(); // position key -> { g, promise, resolve }
let hintMemo = null; // { g, key, hint }: the latest hint worked out

/** Everything about a position that a hint depends on (turtles never matter: hints are timeless). */
function posKey(g) {
  return [g.cells.join(','), g.hold.join(','), g.holdSize, g.active.join(','), g.nextBowl, g.bowls.map((b) => b.count).join(','), g.fish.map((f) => `${f.loc}${f.dir}${f.ice}${f.revealed ? 1 : 0}${f.lotus}`).join(';'), g.status, g.history.length].join('|');
}

function hintWorkerOf() {
  if (hintWorker !== undefined) return hintWorker;
  hintWorker = null;
  try {
    const w = new Worker(new URL('./core/levelworker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const { key, hint } = e.data || {};
      const job = hintJobs.get(key);
      if (!job) return;
      hintJobs.delete(key);
      if (hint) hintMemo = { g: job.g, key, hint };
      job.resolve(hint || null);
    };
    w.onerror = () => {
      hintWorker = null;
      for (const job of hintJobs.values()) job.resolve(null);
      hintJobs.clear();
    };
    hintWorker = w;
  } catch {}
  return hintWorker;
}

/** The hint for g's position from the hint worker: a promise, or null where it cannot be asked. */
function hintAhead(g, key = posKey(g)) {
  if (hintMemo?.g === g && hintMemo.key === key) return Promise.resolve(hintMemo.hint);
  const old = hintJobs.get(key);
  if (old?.g === g) return old.promise;
  const w = hintWorkerOf();
  if (!w) return null;
  const state = {};
  for (const k of Object.keys(g)) state[k] = g[k];
  state.history = g.history.slice(-6); // a hint looks back at most six moves
  state.recordHistory = false;
  state.live = false;
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  try {
    w.postMessage({ key, state });
  } catch {
    return null;
  }
  hintJobs.set(key, { g, promise, resolve });
  return promise;
}

/**
 * The hint for g's position: ready at once when it was worked out during a pause; else from the
 * worker (the hint button pulses meanwhile); else, where there is no worker, worked out here.
 */
async function hintFor(g) {
  const key = posKey(g);
  if (hintMemo?.g === g && hintMemo.key === key) return hintMemo.hint;
  const ahead = hintAhead(g, key);
  if (ahead) {
    const btn = ui.$('.booster[data-b="hint"]');
    btn?.classList.add('thinking');
    const h = await Promise.race([ahead, new Promise((r) => setTimeout(() => r(null), 5000))]);
    btn?.classList.remove('thinking');
    if (h && posKey(g) === key) return h;
  }
  return findHint(g, 30000);
}

/** Ask for a level ahead of time. Resolves once it is in the cache (true) or could not be made there (false). */
function prefetchLevel(n, daily = null) {
  if (daily ? hasDaily(daily.day) : !(n >= 1 && n <= MAX_LEVEL) || hasLevel(n)) return Promise.resolve(true);
  const key = daily ? `d${daily.day}` : String(n);
  const old = lvJobs.get(key);
  if (old) return old.promise;
  const w = levelWorker();
  if (!w) return Promise.resolve(false);
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  lvJobs.set(key, { promise, resolve });
  w.postMessage(daily ? { key, day: daily.day, wd: daily.wd } : { key, n });
  return promise;
}

/**
 * Get level n ready before it is opened: made by the worker, then its koi painted in idle moments
 * (only while the screen `screen` is still showing), so opening it is instant and smooth.
 */
function prepareLevel(n, screen) {
  if (!(n >= 1 && n <= MAX_LEVEL)) return;
  prefetchLevel(n).then((ok) => {
    if (ok && hasLevel(n) && S.screen === screen) prewarmLevel(generateLevel(n));
    S.levelPrepared = true;
  });
}

function startLevel(n, opts = {}) {
  const daily = opts.daily || null;
  if (!daily && n > MAX_LEVEL) return openMap();
  // the level is still being made by the worker: start it the moment it is ready (a later tap
  // anywhere else wins), instead of making it again here and freezing the screen meanwhile
  const req = (S.levelReq = (S.levelReq || 0) + 1);
  if (!(daily ? hasDaily(daily.day) : hasLevel(n)) && !opts.waited) {
    const job = prefetchLevel(n, daily);
    let started = false;
    const go = () => {
      if (started || S.levelReq !== req) return;
      started = true;
      startLevel(n, { ...opts, waited: true });
    };
    job.then(go);
    // a stuck worker never holds the player up for long
    setTimeout(go, 2500);
    return;
  }
  ui.closeAllModals();
  ui.hide('#map');
  leaveSanctuary();
  renderer.resume();
  S.daily = daily;
  S.n = n;
  S.level = daily ? generateDaily(daily.day, daily.wd) : generateLevel(n);
  S.game = new Game(S.level, { live: true });
  S.busy = false;
  S.scoop = false;
  S.adContinues = 0;
  S.boostersUsed = 0;
  S.startedAt = Date.now();
  S.limit = timeLimit(S.level);
  S.timeLeft = S.limit * 1000;
  S.grace = START_GRACE_MS;
  S.timeAdded = false;
  S.shownSec = -1;
  S.combo = 0;
  S.comboLeft = 0;
  S.bestCombo = 0;
  S.lastTapAt = performance.now();
  S.hintsUsed = 0;
  const again = S.lastStarted === (daily ? `d${daily.day}` : n);
  S.lastStarted = daily ? `d${daily.day}` : n;
  S.tries = again ? (S.tries || 1) + 1 : 1;
  S.nudged = false;
  nudgeHint(false);
  renderCombo();
  S.screen = 'play';
  renderer.scoopMode = false;
  ui.hide('#home');
  ui.show('#hud');
  ui.show('#boosters');
  ui.$('#hud-timer').hidden = !S.limit;
  ui.$('.hud-row').classList.toggle('timed', !!S.limit);
  renderClock();
  ui.$('#boosters').classList.toggle('locked', !daily && n <= 3);
  if (!daily && n === 4 && !save.seenTips.boosters) {
    save.seenTips.boosters = true;
    persist();
    setTimeout(() => ui.coach('Boosters unlocked! Use them when you get stuck.', boosterBarLift()), 600);
    setTimeout(() => S.n === 4 && !S.scoop && ui.hideCoach(), 4200);
  }
  const tier = daily ? 'normal' : levelTier(n);
  ui.$('#hud-level').textContent = daily ? `Daily Pond #${daily.day}` : `Level ${n}`;
  const tierEl = ui.$('#hud-tier');
  tierEl.hidden = tier === 'normal';
  tierEl.className = 'tier ' + tier;
  tierEl.textContent = tier === 'superhard' ? 'SUPER HARD' : 'HARD';
  openInsets();
  renderer.setGame(S.game);
  refreshHUD();
  platform.gameplayStart();
  if (daily) {
    track('daily_start', { day: daily.day, try: daily.tries, time_limit: S.limit });
    ui.levelBanner(`Daily Pond #${daily.day}`, `${D.dayLabel(daily.day)} · the same pond for everyone`, 'normal');
  } else {
    track('level_start', { level: n, tier, time_limit: S.limit });
    const pond = PONDS[pondOf(n)];
    ui.levelBanner(`Level ${n}`, `${pond.icon} ${pond.name}`, tier);
  }
  if (tier !== 'normal') {
    hapticSeq(tier === 'superhard' ? ['heavy', 'medium', 'heavy'] : ['medium', 'light'], 120);
    sound.play(tier === 'superhard' ? 'gong' : 'drum');
    const tw = TWISTS[S.level.twist];
    setTimeout(() => S.n === n && S.screen === 'play' && ui.twistCard(tier, tw?.name || '', tw?.desc || '', `+${coinsForLevel(n)}`), 1100);
    // a second try at a tough level: point at the hint button
    if (S.tries >= 2) {
      S.nudged = true;
      setTimeout(() => {
        if (S.n !== n || S.screen !== 'play') return;
        nudgeHint(true);
        if (!save.seenTips.hintNudge) {
          save.seenTips.hintNudge = true;
          persist();
          ui.coach(`Stuck? ${TAP} Hint to light up a safe move.`, boosterBarLift());
          setTimeout(() => ui.hideCoach(), 4500);
        }
      }, 5600);
    }
  }
  startTutorial(daily ? 0 : n);
  // the next level gets made while this one is played
  if (!daily && n < MAX_LEVEL) setTimeout(() => S.n === n && prefetchLevel(n + 1), 2500);
  const tips = [];
  if (S.limit && !save.seenTips.timer) tips.push('timer');
  if (S.limit && n >= 6 && !save.seenTips.combo) tips.push('combo');
  // a feature's tip shows the first time it turns up, on its intro level or anywhere after
  const has = {
    stones: S.level.stones.length > 0,
    spinner: S.level.fish.some((f) => f.spin),
    ice: S.level.fish.some((f) => f.ice > 0),
    mystery: S.level.fish.some((f) => f.mystery),
    turtle: (S.level.turtles || []).length > 0,
    lotus: S.level.fish.some((f) => f.lotus >= 0),
    royal: S.level.fish.some((f) => f.royal),
  };
  for (const f of Object.keys(has)) if (has[f] && !save.seenTips[f] && (INTRO[n] === f || n > 3)) tips.push(f);
  if (tips.length) setTimeout(() => S.n === n && S.screen === 'play' && showTips(tips), 650);
}

// ---------- level clock ----------

let lastFrame = 0;

/** The pond is being played right now (not paused by a dialog, an ad or the app in the background). */
function playLive() {
  const g = S.game;
  return S.screen === 'play' && g && g.status === 'playing' && !S.busy && !S.adShowing && !document.hidden && !ui.anyModalOpen() && !renderer.intro;
}

function clockRunning() {
  return S.limit > 0 && playLive();
}

function clockFrame(now) {
  requestAnimationFrame(clockFrame);
  const dt = lastFrame ? Math.min(250, now - lastFrame) : 0;
  lastFrame = now;
  // turtles keep paddling whenever the pond is on screen
  if (S.screen === 'play' && S.game && !document.hidden && !S.adShowing) {
    S.game.advance(dt);
    // stuck on a tough level for a while: the hint button glows (once per level)
    if (!S.nudged && S.level.tier !== 'normal' && S.game.status === 'playing' && !ui.anyModalOpen() && now - (S.lastTapAt || now) > 22000) {
      S.nudged = true;
      nudgeHint(true);
    }
    // a pause after a move: the hint for this position is worked out ahead, away from the screen
    if (S.game.status !== 'won' && !renderer.intro && now - (S.lastTapAt || 0) > 450 && now - (S.hintCheckAt || 0) > 500) {
      S.hintCheckAt = now;
      hintAhead(S.game);
    }
  }
  if (!playLive()) return;
  // a streak of quick moves lasts while each comes in time, on every level (timed or not)
  if (S.comboLeft > 0) {
    S.comboLeft -= dt;
    if (S.comboLeft <= 0) breakCombo();
  }
  if (!S.limit) return;
  if (S.grace > 0) {
    S.grace -= dt;
    return;
  }
  S.timeLeft -= dt;
  if (S.timeLeft <= 0) {
    S.timeLeft = 0;
    renderClock();
    onTimeUp();
    return;
  }
  renderClock();
}

function fmtTime(ms) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function renderClock() {
  if (!S.limit) return;
  const sec = Math.ceil(S.timeLeft / 1000);
  if (sec === S.shownSec) return;
  const ticking = S.shownSec > sec && clockRunning();
  S.shownSec = sec;
  const el = ui.$('#hud-timer');
  el.querySelector('b').textContent = fmtTime(S.timeLeft);
  el.classList.toggle('low', sec <= 10);
  if (ticking && sec <= 5 && sec > 0) {
    sound.play('tick', sec <= 3);
    haptic(sec <= 3 ? 'medium' : 'light');
  }
}

/** Floating "−2s" / "+20s" under the clock. */
function timePop(text, plus) {
  const el = ui.$('#hud-timer');
  const p = document.createElement('span');
  p.className = 'time-pop' + (plus ? ' plus' : '');
  p.textContent = text;
  el.appendChild(p);
  setTimeout(() => p.remove(), 1000);
  if (!plus) ui.replay(el, 'hit');
}

function timePenalty() {
  if (!S.limit || S.game.status !== 'playing') return;
  const ms = penaltyFor(S.level) * 1000;
  S.timeLeft = Math.max(0, S.timeLeft - ms);
  S.grace = 0;
  if (S.daily) S.daily.penalties++;
  timePop(`−${ms / 1000}s`);
  sound.play('penalty');
  haptic('warning');
  renderer.shake(5, 280);
  renderClock();
}

/** The tier a combo of `c` moves in a row has just reached, or -1. */
function comboTier(c) {
  const last = COMBO_TIERS.length - 1;
  if (c > COMBO_TIERS[last].at) return (c - COMBO_TIERS[last].at) % 5 === 0 ? last : -1;
  return COMBO_TIERS.findIndex((t) => t.at === c);
}

/**
 * A successful move at (x, y) on screen. A move within FAST_MS of the last one adds to the combo.
 * Each move from the third on gives a soft note a step higher; reaching a tier gives its word, a
 * burst of sparks, a chord and a buzz that all grow with the tier, and from the second tier on,
 * time on the clock.
 */
function comboMove(x, y) {
  if (S.game.status !== 'playing') return;
  S.combo = S.comboLeft > 0 ? S.combo + 1 : 1;
  S.comboLeft = FAST_MS;
  S.bestCombo = Math.max(S.bestCombo, S.combo);
  const c = S.combo;
  const ti = comboTier(c);
  if (ti >= 0) {
    const tier = COMBO_TIERS[ti];
    const word = c > COMBO_TIERS[COMBO_TIERS.length - 1].at ? `${tier.word} ×${c}` : tier.word;
    if (S.limit && tier.bonus) {
      S.timeLeft += tier.bonus * 1000;
      renderClock();
      timePop(`+${tier.bonus}s`, true);
    }
    if (ti <= 1) {
      // the first tiers: a word where the koi was
      ui.praise(word, x, y, ti + 1);
      sound.play('streak', c + 4, stereo(x / (renderer.W || 1)));
      if (ti === 1) renderer.praiseBurst(x, y, 0);
      haptic('light');
    } else {
      // the big tiers: a word across the pond
      const level = Math.min(4, ti - 1);
      ui.callout(word, `c${Math.min(5, ti)}`);
      sound.play('combo', level);
      renderer.praiseBurst(x, y, level);
      hapticSeq(ti >= 4 ? ['medium', 'heavy', 'heavy'] : ti === 3 ? ['medium', 'medium', 'heavy'] : ['light', 'medium'], 60);
    }
  } else if (c >= COMBO_SHOW) {
    // between tiers: only a soft note climbing with the combo
    sound.play('streak', c, stereo(x / (renderer.W || 1)), 0.6);
  }
  renderCombo(ti);
}

/** A combo ends: a pause or slow move lets it fade; a tap on a blocked koi drops it. */
function breakCombo(dropped = false) {
  const was = S.combo;
  S.combo = 0;
  S.comboLeft = 0;
  const el = ui.$('#hud-combo');
  if (!el || el.hidden) return;
  if (was < COMBO_SHOW) {
    el.hidden = true;
    return;
  }
  el.classList.toggle('dropped', dropped);
  const anim = el.animate(dropped ? COMBO_DROP : COMBO_FADE, { duration: dropped ? 420 : 320, easing: 'ease-in', fill: 'forwards' });
  anim.onfinish = () => {
    if (S.combo >= COMBO_SHOW) return; // a new combo took the counter over
    el.hidden = true;
    anim.cancel();
  };
}

/** The ×N counter by the clock, with a bar that drains until the next move must come. */
function renderCombo(ti = -1) {
  const el = ui.$('#hud-combo');
  if (!el) return;
  if (S.combo < COMBO_SHOW) {
    el.hidden = true;
    return;
  }
  // a fade or drop still playing from the last combo gives way
  el.getAnimations().forEach((a) => a.cancel());
  el.hidden = false;
  el.classList.remove('dropped');
  el.firstChild.textContent = `×${S.combo}`;
  const heat = S.combo >= COMBO_TIERS[3].at ? 3 : S.combo >= COMBO_TIERS[2].at ? 2 : S.combo >= COMBO_TIERS[1].at ? 1 : 0;
  el.dataset.heat = heat;
  el.animate(ti >= 1 ? COMBO_BURST : COMBO_BUMP, { duration: ti >= 1 ? 500 : 240, easing: 'ease' });
  const bar = el.querySelector('i');
  bar.getAnimations().forEach((a) => a.cancel());
  bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: FAST_MS, easing: 'linear', fill: 'forwards' });
}

function onTimeUp() {
  const g = S.game;
  if (!g || g.status !== 'playing') return;
  if (S.scoop) exitScoop();
  g.timeUp();
  S.busy = true;
  ui.hideHand();
  sound.play('timeup');
  haptic('error');
  renderer.shake(7, 400);
  setTimeout(onFail, 500);
}

// ---------- hints ----------

/**
 * Shows the next safe move: a gold ring on the koi, its path out, red rings on koi that would
 * lose the level, and a line saying why. If the pond can no longer be won, offers to rewind to the
 * last position that can (the rewind is part of the hint). Costs one hint; none left opens the offer.
 */
async function useHint(fromFail = false) {
  const g = S.game;
  if (!g || S.hinting) return;
  if ((save.hints || 0) <= 0) return offerHint(fromFail);
  S.hinting = true;
  let h;
  try {
    h = await hintFor(g);
  } finally {
    S.hinting = false;
  }
  if (S.game !== g || (save.hints || 0) <= 0) return;
  if (h.kind === 'none') {
    ui.toast('No safe move here. Try Scoop or +1 Spot.');
    return;
  }
  save.hints--;
  persist();
  S.hintsUsed = (S.hintsUsed || 0) + 1;
  track('hint_used', { level: S.n, kind: h.kind, tier: S.level.tier });
  ui.$('.booster[data-b="hint"]')?.classList.remove('nudge');
  if (h.kind === 'undo') {
    ui.modal({
      title: 'Take it back',
      html: `<p>This pond can't be won from here any more. Rewind ${h.steps === 1 ? 'your last move' : `your last ${h.steps} moves`} and the hint will show the way.</p>`,
      dismissible: false,
      buttons: [
        {
          label: `Rewind ${h.steps === 1 ? '1 move' : `${h.steps} moves`}`,
          cls: 'primary',
          icon: 'undo',
          onClick: (close) => {
            close();
            for (let i = 0; i < h.steps; i++) {
              g.undo();
              S.daily?.log.pop();
            }
            S.busy = false;
            renderer.resync();
            refreshHUD();
            setTimeout(() => showHintMove(h.id, [], 'Here is a way through. Tap the glowing koi.'), 250);
          },
        },
        {
          label: 'Keep playing',
          cls: 'ghost',
          onClick: (close) => {
            // the hint was not used: give it back
            save.hints++;
            persist();
            refreshBoosters();
            close();
            if (fromFail) onFail();
          },
        },
      ],
    });
    refreshBoosters();
    return;
  }
  showHintMove(h.id, h.traps, h.reason + (h.traps.length ? ' Avoid the koi circled in red.' : ''));
  refreshBoosters();
}

function showHintMove(id, traps, text) {
  const g = S.game;
  sound.play('hint');
  hapticSeq(['light', 'medium'], 80);
  // a turtle crossing the path right now: say so, the hinted koi is still the right one
  const b = g.blocker(g.fish[id], true);
  if (b && b.id === TURTLE) text = 'Wait for the turtle to pass, then tap the glowing koi.';
  renderer.showHint(id, traps);
  ui.coach(text, boosterBarLift());
  const shown = text;
  setTimeout(() => ui.$('#coach').textContent === shown && ui.hideCoach(), 6500);
}

/** No hints left: earn one with a rewarded ad, or buy some with coins. */
function offerHint(fromFail = false) {
  const canAd = platform.rewardedAvailable();
  const hm = ui.modal({
    title: 'Need a hint?',
    className: 'hint-modal',
    html: `<div class="tip-illus"></div>
      <p>A hint lights up a safe koi to tap, shows its path, and warns you about koi that would trap you.</p>
      <div class="hint-count">${ui.ICONS.bulb}<span>${save.hints || 0} hints left</span></div>`,
    buttons: [
      ...(canAd
        ? [{
            label: 'Watch an ad: +1 hint',
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              track('ad_requested', { format: 'rewarded', placement: 'hint' });
              const ok = await platform.showRewarded('hint');
              if (!ok) return (btn.disabled = false);
              track('ad_shown', { format: 'rewarded', placement: 'hint' });
              save.hints = (save.hints || 0) + 1;
              persist();
              close();
              refreshBoosters();
              useHint(fromFail);
            },
          }]
        : []),
      {
        label: `${HINT_PACK.n} hints for ${HINT_PACK.cost} coins`,
        cls: 'gold',
        disabled: save.coins < HINT_PACK.cost,
        onClick: (close) => {
          if (!spendCoins(HINT_PACK.cost)) return;
          save.hints = (save.hints || 0) + HINT_PACK.n;
          persist();
          close();
          sound.play('purchase');
          ui.setCoins(save.coins, true);
          refreshBoosters();
          useHint(fromFail);
        },
      },
      { label: 'Not now', cls: 'ghost', onClick: (close) => { close(); if (fromFail) onFail(); } },
    ],
  });
  hm.el.querySelector('.tip-illus').replaceWith(illustration('hint'));
}

/** On a tough level, after a failed try or a long pause, the hint button glows a little. */
function nudgeHint(on = true) {
  ui.$('.booster[data-b="hint"]')?.classList.toggle('nudge', on);
}

function refreshHUD() {
  const g = S.game;
  if (!g) return;
  const done = g.fish.length - g.pondCount();
  // slid, not sized: a bar changing width is painted again every frame of its glide (with a koi
  // leaving every few tenths of a second, all through a level); a slide is the graphics chip's alone
  ui.$('#hud-progress').style.transform = `translateX(${(done / g.fish.length) * 100 - 100}%)`;
  ui.setCoins(save.coins);
  refreshBoosters();
}

function refreshBoosters() {
  for (const el of document.querySelectorAll('.booster')) {
    const b = el.dataset.b;
    const badge = el.querySelector('.badge');
    if (b === 'hint') {
      const n = save.hints || 0;
      const ad = n <= 0 && platform.rewardedAvailable();
      badge.innerHTML = n > 0 ? String(n) : ad ? ui.ICONS.ad : '+';
      badge.classList.toggle('plus', n <= 0 && !ad);
      badge.classList.toggle('ad', ad);
      el.disabled = !S.game;
      continue;
    }
    const n = save.boosters[b];
    badge.textContent = n > 0 ? String(n) : '+';
    badge.classList.toggle('plus', n <= 0);
    el.classList.toggle('active', b === 'scoop' && S.scoop);
    const g = S.game;
    el.disabled = !g || (b === 'undo' && !g.canUndo()) || (b === 'slot' && g.holdSize >= MAX_HOLD);
  }
}

// ---------- gameplay ----------

function onBoardTap(x, y) {
  const g = S.game;
  // renderer.intro: the koi have not appeared yet (their pictures are still being painted)
  if (!g || S.busy || g.status !== 'playing' || ui.anyModalOpen() || renderer.intro) return;
  const id = renderer.hitTest(x, y);
  if (id < 0) return;
  renderer.tapRipple(x, y);
  if (S.scoop) return doScoop(id);
  S.lastTapAt = performance.now();
  renderer.wake();
  if (renderer.hint && renderer.hint.id !== id) renderer.clearHint();
  const res = g.tap(id);
  if (res.ok && S.daily) S.daily.log.push(res.events);
  renderer.handle(res.events);
  feedback(res);
  if (res.ok) comboMove(x, y);
  else if (res.reason === 'blocked' || res.reason === 'frozen' || res.reason === 'locked' || res.reason === 'royal') {
    breakCombo(true);
    timePenalty();
  }
  afterMove();
}

/** A screen position (0 = left edge, 1 = right edge) as a stereo position, kept off the extremes. */
function stereo(x) {
  return Number.isFinite(x) ? Math.max(-1, Math.min(1, x * 2 - 1)) * 0.7 : 0;
}

/** Where a pond cell sits in stereo, so a koi on the left is heard on the left. */
function panAt(cell) {
  if (cell == null || cell < 0 || !renderer.W) return 0;
  return stereo(renderer.cellCenter(cell).x / renderer.W);
}

function feedback(res) {
  for (const ev of res.events) {
    const pan = panAt(ev.cell ?? S.game.fish[ev.id]?.cell);
    switch (ev.type) {
      case 'exit':
        sound.play('swim', { dist: ev.dist, dx: DC[ev.dir] || 0 }, pan);
        haptic('light');
        break;
      case 'scoop':
        sound.play('booster');
        haptic('medium');
        break;
      case 'bump':
        sound.play(ev.blockerId === TURTLE ? 'turtle' : 'bump', 0, panAt(S.game.fish[ev.id]?.cell));
        haptic(ev.blockerId === TURTLE ? 'warning' : 'light');
        break;
      case 'locked':
      case 'royal':
        sound.play('locked', 0, pan);
        haptic('light');
        break;
      case 'bloom':
        setTimeout(() => {
          sound.play('bloom', 0, pan);
          hapticSeq(['light', 'medium'], 90);
        }, 350);
        break;
      case 'frozen':
        sound.play('ice', 0, pan);
        haptic('light');
        break;
      case 'thaw':
        setTimeout(() => sound.play('thaw', 0, pan), 150);
        break;
      case 'reveal':
        setTimeout(() => sound.play('reveal', 0, pan), 150);
        break;
      case 'spin':
        setTimeout(() => sound.play('spin'), 120);
        break;
      case 'noRoom':
        sound.play('warn');
        haptic('error');
        renderer.shake(6, 320);
        break;
    }
  }
  if (res.ok && S.game.status === 'playing' && S.game.holdFree() === 1) setTimeout(() => sound.play('warn'), 300);
}

function afterMove() {
  refreshHUD();
  tutorialStep();
  const g = S.game;
  if (g.status === 'won') {
    S.busy = true;
    ui.hideCoach();
    ui.hideHand();
    setTimeout(onWin, renderer.idleDelay() + 500);
  } else if (g.status === 'failed') {
    S.busy = true;
    ui.hideHand();
    setTimeout(onFail, Math.min(1200, renderer.idleDelay()) + 450);
  }
}

function starRowHtml(stars) {
  return `<div class="stars" aria-label="${stars} of 3 stars">${[1, 2, 3].map((i) => `<span class="star ${i <= stars ? 'on' : ''}" style="animation-delay:${0.15 + i * 0.18}s">${ui.ICONS.star}</span>`).join('')}</div>`;
}

/** Stars land one by one with a thump, then the coins count up and fly into the counter. */
function celebrateReward(m, stars, coins, before) {
  for (let i = 1; i <= stars; i++) {
    setTimeout(() => {
      haptic(i === 3 ? 'heavy' : 'medium');
      sound.play('star', i);
    }, (0.15 + i * 0.18) * 1000 + 220);
  }
  ui.setCoins(before);
  const coinEl = m.el.querySelector('#win-coins');
  setTimeout(() => {
    if (!coinEl) return ui.setCoins(save.coins);
    ui.countUp(coinEl, coins, 650);
    const n = Math.min(10, 4 + Math.round(coins / 10));
    if (coins > 0) ui.flyCoins(coinEl, n, (i) => landCoin(i, n));
    else ui.setCoins(save.coins);
  }, 350 + stars * 180);
}

/** A koi that just joined, for win screens and chests. */
function joinedRow(k, text = 'joined your sanctuary') {
  return `<div class="joined r${rarity(k.g)}"><div class="joined-art"></div><div><b>${esc(k.name)}</b> ${text}<small>${varietyName(k.g)} · ${RARITY_NAMES[rarity(k.g)]}</small></div></div>`;
}

function onDailyWin() {
  const d = S.daily;
  const st = save.dailyPond;
  const stars = S.timeAdded ? 1 : starsFor(S.timeLeft / 1000, S.limit);
  const rec = D.recordClear(st, d.day);
  let coins = 0;
  let koi = null;
  if (!rec.already) {
    const c = D.dailyCoins(rec.streak);
    coins = c.base + c.milestone;
    if (save.sanctuary.open) koi = giveKoi(K.dailyGenome(d.day, d.wd), 'daily', `From Daily Pond #${d.day}`, { seen: true });
  }
  const r = { day: d.day, stars, timeLeft: S.timeLeft, tries: d.tries, streak: rec.already ? st.streak : rec.streak, bowls: dailyBowls(), penalties: d.penalties, boosters: S.boostersUsed };
  if (!rec.already) D.saveResult(st, d.day, r);
  const before = save.coins;
  if (coins) addCoins(coins);
  else persist();
  sound.play('win');
  haptic('success');
  platform.gameplayStop();
  platform.happyTime();
  track('daily_complete', {
    day: d.day, stars, tries: d.tries, streak: r.streak, first: !rec.already, boosters: S.boostersUsed, penalties: d.penalties,
    seconds: Math.round((Date.now() - S.startedAt) / 1000), time_left: Math.round(S.timeLeft / 1000),
  });
  if (rec.milestone) ui.confetti();
  const m = dailyWinModal({ r, rec, coins, koi, starRow: starRowHtml(stars), onHome: () => showHome(), onSanctuary: () => openSanctuaryScreen() });
  celebrateReward(m, stars, coins, before);
}

function onWin() {
  if (S.screen !== 'play') return;
  if (S.daily) return onDailyWin();
  const n = S.n;
  // the next level's koi get painted while the player enjoys the win
  if (n < MAX_LEVEL && hasLevel(n + 1)) setTimeout(() => S.screen === 'play' && S.n === n && prewarmLevel(generateLevel(n + 1)), 600);
  const firstClear = n >= save.level;
  // Stars reward speed: a level finished on bonus time ("+20 seconds") earns one star.
  // Untimed tutorial levels count as 3 stars on the map.
  const stars = !S.limit ? 3 : S.timeAdded ? 1 : starsFor(S.timeLeft / 1000, S.limit);
  const newStars = recordStars(n, stars);
  const base = coinsForLevel(n);
  const bonus = firstClear && S.limit && stars > 1 ? Math.round(base * 0.25 * (stars - 1)) : 0;
  // Replays pay only for stars you didn't have before, so the map is worth revisiting.
  const coins = firstClear ? base + bonus : newStars * 10;
  if (firstClear) S.mapHopFrom = n;
  save.level = Math.max(save.level, n + 1);
  save.stats.wins++;
  if (stars) save.stats.stars = (save.stats.stars || 0) + stars;
  // The Koi Sanctuary: it opens at level 5; after that every few first-time clears bring a koi.
  const sanct = save.sanctuary;
  let sanctOpened = false;
  let newKoi = null;
  const meterBefore = sanct.meter;
  if (firstClear && n === SANCT_UNLOCK && !sanct.open) {
    K.openSanctuary(sanct, Date.now(), 0);
    deliverGrantedKoi();
    sanctOpened = true;
  } else if (firstClear && sanct.open && K.addMeter(sanct, 1)) {
    newKoi = giveKoi(randomGenome(K.freshSeed()), 'level', `Earned on level ${n}`, { seen: true });
  }
  const before = save.coins;
  addCoins(coins);
  S.sessionWins++;
  S.winsSinceAd++;
  sound.play('win');
  haptic('success');
  platform.gameplayStop();
  platform.happyTime();
  track('level_complete', {
    level: n, moves: S.game.moves, boosters: S.boostersUsed, seconds: Math.round((Date.now() - S.startedAt) / 1000),
    stars, time_left: Math.round(S.timeLeft / 1000), best_combo: S.bestCombo, replay: !firstClear,
  });

  const tier = levelTier(n);
  const pondDone = firstClear && n % PER_POND === 0;
  const tw = TWISTS[S.level.twist];
  const title = pondDone ? 'Pond complete!' : tier === 'superhard' ? (tw ? `${tw.name}, conquered!` : 'Super hard, conquered!') : tier === 'hard' ? (tw ? `${tw.name}, cleared!` : 'Hard level cleared!') : stars === 3 && S.limit ? 'Lightning fast!' : ['Pond cleared!', 'Lovely!', 'Serene!', 'Beautiful!'][n % 4];
  const canDouble = coins > 0 && platform.rewardedAvailable();
  let claimed = false;
  const starRow = starRowHtml(stars);
  const sanctRow = sanctOpened
    ? `<div class="joined sanct-open"><div class="joined-art"></div><div><b>Your Koi Sanctuary is open!</b><small>Two koi are waiting. Every ${K.LEVELS_PER_EGG} levels you clear brings another.</small></div></div>`
    : newKoi
      ? joinedRow(newKoi)
      : firstClear && sanct.open
        ? `<div class="egg-meter"><span class="em-egg">🥚</span><span class="em-body"><span class="em-bar"><i style="width:${(meterBefore / K.LEVELS_PER_EGG) * 100}%" data-to="${(sanct.meter / K.LEVELS_PER_EGG) * 100}"></i></span><small>${K.LEVELS_PER_EGG - sanct.meter === 1 ? 'A new koi after your next level' : `${K.LEVELS_PER_EGG - sanct.meter} more levels to a new koi`}</small></span></div>`
        : '';
  const sub = !S.limit
    ? '<div class="time-left">Every koi is home.</div>'
    : `<div class="time-left">${S.timeAdded ? 'Cleared on bonus time' : `Cleared with ${fmtTime(S.timeLeft)} left`}</div>`;
  const note = bonus
    ? `<div class="bonus">includes +${bonus} speed bonus</div>`
    : !firstClear
      ? `<div class="${newStars ? 'bonus' : 'time-left'}">${newStars ? `${newStars} new star${newStars > 1 ? 's' : ''}!` : 'Replay for more stars to earn coins'}</div>`
      : S.limit && stars < 3 ? '<div class="time-left">Finish faster for more stars and bonus coins</div>' : '';
  const goNext = (close) => {
    close();
    if (pondDone) return pondCompleteModal(pondOf(n), () => nextLevel(n + 1));
    nextLevel(n + 1);
  };
  const m = ui.modal({
    title,
    className: 'win' + (pondDone ? ' big-win' : ''),
    dismissible: false,
    html: `${starRow}${sub}<div class="reward-coins"><span class="coin"></span><span id="win-coins">+0</span></div>${note}${sanctRow}`,
    buttons: [
      ...(sanctOpened ? [{ label: 'Visit your sanctuary', cls: 'primary shine', icon: 'koi', onClick: (close) => { close(); openSanctuaryScreen(); } }] : []),
      ...(canDouble
        ? [{
            label: `Double it: +${coins}`,
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              track('ad_requested', { format: 'rewarded', placement: 'double_coins' });
              const ok = await platform.showRewarded('double_coins');
              if (ok && !claimed) {
                claimed = true;
                const was = save.coins;
                addCoins(coins);
                ui.setCoins(was);
                sound.play('coin');
                ui.countUp(document.getElementById('win-coins'), coins * 2, 500);
                ui.flyCoins(document.getElementById('win-coins'), 8, (i) => landCoin(i, 8));
                btn.querySelector('span').textContent = 'Doubled!';
                track('ad_shown', { format: 'rewarded', placement: 'double_coins' });
              } else if (!ok) btn.disabled = false;
            },
          }]
        : []),
      pondDone
        ? { label: 'Open the chest', cls: 'primary shine', icon: 'gift', onClick: goNext }
        : n < MAX_LEVEL
          ? { label: 'Next level', cls: sanctOpened ? '' : 'primary shine', icon: 'play', onClick: goNext }
          : { label: 'Level map', cls: 'primary', icon: 'map', onClick: (close) => { close(); openMap(); } },
      ...(n < MAX_LEVEL || pondDone ? [{ label: 'Level map', cls: 'ghost', icon: 'map', onClick: (close) => { close(); openMap(); } }] : []),
    ],
  });
  celebrateReward(m, stars, coins, before);
  const art = m.el.querySelector('.joined-art');
  const shown = sanctOpened ? sanct.koi[1] : newKoi;
  if (art && shown) art.append(portrait(shown.g, 96, 52));
  const bar = m.el.querySelector('.em-bar i');
  if (bar) setTimeout(() => (bar.style.width = bar.dataset.to + '%'), 900);
  if (newKoi || sanctOpened) {
    setTimeout(() => {
      sound.play('reveal');
      hapticSeq(rarity((newKoi || sanct.koi[1]).g) >= 2 ? ['medium', 'heavy', 'success'] : ['light', 'success'], 110);
      if (newKoi && rarity(newKoi.g) >= 2) ui.confetti(50);
    }, 1300);
  }
}

function landCoin(i, count) {
  // each coin of the tally lands a little higher; the last one clinks with a bell
  sound.play(i === count - 1 ? 'coin' : 'coinLand', count > 1 ? i / (count - 1) : 0);
  haptic(i === count - 1 ? 'light' : 'tick');
  if (i === count - 1) ui.setCoins(save.coins, true);
}

/** Chest at the end of a pond: coins and a booster of each kind, with a party. */
function pondCompleteModal(p, after) {
  const reward = pondReward(p);
  const claimedAlready = save.pondsClaimed.includes(p);
  let chestKoi = null;
  if (!claimedAlready) {
    save.pondsClaimed.push(p);
    grant({ coins: reward.coins, boosters: reward.boosters, hints: reward.hints });
    // Chests hold a special koi: much better odds of a rare pattern, a metallic sheen or butterfly fins.
    if (save.sanctuary.open) chestKoi = giveKoi(randomGenome(K.freshSeed(), { rare: 0.25, metallic: 0.3, butterfly: 0.2 }), 'chest', `Found in the ${PONDS[p].name} chest`, { seen: true });
  }
  renderer.celebrate();
  ui.confetti();
  sound.play('win');
  hapticSeq(['heavy', 'medium', 'medium', 'success'], 110);
  const pond = PONDS[p];
  const nextPond = PONDS[p + 1];
  const m = ui.modal({
    title: `${pond.name} cleared!`,
    className: 'chest-modal',
    dismissible: false,
    html: `<div class="chest-open"><span class="chest-glow"></span><span class="chest-lid"></span><span class="chest-box"></span></div>
      <div class="reward-coins"><span class="coin"></span><span id="chest-coins">+0</span></div>
      <div class="bonus">+${reward.boosters} of every booster · +${reward.hints} hints</div>
      ${chestKoi ? joinedRow(chestKoi, 'was in the chest!') : ''}
      ${nextPond ? `<p>Next up: <b>${nextPond.icon} ${nextPond.name}</b></p>` : '<p>You cleared every pond!</p>'}`,
    buttons: [{ label: nextPond ? `Go to ${nextPond.name}` : 'Wonderful', cls: 'primary shine', icon: 'play', onClick: (close) => { close(); after?.(); } }],
  });
  if (chestKoi) m.el.querySelector('.joined-art').append(portrait(chestKoi.g, 96, 52));
  const before = save.coins - (claimedAlready ? 0 : reward.coins);
  ui.setCoins(before);
  setTimeout(() => {
    const el = m.el.querySelector('#chest-coins');
    ui.countUp(el, reward.coins, 800);
    ui.flyCoins(el, 10, (i) => landCoin(i, 10));
  }, 700);
  refreshBoosters();
  track('pond_complete', { pond: p + 1 });
}

function allClearedModal() {
  renderer.celebrate();
  ui.confetti(110);
  hapticSeq(['heavy', 'heavy', 'success'], 150);
  ui.modal({
    title: 'Every pond cleared!',
    className: 'win big-win',
    html: `<p>You finished all ${MAX_LEVEL} levels. Amazing!</p><p>New ponds are on their way in an update. Until then, earn 3 stars on every level from the map.</p>`,
    buttons: [{ label: 'Open the map', cls: 'primary', icon: 'map', onClick: (close) => { close(); openMap(); } }],
  });
}

async function nextLevel(n) {
  await maybeInterstitial(n - 1);
  if (n > MAX_LEVEL) return allClearedModal();
  if (await maybeStarterOffer(n - 1)) return;
  startLevel(n);
}

async function maybeInterstitial(completed) {
  if (save.noAds || completed < 10) return;
  if (S.winsSinceAd < 2 || S.sessionWins < 2) return;
  if (Date.now() - S.lastInterstitial < 120000) return;
  S.winsSinceAd = 0;
  S.lastInterstitial = Date.now();
  track('ad_shown', { format: 'interstitial', placement: 'level_end' });
  await platform.showInterstitial('level_end');
}

function maybeStarterOffer(completed) {
  if (completed < 10 || save.starterOffered || save.starterBought || !platform.iapAvailable()) return Promise.resolve(false);
  save.starterOffered = true;
  save.starterOfferedAt = Date.now();
  persist();
  track('iap_view', { sku: 'starter_pack', placement: 'auto' });
  return new Promise((resolve) => {
    ui.modal({
      title: 'Welcome gift',
      className: 'offer',
      html: `<p>A one-time starter pack for new koi keepers.</p>
        <div class="shop-item featured"><div class="si-ico">${ui.ICONS.gift}</div><div class="si-text">
        <div class="si-title">Starter Pack</div><div class="si-sub">No ads, 1,000 coins, and 3 of every booster</div></div></div>
        <p class="offer-timer">Available for ${STARTER_HOURS / 24} days, in the shop</p>`,
      buttons: [
        { label: `Get it for ${platform.price('starter_pack')}`, cls: 'gold', onClick: async (close) => { close(); await platform.purchase('starter_pack'); resolve(false); startLevel(completed + 1); } },
        { label: 'Maybe later', cls: 'ghost', onClick: (close) => { close(); resolve(false); startLevel(completed + 1); } },
      ],
      onClose: (r) => {
        if (r === 'dismiss') {
          resolve(false);
          startLevel(completed + 1);
        }
      },
    });
  }).then(() => true);
}

function onFail() {
  if (S.screen !== 'play') return;
  const g = S.game;
  sound.play('fail');
  haptic('error');
  save.stats.fails++;
  persist();
  track('level_fail', { level: S.n, reason: g.failReason, moves: g.moves });
  const canAd = platform.rewardedAvailable() && S.adContinues < 2;
  if (g.failReason === 'time') return timeUpModal(canAd);
  if (g.failReason === 'jammed') return jamModal(canAd);
  const title = g.failReason === 'full' ? 'Out of space!' : 'No moves left!';
  const text = g.failReason === 'full' ? 'Every waiting spot is taken.' : 'The waiting spots are full and no free koi matches a bowl.';
  ui.modal({
    title,
    dismissible: false,
    html: `<p>${text}</p><p>Keep going with 2 extra spots?</p>`,
    buttons: [
      ...(canAd
        ? [{
            label: '+2 spots',
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              track('ad_requested', { format: 'rewarded', placement: 'continue' });
              const ok = await platform.showRewarded('continue');
              if (ok) {
                close();
                S.adContinues++;
                track('ad_shown', { format: 'rewarded', placement: 'continue' });
                continueLevel('ad');
              } else btn.disabled = false;
            },
          }]
        : []),
      {
        label: `+2 spots for ${CONTINUE_COST} coins`,
        cls: 'gold',
        disabled: save.coins < CONTINUE_COST,
        onClick: (close) => {
          if (!spendCoins(CONTINUE_COST)) return;
          close();
          continueLevel('coins');
        },
      },
      ...undoButton(),
      ...hintButton(),
      { label: 'Try again', cls: 'ghost', icon: 'restart', onClick: (close) => { close(); restart(); } },
    ],
  });
}

/** Fail screens: rewind to a position that can still be won and show the way (uses a hint). */
function hintButton() {
  if (!S.game.canUndo()) return [];
  const n = save.hints || 0;
  return [{
    label: n > 0 ? `Rewind with a hint (${n} left)` : 'Rewind with a hint',
    icon: 'bulb',
    onClick: (close) => {
      close();
      // undo the losing move first so the solver looks at a live position
      const g = S.game;
      if (g.status === 'failed') {
        g.undo();
        S.daily?.log.pop();
        S.busy = false;
        renderer.resync();
        refreshHUD();
        if (n > 0) {
          // that rewind is part of the hint; findHint rewinds further if needed
          useHint(true);
        } else offerHint(true);
      }
    },
  }];
}

function undoButton() {
  if (!S.game.canUndo()) return [];
  return [{
    label: save.boosters.undo > 0 ? `Undo last move (${save.boosters.undo} left)` : `Undo last move · ${BOOSTER_COST.undo} coins`,
    disabled: save.boosters.undo <= 0 && save.coins < BOOSTER_COST.undo,
    onClick: (close) => {
      if (save.boosters.undo > 0) save.boosters.undo--;
      else if (!spendCoins(BOOSTER_COST.undo)) return;
      persist();
      close();
      S.game.undo();
      S.daily?.log.pop();
      renderer.resync();
      S.busy = false;
      S.boostersUsed++;
      track('booster_used', { type: 'undo', from: 'fail' });
      refreshHUD();
    },
  }];
}

/** Every koi left in the pond is blocked: scoop one out, undo, or start over. */
function jamModal(canAd) {
  const cost = BOOSTER_COST.scoop;
  const have = save.boosters.scoop;
  const scoopNow = (close) => {
    close();
    S.game.unjam();
    S.busy = false;
    applyBooster('scoop');
  };
  ui.modal({
    title: 'Pond jammed!',
    dismissible: false,
    html: '<p>No koi can swim out: every one is blocked.</p><p>Scoop one out to keep going?</p>',
    buttons: [
      ...(canAd && have <= 0
        ? [{
            label: 'Scoop a koi',
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              track('ad_requested', { format: 'rewarded', placement: 'continue_jam' });
              const ok = await platform.showRewarded('continue_jam');
              if (ok) {
                S.adContinues++;
                save.boosters.scoop++;
                persist();
                track('ad_shown', { format: 'rewarded', placement: 'continue_jam' });
                scoopNow(close);
              } else btn.disabled = false;
            },
          }]
        : []),
      {
        label: have > 0 ? `Scoop a koi (${have} left)` : `Scoop a koi · ${cost} coins`,
        cls: 'gold',
        disabled: have <= 0 && save.coins < cost,
        onClick: (close) => {
          if (save.boosters.scoop <= 0) {
            if (!spendCoins(cost)) return;
            save.boosters.scoop++;
            persist();
            ui.setCoins(save.coins, true);
          }
          scoopNow(close);
        },
      },
      ...undoButton(),
      { label: 'Try again', cls: 'ghost', icon: 'restart', onClick: (close) => { close(); restart(); } },
    ],
  });
}

function timeUpModal(canAd) {
  const g = S.game;
  const left = g.pondCount();
  const secs = CONTINUE_MS / 1000;
  ui.modal({
    title: "Time's up!",
    dismissible: false,
    html: `<p>${left === 1 ? 'Just 1 koi' : `${left} koi`} still in the pond.</p><p>Keep going with ${secs} more seconds?</p>`,
    buttons: [
      ...(canAd
        ? [{
            label: `+${secs} seconds`,
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              track('ad_requested', { format: 'rewarded', placement: 'continue_time' });
              const ok = await platform.showRewarded('continue_time');
              if (ok) {
                close();
                S.adContinues++;
                track('ad_shown', { format: 'rewarded', placement: 'continue_time' });
                continueTime('ad');
              } else btn.disabled = false;
            },
          }]
        : []),
      {
        label: `+${secs} seconds for ${CONTINUE_COST} coins`,
        cls: 'gold',
        disabled: save.coins < CONTINUE_COST,
        onClick: (close) => {
          if (!spendCoins(CONTINUE_COST)) return;
          close();
          ui.setCoins(save.coins, true);
          continueTime('coins');
        },
      },
      { label: 'Try again', cls: 'ghost', icon: 'restart', onClick: (close) => { close(); restart(); } },
    ],
  });
}

function continueTime(kind) {
  if (!S.game.revive()) return;
  S.timeLeft += CONTINUE_MS;
  S.timeAdded = true;
  S.busy = false;
  renderClock();
  timePop(`+${CONTINUE_MS / 1000}s`, true);
  sound.play('booster');
  track('continue', { type: kind, level: S.n, reason: 'time' });
  refreshHUD();
}

function continueLevel(kind) {
  const res = S.game.addSlots(2);
  renderer.handle(res.events);
  S.busy = false;
  sound.play('booster');
  track('continue', { type: kind, level: S.n });
  refreshHUD();
}

// ---------- boosters ----------

function onBooster(b) {
  const g = S.game;
  if (!g || S.busy || g.status !== 'playing') return;
  sound.play('click');
  if (b === 'scoop' && S.scoop) {
    exitScoop(true);
    return;
  }
  if (b === 'hint') return useHint();
  if (b === 'undo' && !g.canUndo()) return ui.toast('Nothing to undo yet');
  if (b === 'slot' && g.holdSize >= MAX_HOLD) return ui.toast('The waiting stream is already at its longest');
  if (save.boosters[b] <= 0) return offerBooster(b);
  applyBooster(b);
}

function applyBooster(b) {
  const g = S.game;
  if (b === 'scoop') {
    S.scoop = true;
    renderer.scoopMode = true;
    ui.coach(`${TAP} any koi to scoop it out. ${TAP} Scoop again to cancel.`, boosterBarLift());
    refreshBoosters();
    return;
  }
  save.boosters[b]--;
  persist();
  S.boostersUsed++;
  track('booster_used', { type: b, level: S.n });
  sound.play('booster');
  if (b === 'undo') {
    g.undo();
    S.daily?.log.pop();
    renderer.resync();
  } else if (b === 'slot') {
    renderer.handle(g.addSlots(1).events);
  }
  refreshHUD();
}

function doScoop(id) {
  const g = S.game;
  const res = g.scoop(id);
  if (!res.ok) {
    ui.toast('No room for that koi right now');
    sound.play('bump');
    return;
  }
  if (S.daily) S.daily.log.push(res.events);
  save.boosters.scoop--;
  persist();
  S.boostersUsed++;
  track('booster_used', { type: 'scoop', level: S.n });
  exitScoop();
  renderer.handle(res.events);
  feedback(res);
  afterMove();
}

function exitScoop(cancelled = false) {
  S.scoop = false;
  renderer.scoopMode = false;
  ui.hideCoach();
  refreshBoosters();
  // Cancelling a scoop in a jammed pond brings the jam screen back.
  if (cancelled && S.game && S.game.checkJam()) afterMove();
}

function offerBooster(b) {
  const cost = BOOSTER_COST[b];
  ui.modal({
    title: `Get ${BOOSTER_NAMES[b]}`,
    html: `<p>${BOOSTER_HELP[b]}</p>`,
    buttons: [
      ...(platform.rewardedAvailable()
        ? [{
            label: 'Watch an ad: +1',
            cls: 'reward',
            icon: 'ad',
            onClick: async (close, btn) => {
              btn.disabled = true;
              const ok = await platform.showRewarded('booster_' + b);
              if (ok) {
                save.boosters[b]++;
                persist();
                close();
                track('ad_shown', { format: 'rewarded', placement: 'booster_' + b });
                refreshBoosters();
                applyBooster(b);
              } else btn.disabled = false;
            },
          }]
        : []),
      {
        label: `Buy 1 for ${cost} coins`,
        cls: 'gold',
        disabled: save.coins < cost,
        onClick: (close) => {
          if (!spendCoins(cost)) return;
          save.boosters[b]++;
          persist();
          close();
          ui.setCoins(save.coins, true);
          applyBooster(b);
        },
      },
      { label: 'Not now', cls: 'ghost' },
    ],
  });
}

// ---------- tutorial ----------

function startTutorial(n) {
  if (n !== 4) ui.hideCoach();
  ui.hideHand();
  S.tutorial = n <= 3 ? { n, holdShown: false } : null;
  if (S.tutorial) setTimeout(tutorialStep, 900);
}

function coachTop() {
  return undefined; // default spot: bottom of the screen, where boosters live once unlocked
}

function pointAtBestFish() {
  const g = S.game;
  const free = g.freeFish();
  const pick = free.find((f) => g.bowlSlotFor(f.color) >= 0) || free[0];
  if (!pick) return ui.hideHand();
  const p = renderer.cellCenter(pick.cell);
  ui.hand(p.x, p.y);
}

function boosterBarLift() {
  return window.innerHeight - ui.$('#boosters').getBoundingClientRect().top + 8;
}

function tutorialStep() {
  const t = S.tutorial;
  const g = S.game;
  if (!t || !g || S.screen !== 'play') return;
  if (g.status !== 'playing') {
    ui.hideHand();
    return;
  }
  if (t.n === 1) {
    if (g.moves === 0) {
      ui.coach(`${TAP} a koi to help it swim out of the pond`, coachTop());
      pointAtBestFish();
    } else if (g.moves < 3) {
      ui.coach('Each koi swims to the bowl of its color', coachTop());
      pointAtBestFish();
    }
  } else if (t.n === 2) {
    if (g.moves === 0) {
      ui.coach('A koi can only swim if nothing blocks its way', coachTop());
      pointAtBestFish();
    } else if (g.moves === 1) {
      ui.hideHand();
      ui.coach('Look for free koi that match a bowl', coachTop());
    } else ui.hideCoach();
  } else if (t.n === 3) {
    const waiting = g.hold.some((h) => h >= 0);
    if (waiting && !t.holdShown) {
      t.holdShown = true;
      ui.coach("No bowl for this color yet, so it waits here. Don't let the waiting spots fill up!", coachTop());
      setTimeout(() => S.tutorial === t && ui.hideCoach(), 4500);
    } else if (g.moves === 0) {
      ui.coach('Check the NEXT bowls to plan ahead', coachTop());
    } else if (!waiting && !t.holdShown && g.moves > 1) ui.hideCoach();
  }
}

/** Feature tips, one after another. The level clock waits while a tip is open. */
function showTips(kinds) {
  const [kind, ...rest] = kinds;
  if (!kind) return;
  const tips = {
    timer: ['Beat the clock', `Clear the pond before time runs out. Tapping a blocked or frozen koi costs ${penaltyFor(S.level)} seconds, so look before you tap. Finish fast for 3 stars and bonus coins!`],
    turtle: ['Turtles', 'A turtle paddles back and forth along its lane. Koi can cross the lane, but not while the turtle is in the way, so time your move!'],
    lotus: ['Lotus buds', 'A lotus bud holds its koi until a bowl of the bud\'s color is filled. Fill that bowl first and the bud blooms.'],
    stones: ['Stones', "Stones never move. Koi can't swim through them, so plan around them."],
    ice: ['Frozen koi', 'Ice melts a little each time another koi leaves the pond. The number shows how many more need to leave.'],
    mystery: ['Mystery koi', 'Their color stays hidden until nothing blocks their way.'],
    royal: ['Royal koi', 'A royal koi only swims straight into a bowl of its own color, never onto a lily pad. Its crown lights up when its bowl is ready. Until then it stays put, and so do the koi behind it.'],
    spinner: ['Spinner koi', 'Spinner koi turn a quarter turn clockwise every time another koi leaves the pond. Free each one while it faces an open way out, or the pond can jam!'],
    combo: ['Speed combos', `Make quick moves back to back to build a combo: ×${COMBO_TIERS[0].at} is Quick!, ×${COMBO_TIERS[1].at} Speedy!, and it only gets bigger. From ×${COMBO_TIERS[1].at}, every new level of combo adds time to the clock. Pause too long or ${MOUSE ? 'click' : 'tap'} a blocked koi and the combo ends.`],
  };
  const [title, text] = tips[kind];
  save.seenTips[kind] = true;
  persist();
  const m = ui.modal({
    title,
    html: `<div class="tip-illus"></div><p>${text}</p>`,
    buttons: [{ label: 'Got it', cls: 'primary' }],
    onClose: () => rest.length && setTimeout(() => S.screen === 'play' && showTips(rest), 250),
  });
  m.el.querySelector('.tip-illus').replaceWith(illustration(kind));
}

/** Small picture for feature tips, drawn with the same art as the game. */
function illustration(kind) {
  if (kind === 'timer' || kind === 'combo') {
    const d = document.createElement('div');
    d.className = 'tip-clock';
    d.innerHTML = kind === 'timer'
      ? `${ui.ICONS.clock}<span>${fmtTime(S.limit * 1000)}</span>`
      : `<span class="tip-combo">×${COMBO_TIERS[2].at}</span><span>+${COMBO_TIERS[2].bonus}s</span>`;
    return d;
  }
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = 220 * dpr;
  c.height = 90 * dpr;
  c.style.width = '220px';
  c.style.height = '90px';
  c.className = 'illus';
  const ctx = c.getContext('2d', PAGE_2D);
  // its koi and stones are painted for it, in memory (see pictureCache)
  const pics = pictureCache(true);
  withPictures(pics, () => paintIllustration(ctx, kind, dpr));
  setTimeout(() => dropPictures(pics), 1000);
  return c;
}

function paintIllustration(ctx, kind, dpr) {
  ctx.scale(dpr, dpr);
  // a little patch of pond: deeper toward the bottom, with soft light
  const wg = ctx.createLinearGradient(0, 0, 0, 90);
  wg.addColorStop(0, '#6cc9cc');
  wg.addColorStop(1, '#2f8f9b');
  ctx.fillStyle = wg;
  ctx.fillRect(0, 0, 220, 90);
  for (const [lx, ly, lr] of [[40, 20, 50], [170, 70, 60], [120, 10, 40]]) {
    const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
    lg.addColorStop(0, 'rgba(255,255,255,.16)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, 220, 90);
  }
  if (kind === 'hint') {
    ctx.fillStyle = 'rgba(255,236,150,.9)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(110 + i * 26, 45, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const gr = ctx.createRadialGradient(80, 45, 10, 80, 45, 44);
    gr.addColorStop(0, 'rgba(255,224,110,.5)');
    gr.addColorStop(1, 'rgba(255,224,110,0)');
    ctx.fillStyle = gr;
    ctx.fillRect(30, 0, 100, 90);
    drawKoi(ctx, 80, 45, 58, 0, 2, { seed: 4 });
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255,200,60,.9)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(80, 45, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawKoi(ctx, 30, 45, 40, Math.PI / 2, 0, { seed: 2 });
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,90,90,.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(30, 45, 23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (kind === 'stones') {
    drawKoi(ctx, 60, 45, 62, 0, 0, { seed: 3 });
    drawStone(ctx, 140, 45, 66, 5);
  } else if (kind === 'ice') {
    drawKoi(ctx, 110, 45, 62, 0, 4, { seed: 5 });
    drawIce(ctx, 110, 45, 70, 3, 0);
  } else if (kind === 'turtle') {
    ctx.fillStyle = 'rgba(0,40,60,.18)';
    ctx.fillRect(0, 30, 220, 30);
    drawTurtle(ctx, 70, 45, 56, 0, 0.3);
    drawKoi(ctx, 160, 22, 50, Math.PI / 2, 1, { seed: 3 });
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(104, 37);
    ctx.lineTo(122, 45);
    ctx.lineTo(104, 53);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'lotus') {
    drawKoi(ctx, 70, 45, 60, 0, 2, { seed: 4 });
    drawLotus(ctx, 70, 45, 64, 4, 0, 0);
    drawLotus(ctx, 160, 45, 64, 4, 1, 0);
  } else if (kind === 'royal') {
    // waiting (dim crown) and ready (lit crown, its bowl beside it)
    drawKoi(ctx, 58, 45, 60, 0, 3, { seed: 4 });
    drawCrown(ctx, 58 + 19, 45 - 20, 22, false);
    drawKoi(ctx, 162, 45, 60, 0, 3, { seed: 4 });
    drawCrown(ctx, 162 + 19, 45 - 20, 22, true);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(100, 36);
    ctx.lineTo(118, 45);
    ctx.lineTo(100, 54);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'spinner') {
    drawKoi(ctx, 58, 45, 58, -Math.PI / 2, 5, { seed: 4 });
    drawSpin(ctx, 58, 45, 70, 0);
    drawKoi(ctx, 162, 45, 58, 0, 5, { seed: 4 });
    drawSpin(ctx, 162, 45, 70, 0);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(100, 36);
    ctx.lineTo(118, 45);
    ctx.lineTo(100, 54);
    ctx.closePath();
    ctx.fill();
  } else {
    drawKoi(ctx, 70, 45, 62, 0, 0, { seed: 2, mystery: true });
    drawKoi(ctx, 155, 45, 62, 0, 5, { seed: 2 });
  }
}

// ---------- menus ----------

function openMenu() {
  sound.play('click');
  ui.modal({
    title: S.daily ? `Daily Pond #${S.daily.day}` : `Level ${S.n}`,
    buttons: [
      { label: 'Resume', cls: 'primary', icon: 'play' },
      { label: 'Restart level', icon: 'restart', onClick: (close) => { close(); restart(); } },
      { label: 'Settings', icon: 'gear', onClick: (close) => { close(); openSettings(); } },
      { label: 'Home', icon: 'home', cls: 'ghost', onClick: (close) => { close(); platform.gameplayStop(); showHome(); } },
    ],
  });
}

function settingsHtml() {
  const rows = [
    ['sfx', 'Sound effects'],
    ['music', 'Music'],
    ['ambience', 'Nature sounds'],
    ['haptics', 'Vibration'],
    ['colorblind', 'Colorblind symbols'],
  ];
  return `<div class="settings-list">${rows
      .map(([k, label]) => `<button class="toggle" data-k="${k}"><span>${label}</span><span class="switch" role="switch" aria-checked="${!!save.settings[k]}"></span></button>`)
      .join('')}</div>
      <div class="links">
        <a href="${CONFIG.privacyPolicyUrl}" target="_blank" rel="noopener">Privacy policy</a>
        ${platform.hasPrivacyOptions() ? '<button data-act="privacy">Privacy choices</button>' : ''}
        ${platform.canRestore() ? '<button data-act="restore">Restore purchases</button>' : ''}
        <button data-act="reset">Reset progress</button>
      </div>
      <div class="version">Koi Rush v${CONFIG.version} · ${platform.name}</div>`;
}

function openSettings() {
  sound.play('click');
  const m = ui.modal({ title: 'Settings', className: 'sheet', html: settingsHtml() });
  for (const el of m.el.querySelectorAll('.toggle')) {
    el.onclick = () => {
      const k = el.dataset.k;
      save.settings[k] = !save.settings[k];
      persist();
      el.querySelector('.switch').setAttribute('aria-checked', String(save.settings[k]));
      applySettings();
      if ((k === 'music' && save.settings.music) || (k === 'ambience' && save.settings.ambience)) sound.unlock();
      sound.play('click');
    };
  }
  m.el.querySelector('[data-act="privacy"]')?.addEventListener('click', () => platform.showPrivacyOptions());
  m.el.querySelector('[data-act="restore"]')?.addEventListener('click', async () => {
    await platform.restore();
    ui.toast('Purchases restored');
  });
  m.el.querySelector('[data-act="reset"]').addEventListener('click', async () => {
    if (await ui.confirm('Reset progress?', 'This erases your level, coins, boosters and ponds on this device. Purchases can be restored.', 'Reset')) {
      resetSave();
      m.close();
      applySettings();
      applyTheme(save.theme);
      showHome();
    }
  });
}

/**
 * Live koi on small canvases (the Style and Shop previews), swimming in place. They are drawn
 * from pictures of their own (freed when the panel closes), painted once the panel has arrived and
 * a few at a time, and only for canvases on screen (a hidden tab or a card scrolled away costs
 * nothing). koiOf(canvas) lists its koi: { x, y, size, angle, color, seed, skin, speed, offset }.
 * Returns { stop() }.
 */
function koiPreviews(m, canvases, koiOf, cache) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const items = canvases.map((c) => {
    const w = Number(c.getAttribute('width'));
    const h = Number(c.getAttribute('height'));
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const koi = koiOf(c).map((k) => ({ ...k, opts: { base: k.base || k.size, dpr, seed: k.seed, skin: k.skin, swim: true } }));
    return { c, ctx: c.getContext('2d', PAGE_2D), w, h, koi, warm: false, seen: false };
  });
  let raf = 0;
  let live = true;
  let arrived = false;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const it = items.find((i) => i.c === e.target);
        if (it) it.seen = e.isIntersecting;
      }
      kick();
    },
    { root: m.el },
  );
  for (const it of items) io.observe(it.c);
  const kick = () => {
    if (!raf && live && arrived) raf = requestAnimationFrame(frame);
  };
  let drawn = 0;
  const frame = (now) => {
    raf = 0;
    if (!live || !m.el.isConnected) return;
    // at most 60 pictures a second, like the pond (a 120 Hz screen draws every other frame)
    if (now - drawn < FRAME_MIN_MS) {
      raf = requestAnimationFrame(frame);
      return;
    }
    drawn = now;
    const t0 = performance.now();
    let more = false;
    withPictures(cache, () => {
      for (const it of items) {
        if (!it.seen) continue;
        more = true;
        if (!it.warm) {
          // a few koi's pictures per frame, so a tab or a scroll never stalls
          if (performance.now() - t0 > 6) continue;
          for (const k of it.koi) warmKoi(k.color, k.opts);
          it.warm = true;
        }
        const ctx = it.ctx;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, it.w, it.h);
        for (const k of it.koi) {
          k.opts.phase = now / k.speed + k.offset;
          k.opts.time = now;
          drawKoi(ctx, k.x, k.y, k.size, k.angle + Math.sin(now / (k.speed * 6.2)) * 0.15, k.color, k.opts);
        }
      }
    });
    if (more) raf = requestAnimationFrame(frame);
  };
  // the panel glides in first; the koi start swimming once it has arrived
  m.opened.then(() => {
    arrived = true;
    kick();
  });
  return {
    stop() {
      live = false;
      cancelAnimationFrame(raf);
      io.disconnect();
    },
  };
}

function shopHtml(iap) {
  const items = [];
  if (iap) {
    if (!save.skins.includes('royal')) {
      items.push(`<div class="shop-section">Exclusive</div>`, `<div class="shop-item royal"><div class="royal-art"><canvas class="royal-prev" width="74" height="50" style="background:linear-gradient(${THEMES.royal.water[0]},${THEMES.royal.water[1]})"></canvas></div><div class="si-text"><div class="si-title">Royal Pond <span class="si-tag">New</span></div><div class="si-sub">Exclusive scene, golden koi skin and 1,500 coins</div></div><button class="btn gold" data-sku="royal_pond">${platform.price('royal_pond')}</button></div>`);
    }
    const starterLeft = save.starterOfferedAt ? save.starterOfferedAt + STARTER_HOURS * 3600e3 - Date.now() : 0;
    if (!save.starterBought && save.level > 10 && starterLeft > 0) {
      const h = Math.ceil(starterLeft / 3600e3);
      items.push(`<div class="shop-section">Special · ends in ${h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h`}</div>`, shopRow('starter_pack', ui.ICONS.gift, 'Starter Pack', 'No ads, 1,000 coins, 3 of every booster', platform.price('starter_pack'), 'gold', true));
    }
    if (!save.noAds) items.push(shopRow('remove_ads', ui.ICONS.noads, 'Remove ads', 'No ads between levels, plus Kin: a golden butterfly koi for your sanctuary. Optional reward videos stay.', platform.price('remove_ads'), 'primary'));
    items.push(`<div class="shop-section">Coins</div>`);
    CONFIG.products.filter((x) => x.type === 'consumable').forEach((p, i) => {
      // bigger packs show a bigger pile of coins
      const pile = `<span class="coin-pile p${Math.min(3, i + 1)}">${'<span class="coin"></span>'.repeat(Math.min(3, i + 1))}</span>`;
      items.push(shopRow(p.sku, pile, `${p.grant.coins.toLocaleString()} coins${p.tag ? `<span class="si-tag">${p.tag}</span>` : ''}`, '', platform.price(p.sku), 'primary'));
    });
  }
  if (platform.rewardedAvailable()) {
    const left = adCoinsLeft();
    items.push(`<div class="shop-section">Free</div>`, `<div class="shop-item"><div class="si-ico">${ui.ICONS.ad}</div><div class="si-text"><div class="si-title">${AD_COINS} free coins</div><div class="si-sub">Watch a short video (${left} left today)</div></div><button class="btn reward" data-adcoins ${left ? '' : 'disabled'}>Watch</button></div>`,
      `<div class="shop-item"><div class="si-ico hint-ico">${ui.ICONS.bulb}</div><div class="si-text"><div class="si-title">Free hint</div><div class="si-sub">Watch a short video for a hint (have ${save.hints || 0})</div></div><button class="btn reward" data-adhint>Watch</button></div>`);
  }
  items.push(`<div class="shop-section">Boosters</div>`);
  items.push(`<div class="shop-item"><div class="si-ico hint-ico">${ui.ICONS.bulb}</div><div class="si-text"><div class="si-title">${HINT_PACK.n} hints <small>(have ${save.hints || 0})</small></div><div class="si-sub">Light up a safe move when a pond gets tricky</div></div><button class="btn gold" data-hints><span class="coin" style="width:18px;height:18px"></span>${HINT_PACK.cost}</button></div>`);
  for (const b of ['undo', 'scoop', 'slot']) {
    items.push(`<div class="shop-item"><div class="si-ico">${ui.ICONS[b]}</div><div class="si-text"><div class="si-title">${BOOSTER_NAMES[b]} <small>(have ${save.boosters[b]})</small></div><div class="si-sub">${BOOSTER_HELP[b]}</div></div><button class="btn gold" data-booster="${b}"><span class="coin" style="width:18px;height:18px"></span>${BOOSTER_COST[b]}</button></div>`);
  }
  return `<div class="shop-list">${items.join('')}</div>`;
}

function openShop() {
  sound.play('click');
  track('iap_view', { placement: 'shop' });
  const iap = platform.iapAvailable();
  const cache = pictureCache(true);
  let previews = null;
  const m = ui.modal({
    title: 'Shop',
    className: 'shop sheet',
    html: shopHtml(iap),
    onClose: () => {
      previews?.stop();
      setTimeout(() => dropPictures(cache), 400);
    },
  });
  // after a purchase the shop updates where it is (counts, prices), instead of closing and opening again
  const refresh = () => {
    if (!m.el.isConnected) return;
    const top = m.el.scrollTop;
    m.setBody(shopHtml(iap));
    m.el.scrollTop = top;
    wire();
  };
  const wire = () => {
    previews?.stop();
    const rp = m.el.querySelector('.royal-prev');
    previews = rp ? koiPreviews(m, [rp], () => [{ x: 37, y: 26, size: 44, angle: 0, color: 0, seed: 7, skin: 'royal', speed: 140, offset: 0 }], cache) : null;
    for (const btn of m.el.querySelectorAll('[data-sku]')) {
      btn.onclick = async () => {
        btn.disabled = true;
        track('iap_click', { sku: btn.dataset.sku });
        const ok = await platform.purchase(btn.dataset.sku);
        btn.disabled = false;
        if (!ok) return;
        // after the Royal Pond, show off the new pond instead of the shop
        if (btn.dataset.sku === 'royal_pond') m.close();
        else refresh();
      };
    }
    m.el.querySelector('[data-adcoins]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      const ok = await platform.showRewarded('shop_coins');
      if (ok) {
        useAdCoins();
        ui.setCoins(save.coins, true);
        sound.play('coin');
        track('ad_shown', { format: 'rewarded', placement: 'shop_coins' });
        refresh();
      } else btn.disabled = false;
    });
    m.el.querySelector('[data-adhint]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      track('ad_requested', { format: 'rewarded', placement: 'shop_hint' });
      const ok = await platform.showRewarded('shop_hint');
      if (!ok) return (btn.disabled = false);
      track('ad_shown', { format: 'rewarded', placement: 'shop_hint' });
      save.hints = (save.hints || 0) + 1;
      persist();
      sound.play('hint');
      haptic('success');
      refreshBoosters();
      refresh();
    });
    m.el.querySelector('[data-hints]')?.addEventListener('click', () => {
      if (!spendCoins(HINT_PACK.cost)) return ui.toast('Not enough coins');
      save.hints = (save.hints || 0) + HINT_PACK.n;
      persist();
      sound.play('purchase');
      haptic('success');
      ui.setCoins(save.coins, true);
      refreshBoosters();
      refresh();
    });
    for (const btn of m.el.querySelectorAll('[data-booster]')) {
      btn.onclick = () => {
        const b = btn.dataset.booster;
        if (!spendCoins(BOOSTER_COST[b])) return ui.toast('Not enough coins');
        save.boosters[b]++;
        persist();
        sound.play('purchase');
        haptic('success');
        ui.setCoins(save.coins, true);
        refreshBoosters();
        refresh();
      };
    }
  };
  wire();
}

function shopRow(sku, icon, title, sub, price, cls, featured = false) {
  return `<div class="shop-item ${featured ? 'featured' : ''}"><div class="si-ico">${icon}</div><div class="si-text"><div class="si-title">${title}</div>${sub ? `<div class="si-sub">${sub}</div>` : ''}</div><button class="btn ${cls}" data-sku="${sku}">${price}</button></div>`;
}

// ---------- level map ----------

function openMap() {
  sound.play('click');
  ui.closeAllModals();
  S.levelReq = (S.levelReq || 0) + 1;
  prepareLevel(Math.min(save.level, MAX_LEVEL), 'map');
  S.screen = 'map';
  S.game = null;
  S.daily = null;
  renderer.clearGame();
  renderer.pause();
  leaveSanctuary();
  ui.away('#home');
  ui.hide('#hud');
  ui.hide('#boosters');
  ui.hideCoach();
  ui.hideHand();
  ui.show('#map');
  ui.$('#map-stars').textContent = totalStars();
  ui.setCoins(save.coins);
  const scroller = ui.$('#map-scroll');
  const target = buildMap(scroller, save);
  const hopFrom = S.mapHopFrom;
  S.mapHopFrom = 0;
  // the trail is painted unseen first (some 50 tiles: 40-55 ms of a phone's graphics chip, after
  // 20 ms of style work), then rises into view once the frames come on time again: the rise runs
  // smooth, and the wait falls on a screen standing still, where it shows as nothing
  scroller.classList.add('unseen');
  requestAnimationFrame(() => {
    if (target) centerMap(scroller, target);
    whenSteady(() => {
      scroller.classList.remove('unseen');
      if (target && hopFrom) mapHop(scroller, hopFrom, target);
    });
  });
  track('map_open', { level: save.level });
}

/** Runs fn once n more frames have been drawn. */
function afterFrames(n, fn) {
  requestAnimationFrame(() => (n > 1 ? afterFrames(n - 1, fn) : fn()));
}

/**
 * Runs fn once frames have come on time (no longer than the screen's own pace) for 80 ms, or after
 * a quarter of a second at most: for a move that should start only after the painting of a screen
 * just shown is done (a stall then falls on a still screen, not on the move). Two frames on time
 * were not enough: the parts of a screen just off its edges are painted a moment later.
 */
function whenSteady(fn) {
  let t0 = 0;
  let last = 0;
  let best = Infinity;
  let calmSince = 0;
  const tick = (now) => {
    // frame times only (the first sets the clock): a time taken mid-frame would read as a frame
    if (!t0) {
      t0 = last = now;
      return requestAnimationFrame(tick);
    }
    const gap = now - last;
    last = now;
    if (gap > 4) best = Math.min(best, gap);
    if (gap > best * 1.4 + 1) calmSince = now;
    if (now - (calmSince || t0) >= 80 || now - t0 > 250) fn();
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Scrolls the map so `target` sits a little above the middle of the screen. Measured again once
 * there: parts of the map far off screen are laid out only roughly until they come near (442 px
 * off on a phone). Allows for the zoom of the map's opening.
 */
function centerMap(scroller, target) {
  const h = scroller.offsetHeight;
  if (!h) return false;
  scroller.style.scrollBehavior = 'auto';
  for (let i = 0; i < 3; i++) {
    const sr = scroller.getBoundingClientRect();
    const d = (target.getBoundingClientRect().top - sr.top) / (sr.height / h || 1) - h * 0.45;
    if (Math.abs(d) < 1) break;
    scroller.scrollTop += d;
  }
  scroller.style.scrollBehavior = '';
  return true;
}

/**
 * The map built and painted unseen at the current level (see ui.prewarm), scrolled just as it
 * will open: what it paints there is what the first visit needs. Returns the undo.
 */
function prewarmMap() {
  const scroller = ui.$('#map-scroll');
  const target = buildMap(scroller, save);
  const undo = ui.prewarm('#map');
  // so early on, the page may not have its size yet: place it once it has
  let tries = 0;
  const place = () => target && !centerMap(scroller, target) && ++tries < 30 && requestAnimationFrame(place);
  place();
  return undo;
}

/** After a first clear, the "you are here" koi hops from the cleared level to the new one. */
function mapHop(scroller, fromN, target) {
  const from = scroller.querySelector(`.node[data-level="${fromN}"]`);
  if (!from || !target.classList.contains('node') || from.parentElement !== target.parentElement) return;
  const you = target.querySelector('.n-you');
  if (you) you.style.visibility = 'hidden';
  const hop = document.createElement('i');
  hop.className = 'map-hop';
  hop.style.left = from.style.left;
  hop.style.top = from.style.top;
  target.parentElement.appendChild(hop);
  setTimeout(() => {
    sound.play('swim');
    hop.classList.add('go');
    hop.style.left = target.style.left;
    hop.style.top = target.style.top;
  }, 450);
  setTimeout(() => {
    hop.remove();
    if (you) you.style.visibility = '';
    target.classList.add('just');
    sound.play('unlock');
    haptic('medium');
  }, 1400);
}

function onMapTap(e) {
  const node = e.target.closest('.node');
  const chest = e.target.closest('.chest');
  if (node) {
    const n = Number(node.dataset.level);
    if (node.classList.contains('locked')) {
      sound.play('bump');
      haptic('warning');
      ui.replay(node, 'nope');
      ui.toast(`Clear level ${Math.min(save.level, MAX_LEVEL)} first`);
      return;
    }
    sound.play('click');
    haptic('medium');
    // stays pressed while a level that was not made ahead is still being made
    for (const el of e.currentTarget.querySelectorAll?.('.node.opening') || []) el.classList.remove('opening');
    node.classList.add('opening');
    startLevel(n);
  } else if (chest) {
    const p = Number(chest.dataset.chest);
    if (chest.classList.contains('ready')) {
      pondCompleteModal(p, () => openMap());
    } else if (chest.classList.contains('locked')) {
      sound.play('bump');
      haptic('light');
      ui.toast(`Clear every level of ${PONDS[p].name} to open this chest`);
    } else {
      ui.toast('Already opened');
    }
  }
}

// ---------- style: pond scenes and koi skins ----------

/** A saving goal under an item you can't afford yet: how far along you are and what's left. */
function savingGoal(price) {
  if (save.coins >= price) return '';
  const pct = Math.round((save.coins / price) * 100);
  return `<div class="theme-need"><i style="width:${pct}%"></i></div><small class="theme-need-t">${(price - save.coins).toLocaleString()} more coins</small>`;
}

function styleHtml(tab) {
  const scenes = Object.entries(THEMES)
    .filter(([key, t]) => !t.bundle || save.themes.includes(key))
    .map(([key, t]) => {
      const owned = save.themes.includes(key);
      const action = save.theme === key
        ? `<button class="btn small" disabled>${ui.ICONS.check}<span>In use</span></button>`
        : owned
          ? `<button class="btn small primary" data-use-theme="${key}">Use</button>`
          : `<button class="btn small gold" data-buy-theme="${key}" ${save.coins < t.price ? 'disabled' : ''}><span class="coin" style="width:18px;height:18px"></span>${t.price.toLocaleString()}</button>`;
      const need = owned ? '' : savingGoal(t.price);
      return `<div class="theme-card ${save.theme === key ? 'sel' : ''}"><div class="theme-swatch" style="background:linear-gradient(${t.bg[0]},${t.bg[1]})"><i style="background:linear-gradient(${t.water[0]},${t.water[1]});border-color:${t.rim}"></i></div><div>${t.name}</div>${action}${need}</div>`;
    })
    .join('');
  // the previews swim in the water of the scene in use
  const w = (THEMES[save.theme] || THEMES.spring).water;
  const skins = Object.entries(SKINS)
    .filter(([key, k]) => !k.bundle || save.skins.includes(key))
    .map(([key, k]) => {
      const owned = save.skins.includes(key);
      const action = save.skin === key
        ? `<button class="btn small" disabled>${ui.ICONS.check}<span>In use</span></button>`
        : owned
          ? `<button class="btn small primary" data-use-skin="${key}">Use</button>`
          : `<button class="btn small gold" data-buy-skin="${key}" ${save.coins < k.price ? 'disabled' : ''}><span class="coin" style="width:18px;height:18px"></span>${k.price.toLocaleString()}</button>`;
      const need = owned ? '' : savingGoal(k.price);
      return `<div class="theme-card skin-card ${save.skin === key ? 'sel' : ''}"><canvas class="skin-prev" data-skin="${key}" width="150" height="76" style="background:linear-gradient(${w[0]},${w[1]})"></canvas><div>${k.name}</div><small>${k.desc}</small>${action}${need}</div>`;
    })
    .join('');
  const royalTeaser = !save.skins.includes('royal') && platform.iapAvailable()
    ? `<button class="royal-teaser" data-open-shop>${ui.ICONS.gift}<span><b>Royal Pond bundle</b><small>An exclusive scene and golden koi</small></span></button>`
    : '';
  return `<div class="tabs" role="tablist">
        <button class="tab ${tab === 'scenes' ? 'on' : ''}" data-tab="scenes" role="tab">Pond scenes</button>
        <button class="tab ${tab === 'koi' ? 'on' : ''}" data-tab="koi" role="tab">Koi skins</button>
      </div>
      <div class="tab-body" ${tab === 'scenes' ? '' : 'hidden'} data-body="scenes"><p>Decorate your pond with coins you earn.</p><div class="theme-grid">${scenes}</div></div>
      <div class="tab-body" ${tab === 'koi' ? '' : 'hidden'} data-body="koi"><p>Skins change how your koi look, never their colors.</p><div class="theme-grid">${skins}</div></div>
      ${royalTeaser}`;
}

function openStyle(tab = 'scenes') {
  sound.play('click');
  const cache = pictureCache(true);
  let previews = null;
  const m = ui.modal({
    title: 'Style',
    className: 'themes style sheet',
    html: styleHtml(tab),
    onClose: () => {
      previews?.stop();
      setTimeout(() => dropPictures(cache), 400);
    },
  });
  // choosing or buying a look updates the panel where it is, on the same tab
  const refresh = (t) => {
    if (!m.el.isConnected) return;
    const top = m.el.scrollTop;
    m.setBody(styleHtml(t));
    m.el.scrollTop = top;
    wire();
  };
  const wire = () => {
    previews?.stop();
    // two koi swimming in place on each skin's card
    previews = koiPreviews(m, [...m.el.querySelectorAll('.skin-prev')], (c) => [
      { x: 50, y: 34, size: 84, angle: 0, color: 0, seed: 7, skin: c.dataset.skin, speed: 140, offset: 0 },
      { x: 112, y: 50, size: 64, base: 84, angle: Math.PI, color: 4, seed: 3, skin: c.dataset.skin, speed: 150, offset: 2 },
    ], cache);
    for (const b of m.el.querySelectorAll('.tab')) {
      b.onclick = () => {
        sound.play('click');
        for (const x of m.el.querySelectorAll('.tab')) x.classList.toggle('on', x === b);
        for (const x of m.el.querySelectorAll('.tab-body')) x.hidden = x.dataset.body !== b.dataset.tab;
      };
    }
    for (const b of m.el.querySelectorAll('[data-use-theme]')) {
      b.onclick = () => {
        save.theme = b.dataset.useTheme;
        persist();
        applyTheme(save.theme);
        sound.play('click');
        haptic('medium');
        refresh('scenes');
      };
    }
    for (const b of m.el.querySelectorAll('[data-buy-theme]')) {
      b.onclick = () => {
        const key = b.dataset.buyTheme;
        if (!spendCoins(THEMES[key].price)) return;
        save.themes.push(key);
        save.theme = key;
        persist();
        applyTheme(key);
        sound.play('booster');
        hapticSeq(['medium', 'success'], 90);
        ui.setCoins(save.coins, true);
        track('theme_buy', { theme: key });
        refresh('scenes');
      };
    }
    for (const b of m.el.querySelectorAll('[data-use-skin]')) {
      b.onclick = () => {
        save.skin = b.dataset.useSkin;
        persist();
        setKoiSkin(save.skin);
        sound.play('click');
        haptic('medium');
        refresh('koi');
      };
    }
    for (const b of m.el.querySelectorAll('[data-buy-skin]')) {
      b.onclick = () => {
        const key = b.dataset.buySkin;
        if (!spendCoins(SKINS[key].price)) return;
        save.skins.push(key);
        save.skin = key;
        persist();
        setKoiSkin(key);
        sound.play('booster');
        hapticSeq(['medium', 'success'], 90);
        ui.setCoins(save.coins, true);
        track('skin_buy', { skin: key });
        refresh('koi');
      };
    }
    m.el.querySelector('[data-open-shop]')?.addEventListener('click', () => {
      m.close();
      openShop();
    });
  };
  wire();
}

function dailyHtml(st) {
  const cells = DAILY_REWARDS.map((r, i) => {
    const day = i + 1;
    const cls = day < st.day || (!st.available && day === st.day) ? 'done' : day === st.day && st.available ? 'today' : '';
    return `<div class="daily-day ${cls} ${day === 7 ? 'big' : ''}"><span>Day ${day}</span><span class="coin"></span><span>${r}${day === 7 ? ' + boosters + 3 hints' : ''}</span></div>`;
  }).join('');
  return `<p>${st.available ? 'Come back every day for bigger gifts. Every gift includes a free hint!' : 'Gift claimed. See you tomorrow!'}</p><div class="daily-grid">${cells}</div>`;
}

function openDaily() {
  sound.play('click');
  const st = dailyState();
  const canAd = platform.rewardedAvailable();
  ui.modal({
    title: 'Daily gift',
    html: dailyHtml(st),
    buttons: st.available
      ? [
          ...(canAd
            ? [{
                label: `Claim ${st.reward * 2}`,
                cls: 'reward',
                icon: 'ad',
                onClick: async (close, btn) => {
                  btn.disabled = true;
                  const ok = await platform.showRewarded('daily_double');
                  if (!ok) return (btn.disabled = false);
                  const c = claimDaily(2);
                  finishDaily(close, c, st.day);
                },
              }]
            : []),
          { label: `Claim ${st.reward}`, cls: 'primary', onClick: (close) => finishDaily(close, claimDaily(1), st.day) },
        ]
      : [{ label: 'OK', cls: 'primary' }],
  });
}

function finishDaily(close, coins, day) {
  close();
  sound.play('coin');
  ui.setCoins(save.coins, true);
  ui.$('#btn-daily .dot').hidden = true;
  ui.toast(`+${coins} coins${day === 7 ? ', 3 hints and a booster of each kind' : ' and a hint'}!`);
  refreshBoosters();
  track('daily_claim', { day });
}

boot();
