// オフライン対応：キャッシュを先に返し、裏で最新版を取得して次回起動に反映する
const CACHE = 'workout-tracker-v6';
const FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/util.js',
  './js/logic.js',
  './js/plan.js',
  './js/store.js',
  './js/ui.js',
  './js/timer.js',
  './js/sheet.js',
  './js/chart.js',
  './js/views/home.js',
  './js/views/workout.js',
  './js/views/history.js',
  './js/views/stats.js',
  './js/views/menu.js',
  './js/views/exercise.js',
  './js/views/import.js',
  './js/views/settings.js',
  './js/views/inbody.js',
  './js/views/review.js',
  './js/views/trainer.js',
  './js/views/body.js',
  './js/ocr.js',
  './js/review.js',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = req.mode === 'navigate' ? './index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: true });
      const fresh = fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cached);
      if (cached) {
        e.waitUntil(fresh);
        return cached;
      }
      return fresh;
    }),
  );
});
