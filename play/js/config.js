// Build-time configuration. Edit before each release (see docs/LAUNCH_PLAYBOOK.md).
export const CONFIG = {
  version: '1.3.4',

  // 'auto' detects: Capacitor app -> 'native'; CrazyGames/Poki SDK present -> that portal;
  // localhost or ?dev -> 'dev' (simulated ads and purchases); otherwise 'web' (no ads).
  // Portal builds set this explicitly so the right SDK is loaded.
  platform: 'web',

  // Public privacy policy (site/privacy.html, published with `npm run site`).
  privacyPolicyUrl: 'https://koirush.fernpal.com/privacy.html',
  supportEmail: 'hello@fernpal.com',

  // Web portals (CrazyGames, Poki): false hides every video button and skips between-level ads.
  // The CrazyGames Basic Launch build sets this to false, because ads are disabled in that stage.
  portalAds: true,

  admob: {
    // true = Google's public test ads (closed test). Set to false only in the production build.
    testing: true,
    // Android: Koi Rush's own AdMob IDs. iOS: Google's sample IDs until the iOS app is added in AdMob.
    // appId (with "~") goes into the native projects: run `npm run native:patch` after changing it.
    android: {
      appId: 'ca-app-pub-2783875129191484~9979525155',
      interstitial: 'ca-app-pub-2783875129191484/2847527634',
      rewarded: 'ca-app-pub-2783875129191484/1889282140',
    },
    ios: {
      appId: 'ca-app-pub-3940256099942544~1458002511',
      interstitial: 'ca-app-pub-3940256099942544/4411468910',
      rewarded: 'ca-app-pub-3940256099942544/1712485313',
    },
  },

  // Product IDs must match those created in Play Console / App Store Connect.
  products: [
    { sku: 'starter_pack', type: 'non-consumable', fallbackPrice: '$2.99', grant: { noAds: true, coins: 1000, boosters: 3 } },
    { sku: 'remove_ads', type: 'non-consumable', fallbackPrice: '$4.99', grant: { noAds: true, koi: 'kin' } },
    { sku: 'royal_pond', type: 'non-consumable', fallbackPrice: '$2.99', grant: { coins: 1500, theme: 'royal', skin: 'royal' } },
    { sku: 'coins_small', type: 'consumable', fallbackPrice: '$1.99', grant: { coins: 500 } },
    { sku: 'coins_medium', type: 'consumable', fallbackPrice: '$4.99', grant: { coins: 1500 }, tag: 'Popular' },
    { sku: 'coins_large', type: 'consumable', fallbackPrice: '$9.99', grant: { coins: 4000 }, tag: 'Best value' },
  ],
};
