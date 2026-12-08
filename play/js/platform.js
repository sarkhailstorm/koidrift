// One interface over every distribution channel:
//   native      Capacitor app (Android/iOS): AdMob + Google Play Billing / StoreKit
//   crazygames  CrazyGames SDK v3 ads
//   poki        Poki SDK v2 ads
//   dev         simulated ads and purchases for local testing
//   web         self-hosted PWA, no ads
// API names for the third-party SDKs follow their public docs. Re-check them against the
// current docs before each submission (see docs/LAUNCH_PLAYBOOK.md).

import { CONFIG } from './config.js';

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
  async init() {},
  rewardedAvailable: () => false,
  async showRewarded() { return false; },
  async showInterstitial() {},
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
    navigator.vibrate(kind === 'heavy' ? 30 : kind === 'medium' ? 16 : 8);
  },
};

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

  const prepareInter = () =>
    AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: CONFIG.admob.testing })
      .then(() => (ready.inter = true))
      .catch(() => (ready.inter = false));
  const prepareReward = () =>
    AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: CONFIG.admob.testing })
      .then(() => (ready.reward = true))
      .catch(() => (ready.reward = false));

  // In-app purchases via cordova-plugin-purchase (global CdvPurchase).
  const CP = window.CdvPurchase;
  const store = CP?.store;
  const storePlatform = CP ? (isIOS ? CP.Platform.APPLE_APPSTORE : CP.Platform.GOOGLE_PLAY) : null;
  const seenTx = new Set(JSON.parse(localStorage.getItem('koidrift.tx') || '[]'));
  const grantSku = (sku, txId) => {
    if (txId && seenTx.has(txId)) return;
    if (txId) {
      seenTx.add(txId);
      localStorage.setItem('koidrift.tx', JSON.stringify([...seenTx].slice(-200)));
    }
    const p = CONFIG.products.find((x) => x.sku === sku);
    if (p) listeners.grant?.(p.grant, sku);
  };

  return {
    ...base,
    name: 'native',
    async init() {
      // Order follows the plugin's v9 guide: Google UMP consent first, then initialize only if ads may be requested.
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
          await AdMob.initialize({ initializeForTesting: CONFIG.admob.testing });
          AdMob.addListener('onRewardedVideoAdReward', () => (rewardEarned = true)); // RewardAdPluginEvents.Rewarded
          AdMob.addListener('onRewardedVideoAdDismissed', () => onDismiss?.()); // RewardAdPluginEvents.Dismissed
          AdMob.addListener('interstitialAdDismissed', () => onDismiss?.()); // InterstitialAdPluginEvents.Dismissed
          prepareInter();
          prepareReward();
        }
      } catch (e) {
        adsAllowed = false;
        console.warn('AdMob unavailable', e);
      }
      if (store) {
        try {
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
        } catch (e) {
          console.warn('Store unavailable', e);
        }
      }
    },
    rewardedAvailable: () => adsAllowed,
    async showRewarded() {
      if (!adsAllowed) return false;
      if (!ready.reward) await prepareReward();
      if (!ready.reward) return false;
      ready.reward = false;
      rewardEarned = false;
      listeners.adStart?.();
      try {
        const closed = untilDismissed().then(() => sleep(300)).then(() => null); // reward event can trail the close
        const item = await Promise.race([AdMob.showRewardVideoAd(), closed]);
        return rewardEarned || !!(item && (item.amount || item.type));
      } catch {
        return rewardEarned;
      } finally {
        onDismiss = null;
        listeners.adEnd?.();
        prepareReward();
      }
    },
    async showInterstitial() {
      if (!adsAllowed) return;
      if (!ready.inter) {
        prepareInter();
        return;
      }
      ready.inter = false;
      listeners.adStart?.();
      try {
        const closed = untilDismissed();
        await AdMob.showInterstitial();
        // Keep the game paused and muted until the ad is closed (time cap in case the event never arrives).
        await Promise.race([closed, sleep(60000)]);
      } catch {
        /* no fill or failed to show: skip silently */
      } finally {
        onDismiss = null;
        listeners.adEnd?.();
        prepareInter();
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
      Haptics?.impact?.({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' }).catch?.(() => {});
    },
  };
}

// ---------- CrazyGames ----------

async function createCrazyGames() {
  if (!window.CrazyGames?.SDK) await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js');
  const SDK = window.CrazyGames.SDK;
  const ad = (type) =>
    new Promise((resolve) => {
      SDK.ad.requestAd(type, {
        adStarted: () => listeners.adStart?.(),
        adFinished: () => {
          listeners.adEnd?.();
          resolve(true);
        },
        adError: () => {
          listeners.adEnd?.();
          resolve(false);
        },
      });
    });
  return {
    ...base,
    name: 'crazygames',
    async init() {
      await SDK.init();
    },
    rewardedAvailable: () => true,
    showRewarded: () => ad('rewarded'),
    async showInterstitial() {
      await ad('midgame');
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
    await platform.init();
  } catch (e) {
    console.warn('Platform init failed, falling back to plain web', e);
    Object.assign(platform, base);
  }
  return platform.name;
}

export function onGrant(fn) {
  listeners.grant = fn;
}
export function onAd(start, end) {
  listeners.adStart = start;
  listeners.adEnd = end;
}

/** Analytics hook. Swap the body for GameAnalytics / Firebase when launching (free tiers). */
export function track(name, params = {}) {
  const e = { name, ...params, t: Date.now() };
  events.push(e);
  if (events.length > 300) events.shift();
  if (platform.name === 'dev') console.debug('[track]', name, params);
}
window.__koiEvents = events;
