// Cache only public build files. Sessions and game traffic must always go to the server.
self.addEventListener('install', (event) =>
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets))),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('prime-') && key !== cacheName) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !assets.includes(url.pathname)
  )
    return;
  event.respondWith(
    fetch(event.request).catch(async () => (await caches.open(cacheName)).match(url.pathname)),
  );
});
