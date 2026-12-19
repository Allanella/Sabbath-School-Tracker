const CACHE_NAME = 'ss-tracker-v20261219c';
const urlsToCache = [
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(urlsToCache))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    const hadOldCaches = cacheNames.some((cacheName) => cacheName !== CACHE_NAME);

    await Promise.all(
      cacheNames.map((cacheName) => {
        if (cacheName !== CACHE_NAME) {
          return caches.delete(cacheName);
        }
        return Promise.resolve();
      })
    );

    await self.clients.claim();

    if (!hadOldCaches) {
      return;
    }

    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.all(
      windowClients.map((client) => {
        if (typeof client.navigate === 'function') {
          return client.navigate(client.url);
        }
        return Promise.resolve();
      })
    );
  })());
});

self.addEventListener('fetch', (event) => {
  if (!(event.request.url.indexOf('http') === 0)) return;

  if (event.request.url.includes('onrender.com') ||
      event.request.url.includes('/api/')) {
    return;
  }

  if (event.request.mode === 'navigate' || event.request.destination === 'document') {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(() => caches.match('/manifest.json'))
    );
    return;
  }

  if (event.request.url.includes('/assets/')) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const contentType = response.headers.get('content-type') || '';
        if (
          !response ||
          response.status !== 200 ||
          response.type !== 'basic' ||
          contentType.includes('text/html')
        ) {
          return response;
        }

        const responseToCache = response.clone();
        caches.open(CACHE_NAME)
          .then((cache) => {
            cache.put(event.request, responseToCache);
          });

        return response;
      })
      .catch(() => {
        return caches.match(event.request);
      })
  );
});
