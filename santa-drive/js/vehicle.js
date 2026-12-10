// Фізика авто: тверде тіло 6DOF, 4 промені підвіски, шини з кутом ковзання, пробуксовка, двигун і АКПП
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { SURF_MU } from './world.js';

const GEARS = [0, 3.25, 2.12, 1.55, 1.18, 0.95, 0.78];
const REV = 3.2, FINAL = 3.45;
export const IDLE = 850, LIMIT = 7000;
const TQ = [[600, 220], [1500, 350], [3000, 440], [4600, 480], [6000, 450], [7200, 390]];
function torque(rpm) {
  if (rpm <= TQ[0][0]) return TQ[0][1];
  for (let i = 1; i < TQ.length; i++) if (rpm <= TQ[i][0]) {
    const [r0, t0] = TQ[i - 1], [r1, t1] = TQ[i];
    return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
  }
  return TQ[TQ.length - 1][1];
}
// пологий спад після піку — занос не переходить у некерований розворот
const pac = (a) => Math.sin(1.35 * Math.atan(8 * a));

const _m = new THREE.Matrix4(), _side = new THREE.Vector3(), _up = new THREE.Vector3(), _fwd = new THREE.Vector3();
const F = new THREE.Vector3(), T = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _mount = new THREE.Vector3(), _cen = new THREE.Vector3(), _cp = new THREE.Vector3(), _r = new THREE.Vector3(), _vp = new THREE.Vector3();
const _wf = new THREE.Vector3(), _fg = new THREE.Vector3(), _sg = new THREE.Vector3(), _fw = new THREE.Vector3(), _q = new THREE.Quaternion();
const _gr = { h: 0, n: new THREE.Vector3(), surf: 0 };

export class Vehicle {
  constructor(world, t) {
    this.world = world;
    this.t = t;
    this.mass = 1450; this.invMass = 1 / this.mass;
    this.Ib = new THREE.Vector3(2350, 2650, 620);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.q = new THREE.Quaternion(); this.w = new THREE.Vector3();
    this.R = t.R;
    this.mountY = 0.1;
    this.restLen = 0.36; this.k = 39000; this.cB = 2600; this.cR = 3800; this.travel = 0.19;
    this.antiRoll = [15000, 9500];
    const x0 = (this.mass * 9.81) / (4 * this.k);
    this.s0 = this.restLen - x0;
    this.rideH = this.s0 - this.mountY + this.R;
    this.half = new THREE.Vector3(t.W / 2, 0.7, t.L / 2);
    this.wheels = [];
    for (const [x, z, front, left] of [[t.track / 2, t.wb / 2, true, true], [-t.track / 2, t.wb / 2, true, false], [t.track / 2, -t.wb / 2, false, true], [-t.track / 2, -t.wb / 2, false, false]]) {
      this.wheels.push({ mx: x, mz: z, front, left, s: this.s0, x: x0, xv: 0, contact: false, n: new THREE.Vector3(0, 1, 0), surf: 0, fz: 0, slide: 0, vL: 0, omega: 0, spin: 0, cp: new THREE.Vector3(), ar: 0 });
    }
    this.gear = 1; this.rpm = IDLE; this.shiftT = 0; this.spinning = false; this.ws = 0; this.revT = 0; this.fwdT = 0; this.spinT = 0; this.tcCut = 0;
    this.engineOn = false;
    this.steer = 0;
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.speed = 0; this.fwdSpeed = 0; this.rearV = 0; this.slipMax = 0; this.load = 0;
    this.scrape = 0; this.airTime = 0; this.bump = 0; this.burnout = false; this.braking = false;
    this.acc = 0;
    this.frozen = false;
    this.events = [];
  }

  reset(x, z, yaw, y) {
    const gy = y !== undefined ? y : this.world.groundHeight(x, z);
    this.pos.set(x, gy + this.rideH + 0.03, z);
    this.q.setFromAxisAngle(_a.set(0, 1, 0), yaw);
    this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    for (const wh of this.wheels) { wh.s = this.s0; wh.x = this.restLen - this.s0; wh.xv = 0; wh.omega = 0; }
    this.spinning = false; this.ws = 0; this.gear = 1; this.steer = 0; this.spinT = 0; this.tcCut = 0;
  }

  basis() {
    _m.makeRotationFromQuaternion(this.q);
    _side.setFromMatrixColumn(_m, 0); _up.setFromMatrixColumn(_m, 1); _fwd.setFromMatrixColumn(_m, 2);
  }
  get yaw() { this.basis(); return Math.atan2(_fwd.x, _fwd.z); }
  getBasis(side, up, fwd) { this.basis(); side && side.copy(_side); up && up.copy(_up); fwd && fwd.copy(_fwd); }

  applyInvI(t, out) {
    // out = R * Ib^-1 * R^T * t
    const lx = t.dot(_side), ly = t.dot(_up), lz = t.dot(_fwd);
    const ax = lx / this.Ib.x, ay = ly / this.Ib.y, az = lz / this.Ib.z;
    out.set(_side.x * ax + _up.x * ay + _fwd.x * az, _side.y * ax + _up.y * ay + _fwd.y * az, _side.z * ax + _up.z * ay + _fwd.z * az);
    return out;
  }

  update(dt) {
    if (this.frozen) return;
    this.basis();
    const inp = this.input;
    const v = this.vel.length();
    this.speed = v;
    this.fwdSpeed = this.vel.dot(_fwd);
    // кермо: менший кут на швидкості, більший у заносі
    const slipAng = Math.abs(Math.atan2(this.vel.dot(_side), Math.abs(this.fwdSpeed) + 0.5));
    // на швидкості — малий кут керма, як у справжнього авто (стрілки дають повний хід миттєво)
    let maxS = Math.min(0.62 / (1 + v * 0.1), 0.05 + 30 / Math.max(1, v * v));
    if (v > 4 && v < 14 && slipAng > 0.15) maxS = Math.max(maxS, 0.45);
    let target = inp.steer * maxS;
    // допомога контрруллям: колеса тягнуться за напрямком руху, коли авто ковзає
    if (v > 4 && inp.handbrake < 0.5 && this.fwdSpeed > 0) {
      const beta = Math.atan2(this.vel.dot(_side), Math.abs(this.fwdSpeed));
      if (Math.abs(beta) > 0.12) target = clamp(target + (beta - Math.sign(beta) * 0.12) * 0.55, -0.62, 0.62);
    }
    // кермо крутиться повільніше на швидкості, а до центру повертається швидше
    const rate = (Math.abs(target) < Math.abs(this.steer) ? 4 : 2.6) / (1 + v * 0.04);
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    // АКПП
    if (this.shiftT > 0) this.shiftT -= dt;
    this.sinceShift = (this.sinceShift || 0) + dt;
    const fs = this.fwdSpeed;
    // оберти за швидкістю авто (без пробуксовки) — щоб коробка не «смикалась» 1-2-1 на буксі
    const gr = this.gear > 0 ? GEARS[this.gear] * FINAL : 0;
    const roadRpm = Math.abs(fs / this.R * gr) * 9.5493;
    this.burnout = this.gear === 1 && inp.throttle > 0.5 && inp.brake > 0.5 && Math.abs(fs) < 3 && this.engineOn;
    if (this.gear > 0) {
      if (inp.brake > 0.1 && inp.throttle < 0.1 && inp.handbrake < 0.5 && fs < 0.7) { this.revT += dt; if (this.revT > 0.25) { this.gear = -1; this.revT = 0; this.spinning = false; } } else this.revT = 0;
      const upR = this.spinning ? roadRpm + 1200 : this.rpm;
      if (!this.burnout && upR > 6500 && this.gear < 6 && this.shiftT <= 0 && inp.throttle > 0.1) { this.gear++; this.shiftT = 0.22; this.sinceShift = 0; this.events.push({ type: 'shift' }); }
      else if (this.gear > 1 && roadRpm < 2400 && this.shiftT <= 0 && (this.sinceShift > 1.2 || roadRpm < 1500)) { this.gear--; this.shiftT = 0.15; this.sinceShift = 0; }
    } else if (this.gear < 0) {
      if (inp.throttle > 0.1 && fs > -0.7) { this.fwdT += dt; if (this.fwdT > 0.15) { this.gear = 1; this.fwdT = 0; } } else this.fwdT = 0;
    }

    const n = clamp(Math.ceil(dt / (1 / 240)), 1, 10);
    const h = dt / n;
    this.slipMax = 0; this.scrape = 0;
    let bumpAcc = 0;
    for (let i = 0; i < n; i++) bumpAcc += this.step(h);
    this.bump = bumpAcc / n;
    this.basis();
    this.speed = this.vel.length();
    this.fwdSpeed = this.vel.dot(_fwd);
    let contacts = 0;
    for (const wh of this.wheels) {
      if (wh.contact) contacts++;
      wh.spin += wh.omega * dt;
    }
    this.airTime = contacts === 0 ? this.airTime + dt : 0;
  }

  step(h) {
    const W = this.world, inp = this.input, R = this.R;
    this.basis();
    F.set(0, -9.81 * this.mass, 0); T.set(0, 0, 0);
    let thr, brk;
    if (this.gear < 0) { thr = inp.brake * 0.6 * clamp((8.5 + this.fwdSpeed) / 2, 0, 1); brk = inp.throttle; } else { thr = inp.throttle; brk = inp.brake; }
    if (this.burnout) { thr = inp.throttle; brk = 0; }
    if (!this.engineOn) thr = 0;
    this.braking = brk > 0.1;

    // 1) підвіска
    let bump = 0;
    for (const wh of this.wheels) {
      _mount.copy(this.pos).addScaledVector(_side, wh.mx).addScaledVector(_up, this.mountY).addScaledVector(_fwd, wh.mz);
      const st = wh.front ? this.steer : 0;
      _wf.copy(_fwd).multiplyScalar(Math.cos(st)).addScaledVector(_side, Math.sin(st));
      let fx = _wf.x, fz = _wf.z;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      _cen.copy(_mount).addScaledVector(_up, -wh.s);
      if (_up.y < 0.25) { wh.contact = false; wh.s = this.restLen; wh.x = 0; wh.xv = 0; continue; }
      W.wheelGround(_cen.x, _cen.z, fx, fz, R, _gr);
      const s = (_mount.y - _gr.h - R) / _up.y;
      if (s >= this.restLen) {
        wh.contact = false; wh.s = this.restLen; wh.xv = 0; wh.x = 0;
      } else {
        const x = this.restLen - s;
        wh.xv = clamp((x - wh.x) / h, -6, 6);
        bump = Math.max(bump, Math.abs(wh.xv));
        wh.x = x; wh.s = s; wh.contact = true; wh.n.copy(_gr.n); wh.surf = _gr.surf;
      }
    }
    // стабілізатори
    for (let ax = 0; ax < 2; ax++) {
      const a = this.wheels[ax * 2], b = this.wheels[ax * 2 + 1];
      const d = ((a.contact ? a.x : 0) - (b.contact ? b.x : 0)) * this.antiRoll[ax];
      a.ar = d; b.ar = -d;
    }
    // 2) сили в шинах
    let G = 0, fzR = 0;
    for (const wh of this.wheels) {
      let fs = 0;
      if (wh.contact) {
        fs = this.k * wh.x + (wh.xv > 0 ? this.cB : this.cR) * wh.xv + wh.ar;
        if (wh.x > this.travel) fs += 260000 * (wh.x - this.travel);
        fs = Math.max(0, fs);
      }
      wh.fz = fs;
      if (!wh.front) { G += SURF_MU[wh.surf] * fs; fzR += fs; }
    }
    // двигун
    const ratio = this.gear > 0 ? GEARS[this.gear] * FINAL : this.gear < 0 ? -REV * FINAL : 0;
    if (!this.spinning) this.ws = this.rearV / R;
    const wheelRpm = Math.abs(this.ws * ratio) * 9.5493;
    let rpm = Math.max(wheelRpm, IDLE);
    if (Math.abs(this.gear) === 1 && wheelRpm < 2800) rpm = Math.max(rpm, lerp(rpm, IDLE + thr * 2700, clamp(1 - wheelRpm / 2800, 0, 1)));
    if (!this.engineOn) rpm = 0;
    this.rpm = lerp(this.rpm, rpm, 0.25);
    let tq = this.engineOn ? torque(rpm) * thr : 0;
    if (rpm > LIMIT) tq = 0;
    if (this.shiftT > 0) tq = 0;
    let Fd = (tq * ratio * 0.88) / R;
    if (thr < 0.05 && this.engineOn && ratio !== 0) Fd = -Math.sign(this.rearV) * Math.min(1, Math.abs(this.rearV) / 3) * (40 * Math.abs(ratio) * rpm / 7000) / R;
    this.load = thr;
    // пробуксовка ведучих (задніх) коліс: короткий зрив на різкому старті, далі «трекшн-контроль»
    let Ft = Fd;
    const Gd = G * 1.22; // спортивні шини: запас зчеплення на тягу
    if (thr < 0.1) { this.spinning = false; this.spinT = 0; this.tcCut = 0; }
    if (this.tcCut && this.tcCut !== this.gear) this.tcCut = 0;
    if (this.tcCut && Math.abs(Fd) > Gd * 0.97) Fd = Math.sign(Fd) * Gd * 0.97;
    if (G > 10) {
      if (!this.spinning && Math.abs(Fd) > Gd * 1.02 && thr > 0.3) { this.spinning = true; this.ws = this.rearV / R; this.spinT = 0; }
      if (this.spinning) {
        this.spinT += h;
        const maxSpin = this.burnout ? 6 : Math.abs(this.gear) === 1 ? 0.95 : 0.45;
        const tc = this.spinT > maxSpin;
        if (tc && Math.abs(Fd) > Gd * 0.85) Fd = Math.sign(Fd) * Gd * 0.85; // трекшн-контроль ріже момент
        Ft = Math.sign(Fd || 1) * Gd * 0.9;
        const Ieff = 2.6 + 0.11 * ratio * ratio;
        this.ws += ((Fd - Ft) * R / Ieff) * h;
        const lim = (7300 / 9.5493) / Math.max(0.1, Math.abs(ratio));
        this.ws = clamp(this.ws, -lim, lim);
        if (Fd >= 0) this.ws = Math.max(this.ws, this.rearV / R); else this.ws = Math.min(this.ws, this.rearV / R);
        const slipSpd = Math.abs(this.ws * R - this.rearV);
        if (slipSpd < 0.6 && Math.abs(Fd) < Gd * 0.98) this.spinning = false;
        if (thr < 0.1 && slipSpd < 2) this.spinning = false;
        if (tc) {
          // електроніка ловить колеса: оберти падають, тяга на межі зчеплення
          this.ws = lerp(this.ws, this.rearV / R, 0.04);
          if (slipSpd < 1.2) { this.spinning = false; this.tcCut = this.gear; }
        }
      }
    } else { this.spinning = thr > 0.3 && this.engineOn; if (this.spinning) this.ws = lerp(this.ws, Math.sign(ratio) * 60, 0.02); Ft = 0; }

    let rearVsum = 0, rearN = 0;
    for (const wh of this.wheels) {
      wh.slide = 0;
      const isRear = !wh.front;
      if (!wh.contact) {
        wh.omega = isRear && this.spinning ? this.ws : wh.omega * 0.995;
        continue;
      }
      const n = wh.n;
      _mount.copy(this.pos).addScaledVector(_side, wh.mx).addScaledVector(_up, this.mountY).addScaledVector(_fwd, wh.mz);
      _cen.copy(_mount).addScaledVector(_up, -wh.s);
      _cp.copy(_cen).addScaledVector(n, -R);
      wh.cp.copy(_cp);
      _r.copy(_cp).sub(this.pos);
      _vp.copy(this.w).cross(_r).add(this.vel);
      const st = wh.front ? this.steer : 0;
      _wf.copy(_fwd).multiplyScalar(Math.cos(st)).addScaledVector(_side, Math.sin(st));
      _fg.copy(_wf).addScaledVector(n, -_wf.dot(n)).normalize();
      _sg.copy(n).cross(_fg);
      const vL = _vp.dot(_fg), vS = _vp.dot(_sg);
      wh.vL = vL;
      const mu = SURF_MU[wh.surf];
      const Fz = wh.fz;
      const maxF = mu * Fz * (isRear ? 1.12 : 1);
      const sa = Math.atan2(vS, Math.max(Math.abs(vL), 2.5));
      let Fy = -maxF * pac(sa);
      let Fx = 0, slide = 0;
      const BR = 17500;
      let Fb = brk * BR * (wh.front ? 0.31 : 0.19);
      if (this.burnout) Fb = wh.front ? BR * 0.5 : 0;
      if (isRear && inp.handbrake > 0.5) {
        Fx = -Math.sign(vL) * maxF * 0.72 * Math.min(1, Math.abs(vL));
        Fy *= 0.36;
        slide += Math.abs(vL);
        wh.omega = 0;
      } else {
        if (isRear) Fx += Ft * (fzR > 0 ? Fz / fzR : 0.5);
        if (Fb > 0) {
          if (Fb > maxF * 0.95 && Math.abs(vL) > 3) {
            Fx += -Math.sign(vL) * maxF * 0.93;
            Fy *= 0.78;
            slide += Math.min(Math.abs(vL), 10) * 0.45;
          } else Fx += -Math.sign(vL) * Math.min(Fb, (Math.abs(vL) * this.mass * 0.25) / h);
        }
        Fx += -vL * 6;
        wh.omega = isRear && this.spinning ? this.ws : vL / R;
      }
      if (isRear && this.spinning) { Fy *= 0.8; slide += Math.abs(this.ws * R - vL); }
      if (Math.abs(sa) > 0.13) slide += Math.abs(vS) * 0.9;
      const tot = Math.hypot(isRear ? Fx / 1.22 : Fx, Fy);
      const lim = maxF * 1.02;
      if (tot > lim) { const k = lim / tot; Fx *= k; Fy *= k; }
      wh.slide = slide;
      if (slide > this.slipMax) this.slipMax = slide;
      _fw.copy(_fg).multiplyScalar(Fx).addScaledVector(_sg, Fy).addScaledVector(n, wh.fz);
      F.add(_fw);
      T.add(_a.copy(_r).cross(_fw));
      if (isRear) { rearVsum += vL; rearN++; }
    }
    this.rearV = rearN ? rearVsum / rearN : this.vel.dot(_fwd);

    // стабілізація (як ESP): гасить зайве обертання, якщо не тягнуть ручник
    const v = this.vel.length();
    if (inp.handbrake < 0.5 && v > 3) {
      const wy = this.w.dot(_up);
      const want = (this.fwdSpeed * Math.tan(this.steer)) / this.t.wb;
      const ex = wy - want;
      if (Math.abs(ex) > 0.15) T.addScaledVector(_up, -(ex - Math.sign(ex) * 0.15) * this.Ib.y * 4.5);
    }
    // аеродинаміка
    F.addScaledVector(this.vel, -0.4 * v);
    F.addScaledVector(_up, -0.8 * v * v);

    // контакт кузова з землею (перекидання, удар днищем)
    const hx = this.t.W / 2 - 0.08, hz = this.t.L / 2 - 0.2;
    for (const [lx, ly, lz] of [[hx, -0.28, hz], [-hx, -0.28, hz], [hx, -0.28, -hz], [-hx, -0.28, -hz], [hx * 0.85, 0.95, 1.3], [-hx * 0.85, 0.95, 1.3], [hx * 0.85, 0.95, -1.8], [-hx * 0.85, 0.95, -1.8], [0, -0.3, 0]]) {
      _c.copy(this.pos).addScaledVector(_side, lx).addScaledVector(_up, ly).addScaledVector(_fwd, lz);
      const gh = W.groundHeight(_c.x, _c.z);
      if (_c.y < gh) {
        const pen = gh - _c.y;
        _r.copy(_c).sub(this.pos);
        _vp.copy(this.w).cross(_r).add(this.vel);
        let fn = 140000 * pen - 6000 * Math.min(0, _vp.y);
        fn = Math.max(0, fn);
        _fw.set(-_vp.x, 0, -_vp.z);
        const vt = _fw.length();
        if (vt > 0.01) _fw.multiplyScalar((Math.min(0.6 * fn, vt * this.mass * 2) / vt));
        _fw.y = fn;
        F.add(_fw);
        T.add(_a.copy(_r).cross(_fw));
        if (vt > 2 && pen > 0.005) this.scrape = Math.max(this.scrape, vt);
      }
    }

    // інтегрування
    this.vel.addScaledVector(F, this.invMass * h);
    this.applyInvI(T, _b);
    this.w.addScaledVector(_b, h);
    this.w.multiplyScalar(1 - 0.12 * h);
    this.pos.addScaledVector(this.vel, h);
    _q.set(this.w.x * h * 0.5, this.w.y * h * 0.5, this.w.z * h * 0.5, 0).multiply(this.q);
    this.q.x += _q.x; this.q.y += _q.y; this.q.z += _q.z; this.q.w += _q.w;
    this.q.normalize();
    // межі світу
    const E = 680;
    if (Math.abs(this.pos.x) > E) { this.pos.x = Math.sign(this.pos.x) * E; this.vel.x *= -0.3; }
    if (Math.abs(this.pos.z) > E) { this.pos.z = Math.sign(this.pos.z) * E; this.vel.z *= -0.3; }
    if (this.pos.y < -20) this.reset(this.pos.x, this.pos.z, 0);
    return bump;
  }

  // Імпульс у точці (світові координати)
  applyImpulse(J, p) {
    this.basis();
    this.vel.addScaledVector(J, this.invMass);
    _r.copy(p).sub(this.pos);
    _a.copy(_r).cross(J);
    this.applyInvI(_a, _b);
    this.w.add(_b);
  }
  // Ефективна обернена маса вздовж n у точці p
  invMassAt(p, n) {
    this.basis();
    _r.copy(p).sub(this.pos);
    _a.copy(_r).cross(n);
    this.applyInvI(_a, _b);
    _b.cross(_r);
    return this.invMass + n.dot(_b);
  }
  velAt(p, out) {
    _r.copy(p).sub(this.pos);
    return out.copy(this.w).cross(_r).add(this.vel);
  }
}
