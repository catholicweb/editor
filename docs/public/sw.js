// Service Worker. Caches ONLY the app itself: never API or content responses,
// which change and can hold personal data.
const CACHE_NAME = 'editor-parroquia-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.add('/')));
  self.skipWaiting();
});

async function store(key, response) {
  if (response.ok) (await caches.open(CACHE_NAME)).put(key, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Pages: network first, so a new deploy is picked up; cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => (url.pathname === '/' && !url.search ? store('/', res) : res))
        .catch(() => caches.match('/'))
    );
    return;
  }

  // Build assets have content hashes in their names: cache first is safe.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => store(request, res)))
    );
  }
});

// Drop older caches (v2 held API responses).
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});
