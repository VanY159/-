// Персонажі: процедурна модель зі скелетом (одна SkinnedMesh) та процедурна анімація
import * as THREE from 'three';
import { M, toon } from './materials.js';
import { clamp, lerp, damp } from './util.js';

const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'uaL', 'faL', 'handL', 'uaR', 'faR', 'handR', 'thL', 'shL', 'thR', 'shR'];
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));
// позиції суглобів у позі прив'язки (дорослий, ноги на y=0)
const JOINT = {
  hips: [0, 0.95, 0], spine: [0, 1.05, 0], chest: [0, 1.3, 0], neck: [0, 1.5, 0], head: [0, 1.58, 0],
  uaL: [0.21, 1.44, 0], faL: [0.22, 1.16, 0], handL: [0.22, 0.91, 0],
  uaR: [-0.21, 1.44, 0], faR: [-0.22, 1.16, 0], handR: [-0.22, 0.91, 0],
  thL: [0.1, 0.92, 0], shL: [0.1, 0.5, 0], thR: [-0.1, 0.92, 0], shR: [-0.1, 0.5, 0],
};
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', uaL: 'chest', faL: 'uaL', handL: 'faL', uaR: 'chest', faR: 'uaR', handR: 'faR', thL: 'hips', shL: 'thL', thR: 'hips', shR: 'thR' };

const geoCache = new Map();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

function buildGeometry(spec) {
  const pos = [], nor = [], col = [], si = [], sw = [];
  const add = (geo, bone, color, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    const nm = new THREE.Matrix3().getNormalMatrix(_m);
    const c = new THREE.Color(color);
    const P = g.attributes.position, N = g.attributes.normal;
    const v = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(_m);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
      si.push(BI[bone], 0, 0, 0); sw.push(1, 0, 0, 0);
    }
  };
  const S = new THREE.SphereGeometry(1, 12, 9), Sl = new THREE.SphereGeometry(1, 8, 6);
  const Cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);
  const Cyl = new THREE.CylinderGeometry(1, 1, 1, 10), Cone = new THREE.ConeGeometry(1, 1, 10), Box = new THREE.BoxGeometry(1, 1, 1);
  const Tor = new THREE.TorusGeometry(1, 0.35, 6, 14);
  const { skin, jacket, pants, boots, hat, hatColor, hair, beard, scarf, glasses, coat, gloves } = spec;
  // тулуб
  add(Box, 'hips', pants, 0, 0.95, 0, 0.34, 0.2, 0.22);
  add(Cap(0.19, 0.3), 'chest', jacket, 0, 1.27, 0, 1.08, 1, 0.74);
  add(Cap(0.17, 0.12), 'spine', jacket, 0, 1.06, 0, 1.12, 1, 0.8);
  if (coat) add(new THREE.CylinderGeometry(0.2, 0.27, 0.5, 10), 'hips', jacket, 0, 0.82, 0, 1, 1, 0.85);
  // застібка куртки
  add(Box, 'chest', 0x222222, 0, 1.25, 0.14, 0.025, 0.42, 0.02);
  add(Cyl, 'neck', skin, 0, 1.52, 0, 0.06, 0.1, 0.06);
  // голова
  add(S, 'head', skin, 0, 1.69, 0, 0.135, 0.15, 0.135);
  add(Sl, 'head', 0xe8a37a, 0, 1.675, 0.13, 0.032, 0.03, 0.035);
  add(Sl, 'head', 0x111111, 0.048, 1.715, 0.118, 0.022, 0.026, 0.015);
  add(Sl, 'head', 0x111111, -0.048, 1.715, 0.118, 0.022, 0.026, 0.015);
  add(Box, 'head', 0x3b2416, 0.05, 1.75, 0.12, 0.05, 0.012, 0.01, 0, 0, -0.15);
  add(Box, 'head', 0x3b2416, -0.05, 1.75, 0.12, 0.05, 0.012, 0.01, 0, 0, 0.15);
  add(Box, 'head', 0x8a3b2e, 0, 1.625, 0.125, 0.05, 0.012, 0.012);
  add(Sl, 'head', skin, 0.135, 1.69, 0, 0.025, 0.04, 0.03);
  add(Sl, 'head', skin, -0.135, 1.69, 0, 0.025, 0.04, 0.03);
  if (glasses) {
    add(Tor, 'head', 0x111111, 0.05, 1.715, 0.13, 0.035, 0.035, 0.03);
    add(Tor, 'head', 0x111111, -0.05, 1.715, 0.13, 0.035, 0.035, 0.03);
  }
  if (beard) {
    add(S, 'head', 0xf2f2f2, 0, 1.6, 0.07, 0.12, 0.11, 0.09);
    add(S, 'head', 0xf2f2f2, 0, 1.655, 0.12, 0.07, 0.025, 0.03);
  }
  if (hair && hat !== 'ushanka' && hat !== 'santa') add(S, 'head', hair, 0, 1.73, -0.015, 0.145, 0.12, 0.145);
  if (hair === 0x6b3a1f && spec.long) add(Box, 'head', hair, 0, 1.6, -0.1, 0.24, 0.26, 0.06);
  if (hat === 'beanie') {
    add(S, 'head', hatColor, 0, 1.76, -0.01, 0.15, 0.11, 0.15);
    add(Cyl, 'head', 0xffffff, 0, 1.75, -0.01, 0.152, 0.04, 0.152);
    add(Sl, 'head', 0xffffff, 0, 1.885, -0.01, 0.05, 0.05, 0.05);
  } else if (hat === 'ushanka') {
    add(S, 'head', hatColor, 0, 1.77, -0.01, 0.17, 0.12, 0.17);
    add(Box, 'head', hatColor, 0.14, 1.68, 0, 0.05, 0.14, 0.12);
    add(Box, 'head', hatColor, -0.14, 1.68, 0, 0.05, 0.14, 0.12);
    add(Box, 'head', hatColor, 0, 1.79, 0.13, 0.24, 0.07, 0.05);
  } else if (hat === 'santa') {
    add(Cyl, 'head', 0xffffff, 0, 1.77, 0, 0.155, 0.06, 0.155);
    add(Cone, 'head', 0xd62828, 0.02, 1.92, -0.04, 0.14, 0.28, 0.14, -0.5, 0, -0.2);
    add(Sl, 'head', 0xffffff, 0.06, 2.0, -0.14, 0.05, 0.05, 0.05);
  } else if (hat === 'cap') {
    add(S, 'head', hatColor, 0, 1.75, -0.01, 0.145, 0.1, 0.145);
    add(Box, 'head', hatColor, 0, 1.76, 0.15, 0.2, 0.02, 0.12);
  }
  if (scarf) {
    add(Tor, 'chest', scarf, 0, 1.48, 0, 0.11, 0.11, 0.09, Math.PI / 2);
    add(Box, 'chest', scarf, 0.06, 1.33, 0.15, 0.07, 0.22, 0.03, 0.15);
  }
  // руки
  for (const [s, ua, fa, hd] of [[1, 'uaL', 'faL', 'handL'], [-1, 'uaR', 'faR', 'handR']]) {
    add(Cap(0.062, 0.18), ua, jacket, s * 0.215, 1.3, 0, 1, 1, 1);
    add(Cap(0.056, 0.17), fa, jacket, s * 0.22, 1.04, 0, 1, 1, 1);
    add(S, hd, gloves || skin, s * 0.22, 0.88, 0.01, 0.055, 0.065, 0.05);
  }
  // ноги
  for (const [s, th, sh] of [[1, 'thL', 'shL'], [-1, 'thR', 'shR']]) {
    add(Cap(0.085, 0.28), th, pants, s * 0.1, 0.71, 0, 1, 1, 1);
    add(Cap(0.072, 0.3), sh, pants, s * 0.1, 0.3, 0, 1, 1, 1);
    add(Box, sh, boots, s * 0.1, 0.055, 0.04, 0.13, 0.11, 0.26);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.computeBoundingSphere();
  g.boundingSphere.radius = 1.6;
  return g;
}

let charMat = null;
export function charMaterial() {
  if (!charMat) charMat = toon(0xffffff, { vertexColors: true });
  return charMat;
}

export const PALETTE = {
  skin: [0xf1c27d, 0xe0ac69, 0xffdbac, 0xc68642, 0x8d5524, 0xf5d0b0],
  jacket: [0xd62828, 0x1e5bd8, 0x2a9d4a, 0xf6c90e, 0x7b2cbf, 0xf08a4b, 0x264653, 0xe76f51, 0x0aa3a8, 0xff7aa2, 0x3d405b],
  pants: [0x23304f, 0x2b2b2b, 0x4a3b2e, 0x3f4a5a, 0x1f3b2e],
  hat: [0xd62828, 0x1e5bd8, 0xffffff, 0x2a9d4a, 0xf6c90e, 0xff7aa2, 0x222222],
  hair: [0x2b1d14, 0x6b3a1f, 0xd9b15a, 0x111111, 0x8a8a8a],
};

export function randomSpec(rng, kid = false) {
  return {
    skin: rng.pick(PALETTE.skin), jacket: rng.pick(PALETTE.jacket), pants: rng.pick(PALETTE.pants), boots: rng.pick([0x2b1d14, 0x111111, 0x5a3a22]),
    hat: rng.pick(['beanie', 'beanie', 'ushanka', 'none', 'cap', 'santa']), hatColor: rng.pick(PALETTE.hat), hair: rng.pick(PALETTE.hair),
    beard: !kid && rng.chance(0.12), scarf: rng.chance(0.55) ? rng.pick(PALETTE.jacket) : null, glasses: rng.chance(0.15), coat: !kid && rng.chance(0.3),
    gloves: rng.chance(0.5) ? rng.pick(PALETTE.jacket) : null, long: rng.chance(0.4), kid,
  };
}

export class Character {
  constructor(spec, key = null) {
    const k = key || JSON.stringify(spec);
    let geo = geoCache.get(k);
    if (!geo) { geo = buildGeometry(spec); geoCache.set(k, geo); }
    const bones = {};
    const list = [];
    for (const name of BONES) {
      const b = new THREE.Bone();
      b.name = name;
      bones[name] = b;
      list.push(b);
    }
    for (const name of BONES) {
      const j = JOINT[name];
      if (PARENT[name]) {
        const pj = JOINT[PARENT[name]];
        bones[name].position.set(j[0] - pj[0], j[1] - pj[1], j[2] - pj[2]);
        bones[PARENT[name]].add(bones[name]);
      } else bones[name].position.set(j[0], j[1], j[2]);
    }
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    const mesh = new THREE.SkinnedMesh(geo, charMaterial());
    mesh.add(bones.hips);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(list));
    mesh.frustumCulled = false;
    this.pivot.add(mesh);
    this.mesh = mesh;
    this.b = bones;
    this.scale = spec.kid ? 0.66 : 1;
    if (spec.kid) { this.pivot.scale.setScalar(0.66); bones.head.scale.setScalar(1.25); }
    this.phase = Math.random() * 6;
    this.t = Math.random() * 10;
    this.mode = 'idle';
    this.blend = 0;
    this.spec = spec;
    // проста кругла тінь
    this.shadow = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.03;
    this.shadow.scale.setScalar(this.scale);
    this.root.add(this.shadow);
    this.hipsY = JOINT.hips[1];
    this.holding = null;
  }

  // speed — м/с; mode: idle|walk|run|wave|talk|cheer|down|sit|carry|skate|dizzy|push|jump|fall
  animate(dt, speed, mode = null) {
    const b = this.b;
    this.t += dt;
    const m = mode || (speed > 3.2 ? 'run' : speed > 0.25 ? 'walk' : 'idle');
    this.mode = m;
    const run = m === 'run';
    const moving = m === 'walk' || run || m === 'skate';
    if (moving) this.phase += dt * (run ? 9.5 : m === 'skate' ? 3.2 : 6.2) * (run ? Math.min(1.4, speed / 5) : Math.min(1.5, Math.max(0.6, speed / 1.4)));
    const ph = this.phase;
    const A = run ? 0.95 : m === 'skate' ? 0.55 : 0.55;
    const k = 1 - Math.exp(-dt * 12);
    const set = (bone, x, y, z) => {
      bone.rotation.x += (x - bone.rotation.x) * k;
      bone.rotation.y += (y - bone.rotation.y) * k;
      bone.rotation.z += (z - bone.rotation.z) * k;
    };
    let hipsY = this.hipsY, lean = 0;
    let thL = 0, thR = 0, shL = 0, shR = 0, uaLx = 0, uaRx = 0, uaLz = 0.08, uaRz = -0.08, faL = -0.15, faR = -0.15, headX = 0, headY = 0, spineZ = 0;
    if (moving) {
      const s = Math.sin(ph), c = Math.cos(ph);
      thL = -s * A; thR = s * A;
      shL = Math.max(0, Math.sin(ph + 1.6)) * (run ? 1.5 : 0.9);
      shR = Math.max(0, Math.sin(ph + 1.6 + Math.PI)) * (run ? 1.5 : 0.9);
      uaLx = s * A * 0.8; uaRx = -s * A * 0.8;
      faL = -0.3 - (run ? 0.9 : 0.2); faR = faL;
      hipsY += Math.abs(c) * (run ? 0.06 : 0.03) - (run ? 0.04 : 0);
      lean = run ? 0.22 : 0.05;
      if (m === 'skate') { uaLz = 0.6; uaRz = -0.6; lean = 0.25; spineZ = s * 0.12; }
    } else if (m === 'idle') {
      const br = Math.sin(this.t * 1.7) * 0.03;
      lean = br; uaLz = 0.1 + br; uaRz = -0.1 - br;
      headY = Math.sin(this.t * 0.4) * 0.35 * (Math.sin(this.t * 0.13) > 0.3 ? 1 : 0);
    } else if (m === 'wave') {
      uaRz = -2.6; faR = -0.2 + Math.sin(this.t * 9) * 0.0; uaRx = 0;
      b.faR.rotation.z = Math.sin(this.t * 9) * 0.5;
      headX = -0.1;
    } else if (m === 'talk') {
      uaRx = -0.6 + Math.sin(this.t * 4) * 0.25; faR = -0.9; uaLx = -0.3 + Math.sin(this.t * 3.1 + 1) * 0.2; faL = -0.7;
      headX = Math.sin(this.t * 6) * 0.06; headY = Math.sin(this.t * 1.3) * 0.15;
    } else if (m === 'cheer') {
      const j = Math.abs(Math.sin(this.t * 7));
      uaLz = 2.7 + Math.sin(this.t * 14) * 0.2; uaRz = -2.7 - Math.sin(this.t * 14) * 0.2; faL = 0; faR = 0;
      hipsY += j * 0.18; thL = -j * 0.4; thR = -j * 0.4; shL = j * 0.8; shR = j * 0.8;
    } else if (m === 'carry') {
      uaLx = -1.0; uaRx = -1.0; faL = -0.6; faR = -0.6; uaLz = -0.15; uaRz = 0.15;
      if (speed > 0.25) { const s = Math.sin(ph); thL = -s * 0.5; thR = s * 0.5; shL = Math.max(0, Math.sin(ph + 1.6)) * 0.8; shR = Math.max(0, Math.sin(ph + 1.6 + Math.PI)) * 0.8; this.phase += dt * 6; }
    } else if (m === 'push') {
      uaLx = -1.35; uaRx = -1.35; faL = -0.1; faR = -0.1; lean = 0.15 + Math.sin(this.t * 10) * 0.05;
    } else if (m === 'sit') {
      thL = -1.45; thR = -1.45; shL = 1.45; shR = 1.45; hipsY = 0.5; uaLx = -0.8; uaRx = -0.8; faL = -0.6; faR = -0.6;
    } else if (m === 'down' || m === 'dizzy') {
      uaLz = 1.3; uaRz = -1.3; thL = -0.1; thR = 0.15; headY = Math.sin(this.t * 3) * 0.3;
    } else if (m === 'jump') {
      thL = -0.6; thR = -0.3; shL = 0.9; shR = 0.6; uaLz = 0.9; uaRz = -0.9;
    } else if (m === 'fall') {
      uaLz = 2.2 + Math.sin(this.t * 20) * 0.4; uaRz = -2.2 - Math.sin(this.t * 20) * 0.4; thL = -0.8; thR = 0.6; shL = 0.8;
    }
    b.hips.position.y = damp(b.hips.position.y, hipsY, 14, dt);
    set(b.spine, lean, 0, spineZ);
    set(b.chest, lean * 0.4, 0, 0);
    set(b.head, headX, headY, 0);
    set(b.thL, thL, 0, 0); set(b.thR, thR, 0, 0);
    set(b.shL, shL, 0, 0); set(b.shR, shR, 0, 0);
    set(b.uaL, uaLx, 0, uaLz); set(b.uaR, uaRx, 0, uaRz);
    set(b.faL, faL, 0, b.faL.rotation.z * 0.9);
    if (m !== 'wave') set(b.faR, faR, 0, b.faR.rotation.z * 0.9); else b.faR.rotation.x += (faR - b.faR.rotation.x) * k;
    // лежачи
    const lying = m === 'down' || m === 'dizzy';
    this.pivot.rotation.x = damp(this.pivot.rotation.x, lying ? -Math.PI / 2 : 0, 8, dt);
    this.pivot.position.y = damp(this.pivot.position.y, lying ? 0.15 * this.scale : 0, 8, dt);
  }

  // Прикріпити предмет до правої руки
  hold(obj) {
    if (this.holding) this.b.handR.remove(this.holding);
    this.holding = obj;
    if (obj) { obj.position.set(0, -0.05, 0.12); this.b.handR.add(obj); }
  }
}

const SHADOW_GEO = new THREE.CircleGeometry(0.42, 16);
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000010, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
