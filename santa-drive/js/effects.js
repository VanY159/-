// Ефекти: дим з-під коліс, сніг з-під коліс, сліди шин, снігопад, іскри, конфеті, феєрверки, маркери, подарунки
import * as THREE from 'three';
import { TEX, toon } from './materials.js';
import { GeoBuilder, UNIT } from './geo.js';

const FOG = new THREE.Color(0x1a2250);

export class Puffs {
  constructor(scene, max = 500) {
    this.max = max;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aDat = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos);
    g.setAttribute('iDat', this.aDat);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.puff }, uFog: { value: FOG } },
      vertexShader: `
        attribute vec3 iPos; attribute vec4 iDat;
        varying vec2 vUv; varying float vA; varying float vShade; varying float vFog;
        void main(){
          vUv = uv;
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          float c = cos(iDat.z), s = sin(iDat.z);
          vec2 p = vec2(position.x*c - position.y*s, position.x*s + position.y*c) * iDat.x;
          vec3 wp = iPos + right*p.x + up*p.y;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = iDat.y; vShade = iDat.w;
          vFog = smoothstep(120.0, 380.0, -mv.z);
        }`,
      fragmentShader: `
        uniform sampler2D map; uniform vec3 uFog;
        varying vec2 vUv; varying float vA; varying float vShade; varying float vFog;
        void main(){
          vec4 t = texture2D(map, vUv);
          vec3 c = mix(t.rgb * vShade, uFog, vFog);
          float a = t.a * vA * (1.0 - vFog);
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
        }`,
      transparent: true, depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.g = g;
    this.p = [];
  }
  emit(x, y, z, vx, vy, vz, size, grow, life, shade = 0.75, alpha = 0.85) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({ x, y, z, vx, vy, vz, s: size, grow, life, t: 0, shade, alpha, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 1.5 });
  }
  update(dt) {
    const P = this.aPos.array, D = this.aDat.array;
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i];
      p.t += dt;
      if (p.t >= p.life) { this.p.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 1 - 1.6 * dt; p.vz *= 1 - 1.6 * dt; p.vy = p.vy * (1 - 1.2 * dt) + 0.5 * dt;
      p.s += p.grow * dt; p.rot += p.vr * dt;
    }
    for (const p of this.p) {
      const k = p.t / p.life;
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z;
      D[n * 4] = p.s; D[n * 4 + 1] = p.alpha * (k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9); D[n * 4 + 2] = p.rot; D[n * 4 + 3] = p.shade;
      n++;
    }
    this.g.instanceCount = n;
    this.aPos.needsUpdate = true; this.aDat.needsUpdate = true;
  }
}

export class Skids {
  constructor(scene, max = 2400) {
    this.max = max;
    const pos = new Float32Array(max * 4 * 3);
    const idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) { const o = i * 4; idx.set([o, o + 2, o + 1, o + 1, o + 2, o + 3], i * 6); }
    const g = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.attr);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    const m = new THREE.MeshBasicMaterial({ color: 0x0c0d12, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.head = 0;
    this.last = [];
    this.dirty = false;
  }
  add(i, x, y, z, dx, dz, w = 0.24) {
    const l = Math.hypot(dx, dz) || 1;
    const px = (-dz / l) * w / 2, pz = (dx / l) * w / 2;
    const cur = { lx: x + px, lz: z + pz, rx: x - px, rz: z - pz, y: y + 0.02, x, z };
    const prev = this.last[i];
    if (prev) {
      const d = Math.hypot(prev.x - x, prev.z - z);
      if (d < 0.25) return;
      if (d < 3) {
        const a = this.attr.array, o = this.head * 12;
        a[o] = prev.lx; a[o + 1] = prev.y; a[o + 2] = prev.lz;
        a[o + 3] = prev.rx; a[o + 4] = prev.y; a[o + 5] = prev.rz;
        a[o + 6] = cur.lx; a[o + 7] = cur.y; a[o + 8] = cur.lz;
        a[o + 9] = cur.rx; a[o + 10] = cur.y; a[o + 11] = cur.rz;
        this.head = (this.head + 1) % this.max;
        this.dirty = true;
      }
    }
    this.last[i] = cur;
  }
  cut(i) { this.last[i] = null; }
  update() { if (this.dirty) { this.attr.needsUpdate = true; this.dirty = false; } }
}

// Точкові частинки: іскри, конфеті, феєрверки
export class Sparks {
  constructor(scene, max = 1500, additive = true) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.siz = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aColor', this.col); g.setAttribute('aSize', this.siz);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uScale; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(aSize*uScale/-mv.z, 1.0, 64.0); vC = aColor; }`,
      fragmentShader: additive
        ? `varying vec3 vC; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(vC*smoothstep(0.5,0.1,d), 1.0); }`
        : `varying vec3 vC; void main(){ vec2 q = abs(gl_PointCoord-0.5); if(max(q.x,q.y)>0.42) discard; gl_FragColor = vec4(vC, 1.0); }`,
      transparent: additive, depthWrite: !additive, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.g = g;
    this.p = [];
    this.additive = additive;
  }
  emit(x, y, z, vx, vy, vz, r, gC, b, size, life, grav = 9.8, drag = 0.5) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({ x, y, z, vx, vy, vz, r, g: gC, b, size, life, t: 0, grav, drag });
  }
  burst(x, y, z, n, speed, colors, size = 0.15, life = 1.2, grav = 9.8, up = 0) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const sp = speed * (0.4 + Math.random() * 0.6);
      const c = colors[(Math.random() * colors.length) | 0];
      this.emit(x, y, z, Math.cos(a) * s * sp, u * sp + up, Math.sin(a) * s * sp, c[0], c[1], c[2], size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6), grav, 0.6);
    }
  }
  update(dt) {
    const P = this.pos.array, Cc = this.col.array, S = this.siz.array;
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i];
      p.t += dt;
      if (p.t >= p.life) { this.p.splice(i, 1); continue; }
      p.vy -= p.grav * dt;
      const d = 1 - p.drag * dt;
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (!this.additive && p.y < p.floor) { p.y = p.floor; p.vx *= 0.5; p.vz *= 0.5; p.vy = 0; }
    }
    for (const p of this.p) {
      const k = 1 - p.t / p.life;
      P[n * 3] = p.x; P[n * 3 + 1] = p.y; P[n * 3 + 2] = p.z;
      const f = this.additive ? k : 1;
      Cc[n * 3] = p.r * f; Cc[n * 3 + 1] = p.g * f; Cc[n * 3 + 2] = p.b * f;
      S[n] = p.size * (this.additive ? 0.5 + k * 0.5 : 1);
      n++;
    }
    this.g.setDrawRange(0, n);
    this.pos.needsUpdate = true; this.col.needsUpdate = true; this.siz.needsUpdate = true;
  }
}

export class Snowfall {
  constructor(scene, count) {
    const box = 70;
    const pos = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) { pos[i * 3] = Math.random() * box; pos[i * 3 + 1] = Math.random() * 40; pos[i * 3 + 2] = Math.random() * box; seed[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 500 }, uWind: { value: new THREE.Vector2(0.8, 0.3) }, uOff: { value: new THREE.Vector2() }, uFall: { value: 0 } },
      vertexShader: `
        attribute float aSeed; uniform float uTime; uniform vec3 uCam; uniform float uScale; uniform vec2 uWind; uniform vec2 uOff; uniform float uFall; varying float vA;
        void main(){
          vec3 box = vec3(70.0, 40.0, 70.0);
          vec3 p = position;
          p.y -= uFall * (1.1 + aSeed * 0.9);
          p.x += uOff.x + sin(uTime * 0.7 + aSeed * 30.0) * 1.2;
          p.z += uOff.y + cos(uTime * 0.5 + aSeed * 17.0) * 1.0;
          vec3 base = uCam - box * 0.5;
          p = mod(p - base, box) + base;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp((0.05 + aSeed * 0.05) * uScale / d, 1.0, 12.0);
          vA = smoothstep(0.5, 3.0, d) * (1.0 - smoothstep(25.0, 35.0, d));
        }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor = vec4(vec3(0.9,0.93,1.0)*1.2, vA*smoothstep(0.5,0.15,d)*0.9); }`,
      transparent: true, depthWrite: false,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    scene.add(this.points);
  }
  // storm 0..1 — хуртовина посилюється до півночі
  update(t, cam, storm = 0) {
    const u = this.mat.uniforms, dt = Math.min(0.1, Math.max(0, t - (this.lt ?? t))); this.lt = t;
    const k = 1 + storm * 4;
    u.uOff.value.x += u.uWind.value.x * k * dt; u.uOff.value.y += u.uWind.value.y * k * dt;
    u.uFall.value += dt * (1 + storm * 0.8);
    u.uTime.value = t; u.uCam.value.copy(cam.position);
  }
}

// Подарунок (коробка зі стрічкою та бантом)
let GIFT_GEOS = null;
export function giftGeo(colorIdx = 0) {
  if (!GIFT_GEOS) {
    GIFT_GEOS = [];
    const sets = [[0xd62828, 0xffd54a], [0x1e5bd8, 0xffffff], [0x2a9d4a, 0xd62828], [0xf6c90e, 0x7b2cbf], [0xff7aa2, 0x2a9d4a]];
    for (const [box, rib] of sets) {
      const b = new GeoBuilder();
      b.box(0, 0, 0, 0.6, 0.5, 0.6, box);
      b.box(0, 0, 0, 0.62, 0.52, 0.12, rib);
      b.box(0, 0, 0, 0.12, 0.52, 0.62, rib);
      b.prim(UNIT.torus, 0.09, 0.3, 0, 0.12, 0.1, 0.12, rib, Math.PI / 2, 0, 0.4);
      b.prim(UNIT.torus, -0.09, 0.3, 0, 0.12, 0.1, 0.12, rib, Math.PI / 2, 0, -0.4);
      GIFT_GEOS.push(b.build());
    }
  }
  return GIFT_GEOS[colorIdx % GIFT_GEOS.length];
}
let GIFT_MAT = null;
export function giftMesh(i) {
  if (!GIFT_MAT) GIFT_MAT = toon(0xffffff, { vertexColors: true });
  return new THREE.Mesh(giftGeo(i), GIFT_MAT);
}

// Маркер-кільце з променем світла
const BEAM_MAT = (color) => new THREE.ShaderMaterial({
  uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.0); vD = length(mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
    varying float vD;
    void main(){ float a = pow(1.0 - vUv.y, 1.6) * (0.55 + 0.15*sin(uTime*3.0 + vUv.y*20.0)); float edge = 0.6 + 0.4*abs(sin(vUv.x*3.14159*6.0 + uTime)); float near = smoothstep(5.0, 22.0, vD); gl_FragColor = vec4(uColor * a * edge * 1.6 * near, 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});

export class Marker {
  constructor(scene, color = 0xffc21a, radius = 2.6, withGift = true) {
    this.group = new THREE.Group();
    const c = new THREE.Color(color);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(c.r * 3, c.g * 3, c.b * 3) });
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.13, 8, 40), ringMat);
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.25;
    this.group.add(this.ring);
    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, 0.06, 6, 32), ringMat);
    this.ring2.rotation.x = Math.PI / 2;
    this.ring2.position.y = 0.2;
    this.group.add(this.ring2);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), new THREE.MeshBasicMaterial({ map: TEX.glow, color: new THREE.Color(c.r * 0.8, c.g * 0.8, c.b * 0.8), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.12;
    this.group.add(disc);
    this.beamMat = BEAM_MAT(color);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.85, radius * 0.85, 70, 24, 1, true), this.beamMat);
    beam.position.y = 35;
    beam.renderOrder = 4;
    this.group.add(beam);
    if (withGift) {
      this.gift = giftMesh((Math.random() * 5) | 0);
      this.gift.scale.setScalar(1.6);
      this.gift.position.y = 3;
      this.group.add(this.gift);
    }
    this.radius = radius;
    scene.add(this.group);
    this.t = Math.random() * 6;
  }
  set(x, y, z) { this.group.position.set(x, y, z); return this; }
  update(dt) {
    this.t += dt;
    const s = 1 + Math.sin(this.t * 4) * 0.06;
    this.ring.scale.setScalar(s);
    this.ring2.rotation.z += dt * 1.5;
    this.beamMat.uniforms.uTime.value = this.t;
    if (this.gift) { this.gift.rotation.y += dt * 2; this.gift.position.y = 3 + Math.sin(this.t * 2.5) * 0.3; }
  }
  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }
  dispose(scene) { scene.remove(this.group); }
}

// Політ подарунка від авто до дверей
export class GiftThrows {
  constructor(scene, onLand) { this.scene = scene; this.list = []; this.onLand = onLand; }
  throw(from, to, colorIdx, data) {
    const m = giftMesh(colorIdx);
    m.position.copy(from);
    this.scene.add(m);
    const d = from.distanceTo(to);
    this.list.push({ m, from: from.clone(), to: to.clone(), t: 0, dur: Math.max(0.7, d / 14), h: 3 + d * 0.15, data, spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.t += dt;
      const k = Math.min(1, g.t / g.dur);
      g.m.position.lerpVectors(g.from, g.to, k);
      g.m.position.y += Math.sin(k * Math.PI) * g.h;
      g.m.rotation.x += g.spin.x * dt; g.m.rotation.y += g.spin.y * dt; g.m.rotation.z += g.spin.z * dt;
      if (k >= 1) {
        this.scene.remove(g.m);
        this.list.splice(i, 1);
        this.onLand && this.onLand(g.to, g.data);
      }
    }
  }
}
