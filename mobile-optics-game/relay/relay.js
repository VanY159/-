// Ретранслятор для кооперативу: два гравці (хост і гість) підключаються WebSocket-ом
// до кімнати з кодом гри, і все, що надсилає один, отримує інший. Кімната — Durable Object.
export class Room {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const role = new URL(req.url).searchParams.get('role') === 'host' ? 'host' : 'guest';
    const socks = this.state.getWebSockets();
    const has = r => socks.some(w => (w.deserializeAttachment() || {}).role === r);
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ role });
    // повторне підключення (телефон «заснув», зник зв'язок) замінює старий сокет тієї ж ролі
    for (const w of socks) if ((w.deserializeAttachment() || {}).role === role) { w.serializeAttachment({ role: 'old' }); try { w.close(4000, 'replaced'); } catch (e) { } }
    if (role === 'guest' && !has('host')) { server.send('{"t":"nohost"}'); server.close(1000, 'nohost'); }
    else for (const w of socks) { const r = (w.deserializeAttachment() || {}).role; if (r !== 'old') try { w.send('{"t":"_join"}'); } catch (e) { } }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 65536 || (ws.deserializeAttachment() || {}).role === 'old') return;
    for (const w of this.state.getWebSockets()) if (w !== ws) try { w.send(msg); } catch (e) { }
  }
  webSocketClose(ws) { this.left(ws); }
  webSocketError(ws) { this.left(ws); }
  left(ws) {
    if ((ws.deserializeAttachment() || {}).role === 'old') return;   // замінений сокет — напарник лишився
    for (const w of this.state.getWebSockets()) if (w !== ws) try { w.send('{"t":"_left"}'); } catch (e) { }
  }
}
export default {
  async fetch(req, env) {
    const m = /^\/room\/([A-Z0-9]{4,8})$/.exec(new URL(req.url).pathname);
    if (!m) return new Response('relay ok', { headers: { 'access-control-allow-origin': '*' } });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};
