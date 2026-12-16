/* Seneca Digest — Service Worker (GĐ3, chỉ cho Seneca Digest, không cache trang hub).
   QUY TẮC PHÁT HÀNH: mỗi lần đổi nội dung seneca-digest.html / data/seneca-quotes.json
   thì TĂNG hậu tố phiên bản của CACHE_NAME (seneca-v1 -> seneca-v2 ...) để cache cũ bị dọn. */
const CACHE_NAME = 'seneca-v1';
const FONT_CACHE_NAME = 'seneca-fonts-v1';
const PRECACHE_URLS = [
  './seneca-digest.html',
  './data/seneca-quotes.json',
  './seneca-manifest.json',
  './icons/seneca-192.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .catch(err => console.warn('[seneca-sw] precache failed:', err))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys
        .filter(key => key.startsWith('seneca-') && key !== CACHE_NAME && key !== FONT_CACHE_NAME)
        .map(key => caches.delete(key))
    ))
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isSenecaPage(url) {
  return url.pathname.endsWith('/seneca-digest.html') || url.pathname.endsWith('seneca-digest.html');
}
function isSeedJson(url) {
  return url.pathname.endsWith('/data/seneca-quotes.json');
}
function isFontRequest(url) {
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  // Font (cross-origin): cache-first trong cache riêng.
  if (!sameOrigin && isFontRequest(url)) {
    event.respondWith(
      caches.open(FONT_CACHE_NAME).then(async cache => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        cache.put(request, response.clone());
        return response;
      })
    );
    return;
  }

  // Mọi URL khác (trang hub...) không bị SW Seneca xử lý.
  if (!sameOrigin || !(isSenecaPage(url) || isSeedJson(url))) return;

  // Điều hướng tới trang Seneca: network-first, hỏng mạng -> bản cache.
  if (request.mode === 'navigate' || isSenecaPage(url)) {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./seneca-digest.html', copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('./seneca-digest.html');
          if (cached) return cached;
          throw new Error('seneca-sw: offline and no cached page');
        })
    );
    return;
  }

  // Seed JSON: stale-while-revalidate.
  event.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then(response => {
          cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
