// One interface over every distribution channel:
//   native      Capacitor app (Android/iOS): AdMob + Google Play Billing / StoreKit
//   crazygames  CrazyGames SDK v3 ads
//   poki        Poki SDK v2 ads
//   dev         simulated ads and purchases for local testing
//   web         self-hosted PWA, no ads
// API names for the third-party SDKs follow their public docs. Re-check them against the
// current docs before each submission (see docs/LAUNCH_PLAYBOOK.md).

import { CONFIG } from './config.js';

const NATIVE_INIT_WAIT_MS = 4000;
const listeners = { grant: null, adStart: null, adEnd: null };
const events = [];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('failed to load ' + src));
    document.head.appendChild(s);
  });
}

function detect() {
  if (CONFIG.platform !== 'auto') return CONFIG.platform;
  const C = window.Capacitor; // injected by the native shell before any page script runs
  if (C && (C.isNativePlatform?.() || ['android', 'ios'].includes(C.getPlatform?.()) || window.androidBridge || window.webkit?.messageHandlers?.bridge)) return 'native';
  if (window.CrazyGames?.SDK) return 'crazygames';
  if (window.PokiSDK) return 'poki';
  const q = new URLSearchParams(location.search);
  if (q.has('crazygames')) return 'crazygames';
  if (q.has('poki')) return 'poki';
  if (q.has('dev') || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return 'dev';
  return 'web';
}

const base = {
  name: 'web',
  storage: null, // a localStorage-like store to keep progress in instead (CrazyGames Data module)
  async init() {},
  rewardedAvailable: () => false,
  async showRewarded() { return false; },
  async showInterstitial() {},
  /** Resolves once the ads loaded behind the title as the app starts are in (or will not come). */
  adsSettled: () => Promise.resolve(),
  iapAvailable: () => false,
  price: (sku) => CONFIG.products.find((p) => p.sku === sku)?.fallbackPrice || '',
  async purchase() { return false; },
  canRestore: () => false,
  async restore() {},
  hasPrivacyOptions: () => false,
  async showPrivacyOptions() {},
  gameplayStart() {},
  gameplayStop() {},
  loadingDone() {},
  happyTime() {},
  haptic(kind) {
    if (!navigator.vibrate || navigator.userActivation?.hasBeenActive === false) return;
    navigator.vibrate(WEB_VIBRATION[kind] ?? 8);
  },
};

// Vibration patterns for browsers (ms on/off); the app uses the phone's own haptic engine instead.
const WEB_VIBRATION = { tick: 5, light: 8, medium: 16, heavy: 30, success: [12, 60, 18], warning: [18, 80, 18], error: [30, 50, 30, 50, 30] };

// ---------- ad loading while the game is hidden ----------
// On Android every web page of the app (the game and each ad) shares one main thread, so loading
// an ad (about a second of the ad's own scripts, in bursts of up to a fifth of a second, spread
// over two to four seconds) makes anything moving in the game stutter. No screen of the game is
// ever quite still (the koi swim), so ads load only while nothing of the game moves: the ad SDK
// starts behind the title as the app opens, the next ads load behind each ad on screen, and an ad
// due before one is ready (the first of a session) loads then, while the game holds still for it
// ("Loading ad", see onAd).
const AD_WAIT_MS = 6000; // the longest the game holds still for an ad to load

function adLoads(prepare, ready) {
  const wanted = new Set();
  let running = null;
  return {
    want(kind) {
      if (!ready[kind]) wanted.add(kind);
    },
    /** The loads under way, if any. */
    busy: () => running,
    /** Loads every ad wanted, all at once: call it only while the game is hidden. */
    run() {
      if (running) return running;
      const kinds = [...wanted].filter((k) => !ready[k]);
      wanted.clear();
      if (!kinds.length) return Promise.resolve();
      running = Promise.all(kinds.map((k) => prepare[k]().then(() => !ready[k] && wanted.add(k)))).finally(() => (running = null));
      return running;
    },
  };
}

// ---------- dev: simulated ads & purchases ----------

function simOverlay(html, buttons) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'sim-overlay';
    el.innerHTML = `<div class="sim-card">${html}<div class="sim-actions"></div></div>`;
    const actions = el.querySelector('.sim-actions');
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.label;
      if (b.delay) {
        btn.disabled = true;
        let n = Math.ceil(b.delay / 1000);
        btn.textContent = `${b.label} (${n})`;
        const iv = setInterval(() => {
          n--;
          if (n <= 0) {
            clearInterval(iv);
            btn.disabled = false;
            btn.textContent = b.label;
          } else btn.textContent = `${b.label} (${n})`;
        }, 1000);
      }
      btn.onclick = () => {
        el.remove();
        resolve(b.value);
      };
      actions.appendChild(btn);
    }
    document.body.appendChild(el);
  });
}

const dev = {
  ...base,
  name: 'dev',
  rewardedAvailable: () => true,
  async showRewarded(placement) {
    listeners.adStart?.();
    const ok = await simOverlay(`<b>Test rewarded ad</b><p>Placement: ${placement}</p><p class="sim-note">Simulated ad. A real ad network is used in store and portal builds.</p>`, [
      { label: 'Close without reward', value: false },
      { label: 'Finish ad', value: true, cls: 'primary', delay: 1500 },
    ]);
    listeners.adEnd?.();
    return ok;
  },
  async showInterstitial(placement) {
    listeners.adStart?.();
    await simOverlay(`<b>Test interstitial ad</b><p>Placement: ${placement}</p>`, [{ label: 'Close', value: true, delay: 1000 }]);
    listeners.adEnd?.();
  },
  iapAvailable: () => true,
  async purchase(sku) {
    const p = CONFIG.products.find((x) => x.sku === sku);
    const ok = await simOverlay(`<b>Test purchase</b><p>${sku} for ${p.fallbackPrice}</p><p class="sim-note">No money moves. This only simulates the store.</p>`, [
      { label: 'Cancel', value: false },
      { label: 'Buy (test)', value: true, cls: 'primary' },
    ]);
    if (ok) listeners.grant?.(p.grant, sku);
    return ok;
  },
  canRestore: () => true,
  async restore() {},
};

// ---------- Capacitor native ----------

async function createNative() {
  const Cap = window.Capacitor;
  // No bundler: Capacitor's JS runtime is copied to www/vendor by `npm run vendor` (part of `npm run sync`).
  if (!window.capacitorExports) await loadScript('vendor/capacitor.js').catch((e) => console.warn(e));
  const core = window.capacitorExports;
  const plugin = (name) => (core?.registerPlugin ? core.registerPlugin(name) : Cap.Plugins?.[name]);
  const AdMob = plugin('AdMob');
  const Haptics = plugin('Haptics');
  const isIOS = (core?.Capacitor || Cap).getPlatform() === 'ios';
  // Android: the game's own crisp haptics (android/.../KoiHapticsPlugin.java) when this build has them.
  const koiHaptics = !isIOS && (core?.Capacitor || Cap).isPluginAvailable?.('KoiHaptics') ? plugin('KoiHaptics') : null;
  // Cordova plugins (in-app purchases) are ready after deviceready; the event is sticky, so late listeners still fire.
  if (window.cordova) await new Promise((r) => { document.addEventListener('deviceready', r, { once: true }); setTimeout(r, 4000); });
  const ids = isIOS ? CONFIG.admob.ios : CONFIG.admob.android;
  const ready = { inter: false, reward: false };
  let rewardEarned = false;
  let consentHasPrivacyOptions = false;
  let adsAllowed = false;
  // Resolves when the ad currently on screen is closed, whether or not the show() promise settles.
  let onDismiss = null;
  const untilDismissed = () => new Promise((r) => (onDismiss = r));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // The ad SDK starts with the first ad load (it runs a web page of its own on the game's main
  // thread, so it starts behind the title like the first loads; see adLoads).
  let sdkStarted = null;
  const startSdk = () =>
    (sdkStarted ||= AdMob.initialize({ initializeForTesting: CONFIG.admob.testing }).then(() => {
      AdMob.addListener('onRewardedVideoAdReward', () => (rewardEarned = true)); // RewardAdPluginEvents.Rewarded
      AdMob.addListener('onRewardedVideoAdDismissed', () => onDismiss?.()); // RewardAdPluginEvents.Dismissed
      AdMob.addListener('interstitialAdDismissed', () => onDismiss?.()); // InterstitialAdPluginEvents.Dismissed
    }));
  const prepareInter = () =>
    startSdk()
      .then(() => AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: CONFIG.admob.testing }))
      .then(() => (ready.inter = true))
      .catch(() => (ready.inter = false));
  const prepareReward = () =>
    startSdk()
      .then(() => AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: CONFIG.admob.testing }))
      .then(() => (ready.reward = true))
      .catch(() => (ready.reward = false));
  const loads = adLoads({ inter: prepareInter, reward: prepareReward }, ready);
  let adsSettle;
  const settled = new Promise((r) => (adsSettle = r));
  // An ad loaded while the player waits (a load already under way is waited for first), for
  // AD_WAIT_MS at most: is it ready?
  const loadNow = async (kind, prepare) => {
    const until = sleep(AD_WAIT_MS);
    const busy = loads.busy();
    if (busy) await Promise.race([busy, until]);
    if (!ready[kind]) await Promise.race([prepare(), until]);
    return ready[kind];
  };
  // the ads that went unloaded load behind this one, once it covers the game
  const behindAd = () => {
    loads.want('reward');
    loads.want('inter');
    loads.run();
  };

  // In-app purchases via cordova-plugin-purchase (global CdvPurchase).
  const CP = window.CdvPurchase;
  const store = CP?.store;
  const storePlatform = CP ? (isIOS ? CP.Platform.APPLE_APPSTORE : CP.Platform.GOOGLE_PLAY) : null;
  const seenTx = new Set(JSON.parse(localStorage.getItem('koidrift.tx') || '[]'));
  const grantSku = (sku, txId) => {
    if (txId && seenTx.has(txId)) return;
    const p = CONFIG.products.find((x) => x.sku === sku);
    if (txId) {
      seenTx.add(txId);
      // A one-time item bought here must not be granted again when the store reports it as owned
      // at the next start (that would pay its coins twice).
      if (p && p.type !== 'consumable') seenTx.add('owned:' + sku);
      localStorage.setItem('koidrift.tx', JSON.stringify([...seenTx].slice(-200)));
    }
    if (p) listeners.grant?.(p.grant, sku);
  };
  const setupStore = async () => {
    store.register(
      CONFIG.products.map((p) => ({
        id: p.sku,
        type: p.type === 'consumable' ? CP.ProductType.CONSUMABLE : CP.ProductType.NON_CONSUMABLE,
        platform: storePlatform,
      })),
    );
    store.when().approved((tx) => {
      for (const p of tx.products) grantSku(p.id, tx.transactionId);
      tx.finish();
    });
    await store.initialize([storePlatform]);
    for (const p of CONFIG.products) {
      if (p.type !== 'consumable' && store.owned(p.sku)) grantSku(p.sku, 'owned:' + p.sku);
    }
  };

  async function showReward() {
    ready.reward = false;
    rewardEarned = false;
    listeners.adStart?.();
    // a moment for the ad to cover the game, then the next loads behind it
    let open = true;
    const behind = setTimeout(() => open && behindAd(), 1000);
    try {
      const closed = untilDismissed().then(() => sleep(300)).then(() => null); // reward event can trail the close
      const item = await Promise.race([AdMob.showRewardVideoAd(), closed]);
      return rewardEarned || !!(item && (item.amount || item.type));
    } catch {
      return rewardEarned;
    } finally {
      open = false;
      clearTimeout(behind);
      onDismiss = null;
      listeners.adEnd?.();
      loads.want('reward');
    }
  }

  return {
    ...base,
    name: 'native',
    async init() {
      // In-app purchases connect in the background: Play Billing can be slow or missing (no Play
      // Store on the device), and the game must never wait on it. Purchases work once it is ready.
      if (store) setupStore().catch((e) => console.warn('Store unavailable', e));
      // Order follows the plugin's v9 guide: Google UMP consent first; the SDK starts (with the first ad load) only if ads may be requested.
      try {
        let info = await AdMob.requestConsentInfo();
        if (info?.isConsentFormAvailable && info.status === 'REQUIRED') info = await AdMob.showConsentForm();
        consentHasPrivacyOptions = info?.privacyOptionsRequirementStatus === 'REQUIRED';
        adsAllowed = info?.canRequestAds !== false;
        if (adsAllowed) {
          if (isIOS) {
            const st = await AdMob.trackingAuthorizationStatus();
            if (st?.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
          }
          // the SDK starts behind the title (its own page takes a phone about a second); the ads
          // themselves load later, see adLoads
          loads.want('reward');
          loads.want('inter');
          startSdk().then(adsSettle, adsSettle);
        } else adsSettle();
      } catch (e) {
        adsAllowed = false;
        adsSettle();
        console.warn('AdMob unavailable', e);
      }
    },
    adsSettled: () => settled,
    rewardedAvailable: () => adsAllowed,
    async showRewarded() {
      if (!adsAllowed) return false;
      if (ready.reward) return showReward();
      // loaded now, with the game held still meanwhile (until the ad has come and gone: see adLoads)
      listeners.adWait?.(true);
      try {
        if (await loadNow('reward', prepareReward)) return await showReward();
      } finally {
        listeners.adWait?.(false);
      }
      listeners.noVideo?.();
      return false;
    },
    async showInterstitial() {
      if (!adsAllowed) return;
      const waited = !ready.inter;
      // not ready (the first of a session): loaded now, the game held still meanwhile (see adLoads)
      if (waited) {
        listeners.adWait?.(true);
        if (!(await loadNow('inter', prepareInter))) return listeners.adWait?.(false);
      }
      ready.inter = false;
      listeners.adStart?.();
      try {
        const closed = untilDismissed();
        await AdMob.showInterstitial();
        // it covers the game now: the next loads go on behind it
        setTimeout(behindAd, 500);
        // Keep the game paused and muted until the ad is closed (time cap in case the event never arrives).
        await Promise.race([closed, sleep(60000)]);
      } catch {
        /* no fill or failed to show: skip silently */
      } finally {
        onDismiss = null;
        listeners.adEnd?.();
        if (waited) listeners.adWait?.(false);
        loads.want('inter');
      }
    },
    iapAvailable: () => !!store,
    price(sku) {
      return store?.get(sku, storePlatform)?.pricing?.price || base.price(sku);
    },
    async purchase(sku) {
      const offer = store?.get(sku, storePlatform)?.getOffer();
      if (!offer) return false;
      const err = await offer.order();
      return !err;
    },
    canRestore: () => !!store,
    async restore() {
      if (!store) return;
      await store.restorePurchases();
      for (const p of CONFIG.products) {
        if (p.type !== 'consumable' && store.owned(p.sku)) grantSku(p.sku, 'owned:' + p.sku);
      }
    },
    hasPrivacyOptions: () => consentHasPrivacyOptions,
    async showPrivacyOptions() {
      try {
        if (AdMob.showPrivacyOptionsForm) await AdMob.showPrivacyOptionsForm();
        else await AdMob.showConsentForm();
      } catch (e) {
        console.warn(e);
      }
    },
    haptic(kind) {
      if (koiHaptics) {
        koiHaptics.play({ kind }).catch(() => {});
        return;
      }
      if (!Haptics) return;
      const note = { success: 'SUCCESS', warning: 'WARNING', error: 'ERROR' }[kind];
      const p = note
        ? Haptics.notification?.({ type: note })
        : Haptics.impact?.({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
      p?.catch?.(() => {});
    },
  };
}

// ---------- CrazyGames ----------

async function createCrazyGames() {
  if (!window.CrazyGames?.SDK) await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js');
  const SDK = window.CrazyGames.SDK;
  const adsOn = CONFIG.portalAds !== false;
  // Hide video buttons for the rest of the session once CrazyGames says ads are disabled
  // (Basic Launch) or blocked, so no button is left that does nothing.
  let videosOff = !adsOn;
  const ad = (type) =>
    new Promise((resolve) => {
      SDK.ad.requestAd(type, {
        adStarted: () => listeners.adStart?.(),
        adFinished: () => {
          listeners.adEnd?.();
          resolve(true);
        },
        adError: (e) => {
          listeners.adEnd?.();
          if (e?.code === 'adsDisabled' || e?.code === 'adblock') videosOff = true;
          resolve(false);
        },
      });
    });
  // CrazyGames' own mute setting takes priority over the game's sound settings.
  const applyMute = () => listeners.mute?.(!!SDK.game.settings?.muteAudio);
  return {
    ...base,
    name: 'crazygames',
    storage: SDK.data,
    async init() {
      await SDK.init();
      applyMute();
      SDK.game.addSettingsChangeListener?.(applyMute);
    },
    rewardedAvailable: () => !videosOff,
    async showRewarded() {
      if (videosOff) return false;
      const ok = await ad('rewarded');
      if (!ok) listeners.noVideo?.();
      return ok;
    },
    async showInterstitial() {
      if (adsOn) await ad('midgame');
    },
    gameplayStart: () => SDK.game.gameplayStart(),
    gameplayStop: () => SDK.game.gameplayStop(),
    loadingDone: () => SDK.game.loadingStop?.(),
    happyTime: () => SDK.game.happytime?.(),
  };
}

// ---------- Poki ----------

async function createPoki() {
  if (!window.PokiSDK) await loadScript('https://game-cdn.poki.com/scripts/v2/poki-sdk.js');
  const P = window.PokiSDK;
  return {
    ...base,
    name: 'poki',
    async init() {
      await P.init();
    },
    rewardedAvailable: () => true,
    async showRewarded() {
      try {
        const ok = await P.rewardedBreak(() => listeners.adStart?.());
        return !!ok;
      } finally {
        listeners.adEnd?.();
      }
    },
    async showInterstitial() {
      try {
        await P.commercialBreak(() => listeners.adStart?.());
      } finally {
        listeners.adEnd?.();
      }
    },
    gameplayStart: () => P.gameplayStart(),
    gameplayStop: () => P.gameplayStop(),
    loadingDone: () => P.gameLoadingFinished(),
  };
}

// ---------- facade ----------

export const platform = { ...base };

export async function initPlatform() {
  const kind = detect();
  let impl = base;
  try {
    if (kind === 'native') impl = await createNative();
    else if (kind === 'crazygames') impl = await createCrazyGames();
    else if (kind === 'poki') impl = await createPoki();
    else if (kind === 'dev') impl = dev;
    Object.assign(platform, impl);
    const init = platform.init();
    if (kind === 'native') {
      // Never keep the loading screen up behind ad consent or network calls on a phone: after a
      // few seconds the game starts and ad setup finishes in the background.
      init.catch((e) => console.warn('Platform init failed', e));
      await Promise.race([init, new Promise((r) => setTimeout(r, NATIVE_INIT_WAIT_MS))]);
    } else {
      await init;
    }
  } catch (e) {
    console.warn('Platform init failed, falling back to plain web', e);
    Object.assign(platform, base);
  }
  return platform.name;
}

export function onGrant(fn) {
  listeners.grant = fn;
}
/** wait(true/false): a video the player asked for is being loaded (the game holds still meanwhile). */
export function onAd(start, end, noVideo, wait) {
  listeners.adStart = start;
  listeners.adEnd = end;
  listeners.noVideo = noVideo;
  listeners.adWait = wait;
}
/** Called with true when the host page asks for silence (CrazyGames' mute setting). */
export function onForcedMute(fn) {
  listeners.mute = fn;
}

/** Analytics hook. Swap the body for GameAnalytics / Firebase when launching (free tiers). */
export function track(name, params = {}) {
  const e = { name, ...params, t: Date.now() };
  events.push(e);
  if (events.length > 300) events.shift();
  if (platform.name === 'dev') console.debug('[track]', name, params);
}
window.__koiEvents = events;
