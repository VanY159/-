// Трафік: машини їздять по графу доріг смугами, паркуються, відлітають від ударів; поліція й швидка
import * as THREE from 'three';
import { buildCarParts, wheelGeos, CAR_TYPES, VARIANTS } from './carModel.js';
import { TEX, toon } from './materials.js';
import { K } from './world.js';
import { RNG, clamp, lerp, angleDiff } from './util.js';
import { obbSet, makeOBB, npcStatic, obbVsObb, resolveNpcNpc } from './collide.js';
import { Police } from './police.js';

const PAINTS = [0xf2f2f2, 0xb8bec9, 0x1c1d22, 0xc81d25, 0x1d4ed8, 0x1e5b3a, 0xf2c200, 0xe86a17, 0x6b1f2a, 0x3a6ea5, 0x7f8c8d, 0x2b2d42, 0xd9d4c7];
const LIVERY_PAINT = { police: 0xf2f4f8, ambulance: 0xfff1c2, taxi: 0xffc21a, wreck: 0x7a5236 };
const TRIM = 9;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _wm = new THREE.Matrix4(), _wq = new THREE.Quaternion(), _we = new THREE.Euler(0, 0, 0, 'YXZ'), _wp = new THREE.Vector3(), _ws = new THREE.Vector3();
const _c = new THREE.Color();

class CarRenderer {
  constructor(scene, maxPer) {
    this.scene = scene;
    this.v = {};
    const mats = {
      paint: toon(0xffffff),
      glass: toon(0x26364a, { emissive: new THREE.Color(0x070b16) }),
      trim: toon(0xffffff, { vertexColors: true }),
      lights: new THREE.MeshBasicMaterial({ vertexColors: true }),
      decal: new THREE.MeshBasicMaterial({ map: TEX.signs, color: new THREE.Color(1.3, 1.3, 1.3) }),
      beaconL: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      beaconR: new THREE.MeshBasicMaterial({ color: 0xffffff }),
    };
    this.mats = mats;
    let totalMax = 0;
    for (const name in VARIANTS) {
      const b = buildCarParts(name);
      const max = maxPer[name] || 0;
      if (!max) continue;
      totalMax += max;
      const meshes = {};
      for (const k in b.parts) {
        const im = new THREE.InstancedMesh(b.parts[k], mats[k], max);
        im.count = 0;
        im.frustumCulled = false;
        if (k === 'paint' || k === 'beaconL' || k === 'beaconR') { im.setColorAt(0, _c.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(im);
        meshes[k] = im;
      }
      this.v[name] = { meshes, wheels: b.wheels, t: b.t, n: 0 };
    }
    const wg = wheelGeos();
    const wmat = toon(0xffffff, { vertexColors: true });
    this.tire = new THREE.InstancedMesh(wg.tire, wmat, totalMax * 4);
    this.rim = new THREE.InstancedMesh(wg.rim, wmat, totalMax * 4);
    for (const im of [this.tire, this.rim]) { im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); }
    this.wn = 0;
  }
  begin() { for (const k in this.v) this.v[k].n = 0; this.wn = 0; }
  add(car, time) {
    const V = this.v[car.variant];
    if (!V) return;
    const i = V.n++;
    _e.set(car.pitch, car.yaw, car.roll);
    _q.setFromEuler(_e);
    _p.set(car.x, car.y, car.z);
    _m.compose(_p, _q, _s);
    for (const k in V.meshes) {
      const im = V.meshes[k];
      im.setMatrixAt(i, _m);
      if (k === 'paint') im.setColorAt(i, _c.setHex(car.color));
      else if (k === 'beaconL' || k === 'beaconR') {
        if (car.siren) {
          const ph = Math.floor(time * 7 + car.id) % 2 === (k === 'beaconL' ? 0 : 1);
          if (car.variant === 'police') im.setColorAt(i, ph ? _c.setRGB(4, 0.2, 0.2) : _c.setRGB(0.2, 0.5, 5));
          else im.setColorAt(i, ph ? _c.setRGB(0.3, 0.6, 5) : _c.setRGB(0.15, 0.2, 0.6));
        } else im.setColorAt(i, k === 'beaconL' ? _c.setRGB(0.5, 0.1, 0.1) : _c.setRGB(0.1, 0.15, 0.5));
      }
    }
    const t = V.t;
    for (let w = 0; w < 4; w++) {
      const wh = V.wheels[w];
      const j = this.wn++;
      _we.set(0, (wh.front ? car.steer : 0) + (wh.left ? 0 : Math.PI), 0);
      _wq.setFromEuler(_we);
      const sp = new THREE.Quaternion().setFromAxisAngle(_wp.set(1, 0, 0), wh.left ? car.spin : -car.spin);
      _wq.multiply(sp);
      _wp.set(wh.x, t.R, wh.z);
      _ws.setScalar(t.R);
      _wm.compose(_wp, _wq, _ws);
      _wm.premultiply(_m);
      this.tire.setMatrixAt(j, _wm);
      this.rim.setMatrixAt(j, _wm);
    }
  }
  end() {
    for (const k in this.v) {
      const V = this.v[k];
      for (const mk in V.meshes) {
        const im = V.meshes[mk];
        im.count = V.n;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    }
    this.tire.count = this.rim.count = this.wn;
    this.tire.instanceMatrix.needsUpdate = true;
    this.rim.instanceMatrix.needsUpdate = true;
  }
}

// ---------- шляхи по смугах ----------
function polyLen(pts) { const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return cum; }
function samplePath(P, s, out) {
  const cum = P.cum, pts = P.pts;
  s = clamp(s, 0, P.len);
  let i = P.hint || 1;
  if (i >= pts.length || cum[i - 1] > s) i = 1;
  while (i < pts.length - 1 && cum[i] < s) i++;
  P.hint = i;
  const a = pts[i - 1], b = pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const k = (s - cum[i - 1]) / seg;
  out.x = a[0] + (b[0] - a[0]) * k; out.z = a[1] + (b[1] - a[1]) * k;
  out.dx = (b[0] - a[0]) / seg; out.dz = (b[1] - a[1]) / seg;
  return out;
}
function makePath(pts, extra = {}) { const cum = polyLen(pts); return { pts, cum, len: cum[cum.length - 1], hint: 1, ...extra }; }

function laneOf(edge, dir, lane = K.LANE) {
  const src = dir > 0 ? edge.pts : edge.pts.slice().reverse();
  const out = [];
  for (let i = 0; i < src.length; i++) {
    const p = src[i];
    const a = src[Math.max(0, i - 1)], b = src[Math.min(src.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    out.push([p[0] - dz * lane, p[1] + dx * lane]);
  }
  // обрізати біля перехресть
  const cum = polyLen(out), L = cum[cum.length - 1];
  const t0 = Math.min(TRIM, L * 0.3), t1 = L - Math.min(TRIM, L * 0.3);
  const res = [];
  const at = (s) => { let i = 1; while (i < out.length - 1 && cum[i] < s) i++; const k = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [out[i - 1][0] + (out[i][0] - out[i - 1][0]) * k, out[i - 1][1] + (out[i][1] - out[i - 1][1]) * k]; };
  res.push(at(t0));
  for (let i = 1; i < out.length - 1; i++) if (cum[i] > t0 && cum[i] < t1) res.push(out[i]);
  res.push(at(t1));
  return makePath(res, { edge, dir, kind: 'lane' });
}
function turnPath(A, B) {
  const p0 = A.pts[A.pts.length - 1], p2 = B.pts[0];
  const a1 = A.pts[A.pts.length - 2], b1 = B.pts[1];
  let d1x = p0[0] - a1[0], d1z = p0[1] - a1[1]; let l = Math.hypot(d1x, d1z) || 1; d1x /= l; d1z /= l;
  let d2x = b1[0] - p2[0], d2z = b1[1] - p2[1]; l = Math.hypot(d2x, d2z) || 1; d2x /= l; d2z /= l;
  const det = d1x * d2z - d1z * d2x;
  let c;
  const ex = p2[0] - p0[0], ez = p2[1] - p0[1];
  if (Math.abs(det) < 0.15) c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
  else {
    const a = (ex * d2z - ez * d2x) / det;
    if (a < 0 || a > 40) c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
    else c = [p0[0] + d1x * a, p0[1] + d1z * a];
  }
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * c[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p2[1]]); }
  const turn = Math.abs(det) > 0.5;
  return makePath(pts, { kind: 'turn', turn });
}

let CAR_ID = 1;

export class Traffic {
  constructor(scene, world, quality, audio) {
    this.scene = scene; this.world = world; this.q = quality; this.audio = audio;
    this.rng = new RNG(99);
    this.cars = [];
    this.maxDrive = quality.traffic;
    const per = { sedan: 40, hatch: 40, suv: 30, van: 20, taxi: 12, police: 10, ambulance: 6, wreck: 3 };
    this.per = per;
    this.render = new CarRenderer(scene, per);
    this.spawnT = 0;
    this.parkT = 0;
    this.wanted = 0;
    this.police = new Police(this, world);
    this.onEvent = null;
    this.time = 0;
    this.tmp = {};
    this.enabled = true;
    this.policeOn = true;
    this.obbA = makeOBB(); this.obbB = makeOBB();
  }

  count(variant) { let n = 0; for (const c of this.cars) if (c.variant === variant) n++; return n; }
  // місткість рендера на кожну модель: понад неї авто було б невидимим, але фізичним — такі не створюємо
  full(variant) { return this.count(variant) >= (this.per[variant] || 0); }

  makeCar(variant, x, z, yaw, state) {
    const V = VARIANTS[variant];
    const t = CAR_TYPES[V.base];
    const car = {
      id: CAR_ID++, variant, t, x, z, yaw, y: this.world.groundHeight(x, z), pitch: 0, roll: 0, vx: 0, vz: 0, wy: 0, speed: 0, target: 0,
      mass: t.mass, I: t.mass * (t.L * t.L + t.W * t.W) / 12, hw: t.W / 2, hl: t.L / 2, state, steer: 0, spin: 0,
      color: LIVERY_PAINT[V.livery] || this.rng.pick(PAINTS), path: null, ps: 0, siren: null, route: null, honkT: 0, stuckT: 0, settleT: 0,
      laneX: 0, accel: 0, lastYaw: yaw, ghostT: 0,
    };
    if (variant === 'wreck') car.color = LIVERY_PAINT.wreck;
    this.cars.push(car);
    return car;
  }

  randomVariant() {
    const r = this.rng.next();
    return r < 0.34 ? 'sedan' : r < 0.6 ? 'hatch' : r < 0.8 ? 'suv' : r < 0.9 ? 'van' : 'taxi';
  }

  // Поставити авто на смугу ребра
  placeOnEdge(car, edge, dir, s) {
    car.path = laneOf(edge, dir);
    car.ps = clamp(s, 0, car.path.len);
    const o = samplePath(car.path, car.ps, this.tmp);
    car.x = o.x; car.z = o.z; car.yaw = Math.atan2(o.dx, o.dz);
    car.state = 'drive';
  }

  // Найближча точка смуги до (x,z)
  snapToLane(car) {
    const g = this.world.graph;
    let best = null, bd = 1e9;
    for (const e of g.edges) {
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
        const k = clamp(((car.x - a[0]) * dx + (car.z - a[1]) * dz) / L2, 0, 1);
        const px = a[0] + dx * k, pz = a[1] + dz * k;
        const d = Math.hypot(car.x - px, car.z - pz);
        if (d < bd) { bd = d; best = { e, s: e.cum[i - 1] + Math.sqrt(L2) * k, dx, dz }; }
      }
    }
    if (!best) return false;
    const fwd = Math.sin(car.yaw) * best.dx + Math.cos(car.yaw) * best.dz;
    const dir = fwd >= 0 ? 1 : -1;
    const s = dir > 0 ? best.s : best.e.len - best.s;
    this.placeOnEdge(car, best.e, dir, s - TRIM);
    return bd;
  }

  // Точка на смузі, найближча до (x,z), без переміщення машини
  nearestLane(x, z) {
    const g = this.world.graph;
    let best = null, bd = 1e9;
    for (const e of g.edges) {
      for (let i = 1; i < e.pts.length; i++) {
        const a = e.pts[i - 1], b = e.pts[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
        const k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
        const d = Math.hypot(x - (a[0] + dx * k), z - (a[1] + dz * k));
        if (d < bd) { bd = d; best = { e, s: e.cum[i - 1] + Math.sqrt(L2) * k }; }
      }
    }
    if (!best) return null;
    const P = laneOf(best.e, 1);
    const o = samplePath(P, clamp(best.s, 0, P.len), {});
    return { x: o.x, z: o.z, d: Math.hypot(o.x - x, o.z - z) };
  }

  nextPath(car) {
    const P = car.path;
    if (P.kind === 'lane') {
      const e = P.edge;
      const node = this.world.graph.nodes[P.dir > 0 ? e.b : e.a];
      let choices = node.edges.filter((x) => x !== e);
      if (!choices.length) choices = [e];
      let ne = null;
      if (car.route && car.route.length) {
        const target = car.route[0];
        ne = node.edges.find((x) => (x.a === node.id && x.b === target) || (x.b === node.id && x.a === target)) || null;
        if (ne) car.route.shift();
      }
      if (!ne) {
        if (car.route && car.route.length === 0 && car.onRouteEnd) { const f = car.onRouteEnd; car.onRouteEnd = null; f(car, node); if (car.state !== 'drive') return; }
        ne = this.rng.pick(choices);
      }
      const ndir = ne.a === node.id ? 1 : -1;
      const B = laneOf(ne, ndir);
      const T = turnPath(P, B);
      T.after = B;
      car.path = T; car.ps = 0;
    } else {
      car.path = P.after; car.ps = 0;
    }
  }

  // Маршрут BFS від вузла до вузла
  route(fromId, toId) {
    const g = this.world.graph;
    const prev = new Map([[fromId, -1]]);
    const q = [fromId];
    while (q.length) {
      const n = q.shift();
      if (n === toId) break;
      for (const e of g.nodes[n].edges) {
        const m = e.a === n ? e.b : e.a;
        if (!prev.has(m)) { prev.set(m, n); q.push(m); }
      }
    }
    if (!prev.has(toId)) return [];
    const path = [];
    for (let n = toId; n !== fromId && n !== -1; n = prev.get(n)) path.unshift(n);
    return path;
  }

  // Точка на дорозі на відстані d0..d1 від (x,z)
  spawnPoint(x, z, d0, d1, awayFrom = null) {
    const g = this.world.graph;
    for (let tries = 0; tries < 40; tries++) {
      const e = this.rng.pick(g.edges);
      const s = this.rng.range(TRIM + 2, e.len - TRIM - 2);
      if (s <= 0) continue;
      let i = 1; while (i < e.pts.length - 1 && e.cum[i] < s) i++;
      const a = e.pts[i - 1], b = e.pts[i], k = (s - e.cum[i - 1]) / ((e.cum[i] - e.cum[i - 1]) || 1);
      const px = a[0] + (b[0] - a[0]) * k, pz = a[1] + (b[1] - a[1]) * k;
      const d = Math.hypot(px - x, pz - z);
      if (d < d0 || d > d1) continue;
      if (awayFrom && Math.hypot(px - awayFrom.x, pz - awayFrom.z) < d0) continue;
      let ok = true;
      for (const c of this.cars) if (Math.abs(c.x - px) < 9 && Math.abs(c.z - pz) < 9) { ok = false; break; }
      if (!ok) continue;
      return { e, s, dir: this.rng.chance(0.5) ? 1 : -1 };
    }
    return null;
  }

  // Для екстрених служб: кілька серій спроб із поступовим розширенням кільця пошуку
  spawnNear(x, z, d0, d1, away = null) {
    for (let k = 0; k < 8; k++) {
      const sp = this.spawnPoint(x, z, Math.max(35, d0 - k * 8), d1 + k * 35, away);
      if (sp) return sp;
    }
    return null;
  }

  spawnDriver(px, pz, d0 = 90, d1 = 230, variant = null) {
    const sp = this.spawnPoint(px, pz, d0, d1);
    if (!sp) return null;
    let v = variant || this.randomVariant();
    for (let k = 0; k < 4 && this.full(v); k++) v = this.randomVariant();
    if (this.full(v)) return null;
    const car = this.makeCar(v, 0, 0, 0, 'drive');
    this.placeOnEdge(car, sp.e, sp.dir, sp.dir > 0 ? sp.s - TRIM : sp.e.len - sp.s - TRIM);
    car.speed = 6;
    return car;
  }

  // ---------- екстрені служби ----------
  addWanted(n, reason, pos = null) {
    if (!this.policeOn) return;
    const prev = this.wanted;
    this.wanted = clamp(this.wanted + n, 0, 3);
    this.police.alarm(reason, pos, prev);
    this.onEvent && this.onEvent('wanted', { level: this.wanted, reason, prev });
  }
  clearWanted() {
    this.wanted = 0;
    // патрулі вимикають сирени й спокійно повертаються на смугу (без «телепорту»)
    for (const c of this.cars) if (c.variant === 'police' && c.siren) { c.siren = null; c.chase = false; c.pmode = null; c.goal = null; c.sees = false; this.audio.siren(c.id, null, null, false); }
  }

  dispatchAmbulance(victim) {
    const sp = this.spawnNear(victim.x, victim.z, 70, 170);
    if (!sp) { setTimeout(() => victim.revive && victim.revive(), 8000); return; }
    if (this.full('ambulance')) { setTimeout(() => victim.revive && victim.revive(), 8000); return; }
    const car = this.makeCar('ambulance', 0, 0, 0, 'drive');
    this.placeOnEdge(car, sp.e, sp.dir, sp.dir > 0 ? sp.s - TRIM : sp.e.len - sp.s - TRIM);
    car.siren = 'ambulance';
    car.speed = 10;
    car.victim = victim;
    const endNode = this.world.graph.nodes[car.path.dir > 0 ? car.path.edge.b : car.path.edge.a];
    const goal = this.world.nearestNode(victim.x, victim.z);
    car.route = this.route(endNode.id, goal.id);
    car.onRouteEnd = (c) => { c.state = 'approach'; };
    if (car.route.length === 0) car.state = 'approach';
    car.timeout = 70;
  }

  // Патруль з'являється біля місця пошуку (x,z), але подалі від гравця (away), щоб не виринати перед очима
  spawnPolice(x, z, away = null) {
    const sp = this.spawnNear(x, z, 70, 170, away);
    if (!sp) return;
    if (this.full('police')) return null;
    const car = this.makeCar('police', 0, 0, 0, 'drive');
    this.placeOnEdge(car, sp.e, sp.dir, sp.dir > 0 ? sp.s - TRIM : sp.e.len - sp.s - TRIM);
    car.siren = 'police'; car.chase = true; car.speed = 12; car.pmode = 'respond';
    this.routePolice(car, x, z);
  }
  routePolice(car, px, pz) {
    if (car.state !== 'drive' || !car.path) return;
    const P = car.path.kind === 'lane' ? car.path : car.path.after;
    const endNode = this.world.graph.nodes[P.dir > 0 ? P.edge.b : P.edge.a];
    const goal = this.world.nearestNode(px, pz);
    car.route = this.route(endNode.id, goal.id);
    car.onRouteEnd = null;
  }

  // ---------- головний цикл ----------
  // ctx: {px,pz, pvx,pvz, inCar, veh, peds(list), camera}
  update(dt, ctx) {
    this.time += dt;
    const cars = this.cars;
    const px = ctx.px, pz = ctx.pz;
    // спавн/деспавн водіїв
    this.spawnT -= dt;
    if (this.enabled && this.spawnT <= 0) {
      this.spawnT = 0.4;
      let nd = 0;
      for (const c of cars) if (c.state === 'drive' && !c.siren && !c.parked) nd++;
      if (nd < this.maxDrive) this.spawnDriver(px, pz, cars.length < 4 ? 40 : 100, 230);
    }
    // паркування
    this.parkT -= dt;
    if (this.parkT <= 0) {
      this.parkT = 0.5;
      // найближчі місця заповнюються першими — щоб машини не «вискакували» поруч
      const spots = this.world.parkSpots;
      if (!this.spotOrd || this.spotOrd.length !== spots.length) this.spotOrd = spots.map((sp) => ({ sp, d: 0 }));
      for (const o of this.spotOrd) o.d = Math.hypot(o.sp.x - px, o.sp.z - pz);
      this.spotOrd.sort((a, b) => a.d - b.d);
      for (const { sp, d } of this.spotOrd) {
        if (!sp.car && !sp.blocked && d < 200 && d > 12) {
          let v = sp.type || this.randomVariant();
          if (v === 'taxi') v = 'sedan';
          if (this.full(v)) continue;
          const c = this.makeCar(v, sp.x, sp.z, sp.yaw, 'park');
          c.parked = true; c.spot = sp; sp.car = c;
        } else if (sp.car && d > 240) {
          this.remove(sp.car);
        }
      }
    }
    // поліція: видимість, пошук, втеча, затримання
    this.police.update(dt, ctx);
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      const dx = c.x - px, dz = c.z - pz, dist = Math.hypot(dx, dz);
      if (!c.parked && dist > 260 && !(c.siren && c.chase)) { this.remove(c); continue; }
      if (c.timeout !== undefined) { c.timeout -= dt; if (c.timeout < 0 && dist > 60) { this.remove(c); continue; } }
      c.honkT -= dt;
      if (c.state === 'drive') this.drive(c, dt, ctx, dist);
      else if (c.state === 'loose') this.loose(c, dt);
      else if (c.state === 'chase' || c.state === 'approach') this.freeDrive(c, dt, ctx, dist);
      else if (c.state === 'treat') {
        c.speed = 0; c.treatT -= dt;
        if (c.treatT <= 0) { c.victim && c.victim.revive && c.victim.revive(); c.victim = null; c.siren = null; this.audio.siren(c.id, null, null, false); this.snapToLane(c); c.timeout = 40; }
      }
      // сирени
      if (c.siren) this.audio.siren(c.id, c.siren, _p.set(c.x, c.y, c.z), dist < 220);
      // візуальні: висота, нахили
      const yawRate = angleDiff(c.lastYaw, c.yaw) / Math.max(1e-4, dt);
      c.lastYaw = c.yaw;
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      if (dist < 200) {
        const W = this.world;
        const hf = W.groundHeight(c.x + fx * c.hl * 0.6, c.z + fz * c.hl * 0.6), hb = W.groundHeight(c.x - fx * c.hl * 0.6, c.z - fz * c.hl * 0.6);
        const hl = W.groundHeight(c.x + fz * c.hw * 0.8, c.z - fx * c.hw * 0.8), hr = W.groundHeight(c.x - fz * c.hw * 0.8, c.z + fx * c.hw * 0.8);
        c.y = (hf + hb + hl + hr) / 4;
        const tp = -Math.atan2(hf - hb, c.hl * 1.2) - clamp(c.accel, -8, 8) * 0.006;
        const tr = Math.atan2(hl - hr, c.hw * 1.6) - clamp(yawRate * c.speed, -12, 12) * 0.006;
        c.pitch = lerp(c.pitch, tp, Math.min(1, dt * 8));
        c.roll = lerp(c.roll, tr, Math.min(1, dt * 8));
      }
      c.spin += (c.speed / c.t.R) * dt * (c.reverse ? -1 : 1);
    }
    // зіткнення NPC між собою (коли хтось з них «вільний»)
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      if (a.state !== 'loose' && a.state !== 'chase') continue;
      obbSet(this.obbA, a.x, a.z, a.yaw, a.hw, a.hl);
      for (let j = 0; j < cars.length; j++) {
        if (j === i) continue;
        const b = cars[j];
        if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) continue;
        obbSet(this.obbB, b.x, b.z, b.yaw, b.hw, b.hl);
        const r = obbVsObb(this.obbA, this.obbB);
        if (!r) continue;
        if (b.state === 'drive' || b.state === 'park') { b.vx = Math.sin(b.yaw) * b.speed; b.vz = Math.cos(b.yaw) * b.speed; b.wy = 0; }
        const imp = resolveNpcNpc(a, b, r);
        if (imp > 1.5 && (b.state === 'drive' || b.state === 'park')) { this.makeLoose(b); }
        if (imp > 3) this.audio.play('crash', { pos: _p.set(r.cx, 0.5, r.cz), k: imp / 15 });
        obbSet(this.obbA, a.x, a.z, a.yaw, a.hw, a.hl);
      }
    }
    // рендер
    this.render.begin();
    for (const c of cars) this.render.add(c, this.time);
    this.render.end();
    // гул міста
    let n = 0;
    for (const c of cars) if (c.speed > 2 && Math.abs(c.x - px) < 40 && Math.abs(c.z - pz) < 40) n++;
    this.audio.setTraffic(n / 4);
  }

  makeLoose(c) {
    if (c.state === 'loose') return;
    if (c.state === 'drive' || c.state === 'park') { c.vx = Math.sin(c.yaw) * c.speed; c.vz = Math.cos(c.yaw) * c.speed; }
    c.prevState = c.state;
    c.state = 'loose';
    c.settleT = 0;
  }

  // Реакція на удар від гравця
  bumped(c, imp, atFault = true) {
    this.makeLoose(c);
    if (imp > 2 && c.honkT <= 0) {
      c.honkT = 4;
      setTimeout(() => this.audio.play('horn', { pos: _p.set(c.x, 1, c.z), dur: 0.7, pitch: 0.9 + (c.id % 5) * 0.05 }), 500);
      this.onEvent && this.onEvent('bump', { car: c, imp });
    }
    if (c.variant === 'police' && imp > 3 && atFault) this.addWanted(1, 'police', { x: c.x, z: c.z });
  }

  remove(c) {
    const i = this.cars.indexOf(c);
    if (i >= 0) this.cars.splice(i, 1);
    if (c.spot) { c.spot.car = null; }
    if (c.siren) this.audio.siren(c.id, null, null, false);
  }

  drive(c, dt, ctx, dist) {
    if (!c.path) { this.snapToLane(c); return; }
    const P = c.path;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let target = P.edge && P.edge.out ? 16 : 11.5;
    if (P.kind === 'turn' && P.turn) target = 6.5;
    else if (P.kind === 'lane' && P.len - c.ps < 18) {
      // гальмування перед поворотом: ми ще не знаємо, куди повернемо — трохи пригальмувати
      target = Math.min(target, 9);
    }
    if (c.siren) target = c.siren === 'police' ? 21 : 17;
    // перешкоди попереду
    let obst = 1e9;
    // коридор руху: власна напівширина + запас (спецтранспорт протискається щільніше)
    const lat = (c.hw || 0.9) + (c.siren ? 0.3 : 0.55);
    // габарит перешкоди з урахуванням її повороту відносно нас (уздовж / впоперек)
    const check = (ox, oz, hw, hl, oyaw) => {
      const rx = ox - c.x, rz = oz - c.z;
      const a = rx * fx + rz * fz;
      if (a <= 0 || a > 32) return;
      const l = Math.abs(rx * fz - rz * fx);
      let ext = hw, len = hw;
      if (oyaw !== undefined) {
        const cs = Math.abs(Math.cos(oyaw - c.yaw)), sn = Math.abs(Math.sin(oyaw - c.yaw));
        ext = hw * cs + hl * sn; len = hl * cs + hw * sn;
      }
      if (l < lat + ext) obst = Math.min(obst, a - len);
    };
    if (c.ghostT > 0) c.ghostT -= dt;
    else {
      for (const o of this.cars) {
        if (o === c || Math.abs(o.x - c.x) > 34 || Math.abs(o.z - c.z) > 34) continue;
        // не реагувати на зустрічні
        if (o.state === 'drive') { const dot = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz; if (dot < -0.3) continue; }
        check(o.x, o.z, o.hw || 0.9, o.hl || 2.2, o.yaw);
      }
      if (ctx.veh) check(ctx.veh.pos.x, ctx.veh.pos.z, 1.0, 2.45, ctx.veh.yaw);
      if (!ctx.inCar) check(ctx.px, ctx.pz, 0.6, 0.6);
      if (ctx.peds) for (const p of ctx.peds) if (Math.abs(p.x - c.x) < 30 && Math.abs(p.z - c.z) < 30) check(p.x, p.z, 0.5, 0.5);
    }
    // дати дорогу машинам із сиреною
    let pull = 0;
    if (!c.siren) {
      for (const o of this.cars) {
        if (!o.siren || o === c) continue;
        const rx = o.x - c.x, rz = o.z - c.z;
        const a = rx * fx + rz * fz;
        if (a < 0 && a > -40 && Math.abs(rx * fz - rz * fx) < 4) { pull = 1; break; }
      }
    }
    if (pull) target = Math.min(target, 2.5);
    // спецтранспорт об'їжджає затор ближче до осі дороги, решта — притискається до узбіччя
    const wantX = pull ? 2.0 : c.siren && obst < 26 ? -1.0 : 0;
    c.laneX = lerp(c.laneX, wantX, Math.min(1, dt * (c.siren ? 1.6 : 2)));
    if (obst < 1e8) {
      const stopAt = c.siren ? 4 : 6.5;
      target = Math.min(target, Math.max(0, (obst - stopAt) * 0.9));
    }
    if (target < 0.5 && c.speed < 0.6) {
      c.stuckT += dt;
      if (c.stuckT > 1.5 && obst < 12 && c.honkT <= 0 && dist < 60 && this.rng.chance(0.5)) { c.honkT = 5; this.audio.play('horn', { pos: _p.set(c.x, 1, c.z), dur: 0.35, pitch: 0.9 + (c.id % 5) * 0.06 }); }
      if (c.stuckT > (c.siren ? 2.5 : 7)) { c.ghostT = 2.5; c.stuckT = 0; }
    } else c.stuckT = 0;
    const acc = target > c.speed ? 3.2 : -7.5;
    const prev = c.speed;
    c.speed = target > c.speed ? Math.min(target, c.speed + acc * dt) : Math.max(target, c.speed + acc * dt);
    c.accel = (c.speed - prev) / Math.max(dt, 1e-4);
    c.ps += c.speed * dt;
    let guard = 0;
    while (c.ps >= c.path.len && guard++ < 3) {
      const over = c.ps - c.path.len;
      this.nextPath(c);
      if (c.state !== 'drive') return;
      c.ps = over;
    }
    const o = samplePath(c.path, c.ps, this.tmp);
    const nx = o.x - o.dz * c.laneX, nz = o.z + o.dx * c.laneX;
    // кермо для анімації коліс
    const look = samplePath(c.path, Math.min(c.path.len, c.ps + 4), { x: 0, z: 0, dx: 0, dz: 0 });
    const want = Math.atan2(look.x - nx, look.z - nz);
    c.steer = clamp(angleDiff(c.yaw, want) * 1.2, -0.55, 0.55);
    c.x = nx; c.z = nz;
    c.yaw = Math.atan2(o.dx, o.dz);
    c.vx = o.dx * c.speed; c.vz = o.dz * c.speed;
  }

  loose(c, dt) {
    const sp = Math.hypot(c.vx, c.vz);
    const dec = 5.5 * dt;
    if (sp > dec) { c.vx -= (c.vx / sp) * dec; c.vz -= (c.vz / sp) * dec; } else { c.vx = 0; c.vz = 0; }
    c.wy *= Math.max(0, 1 - 2.5 * dt);
    c.x += c.vx * dt; c.z += c.vz * dt; c.yaw += c.wy * dt;
    c.speed = Math.hypot(c.vx, c.vz);
    c.reverse = (c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw)) < 0;
    const hit = npcStatic(this.world, c, obbSet(this.obbA, c.x, c.z, c.yaw, c.hw, c.hl));
    if (hit > 3) this.audio.play('crash', { pos: _p.set(c.x, 0.5, c.z), k: hit / 15 });
    if (c.speed < 0.4 && Math.abs(c.wy) < 0.2) {
      c.settleT += dt;
      if (c.settleT > 1.6) {
        if (c.parked || c.prevState === 'park') { c.state = 'park'; c.speed = 0; c.vx = c.vz = c.wy = 0; return; }
        const yaw0 = c.yaw, x0 = c.x, z0 = c.z;
        const d = this.snapToLane(c);
        if (d === false || d > 4 || Math.abs(angleDiff(yaw0, c.yaw)) > 0.8) {
          // залишитися там, де зупинилося
          c.x = x0; c.z = z0; c.yaw = yaw0; c.state = 'park'; c.parked = false; c.path = null; c.speed = 0; c.timeout = 30;
        } else {
          c.speed = 0;
          if (c.chase) c.state = 'chase';
        }
      }
    } else c.settleT = 0;
  }

  // Вільна їзда (переслідування гравця або під'їзд швидкої до потерпілого)
  freeDrive(c, dt, ctx, dist) {
    let tx, tz, desired;
    if (c.state === 'approach') {
      const v = c.victim;
      if (!v) { this.snapToLane(c); return; }
      tx = v.x; tz = v.z;
      const d = Math.hypot(tx - c.x, tz - c.z);
      desired = d < 7 ? 0 : Math.min(12, d * 0.6);
      if (d < 7.5 && c.speed < 0.8) { c.state = 'treat'; c.treatT = 5; this.onEvent && this.onEvent('ambulance', { car: c }); return; }
    } else if (!c.siren || c.goal) {
      // їзда до точки: ОВМ (останнє відоме місце) або повернення на смугу
      if (!c.siren && !c.goal) { const lp = this.nearestLane(c.x, c.z); c.goal = lp ? { x: lp.x, z: lp.z, lane: true } : null; }
      if (!c.goal) { this.snapToLane(c); return; }
      tx = c.goal.x; tz = c.goal.z;
      const d = Math.hypot(tx - c.x, tz - c.z);
      if (c.goal.lane && d < 3.5) { this.snapToLane(c); c.goal = null; return; }
      desired = c.goal.lane ? Math.min(9, d * 1.2 + 2) : Math.min(24, Math.sqrt(2 * 6.5 * Math.max(0, d - 2)) + 3);
    } else {
      tx = ctx.px + (ctx.pvx || 0) * 0.5; tz = ctx.pz + (ctx.pvz || 0) * 0.5;
      // крива гальмування: встигнути зупинитися за ~5 м від гравця, а не таранити його
      desired = Math.min(27, Math.sqrt(2 * 6.5 * Math.max(0, dist - 5)) + (ctx.pspeed || 0) * 0.8);
      if (dist < 6) desired = Math.max(0, dist - 4) * 2;
    }
    const want = Math.atan2(tx - c.x, tz - c.z);
    const da = angleDiff(c.yaw, want);
    if (Math.abs(da) > 1.2) desired = Math.min(desired, 7);
    const maxRate = Math.min(2.2, 0.35 + c.speed * 0.18);
    c.steer = clamp(da, -0.6, 0.6);
    c.yaw += clamp(da * 3, -maxRate, maxRate) * dt;
    const acc = desired > c.speed ? 6 : -9;
    const prev = c.speed;
    c.speed = desired > c.speed ? Math.min(desired, c.speed + acc * dt) : Math.max(desired, c.speed + acc * dt);
    c.accel = (c.speed - prev) / Math.max(dt, 1e-4);
    // скользіння: швидкість поступово вирівнюється з напрямком
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    c.vx = lerp(c.vx, fx * c.speed, Math.min(1, dt * 4));
    c.vz = lerp(c.vz, fz * c.speed, Math.min(1, dt * 4));
    c.x += c.vx * dt; c.z += c.vz * dt;
    c.wy = 0;
    const hit = npcStatic(this.world, c, obbSet(this.obbA, c.x, c.z, c.yaw, c.hw, c.hl));
    if (hit > 0.5) { c.speed *= 0.6; }
    if (hit > 4) this.audio.play('crash', { pos: _p.set(c.x, 0.5, c.z), k: hit / 15 });
  }
}
