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

// Конус, вигнутий уздовж кривої (шапка Санти, пасма волосся)
function curvedCone(pts, r0, r1, radial = 10, n = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  const fr = curve.computeFrenetFrames(n, false);
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, c = curve.getPointAt(u), r = r0 + (r1 - r0) * Math.pow(u, 0.85);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const nx = fr.normals[i], bx = fr.binormals[i];
      pos.push(c.x + (nx.x * Math.cos(a) + bx.x * Math.sin(a)) * r, c.y + (nx.y * Math.cos(a) + bx.y * Math.sin(a)) * r, c.z + (nx.z * Math.cos(a) + bx.z * Math.sin(a)) * r);
    }
  }
  const tip = curve.getPointAt(1);
  pos.push(tip.x, tip.y, tip.z);
  const T = (n + 1) * radial;
  for (let i = 0; i < n; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = a + radial, d = b + radial;
    idx.push(a, c, b, b, c, d);
  }
  for (let j = 0; j < radial; j++) idx.push(n * radial + j, T, n * radial + ((j + 1) % radial));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function buildGeometry(spec) {
  const pos = [], nor = [], col = [], si = [], sw = [];
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), cc = new THREE.Color();
  const add = (geo, bone, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    _e.set(rx, ry, rz); _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    nm.getNormalMatrix(_m);
    cc.set(color);
    const P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(_m);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); col.push(cc.r, cc.g, cc.b);
      si.push(BI[bone], 0, 0, 0); sw.push(1, 0, 0, 0);
    }
  };
  const hi = !!spec.hero;
  const S = new THREE.SphereGeometry(1, hi ? 20 : 12, hi ? 14 : 9), Sl = new THREE.SphereGeometry(1, 10, 7), Sx = new THREE.SphereGeometry(1, 7, 5);
  const Cap = (r, l) => new THREE.CapsuleGeometry(r, l, hi ? 4 : 3, hi ? 12 : 8);
  const Cyl = new THREE.CylinderGeometry(1, 1, 1, hi ? 14 : 10), Cone = new THREE.ConeGeometry(1, 1, 10), Box = new THREE.BoxGeometry(1, 1, 1);
  const Tor = new THREE.TorusGeometry(1, 0.35, 6, 14);
  const darker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();
  const { skin, jacket, pants, boots, hat, hatColor, hair, beard, scarf, glasses, coat, gloves } = spec;
  const hoodie = !!spec.hoodie, cargo = !!spec.cargo;

  // ---------- тулуб ----------
  if (hoodie) {
    const jd = darker(jacket, 0.8);
    add(Cap(0.205, 0.28), 'chest', jacket, 0, 1.26, 0, 1.12, 1, 0.8);
    add(Cap(0.19, 0.14), 'spine', jacket, 0, 1.05, 0, 1.16, 1, 0.84);
    add(Cyl, 'hips', jd, 0, 0.92, 0, 0.215, 0.07, 0.17);
    // капюшон, що лежить на спині
    add(new THREE.TorusGeometry(0.12, 0.05, 8, 16, Math.PI * 1.25), 'chest', jacket, 0, 1.48, -0.02, 1.05, 1, 1.1, Math.PI / 2 + 0.25, 0, Math.PI * 0.125 + Math.PI);
    add(S, 'chest', jd, 0, 1.4, -0.16, 0.16, 0.12, 0.06, 0.2);
    // шнурки
    for (const s of [1, -1]) {
      add(Cyl, 'chest', 0xe9e9e9, s * 0.05, 1.425, 0.15, 0.007, 0.085, 0.007, 0.12, 0, s * 0.08);
      add(Sx, 'chest', 0xd0d0d0, s * 0.054, 1.382, 0.158, 0.011, 0.016, 0.011);
    }
    // «кенгуру» кишеня
    add(Box, 'spine', jd, 0, 1.02, 0.158, 0.27, 0.13, 0.02);
    add(Box, 'spine', darker(jacket, 0.6), 0, 1.085, 0.17, 0.2, 0.008, 0.008);
  } else {
    add(Box, 'hips', pants, 0, 0.95, 0, 0.34, 0.2, 0.22);
    add(Cap(0.19, 0.3), 'chest', jacket, 0, 1.27, 0, 1.08, 1, 0.74);
    add(Cap(0.17, 0.12), 'spine', jacket, 0, 1.06, 0, 1.12, 1, 0.8);
    if (coat) add(new THREE.CylinderGeometry(0.2, 0.27, 0.5, 10), 'hips', jacket, 0, 0.82, 0, 1, 1, 0.85);
    add(Box, 'chest', 0x222222, 0, 1.25, 0.14, 0.025, 0.42, 0.02);
    // комір і кишені
    add(new THREE.TorusGeometry(0.1, 0.035, 6, 14), 'chest', darker(jacket, 0.85), 0, 1.47, 0, 1.05, 1, 0.95, Math.PI / 2);
    for (const s of [1, -1]) add(Box, 'spine', darker(jacket, 0.75), s * 0.1, 1.02, 0.135, 0.09, 0.012, 0.02);
  }
  add(Cyl, 'neck', skin, 0, 1.52, 0, 0.058, 0.11, 0.058);

  // ---------- голова й обличчя ----------
  const HX = 0.135, HY = 0.15, HZ = 0.135, HC = 1.69;
  const fz = (x, y) => HZ * Math.sqrt(Math.max(0, 1 - (x / HX) ** 2 - ((y - HC) / HY) ** 2));
  add(S, 'head', skin, 0, HC, 0, HX, HY, HZ);
  add(S, 'head', skin, 0, 1.63, 0.035, 0.105, 0.075, 0.1);
  const eye = spec.eyes || 0x3a2414;
  for (const s of [1, -1]) {
    const ex = s * 0.05, ey = 1.703, ez = fz(ex, ey);
    add(Sl, 'head', 0xffffff, ex, ey, ez - 0.006, 0.03, 0.024, 0.012);
    add(Sx, 'head', eye, ex + s * 0.002, ey - 0.002, ez + 0.003, 0.016, 0.018, 0.006);
    add(Sx, 'head', 0x0a0a0a, ex + s * 0.002, ey - 0.002, ez + 0.006, 0.009, 0.01, 0.004);
    add(Sx, 'head', 0xffffff, ex - 0.005, ey + 0.004, ez + 0.009, 0.004, 0.004, 0.002);
    // повіка (напівприкриті «круті» очі у героя)
    add(Box, 'head', darker(skin, 0.6), ex, ey + (spec.cool ? 0.008 : 0.013), ez + 0.002, 0.036, spec.cool ? 0.008 : 0.005, 0.01, 0, 0, -s * 0.06);
    if (spec.cool) add(Sl, 'head', skin, ex, ey + 0.017, ez - 0.002, 0.032, 0.012, 0.012);
    // брови
    const by = 1.742 + (spec.cool && s < 0 ? 0.006 : 0);
    add(Box, 'head', hair === 0xdddddd ? 0xbdbdbd : darker(hair || 0x3b2416, 0.75), s * 0.05, by, fz(s * 0.05, by) + 0.004, 0.056, spec.cool ? 0.016 : 0.012, 0.012, 0, 0, -s * (spec.cool ? 0.1 : 0.16));
    // вуха
    add(Sl, 'head', skin, s * 0.136, 1.69, -0.005, 0.024, 0.042, 0.032);
    add(Sx, 'head', darker(skin, 0.8), s * 0.146, 1.69, -0.0, 0.01, 0.026, 0.018);
    // рум'янець
    if (spec.kid) add(Sx, 'head', 0xff8f8f, s * 0.075, 1.66, fz(s * 0.075, 1.66) - 0.003, 0.022, 0.014, 0.006);
  }
  // ніс
  add(Sl, 'head', darker(skin, 0.93), 0, 1.668, fz(0, 1.668) + 0.008, 0.022, 0.032, 0.026, 0.25);
  add(Sx, 'head', darker(skin, 0.9), 0, 1.65, fz(0, 1.65) + 0.022, 0.018, 0.014, 0.014);
  // рот: усмішка (у героя — кривувата)
  {
    const mx = spec.cool ? 0.008 : 0, my = 1.618;
    add(new THREE.TorusGeometry(1, 0.16, 4, 12, Math.PI), 'head', 0x5a2018, mx, my + 0.012, fz(mx, my) + 0.03, 0.032, 0.02, 0.02, 0, 0, Math.PI + (spec.cool ? 0.18 : 0));
  }
  if (glasses) for (const s of [1, -1]) add(Tor, 'head', 0x111111, s * 0.05, 1.705, 0.135, 0.036, 0.034, 0.03);
  if (beard) {
    add(S, 'head', 0xf2f2f2, 0, 1.6, 0.07, 0.12, 0.11, 0.09);
    add(S, 'head', 0xf2f2f2, 0, 1.655, 0.125, 0.07, 0.025, 0.03);
  }
  if (spec.stubble) {
    const sc = spec.stubble;
    add(new THREE.SphereGeometry(1, 18, 10, -0.2, Math.PI + 0.4, Math.PI * 0.58, Math.PI * 0.42), 'head', sc, 0, HC, 0.004, HX * 1.035, HY * 1.03, HZ * 1.04);
    add(new THREE.SphereGeometry(1, 14, 8, -0.2, Math.PI + 0.4, Math.PI * 0.55, Math.PI * 0.45), 'head', sc, 0, 1.63, 0.037, 0.109, 0.079, 0.104);
    add(Box, 'head', sc, 0, 1.641, fz(0, 1.641) + 0.026, 0.05, 0.012, 0.012);
    for (const s of [1, -1]) add(Box, 'head', sc, s * 0.128, 1.69, 0.03, 0.018, 0.08, 0.03, 0, 0, s * 0.05);
  }
  // ---------- волосся ----------
  if (hair && hat !== 'ushanka' && hat !== 'santa') add(S, 'head', hair, 0, 1.73, -0.015, 0.145, 0.12, 0.145);
  if (hair && hat === 'santa') {
    add(S, 'head', hair, 0, 1.712, -0.028, 0.142, 0.118, 0.14);
    // чубчик, що вибивається з-під шапки
    const tufts = [[0.07, 0.02], [0.03, -0.01], [-0.015, 0.0], [-0.06, 0.02], [-0.1, 0.05]];
    for (const [x, d] of tufts) add(curvedCone([[x, 1.79, 0.1], [x - 0.02, 1.772 - d, 0.135], [x - 0.05, 1.745 - d, 0.142]], 0.025, 0.004, 7, 6), 'head', hair);
    for (const s of [1, -1]) add(curvedCone([[s * 0.13, 1.77, 0.0], [s * 0.142, 1.73, 0.02], [s * 0.138, 1.7, 0.03]], 0.024, 0.006, 7, 5), 'head', hair);
  }
  if (hair === 0x6b3a1f && spec.long) add(Box, 'head', hair, 0, 1.6, -0.1, 0.24, 0.26, 0.06);
  // ---------- шапки ----------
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
    // пухнаста облямівка + м'який ковпак, що звисає набік, і помпон
    add(new THREE.TorusGeometry(0.142, 0.042, 8, 22), 'head', 0xffffff, 0, 1.79, -0.01, 1, 1, 1.02, Math.PI / 2 - 0.18);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; add(Sx, 'head', 0xf4f4f4, Math.cos(a) * 0.145, 1.79 + Math.sin(a) * 0.026 + 0.012, Math.sin(a) * 0.148 - 0.01, 0.038, 0.034, 0.03); }
    add(curvedCone([[0, 1.8, -0.015], [0.005, 1.9, -0.05], [-0.06, 1.97, -0.11], [-0.15, 1.94, -0.17], [-0.2, 1.86, -0.19]], 0.135, 0.022, hi ? 14 : 10, hi ? 14 : 10), 'head', hatColor || 0xd62828);
    add(S, 'head', 0xffffff, -0.205, 1.84, -0.19, 0.05, 0.05, 0.05);
  } else if (hat === 'cap') {
    add(S, 'head', hatColor, 0, 1.75, -0.01, 0.145, 0.1, 0.145);
    add(Box, 'head', hatColor, 0, 1.76, 0.15, 0.2, 0.02, 0.12);
  }
  if (scarf) {
    add(Tor, 'chest', scarf, 0, 1.48, 0, 0.11, 0.11, 0.09, Math.PI / 2);
    add(Box, 'chest', scarf, 0.06, 1.33, 0.15, 0.07, 0.22, 0.03, 0.15);
  }
  // ---------- руки ----------
  for (const [s, ua, fa, hd] of [[1, 'uaL', 'faL', 'handL'], [-1, 'uaR', 'faR', 'handR']]) {
    if (hoodie) {
      add(Cap(0.074, 0.18), ua, jacket, s * 0.22, 1.3, 0, 1, 1, 1);
      add(Cap(0.068, 0.15), fa, jacket, s * 0.222, 1.05, 0, 1, 1, 1);
      add(Cyl, fa, darker(jacket, 0.78), s * 0.222, 0.955, 0.005, 0.056, 0.06, 0.056);
    } else {
      add(Cap(0.062, 0.18), ua, jacket, s * 0.215, 1.3, 0, 1, 1, 1);
      add(Cap(0.056, 0.17), fa, jacket, s * 0.22, 1.04, 0, 1, 1, 1);
    }
    // кисть: долоня, пальці, великий палець
    const hc = gloves || skin;
    add(Sl, hd, hc, s * 0.222, 0.88, 0.01, 0.042, 0.052, 0.03);
    add(Box, hd, hc, s * 0.222, 0.83, 0.018, 0.06, 0.05, 0.034, 0.25);
    add(Cap(0.014, 0.03), hd, hc, s * 0.25, 0.865, 0.035, 1, 1, 1, 0.5, 0, s * 0.4);
  }
  // ---------- ноги ----------
  for (const [s, th, sh] of [[1, 'thL', 'shL'], [-1, 'thR', 'shR']]) {
    if (cargo) {
      add(Cap(0.1, 0.28), th, pants, s * 0.1, 0.71, 0, 1, 1, 1);
      add(Cap(0.096, 0.3), sh, pants, s * 0.1, 0.3, 0, 1, 1, 1);
      // бокові кишені карго з клапанами
      add(Box, th, darker(pants, 0.85), s * 0.198, 0.64, 0.0, 0.03, 0.14, 0.13);
      add(Box, th, darker(pants, 0.7), s * 0.205, 0.715, 0.0, 0.03, 0.035, 0.135);
      add(new THREE.TorusGeometry(0.093, 0.02, 6, 14), sh, pants, s * 0.1, 0.13, 0.0, 1, 1, 1.05, Math.PI / 2);
    } else {
      add(Cap(0.085, 0.28), th, pants, s * 0.1, 0.71, 0, 1, 1, 1);
      add(Cap(0.072, 0.3), sh, pants, s * 0.1, 0.3, 0, 1, 1, 1);
    }
    if (spec.sneakers) {
      const [up, ac] = spec.sneakers;
      add(Box, sh, 0xf4f4f4, s * 0.1, 0.022, 0.045, 0.125, 0.044, 0.3);
      add(Sl, sh, up, s * 0.1, 0.07, 0.04, 0.062, 0.058, 0.145);
      add(Sl, sh, ac, s * 0.1, 0.06, 0.135, 0.058, 0.04, 0.06);
      add(Sl, sh, ac, s * 0.1, 0.075, -0.07, 0.06, 0.05, 0.055);
      add(Box, sh, ac, s * (0.1 + 0.052), 0.07, 0.03, 0.012, 0.04, 0.16, 0.2);
      add(Box, sh, ac, s * (0.1 - 0.052), 0.07, 0.03, 0.012, 0.04, 0.16, 0.2);
      for (let k = 0; k < 3; k++) add(Box, sh, 0xffffff, s * 0.1, 0.112 - k * 0.006, 0.07 - k * 0.03, 0.05, 0.01, 0.012, 0.3);
    } else {
      add(Box, sh, boots, s * 0.1, 0.055, 0.02, 0.13, 0.11, 0.22);
      add(Sl, sh, boots, s * 0.1, 0.06, 0.12, 0.066, 0.055, 0.07);
      add(Box, sh, 0x1a1a1a, s * 0.1, 0.008, 0.04, 0.135, 0.016, 0.28);
    }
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

// Принт на худі (текст + шапочка випускника), вигнутий по грудях
let PRINT = null;
function printDecal(text) {
  if (!PRINT) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#f2f2f2'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 104px Georgia, "Times New Roman", serif';
    x.fillText(text, 256, 92, 490);
    // шапочка випускника
    x.beginPath(); x.moveTo(256, 160); x.lineTo(316, 184); x.lineTo(256, 208); x.lineTo(196, 184); x.closePath(); x.fill();
    x.fillRect(226, 196, 60, 22);
    x.fillRect(306, 186, 5, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = toon(0xffffff, { map: tex, transparent: true, alphaTest: 0.35, depthWrite: false });
    // вигнута площина по еліпсу грудей
    const W = 0.25, H = 0.125, xr = 0.205 * 1.12, zr = 0.205 * 0.8;
    const g = new THREE.PlaneGeometry(W, H, 14, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const px = p.getX(i); p.setZ(i, zr * Math.sqrt(Math.max(0, 1 - (px / xr) ** 2)) + 0.005); }
    g.computeVertexNormals();
    PRINT = { g, mat };
  }
  const m = new THREE.Mesh(PRINT.g, PRINT.mat);
  m.renderOrder = 2;
  return m;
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
    if (spec.print) {
      const d = printDecal(spec.print);
      d.position.set(0, 1.29 - JOINT.chest[1], 0);
      bones.chest.add(d);
    }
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
    } else if (m === 'phone') {
      // телефон біля вуха, друга рука жестикулює
      uaRx = -0.35; uaRz = -0.55; faR = -2.35; headX = 0.05; headY = Math.sin(this.t * 1.1) * 0.12;
      uaLx = -0.25 + Math.sin(this.t * 3.3) * 0.25; faL = -0.9 + Math.sin(this.t * 4.1) * 0.2;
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
