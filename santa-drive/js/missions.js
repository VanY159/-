// Побічні місії (після гаража): перегони по чекпоінтах, «Таксі Санти»; рекорди (дрифт, швидкість, втечі)
// і нагороди — кольори авто та гірлянд. Усе зберігається в localStorage.
import * as THREE from 'three';
import { Marker } from './effects.js';
import { K } from './world.js';

const REC_KEY = 'santa-drive-rec';
const PAINTS = [
  { id: 'silver', name: 'Сріблястий', col: 0x9ea5af, how: '' },
  { id: 'red', name: 'Вишневий', col: 0xb3242c, how: 'Пройди будь-які перегони' },
  { id: 'blue', name: 'Синій', col: 0x2a4fa8, how: '3 поїздки таксі' },
  { id: 'green', name: 'Ялинковий', col: 0x1f7a45, how: 'Дрифт 3 секунди' },
  { id: 'black', name: 'Нічний', col: 0x23262d, how: 'Відірвись від поліції 3 рази' },
  { id: 'gold', name: 'Золотий', col: 0xd2a630, how: 'Доставка з запасом 60+ с' },
];
const LIGHTS = [
  { id: 'multi', name: 'Різнобарвні', how: '' },
  { id: 'warm', name: 'Теплі білі', tint: [1, 0.78, 0.45], how: 'Розвези всі подарунки' },
  { id: 'ice', name: 'Крижані сині', tint: [0.35, 0.6, 1], how: 'Розженись до 130 км/год' },
  { id: 'red', name: 'Червоні', tint: [1, 0.15, 0.12], how: '5 поїздок таксі' },
];
const RACES = [
  { id: 'r1', name: 'Перегони «Центр»', x: 0, z: -120 },
  { id: 'r2', name: 'Перегони «Схід»', x: 240, z: 120 },
];
const TAXI = [{ id: 't1', x: 120, z: 0 }, { id: 't2', x: -240, z: -240 }];
const TAXI_LINES = ['На Центральну площу, будь ласка!', 'До лікарні, швидше!', 'Мені до ТРЦ, встигнемо?', 'До парку, там мене чекають!', 'До відділку поліції. Ні, я не злочинець!'];
const TAXI_PANIC = ['Обережно!', 'Гальмуй!', 'Ой, мамо!', 'Ти що, з глузду з\'їхав?!'];
const DEST_KEYS = ['square', 'hospital', 'mall', 'park', 'police'];
const _v = new THREE.Vector3();

const snap = (v) => K.ROADS.reduce((a, r) => (Math.abs(r - v) < Math.abs(a - v) ? r : a), K.ROADS[0]);
const toRoad = (x, z) => { const rx = snap(x), rz = snap(z); return Math.abs(rx - x) < Math.abs(rz - z) ? { x: rx, z } : { x, z: rz }; };

export class Missions {
  constructor(g) {
    this.g = g;
    this.R = { races: {}, taxi: 0, drift: 0, top: 0, escapes: 0, delivery: 0, deliveredAll: false, paint: 'silver', lights: 'multi' };
    try { Object.assign(this.R, JSON.parse(localStorage.getItem(REC_KEY) || '{}')); } catch (e) { }
    this.active = null;
    this.drift = 0;
    this.saveT = 0;
    const W = g.world, sc = g.scene;
    this.starts = [
      ...RACES.map((r) => ({ kind: 'race', r, x: r.x, z: r.z, m: new Marker(sc, 0x3dff6a, 3.2, false).set(r.x, W.groundHeight(r.x, r.z), r.z) })),
      ...TAXI.map((t) => ({ kind: 'taxi', r: t, x: t.x, z: t.z, m: new Marker(sc, 0xffcc00, 3.2, false).set(t.x, W.groundHeight(t.x, t.z), t.z) })),
    ];
    for (const s of this.starts) s.m.visible = false;
    this.cpM = new Marker(sc, 0x3dff6a, 4.2, false); this.cpM.visible = false;
    this.cpM2 = new Marker(sc, 0x3dff6a, 2.2, false); this.cpM2.visible = false;
    this.destM = new Marker(sc, 0xc06bff, 3.6, false); this.destM.visible = false;
    this.applyLooks();
  }

  save() { try { localStorage.setItem(REC_KEY, JSON.stringify(this.R)); } catch (e) { } }
  get available() {
    const g = this.g, st = g.story.stage;
    return (st === 'toGrandpa' || st === 'free') && !g.story.cut && g.traffic.wanted === 0;
  }

  // ---------- нагороди ----------
  unlocked(kind, id) {
    const R = this.R, races = Object.keys(R.races).length;
    const c = {
      paint: { silver: true, red: races > 0, blue: R.taxi >= 3, green: R.drift >= 3, black: R.escapes >= 3, gold: R.delivery >= 60 },
      lights: { multi: true, warm: R.deliveredAll, ice: R.top >= 130, red: R.taxi >= 5 },
    };
    return !!c[kind][id];
  }
  rewards(kind) { return (kind === 'paint' ? PAINTS : LIGHTS).map((r) => ({ ...r, ok: this.unlocked(kind, r.id), sel: this.R[kind] === r.id })); }
  select(kind, id) { if (!this.unlocked(kind, id)) return; this.R[kind] = id; this.save(); this.applyLooks(); this.g.audio.play('ding'); }
  applyLooks() {
    const h = this.g.hero; if (!h) return;
    const p = PAINTS.find((x) => x.id === this.R.paint) || PAINTS[0];
    h.mats.paint.color.setHex(p.col);
    const l = LIGHTS.find((x) => x.id === this.R.lights) || LIGHTS[0];
    const u = h.garlandMat.uniforms;
    if (l.tint) { u.uTint.value.setRGB(...l.tint); u.uMono.value = 0.85; } else u.uMono.value = 0;
  }
  // перевірити нові нагороди й повідомити
  checkUnlocks() {
    const was = this.known || (this.known = new Set([...PAINTS.map((p) => 'paint:' + p.id), ...LIGHTS.map((p) => 'lights:' + p.id)].filter((k) => this.unlocked(...k.split(':')))));
    for (const [kind, arr] of [['paint', PAINTS], ['lights', LIGHTS]]) for (const r of arr) {
      const k = kind + ':' + r.id;
      if (!was.has(k) && this.unlocked(kind, r.id)) {
        was.add(k);
        this.g.ui.toast(`🎁 Нова нагорода: ${kind === 'paint' ? 'колір' : 'гірлянди'} «${r.name}»! (Пауза → Рекорди)`, 'good');
        this.g.audio.play('stars');
      }
    }
  }
  list() {
    const R = this.R, fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
    return [
      ...RACES.map((r) => [r.name, R.races[r.id] ? fmt(R.races[r.id]) : '—']),
      ['Поїздок таксі', R.taxi], ['Найдовший дрифт', R.drift ? R.drift.toFixed(1) + ' с' : '—'],
      ['Максимальна швидкість', R.top ? Math.round(R.top) + ' км/год' : '—'], ['Втеч від поліції', R.escapes],
      ['Запас часу доставки', R.delivery ? Math.floor(R.delivery / 60) + ':' + String(Math.round(R.delivery % 60)).padStart(2, '0') : '—'],
    ];
  }
  onEscape() { this.R.escapes++; this.save(); this.checkUnlocks(); }
  onDelivery(left) { this.R.deliveredAll = true; this.R.delivery = Math.max(this.R.delivery, left); this.save(); this.checkUnlocks(); }

  // ---------- карта ----------
  markers(out) {
    if (this.active) {
      const a = this.active;
      if (a.kind === 'race') { const c = a.cps[a.i]; if (c) out.push({ x: c.x, z: c.z, type: 'cp' }); }
      else out.push({ x: a.dest.x, z: a.dest.z, type: 'dest' });
    } else if (this.available) for (const s of this.starts) out.push({ x: s.x, z: s.z, type: s.kind });
  }

  // ---------- кадр ----------
  update(dt) {
    const g = this.g, veh = g.veh, inCar = g.player.inCar;
    // рекорди: швидкість і дрифт
    if (inCar && !veh.frozen) {
      const kmh = veh.speed * 3.6;
      if (kmh > this.R.top + 1) { const was = this.R.top; this.R.top = kmh; if (Math.floor(was / 10) !== Math.floor(kmh / 10)) { this.save(); this.checkUnlocks(); } }
      const yaw = veh.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
      const sp = veh.speed;
      const along = (veh.vel.x * fx + veh.vel.z * fz) / Math.max(1, sp);
      const beta = Math.acos(Math.max(-1, Math.min(1, along)));
      if (sp > 8 && beta > 0.3 && beta < 1.8) { this.drift += dt; this.driftLost = 0; }
      else if (this.drift > 0) {
        this.driftLost = (this.driftLost || 0) + dt;
        if (this.driftLost > 0.25) {
          const d = this.drift; this.drift = 0;
          if (d > 1.5) {
            g.ui.pop(`ДРИФТ ${d.toFixed(1)} с`, _v.copy(veh.pos).setY(veh.pos.y + 2.5), g.camera, '#3dff6a', 0.9);
            if (d > this.R.drift) { this.R.drift = d; this.save(); g.ui.toast(`🏆 Рекорд дрифту: ${d.toFixed(1)} с`, 'good'); this.checkUnlocks(); }
          }
        }
      }
    }
    for (const s of this.starts) { const v = !this.active && this.available; s.m.visible = v; if (v) s.m.update(dt); }
    if (!this.active) {
      if (!inCar || !this.available) return;
      for (const s of this.starts) if (Math.hypot(veh.pos.x - s.x, veh.pos.z - s.z) < 3.6 && veh.speed < 12) { this.start(s); break; }
      return;
    }
    const a = this.active;
    if (g.traffic.wanted > 0 || g.story.stage === 'delivery') { this.fail(g.traffic.wanted > 0 ? 'Тебе помітила поліція!' : null); return; }
    if (a.cd <= 0) { a.t += dt; a.left -= dt; }
    if (a.cd > 0) { a.cd -= dt; const n = Math.ceil(a.cd); if (n !== a.cdn) { a.cdn = n; if (n > 0) { g.ui.bigMessage(String(n), '', 0.8); g.audio.play('tick'); } else { g.ui.bigMessage('СТАРТ!', '', 0.9); g.audio.play('ding'); } } }
    g.ui.setTimer(Math.max(0, a.left), a.left < 10);
    if (a.left <= 0) { this.fail('Час вийшов!'); return; }
    const pos = veh.pos;
    if (a.kind === 'race') {
      const c = a.cps[a.i];
      this.cpM.update(dt); this.cpM2.update(dt);
      if (a.cd <= 0 && Math.hypot(pos.x - c.x, pos.z - c.z) < 5.5 && inCar) {
        a.i++;
        g.audio.play('whoosh'); g.audio.play('tick');
        if (a.i >= a.cps.length) { this.finishRace(); return; }
        a.left += 4;
        this.showCp();
      }
    } else {
      this.destM.update(dt);
      // пасажир нервує від аварій
      if (g.story.stats.crashes !== a.crashes) {
        a.crashes = g.story.stats.crashes; a.tip = Math.max(0, a.tip - 15);
        if (Math.random() < 0.6) g.audio.play('scream', { male: a.male }); else g.audio.say(TAXI_PANIC[(Math.random() * TAXI_PANIC.length) | 0], { male: a.male, important: true });
      }
      if (inCar && Math.hypot(pos.x - a.dest.x, pos.z - a.dest.z) < 5 && veh.speed < 9) this.finishTaxi();
    }
  }

  start(s) {
    const g = this.g;
    this.prevObj = g.ui.obj.innerHTML;
    if (s.kind === 'race') {
      // маршрут перехрестями
      const cps = []; let x = s.x, z = s.z, dir = Math.floor(Math.random() * 4), last = null;
      let tries = 0;
      while (cps.length < 8 && tries++ < 200) {
        const d = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir];
        const steps = 1 + (Math.random() < 0.4 ? 1 : 0);
        const nx = x + d[0] * 120 * steps, nz = z + d[1] * 120 * steps;
        const ok = Math.abs(nx) <= 360 && Math.abs(nz) <= 360 && !(last && last.x === nx && last.z === nz);
        if (ok) { last = { x, z }; x = nx; z = nz; cps.push({ x, z }); dir = (dir + (Math.random() < 0.5 ? 1 : 3)) % 4; }
        else dir = (dir + 1) % 4;
      }
      let dist = Math.hypot(cps[0].x - s.x, cps[0].z - s.z);
      for (let i = 1; i < cps.length; i++) dist += Math.hypot(cps[i].x - cps[i - 1].x, cps[i].z - cps[i - 1].z);
      this.active = { kind: 'race', r: s.r, cps, i: 0, t: 0, cd: 3, cdn: 4, left: dist / 21 + 6 };
      g.ui.objective(`🏁 ${s.r.name}: проїдь <b>${cps.length} зелених кілець</b>!` + (this.R.races[s.r.id] ? ` Рекорд: ${this.R.races[s.r.id].toFixed(1)} с` : ''));
      this.showCp();
    } else {
      const key = DEST_KEYS[(Math.random() * DEST_KEYS.length) | 0];
      const P = g.world.places[key];
      const dest = toRoad(P.x, P.z);
      const male = Math.random() < 0.5;
      const line = TAXI_LINES[DEST_KEYS.indexOf(key)];
      const dist = Math.abs(dest.x - s.x) + Math.abs(dest.z - s.z);
      this.active = { kind: 'taxi', dest, t: 0, cd: 0, left: dist / 17 + 18, tip: 50, crashes: g.story.stats.crashes, male };
      this.destM.set(dest.x, g.world.groundHeight(dest.x, dest.z), dest.z); this.destM.visible = true;
      g.audio.play('door');
      g.ui.objective(`🚕 Таксі Санти: відвези пасажира до <b>★</b> (${g.world.placeName(dest.x, dest.z)})`);
      setTimeout(() => g.audio.say(line, { male, important: true }), 500);
      g.ui.toast('🧍 «' + line + '»');
    }
  }
  showCp() {
    const a = this.active, W = this.g.world, c = a.cps[a.i], n = a.cps[a.i + 1];
    this.cpM.set(c.x, W.groundHeight(c.x, c.z), c.z); this.cpM.visible = true;
    if (n) { this.cpM2.set(n.x, W.groundHeight(n.x, n.z), n.z); this.cpM2.visible = true; } else this.cpM2.visible = false;
  }
  end() {
    this.active = null; this.cpM.visible = false; this.cpM2.visible = false; this.destM.visible = false;
    this.g.ui.setTimer(null); if (this.prevObj) this.g.ui.objective(this.prevObj);
  }
  fail(why) {
    if (why) { this.g.ui.bigMessage('МІСІЮ ПРОВАЛЕНО', why, 2.5, 'bad'); this.g.audio.play('fail'); }
    this.end();
  }
  finishRace() {
    const g = this.g, a = this.active, t = Math.max(0.1, a.t), best = this.R.races[a.r.id];
    const rec = !best || t < best;
    if (rec) { this.R.races[a.r.id] = t; this.save(); }
    g.ui.bigMessage('ФІНІШ!', `${t.toFixed(1)} с` + (rec ? ' · НОВИЙ РЕКОРД!' : ` · рекорд ${best.toFixed(1)} с`), 3.2, 'cap');
    g.audio.play('yay'); g.audio.play('stars');
    g.fx.confetti && g.fx.confetti.burst && g.fx.confetti.burst(g.veh.pos.x, g.veh.pos.y + 2, g.veh.pos.z);
    this.end(); this.checkUnlocks();
  }
  finishTaxi() {
    const g = this.g, a = this.active;
    const tip = Math.round(a.tip + Math.max(0, a.left) * 1.5);
    this.R.taxi++; this.save();
    g.ui.bigMessage('ПРИЇХАЛИ!', `Чайові: ${tip} ₴ · поїздок: ${this.R.taxi}`, 3, 'cap');
    g.audio.say(a.crashes === g.story.stats.crashes ? 'Дякую! Ти найкращий!' : 'Дякую... Треба бути обережнішим...', { male: a.male, important: true });
    g.audio.play('door'); g.audio.play('ding');
    this.end(); this.checkUnlocks();
  }
}
