// Візуальна модель авто героя: бруд/пил, гірлянди як на фото, ялинка на даху, колеса, фари, брезент
import * as THREE from 'three';
import { buildHeroBody, heroWheelGeos } from './heroBody.js';
import { M, TEX, toon } from './materials.js';
import { GeoBuilder, UNIT } from './geo.js';
import { garlandMaterial } from './world.js';
import { mulberry32 } from './util.js';

const NOISE = `
float h3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i+vec3(0,0,0)),h3(i+vec3(1,0,0)),f.x), mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x), mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y), f.z); }
float fb3(vec3 p){ return n3(p)*0.5 + n3(p*2.1)*0.3 + n3(p*4.3)*0.2; }
`;

// Матеріал з шаром бруду (uDirt 0..1) та пилу
function dirtyMaterial(color, dirtColor, uniforms, extra = {}) {
  const m = toon(color, extra);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDirt = uniforms.uDirt;
    sh.uniforms.uDirtCol = { value: new THREE.Color(dirtColor) };
    sh.uniforms.uDmg = uniforms.uDmg;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP; uniform float uDirt; uniform vec3 uDirtCol; uniform float uDmg;\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float n = fb3(vOP * vec3(3.2, 4.0, 3.2));
          float streak = n3(vec3(vOP.x * 9.0, vOP.y * 1.2, vOP.z * 9.0));
          float d = uDirt * 1.35 - n * 0.55 - max(0.0, vOP.y - 0.45) * 0.28 - streak * 0.15;
          float m = smoothstep(0.0, 0.18, d);
          vec3 dc = uDirtCol * (0.75 + 0.5 * n3(vOP * 17.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, dc, m * 0.92);
          // пошкодження: вм'ятини (темні плями) і подряпини (світлі риски)
          float dn = fb3(vOP * vec3(1.7, 2.3, 1.7) + 4.0);
          float dent = smoothstep(0.62, 0.7, dn + uDmg * 0.42 - 0.42) * step(0.01, uDmg);
          diffuseColor.rgb *= 1.0 - dent * 0.45;
          float sc = n3(vec3(vOP.x * 2.0, vOP.y * 40.0 + vOP.z * 6.0, vOP.z * 2.0));
          float scr = smoothstep(0.86, 0.9, sc) * smoothstep(0.5, 0.75, dn + uDmg * 0.5 - 0.3) * step(0.01, uDmg);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.8, 0.76), scr * 0.8);
        }`);
  };
  m.customProgramCacheKey = () => 'dirty' + dirtColor;
  return m;
}

// Карта «напівширини» кузова для укладання гірлянд по поверхні
function halfWidthMap(geos, t) {
  const CELL = 0.035;
  const ny = Math.ceil(2.0 / CELL), nz = Math.ceil((t.L + 0.4) / CELL);
  const map = new Float32Array(ny * nz);
  const z0 = -t.L / 2 - 0.2;
  const rnd = mulberry32(5);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const g of geos) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
      n.copy(b).sub(a).cross(c.clone().sub(a));
      const area = n.length() / 2;
      const cnt = Math.min(400, Math.ceil(area / (CELL * CELL * 0.25)));
      for (let k = 0; k < cnt; k++) {
        let u = rnd(), v = rnd();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const x = a.x + (b.x - a.x) * u + (c.x - a.x) * v;
        const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v;
        const z = a.z + (b.z - a.z) * u + (c.z - a.z) * v;
        const iy = Math.floor(y / CELL), iz = Math.floor((z - z0) / CELL);
        if (iy < 0 || iy >= ny || iz < 0 || iz >= nz) continue;
        const o = iy * nz + iz;
        if (Math.abs(x) > map[o]) map[o] = Math.abs(x);
      }
    }
  }
  return { hw: (y, z) => { const iy = Math.floor(y / CELL), iz = Math.floor((z - z0) / CELL); if (iy < 0 || iy >= ny || iz < 0 || iz >= nz) return 0; return map[iy * nz + iz]; } };
}

function buildGarlands(geos, t) {
  const H = halfWidthMap(geos, t);
  const pts = [], wires = [];
  const yc = 0.55;
  const rnd = mulberry32(77);
  const addStrand = (path) => {
    // рівномірно розставити лампочки по довжині
    let acc = 0;
    const spacing = 0.085;
    let prev = null;
    for (let i = 1; i < path.length; i++) {
      const p0 = path[i - 1], p1 = path[i];
      const d = p0.distanceTo(p1);
      if (d > 0.6) { prev = null; continue; }
      wires.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
      acc += d;
      while (acc >= spacing) { acc -= spacing; const k = 1 - acc / d; const q = p0.clone().lerp(p1, Math.max(0, Math.min(1, k))); pts.push(q); }
      prev = p1;
    }
    return prev;
  };
  const fa = t.wb / 2, ra = -t.wb / 2, ar = t.R + 0.12;
  // поперечні нитки, огортають кузов від порога до порога
  for (let z = -t.L / 2 + 0.12; z <= t.L / 2 - 0.08; z += 0.15) {
    const nearArch = Math.abs(z - fa) < ar + 0.1 || Math.abs(z - ra) < ar + 0.1;
    const yMin = nearArch ? 0.8 : 0.36;
    const path = [];
    for (let th = -1.75; th <= 1.75; th += 0.02) {
      const dx = Math.sin(th), dy = Math.cos(th);
      let hit = null;
      for (let r = 2.6; r > 0.05; r -= 0.012) {
        const x = dx * r, y = yc + dy * r * 1.15;
        if (y < 0) continue;
        if (Math.abs(x) <= H.hw(y, z) && Math.abs(x) > 0.001) { hit = new THREE.Vector3(x + dx * 0.03, y + dy * 0.03, z); break; }
        if (y > 0 && y < 2.0 && Math.abs(x) < 0.03 && H.hw(y, z) > 0) { hit = new THREE.Vector3(x, y + 0.03, z); break; }
      }
      if (hit && hit.y >= yMin) path.push(hit);
    }
    addStrand(path);
  }
  // поздовжні нитки по лінії вікон і краю даху
  for (const s of [1, -1]) {
    for (const yy of [t.belt + 0.02, (t.belt + t.roof) / 2]) {
      const path = [];
      for (let z = -t.L / 2 + 0.1; z <= t.L / 2 - 0.1; z += 0.05) {
        const w = H.hw(yy, z);
        if (w > 0.3) path.push(new THREE.Vector3(s * (w + 0.035), yy, z));
      }
      addStrand(path);
    }
  }
  const n = pts.length;
  const pos = new Float32Array(n * 3), seed = new Float32Array(n), col = new Float32Array(n * 3);
  // перемішати порядок, щоб «вмикання» йшло хаотично
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  for (let i = 0; i < n; i++) {
    pos[i * 3] = pts[i].x; pos[i * 3 + 1] = pts[i].y; pos[i * 3 + 2] = pts[i].z;
    seed[i] = rnd();
    const w = 0.85 + rnd() * 0.15;
    col[i * 3] = 1.0 * w; col[i * 3 + 1] = 0.78 * w; col[i * 3 + 2] = 0.42 * w;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wires), 3));
  return { g, wg, count: n };
}

// Ялинка, що лежить на даху (верхівкою вперед), з кульками, вогниками й мотузками
function buildRoofTree(t, railX = t.W / 2 - 0.2, railDy = -0.25) {
  const b = new GeoBuilder();
  const L = 2.3;
  // ствол уздовж Z: верхівка — +Z
  b.prim(UNIT.cyl8, 0, 0, -L / 2 - 0.12, 0.07, 0.5, 0.07, 0x5a3a22, 0, Math.PI / 2, 0);
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const k = i / tiers;
    const r = 0.48 * (1 - k * 0.8);
    const z = -L / 2 + 0.1 + k * (L - 0.2);
    const len = 0.6 * (1 - k * 0.45);
    b.prim(UNIT.cone8, 0, 0, z, r, len, r * 0.85, i % 2 ? 0x1f6b35 : 0x22773b, 0, Math.PI / 2, 0.3 * i);
  }
  // кульки
  const balls = new GeoBuilder();
  const cols = [0xff2b2b, 0xffd21f, 0x2b7bff, 0xff4fd8, 0xffffff];
  const rnd = mulberry32(9);
  for (let i = 0; i < 26; i++) {
    const k = rnd();
    const z = -L / 2 + 0.15 + k * (L - 0.4);
    const r = 0.42 * (1 - k * 0.8) * (0.7 + rnd() * 0.25);
    const a = rnd() * Math.PI * 2;
    if (Math.sin(a) < -0.5) continue;
    balls.prim(UNIT.sphere, Math.cos(a) * r, Math.sin(a) * r * 0.85, z, 0.06, 0.06, 0.06, cols[i % cols.length], 0, 0, 0, 1.4);
  }
  balls.prim(UNIT.sphere, 0, 0, L / 2 + 0.05, 0.09, 0.09, 0.09, 0xffd21f, 0, 0, 0, 2.5);
  // мотузки до рейлінгів
  const ropes = new GeoBuilder();
  for (const z of [-0.55, 0.35]) {
    const r = 0.45 * (1 - ((z + L / 2) / L) * 0.8);
    ropes.prim(UNIT.box, 0, r * 0.8 + 0.01, z, r * 1.6, 0.025, 0.03, 0xc9a66b);
    for (const s of [1, -1]) {
      const x0 = s * r * 0.8, y0 = r * 0.8, x1 = s * railX, y1 = railDy;
      const dx = x1 - x0, dy = y1 - y0;
      ropes.prim(UNIT.box, (x0 + x1) / 2, (y0 + y1) / 2, z, 0.025, Math.hypot(dx, dy), 0.03, 0xc9a66b, 0, 0, Math.atan2(-dx, dy));
    }
  }
  // вогники на ялинці
  const pos = [], seed = [], col = [];
  const lc = [[1, 0.3, 0.3], [1, 0.85, 0.3], [0.4, 0.6, 1], [1, 0.45, 0.95], [0.5, 1, 0.5]];
  for (let i = 0; i < 90; i++) {
    const k = rnd();
    const z = -L / 2 + 0.1 + k * (L - 0.25);
    const r = 0.47 * (1 - k * 0.8);
    const a = rnd() * Math.PI * 2;
    if (Math.sin(a) < -0.6) continue;
    pos.push(Math.cos(a) * r, Math.sin(a) * r * 0.85, z);
    seed.push(rnd());
    col.push(...lc[i % lc.length]);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  lg.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seed), 1));
  lg.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(col), 3));
  lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  return { tree: b.build(), balls: balls.build(), ropes: ropes.build(), lights: lg };
}

// Брезентовий чохол поверх авто
function buildTarp(t) {
  const g = new THREE.BoxGeometry(t.L + 0.3, 1, t.W + 0.3, 28, 6, 12);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  const prof = (z) => {
    const u = z / (t.L / 2 + 0.15);
    if (u > 0.45) return THREE.MathUtils.lerp(t.roof + 0.12, t.hood + 0.08, Math.min(1, (u - 0.45) / 0.45));
    if (u < -0.75) return THREE.MathUtils.lerp(t.roof + 0.12, t.belt, Math.min(1, (-u - 0.75) / 0.25));
    return t.roof + 0.14;
  };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // box: x = довжина, z = ширина → у локальні: z_car = x, x_car = z
    const zc = v.x, xc = v.z;
    const top = prof(zc);
    const yy = (v.y + 0.5);
    const sideK = Math.abs(xc) / ((t.W + 0.3) / 2);
    let y = yy * top;
    const roofDrop = Math.pow(sideK, 6) * 0.35 * yy;
    y -= roofDrop;
    const wr = Math.sin(zc * 7.0 + xc * 3.0) * 0.03 + Math.sin(zc * 13.0 - xc * 5.0) * 0.015;
    const flare = (1 - yy) * 0.08;
    p.setXYZ(i, xc * (1 + flare) + wr * Math.sign(xc), Math.max(0.1, y + wr * yy), zc + wr * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

export class HeroCar {
  constructor(scene, veh) {
    this.veh = veh;
    const built = buildHeroBody();
    this.t = built.t;
    const A = built.anchors;
    const t = this.t;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.body.position.y = -veh.rideH;
    this.group.add(this.body);
    this.u = { uDirt: { value: 1 }, uDmg: { value: 0 } };
    this.mats = {
      paint: dirtyMaterial(0x9ea5af, 0x6a5b48, this.u),
      glass: dirtyMaterial(0x1a2330, 0x8a8170, this.u, { emissive: new THREE.Color(0x05080f) }),
      trim: dirtyMaterial(0xffffff, 0x5a4c3c, this.u, { vertexColors: true }),
      lights: new THREE.MeshBasicMaterial({ vertexColors: true }),
      head: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.55, 0.5) }),
      tail: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.03, 0.02) }),
    };
    for (const k of ['paint', 'glass', 'trim', 'lights', 'head', 'tail']) {
      if (!built.parts[k]) continue;
      const m = new THREE.Mesh(built.parts[k], this.mats[k]);
      this.body.add(m);
      this[k + 'Mesh'] = m;
    }
    // номерні знаки
    const plateMat = new THREE.MeshBasicMaterial({ map: TEX.plate, color: new THREE.Color(0.9, 0.9, 0.9) });
    const pg = new THREE.PlaneGeometry(0.52, 0.112);
    for (const pl of [A.plateF, A.plateR]) {
      const m = new THREE.Mesh(pg, plateMat);
      m.position.set(pl.pos[0], pl.pos[1], pl.pos[2]);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(pl.n[0], pl.n[1], pl.n[2]), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)));
      this.body.add(m);
    }

    // колеса
    const wg = heroWheelGeos();
    this.tireMat = toon(0xffffff, { vertexColors: true });
    this.wheelObjs = [];
    for (const w of veh.wheels) {
      const steer = new THREE.Group();
      const squash = new THREE.Group();
      const spin = new THREE.Group();
      steer.add(squash); squash.add(spin);
      spin.add(new THREE.Mesh(wg.tire, this.tireMat));
      spin.add(new THREE.Mesh(wg.rim, this.tireMat));
      const cal = new THREE.Mesh(wg.caliper, this.tireMat);
      squash.add(cal);
      squash.scale.setScalar(t.R);
      if (!w.left) squash.rotation.y = Math.PI;
      steer.position.set(w.mx, 0, w.mz);
      this.group.add(steer);
      this.wheelObjs.push({ steer, squash, spin, w, flat: 1 });
    }

    // гірлянди на кузові
    const gl = buildGarlands([built.shell], t);
    this.garlandMat = garlandMaterial(0.07);
    this.garlandMat.uniforms.uSize.value = 0.075;
    this.garland = new THREE.Points(gl.g, this.garlandMat);
    this.garland.frustumCulled = false;
    this.garland.renderOrder = 3;
    this.garlandCount = gl.count;
    gl.g.setDrawRange(0, 0);
    this.body.add(this.garland);
    this.wires = new THREE.LineSegments(gl.wg, new THREE.LineBasicMaterial({ color: 0x1d3320 }));
    this.wires.visible = false;
    this.body.add(this.wires);
    this.garlandProgress = 0;
    this.lightsOn = 1;

    // ялинка на даху
    const treeY = A.roofY + 0.4;
    const rt = buildRoofTree(t, A.railX, A.railY - treeY);
    this.tree = new THREE.Group();
    this.tree.add(new THREE.Mesh(rt.tree, M.static));
    this.tree.add(new THREE.Mesh(rt.balls, new THREE.MeshBasicMaterial({ vertexColors: true })));
    this.tree.add(new THREE.Mesh(rt.ropes, M.static));
    this.treeLightMat = garlandMaterial(0.09);
    const tl = new THREE.Points(rt.lights, this.treeLightMat);
    tl.frustumCulled = false; tl.renderOrder = 3;
    this.tree.add(tl);
    this.tree.position.set(0, treeY, -0.95);
    this.tree.visible = false;
    this.body.add(this.tree);

    // брезент
    this.tarp = new THREE.Mesh(buildTarp(t), toon(0x6d7357));
    this.body.add(this.tarp);
    this.tarpK = 0;

    // світло фар (вмикається з двигуном)
    this.spots = [];
    for (const s of [1, -1]) {
      const sp = new THREE.SpotLight(0xfff1d6, 0, 45, 0.5, 0.55, 1.2);
      const hp = A.headPos[s > 0 ? 0 : 1];
      sp.position.set(hp[0], hp[1], hp[2]);
      sp.target.position.set(s * 0.6, -1.2, t.L / 2 + 14);
      this.body.add(sp); this.body.add(sp.target);
      this.spots.push(sp);
    }
    // тепле сяйво від гірлянд
    this.glow = new THREE.PointLight(0xffc27a, 0, 9, 1.6);
    this.glow.position.set(0, 1.0, 0);
    this.body.add(this.glow);

    this.headOn = false;
    this.brake = 0;
    this.reverse = false;
    scene.add(this.group);
    this.time = 0;
  }

  set dirt(v) { this.u.uDirt.value = v; }
  set damage(v) { this.u.uDmg.value = v; }
  get damage() { return this.u.uDmg.value; }
  get dirt() { return this.u.uDirt.value; }
  setFlat(i, v) { this.wheelObjs[i].flat = v; }
  setGarland(k) {
    this.garlandProgress = k;
    this.garland.geometry.setDrawRange(0, Math.floor(this.garlandCount * Math.min(1, k)));
    this.wires.visible = k > 0.02;
  }
  setTree(v) { this.tree.visible = v; }
  setTarp(k) {
    // k: 0 = накрито, 1 = знято
    this.tarpK = k;
    this.tarp.visible = k < 1;
    this.tarp.position.set(0, k * 1.6, -k * 3.2);
    this.tarp.rotation.x = -k * 0.9;
    this.tarp.scale.set(1 - k * 0.3, 1 - k * 0.5, 1);
  }

  update(dt, camPos) {
    const v = this.veh;
    this.time += dt;
    this.group.position.copy(v.pos);
    this.group.quaternion.copy(v.q);
    for (const o of this.wheelObjs) {
      const w = o.w;
      const flatDrop = (1 - o.flat) * 0.09;
      o.steer.position.y = v.mountY - w.s - flatDrop * 0.4;
      o.steer.rotation.y = w.front ? v.steer : 0;
      o.squash.scale.set(this.t.R, this.t.R * (1 - (1 - o.flat) * 0.22), this.t.R * (1 + (1 - o.flat) * 0.06));
      o.spin.rotation.x = w.spin * (w.left ? 1 : -1);
    }
    // перекіс від спущених коліс
    let flat = 0;
    for (const o of this.wheelObjs) flat += 1 - o.flat;
    this.body.position.y = -v.rideH - flat * 0.012;
    // фари / стопи
    const on = v.engineOn && this.headOn;
    const hb = on ? 3.2 : 0.55;
    this.mats.head.color.setRGB(hb, hb * 0.96, hb * 0.85);
    const br = v.braking || this.brake > 0 ? 3.5 : (on ? 1.2 : 0.3);
    this.mats.tail.color.setRGB(br, br * 0.08, br * 0.05);
    for (const sp of this.spots) sp.intensity = on ? 60 : 0;
    // гірлянди
    const gOn = this.garlandProgress > 0 ? this.lightsOn : 0;
    this.garlandMat.uniforms.uTime.value = this.time;
    this.garlandMat.uniforms.uOn.value = gOn;
    this.treeLightMat.uniforms.uTime.value = this.time;
    this.glow.intensity = gOn * Math.min(1, this.garlandProgress) * 9;
  }

  setPointScale(s) {
    this.garlandMat.uniforms.uScale.value = s;
    this.treeLightMat.uniforms.uScale.value = s;
  }
}
