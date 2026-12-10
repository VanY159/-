// Гравець пішки та камери (переслідування авто, орбіта навколо героя, кат-сцени)
import * as THREE from 'three';
import { Character } from './characters.js';
import { clamp, lerp, damp, angleDiff, dampAngle } from './util.js';
import { circleStatic, circleOBB } from './collide.js';

export const HERO_SPEC = {
  skin: 0xf2c48f, jacket: 0x25252b, pants: 0x2c2c31, boots: 0x111111, hat: 'santa', hatColor: 0xd62828, hair: 0x5a3820,
  beard: false, scarf: null, glasses: false, coat: false, gloves: null, long: false, kid: false,
  hero: true, hoodie: true, cargo: true, sneakers: [0xf4f4f4, 0x1b1b1d], stubble: 0x4a2e1a, cool: true, print: 'STUDENT', eyes: 0x2a1a10,
};

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3();

export class Player {
  constructor(scene, world) {
    this.scene = scene; this.world = world;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.onGround = true;
    this.inCar = false;
    this.anim = null;
    this.stepT = 0;
    this.setLook(HERO_SPEC, 'hero');
    this.speed = 0;
  }
  setLook(spec, key) {
    if (this.char) this.scene.remove(this.char.root);
    this.char = new Character(spec, key);
    this.scene.add(this.char.root);
    this.spec = spec;
  }
  santa() { if (this.spec !== HERO_SPEC) this.setLook(HERO_SPEC, 'hero'); }

  place(x, z, yaw) {
    this.pos.set(x, this.world.groundHeight(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.char.root.position.copy(this.pos);
    this.char.root.rotation.y = yaw;
  }

  // inp — зведені осі; camYaw — напрям погляду камери; obbs — авто як перешкоди
  update(dt, inp, camYaw, obbs, audio, locked = false) {
    const W = this.world;
    let mx = locked ? 0 : inp.mx, my = locked ? 0 : inp.my;
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    const run = inp.run && l > 0.3;
    const sp = run ? 6.2 : 2.6;
    // напрям відносно камери
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const rx = -fz, rz = fx; // праворуч від погляду
    const tx = (fx * my + rx * mx) * sp, tz = (fz * my + rz * mx) * sp;
    const acc = this.onGround ? 12 : 3;
    this.vel.x = damp(this.vel.x, tx, acc, dt);
    this.vel.z = damp(this.vel.z, tz, acc, dt);
    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (hs > 0.3) this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), 12, dt);
    // стрибок
    if (!locked && this.onGround && inp.jump) { this.vel.y = 5.2; this.onGround = false; audio && audio.play('jump'); }
    this.vel.y -= 16 * dt;
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const gNew = W.groundHeight(nx, nz);
    // сходинки/бордюри до 0.45 м
    if (gNew - this.pos.y > 0.45) { this.vel.x = 0; this.vel.z = 0; }
    else { this.pos.x = nx; this.pos.z = nz; }
    this.pos.y += this.vel.y * dt;
    circleStatic(W, this.pos, 0.35, this.pos.y);
    if (obbs) for (const o of obbs) circleOBB(this.pos, 0.38, o);
    const g = W.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y <= g + 0.02) {
      if (!this.onGround && this.vel.y < -6) audio && audio.play('step', { snow: true });
      if (this.pos.y < g - 0.3 || this.vel.y <= 0) { this.pos.y = Math.max(this.pos.y, g); }
      if (this.pos.y <= g + 0.02) { this.pos.y = this.onGround ? damp(this.pos.y, g, 20, dt) : g; this.vel.y = Math.max(0, this.vel.y); this.onGround = true; }
    } else if (this.pos.y > g + 0.25) this.onGround = false;
    if (this.onGround && this.pos.y < g) this.pos.y = g;
    this.speed = hs;
    // кроки
    if (this.onGround && hs > 0.8) {
      this.stepT -= dt * hs * (run ? 0.42 : 0.62);
      if (this.stepT <= 0) { this.stepT = 1; audio && audio.play('step', { snow: W.surface(this.pos.x, this.pos.z) === 2 }); }
    }
    const ch = this.char;
    ch.root.position.copy(this.pos);
    ch.root.rotation.y = this.yaw;
    let mode = this.anim;
    if (!mode && !this.onGround) mode = this.vel.y > 0 ? 'jump' : 'fall';
    ch.animate(dt, hs, mode);
  }

  setVisible(v) { this.char.root.visible = v; }
}

// ---------- камера ----------
export class CameraRig {
  constructor(camera, world) {
    this.cam = camera; this.world = world;
    this.yaw = 0; this.pitch = 0.18;
    this.orbitYaw = 0; this.orbitPitch = 0; this.orbitT = 0;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.shakeA = 0;
    this.fov = 62;
    this.mode = 0; // 0 — звичайна, 1 — далека, 2 — низька
    this.dist = 6.5;
    this.footYaw = 0; this.footPitch = 0.25; this.footDist = 4.5;
    this.cut = null;
    this.tmp = [];
    this.lastCarYaw = 0;
  }

  shake(a) { this.shakeA = Math.max(this.shakeA, a); }

  // Обмеження камери статичними об'єктами (промінь від цілі до камери)
  collide(target, desired) {
    const W = this.world;
    const dx = desired.x - target.x, dy = desired.y - target.y, dz = desired.z - target.z;
    const L = Math.hypot(dx, dy, dz);
    if (L < 1e-3) return desired;
    const ux = dx / L, uy = dy / L, uz = dz / L;
    let tMax = L;
    const list = W.query(Math.min(target.x, desired.x) - 1, Math.max(target.x, desired.x) + 1, Math.min(target.z, desired.z) - 1, Math.max(target.z, desired.z) + 1);
    for (const c of list) {
      if (c.maxY < 1.2) continue;
      let t;
      if (c.kind === 'box') t = rayBox(target.x, target.y, target.z, ux, uy, uz, c.minX - 0.2, c.maxX + 0.2, (c.minY || -1), c.maxY + 0.2, c.minZ - 0.2, c.maxZ + 0.2);
      else t = rayCyl(target.x, target.z, ux, uz, c.x, c.z, c.r + 0.15);
      if (t !== null && t >= 0 && t < tMax) {
        if (c.kind !== 'box') { const y = target.y + uy * t; if (y > c.maxY) continue; }
        tMax = t;
      }
    }
    tMax = Math.max(0.8, tMax - 0.15);
    desired.set(target.x + ux * tMax, target.y + uy * tMax, target.z + uz * tMax);
    const g = W.groundHeight(desired.x, desired.z);
    if (desired.y < g + 0.4) desired.y = g + 0.4;
    // гараж: не вилазити крізь стелю
    const G = W.places.garage;
    if (G && target.x > G.x0 && target.x < G.x1 && target.z > G.z0 - 0.5 && target.z < G.z1) {
      desired.y = Math.min(desired.y, G.y0 + G.H - 0.25);
      desired.x = clamp(desired.x, G.x0 + 0.4, G.x1 - 0.4);
      desired.z = Math.min(desired.z, G.z1 - 0.4);
    }
    return desired;
  }

  updateCar(dt, veh, inp, look) {
    veh.getBasis(_s, _u, _f);
    const sp = veh.speed;
    // напрям руху (для заносу камера трохи відстає)
    let carYaw = Math.atan2(_f.x, _f.z);
    if (veh.fwdSpeed < -2) carYaw += 0; // заднім ходом камера не розвертається
    const velYaw = Math.atan2(veh.vel.x, veh.vel.z);
    const blend = sp > 4 && veh.fwdSpeed > 0 ? 0.35 : 0;
    const targetYaw = carYaw + angleDiff(carYaw, velYaw) * blend;
    this.yaw = dampAngle(this.yaw, targetYaw, sp > 1 ? 4.5 : 2.5, dt);
    // орбіта мишею
    if (Math.abs(inp.cdx) + Math.abs(inp.cdy) > 0.5) { this.orbitT = 1.6; }
    this.orbitYaw -= inp.cdx * 0.004; this.orbitPitch = clamp(this.orbitPitch + inp.cdy * 0.003, -0.25, 0.9);
    this.orbitT -= dt;
    if (this.orbitT <= 0 && sp > 2) { this.orbitYaw = damp(this.orbitYaw, 0, 2.5, dt); this.orbitPitch = damp(this.orbitPitch, 0, 2.5, dt); }
    const lb = look ? Math.PI : 0;
    const yaw = this.yaw + this.orbitYaw + lb;
    const modeD = [6.3, 9.0, 4.6][this.mode], modeH = [1.85, 2.9, 1.15][this.mode];
    this.dist = damp(this.dist, modeD + Math.min(1.6, sp * 0.035), 3, dt);
    const pitch = 0.12 + this.orbitPitch;
    const target = _v.copy(veh.pos).addScaledVector(_u, 0.75);
    target.y += 0.35;
    const d = this.dist;
    const desired = _w.set(target.x - Math.sin(yaw) * Math.cos(pitch) * d, target.y + modeH - 0.6 + Math.sin(pitch) * d, target.z - Math.cos(yaw) * Math.cos(pitch) * d);
    this.collide(target, desired);
    // пружина
    if (!this.inited) { this.pos.copy(desired); this.inited = true; }
    const k = 1 - Math.exp(-dt * 10);
    this.pos.lerp(desired, k);
    this.look.copy(target).addScaledVector(_f, 2.0 + Math.min(3, sp * 0.08));
    // FOV від швидкості
    this.fov = damp(this.fov, 60 + Math.min(18, sp * 0.42) + (veh.spinning ? 3 : 0), 3, dt);
    this.shake(clamp(veh.bump * 0.05, 0, 0.25) + (veh.scrape > 0.1 ? 0.08 : 0) + (veh.spinning ? 0.03 : 0));
    this.apply(dt);
    this.footYaw = this.yaw + this.orbitYaw;
  }

  updateFoot(dt, player, inp) {
    this.footYaw -= inp.cdx * 0.0042;
    this.footPitch = clamp(this.footPitch + inp.cdy * 0.0032, -0.35, 1.1);
    // м'яко розвертати за рухом, якщо мишею не крутять
    if (Math.abs(inp.cdx) < 0.5 && player.speed > 1.5 && Math.abs(inp.mx) > 0.2 && Math.abs(inp.my) < 0.3) {
      this.footYaw = dampAngle(this.footYaw, player.yaw, 0.8, dt);
    }
    const target = _v.copy(player.pos); target.y += 1.45;
    const d = this.footDist;
    const desired = _w.set(target.x - Math.sin(this.footYaw) * Math.cos(this.footPitch) * d, target.y + Math.sin(this.footPitch) * d, target.z - Math.cos(this.footYaw) * Math.cos(this.footPitch) * d);
    this.collide(target, desired);
    if (!this.inited) { this.pos.copy(desired); this.inited = true; }
    this.pos.lerp(desired, 1 - Math.exp(-dt * 14));
    this.look.copy(target).add(_f.set(Math.sin(this.footYaw) * 0.6, 0, Math.cos(this.footYaw) * 0.6));
    this.fov = damp(this.fov, 62, 3, dt);
    this.apply(dt);
    this.yaw = this.footYaw;
  }

  // Кат-сцена: камера летить між ключовими кадрами
  playCut(keys) { this.cut = { keys, t: 0 }; }
  updateCut(dt) {
    const c = this.cut;
    if (!c) return false;
    c.t += dt;
    let acc = 0;
    for (let i = 0; i < c.keys.length; i++) {
      const k = c.keys[i];
      if (c.t <= acc + k.dur || i === c.keys.length - 1) {
        const u = clamp((c.t - acc) / k.dur, 0, 1);
        const e = k.ease === 'lin' ? u : u * u * (3 - 2 * u);
        this.pos.lerpVectors(k.from, k.to, e);
        const la = k.lookTo ? _v.lerpVectors(k.look, k.lookTo, e) : _v.copy(k.look);
        this.look.copy(la);
        if (k.fov) this.fov = k.fov;
        break;
      }
      acc += k.dur;
    }
    this.apply(dt);
    return true;
  }

  apply(dt) {
    const cam = this.cam;
    cam.position.copy(this.pos);
    this.shakeA = Math.max(0, this.shakeA - dt * 1.5);
    if (this.shakeA > 0.001) {
      const s = this.shakeA * 0.12, t = performance.now() * 0.001;
      cam.position.x += Math.sin(t * 53) * s; cam.position.y += Math.sin(t * 61 + 1) * s; cam.position.z += Math.sin(t * 47 + 2) * s;
    }
    cam.lookAt(this.look);
    // вертикальний екран: ширший кут, щоб бачити дорогу з боків
    const a = cam.aspect, fm = a < 1.2 ? Math.min(1.45, 1 + (1.2 / a - 1) * 0.42) : 1;
    const f = Math.min(100, this.fov * fm);
    if (Math.abs(cam.fov - f) > 0.05) { cam.fov = f; cam.updateProjectionMatrix(); }
  }
}

function rayBox(ox, oy, oz, dx, dy, dz, x0, x1, y0, y1, z0, z1) {
  let tmin = -Infinity, tmax = Infinity;
  for (const [o, d, a, b] of [[ox, dx, x0, x1], [oy, dy, y0, y1], [oz, dz, z0, z1]]) {
    if (Math.abs(d) < 1e-8) { if (o < a || o > b) return null; continue; }
    let t1 = (a - o) / d, t2 = (b - o) / d;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin < 0 ? null : tmin; // зсередини коробки не обмежуємо
}
function rayCyl(ox, oz, dx, dz, cx, cz, r) {
  const fx = ox - cx, fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 ? t : null;
}
