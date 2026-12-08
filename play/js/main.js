import { generateLevel, coinsForLevel, levelTier, INTRO } from './core/levels.js';
import { Game } from './core/game.js';
import { Renderer } from './render/renderer.js';
import { drawKoi, drawStone, drawIce } from './render/art.js';
import { sound } from './audio.js';
import {
  save, persist, addCoins, spendCoins, grant, resetSave,
  BOOSTER_COST, CONTINUE_COST, MAX_HOLD, DAILY_REWARDS, AD_COINS,
  dailyState, claimDaily, adCoinsLeft, useAdCoins,
} from './save.js';
import { THEMES, applyThemeToDocument } from './themes.js';
import { platform, initPlatform, onGrant, onAd, track } from './platform.js';
import { CONFIG } from './config.js';
import * as ui from './ui.js';

const BOOSTER_NAMES = { undo: 'Undo', scoop: 'Scoop', slot: '+1 Spot' };
const BOOSTER_HELP = {
  undo: 'Take back your last move.',
  scoop: 'Lift any koi out of the pond, even a blocked or frozen one.',
  slot: 'Add one more waiting spot for this level.',
};

const canvas = document.getElementById('stage');
const renderer = new Renderer(canvas);

const S = {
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
};

// ---------- boot ----------

async function boot() {
  ui.injectIcons();
  applySettings();
  applyTheme(save.theme);
  wireUI();
  save.stats.sessions++;
  persist();

  onGrant((g, sku) => {
    grant(g);
    if (sku === 'starter_pack') save.starterBought = true;
    persist();
    ui.setCoins(save.coins, true);
    refreshBoosters();
    sound.play('coin');
    ui.toast('Purchase complete. Thank you!');
    track('iap_purchase', { sku });
  });
  onAd(
    () => sound.suspend(),
    () => sound.resume(),
  );

  const name = await initPlatform();
  track('session_start', { platform: name, level: save.level });
  if (name === 'web' && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  platform.loadingDone();
  document.getElementById('loading').classList.add('done');
  if (name === 'dev') {
    // QA hook for local testing only (not present in store or portal builds)
    window.__koi = {
      S, renderer, startLevel,
      tapFish: (id) => {
        const p = renderer.cellCenter(S.game.fish[id].cell);
        onBoardTap(p.x, p.y);
      },
    };
  }
  // Brand-new players go straight into the tutorial level (portal guideline, and fewer drop-offs).
  if (save.level === 1 && save.stats.wins === 0) startLevel(1);
  else showHome();
}

function applySettings() {
  sound.setSfx(save.settings.sfx);
  sound.setMusic(save.settings.music);
  renderer.colorblind = save.settings.colorblind;
}

function applyTheme(key) {
  const t = THEMES[key] || THEMES.spring;
  applyThemeToDocument(t);
  renderer.setTheme(t);
}

function haptic(kind) {
  if (save.settings.haptics) platform.haptic(kind);
}

// ---------- wiring ----------

function wireUI() {
  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (S.screen === 'play') onBoardTap(e.clientX, e.clientY);
  });
  document.addEventListener('pointerdown', () => sound.unlock(), { once: true });

  ui.$('#btn-play').onclick = () => {
    sound.play('click');
    startLevel(save.level);
  };
  ui.$('#home-settings').onclick = () => openSettings();
  ui.$('#btn-menu').onclick = () => openMenu();
  ui.$('#btn-daily').onclick = () => openDaily();
  ui.$('#btn-themes').onclick = () => openThemes();
  for (const el of document.querySelectorAll('[data-action="shop"]')) el.onclick = () => openShop();
  for (const el of document.querySelectorAll('.booster')) el.onclick = () => onBooster(el.dataset.b);

  window.addEventListener('resize', () => {
    if (S.screen === 'play') requestAnimationFrame(updateInsets);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.suspend();
    else sound.resume();
  });

  renderer.onFishLand = (f) => {
    if (S.screen !== 'play') return;
    if (f.loc === 'bowl' || f.loc === 'done') sound.play('deposit', f.slot * 2);
    else if (f.loc === 'hold') sound.play('hold');
  };
  renderer.onFishLeap = () => sound.play('splash');
  renderer.onBowlDepart = () => {
    sound.play('bowlDone');
    haptic('medium');
  };
}

function updateInsets() {
  const top = ui.$('#hud').getBoundingClientRect().bottom + 2;
  const bottom = window.innerHeight - ui.$('#boosters').getBoundingClientRect().top + 2;
  renderer.setInsets(top, bottom);
}

// ---------- screens ----------

function showHome() {
  S.screen = 'home';
  S.game = null;
  S.scoop = false;
  renderer.scoopMode = false;
  renderer.clearGame();
  ui.hide('#hud');
  ui.hide('#boosters');
  ui.hideCoach();
  ui.hideHand();
  ui.show('#home');
  ui.$('#play-label').textContent = save.level === 1 ? 'Play' : `Level ${save.level}`;
  ui.setCoins(save.coins);
  const daily = dailyState();
  ui.$('#btn-daily .dot').hidden = !daily.available;
  if (daily.available && save.level > 3 && !S.dailyShown) {
    S.dailyShown = true;
    setTimeout(() => S.screen === 'home' && !ui.anyModalOpen() && openDaily(), 500);
  }
}

function startLevel(n) {
  ui.closeAllModals();
  S.n = n;
  S.level = generateLevel(n);
  S.game = new Game(S.level);
  S.busy = false;
  S.scoop = false;
  S.adContinues = 0;
  S.boostersUsed = 0;
  S.startedAt = Date.now();
  S.screen = 'play';
  renderer.scoopMode = false;
  ui.hide('#home');
  ui.show('#hud');
  ui.show('#boosters');
  ui.$('#boosters').classList.toggle('locked', n <= 3);
  if (n === 4 && !save.seenTips.boosters) {
    save.seenTips.boosters = true;
    persist();
    setTimeout(() => ui.coach('Boosters unlocked! Use them when you get stuck.', boosterBarLift()), 600);
    setTimeout(() => S.n === 4 && !S.scoop && ui.hideCoach(), 4200);
  }
  const tier = levelTier(n);
  ui.$('#hud-level').textContent = `Level ${n}`;
  const tierEl = ui.$('#hud-tier');
  tierEl.hidden = tier === 'normal';
  tierEl.className = 'tier ' + tier;
  tierEl.textContent = tier === 'superhard' ? 'SUPER HARD' : 'HARD';
  updateInsets();
  renderer.setGame(S.game);
  refreshHUD();
  platform.gameplayStart();
  track('level_start', { level: n, tier });
  if (tier !== 'normal') ui.toast(tier === 'superhard' ? `Super hard level! +${coinsForLevel(n)} coins` : `Hard level! +${coinsForLevel(n)} coins`, 2200);
  startTutorial(n);
  const intro = INTRO[n];
  if (intro && !save.seenTips[intro]) setTimeout(() => showIntroTip(intro), 650);
}

function refreshHUD() {
  const g = S.game;
  if (!g) return;
  const done = g.fish.length - g.pondCount();
  ui.$('#hud-progress').style.width = `${(done / g.fish.length) * 100}%`;
  ui.setCoins(save.coins);
  refreshBoosters();
}

function refreshBoosters() {
  for (const el of document.querySelectorAll('.booster')) {
    const b = el.dataset.b;
    const n = save.boosters[b];
    const badge = el.querySelector('.badge');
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
  if (!g || S.busy || g.status !== 'playing' || ui.anyModalOpen()) return;
  const id = renderer.hitTest(x, y);
  if (id < 0) return;
  if (S.scoop) return doScoop(id);
  const res = g.tap(id);
  renderer.handle(res.events);
  feedback(res);
  afterMove();
}

function feedback(res) {
  for (const ev of res.events) {
    switch (ev.type) {
      case 'exit':
        sound.play('swim');
        haptic('light');
        break;
      case 'scoop':
        sound.play('booster');
        haptic('medium');
        break;
      case 'bump':
        sound.play('bump');
        haptic('light');
        break;
      case 'frozen':
        sound.play('ice');
        haptic('light');
        break;
      case 'thaw':
        setTimeout(() => sound.play('thaw'), 150);
        break;
      case 'reveal':
        setTimeout(() => sound.play('reveal'), 150);
        break;
      case 'noRoom':
        sound.play('warn');
        haptic('heavy');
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

function onWin() {
  if (S.screen !== 'play') return;
  const n = S.n;
  const coins = coinsForLevel(n);
  save.level = Math.max(save.level, n + 1);
  save.stats.wins++;
  addCoins(coins);
  S.sessionWins++;
  S.winsSinceAd++;
  sound.play('win');
  haptic('medium');
  platform.gameplayStop();
  platform.happyTime();
  track('level_complete', { level: n, moves: S.game.moves, boosters: S.boostersUsed, seconds: Math.round((Date.now() - S.startedAt) / 1000) });

  const tier = levelTier(n);
  const title = tier === 'superhard' ? 'Super hard, conquered!' : tier === 'hard' ? 'Hard level cleared!' : ['Pond cleared!', 'Lovely!', 'Serene!', 'Beautiful!'][n % 4];
  const canDouble = platform.rewardedAvailable();
  let claimed = false;
  ui.modal({
    title,
    className: 'win',
    dismissible: false,
    html: `<p>Every koi is home.</p><div class="reward-coins"><span class="coin"></span><span id="win-coins">+${coins}</span></div>`,
    buttons: [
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
                addCoins(coins);
                ui.setCoins(save.coins, true);
                sound.play('coin');
                document.getElementById('win-coins').textContent = `+${coins * 2}`;
                btn.querySelector('span').textContent = 'Doubled!';
                track('ad_shown', { format: 'rewarded', placement: 'double_coins' });
              } else if (!ok) btn.disabled = false;
            },
          }]
        : []),
      { label: 'Next level', cls: 'primary', icon: 'play', onClick: (close) => { close(); nextLevel(n + 1); } },
    ],
  });
  ui.setCoins(save.coins, true);
}

async function nextLevel(n) {
  await maybeInterstitial(n - 1);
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
  persist();
  track('iap_view', { sku: 'starter_pack', placement: 'auto' });
  return new Promise((resolve) => {
    ui.modal({
      title: 'Welcome gift',
      className: 'offer',
      html: `<p>A one-time starter pack for new koi keepers.</p>
        <div class="shop-item featured"><div class="si-ico">${ui.ICONS.gift}</div><div class="si-text">
        <div class="si-title">Starter Pack</div><div class="si-sub">No ads, 1,000 coins, and 3 of every booster</div></div></div>`,
      buttons: [
        { label: `Get it for ${platform.price('starter_pack')}`, cls: 'gold', onClick: async (close) => { close(); await platform.purchase('starter_pack'); resolve(false); startLevel(save.level); } },
        { label: 'Maybe later', cls: 'ghost', onClick: (close) => { close(); resolve(false); startLevel(save.level); } },
      ],
      onClose: (r) => {
        if (r === 'dismiss') {
          resolve(false);
          startLevel(save.level);
        }
      },
    });
  }).then(() => true);
}

function onFail() {
  if (S.screen !== 'play') return;
  const g = S.game;
  sound.play('fail');
  save.stats.fails++;
  persist();
  track('level_fail', { level: S.n, reason: g.failReason, moves: g.moves });
  const canAd = platform.rewardedAvailable() && S.adContinues < 2;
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
      ...(g.canUndo()
        ? [{
            label: save.boosters.undo > 0 ? `Undo last move (${save.boosters.undo} left)` : `Undo last move · ${BOOSTER_COST.undo} coins`,
            disabled: save.boosters.undo <= 0 && save.coins < BOOSTER_COST.undo,
            onClick: (close) => {
              if (save.boosters.undo > 0) save.boosters.undo--;
              else if (!spendCoins(BOOSTER_COST.undo)) return;
              persist();
              close();
              S.game.undo();
              renderer.resync();
              S.busy = false;
              S.boostersUsed++;
              track('booster_used', { type: 'undo', from: 'fail' });
              refreshHUD();
            },
          }]
        : []),
      { label: 'Try again', cls: 'ghost', icon: 'restart', onClick: (close) => { close(); track('level_restart', { level: S.n }); startLevel(S.n); } },
    ],
  });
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
    exitScoop();
    return;
  }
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
    ui.coach('Tap any koi to scoop it out. Tap Scoop again to cancel.', boosterBarLift());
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
  save.boosters.scoop--;
  persist();
  S.boostersUsed++;
  track('booster_used', { type: 'scoop', level: S.n });
  exitScoop();
  renderer.handle(res.events);
  feedback(res);
  afterMove();
}

function exitScoop() {
  S.scoop = false;
  renderer.scoopMode = false;
  ui.hideCoach();
  refreshBoosters();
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
      ui.coach('Tap a koi to help it swim out of the pond', coachTop());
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

function showIntroTip(kind) {
  const tips = {
    stones: ['Stones', "Stones never move. Koi can't swim through them, so plan around them."],
    ice: ['Frozen koi', 'Ice melts a little each time another koi leaves the pond. The number shows how many more need to leave.'],
    mystery: ['Mystery koi', 'Their color stays hidden until nothing blocks their way.'],
  };
  const [title, text] = tips[kind];
  save.seenTips[kind] = true;
  persist();
  const m = ui.modal({ title, html: `<div class="tip-illus"></div><p>${text}</p>`, buttons: [{ label: 'Got it', cls: 'primary' }] });
  m.el.querySelector('.tip-illus').replaceWith(illustration(kind));
}

/** Small canvas picture for feature tips, drawn with the same art as the game. */
function illustration(kind) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = 220 * dpr;
  c.height = 90 * dpr;
  c.style.width = '220px';
  c.style.height = '90px';
  c.className = 'illus';
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#4fb8be';
  ctx.fillRect(0, 0, 220, 90);
  if (kind === 'stones') {
    drawKoi(ctx, 60, 45, 62, 0, 0, { seed: 3 });
    drawStone(ctx, 140, 45, 66, 5);
  } else if (kind === 'ice') {
    drawKoi(ctx, 110, 45, 62, 0, 4, { seed: 5 });
    drawIce(ctx, 110, 45, 70, 3, 0);
  } else {
    drawKoi(ctx, 70, 45, 62, 0, 0, { seed: 2, mystery: true });
    drawKoi(ctx, 155, 45, 62, 0, 5, { seed: 2 });
  }
  return c;
}

// ---------- menus ----------

function openMenu() {
  sound.play('click');
  ui.modal({
    title: `Level ${S.n}`,
    buttons: [
      { label: 'Resume', cls: 'primary', icon: 'play' },
      { label: 'Restart level', icon: 'restart', onClick: (close) => { close(); track('level_restart', { level: S.n }); startLevel(S.n); } },
      { label: 'Settings', icon: 'gear', onClick: (close) => { close(); openSettings(); } },
      { label: 'Home', icon: 'home', cls: 'ghost', onClick: (close) => { close(); platform.gameplayStop(); showHome(); } },
    ],
  });
}

function openSettings() {
  sound.play('click');
  const rows = [
    ['sfx', 'Sound effects'],
    ['music', 'Music'],
    ['haptics', 'Vibration'],
    ['colorblind', 'Colorblind symbols'],
  ];
  const m = ui.modal({
    title: 'Settings',
    html: `<div class="settings-list">${rows
      .map(([k, label]) => `<button class="toggle" data-k="${k}"><span>${label}</span><span class="switch" role="switch" aria-checked="${!!save.settings[k]}"></span></button>`)
      .join('')}</div>
      <div class="links">
        <a href="${CONFIG.privacyPolicyUrl}" target="_blank" rel="noopener">Privacy policy</a>
        ${platform.hasPrivacyOptions() ? '<button data-act="privacy">Privacy choices</button>' : ''}
        ${platform.canRestore() ? '<button data-act="restore">Restore purchases</button>' : ''}
        <button data-act="reset">Reset progress</button>
      </div>
      <div class="version">Koi Drift v${CONFIG.version} · ${platform.name}</div>`,
  });
  for (const el of m.el.querySelectorAll('.toggle')) {
    el.onclick = () => {
      const k = el.dataset.k;
      save.settings[k] = !save.settings[k];
      persist();
      el.querySelector('.switch').setAttribute('aria-checked', String(save.settings[k]));
      applySettings();
      if (k === 'music' && save.settings.music) sound.unlock();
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

function openShop() {
  sound.play('click');
  track('iap_view', { placement: 'shop' });
  const iap = platform.iapAvailable();
  const items = [];
  if (iap) {
    if (!save.starterBought && save.level > 10) {
      items.push(`<div class="shop-section">Special</div>`, shopRow('starter_pack', ui.ICONS.gift, 'Starter Pack', 'No ads, 1,000 coins, 3 of every booster', platform.price('starter_pack'), 'gold', true));
    }
    if (!save.noAds) items.push(shopRow('remove_ads', ui.ICONS.noads, 'Remove ads', 'No more ads between levels. Optional reward videos stay.', platform.price('remove_ads'), 'primary'));
    items.push(`<div class="shop-section">Coins</div>`);
    for (const p of CONFIG.products.filter((x) => x.type === 'consumable')) {
      items.push(shopRow(p.sku, '<span class="coin"></span>', `${p.grant.coins.toLocaleString()} coins${p.tag ? `<span class="si-tag">${p.tag}</span>` : ''}`, '', platform.price(p.sku), 'primary'));
    }
  }
  if (platform.rewardedAvailable()) {
    const left = adCoinsLeft();
    items.push(`<div class="shop-section">Free</div>`, `<div class="shop-item"><div class="si-ico">${ui.ICONS.ad}</div><div class="si-text"><div class="si-title">${AD_COINS} free coins</div><div class="si-sub">Watch a short video (${left} left today)</div></div><button class="btn reward" data-adcoins ${left ? '' : 'disabled'}>Watch</button></div>`);
  }
  items.push(`<div class="shop-section">Boosters</div>`);
  for (const b of ['undo', 'scoop', 'slot']) {
    items.push(`<div class="shop-item"><div class="si-ico">${ui.ICONS[b]}</div><div class="si-text"><div class="si-title">${BOOSTER_NAMES[b]} <small>(have ${save.boosters[b]})</small></div><div class="si-sub">${BOOSTER_HELP[b]}</div></div><button class="btn gold" data-booster="${b}"><span class="coin" style="width:18px;height:18px"></span>${BOOSTER_COST[b]}</button></div>`);
  }
  const m = ui.modal({ title: 'Shop', className: 'shop', html: `<div class="shop-list">${items.join('')}</div>` });
  for (const btn of m.el.querySelectorAll('[data-sku]')) {
    btn.onclick = async () => {
      btn.disabled = true;
      track('iap_click', { sku: btn.dataset.sku });
      const ok = await platform.purchase(btn.dataset.sku);
      btn.disabled = false;
      if (ok) {
        m.close();
        openShop();
      }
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
      m.close();
      openShop();
    } else btn.disabled = false;
  });
  for (const btn of m.el.querySelectorAll('[data-booster]')) {
    btn.onclick = () => {
      const b = btn.dataset.booster;
      if (!spendCoins(BOOSTER_COST[b])) return ui.toast('Not enough coins');
      save.boosters[b]++;
      persist();
      sound.play('coin');
      ui.setCoins(save.coins, true);
      refreshBoosters();
      m.close();
      openShop();
    };
  }
}

function shopRow(sku, icon, title, sub, price, cls, featured = false) {
  return `<div class="shop-item ${featured ? 'featured' : ''}"><div class="si-ico">${icon}</div><div class="si-text"><div class="si-title">${title}</div>${sub ? `<div class="si-sub">${sub}</div>` : ''}</div><button class="btn ${cls}" data-sku="${sku}">${price}</button></div>`;
}

function openThemes() {
  sound.play('click');
  const cards = Object.entries(THEMES)
    .map(([key, t]) => {
      const owned = save.themes.includes(key);
      const selected = save.theme === key;
      const action = selected
        ? `<button class="btn small" disabled>${ui.ICONS.check}<span>In use</span></button>`
        : owned
          ? `<button class="btn small primary" data-use="${key}">Use</button>`
          : `<button class="btn small gold" data-buy="${key}" ${save.coins < t.price ? 'disabled' : ''}><span class="coin" style="width:18px;height:18px"></span>${t.price}</button>`;
      return `<div class="theme-card"><div class="theme-swatch" style="background:linear-gradient(${t.bg[0]},${t.bg[1]})"><i style="background:linear-gradient(${t.water[0]},${t.water[1]});border-color:${t.rim}"></i></div><div>${t.name}</div>${action}</div>`;
    })
    .join('');
  const m = ui.modal({ title: 'Ponds', className: 'themes', html: `<p>Decorate your pond with coins you earn.</p><div class="theme-grid">${cards}</div>` });
  for (const b of m.el.querySelectorAll('[data-use]')) {
    b.onclick = () => {
      save.theme = b.dataset.use;
      persist();
      applyTheme(save.theme);
      sound.play('click');
      m.close();
      openThemes();
    };
  }
  for (const b of m.el.querySelectorAll('[data-buy]')) {
    b.onclick = () => {
      const key = b.dataset.buy;
      if (!spendCoins(THEMES[key].price)) return;
      save.themes.push(key);
      save.theme = key;
      persist();
      applyTheme(key);
      sound.play('coin');
      ui.setCoins(save.coins, true);
      track('theme_buy', { theme: key });
      m.close();
      openThemes();
    };
  }
}

function openDaily() {
  sound.play('click');
  const st = dailyState();
  const cells = DAILY_REWARDS.map((r, i) => {
    const day = i + 1;
    const cls = day < st.day || (!st.available && day === st.day) ? 'done' : day === st.day && st.available ? 'today' : '';
    return `<div class="daily-day ${cls} ${day === 7 ? 'big' : ''}"><span>Day ${day}</span><span class="coin"></span><span>${r}${day === 7 ? ' + boosters' : ''}</span></div>`;
  }).join('');
  const canAd = platform.rewardedAvailable();
  ui.modal({
    title: 'Daily gift',
    html: `<p>${st.available ? 'Come back every day for bigger gifts!' : 'Gift claimed. See you tomorrow!'}</p><div class="daily-grid">${cells}</div>`,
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
  ui.toast(`+${coins} coins${day === 7 ? ' and a booster of each kind' : ''}!`);
  track('daily_claim', { day });
}

boot();
