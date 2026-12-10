// Детальна модель авто героя: сріблястий універсал. Кузов «лофтом» з поперечних перерізів,
// далі на поверхню кладуться фари, решітка, ліхтарі, хром, рейлінги, спойлер, фаркоп тощо.
import * as THREE from 'three';
import { GeoBuilder, UNIT } from './geo.js';
import { CAR_TYPES, creaseNormals, wheelGeos } from './carModel.js';

const CHROME = 0xe2e6ec, BLACK = 0x121318, DARK = 0x1b1d22, UNDER = 0x0c0d10, SMOKE = 0x58606b, STEEL = 0x3d4046;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const sstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// Монотонна кубічна інтерполяція (без «перельотів»)
function mono(pts) {
  const n = pts.length, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const md = (lo + hi) >> 1; if (xs[md] > x) hi = md; else lo = md; }
    const h = xs[hi] - xs[lo], t = (x - xs[lo]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[lo] + (t3 - 2 * t2 + t) * h * m[lo] + (-2 * t3 + 3 * t2) * ys[hi] + (t3 - t2) * h * m[hi];
  };
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _sc = new THREE.Vector3();
const AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
// Примітив, вісь якого (axis) дивиться в напрямку dir
function place(b, geo, p, axis, dir, sx, sy, sz, color, mul = 1, spin = 0) {
  _vB.set(dir[0], dir[1], dir[2]).normalize();
  _q.setFromUnitVectors(axis, _vB);
  if (spin) _q.multiply(_q2.setFromAxisAngle(axis, spin));
  _m4.compose(_vA.set(p[0], p[1], p[2]), _q, _sc.set(sx, sy, sz));
  b.geo(geo, _m4, color, mul);
}
function tube(b, pts, r, color, mul = 1, geo = UNIT.cyl8) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1];
    const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    if (len < 1e-5) continue;
    place(b, geo, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], AY, d, r, len + r * 0.7, r, color, mul);
  }
}
function triO(b, a, c, d, color, hint, mul) {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * nx + ny * ny + nz * nz < 1e-14) return;
  const h = hint(a);
  if (nx * h[0] + ny * h[1] + nz * h[2] < 0) b.tri(a, d, c, color, mul); else b.tri(a, c, d, color, mul);
}
function patch(b, fn, nu, nv, color, hint, mul = 1) {
  const P = [];
  for (let i = 0; i <= nu; i++) { const row = []; for (let j = 0; j <= nv; j++) row.push(fn(i / nu, j / nv)); P.push(row); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = P[i][j], bb = P[i + 1][j], c = P[i + 1][j + 1], d = P[i][j + 1];
    triO(b, a, bb, c, color, hint, mul); triO(b, a, c, d, color, hint, mul);
  }
}
const OUT = (p) => [p[0], (p[1] - 0.6) * 0.5, p[2] * 0.6];
const add = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k];

export function buildHeroBody() {
  const t = CAR_TYPES.hero;
  const fU = t.L / 2, rU = -t.L / 2, fa = t.wb / 2, ra = -t.wb / 2, R = t.R, HW = t.W / 2, AR = 0.42;

  // --- силует (z → висота) ---
  const yTopC = mono([[-2.45, 0.99], [-2.4, 1.01], [-2.33, 1.05], [-2.25, 1.17], [-2.17, 1.32], [-2.09, 1.41], [-1.95, 1.462], [-1.2, 1.485], [-0.55, 1.478], [-0.38, 1.455], [-0.2, 1.39], [0.05, 1.27], [0.3, 1.13], [0.5, 1.02], [0.62, 0.958], [0.8, 0.935], [1.4, 0.9], [2.0, 0.845], [2.25, 0.79], [2.38, 0.735], [2.45, 0.69]]);
  const yBeltC = mono([[-2.45, 0.96], [-2.4, 0.985], [-2.3, 1.02], [-2.1, 1.05], [-1.5, 1.04], [-0.5, 1.005], [0.3, 0.975], [0.62, 0.955], [0.75, 0.93], [1.4, 0.875], [2.0, 0.81], [2.25, 0.755], [2.38, 0.705], [2.45, 0.67]]);
  const yBotB = mono([[-2.45, 0.4], [-2.42, 0.33], [-2.35, 0.29], [-2.2, 0.25], [-1.9, 0.23], [1.9, 0.22], [2.2, 0.23], [2.35, 0.25], [2.42, 0.27], [2.45, 0.31]]);
  const hwP = (z) => {
    let k = 1;
    const zf0 = fU - 0.55, zr0 = rU + 0.32;
    if (z > zf0) { const zn = Math.min(1, (z - zf0) / 0.55); k = Math.pow(Math.max(0, 1 - Math.pow(zn, 2.2)), 1 / 2.2); }
    if (z < zr0) { const zn = Math.min(1, (zr0 - z) / 0.32); k = Math.pow(Math.max(0, 1 - Math.pow(zn, 2.6)), 1 / 2.6); }
    return HW * k;
  };
  const yBot = (z) => {
    let y = yBotB(z);
    for (const c of [fa, ra]) { const d = Math.abs(z - c); if (d < AR) y = Math.max(y, R + Math.sqrt(AR * AR - d * d)); }
    return y;
  };
  const gh = (z) => sstep(0.7, 0.55, z) * sstep(-2.4, -2.33, z);
  const FX = [0, 0.55, 0.86, 0.95, 0.985, 0.997, 1.0, 1.0, 0.985, 0.955];
  const FY = [0, 0, 0, 0.05, 0.14, 0.33, 0.52, 0.7, 0.86, 1.0];
  // Переріз (права половина, x ≥ 0): 0..9 — низ і борт, 10..12 — бік «будиночка», 12..16 — дах/капот
  function ring(z) {
    const hw = hwP(z), yb = yBot(z), ybl = Math.max(yBeltC(z), yb + 0.04), yt = Math.max(yTopC(z), ybl + 0.005);
    const g = gh(z);
    const ye = Math.max(ybl, lerp(ybl, yt - 0.045, g));
    const xb = hw * 0.955;
    const gw = lerp(xb, hw * 0.8 * (1 - 0.06 * sstep(-1.5, -2.3, z)), g);
    const xs = [], ys = [];
    for (let i = 0; i < 10; i++) { xs.push(hw * FX[i]); ys.push(yb + (ybl - yb) * FY[i]); }
    for (const k of [0.33, 0.67, 1]) { xs.push(lerp(xb, gw, k) + 0.012 * Math.sin(Math.PI * k) * g); ys.push(lerp(ybl, ye, k)); }
    const c = yt - ye;
    for (const [fx, fy] of [[0.78, 0.42], [0.52, 0.78], [0.26, 0.95], [0, 1]]) { xs.push(gw * fx); ys.push(ye + c * fy); }
    return { xs, ys, hw, yb, ybl, yt, ye, gw };
  }
  // Нахил передка й задніх дверей
  function deform(x, y, z) {
    const fz = sstep(fU - 0.75, fU, z), rz = sstep(rU + 0.5, rU, z);
    return [x, y, z - 0.1 * clamp01((y - 0.45) / 0.3) * fz + 0.045 * clamp01((y - 0.6) / 0.38) * rz];
  }
  function sideX(rg, y) {
    for (let k = 2; k < 16; k++) {
      const y0 = rg.ys[k], y1 = rg.ys[k + 1];
      if (y1 - y0 > 1e-6 && y >= y0 && y <= y1) return lerp(rg.xs[k], rg.xs[k + 1], (y - y0) / (y1 - y0));
    }
    return null;
  }
  const bodyPt = (z, y, s) => { const rg = ring(z); const x = sideX(rg, y); return deform(s * (x ?? 0), y, z); };
  const norm = (n) => { const l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  function bodyN(z, y, s) {
    const dz = z + 0.01 > fU ? -0.01 : 0.01;
    const p = bodyPt(z, y, s), pz = bodyPt(z + dz, y, s), py = bodyPt(z, y + 0.01, s);
    const n = cross(sub(py, p), sub(pz, p));
    const k = s * Math.sign(dz);
    return norm([n[0] * k, n[1] * k, n[2] * k]);
  }
  const onBody = (z, y, s, off) => add(bodyPt(z, y, s), bodyN(z, y, s), off);
  // Точка на передній (front) або задній панелі за (x, y)
  function faceZ(x, y, front) {
    const ax = Math.abs(x);
    const xAt = (z) => sideX(ring(z), y) ?? 0;
    let lo = front ? fU - 0.62 : rU, hi = front ? fU : rU + 0.45;
    for (let i = 0; i < 30; i++) {
      const md = (lo + hi) / 2;
      if (front) { if (xAt(md) > ax) lo = md; else hi = md; } else { if (xAt(md) > ax) hi = md; else lo = md; }
    }
    return front ? lo : hi;
  }
  const facePt = (x, y, front) => deform(x, y, faceZ(x, y, front));
  function faceN(x, y, front) {
    const p = facePt(x, y, front), px = facePt(x + 0.01, y, front), py = facePt(x, y + 0.01, front);
    const n = norm(cross(sub(px, p), sub(py, p)));
    return front ? n : [-n[0], -n[1], -n[2]];
  }
  const onFace = (x, y, front, off) => add(facePt(x, y, front), faceN(x, y, front), off);
  function topPt(z, ax, s) {
    const rg = ring(z);
    let y = rg.ys[12];
    for (let k = 12; k < 16; k++) if (ax <= rg.xs[k] && ax >= rg.xs[k + 1]) { y = lerp(rg.ys[k], rg.ys[k + 1], (rg.xs[k] - ax) / Math.max(1e-6, rg.xs[k] - rg.xs[k + 1])); break; }
    return deform(s * ax, y, z);
  }

  // --- станції вздовж кузова ---
  let Z = [];
  for (let z = rU; z <= fU + 1e-6; z += 0.06) Z.push(z);
  for (const zn of [0, 0.15, 0.3, 0.44, 0.56, 0.67, 0.76, 0.83, 0.885, 0.93, 0.96, 0.98, 0.992, 0.998, 1]) { Z.push(fU - 0.55 + 0.55 * zn); Z.push(rU + 0.32 - 0.32 * zn); }
  for (const bz of [0.62, 0.6, 0.58, -0.38, -0.4, -0.52, -1.44, -1.56, -2.05, -2.12, -2.33]) Z.push(bz);
  for (const c of [fa, ra]) {
    for (const s of [-1, 1]) { Z.push(c + s * (AR - 0.002)); Z.push(c + s * (AR + 0.002)); }
    for (let a = 1; a < 14; a++) Z.push(c - (AR - 0.002) * Math.cos((a / 14) * Math.PI));
  }
  Z = Z.filter((z) => z >= rU - 1e-9 && z <= fU + 1e-9).sort((a, b) => a - b);
  Z = Z.filter((z, i) => i === 0 || z - Z[i - 1] > 0.0012);
  Z[0] = rU; Z[Z.length - 1] = fU;

  function region(j, z, archy) {
    if (j <= 1 || (j === 2 && archy)) return 'under';
    if (j <= 8) return 'paint';
    if (j <= 11) {
      if (z > 0.6 || z < -2.12) return 'paint';
      if ((z > -0.52 && z < -0.38) || (z > -1.56 && z < -1.44)) return 'black';
      return 'glass';
    }
    if (z >= 0.62) return 'paint';
    if (z >= -0.4) return j === 12 ? 'black' : 'glass';
    if (z >= -2.05) return 'paint';
    if (z >= -2.33) return j === 12 ? 'paint' : 'glass';
    return 'paint';
  }

  const rings = Z.map((z) => ring(z));
  const pos = [], reg = [];
  const pushT = (a, b, c, r) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;
    pos.push(...a, ...b, ...c); reg.push(r);
  };
  for (let i = 0; i < Z.length - 1; i++) {
    const r0 = rings[i], r1 = rings[i + 1], z0 = Z[i], z1 = Z[i + 1], zm = (z0 + z1) / 2;
    const archy = yBot(zm) > 0.3;
    for (let j = 0; j < 16; j++) {
      const rgn = region(j, zm, archy);
      for (const s of [1, -1]) {
        const A = deform(s * r0.xs[j], r0.ys[j], z0), B = deform(s * r0.xs[j + 1], r0.ys[j + 1], z0);
        const Cc = deform(s * r1.xs[j + 1], r1.ys[j + 1], z1), D = deform(s * r1.xs[j], r1.ys[j], z1);
        if (s > 0) { pushT(A, B, D, rgn); pushT(B, Cc, D, rgn); } else { pushT(A, D, B, rgn); pushT(B, D, Cc, rgn); }
      }
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  creaseNormals(shell, 42);
  const P = {};
  for (const k of ['paint', 'glass', 'trim', 'lights', 'head', 'tail']) P[k] = new GeoBuilder();
  {
    const nrm = shell.attributes.normal.array;
    const split = { paint: [[], []], glass: [[], []], black: [[], []], under: [[], []] };
    for (let f = 0; f < reg.length; f++) {
      const s = split[reg[f]];
      for (let k = 0; k < 9; k++) { s[0].push(pos[f * 9 + k]); s[1].push(nrm[f * 9 + k]); }
    }
    const I = new THREE.Matrix4();
    for (const [k, target, col] of [['paint', P.paint, 0xffffff], ['glass', P.glass, 0xffffff], ['black', P.trim, BLACK], ['under', P.trim, UNDER]]) {
      if (!split[k][0].length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(split[k][0], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(split[k][1], 3));
      target.geo(g, I, col);
    }
  }

  // ---------- ПЕРЕДОК ----------
  // Решітка: трапеція з V-подібним верхом/низом, хромована рамка і 4 хромовані планки
  const GX = 0.34;
  const gTop = (x) => 0.648 + 0.03 * Math.pow(Math.abs(x) / GX, 0.6);
  const gBot = (x) => 0.468 + 0.036 * Math.abs(x) / GX;
  patch(P.trim, (u, v) => { const x = lerp(-GX, GX, u); return onFace(x, lerp(gBot(x), gTop(x), v), true, 0.004); }, 18, 3, 0x0b0c0f, OUT);
  for (let k = 1; k <= 4; k++) {
    const pts = [];
    for (let i = 0; i <= 18; i++) { const x = lerp(-GX * 0.96, GX * 0.96, i / 18); pts.push(onFace(x, lerp(gBot(x), gTop(x), k / 5), true, 0.016)); }
    tube(P.trim, pts, 0.0085, CHROME, 1.05);
  }
  {
    const pts = [];
    for (let i = 0; i <= 18; i++) { const x = lerp(-GX, GX, i / 18); pts.push(onFace(x, gTop(x), true, 0.017)); }
    for (let i = 1; i <= 4; i++) pts.push(onFace(GX + 0.004 * Math.sin((i / 4) * Math.PI), lerp(gTop(GX), gBot(GX), i / 4), true, 0.017));
    for (let i = 1; i <= 18; i++) { const x = lerp(GX, -GX, i / 18); pts.push(onFace(x, gBot(x), true, 0.017)); }
    for (let i = 1; i <= 4; i++) pts.push(onFace(-GX - 0.004 * Math.sin((i / 4) * Math.PI), lerp(gBot(-GX), gTop(-GX), i / 4), true, 0.017));
    tube(P.trim, pts, 0.012, CHROME, 1.1);
  }
  // Емблема: кільце + сніжинка (вигадана)
  const badge = (p, n) => {
    place(P.trim, UNIT.cyl16, p, AY, n, 0.046, 0.012, 0.046, DARK);
    place(P.trim, UNIT.torus, add(p, n, 0.004), AZ, n, 0.05, 0.05, 0.05, CHROME, 1.15);
    for (let a = 0; a < 3; a++) place(P.trim, UNIT.box, add(p, n, 0.008), AZ, n, 0.072, 0.009, 0.006, CHROME, 1.15, (a * Math.PI) / 3);
  };
  badge(onFace(0, 0.585, true, 0.022), faceN(0, 0.585, true));
  // Нижній повітрозабірник, протитуманки, датчики
  patch(P.trim, (u, v) => onFace(lerp(-0.47, 0.47, u), lerp(0.285, 0.445, v), true, 0.004), 14, 2, 0x0d0e11, OUT);
  for (const y of [0.315, 0.35]) tube(P.trim, [-0.44, -0.2, 0, 0.2, 0.44].map((x) => onFace(x, y, true, 0.009)), 0.006, 0x2a2d33);
  for (const s of [1, -1]) {
    patch(P.trim, (u, v) => onBody(lerp(fU - 0.05, fU - 0.34, u), lerp(0.3, 0.405 - 0.03 * u, v), s, 0.004), 8, 2, 0x0d0e11, OUT);
    tube(P.trim, [0, 0.33, 0.66, 1].map((u) => onBody(lerp(fU - 0.045, fU - 0.33, u), 0.414 - 0.03 * u, s, 0.008)), 0.007, CHROME, 1.05);
    place(P.lights, UNIT.cyl16, onBody(fU - 0.16, 0.352, s, 0.008), AY, bodyN(fU - 0.16, 0.352, s), 0.034, 0.01, 0.034, 0xfff0cc, 1.2);
    for (const x of [0.52, 0.72]) place(P.trim, UNIT.cyl12, onFace(s * x, 0.478, true, 0.003), AY, faceN(s * x, 0.478, true), 0.012, 0.006, 0.012, 0x8b9099);
  }
  // Фари: стрілоподібні, з «крилом» денних вогнів
  for (const s of [1, -1]) {
    const zU = (u) => lerp(fU - 0.042, fU - 0.5, u);
    const top = (u) => ring(zU(u)).ybl - 0.016;
    const bot = (u) => top(u) - (lerp(0.08, 0.115, u) + 0.05 * Math.sin(Math.PI * u));
    const hp = (u, v, off) => onBody(zU(u), lerp(bot(u), top(u), v), s, off);
    patch(P.trim, (u, v) => hp(u, v, 0.006), 16, 4, SMOKE, OUT, 1.1);
    tube(P.trim, [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1].map((u) => hp(u, 1.0, 0.008)), 0.006, CHROME);
    const wing = [];
    for (let i = 0; i <= 12; i++) { const u = 0.03 + (i / 12) * 0.92; wing.push(hp(u, u < 0.55 ? 0.2 : lerp(0.2, 0.86, (u - 0.55) / 0.4), 0.013)); }
    tube(P.head, wing, 0.0075, 0xffffff);
    for (const [u, r] of [[0.2, 0.034], [0.4, 0.038]]) {
      const n = bodyN(zU(u), lerp(bot(u), top(u), 0.58), s);
      place(P.trim, UNIT.cyl16, hp(u, 0.58, 0.009), AY, n, r + 0.012, 0.01, r + 0.012, 0x8d939c, 1.1);
      place(P.head, UNIT.cyl16, hp(u, 0.58, 0.013), AY, n, r, 0.01, r, 0xffffff);
    }
    patch(P.lights, (u, v) => hp(lerp(0.86, 0.97, u), lerp(0.25, 0.75, v), 0.011), 2, 1, 0xff9a1a, OUT, 0.7);
  }

  // ---------- БОКИ ----------
  for (const s of [1, -1]) {
    // хром по лінії вікон: низ і верх
    const belt = [], topL = [];
    for (let z = 0.56; z >= -2.11; z -= 0.07) {
      const rg = ring(z);
      belt.push(deform(s * (rg.xs[9] + 0.007), rg.ys[9] + 0.002, z));
      topL.push(deform(s * (rg.xs[12] + 0.006), rg.ys[12] + 0.004, z));
    }
    tube(P.trim, belt, 0.0075, CHROME, 1.05);
    tube(P.trim, topL.reverse(), 0.0075, CHROME, 1.05);
    {
      const rg = ring(-2.115);
      const pts = [];
      for (let k = 9; k <= 12; k++) pts.push(deform(s * (rg.xs[k] + 0.006), rg.ys[k], -2.115));
      tube(P.trim, pts, 0.0075, CHROME, 1.05);
    }
    // дзеркала
    {
      const rg = ring(0.5);
      const base = deform(s * rg.xs[9], rg.ys[9] + 0.03, 0.5);
      const head = [base[0] + s * 0.17, base[1] + 0.06, base[2] - 0.05];
      P.trim.prim(UNIT.box, base[0] + s * 0.06, base[1] + 0.02, base[2] - 0.02, 0.13, 0.05, 0.09, BLACK, 0, 0, s * 0.25);
      P.paint.prim(UNIT.sphereHi, head[0], head[1], head[2], 0.125, 0.082, 0.07, 0xffffff, s * 0.12);
      P.trim.prim(UNIT.cyl16, head[0] - s * 0.005, head[1], head[2] - 0.058, 0.105, 0.01, 0.068, 0x2a3442, s * 0.12, Math.PI / 2, 0, 1.2);
      P.lights.prim(UNIT.box, head[0] + s * 0.06, head[1] - 0.035, head[2] + 0.02, 0.06, 0.012, 0.04, 0xff9a1a, s * 0.3, 0, 0, 0.6);
    }
    // ручки дверей (колір кузова) і шви
    for (const z of [0.02, -1.02]) {
      const yh = ring(z).ybl - 0.13;
      const p = onBody(z, yh, s, 0.014);
      P.paint.prim(UNIT.box, p[0], p[1], p[2], 0.03, 0.034, 0.16, 0xffffff);
      tube(P.trim, [onBody(z + 0.09, yh - 0.026, s, 0.003), onBody(z - 0.09, yh - 0.026, s, 0.003)], 0.003, DARK);
    }
    const seam = (pts) => tube(P.trim, pts, 0.0035, DARK);
    const vline = (z, y0, y1) => { const pts = []; for (let i = 0; i <= 6; i++) pts.push(onBody(z, lerp(y0, y1, i / 6), s, 0.0035)); seam(pts); };
    vline(0.9, 0.3, ring(0.9).ybl - 0.01);
    vline(-0.45, 0.3, ring(-0.45).ybl - 0.01);
    vline(-1.5, 0.78, ring(-1.5).ybl - 0.01);
    seam([0.9, 0.5, 0, -0.45, -0.95].map((z) => onBody(z, 0.3, s, 0.0035)));
    {
      const pts = [];
      for (let i = 0; i <= 8; i++) { const a = lerp(0, 1.9, i / 8); const z = ra + (AR + 0.035) * Math.cos(a), y = R + (AR + 0.035) * Math.sin(a); pts.push(onBody(z, Math.max(y, 0.3), s, 0.0035)); }
      seam(pts);
    }
    // лінія бампера ззаду і «лезо» на дверях
    seam([-1.82, -2.0, -2.15, -2.25, -2.33].map((z) => onBody(z, 0.585, s, 0.003)));
    {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const z = lerp(0.85, -0.75, i / 10); pts.push(onBody(z, lerp(0.42, 0.62, Math.pow(i / 10, 1.6)), s, 0.004)); }
      tube(P.trim, pts, 0.0045, 0x9aa1ab, 0.85);
    }
    // значок на крилі
    { const p = onBody(0.8, 0.79, s, 0.006); P.trim.prim(UNIT.box, p[0], p[1], p[2], 0.01, 0.022, 0.075, CHROME, 0, 0, 0, 1.1); }
    // окантовка арок
    for (const c of [fa, ra]) {
      const pts = [onBody(c + AR + 0.004, 0.25, s, 0.006)];
      for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; const z = c + (AR - 0.004) * Math.cos(a); pts.push(onBody(z, yBot(z) + 0.022, s, 0.006)); }
      pts.push(onBody(c - AR - 0.004, 0.25, s, 0.006));
      tube(P.trim, pts, 0.011, 0x16171b);
      // підкрилки (всередині арки, нормалями до колеса)
      const x0 = s * hwP(c) * 0.96, x1 = s * (HW - 0.34);
      const hintIn = (p) => [0, R - p[1], c - p[2]];
      patch(P.trim, (u, v) => { const a = lerp(-0.12, Math.PI + 0.12, u); return [lerp(x0, x1, v), R + (AR - 0.006) * Math.sin(a), c + (AR - 0.006) * Math.cos(a)]; }, 14, 1, 0x08090b, hintIn);
      // бризковики
      const zf = c - AR - 0.03;
      P.trim.prim(UNIT.box, s * (hwP(zf) - 0.1), 0.26, zf, 0.2, 0.22, 0.014, BLACK);
    }
    // лючок бензобака (праворуч)
    if (s < 0) {
      const p = onBody(-1.93, 0.86, s, 0.004), n = bodyN(-1.93, 0.86, s);
      place(P.paint, UNIT.cyl16, p, AY, n, 0.085, 0.008, 0.085, 0xffffff);
      const t1 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : norm(cross(n, [0, 1, 0])), t2 = cross(n, t1);
      const ring2 = [];
      for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; ring2.push(add(add(p, t1, Math.cos(a) * 0.088), t2, Math.sin(a) * 0.088)); }
      tube(P.trim, ring2, 0.0028, DARK);
    }
  }
  // «начинка» між колесами, щоб арки не просвічували
  for (const c of [fa, ra]) P.trim.box(0, 0.5, c, 2 * (HW - 0.37), 0.56, 2 * AR * 0.92, UNDER);

  // ---------- ДАХ ----------
  for (const s of [1, -1]) {
    const pts = [];
    for (let z = -0.5; z >= -1.98; z -= 0.08) { const gw = ring(z).gw; const p = topPt(z, gw * 0.84, s); pts.push([p[0], p[1] + 0.055, p[2]]); }
    tube(P.trim, pts, 0.017, 0xc4c9d1, 1.05);
    for (const z of [-0.5, -1.25, -1.98]) { const gw = ring(z).gw; const p = topPt(z, gw * 0.84, s); P.trim.box(p[0], p[1] + 0.027, p[2], 0.04, 0.05, z === -1.25 ? 0.05 : 0.12, BLACK); }
  }
  // спойлер з верхнім стоп-сигналом
  {
    const z = -2.11, rg = ring(-2.04);
    const p = deform(0, yTopC(-2.04) - 0.01, z);
    P.paint.prim(UNIT.box, p[0], p[1], p[2], rg.gw * 2 * 0.97, 0.04, 0.26, 0xffffff, 0, 0.12);
    P.trim.prim(UNIT.box, p[0], p[1] - 0.026, p[2] - 0.1, rg.gw * 2 * 0.9, 0.018, 0.05, BLACK, 0, 0.12);
    P.tail.prim(UNIT.box, p[0], p[1] - 0.03, p[2] - 0.128, 0.36, 0.018, 0.012, 0xffffff, 0, 0.12);
  }
  // антена «плавник»
  { const p = topPt(-1.86, 0, 1); P.trim.prim(UNIT.sphereHi, p[0], p[1] + 0.02, p[2], 0.032, 0.05, 0.11, DARK); }
  // склоочисники
  for (const x0 of [0.3, -0.42]) {
    const a = topPt(0.58, Math.abs(x0), Math.sign(x0)), b = topPt(0.5, Math.abs(x0 + 0.5), Math.sign(x0 + 0.5) || 1);
    tube(P.trim, [[a[0], a[1] + 0.012, a[2]], [b[0], b[1] + 0.012, b[2]]], 0.008, BLACK);
  }
  { const a = topPt(-2.29, 0, 1), b = topPt(-2.17, 0.4, 1); tube(P.trim, [[a[0], a[1] + 0.012, a[2]], [b[0], b[1] + 0.012, b[2]]], 0.008, BLACK); }

  // ---------- ЗАД ----------
  for (const s of [1, -1]) {
    const zU = (u) => lerp(rU + 0.022, rU + 0.43, u);
    const top = (u) => ring(zU(u)).ybl - 0.02;
    const hh = (u) => (u < 0.3 ? lerp(0.085, 0.15, u / 0.3) : lerp(0.15, 0.035, (u - 0.3) / 0.7));
    const tp = (u, v, off) => onBody(zU(u), top(u) - hh(u) * (1 - v), s, off);
    patch(P.tail, (u, v) => tp(u, v, 0.006), 16, 4, 0xffffff, OUT);
    patch(P.lights, (u, v) => tp(lerp(0.08, 0.78, u), lerp(0.3, 0.6, v), 0.01), 10, 1, 0x4a0806, OUT);
    patch(P.lights, (u, v) => tp(lerp(0.01, 0.07, u), lerp(0.15, 0.55, v), 0.011), 1, 1, 0xdedede, OUT, 0.8);
    tube(P.trim, [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1].map((u) => tp(u, 1, 0.007)), 0.005, CHROME);
    // червоні відбивачі в кутах бампера
    patch(P.lights, (u, v) => onBody(lerp(rU + 0.06, rU + 0.2, u), lerp(0.37, 0.4, v), s, 0.006), 3, 1, 0x9a1410, OUT);
    for (const x of [0.22, 0.55]) place(P.trim, UNIT.cyl12, onFace(s * x, 0.52, false, 0.003), AY, faceN(s * x, 0.52, false), 0.012, 0.006, 0.012, 0x8b9099);
  }
  // хромована планка на дверях багажника з емблемою
  patch(P.trim, (u, v) => onFace(lerp(-0.47, 0.47, u), lerp(0.918, 0.952, v), false, 0.006), 16, 1, CHROME, (p) => [0, 0, -1], 1.1);
  badge(onFace(0, 0.935, false, 0.014), faceN(0, 0.935, false));
  // ніша номера
  patch(P.trim, (u, v) => onFace(lerp(-0.3, 0.3, u), lerp(0.735, 0.868, v), false, 0.003), 6, 1, 0x2a2d33, (p) => [0, 0, -1]);
  // лінія бампера, дифузор, відбивач, фаркоп
  tube(P.trim, [-0.85, -0.6, -0.3, 0, 0.3, 0.6, 0.85].map((x) => onFace(x, 0.585, false, 0.003)), 0.0035, DARK);
  patch(P.trim, (u, v) => onFace(lerp(-0.74, 0.74, u), lerp(0.33, 0.43, v), false, 0.004), 16, 1, 0x0d0e11, (p) => [0, 0, -1]);
  patch(P.lights, (u, v) => onFace(lerp(-0.24, 0.24, u), lerp(0.4, 0.422, v), false, 0.008), 6, 1, 0xa01510, (p) => [0, 0, -1]);
  {
    const x = -0.26, b = facePt(x, 0.33, false);
    P.trim.prim(UNIT.cyl8, x, 0.29, b[2] - 0.06, 0.022, 0.16, 0.022, STEEL, 0, Math.PI / 2);
    P.trim.prim(UNIT.cyl8, x, 0.33, b[2] - 0.135, 0.017, 0.09, 0.017, STEEL, 0, -0.35);
    P.trim.prim(UNIT.sphereHi, x, 0.39, b[2] - 0.15, 0.03, 0.03, 0.03, 0x55585e);
  }

  const parts = {};
  for (const k in P) if (!P[k].empty) parts[k] = P[k].build();
  const plateF = { pos: onFace(0, 0.385, true, 0.014), n: faceN(0, 0.385, true) };
  const plateR = { pos: onFace(0, 0.8, false, 0.01), n: faceN(0, 0.8, false) };
  const headPos = [1, -1].map((s) => onBody(fU - 0.15, ring(fU - 0.15).ybl - 0.07, s, 0.02));
  const roofY = yTopC(-1.0);
  const railX = ring(-1.0).gw * 0.84;
  return { parts, shell, t, anchors: { plateF, plateR, headPos, roofY, railX, railY: topPt(-1.0, railX, 1)[1] + 0.055 } };
}

// Колеса героя: темні графітові диски з подвійними спицями
let HW_CACHE = null;
export function heroWheelGeos() {
  if (HW_CACHE) return HW_CACHE;
  const base = wheelGeos();
  const rb = new GeoBuilder();
  rb.prim(UNIT.cyl16, 0, 0, 0, 0.63, 0.55, 0.63, 0x1e2024, 0, 0, Math.PI / 2);
  rb.prim(UNIT.cyl16, 0.08, 0, 0, 0.5, 0.05, 0.5, 0x777b82, 0, 0, Math.PI / 2);
  rb.prim(UNIT.torus, 0.285, 0, 0, 0.61, 0.61, 0.3, 0x4d525b, Math.PI / 2, 0, 0);
  const GUN = 0x464a53;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    for (const d of [-1, 1]) {
      const h = [0.135 * Math.cos(a + d * 0.12), 0.135 * Math.sin(a + d * 0.12)];
      const r = [0.585 * Math.cos(a + d * 0.2), 0.585 * Math.sin(a + d * 0.2)];
      const dy = r[0] - h[0], dz = r[1] - h[1];
      rb.prim(UNIT.box, 0.29, (h[0] + r[0]) / 2, (h[1] + r[1]) / 2, 0.055, Math.hypot(dy, dz), 0.05, GUN, 0, Math.atan2(dz, dy));
    }
  }
  rb.prim(UNIT.cyl16, 0.3, 0, 0, 0.16, 0.07, 0.16, 0x383c44, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.6; rb.prim(UNIT.cyl8, 0.335, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.018, 0.03, 0.018, 0x9aa0a8, 0, 0, Math.PI / 2); }
  rb.prim(UNIT.cyl12, 0.34, 0, 0, 0.06, 0.02, 0.06, 0xb9bec6, 0, 0, Math.PI / 2);
  const cb = new GeoBuilder();
  cb.prim(UNIT.box, 0.16, 0.3, 0.3, 0.12, 0.28, 0.16, 0x2c2f35, 0, 0.8);
  HW_CACHE = { tire: base.tire, rim: rb.build(), caliper: cb.build() };
  return HW_CACHE;
}
