// Світ: рельєф, місто, дороги, будинки, магазини, гаражі, колізії, граф доріг
import * as THREE from 'three';
import { GeoBuilder, C, UNIT } from './geo.js';
import { M, TEX, signUV, toon } from './materials.js';
import { RNG, clamp, smoothstep, fbm, lerp } from './util.js';

export const K = {
  GRID: 120, ROADS: [-360, -240, -120, 0, 120, 240, 360], RHW: 7, SWW: 4, BE: 11, CITY: 371, CURB: 0.15,
  PERIM: 540, PR: 80, OHW: 6, EDGE: 650, LANE: 2.6, PARK: 5.3,
};
const { GRID, ROADS, RHW, BE, CITY, CURB, PERIM, PR, OHW, EDGE } = K;

export const SURF = { ASPHALT: 0, WALK: 1, SNOW: 2, ICE: 3, PACKED: 4 };

// Назви вулиць (для радіо поліції й підказки на мапі). X — вулиці зі сталою x (із заходу на схід), Z — зі сталою z (з півдня на північ)
const ST_X = ['Західна', 'Ялинкова', 'Сніжна', 'Різдвяна', 'Морозна', 'Зоряна', 'Східна'];
const ST_Z = ['Південна', 'Кришталева', 'Пряникова', 'Святкова', 'Іскриста', 'Хуртовинна', 'Північна'];
const stLoc = (n) => n.slice(0, -1) + 'ій';   // «на Сніжній»
const stGen = (n) => n.slice(0, -1) + 'ої';   // «біля Сніжної»
// Квартали з провулками («закапелками») — ключі bi,bj
const ALLEY_BLOCKS = new Set(['1,3', '2,1', '4,2', '3,4']);
export const SURF_MU = [1.0, 0.85, 0.58, 0.13, 0.8];

const COL = {
  snow: 0xf2f6ff, walk: 0xaab6ca, curb: 0x6f7a8e, plaza: 0xc0cbe0, line: 0xf4f4f0, yellow: 0xffc21a,
  trunk: 0x5a3a22, pine: 0x1f5e3b, pineDark: 0x174a2e, glassDark: 0x1d2742, frame: 0xf3f0e8, door: 0x5b3420,
  concrete: 0x9aa1ad, concreteDark: 0x6d7480, metal: 0x6b7a8f, brick: 0xa4453a,
};
const HOUSE_WALLS = [0xe94f37, 0xf6c90e, 0x3f88c5, 0x44bba4, 0xf08a4b, 0xa05195, 0x7bc950, 0xff7aa2, 0x8ecae6, 0xffb703, 0xe76f51, 0x2a9d8f];
const HOUSE_ROOFS = [0x7a2e1f, 0x2d3047, 0x1b4965, 0x5c3c92, 0x264653, 0x6b2737, 0x3d405b];
const APT_COLS = [0xd96c4a, 0xe8c547, 0x5aa9e6, 0x7fc8a9, 0xc97c5d, 0xb388eb, 0xf4a261, 0xe5989b, 0x90be6d, 0xc5c5d8, 0xef8354];
const WARM = [0xffd27a, 0xffc35a, 0xffe3a6, 0xffb347];
const GARL = [0xff3b3b, 0x3bff6a, 0x3b7bff, 0xffe23b, 0xff8a1f, 0xff5ad1];

// ---------- просторова сітка для колізій ----------
let QSTAMP = 1;
class SpatialHash {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  k(ix, iz) { return (ix + 2000) * 8192 + (iz + 2000); }
  insert(o) {
    const c = this.cell;
    for (let ix = Math.floor(o.minX / c); ix <= Math.floor(o.maxX / c); ix++)
      for (let iz = Math.floor(o.minZ / c); iz <= Math.floor(o.maxZ / c); iz++) {
        const key = this.k(ix, iz);
        let a = this.map.get(key);
        if (!a) { a = []; this.map.set(key, a); }
        a.push(o);
      }
  }
  query(minX, maxX, minZ, maxZ, out) {
    out.length = 0;
    const st = QSTAMP++;
    const c = this.cell;
    for (let ix = Math.floor(minX / c); ix <= Math.floor(maxX / c); ix++)
      for (let iz = Math.floor(minZ / c); iz <= Math.floor(maxZ / c); iz++) {
        const a = this.map.get(this.k(ix, iz));
        if (!a) continue;
        for (const o of a) {
          if (o._q === st || o.off) continue;
          o._q = st;
          if (o.maxX < minX || o.minX > maxX || o.maxZ < minZ || o.minZ > maxZ) continue;
          out.push(o);
        }
      }
    return out;
  }
}

// ---------- геометрія дерев (для інстансів) ----------
function pineGeo() {
  const b = new GeoBuilder();
  b.cyl(0, 0, 0, 0.22, 1.4, COL.trunk, 6);
  const layers = [[0.9, 2.4, 1.9], [1.9, 2.0, 1.55], [2.8, 1.7, 1.2], [3.6, 1.5, 0.85], [4.3, 1.3, 0.55]];
  for (const [y, h, r] of layers) {
    b.cone(0, y, 0, r, h, COL.pine, 8);
    b.prim(UNIT.cone8, 0, y + h * 0.62, 0, r * 0.62, h * 0.32, r * 0.62, COL.snow, 0.3);
  }
  return b.build();
}
function bareTreeGeo() {
  const b = new GeoBuilder();
  b.cyl(0, 0, 0, 0.2, 3.2, 0x4a3324, 6);
  const br = [[0.0, 2.0, 0.6, 0.9], [2.1, 2.4, 0.55, 0.8], [4.2, 2.7, 0.6, 0.7], [1.0, 3.0, 0.5, 0.5], [3.1, 3.2, 0.5, 0.55], [5.2, 2.2, 0.55, 0.6]];
  for (const [a, y, tilt, len] of br) {
    const L = 1.6 * len + 0.6;
    const dx = Math.sin(a) * Math.sin(tilt), dz = Math.cos(a) * Math.sin(tilt), dy = Math.cos(tilt);
    b.prim(UNIT.cyl6, dx * L / 2, y + dy * L / 2, dz * L / 2, 0.08, L, 0.08, 0x4a3324, a, tilt, 0);
    b.prim(UNIT.cyl6, dx * L / 2, y + dy * L / 2 + 0.07, dz * L / 2, 0.06, L * 0.85, 0.06, COL.snow, a, tilt, 0);
  }
  b.sphere(0, 4.0, 0, 1.1, 0x3d2a1d, 0.8);
  b.sphere(0, 4.35, 0, 0.9, COL.snow, 0.45);
  return b.build();
}
function snowmanGeo() {
  const b = new GeoBuilder();
  b.prim(UNIT.sphereHi, 0, 0.42, 0, 0.45, 0.42, 0.45, 0xffffff);
  b.prim(UNIT.sphereHi, 0, 1.05, 0, 0.33, 0.32, 0.33, 0xffffff);
  b.prim(UNIT.sphereHi, 0, 1.5, 0, 0.23, 0.22, 0.23, 0xffffff);
  b.prim(UNIT.cone8, 0, 1.5, 0.3, 0.05, 0.25, 0.05, 0xff7a00, 0, Math.PI / 2);
  b.sphere(0.08, 1.58, 0.2, 0.03, 0x111111); b.sphere(-0.08, 1.58, 0.2, 0.03, 0x111111);
  for (let i = 0; i < 3; i++) b.sphere(0, 0.95 + i * 0.12, 0.31 - Math.abs(i - 1) * 0.015, 0.035, 0x111111);
  b.cyl(0, 1.66, 0, 0.17, 0.05, 0x202020, 10); b.cyl(0, 1.7, 0, 0.12, 0.25, 0x202020, 10);
  b.prim(UNIT.torus, 0, 1.3, 0, 0.2, 0.2, 0.2, 0xd62828, 0, Math.PI / 2);
  b.prim(UNIT.cyl6, 0.38, 1.15, 0, 0.025, 0.6, 0.025, 0x4a3324, 0, 0, -1.0);
  b.prim(UNIT.cyl6, -0.38, 1.15, 0, 0.025, 0.6, 0.025, 0x4a3324, 0, 0, 1.0);
  return b.build();
}
function lampGeo() {
  const b = new GeoBuilder();
  b.cyl(0, 0, 0, 0.2, 0.5, 0x23262e, 8);
  b.cyl(0, 0, 0, 0.09, 6.4, 0x2b2f3a, 8);
  b.prim(UNIT.box, 0, 6.35, 0.75, 0.1, 0.1, 1.5, 0x2b2f3a);
  b.prim(UNIT.box, 0, 6.25, 1.45, 0.45, 0.12, 0.7, 0x2b2f3a);
  // спіральна гірлянда на стовпі — як смуги
  for (let i = 0; i < 6; i++) b.prim(UNIT.torus, 0, 1.2 + i * 0.8, 0, 0.12, 0.12, 0.12, i % 2 ? 0xd62828 : 0x2a9d4a, 0, Math.PI / 2);
  return b.build();
}
function lampHeadGeo() {
  const b = new GeoBuilder();
  b.prim(UNIT.box, 0, 6.15, 1.45, 0.38, 0.06, 0.6, 0xffffff);
  return b.build();
}
function starGeo() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.42 : 1, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false });
  g.translate(0, 0, -0.1);
  return g.index ? g.toNonIndexed() : g;
}
export const STAR = starGeo();

// ---------- матеріал гірлянд (точки, що мерехтять) ----------
export function garlandMaterial(size) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSize: { value: size }, uScale: { value: 500 }, uOn: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, uMono: { value: 0 } },
    vertexShader: `
      attribute float aSeed; attribute vec3 aColor;
      uniform float uTime; uniform float uSize; uniform float uScale; uniform float uOn; uniform vec3 uTint; uniform float uMono;
      varying vec3 vC; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.55 + 0.45 * sin(uTime * (2.0 + fract(aSeed*7.3)*3.0) + aSeed * 6.2831);
        float d = -mv.z;
        gl_PointSize = clamp(uSize * uScale / d * (0.75 + 0.5 * tw), 1.5, 48.0);
        vA = (1.0 - smoothstep(220.0, 480.0, d)) * uOn;
        vC = mix(aColor, uTint, uMono) * (1.6 + 2.6 * tw);
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vC * a * vA, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

export class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality;
    this.rng = new RNG(20261231);
    this.statics = new SpatialHash(16);
    this.potholes = []; this.potGrid = new Map();
    this.bumps = [];
    this.ice = [];
    this.builders = new Map();
    this.houses = [];
    this.lamps = [];
    this.trees = { pine: [], bare: [] };
    this.snowmen = [];
    this.garland = { pos: [], col: [], seed: [] };
    this.parkSpots = [];
    this.pedLoops = [];
    this.places = {};
    this.dynamicMeshes = [];
    this.tmpQ = [];
    this.alleys = [];
    this.losQ = [];
  }

  // ===================== висоти та поверхні =====================
  isRoadCity(x, z) {
    const ax = Math.abs(x), az = Math.abs(z);
    const rx = Math.round(x / GRID) * GRID, rz = Math.round(z / GRID) * GRID;
    if (Math.abs(rx) <= 360 && Math.abs(x - rx) < RHW && az <= 360 + RHW) return true;
    if (Math.abs(rz) <= 360 && Math.abs(z - rz) < RHW && ax <= 360 + RHW) return true;
    if (ax < RHW && az <= CITY) return true;
    if (az < RHW && ax <= CITY) return true;
    return false;
  }
  distCity(x, z) { return Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - CITY); }
  distOutRoad(x, z) {
    const ax = Math.abs(x), az = Math.abs(z);
    const qx = ax - (PERIM - PR), qz = az - (PERIM - PR);
    const out = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
    const ins = Math.min(Math.max(qx, qz), 0);
    let d = Math.abs(out + ins - PR);
    d = Math.min(d, Math.hypot(x, az - clamp(az, CITY - 4, PERIM)));
    d = Math.min(d, Math.hypot(z, ax - clamp(ax, CITY - 4, PERIM)));
    return d;
  }
  coopMask(x, z) {
    const dx = Math.max(0, Math.abs(x + 441) - 44), dz = Math.max(0, Math.abs(z - 22) - 20);
    return 1 - smoothstep(0, 28, Math.hypot(dx, dz));
  }
  inCoop(x, z) { return x > -485 && x < -397 && z > 5.5 && z < 33; }
  roadField(x, z) {
    const m = smoothstep(0, 80, this.distCity(x, z)) * (1 - this.coopMask(x, z));
    if (m <= 0) return 0;
    return m * (3.2 * Math.sin(x / 53 + 0.7) * Math.sin(z / 61 + 0.3) + 1.6 * Math.sin((x - z) / 37));
  }
  terrainFn(x, z) {
    const dc = this.distCity(x, z);
    const dr = this.distOutRoad(x, z);
    const F = this.roadField(x, z);
    let hills = (fbm(x / 150 + 3.1, z / 150 - 1.7, 4) - 0.42) * 26 + (fbm(x / 47 + 9, z / 47 - 3, 3) - 0.5) * 4;
    hills = Math.max(hills, -1.5);
    const cm = this.coopMask(x, z);
    const mh = smoothstep(9, 40, dr) * smoothstep(12, 95, dc) * (1 - cm);
    let h = F + CURB * smoothstep(6.5, 9.5, dr) * (1 - cm) + hills * mh;
    // підйом до краю світу — природна стіна з пагорбів
    const de = Math.max(Math.abs(x), Math.abs(z));
    h += smoothstep(600, 700, de) * 18;
    return h;
  }
  terrainAt(x, z) {
    const xs = this.tx, zs = this.tz;
    let i = this.findIdx(xs, x), j = this.findIdx(zs, z);
    const nx = xs.length;
    const fx = (x - xs[i]) / (xs[i + 1] - xs[i]), fz = (z - zs[j]) / (zs[j + 1] - zs[j]);
    const H = this.th;
    const h00 = H[j * nx + i], h10 = H[j * nx + i + 1], h01 = H[(j + 1) * nx + i], h11 = H[(j + 1) * nx + i + 1];
    if (fx > fz) return h00 + fx * (h10 - h00) + fz * (h11 - h10);
    return h00 + fz * (h01 - h00) + fx * (h11 - h01);
  }
  findIdx(arr, v) {
    let lo = 0, hi = arr.length - 2;
    if (v <= arr[0]) return 0;
    if (v >= arr[hi + 1]) return hi;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid] <= v) lo = mid; else hi = mid - 1; }
    return lo;
  }
  potholeAt(x, z) {
    const a = this.potGrid.get(Math.floor(x / 8) * 1000 + Math.floor(z / 8));
    if (!a) return 0;
    let d = 0;
    for (const p of a) {
      const t = Math.hypot(x - p.x, z - p.z) / p.r;
      if (t < 1) d = Math.max(d, p.d * (1 - smoothstep(0.55, 1, t)));
    }
    return d;
  }
  bumpAt(x, z) {
    for (const b of this.bumps) {
      if (b.ax === 'z') { // поперек дороги вздовж X, їдемо вздовж Z
        if (Math.abs(x - b.x) > RHW) continue;
        const u = Math.abs(z - b.z);
        if (u < 0.5) return 0.09 * Math.cos((u / 0.5) * Math.PI / 2) ** 2;
      } else {
        if (Math.abs(z - b.z) > RHW) continue;
        const u = Math.abs(x - b.x);
        if (u < 0.5) return 0.09 * Math.cos((u / 0.5) * Math.PI / 2) ** 2;
      }
    }
    return 0;
  }
  groundHeight(x, z) {
    if (Math.abs(x) <= CITY && Math.abs(z) <= CITY) {
      if (this.isRoadCity(x, z)) return this.bumpAt(x, z) - this.potholeAt(x, z);
      return CURB;
    }
    let h = this.terrainAt(x, z);
    if (this.distOutRoad(x, z) < OHW + 0.3 || this.inCoop(x, z)) h += 0.04;
    return h;
  }
  surface(x, z) {
    for (const e of this.ice) {
      const dx = (x - e.x) / e.rx, dz = (z - e.z) / e.rz;
      if (dx * dx + dz * dz < 1) return SURF.ICE;
    }
    if (Math.abs(x) <= CITY && Math.abs(z) <= CITY) {
      if (this.isRoadCity(x, z)) return SURF.ASPHALT;
      const rx = Math.round(x / GRID) * GRID, rz = Math.round(z / GRID) * GRID;
      if (Math.abs(x - rx) < BE || Math.abs(z - rz) < BE) return SURF.WALK;
      for (const p of this.paved) if (x > p[0] && x < p[1] && z > p[2] && z < p[3]) return SURF.WALK;
      return SURF.SNOW;
    }
    if (this.distOutRoad(x, z) < OHW + 0.3 || this.inCoop(x, z)) return SURF.PACKED;
    return SURF.SNOW;
  }
  normalAt(x, z, out) {
    const e = 0.3;
    const hx = this.groundHeight(x - e, z) - this.groundHeight(x + e, z);
    const hz = this.groundHeight(x, z - e) - this.groundHeight(x, z + e);
    out.set(hx, 2 * e, hz).normalize();
    return out;
  }
  // Ефективна «земля» під колесом з урахуванням його радіуса (бордюри, ями)
  wheelGround(cx, cz, fx, fz, R, out) {
    let best = -1e9, bd = 0;
    for (const s of [-0.8, -0.45, 0, 0.45, 0.8]) {
      const d = s * R;
      const h = this.groundHeight(cx + fx * d, cz + fz * d) + Math.sqrt(R * R - d * d) - R;
      if (h > best + 1e-4) { best = h; bd = d; }
    }
    const h0 = this.groundHeight(cx, cz);
    if (best - h0 > 0.015 && bd !== 0) {
      const ny = Math.sqrt(R * R - bd * bd);
      out.n.set(-fx * bd, ny, -fz * bd).normalize();
    } else this.normalAt(cx, cz, out.n);
    out.h = best;
    out.surf = this.surface(cx, cz);
    return out;
  }

  // ===================== будівельники за чанками =====================
  B(x, z, kind) {
    const ix = Math.floor((x + 720) / 120), iz = Math.floor((z + 720) / 120);
    const key = kind + ix + ',' + iz;
    let b = this.builders.get(key);
    if (!b) { b = new GeoBuilder(); b.kind = kind; this.builders.set(key, b); }
    return b;
  }
  addBox(minX, maxX, minZ, maxZ, maxY = 10, tag = null) {
    const o = { kind: 'box', minX, maxX, minZ, maxZ, minY: -1, maxY, tag };
    this.statics.insert(o);
    return o;
  }
  addCircle(x, z, r, maxY = 10, tag = null) {
    const o = { kind: 'circle', x, z, r, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: -1, maxY, tag };
    this.statics.insert(o);
    return o;
  }
  // Повернутий на кратне 90° прямокутник у світові межі
  rectBox(x, z, w, d, ry, maxY, tag) {
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
    return this.addBox(x - hx, x + hx, z - hz, z + hz, maxY, tag);
  }
  garlandLine(x0, y0, z0, x1, y1, z1, step = 0.32, sag = 0.25, colors = GARL) {
    const L = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    const n = Math.max(2, Math.round(L / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const s = Math.sin(t * Math.PI) * sag;
      this.addLight(lerp(x0, x1, t), lerp(y0, y1, t) - s, lerp(z0, z1, t), colors[i % colors.length]);
    }
  }
  addLight(x, y, z, hex) {
    const c = C(hex);
    this.garland.pos.push(x, y, z);
    this.garland.col.push(c.r, c.g, c.b);
    this.garland.seed.push(this.rng.next());
  }

  // ===================== побудова =====================
  async build(progress) {
    const step = async (p, label) => { progress && progress(p, label); await new Promise((r) => setTimeout(r, 0)); };
    this.paved = [];
    await step(0.05, 'Рельєф і сніг…');
    this.buildTerrain();
    await step(0.15, 'Дороги…');
    this.buildRoads();
    await step(0.3, 'Квартали…');
    this.buildBlocks();
    await step(0.55, 'Окраїни і ліс…');
    this.buildOutside();
    this.buildCoop();
    await step(0.7, 'Ліхтарі та дерева…');
    this.buildInstances();
    await step(0.8, 'Гірлянди…');
    this.finalize();
    this.buildGraph();
    await step(0.85, 'Майже готово…');
  }

  buildTerrain() {
    const xs = [];
    const seg = (a, b, n) => { for (let i = 0; i < n; i++) xs.push(a + (b - a) * (i / n)); };
    seg(-EDGE - 60, -CITY, 36); seg(-CITY, -12, 18); xs.push(-12, -7);
    seg(-7, 7, 2); xs.push(7, 12); seg(12, CITY, 18); seg(CITY, EDGE + 60, 36); xs.push(EDGE + 60);
    const arr = Array.from(new Set(xs.map((v) => Math.round(v * 100) / 100))).sort((a, b) => a - b);
    this.tx = arr; this.tz = arr;
    const nx = arr.length;
    const H = (this.th = new Float32Array(nx * nx));
    for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = this.terrainFn(arr[i], arr[j]);
    const pos = [], col = [], uv = [], idx = [];
    const cSnow = new THREE.Color(0xeef3ff), cShade = new THREE.Color(0xb9c6e6), tmp = new THREE.Color();
    for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) {
      const x = arr[i], z = arr[j], h = H[j * nx + i];
      pos.push(x, h, z);
      const n = fbm(x / 30, z / 30, 2);
      tmp.copy(cSnow).lerp(cShade, clamp(n * 0.9 - 0.15 + (h < 0.5 ? 0 : 0), 0, 0.6));
      col.push(tmp.r, tmp.g, tmp.b);
      uv.push(x / 14, z / 14);
    }
    for (let j = 0; j < nx - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const cx = (arr[i] + arr[i + 1]) / 2, cz = (arr[j] + arr[j + 1]) / 2;
      if (Math.abs(cx) < CITY && Math.abs(cz) < CITY) continue;
      const a = j * nx + i, b = a + 1, c = a + nx + 1, d = a + nx;
      idx.push(a, c, b, a, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.terrain);
    m.matrixAutoUpdate = false;
    this.scene.add(m);
    this.terrainMesh = m;
  }

  roadQuad(x0, x1, z0, z1, mul = 1) {
    const b = this.B((x0 + x1) / 2, (z0 + z1) / 2, 'r');
    const y = 0;
    const uv = (x, z) => [x / 9, z / 9];
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0xffffff, mul, [uv(x0, z1), uv(x1, z1), uv(x1, z0), uv(x0, z0)]);
  }
  flatQuad(b, x0, x1, z0, z1, y, color, mul = 1) {
    b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color, mul);
  }

  buildRoads() {
    const r = this.rng;
    // відрізки доріг між перехрестями та самі перехрестя
    for (const X of ROADS) {
      for (let k = 0; k < ROADS.length; k++) {
        const Z = ROADS[k];
        this.roadQuad(X - RHW, X + RHW, Z - RHW, Z + RHW);
        if (k < ROADS.length - 1) {
          const Z2 = ROADS[k + 1];
          this.roadQuad(X - RHW, X + RHW, Z + RHW, Z2 - RHW); // N-S
          this.roadQuad(Z + RHW, Z2 - RHW, X - RHW, X + RHW); // E-W (X як z)
          this.lanePaint(X, Z + RHW, Z2 - RHW, 'z');
          this.lanePaint(X, Z + RHW, Z2 - RHW, 'x');
        }
        // зебри
        for (const sgn of [-1, 1]) {
          this.zebra(X, Z + sgn * (RHW + 2.2), 'z');
          this.zebra(Z + sgn * (RHW + 2.2), X, 'x');
        }
      }
    }
    // виїзди з міста (спиці) в межах тротуарного кільця
    for (const s of [-1, 1]) {
      this.roadQuad(-RHW, RHW, Math.min(s * 367, s * CITY), Math.max(s * 367, s * CITY));
      this.roadQuad(Math.min(s * 367, s * CITY), Math.max(s * 367, s * CITY), -RHW, RHW);
    }
    // ями
    for (let i = 0; i < 170; i++) {
      const alongX = r.chance(0.5);
      const line = r.pick(ROADS);
      let t = r.range(-360, 360);
      const off = r.range(-RHW + 0.8, RHW - 0.8);
      const x = alongX ? t : line + off, z = alongX ? line + off : t;
      if (!this.isRoadCity(x, z)) continue;
      const p = { x, z, r: r.range(0.35, 0.85), d: r.range(0.05, 0.1) };
      this.potholes.push(p);
      for (let gx = Math.floor((x - p.r) / 8); gx <= Math.floor((x + p.r) / 8); gx++)
        for (let gz = Math.floor((z - p.r) / 8); gz <= Math.floor((z + p.r) / 8); gz++) {
          const key = gx * 1000 + gz;
          if (!this.potGrid.has(key)) this.potGrid.set(key, []);
          this.potGrid.get(key).push(p);
        }
      const b = this.B(x, z, 's');
      b.prim(UNIT.cyl12, x, 0.004, z, p.r, 0.01, p.r * r.range(0.75, 1), 0x1b1e27, r.range(0, 3));
      b.prim(UNIT.cyl12, x, 0.005, z, p.r * 0.7, 0.012, p.r * 0.6, 0x101218, r.range(0, 3));
    }
    // лежачі поліцейські: ax 'z' — дорога вздовж Z на x=a, горб на z=c; ax 'x' — дорога вздовж X на z=c, горб на x=a
    const bumps = [[0, -60, 'z'], [120, -60, 'z'], [60, 0, 'x'], [60, -120, 'x'], [180, 120, 'x'], [240, 180, 'z'], [-180, 120, 'x'], [-90, 0, 'x'], [-240, -200, 'z'], [300, -240, 'x'], [-360, 60, 'z']];
    for (const [a, c, ax] of bumps) {
      const bb = { x: a, z: c, ax };
      this.bumps.push(bb);
      const b = this.B(a, c, 's');
      for (let k = -7; k < 7; k++) {
        const col = (k & 1) ? 0x151515 : COL.yellow;
        if (ax === 'z') b.prim(UNIT.cyl12, a + k + 0.5, 0, c, 0.09, 1, 0.5, col, 0, 0, Math.PI / 2);
        else b.prim(UNIT.cyl12, a, 0, c + k + 0.5, 0.5, 1, 0.09, col, 0, Math.PI / 2, 0);
      }
    }
  }
  lanePaint(fixed, a, b, axis) {
    const bd = this.B(axis === 'z' ? fixed : (a + b) / 2, axis === 'z' ? (a + b) / 2 : fixed, 's');
    for (let t = a + 3; t < b - 3; t += 6) {
      if (axis === 'z') this.flatQuad(bd, fixed - 0.09, fixed + 0.09, t, t + 3, 0.012, COL.line);
      else this.flatQuad(bd, t, t + 3, fixed - 0.09, fixed + 0.09, 0.012, COL.line);
    }
    // лінії паркування біля бордюрів
    for (const s of [-1, 1]) {
      const o = fixed + s * (RHW - 3.4);
      if (axis === 'z') this.flatQuad(bd, o - 0.06, o + 0.06, a + 2, b - 2, 0.011, 0xd8d8d0, 0.8);
      else this.flatQuad(bd, a + 2, b - 2, o - 0.06, o + 0.06, 0.011, 0xd8d8d0, 0.8);
    }
  }
  zebra(x, z, axis) {
    const b = this.B(x, z, 's');
    for (let k = -RHW + 0.8; k < RHW - 0.6; k += 1.25) {
      if (axis === 'z') this.flatQuad(b, x + k, x + k + 0.6, z - 1.5, z + 1.5, 0.012, COL.line);
      else this.flatQuad(b, x - 1.5, x + 1.5, z + k, z + k + 0.6, 0.012, COL.line);
    }
  }

  // Плита кварталу: тротуар + сніг, з бордюром
  slab(cx, cz, inner = COL.snow, paved = false) {
    const h = 60 - RHW;
    const b = this.B(cx, cz, 's');
    b.block(cx, -0.4, cz, h * 2, 0.4 + CURB, h * 2, COL.walk);
    // бордюрний камінь
    for (const [x, z, w, d] of [[cx, cz - h + 0.15, h * 2, 0.3], [cx, cz + h - 0.15, h * 2, 0.3], [cx - h + 0.15, cz, 0.3, h * 2], [cx + h - 0.15, cz, 0.3, h * 2]])
      b.block(x, -0.4, z, w, 0.41 + CURB, d, COL.curb);
    const ih = 60 - BE;
    b.block(cx, CURB - 0.03, cz, ih * 2, 0.035, ih * 2, paved ? COL.plaza : inner);
    if (paved) this.paved.push([cx - ih, cx + ih, cz - ih, cz + ih]);
    this.pedLoops.push({ cx, cz, hs: 60 - 9 });
  }

  buildBlocks() {
    const r = this.rng;
    // зовнішнє тротуарне кільце міста
    for (const s of [-1, 1]) {
      for (const [a0, a1] of [[-CITY, -RHW], [RHW, CITY]]) {
        const b1 = this.B(s * 369, (a0 + a1) / 2, 's');
        b1.block(s * 369, -0.4, (a0 + a1) / 2, 4, 0.4 + CURB, a1 - a0, COL.walk);
        const b2 = this.B((a0 + a1) / 2, s * 369, 's');
        b2.block((a0 + a1) / 2, -0.4, s * 369, a1 - a0, 0.4 + CURB, 4, COL.walk);
      }
    }
    for (let bi = 0; bi < 6; bi++) for (let bj = 0; bj < 6; bj++) {
      const cx = -300 + 120 * bi, cz = -300 + 120 * bj;
      const ring = Math.max(Math.abs(bi - 2.5), Math.abs(bj - 2.5));
      const key = bi + ',' + bj;
      if (key === '3,2') { this.slab(cx, cz, COL.snow, true); this.blockSquare(cx, cz); continue; }
      if (key === '2,2') { this.slab(cx, cz, COL.snow, false); this.blockMall(cx, cz); continue; }
      if (key === '2,3' || key === '3,3') { this.slab(cx, cz, COL.snow, true); this.blockShops(cx, cz, 0.6); continue; }
      if (key === '4,4') { this.slab(cx, cz); this.blockPark(cx, cz); continue; }
      if (key === '1,4') { this.slab(cx, cz); this.blockHospital(cx, cz); continue; }
      if (key === '4,1') { this.slab(cx, cz); this.blockPolice(cx, cz); continue; }
      if (ALLEY_BLOCKS.has(key)) { this.slab(cx, cz, COL.snow, false); this.blockAlleys(cx, cz, bi * 7 + bj); continue; }
      if (ring < 2) {
        this.slab(cx, cz, COL.snow, false);
        const t = r.pick(['slabs', 'towers', 'shops', 'slabs', 'lshape']);
        if (t === 'shops') { this.paved.push([cx - 49, cx + 49, cz - 49, cz + 49]); this.blockShops(cx, cz, 0.35); }
        else this.blockApartments(cx, cz, t);
        continue;
      }
      this.slab(cx, cz);
      this.blockHouses(cx, cz, key === '0,3');
    }
    this.streetFurniture();
  }

  // ---------- житлові квартали з приватними будинками ----------
  blockHouses(cx, cz, grandpa) {
    const r = this.rng;
    const P = 98 / 3;
    for (let pi = 0; pi < 3; pi++) for (let pj = 0; pj < 3; pj++) {
      const px = cx + (pi - 1) * P, pz = cz + (pj - 1) * P;
      if (pi === 1 && pj === 1) { this.courtyard(px, pz, P); continue; }
      let dirs = [];
      if (pi === 0) dirs.push(3); if (pi === 2) dirs.push(1); if (pj === 0) dirs.push(2); if (pj === 2) dirs.push(0);
      let dir = r.pick(dirs);
      const isGrandpa = grandpa && pi === 0 && pj === 0;
      if (isGrandpa) dir = 2;
      this.house(px, pz, P, dir, isGrandpa);
    }
  }
  house(px, pz, P, dir, grandpa) {
    const r = this.rng;
    const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][dir];
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const T = (lx, lz) => [px + lx * cs + lz * sn, pz - lx * sn + lz * cs];
    const w = grandpa ? 12 : r.range(9, 13), d = grandpa ? 9 : r.range(8, 10);
    const two = !grandpa && r.chance(0.35);
    const wallH = two ? 6 : r.range(3.2, 3.6);
    const roofH = r.range(2.4, 3.4);
    const wall = grandpa ? 0x8a5a2b : r.pick(HOUSE_WALLS);
    const roofC = grandpa ? 0x2f6b3a : r.pick(HOUSE_ROOFS);
    const front = P / 2 - 7.5;
    const hz = front - d / 2;
    const [hx, hzw] = T(0, hz);
    const b = this.B(hx, hzw, 's'), e = this.B(hx, hzw, 'e');
    const y0 = CURB;
    b.prim(UNIT.box, hx, y0 + 0.12, hzw, w + 0.3, 0.5, d + 0.3, 0x6b6f7a, ry);
    b.prim(UNIT.box, hx, y0 + wallH / 2 + 0.3, hzw, w, wallH, d, wall, ry);
    if (grandpa) for (let k = 0; k < 9; k++) {
      const [lx, lz] = T(0, hz + d / 2 + 0.02);
      b.prim(UNIT.box, lx, y0 + 0.6 + k * 0.36, lz, w + 0.04, 0.05, 0.06, 0x5e3a1a, ry);
    }
    const ry0 = y0 + wallH + 0.3;
    b.roof(hx, ry0, hzw, w + 0.9, d + 0.9, roofH, wall, ry, roofC);
    b.roof(hx, ry0 + 0.14, hzw, w + 0.6, d + 1.05, roofH, COL.snow, ry, COL.snow);
    // димар
    const [chx, chz] = T(w * 0.27, hz - d * 0.15);
    b.prim(UNIT.box, chx, ry0 + roofH * 0.55, chz, 0.7, roofH * 0.9, 0.7, COL.brick, ry);
    b.prim(UNIT.box, chx, ry0 + roofH * 1.02, chz, 0.85, 0.15, 0.85, COL.snow, ry);
    // двері
    const doorX = grandpa ? 0 : r.pick([-w * 0.25, 0, w * 0.25]);
    const fz = hz + d / 2;
    const P3 = (lx, ly, lz, sx, sy, sz, col, bb = b, mul = 1) => { const [x, z] = T(lx, lz); bb.prim(UNIT.box, x, ly, z, sx, sy, sz, col, ry, 0, 0, mul); };
    P3(doorX, y0 + 1.35, fz + 0.04, 1.3, 2.3, 0.1, COL.frame);
    P3(doorX, y0 + 1.3, fz + 0.08, 1.0, 2.1, 0.1, grandpa ? 0x3a2414 : COL.door);
    P3(doorX, y0 + 0.2, fz + 0.7, 1.8, 0.25, 1.2, 0x8b919c);
    P3(doorX, y0 + 2.75, fz + 0.12, 0.3, 0.2, 0.15, 0xffe0a0, e, 3.0);
    // вінок
    { const [x, z] = T(doorX, fz + 0.16); b.prim(UNIT.torus, x, y0 + 1.75, z, 0.3, 0.3, 0.3, 0x1f7a3a, ry); b.sphere(x, y0 + 1.45, z, 0.08, 0xd62828); }
    // вікна
    const floors = two ? 2 : 1;
    const xsF = [];
    for (let lx = -w / 2 + 1.4; lx <= w / 2 - 1.2; lx += 2.4) if (Math.abs(lx - doorX) > 1.5) xsF.push(lx);
    for (let f = 0; f < floors; f++) {
      const wy = y0 + 0.3 + 1.7 + f * 3;
      for (const lx of xsF) this.houseWindow(T, ry, lx, wy, fz, b, e);
      if (f === 1) this.houseWindow(T, ry, doorX, wy, fz, b, e);
      for (const sd of [-1, 1]) {
        const lz = hz;
        const [x, z] = T(sd * (w / 2 + 0.02), lz);
        b.prim(UNIT.box, x, wy, z, 0.1, 1.5, 1.3, COL.frame, ry);
        const lit = r.chance(0.7);
        const [x2, z2] = T(sd * (w / 2 + 0.06), lz);
        (lit ? e : b).prim(UNIT.box, x2, wy, z2, 0.06, 1.25, 1.05, lit ? r.pick(WARM) : COL.glassDark, ry, 0, 0, lit ? 2.2 : 1);
      }
    }
    // гірлянда під дахом
    const g0 = T(-w / 2 - 0.4, fz + 0.45), g1 = T(w / 2 + 0.4, fz + 0.45);
    this.garlandLine(g0[0], ry0 + 0.02, g0[1], g1[0], ry0 + 0.02, g1[1], 0.32, 0.22, grandpa ? [0xffd27a] : GARL);
    if (r.chance(0.5) || grandpa) {
      const a = T(-w / 2 - 0.45, fz + 0.45), top = T(-w / 2 - 0.45, hz), a2 = T(w / 2 + 0.45, fz + 0.45), top2 = T(w / 2 + 0.45, hz);
      this.garlandLine(a[0], ry0, a[1], top[0], ry0 + roofH, top[1], 0.32, 0.05);
      this.garlandLine(a2[0], ry0, a2[1], top2[0], ry0 + roofH, top2[1], 0.32, 0.05);
    }
    this.rectBox(hx, hzw, w + 0.3, d + 0.3, ry, wallH + roofH, 'house');
    // паркан із хвірткою
    const fenceZ = P / 2 - 0.4;
    const fenceCol = r.pick([0x8a5a2b, 0xf0f0f0, 0x2a6b3a, 0x7a2e1f]);
    const gate = doorX;
    const segs = [[-P / 2 + 0.5, gate - 1.6], [gate + 1.6, P / 2 - 0.5]];
    for (const [a, c] of segs) {
      if (c - a < 1) continue;
      const mid = (a + c) / 2;
      const [x, z] = T(mid, fenceZ);
      b.prim(UNIT.box, x, y0 + 0.45, z, c - a, 0.1, 0.08, fenceCol, ry);
      b.prim(UNIT.box, x, y0 + 0.85, z, c - a, 0.1, 0.08, fenceCol, ry);
      for (let t = a; t <= c + 0.01; t += 1.25) { const [x1, z1] = T(t, fenceZ); b.prim(UNIT.box, x1, y0 + 0.55, z1, 0.12, 1.1, 0.12, fenceCol, ry); }
      this.rectBox(x, z, c - a, 0.3, ry, 1.2, 'fence');
    }
    // доріжка від хвіртки до ганку
    {
      const len = fenceZ - (fz + 1.3);
      const [x, z] = T(doorX, fz + 1.3 + len / 2);
      b.prim(UNIT.box, x, y0 + 0.005, z, 1.6, 0.02, len, 0xc7cfdd, ry);
    }
    // ялинка в дворі
    if (grandpa || r.chance(0.55)) {
      const [tx, tz] = T(-doorX >= 0 ? -w * 0.5 - 2.5 : w * 0.5 + 2.5, fz + 3);
      const s = r.range(0.45, 0.6);
      this.trees.pine.push({ x: tx, z: tz, s, rot: r.range(0, 6) });
      this.decorateTree(tx, CURB, tz, s);
      this.addCircle(tx, tz, 0.5, 3, 'tree');
    } else if (r.chance(0.6)) {
      const [sx, sz] = T(r.pick([-1, 1]) * (w * 0.5 + 3), fz + 4);
      this.snowmen.push({ x: sx, z: sz, rot: ry + r.range(-0.5, 0.5) });
    }
    const facing = [[0, 1], [1, 0], [0, -1], [-1, 0]][dir];
    const [dxw, dzw] = T(doorX, fz + 1);
    const ringX = px + facing[0] * (P / 2 + 2.0) + (dxw - px) * Math.abs(facing[1]);
    const ringZ = pz + facing[1] * (P / 2 + 2.0) + (dzw - pz) * Math.abs(facing[0]);
    const h = { x: hx, z: hzw, ry, dir, door: { x: dxw, z: dzw }, ring: { x: ringX, z: ringZ }, grandpa, w, d };
    this.houses.push(h);
    if (grandpa) {
      this.places.grandpa = h;
    }
  }
  houseWindow(T, ry, lx, wy, fz, b, e) {
    const r = this.rng;
    const [x, z] = T(lx, fz + 0.03);
    b.prim(UNIT.box, x, wy, z, 1.45, 1.6, 0.1, COL.frame, ry);
    const lit = r.chance(0.72);
    const [x2, z2] = T(lx, fz + 0.07);
    (lit ? e : b).prim(UNIT.box, x2, wy, z2, 1.2, 1.32, 0.06, lit ? r.pick(WARM) : COL.glassDark, ry, 0, 0, lit ? 2.3 : 1);
    const [x3, z3] = T(lx, fz + 0.11);
    b.prim(UNIT.box, x3, wy, z3, 0.08, 1.32, 0.04, COL.frame, ry);
    b.prim(UNIT.box, x3, wy + 0.1, z3, 1.2, 0.08, 0.04, COL.frame, ry);
    const [x4, z4] = T(lx, fz + 0.2);
    b.prim(UNIT.box, x4, wy - 0.85, z4, 1.6, 0.1, 0.3, COL.snow, ry);
  }
  decorateTree(x, y, z, s) {
    const r = this.rng;
    const H = 4.6 * s, R0 = 2.0 * s;
    const turns = 5, n = Math.round(80 * s + 30);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = t * Math.PI * 2 * turns;
      const rad = (1 - t) * R0 + 0.15;
      this.addLight(x + Math.cos(a) * rad, y + 1.0 * s + t * H, z + Math.sin(a) * rad, GARL[i % GARL.length]);
    }
    const e = this.B(x, z, 'e');
    e.prim(STAR, x, y + 5.9 * s, z, 0.35 * s / 0.5, 0.35 * s / 0.5, 0.35, 0xffd54a, r.range(0, 3), 0, 0, 3.5);
  }
  courtyard(px, pz, P) {
    const r = this.rng;
    for (let i = 0; i < 4; i++) {
      const x = px + r.range(-P / 2 + 4, P / 2 - 4), z = pz + r.range(-P / 2 + 4, P / 2 - 4);
      if (r.chance(0.5)) { this.trees.pine.push({ x, z, s: r.range(0.8, 1.3), rot: r.range(0, 6) }); this.addCircle(x, z, 0.5, 6, 'tree'); }
      else { this.trees.bare.push({ x, z, s: r.range(0.9, 1.3), rot: r.range(0, 6) }); this.addCircle(x, z, 0.35, 6, 'tree'); }
    }
    this.snowmen.push({ x: px + r.range(-5, 5), z: pz + r.range(-5, 5), rot: r.range(0, 6) });
    // дитячий майданчик: гірка
    const b = this.B(px, pz, 's');
    b.block(px + 6, CURB, pz - 6, 0.15, 2.2, 0.15, 0xd62828);
    b.block(px + 7, CURB, pz - 6, 0.15, 2.2, 0.15, 0xd62828);
    b.block(px + 6.5, CURB + 2.1, pz - 6, 1.2, 0.12, 1.2, 0x1e5bd8);
    b.prim(UNIT.box, px + 6.5, CURB + 1.1, pz - 4.2, 0.9, 0.08, 3.4, 0xf6c90e, 0, -0.62);
    this.addBox(px + 5.8, px + 7.2, pz - 6.6, pz - 2.6, 2.4, 'play');
  }

  // ---------- багатоповерхівки ----------
  facadeBox(x, y0, z, w, d, H, color, ry, uo, vo) {
    const f = this.B(x, z, 'f');
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const hw = w / 2, hd = d / 2;
    const P = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    const cor = [P(-hw, hd), P(hw, hd), P(hw, -hd), P(-hw, -hd)];
    const U = 25.6, V = 24;
    for (let i = 0; i < 4; i++) {
      const a = cor[i], b = cor[(i + 1) % 4];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u0 = uo + i * 0.375, u1 = u0 + L / U, v0 = vo, v1 = vo + H / V;
      f.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y0 + H, b[1]], [a[0], y0 + H, a[1]], color, 1, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
    }
  }
  apartment(x, z, w, d, floors, ry, opts = {}) {
    const r = this.rng;
    const color = opts.color ?? r.pick(APT_COLS);
    const H = floors * 3;
    const y0 = CURB;
    this.facadeBox(x, y0, z, w, d, H, color, ry, r.int(0, 7) / 8, r.int(0, 7) / 8);
    const b = this.B(x, z, 's'), e = this.B(x, z, 'e');
    b.prim(UNIT.box, x, y0 + H + 0.2, z, w + 0.3, 0.45, d + 0.3, 0x50586a, ry);
    b.prim(UNIT.box, x, y0 + H + 0.47, z, w - 0.2, 0.12, d - 0.2, COL.snow, ry);
    b.prim(UNIT.box, x, y0 + 0.15, z, w + 0.2, 0.3, d + 0.2, 0x5a6070, ry);
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const T = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    // під'їзди на фасаді +z
    const n = Math.max(1, Math.floor(w / 22));
    for (let i = 0; i < n; i++) {
      const lx = -w / 2 + (i + 0.5) * (w / n);
      const [dx, dz] = T(lx, d / 2 + 0.06);
      b.prim(UNIT.box, dx, y0 + 1.1, dz, 1.6, 2.2, 0.12, 0x3b2a22, ry);
      const [cx2, cz2] = T(lx, d / 2 + 0.8);
      b.prim(UNIT.box, cx2, y0 + 2.6, cz2, 2.6, 0.18, 1.6, 0x3d4454, ry);
      b.prim(UNIT.box, cx2, y0 + 2.74, cz2, 2.5, 0.1, 1.5, COL.snow, ry);
      const [lx2, lz2] = T(lx, d / 2 + 0.25);
      e.prim(UNIT.box, lx2, y0 + 2.4, lz2, 0.5, 0.12, 0.2, 0xffe3a6, ry, 0, 0, 3);
    }
    // гірлянди на дахах деяких будинків
    if (r.chance(0.5)) {
      const a = T(-w / 2, d / 2 + 0.2), c = T(w / 2, d / 2 + 0.2);
      this.garlandLine(a[0], y0 + H + 0.5, a[1], c[0], y0 + H + 0.5, c[1], 0.5, 0.05, r.chance(0.5) ? [0xffd27a] : GARL);
    }
    this.rectBox(x, z, w + 0.3, d + 0.3, ry, H, 'apt');
  }
  blockApartments(cx, cz, t) {
    const r = this.rng;
    if (t === 'slabs') {
      const f1 = r.int(5, 9), f2 = r.int(5, 9);
      this.apartment(cx, cz + 34, 76, 13, f1, Math.PI);
      this.apartment(cx, cz - 34, 76, 13, f2, 0);
    }
    if (t === 'lshape') {
      this.apartment(cx - 33, cz + 2, 76, 13, r.int(6, 9), -Math.PI / 2);
      this.apartment(cx + 8, cz + 34, 50, 13, r.int(5, 9), Math.PI);
    }
    if (t === 'towers') {
      for (const [ox, oz] of [[-24, -24], [24, -24], [-24, 24], [24, 24]]) {
        this.apartment(cx + ox, cz + oz, 22, 20, r.int(9, 14), oz < 0 ? 0 : Math.PI);
      }
    }
    // двір: дерева, сніговик
    for (let i = 0; i < 6; i++) {
      const x = cx + r.range(-14, 14), z = cz + r.range(-14, 14);
      this.trees.bare.push({ x, z, s: r.range(0.9, 1.4), rot: r.range(0, 6) });
      this.addCircle(x, z, 0.35, 6, 'tree');
    }
    this.snowmen.push({ x: cx + r.range(-8, 8), z: cz + r.range(-8, 8), rot: r.range(0, 6) });
  }

  // ---------- магазини ----------
  shop(x, z, w, d, ry, name, upper) {
    const r = this.rng;
    const b = this.B(x, z, 's'), e = this.B(x, z, 'e'), g = this.B(x, z, 'g');
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const T = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    const y0 = CURB, h = 4.6;
    const col = r.pick(APT_COLS);
    b.prim(UNIT.box, x, y0 + h / 2, z, w, h, d, col, ry);
    // вітрина
    const [vx, vz] = T(0, d / 2 + 0.03);
    b.prim(UNIT.box, vx, y0 + 1.75, vz, w - 1.4, 2.8, 0.1, 0x111319, ry);
    const [vx2, vz2] = T(0, d / 2 + 0.07);
    e.prim(UNIT.box, vx2, y0 + 1.75, vz2, w - 1.8, 2.5, 0.05, r.pick([0xfff1d0, 0xffe0b0, 0xdff3ff, 0xffd7ef]), ry, 0, 0, 1.7);
    for (let k = -w / 2 + 2.5; k < w / 2 - 2; k += 2.6) { const [mx, mz] = T(k, d / 2 + 0.1); b.prim(UNIT.box, mx, y0 + 1.75, mz, 0.1, 2.5, 0.05, 0x111319, ry); }
    // маркіза
    const stripes = Math.floor((w - 0.6) / 0.8);
    for (let k = 0; k < stripes; k++) {
      const lx = -w / 2 + 0.3 + (k + 0.5) * ((w - 0.6) / stripes);
      const [ax, az] = T(lx, d / 2 + 0.75);
      b.prim(UNIT.box, ax, y0 + 3.35, az, (w - 0.6) / stripes, 0.08, 1.6, k % 2 ? 0xffffff : r.pick([0xd62828, 0x1e5bd8, 0x12a150, 0xf08a00]), ry, -0.35);
    }
    // вивіска
    const uv = signUV(name);
    const sw = Math.min(w - 1, 9), sh = sw / 4;
    const [sx, sz] = T(0, d / 2 + 0.12);
    const yb = y0 + 3.75;
    const L = (lx) => T(lx, d / 2 + 0.12);
    const p0 = L(-sw / 2), p1 = L(sw / 2);
    g.quad([p0[0], yb, p0[1]], [p1[0], yb, p1[1]], [p1[0], yb + sh, p1[1]], [p0[0], yb + sh, p0[1]], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    b.prim(UNIT.box, sx, yb + sh / 2, sz - 0.03 * 0, sw + 0.3, sh + 0.3, 0.08, 0x0b0b12, ry);
    // поверхи над магазином
    if (upper > 0) {
      const H = upper * 3;
      this.facadeBox(x, y0 + h, z, w, d, H, r.pick(APT_COLS), ry, r.int(0, 7) / 8, r.int(0, 7) / 8);
      b.prim(UNIT.box, x, y0 + h + H + 0.2, z, w + 0.3, 0.4, d + 0.3, 0x50586a, ry);
      b.prim(UNIT.box, x, y0 + h + H + 0.45, z, w - 0.2, 0.12, d - 0.2, COL.snow, ry);
    } else {
      b.prim(UNIT.box, x, y0 + h + 0.15, z, w + 0.2, 0.3, d + 0.2, 0x50586a, ry);
      b.prim(UNIT.box, x, y0 + h + 0.35, z, w - 0.2, 0.1, d - 0.2, COL.snow, ry);
    }
    // гірлянда на маркізі
    const a = T(-w / 2 + 0.3, d / 2 + 1.5), c = T(w / 2 - 0.3, d / 2 + 1.5);
    this.garlandLine(a[0], y0 + 3.05, a[1], c[0], y0 + 3.05, c[1], 0.35, 0.18);
    this.rectBox(x, z, w, d, ry, h + upper * 3, 'shop');
  }
  blockShops(cx, cz, upperChance) {
    const r = this.rng;
    const names = this.shopNames || (this.shopNames = []);
    const nextName = () => {
      const all = ['БУТІК «ЗІРКА»', 'ПЕКАРНЯ «ПАМПУШКА»', "КАВ'ЯРНЯ «КАКАО»", 'ІГРАШКИ «ВЕДМЕДИК»', 'АПТЕКА «БУДЬ ЗДОРОВ»', 'КВІТИ «МІМОЗА»',
        'ЕЛЕКТРОНІКА «ВОЛЬТ»', 'КНИГАРНЯ «ЛІТЕРА»', 'ВЗУТТЯ «КРОК»', 'ПІЦЕРІЯ «СИРНА»', 'СОЛОДОЩІ «ЛЕДЯНИК»', 'ПОДАРУНКИ', 'ОВОЧІ Й ФРУКТИ',
        'ЮВЕЛІР «ПЕРЛИНА»', 'СПОРТ «ГОЛ»', 'ЗООМАГАЗИН «ХВІСТ»', 'ПЕРУКАРНЯ', 'БАНК «ГРИВНЯ»', 'ВАРЕНИЧНА «МАКІТРА»', 'ШАУРМА'];
      names.idx = ((names.idx ?? r.int(0, 19)) + 1) % all.length;
      return all[names.idx];
    };
    const sides = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let s = 0; s < 4; s++) {
      const [fx, fz] = sides[s];
      const ry = [0, Math.PI / 2, Math.PI, -Math.PI / 2][s];
      const span = s % 2 === 0 ? [-49, 49] : [-35, 35];
      let t = span[0];
      while (t < span[1] - 8) {
        const w = Math.min(r.range(11, 17), span[1] - t);
        const lx = t + w / 2;
        const x = cx + (fx !== 0 ? fx * 42 : lx), z = cz + (fz !== 0 ? fz * 42 : lx);
        const up = r.chance(upperChance) ? r.int(1, 4) : 0;
        this.shop(x, z, w - 0.2, 14, ry, nextName(), up);
        t += w;
      }
    }
    // ялинка-скверик у дворі
    this.trees.pine.push({ x: cx, z: cz, s: 1.6, rot: 0 });
    this.decorateTree(cx, CURB, cz, 1.6);
    this.addCircle(cx, cz, 1.2, 8, 'tree');
    this.benches(cx, cz, 10);
  }
  benches(cx, cz, rad) {
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      const x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      const b = this.B(x, z, 's');
      const ry = -a + Math.PI / 2;
      b.prim(UNIT.box, x, CURB + 0.45, z, 1.8, 0.08, 0.5, 0x8a5a2b, ry);
      b.prim(UNIT.box, x, CURB + 0.2, z, 1.6, 0.4, 0.08, 0x2b2f3a, ry);
      b.prim(UNIT.box, x, CURB + 0.52, z, 1.8, 0.05, 0.45, COL.snow, ry);
      this.addCircle(x, z, 0.8, 0.6, 'bench');
    }
  }

  // ---------- особливі квартали ----------
  blockSquare(cx, cz) {
    const b = this.B(cx, cz, 's'), e = this.B(cx, cz, 'e'), g = this.B(cx, cz, 'g');
    // велика ялинка
    b.cyl(cx, CURB, cz, 9, 0.5, 0x8d97aa, 16);
    b.cyl(cx, CURB + 0.5, cz, 8.4, 0.05, COL.snow, 16);
    b.cyl(cx, CURB, cz, 0.9, 3.5, COL.trunk, 8);
    const layers = 8;
    for (let i = 0; i < layers; i++) {
      const t = i / layers;
      const R = 7.2 * (1 - t) + 1.0, y = CURB + 2.6 + t * 18.5, h = 5.5 - t * 2.5;
      b.cone(cx, y, cz, R, h, i % 2 ? COL.pine : COL.pineDark, 12);
      b.prim(UNIT.cone12, cx, y + h * 0.62, cz, R * 0.55, h * 0.3, R * 0.55, COL.snow);
    }
    const r = this.rng;
    for (let i = 0; i < 110; i++) {
      const t = r.range(0.02, 0.92);
      const R = (7.2 * (1 - t) + 0.9) * 0.97;
      const a = r.range(0, Math.PI * 2);
      b.sphere(cx + Math.cos(a) * R, CURB + 2.8 + t * 19, cz + Math.sin(a) * R, r.range(0.22, 0.38), r.pick([0xd62828, 0xffc21a, 0x1e5bd8, 0xe0e0f0, 0xb01fd6]));
    }
    const n = 1200;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const a = t * Math.PI * 2 * 11;
      const R = 7.2 * (1 - t) + 1.1;
      this.addLight(cx + Math.cos(a) * R, CURB + 2.5 + t * 19.5, cz + Math.sin(a) * R, GARL[i % GARL.length]);
    }
    e.prim(STAR, cx, CURB + 23.6, cz, 1.6, 1.6, 1.4, 0xffd54a, 0, 0, 0, 4);
    e.prim(STAR, cx, CURB + 23.6, cz, 1.6, 1.6, 1.4, 0xffd54a, Math.PI / 2, 0, 0, 4);
    this.addCircle(cx, cz, 9.2, 30, 'bigtree');
    this.places.square = { x: cx, z: cz };
    // ковзанка
    const rx = cx, rz = cz + 30;
    b.prim(UNIT.cyl16, rx, CURB + 0.012, rz, 15, 0.03, 8, 0xcfeaff);
    this.ice.push({ x: rx, z: rz, rx: 15, rz: 8 });
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const x = rx + Math.cos(a) * 15.3, z = rz + Math.sin(a) * 8.3;
      b.block(x, CURB, z, 0.25, 0.6, 0.25, i % 2 ? 0xd62828 : 0xffffff);
      this.addLight(x, CURB + 0.75, z, i % 2 ? 0xffd27a : 0x9fd8ff);
    }
    this.places.rink = { x: rx, z: rz, rx: 14, rz: 7 };
    // ярмарок
    for (let i = 0; i < 6; i++) {
      const x = cx - 32 + i * 12.8, z = cz - 38;
      b.block(x, CURB, z, 4, 2.6, 3, 0x8a5a2b);
      b.roof(x, CURB + 2.6, z, 4.6, 3.6, 1.3, 0x8a5a2b, 0, 0xd62828);
      b.roof(x, CURB + 2.72, z, 4.4, 3.8, 1.3, COL.snow, 0, COL.snow);
      e.prim(UNIT.box, x, CURB + 1.3, z + 1.52, 3.2, 1.0, 0.05, r.pick(WARM), 0, 0, 0, 1.8);
      b.block(x, CURB, z + 1.7, 3.6, 1.0, 0.5, 0x6b4423);
      this.garlandLine(x - 2.3, CURB + 2.6, z + 1.85, x + 2.3, CURB + 2.6, z + 1.85, 0.25, 0.2);
      this.addBox(x - 2.2, x + 2.2, z - 1.7, z + 2.1, 3.5, 'stall');
    }
    // арка «З НОВИМ РОКОМ!»
    const az = cz + 48, uv = signUV('З НОВИМ РОКОМ!');
    for (const sx of [-7, 7]) { b.block(cx + sx, CURB, az, 0.5, 6, 0.5, 0x2b2f3a); this.addCircle(cx + sx, az, 0.35, 6, 'pole'); }
    g.quad([cx + 6, CURB + 5.2, az + 0.05], [cx - 6, CURB + 5.2, az + 0.05], [cx - 6, CURB + 8.2, az + 0.05], [cx + 6, CURB + 8.2, az + 0.05], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    g.quad([cx - 6, CURB + 5.2, az - 0.05], [cx + 6, CURB + 5.2, az - 0.05], [cx + 6, CURB + 8.2, az - 0.05], [cx - 6, CURB + 8.2, az - 0.05], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    this.garlandLine(cx - 7, CURB + 8.4, az, cx + 7, CURB + 8.4, az, 0.25, 0.05);
    this.garlandLine(cx - 7, CURB + 5.0, az, cx + 7, CURB + 5.0, az, 0.25, 0.05);
    this.benches(cx - 30, cz + 10, 4);
    this.benches(cx + 30, cz + 10, 4);
    for (const [sx, sz] of [[-38, -20], [38, -20], [-38, 30], [38, 30]]) this.snowmen.push({ x: cx + sx, z: cz + sz, rot: r.range(0, 6) });
  }
  blockMall(cx, cz) {
    const b = this.B(cx, cz, 's'), e = this.B(cx, cz, 'e'), g = this.B(cx, cz, 'g');
    const mx = cx, mz = cz + 28, w = 66, d = 34, h = 9.5;
    b.block(mx, CURB, mz, w, h, d, 0xdfe4ee);
    b.block(mx, CURB + h, mz, w + 0.4, 0.5, d + 0.4, 0x3d4454);
    b.block(mx, CURB + h + 0.5, mz, w - 0.4, 0.12, d - 0.4, COL.snow);
    b.block(mx, CURB + 6.4, mz - d / 2 - 0.1, w + 0.2, 1.2, 0.3, 0xe8262b);
    e.block(mx, CURB + 0.3, mz - d / 2 - 0.05, w - 4, 5.4, 0.1, 0xfff1d0, 0, 1.6);
    for (let k = -w / 2 + 3; k <= w / 2 - 3; k += 4) b.block(mx + k, CURB + 0.3, mz - d / 2 - 0.12, 0.2, 5.4, 0.12, 0x2b2f3a);
    const uv = signUV('СУПЕРМАРКЕТ «СНІЖИНКА»');
    const z0 = mz - d / 2 - 0.35, sw = 30, sh = 7.5;
    g.quad([mx + sw / 2, CURB + 7.0 - 0.5, z0], [mx - sw / 2, CURB + 7.0 - 0.5, z0], [mx - sw / 2, CURB + 7.0 + sh - 0.5, z0], [mx + sw / 2, CURB + 7.0 + sh - 0.5, z0], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    this.garlandLine(mx - w / 2, CURB + h + 0.2, mz - d / 2 - 0.3, mx + w / 2, CURB + h + 0.2, mz - d / 2 - 0.3, 0.4, 0.05);
    this.addBox(mx - w / 2, mx + w / 2, mz - d / 2, mz + d / 2, h, 'mall');
    // парковка
    b.block(cx, CURB - 0.02, cz - 22, 92, 0.04, 50, 0x3f4452);
    this.paved.push([cx - 46, cx + 46, cz - 47, cz + 3]);
    for (let k = -42; k <= 42; k += 3.2) {
      this.flatQuad(b, cx + k - 0.06, cx + k + 0.06, cz - 44, cz - 38, CURB + 0.03, COL.line);
      this.flatQuad(b, cx + k - 0.06, cx + k + 0.06, cz - 6, cz, CURB + 0.03, COL.line);
      if (this.rng.chance(0.45)) this.parkSpots.push({ x: cx + k + 1.6, z: cz - 41, yaw: 0 });
      if (this.rng.chance(0.45)) this.parkSpots.push({ x: cx + k + 1.6, z: cz - 3, yaw: Math.PI });
    }
    // візки
    for (let k = 0; k < 6; k++) b.block(cx + 20 + k * 0.5, CURB, cz + 8, 0.45, 1.0, 0.9, 0xc0c4cc);
    this.places.mall = { x: mx, z: mz - d / 2 - 3 };
  }
  blockPark(cx, cz) {
    const r = this.rng, b = this.B(cx, cz, 's'), e = this.B(cx, cz, 'e');
    // доріжки
    this.flatQuad(b, cx - 49, cx + 49, cz - 2, cz + 2, CURB + 0.01, 0xb3bed2);
    this.flatQuad(b, cx - 2, cx + 2, cz - 49, cz + 49, CURB + 0.01, 0xb3bed2);
    this.paved.push([cx - 49, cx + 49, cz - 2, cz + 2], [cx - 2, cx + 2, cz - 49, cz + 49]);
    // ставок-ковзанка
    const px = cx + 24, pz = cz + 24;
    b.prim(UNIT.cyl16, px, CURB + 0.012, pz, 17, 0.03, 11, 0xbfe2fb);
    this.ice.push({ x: px, z: pz, rx: 17, rz: 11 });
    // альтанка
    const gx = cx - 22, gz = cz + 22;
    b.cyl(gx, CURB, gz, 3.6, 0.3, 0x8d97aa, 8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.cyl(gx + Math.cos(a) * 3, CURB, gz + Math.sin(a) * 3, 0.12, 2.8, 0xf3f0e8, 6); this.addLight(gx + Math.cos(a) * 3.3, CURB + 2.85, gz + Math.sin(a) * 3.3, 0xffd27a); }
    b.cone(gx, CURB + 2.8, gz, 4, 2.2, 0x7a2e1f, 8);
    b.cone(gx, CURB + 2.95, gz, 3.8, 2.1, COL.snow, 8);
    this.addCircle(gx, gz, 3.4, 4, 'gazebo');
    for (let i = 0; i < 60; i++) {
      const x = cx + r.range(-46, 46), z = cz + r.range(-46, 46);
      if (Math.abs(x - cx) < 4 || Math.abs(z - cz) < 4) continue;
      if (((x - px) / 19) ** 2 + ((z - pz) / 13) ** 2 < 1) continue;
      if (Math.hypot(x - gx, z - gz) < 6) continue;
      if (r.chance(0.55)) { this.trees.pine.push({ x, z, s: r.range(0.9, 1.6), rot: r.range(0, 6) }); this.addCircle(x, z, 0.5, 7, 'tree'); }
      else { this.trees.bare.push({ x, z, s: r.range(1, 1.5), rot: r.range(0, 6) }); this.addCircle(x, z, 0.35, 7, 'tree'); }
    }
    for (let i = 0; i < 5; i++) this.snowmen.push({ x: cx + r.range(-40, -8), z: cz + r.range(-40, -8), rot: r.range(0, 6) });
    for (const t of [-36, -18, 18, 36]) {
      this.lamps.push({ x: cx + t, z: cz + 3, ry: 0, park: true });
      this.lamps.push({ x: cx + 3, z: cz + t, ry: Math.PI / 2, park: true });
    }
    const uv = signUV('ПАРК «СНІГОВИЙ»'), g = this.B(cx, cz, 'g');
    const az = cz - 50;
    for (const sx of [-5, 5]) b.block(cx + sx, CURB, az, 0.4, 4.5, 0.4, 0x2b2f3a);
    g.quad([cx - 5, CURB + 3.2, az - 0.05], [cx + 5, CURB + 3.2, az - 0.05], [cx + 5, CURB + 5.7, az - 0.05], [cx - 5, CURB + 5.7, az - 0.05], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    this.places.park = { x: cx, z: cz };
  }
  blockHospital(cx, cz) {
    const b = this.B(cx, cz, 's'), e = this.B(cx, cz, 'e'), g = this.B(cx, cz, 'g');
    this.apartment(cx, cz + 22, 64, 22, 4, 0, { color: 0xeef2f7 });
    // смуга й хрест
    b.block(cx, CURB + 0.1, cz + 22 + 11.1, 64.2, 0.8, 0.2, 0xd62828);
    const uvP = signUV('+'), uvH = signUV('ЛІКАРНЯ');
    const zf = cz + 22 + 11.25;
    const sq = (x0, y0, w, h, uv) => g.quad([x0, y0, zf], [x0 + w, y0, zf], [x0 + w, y0 + h, zf], [x0, y0 + h, zf], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    sq(cx - 8, CURB + 12.3, 16, 4, uvH);
    // фасад +z дивиться на південь? будинок орієнтований на +z, а вулиця з півдня: робимо навіс з півдня
    const zs = cz + 22 - 11.2;
    const uvP2 = uvP;
    g.quad([cx + 2, CURB + 6, zs], [cx - 2, CURB + 6, zs], [cx - 2, CURB + 7, zs], [cx + 2, CURB + 7, zs], 0xffffff, 1, [[uvP2[0] + 0.09, uvP2[1]], [uvP2[2] - 0.09, uvP2[1]], [uvP2[2] - 0.09, uvP2[3]], [uvP2[0] + 0.09, uvP2[3]]]);
    b.block(cx, CURB + 3.4, cz + 4, 14, 0.4, 8, 0xd62828);
    b.block(cx, CURB + 3.8, cz + 4, 13.8, 0.1, 7.8, COL.snow);
    for (const sx of [-6.5, 6.5]) { b.block(cx + sx, CURB, cz + 0.5, 0.3, 3.4, 0.3, 0xeeeeee); this.addCircle(cx + sx, cz + 0.5, 0.25, 3.5, 'pole'); }
    e.block(cx, CURB + 3.2, cz + 4, 6, 0.1, 1, 0xffffff, 0, 3);
    this.paved.push([cx - 20, cx + 20, cz - 49, cz + 11]);
    b.block(cx, CURB - 0.02, cz - 19, 40, 0.04, 60, 0x4a4f5c);
    this.parkSpots.push({ x: cx - 4, z: cz + 3, yaw: Math.PI, type: 'ambulance' }, { x: cx + 4, z: cz + 3, yaw: Math.PI, type: 'ambulance' });
    this.places.hospital = { x: cx, z: cz - 40 };
  }
  blockPolice(cx, cz) {
    const b = this.B(cx, cz, 's'), g = this.B(cx, cz, 'g');
    this.apartment(cx, cz - 25, 46, 18, 3, Math.PI, { color: 0xe8edf5 });
    b.block(cx, CURB + 3.2, cz - 25 + 9.05, 46.2, 0.9, 0.15, 0x1e5bd8);
    b.block(cx, CURB + 6.2, cz - 25 + 9.05, 46.2, 0.5, 0.15, 0xffd21f);
    const uv = signUV('ПОЛІЦІЯ'), zf = cz - 25 + 9.2;
    g.quad([cx - 7, CURB + 7.2, zf], [cx + 7, CURB + 7.2, zf], [cx + 7, CURB + 10.7, zf], [cx - 7, CURB + 10.7, zf], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    b.block(cx, CURB - 0.02, cz + 12, 70, 0.04, 40, 0x4a4f5c);
    this.paved.push([cx - 35, cx + 35, cz - 8, cz + 32]);
    for (let k = -3; k <= 3; k++) {
      this.flatQuad(b, cx + k * 4 - 0.06, cx + k * 4 + 0.06, cz + 2, cz + 8, CURB + 0.03, COL.line);
      if (k < 3 && Math.abs(k) < 2) this.parkSpots.push({ x: cx + k * 4 + 2, z: cz + 5, yaw: 0, type: 'police' });
    }
    this.places.police = { x: cx, z: cz + 40 };
  }

  // ---------- квартал старих складів із провулками ----------
  // Провулки зі зламами: наскрізь не прострелюються поглядом, тож тут можна загубити поліцію
  blockAlleys(cx, cz, seed) {
    const r = new RNG(9100 + seed * 131);
    const b = this.B(cx, cz, 's'), e = this.B(cx, cz, 'e');
    const y0 = CURB;
    const R = (u0, u1, v0, v1) => [cx + u0, cx + u1, cz + v0, cz + v1];
    // вільні зони: двір і чотири провулки (світові межі)
    const free = [R(-18, 18, -7, 7), R(-15, -9, 7, 49), R(9, 15, -49, -7), R(-49, -18, 1, 7), R(18, 49, -7, -1)];
    // в'їзди з вулиць — тут не ставимо ліхтарів, дерев і паркомісць
    this.alleyGates = this.alleyGates || [];
    this.alleyGates.push([cx - 12, cz + 57], [cx + 12, cz - 57], [cx - 57, cz + 4], [cx + 57, cz - 4]);
    for (const f of free) { this.alleys.push(f); this.paved.push(f); }
    // підлога: темний асфальт зі сніговими валами під стінами
    for (const [x0, x1, z0, z1] of free) {
      b.block((x0 + x1) / 2, CURB - 0.03, (z0 + z1) / 2, x1 - x0, 0.045, z1 - z0, 0x3b414e);
    }
    // будівлі
    const BR = [0x9c4a3c, 0x7f3b31, 0x8a6a58, 0x6e6a72, 0xa0583f, 0x5f6b78];
    const bld = [R(-48, -15, 7, 27), R(-48, -15, 27, 48), R(-9, 18, 7, 48), R(18, 48, -1, 22), R(18, 48, 22, 48),
      R(-48, -18, -48, -20), R(-48, -18, -20, 1), R(-18, 9, -48, -7), R(15, 48, -48, -7)];
    for (const [x0, x1, z0, z1] of bld) {
      const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
      const floors = r.int(3, 6), H = floors * 3;
      const col = r.pick(BR);
      this.facadeBox(x, y0, z, w, d, H, col, 0, r.int(0, 7) / 8, r.int(0, 7) / 8);
      b.prim(UNIT.box, x, y0 + H + 0.2, z, w + 0.3, 0.4, d + 0.3, 0x3f4552);
      b.prim(UNIT.box, x, y0 + H + 0.45, z, w - 0.3, 0.12, d - 0.3, COL.snow);
      b.prim(UNIT.box, x, y0 + 0.25, z, w + 0.15, 0.5, d + 0.15, 0x4b4f5a);
      // на дахах: вентиляція, водонапірний бак
      for (let k = 0; k < 3; k++) b.prim(UNIT.box, x + r.range(-w / 3, w / 3), y0 + H + 0.9, z + r.range(-d / 3, d / 3), r.range(1, 2.2), 1, r.range(1, 2.2), 0x80889a);
      if (r.chance(0.5)) { const tx = x + r.range(-w / 4, w / 4), tz = z + r.range(-d / 4, d / 4); b.cyl(tx, y0 + H + 0.4, tz, 1.3, 2.6, 0x6b4a33, 10); b.cone(tx, y0 + H + 3, tz, 1.45, 0.8, 0x4a3324, 10); }
      this.addBox(x0, x1, z0, z1, H, 'apt');
    }
    // сходи пожежної евакуації на стінах уздовж провулків
    const fireEscape = (x, z, ry, floors) => {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const T = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
      for (let f = 1; f <= floors; f++) {
        const [px, pz] = T(0, 0.75);
        b.prim(UNIT.box, px, y0 + f * 3, pz, 3.2, 0.08, 1.3, 0x2b2e36, ry);
        const [rx, rz] = T(0, 1.38);
        b.prim(UNIT.box, rx, y0 + f * 3 + 0.5, rz, 3.2, 0.06, 0.06, 0x2b2e36, ry);
        const [sx, sz] = T(f % 2 ? 0.6 : -0.6, 0.75);
        b.prim(UNIT.box, sx, y0 + f * 3 - 1.5, sz, 0.9, 0.08, 3.4, 0x2b2e36, ry, 0, f % 2 ? 0.75 : -0.75);
      }
    };
    fireEscape(cx - 15, cz + 18, Math.PI / 2, 3); fireEscape(cx - 9, cz + 34, -Math.PI / 2, 3);
    fireEscape(cx + 15, cz - 26, -Math.PI / 2, 3); fireEscape(cx - 30, cz + 7, 0, 2); fireEscape(cx + 33, cz - 1, 0, 2);
    // реквізит провулків: контейнери, ящики, мішки, графіті, світло
    const props = [];
    const dumpster = (x, z, ry) => {
      const c = r.pick([0x2f6b3a, 0x2a4f8a, 0x7a3b2a]);
      b.prim(UNIT.box, x, y0 + 0.62, z, 1.9, 1.15, 1.25, c, ry);
      b.prim(UNIT.box, x, y0 + 1.24, z, 2.0, 0.1, 1.35, 0x22262e, ry, 0.08);
      b.prim(UNIT.box, x, y0 + 1.32, z, 1.8, 0.06, 1.1, COL.snow, ry);
      const hw = Math.abs(Math.cos(ry)) > 0.5 ? 0.97 : 0.65, hd = Math.abs(Math.cos(ry)) > 0.5 ? 0.65 : 0.97;
      this.addBox(x - hw, x + hw, z - hd, z + hd, 1.4, 'prop');
      props.push([x, z]);
    };
    const crates = (x, z) => {
      const n = r.int(2, 4);
      for (let k = 0; k < n; k++) b.prim(UNIT.box, x + (k % 2) * 0.9 - 0.45, y0 + 0.4 + Math.floor(k / 2) * 0.8, z + r.range(-0.1, 0.1), 0.8, 0.8, 0.8, r.pick([0x9b7442, 0x8a6238, 0xa8814f]), r.range(-0.2, 0.2));
      this.addBox(x - 0.9, x + 0.9, z - 0.5, z + 0.5, 1.6, 'prop');
    };
    const bags = (x, z) => { for (let k = 0; k < 4; k++) b.sphere(x + r.range(-0.7, 0.7), y0 + 0.28, z + r.range(-0.5, 0.5), r.range(0.3, 0.42), 0x1d1f26, 0.8); };
    // північний провулок: x = cx-12, ширина 6
    dumpster(cx - 14.0, cz + 15, Math.PI / 2); crates(cx - 10.0, cz + 27); bags(cx - 14.2, cz + 33); dumpster(cx - 10.0, cz + 41, Math.PI / 2);
    // південний: x = cx+12
    dumpster(cx + 14.0, cz - 16, Math.PI / 2); bags(cx + 10, cz - 22); crates(cx + 14.0, cz - 31); dumpster(cx + 10.0, cz - 40, Math.PI / 2);
    // західний: z = cz+4
    crates(cx - 26, cz + 6.2); dumpster(cx - 38, cz + 1.8, 0); bags(cx - 44, cz + 6);
    // східний: z = cz-4
    dumpster(cx + 27, cz - 6.2, 0); bags(cx + 36, cz - 1.8); crates(cx + 43, cz - 6.2);
    // двір: машина-«брухт» і ящики
    crates(cx - 4, cz + 5.8); bags(cx + 4, cz - 5.8); dumpster(cx + 16.3, cz + 5.4, Math.PI / 2);
    // графіті (яскраві плями на стінах уздовж провулків)
    const graffiti = (x, z, ry, w) => {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      for (let k = 0; k < 4; k++) {
        const lx = r.range(-w / 2, w / 2), ly = r.range(1.0, 2.6);
        b.prim(UNIT.box, x + lx * cs, y0 + ly, z - lx * sn, r.range(0.8, 2.4), r.range(0.3, 1.0), 0.05, r.pick([0xff3b8d, 0x3bd1ff, 0xffd23b, 0x7bff4a, 0xff7a1f, 0xb06bff]), ry, 0, r.range(-0.4, 0.4));
      }
    };
    graffiti(cx - 15.05, cz + 24, Math.PI / 2, 10); graffiti(cx + 9.0 - 0.05, cz - 28, Math.PI / 2, 12); graffiti(cx - 34, cz + 0.95, 0, 12); graffiti(cx + 30, cz - 0.95, 0, 10); graffiti(cx, cz - 7.05, 0, 14);
    // настінні ліхтарі (натрієве світло) і гірлянди поперек провулків
    const wallLamp = (x, z, ry) => {
      b.prim(UNIT.box, x, y0 + 4.2, z, 0.2, 0.2, 0.6, 0x2b2e36, ry);
      e.prim(UNIT.box, x + Math.sin(ry) * 0.3, y0 + 4.05, z + Math.cos(ry) * 0.3, 0.35, 0.12, 0.35, 0xffb347, ry, 0, 0, 2.6);
      this.addLight(x + Math.sin(ry) * 0.3, y0 + 3.9, z + Math.cos(ry) * 0.3, 0xffb347);
    };
    wallLamp(cx - 15, cz + 12, Math.PI / 2); wallLamp(cx - 9, cz + 30, -Math.PI / 2); wallLamp(cx - 15, cz + 44, Math.PI / 2);
    wallLamp(cx + 9, cz - 12, Math.PI / 2); wallLamp(cx + 15, cz - 34, -Math.PI / 2);
    wallLamp(cx - 30, cz + 7, Math.PI); wallLamp(cx + 34, cz - 7, 0); wallLamp(cx, cz + 7, Math.PI); wallLamp(cx - 6, cz - 7, 0);
    const string = (x0, z0, x1, z1) => this.garlandLine(x0, y0 + 5.4, z0, x1, y0 + 5.4, z1, 0.4, 0.5, [0xffd27a, 0xffb347]);
    string(cx - 15, cz + 20, cx - 9, cz + 20); string(cx - 15, cz + 37, cx - 9, cz + 37);
    string(cx + 9, cz - 20, cx + 15, cz - 20); string(cx + 9, cz - 36, cx + 15, cz - 36);
    string(cx - 26, cz + 1, cx - 26, cz + 7); string(cx + 26, cz - 7, cx + 26, cz - 1);
    // вали снігу під стінами
    for (const [x0, x1, z0, z1] of free) {
      const w = x1 - x0, d = z1 - z0;
      if (w < d) for (const sx of [x0 + 0.35, x1 - 0.35]) b.prim(UNIT.box, sx, y0 + 0.1, (z0 + z1) / 2, 0.7, 0.25, d - 2, COL.snow);
      else for (const sz of [z0 + 0.35, z1 - 0.35]) b.prim(UNIT.box, (x0 + x1) / 2, y0 + 0.1, sz, w - 2, 0.25, 0.7, COL.snow);
    }
  }

  // У провулку?
  inAlley(x, z) {
    for (const a of this.alleys) if (x > a[0] && x < a[1] && z > a[2] && z < a[3]) return true;
    return false;
  }
  // Пряма видимість між двома точками: перевіряють лише високі перешкоди (будинки, стіни, ТРЦ)
  losClear(x0, z0, x1, z1) {
    const list = this.statics.query(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), this.losQ);
    const dx = x1 - x0, dz = z1 - z0;
    for (const o of list) {
      if (o.kind !== 'box' || o.maxY < 2.4) continue;
      let t0 = 0.001, t1 = 0.999;
      if (Math.abs(dx) < 1e-6) { if (x0 < o.minX || x0 > o.maxX) continue; }
      else { let a = (o.minX - x0) / dx, c = (o.maxX - x0) / dx; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-6) { if (z0 < o.minZ || z0 > o.maxZ) continue; }
      else { let a = (o.minZ - z0) / dz, c = (o.maxZ - z0) / dz; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue; }
      return false;
    }
    return true;
  }
  // Людська назва місця: «на перехресті Сніжної та Святкової», «на Сніжній вулиці», «у провулках біля Сніжної»…
  placeName(x, z) {
    if (this.inCoop(x, z)) return 'біля гаражів «Мотор»';
    if (Math.abs(x) > CITY + 15 || Math.abs(z) > CITY + 15) return Math.abs(this.distOutRoad(x, z)) < 25 ? 'на окружній дорозі' : 'за містом';
    const ni = (v) => { let bi = 0; for (let i = 1; i < ROADS.length; i++) if (Math.abs(ROADS[i] - v) < Math.abs(ROADS[bi] - v)) bi = i; return bi; };
    const ix = ni(x), iz = ni(z);
    const dx = Math.abs(x - ROADS[ix]), dz = Math.abs(z - ROADS[iz]);
    const P = this.places;
    const near = (p, r) => p && Math.hypot(p.x - x, p.z - z) < r;
    if (dx < 16 && dz < 16) return `на перехресті ${stGen(ST_X[ix])} та ${stGen(ST_Z[iz])}`;
    if (dx < 12) return `на ${stLoc(ST_X[ix])} вулиці`;
    if (dz < 12) return `на ${stLoc(ST_Z[iz])} вулиці`;
    const street = dx < dz ? ST_X[ix] : ST_Z[iz];
    if (this.inAlley(x, z)) return `у провулках біля ${stGen(street)} вулиці`;
    if (near(P.mall, 60)) return 'біля ТРЦ';
    if (near(P.square, 55)) return 'на Центральній площі';
    if (near(P.park, 55)) return 'у парку';
    if (near(P.hospital, 55)) return 'біля лікарні';
    if (near(P.police, 55)) return 'біля відділку поліції';
    return `у дворах біля ${stGen(street)} вулиці`;
  }
  // Підписи вулиць для великої мапи
  streetNames() {
    const o = [];
    for (let i = 0; i < ROADS.length; i++) {
      o.push({ x: ROADS[i], z: -300, name: ST_X[i], vertical: true });
      o.push({ x: 300, z: ROADS[i], name: ST_Z[i], vertical: false });
    }
    return o;
  }
  // Коротка назва для підказки під мінімапою
  streetLabel(x, z) {
    if (this.inCoop(x, z)) return 'Гаражі «Мотор»';
    if (Math.abs(x) > CITY + 15 || Math.abs(z) > CITY + 15) return 'Окружна дорога';
    const ni = (v) => { let bi = 0; for (let i = 1; i < ROADS.length; i++) if (Math.abs(ROADS[i] - v) < Math.abs(ROADS[bi] - v)) bi = i; return bi; };
    const ix = ni(x), iz = ni(z);
    const dx = Math.abs(x - ROADS[ix]), dz = Math.abs(z - ROADS[iz]);
    if (this.inAlley(x, z)) return 'Провулки';
    if (dx < 16 && dz < 16) return `${ST_X[ix]} / ${ST_Z[iz]}`;
    if (dx <= dz) return `вул. ${ST_X[ix]}`;
    return `вул. ${ST_Z[iz]}`;
  }

  nearGate(x, z, r = 6.5) {
    if (!this.alleyGates) return false;
    for (const g of this.alleyGates) if (Math.abs(g[0] - x) < r && Math.abs(g[1] - z) < r) return true;
    return false;
  }
  streetFurniture() {
    const r = this.rng;
    const lamp = (o) => { if (!this.nearGate(o.x, o.z, 5)) this.lamps.push(o); };
    for (const X of ROADS) for (let k = 0; k < ROADS.length - 1; k++) {
      const a = ROADS[k] + RHW + 12, c = ROADS[k + 1] - RHW - 12;
      for (const side of [-1, 1]) {
        for (let t = a + (side > 0 ? 0 : 15); t <= c; t += 30) {
          lamp({ x: X + side * 7.7, z: t, ry: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
          lamp({ x: t, z: X + side * 7.7, ry: side > 0 ? Math.PI : 0 });
        }
        // дерева на тротуарах
        for (let t = a + 7 + (side > 0 ? 0 : 15); t <= c - 3; t += 30) {
          if (r.chance(0.7) && !this.nearGate(X + side * 9.9, t)) { this.trees.bare.push({ x: X + side * 9.9, z: t, s: r.range(0.8, 1.1), rot: r.range(0, 6) }); this.addCircle(X + side * 9.9, t, 0.3, 6, 'tree'); }
          if (r.chance(0.7) && !this.nearGate(t, X + side * 9.9)) { this.trees.bare.push({ x: t, z: X + side * 9.9, s: r.range(0.8, 1.1), rot: r.range(0, 6) }); this.addCircle(t, X + side * 9.9, 0.3, 6, 'tree'); }
        }
        // паркомісця вздовж бордюру
        for (let t = a + 2; t <= c - 4; t += 7) {
          if (r.chance(0.32) && !this.nearGate(X + side * K.PARK, t + 3, 7)) this.parkSpots.push({ x: X + side * K.PARK, z: t + 3, yaw: side > 0 ? Math.PI : 0 });
          if (r.chance(0.32) && !this.nearGate(t + 3, X + side * K.PARK, 7)) this.parkSpots.push({ x: t + 3, z: X + side * K.PARK, yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2 });
        }
      }
    }
  }

  // ===================== за містом =====================
  outPath() {
    // кругова дорога: прямокутник із заокругленими кутами
    const pts = [];
    const c = PERIM - PR;
    const corners = [[c, c, 0], [-c, c, Math.PI / 2], [-c, -c, Math.PI], [c, -c, Math.PI * 1.5]];
    for (const [x, z, a0] of corners) for (let i = 0; i <= 9; i++) { const a = a0 + (i / 9) * Math.PI / 2; pts.push([x + Math.cos(a) * PR, z + Math.sin(a) * PR]); }
    pts.push(pts[0]);
    return pts;
  }
  ribbon(pts, width, mul = 1.6) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.ceil(L / 5));
      const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const ax = lerp(x0, x1, t0), az = lerp(z0, z1, t0), bx = lerp(x0, x1, t1), bz = lerp(z0, z1, t1);
        const hw = width / 2;
        const P = (x, z) => [x, this.terrainAt(x, z) + 0.045, z];
        const A = P(ax + nx * hw, az + nz * hw), B2 = P(ax - nx * hw, az - nz * hw), Cc = P(bx - nx * hw, bz - nz * hw), D = P(bx + nx * hw, bz + nz * hw);
        const b = this.B((ax + bx) / 2, (az + bz) / 2, 'r');
        const uv = (p) => [p[0] / 9, p[2] / 9];
        // вершини проти годинникової (згори): перевіряємо нормаль
        b.quad(A, D, Cc, B2, 0xffffff, mul, [uv(A), uv(D), uv(Cc), uv(B2)]);
      }
    }
  }
  buildOutside() {
    const r = this.rng;
    const perim = this.outPath();
    this.perimPts = perim;
    this.ribbon(perim, OHW * 2);
    for (const s of [-1, 1]) {
      this.ribbon([[0, s * CITY], [0, s * (PERIM - OHW)]], OHW * 2);
      this.ribbon([[s * CITY, 0], [s * (PERIM - OHW), 0]], OHW * 2);
    }
    // вішки-стовпчики та ліхтарі вздовж кругової
    for (let i = 0; i < perim.length - 1; i++) {
      const [x0, z0] = perim[i], [x1, z1] = perim[i + 1];
      const L = Math.hypot(x1 - x0, z1 - z0);
      const nx = -(z1 - z0) / L, nz = (x1 - x0) / L;
      for (let t = 0; t < L; t += 45) {
        const x = lerp(x0, x1, t / L) + nx * (OHW + 1.2), z = lerp(z0, z1, t / L) + nz * (OHW + 1.2);
        const b = this.B(x, z, 's');
        const y = this.terrainAt(x, z);
        b.cyl(x, y, z, 0.07, 1.2, 0xffffff, 6);
        b.cyl(x, y + 0.7, z, 0.075, 0.3, 0xd62828, 6);
        b.cyl(x, y + 1.1, z, 0.075, 0.12, 0xff8a1f, 6, 1);
        const xo = lerp(x0, x1, t / L) - nx * (OHW + 1.5), zo = lerp(z0, z1, t / L) - nz * (OHW + 1.5);
        if ((Math.round(t / 45) + i) % 2 === 0) this.lamps.push({ x: xo, z: zo, ry: Math.atan2(nx, nz), y: this.terrainAt(xo, zo) - CURB });
      }
    }
    // ліс
    let placed = 0;
    for (let i = 0; i < 9000 && placed < (this.q.mobile ? 1300 : 2300); i++) {
      const x = r.range(-EDGE + 5, EDGE - 5), z = r.range(-EDGE + 5, EDGE - 5);
      if (Math.abs(x) < CITY + 14 && Math.abs(z) < CITY + 14) continue;
      if (this.distOutRoad(x, z) < OHW + 5) continue;
      if (this.coopMask(x, z) > 0.05) continue;
      const dens = fbm(x / 90, z / 90, 3);
      if (r.next() > dens * 1.35 - 0.05) continue;
      if (r.chance(0.82)) this.trees.pine.push({ x, z, s: r.range(1.0, 2.1), rot: r.range(0, 6), y: this.terrainAt(x, z) });
      else this.trees.bare.push({ x, z, s: r.range(1.0, 1.6), rot: r.range(0, 6), y: this.terrainAt(x, z) });
      this.addCircle(x, z, 0.55, 10, 'tree');
      placed++;
    }
    // гори на горизонті
    const mpos = [], mcol = [];
    const N = 90;
    const dark = new THREE.Color(0x2a3360), light = new THREE.Color(0xdfe8ff), mid = new THREE.Color(0x4a5690);
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const h0 = 90 + fbm(i * 0.35, 1, 3) * 210, h1 = 90 + fbm((i + 1) * 0.35, 1, 3) * 210;
      const R = 1150;
      const p = (a, h) => [Math.cos(a) * R, h - 30, Math.sin(a) * R];
      const b0 = p(a0, 0), b1 = p(a1, 0), t0 = p(a0, h0), t1 = p(a1, h1);
      const am = (a0 + a1) / 2, hm = Math.max(h0, h1) + 30 + fbm(i, 7, 2) * 80;
      const pk = p(am, hm);
      const push = (v, c) => { mpos.push(...v); mcol.push(c.r, c.g, c.b); };
      push(b0, dark); push(t0, mid); push(b1, dark);
      push(b1, dark); push(t0, mid); push(t1, mid);
      push(t0, mid); push(pk, light); push(t1, mid);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(mpos, 3));
    mg.setAttribute('color', new THREE.Float32BufferAttribute(mcol, 3));
    const mm = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    mm.renderOrder = -1;
    this.scene.add(mm);
  }

  // ===================== гаражний кооператив =====================
  buildCoop() {
    const b = this.B(-440, 20, 's'), e = this.B(-440, 20, 'e'), g = this.B(-440, 20, 'g');
    const y0 = 0.04;
    // бетонний майданчик
    b.block(-441, -0.3, 19.5, 88, 0.34, 27, 0x8a909c);
    for (let i = 0; i < 25; i++) {
      const x = -484 + this.rng.range(0, 86), z = 7 + this.rng.range(0, 14);
      b.prim(UNIT.cyl8, x, y0 + 0.006, z, this.rng.range(0.4, 1.2), 0.01, this.rng.range(0.3, 0.9), 0x5d636e, this.rng.range(0, 3));
    }
    const garages = [];
    let x = -478;
    for (let n = 8; n <= 19; n++) {
      const w = n === 13 ? 8 : 6;
      garages.push({ n, x0: x, x1: x + w });
      x += w;
    }
    const zf = 22, zb = 31, H = 3.4;
    const doorCols = [0x6b7a8f, 0x4f6d4a, 0x7a4b3a, 0x5d6c8a, 0x8a7a4a, 0x4a5a6a];
    for (const gg of garages) {
      const cx = (gg.x0 + gg.x1) / 2, w = gg.x1 - gg.x0;
      const uv = signUV('№' + gg.n);
      if (gg.n === 13) {
        // стіни гаража №13 окремо, щоб можна було зайти
        const wallC = 0xa4453a, inC = 0x8e949e;
        b.block(gg.x0 + 0.1, y0, (zf + zb) / 2, 0.2, H, zb - zf, wallC);
        b.block(gg.x1 - 0.1, y0, (zf + zb) / 2, 0.2, H, zb - zf, wallC);
        b.block(cx, y0, zb - 0.1, w, H, 0.2, inC);
        b.block(cx, y0 + H, (zf + zb) / 2, w + 0.3, 0.25, zb - zf + 0.3, 0x3d4250);
        b.block(cx, y0 + H + 0.25, (zf + zb) / 2, w, 0.12, zb - zf, COL.snow);
        b.block(gg.x0 + 0.45, y0, zf + 0.1, 0.7, H, 0.2, wallC);
        b.block(gg.x1 - 0.45, y0, zf + 0.1, 0.7, H, 0.2, wallC);
        b.block(cx, y0 + 2.9, zf + 0.1, w, H - 2.9, 0.2, wallC);
        // внутрішні поверхні світліші
        b.block(gg.x0 + 0.21, y0, (zf + zb) / 2, 0.02, H, zb - zf - 0.4, inC);
        b.block(gg.x1 - 0.21, y0, (zf + zb) / 2, 0.02, H, zb - zf - 0.4, inC);
        b.block(cx, y0, (zf + zb) / 2, w - 0.4, 0.03, zb - zf - 0.4, 0x7d838d);
        b.prim(UNIT.cyl12, cx + 0.6, y0 + 0.035, 27.5, 1.1, 0.01, 0.7, 0x2c2f36);
        this.addBox(gg.x0, gg.x0 + 0.2, zf, zb, H, 'wall');
        this.addBox(gg.x1 - 0.2, gg.x1, zf, zb, H, 'wall');
        this.addBox(gg.x0, gg.x1, zb - 0.2, zb, H, 'wall');
        this.addBox(gg.x0, gg.x0 + 0.8, zf, zf + 0.2, H, 'wall');
        this.addBox(gg.x1 - 0.8, gg.x1, zf, zf + 0.2, H, 'wall');
        this.places.garage = { x: cx, z: (zf + zb) / 2, x0: gg.x0, x1: gg.x1, z0: zf, z1: zb, H, y0, doorW: w - 1.6, doorH: 2.9 };
        // номер над дверима
        const sw = 1.6, sh = 0.4;
        g.quad([cx + sw / 2, y0 + 3.0, zf - 0.02], [cx - sw / 2, y0 + 3.0, zf - 0.02], [cx - sw / 2, y0 + 3.0 + sh, zf - 0.02], [cx + sw / 2, y0 + 3.0 + sh, zf - 0.02], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
        // верстак, полиці
        b.block(cx + 2.4, y0, zb - 0.7, 2.6, 0.9, 0.9, 0x6b4423);
        b.block(cx + 2.4, y0 + 0.9, zb - 0.7, 2.7, 0.08, 1.0, 0x8a5a2b);
        b.block(cx + 1.6, y0 + 0.98, zb - 0.6, 0.25, 0.22, 0.25, 0x30343c);
        for (let s = 0; s < 3; s++) {
          b.block(cx - 2.2, y0 + 0.5 + s * 0.8, zb - 0.45, 2.6, 0.05, 0.5, 0x6b4423);
          for (let k = 0; k < 4; k++) b.block(cx - 3.1 + k * 0.6 + this.rng.range(-0.1, 0.1), y0 + 0.55 + s * 0.8, zb - 0.45, 0.28, 0.35, 0.25, this.rng.pick([0xd62828, 0x1e5bd8, 0x2a9d4a, 0xf6c90e, 0x666666]));
        }
        b.block(cx - 3.45, y0, zb - 0.45, 0.06, 2.3, 0.5, 0x4a3324);
        b.block(cx - 0.95, y0, zb - 0.45, 0.06, 2.3, 0.5, 0x4a3324);
        // старі шини
        for (let k = 0; k < 3; k++) b.prim(UNIT.torus, gg.x0 + 0.8, y0 + 0.18 + k * 0.26, zb - 1.5, 0.34, 0.34, 0.6, 0x1b1b1f, 0, Math.PI / 2);
        // лампочка
        e.sphere(cx, y0 + H - 0.4, (zf + zb) / 2, 0.12, 0xffe3a6, 1, 4);
        b.cyl(cx, y0 + H - 0.3, (zf + zb) / 2, 0.01, 0.3, 0x111111, 6);
        continue;
      }
      b.block(cx, y0, (zf + zb) / 2, w - 0.1, H, zb - zf, gg.n % 2 ? 0xa4453a : 0x9c5a46);
      b.block(cx, y0 + H, (zf + zb) / 2, w + 0.1, 0.25, zb - zf + 0.3, 0x3d4250);
      b.block(cx, y0 + H + 0.25, (zf + zb) / 2, w - 0.1, 0.12, zb - zf, COL.snow);
      const dc = doorCols[gg.n % doorCols.length];
      b.block(cx, y0, zf - 0.03, w - 1.4, 2.8, 0.08, dc);
      for (let k = 0; k < 5; k++) b.block(cx, y0 + 0.3 + k * 0.55, zf - 0.08, w - 1.5, 0.06, 0.04, 0x2f3540);
      const sw = 1.2, sh = 0.3;
      g.quad([cx + sw / 2, y0 + 2.95, zf - 0.05], [cx - sw / 2, y0 + 2.95, zf - 0.05], [cx - sw / 2, y0 + 2.95 + sh, zf - 0.05], [cx + sw / 2, y0 + 2.95 + sh, zf - 0.05], 0xffffff, 0.8, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
      this.addBox(gg.x0, gg.x1, zf, zb, H, 'garage');
      this.garlandLine(gg.x0 + 0.3, y0 + H - 0.05, zf - 0.2, gg.x1 - 0.3, y0 + H - 0.05, zf - 0.2, 0.4, 0.1, gg.n % 3 ? [0xffd27a] : GARL);
    }
    // вивіска кооперативу
    const uv = signUV('ГАРАЖНИЙ КООПЕРАТИВ «МОТОР»');
    for (const sx of [-6, 6]) { b.block(-398 + sx, y0, 9, 0.3, 5.4, 0.3, 0x2b2f3a); this.addCircle(-398 + sx, 9, 0.25, 5, 'pole'); }
    g.quad([-404, y0 + 4.2, 8.82], [-392, y0 + 4.2, 8.82], [-392, y0 + 5.6, 8.82], [-404, y0 + 5.6, 8.82], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    g.quad([-392, y0 + 4.2, 9.18], [-404, y0 + 4.2, 9.18], [-404, y0 + 5.6, 9.18], [-392, y0 + 5.6, 9.18], 0xffffff, 1, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
    this.lamps.push({ x: -460, z: 9, ry: 0, y: y0 - CURB }, { x: -420, z: 9, ry: 0, y: y0 - CURB });
    this.parkSpots.push({ x: -470, z: 14, yaw: 0.3, type: 'wreck' });
    this.snowmen.push({ x: -405, z: 16, rot: 2.5 });
    this.places.coop = { x: -441, z: 14 };
  }

  // ===================== інстанси =====================
  buildInstances() {
    const dummy = new THREE.Object3D();
    const mk = (geo, mat, list, setter) => {
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      list.forEach((t, i) => { setter(t, dummy); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.frustumCulled = false;
      this.scene.add(im);
      return im;
    };
    const ty = (t) => (t.y !== undefined ? t.y : CURB);
    mk(pineGeo(), M.static, this.trees.pine, (t, d) => { d.position.set(t.x, ty(t), t.z); d.rotation.set(0, t.rot, 0); d.scale.setScalar(t.s); });
    mk(bareTreeGeo(), M.static, this.trees.bare, (t, d) => { d.position.set(t.x, ty(t), t.z); d.rotation.set(0, t.rot, 0); d.scale.setScalar(t.s); });
    const lampY = (l) => CURB + (l.y || 0);
    mk(lampGeo(), M.static, this.lamps, (l, d) => { d.position.set(l.x, lampY(l), l.z); d.rotation.set(0, l.ry, 0); d.scale.setScalar(l.park ? 0.7 : 1); });
    mk(lampHeadGeo(), M.lampHead, this.lamps, (l, d) => { d.position.set(l.x, lampY(l), l.z); d.rotation.set(0, l.ry, 0); d.scale.setScalar(l.park ? 0.7 : 1); });
    const pool = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const pools = mk(pool, M.pool, this.lamps, (l, d) => {
      const s = l.park ? 0.7 : 1;
      const ox = Math.sin(l.ry) * 1.45 * s, oz = Math.cos(l.ry) * 1.45 * s;
      const x = l.x + ox, z = l.z + oz;
      d.position.set(x, this.groundHeight(x, z) + 0.06, z); d.rotation.set(0, 0, 0); d.scale.set(13 * s, 1, 13 * s);
    });
    pools.renderOrder = 2;
    for (const l of this.lamps) {
      const s = l.park ? 0.7 : 1;
      l.hx = l.x + Math.sin(l.ry) * 1.45 * s; l.hz = l.z + Math.cos(l.ry) * 1.45 * s; l.hy = lampY(l) + 6.0 * s;
      this.addCircle(l.x, l.z, 0.2, 6, 'lamp');
    }
  }

  finalize() {
    const mats = { s: M.static, e: M.emis, f: M.facade, g: M.sign, r: M.road };
    for (const b of this.builders.values()) {
      if (b.empty) continue;
      const m = new THREE.Mesh(b.build(), mats[b.kind]);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      this.scene.add(m);
    }
    this.builders.clear();
    const gp = this.garland;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(gp.pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(gp.col, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(gp.seed, 1));
    g.computeBoundingSphere();
    this.garlandMat = garlandMaterial(0.16);
    const pts = new THREE.Points(g, this.garlandMat);
    pts.frustumCulled = false;
    pts.renderOrder = 3;
    this.scene.add(pts);
    this.garlandCount = gp.pos.length / 3;
  }

  // ===================== граф доріг для трафіку =====================
  buildGraph() {
    const nodes = [], edges = [];
    const id = (i, j) => i * 7 + j;
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) nodes.push({ id: id(i, j), x: ROADS[i], z: ROADS[j], edges: [], inner: true });
    const addNode = (x, z) => { const n = { id: nodes.length, x, z, edges: [], inner: false }; nodes.push(n); return n; };
    const N = addNode(0, PERIM), E = addNode(PERIM, 0), S = addNode(0, -PERIM), Wn = addNode(-PERIM, 0);
    const addEdge = (a, b, pts, lane, out) => {
      const e = { id: edges.length, a: a.id, b: b.id, pts, lane, out: !!out };
      let L = 0; e.cum = [0];
      for (let k = 1; k < pts.length; k++) { L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); e.cum.push(L); }
      e.len = L;
      edges.push(e); a.edges.push(e); b.edges.push(e);
      return e;
    };
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const a = nodes[id(i, j)];
      if (i < 6) { const b = nodes[id(i + 1, j)]; addEdge(a, b, [[a.x, a.z], [b.x, b.z]], K.LANE); }
      if (j < 6) { const b = nodes[id(i, j + 1)]; addEdge(a, b, [[a.x, a.z], [b.x, b.z]], K.LANE); }
    }
    addEdge(nodes[id(3, 6)], N, [[0, 360], [0, PERIM]], K.LANE, true);
    addEdge(nodes[id(3, 0)], S, [[0, -360], [0, -PERIM]], K.LANE, true);
    addEdge(nodes[id(6, 3)], E, [[360, 0], [PERIM, 0]], K.LANE, true);
    addEdge(nodes[id(0, 3)], Wn, [[-360, 0], [-PERIM, 0]], K.LANE, true);
    // кругова: чотири ребра з заокругленими кутами
    const c = PERIM - PR;
    const arc = (x, z, a0) => { const o = []; for (let i = 0; i <= 9; i++) { const a = a0 + (i / 9) * Math.PI / 2; o.push([x + Math.cos(a) * PR, z + Math.sin(a) * PR]); } return o; };
    addEdge(E, N, [[PERIM, 0], ...arc(c, c, 0), [0, PERIM]], K.LANE, true);
    addEdge(N, Wn, [[0, PERIM], ...arc(-c, c, Math.PI / 2), [-PERIM, 0]], K.LANE, true);
    addEdge(Wn, S, [[-PERIM, 0], ...arc(-c, -c, Math.PI), [0, -PERIM]], K.LANE, true);
    addEdge(S, E, [[0, -PERIM], ...arc(c, -c, Math.PI * 1.5), [PERIM, 0]], K.LANE, true);
    this.graph = { nodes, edges };
  }

  // Найближчий вузол графа
  nearestNode(x, z, innerOnly = false) {
    let best = null, bd = 1e9;
    for (const n of this.graph.nodes) {
      if (innerOnly && !n.inner) continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  query(minX, maxX, minZ, maxZ) { return this.statics.query(minX, maxX, minZ, maxZ, this.tmpQ); }

  update(time) {
    if (this.garlandMat) this.garlandMat.uniforms.uTime.value = time;
  }
}
