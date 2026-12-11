// 離線快取：APP 畫面檔；API 資料不經過這裡（由 app.js 自己存 localStorage）
const CACHE = 'travel-v21';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'rules.js', 'more.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'tab-trip.jpg', 'tab-price.jpg', 'tab-ocr.jpg', 'tab-wc.jpg', 'tab-guide.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // 有網路就拿最新版並更新快取；沒網路才用快取（改版後打開一次就生效）
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
