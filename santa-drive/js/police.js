// Поліція: розшук, пряма видимість, останнє відоме місце (ОВМ), прочісування району, втеча.
// Патрулі бачать гравця лише без перешкод між ними (будинки, стіни провулків). Якщо ніхто не бачить
// його достатньо довго — погоню знімають. Свідки-пішоходи можуть подзвонити й підказати, де він.
import { clamp } from './util.js';

const SIGHT = 85, SIGHT_ALLEY = 38, HEAR = 12;
const DIRS = ['на північ', 'на північний схід', 'на схід', 'на південний схід', 'на південь', 'на південний захід', 'на захід', 'на північний захід'];

export class Police {
  constructor(traffic, world) {
    this.tr = traffic; this.world = world;
    this.lkp = null;          // останнє відоме місце {x, z}
    this.seen = false;        // хтось із патрулів бачить гравця зараз
    this.unseenT = 0;         // скільки ніхто не бачить
    this.seenT = 0;           // скільки бачать без перерви
    this.heat = 0;            // «пам'ять» міста про наїзд: свідки впізнають авто, поки heat > 0
    this.flashT = 0;          // яскраве миготіння радара (дзвінок свідка)
    this.time = 0;
    this.radio = null;        // (who, text, important) → черга радіо
    this.said = {};
    this.lastWitness = -99;
    this.wasSeen = false;
    this.lostSaid = true;
    this.searchSaid = true;
    this.alleyT = 0;
    this.inAlley = false;
    this.bustT = 0;
  }

  get mode() { return this.tr.wanted > 0 ? (this.seen ? 'chase' : 'search') : 'none'; }
  escapeTime() { return 9 + this.tr.wanted * 4; }
  unitName(c) { return `Патруль ${12 + ((c.id * 7) % 37)}`; }
  say(who, text, important = false, key = null, gap = 0) {
    if (key) { if (this.time - (this.said[key] ?? -99) < gap) return; this.said[key] = this.time; }
    this.radio && this.radio(who, text, important);
  }
  where(x, z) { return this.world.placeName(x, z); }
  dir(vx, vz) {
    if (Math.hypot(vx, vz) < 2.5) return '';
    const a = Math.atan2(vx, -vz); // 0 = північ (−z), π/2 = схід (+x) — як на мапі
    return ', рухається ' + DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
  }
  units() { return this.tr.cars.filter((c) => c.variant === 'police' && c.siren && c.chase); }

  // Розшук почався або зріс (викликає traffic.addWanted)
  alarm(reason, pos, prev) {
    const p = pos || this.lkp;
    if (p) this.lkp = { x: p.x, z: p.z };
    if (prev === 0) { this.contact = false; this.arrived = false; this.wantedT = 0; this.lostSaid = true; this.searchSaid = true; this.unseenT = 0; }
    this.heat = 1;
    this.unseenT = Math.min(this.unseenT, 2);
    this.flashT = Math.max(this.flashT, 2);
    const place = p ? this.where(p.x, p.z) : 'у місті';
    if (reason === 'hit') {
      if (prev === 0) {
        this.say('Диспетчер', `Усім патрулям! Наїзд на пішохода ${place}. Водій утік з місця події. Шукаємо сріблястий універсал з гірляндами і ялинкою на даху!`, true);
        this.say('Патруль 12', 'Прийняв, виїжджаю!');
      } else this.say('Диспетчер', `Ще один потерпілий ${place}! Водій небезпечний, будьте обережні!`, true, 'hit2', 6);
    } else if (reason === 'police') {
      this.say('Патруль 12', `Він протаранив патрульну машину ${place}! Запитую підкріплення!`, true, 'ram', 8);
    } else if (reason === 'chase') {
      this.say('Патруль 21', 'Він не зупиняється! Потрібне підкріплення, усі вільні екіпажі — до нас!', true, 'esc', 10);
    }
  }

  // Чи потрібен зараз дзвінок свідка
  wantsWitness() {
    if (this.tr.wanted > 0) return !this.seen;
    return this.heat > 0.35 && this.time - this.lastWitness > 25;
  }
  // Свідок подзвонив
  report(x, z, vx, vz) {
    const tr = this.tr;
    this.lastWitness = this.time;
    const dir = this.dir(vx, vz), place = this.where(x, z);
    if (tr.wanted === 0) {
      if (this.heat <= 0.35) return false;
      this.say('Диспетчер', `Свідок упізнав авто з ялинкою, що збило пішохода: воно ${place}${dir}. Відновлюємо пошук!`, true);
      tr.addWanted(1, 'witness', { x, z });
    } else {
      this.say('Диспетчер', `Дзвонить свідок: авто з ялинкою ${place}${dir}. Усі екіпажі — туди!`, true, 'wit', 5);
    }
    this.lkp = { x: x + vx * 1.5, z: z + vz * 1.5 };
    this.unseenT = Math.min(this.unseenT, this.escapeTime() * 0.4);
    this.flashT = 2.6;
    this.searchSaid = false;
    return true;
  }

  update(dt, ctx) {
    const tr = this.tr, W = this.world;
    this.time += dt;
    this.flashT = Math.max(0, this.flashT - dt);
    const px = ctx.px, pz = ctx.pz;
    const inAlley = W.inAlley(px, pz);
    if (tr.wanted <= 0) {
      this.heat = Math.max(0, this.heat - dt / 170);
      this.seen = false; this.bustT = 0;
      return 0;
    }
    if (!this.lkp) this.lkp = { x: px, z: pz };
    const units = this.units();
    // підкріплення з'являється біля ОВМ, але не на очах у гравця
    const want = Math.min(4, tr.wanted + 1);
    if (units.length < want && tr.rng.chance(dt * (units.length === 0 ? 1.2 : 0.45))) tr.spawnPolice(this.lkp.x, this.lkp.z, { x: px, z: pz });
    // хто бачить гравця
    let any = false;
    const range = inAlley ? SIGHT_ALLEY : SIGHT;
    for (const c of units) {
      c.losT = (c.losT || 0) - dt;
      const d = Math.hypot(c.x - px, c.z - pz);
      if (c.losT <= 0) {
        c.losT = 0.2 + (c.id % 5) * 0.02;
        c.sees = d < HEAR || (d < range && W.losClear(c.x, c.z, px, pz));
        const L = this.lkp, dL = Math.hypot(c.x - L.x, c.z - L.z);
        c.seesL = dL < 100 && W.losClear(c.x, c.z, L.x, L.z);
      }
      c.pd = d;
      if (c.sees) any = true;
    }
    this.seen = any;
    if (any) {
      this.lkp.x = px + (ctx.pvx || 0) * 0.6; this.lkp.z = pz + (ctx.pvz || 0) * 0.6;
      this.unseenT = 0; this.seenT += dt; this.contact = true;
      if (!this.wasSeen) {
        const u = units.find((c) => c.sees);
        this.say(this.unitName(u), `Бачу підозрюваного ${this.where(px, pz)}! Переслідую!`, false, 'spot', 14);
      }
      this.lostSaid = false; this.searchSaid = false;
      if (this.seenT > 38 && tr.wanted < 3) { this.seenT = 0; tr.addWanted(1, 'chase'); }
    } else {
      // годинник втечі йде, лише коли патрулі вже на місці (бачили тебе або прочісують район)
      const hunting = this.contact || units.some((c) => c.pmode === 'search' || c.pmode === 'investigate');
      this.wantedT = (this.wantedT || 0) + dt;
      if (hunting) this.unseenT += dt;
      this.seenT = 0;
      if (this.wantedT > 80 && !this.contact) this.unseenT = Math.max(this.unseenT, this.escapeTime() + 1);
      if (!this.lostSaid && this.unseenT > 2.5) {
        this.lostSaid = true;
        const u = units.slice().sort((a, b) => a.pd - b.pd)[0];
        this.say(u ? this.unitName(u) : 'Патруль 12', inAlley || W.inAlley(this.lkp.x, this.lkp.z) ? 'Він заскочив у провулки! Втратив його з поля зору!' : `Втратив візуальний контакт! Останнє місце — ${this.where(this.lkp.x, this.lkp.z)}.`);
      }
      if (!this.searchSaid && this.unseenT > 7) {
        this.searchSaid = true;
        this.say('Диспетчер', `Усім екіпажам: прочесати район ${this.where(this.lkp.x, this.lkp.z)}.`);
      }
      if (this.unseenT > this.escapeTime()) { this.escape(); return 0; }
    }
    this.wasSeen = any;
    // поведінка кожного патруля
    for (const c of units) this.drive(c, dt, px, pz);
    // затримання: патруль бачить, поруч, гравець стоїть
    let busting = false;
    for (const c of units) if (c.sees && c.pd < 9 && ctx.pspeed < 2.5) busting = true;
    if (busting) {
      this.bustT += dt;
      if (this.bustT > 2.2) {
        this.bustT = 0;
        const u = units.find((c) => c.sees);
        this.say(u ? this.unitName(u) : 'Патруль 12', `Підозрюваного затримано ${this.where(px, pz)}. Відбій.`, true);
        tr.onEvent && tr.onEvent('busted', {});
        tr.clearWanted();
        this.heat = 0.3;
      }
    } else this.bustT = Math.max(0, this.bustT - dt);
    return this.bustT;
  }

  // Режими патруля: chase — бачить і женеться; investigate — їде до ОВМ навпростець;
  // respond — їде до ОВМ дорогами; search — об'їжджає перехрестя навколо ОВМ
  drive(c, dt, px, pz) {
    const tr = this.tr, L = this.lkp;
    const dL = Math.hypot(c.x - L.x, c.z - L.z);
    let m = c.pmode || 'respond';
    if (c.state === 'loose' || c.state === 'park') return;
    if (c.sees) m = 'chase';
    else if (this.seen) m = dL < 90 && c.seesL ? 'investigate' : 'respond';
    else if (m === 'chase') { m = 'investigate'; c.invT = 7; }
    else if (m === 'respond' && dL < 60 && c.seesL && this.unseenT < 6) { m = 'investigate'; c.invT = 7; }
    else if (m === 'respond' && dL < 25) {
      m = 'search'; c.searchNode = null;
      if (!this.arrived && !this.contact) { this.arrived = true; this.say(this.unitName(c), `На місці, ${this.where(L.x, L.z)}. Підозрюваного не видно, прочісуємо квартали.`); this.searchSaid = true; }
    }
    else if (m === 'investigate') { c.invT = (c.invT ?? 7) - dt; if (dL < 10 || c.invT <= 0) { m = 'search'; c.searchNode = null; } }
    c.pmode = m;
    if (m === 'chase') { c.goal = null; if (c.state === 'drive') { c.state = 'chase'; c.route = null; } return; }
    if (m === 'investigate') { c.goal = { x: L.x, z: L.z }; if (c.state === 'drive') { c.state = 'chase'; c.route = null; } return; }
    // дорожні режими: спершу виїхати на смугу
    if (c.state === 'chase') {
      const lp = tr.nearestLane(c.x, c.z);
      if (lp && lp.d > 3.5) { c.goal = { x: lp.x, z: lp.z, lane: true }; return; }
      tr.snapToLane(c); c.state = 'drive'; c.goal = null; c.reroute = 0;
    }
    if (c.state !== 'drive' || !c.path) return;
    c.reroute = (c.reroute || 0) - dt;
    if (m === 'respond') {
      if (c.reroute <= 0) { c.reroute = 3; tr.routePolice(c, L.x, L.z); }
    } else {
      const n = c.searchNode;
      if (!n || Math.hypot(c.x - n.x, c.z - n.z) < 14 || c.reroute <= -25) {
        const nodes = tr.world.graph.nodes.filter((q) => q.inner && Math.hypot(q.x - L.x, q.z - L.z) < 170 && q !== n);
        c.searchNode = nodes.length ? nodes[(Math.random() * nodes.length) | 0] : tr.world.nearestNode(L.x, L.z);
        c.reroute = 0;
        tr.routePolice(c, c.searchNode.x, c.searchNode.z);
      }
    }
  }

  escape() {
    const tr = this.tr;
    this.say('Диспетчер', 'Відбій, підозрюваного втрачено. Усім екіпажам повернутися до патрулювання.', true);
    tr.clearWanted();
    tr.onEvent && tr.onEvent('wanted', { level: 0, reason: 'escaped' });
    this.seen = false; this.unseenT = 0; this.seenT = 0; this.wantedT = 0; this.contact = false;
    this.lastWitness = this.time;
    this.heat = Math.min(this.heat, 0.8);
  }

  // Для мінімапи
  radar() {
    return { mode: this.mode, flash: this.flashT > 0, lkp: this.mode === 'search' ? this.lkp : null, t: this.time, unseen: clamp(this.unseenT / this.escapeTime(), 0, 1) };
  }
}
