// Інтерфейс у стилі коміксу: завдання, таймер, спідометр, мінікарта, діалоги, бульбашки мови, меню, сенсорні кнопки
import * as THREE from 'three';
import { K } from './world.js';
import { clamp } from './util.js';

const $ = (sel, root = document) => root.querySelector(sel);
function el(tag, cls, html, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined && html !== null) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}
const _p = new THREE.Vector3();

export class UI {
  constructor(root) {
    this.root = root;
    this.hud = el('div', 'hud hidden', null, root);
    // верхні зони: на ПК — кути/центр, на телефоні вертикально — одна колонка
    this.top = el('div', 'hud-top', null, this.hud);
    this.tc = el('div', 'hud-tc', null, this.top);
    this.tl = el('div', 'hud-tl', null, this.top);
    this.obj = el('div', 'caption obj hidden', '', this.tl);
    this.check = el('div', 'checklist hidden', '', this.tl);
    this.timer = el('div', 'timer hidden', '', this.tc);
    this.gifts = el('div', 'gifts hidden', '', this.tc);
    this.stars = el('div', 'stars hidden', '', this.tc);
    this.speedo = el('div', 'speedo hidden', '<div class="spd">0</div><div class="unit">км/год</div><div class="gear">N</div><div class="rpm"><i></i></div>', this.hud);
    this.mapWrap = el('div', 'minimap', '<canvas width="220" height="220"></canvas><div class="north">Пн</div>', this.hud);
    this.loc = el('div', 'loc hidden', '', this.hud);
    this.radioEl = el('div', 'radio hidden', '<div class="rh"><i class="led"></i><span class="ico">📻</span><b></b></div><div class="rt"></div>', this.tl);
    this.mapC = $('canvas', this.mapWrap);
    this.mapG = this.mapC.getContext('2d');
    this.prompt = el('div', 'prompt hidden', '', root);
    this.dialog = el('div', 'dialog hidden', '<div class="who"></div><div class="txt"></div><div class="next">▶</div>', root);
    this.big = el('div', 'bigmsg hidden', '', root);
    this.sub = el('div', 'submsg hidden', '', root);
    this.toastBox = el('div', 'toasts', '', root);
    this.bubbles = el('div', 'bubbles', '', root);
    this.pops = el('div', 'pops', '', root);
    this.letter = el('div', 'letterbox hidden', '<i></i><i></i>', root);
    this.skip = el('div', 'skip hidden', 'Esc — пропустити', root);
    this.bigmap = el('div', 'bigmap hidden', '<div class="bm-title">Мапа Сніжногірська</div><canvas width="900" height="900"></canvas><div class="bm-close">N / Tab — закрити</div>', root);
    this.bigC = $('canvas', this.bigmap);
    this.loadingEl = el('div', 'loading', '<div class="logo">САНТА<br><span>ДРАЙВ</span></div><div class="bar"><i></i></div><div class="lt">Завантаження міста…</div>', root);
    this.bubbleList = [];
    this.markers = [];
    this.touch = false;
    this.mapR = 96;
    this.mapCache = null;
    this.big.addEventListener('click', () => { });
  }

  loading(p, text) {
    $('.bar i', this.loadingEl).style.width = Math.round(p * 100) + '%';
    if (text) $('.lt', this.loadingEl).textContent = text;
  }
  hideLoading() { this.loadingEl.classList.add('gone'); setTimeout(() => this.loadingEl.remove(), 800); }

  show(e, v) { e.classList.toggle('hidden', !v); }

  // Розкладка під екран: класи на body — CSS сам розставляє HUD і кнопки
  layout(w, h, touch) {
    const b = document.body.classList;
    this.touch = !!touch;
    b.toggle('touchdev', this.touch);
    b.toggle('portrait', h > w);
    b.toggle('landscape', h <= w);
    b.toggle('short', h < 600);
    b.toggle('narrow', w < 720);
    b.toggle('fs-ok', !!(document.fullscreenEnabled || document.webkitFullscreenEnabled));
    if (this.touch) {
      this.skip.textContent = '⏭ Пропустити';
      $('.bm-close', this.bigmap).textContent = 'Торкнись, щоб закрити';
    }
    // радіус для мітки «Пн» на мінікарті рахуємо від реального розміру
    this.mapRDirty = true;
  }

  // ---------- титульний екран ----------
  title(opts) {
    return new Promise((resolve) => {
      const t = el('div', 'title', `
        <div class="t-sky"></div>
        <div class="t-logo">САНТА<br><span>ДРАЙВ</span></div>
        <div class="t-tag">Новорічна пригода у Сніжногірську</div>
        <div class="t-menu">
          ${opts.canContinue ? '<button class="btn primary" data-a="cont">Продовжити</button>' : ''}
          <button class="btn ${opts.canContinue ? '' : 'primary'}" data-a="new">Нова гра</button>
          <button class="btn" data-a="help">Керування</button>
          <button class="btn small" data-a="q">Графіка: <b>${opts.quality}</b></button>
          ${opts.canInstall() ? '<button class="btn small" data-a="install">📲 Встановити на телефон</button>' : ''}
        </div>
        <div class="t-foot">Порада: грай з навушниками 🎧</div>`, this.root);
      t.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const a = b.dataset.a;
        if (a === 'help') { this.help(); return; }
        if (a === 'q') { const q = opts.toggleQuality(); $('b', b).textContent = q; return; }
        if (a === 'install') { opts.install().then((ok) => { if (ok) b.remove(); }); return; }
        t.classList.add('gone');
        setTimeout(() => t.remove(), 600);
        resolve(a);
      });
    });
  }

  help() {
    const touch = 'ontouchstart' in window;
    const h = el('div', 'modal', `
      <div class="panel">
        <h2>Керування</h2>
        ${touch ? `<div class="cols">
          <div><h3>🚗 За кермом</h3>
            <p><b>Джойстик</b> ліворуч — кермо</p>
            <p><b>ГАЗ</b> / <b>ГАЛЬМО</b> — праворуч унизу</p>
            <p><b>РУЧНИК</b> — дрифт</p>
            <p><b>📯</b> сигнал &nbsp; <b>↻</b> на колеса</p>
            <p><b>🚗</b> вийти з авто</p>
          </div>
          <div><h3>🚶 Пішки</h3>
            <p><b>Джойстик</b> — рух (до краю — біг)</p>
            <p><b>E</b> — дія (утримувати)</p>
            <p><b>⤒</b> стрибок &nbsp; <b>🚗</b> сісти в авто</p>
            <p><b>Тягни по екрану</b> — камера</p>
            <p><b>🗺</b> мапа &nbsp; <b>Ⅱ</b> пауза &nbsp; <b>⛶</b> на весь екран</p>
          </div>
        </div>
        <p class="note">Працює і вертикально, і горизонтально — кнопки самі перебудуються. Торкнись діалогу, щоб гортати.</p>` : `<div class="cols">
          <div><h3>🚗 За кермом</h3>
            <p><b>W / ↑</b> газ &nbsp; <b>S / ↓</b> гальмо, задній хід</p>
            <p><b>A D / ← →</b> кермо</p>
            <p><b>Пробіл</b> ручне гальмо (дрифт)</p>
            <p><b>W+S</b> на місці — пробуксовка</p>
            <p><b>F</b> вийти &nbsp; <b>H</b> сигнал</p>
            <p><b>C</b> огляд назад &nbsp; <b>V</b> камера</p>
            <p><b>R</b> поставити авто на колеса</p>
          </div>
          <div><h3>🚶 Пішки</h3>
            <p><b>WASD</b> рух &nbsp; <b>Shift</b> біг</p>
            <p><b>Пробіл</b> стрибок</p>
            <p><b>E</b> дія (утримувати)</p>
            <p><b>F</b> сісти в авто</p>
            <p><b>Миша</b> камера (клік — захоплення)</p>
            <p><b>N / Tab</b> мапа &nbsp; <b>M</b> музика</p>
            <p><b>Esc / P</b> пауза</p>
          </div>
        </div>`}

        <button class="btn primary">Зрозуміло!</button>
      </div>`, this.root);
    $('button', h).addEventListener('click', () => h.remove());
  }

  pause(opts) {
    return new Promise((resolve) => {
      const p = el('div', 'modal pause', `
        <div class="panel">
          <h2>Пауза</h2>
          <button class="btn primary" data-a="resume">Продовжити</button>
          <button class="btn" data-a="help">Керування</button>
          ${opts.touch ? `<button class="btn" data-a="ctl">Керування: <b>${opts.ctlName()}</b></button>` : ''}
          ${opts.canSave ? '<button class="btn" data-a="save">💾 Зберегти гру</button>' : ''}
          <div class="vols">
            ${[['voice', '🗣 Голоси'], ['sfx', '💥 Звуки'], ['music', '🎵 Музика'], ['radio', '📻 Радіо']].map(([k, n]) =>
              `<label class="vol"><span>${n}</span><input type="range" min="0" max="100" step="5" value="${Math.round(opts.vol[k] * 100)}" data-s="${k}"><b>${Math.round(opts.vol[k] * 100)}</b></label>`).join('')}
          </div>
          ${opts.touch ? `<button class="btn" data-a="vibro">📳 Вібрація: <b>${opts.vibro() ? 'увімк.' : 'вимк.'}</b></button>` : ''}
          <button class="btn" data-a="rec">🏆 Рекорди і нагороди</button>
          <button class="btn" data-a="q">Графіка: <b>${opts.quality}</b></button>
          ${opts.canRetry ? '<button class="btn" data-a="retry">Почати доставку заново</button>' : ''}
          <button class="btn" data-a="title">Головне меню</button>
        </div>`, this.root);
      p.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const a = b.dataset.a;
        if (a === 'help') { this.help(); return; }
        if (a === 'ctl') { opts.toggleCtl(); $('b', b).textContent = opts.ctlName(); return; }
        if (a === 'save') { opts.save(); b.disabled = true; $('b', b) ; b.textContent = '💾 Збережено ✓'; return; }
        if (a === 'vibro') { $('b', b).textContent = opts.toggleVibro() ? 'увімк.' : 'вимк.'; return; }
        if (a === 'rec') { this.recordsPanel(opts.records()); return; }
        if (a === 'q') { $('b', b).textContent = opts.toggleQuality(); return; }
        p.remove();
        resolve(a);
      });
      p.addEventListener('input', (e) => {
        const r = e.target.closest('input[data-s]'); if (!r) return;
        r.nextElementSibling.textContent = r.value;
        clearTimeout(this.volT); const k = r.dataset.s, v = r.value / 100;
        this.volT = setTimeout(() => opts.setVol(k, v), 120);
      });
      this.pauseEl = p;
    });
  }
  // Рекорди й нагороди: вибір кольору авто та гірлянд
  recordsPanel(R) {
    const fmt = (t) => (t ? `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` : '—');
    const rows = R.list().map(([n, v]) => `<div class="row"><span>${n}</span><b>${v}</b></div>`).join('');
    const items = (kind) => R.rewards(kind).map((r) => `<button class="btn ${r.sel ? 'primary' : ''} ${r.ok ? '' : 'lock'}" data-k="${kind}" data-id="${r.id}" ${r.ok ? '' : 'disabled'}>${r.ok ? '' : '🔒 '}${r.name}<br><small>${r.ok ? (r.sel ? 'обрано' : 'обрати') : r.how}</small></button>`).join('');
    const h = el('div', 'modal', `
      <div class="panel">
        <h2>🏆 Рекорди</h2>
        <div class="recs">${rows}</div>
        <h3>🎨 Колір авто</h3><div class="rew">${items('paint')}</div>
        <h3>✨ Гірлянди</h3><div class="rew">${items('lights')}</div>
        <button class="btn primary" data-x="1">Закрити</button>
      </div>`, this.root);
    h.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.x) { h.remove(); return; }
      if (b.dataset.k) { R.select(b.dataset.k, b.dataset.id); h.remove(); this.recordsPanel(R); }
    });
    void fmt;
  }
  closePause() { if (this.pauseEl && this.pauseEl.parentNode) { this.pauseEl.remove(); return true; } return false; }

  // ---------- HUD ----------
  setHud(v) { this.show(this.hud, v); }
  objective(text) {
    if (!text) { this.show(this.obj, false); return; }
    if (this.obj.textContent !== text) {
      this.obj.innerHTML = text;
      this.show(this.obj, true);
      this.obj.classList.remove("bump"); void this.obj.offsetWidth; this.obj.classList.add("bump");
    }
  }
  checklist(items) {
    if (!items) { this.show(this.check, false); return; }
    const html = items.map((i) => `<div class="ci ${i.done ? 'done' : ''}"><span class="box">${i.done ? '✔' : ''}</span>${i.text}</div>`).join('');
    if (this.check._h !== html) { this.check.innerHTML = html; this.check._h = html; }
    this.show(this.check, true);
  }
  setTimer(sec, warn, paused = false) {
    if (sec === null) { this.show(this.timer, false); return; }
    const m = Math.floor(Math.max(0, sec) / 60), s = Math.floor(Math.max(0, sec) % 60);
    const txt = `<small>${paused ? '⏸ пауза — погоня' : 'до Нового року'}</small>${m}:${s < 10 ? '0' : ''}${s}`;
    if (this.timer._t !== txt) { this.timer.innerHTML = txt; this.timer._t = txt; }
    this.timer.classList.toggle('warn', !!warn && !paused);
    this.timer.classList.toggle('paused', !!paused);
    this.show(this.timer, true);
  }
  // Рація: who=null — сховати
  radio(who, text, dispatcher = false) {
    const r = this.radioEl;
    if (!who) { r.classList.add('hidden'); return; }
    $('b', r).textContent = who;
    $('.rt', r).textContent = text;
    r.classList.toggle('disp', dispatcher);
    r.classList.remove('hidden', 'in'); void r.offsetWidth; r.classList.add('in');
  }
  setLocation(text) {
    if (!text) { this.show(this.loc, false); return; }
    if (this.loc._t !== text) { this.loc.textContent = text; this.loc._t = text; this.loc.classList.remove('bump'); void this.loc.offsetWidth; this.loc.classList.add('bump'); }
    this.show(this.loc, true);
  }
  setGifts(n, total) {
    if (n === null) { this.show(this.gifts, false); return; }
    const txt = `🎁 ${n} / ${total}`;
    if (this.gifts._t !== txt) { this.gifts.textContent = txt; this.gifts._t = txt; this.gifts.classList.remove("bump"); void this.gifts.offsetWidth; this.gifts.classList.add("bump"); }
    this.show(this.gifts, true);
  }
  setWanted(n) {
    if (!n) { this.show(this.stars, false); return; }
    const txt = '★'.repeat(n) + '<span>' + '★'.repeat(3 - n) + '</span>';
    if (this.stars._t !== txt) { this.stars.innerHTML = '<small>розшук</small>' + txt; this.stars._t = txt; }
    this.show(this.stars, true);
  }
  setSpeedo(on, kmh, gear, rpm, limit) {
    this.show(this.speedo, on);
    if (!on) return;
    const s = $('.spd', this.speedo);
    const v = String(Math.round(kmh));
    if (s.textContent !== v) s.textContent = v;
    const g = gear < 0 ? 'R' : gear === 0 ? 'N' : String(gear);
    const ge = $('.gear', this.speedo);
    if (ge.textContent !== g) ge.textContent = g;
    $('.rpm i', this.speedo).style.width = clamp(rpm / limit, 0, 1) * 100 + '%';
    this.speedo.classList.toggle('red', rpm > limit * 0.88);
  }

  setPrompt(text, prog = null) {
    if (!text) { this.show(this.prompt, false); this.prompt._t = null; return; }
    if (this.touch) text = text.replace('<kbd>F</kbd>', '<kbd>🚗</kbd>').replace('<kbd>Пробіл</kbd>', '<kbd>⤒</kbd>');
    const html = text + (prog !== null ? `<div class="hold"><i style="width:${Math.round(prog * 100)}%"></i></div>` : '');
    if (this.prompt._t !== html) { this.prompt.innerHTML = html; this.prompt._t = html; }
    this.show(this.prompt, true);
  }

  toast(text, cls = '') {
    const t = el('div', 'toast ' + cls, text, this.toastBox);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  }

  bigMessage(text, sub = '', dur = 2.6, cls = '') {
    this.big.className = 'bigmsg ' + cls;
    this.big.innerHTML = text;
    this.sub.innerHTML = sub;
    this.show(this.sub, !!sub);
    void this.big.offsetWidth;
    this.big.classList.add('in');
    clearTimeout(this.bigT);
    if (dur > 0) this.bigT = setTimeout(() => { this.big.classList.add('hidden'); this.show(this.sub, false); }, dur * 1000);
  }
  hideBig() { this.big.classList.add('hidden'); this.show(this.sub, false); }

  // Комікс-вигук на екрані (у світових координатах)
  pop(text, pos, camera, color = '#ffd21f', size = 1) {
    let x = 50, y = 40;
    if (pos && camera) {
      _p.copy(pos).project(camera);
      if (_p.z > 1) return;
      x = (_p.x * 0.5 + 0.5) * 100; y = (-_p.y * 0.5 + 0.5) * 100;
    }
    const p = el('div', 'pop', text, this.pops);
    p.style.left = x + '%'; p.style.top = y + '%';
    p.style.setProperty('--c', color);
    p.style.setProperty('--s', size);
    p.style.setProperty('--r', (Math.random() * 24 - 12) + 'deg');
    setTimeout(() => p.remove(), 1300);
  }

  // ---------- діалоги ----------
  showDialog(who, text, color = '#ffd21f') {
    this.show(this.dialog, true);
    $('.who', this.dialog).textContent = who || '';
    $('.who', this.dialog).style.background = color;
    $('.who', this.dialog).style.display = who ? '' : 'none';
    const t = $('.txt', this.dialog);
    t.textContent = '';
    clearInterval(this.typeT);
    let i = 0;
    this.typing = true;
    this.typeT = setInterval(() => {
      i += 2;
      t.textContent = text.slice(0, i);
      if (i >= text.length) { clearInterval(this.typeT); this.typing = false; }
    }, 22);
    this.dialogText = text;
  }
  finishTyping() { if (this.typing) { clearInterval(this.typeT); $('.txt', this.dialog).textContent = this.dialogText; this.typing = false; return true; } return false; }
  hideDialog() { this.show(this.dialog, false); clearInterval(this.typeT); }
  letterbox(v) { this.show(this.letter, v); this.show(this.skip, v); document.body.classList.toggle('incut', !!v); }

  // ---------- бульбашки над головами ----------
  bubble(target, text, dur = 3) {
    for (const b of this.bubbleList) if (b.target === target) { b.el.remove(); b.dead = true; }
    const e = el('div', 'bubble', text, this.bubbles);
    this.bubbleList.push({ target, el: e, t: dur });
  }
  updateBubbles(dt, camera) {
    for (let i = this.bubbleList.length - 1; i >= 0; i--) {
      const b = this.bubbleList[i];
      b.t -= dt;
      if (b.t <= 0 || b.dead) { b.el.remove(); this.bubbleList.splice(i, 1); continue; }
      const tp = b.target.char ? b.target.char.root.position : b.target.position;
      _p.set(tp.x, tp.y + (b.target.kid ? 1.55 : 2.2), tp.z);
      const d = _p.distanceTo(camera.position);
      _p.project(camera);
      const vis = _p.z < 1 && d < 40 && Math.abs(_p.x) < 1.1 && Math.abs(_p.y) < 1.1;
      b.el.style.display = vis ? '' : 'none';
      if (vis) b.el.style.transform = `translate(${(_p.x * 0.5 + 0.5) * window.innerWidth}px, ${(-_p.y * 0.5 + 0.5) * window.innerHeight}px) translate(-50%, -100%) scale(${clamp(14 / d, 0.6, 1.1)})`;
    }
  }

  // ---------- мапа ----------
  buildMapCache(world) {
    const S = 900;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const R = 700, sc = S / (2 * R);
    const tx = (x) => (x + R) * sc, tz = (z) => (z + R) * sc; // північ (−z) — угорі, як у 3D-світі (без дзеркала)
    g.fillStyle = '#dfe8f7'; g.fillRect(0, 0, S, S);
    // ліс
    g.fillStyle = '#c7d6c9';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#e9eff9';
    g.beginPath(); g.arc(S / 2, S / 2, (K.PERIM + 60) * sc, 0, Math.PI * 2); g.fill();
    // квартали
    for (const l of world.pedLoops) {
      g.fillStyle = '#cfd8ea';
      g.fillRect(tx(l.cx - 53), tz(l.cz - 53), 106 * sc, 106 * sc);
    }
    g.fillStyle = '#b9c7e3';
    for (const h of world.houses) { g.fillRect(tx(h.x - h.w / 2), tz(h.z - h.d / 2), h.w * sc, h.d * sc); }
    const P = world.places;
    const spot = (p, col, r = 30) => { if (!p) return; g.fillStyle = col; g.beginPath(); g.arc(tx(p.x), tz(p.z), r * sc, 0, Math.PI * 2); g.fill(); };
    spot(P.park, '#bfe0c4', 45); spot(P.square, '#f6e2a8', 30);
    // квартали з провулками: будівлі темніші, провулки — вузькі проїзди
    if (world.alleys && world.alleys.length) {
      const seen = new Set();
      for (const a of world.alleys) {
        const cx = Math.round((a[0] + a[1]) / 2 / 120 - 0.5) * 120 + 60, cz = Math.round((a[2] + a[3]) / 2 / 120 - 0.5) * 120 + 60;
        const k = cx + ',' + cz;
        if (!seen.has(k)) { seen.add(k); g.fillStyle = '#a99a94'; g.fillRect(tx(cx - 48), tz(cz - 48), 96 * sc, 96 * sc); }
      }
      g.fillStyle = '#6f788c';
      for (const a of world.alleys) g.fillRect(tx(a[0]), tz(a[2]), (a[1] - a[0]) * sc, (a[3] - a[2]) * sc);
    }
    // дороги
    g.strokeStyle = '#5b6478'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const e of world.graph.edges) {
      g.lineWidth = (e.out ? 12 : 14) * sc;
      g.beginPath();
      e.pts.forEach((p, i) => (i ? g.lineTo(tx(p[0]), tz(p[1])) : g.moveTo(tx(p[0]), tz(p[1]))));
      g.stroke();
    }
    // гаражі
    if (P.garage) { g.fillStyle = '#a4453a'; g.fillRect(tx(-478), tz(22), 74 * sc, 9 * sc); g.fillStyle = '#5b6478'; g.fillRect(tx(-485), tz(7), 90 * sc, 14 * sc); }
    this.mapCache = { c, sc, R, S, tx, tz };
  }

  icon(g, x, y, type, s = 1) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.lineWidth = 2.5; g.strokeStyle = '#111';
    const circle = (col, r = 8) => { g.fillStyle = col; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke(); };
    if (type === 'gift') { circle('#ff3b3b'); g.fillStyle = '#ffd21f'; g.fillRect(-1.5, -6, 3, 12); g.fillRect(-6, -1.5, 12, 3); }
    else if (type === 'done') { circle('#3bd16f', 6); }
    else if (type === 'target') { circle('#ffd21f', 9); g.fillStyle = '#111'; g.font = 'bold 12px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 0, 1); }
    else if (type === 'grandpa') { circle('#ffffff', 9); g.fillStyle = '#d62828'; g.font = 'bold 11px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Д', 0, 1); }
    else if (type === 'police') { circle(Math.floor(performance.now() / 250) % 2 ? '#2b6bff' : '#ff2b2b', 5); }
    else if (type === 'race') { circle('#3dff6a', 9); g.fillStyle = '#111'; g.font = 'bold 11px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🏁', 0, 1); }
    else if (type === 'taxi') { circle('#ffcc00', 9); g.fillStyle = '#111'; g.font = 'bold 11px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('T', 0, 1); }
    else if (type === 'cp') { circle('#3dff6a', 7); }
    else if (type === 'dest') { circle('#c06bff', 9); g.fillStyle = '#fff'; g.font = 'bold 11px Rubik, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', 0, 1); }
    else if (type === 'car') { g.fillStyle = '#fff'; g.fillRect(-4, -6, 8, 12); g.strokeRect(-4, -6, 8, 12); }
    g.restore();
  }

  // markers: [{x,z,type}]
  drawMinimap(px, pz, heading, camYaw, markers, police, carPos, radar = null) {
    const M = this.mapCache;
    if (!M) return;
    const g = this.mapG, W = 220, zoom = 1.9;
    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2); g.clip();
    g.translate(W / 2, W / 2);
    g.rotate(camYaw + Math.PI);
    g.scale(zoom, zoom);
    g.drawImage(M.c, -M.tx(px), -M.tz(pz));
    g.restore();
    const toS = (x, z) => {
      const dx = (x - px) * M.sc * zoom, dz = (z - pz) * M.sc * zoom;
      const a = camYaw + Math.PI;
      const rx = dx * Math.cos(a) - dz * Math.sin(a), rz = dx * Math.sin(a) + dz * Math.cos(a);
      let sx = W / 2 + rx, sy = W / 2 + rz;
      const ddx = sx - W / 2, ddy = sy - W / 2, d = Math.hypot(ddx, ddy), lim = W / 2 - 14;
      let edge = false;
      if (d > lim) { sx = W / 2 + ddx / d * lim; sy = W / 2 + ddy / d * lim; edge = true; }
      return [sx, sy, edge];
    };
    // розшук: зона пошуку навколо останнього відомого місця
    const alert = radar && (radar.mode !== 'none' || radar.flash);
    const hz = radar ? (radar.flash ? 7 : radar.mode === 'chase' ? 4 : 2) : 0;
    const red = alert && Math.floor(radar.t * hz) % 2 === 0;
    if (alert && radar.lkp) {
      const [lx, ly] = toS(radar.lkp.x, radar.lkp.z);
      const rr = 60 * M.sc * zoom * (1 + Math.sin(radar.t * 4) * 0.06);
      g.save(); g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2); g.clip();
      g.fillStyle = red ? 'rgba(255,40,40,0.22)' : 'rgba(40,100,255,0.22)';
      g.beginPath(); g.arc(lx, ly, rr, 0, Math.PI * 2); g.fill();
      g.setLineDash([6, 5]); g.lineWidth = 2.5; g.strokeStyle = red ? '#ff2b2b' : '#2b6bff'; g.stroke();
      g.restore();
    }
    for (const m of markers) { const [x, y, e] = toS(m.x, m.z); this.icon(g, x, y, m.type, e ? 0.8 : 1); }
    for (const p of police) { const [x, y] = toS(p.x, p.z); this.icon(g, x, y, 'police'); }
    if (carPos) { const [x, y] = toS(carPos.x, carPos.z); this.icon(g, x, y, 'car', 0.8); }
    // гравець — стрілка
    g.save(); g.translate(W / 2, W / 2); g.rotate(camYaw - heading);
    g.fillStyle = '#ffd21f'; g.strokeStyle = '#111'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.stroke(); g.fill();
    g.restore();
    // рамка (у розшуку — блимає червоно-синім)
    if (alert) {
      const col = red ? '255,43,43' : '43,107,255';
      const gr = g.createRadialGradient(W / 2, W / 2, W / 2 - 34, W / 2, W / 2, W / 2 - 4);
      gr.addColorStop(0, `rgba(${col},0)`); gr.addColorStop(1, `rgba(${col},${radar.flash ? 0.75 : 0.5})`);
      g.fillStyle = gr; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = '#111'; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 4; g.strokeStyle = `rgb(${col})`; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 8, 0, Math.PI * 2); g.stroke();
    } else { g.lineWidth = 6; g.strokeStyle = '#111'; g.beginPath(); g.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2); g.stroke(); }
    this.mapWrap.classList.toggle('alert', !!alert);
    this.mapWrap.classList.toggle('red', !!red);
    // північ
    const n = $('.north', this.mapWrap);
    const a = camYaw + Math.PI;
    if (this.mapRDirty) { const sz = this.mapWrap.clientWidth; if (sz) { this.mapR = sz * 0.436; this.mapRDirty = false; } }
    const R = this.mapR;
    n.style.transform = `translate(${Math.sin(a) * R}px, ${-Math.cos(a) * R}px)`;
  }

  toggleBigMap(v, state) {
    this.show(this.bigmap, v);
    if (!v) return;
    const M = this.mapCache, g = this.bigC.getContext('2d');
    g.drawImage(M.c, 0, 0);
    for (const m of state.markers) this.icon(g, M.tx(m.x), M.tz(m.z), m.type, 1.4);
    // гравець
    g.save(); g.translate(M.tx(state.px), M.tz(state.pz)); g.rotate(Math.PI - state.heading);
    g.fillStyle = '#ffd21f'; g.strokeStyle = '#111'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 14); g.lineTo(10, -10); g.lineTo(0, -5); g.lineTo(-10, -10); g.closePath(); g.stroke(); g.fill();
    g.restore();
    g.fillStyle = '#111'; g.font = '900 18px Rubik, sans-serif'; g.textAlign = 'center';
    const P = state.places;
    const label = (p, t, dy = 0) => { if (!p) return; g.fillStyle = 'rgba(255,255,255,0.85)'; const w = g.measureText(t).width + 12; g.fillRect(M.tx(p.x) - w / 2, M.tz(p.z) - 13 + dy, w, 22); g.fillStyle = '#111'; g.fillText(t, M.tx(p.x), M.tz(p.z) + 4 + dy); };
    // назви вулиць
    if (state.streets) {
      g.save(); g.font = 'italic 800 12px Rubik, sans-serif'; g.textAlign = 'center';
      for (const st of state.streets) {
        g.save(); g.translate(M.tx(st.x), M.tz(st.z)); if (st.vertical) g.rotate(-Math.PI / 2);
        const w = g.measureText(st.name).width + 10;
        g.fillStyle = '#1d3b8f'; g.fillRect(-w / 2, -8, w, 16); g.fillStyle = '#fff'; g.fillText(st.name, 0, 4);
        g.restore();
      }
      g.restore();
      g.font = '900 18px Rubik, sans-serif';
    }
    label(P.square, 'Центральна площа'); label(P.mall, 'ТРЦ', 0); label(P.park, 'Парк'); label(P.hospital, 'Лікарня'); label(P.police, 'Поліція'); label(P.coop, 'Гаражі «Мотор»', -24);
    if (P.grandpa) label(P.grandpa, 'Дід', -22);
  }

  // ---------- сенсорні кнопки ----------
  touchControls() {
    const t = el('div', 'touch', `
      <div class="stick"><div class="knob"></div></div>
      <div class="dpad"><div class="tb b-up">▲</div><div class="tb b-left">◀</div><div class="tb b-right">▶</div><div class="tb b-down">▼</div></div>
      <div class="tbtns">
        <div class="tutil"><div class="tb s b-horn">📯</div><div class="tb s b-reset">↻</div><div class="tb s b-enter">🚗</div><div class="tb s b-radio">📻</div></div>
        <div class="tb b-jump">⤒</div><div class="tb b-act">E</div>
        <div class="tb b-hand">РУЧНИК</div><div class="tb b-brake">ГАЛЬМО</div><div class="tb b-gas">ГАЗ</div>
      </div>
      <div class="ttop"><div class="tb s b-ctl">🕹</div><div class="tb s b-fs">⛶</div><div class="tb s b-map">🗺</div><div class="tb s b-pause">Ⅱ</div></div>`, this.root);
    this.touchEl = t;
    return t;
  }
  setTouchMode(inCar) { if (this.touchEl) this.touchEl.classList.toggle('car', inCar); }
}
