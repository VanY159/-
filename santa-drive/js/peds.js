// Пішоходи: гуляють тротуарами, переходять дороги по зебрах, розмовляють, вітаються, тікають від авто,
// падають від удару (тоді приїжджає швидка), діти радіють подарункам, ковзанярі на ковзанці
import * as THREE from 'three';
import { Character, randomSpec } from './characters.js';
import { STAR } from './world.js';
import { RNG, clamp, lerp, angleDiff } from './util.js';
import { obbVsCircle } from './collide.js';

const LINES = {
  hello: ['Привіт!', 'З наступаючим!', 'Добрий вечір!', 'Гарного свята!', 'Сніжно сьогодні, га?', 'Щасливого Нового року!', 'Вітаю!', 'О, привіт, сусіде!'],
  car: ['Ого, яка машина!', 'Оце так гірлянди!', 'Справжня машина Санти!', 'Яка краса!', 'Сфоткаю на пам\'ять!'],
  kid: ['Санта! Санта приїхав!', 'А мені подарунок буде?', 'Ура, Новий рік!', 'Дивись, ялинка на даху!', 'Я був чемним!'],
  push: ['Гей, обережно!', 'Ой! Дивись, куди йдеш!', 'Повільніше!', 'Ну ти даєш!'],
  dodge: ['Ой-йой!', 'Обережно!', 'Ти що, з глузду з\'їхав?!', 'Гальмуй!', 'Ой, мамо!', 'Божевільний!', 'Ледве не збив!', 'Тікайте!', 'Він їде на нас!'],
  hit: ['Ай!', 'Ой, лишенько!', 'Ох...', 'Рятуйте!', 'Ау-у!', 'Моя нога!', 'Ой, болить!', 'Допоможіть...'],
  thanks: ['Дякую, лікарю!', 'Я в порядку...', 'Треба бути обережнішим...'],
  talk: ['А ти вже купив ялинку?', 'Олів\'є вже нарізали!', 'Кажуть, вночі буде феєрверк!', 'Цього року стільки снігу!', 'Подарунки ще не загорнуті...', 'Я так чекаю на свято!', 'Мандарини вже купили?', 'Ще трохи — і бій курантів!', 'Слухай, а де ти святкуєш?', 'Мама знову спекла медівник!'],
  cheer: ['Ура-а-а!', 'Дякуємо, Санто!', 'Подарунок! Подарунок!', 'Ти найкращий!', 'З Новим роком!'],
  call: ['📞 Алло, поліція? Я бачу ту машину з ялинкою!', '📞 Поліціє, він тут, проїжджає повз мене!', '📞 Алло! Авто, що збило людину, — тут!', '📞 Запишіть: сріблястий універсал з гірляндами!', '📞 Алло, 102? Той водій тут, швидше!'],
  crash: ['Ого, ну і бабахнуло!', 'Хтось, викличте швидку!', 'Ти бачив це?!', 'Оце так аварія!'],
  chase: ['Он він! Тримайте його!', 'Поліція, він туди поїхав!', 'Женуть, женуть!'],
  fire: ['Дивись, салют!', 'Вау, який феєрверк!', 'Ще! Ще!'],
};
// Телефон у руці свідка
const PHONE = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.014), new THREE.MeshBasicMaterial({ color: 0x15161b }));
const PHONE_SCREEN = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 3.0) }));
PHONE_SCREEN.position.z = 0.0075; PHONE.add(PHONE_SCREEN);

const _v = new THREE.Vector3();
const STAR_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 0.6) });

export class Peds {
  constructor(scene, world, quality, audio) {
    this.scene = scene; this.world = world; this.audio = audio;
    this.max = quality.peds;
    this.rng = new RNG(4242);
    this.list = [];
    this.onEvent = null;
    this.loops = new Map();
    for (const l of world.pedLoops) this.loops.set(l.cx + ',' + l.cz, l);
    this.loopArr = world.pedLoops;
    // набір зовнішностей (кеш геометрії)
    this.specs = [];
    for (let i = 0; i < 14; i++) this.specs.push({ spec: randomSpec(this.rng, false), key: 'ped' + i });
    for (let i = 0; i < 6; i++) this.specs.push({ spec: randomSpec(this.rng, true), key: 'kid' + i });
    this.spawnT = 0;
    this.special = [];
    this.enabled = true;
    this.time = 0;
    this.skatersDone = false;
    this.squareDone = false;
  }

  makeChar(kid) {
    const pool = this.specs.filter((s) => s.spec.kid === kid);
    const s = this.rng.pick(pool);
    const ch = new Character(s.spec, s.key);
    this.scene.add(ch.root);
    return ch;
  }

  loopPos(p, out) {
    const L = p.loop, hs = L.hs, per = hs * 8;
    let u = ((p.u % per) + per) % per;
    const side = Math.floor(u / (2 * hs)), t = u - side * 2 * hs;
    let x, z, nx, nz, dx, dz;
    if (side === 0) { x = -hs + t; z = -hs; nx = 0; nz = -1; dx = 1; dz = 0; }
    else if (side === 1) { x = hs; z = -hs + t; nx = 1; nz = 0; dx = 0; dz = 1; }
    else if (side === 2) { x = hs - t; z = hs; nx = 0; nz = 1; dx = -1; dz = 0; }
    else { x = -hs; z = hs - t; nx = -1; nz = 0; dx = 0; dz = -1; }
    out.x = L.cx + x + nx * p.lat; out.z = L.cz + z + nz * p.lat;
    out.dx = dx * p.dir; out.dz = dz * p.dir; out.side = side; out.t = t;
    return out;
  }

  spawn(px, pz, near) {
    const cand = this.loopArr.filter((l) => { const d = Math.hypot(l.cx - px, l.cz - pz); return d < (near ? 120 : 190) && d > 0; });
    if (!cand.length) return;
    const L = this.rng.pick(cand);
    const kid = this.rng.chance(0.18);
    const p = {
      char: this.makeChar(kid), kid, loop: L, u: this.rng.range(0, L.hs * 8), dir: this.rng.chance(0.5) ? 1 : -1,
      lat: this.rng.range(-0.3, 0.8), speed: kid ? this.rng.range(1.3, 2.0) : this.rng.range(1.0, 1.6), state: 'walk', t: 0, x: 0, z: 0, y: 0, yaw: 0,
      vx: 0, vy: 0, vz: 0, pitch: this.rng.range(0.85, 1.25) * (kid ? 1.5 : 1), sayT: this.rng.range(2, 8), idleT: this.rng.range(8, 30), cooldown: 0,
    };
    const o = this.loopPos(p, {});
    // не спавнити просто перед гравцем
    if (!near && Math.hypot(o.x - px, o.z - pz) < 70) { this.scene.remove(p.char.root); return; }
    p.x = o.x; p.z = o.z; p.yaw = Math.atan2(o.dx, o.dz);
    this.list.push(p);
    return p;
  }

  remove(p) {
    const i = this.list.indexOf(p);
    if (i >= 0) this.list.splice(i, 1);
    this.scene.remove(p.char.root);
    if (p.stars) this.scene.remove(p.stars);
  }

  // Сильний удар авто поруч — перехожі коментують
  crashNear(x, z, power) {
    if (this.crashCd > 0) return;
    let best = null, bd = 30;
    for (const p of this.list) { if (p.state === 'fly' || p.state === 'down') continue; const d = Math.hypot(p.x - x, p.z - z); if (d < bd && d > 3) { bd = d; best = p; } }
    if (!best) return;
    this.crashCd = 6;
    if (power > 12 && this.rng.chance(0.6)) this.audio.play('gasp', { pos: _v.set(best.x, 1.6, best.z), male: !best.kid && best.pitch < 1.03 });
    setTimeout(() => this.say(best, 'crash'), 500);
  }
  // Феєрверк — хтось радіє
  fireworks(x, z) {
    if (this.fireCd > 0) return;
    for (const p of this.list) if (Math.hypot(p.x - x, p.z - z) < 60 && p.state !== 'fly' && p.state !== 'down' && p.sayT <= 0) {
      this.fireCd = 9; this.say(p, p.kid ? 'cheer' : 'fire'); if (p.kid) this.audio.play('yay', { pos: _v.set(p.x, 1, p.z) }); return;
    }
  }
  say(p, kind, important = false) {
    const arr = LINES[kind];
    if (!arr) return;
    const text = this.rng.pick(arr);
    p.sayT = this.rng.range(6, 14);
    this.audio.say(text, { pitch: p.pitch, pos: _v.set(p.x, 1.6, p.z), kid: p.kid, male: !p.kid && p.pitch < 1.03, important });
    this.onEvent && this.onEvent('say', { ped: p, text });
  }

  // Діти, що вибігли по подарунок
  spawnCheer(x, z, yaw, n = 2) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const p = {
        char: this.makeChar(i < n - 1 || this.rng.chance(0.5)), kid: true, loop: null, u: 0, dir: 1, lat: 0, speed: 0, state: 'cheer', t: 0,
        x: x + Math.cos(yaw) * (i - (n - 1) / 2) * 1.1, z: z - Math.sin(yaw) * (i - (n - 1) / 2) * 1.1, y: 0, yaw, vx: 0, vy: 0, vz: 0,
        pitch: 1.5 + this.rng.range(0, 0.3), sayT: 0.3 + i * 0.7, idleT: 1e9, life: 14, cooldown: 0,
      };
      p.kid = p.char.spec.kid;
      this.list.push(p);
      out.push(p);
    }
    return out;
  }

  // Додаткові сцени: ковзанярі й люди біля ялинки
  extras() {
    const pl = this.world.places;
    if (!this.skatersDone && pl.rink) {
      this.skatersDone = true;
      for (let i = 0; i < 6; i++) {
        const p = { char: this.makeChar(i % 3 === 0), kid: i % 3 === 0, loop: null, state: 'skate', t: 0, a: (i / 6) * Math.PI * 2, rink: pl.rink, x: pl.rink.x, z: pl.rink.z, y: 0, yaw: 0, vx: 0, vy: 0, vz: 0, pitch: 1, sayT: 1e9, idleT: 1e9, cooldown: 0, sp: this.rng.range(0.25, 0.4) * (i % 2 ? 1 : -1), persistent: true };
        this.list.push(p);
      }
    }
    if (!this.squareDone && pl.square) {
      this.squareDone = true;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const r = 17 + (i % 2) * 1.6;
        const x = pl.square.x + Math.cos(a) * r, z = pl.square.z + Math.sin(a) * r;
        const p = { char: this.makeChar(i === 2 || i === 5), kid: i === 2 || i === 5, loop: null, state: i % 2 ? 'talk' : 'idle', t: this.rng.range(0, 5), x, z, y: 0, yaw: Math.atan2(pl.square.x - x, pl.square.z - z) + (i % 2 ? 2.6 : 0), vx: 0, vy: 0, vz: 0, pitch: this.rng.range(0.9, 1.3), sayT: this.rng.range(3, 10), idleT: 1e9, cooldown: 0, persistent: true, anchor: { x, z } };
        this.list.push(p);
      }
    }
  }

  // ctx: {px,pz, inCar, veh, vehObb, vehSpeed, traffic, playerPos (на ногах), heroLit, mission}
  update(dt, ctx) {
    this.time += dt;
    const px = ctx.px, pz = ctx.pz;
    this.reportCd = (this.reportCd || 0) - dt;
    this.chaseCd = (this.chaseCd || 0) - dt; this.crashCd = (this.crashCd || 0) - dt; this.fireCd = (this.fireCd || 0) - dt;
    const police = ctx.traffic && ctx.traffic.police;
    const wantWit = police && ctx.inCar && this.reportCd <= 0 && police.wantsWitness();
    this.extras();
    this.spawnT -= dt;
    let walkers = 0;
    for (const p of this.list) if (p.loop) walkers++;
    if (this.enabled && this.spawnT <= 0 && walkers < this.max) { this.spawnT = 0.25; this.spawn(px, pz, walkers < this.max * 0.5 && this.time < 3); }
    const W = this.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      const dx = p.x - px, dz = p.z - pz, dist = Math.hypot(dx, dz);
      if (p.loop && dist > 210 && p.state !== 'down' && p.state !== 'fly') { this.remove(p); continue; }
      if (p.life !== undefined) { p.life -= dt; if (p.life <= 0) { this.remove(p); continue; } }
      p.t += dt;
      p.sayT -= dt;
      p.cooldown -= dt;
      let speed = 0, mode = null;
      switch (p.state) {
        case 'walk': {
          p.u += p.speed * p.dir * dt;
          const o = this.loopPos(p, {});
          // перетин кута → можливо перейти дорогу
          const side = o.side;
          if (p.lastSide !== undefined && side !== p.lastSide && this.rng.chance(0.3)) this.startCross(p, o);
          p.lastSide = side;
          if (p.state === 'walk') {
            p.x = o.x; p.z = o.z;
            p.yaw = lerpAngle(p.yaw, Math.atan2(o.dx, o.dz), dt * 8);
            speed = p.speed;
          }
          p.idleT -= dt;
          if (p.idleT <= 0 && dist < 80) { p.state = this.rng.chance(0.5) ? 'idle' : 'phone'; p.stateT = this.rng.range(3, 7); p.idleT = this.rng.range(15, 40); }
          break;
        }
        case 'cross': {
          const c = p.cross;
          c.k += (p.speed * 1.15 * dt) / c.len;
          p.x = lerp(c.x0, c.x1, c.k); p.z = lerp(c.z0, c.z1, c.k);
          p.yaw = lerpAngle(p.yaw, Math.atan2(c.x1 - c.x0, c.z1 - c.z0), dt * 8);
          speed = p.speed * 1.15;
          if (c.k >= 1) { p.loop = c.loop; p.u = c.u; p.state = 'walk'; p.lastSide = undefined; }
          break;
        }
        case 'idle': case 'phone': {
          p.stateT -= dt; mode = p.state === 'phone' ? 'talk' : 'idle';
          if (p.stateT <= 0) p.state = 'walk';
          break;
        }
        case 'report': {
          // свідок дзвонить у поліцію: дивиться на авто, телефон біля вуха
          p.stateT -= dt; mode = 'phone';
          p.yaw = lerpAngle(p.yaw, Math.atan2(px - p.x, pz - p.z), dt * 5);
          if (!p.reported && p.stateT < 1.9) {
            p.reported = true;
            if (police && ctx.veh) police.report(px, pz, ctx.veh.vel.x, ctx.veh.vel.z);
          }
          if (p.stateT <= 0) { p.char.hold(null); p.state = p.loop ? 'return' : 'idle'; p.stateT = 2; }
          break;
        }
        case 'greet': {
          p.stateT -= dt; mode = 'wave';
          const ta = Math.atan2(px - p.x, pz - p.z);
          p.yaw = lerpAngle(p.yaw, ta, dt * 6);
          if (p.stateT <= 0) p.state = p.loop ? 'walk' : (p.anchor ? 'idle' : 'walk');
          break;
        }
        case 'talk': mode = 'talk'; if (p.sayT <= 0 && dist < 25) this.say(p, 'talk'); break;
        case 'dodge': {
          p.stateT -= dt; mode = 'run'; speed = 5;
          p.x += p.vx * dt; p.z += p.vz * dt;
          p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2;
          p.yaw = lerpAngle(p.yaw, Math.atan2(p.vx, p.vz), dt * 10);
          if (p.stateT <= 0) { p.state = p.loop ? 'return' : 'idle'; }
          break;
        }
        case 'return': {
          const o = this.loopPos(p, {});
          const ddx = o.x - p.x, ddz = o.z - p.z, d = Math.hypot(ddx, ddz);
          if (d < 0.3) { p.state = 'walk'; break; }
          p.x += (ddx / d) * Math.min(d, 1.6 * dt); p.z += (ddz / d) * Math.min(d, 1.6 * dt);
          p.yaw = lerpAngle(p.yaw, Math.atan2(ddx, ddz), dt * 8);
          speed = 1.6;
          break;
        }
        case 'fly': {
          p.vy -= 18 * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          p.char.pivot.rotation.x += p.spinX * dt; p.char.pivot.rotation.z += p.spinZ * dt;
          mode = 'fall';
          const g = W.groundHeight(p.x, p.z);
          if (p.y <= g && p.vy < 0) {
            p.y = g;
            if (Math.abs(p.vy) > 4) { p.vy = -p.vy * 0.3; p.vx *= 0.5; p.vz *= 0.5; this.audio.play('thump', { pos: _v.set(p.x, p.y, p.z), k: 0.6 }); }
            else { p.state = 'down'; p.stateT = 60; p.char.pivot.rotation.z = 0; this.addStars(p); }
          }
          break;
        }
        case 'down': {
          mode = 'dizzy';
          p.stateT -= dt;
          if (p.stars) { p.stars.position.set(p.x, p.y + 0.45, p.z); p.stars.rotation.y += dt * 3; }
          if (p.stateT <= 0) this.revive(p);
          break;
        }
        case 'getup': {
          p.stateT -= dt; mode = 'idle';
          if (p.stateT <= 0) { if (p.loop) p.state = 'return'; else p.state = 'idle'; p.speed = Math.max(p.speed * 0.7, 0.9); }
          break;
        }
        case 'cheer': {
          mode = p.t < 9 ? (Math.floor(p.t * 0.7) % 2 ? 'wave' : 'cheer') : 'walk';
          if (p.t >= 9) { speed = 1.5; p.x -= Math.sin(p.yaw) * 1.5 * dt; p.z -= Math.cos(p.yaw) * 1.5 * dt; }
          if (p.sayT <= 0 && p.t < 9) { this.say(p, 'cheer'); p.sayT = 3 + this.rng.range(0, 3); if (this.rng.chance(0.5)) this.audio.play('yay', { pos: _v.set(p.x, 1, p.z) }); }
          break;
        }
        case 'skate': {
          p.a += p.sp * dt;
          const r = p.rink;
          const nx = r.x + Math.cos(p.a) * r.rx * 0.75, nz = r.z + Math.sin(p.a) * r.rz * 0.7;
          p.yaw = Math.atan2(nx - p.x, nz - p.z) || p.yaw;
          p.x = nx; p.z = nz;
          mode = 'skate'; speed = 3;
          break;
        }
      }
      // реакції на гравця
      if (p.state === 'walk' || p.state === 'idle' || p.state === 'phone' || p.state === 'talk') {
        if (!ctx.inCar && dist < 3.2 && p.cooldown <= 0) {
          p.cooldown = 20;
          if (p.loop || p.anchor) { p.state = 'greet'; p.stateT = 2.2; }
          this.say(p, p.kid && ctx.mission ? 'kid' : 'hello');
        } else if (ctx.inCar && ctx.heroLit && dist < 12 && ctx.vehSpeed < 6 && p.cooldown <= 0 && p.sayT <= 0) {
          p.cooldown = 25;
          p.state = 'greet'; p.stateT = 2.5;
          this.say(p, p.kid ? 'kid' : 'car');
        }
      }
      // свідок упізнав авто з ялинкою й дзвонить у поліцію
      if (wantWit && !p.kid && this.reportCd <= 0 && dist > 4 && dist < 32 && (p.state === 'walk' || p.state === 'idle' || p.state === 'phone' || p.state === 'talk' || p.state === 'greet')
        && this.rng.chance(dt * (ctx.traffic.wanted > 0 ? 0.5 : 0.2)) && W.losClear(p.x, p.z, px, pz)) {
        this.reportCd = ctx.traffic.wanted > 0 ? 9 : 14;
        p.state = 'report'; p.stateT = 3.6; p.reported = false;
        p.char.hold(PHONE.clone());
        this.say(p, 'call', true);
      }
      // глядачі погоні
      if (ctx.traffic && ctx.traffic.wanted > 0 && ctx.inCar && !p.kid && dist > 6 && dist < 26 && p.sayT <= 0 && this.chaseCd <= 0 && this.rng.chance(dt * 0.6)) {
        this.chaseCd = 7; this.say(p, 'chase');
      }
      // ухилитися від авто, що мчить
      if (ctx.inCar && ctx.vehSpeed > 7 && dist < 14 && p.state !== 'fly' && p.state !== 'down' && p.state !== 'dodge' && p.state !== 'skate') {
        const vx = ctx.veh.vel.x, vz = ctx.veh.vel.z, vs = Math.hypot(vx, vz);
        const rx = p.x - ctx.veh.pos.x, rz = p.z - ctx.veh.pos.z;
        const ahead = (rx * vx + rz * vz) / vs;
        const lat = (rx * vz - rz * vx) / vs;
        if (ahead > 0 && ahead < vs * 1.3 && Math.abs(lat) < 2.5 && this.rng.chance(dt * 6)) {
          const s = lat >= 0 ? 1 : -1;
          p.vx = (vz / vs) * s * 6; p.vz = (-vx / vs) * s * 6;
          if (p.state === 'report') p.char.hold(null);
          p.state = 'dodge'; p.stateT = 0.9;
          if (ctx.vehSpeed > 14 && this.rng.chance(0.45)) this.audio.play('scream', { pos: _v.set(p.x, 1.6, p.z), male: !p.kid && p.pitch < 1.03, kid: p.kid });
          else if (this.rng.chance(0.55)) this.say(p, 'dodge');
        }
      }
      // удар авто гравця
      if (ctx.inCar && ctx.vehObb && p.state !== 'fly' && dist < 4) {
        const r = obbVsCircle(ctx.vehObb, p.x, p.z, 0.38);
        if (r) {
          const sp = ctx.vehSpeed;
          if (sp > 4.5 && p.state !== 'down') this.knock(p, ctx.veh.vel, sp, true);
          else { p.x -= r.nx * r.depth; p.z -= r.nz * r.depth; if (p.cooldown <= 0 && p.state !== 'down') { p.cooldown = 4; this.say(p, 'push'); } }
        }
      }
      // удар «вільних» NPC-авто
      if (ctx.traffic && p.state !== 'fly' && p.state !== 'down') {
        for (const c of ctx.traffic.cars) {
          if ((c.state !== 'loose' && c.state !== 'chase') || c.speed < 5) continue;
          if (Math.abs(c.x - p.x) > 4 || Math.abs(c.z - p.z) > 4) continue;
          const o = { x: c.x, z: c.z, fx: Math.sin(c.yaw), fz: Math.cos(c.yaw), sx: Math.cos(c.yaw), sz: -Math.sin(c.yaw), hw: c.hw, hl: c.hl };
          if (obbVsCircle(o, p.x, p.z, 0.38)) { this.knock(p, { x: c.vx, y: 0, z: c.vz }, c.speed, false); break; }
        }
      }
      // гравець пішки штовхає
      if (!ctx.inCar && dist < 0.75 && dist > 1e-3 && p.state !== 'fly') {
        const m = 0.75 - dist;
        p.x += (dx / dist) * m * 0.5; p.z += (dz / dist) * m * 0.5;
      }
      // розміщення
      if (p.state !== 'fly') p.y = W.groundHeight(p.x, p.z);
      const ch = p.char;
      ch.root.position.set(p.x, p.y, p.z);
      ch.root.rotation.y = p.yaw;
      if (dist < 140) ch.animate(dt, speed, mode);
      ch.root.visible = dist < 170;
    }
  }

  startCross(p, o) {
    const L = p.loop, hs = L.hs;
    // знайти кут, який щойно пройшли
    const lx = o.x - L.cx, lz = o.z - L.cz;
    const sx = Math.sign(lx) || 1, sz = Math.sign(lz) || 1;
    const opts = [];
    const nx = this.loops.get((L.cx + sx * 120) + ',' + L.cz);
    if (nx) opts.push({ loop: nx, cx: -sx, cz: sz, x1: nx.cx - sx * hs, z1: L.cz + sz * hs });
    const nz = this.loops.get(L.cx + ',' + (L.cz + sz * 120));
    if (nz) opts.push({ loop: nz, cx: sx, cz: -sz, x1: L.cx + sx * hs, z1: nz.cz - sz * hs });
    if (!opts.length) return;
    const c = this.rng.pick(opts);
    const ci = c.cx < 0 ? (c.cz < 0 ? 0 : 3) : (c.cz < 0 ? 1 : 2);
    p.state = 'cross';
    const x0 = L.cx + sx * hs, z0 = L.cz + sz * hs;
    p.cross = { x0: p.x, z0: p.z, x1: c.x1 + (c.x1 - x0) * 0.0, z1: c.z1, len: Math.hypot(c.x1 - p.x, c.z1 - p.z) || 1, k: 0, loop: c.loop, u: ci * 2 * hs + 0.5 * p.dir };
    p.lat = Math.min(p.lat, 0.5);
  }

  knock(p, vel, sp, byPlayer) {
    if (p.state === 'report') p.char.hold(null);
    p.state = 'fly';
    p.vx = vel.x * 1.05 + this.rng.range(-1.5, 1.5); p.vz = vel.z * 1.05 + this.rng.range(-1.5, 1.5);
    p.vy = 3 + Math.min(8, sp * 0.35);
    p.spinX = this.rng.range(-9, 9); p.spinZ = this.rng.range(-6, 6);
    p.y += 0.3;
    p.loopKeep = p.loop;
    this.audio.play('hit', { pos: _v.set(p.x, 1, p.z) });
    if (sp > 9 && this.rng.chance(0.6)) this.audio.play('scream', { pos: _v.set(p.x, 1.6, p.z), male: !p.kid && p.pitch < 1.03, kid: p.kid, loud: true });
    else this.say(p, 'hit', true);
    this.onEvent && this.onEvent('hit', { ped: p, speed: sp, byPlayer });
  }

  addStars(p) {
    const g = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(STAR, STAR_MAT);
      const a = (i / 4) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.35, 0.1, Math.sin(a) * 0.35);
      m.scale.setScalar(0.12);
      g.add(m);
    }
    g.position.set(p.x, p.y + 0.45, p.z);
    this.scene.add(g);
    p.stars = g;
    this.audio.play('stars', { pos: _v.set(p.x, 1, p.z) });
  }

  revive(p) {
    if (p.state !== 'down') return;
    if (p.stars) { this.scene.remove(p.stars); p.stars = null; }
    p.state = 'getup'; p.stateT = 1.5;
    p.char.pivot.rotation.set(0, 0, 0);
    this.say(p, 'thanks');
  }

  nearest(x, z, maxD = 3) {
    let best = null, bd = maxD;
    for (const p of this.list) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd && p.state !== 'fly' && p.state !== 'down') { bd = d; best = p; } }
    return best;
  }
}

function lerpAngle(a, b, k) { return a + angleDiff(a, b) * Math.min(1, k); }
