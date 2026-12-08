// Build-time configuration. Edit before each release (see docs/LAUNCH_PLAYBOOK.md).
export const CONFIG = {
  version: '1.0.0',

  // 'auto' detects: Capacitor app -> 'native'; CrazyGames/Poki SDK present -> that portal;
  // localhost or ?dev -> 'dev' (simulated ads and purchases); otherwise 'web' (no ads).
  // Portal builds set this explicitly so the right SDK is loaded.
  platform: 'web',

  // Public privacy policy (site/privacy.html, published with `npm run site`).
  privacyPolicyUrl: 'https://koidrift.fernpal.com/privacy.html',
  supportEmail: 'hello@fernpal.com',

  admob: {
    // true = Google's public test ads. Set to false only in the production build.
    testing: true,
    // Google's official sample IDs. Replace with your own from the AdMob console.
    // appId (with "~") goes into the native projects: run `npm run native:patch` after changing it.
    android: {
      appId: 'ca-app-pub-3940256099942544~3347511713',
      interstitial: 'ca-app-pub-3940256099942544/1033173712',
      rewarded: 'ca-app-pub-3940256099942544/5224354917',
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
    { sku: 'remove_ads', type: 'non-consumable', fallbackPrice: '$3.99', grant: { noAds: true } },
    { sku: 'coins_small', type: 'consumable', fallbackPrice: '$1.99', grant: { coins: 500 } },
    { sku: 'coins_medium', type: 'consumable', fallbackPrice: '$4.99', grant: { coins: 1500 }, tag: 'Popular' },
    { sku: 'coins_large', type: 'consumable', fallbackPrice: '$9.99', grant: { coins: 4000 }, tag: 'Best value' },
  ],
};
