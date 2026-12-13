// Звук: семпли з бібліотеки Freesound (CC0) — двигун, шини, вітер, удари, сирени, дзвіночки…;
// озвучка сюжету й перехожих — ElevenLabs; музика («Щедрик») і запасні звуки синтезуються WebAudio
import { clamp, lerp } from './util.js';

// файли assets/sfx/*.mp3; група = назва без числа в кінці (step3 → step)
const SFX_FILES = ['eng_idle', 'eng_load', 'skid', 'wind', 'scrape', 'siren_police', 'siren_amb', 'crank', 'roar', 'door1', 'door2', 'horn',
  'crash_big', 'crash_mid1', 'crash_mid2', 'crash_low1', 'crash_low2', 'thump1', 'thump2', 'hit', 'step1', 'step2', 'step3', 'step4', 'step5', 'step6',
  'jump', 'garage', 'pump1', 'pour', 'scrub', 'clamp', 'spark', 'whoosh', 'gift', 'ding', 'stars', 'jingle1', 'jingle2', 'jingle3', 'fail', 'pop',
  'ui', 'tick', 'firework1', 'firework2', 'yay', 'radio_in', 'radio_out',
  'scream_f1', 'scream_f2', 'scream_f3', 'scream_m1', 'scream_m2', 'scream_m3', 'gasp1', 'gasp2', 'laugh1', 'laugh2', 'dog1', 'dog2',
  'bells1', 'fwdist', 'glass1', 'pass1'];
const rnd = (a, b) => a + Math.random() * (b - a);

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
const N = { G3: 55, A3: 57, Bb3: 58, C4: 60, D4: 62, Eb4: 63, F4: 65, G4: 67, A4: 69, Bb4: 70, C5: 72, D5: 74, Eb5: 75, F5: 77, G5: 79, A5: 81, Bb5: 82, D3: 50, Eb3: 51, F3: 53, C3: 48, Bb2: 46, G2: 43, D2: 38 };

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.musicOn = true;
    this.voices = [];
    this.sirens = new Map();
    this.lastSay = 0;
    this.sayQueue = 0;
    this.smp = {};
    this.prefetch();
  }

  // Файли звуків і озвучки починають вантажитись ще на титульному екрані
  prefetch() {
    this.ab = new Map();
    this.getAB = (u) => {
      if (!this.ab.has(u)) {
        const p = fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); });
        p.catch(() => this.ab.delete(u));
        this.ab.set(u, p);
      }
      return this.ab.get(u);
    };
    for (const f of SFX_FILES) this.getAB('assets/sfx/' + f + '.mp3').catch(() => { });
    this.voJson = fetch('assets/vo/voices.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    this.voJson.then((m) => { if (m) for (const k in m) for (const x of m[k]) this.getAB('assets/vo/' + x.f).catch(() => { }); });
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    // мікс: голоси найгучніші, звуки й музика стихають під репліку
    this.sfxDuck = ctx.createGain(); this.sfxDuck.gain.value = 1; this.sfxDuck.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.72; this.sfx.connect(this.sfxDuck);
    // приглушення музики, коли звучить голос
    this.duck = ctx.createGain(); this.duck.gain.value = 1; this.duck.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.24; this.musicBus.connect(this.duck);
    this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 1.5; this.voiceBus.connect(this.master);
    // буфер шуму
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brownBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    // реверб для музики й сирен
    this.verb = ctx.createConvolver();
    const il = ctx.sampleRate * 2.2;
    const ir = ctx.createBuffer(2, il, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < il; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / il, 3.2); }
    this.verb.buffer = ir;
    this.verbGain = ctx.createGain(); this.verbGain.gain.value = 0.35;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
    this.buildEngine();
    this.buildLoops();
    this.music = new Music(this);
    this.ready = true;
    this.loadSFX();
    this.loadVO();
  }

  noise(brown = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = brown ? this.brownBuf : this.noiseBuf;
    s.loop = true;
    s.loopStart = Math.random();
    return s;
  }

  // ---------- двигун ----------
  buildEngine() {
    const c = this.ctx;
    this.eng = {};
    const E = this.eng;
    E.out = c.createGain(); E.out.gain.value = 0; E.out.connect(this.sfx);
    E.shaper = c.createWaveShaper();
    E.shaper.curve = this.distCurve(2.5);
    E.lp = c.createBiquadFilter(); E.lp.type = 'lowpass'; E.lp.Q.value = 2.2;
    E.shaper.connect(E.lp); E.lp.connect(E.out);
    E.pre = c.createGain(); E.pre.gain.value = 0.5; E.pre.connect(E.shaper);
    E.o1 = c.createOscillator(); E.o1.type = 'sawtooth';
    E.o2 = c.createOscillator(); E.o2.type = 'square';
    E.o3 = c.createOscillator(); E.o3.type = 'sawtooth';
    E.g1 = c.createGain(); E.g1.gain.value = 0.55;
    E.g2 = c.createGain(); E.g2.gain.value = 0.35;
    E.g3 = c.createGain(); E.g3.gain.value = 0.18;
    E.o1.connect(E.g1); E.o2.connect(E.g2); E.o3.connect(E.g3);
    E.g1.connect(E.pre); E.g2.connect(E.pre); E.g3.connect(E.pre);
    // пульсації циліндрів: амплітудна модуляція шумом
    E.nz = this.noise(); E.nbp = c.createBiquadFilter(); E.nbp.type = 'bandpass'; E.nbp.Q.value = 0.9;
    E.ng = c.createGain(); E.ng.gain.value = 0.0;
    E.nz.connect(E.nbp); E.nbp.connect(E.ng); E.ng.connect(E.pre);
    E.am = c.createGain(); E.am.gain.value = 0.5;
    E.amOsc = c.createOscillator(); E.amOsc.type = 'square';
    E.amDepth = c.createGain(); E.amDepth.gain.value = 0.3;
    E.amOsc.connect(E.amDepth); E.amDepth.connect(E.pre.gain);
    // вихлоп з «бурчанням» при скиданні газу
    E.pop = c.createGain(); E.pop.gain.value = 0; E.pop.connect(this.sfx);
    for (const o of [E.o1, E.o2, E.o3, E.amOsc]) o.start();
    E.nz.start();
    E.rpm = 0; E.on = false;
  }

  distCurve(k) {
    const n = 1024, cv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; cv[i] = Math.tanh(k * x) / Math.tanh(k); }
    return cv;
  }

  buildLoops() {
    const c = this.ctx;
    const mk = (type, f, q, brown) => {
      const s = this.noise(brown);
      const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(flt); flt.connect(g); g.connect(this.sfx);
      s.start();
      return { s, flt, g };
    };
    this.screech = mk('bandpass', 1900, 7);
    // тональна складова вереску
    this.scrOsc = c.createOscillator(); this.scrOsc.type = 'triangle'; this.scrOsc.frequency.value = 1150;
    this.scrOscG = c.createGain(); this.scrOscG.gain.value = 0;
    this.scrLfo = c.createOscillator(); this.scrLfo.frequency.value = 13;
    this.scrLfoG = c.createGain(); this.scrLfoG.gain.value = 60;
    this.scrLfo.connect(this.scrLfoG); this.scrLfoG.connect(this.scrOsc.frequency);
    this.scrOsc.connect(this.scrOscG); this.scrOscG.connect(this.sfx);
    this.scrOsc.start(); this.scrLfo.start();
    this.wind = mk('lowpass', 500, 0.5, false);
    this.rumble = mk('lowpass', 180, 0.8, true);
    this.scrapeL = mk('bandpass', 3200, 2.5);
    this.crunch = mk('bandpass', 900, 0.8);
    this.traffic = mk('lowpass', 260, 0.7, true);
  }

  setListener(pos, fwd, up) {
    if (!this.ready) return;
    const L = this.ctx.listener, t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setTargetAtTime(pos.x, t, 0.02); L.positionY.setTargetAtTime(pos.y, t, 0.02); L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02); L.forwardY.setTargetAtTime(fwd.y, t, 0.02); L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02); L.upY.setTargetAtTime(up.y, t, 0.02); L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
    this.lpos = pos;
  }

  // st: {rpm, load, on, speed, slip, snow, scrape, spinning, near (0..1 гучність, якщо гравець пішки)}
  updateCar(st, dt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, E = this.eng;
    const vol = st.near === undefined ? 1 : st.near;
    const rpm = st.on ? Math.max(600, st.rpm) : 0;
    E.rpm = rpm;
    const f = (rpm / 60) * 2; // 4 циліндри: 2 спалахи за оберт
    const ff = Math.max(18, f);
    E.o1.frequency.setTargetAtTime(ff, t, 0.03);
    E.o2.frequency.setTargetAtTime(ff * 0.5, t, 0.03);
    E.o3.frequency.setTargetAtTime(ff * 2.01, t, 0.03);
    E.amOsc.frequency.setTargetAtTime(ff * 0.5, t, 0.03);
    E.nbp.frequency.setTargetAtTime(ff * 3, t, 0.05);
    const load = st.load;
    E.ng.gain.setTargetAtTime(0.15 + load * 0.5, t, 0.05);
    E.lp.frequency.setTargetAtTime(220 + rpm * 0.16 + load * 1600 + (st.spinning ? 600 : 0), t, 0.05);
    E.pre.gain.setTargetAtTime(0.35 + load * 0.9, t, 0.05);
    const target = st.on ? (0.16 + load * 0.2 + (rpm / 7000) * 0.14) * vol : 0;
    const SE = this.se;
    if (SE) {
      // записаний двигун: дві петлі (холостий / під навантаженням), висота — від обертів
      E.out.gain.setTargetAtTime(0, t, 0.05);
      const r = clamp(Math.pow(Math.max(rpm, 600) / 870, 0.62), 0.8, 3.1);
      SE.idle.playbackRate.setTargetAtTime(r, t, 0.04);
      SE.load.playbackRate.setTargetAtTime(r * 0.92, t, 0.04);
      const on = st.on ? vol : 0, hi = rpm / 7000;
      SE.gi.gain.setTargetAtTime(on * (0.26 + hi * 0.1) * (1 - load * 0.55), t, st.on ? 0.06 : 0.25);
      SE.gl.gain.setTargetAtTime(on * (0.08 + load * 0.45 + hi * 0.12), t, st.on ? 0.06 : 0.25);
      SE.lp.frequency.setTargetAtTime(900 + rpm * 0.6 + load * 3500 + (st.spinning ? 1500 : 0), t, 0.06);
    } else E.out.gain.setTargetAtTime(target, t, st.on ? 0.06 : 0.25);
    // шини
    const sl = clamp(st.slip, 0, 1) * vol;
    const asph = st.snow ? 0.25 : 1;
    const SK = this.sl_skid;
    if (SK) {
      SK.g.gain.setTargetAtTime(sl * sl * 0.45 * asph, t, 0.05);
      SK.src.playbackRate.setTargetAtTime(0.88 + sl * 0.2 + st.speed * 0.002, t, 0.1);
    }
    this.screech.g.gain.setTargetAtTime(SK ? 0 : sl * 0.32 * asph, t, 0.04);
    this.scrOscG.gain.setTargetAtTime(SK ? 0 : sl * 0.05 * asph, t, 0.04);
    this.screech.flt.frequency.setTargetAtTime(1500 + sl * 900, t, 0.1);
    this.scrOsc.frequency.setTargetAtTime(950 + st.speed * 6, t, 0.1);
    // сніговий хрускіт
    this.crunch.g.gain.setTargetAtTime(st.snow ? Math.min(0.2, st.speed * 0.012 + sl * 0.2) * vol : 0, t, 0.08);
    const sp = st.speed;
    const WL = this.sl_wind;
    if (WL) {
      WL.g.gain.setTargetAtTime(Math.min(0.22, sp * sp * 0.00012) * vol, t, 0.2);
      WL.flt.frequency.setTargetAtTime(500 + sp * 60, t, 0.2);
      WL.src.playbackRate.setTargetAtTime(clamp(0.8 + sp * 0.008, 0.8, 1.35), t, 0.3);
    }
    this.wind.g.gain.setTargetAtTime(WL ? 0 : Math.min(0.3, sp * sp * 0.00018) * vol, t, 0.2);
    this.wind.flt.frequency.setTargetAtTime(300 + sp * 22, t, 0.2);
    this.rumble.g.gain.setTargetAtTime(Math.min(0.35, sp * 0.012) * vol, t, 0.1);
    const SC = this.sl_scrape;
    if (SC) SC.g.gain.setTargetAtTime(clamp(st.scrape, 0, 1) * 0.35 * vol, t, 0.03);
    this.scrapeL.g.gain.setTargetAtTime(SC ? 0 : clamp(st.scrape, 0, 1) * 0.3 * vol, t, 0.03);
  }

  setTraffic(k) {
    if (!this.ready) return;
    this.traffic.g.gain.setTargetAtTime(clamp(k, 0, 1) * 0.12, this.ctx.currentTime, 0.3);
  }

  // ---------- позиційні вузли ----------
  panner(pos, ref = 6, roll = 1.2, dest = this.sfx) {
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = ref; p.rolloffFactor = roll; p.maxDistance = 400;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z);
    p.connect(dest);
    return p;
  }
  dest(pos, ref, roll) { return pos ? this.panner(pos, ref, roll) : this.sfx; }

  env(g, t, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }
  tone(type, f0, f1, dur, vol, out, at = 0) {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain();
    this.env(g, t, 0.005, vol, dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  burst(type, f, q, dur, vol, out, at = 0, f1 = null, brown = false) {
    const c = this.ctx, t = c.currentTime + at;
    const s = this.noise(brown);
    const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.setValueAtTime(f, t); flt.Q.value = q;
    if (f1) flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    this.env(g, t, 0.004, vol, dur);
    s.connect(flt); flt.connect(g); g.connect(out);
    s.start(t); s.stop(t + dur + 0.05);
  }
  bell(f, at, vol, out, dur = 1.6) {
    const c = this.ctx, t = c.currentTime + at;
    for (const [m, v] of [[1, 1], [2.76, 0.35], [5.4, 0.18], [8.93, 0.08]]) {
      if (f * m > 16000) continue;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const g = c.createGain();
      this.env(g, t, 0.003, vol * v, dur / m * 1.4);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.1);
    }
  }

  // ---------- одноразові звуки ----------
  play(name, o = {}) {
    if (!this.ready) return;
    const out = this.dest(o.pos, o.ref || 5, o.roll || 1.3);
    const k = o.k === undefined ? 1 : o.k;
    if (this.playSample(name, o, out, k)) return;
    switch (name) {
      case 'crash': {
        const v = clamp(k, 0.15, 1);
        this.burst('lowpass', 2400, 0.7, 0.35 + v * 0.4, 0.9 * v, out, 0, 300);
        this.tone('sine', 120, 40, 0.3, 0.9 * v, out);
        this.burst('bandpass', 4200, 3, 0.25, 0.25 * v, out, 0.03);
        if (v > 0.5) for (let i = 0; i < 5; i++) this.tone('triangle', 2500 + Math.random() * 3000, 1800, 0.08, 0.08, out, 0.05 + i * 0.04 + Math.random() * 0.05);
        break;
      }
      case 'thump': this.tone('sine', 95, 45, 0.18, 0.55 * clamp(k, 0.1, 1), out); this.burst('lowpass', 500, 0.7, 0.12, 0.3 * k, out); break;
      case 'shift': this.burst('highpass', 3000, 0.7, 0.03, 0.12, out); this.tone('square', 90, 60, 0.05, 0.05, out); break;
      case 'click': this.burst('highpass', 2000, 1, 0.025, 0.4, out); this.tone('square', 1200, 900, 0.02, 0.06, out); break;
      case 'crankFail': {
        for (let i = 0; i < 3; i++) this.burst('bandpass', 900, 3, 0.05, 0.4, out, i * 0.18);
        this.tone('sawtooth', 70, 40, 0.6, 0.12, out);
        break;
      }
      case 'crank': {
        const n = Math.round((o.dur || 1.2) / 0.11);
        for (let i = 0; i < n; i++) { this.tone('sawtooth', 75, 55, 0.09, 0.22, out, i * 0.11); this.burst('bandpass', 1200, 1.5, 0.06, 0.18, out, i * 0.11); }
        break;
      }
      case 'roar': {
        this.tone('sawtooth', 50, 140, 0.45, 0.3, out); this.tone('sawtooth', 140, 60, 0.7, 0.25, out, 0.45);
        this.burst('lowpass', 900, 1, 0.9, 0.35, out, 0, 300);
        break;
      }
      case 'door': this.tone('sine', 140, 55, 0.12, 0.6, out); this.burst('lowpass', 700, 0.7, 0.1, 0.35, out); this.burst('highpass', 3000, 1, 0.03, 0.15, out, 0.02); break;
      case 'garage': {
        // скрип і гуркіт ролет
        const c = this.ctx, t = c.currentTime;
        const s = this.noise(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 12;
        bp.frequency.setValueAtTime(700, t); bp.frequency.linearRampToValueAtTime(1100, t + 0.6); bp.frequency.linearRampToValueAtTime(800, t + 1.4);
        const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.1); g.gain.linearRampToValueAtTime(0.3, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
        s.connect(bp); bp.connect(g); g.connect(out); s.start(t); s.stop(t + 1.9);
        for (let i = 0; i < 14; i++) this.burst('bandpass', 400 + Math.random() * 300, 2, 0.06, 0.25, out, i * 0.11);
        this.tone('sine', 80, 40, 0.3, 0.5, out, 1.5);
        break;
      }
      case 'pump': this.burst('highpass', 2500, 0.8, 0.22, 0.28, out, 0, 4500); this.tone('sine', 220, 180, 0.08, 0.1, out); break;
      case 'pour': for (let i = 0; i < 6; i++) this.burst('bandpass', 300 + Math.random() * 500, 6, 0.12, 0.25, out, i * 0.09); break;
      case 'scrub': this.burst('bandpass', 1800 + Math.random() * 1500, 1.2, 0.18, 0.18, out); break;
      case 'spray': this.burst('highpass', 3500, 0.6, 0.3, 0.2, out); break;
      case 'clamp': this.tone('square', 1800, 1400, 0.03, 0.15, out); this.burst('highpass', 4000, 1, 0.05, 0.3, out); break;
      case 'spark': this.burst('highpass', 5000, 1, 0.15, 0.4, out); this.tone('square', 3000, 500, 0.12, 0.08, out); break;
      case 'horn': {
        const d = o.dur || 0.45;
        for (const f of [392, 494]) {
          const c = this.ctx, t = c.currentTime;
          const os = c.createOscillator(); os.type = 'square'; os.frequency.value = f * (o.pitch || 1);
          const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
          const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13, t + 0.02); g.gain.setValueAtTime(0.13, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.08);
          os.connect(lp); lp.connect(g); g.connect(out); os.start(t); os.stop(t + d + 0.1);
        }
        break;
      }
      case 'step': this.burst('bandpass', o.snow ? 1100 + Math.random() * 400 : 2200, 1.2, 0.07, o.snow ? 0.18 : 0.08, out); break;
      case 'jump': this.burst('lowpass', 800, 1, 0.1, 0.15, out); break;
      case 'whoosh': this.burst('bandpass', 600, 1.5, 0.45, 0.3, out, 0, 2500); break;
      case 'gift': {
        this.burst('bandpass', 700, 1.5, 0.35, 0.22, out, 0, 2200);
        for (let i = 0; i < 6; i++) this.bell(NOTE(84 + [0, 4, 7, 12, 7, 16][i]), 0.05 + i * 0.05, 0.08, out, 0.6);
        break;
      }
      case 'ding': {
        const sc = [0, 4, 7, 12];
        for (let i = 0; i < 4; i++) this.bell(NOTE(76 + sc[i]), i * 0.08, 0.16, this.sfx, 1.4);
        break;
      }
      case 'jingle': for (let i = 0; i < 10; i++) this.burst('highpass', 6000, 2, 0.12, 0.12, out, i * 0.05 + Math.random() * 0.03); break;
      case 'fail': this.tone('sawtooth', 220, 110, 0.5, 0.2, this.sfx); this.tone('sawtooth', 180, 90, 0.6, 0.15, this.sfx, 0.15); break;
      case 'pop': this.tone('sine', 600, 1400, 0.08, 0.2, out); break;
      case 'ui': this.tone('triangle', 900, 1300, 0.06, 0.12, this.sfx); break;
      case 'tick': this.tone('square', 1500, 1500, 0.03, 0.08, this.sfx); break;
      case 'cash': this.bell(NOTE(88), 0, 0.15, this.sfx, 0.8); this.bell(NOTE(93), 0.08, 0.15, this.sfx, 0.9); break;
      case 'hit': this.tone('sine', 160, 60, 0.15, 0.7, out); this.burst('lowpass', 1200, 0.7, 0.12, 0.5, out); break;
      case 'firework': {
        this.burst('highpass', 2000, 0.6, 0.6, 0.12, out, 0, 6000);
        this.burst('lowpass', 1200, 0.6, 1.0, 0.7, out, 0.6, 80, true);
        this.tone('sine', 90, 30, 0.5, 0.6, out, 0.6);
        for (let i = 0; i < 12; i++) this.burst('highpass', 5000, 1, 0.05, 0.08, out, 0.8 + Math.random() * 0.9);
        break;
      }
      case 'stars': for (let i = 0; i < 5; i++) this.bell(NOTE(91 + i * 2), i * 0.06, 0.05, out, 0.5); break;
      case 'yay': {
        // дитячий радісний вигук (синтез формант)
        const c = this.ctx, t = c.currentTime;
        for (let v = 0; v < 3; v++) {
          const os = c.createOscillator(); os.type = 'sawtooth';
          const f0 = 330 + Math.random() * 120;
          os.frequency.setValueAtTime(f0, t); os.frequency.linearRampToValueAtTime(f0 * 1.5, t + 0.25); os.frequency.linearRampToValueAtTime(f0 * 1.1, t + 0.6);
          const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 900; f1.Q.value = 5;
          const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1700; f2.Q.value = 6;
          const g = c.createGain(); this.env(g, t + v * 0.05, 0.05, 0.05, 0.6);
          os.connect(f1); os.connect(f2); f1.connect(g); f2.connect(g); g.connect(out);
          os.start(t); os.stop(t + 0.8);
        }
        break;
      }
    }
  }

  // ---------- сирени ----------
  siren(id, type, pos, on) {
    if (!this.ready) return;
    let s = this.sirens.get(id);
    if (!on) {
      if (s) { s.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); setTimeout(() => { try { for (const n of s.srcs) n.stop(); } catch (e) { } }, 400); this.sirens.delete(id); }
      return;
    }
    const c = this.ctx;
    const sb = this.smp[type === 'police' ? 'siren_police' : 'siren_amb'];
    if (!s && sb) {
      const src = this.loopSrc(sb[0]);
      src.playbackRate.value = 0.97 + Math.random() * 0.06;
      const g = c.createGain(); g.gain.value = 0;
      const p = this.panner(pos, 14, 1.0);
      src.connect(g); g.connect(p);
      g.gain.setTargetAtTime(type === 'police' ? 0.28 : 0.24, c.currentTime, 0.1);
      s = { srcs: [src], g, p };
      this.sirens.set(id, s);
    }
    if (!s) {
      const o = c.createOscillator(); o.type = 'sawtooth';
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      const g = c.createGain(); g.gain.value = 0;
      const p = this.panner(pos, 14, 1.0);
      o.connect(lp); lp.connect(g); g.connect(p);
      const l = c.createOscillator();
      const lg = c.createGain();
      if (type === 'police') { o.frequency.value = 950; l.type = 'triangle'; l.frequency.value = 0.42; lg.gain.value = 420; }
      else { o.frequency.value = 850; l.type = 'square'; l.frequency.value = 1.1; lg.gain.value = 110; }
      l.connect(lg); lg.connect(o.frequency);
      o.start(); l.start();
      g.gain.setTargetAtTime(0.16, c.currentTime, 0.1);
      s = { srcs: [o, l], g, p };
      this.sirens.set(id, s);
    }
    const P = s.p, t = c.currentTime;
    if (P.positionX) { P.positionX.setTargetAtTime(pos.x, t, 0.03); P.positionY.setTargetAtTime(pos.y + 1.5, t, 0.03); P.positionZ.setTargetAtTime(pos.z, t, 0.03); }
    else P.setPosition(pos.x, pos.y, pos.z);
  }

  // Далекі салюти над містом (наростають до півночі)
  ambience(level) {
    if (!this.ready || !this.smp.fwdist) return;
    if (!this.fwLoop) {
      const c = this.ctx, src = c.createBufferSource(); src.buffer = this.smp.fwdist[0]; src.loop = true;
      const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(this.sfx); src.start();
      this.fwLoop = { src, g, lv: 0 };
    }
    if (Math.abs(level - this.fwLoop.lv) > 0.02) { this.fwLoop.lv = level; this.fwLoop.g.gain.setTargetAtTime(level * 0.35, this.ctx.currentTime, 1.5); }
  }

  // ---------- рація поліції ----------
  // Шипіння ефіру + «чірп» на початку/в кінці, голос — синтез мови (або «бурмотіння» через фільтр рації)
  radio(text, o = {}) {
    if (!this.ready) return 0;
    const c = this.ctx, t = c.currentTime;
    const want = o.disp ? 'disp' : 'pat';
    const chain = this.voChain(text, want);
    const ready = chain && chain.every((e) => this.voBuf.has(e.f));
    const dur = ready ? chain.reduce((a, e) => a + this.voBuf.get(e.f).duration / 1.04 + 0.04, 0.15) : 0.9 + text.length * 0.058;
    const bus = c.createGain(); bus.gain.value = 0.55; bus.connect(this.sfx);
    const chirp = (at, f0, f1) => {
      const os = c.createOscillator(); os.type = 'square';
      os.frequency.setValueAtTime(f0, at); os.frequency.linearRampToValueAtTime(f1, at + 0.07);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.09, at + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      os.connect(g); g.connect(bus); os.start(at); os.stop(at + 0.1);
    };
    const hiss = (at, len, vol) => {
      const n = this.noise(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.7;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + 0.02); g.gain.setValueAtTime(vol, at + len - 0.05); g.gain.linearRampToValueAtTime(0.0001, at + len);
      n.connect(bp); bp.connect(g); g.connect(bus); n.start(at); n.stop(at + len + 0.05);
    };
    if (this.smp.radio_in) this.smpPlay('radio_in', bus, 0.5); else { chirp(t, 1250, 1650); hiss(t + 0.02, 0.18, 0.12); }
    hiss(t + 0.15, dur, 0.022);
    if (this.smp.radio_out) { hiss(t + dur + 0.1, 0.1, 0.08); this.smpPlay('radio_out', bus, 0.45, 1, 0, 0, dur + 0.12); }
    else { hiss(t + dur + 0.1, 0.22, 0.13); chirp(t + dur + 0.12, 1650, 1100); }
    // голос
    if (ready) {
      // записаний голос диспетчера/патруля, фрагменти один за одним
      this.radioUntil = performance.now() + dur * 1000 + 300;
      const fx = this.radioFx(); let at = t + 0.15;
      for (const e of chain) {
        const s = c.createBufferSource(); s.buffer = this.voBuf.get(e.f); s.playbackRate.value = 1.04;
        const g = c.createGain(); g.gain.value = 1.15; s.connect(g); g.connect(fx); s.start(at);
        at += s.buffer.duration / 1.04 + 0.04;
      }
      this.lastSay = performance.now();
    } else this.say(text, { pitch: o.pitch || 0.85, rate: 1.12, important: true, radio: true, volume: 0.95, vo: want });
    return dur + 0.4;
  }

  // ---------- семпли (Freesound, CC0) ----------
  async loadSFX() {
    let i = 0;
    const worker = async () => {
      while (i < SFX_FILES.length) {
        const f = SFX_FILES[i++];
        try {
          const b = await this.fetchBuf('assets/sfx/' + f + '.mp3');
          const grp = f.replace(/\d+$/, '');
          (this.smp[grp] || (this.smp[grp] = [])).push(b);
          if (f === 'eng_load' || f === 'eng_idle' || f === 'skid' || f === 'wind' || f === 'scrape') this.startSampleLoops();
        } catch (e) { }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }
  // межі петлі без тиші, яку додає mp3-кодер
  loopPts(buf) {
    const d = buf.getChannelData(0), n = d.length;
    let a = 0, b = n - 1;
    while (a < n && Math.abs(d[a]) < 1e-4) a++;
    while (b > a && Math.abs(d[b]) < 1e-4) b--;
    return [a / buf.sampleRate, (b + 1) / buf.sampleRate];
  }
  loopSrc(buf) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const [a, b] = this.loopPts(buf); s.loopStart = a; s.loopEnd = b;
    s.start(0, a + Math.random() * (b - a) * 0.9);
    return s;
  }
  startSampleLoops() {
    const c = this.ctx, S = this.smp;
    if (!this.se && S.eng_idle && S.eng_load) {
      const E = { idle: this.loopSrc(S.eng_idle[0]), load: this.loopSrc(S.eng_load[0]) };
      E.gi = c.createGain(); E.gi.gain.value = 0; E.gl = c.createGain(); E.gl.gain.value = 0;
      E.lp = c.createBiquadFilter(); E.lp.type = 'lowpass'; E.lp.frequency.value = 2000; E.lp.Q.value = 0.7;
      E.idle.connect(E.gi); E.load.connect(E.gl); E.gi.connect(E.lp); E.gl.connect(E.lp); E.lp.connect(this.sfx);
      this.se = E;
      this.eng.out.gain.value = 0;
    }
    const mkLoop = (name, f) => {
      if (this['sl_' + name] || !S[name]) return;
      const src = this.loopSrc(S[name][0]);
      const flt = c.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = f;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(flt); flt.connect(g); g.connect(this.sfx);
      this['sl_' + name] = { src, flt, g };
    };
    mkLoop('skid', 9000); mkLoop('wind', 1200); mkLoop('scrape', 8000);
  }
  // програти семпл із групи; off/dur — вирізати шматок (для повторюваних дій)
  smpPlay(grp, out, vol = 1, rate = 1, off = 0, dur = 0, at = 0) {
    const arr = this.smp[grp];
    if (!arr || !arr.length) return null;
    const buf = arr[(Math.random() * arr.length) | 0];
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = c.createGain();
    s.connect(g); g.connect(out);
    if (off > 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); } else g.gain.value = vol;
    if (dur) {
      const fo = Math.min(0.08, dur * 0.3);
      g.gain.setValueAtTime(vol, t + Math.max(0.013, dur - fo)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.start(t, off, (dur + 0.02) * rate);
    } else s.start(t, off);
    return s;
  }
  // семплова версія звуку; false — семплу немає, лишається синтез
  playSample(name, o, out, k) {
    const S = this.smp, P = (g, v, r = 1, off = 0, dur = 0, at = 0) => this.smpPlay(g, out, v, r, off, dur, at);
    switch (name) {
      case 'crash': {
        const v = clamp(k, 0.15, 1);
        const g = v > 0.65 ? 'crash_big' : v > 0.35 ? 'crash_mid' : 'crash_low';
        return !!P(g, 0.45 + v * 0.6, rnd(0.9, 1.08));
      }
      case 'thump': return !!P('thump', 0.75 * clamp(k, 0.15, 1), rnd(0.85, 1.1));
      case 'hit': if (!S.hit) return false; P('hit', 0.9, rnd(0.9, 1.1)); P('thump', 0.8, rnd(0.8, 1)); return true;
      case 'door': return !!P('door', 0.85, rnd(0.95, 1.05));
      case 'horn': return !!P('horn', 0.35, o.pitch || 1, 0, Math.max(0.15, o.dur || 0.45));
      case 'garage': return !!P('garage', 1);
      case 'pump': return !!P('pump', 0.5, rnd(0.92, 1.1));
      case 'pour': return !!(S.pour && P('pour', 0.5, rnd(0.95, 1.05), rnd(0, S.pour[0].duration - 0.7), 0.56));
      case 'scrub': return !!(S.scrub && P('scrub', 0.45, rnd(0.95, 1.1), rnd(0, S.scrub[0].duration - 0.4), 0.27));
      case 'clamp': return !!P('clamp', 0.9);
      case 'spark': return !!P('spark', 0.45, rnd(0.75, 1.35));
      case 'step': return !!P('step', o.snow ? 0.13 : 0.08, o.snow ? rnd(0.9, 1.1) : rnd(1.3, 1.45));
      case 'jump': return !!P('jump', 0.14, rnd(1.15, 1.3));
      case 'whoosh': return !!P('whoosh', 0.55, rnd(0.95, 1.15));
      case 'gift': if (!S.gift) return false; P('gift', 0.55); P('jingle', 0.35, rnd(0.95, 1.1), 0, 0, 0.08); return true;
      case 'ding': return !!this.smpPlay('ding', this.sfx, 0.5);
      case 'jingle': return !!P('jingle', 0.25, rnd(0.92, 1.12));
      case 'fail': return !!this.smpPlay('fail', this.sfx, 0.22);
      case 'pop': return !!P('pop', 0.55, rnd(0.9, 1.2));
      case 'ui': return !!this.smpPlay('ui', this.sfx, 0.45, rnd(0.95, 1.1));
      case 'tick': return !!this.smpPlay('tick', this.sfx, 0.6);
      case 'firework': return !!(S.firework && this.smpPlay('firework', o.pos ? this.panner(o.pos, 30, 1) : this.sfx, 0.9, rnd(0.9, 1.1)));
      case 'stars': return !!P('stars', 0.35, rnd(0.95, 1.15));
      case 'yay': return !!P('yay', 0.45, rnd(0.95, 1.12));
      case 'crank': return !!(S.crank && P('crank', 0.7, 1, rnd(0, Math.max(0, S.crank[0].duration - (o.dur || 1.2) - 0.1)), o.dur || 1.2));
      case 'crankFail': return !!(S.crank && P('crank', 0.7, 0.92, rnd(0, 1), 0.6));
      case 'roar': return !!P('roar', 0.75);
      // живі емоції перехожих (записи людей, CC0)
      case 'scream': {
        const g = o.male && !o.kid ? 'scream_m' : 'scream_f';
        if (!S[g]) return false;
        if (performance.now() - (this.screamT || 0) < 900) return true;
        this.screamT = performance.now();
        return !!P(g, o.loud ? 0.75 : 0.55, o.kid ? rnd(1.18, 1.3) : rnd(0.94, 1.08));
      }
      case 'gasp': return !!P('gasp', 0.55, o.male ? rnd(0.88, 0.95) : rnd(0.98, 1.08));
      case 'laugh': return !!P('laugh', 0.45, rnd(0.95, 1.1));
      case 'dog': return !!P('dog', 0.35, rnd(0.85, 1.15));
      case 'bells': return !!this.smpPlay('bells', this.sfx, 0.5);
      case 'glass': return !!P('glass', 0.5 * clamp(k, 0.3, 1), rnd(0.9, 1.15));
      case 'pass': return !!P('pass', 0.32 * clamp(k, 0.3, 1), rnd(0.9, 1.1));
    }
    return false;
  }

  // ---------- озвучка (ElevenLabs) ----------
  // assets/vo/voices.json: { нормалізований текст: [{ f: файл, v: голос, d: тривалість }] }
  static norm(t) { return t.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, ' ').trim(); }
  decode(ab) { return new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)); }
  async fetchBuf(url) {
    const ab = await this.getAB(url);
    return this.decode(ab.slice(0));
  }
  async loadVO() {
    this.voBuf = new Map(); this.voLoading = new Map(); this.sayTok = 0; this.voActive = [];
    this.vo = await this.voJson;
    if (!this.vo) return;
    const files = [];
    for (const k in this.vo) for (const x of this.vo[k]) if (!files.includes(x.f)) files.push(x.f);
    let i = 0;
    const worker = async () => { while (i < files.length) await this.voGet(files[i++]).catch(() => { }); };
    await Promise.all([worker(), worker(), worker()]);
  }
  voGet(f) {
    if (this.voBuf.has(f)) return Promise.resolve(this.voBuf.get(f));
    if (!this.voLoading.has(f)) {
      const p = this.fetchBuf('assets/vo/' + f).then((b) => { this.voBuf.set(f, b); return b; });
      p.catch(() => this.voLoading.delete(f));
      this.voLoading.set(f, p);
    }
    return this.voLoading.get(f);
  }
  voFind(text, o) {
    if (!this.vo) return null;
    const list = this.vo[GameAudio.norm(text)];
    if (!list) return null;
    const want = o.vo || (o.male ? 'm' : 'f');
    const m = list.filter((x) => x.v === want);
    if (!m.length) return o.vo === 'disp' || o.vo === 'pat' ? null : list[0];
    // не повторювати той самий запис двічі поспіль
    let e = m[(Math.random() * m.length) | 0];
    if (m.length > 1 && e.f === this.voLastF) e = m[(m.indexOf(e) + 1) % m.length];
    this.voLastF = e.f;
    return e;
  }
  // Склеювання фрази з фрагментів (рація: «Бачу підозрюваного» + «на Сніжній вулиці» + …)
  voChain(text, want) {
    if (!this.vo) return null;
    const w = GameAudio.norm(text).split(' ').filter(Boolean), out = [];
    for (let i = 0; i < w.length;) {
      let hit = null, n = 0;
      for (let j = w.length; j > i; j--) {
        const l = this.vo[w.slice(i, j).join(' ')];
        const e = l && l.find((x) => x.v === want);
        if (e) { hit = e; n = j - i; break; }
      }
      if (!hit) return null;
      out.push(hit); i += n;
    }
    return out.length ? out : null;
  }
  // повертає тривалість репліки (с) або -1, якщо її пропущено
  playVO(e, o = {}) {
    const c = this.ctx, t = c.currentTime, buf = this.voBuf.get(e.f);
    const story = e.v === 'did' || e.v === 'hero' || e.v === 'sus';
    const imp = o.important || story;
    this.voActive = this.voActive.filter((x) => x.end > t);
    if (imp) { this.hush(); }
    else {
      // фонові репліки не перебивають сюжет і не накладаються більше ніж по дві
      if (this.voActive.some((x) => x.imp) || this.voActive.length >= 2) return -1;
    }
    let rate = 1;
    if (e.v === 'f') rate = o.kid ? 1.24 : o.male ? 0.86 : 0.97 + Math.random() * 0.07;
    else if (e.v === 'm') rate = 0.95 + Math.random() * 0.08;
    let out;
    if (o.radio) out = this.radioFx();
    else if (o.pos) out = this.panner(o.pos, 7, 1.1, this.voiceBus);
    else out = this.voiceBus;
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = c.createGain(); g.gain.value = o.volume === undefined ? 1 : o.volume;
    s.connect(g); g.connect(out);
    s.start(t);
    const dur = buf.duration / rate;
    const rec = { s, g, imp, end: t + dur };
    this.voActive.push(rec);
    if (imp) {
      try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (er) { }
      this.duck.gain.setTargetAtTime(0.35, t, 0.08); this.sfxDuck.gain.setTargetAtTime(0.5, t, 0.08);
      s.onended = () => { if (!this.voActive.some((x) => x !== rec && x.imp && x.end > c.currentTime)) { this.duck.gain.setTargetAtTime(1, c.currentTime, 0.3); this.sfxDuck.gain.setTargetAtTime(1, c.currentTime, 0.4); } };
    }
    this.lastSay = performance.now();
    return dur;
  }
  // зупинити сюжетну репліку (перемотування кат-сцени / наступна репліка)
  hush() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    for (const x of this.voActive) if (x.imp && x.end > t) { x.g.gain.setTargetAtTime(0, t, 0.03); try { x.s.stop(t + 0.12); } catch (er) { } x.end = t; }
    this.duck.gain.setTargetAtTime(1, t, 0.3); this.sfxDuck.gain.setTargetAtTime(1, t, 0.3);
  }
  radioFx() {
    const c = this.ctx;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.1;
    const ws = c.createWaveShaper(); const cv = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 3); } ws.curve = cv;
    const g = c.createGain(); g.gain.value = 0.7;
    bp.connect(ws); ws.connect(g); g.connect(this.sfx);
    return bp;
  }

  // ---------- голоси ----------
  say(text, o = {}) {
    if (!this.ready) return 0;
    text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
    if (!text) return 0;
    // записана озвучка (ElevenLabs), якщо репліка є в маніфесті
    const e = this.voFind(text, o);
    if (e) {
      const tok = ++this.sayTok;
      if (this.voBuf.has(e.f)) { const d = this.playVO(e, o); if (d >= 0) return d; return e.d; }
      if (o.important) {
        const t0 = performance.now();
        this.voGet(e.f).then(() => { if (tok === this.sayTok && performance.now() - t0 < 1800) this.playVO(e, o); }).catch(() => {});
        return e.d;
      }
    }
    if (this.radioUntil && performance.now() < this.radioUntil && !o.radio) o = { ...o, important: false };
    if (o.radio) this.radioUntil = performance.now() + 600 + text.length * 60;
    const now = performance.now();
    const dur = 0.4 + text.length * 0.055;
    let spoke = false;
    try {
      if (window.speechSynthesis && this.voiceOk !== false) {
        const ss = window.speechSynthesis;
        if (!this.ukVoice) {
          const vs = ss.getVoices();
          this.ukVoice = vs.find((v) => /^uk/i.test(v.lang)) || vs.find((v) => /^ru|^pl|^be/i.test(v.lang)) || null;
          if (vs.length && !this.ukVoice) this.voiceOk = false;
        }
        if (this.ukVoice) {
          if (o.important) ss.cancel();
          if (ss.speaking && !o.important && now - this.lastSay < 1500) return dur;
          const u = new SpeechSynthesisUtterance(text);
          u.voice = this.ukVoice; u.lang = this.ukVoice.lang;
          u.pitch = o.pitch || 1; u.rate = o.rate || 1.05; u.volume = o.volume === undefined ? 0.9 : o.volume;
          ss.speak(u);
          spoke = true;
        }
      }
    } catch (e) { spoke = false; }
    this.lastSay = now;
    if (!spoke) this.babble(text, o);
    return dur;
  }

  // «Мовлення» склад за складом, якщо немає синтезатора мови
  babble(text, o = {}) {
    const c = this.ctx;
    let out = this.dest(o.pos, 4, 1.4);
    if (o.radio) {
      // звук рації: вузька смуга + легке перевантаження
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.1;
      const ws = c.createWaveShaper(); const cv = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 3); } ws.curve = cv;
      const g = c.createGain(); g.gain.value = 0.7;
      bp.connect(ws); ws.connect(g); g.connect(this.sfx);
      out = bp;
    }
    const base = (o.pitch || 1) * (o.kid ? 330 : 165);
    const syl = Math.min(22, Math.max(2, Math.round(text.replace(/[^а-яіїєґa-z]/gi, '').length / 2.6)));
    const vowels = [[800, 1200], [400, 2000], [300, 2300], [500, 900], [350, 700]];
    for (let i = 0; i < syl; i++) {
      const t = c.currentTime + i * 0.11 + Math.random() * 0.02;
      const os = c.createOscillator(); os.type = 'sawtooth';
      const f = base * (1 + Math.sin(i * 1.7) * 0.12 + (i === syl - 1 && text.includes('?') ? 0.3 : 0));
      os.frequency.setValueAtTime(f, t); os.frequency.linearRampToValueAtTime(f * 0.92, t + 0.09);
      const v = vowels[(Math.random() * vowels.length) | 0];
      const g = c.createGain(); this.env(g, t, 0.015, 0.06, 0.085);
      for (const ff of v) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 6; os.connect(bp); bp.connect(g); }
      g.connect(out);
      os.start(t); os.stop(t + 0.12);
    }
  }

  // повзунки гучності (0..1): голоси, звуки, музика
  setLevels(lv) {
    this.lv = { voice: lv.voice, sfx: lv.sfx, music: lv.music };
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.voiceBus.gain.setTargetAtTime(1.5 * lv.voice, t, 0.05);
    this.sfx.gain.setTargetAtTime(0.72 * lv.sfx, t, 0.05);
    this.mvLast = -1;
  }
  setMusic(on) { this.musicOn = on; if (this.ready) this.musicBus.gain.setTargetAtTime(on ? 0.24 : 0, this.ctx.currentTime, 0.3); }
  update(dt) {
    if (!this.ready) return;
    if (this.music) this.music.update();
    // коли в авто грає радіо — власна музика гри стихає
    const mv = this.musicOn && !this.radioOn ? 0.24 * (this.lv ? this.lv.music : 1) : 0;
    if (mv !== this.mvLast) { this.mvLast = mv; this.musicBus.gain.setTargetAtTime(mv, this.ctx.currentTime, 0.4); }
  }
}

// Музичний секвенсор: остинато «Щедрика» (М. Леонтович, суспільне надбання) у власному аранжуванні
class Music {
  constructor(a) {
    this.a = a;
    this.mode = 'calm';
    this.bar = 0;
    this.next = a.ctx.currentTime + 0.3;
    this.out = a.musicBus;
    this.verbSend = a.ctx.createGain(); this.verbSend.gain.value = 0.6; this.verbSend.connect(a.verb);
  }
  setMode(m) { if (m !== this.mode) { this.mode = m; } }
  pluck(f, t, dur, vol, type = 'triangle') {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); g.connect(this.verbSend);
    o.start(t); o.stop(t + dur + 0.05);
  }
  bell(f, t, vol, dur = 1.2) {
    const c = this.a.ctx;
    for (const [m, v] of [[1, 1], [2, 0.3], [3.01, 0.12], [4.2, 0.06]]) {
      if (f * m > 16000) continue;
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / m);
      o.connect(g); g.connect(this.out); g.connect(this.verbSend);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  pad(fs, t, dur, vol) {
    const c = this.a.ctx;
    for (const f of fs) {
      for (const det of [-6, 6]) {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(lp); lp.connect(g); g.connect(this.out); g.connect(this.verbSend);
        o.start(t); o.stop(t + dur + 0.05);
      }
    }
  }
  kick(t, v = 0.5) {
    const c = this.a.ctx;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.3);
  }
  hat(t, v = 0.08, open = false) {
    const c = this.a.ctx;
    const s = this.a.noise(); const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7000;
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (open ? 0.18 : 0.04));
    s.connect(hp); hp.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.2);
  }
  snare(t, v = 0.18) {
    const c = this.a.ctx;
    const s = this.a.noise(); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    s.connect(bp); bp.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.2);
    this.pluck(190, t, 0.08, v * 0.6, 'triangle');
  }
  sleighBells(t, v = 0.05) {
    const c = this.a.ctx;
    const s = this.a.noise(); const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 9000; hp.Q.value = 2;
    const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    s.connect(hp); hp.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.15);
  }

  update() {
    const a = this.a;
    if (!a.musicOn || this.mode === 'off') { this.next = a.ctx.currentTime + 0.2; return; }
    const ahead = 0.25;
    while (this.next < a.ctx.currentTime + ahead) {
      this.scheduleBar(this.next);
      this.next += this.barLen();
      this.bar++;
    }
  }
  barLen() { return this.mode === 'drive' || this.mode === 'chase' ? 1.0 : this.mode === 'finale' ? 1.1 : 1.45; }

  scheduleBar(t) {
    const m = this.mode;
    const B = this.barLen(), q = B / 3, e = q / 2;
    const bar = this.bar % 16;
    // остинато: Bb A Bb G (чверть, восьма, восьма, чверть)
    const ost = (shift, vol, oct = 0) => {
      const s = (n) => NOTE(n + shift + oct * 12);
      this.bell(s(N.Bb4), t, vol); this.bell(s(N.A4), t + q, vol * 0.85); this.bell(s(N.Bb4), t + q + e, vol * 0.9); this.bell(s(N.G4), t + 2 * q, vol);
    };
    // гармонія: Gm | Gm/F | Eb | D (по 4 такти)
    const harm = [[N.G3, N.Bb3, N.D4], [N.F3, N.Bb3, N.D4], [N.Eb3, N.G3, N.Bb3], [N.D3, N.F3 + 1, N.A3]];
    const hi = Math.floor(bar / 4) % 4;
    const bass = [N.G2, N.F3 - 12, N.Eb3 - 12, N.D2][hi];
    if (m === 'calm') {
      ost(0, 0.06);
      if (bar % 4 === 0) this.pad(harm[hi].map(NOTE), t, B * 4, 0.012);
      if (bar >= 8) { const mel = [N.D5, N.C5, N.D5, N.Bb4]; this.bell(NOTE(mel[0]), t, 0.035); this.bell(NOTE(mel[1]), t + q, 0.03); this.bell(NOTE(mel[2]), t + q + e, 0.03); this.bell(NOTE(mel[3]), t + 2 * q, 0.035); }
      if (bar % 2 === 0) this.pluck(NOTE(bass), t, B * 1.8, 0.07, 'sine');
    } else if (m === 'drive' || m === 'chase') {
      ost(0, 0.055, 1);
      ost(-12, 0.04, 1);
      if (bar >= 4) { this.bell(NOTE(N.D5 + 12), t, 0.025); this.bell(NOTE(N.C5 + 12), t + q, 0.022); this.bell(NOTE(N.D5 + 12), t + q + e, 0.022); this.bell(NOTE(N.Bb4 + 12), t + 2 * q, 0.025); }
      // мелодія «дзвонів» у другій половині
      if (bar >= 8) {
        const line = [[N.G5, N.G5, N.F5], [N.Eb5, N.D5, N.C5], [N.Bb4, N.C5, N.D5], [N.C5, N.G4, N.G4], [N.G5, N.G5, N.F5], [N.Eb5, N.D5, N.C5], [N.Bb4, N.C5, N.D5], [N.C5, N.G4, N.G4]][bar - 8];
        line.forEach((n, i) => this.pluck(NOTE(n), t + i * q, q * 0.9, 0.05, 'square'));
      }
      this.pluck(NOTE(bass), t, q * 0.9, 0.16, 'sawtooth');
      this.pluck(NOTE(bass + 12), t + q, e * 0.9, 0.08, 'sawtooth');
      this.pluck(NOTE(bass + 7), t + 2 * q, q * 0.9, 0.1, 'sawtooth');
      this.kick(t, 0.5); this.kick(t + 2 * q, 0.3);
      this.snare(t + q, m === 'chase' ? 0.2 : 0.14);
      for (let i = 0; i < 6; i++) { this.hat(t + i * e, i % 2 ? 0.05 : 0.08); this.sleighBells(t + i * e + e * 0.5, 0.03); }
      if (bar % 4 === 0) this.pad(harm[hi].map((n) => NOTE(n + 12)), t, B * 4, 0.008);
    } else if (m === 'finale') {
      ost(0, 0.07, 1);
      ost(4, 0.05, 1);
      this.pad(harm[hi].map((n) => NOTE(n + 12)), t, B, 0.015);
      this.pluck(NOTE(bass), t, B, 0.15, 'sawtooth');
      this.kick(t, 0.4);
      for (let i = 0; i < 6; i++) this.sleighBells(t + i * e, 0.05);
    }
  }
}
