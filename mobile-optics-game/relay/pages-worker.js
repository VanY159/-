// Хвіст _worker.js для Cloudflare Pages (константу HTML дописує deploy-cloudflare.sh).
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const m = /^\/room\/([A-Z0-9]{4,8})$/.exec(u.pathname);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname === '/manifest.webmanifest') return new Response(JSON.stringify({
      name: 'Виїзна оптика — 3D гра', short_name: 'Оптика', start_url: '/', display: 'fullscreen', orientation: 'any',
      background_color: '#1f2b36', theme_color: '#1f2b36', icons: [{ src: '/icon-180.png', sizes: '180x180', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
    }), { headers: { 'content-type': 'application/manifest+json' } });
    const ic = /^\/icon-(180|512)\.png$/.exec(u.pathname);
    if (ic) return new Response(Uint8Array.from(atob(ICONS[ic[1]]), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
    if (u.pathname !== '/' && u.pathname !== '/index.html') return new Response('Not found', { status: 404 });
    return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
  },
};
