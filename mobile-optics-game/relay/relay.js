// Ретранслятор для кооперативу «Виїзна оптика»: хост і до 7 гостей підключаються WebSocket-ом
// до кімнати з кодом гри; кожне повідомлення одного гравця отримують усі інші.
// Кімната — Durable Object (WebSocket Hibernation API).
const MAX = 8;
const att = w => w.deserializeAttachment() || {};
export class Room {
  constructor(state) { this.state = state; }
  live() { return this.state.getWebSockets().filter(w => { const a = att(w); return !a.old && !a.gone; }); }
  async fetch(req) {
    const q = new URL(req.url).searchParams;
    const role = q.get('role') === 'host' ? 'host' : 'guest';
    const id = (q.get('id') || '').replace(/[^a-z0-9]/gi, '').slice(0, 16) || Math.random().toString(36).slice(2, 8);
    // повторне підключення (телефон «заснув», зміна мережі) замінює старий сокет того ж гравця
    for (const w of this.live()) { const a = att(w); if (a.id === id || (role === 'host' && a.role === 'host')) { w.serializeAttachment({ ...a, old: 1 }); try { w.close(4000, 'replaced'); } catch (e) { } } }
    const socks = this.live();
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ role, id });
    const host = socks.find(w => att(w).role === 'host');
    if (role === 'guest' && !host) { server.send('{"t":"nohost"}'); server.close(1000, 'nohost'); }
    else if (socks.length >= MAX) { server.send('{"t":"full_room"}'); server.close(1000, 'full'); }
    else if (role === 'guest') { try { host.send(JSON.stringify({ t: '_join', id })); } catch (e) { } }
    else for (const w of socks) {                       // хост (пере)підключився — представити йому всіх гостей
      try { server.send(JSON.stringify({ t: '_join', id: att(w).id })); w.send('{"t":"_host"}'); } catch (e) { }
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 65536 || att(ws).old) return;
    for (const w of this.live()) if (w !== ws) try { w.send(msg); } catch (e) { }
  }
  webSocketClose(ws, code, reason) { this.left(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code, reason); } catch (e) { } }
  webSocketError(ws) { this.left(ws); }
  left(ws) {
    const a = att(ws); if (a.old || a.gone) return;
    ws.serializeAttachment({ ...a, gone: 1 });
    const msg = JSON.stringify({ t: '_left', id: a.id, role: a.role });
    for (const w of this.live()) if (w !== ws) try { w.send(msg); } catch (e) { }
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
