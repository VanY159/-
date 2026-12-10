// Колізії: авто (OBB у площині XZ) зі статикою, з іншими авто, з пішоходами; гравець пішки
import * as THREE from 'three';
import { clamp } from './util.js';

const _n = new THREE.Vector3(), _p = new THREE.Vector3(), _v = new THREE.Vector3(), _t = new THREE.Vector3(), _f = new THREE.Vector3();
const res = { nx: 0, nz: 0, depth: 0, cx: 0, cz: 0 };

export function makeOBB() { return { x: 0, z: 0, fx: 0, fz: 1, sx: 1, sz: 0, hw: 0.9, hl: 2.4 }; }

export function obbFromVehicle(veh, o) {
  veh.getBasis(null, null, _f);
  let fx = _f.x, fz = _f.z;
  const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
  o.x = veh.pos.x; o.z = veh.pos.z; o.fx = fx; o.fz = fz; o.sx = fz; o.sz = -fx;
  o.hw = veh.t.W / 2; o.hl = veh.t.L / 2;
  return o;
}
export function obbSet(o, x, z, yaw, hw, hl) {
  o.x = x; o.z = z; o.fx = Math.sin(yaw); o.fz = Math.cos(yaw); o.sx = o.fz; o.sz = -o.fx; o.hw = hw; o.hl = hl;
  return o;
}
function corners(o, out) {
  let k = 0;
  for (const a of [1, -1]) for (const b of [1, -1]) {
    out[k++] = o.x + o.fx * o.hl * a + o.sx * o.hw * b;
    out[k++] = o.z + o.fz * o.hl * a + o.sz * o.hw * b;
  }
  return out;
}
const C1 = new Float32Array(8), C2 = new Float32Array(8);

export function obbVsBox(o, b) {
  const bcx = (b.minX + b.maxX) / 2, bcz = (b.minZ + b.maxZ) / 2, bhx = (b.maxX - b.minX) / 2, bhz = (b.maxZ - b.minZ) / 2;
  const dx = o.x - bcx, dz = o.z - bcz;
  let best = 1e9, bnx = 0, bnz = 0, bi = -1;
  const axes = [1, 0, 0, 1, o.fx, o.fz, o.sx, o.sz];
  for (let i = 0; i < 4; i++) {
    const ax = axes[i * 2], az = axes[i * 2 + 1];
    const rO = o.hl * Math.abs(ax * o.fx + az * o.fz) + o.hw * Math.abs(ax * o.sx + az * o.sz);
    const rB = bhx * Math.abs(ax) + bhz * Math.abs(az);
    const d = dx * ax + dz * az;
    const ov = rO + rB - Math.abs(d);
    if (ov <= 0) return null;
    if (ov < best) { best = ov; const s = d >= 0 ? 1 : -1; bnx = ax * s; bnz = az * s; bi = i; }
  }
  res.nx = bnx; res.nz = bnz; res.depth = best;
  if (bi < 2) {
    corners(o, C1);
    let m = 1e9;
    for (let k = 0; k < 4; k++) { const d = C1[k * 2] * bnx + C1[k * 2 + 1] * bnz; if (d < m) { m = d; res.cx = C1[k * 2]; res.cz = C1[k * 2 + 1]; } }
  } else {
    let m = -1e9;
    for (const [x, z] of [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]]) {
      const d = x * bnx + z * bnz;
      if (d > m) { m = d; res.cx = x; res.cz = z; }
    }
  }
  return res;
}

export function obbVsCircle(o, cx, cz, r) {
  const dx = cx - o.x, dz = cz - o.z;
  const lf = dx * o.fx + dz * o.fz, ls = dx * o.sx + dz * o.sz;
  const cf = clamp(lf, -o.hl, o.hl), cs = clamp(ls, -o.hw, o.hw);
  const px = o.x + o.fx * cf + o.sx * cs, pz = o.z + o.fz * cf + o.sz * cs;
  const ex = px - cx, ez = pz - cz;
  const d = Math.hypot(ex, ez);
  if (d > r) return null;
  if (d < 1e-4) {
    const pf = o.hl - Math.abs(lf), ps = o.hw - Math.abs(ls);
    if (pf < ps) { const s = lf > 0 ? -1 : 1; res.nx = o.fx * s; res.nz = o.fz * s; res.depth = pf + r; }
    else { const s = ls > 0 ? -1 : 1; res.nx = o.sx * s; res.nz = o.sz * s; res.depth = ps + r; }
  } else { res.nx = ex / d; res.nz = ez / d; res.depth = r - d; }
  res.cx = px; res.cz = pz;
  return res;
}

export function obbVsObb(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  const axes = [a.fx, a.fz, a.sx, a.sz, b.fx, b.fz, b.sx, b.sz];
  let best = 1e9, bnx = 0, bnz = 0, bi = -1;
  for (let i = 0; i < 4; i++) {
    const ax = axes[i * 2], az = axes[i * 2 + 1];
    const rA = a.hl * Math.abs(ax * a.fx + az * a.fz) + a.hw * Math.abs(ax * a.sx + az * a.sz);
    const rB = b.hl * Math.abs(ax * b.fx + az * b.fz) + b.hw * Math.abs(ax * b.sx + az * b.sz);
    const d = dx * ax + dz * az;
    const ov = rA + rB - Math.abs(d);
    if (ov <= 0) return null;
    if (ov < best) { best = ov; const s = d >= 0 ? 1 : -1; bnx = ax * s; bnz = az * s; bi = i; }
  }
  res.nx = bnx; res.nz = bnz; res.depth = best;
  // точка: найглибший кут
  if (bi >= 2) { corners(a, C1); let m = 1e9; for (let k = 0; k < 4; k++) { const d = C1[k * 2] * bnx + C1[k * 2 + 1] * bnz; if (d < m) { m = d; res.cx = C1[k * 2]; res.cz = C1[k * 2 + 1]; } } }
  else { corners(b, C2); let m = -1e9; for (let k = 0; k < 4; k++) { const d = C2[k * 2] * bnx + C2[k * 2 + 1] * bnz; if (d > m) { m = d; res.cx = C2[k * 2]; res.cz = C2[k * 2 + 1]; } } }
  return res;
}

// Удар авто об нерухому перешкоду. Повертає швидкість удару.
export function resolveVehicleStatic(veh, r, rest = 0.2, fric = 0.35) {
  veh.pos.x += r.nx * r.depth * 0.9;
  veh.pos.z += r.nz * r.depth * 0.9;
  _p.set(r.cx, veh.pos.y - 0.1, r.cz);
  _n.set(r.nx, 0, r.nz);
  veh.velAt(_p, _v);
  const vn = _v.dot(_n);
  if (vn >= 0) return 0;
  const k = veh.invMassAt(_p, _n);
  const j = (-(1 + rest) * vn) / k;
  veh.applyImpulse(_t.copy(_n).multiplyScalar(j), _p);
  veh.velAt(_p, _v);
  _v.addScaledVector(_n, -_v.dot(_n)); _v.y = 0;
  const vt = _v.length();
  if (vt > 0.01) {
    _v.multiplyScalar(1 / vt);
    const kt = veh.invMassAt(_p, _v);
    const jt = Math.min(vt / kt, fric * j);
    veh.applyImpulse(_t.copy(_v).multiplyScalar(-jt), _p);
  }
  return -vn;
}

// Удар гравця-авто з NPC-авто (2D тіло: x,z,vx,vz,yaw,wy,mass,I)
export function resolveVehicleNpc(veh, npc, r, rest = 0.25) {
  const tot = veh.mass + npc.mass;
  veh.pos.x += r.nx * r.depth * (npc.mass / tot);
  veh.pos.z += r.nz * r.depth * (npc.mass / tot);
  npc.x -= r.nx * r.depth * (veh.mass / tot);
  npc.z -= r.nz * r.depth * (veh.mass / tot);
  _p.set(r.cx, veh.pos.y - 0.1, r.cz);
  _n.set(r.nx, 0, r.nz);
  veh.velAt(_p, _v);
  const rx = r.cx - npc.x, rz = r.cz - npc.z;
  const v2x = npc.vx + npc.wy * rz, v2z = npc.vz - npc.wy * rx;
  const vn = (_v.x - v2x) * r.nx + (_v.z - v2z) * r.nz;
  if (vn >= 0) return 0;
  const rxn = rx * r.nz - rz * r.nx; // (r × n).y
  const k = veh.invMassAt(_p, _n) + 1 / npc.mass + (rxn * rxn) / npc.I;
  const j = (-(1 + rest) * vn) / k;
  veh.applyImpulse(_t.copy(_n).multiplyScalar(j), _p);
  npc.vx -= (j * r.nx) / npc.mass;
  npc.vz -= (j * r.nz) / npc.mass;
  npc.wy -= (j * rxn) / npc.I;
  return -vn;
}

// Два NPC-авто (обидва 2D)
export function resolveNpcNpc(a, b, r, rest = 0.2) {
  const tot = a.mass + b.mass;
  a.x += r.nx * r.depth * (b.mass / tot); a.z += r.nz * r.depth * (b.mass / tot);
  b.x -= r.nx * r.depth * (a.mass / tot); b.z -= r.nz * r.depth * (a.mass / tot);
  const rax = r.cx - a.x, raz = r.cz - a.z, rbx = r.cx - b.x, rbz = r.cz - b.z;
  const vax = a.vx + a.wy * raz, vaz = a.vz - a.wy * rax, vbx = b.vx + b.wy * rbz, vbz = b.vz - b.wy * rbx;
  const vn = (vax - vbx) * r.nx + (vaz - vbz) * r.nz;
  if (vn >= 0) return 0;
  const ra = rax * r.nz - raz * r.nx, rb = rbx * r.nz - rbz * r.nx;
  const k = 1 / a.mass + 1 / b.mass + ra * ra / a.I + rb * rb / b.I;
  const j = (-(1 + rest) * vn) / k;
  a.vx += j * r.nx / a.mass; a.vz += j * r.nz / a.mass; a.wy += j * ra / a.I;
  b.vx -= j * r.nx / b.mass; b.vz -= j * r.nz / b.mass; b.wy -= j * rb / b.I;
  return -vn;
}

// Статичні колізії NPC-авто (виштовхування + гасіння швидкості)
export function npcStatic(world, npc, o) {
  const list = world.query(o.x - 3, o.x + 3, o.z - 3, o.z + 3);
  let hit = 0;
  for (const c of list) {
    const r = c.kind === 'box' ? obbVsBox(o, c) : obbVsCircle(o, c.x, c.z, c.r);
    if (!r) continue;
    npc.x += r.nx * r.depth; npc.z += r.nz * r.depth;
    o.x = npc.x; o.z = npc.z;
    const vn = npc.vx * r.nx + npc.vz * r.nz;
    if (vn < 0) { npc.vx -= 1.3 * vn * r.nx; npc.vz -= 1.3 * vn * r.nz; hit = Math.max(hit, -vn); npc.wy *= 0.6; }
  }
  return hit;
}

// Коло (гравець пішки) зі статикою
export function circleStatic(world, p, rad, yFeet) {
  const list = world.query(p.x - rad - 1, p.x + rad + 1, p.z - rad - 1, p.z + rad + 1);
  for (const c of list) {
    if (c.maxY < yFeet + 0.35) continue;
    if (c.kind === 'circle') {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
      if (d < m && d > 1e-5) { p.x = c.x + (dx / d) * m; p.z = c.z + (dz / d) * m; }
    } else {
      const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d > 1e-5) { p.x = cx + (dx / d) * rad; p.z = cz + (dz / d) * rad; }
        else {
          const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, t = c.maxZ - p.z;
          const m = Math.min(l, rr, b, t);
          if (m === l) p.x = c.minX - rad; else if (m === rr) p.x = c.maxX + rad; else if (m === b) p.z = c.minZ - rad; else p.z = c.maxZ + rad;
        }
      }
    }
  }
}
export function circleOBB(p, rad, o) {
  const r = obbVsCircle(o, p.x, p.z, rad);
  if (!r) return false;
  p.x -= r.nx * r.depth; p.z -= r.nz * r.depth;
  return true;
}
