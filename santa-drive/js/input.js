// Введення: клавіатура, миша (pointer lock), сенсорні кнопки, геймпад
import { clamp, isTouch } from './util.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mdx = 0; this.mdy = 0;
    this.locked = false;
    this.touch = isTouch;
    this.t = { mx: 0, my: 0, gas: 0, brake: 0, hand: 0, cdx: 0, cdy: 0, run: 0, act: 0, aL: 0, aR: 0, aU: 0, aD: 0 };
    this.enabled = true;
    this.wheel = 0;
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; }
      else if (this.drag) { this.mdx += e.movementX; this.mdy += e.movementY; }
    });
    canvas.addEventListener('mousedown', (e) => { if (!this.touch) this.drag = true; this.press('Tap'); });
    window.addEventListener('mouseup', () => { this.drag = false; });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.gp = null;
  }

  requestLock() {
    if (this.touch) return;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { /* ні */ }
  }
  exitLock() { try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { } }

  down(...codes) { for (const c of codes) if (this.keys.has(c)) return true; return false; }
  hit(...codes) { for (const c of codes) if (this.pressed.has(c)) return true; return false; }
  press(code) { this.pressed.add(code); }

  // Вибір сенсорного керування: джойстик або стрілки
  setCtl(m, silent) {
    this.ctl = m === 'arrows' ? 'arrows' : 'stick';
    try { localStorage.setItem('sd_ctl', this.ctl); } catch (e) { }
    document.body.classList.toggle('ctl-arrows', this.ctl === 'arrows');
    this.t.mx = 0; this.t.my = 0; this.t.run = 0;
    const b = document.querySelector('.b-ctl'); if (b) b.textContent = this.ctl === 'arrows' ? '⇆' : '🕹';
    if (!silent) this.press('CtlToggle');
  }

  // Сенсорне керування (створюється в UI)
  bindTouch(root) {
    const stick = root.querySelector('.stick'), knob = root.querySelector('.knob');
    let sid = null, sx = 0, sy = 0, R = 55;
    stick.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0]; sid = t.identifier;
      const r = stick.getBoundingClientRect(); sx = r.left + r.width / 2; sy = r.top + r.height / 2;
      R = Math.max(36, r.width * 0.37); // радіус ходу — від реального розміру джойстика
      move(t); e.preventDefault();
    }, { passive: false });
    const move = (t) => {
      let dx = t.clientX - sx, dy = t.clientY - sy;
      const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.t.mx = dx / R; this.t.my = -dy / R;
      this.t.run = l > R * 0.95 ? 1 : 0;
    };
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) move(t);
        if (t.identifier === this.camId) { this.mdx += (t.clientX - this.camX) * 1.6; this.mdy += (t.clientY - this.camY) * 1.6; this.camX = t.clientX; this.camY = t.clientY; }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) { sid = null; knob.style.transform = ''; this.t.mx = 0; this.t.my = 0; this.t.run = 0; }
        if (t.identifier === this.camId) this.camId = null;
      }
    };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    // камера: тягнути по полотну
    this.canvas.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      this.press('Tap');
      if (this.camId == null) { this.camId = t.identifier; this.camX = t.clientX; this.camY = t.clientY; }
      e.preventDefault();
    }, { passive: false });
    // кнопки, які тримають; палець можна пересувати між сусідніми (газ ↔ гальмо, ◀ ↔ ▶) не відпускаючи
    const HK = { 'b-gas': ['gas', 1], 'b-brake': ['brake', 1], 'b-hand': ['hand', 1], 'b-act': ['act', 2], 'b-left': ['aL', 3], 'b-right': ['aR', 3], 'b-up': ['aU', 3], 'b-down': ['aD', 3] };
    const keyOf = (node) => {
      const b = node && node.closest ? node.closest('.tb') : null;
      if (!b || !root.contains(b)) return null;
      for (const c in HK) if (b.classList.contains(c)) return { el: b, key: HK[c][0], grp: HK[c][1] };
      return null;
    };
    const holds = new Map();
    const sync = () => {
      for (const c in HK) this.t[HK[c][0]] = 0;
      for (const el of root.querySelectorAll('.tb.held')) el.classList.remove('held', 'on');
      for (const h of holds.values()) { this.t[h.key] = 1; h.el.classList.add('held', 'on'); }
      if (this.ctl === 'arrows') {
        this.t.mx = this.t.aR - this.t.aL; this.t.my = this.t.aU - this.t.aD;
        this.t.run = this.t.aU && !this.t.aD ? 1 : 0;
      }
    };
    for (const c in HK) {
      const el = root.querySelector('.' + c);
      if (!el) continue;
      el.addEventListener('touchstart', (e) => {
        for (const t of e.changedTouches) holds.set(t.identifier, keyOf(el));
        sync(); e.preventDefault(); e.stopPropagation();
      }, { passive: false });
    }
    window.addEventListener('touchmove', (e) => {
      let ch = false;
      for (const t of e.changedTouches) {
        const h = holds.get(t.identifier);
        if (!h) continue;
        const n = keyOf(document.elementFromPoint(t.clientX, t.clientY));
        if (n && n.el !== h.el && n.grp === h.grp) { holds.set(t.identifier, n); ch = true; }
      }
      if (ch) sync();
    }, { passive: true });
    const rel = (e) => { let ch = false; for (const t of e.changedTouches) if (holds.delete(t.identifier)) ch = true; if (ch) sync(); };
    window.addEventListener('touchend', rel); window.addEventListener('touchcancel', rel);
    this.setCtl(localStorage.getItem('sd_ctl') || 'stick', true);
    const ctlB = root.querySelector('.b-ctl');
    if (ctlB) ctlB.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.setCtl(this.ctl === 'arrows' ? 'stick' : 'arrows'); }, { passive: false });
    const tap = (sel, code) => {
      const el = root.querySelector(sel);
      if (!el) return;
      el.addEventListener('touchstart', (e) => { this.press(code); this.keys.add(code); el.classList.add('on'); e.preventDefault(); e.stopPropagation(); }, { passive: false });
      el.addEventListener('touchend', () => { this.keys.delete(code); el.classList.remove('on'); });
    };
    const fs = root.querySelector('.b-fs');
    if (fs) fs.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); toggleFullscreen(); }, { passive: false });
    tap('.b-enter', 'KeyF'); tap('.b-horn', 'KeyH'); tap('.b-jump', 'Space'); tap('.b-map', 'KeyN'); tap('.b-pause', 'Escape'); tap('.b-reset', 'KeyR'); tap('.b-radio', 'KeyB');
  }

  pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && [...pads].find((x) => x && x.connected);
    if (!p) { this.gp = null; return; }
    const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
    const prev = this.gpPrev || [];
    const btn = (i) => p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.5);
    this.gp = {
      lx: dz(p.axes[0] || 0), ly: dz(p.axes[1] || 0), rx: dz(p.axes[2] || 0), ry: dz(p.axes[3] || 0),
      rt: p.buttons[7] ? p.buttons[7].value : 0, lt: p.buttons[6] ? p.buttons[6].value : 0,
      a: btn(0), b: btn(1), x: btn(2), y: btn(3), lb: btn(4), rb: btn(5), start: btn(9), back: btn(8),
    };
    const map = [['a', 'Space'], ['y', 'KeyF'], ['x', 'KeyE'], ['b', 'KeyH'], ['start', 'Escape'], ['back', 'KeyN'], ['lb', 'KeyC']];
    for (const [k, code] of map) {
      if (this.gp[k] && !prev.includes(k)) this.press(code);
      if (this.gp[k]) this.keys.add('GP' + code); else this.keys.delete('GP' + code);
    }
    this.gpPrev = map.map(([k]) => k).filter((k) => this.gp[k]);
  }

  // Зведені осі
  axes() {
    const g = this.gp;
    let mx = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0) + this.t.mx + (g ? g.lx : 0);
    let my = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0) + this.t.my - (g ? g.ly : 0);
    mx = clamp(mx, -1, 1); my = clamp(my, -1, 1);
    const throttle = clamp((this.down('KeyW', 'ArrowUp') ? 1 : 0) + this.t.gas + (g ? g.rt : 0) + (this.touch ? 0 : 0), 0, 1);
    const brake = clamp((this.down('KeyS', 'ArrowDown') ? 1 : 0) + this.t.brake + (g ? g.lt : 0), 0, 1);
    const steer = clamp(-((this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0)) - this.t.mx - (g ? g.lx : 0), -1, 1);
    const hand = this.down('Space') || this.t.hand > 0 || (g && g.a) ? 1 : 0;
    const run = this.down('ShiftLeft', 'ShiftRight') || this.t.run > 0 || (g && g.rb);
    const act = this.down('KeyE', 'GPKeyE') || this.t.act > 0;
    let cdx = this.mdx, cdy = this.mdy;
    if (g) { cdx += g.rx * 14; cdy += g.ry * 10; }
    return { mx, my, throttle, brake, steer, hand, run, act, cdx, cdy };
  }

  endFrame() { this.pressed.clear(); this.mdx = 0; this.mdy = 0; this.wheel = 0; }
}

// Повний екран (на телефоні звільняє місце від панелей браузера)
export function toggleFullscreen(force) {
  const d = document, el = d.documentElement;
  const on = !!(d.fullscreenElement || d.webkitFullscreenElement);
  const want = force === undefined ? !on : force;
  try {
    if (want && !on) { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { }); }
    else if (!want && on) { const p = (d.exitFullscreen || d.webkitExitFullscreen).call(d); if (p && p.catch) p.catch(() => { }); }
  } catch (e) { /* браузер не дозволив */ }
}
