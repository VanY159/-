// Сюжет: розмова з дідом → гараж №13 → підготовка авто → подарунки від діда → доставка на час → феєрверк → вільна їзда
import * as THREE from 'three';
import { Character } from './characters.js';
import { GeoBuilder, UNIT } from './geo.js';
import { M, toon } from './materials.js';
import { Marker, giftMesh } from './effects.js';
import { clamp, lerp, RNG } from './util.js';

export const GRANDPA_SPEC = {
  skin: 0xf5d0b0, jacket: 0x6b4a2e, pants: 0x3f4a5a, boots: 0x2b1d14, hat: 'ushanka', hatColor: 0x5a3a22, hair: 0xdddddd,
  beard: true, scarf: 0xd62828, glasses: true, coat: true, gloves: 0x5a3a22, long: false, kid: false,
};
const NEIGHBOR_SPEC = {
  skin: 0xe0ac69, jacket: 0x2a9d4a, pants: 0x2b2b2b, boots: 0x111111, hat: 'cap', hatColor: 0x222222, hair: 0x2b1d14,
  beard: false, scarf: null, glasses: false, coat: false, gloves: 0x222222, long: false, kid: false,
};
const SAVE_KEY = 'santa-drive-save-v1';
const STAGES = ['intro', 'garage', 'tasks', 'start', 'toGrandpa', 'delivery', 'free'];
const HERO = { name: 'Ти', color: '#ffd21f', pitch: 1.05 };
const DID = { name: 'Дід Михайло', color: '#ff8a5c', pitch: 0.72 };
const SUS = { name: 'Сусід Петрович', color: '#7be08a', pitch: 0.85 };
const DELIVERY_TIME = 330, BONUS = 12, TOTAL = 15;

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

function itemMeshes() {
  const mk = (fn) => { const b = new GeoBuilder(); fn(b); const m = new THREE.Mesh(b.build(), M.static); return m; };
  return {
    bucket: mk((b) => {
      b.prim(UNIT.cyl12, 0, 0.17, 0, 0.17, 0.34, 0.17, 0x2b7bff);
      b.prim(UNIT.cyl12, 0, 0.33, 0, 0.15, 0.03, 0.15, 0xffffff);
      b.sphere(0.04, 0.37, 0.02, 0.07, 0xf4f8ff); b.sphere(-0.05, 0.36, -0.03, 0.06, 0xf4f8ff);
      b.prim(UNIT.torus, 0, 0.35, 0, 0.17, 0.17, 0.2, 0x333333, 0, 0, Math.PI / 2);
      b.prim(UNIT.box, 0.06, 0.39, 0, 0.14, 0.06, 0.09, 0xffd21f);
    }),
    pump: mk((b) => {
      b.prim(UNIT.box, 0, 0.02, 0, 0.3, 0.04, 0.12, 0x222222);
      b.prim(UNIT.cyl12, 0, 0.3, 0, 0.05, 0.55, 0.05, 0xd62828);
      b.prim(UNIT.cyl8, 0, 0.6, 0, 0.012, 0.12, 0.012, 0xaaaaaa);
      b.prim(UNIT.box, 0, 0.66, 0, 0.26, 0.04, 0.04, 0x222222);
      b.prim(UNIT.torus, 0.1, 0.12, 0, 0.12, 0.12, 0.25, 0x111111, 0, 0, 0);
    }),
    jerrycan: mk((b) => {
      b.prim(UNIT.box, 0, 0.22, 0, 0.16, 0.44, 0.34, 0xc81d25);
      b.prim(UNIT.box, 0, 0.47, -0.04, 0.05, 0.06, 0.2, 0x222222);
      b.prim(UNIT.cyl8, 0, 0.47, 0.13, 0.03, 0.08, 0.03, 0x333333, 0, 0.5);
      b.prim(UNIT.box, 0.081, 0.22, 0, 0.01, 0.3, 0.22, 0x9c1a20);
    }),
    booster: mk((b) => {
      b.prim(UNIT.box, 0, 0.12, 0, 0.32, 0.24, 0.16, 0xf6c90e);
      b.prim(UNIT.box, 0, 0.25, 0, 0.18, 0.04, 0.05, 0x222222);
      b.prim(UNIT.box, 0.1, 0.1, 0.09, 0.06, 0.06, 0.02, 0x222222);
      b.prim(UNIT.torus, -0.2, 0.1, 0, 0.1, 0.1, 0.2, 0xd62828);
      b.prim(UNIT.torus, -0.22, 0.14, 0.03, 0.09, 0.09, 0.2, 0x111111);
    }),
    garland: mk((b) => {
      b.prim(UNIT.box, 0, 0.13, 0, 0.42, 0.26, 0.32, 0xb98a55);
      b.prim(UNIT.box, 0, 0.265, 0, 0.44, 0.01, 0.06, 0x8a6a3a);
      for (let i = 0; i < 7; i++) b.sphere(-0.15 + i * 0.05, 0.29, Math.sin(i) * 0.08, 0.025, 0xffd27a, 1, 3);
    }),
    tree: mk((b) => {
      b.prim(UNIT.cyl8, 0, 0.15, 0, 0.06, 0.3, 0.06, 0x5a3a22);
      for (let i = 0; i < 5; i++) b.prim(UNIT.cone8, 0, 0.25 + i * 0.38, 0, 0.6 - i * 0.1, 0.7, 0.6 - i * 0.1, i % 2 ? 0x1f6b35 : 0x22773b, i);
      b.prim(UNIT.box, 0, 1.0, 0.28, 0.6, 0.02, 0.02, 0xc9a66b);
    }),
    sack: mk((b) => {
      b.sphere(0, 0.42, 0, 0.42, 0xb3262b);
      b.prim(UNIT.cyl8, 0, 0.85, 0, 0.12, 0.18, 0.12, 0xb3262b);
      b.prim(UNIT.torus, 0, 0.78, 0, 0.13, 0.13, 0.3, 0xffd21f, 0, 0, Math.PI / 2);
    }),
  };
}

export class Story {
  constructor(game) {
    this.g = game;
    this.stage = 'intro';
    this.waiters = [];
    this.timers = [];
    this.cut = false;
    this.skipping = false;
    this.adv = false;
    this.rng = new RNG(Date.now() & 0xffff);
    this.done = { wash: false, tires: [false, false, false, false], fuel: false, battery: false, garland: false, tree: false };
    this.carry = null;
    this.hold = 0;
    this.holdKey = null;
    this.targets = [];
    this.delivered = 0;
    this.timeLeft = 0;
    this.stats = { crashes: 0, busted: 0, hits: 0 };
    this.metNeighbor = false;
    this.grandpaTalkT = 0;
    this.markers = [];
  }

  // ---------- збереження ----------
  load() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return s && STAGES.includes(s.stage) ? s : null; } catch (e) { return null; } }
  save() {
    const g = this.g, st = this.stage === 'delivery' ? 'toGrandpa' : this.stage;
    const o = { stage: st, done: this.done };
    // після гаража запам'ятовуємо, де стоїть авто і гравець
    if ((st === 'toGrandpa' || st === 'free') && g.veh && !this.cut) {
      const v = g.veh;
      o.dmg = +g.hero.damage.toFixed(2);
      o.pos = { vx: +v.pos.x.toFixed(2), vz: +v.pos.z.toFixed(2), vy: +v.yaw.toFixed(3), px: +g.player.pos.x.toFixed(2), pz: +g.player.pos.z.toFixed(2), inCar: !!g.player.inCar };
    }
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); } catch (e) { /* без збереження */ }
  }
  clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }

  // ---------- підготовка сцени ----------
  setup() {
    const g = this.g, W = g.world, G = W.places.garage;
    this.G = G;
    // ролета гаража
    const db = new GeoBuilder();
    db.box(0, -G.doorH / 2, 0, G.doorW, G.doorH, 0.08, 0x6d7d93);
    for (let k = 0; k < 9; k++) db.box(0, -0.15 - k * 0.32, -0.05, G.doorW - 0.1, 0.05, 0.04, 0x4a566a);
    db.box(0, -G.doorH + 0.05, -0.06, G.doorW, 0.1, 0.06, 0x2f3540);
    db.box(G.doorW / 2 - 0.5, -G.doorH + 0.5, -0.07, 0.25, 0.12, 0.05, 0x9aa1ad);
    this.door = new THREE.Mesh(db.build(), M.static);
    this.door.position.set(G.x, G.y0 + G.doorH, G.z0 + 0.02);
    g.scene.add(this.door);
    this.doorBox = W.addBox(G.x0 + 0.8, G.x1 - 0.8, G.z0 - 0.1, G.z0 + 0.2, G.H, 'door');
    this.doorK = 0;
    // предмети
    this.items = itemMeshes();
    const y0 = G.y0 + 0.03;
    this.homes = {
      bucket: [G.x0 + 1.0, y0, G.z0 + 2.2], pump: [G.x0 + 1.0, y0, G.z1 - 2.7], jerrycan: [G.x1 - 0.9, y0, G.z0 + 2.4],
      booster: [G.x + 1.7, G.y0 + 0.98, G.z1 - 0.7], garland: [G.x + 3.0, G.y0 + 0.98, G.z1 - 0.7], tree: [G.x1 + 1.0, G.y0, G.z0 - 1.2],
    };
    for (const k in this.homes) { const m = this.items[k]; m.position.set(...this.homes[k]); g.scene.add(m); }
    this.items.tree.rotation.z = 0.12;
    // NPC
    const gp = W.places.grandpa;
    const f = [[0, 1], [1, 0], [0, -1], [-1, 0]][gp.dir];
    this.gpF = f;
    this.grandpa = new Character(GRANDPA_SPEC, 'grandpa');
    this.gpHome = { x: gp.door.x + f[0] * 1.6, z: gp.door.z + f[1] * 1.6 };
    this.grandpa.root.position.set(this.gpHome.x, W.groundHeight(this.gpHome.x, this.gpHome.z), this.gpHome.z);
    this.grandpa.root.rotation.y = Math.atan2(f[0], f[1]);
    g.scene.add(this.grandpa.root);
    this.gpMode = 'idle';
    this.neighbor = new Character(NEIGHBOR_SPEC, 'neighbor');
    this.neighbor.root.position.set(-462, W.groundHeight(-462, 19), 19);
    this.neighbor.root.rotation.y = 0.4;
    g.scene.add(this.neighbor.root);
    // кільце біля діда
    const rx = gp.ring.x + f[0] * 1.2, rz = gp.ring.z + f[1] * 1.2;
    this.gpRing = { x: rx, z: rz };
    this.gpMarker = new Marker(g.scene, 0x5ad1ff, 3.0, false).set(rx, W.groundHeight(rx, rz), rz);
    this.gpMarker.visible = false;
    this.garageMarker = new Marker(g.scene, 0x5ad1ff, 1.6, false).set(G.x, G.y0, G.z0 - 2.2);
    this.garageMarker.visible = false;
    this.markers.push(this.gpMarker, this.garageMarker);
  }

  // Поставити авто в гараж
  carInGarage() {
    const g = this.g, G = this.G;
    g.veh.reset(G.x, G.z0 + 3.9, Math.PI);
    g.veh.frozen = true;
    g.veh.engineOn = false;
  }

  applyDone() {
    const h = this.g.hero, d = this.done;
    h.dirt = d.wash ? 0 : 1;
    for (let i = 0; i < 4; i++) h.setFlat(i, d.tires[i] ? 1 : 0);
    h.setGarland(d.garland ? 1 : 0);
    h.setTree(d.tree);
    for (const k of ['bucket', 'pump', 'jerrycan', 'booster', 'garland', 'tree']) this.items[k].visible = !this.taskDone(k);
  }
  taskDone(item) {
    const d = this.done;
    return { bucket: d.wash, pump: d.tires.every(Boolean), jerrycan: d.fuel, booster: d.battery, garland: d.garland, tree: d.tree }[item];
  }
  allDone() { const d = this.done; return d.wash && d.tires.every(Boolean) && d.fuel && d.battery && d.garland && d.tree; }

  // ---------- старт ----------
  async begin(mode) {
    const g = this.g;
    const sv = this.load();
    if (mode === 'new' || !sv) { this.clearSave(); this.stage = 'intro'; }
    else { this.stage = sv.stage; if (sv.done) this.done = { ...this.done, ...sv.done }; }
    this.carInGarage();
    this.g.hero.setTarp(0);
    if (STAGES.indexOf(this.stage) >= STAGES.indexOf('tasks')) { this.openDoor(true); g.hero.setTarp(1); }
    if (STAGES.indexOf(this.stage) >= STAGES.indexOf('start')) this.done = { wash: true, tires: [true, true, true, true], fuel: true, battery: true, garland: true, tree: true };
    this.applyDone();
    if (this.stage === 'intro') await this.intro();
    else if (this.stage === 'garage' || this.stage === 'tasks') { g.player.place(this.G.x + 1, this.G.z0 - 4, Math.PI); if (this.stage === 'garage') this.toGarage(); else this.toTasks(true); }
    else if (this.stage === 'start') { g.player.place(this.G.x + 2, this.G.z0 + 3, Math.PI); this.toStart(); }
    else {
      // авто вже готове: біля гаражів
      const P = sv && sv.pos;
      if (P) { g.veh.reset(P.vx, P.vz, P.vy); g.player.place(P.px, P.pz, P.vy); g.hero.damage = sv.dmg || 0; }
      else { g.veh.reset(-430, 12, Math.PI / 2); g.player.place(-430, 9.5, Math.PI / 2); }
      g.veh.frozen = false;
      if (this.stage === 'free') this.toFree(); else this.toGrandpa();
      if (P && P.inCar) g.enterCar(true);
    }
  }

  // ---------- кат-сцени ----------
  waitFor(fn) { return new Promise((res) => this.waiters.push({ fn, res })); }
  after(s, fn) { this.timers.push({ t: s, fn }); }
  sleep(s) { let t = 0; return this.waitFor((dt) => (t += dt) >= s || this.skipping); }
  shot(from, look, to = null, dur = 6, lookTo = null, fov = 50) {
    this.g.rig.playCut([{ from: from.clone(), to: (to || from).clone(), look: look.clone(), lookTo: lookTo ? lookTo.clone() : null, dur, fov }]);
  }
  line(who, text, shotFn) {
    if (this.skipping) return Promise.resolve();
    if (shotFn) shotFn();
    this.g.ui.showDialog(who.name, text, who.color);
    const vd = this.g.audio.say(text, { pitch: who.pitch, important: true }) || 0;
    const auto = Math.max(3.2, text.length * 0.075, vd - 1.1);
    let t = 0;
    return this.waitFor((dt) => {
      t += dt;
      if (this.skipping) return true;
      if (this.adv) { this.adv = false; if (this.g.ui.finishTyping()) return false; return true; }
      return t > auto + 1.5;
    });
  }
  startCut() { this.cut = true; this.skipping = false; this.g.ui.letterbox(true); this.g.ui.setHud(false); this.g.ui.setPrompt(null); }
  endCut() { if (this.skipping) this.g.ui.hideBig(); this.cut = false; this.skipping = false; this.g.rig.cut = null; this.g.ui.letterbox(false); this.g.ui.hideDialog(); this.g.ui.setHud(true); this.g.rig.inited = false; }

  async intro() {
    const g = this.g, W = g.world, gp = W.places.grandpa, f = this.gpF;
    const side = [f[1], -f[0]];
    const gx = this.gpHome.x, gz = this.gpHome.z;
    const hx = gx + f[0] * 1.7, hz = gz + f[1] * 1.7;
    g.player.place(hx, hz, Math.atan2(-f[0], -f[1]));
    const y = W.groundHeight(gx, gz);
    const mid = new THREE.Vector3((gx + hx) / 2, y + 1.5, (gz + hz) / 2);
    this.startCut();
    this.gpMode = 'talk';
    g.player.anim = 'idle';
    g.ui.bigMessage('31 грудня', 'Містечко Сніжногірськ · 18:00', 4.5, 'cap');
    const V = (x, yy, z) => new THREE.Vector3(x, yy, z);
    this.shot(V(gp.ring.x + f[0] * 30 + side[0] * 12, y + 16, gp.ring.z + f[1] * 30 + side[1] * 12), V(gp.x, y + 3, gp.z), V(gp.ring.x + f[0] * 12 + side[0] * 5, y + 5, gp.ring.z + f[1] * 12 + side[1] * 5), 7, mid);
    await this.sleep(4.8);
    const two = () => this.shot(V(mid.x + side[0] * 4.2 + f[0] * 0.8, y + 1.7, mid.z + side[1] * 4.2 + f[1] * 0.8), mid, V(mid.x + side[0] * 3.6 + f[0] * 0.6, y + 1.6, mid.z + side[1] * 3.6 + f[1] * 0.6), 8);
    const onGp = () => this.shot(V(hx + f[0] * 1.3 + side[0] * 0.9, y + 1.85, hz + f[1] * 1.3 + side[1] * 0.9), V(gx, y + 1.55, gz), V(hx + f[0] * 1.0 + side[0] * 0.8, y + 1.8, hz + f[1] * 1.0 + side[1] * 0.8), 6, null, 42);
    const onHero = () => this.shot(V(gx - f[0] * 1.2 - side[0] * 0.9, y + 1.85, gz - f[1] * 1.2 - side[1] * 0.9), V(hx, y + 1.55, hz), V(gx - f[0] * 0.9 - side[0] * 0.8, y + 1.8, gz - f[1] * 0.9 - side[1] * 0.8), 6, null, 42);
    this.gpMode = 'wave';
    await this.line(DID, 'З днем народження, онучку! Вісімнадцять років — справжній дорослий!', two);
    this.gpMode = 'talk';
    await this.line(HERO, 'Дякую, діду! Ти казав, що маєш для мене якийсь сюрприз?', onHero);
    await this.line(DID, 'Авжеж! Пам\'ятаєш мого старого сріблястого універсала? Відтепер він твій!', onGp);
    await this.line(DID, 'Стоїть у гаражному кооперативі «Мотор», бокс номер тринадцять. Це на західній околиці.', onGp);
    await this.line(HERO, 'Та він же років десять не їздив!', onHero);
    await this.line(DID, 'Тож доведеться попрацювати: помити, підкачати колеса, залити бензин і завести від бустера. Усе є в гаражі.', two);
    await this.line(DID, 'А ще... діти нашого міста чекають на подарунки. Цього року Санта — це ти!', onGp);
    await this.line(DID, 'Прикрась машину гірляндами, закріпи ялинку на даху — і приїжджай до мене по подарунки.', onGp);
    await this.line(HERO, 'Домовились, діду! Уже біжу!', onHero);
    this.gpMode = 'wave';
    this.endCut();
    g.player.anim = null;
    g.rig.footYaw = Math.atan2(-f[0], -f[1]);
    this.toGarage();
  }

  toGarage() {
    this.stage = 'garage';
    this.save();
    this.garageMarker.visible = true;
    this.g.ui.objective('Знайди <b>гараж №13</b> у кооперативі «Мотор» — на заході міста');
    this.g.ui.toast(this.g.input.touch ? 'Джойстик до краю — біг. 🗺 — мапа. Маркер показує шлях.' : 'Біжи — Shift. Мапа — N/Tab. Маркер показує шлях.');
  }

  openDoor(instant = false) {
    if (instant) { this.doorK = 1; this.updateDoor(); return; }
    this.doorOpening = true;
    this.g.audio.play('garage', { pos: _v.set(this.G.x, 1.5, this.G.z0) });
  }
  updateDoor(dt = 0) {
    if (this.doorOpening) { this.doorK = Math.min(1, this.doorK + dt / 1.8); if (this.doorK >= 1) this.doorOpening = false; }
    const k = this.doorK;
    this.door.scale.y = Math.max(0.04, 1 - k);
    this.doorBox.off = k > 0.75;
    this.door.visible = k < 0.99;
  }

  toTasks(silent = false) {
    this.stage = 'tasks';
    this.save();
    this.garageMarker.visible = false;
    this.g.ui.objective('Підготуй авто до свята');
    if (!silent) this.g.ui.toast('Підходь до речей і тисни <b>E</b>. Роботу виконуй, <b>утримуючи E</b>.');
  }

  toStart() {
    this.stage = 'start';
    this.save();
    this.g.ui.checklist(null);
    this.g.ui.objective('Сідай за кермо (<b>F</b>) і заводь двигун!');
    this.g.ui.bigMessage('АВТО ГОТОВЕ!', 'Залишилось його завести', 2.5);
    this.g.audio.play('ding');
  }

  async engineStart() {
    const g = this.g;
    this.lockControls = true;
    g.audio.play('crank', { dur: 1.3 });
    g.ui.pop('ВЖ-Ж-Ж…', null, null, '#ffffff', 0.8);
    await this.sleep(1.3);
    g.veh.engineOn = true;
    g.veh.frozen = false;
    g.hero.headOn = true;
    g.audio.play('roar');
    g.ui.pop('ВРУМ!', null, null, '#ffd21f', 1.4);
    g.rig.shake(0.6);
    g.fx.puffs.emit(g.veh.pos.x, g.veh.pos.y - 0.2, g.veh.pos.z, 0, 0.5, 0, 0.6, 1.2, 2.0, 0.55, 0.6);
    this.lockControls = false;
    await this.sleep(0.6);
    await this.quick(HERO, 'Працює! Дід буде гордий!');
    this.toGrandpa();
  }

  // Коротка репліка під час гри — бульбашка над героєм (або над авто)
  quick(who, text) {
    const g = this.g;
    const vd = g.audio.say(text, { pitch: who.pitch, important: true }) || 0;
    const dur = Math.max(2.6, text.length * 0.065, vd + 0.2);
    const target = g.player.inCar ? { position: g.veh.pos, kid: false } : g.player;
    g.ui.bubble(target, text, dur);
    let t = 0;
    return this.waitFor((dt) => (t += dt) >= dur);
  }

  toGrandpa() {
    this.stage = 'toGrandpa';
    this.save();
    this.gpMarker.visible = true;
    this.g.ui.objective('Їдь до <b>діда</b> по подарунки (маркер на мапі)');
    this.g.audio.music && this.g.audio.music.setMode('calm');
  }

  async giftsCut() {
    const g = this.g, W = g.world, gp = W.places.grandpa, f = this.gpF;
    this.gpMarker.visible = false;
    this.startCut();
    g.veh.input.throttle = 0; g.veh.input.brake = 1; g.veh.input.handbrake = 1;
    const side = [f[1], -f[0]];
    const y = W.groundHeight(this.gpRing.x, this.gpRing.z);
    const car = g.veh.pos.clone();
    // дід іде до машини з мішком
    this.gpMode = 'carry';
    this.grandpa.hold(this.items.sack);
    this.items.sack.scale.setScalar(0.8);
    this.items.sack.position.set(0, -0.2, 0.2);
    this.gpWalkTo = { x: car.x + f[0] * 2.8, z: car.z + f[1] * 2.8 };
    const V = (x, yy, z) => new THREE.Vector3(x, yy, z);
    this.shot(V(car.x - side[0] * 7 - f[0] * 3, y + 2.6, car.z - side[1] * 7 - f[1] * 3), V(car.x + f[0] * 2, y + 1.2, car.z + f[1] * 2), V(car.x - side[0] * 5.5 + f[0] * 1, y + 2.0, car.z - side[1] * 5.5 + f[1] * 1), 9);
    await this.sleep(2.5);
    const onGp = () => { const p = this.grandpa.root.position; this.shot(V(p.x - f[0] * 2.4 + side[0] * 1.2, p.y + 1.8, p.z - f[1] * 2.4 + side[1] * 1.2), V(p.x, p.y + 1.5, p.z), null, 6, null, 45); };
    await this.line(DID, 'Ого! Оце так красуня! Як новенька, ще й уся у вогниках!', onGp);
    await this.line(DID, 'А тепер — головне. У мішку п\'ятнадцять подарунків для дітей нашого міста.', onGp);
    this.gpMode = 'talk';
    this.grandpa.hold(null);
    g.audio.play('jingle', { pos: g.veh.pos });
    await this.line(DID, 'Будинки позначені світними кільцями. Проїжджай крізь кільце — і подарунок сам полетить до дверей!', () => this.shot(V(car.x + side[0] * 9, y + 7, car.z + side[1] * 9), car, V(car.x + side[0] * 7, y + 5, car.z + side[1] * 7), 7));
    await this.line(DID, 'Але поспішай: до Нового року лишилося всього кілька хвилин! І обережно — поліція сьогодні чергує.', onGp);
    await this.line(DID, 'І тримай шапку Санти. Тепер ти — справжній Санта!', onGp);
    g.player.santa();
    g.player.setVisible(false);
    await this.line(HERO, 'Хо-хо-хо! Поїхали!', () => this.shot(V(car.x - f[0] * 0.5 + side[0] * 2.5, y + 1.6, car.z - f[1] * 0.5 + side[1] * 2.5), V(car.x, y + 1.2, car.z), null, 4, null, 50));
    this.gpMode = 'wave';
    this.gpWalkTo = { x: this.gpHome.x, z: this.gpHome.z };
    this.endCut();
    g.veh.input.brake = 0; g.veh.input.handbrake = 0;
    this.startDelivery();
  }

  // ---------- доставка ----------
  startDelivery() {
    const g = this.g, W = g.world;
    this.clearTargets();
    this.stage = 'delivery';
    const cand = W.houses.filter((h) => !h.grandpa && Math.abs(h.ring.x) < 360 && Math.abs(h.ring.z) < 360);
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(this.rng.next() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
    const chosen = [];
    for (const h of cand) {
      if (chosen.length >= TOTAL) break;
      if (Math.hypot(h.x - this.gpRing.x, h.z - this.gpRing.z) < 60) continue;
      if (chosen.some((c) => Math.hypot(c.x - h.x, c.z - h.z) < 75)) continue;
      chosen.push(h);
    }
    for (const h of cand) { if (chosen.length >= TOTAL) break; if (!chosen.includes(h) && !chosen.some((c) => Math.hypot(c.x - h.x, c.z - h.z) < 40)) chosen.push(h); }
    for (const h of chosen) {
      const f = [[0, 1], [1, 0], [0, -1], [-1, 0]][h.dir];
      const rx = h.ring.x + f[0] * 1.5, rz = h.ring.z + f[1] * 1.5;
      const m = new Marker(g.scene, 0xffc21a, 2.6, true).set(rx, W.groundHeight(rx, rz), rz);
      for (const sp of W.parkSpots) if (Math.hypot(sp.x - rx, sp.z - rz) < 9) { sp.blocked = true; if (sp.car) g.traffic.remove(sp.car); }
      this.targets.push({ h, x: rx, z: rz, m, done: false });
    }
    this.delivered = 0;
    this.timeLeft = DELIVERY_TIME;
    this.lastTick = 999;
    this.chasePause = false;
    g.ui.objective('Розвези подарунки: проїжджай крізь <b>світні кільця</b>!');
    g.ui.bigMessage('ДОСТАВКА!', `${TOTAL} будинків · до Нового року ${Math.floor(DELIVERY_TIME / 60)}:${String(DELIVERY_TIME % 60).padStart(2, '0')}`, 3);
    g.audio.music && g.audio.music.setMode('drive');
    g.audio.play('ding');
  }
  clearTargets() {
    for (const t of this.targets) t.m.dispose(this.g.scene);
    this.targets = [];
    for (const sp of this.g.world.parkSpots) sp.blocked = false;
  }

  deliver(t) {
    const g = this.g;
    t.done = true;
    const from = g.player.inCar ? _v.copy(g.veh.pos).add(_w.set(0, 1.6, 0)) : _v.copy(g.player.pos).add(_w.set(0, 1.4, 0));
    const door = new THREE.Vector3(t.h.door.x, g.world.groundHeight(t.h.door.x, t.h.door.z) + 0.3, t.h.door.z);
    g.fx.throws.throw(from, door, this.delivered, { t });
    g.audio.play('whoosh', { pos: from });
    t.m.dispose(g.scene);
    this.delivered++;
    this.timeLeft += BONUS;
    g.ui.setGifts(this.delivered, this.targets.length);
    g.ui.pop('ЛОВИ!', from, g.camera, '#ffd21f', 1);
    g.ui.toast(`+${BONUS} с · Подарунок ${this.delivered} з ${this.targets.length}`, 'good');
    if (this.delivered >= this.targets.length) this.after(1.6, () => this.finale());
  }
  // подарунок долетів
  giftLanded(pos, data) {
    const g = this.g;
    g.fx.confetti.burst(pos.x, pos.y + 0.5, pos.z, 90, 6, [[1, 0.2, 0.2], [1, 0.85, 0.2], [0.3, 0.6, 1], [0.3, 1, 0.4], [1, 0.4, 0.9]], 0.12, 2.5, 6, 3);
    g.audio.play('gift', { pos });
    g.audio.play('ding');
    g.ui.pop('ДЗИНЬ!', pos, g.camera, '#5ad1ff', 1.2);
    const h = data.t.h;
    const f = [[0, 1], [1, 0], [0, -1], [-1, 0]][h.dir];
    const kids = g.peds.spawnCheer(h.door.x + f[0] * 1.2, h.door.z + f[1] * 1.2, Math.atan2(f[0], f[1]), 2 + (this.rng.next() < 0.4 ? 1 : 0));
    for (const k of kids) this.after(0.3 + Math.random() * 0.6, () => g.ui.bubble(k, this.rng.pick(['Ура-а-а!', 'Дякую, Санто!', 'Подарунок!', 'З Новим роком!']), 2.6));
  }

  failDelivery() {
    const g = this.g;
    this.stage = 'failed';
    g.audio.play('fail');
    g.ui.bigMessage('НЕ ВСТИГ!', 'Північ настала, а подарунки ще в машині… Спробуй ще раз!', 3.5, 'bad');
    g.audio.music && g.audio.music.setMode('calm');
    this.after(3.5, () => this.restartDelivery());
  }
  restartDelivery() {
    const g = this.g;
    g.fade(0.6, () => {
      const f = this.gpF;
      const x = this.gpRing.x + f[0] * 6, z = this.gpRing.z + f[1] * 6;
      if (!g.player.inCar) g.enterCar(true);
      const road = this.roadYaw(x, z);
      g.veh.reset(x, z, road);
      g.traffic.clearWanted();
      this.startDelivery();
    });
  }
  roadYaw(x, z) {
    // напрямок уздовж найближчої дороги
    const gx = Math.abs(x - Math.round(x / 120) * 120), gz = Math.abs(z - Math.round(z / 120) * 120);
    return gx < gz ? 0 : Math.PI / 2;
  }

  async finale() {
    const g = this.g, P = g.world.places.square;
    this.stage = 'finale';
    this.clearTargets();
    g.ui.setTimer(null);
    g.audio.music && g.audio.music.setMode('finale');
    this.startCut();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.shot(V(P.x + 60, 22, P.z - 70), V(P.x, 18, P.z), V(P.x + 35, 12, P.z - 45), 14, V(P.x, 26, P.z), 55);
    g.ui.bigMessage('00:00', 'Північ!', 2.2, 'cap');
    g.audio.play('bells');
    this.fireworksT = 14;
    await this.sleep(2.5);
    g.ui.bigMessage('З НОВИМ РОКОМ!', 'Усі діти Сніжногірська отримали подарунки! 🎄', 6, 'xmas');
    await this.sleep(6.5);
    const left = Math.max(0, Math.round(this.timeLeft));
    g.missions && g.missions.onDelivery(left);
    g.ui.bigMessage('МІСІЮ ВИКОНАНО', `Запас часу: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · Аварій: ${this.stats.crashes} · Затримань: ${this.stats.busted}`, 5, 'cap');
    await this.sleep(4);
    this.endCut();
    this.toFree();
  }

  toFree() {
    this.stage = 'free';
    this.save();
    this.gpMarker.visible = true;
    this.g.ui.objective('Вільна їзда по Сніжногірську. Хочеш ще раз розвезти подарунки — приїжджай до <b>діда</b>.');
    this.g.ui.setGifts(null);
    this.g.ui.setTimer(null);
    this.g.audio.music && this.g.audio.music.setMode('calm');
  }

  // ---------- взаємодії ----------
  interactions() {
    const g = this.g, G = this.G, st = this.stage, d = this.done;
    const list = [];
    const veh = g.veh;
    const carLocal = (lx, lz) => { veh.getBasis(_v, null, _w); return { x: veh.pos.x + _v.x * lx + _w.x * lz, z: veh.pos.z + _v.z * lx + _w.z * lz }; };
    if (st === 'garage') {
      if (this.doorK < 0.5) list.push({ id: 'door', x: G.x, z: G.z0 - 1.2, r: 2.6, label: 'Відчинити гараж', hold: 0.6, act: () => this.doorAction() });
    }
    if (st === 'tasks' && g.hero.tarpK < 1) list.push({ id: 'tarp', ...this.nearCar(1.6), r: 1.8, label: 'Стягнути брезент', hold: 0.8, act: () => this.tarpAction() });
    if (st === 'tasks' && g.hero.tarpK >= 1) {
      const names = { bucket: 'відро з губкою', pump: 'насос', jerrycan: 'каністру з бензином', booster: 'пуско-зарядний бустер', garland: 'коробку з гірляндами', tree: 'ялинку' };
      for (const k in this.homes) {
        if (this.taskDone(k) || this.carry === k) continue;
        const h = this.homes[k];
        list.push({ id: 'pick-' + k, x: h[0], z: h[2], r: 1.5, label: 'Взяти ' + names[k], hold: 0, act: () => this.pick(k) });
      }
      const c = this.carry;
      if (c === 'bucket') list.push({ id: 'wash', ...this.nearCar(1.6), r: 1.7, label: 'Мити авто', hold: 9, cont: true, prog: () => 1 - g.hero.dirt, tick: (dt) => this.washTick(dt) });
      if (c === 'pump') {
        veh.wheels.forEach((w, i) => { if (!d.tires[i]) { const p = carLocal(w.mx + Math.sign(w.mx) * 0.5, w.mz); list.push({ id: 'tire' + i, x: p.x, z: p.z, r: 1.1, label: `Підкачати колесо (${d.tires.filter(Boolean).length}/4)`, hold: 2.0, tick: (dt, k) => this.pumpTick(dt, k, i), act: () => this.tireDone(i) }); } });
      }
      if (c === 'jerrycan') { const p = carLocal(-veh.t.W / 2 - 0.45, -1.35); list.push({ id: 'fuel', x: p.x, z: p.z, r: 1.1, label: 'Залити бензин', hold: 2.8, tick: (dt, k) => this.pourTick(dt, k), act: () => this.fuelDone() }); }
      if (c === 'booster') { const p = carLocal(0, veh.t.L / 2 + 0.55); list.push({ id: 'batt', x: p.x, z: p.z, r: 1.2, label: 'Підключити бустер до акумулятора', hold: 2.2, tick: (dt, k) => this.battTick(dt, k), act: () => this.battDone() }); }
      if (c === 'garland') list.push({ id: 'garl', ...this.nearCar(1.6), r: 1.7, label: 'Обмотувати авто гірляндами', hold: 8, cont: true, prog: () => g.hero.garlandProgress, tick: (dt) => this.garlandTick(dt) });
      if (c === 'tree') { const p = carLocal(veh.t.W / 2 + 0.7, -0.4); list.push({ id: 'treeOn', x: p.x, z: p.z, r: 1.6, label: 'Закріпити ялинку на даху', hold: 1.8, act: () => this.treeDone() }); }
    }
    return list;
  }
  nearCar(margin) {
    // найближча до гравця точка біля кузова
    const g = this.g, veh = g.veh, p = g.player.pos;
    veh.getBasis(_v, null, _w);
    const rx = p.x - veh.pos.x, rz = p.z - veh.pos.z;
    const lx = clamp(rx * _v.x + rz * _v.z, -veh.t.W / 2 - margin * 0.5, veh.t.W / 2 + margin * 0.5);
    const lz = clamp(rx * _w.x + rz * _w.z, -veh.t.L / 2 - margin * 0.5, veh.t.L / 2 + margin * 0.5);
    return { x: veh.pos.x + _v.x * lx + _w.x * lz, z: veh.pos.z + _v.z * lx + _w.z * lz };
  }

  doorAction() {
    this.openDoor();
    this.g.fx.puffs.emit(this.G.x, 1.5, this.G.z0 - 0.5, 0, 0.3, -1, 1.2, 1.5, 2.5, 0.85, 0.6);
    this.g.ui.pop('СКР-Р-Р!', _v.set(this.G.x, 2.5, this.G.z0), this.g.camera, '#ffffff', 1);
    this.after(1.9, async () => {
      this.toTasks();
      await this.quick(HERO, 'Ого… Ну й пилюка! Під брезентом — дідова машина.');
    });
  }
  tarpAction() {
    const g = this.g;
    this.tarpAnim = 0;
    g.audio.play('whoosh', { pos: g.veh.pos });
    for (let i = 0; i < 14; i++) g.fx.puffs.emit(g.veh.pos.x + (Math.random() - 0.5) * 4, 0.6 + Math.random() * 1.2, g.veh.pos.z + (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2, 0.9, 1.3, 2.6, 0.8, 0.55);
    this.after(0.9, () => this.quick(HERO, 'Брудна, як земля... Але ж яка красуня! Так: відро, насос, каністра, бустер, гірлянди — і ялинка біля воріт.'));
  }
  pick(k) {
    const g = this.g;
    if (this.carry) this.drop();
    this.carry = k;
    const m = this.items[k];
    g.player.char.hold(m);
    m.scale.setScalar(k === 'tree' ? 0.8 : 1);
    m.rotation.set(0, 0, 0);
    if (k === 'tree') { m.position.set(0, -0.6, 0.1); m.rotation.x = 0.25; }
    else m.position.set(0, -0.32, 0.12);
    g.audio.play('pop');
    g.player.anim = null;
  }
  drop() {
    const k = this.carry;
    if (!k) return;
    const m = this.items[k];
    this.g.player.char.hold(null);
    this.g.scene.add(m);
    m.scale.setScalar(1);
    m.rotation.set(0, 0, k === 'tree' ? 0.12 : 0);
    m.position.set(...this.homes[k]);
    m.visible = !this.taskDone(k);
    this.carry = null;
  }
  finishItem() {
    const k = this.carry;
    this.g.player.char.hold(null);
    this.items[k].visible = false;
    this.carry = null;
    this.g.audio.play('ding');
    this.save();
    if (this.allDone()) this.toStart();
  }
  washTick(dt) {
    const g = this.g;
    g.hero.dirt = Math.max(0, g.hero.dirt - dt / 9);
    g.player.anim = 'push';
    this.sfxT = (this.sfxT || 0) - dt;
    if (this.sfxT <= 0) { this.sfxT = 0.22; g.audio.play('scrub', { pos: g.player.pos }); const p = g.player.pos; g.fx.puffs.emit(p.x + Math.sin(g.player.yaw) * 0.7, p.y + 1 + Math.random() * 0.4, p.z + Math.cos(g.player.yaw) * 0.7, (Math.random() - 0.5), 0.6, (Math.random() - 0.5), 0.25, 0.3, 0.9, 1.4, 0.9); }
    if (g.hero.dirt <= 0.001) { this.done.wash = true; g.ui.toast('✔ Авто блищить!', 'good'); g.ui.pop('БЛИСК!', _v.copy(g.veh.pos).setY(2), g.camera, '#5ad1ff'); this.finishItem(); }
  }
  pumpTick(dt, k, i) {
    const g = this.g;
    g.player.anim = 'push';
    this.sfxT = (this.sfxT || 0) - dt;
    if (this.sfxT <= 0) { this.sfxT = 0.45; g.audio.play('pump', { pos: g.player.pos }); }
    g.hero.setFlat(i, Math.min(1, k));
  }
  tireDone(i) {
    const g = this.g;
    this.done.tires[i] = true;
    g.hero.setFlat(i, 1);
    g.audio.play('pop', { pos: g.player.pos });
    if (this.done.tires.every(Boolean)) { g.ui.toast('✔ Усі колеса накачані', 'good'); this.finishItem(); }
    else this.save();
  }
  pourTick(dt, k) {
    const g = this.g;
    g.player.anim = 'carry';
    this.sfxT = (this.sfxT || 0) - dt;
    if (this.sfxT <= 0) { this.sfxT = 0.5; g.audio.play('pour', { pos: g.player.pos }); }
  }
  fuelDone() { this.done.fuel = true; this.g.ui.toast('✔ Бак повний', 'good'); this.finishItem(); }
  battTick(dt, k) {
    const g = this.g;
    g.player.anim = 'push';
    if (!this.clamped) { this.clamped = true; g.audio.play('clamp', { pos: g.player.pos }); }
    if (Math.random() < dt * 3) { const p = g.player.pos; g.fx.sparks.burst(p.x + Math.sin(g.player.yaw) * 0.6, 0.8, p.z + Math.cos(g.player.yaw) * 0.6, 8, 3, [[1, 0.9, 0.5]], 0.08, 0.4, 9.8, 1); g.audio.play('spark', { pos: p }); }
  }
  battDone() {
    const g = this.g;
    this.clamped = false;
    this.done.battery = true;
    g.ui.toast('✔ Акумулятор заряджено', 'good');
    // фари блимнули
    g.hero.headOn = true; g.veh.engineOn = true;
    g.veh.frozen = true;
    this.after(0.35, () => { g.veh.engineOn = false; });
    this.after(0.55, () => { g.veh.engineOn = true; });
    this.after(0.8, () => { g.veh.engineOn = false; g.hero.headOn = false; });
    this.finishItem();
  }
  garlandTick(dt) {
    const g = this.g;
    g.hero.setGarland(Math.min(1, g.hero.garlandProgress + dt / 8));
    g.player.anim = 'push';
    this.sfxT = (this.sfxT || 0) - dt;
    if (this.sfxT <= 0) { this.sfxT = 0.6; g.audio.play('jingle', { pos: g.player.pos }); }
    if (g.hero.garlandProgress >= 1) { this.done.garland = true; g.ui.toast('✔ Гірлянди сяють!', 'good'); g.ui.pop('ВАУ!', _v.copy(g.veh.pos).setY(2.2), g.camera, '#ffd27a', 1.2); this.finishItem(); }
  }
  treeDone() {
    const g = this.g;
    this.done.tree = true;
    g.hero.setTree(true);
    g.audio.play('thump', { pos: g.veh.pos, k: 0.5 });
    g.ui.toast('✔ Ялинка на даху!', 'good');
    this.finishItem();
  }

  checklist() {
    const d = this.done;
    const t = d.tires.filter(Boolean).length;
    return [
      { text: 'Помити авто', done: d.wash }, { text: `Підкачати колеса ${t}/4`, done: t === 4 }, { text: 'Залити бензин', done: d.fuel },
      { text: 'Зарядити акумулятор бустером', done: d.battery }, { text: 'Обвісити гірляндами', done: d.garland }, { text: 'Закріпити ялинку на даху', done: d.tree },
    ];
  }

  // Чи можна сісти/завести
  canEnter() {
    if (this.stage === 'intro' || this.stage === 'garage') return 'Це ж іще не моя машина…';
    if (this.stage === 'tasks') {
      if (this.g.hero.tarpK < 1) return 'Спершу зніми брезент';
      const left = this.checklist().filter((i) => !i.done).length;
      return `Спершу підготуй авто: залишилось завдань — ${left}`;
    }
    return null;
  }
  onEnterCar() {
    if (this.stage === 'start') { this.engineStart(); return; }
    if (!this.g.veh.engineOn) {
      this.g.audio.play('crank', { dur: 0.5 });
      this.after(0.5, () => { this.g.veh.engineOn = true; this.g.audio.play('roar'); this.g.hero.headOn = true; });
    }
  }

  // ---------- кадр ----------
  update(dt, inp) {
    const g = this.g;
    for (let i = this.waiters.length - 1; i >= 0; i--) { const w = this.waiters[i]; if (w.fn(dt)) { this.waiters.splice(i, 1); w.res(); } }
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); } }
    this.adv = false;
    this.updateDoor(dt);
    for (const m of this.markers) if (m.visible) m.update(dt);
    for (const t of this.targets) if (!t.done) t.m.update(dt);
    // анімація брезенту
    if (this.tarpAnim !== undefined && this.tarpAnim < 1) { this.tarpAnim = Math.min(1, this.tarpAnim + dt / 1.2); g.hero.setTarp(this.tarpAnim); }
    // NPC
    this.updateGrandpa(dt);
    this.neighbor.animate(dt, 0, this.neighborTalk > 0 ? 'talk' : 'idle');
    if (this.neighborTalk > 0) this.neighborTalk -= dt;
    // салют
    if (this.fireworksT > 0) {
      this.fireworksT -= dt;
      this.fwT = (this.fwT || 0) - dt;
      if (this.fwT <= 0) {
        this.fwT = 0.25 + Math.random() * 0.4;
        const P = g.world.places.square;
        const x = P.x + (Math.random() - 0.5) * 80, y = 30 + Math.random() * 25, z = P.z + (Math.random() - 0.5) * 80;
        const cols = [[[1, 0.3, 0.3], [1, 0.8, 0.3]], [[0.3, 0.6, 1], [1, 1, 1]], [[0.4, 1, 0.5], [1, 0.9, 0.3]], [[1, 0.4, 1], [0.6, 0.4, 1]]][(Math.random() * 4) | 0];
        g.fx.sparks.burst(x, y, z, 160, 16, cols.map((c) => c.map((v) => v * 3)), 0.5, 2.2, 4, 0);
        g.audio.play('firework', { pos: _v.set(x, y, z), ref: 40, roll: 0.6 });
      }
    }
    if (this.cut) return;
    const st = this.stage;
    // підказки й взаємодії
    let prompt = null, prog = null;
    if (!g.player.inCar && !this.lockControls) {
      const list = this.interactions();
      let best = null, bd = 1e9;
      const p = g.player.pos;
      for (const it of list) { const d = Math.hypot(it.x - p.x, it.z - p.z); if (d < it.r && d < bd) { bd = d; best = it; } }
      if (best) {
        const key = best.id;
        if (inp.act) {
          if (this.holdKey !== key) { this.holdKey = key; this.hold = 0; }
          this.hold += dt;
          const k = best.hold > 0 ? Math.min(1, this.hold / best.hold) : 1;
          if (best.tick) best.tick(dt, k);
          if (!best.cont && k >= 1) { this.holdKey = null; this.hold = 0; best.act && best.act(); g.player.anim = null; }
          prog = best.cont ? best.prog() : k;
        } else {
          if (this.holdKey === key && !best.cont) this.hold = Math.max(0, this.hold - dt * 2);
          if (g.player.anim === 'push' || g.player.anim === 'carry') g.player.anim = null;
          prog = best.cont ? best.prog() : (best.hold > 0 && this.holdKey === key && this.hold > 0 ? this.hold / best.hold : null);
        }
        prompt = `<kbd>E</kbd> ${best.hold > 0 ? 'Утримуй — ' : ''}${best.label}`;
      } else {
        this.holdKey = null;
        if (g.player.anim === 'push' || g.player.anim === 'carry') g.player.anim = null;
      }
      // підказка сісти в авто
      if (!prompt && g.nearCarDoor() && g.veh.speed < 4) prompt = '<kbd>F</kbd> ' + (this.canEnter() ? 'Сісти в авто' : 'Сісти за кермо');
    }
    if (!prompt && g.player.inCar && g.veh.speed > 5 && inp.wantExit) prompt = 'Зупинись, щоб вийти';
    g.ui.setPrompt(prompt, prog);
    if (st === 'tasks') g.ui.checklist(this.checklist()); else if (st !== 'start') g.ui.checklist(null);
    // гараж знайдено
    if (st === 'garage' && !this.metNeighbor && Math.hypot(g.player.pos.x + 462, g.player.pos.z - 19) < 6) {
      this.metNeighbor = true;
      this.neighborTalk = 5;
      const vd = g.audio.say('О, онук Михайловича! Тринадцятий бокс стоїть закритий уже років десять. Ключ є?', { pitch: SUS.pitch, important: true }) || 0;
      g.ui.bubble({ char: this.neighbor, kid: false }, 'О, онук Михайловича! 13-й бокс закритий уже років десять!', Math.max(4.5, vd));
    }
    // до діда
    const pos = g.player.inCar ? g.veh.pos : g.player.pos;
    if ((st === 'toGrandpa' || st === 'free') && Math.hypot(pos.x - this.gpRing.x, pos.z - this.gpRing.z) < 4.2) {
      if (g.player.inCar) { if (g.veh.speed < 14) this.giftsCut(); }
      else if (!this.gpWarn) { this.gpWarn = true; g.ui.toast('Приїжджай на машині — подарунки ж везти!'); this.after(5, () => (this.gpWarn = false)); }
    }
    // доставка
    if (st === 'delivery') {
      // поки тебе шукає поліція — доставка на паузі: таймер стоїть, кільця згасають
      const chase = g.traffic.wanted > 0;
      if (chase !== !!this.chasePause) {
        this.chasePause = chase;
        for (const t of this.targets) if (!t.done) t.m.group.visible = !chase;
        if (chase) {
          g.ui.objective('🚨 Розшук! Доставка на <b>паузі</b> — відірвись від поліції');
          g.ui.toast('⏸ Таймер доставки на паузі, поки ти в розшуку');
        } else {
          g.ui.objective('Розвези подарунки: проїжджай крізь <b>світні кільця</b>!');
          g.ui.toast('▶ Відірвався! Доставку продовжено', 'good');
        }
      }
      if (!chase) this.timeLeft -= dt;
      const sec = Math.ceil(this.timeLeft);
      if (!chase && sec <= 10 && sec !== this.lastTick && sec > 0) { this.lastTick = sec; g.audio.play('tick'); }
      g.ui.setTimer(this.timeLeft, this.timeLeft < 30, chase);
      g.ui.setGifts(this.delivered, this.targets.length);
      if (!chase) for (const t of this.targets) {
        if (t.done) continue;
        const d = Math.hypot(pos.x - t.x, pos.z - t.z);
        if (d < (g.player.inCar ? 3.9 : 2.6)) this.deliver(t);
      }
      if (!chase && this.timeLeft <= 0) { g.ui.setTimer(0, true); this.failDelivery(); }
    }
    // дід вітається
    if (!g.player.inCar) {
      const dg = Math.hypot(g.player.pos.x - this.grandpa.root.position.x, g.player.pos.z - this.grandpa.root.position.z);
      this.grandpaTalkT -= dt;
      if (dg < 3.5 && this.grandpaTalkT <= 0 && st !== 'intro') {
        this.grandpaTalkT = 14;
        const t = st === 'garage' ? 'Гараж на заході міста, бокс тринадцять! Біжи!' : st === 'tasks' || st === 'start' ? 'Ну як там машина? Заводиться?' : st === 'delivery' ? 'Чого стоїш? Діти чекають!' : 'Молодець, онучку! Справжній Санта!';
        const vd = g.audio.say(t, { pitch: DID.pitch }) || 0;
        g.ui.bubble({ char: this.grandpa, kid: false }, t, Math.max(3.5, vd));
      }
    }
  }

  updateGrandpa(dt) {
    const gp = this.grandpa;
    let speed = 0;
    if (this.gpWalkTo) {
      const p = gp.root.position;
      const dx = this.gpWalkTo.x - p.x, dz = this.gpWalkTo.z - p.z, d = Math.hypot(dx, dz);
      if (d > 0.2) { const s = Math.min(d, 1.3 * dt); p.x += (dx / d) * s; p.z += (dz / d) * s; gp.root.rotation.y = Math.atan2(dx, dz); speed = 1.3; p.y = this.g.world.groundHeight(p.x, p.z); }
      else {
        this.gpWalkTo = null;
        const f = this.gpF;
        if (Math.hypot(p.x - this.gpHome.x, p.z - this.gpHome.z) < 0.5) gp.root.rotation.y = Math.atan2(f[0], f[1]);
        else gp.root.rotation.y = Math.atan2(-f[0], -f[1]);
      }
    }
    const mode = speed > 0 ? (this.gpMode === 'carry' ? 'carry' : null) : (this.gpMode === 'carry' ? 'carry' : this.gpMode);
    gp.animate(dt, speed, mode);
  }
}
