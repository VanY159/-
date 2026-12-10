// Процедурні моделі авто: кузов видавлюється з бічного профілю, далі звужується в плані й має «завал» даху
import * as THREE from 'three';
import { GeoBuilder, C, UNIT } from './geo.js';
import { signUV } from './materials.js';

export const CAR_TYPES = {
  hero: { L: 4.9, W: 1.86, wb: 2.74, R: 0.34, track: 1.6, clr: 0.14, hood: 0.8, belt: 0.98, roof: 1.47, ws: 0.62, rf: -0.3, rr: -2.02, rear: 'wagon', bp: -0.44, mass: 1450 },
  sedan: { L: 4.6, W: 1.8, wb: 2.66, R: 0.32, track: 1.54, clr: 0.14, hood: 0.78, belt: 0.96, roof: 1.42, ws: 0.55, rf: -0.22, rr: -1.3, rear: 'sedan', cBase: -1.72, bp: -0.45, mass: 1350 },
  hatch: { L: 4.05, W: 1.74, wb: 2.5, R: 0.31, track: 1.5, clr: 0.15, hood: 0.8, belt: 0.98, roof: 1.46, ws: 0.62, rf: 0.0, rr: -1.5, rear: 'hatch', bp: -0.38, mass: 1150 },
  suv: { L: 4.7, W: 1.9, wb: 2.8, R: 0.37, track: 1.62, clr: 0.22, hood: 1.02, belt: 1.16, roof: 1.76, ws: 0.78, rf: -0.05, rr: -2.02, rear: 'wagon', bp: -0.32, mass: 1800 },
  van: { L: 5.3, W: 2.0, wb: 3.2, R: 0.36, track: 1.7, clr: 0.18, hood: 1.05, belt: 1.18, roof: 2.42, ws: 1.72, rf: 1.25, rr: -2.6, rear: 'van', bp: 0.8, mass: 2300 },
};
// Варіанти для NPC: базовий тип + лівреї
export const VARIANTS = {
  sedan: { base: 'sedan' }, hatch: { base: 'hatch' }, suv: { base: 'suv' }, van: { base: 'van' },
  police: { base: 'sedan', livery: 'police' }, ambulance: { base: 'van', livery: 'ambulance' }, taxi: { base: 'sedan', livery: 'taxi' },
  wreck: { base: 'hatch', livery: 'wreck' },
};

const BLACK = 0x14151a, CHROME = 0xc9cdd6, DARKM = 0x2a2d33;

function lowerProfile(t) {
  const fU = t.L / 2, rU = -t.L / 2, fa = t.wb / 2, ra = -t.wb / 2;
  const ar = t.R + 0.06, bot = t.clr + 0.08, cz = t.R;
  const s = new THREE.Shape();
  s.moveTo(fU - 0.14, bot + 0.02);
  s.quadraticCurveTo(fU + 0.02, bot + 0.04, fU, bot + 0.24);
  s.lineTo(fU - 0.01, t.hood - 0.17);
  s.quadraticCurveTo(fU - 0.02, t.hood - 0.02, fU - 0.28, t.hood);
  if (t.rear === 'van') {
    s.lineTo(t.ws + 0.1, t.belt - 0.02);
    s.lineTo(rU + 0.06, t.belt);
    s.lineTo(rU, t.belt - 0.05);
  } else {
    s.quadraticCurveTo(t.ws + 0.9, t.hood + 0.08, t.ws + 0.15, t.belt - 0.03);
    s.lineTo(t.ws, t.belt);
    s.lineTo(rU + 0.22, t.belt + 0.02);
    s.quadraticCurveTo(rU + 0.02, t.belt + 0.0, rU, t.belt - 0.18);
  }
  s.lineTo(rU + 0.02, bot + 0.22);
  s.quadraticCurveTo(rU + 0.02, bot + 0.03, rU + 0.16, bot + 0.02);
  s.lineTo(ra - ar, bot);
  s.lineTo(ra - ar, cz);
  s.absarc(ra, cz, ar, Math.PI, 0, true);
  s.lineTo(ra + ar, bot);
  s.lineTo(fa - ar, bot);
  s.lineTo(fa - ar, cz);
  s.absarc(fa, cz, ar, Math.PI, 0, true);
  s.lineTo(fa + ar, bot);
  s.lineTo(fU - 0.14, bot + 0.02);
  return s;
}

function upperProfile(t) {
  const rU = -t.L / 2;
  const s = new THREE.Shape();
  const b = t.belt - 0.04;
  s.moveTo(t.ws + 0.02, b);
  if (t.rear === 'van') {
    s.lineTo(t.rf + 0.1, t.roof - 0.1);
    s.quadraticCurveTo(t.rf, t.roof, t.rf - 0.2, t.roof);
    s.lineTo(rU + 0.1, t.roof);
    s.quadraticCurveTo(rU + 0.01, t.roof, rU + 0.01, t.roof - 0.1);
    s.lineTo(rU + 0.02, b);
  } else {
    s.lineTo(t.rf + 0.1, t.roof - 0.05);
    s.quadraticCurveTo(t.rf, t.roof + 0.005, t.rf - 0.2, t.roof + 0.005);
    s.lineTo(t.rr + 0.18, t.roof - 0.01);
    if (t.rear === 'sedan') {
      s.quadraticCurveTo(t.rr, t.roof - 0.02, t.rr - 0.12, t.roof - 0.1);
      s.lineTo(t.cBase, b + 0.06);
      s.lineTo(t.cBase - 0.05, b);
    } else if (t.rear === 'hatch') {
      s.quadraticCurveTo(t.rr, t.roof - 0.02, t.rr - 0.1, t.roof - 0.09);
      s.lineTo(rU + 0.08, b + 0.06);
      s.lineTo(rU + 0.08, b);
    } else {
      s.quadraticCurveTo(t.rr - 0.08, t.roof - 0.01, t.rr - 0.14, t.roof - 0.08);
      s.lineTo(rU + 0.16, b + 0.08);
      s.lineTo(rU + 0.16, b);
    }
  }
  s.lineTo(t.ws + 0.02, b);
  return s;
}

function extrudeProfile(shape, width, bevel) {
  let g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 });
  if (g.index) g = g.toNonIndexed();
  g.rotateY(-Math.PI / 2);
  g.translate((width - 2 * bevel) / 2, 0, 0);
  g.deleteAttribute('uv');
  return g;
}

// Нормалі зі згладжуванням тільки в межах кута (зберігає плоскі боки, згладжує фаски)
export function creaseNormals(g, deg = 40) {
  const p = g.attributes.position;
  const n = p.count;
  const cosT = Math.cos((deg * Math.PI) / 180);
  const fn = new Float32Array(n);
  const faceN = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const map = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 1000)},${Math.round(p.getY(i) * 1000)},${Math.round(p.getZ(i) * 1000)}`;
  for (let f = 0; f < n / 3; f++) {
    a.fromBufferAttribute(p, f * 3); b.fromBufferAttribute(p, f * 3 + 1); c.fromBufferAttribute(p, f * 3 + 2);
    const nn = b.clone().sub(a).cross(c.clone().sub(a));
    faceN.push(nn);
    for (let k = 0; k < 3; k++) {
      const kk = key(f * 3 + k);
      let arr = map.get(kk);
      if (!arr) { arr = []; map.set(kk, arr); }
      arr.push(f);
    }
  }
  const out = new Float32Array(n * 3);
  const s = new THREE.Vector3(), un = new THREE.Vector3(), ug = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const f = Math.floor(i / 3);
    un.copy(faceN[f]).normalize();
    s.set(0, 0, 0);
    for (const g2 of map.get(key(i))) {
      ug.copy(faceN[g2]);
      const len = ug.length();
      if (len < 1e-9) continue;
      if (ug.dot(un) / len >= cosT) s.add(ug);
    }
    if (s.lengthSq() < 1e-12) s.copy(un);
    s.normalize();
    out[i * 3] = s.x; out[i * 3 + 1] = s.y; out[i * 3 + 2] = s.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

function shapeLower(g, t) {
  const p = g.attributes.position;
  const fU = t.L / 2, rU = -t.L / 2, bot = t.clr + 0.08;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    const v = p.getY(i), u = p.getZ(i);
    const tf = Math.min(1, Math.max(0, (u - (fU - 0.65)) / 0.65));
    const tr = Math.min(1, Math.max(0, (rU + 0.42 - u) / 0.42));
    let k = 1 - 0.13 * tf * tf - 0.07 * tr * tr;
    if (v < bot + 0.16) k *= 1 - 0.04 * (bot + 0.16 - v) / 0.16;
    if (v > t.belt - 0.14) k *= 1 - 0.03 * Math.min(1, (v - (t.belt - 0.14)) / 0.14);
    p.setX(i, x * k);
  }
}
function shapeUpper(g, t) {
  const p = g.attributes.position;
  const fU = t.L / 2, rU = -t.L / 2;
  const tumble = t.rear === 'van' ? 0.06 : 0.2;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i), u = p.getZ(i);
    const kv = Math.min(1, Math.max(0, (v - t.belt) / (t.roof - t.belt)));
    const tr = Math.min(1, Math.max(0, (rU + 0.45 - u) / 0.45));
    const tf = Math.min(1, Math.max(0, (u - (fU - 0.6)) / 0.6));
    p.setX(i, p.getX(i) * (1 - tumble * kv) * (1 - 0.06 * tr * tr - 0.08 * tf * tf));
  }
}

// Ширина скляного «будиночка» на висоті v
function upperHalf(t, v) {
  const gw = t.W - 0.12;
  const tumble = t.rear === 'van' ? 0.06 : 0.2;
  const kv = Math.min(1, Math.max(0, (v - t.belt) / (t.roof - t.belt)));
  return (gw / 2) * (1 - tumble * kv);
}

export function buildCarParts(variant, opts = {}) {
  const V = VARIANTS[variant] || { base: variant };
  const t = CAR_TYPES[V.base];
  const livery = V.livery;
  const fU = t.L / 2, rU = -t.L / 2, fa = t.wb / 2, ra = -t.wb / 2;
  const bot = t.clr + 0.08, ar = t.R + 0.06;
  const P = {};
  for (const k of ['paint', 'glass', 'trim', 'lights', 'head', 'tail', 'beaconL', 'beaconR', 'decal']) P[k] = new GeoBuilder();
  const I = new THREE.Matrix4();
  const hero = !!opts.hero;

  const lower = extrudeProfile(lowerProfile(t), t.W, 0.05);
  shapeLower(lower, t);
  creaseNormals(lower, 38);
  P.paint.geo(lower, I, 0xffffff);
  const gw = t.W - 0.12;
  const upper = extrudeProfile(upperProfile(t), gw, 0.04);
  shapeUpper(upper, t);
  creaseNormals(upper, 38);
  P.glass.geo(upper, I, 0xffffff);

  const topHalf = upperHalf(t, t.roof);
  const roofFront = t.rear === 'van' ? t.rf - 0.15 : t.rf - 0.1;
  const roofRear = t.rear === 'van' ? rU + 0.12 : (t.rear === 'sedan' ? t.rr + 0.02 : t.rr + 0.06);
  // дах кольору кузова
  P.paint.box(0, t.roof - 0.005, (roofFront + roofRear) / 2, topHalf * 2 + 0.03, 0.05, roofFront - roofRear, 0xffffff);
  // стійки
  const pillar = (u, col = BLACK, w = 0.1) => {
    const vm = (t.belt + t.roof) / 2;
    const ang = Math.atan2(upperHalf(t, t.belt) - upperHalf(t, t.roof), t.roof - t.belt);
    for (const s of [1, -1]) {
      P.trim.prim(UNIT.box, s * (upperHalf(t, vm) + 0.006), vm, u, 0.025, t.roof - t.belt + 0.02, w, col, 0, 0, s * ang);
    }
  };
  if (t.rear !== 'van') {
    pillar(t.bp, BLACK, 0.12);
    if (t.rear === 'wagon') pillar(t.bp - 1.05, BLACK, 0.12);
  } else {
    pillar(t.ws - 0.65, 0xffffff, 0.2);
    // фургон: глухі бокові панелі задньої частини
    for (const s of [1, -1]) P.paint.box(s * (upperHalf(t, (t.belt + t.roof) / 2) + 0.012), (t.belt + t.roof) / 2, (t.ws - 0.8 + rU) / 2, 0.03, t.roof - t.belt - 0.04, t.ws - 0.8 - rU - 0.05, 0xffffff);
  }
  // хромована лінія вікон
  const gRear = t.rear === 'sedan' ? t.cBase : rU + 0.16;
  for (const s of [1, -1]) P.trim.box(s * (gw / 2 + 0.004), t.belt + 0.005, (t.ws + gRear) / 2, 0.02, 0.025, t.ws - gRear, CHROME);
  // фари
  for (const s of [1, -1]) {
    const x = s * (t.W / 2 - 0.33), ry = s * 0.32;
    P.trim.prim(UNIT.box, x, t.hood - 0.1, fU - 0.19, 0.56, 0.16, 0.12, BLACK, ry);
    (hero ? P.head : P.lights).prim(UNIT.box, x, t.hood - 0.1, fU - 0.15, 0.48, 0.1, 0.1, 0xffffff, ry, 0, 0, hero ? 1 : 2.6);
    P.lights.prim(UNIT.box, x, t.hood - 0.175, fU - 0.15, 0.44, 0.025, 0.08, 0xdfefff, ry, 0, 0, 4);
    // задні
    const xr = s * (t.W / 2 - 0.27);
    P.trim.prim(UNIT.box, xr, t.belt - 0.13, rU + 0.09, 0.48, 0.15, 0.1, BLACK, -ry);
    (hero ? P.tail : P.lights).prim(UNIT.box, xr, t.belt - 0.13, rU + 0.06, 0.42, 0.1, 0.1, 0xff1a10, -ry, 0, 0, hero ? 1 : 2.2);
    // протитуманки
    P.lights.prim(UNIT.cyl12, s * (t.W / 2 - 0.28), bot + 0.15, fU - 0.06, 0.045, 0.05, 0.045, 0xfff2d0, 0, Math.PI / 2, 0, 1.6);
    // дзеркала
    P.paint.box(s * (t.W / 2 + 0.07), t.belt + 0.1, t.ws - 0.14, 0.2, 0.13, 0.1, 0xffffff);
    P.trim.box(s * (t.W / 2 - 0.01), t.belt + 0.06, t.ws - 0.14, 0.12, 0.04, 0.05, BLACK);
    // поріг
    P.trim.box(s * (t.W / 2 - 0.045), bot + 0.03, (fa - ar + ra + ar) / 2, 0.03, 0.07, fa - ar - (ra + ar), BLACK);
    // шви дверей і ручки
    const seams = t.rear === 'van' ? [t.ws - 0.1, t.ws - 0.95] : [fa - ar - 0.1, t.bp, ra + ar + 0.1];
    for (const u of seams) P.trim.box(s * (t.W / 2 * 0.975 + 0.006), (bot + t.belt) / 2 + 0.02, u, 0.012, t.belt - bot - 0.14, 0.014, BLACK);
    const handles = t.rear === 'van' ? [t.ws - 0.75] : [t.bp + 0.28, t.bp - 0.75];
    for (const u of handles) P.trim.box(s * (t.W / 2 * 0.975 + 0.01), t.belt - 0.12, u, 0.02, 0.03, 0.15, CHROME);
    // вихлоп
    if (t.rear !== 'van') P.trim.prim(UNIT.cyl12, s * 0.45, bot + 0.06, rU + 0.03, 0.045, 0.12, 0.045, CHROME, 0, Math.PI / 2, 0);
  }
  // решітка радіатора, повітрозабірник, емблема
  P.trim.box(0, t.hood - 0.2, fU - 0.045, t.W * 0.4, 0.17, 0.06, BLACK);
  P.trim.box(0, t.hood - 0.15, fU - 0.015, t.W * 0.38, 0.025, 0.03, CHROME);
  P.trim.box(0, t.hood - 0.25, fU - 0.015, t.W * 0.36, 0.015, 0.03, CHROME);
  P.trim.prim(UNIT.cyl16, 0, t.hood - 0.19, fU - 0.005, 0.055, 0.03, 0.055, hero ? 0xffd54a : CHROME, 0, Math.PI / 2, 0);
  P.trim.box(0, bot + 0.12, fU - 0.07, t.W * 0.56, 0.1, 0.06, BLACK);
  P.trim.box(0, bot + 0.07, rU + 0.05, t.W * 0.68, 0.09, 0.06, BLACK);
  // номери
  if (!hero) {
    P.trim.box(0, bot + 0.27, fU + 0.002, 0.52, 0.12, 0.02, 0xf4f4f4);
    P.trim.box(0, t.belt - 0.33, rU - 0.002, 0.52, 0.12, 0.02, 0xf4f4f4);
  }
  // рейлінги
  if (t.rear === 'wagon') for (const s of [1, -1]) {
    P.trim.box(s * (topHalf - 0.05), t.roof + 0.055, (roofFront + roofRear) / 2, 0.045, 0.04, roofFront - roofRear - 0.2, hero ? CHROME : BLACK);
    for (const u of [roofFront - 0.15, roofRear + 0.15]) P.trim.box(s * (topHalf - 0.05), t.roof + 0.03, u, 0.05, 0.05, 0.1, BLACK);
  }
  P.trim.box(0, t.roof + 0.04, roofRear + 0.18, 0.05, 0.06, 0.16, BLACK);

  // лівреї
  const sideDecal = (name, u0, u1, v0, v1) => {
    const uv = signUV(name);
    for (const s of [1, -1]) {
      const x = s * (t.W / 2 * 0.975 + 0.012);
      const a = s > 0 ? [x, v0, u1] : [x, v0, u0], b = s > 0 ? [x, v0, u0] : [x, v0, u1];
      const c = [b[0], v1, b[2]], d = [a[0], v1, a[2]];
      P.decal.quad(a, b, c, d, 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    }
  };
  if (livery === 'police') {
    for (const s of [1, -1]) {
      P.trim.box(s * (t.W / 2 * 0.975 + 0.007), t.belt - 0.3, 0, 0.012, 0.16, t.L - 0.9, 0x1e5bd8);
      P.trim.box(s * (t.W / 2 * 0.975 + 0.008), t.belt - 0.2, 0, 0.012, 0.035, t.L - 0.9, 0xffd21f);
    }
    sideDecal('ПОЛІЦІЯ ', t.bp - 0.7, t.bp + 0.7, t.belt - 0.5, t.belt - 0.15);
    const uz = (roofFront + roofRear) / 2 + 0.1;
    P.trim.box(0, t.roof + 0.06, uz, 1.15, 0.06, 0.3, BLACK);
    P.beaconL.box(0.29, t.roof + 0.14, uz, 0.52, 0.1, 0.24, 0xffffff);
    P.beaconR.box(-0.29, t.roof + 0.14, uz, 0.52, 0.1, 0.24, 0xffffff);
  } else if (livery === 'ambulance') {
    for (const s of [1, -1]) {
      P.trim.box(s * (t.W / 2 * 0.975 + 0.007), t.belt - 0.18, 0, 0.012, 0.22, t.L - 0.5, 0xd62828);
      P.trim.box(s * (upperHalf(t, t.roof - 0.25) + 0.015), t.roof - 0.25, (rU + t.ws - 0.8) / 2, 0.012, 0.1, t.ws - 0.8 - rU - 0.2, 0xd62828);
    }
    sideDecal('ШВИДКА', -2.2, -0.6, t.belt + 0.25, t.belt + 0.65);
    P.trim.box(0, t.roof + 0.05, t.rf - 0.25, 1.4, 0.06, 0.3, BLACK);
    P.beaconL.box(0.35, t.roof + 0.13, t.rf - 0.25, 0.6, 0.1, 0.24, 0xffffff);
    P.beaconR.box(-0.35, t.roof + 0.13, t.rf - 0.25, 0.6, 0.1, 0.24, 0xffffff);
  } else if (livery === 'taxi') {
    const uz = (roofFront + roofRear) / 2;
    P.trim.box(0, t.roof + 0.11, uz, 0.6, 0.18, 0.25, 0x111111);
    const uv = signUV('ТАКСІ');
    for (const s of [1, -1]) {
      const z = uz + s * 0.13, y0 = t.roof + 0.03, y1 = t.roof + 0.19;
      const a = s > 0 ? [-0.28, y0, z] : [0.28, y0, z], b = s > 0 ? [0.28, y0, z] : [-0.28, y0, z];
      P.decal.quad(a, b, [b[0], y1, z], [a[0], y1, z], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    }
    for (const s of [1, -1]) for (let k = 0; k < 10; k++) P.trim.box(s * (t.W / 2 * 0.975 + 0.008), t.belt - 0.22 + (k % 2) * 0.06, -1.1 + k * 0.12, 0.012, 0.06, 0.12, k % 2 ? 0x111111 : 0xffffff);
  }

  const parts = {};
  for (const k in P) if (!P[k].empty) parts[k] = P[k].build();
  const wheels = [
    { x: t.track / 2, z: fa, front: true, left: true },
    { x: -t.track / 2, z: fa, front: true, left: false },
    { x: t.track / 2, z: ra, front: false, left: true },
    { x: -t.track / 2, z: ra, front: false, left: false },
  ];
  return { parts, wheels, t, variant, livery };
}

// Колесо: шина (обертання навколо X), диск зі спицями та червоним супортом
let WHEEL_CACHE = null;
export function wheelGeos() {
  if (WHEEL_CACHE) return WHEEL_CACHE;
  const w = 0.34;
  const prof = [[0.6, -w], [0.9, -w], [0.97, -w * 0.82], [1.0, -w * 0.45], [1.0, w * 0.45], [0.97, w * 0.82], [0.9, w], [0.6, w]];
  let tire = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 22);
  tire.rotateZ(Math.PI / 2);
  if (tire.index) tire = tire.toNonIndexed();
  const tb = new GeoBuilder();
  tb.geo(tire, new THREE.Matrix4(), 0x1a1b20);
  // протектор: виступи по колу
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    tb.prim(UNIT.box, 0, Math.cos(a) * 1.0, Math.sin(a) * 1.0, 0.5, 0.05, 0.12, 0x26272d, 0, a);
  }
  const rb = new GeoBuilder();
  rb.prim(UNIT.cyl16, 0, 0, 0, 0.62, 0.56, 0.62, DARKM, 0, 0, Math.PI / 2);
  rb.prim(UNIT.cyl16, 0.27, 0, 0, 0.5, 0.04, 0.5, 0x101115, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    rb.prim(UNIT.box, 0.3, Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.06, 0.6, 0.13, 0x3d424c, 0, a);
  }
  rb.prim(UNIT.cyl12, 0.32, 0, 0, 0.12, 0.05, 0.12, CHROME, 0, 0, Math.PI / 2);
  rb.prim(UNIT.torus, 0.29, 0, 0, 0.6, 0.6, 0.35, CHROME, Math.PI / 2, 0, 0);
  const cb = new GeoBuilder();
  cb.prim(UNIT.box, 0.18, 0.3, 0.3, 0.1, 0.3, 0.16, 0xd62828, 0, 0.8);
  WHEEL_CACHE = { tire: tb.build(), rim: rb.build(), caliper: cb.build() };
  return WHEEL_CACHE;
}

// Точки гірлянди на поверхні кузова (рівномірно за площею)
export function sampleSurface(geos, count, t, rng) {
  const tris = [];
  let total = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      n.copy(b).sub(a).cross(c.clone().sub(a));
      const area = n.length() / 2;
      if (area < 1e-6) continue;
      n.normalize();
      if (n.y < -0.25) continue;
      if ((a.y + b.y + c.y) / 3 < t.clr + 0.12) continue;
      total += area;
      tris.push({ a: a.clone(), b: b.clone(), c: c.clone(), n: n.clone(), cum: total });
    }
  }
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  for (let k = 0; k < count; k++) {
    const r = rng() * total;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (tris[m].cum < r) lo = m + 1; else hi = m; }
    const tr = tris[lo];
    let u = rng(), v = rng();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const px = tr.a.x + (tr.b.x - tr.a.x) * u + (tr.c.x - tr.a.x) * v;
    const py = tr.a.y + (tr.b.y - tr.a.y) * u + (tr.c.y - tr.a.y) * v;
    const pz = tr.a.z + (tr.b.z - tr.a.z) * u + (tr.c.z - tr.a.z) * v;
    pos[k * 3] = px + tr.n.x * 0.025; pos[k * 3 + 1] = py + tr.n.y * 0.025; pos[k * 3 + 2] = pz + tr.n.z * 0.025;
    nor[k * 3] = tr.n.x; nor[k * 3 + 1] = tr.n.y; nor[k * 3 + 2] = tr.n.z;
  }
  return { pos, nor };
}
