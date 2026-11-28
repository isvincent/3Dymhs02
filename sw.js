// 楊梅高中 3D 校園圖誌 PWA Service Worker（離線快取核心資源）
const CACHE_NAME = 'ymhs-campus-atlas-v8';
const CORE_ASSETS = [
  './',
  './index.html',
  './vendor/three.min.js',
  './game/game.js',
  './game/game.css',
  './assets/campus-map.png',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function saveToCache(req, res) {
  if (res && res.status === 200 && res.type === 'basic') {
    const clone = res.clone();
    caches.open(CACHE_NAME).then(cache => cache.put(req, clone));
  }
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 頁面（HTML）採網路優先：線上一律取得最新版，離線時才退回快取
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then(res => saveToCache(req, res))
        .catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }

  // 靜態資源（Three.js、圖示、圖片）採快取優先並於背景更新
  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req).then(res => saveToCache(req, res)).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
