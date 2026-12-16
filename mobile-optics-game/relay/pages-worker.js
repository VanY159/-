// Хвіст _worker.js для Cloudflare Pages (константу HTML дописує deploy-cloudflare.sh).
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const m = /^\/room\/([A-Z0-9]{4,8})$/.exec(u.pathname);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    if (u.pathname !== '/' && u.pathname !== '/index.html') return new Response('Not found', { status: 404 });
    return new Response(HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
  },
};
