// Хвіст _worker.js для Cloudflare Pages (константу HTML дописує deploy-cloudflare.sh).
// Сервісний воркер додатку: гра завжди свіжа з сервера, а без мережі запускається з кешу.
const SW = `const C = 'vo-v1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['/', '/manifest.webmanifest', '/icon-180.png', '/icon-512.png'])).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/room/')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request.mode === 'navigate' ? '/' : e.request, k)); } return r; })
    .catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request).then(r => r || caches.match('/'))));
});`;
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const m = /^\/room\/([A-Z0-9]{4,8})$/.exec(u.pathname);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname === '/sw.js') return new Response(SW, { headers: { 'content-type': 'application/javascript', 'cache-control': 'no-cache' } });
    if (u.pathname === '/manifest.webmanifest') return new Response(JSON.stringify({
      id: '/', name: 'Виїзна оптика — 3D гра', short_name: 'Оптика', description: 'Їзди бусом, перевіряй зір і доставляй окуляри — сам або з друзями',
      lang: 'uk', start_url: '/', scope: '/', display: 'fullscreen', display_override: ['fullscreen', 'standalone'], orientation: 'any',
      background_color: '#1f2b36', theme_color: '#1f2b36', icons: [{ src: '/icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    }), { headers: { 'content-type': 'application/manifest+json' } });
    const ic = /^\/icon-(180|512)\.png$/.exec(u.pathname);
    if (ic) return new Response(Uint8Array.from(atob(ICONS[ic[1]]), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
    if (u.pathname !== '/' && u.pathname !== '/index.html') return new Response('Not found', { status: 404 });
    return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
  },
};
