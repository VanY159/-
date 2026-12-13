// Точка входу: збирає світ, авто, людей, звук, сюжет і крутить ігровий цикл
import * as THREE from 'three';
import { initMaterials, TEX } from './materials.js';
import { ComicRenderer } from './render.js';
import { World, SURF } from './world.js';
import { CAR_TYPES } from './carModel.js';
import { Vehicle, IDLE, LIMIT } from './vehicle.js';
import { HeroCar } from './heroCar.js';
import { Puffs, Skids, Sparks, Snowfall, GiftThrows } from './effects.js';
import { GameAudio } from './audio.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Player, CameraRig } from './player.js';
import { Input, toggleFullscreen } from './input.js';
import { UI } from './ui.js';
import { Story } from './story.js';
import { Radio } from './radio.js';
import { CarRadio } from './carradio.js';
import { Missions } from './missions.js';
import { makeOBB, obbFromVehicle, obbSet, obbVsBox, obbVsCircle, obbVsObb, resolveVehicleStatic, resolveVehicleNpc } from './collide.js';
import { clamp, lerp, isTouch, damp } from './util.js';

const QUALITY = {
  'Висока': { name: 'Висока', scale: 1, traffic: 22, peds: 34, snow: 4500, lights: 6, mobile: false },
  'Середня': { name: 'Середня', scale: 0.8, traffic: 16, peds: 24, snow: 3000, lights: 5, mobile: false },
  'Низька': { name: 'Низька', scale: 0.62, traffic: 10, peds: 14, snow: 1600, lights: 4, mobile: true },
};
const QNAMES = Object.keys(QUALITY);
function loadQ() {
  let n = null;
  try { n = localStorage.getItem('santa-drive-q'); } catch (e) { }
  if (!n || !QUALITY[n]) n = isTouch || Math.min(screen.width, screen.height) < 700 ? 'Низька' : 'Висока';
  return { ...QUALITY[n] };
}

// Встановлення як застосунок (PWA)
let installEvt = null;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = window.matchMedia && matchMedia('(display-mode: standalone)').matches || navigator.standalone;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  try { navigator.serviceWorker.register('./sw.js').catch(() => { }); } catch (e) { }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _f = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3();
const BUMP_LINES = ['Ей! Ти що робиш?!', 'Куди преш?!', 'Права купив?!', 'Ну Санта, ну дає!', 'Обережно!', 'Моя машина!', 'Ти мені фару розбив!', 'Дивись на дорогу!', 'От баран!'];
const POLICE_LINES = ['Порушуєте, громадянине! Цього разу — штраф.', 'Санта чи не Санта, а правила для всіх!', 'Документи, будь ласка. Штраф!'];

class Game {
  constructor() {
    this.q = loadQ();
    this.canvas = document.getElementById('game');
    this.ui = new UI(document.getElementById('ui'));
    this.time = 0;
    this.paused = true;
    this.started = false;
    this.mapOpen = false;
    this.fadeK = 0;
  }

  async boot() {
    const ui = this.ui;
    ui.loading(0.02, 'Фарби й текстури…');
    await initMaterials();
    this.renderer = new ComicRenderer(this.canvas, this.q);
    this.resize();
    // телефони: поворот екрана й панелі браузера змінюють розмір не одразу
    const rs = () => { this.resize(); clearTimeout(this.rsT); this.rsT = setTimeout(() => this.resize(), 300); };
    window.addEventListener('resize', rs);
    window.addEventListener('orientationchange', rs);
    if (window.visualViewport) visualViewport.addEventListener('resize', rs);
    document.addEventListener('fullscreenchange', rs);
    const scene = (this.scene = new THREE.Scene());
    scene.fog = new THREE.Fog(0x232a5c, 90, 460);
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 1500);
    this.sky();
    scene.add(new THREE.HemisphereLight(0xa8b8ff, 0x46405e, 1.55));
    const moon = new THREE.DirectionalLight(0xd2dcff, 1.25);
    moon.position.set(-0.5, 1, 0.35);
    scene.add(moon);
    this.world = new World(scene, this.q);
    await this.world.build((p, l) => ui.loading(0.05 + p * 0.85, l));
    ui.loading(0.92, 'Машини й люди…');
    await new Promise((r) => setTimeout(r, 0));
    this.audio = new GameAudio();
    this.settings = { voice: 1, sfx: 1, music: 1, radio: 0.3, vibro: true };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('sd_set') || '{}')); } catch (e) { }
    this.carRadio = new CarRadio(this.audio);
    this.carRadio.vol = this.settings.radio;
    this.carRadio.onTrack = (n) => this.ui && this.ui.toast('📻 ' + n);
    this.veh = new Vehicle(this.world, CAR_TYPES.hero);
    this.hero = new HeroCar(scene, this.veh);
    this.fx = {
      puffs: new Puffs(scene, this.q.mobile ? 260 : 500),
      skids: new Skids(scene),
      sparks: new Sparks(scene, 2500, true),
      confetti: new Sparks(scene, 1500, false),
      snow: new Snowfall(scene, this.q.snow),
    };
    this.fx.throws = new GiftThrows(scene, (p, d) => this.story.giftLanded(p, d));
    this.traffic = new Traffic(scene, this.world, this.q, this.audio);
    this.peds = new Peds(scene, this.world, this.q, this.audio);
    this.player = new Player(scene, this.world);
    this.rig = new CameraRig(this.camera, this.world);
    this.input = new Input(this.canvas);
    this.story = new Story(this);
    this.story.setup();
    this.missions = new Missions(this);
    this.lightPool();
    this.carShadow();
    ui.buildMapCache(this.world);
    if (this.input.touch) this.input.bindTouch(ui.touchControls());
    // торкання діалогу — далі, кнопка «пропустити», торкання мапи — закрити
    const tapKey = (elm, code) => elm.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.press(code); });
    tapKey(ui.dialog, 'Enter');
    tapKey(ui.skip, 'Escape');
    ui.bigmap.addEventListener('pointerdown', (e) => { e.preventDefault(); if (this.mapOpen) { this.mapOpen = false; ui.toggleBigMap(false); } });
    this.wire();
    this.obbP = makeOBB(); this.obbN = makeOBB();
    // перший кадр, щоб скомпілювати шейдери
    this.veh.reset(this.world.places.garage.x, this.world.places.garage.z0 + 3.9, Math.PI);
    this.player.place(this.world.places.garage.x + 1, this.world.places.garage.z0 - 4, Math.PI);
    this.rig.updateFoot(0.016, this.player, { cdx: 0, cdy: 0, mx: 0, my: 0 });
    this.hero.update(0.016);
    this.renderer.render(scene, this.camera, 0);
    ui.loading(1, 'Готово!');
    ui.hideLoading();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
    window.__game = this;
    await this.menu();
  }

  async menu() {
    this.paused = true;
    this.ui.setHud(false);
    const a = await this.ui.title({
      canContinue: !!this.story.load(), quality: this.q.name,
      canInstall: () => !!installEvt || (isIOS && !standalone),
      install: async () => {
        if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; return r && r.outcome === 'accepted'; }
        this.ui.toast('📲 iPhone: «Поділитися» → «На екран Додому»'); return false;
      },
      toggleQuality: () => this.cycleQuality(),
    });
    this.audio.init();
    this.audio.setLevels(this.settings);
    this.audio.music.setMode('calm');
    if (this.input.touch) toggleFullscreen(true);
    this.input.requestLock();
    document.body.classList.add('ingame');
    this.started = true;
    this.paused = false;
    this.ui.setHud(true);
    this.story.begin(a === 'cont' ? 'cont' : 'new');
  }

  cycleQuality() {
    const i = (QNAMES.indexOf(this.q.name) + 1) % QNAMES.length;
    const nq = QUALITY[QNAMES[i]];
    Object.assign(this.q, nq);
    try { localStorage.setItem('santa-drive-q', nq.name); } catch (e) { }
    this.renderer.w = 0;
    this.resize();
    if (this.traffic) { this.traffic.maxDrive = nq.traffic; this.peds.max = nq.peds; }
    return nq.name;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.ui.layout(w, h, isTouch);
  }

  sky() {
    const g = new THREE.SphereGeometry(1200, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = vP.y;
          vec3 top = vec3(0.03, 0.04, 0.16), mid = vec3(0.10, 0.12, 0.34), hor = vec3(0.24, 0.20, 0.42);
          vec3 c = mix(hor, mid, smoothstep(-0.02, 0.18, h));
          c = mix(c, top, smoothstep(0.18, 0.75, h));
          // північне сяйво
          float a = sin(vP.x * 6.0 + vP.z * 3.0) * 0.5 + 0.5;
          c += vec3(0.05, 0.35, 0.25) * smoothstep(0.12, 0.35, h) * (1.0 - smoothstep(0.35, 0.6, h)) * a * smoothstep(0.2, 0.9, -vP.z) * 0.8;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(g, m);
    sky.renderOrder = -2;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.skyMesh = sky;
    // зорі
    const n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 0.9 + 0.1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(a) * r * 1100; pos[i * 3 + 1] = u * 1100; pos[i * 3 + 2] = Math.sin(a) * r * 1100;
      const b = 0.6 + Math.random() * 1.6;
      col[i * 3] = b; col[i * 3 + 1] = b; col[i * 3 + 2] = b * (0.9 + Math.random() * 0.3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
    this.stars.renderOrder = -1;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
    // місяць
    const moon = new THREE.Mesh(new THREE.CircleGeometry(38, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.2, 2.0), fog: false }));
    const glow = new THREE.Mesh(new THREE.CircleGeometry(120, 32), new THREE.MeshBasicMaterial({ map: TEX.glow, color: new THREE.Color(0.35, 0.4, 0.7), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.moon = new THREE.Group();
    this.moon.add(glow); this.moon.add(moon);
    glow.position.z = -1;
    this.moon.renderOrder = -1;
    this.scene.add(this.moon);
    this.moonDir = new THREE.Vector3(-0.5, 0.55, -0.65).normalize();
  }

  lightPool() {
    this.lights = [];
    for (let i = 0; i < this.q.lights; i++) {
      const l = new THREE.PointLight(0xffc27a, 0, 24, 1.4);
      this.scene.add(l);
      this.lights.push(l);
    }
    this.lightT = 0;
  }
  updateLights(dt, focus) {
    this.lightT -= dt;
    if (this.lightT > 0) return;
    this.lightT = 0.25;
    const L = this.world.lamps;
    const best = [];
    for (const l of L) {
      const d = (l.hx - focus.x) ** 2 + (l.hz - focus.z) ** 2;
      if (d > 70 * 70) continue;
      best.push([d, l]);
    }
    best.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.lights.length; i++) {
      const pl = this.lights[i];
      const b = best[i];
      if (b) { pl.position.set(b[1].hx, b[1].hy - 0.4, b[1].hz); pl.intensity = b[1].park ? 18 : 28; }
      else pl.intensity = 0;
    }
  }

  carShadow() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 5.4), new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 1;
    this.scene.add(m);
    this.heroShadow = m;
  }

  wire() {
    const ui = this.ui, au = this.audio;
    this.radio = new Radio(ui, au);
    this.traffic.police.radio = (who, text, imp) => this.radio.push(who, text, imp);
    this.peds.onEvent = (type, d) => {
      if (type === 'say') ui.bubble(d.ped, d.text, 3);
      if (type === 'hit') {
        if (d.byPlayer) {
          this.traffic.addWanted(1, 'hit', { x: d.ped.x, z: d.ped.z });
          this.story.stats.hits++;
          ui.pop('БАЦ!', _v.set(d.ped.x, 1.4, d.ped.z), this.camera, '#ff3b3b', 1.3);
          this.rig.shake(0.5);
          ui.toast('Ти збив людину! Викликано швидку й поліцію', 'bad');
        }
        const ped = d.ped;
        this.story.after(1.5, () => this.traffic.dispatchAmbulance({ x: ped.x, z: ped.z, revive: () => { if (ped.state === 'down') this.peds.revive(ped); } }));
      }
    };
    this.traffic.onEvent = (type, d) => {
      if (type === 'bump') {
        this.story.stats.crashes++;
        if (d.imp > 3 && Math.random() < 0.7) {
          const t = BUMP_LINES[(Math.random() * BUMP_LINES.length) | 0];
          au.say(t, { pitch: 0.8 + Math.random() * 0.5, pos: _v.set(d.car.x, 1.4, d.car.z), vo: Math.random() < 0.65 ? 'm' : 'f' });
          ui.bubble({ position: new THREE.Vector3(d.car.x, d.car.y - 0.6, d.car.z), kid: false }, t, 2.5);
        }
      }
      if (type === 'wanted') {
        if (d.reason === 'escaped') { ui.toast('Ти відірвався від поліції!', 'good'); au.play('ding'); this.missions.onEscape(); }
        else if (d.reason === 'police') ui.toast('Ти протаранив поліцію!', 'bad');
        else if (d.reason === 'witness') ui.toast('📞 Свідок здав тебе поліції!', 'bad');
        else if (d.reason === 'chase') ui.toast('Погоня затягнулась — більше патрулів!', 'bad');
      }
      if (type === 'busted') {
        this.story.stats.busted++;
        const pen = this.story.stage === 'delivery' ? 20 : 0;
        if (pen) this.story.timeLeft -= pen;
        ui.bigMessage('ЗАТРИМАНО!', pen ? `Штраф: −${pen} секунд` : 'Штраф сплачено. Їдь обережніше!', 2.8, 'bad');
        au.say(POLICE_LINES[(Math.random() * POLICE_LINES.length) | 0], { pitch: 0.75, important: true });
        au.play('fail');
      }
      if (type === 'ambulance') ui.toast('🚑 Швидка допомога на місці');
    };
  }

  // ---------- авто: сісти/вийти ----------
  nearCarDoor() {
    const p = this.player.pos, v = this.veh.pos;
    return Math.hypot(p.x - v.x, p.z - v.z) < 3.4 && Math.abs(p.y - v.y) < 2;
  }
  enterCar(force = false) {
    if (!force) {
      const msg = this.story.canEnter();
      if (msg) { this.ui.toast(msg); return; }
    }
    this.player.inCar = true;
    this.player.setVisible(false);
    this.player.char.hold(null);
    if (this.story.carry) this.story.drop();
    this.audio.play('door', { pos: this.veh.pos });
    this.rig.yaw = this.veh.yaw;
    this.rig.orbitYaw = 0;
    this.ui.setTouchMode(true);
    if (!force) this.story.onEnterCar();
  }
  exitCar() {
    if (this.veh.speed > 5) { this.ui.toast('Зупинись, щоб вийти'); return; }
    const v = this.veh;
    v.getBasis(_s, _u, _f);
    let x = v.pos.x + _s.x * (v.t.W / 2 + 0.75) + _f.x * 0.3, z = v.pos.z + _s.z * (v.t.W / 2 + 0.75) + _f.z * 0.3;
    // якщо з лівого боку тісно — праворуч
    const list = this.world.query(x - 0.5, x + 0.5, z - 0.5, z + 0.5);
    if (list.some((c) => c.maxY > 1 && (c.kind === 'box' ? x > c.minX - 0.4 && x < c.maxX + 0.4 && z > c.minZ - 0.4 && z < c.maxZ + 0.4 : Math.hypot(x - c.x, z - c.z) < c.r + 0.4))) {
      x = v.pos.x - _s.x * (v.t.W / 2 + 0.75); z = v.pos.z - _s.z * (v.t.W / 2 + 0.75);
    }
    this.player.inCar = false;
    this.player.place(x, z, Math.atan2(_f.x, _f.z));
    this.player.setVisible(true);
    v.input.throttle = 0; v.input.brake = 0; v.input.steer = 0; v.input.handbrake = 1;
    this.audio.play('door', { pos: v.pos });
    this.rig.footYaw = this.rig.yaw;
    this.rig.inited = false;
    this.ui.setTouchMode(false);
  }

  fade(dur, mid) {
    this.fadeDir = 1; this.fadeDur = dur; this.fadeMid = mid;
  }

  // ---------- цикл ----------
  // автоякість: якщо кадри повільні — знижуємо роздільність рендера, якщо є запас — повертаємо
  autoQuality(dt) {
    if (!this.started || this.paused || !(dt > 0) || dt > 0.25) return;
    const R = this.renderer;
    this.ftAvg = this.ftAvg ? this.ftAvg * 0.95 + dt * 0.05 : dt;
    this.aqT = (this.aqT || 0) + dt;
    if (this.aqT < 1.5) return;
    let d = R.dyn || 1, nd = d;
    if (this.ftAvg > 1 / 48) nd = Math.max(0.55, d - 0.1);
    else if (this.ftAvg < 1 / 58 && this.aqT > 5) nd = Math.min(1, d + 0.05);
    else return;
    this.aqT = 0;
    if (nd !== d) { R.dyn = nd; this.resize(); }
  }

  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    // не більше 60 кадрів/с: 120-Гц екрани телефонів інакше малюють удвічі більше і гріються
    if (t - this.last < 1000 / 61) return;
    let dt = (t - this.last) / 1000;
    this.autoQuality(dt);
    this.last = t;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(dt, 0.05);
    if (this.started) this.update(dt);
    else { this.time += dt; this.idleSpin(dt); }
    this.renderer.fx.uFade.value = this.fadeK;
    this.renderer.render(this.scene, this.camera, this.time);
    this.input.endFrame();
  }

  idleSpin(dt) {
    // повільний проліт камери над містом на титульному екрані
    const a = this.time * 0.04;
    this.camera.position.set(Math.cos(a) * 160, 55, Math.sin(a) * 160);
    this.camera.lookAt(0, 8, 0);
    this.world.update(this.time);
    this.fx.snow.update(this.time, this.camera);
    this.updateSkyPos();
    this.updateLights(dt, this.camera.position);
    this.pointScale();
  }

  updateSkyPos() {
    this.skyMesh.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
    this.moon.position.copy(this.camera.position).addScaledVector(this.moonDir, 1000);
    this.moon.lookAt(this.camera.position);
  }

  pointScale() {
    const s = this.renderer.h / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.world.garlandMat && (this.world.garlandMat.uniforms.uScale.value = s);
    this.hero.setPointScale(s);
    this.fx.sparks.mat.uniforms.uScale.value = s;
    this.fx.confetti.mat.uniforms.uScale.value = s;
    this.fx.snow.mat.uniforms.uScale.value = s;
  }

  update(dt) {
    const inp0 = this.input;
    inp0.pollGamepad();
    // пауза
    if (inp0.hit('Escape', 'KeyP')) {
      if (this.story.cut && inp0.hit('Escape')) { this.story.skipping = true; this.audio.hush(); }
      else if (this.mapOpen) { this.mapOpen = false; this.ui.toggleBigMap(false); }
      else if (!this.paused) this.openPause();
    }
    this.carRadio.update(this.started && this.player.inCar && !this.paused && !(this.story && this.story.cut));
    if (this.paused) return;
    const inp = inp0.axes();
    inp.jump = inp0.hit('Space');
    inp.wantExit = inp0.down('KeyF');
    this.time += dt;
    const story = this.story, veh = this.veh, player = this.player;
    if (story.cut && (inp0.hit('Space', 'Enter', 'KeyE', 'NumpadEnter', 'Tap') || (inp0.touch && inp0.t.act))) story.adv = true;
    // глобальні клавіші
    if (inp0.hit('CtlToggle')) this.ui.toast(this.input.ctl === 'arrows' ? '⬅➡ Керування: стрілки' : '🕹 Керування: джойстик');
    if (inp0.hit('KeyM')) { this.audio.setMusic(!this.audio.musicOn); this.ui.toast(this.audio.musicOn ? '🎵 Музика увімкнена' : '🔇 Музика вимкнена'); }
    if (inp0.hit('KeyN', 'Tab')) { this.mapOpen = !this.mapOpen; this.toggleMap(); }
    if (inp0.hit('KeyV')) this.rig.mode = (this.rig.mode + 1) % 3;
    if (!this.input.locked && !this.input.touch && inp0.hit('KeyW', 'KeyA', 'KeyS', 'KeyD')) this.input.requestLock();
    const locked = story.cut || story.lockControls;
    // керування
    if (player.inCar) {
      const vi = veh.input;
      if (!locked && story.stage !== 'finale') {
        vi.throttle = inp.throttle; vi.brake = inp.brake; vi.steer = inp.steer; vi.handbrake = inp.hand;
        if (inp0.hit('KeyF')) this.exitCar();
        if (inp0.hit('KeyB')) {
          if (!this.carRadio.on) { this.carRadio.on = true; } else this.carRadio.next();
          if (this.carRadio.vol < 0.01) this.ui.toast('📻 Радіо вимкнене: Пауза → повзунок «Радіо»');
        }
        if (inp0.hit('KeyH')) { this.audio.play('horn', { dur: 0.5 }); this.honked = 1; }
        if (inp0.hit('KeyR')) this.resetCar();
      } else if (story.cut) { vi.throttle = 0; vi.brake = 0.6; vi.steer = 0; vi.handbrake = 1; }
    } else {
      if (!locked && inp0.hit('KeyF') && this.nearCarDoor()) this.enterCar();
      const obbs = [obbFromVehicle(veh, this.obbP)];
      for (const c of this.traffic.cars) if (Math.abs(c.x - player.pos.x) < 6 && Math.abs(c.z - player.pos.z) < 6) obbs.push(obbSet(makeOBB(), c.x, c.z, c.yaw, c.hw, c.hl));
      player.update(dt, inp, this.rig.footYaw, obbs, this.audio, locked);
    }
    // фізика авто
    veh.update(dt);
    if (!veh.frozen) this.vehicleCollisions(dt);
    // NPC
    const ppos = player.inCar ? veh.pos : player.pos;
    const pvel = player.inCar ? veh.vel : player.vel;
    obbFromVehicle(veh, this.obbP);
    this.traffic.update(dt, { px: ppos.x, pz: ppos.z, pvx: pvel.x, pvz: pvel.z, inCar: player.inCar, veh: veh, peds: this.peds.list, pspeed: player.inCar ? veh.speed : player.speed });
    this.peds.update(dt, { px: ppos.x, pz: ppos.z, inCar: player.inCar, veh, vehObb: this.obbP, vehSpeed: veh.speed, traffic: this.traffic, heroLit: this.hero.garlandProgress > 0.5, mission: story.stage === 'delivery' });
    story.update(dt, inp);
    this.missions.update(dt);
    // ефекти
    this.vehicleFx(dt);
    this.fx.puffs.update(dt);
    this.fx.skids.update();
    this.fx.sparks.update(dt);
    this.fx.confetti.update(dt);
    this.fx.throws.update(dt);
    this.hero.update(dt);
    this.heroShadow.position.set(veh.pos.x, this.world.groundHeight(veh.pos.x, veh.pos.z) + 0.03, veh.pos.z);
    this.heroShadow.rotation.z = veh.yaw;
    // камера
    if (story.cut && this.rig.cut) this.rig.updateCut(dt);
    else if (player.inCar) this.rig.updateCar(dt, veh, inp, inp0.down('KeyC') || (inp0.gp && inp0.gp.lb));
    else this.rig.updateFoot(dt, player, inp);
    // звук
    this.camera.getWorldDirection(_f);
    this.audio.setListener(this.camera.position, _f, this.camera.up);
    let slip = 0, snow = false;
    for (const w of veh.wheels) if (w.contact) { slip = Math.max(slip, (w.slide - 2.2) / 7); if (w.surf === SURF.SNOW || w.surf === SURF.ICE) snow = true; }
    const near = player.inCar ? 1 : clamp(1 - player.pos.distanceTo(veh.pos) / 45, 0, 1) * 0.8;
    this.audio.updateCar({ rpm: veh.rpm, load: veh.engineOn ? Math.max(veh.input.throttle * (veh.gear < 0 ? 0 : 1), veh.gear < 0 ? veh.input.brake : 0) : 0, on: veh.engineOn, speed: veh.speed, slip, snow, scrape: veh.scrape / 6, spinning: veh.spinning, near }, dt);
    this.audio.update(dt);
    for (const e of veh.events) if (e.type === 'shift') this.audio.play('shift');
    veh.events.length = 0;
    // світ
    this.world.update(this.time);
    this.weather(dt, ppos);
    this.damageUpdate(dt);
    this.fx.snow.update(this.time, this.camera, this.storm);
    this.updateSkyPos();
    this.updateLights(dt, ppos);
    this.pointScale();
    this.fadeUpdate(dt);
    // HUD
    const kmh = Math.abs(veh.fwdSpeed) * 3.6;
    this.ui.setSpeedo(player.inCar && !story.cut, kmh, veh.gear, veh.rpm, LIMIT);
    this.ui.setWanted(this.traffic.wanted);
    this.radio.update(dt);
    this.locT = (this.locT || 0) - dt;
    if (this.locT <= 0) { this.locT = 0.5; this.ui.setLocation(story.cut ? null : this.world.streetLabel(ppos.x, ppos.z)); }
    this.renderer.fx.uSpeed.value = player.inCar ? clamp((veh.speed - 18) / 22, 0, 1) : 0;
    this.renderer.fx.uHurt.value = Math.max(0, this.renderer.fx.uHurt.value - dt * 1.5);
    this.renderer.fx.uFlash.value = Math.max(0, this.renderer.fx.uFlash.value - dt * 3);
    this.drawMaps(ppos);
    this.ui.updateBubbles(dt, this.camera);
  }

  // Ближче до півночі: хуртовина густішає, туман ближчає, над містом частішають салюти
  weather(dt, ppos) {
    const st = this.story;
    let k = 0;
    if (st.stage === 'delivery') k = clamp(1 - st.timeLeft / 330, 0, 1);
    else if (st.stage === 'free') k = 0.35;
    this.storm = damp(this.storm || 0, st.stage === 'delivery' ? k * k : 0.1, 0.5, dt);
    const f = this.scene.fog;
    if (f) { f.near = 90 - this.storm * 45; f.far = 460 - this.storm * 210; }
    // салюти: під час доставки — дедалі частіше, у вільній їзді — зрідка
    const rate = st.stage === 'delivery' ? (k > 0.45 ? (k - 0.45) * 1.6 : 0) : st.stage === 'free' ? 0.12 : 0;
    this.audio.ambience(st.stage === 'delivery' ? Math.max(0, k - 0.3) * 1.2 : st.stage === 'free' ? 0.25 : 0);
    if (rate > 0 && !st.cut && Math.random() < rate * dt) {
      const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 120;
      const x = ppos.x + Math.cos(a) * r, z = ppos.z + Math.sin(a) * r, y = 35 + Math.random() * 30;
      const cols = [[[1, 0.3, 0.3], [1, 0.8, 0.3]], [[0.3, 0.6, 1], [1, 1, 1]], [[0.4, 1, 0.5], [1, 0.9, 0.3]], [[1, 0.4, 1], [0.6, 0.4, 1]]][(Math.random() * 4) | 0];
      this.fx.sparks.burst(x, y, z, 120, 14, cols.map((c) => c.map((v) => v * 3)), 0.5, 2.0, 4, 0);
      this.audio.play('firework', { pos: _v.set(x, y, z), ref: 40, roll: 0.6 });
      this.peds.fireworks(x, z);
    }
    if (st.stage === 'delivery' && !this.dogT) this.dogT = 20;
    if (this.dogT && (this.dogT -= dt) <= 0) { this.dogT = 25 + Math.random() * 30; if (!st.cut) this.audio.play('dog', { pos: _v.set(ppos.x + (Math.random() - 0.5) * 60, 1, ppos.z + (Math.random() - 0.5) * 60) }); }
  }

  // Пошкодження кузова від ударів; ремонт — біля гаража №13
  addDamage(imp) {
    if (this.story.cut || this.story.stage === 'intro') return;
    const was = this.hero.damage;
    this.hero.damage = Math.min(1, was + (imp - 2.5) / 45);
    if (was < 0.6 && this.hero.damage >= 0.6) this.ui.toast('🔧 Авто сильно побите — відремонтуй у гаражі №13');
  }
  damageUpdate(dt) {
    const h = this.hero, v = this.veh, G = this.world.places.garage;
    if (h.damage > 0.65 && v.engineOn && !v.frozen) {
      this.smokeT = (this.smokeT || 0) - dt;
      if (this.smokeT <= 0) {
        this.smokeT = 0.12 / h.damage;
        v.getBasis(_s, _u, _f);
        this.fx.puffs.emit(v.pos.x + _f.x * 1.9, v.pos.y + 0.7, v.pos.z + _f.z * 1.9, _f.x * 0.3, 1.2, _f.z * 0.3, 0.45, 1.4, 1.6, 0.35, 0.55);
      }
    }
    const st = this.story.stage;
    if (h.damage > 0.03 && this.player.inCar && (st === 'toGrandpa' || st === 'free' || st === 'delivery') && Math.hypot(v.pos.x - G.x, v.pos.z - (G.z0 - 3)) < 7 && v.speed < 1.5) {
      this.repairT = (this.repairT || 0) + dt;
      this.ui.setPrompt('🔧 Ремонт…', Math.min(1, this.repairT / 2));
      if (Math.random() < dt * 6) this.audio.play(Math.random() < 0.5 ? 'clamp' : 'spark');
      if (this.repairT >= 2) { h.damage = 0; this.repairT = 0; this.ui.toast('🔧 Авто як нове!', 'good'); this.audio.play('ding'); }
    } else this.repairT = 0;
  }

  saveSettings() { try { localStorage.setItem('sd_set', JSON.stringify(this.settings)); } catch (e) { } }

  openPause() {
    this.paused = true;
    this.input.exitLock();
    this.ui.pause({
      music: this.audio.musicOn, quality: this.q.name, canRetry: this.story.stage === 'delivery',
      vol: this.settings,
      setVol: (k, v) => {
        this.settings[k] = v;
        if (k === 'radio') this.carRadio.setLevel(v); else this.audio.setLevels(this.settings);
        if (k === 'voice') this.audio.say('Привіт!', { male: true });
        if (k === 'sfx') this.audio.play('ding');
        this.saveSettings();
      },
      vibro: () => this.settings.vibro, toggleVibro: () => { this.settings.vibro = !this.settings.vibro; this.saveSettings(); if (this.settings.vibro && navigator.vibrate) navigator.vibrate(80); return this.settings.vibro; },
      canSave: this.story.stage !== 'intro' && !this.story.cut,
      save: () => { this.story.save(); this.ui.toast('💾 Гру збережено', 'good'); },
      records: () => this.missions,
      touch: this.input.touch, ctlName: () => (this.input.ctl === 'arrows' ? 'стрілки' : 'джойстик'), toggleCtl: () => this.input.setCtl(this.input.ctl === 'arrows' ? 'stick' : 'arrows'),
      toggleMusic: () => { this.audio.setMusic(!this.audio.musicOn); return this.audio.musicOn; },
      toggleQuality: () => this.cycleQuality(),
    }).then((a) => {
      this.paused = false;
      this.last = performance.now();
      if (a === 'retry') this.story.restartDelivery();
      if (a === 'title') { location.reload(); return; }
      this.input.requestLock();
    });
  }

  toggleMap() {
    this.ui.toggleBigMap(this.mapOpen, { markers: this.mapMarkers(), px: (this.player.inCar ? this.veh.pos : this.player.pos).x, pz: (this.player.inCar ? this.veh.pos : this.player.pos).z, heading: this.player.inCar ? this.veh.yaw : this.player.yaw, places: this.world.places, streets: this.world.streetNames() });
  }

  mapMarkers() {
    const s = this.story, m = [];
    if (s.garageMarker && s.garageMarker.visible) m.push({ x: s.G.x, z: s.G.z0 - 2, type: 'target' });
    if (s.gpMarker && (s.gpMarker.visible || s.stage === 'intro')) m.push({ x: s.gpRing.x, z: s.gpRing.z, type: 'grandpa' });
    for (const t of s.targets) m.push({ x: t.x, z: t.z, type: t.done ? 'done' : 'gift' });
    if (this.missions) this.missions.markers(m);
    return m;
  }

  drawMaps(ppos) {
    this.mapT = (this.mapT || 0) - 1;
    if (this.mapT > 0) return;
    this.mapT = 2;
    const police = this.traffic.cars.filter((c) => c.siren === 'police');
    const heading = this.player.inCar ? this.veh.yaw : this.player.yaw;
    this.camera.getWorldDirection(_w);
    this.ui.drawMinimap(ppos.x, ppos.z, heading, Math.atan2(_w.x, _w.z), this.mapMarkers(), police, this.player.inCar ? null : this.veh.pos, this.traffic.police.radar());
  }

  fadeUpdate(dt) {
    if (!this.fadeDir) return;
    this.fadeK = clamp(this.fadeK + this.fadeDir * dt / this.fadeDur, 0, 1);
    if (this.fadeDir > 0 && this.fadeK >= 1) { this.fadeDir = -1; const f = this.fadeMid; this.fadeMid = null; f && f(); }
    else if (this.fadeDir < 0 && this.fadeK <= 0) this.fadeDir = 0;
  }

  resetCar() {
    const v = this.veh;
    const yaw = v.yaw;
    v.reset(v.pos.x, v.pos.z, yaw);
    this.ui.toast('Авто поставлено на колеса');
  }

  // ---------- зіткнення гравця-авто ----------
  vehicleCollisions(dt) {
    const veh = this.veh, W = this.world, o = this.obbP;
    obbFromVehicle(veh, o);
    const list = W.query(o.x - 4, o.x + 4, o.z - 4, o.z + 4);
    const bottom = veh.pos.y - veh.rideH;
    for (const c of list) {
      if (c.maxY < bottom + 0.3) continue;
      const r = c.kind === 'box' ? obbVsBox(o, c) : obbVsCircle(o, c.x, c.z, c.r);
      if (!r) continue;
      const imp = resolveVehicleStatic(veh, r, 0.15, 0.3);
      obbFromVehicle(veh, o);
      if (imp > 1.5) this.crashFx(r.cx, bottom + 0.6, r.cz, imp, r.nx, r.nz);
    }
    for (const c of this.traffic.cars) {
      if (Math.abs(c.x - o.x) > 7 || Math.abs(c.z - o.z) > 7) continue;
      obbSet(this.obbN, c.x, c.z, c.yaw, c.hw, c.hl);
      const r = obbVsObb(o, this.obbN);
      if (!r) continue;
      // хто винен: гравець, якщо він їхав помітно швидше за NPC
      const atFault = Math.abs(veh.speed || 0) > (c.speed || 0) + 1.5;
      this.traffic.makeLoose(c);
      const imp = resolveVehicleNpc(veh, c, r);
      obbFromVehicle(veh, o);
      if (imp > 0.4) this.traffic.bumped(c, imp, atFault);
      if (imp > 1.5) this.crashFx(r.cx, bottom + 0.6, r.cz, imp, r.nx, r.nz);
    }
  }

  crashFx(x, y, z, imp, nx, nz) {
    const k = clamp(imp / 14, 0, 1);
    this.audio.play('crash', { pos: _v.set(x, y, z), k });
    this.rig.shake(0.3 + k * 1.2);
    if (imp > 9) this.audio.play('glass', { pos: _v.set(x, y, z), k });
    if (imp > 3 && this.settings.vibro && navigator.vibrate) { try { navigator.vibrate(Math.min(260, 25 + imp * 14)); } catch (e) { } }
    if (imp > 5 && this.peds) this.peds.crashNear(x, z, imp);
    if (imp > 2.5 && this.addDamage) this.addDamage(imp, x, z);
    if (imp > 4) this.fx.sparks.burst(x, y, z, Math.round(10 + k * 40), 4 + k * 6, [[3, 2.2, 0.8], [3, 1.4, 0.4]], 0.08, 0.6, 9.8, 1.5);
    if (imp > 3) this.fx.puffs.emit(x, y, z, nx * 1.5, 0.6, nz * 1.5, 0.5, 1.2, 1.4, 0.7, 0.5);
    if (imp > 7) {
      const words = ['БАХ!', 'ТРАХ!', 'БУМ!', 'ХРЯСЬ!'];
      this.ui.pop(words[(Math.random() * words.length) | 0], _v.set(x, y + 1, z), this.camera, '#ff7b1a', 0.9 + k * 0.6);
      this.renderer.fx.uFlash.value = 0.15 * k;
      this.renderer.fx.uFlashColor.value.setRGB(1, 0.95, 0.85);
    }
  }

  // ---------- дим, сніг, сліди, іскри ----------
  vehicleFx(dt) {
    const veh = this.veh, fx = this.fx;
    if (veh.frozen) return;
    veh.getBasis(_s, _u, _f);
    this.puffAcc = (this.puffAcc || 0) + dt;
    const emit = this.puffAcc > 0.03;
    if (emit) this.puffAcc = 0;
    veh.wheels.forEach((w, i) => {
      const cp = w.cp;
      const snowy = w.surf === SURF.SNOW || w.surf === SURF.PACKED;
      if (w.contact && w.slide > 2.2) {
        if (w.surf !== SURF.SNOW) fx.skids.add(i, cp.x, cp.y, cp.z, _f.x, _f.z, 0.22);
        else fx.skids.add(i, cp.x, cp.y + 0.01, cp.z, _f.x, _f.z, 0.24);
        if (emit) {
          const k = clamp((w.slide - 2.2) / 8, 0, 1);
          if (snowy || w.surf === SURF.ICE) {
            fx.puffs.emit(cp.x, cp.y + 0.2, cp.z, -veh.vel.x * 0.15 + (Math.random() - 0.5), 0.8 + Math.random(), -veh.vel.z * 0.15 + (Math.random() - 0.5), 0.35 + k * 0.4, 1.4, 0.9, 1.25, 0.7);
          } else if (k > 0.15 || veh.spinning) {
            fx.puffs.emit(cp.x, cp.y + 0.25, cp.z, -veh.vel.x * 0.1 + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.6, -veh.vel.z * 0.1 + (Math.random() - 0.5) * 0.8, 0.45 + k * 0.5, 1.6 + k, 1.5 + k * 1.5, 0.82, 0.35 + k * 0.4);
          }
        }
      } else fx.skids.cut(i);
      // сніговий шлейф від швидкого руху по снігу
      if (w.contact && snowy && veh.speed > 9 && emit && Math.random() < 0.35) fx.puffs.emit(cp.x, cp.y + 0.15, cp.z, -veh.vel.x * 0.1, 0.6, -veh.vel.z * 0.1, 0.3, 1.0, 0.7, 1.3, 0.5);
    });
    // іскри від днища
    if (veh.scrape > 2 && Math.random() < 0.7) {
      const p = _v.copy(veh.pos).addScaledVector(_u, -veh.rideH + 0.1);
      fx.sparks.burst(p.x + (Math.random() - 0.5) * 2, p.y, p.z + (Math.random() - 0.5) * 3, 6, 3, [[3, 2, 0.6]], 0.07, 0.4, 9.8, 1);
    }
    // приземлення
    if (this.wasAir > 0.35 && veh.airTime === 0) {
      this.audio.play('thump', { k: clamp(this.wasAir, 0.3, 1) });
      this.rig.shake(0.4 + this.wasAir * 0.4);
      if (this.wasAir > 0.6) this.ui.pop('БУМ!', _v.copy(veh.pos), this.camera, '#ffffff', 0.9);
    }
    this.wasAir = veh.airTime;
    // вихлоп
    if (veh.engineOn) {
      this.exT = (this.exT || 0) - dt;
      if (this.exT <= 0) {
        this.exT = veh.input.throttle > 0.5 ? 0.05 : 0.18;
        const t = veh.t;
        const p = _v.copy(veh.pos).addScaledVector(_f, -t.L / 2 - 0.05).addScaledVector(_u, -veh.rideH + t.clr + 0.15).addScaledVector(_s, 0.45);
        fx.puffs.emit(p.x, p.y, p.z, -_f.x * 0.8, 0.3, -_f.z * 0.8, 0.12, 0.6, 0.9, 0.9, veh.input.throttle > 0.5 ? 0.35 : 0.2);
      }
    }
  }
}

const game = new Game();
game.boot().catch((e) => {
  console.error(e);
  const el = document.createElement('div');
  el.className = 'fatal';
  el.innerHTML = '<h2>Ой! Щось пішло не так</h2><p>' + String(e && e.message || e) + '</p><p>Спробуй оновити сторінку або увімкнути апаратне прискорення у браузері.</p>';
  document.body.appendChild(el);
});

// Налагодження: прокрутити гру вперед без рендеру
Game.prototype.ff = function (sec, step = 1 / 30) {
  const n = Math.round(sec / step);
  for (let i = 0; i < n; i++) { this.update(step); this.input.endFrame(); }
};
