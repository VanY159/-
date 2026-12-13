// Офлайн-кеш: файли гри зберігаються після першого запуску (спершу мережа для коду, кеш — для звуків і музики)
const C = 'santa-drive-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const media = /\/assets\//.test(r.url);
  e.respondWith(caches.open(C).then(async (c) => {
    if (media) { const hit = await c.match(r); if (hit) return hit; }
    try { const res = await fetch(r); if (res.ok) c.put(r, res.clone()); return res; }
    catch (err) { const hit = await c.match(r); if (hit) return hit; throw err; }
  }));
});
