// Offline support for the self-hosted web build. Bump VERSION on every release.
const VERSION = 'koidrift-1.3.4';
const FILES = [
  './', 'index.html', 'css/styles.css', 'fonts/nunito-latin.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/ui.js', 'js/chapters.js', 'js/map.js', 'js/audio.js', 'js/save.js', 'js/themes.js', 'js/config.js', 'js/platform.js',
  'js/core/game.js', 'js/core/levels.js', 'js/core/leveldata.js', 'js/core/levelworker.js', 'js/core/rng.js', 'js/core/solver.js', 'js/render/renderer.js', 'js/render/art.js', 'js/render/water.js', 'js/render/floorworker.js',
  'js/daily.js', 'js/dailyui.js', 'js/koi/genetics.js', 'js/koi/koiart.js', 'js/koi/sanctuary.js', 'js/koi/sanctuaryui.js',
  'js/koi/pond.js', 'js/koi/decor.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
