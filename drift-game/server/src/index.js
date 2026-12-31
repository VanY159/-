// Роздає гру і з'єднує годинник із нею. Нічого не зберігає: лише пересилає короткі повідомлення.
// Кімната = шестизначний код із годинника. У кожній по одному сокету на роль: watch і game.
import { DurableObject } from "cloudflare:workers";
import files from "../files/index.js";

const PEER = { watch: "game", game: "watch" };
const MAX_LENGTH = 64;

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		if (url.pathname !== "/ws") return serve(request, url.pathname);
		if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Expected websocket", { status: 426 });
		const code = url.searchParams.get("code") ?? "";
		const role = url.searchParams.get("role") ?? "";
		if (!/^\d{6}$/.test(code) || !Object.hasOwn(PEER, role)) return new Response("Bad code or role", { status: 400 });
		return env.ROOM.getByName(code).fetch(request);
	},
};

function serve(request, path) {
	const name = path === "/" ? "/index.html" : path;
	if (!Object.hasOwn(files, name)) return new Response("Not found", { status: 404 });
	if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
	const { body, type, etag } = files[name];
	// браузер щоразу питає, чи файл змінився, і зазвичай отримує коротке «ні»
	const headers = { "Content-Type": type, "Cache-Control": "no-cache", ETag: etag, "X-Content-Type-Options": "nosniff" };
	const known = (request.headers.get("If-None-Match") ?? "").replaceAll("W/", "").split(/\s*,\s*/);
	if (known.includes(etag)) return new Response(null, { status: 304, headers });
	return new Response(request.method === "HEAD" ? null : body, { headers });
}

export class Room extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
	}

	fetch(request) {
		const role = new URL(request.url).searchParams.get("role");
		for (const old of this.ctx.getWebSockets(role)) old.close(4000, "replaced");
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server, [role]);
		const peers = this.live(PEER[role]);
		server.send(peers.length ? "peer:1" : "peer:0");
		for (const ws of peers) this.send(ws, "peer:1");
		return new Response(null, { status: 101, webSocket: client });
	}

	live(role, except) {
		return this.ctx.getWebSockets(role).filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN);
	}

	send(ws, message) {
		try { ws.send(message); } catch { /* сокет саме закривається */ }
	}

	webSocketMessage(ws, message) {
		if (typeof message !== "string" || message.length > MAX_LENGTH) return;
		const [role] = this.ctx.getTags(ws);
		for (const peer of this.live(PEER[role])) this.send(peer, message);
	}

	webSocketClose(ws) { this.left(ws); }
	webSocketError(ws) { this.left(ws); }

	left(ws) {
		const [role] = this.ctx.getTags(ws);
		if (this.live(role, ws).length) return; // його вже замінив новий
		for (const peer of this.live(PEER[role])) this.send(peer, "peer:0");
	}
}
