// Кермо з годинника: приймає напрям сили тяжіння з датчика, перетворює на кут керма -1..1.
// Гра (scripts/game.gd) читає window.wheel: on, steer, hand, lost; викликає setState(), take() і buzz().
// Під час гри екран чіпати не треба: старт, повтор і продовження - жестами керма,
// а рівне положення береться щоразу під час відліку.
'use strict';

const WheelMath = (() => {
	const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
	const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
	const MIN_TURN = 12 * Math.PI / 180;

	// Кут повороту від нейтралі навколо осі керма. Вісь задана в координатах годинника.
	const angle = (cal, g) => {
		const flat = (v) => { const d = dot(v, cal.axis); return v.map((c, i) => c - cal.axis[i] * d); };
		const a = flat(cal.zero), b = flat(g);
		return Math.atan2(dot(cal.axis, cross(a, b)), dot(a, b));
	};

	// Три пози: рівно, праворуч, ліворуч. З них знаходимо вісь, тож неважливо, як сидить годинник.
	// Повертає null, якщо рух замалий або пози не по різні боки від нейтралі.
	const calibrate = (zero, right, left) => {
		// кінець вектора тяжіння описує коло; вісь - нормаль до площини цього кола
		const sub = (a, b) => a.map((v, i) => v - b[i]);
		const axis = cross(sub(zero, left), sub(right, zero));
		if (Math.hypot(...axis) < 1e-4) return null;
		const cal = { zero: norm(zero), axis: norm(axis), right: 1, left: 1 };
		// кермо майже лежить: тяжіння йде вздовж осі, і повороту не видно
		if (Math.hypot(...cross(cal.axis, cal.zero)) < 0.25) return null;
		cal.right = angle(cal, right);
		cal.left = -angle(cal, left);
		return cal.right > MIN_TURN && cal.left > MIN_TURN ? cal : null;
	};

	const steer = (cal, g) => {
		const a = angle(cal, g);
		const s = Math.max(-1, Math.min(1, a > 0 ? a / cal.right : a / cal.left));
		const dead = 0.05;
		return Math.abs(s) < dead ? 0 : Math.sign(s) * (Math.abs(s) - dead) / (1 - dead);
	};

	// Різкий кидок керма від центру = ручник. Час береться з годинника, щоб затримки мережі не обманювали.
	class Flick {
		constructor() { this.past = []; this.until = -1; this.ready = -1; }
		push(s, t) {
			if (this.past.length && t < this.past.at(-1)[1]) { this.past = []; this.until = this.ready = -1; }
			this.past.push([s, t]);
			while (t - this.past[0][1] > 180) this.past.shift();
			const moved = (s - this.past[0][0]) * Math.sign(s);
			if (Math.abs(s) > 0.5 && moved > 0.55 && t > this.ready) { this.until = t + 320; this.ready = t + 800; }
			return t < this.until;
		}
	}
	// Нове «рівно» з поз, зібраних під час відліку. null, якщо рука рухалась або кермо явно повернуте.
	const recentre = (cal, poses) => {
		if (poses.length < 5) return null;
		const mean = norm(poses.reduce((a, v) => a.map((c, i) => c + v[i]), [0, 0, 0]));
		if (poses.some((p) => dot(p, mean) < Math.cos(12 * Math.PI / 180))) return null;
		return Math.abs(angle(cal, mean)) < 30 * Math.PI / 180 ? { ...cal, zero: mean } : null;
	};

	// Жест «тримай»: спрацьовує один раз, коли умова не переривається ms мілісекунд.
	class Hold {
		constructor(ms) { this.ms = ms; this.since = null; }
		push(yes, now) {
			if (!yes) { this.since = null; return 0; }
			this.since ??= now;
			return Math.min(1, (now - this.since) / this.ms);
		}
	}
	return { calibrate, steer, angle, norm, recentre, Flick, Hold };
})();

if (typeof module !== 'undefined') module.exports = WheelMath;

if (typeof window !== 'undefined') {
	const wheel = window.wheel = { on: false, steer: 0, hand: false, lost: false, setState, take, buzz };
	const STALE = 500;
	const store = {
		get(k) { try { return JSON.parse(localStorage.getItem('wheel.' + k)); } catch { return null; } },
		set(k, v) { try { localStorage.setItem('wheel.' + k, JSON.stringify(v)); } catch { /* приватний режим */ } },
	};
	let ws = null, wanted = false, retry = 0, peer = false, state = 'menu', cal = store.get('cal');
	let g = null, lastT = 0, seen = -1e9, flick = new WheelMath.Flick(), calibrating = false, lock = null, collect = null;
	let straight = [], go = false, armed = false, entered = 0, tries = 0;
	const turn = new WheelMath.Hold(1000), still = new WheelMath.Hold(1500);

	document.head.insertAdjacentHTML('beforeend', `<style>
#wheel-open,#wheel button{font:600 17px/1.2 system-ui,sans-serif;color:#f6efe2;background:#2b1f31d9;border:0;border-radius:10px;padding:14px 18px;min-height:48px;cursor:pointer}
#wheel-open{position:fixed;right:max(16px,env(safe-area-inset-right));top:max(16px,env(safe-area-inset-top));z-index:5}
#wheel-lost{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:5;background:#c9372c;padding:10px 16px;border-radius:10px;white-space:nowrap}
#wheel-tip{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:5;overflow:hidden;color:#f6efe2;background:#2b1f31e6;padding:14px 20px;border-radius:10px;font:600 19px/1.2 system-ui,sans-serif;text-align:center;width:max-content;max-width:86vw;box-sizing:border-box}
#wheel-tip i{position:absolute;inset:0;background:#e8742c;transform-origin:left;transform:scaleX(0)}#wheel-tip span{position:relative}
#wheel{position:fixed;inset:0;z-index:6;overflow:auto;background:#1f1624f2;display:flex;touch-action:manipulation}
#wheel section{margin:auto;width:min(560px,100%);padding:24px;box-sizing:border-box}
#wheel h2{margin:0 0 6px;font-size:30px}#wheel p{margin:0 0 16px;font-weight:400}
#wheel .row{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 16px}
#wheel input{font:700 26px system-ui;letter-spacing:4px;width:8.2em;padding:10px 14px;border:0;border-radius:10px;background:#f6efe2;color:#2b1f31}
#wheel button.main{background:#ffc531;color:#2b1f31}#wheel button:disabled{opacity:.4}
#wheel-status[data-ok="1"]{color:#ffc531}
#wheel-dial{display:block;width:150px;height:150px;margin:0 auto 16px;border:14px solid #f6efe2;border-radius:50%;box-sizing:border-box;position:relative}
#wheel-dial::before,#wheel-dial::after{content:"";position:absolute;background:#f6efe2}
#wheel-dial::before{left:0;right:0;top:54px;height:14px}#wheel-dial::after{left:54px;top:61px;bottom:0;width:14px}
#wheel-dial i{position:absolute;left:54px;top:-14px;width:14px;height:14px;background:#ff5a3c}
@media (orientation:landscape) and (max-height:500px){
#wheel section{width:min(860px,100%);padding:14px 24px;display:grid;grid-template-columns:1fr 1fr;column-gap:32px;align-items:center}
#wheel h2{font-size:24px}#wheel p,#wheel .row{margin-bottom:10px}#wheel-live{grid-column:2;grid-row:1/span 5}}
#wheel [hidden],#wheel[hidden],#wheel-open[hidden],#wheel-lost[hidden],#wheel-tip[hidden]{display:none}
</style>`);
	document.body.insertAdjacentHTML('beforeend', `
<button id="wheel-open" hidden>Кермо з годинника</button>
<div id="wheel-lost" role="status" hidden>Годинник не на зв'язку</div>
<div id="wheel-tip" role="status" hidden><i></i><span></span></div>
<div id="wheel" hidden><section>
<h2>Кермо з годинника</h2>
<p>Відкрий на годиннику застосунок «Кермо» і введи код з його екрана.</p>
<form class="row"><input id="wheel-code" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="000 000" aria-label="Код з годинника"><button class="main">Під'єднати</button></form>
<p id="wheel-status" role="status"></p>
<div id="wheel-live" hidden><div id="wheel-dial"><i></i></div>
<p id="wheel-hint"></p>
<div class="row"><button id="wheel-cal" type="button">Калібрувати</button></div></div>
<div class="row"><button id="wheel-close" type="button">Готово</button><button id="wheel-off" type="button" hidden>Вимкнути кермо</button></div>
</section></div>`);
	const $ = (id) => document.getElementById(id);
	const HINT = 'Тримай руки так, ніби перед тобою кермо, і повертай. Різкий кидок убік вмикає ручник.';
	const status = (text, ok) => { $('wheel-status').textContent = text; $('wheel-status').dataset.ok = ok ? 1 : 0; };
	const fresh = () => performance.now() - seen < STALE;

	function setState(next) {
		if (next === 'race' && state === 'count' && cal) {
			const now = performance.now();
			const fixed = WheelMath.recentre(cal, straight.filter((p) => now - p[1] < 700).map((p) => p[0]));
			if (fixed) { cal = fixed; store.set('cal', cal); }
		}
		state = next;
		straight = []; go = armed = false; entered = performance.now();
		$('wheel-open').hidden = next !== 'menu';
		if (next !== 'menu') { $('wheel').hidden = true; awake(); }
	}

	function take() { const was = go; go = false; return was; }

	// Жести замість кнопок. Повертає [текст, частка виконання].
	function gesture(now) {
		if (!wheel.on || !$('wheel').hidden) { turn.push(false); still.push(false); return ['', 0]; }
		if (state === 'count') return ['Тримай кермо рівно', 0];
		let done = 0, text = '';
		if (state === 'menu') {
			// спершу кермо має побувати рівно, щоб останній поворот заїзду не запустив новий
			if (Math.abs(wheel.steer) < 0.3 && now - entered > 1500) armed = true;
			done = turn.push(armed && wheel.steer > 0.75, now);
			text = 'Поверни кермо праворуч і тримай, щоб їхати';
		} else if (state === 'hold') {
			done = still.push(Math.abs(wheel.steer) < 0.25, now);
			text = 'Тримай кермо рівно, щоб їхати далі';
		}
		if (done >= 1) { go = true; armed = false; turn.push(false); still.push(false); buzz(80); }
		return [text, done];
	}

	function buzz(ms) { if (ws?.readyState === 1 && peer) ws.send('buzz:' + Math.round(ms)); }

	// екран телефону не чіпаємо пальцем, тож просимо його не гаснути
	async function awake() {
		if (!wanted || lock || document.hidden) return;
		try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; }
	}
	document.addEventListener('visibilitychange', awake);

	function connect() {
		const code = $('wheel-code').value.replace(/\D/g, '');
		clearTimeout(retry);
		if (ws) { ws.onclose = null; ws.close(); }
		peer = false;
		status("З'єднання…");
		const socket = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?role=game&code=${code}`);
		socket.onmessage = (e) => receive(String(e.data));
		socket.onclose = (e) => {
			peer = false;
			if (!wanted) return;
			if (e.code === 4000) { status('Цей код відкрито на іншому екрані.'); wanted = false; return; }
			status("Немає зв'язку, пробую ще…");
			retry = setTimeout(connect, 1500);
		};
	}

	function receive(m) {
		if (m === 'peer:1' || m === 'peer:0') {
			peer = m === 'peer:1';
			status(peer ? 'Годинник під\'єднано.' : 'Чекаю на годинник. Перевір код і чи відкритий там «Кермо».', peer);
			store.set('code', $('wheel-code').value);
			if (peer && cal && !calibrating) closeSoon();
			return;
		}
		const p = m.split(',');
		if (p[0] !== 'g' || p.length !== 5) return;
		const n = p.slice(1).map(Number);
		if (!n.every(Number.isFinite) || Math.hypot(n[0], n[1], n[2]) < 1) return;
		const raw = WheelMath.norm(n.slice(0, 3)), t = n[3], dt = t - lastT;
		lastT = t;
		const k = !g || dt <= 0 || dt > 400 ? 1 : 1 - Math.exp(-dt / 45);
		g = WheelMath.norm(raw.map((v, i) => g && k < 1 ? g[i] + (v - g[i]) * k : v));
		seen = performance.now();
		collect?.push(raw);
		if (state === 'count') straight.push([raw, seen]);
		if (!cal && !calibrating && !tries && !$('wheel').hidden) calibrate();
		if (cal && !calibrating) {
			wheel.steer = WheelMath.steer(cal, g);
			wheel.hand = flick.push(wheel.steer, t);
		}
	}

	const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
	async function pose(text) {
		for (let s = 3; s > 0; s--) { $('wheel-hint').textContent = `${text} ${s}`; await sleep(1000); }
		collect = [];
		await sleep(600);
		const all = collect;
		collect = null;
		if (all.length < 5) throw new Error('Годинник мовчить. Перевір, чи не згас його екран.');
		return WheelMath.norm(all.reduce((a, v) => a.map((c, i) => c + v[i]), [0, 0, 0]));
	}

	async function closeSoon() { await sleep(1800); if (cal && !calibrating) $('wheel').hidden = true; }

	async function calibrate() {
		calibrating = true;
		tries++;
		wheel.steer = 0; wheel.hand = false;
		$('wheel-cal').disabled = true;
		try {
			const zero = await pose('Тримай уявне кермо рівно…');
			buzz(60);
			const right = await pose('Поверни праворуч до упору і тримай…');
			buzz(60);
			const left = await pose('Тепер ліворуч до упору і тримай…');
			buzz(150);
			const next = WheelMath.calibrate(zero, right, left);
			if (!next) throw new Error('Не бачу повороту. Тримай кермо вертикально, як у машині, а не лежачи, і повертай сильніше.');
			cal = next;
			flick = new WheelMath.Flick();
			store.set('cal', cal);
			$('wheel-hint').textContent = 'Готово! ' + HINT;
			tries = 0;
			closeSoon();
		} catch (e) {
			$('wheel-hint').textContent = e.message + (tries < 4 ? ' Зараз спробуємо ще раз.' : '');
			if (tries < 4) { await sleep(4500); if (!$('wheel').hidden && fresh()) return calibrate(); }
		}
		calibrating = false;
		$('wheel-cal').disabled = false;
		$('wheel-cal').textContent = 'Калібрувати ще раз';
	}

	setInterval(() => {
		const live = fresh();
		wheel.on = Boolean(wanted && cal && live && !calibrating);
		if (!wheel.on) { wheel.steer = 0; wheel.hand = false; }
		wheel.lost = Boolean(wanted && cal && performance.now() - seen > 1200);
		$('wheel-lost').hidden = !((state === 'race' || state === 'hold') && wanted && cal && !live);
		const [tip, part] = gesture(performance.now());
		$('wheel-tip').hidden = !tip;
		$('wheel-tip').lastChild.textContent = tip;
		$('wheel-tip').firstChild.style.transform = `scaleX(${part})`;
		if ($('wheel').hidden) return;
		$('wheel-live').hidden = !live && !calibrating;
		$('wheel-off').hidden = !wanted;
		$('wheel-dial').style.transform = `rotate(${wheel.steer * 90}deg)`;
		if (live && !cal && !calibrating && !$('wheel-hint').textContent) $('wheel-hint').textContent = 'Датчик чути.';
		if (live && cal && !calibrating && !$('wheel-hint').textContent) $('wheel-hint').textContent = HINT;
	}, 50);
	setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); }, 15000);

	$('wheel-code').value = store.get('code') ?? '';
	$('wheel').querySelector('form').onsubmit = (e) => {
		e.preventDefault();
		if ($('wheel-code').value.replace(/\D/g, '').length !== 6) { status('У коді має бути шість цифр.'); return; }
		$('wheel-code').blur();
		wanted = true;
		awake();
		connect();
	};
	$('wheel-open').onclick = () => { $('wheel').hidden = false; };
	$('wheel-close').onclick = () => { $('wheel').hidden = true; document.getElementById('canvas').focus(); };
	$('wheel-cal').onclick = () => { tries = 0; calibrate(); };
	$('wheel-off').onclick = () => { wanted = false; clearTimeout(retry); if (ws) ws.close(); peer = false; status('Кермо вимкнено.'); lock?.release(); };
	// код уже відомий: під'єднуємось самі
	if ($('wheel-code').value.replace(/\D/g, '').length === 6) { wanted = true; connect(); }
}
