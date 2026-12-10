// Збирач геометрії: зливає багато примітивів у один буфер з кольорами вершин
import * as THREE from 'three';

const colorCache = new Map();
export function C(hex) {
  if (hex && hex.isColor) return hex;
  let c = colorCache.get(hex);
  if (!c) { c = new THREE.Color(hex); colorCache.set(hex, c); }
  return c;
}

const ni = (g) => (g.index ? g.toNonIndexed() : g);
export const UNIT = {
  box: ni(new THREE.BoxGeometry(1, 1, 1)),
  cyl6: ni(new THREE.CylinderGeometry(1, 1, 1, 6)),
  cyl8: ni(new THREE.CylinderGeometry(1, 1, 1, 8)),
  cyl12: ni(new THREE.CylinderGeometry(1, 1, 1, 12)),
  cyl16: ni(new THREE.CylinderGeometry(1, 1, 1, 16)),
  cone6: ni(new THREE.ConeGeometry(1, 1, 6)),
  cone8: ni(new THREE.ConeGeometry(1, 1, 8)),
  cone12: ni(new THREE.ConeGeometry(1, 1, 12)),
  sphere: ni(new THREE.SphereGeometry(1, 10, 7)),
  sphereHi: ni(new THREE.SphereGeometry(1, 16, 12)),
  torus: ni(new THREE.TorusGeometry(1, 0.22, 6, 16)),
  plane: ni(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();

export class GeoBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.count = 0; }

  // Додає геометрію з матрицею; color: Color/hex або функція (локальна позиція) => Color; mul: множник яскравості
  geo(g, matrix, color, mul = 1, uvFn = null) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    _nm.getNormalMatrix(matrix);
    const fn = typeof color === 'function';
    let c = fn ? null : C(color);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i);
      if (fn) c = color(_v);
      const lx = _v.x, ly = _v.y, lz = _v.z;
      _v.applyMatrix4(matrix);
      this.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
      this.nor.push(_n.x, _n.y, _n.z);
      this.col.push(c.r * mul, c.g * mul, c.b * mul);
      if (uvFn) { const t = uvFn(_v, _n, lx, ly, lz); this.uv.push(t[0], t[1]); }
      else if (uv) this.uv.push(uv.getX(i), uv.getY(i));
      else this.uv.push(0, 0);
    }
    this.count += p.count;
    return this;
  }

  // Примітив з позицією, розміром та обертанням (ry — навколо Y, rx/rz — додатково)
  prim(g, x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, mul = 1, uvFn = null) {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    return this.geo(g, _m, color, mul, uvFn);
  }

  box(x, y, z, sx, sy, sz, color, ry = 0, mul = 1) { return this.prim(UNIT.box, x, y, z, sx, sy, sz, color, ry, 0, 0, mul); }
  // Коробка, що стоїть на y0 (низ) — зручніше для будівель
  block(x, y0, z, sx, h, sz, color, ry = 0, mul = 1) { return this.prim(UNIT.box, x, y0 + h / 2, z, sx, h, sz, color, ry, 0, 0, mul); }
  cyl(x, y0, z, r, h, color, seg = 8, mul = 1) {
    const g = seg <= 6 ? UNIT.cyl6 : seg <= 8 ? UNIT.cyl8 : seg <= 12 ? UNIT.cyl12 : UNIT.cyl16;
    return this.prim(g, x, y0 + h / 2, z, r, h, r, color, 0, 0, 0, mul);
  }
  cone(x, y0, z, r, h, color, seg = 8, mul = 1) {
    const g = seg <= 6 ? UNIT.cone6 : seg <= 8 ? UNIT.cone8 : UNIT.cone12;
    return this.prim(g, x, y0 + h / 2, z, r, h, r, color, 0, 0, 0, mul);
  }
  sphere(x, y, z, r, color, sy = 1, mul = 1) { return this.prim(UNIT.sphere, x, y, z, r, r * sy, r, color, 0, 0, 0, mul); }

  tri(a, b, c, color, mul = 1, uvs = null) {
    const cc = C(color);
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _n.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _v.cross(_n).normalize();
    for (const [k, p] of [a, b, c].entries()) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(cc.r * mul, cc.g * mul, cc.b * mul);
      if (uvs) this.uv.push(uvs[k][0], uvs[k][1]); else this.uv.push(0, 0);
    }
    this.count += 3;
  }
  // a,b,c,d — проти годинникової стрілки, якщо дивитись на лицьовий бік
  quad(a, b, c, d, color, mul = 1, uvs = null) {
    this.tri(a, b, c, color, mul, uvs ? [uvs[0], uvs[1], uvs[2]] : null);
    this.tri(a, c, d, color, mul, uvs ? [uvs[0], uvs[2], uvs[3]] : null);
  }

  // Двосхилий дах: основа w×d, гребінь уздовж локальної X, висота h
  roof(x, y0, z, w, d, h, color, ry = 0, snowColor = null) {
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const T = (lx, ly, lz) => [x + lx * cs + lz * sn, y0 + ly, z - lx * sn + lz * cs];
    const hw = w / 2, hd = d / 2;
    const A = T(-hw, 0, hd), B = T(hw, 0, hd), Cc = T(hw, h, 0), D = T(-hw, h, 0);
    const E = T(-hw, 0, -hd), F = T(hw, 0, -hd);
    const top = snowColor || color;
    this.quad(A, B, Cc, D, top);
    this.quad(F, E, D, Cc, top);
    this.tri(B, F, Cc, color);
    this.tri(E, A, D, color);
    this.quad(E, F, B, A, color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
  get empty() { return this.count === 0; }
}

// Зливає список BufferGeometry з однаковими атрибутами (неіндексовані)
export function mergeSimple(list) {
  const b = new GeoBuilder();
  const I = new THREE.Matrix4();
  for (const { geo, color, matrix } of list) b.geo(ni(geo), matrix || I, color ?? 0xffffff);
  return b.build();
}
