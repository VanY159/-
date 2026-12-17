import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Lensflare, LensflareElement } from 'three/examples/jsm/objects/Lensflare.js';
import MODELS_GLB from './assets/models.glb';
import { genCity } from './city.js';
// публічна збірка (посилання на claude.ai): без реальних контактів, кооператив через кімнату сторінки
const PUB = __PUBLIC__;   // задається в build.mjs
// ---------------------------------------------------------------- тексти бренду (публічна збірка — без реальних контактів)
const B = __PUBLIC__ ? {
  name: 'ВИЇЗНА ОПТИКА', sub: 'ОКУЛЯРИ ПРЯМО НА ВАШІЙ ВУЛИЦІ', ph1: 'ЗІР — ЦЕ ВАЖЛИВО', ph2: 'ПЕРЕВІРКА 0 ₴', web: 'гра · 3D',
  items: ['ЇДЕМО ДО ВАС', 'ПЕРЕВІРЯЄМО ЗІР', 'ПІДБИРАЄМО ОКУЛЯРИ', 'РОБИМО ЗА 1 ДЕНЬ', 'ВІДДАЄМО В РУКИ'],
  plate: 'ГРА 2026', sticker: 'ВИЇЗНА ОПТИКА', wash: 'ЧИСТО · 50 ₴',
} : {
  name: 'МОБІЛЬНА ОПТИКА', sub: 'ПЕРША ВИЇЗНА ОПТИКА В УКРАЇНІ', ph1: '096 038 22 55', ph2: '063 038 22 55', web: 'opticmobile.com.ua',
  items: ['ПРИЇДЕМО ДО ВАС', 'ПЕРЕВІРИМО ЗІР', 'ПІДБЕРЕМО ОКУЛЯРИ', 'ВИГОТОВИМО ЗА 1 ДЕНЬ', 'ДОСТАВИМО В РУКИ'],
  plate: 'BC 6850 PM', sticker: 'OPTICMOBILE.COM.UA', wash: 'SPRUT · 50 ₴',
};

// ============================================================
//  МОБІЛЬНА ОПТИКА — 3D гра
// ============================================================

const WORLD = 600;   // квадрат землі міста (місто кругле, радіус ~275 м)
const DAY_LEN = 760;      // секунд реального часу на робочий день 09:00–18:00
const MAKE_TIME = 25;     // «виготовимо за 1 день» (ігрові секунди)
const dayLen = d => Math.max(560, DAY_LEN - (d - 1) * 20);   // кожен день трохи коротший
const dayGoal = d => Math.min(14, 5 + d);                     // і план більший
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
let seed = 20261216;
const srand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sr = (a, b) => a + srand() * (b - a);
const FONT = "'Montserrat','Segoe UI',Arial,'DejaVu Sans',sans-serif";
const $ = id => document.getElementById(id);
// натискання, що працює і з кількома пальцями одночасно (click на iPhone при мультитачі губиться)
function tap(el, fn) {
  el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); fn(e); }, { passive: false });
  el.addEventListener('click', e => { e.stopPropagation(); fn(e); });
}
const LS = {   // збереження в цьому браузері (гаманець, покращення, колір, день)
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
};

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const SKY = new THREE.Color('#d3dce4');
scene.background = SKY;
scene.fog = new THREE.Fog(SKY, 70, 240);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 260);
scene.add(new THREE.HemisphereLight('#f2f6ff', '#7d8577', 0.75));
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight('#fff4e2', 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 220 });
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);

function fitView() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.fov = innerHeight > innerWidth ? 74 : 60; camera.updateProjectionMatrix();
}
addEventListener('resize', fitView); fitView();

// ---------------------------------------------------------------- canvas helpers
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, rep) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function spaced(g, on) { if ('letterSpacing' in g) g.letterSpacing = on; }

function glasses(g, x, y, s, rot, color, lw, round) {
  g.save(); g.translate(x, y); g.rotate(rot); g.strokeStyle = color; g.lineWidth = lw; g.lineJoin = 'round';
  g.beginPath();
  if (round) {
    g.arc(-s * 0.55, 0, s * 0.42, 0, Math.PI * 2);
    g.moveTo(s * 0.97, 0); g.arc(s * 0.55, 0, s * 0.42, 0, Math.PI * 2);
  } else {
    g.roundRect(-s, -s * 0.36, s * 0.85, s * 0.72, s * 0.2);
    g.roundRect(s * 0.15, -s * 0.36, s * 0.85, s * 0.72, s * 0.2);
  }
  g.moveTo(-s * 0.15, -s * 0.08); g.quadraticCurveTo(0, -s * 0.24, s * 0.15, -s * 0.08);
  g.moveTo(-s, -s * 0.2); g.lineTo(-s * 1.25, -s * 0.32);
  g.moveTo(s, -s * 0.2); g.lineTo(s * 1.25, -s * 0.32);
  g.stroke(); g.restore();
}
function pattern(g, x0, y0, w, h, n, size) {
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  for (let k = 0; k < n; k++) glasses(g, x0 + sr(-20, w + 20), y0 + sr(-10, h + 10), sr(size * 0.6, size), sr(-0.9, 0.9), srand() < 0.5 ? '#5fb6e8' : '#9fd3f2', size * 0.13, srand() < 0.35);
  g.restore();
}
function logo(g, cx, cy, r) {
  g.fillStyle = '#5cb3e6'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(cx, cy - r * 0.1, r * 0.58, r * 0.1, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(cx, cy - r * 0.14, r * 0.34, r * 0.42, 0, Math.PI, Math.PI * 2); g.fill();
  g.strokeStyle = '#3b4049'; g.lineWidth = r * 0.1;
  g.beginPath(); g.arc(cx - r * 0.27, cy + r * 0.24, r * 0.2, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(cx + r * 0.27, cy + r * 0.24, r * 0.2, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(cx - r * 0.07, cy + r * 0.2); g.lineTo(cx + r * 0.07, cy + r * 0.2);
  g.moveTo(cx - r * 0.47, cy + r * 0.2); g.lineTo(cx - r * 0.62, cy + r * 0.1);
  g.moveTo(cx + r * 0.47, cy + r * 0.2); g.lineTo(cx + r * 0.62, cy + r * 0.1); g.stroke();
}
function eyeLetters(g, x, y, w, sizes, blurRows) {
  const L = 'ШБМНКИ';
  g.fillStyle = '#222'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let yy = y;
  sizes.forEach((s, r) => {
    g.font = `700 ${s}px ${FONT}`;
    const n = Math.min(6, r + 2);
    g.filter = blurRows && r > 0 ? `blur(${Math.min(4, r * 0.9)}px)` : 'none';
    for (let k = 0; k < n; k++) g.fillText(L[(r * 3 + k * 2) % 6], x + w * (k + 0.5) / n, yy);
    yy += s * 1.35;
  });
  g.filter = 'none';
}

let MODELS;
function boot() {
// ---------------------------------------------------------------- van textures
const SIDE_W = 3.6, SIDE_H = 2.23;   // наклейка на борт: f від -2.65 до 0.95, u від 0.55 до 2.78
function sideTex(frontLeft, col = '#5cb3e6', stk = '') {
  const W = 1024, H = Math.round(W * SIDE_H / SIDE_W); const [c, g] = cv(W, H);
  const X = f => (frontLeft ? (0.95 - f) : (f + 2.65)) / SIDE_W * W, Y = u => (2.78 - u) / SIDE_H * H, R = m => m / SIDE_W * W;
  const x0 = frontLeft ? 0 : W, sgn = frontLeft ? 1 : -1, L = (a) => frontLeft ? a : W - a;  // L: позиція від передньої кромки
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#eef7fc'; g.fillRect(0, H * 0.68, W, H * 0.32);
  pattern(g, 0, H * 0.68, W, H * 0.32, 110, 46);
  g.fillStyle = col; g.fillRect(W * 0.03, H * 0.035, W * 0.94, H * 0.175);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${H * 0.1}px ${FONT}`; g.fillText(B.name, W * 0.5, H * 0.1);
  g.font = `700 ${H * 0.032}px ${FONT}`; spaced(g, '7px'); g.fillText(B.sub, W * 0.5, H * 0.18); spaced(g, '0px');
  g.fillStyle = '#e9ecef'; g.fillRect(W * 0.03, H * 0.22, W * 0.94, H * 0.34);
  const ex = frontLeft ? W * 0.62 : W * 0.05;   // таблиця ближче до задньої частини
  g.fillStyle = '#fff'; g.fillRect(ex, H * 0.235, W * 0.33, H * 0.31);
  eyeLetters(g, ex + W * 0.01, H * 0.27, W * 0.31, [40, 30, 22, 16], true);
  glasses(g, ex + W * 0.165, H * 0.36, 74, 0, '#222', 9, false);
  const items = B.items;
  const lx = frontLeft ? W * 0.06 : W * 0.42;
  g.textAlign = 'left'; g.font = `800 ${H * 0.036}px ${FONT}`;
  g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, H * 0.25); g.lineTo(lx, H * 0.54); g.stroke();
  items.forEach((t, k) => { const y = H * (0.265 + k * 0.062); g.fillStyle = col; g.beginPath(); g.arc(lx, y, 9, 0, 7); g.fill(); g.fillStyle = '#4a5560'; g.fillText(t, lx + W * 0.02, y + 1); });
  const cx = frontLeft ? W * 0.5 : W * 0.88;
  g.fillStyle = '#f5d33a'; g.beginPath(); g.arc(cx, H * 0.33, H * 0.085, 0, 7); g.fill();
  g.fillStyle = '#1f2b36'; g.textAlign = 'center'; g.font = `900 ${H * 0.03}px ${FONT}`;
  g.fillText('ПЕРЕВІР', cx, H * 0.31); g.fillText('ЗІР ТУТ', cx, H * 0.345);
  g.fillStyle = '#e0453a'; g.beginPath(); g.roundRect(cx - W * 0.075, H * 0.415, W * 0.15, H * 0.055, 14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${H * 0.028}px ${FONT}`; g.fillText('БЕЗКОШТОВНО', cx, H * 0.443);
  g.fillStyle = '#f5d33a'; g.fillRect(0, H * 0.57, W, H * 0.12);
  g.fillStyle = '#1f2b36'; g.font = `900 ${H * 0.045}px ${FONT}`;
  const px = frontLeft ? W * 0.27 : W * 0.73, wx = frontLeft ? W * 0.72 : W * 0.28;
  g.fillText(B.ph1, px, H * 0.605); g.fillText(B.ph2, px, H * 0.66);
  g.font = `800 ${H * 0.042}px ${FONT}`; g.fillText(B.web, wx, H * 0.632);
  // наліпка гравця внизу борту
  if (stk) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const big = stk === '⭐' ? 0.19 : 0.27; g.font = `${Math.round(H * big)}px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif`;
    for (const f of stk === '⭐' ? [-0.5, -1.1, -1.7] : [-1.1]) g.fillText(stk, X(f), H * 0.845);
  }
  // шви зсувних дверей / задніх дверей
  g.strokeStyle = 'rgba(30,35,40,.45)'; g.lineWidth = 3;
  for (const f of [-0.45, 0.92]) { g.beginPath(); g.moveTo(X(f), 0); g.lineTo(X(f), H); g.stroke(); }
  g.beginPath(); g.moveTo(X(-0.45), Y(2.45)); g.lineTo(X(-2.6), Y(2.45)); g.stroke();
  // виріз під колісну арку
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(X(-1.85), Y(0.42), R(0.52), 0, 7); g.fill();
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}
function rearTex(col = '#5cb3e6') {
  const W = 700, H = 820; const [c, g] = cv(W, H);
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = col; g.fillRect(0, H * 0.03, W, H * 0.15);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${H * 0.068}px ${FONT}`; g.fillText(B.name, W / 2, H * 0.085);
  g.font = `700 ${H * 0.024}px ${FONT}`; spaced(g, '4px'); g.fillText(B.sub, W / 2, H * 0.155); spaced(g, '0px');
  eyeLetters(g, W * 0.08, H * 0.27, W * 0.84, [70, 62, 54], true);
  glasses(g, W * 0.5, H * 0.33, 260, 0, '#1e1e1e', 26, false);
  g.fillStyle = col; g.fillRect(W * 0.52, H * 0.68, W * 0.48, H * 0.3);
  g.fillStyle = '#fff'; g.font = `800 ${H * 0.038}px ${FONT}`;
  g.fillText(B.ph1, W * 0.76, H * 0.75); g.fillText(B.ph2, W * 0.76, H * 0.81);
  g.font = `700 ${H * 0.03}px ${FONT}`; g.fillText(B.web, W * 0.76, H * 0.88);
  g.fillStyle = '#f5d33a'; g.beginPath(); g.arc(W * 0.8, H * 0.5, H * 0.085, 0, 7); g.fill();
  g.fillStyle = '#1f2b36'; g.font = `900 ${H * 0.026}px ${FONT}`; g.fillText('ПЕРЕВІР', W * 0.8, H * 0.485); g.fillText('ЗІР ТУТ', W * 0.8, H * 0.517);
  g.fillStyle = '#e0453a'; g.beginPath(); g.roundRect(W * 0.66, H * 0.575, W * 0.28, H * 0.045, 14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${H * 0.024}px ${FONT}`; g.fillText('БЕЗКОШТОВНО', W * 0.8, H * 0.598);
  g.fillStyle = '#333'; g.fillRect(W * 0.495, 0, W * 0.01, H);
  return tex(c);
}
function hoodTex() {
  const [c, g] = cv(1024, 300);
  g.fillStyle = '#fbfcfc'; g.fillRect(0, 0, 1024, 300);
  pattern(g, 0, 0, 1024, 300, 90, 56);
  const grd = g.createRadialGradient(512, 150, 60, 512, 150, 140); grd.addColorStop(0, 'rgba(92,179,230,.9)'); grd.addColorStop(1, 'rgba(92,179,230,0)');
  g.fillStyle = grd; g.beginPath(); g.arc(512, 150, 140, 0, 7); g.fill();
  logo(g, 512, 150, 105);
  return tex(c);
}
function qrTex() {
  const [c, g] = cv(128, 160);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 160); g.fillStyle = '#111';
  const q = 11, s = 104 / q;
  for (let i = 0; i < q; i++) for (let j = 0; j < q; j++) {
    const fin = (a, b) => i >= a && i < a + 3 && j >= b && j < b + 3;
    if (fin(0, 0) || fin(q - 3, 0) || fin(0, q - 3) || srand() < .45) g.fillRect(12 + i * s, 12 + j * s, s, s);
  }
  g.font = `700 14px ${FONT}`; g.textAlign = 'center'; g.fillText('СКАНУЙ', 64, 145);
  return tex(c);
}
function plateTex() {
  const [c, g] = cv(256, 56);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 56); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 52);
  g.fillStyle = '#1d5bbf'; g.fillRect(4, 4, 26, 48); g.fillStyle = '#f5d33a'; g.fillRect(9, 10, 16, 8);
  g.fillStyle = '#fff'; g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.fillText('UA', 17, 44);
  g.fillStyle = '#111'; g.font = `700 38px ${FONT}`; g.textBaseline = 'middle'; g.fillText(B.plate, 142, 30);
  return tex(c);
}
function stickerTex() {
  const [c, g] = cv(512, 64);
  g.fillStyle = '#e8dcc2'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#4aa6dc'; g.font = `900 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(B.sticker, 256, 34);
  return tex(c);
}
function dirtTex(frontLeft) {
  // бруд: f від -2.72 до 2.85 (5.57 м), u від 0.55 до 1.55
  const W = 1024, H = Math.round(W / 5.57); const [c, g] = cv(W, H);
  const X = f => (frontLeft ? (2.85 - f) : (f + 2.72)) / 5.57 * W, Y = u => (1.55 - u) * H, R = m => m / 5.57 * W;
  const grd = g.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, 'rgba(110,80,50,0)'); grd.addColorStop(0.45, 'rgba(110,80,50,0.5)'); grd.addColorStop(1, 'rgba(85,60,38,0.95)');
  g.fillStyle = grd; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 420; k++) {
    g.fillStyle = `rgba(${sr(70, 110)},${sr(50, 75)},${sr(30, 45)},${sr(0.3, 0.8)})`;
    g.beginPath(); g.ellipse(sr(0, W), sr(H * 0.15, H), sr(1, 6), sr(1, 9), 0, 0, 7); g.fill();
  }
  g.globalCompositeOperation = 'destination-out';
  for (const f of [1.95, -1.85]) { g.beginPath(); g.arc(X(f), Y(0.42), R(0.52), 0, 7); g.fill(); }
  return tex(c);
}

// ---------------------------------------------------------------- 3D-моделі з Blender
function prepModels(root) {
  const paint = {}, glass = new THREE.MeshPhysicalMaterial({ name: 'Glass', color: '#1a222a', roughness: 0.04, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.8 });
  root.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material, n = m.name;
    if (n === 'Paint') { o.material = paint[m.uuid] || (paint[m.uuid] = new THREE.MeshPhysicalMaterial({ name: 'Paint', color: m.color, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 })); }
    else if (n === 'Glass') o.material = glass;
    else if (n === 'HeadLight') { m.emissiveIntensity = 0.7; m.roughness = 0.05; }
    else if (n === 'TailLight') m.emissiveIntensity = 0.6;
    else if (n === 'Chrome' || n === 'Rim') m.envMapIntensity = 1.4;
  });
}
prepModels(MODELS);
function buildVan() {
  const grp = MODELS.getObjectByName('Van').clone(true);
  grp.position.set(0, 0, 0);
  const wheels = [], steerPivots = [];
  for (const n of ['Van_WheelFL', 'Van_WheelFR', 'Van_WheelRL', 'Van_WheelRR']) {
    const w = grp.getObjectByName(n); w.rotation.order = 'YXZ'; wheels.push(w); if (n[9] === 'F') steerPivots.push(w);
  }
  const decal = (map, w, h, x, y, z, ry, rx = 0, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat || new THREE.MeshPhysicalMaterial({ map, transparent: true, roughness: .35, clearcoat: .8, clearcoatRoughness: .12, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.order = 'YXZ'; m.rotation.set(rx, ry, 0); m.position.set(x, y, z); m.receiveShadow = true; grp.add(m); return m;
  };
  const L0 = livery(0, 0), livMats = [
    decal(L0[0], SIDE_W, SIDE_H, 1.034, 1.665, -0.85, Math.PI / 2).material,
    decal(L0[1], SIDE_W, SIDE_H, -1.034, 1.665, -0.85, -Math.PI / 2).material,
    decal(L0[2], 1.86, 2.2, 0, 1.65, -2.818, Math.PI).material];
  decal(hoodTex(), 1.72, 0.5, 0, 1.368, 2.52, 0, -Math.PI / 2 + 0.37);
  decal(stickerTex(), 1.55, 0.16, 0, 2.5, 1.726, 0, -0.4636);
  const q = qrTex(); decal(q, .22, .275, 1.034, 1.3, 1.5, Math.PI / 2); decal(q, .22, .275, -1.034, 1.3, 1.5, -Math.PI / 2);
  const pt = plateTex(); decal(pt, .52, .115, 0, .5, 3.043, 0); decal(pt, .52, .115, .45, .86, -2.834, Math.PI);
  const dirtMats = [];
  for (const s of [1, -1]) {
    const m = new THREE.MeshStandardMaterial({ map: dirtTex(s > 0), transparent: true, opacity: 0, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 });
    dirtMats.push(m); decal(null, 5.57, 1.0, s * 1.038, 1.05, 0.065, s * Math.PI / 2, 0, m);
  }
  const mR = new THREE.MeshStandardMaterial({ map: dirtTex(true), transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  mR.map.repeat.x = 0.36; dirtMats.push(mR); decal(null, 1.9, 1.0, 0, 1.05, -2.822, Math.PI, 0, mR);
  // фари: матеріал світла — свій у кожного буса, щоб вмикати ввечері
  const hl = [];
  grp.traverse(o => { if (o.isMesh && (o.material.name === 'HeadLight' || o.material.name === 'TailLight')) { const m = o.material.clone(); m.userData.base = m.emissiveIntensity; o.material = m; hl.push(m); } });
  // бічні зсувні двері (праворуч): темний проріз + панель, що від'їжджає назад
  let bodyMat = null; grp.traverse(o => { if (o.isMesh && o.name === 'Van_Body') bodyMat = o.material; });
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 2.1), new THREE.MeshBasicMaterial({ color: '#0d0f12', polygonOffset: true, polygonOffsetFactor: -6 }));
  hole.position.set(-1.04, 1.58, -0.6); hole.rotation.y = -Math.PI / 2; hole.visible = false; grp.add(hole);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), new THREE.MeshStandardMaterial({ color: '#2a3f5c', roughness: .8 }));
  seat.position.set(-0.4, 0.95, -0.6); seat.visible = false; grp.add(seat);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.12, 1.32), bodyMat || new THREE.MeshStandardMaterial({ color: '#f2f2f2' }));
  panel.position.set(-1.05, 1.58, -0.6); panel.visible = false; panel.castShadow = true; grp.add(panel);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.62), new THREE.MeshStandardMaterial({ color: '#2b3a46', roughness: .15, metalness: .4 }));
  win.position.set(-0.03, 0.55, 0); win.rotation.y = -Math.PI / 2; panel.add(win);
  const door = { hole, seat, panel, a: 0, want: false };
  return { grp, wheels, steerPivots, dirtMats, livMats, hl, livery: '0|0', door };
}
// колір смуги на бусі (вибирає гравець)
const VCOL = [['#5cb3e6', 'блакитний'], ['#e0453a', 'червоний'], ['#39a86a', 'зелений'], ['#8a5cd6', 'фіолетовий'], ['#ff8c2e', 'помаранчевий'], ['#ff5fa2', 'рожевий'], ['#1fb5a8', 'бірюзовий'], ['#2b4c9a', 'синій']];
// наліпки на борт буса: відкриваються за кількість нагород
const STK = [['', 'без наліпки', 0], ['❄️', 'сніжинка', 0], ['❤️', 'сердечко', 0], ['⭐', 'зірки', 2], ['🔥', 'полум’я', 4], ['⚡', 'блискавка', 6], ['🌈', 'веселка', 9], ['👑', 'корона', 12]];
const LIV = {};
function livery(ci, sk) { const key = ci + '|' + sk, e = (STK[sk] || STK[0])[0]; return LIV[key] || (LIV[key] = [sideTex(true, VCOL[ci][0], e), sideTex(false, VCOL[ci][0], e), rearTex(VCOL[ci][0])]); }
function paintVan(V, ci, sk = 0) {
  ci = Math.max(0, Math.min(VCOL.length - 1, ci | 0)); sk = Math.max(0, Math.min(STK.length - 1, sk | 0));
  const key = ci + '|' + sk; if (V.livery === key) return; V.livery = key;
  const L = livery(ci, sk); V.livMats.forEach((m, k) => { m.map = L[k]; m.needsUpdate = true; });
}

// ---------------------------------------------------------------- world: план міста
// Органічне місто (src/city.js): площа-кільце з ялинкою, хвилястий бульвар, вигнуті проспекти й вулиці,
// замерзла річка з мостами, села на околицях. Генерація детермінована — у всіх гравців однакова.
const CITY = genCity(srand);
const colliders = [];   // {x0,x1,z0,z1} — прямокутники; {o:1,cx,cz,hw,hd,ry} — повернуті; {cx,cz,r} — кола
const puddles = [];     // {x,z,r}
const iceZones = [];    // {x,z,r} — лід (ковзанка, озеро, річка): бус ковзає
const PLACE = {}; for (const p of CITY.places) PLACE[p.k] = p;
const isVillage = i => !!(CITY.zones[i] && CITY.zones[i].vill);   // i — район (зона)
const isDirt = (x, z) => CITY.surf(x, z) < 2 || CITY.surf(x, z) === 4;   // не асфальт і не тротуар
const PLACES = { hq: 'Офіс', wash: 'Автомийка', square: 'Площа з ялинкою', park: 'Парк і ковзанка', park2: 'Сквер', stadium: 'Стадіон', church: 'Церква', school: 'Школа', market: 'Ринок', gas: 'АЗС', hospital: 'Лікарня', factory: 'Завод', farm: 'Ферма', lake: 'Озеро', forest: 'Ліс', mill: 'Млин' };
// «ділянка»: будівники місць працюють у локальних координатах (0,0 — центр, +z — до вулиці), а це переводить у світ
const XF = { on: false, x: 0, z: 0, ry: 0, c: 1, s: 0, m: new THREE.Matrix4() };
function xfSet(x, z, ry) { XF.on = true; XF.x = x; XF.z = z; XF.ry = ry; XF.c = Math.cos(ry); XF.s = Math.sin(ry); XF.m.makeRotationY(ry).setPosition(x, 0, z); }
function xfOff() { XF.on = false; }
const xp = (a, b) => XF.on ? [XF.x + a * XF.c + b * XF.s, XF.z - a * XF.s + b * XF.c] : [a, b];
function xfObj(o) { if (!XF.on) return o; const [x, z] = xp(o.position.x, o.position.z); o.position.x = x; o.position.z = z; o.rotation.order = 'YXZ'; o.rotation.y += XF.ry; return o; }
function addCol(c) {
  if (XF.on) {
    if (c.r) { const [x, z] = xp(c.cx, c.cz); c = { ...c, cx: x, cz: z }; }
    else if (c.o) { const [x, z] = xp(c.cx, c.cz); c = { ...c, cx: x, cz: z, ry: c.ry + XF.ry }; }
    else { const [x, z] = xp((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2); c = { o: 1, cx: x, cz: z, hw: (c.x1 - c.x0) / 2, hd: (c.z1 - c.z0) / 2, ry: XF.ry, car: c.car }; }
  }
  if (c.o) { c.c = Math.cos(c.ry); c.s = Math.sin(c.ry); }
  colliders.push(c); return c;
}
const addBox = (x, z, w, d, ry = 0) => addCol(ry ? { o: 1, cx: x, cz: z, hw: w / 2, hd: d / 2, ry } : { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
const addCircle = (x, z, r) => addCol({ cx: x, cz: z, r });
const obbC = (cx, cz, hw, hd, ry, car) => { const c = { o: 1, cx, cz, hw, hd, ry, car, c: Math.cos(ry), s: Math.sin(ry) }; return c; };

// ---------------------------------------------------------------- статичні деталі пакуються в кілька великих мешів (менше викликів малювання)
const BATCH = new Map();
const _m4 = new THREE.Matrix4(), _m4b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function putM(geo, mat, matrix, shadow = true) {
  if (XF.on) matrix = _m4b.multiplyMatrices(XF.m, matrix);
  const ch = Math.floor((matrix.elements[12] + WORLD / 2) / 140) + '_' + Math.floor((matrix.elements[14] + WORLD / 2) / 140);
  const key = mat.uuid + (shadow ? 's' : 'n') + ch; let b = BATCH.get(key);
  if (!b) BATCH.set(key, b = { mat, shadow, geos: [] });
  const g = geo.index ? geo.clone() : geo.clone(); b.geos.push(g.applyMatrix4(matrix));
}
const PUT_Y = { v: 0 };   // підйом для об'єктів на пагорбах
function put(geo, mat, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0, shadow = true) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _m4.compose(_p.set(x, y + PUT_Y.v, z), _q, _s.set(sx, sy, sz));
  putM(geo, mat, _m4, shadow);
}
function flushBatch() {
  for (const b of BATCH.values()) {
    const geos = b.geos.map(g => g.index ? g.toNonIndexed() : g);
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    const m = new THREE.Mesh(mergeGeometries(geos, false), b.mat);
    m.castShadow = b.shadow; m.receiveShadow = true; scene.add(m);
  }
  BATCH.clear();
}
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10), cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 8), cone4: new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4), sph: new THREE.SphereGeometry(0.5, 12, 8),
  trunk: new THREE.CylinderGeometry(0.12, 0.25, 4.5, 6), branch: new THREE.CylinderGeometry(0.04, 0.1, 2.6, 5),
  plane: new THREE.PlaneGeometry(1, 1), disc: new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2), halfCyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
};
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const MAT = {
  bark: M('#4a3b30', { roughness: 1 }), fir: M('#2d5640', { roughness: 1 }), snow: M('#f7fbff', { roughness: 0.8 }), fence: M('#5a4030', { roughness: 1 }),
  metal: M('#3a4048', { roughness: .5, metalness: .5 }), steel: M('#a9b1b8', { roughness: .4, metalness: .6 }), dark: M('#2a2e33'), concrete: M('#b9bcbf'),
  plinth: M('#5d6166'), roofTop: M('#5a5f66', { roughness: 0.9 }), glass: new THREE.MeshPhysicalMaterial({ color: '#7f97a8', roughness: .05, metalness: .2, transparent: true, opacity: .45 }),
  shopGlass: M('#2c3a46', { roughness: .1, metalness: .4, emissive: '#ffd58a', emissiveIntensity: 0 }),
  gold: M('#d9a62a', { roughness: .25, metalness: .9 }), white: M('#eef0ec'), red: M('#b8322b'), wood: M('#8a5a35', { roughness: .9 }),
  ice: new THREE.MeshStandardMaterial({ color: '#cfe8f5', roughness: .05, metalness: .25 }), hay: M('#d8b45a', { roughness: 1 }), barn: M('#9c3a2c'),
  bench: M('#7a5233'), bin: M('#3f6b4a'), yellow: M('#f2c230'), orange: M('#ff7a1a'), blue: M('#2f5d8c'), grass: M('#e9efe6'),
  bulbR: M('#3a0e0e', { emissive: '#ff2a1a', emissiveIntensity: 0 }), bulbG: M('#0e3a18', { emissive: '#2aff6a', emissiveIntensity: 0 }),
  bulbR2: M('#3a0e0e', { emissive: '#ff2a1a', emissiveIntensity: 0 }), bulbG2: M('#0e3a18', { emissive: '#2aff6a', emissiveIntensity: 0 }),
  garland: [M('#d33', { emissive: '#ff3030', emissiveIntensity: .6 }), M('#fc3', { emissive: '#ffcc33', emissiveIntensity: .6 }), M('#3af', { emissive: '#33aaff', emissiveIntensity: .6 })],
  flood: M('#eeeeee', { emissive: '#ffffff', emissiveIntensity: 0 }),
};
const AWN = ['#b8322b', '#2f7a4a', '#2f5d8c', '#c98a2b', '#6b4a8a', '#1f8a8a'].map(c => M(c));
function signMat(text, bg, fg, w = 512, h = 128) {
  const [c, g] = cv(w, h); g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = h * 0.62; do { g.font = `900 ${fs}px ${FONT}`; fs -= 4; } while (g.measureText(text).width > w * 0.9 && fs > 12);
  g.fillText(text, w / 2, h * 0.54); const t = tex(c);
  return new THREE.MeshStandardMaterial({ map: t, roughness: .5, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.12 });
}
const SHOPS = [['АПТЕКА', '#2f8a4a'], ['ХЛІБ', '#b5651d'], ['КАВА', '#5a3a28'], ['ПРОДУКТИ', '#2f5d8c'], ['КВІТИ', '#c2457a'], ['ПОШТА', '#d9a400'], ['КНИГИ', '#6b4a8a'], ['ПЕКАРНЯ', '#a0522d'], ['ВЗУТТЯ', '#333a44'], ['ІГРАШКИ', '#e0453a']].map(([t, c]) => signMat(t, c, '#ffffff'));
const NIGHT_EXTRA = [MAT.shopGlass, MAT.flood];

// ---------------------------------------------------------------- world: ground (текстура землі)
const gpx = x => (x + WORLD / 2) / WORLD * 2048;
const [gC, gG] = cv(2048, 2048);
// малюнок «підлоги» особливого місця в його локальних координатах (g уже повернутий і масштабований)
function drawPlot(g, k, R) {
  if (k === 'park' || k === 'park2') {
    R(0, 0, 36, 36, '#eef2ee');
    g.strokeStyle = '#c7c2b6'; g.lineWidth = 3; g.beginPath(); g.moveTo(-17, -17); g.lineTo(17, 17); g.moveTo(17, -17); g.lineTo(-17, 17); g.stroke();
  } else if (k === 'square') {
    g.fillStyle = '#c9c3b6'; g.beginPath(); g.arc(0, 0, 21.5, 0, 7); g.fill();
    for (let a = -20; a <= 20; a += 2) for (let b = -20; b <= 20; b += 2) if ((a + b) % 4 === 0 && a * a + b * b < 400) R(a, b, 1.9, 1.9, 'rgba(150,140,125,.35)');
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 0.6; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, 21.2, 0, 7); g.stroke();
  } else if (k === 'stadium') {
    R(0, 0, 36, 36, '#b8bcc0'); R(0, 0, 32, 22, '#f3f6f3'); g.strokeStyle = '#d24a3a'; g.lineWidth = 0.5; g.strokeRect(-15, -10, 30, 20);
    g.beginPath(); g.moveTo(0, -10); g.lineTo(0, 10); g.stroke(); g.beginPath(); g.arc(0, 0, 3, 0, 7); g.stroke();
  } else if (k === 'gas' || k === 'market' || k === 'wash' || k === 'hq' || k === 'hospital' || k === 'factory') {
    R(0, 0, 38, 38, '#8f949a');
    if (k === 'gas' || k === 'hq' || k === 'hospital') { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.5; for (let t = -12; t <= 12; t += 4) { g.beginPath(); g.moveTo(t, 4); g.lineTo(t, 12); g.stroke(); } }
  } else if (k === 'school' || k === 'church') {
    R(0, 0, 38, 38, '#a3a8ad'); if (k === 'school') R(8, 8, 13, 13, '#eef2ee');
  } else if (k === 'lake') {
    for (let q = 0; q < 30; q++) { g.fillStyle = 'rgba(250,250,250,.75)'; g.beginPath(); g.ellipse(sr(-18, 18), sr(-18, 18), sr(2, 7), sr(1, 3), sr(0, 3), 0, 7); g.fill(); }
  } else {
    R(0, 0, 36, 36, '#a9b28e');
    for (let q = 0; q < 40; q++) { g.fillStyle = 'rgba(250,250,250,.75)'; g.beginPath(); g.ellipse(sr(-18, 18), sr(-18, 18), sr(2, 7), sr(1, 3), sr(0, 3), 0, 7); g.fill(); }
  }
}
// зсунута вбік полілінія (для узбіч, розмітки, тротуарів)
function offsetLine(e, o, s0 = 0, s1 = e.len) { const out = []; for (let s = s0; s <= s1 + 0.01; s += 2) { const q = CITY.at(e.line, Math.min(s, s1)); out.push([q.x - q.dz * o, q.z + q.dx * o]); } return out; }
(function drawGround() {
  const g = gG, s = 2048 / WORLD;
  g.fillStyle = '#d9ded9'; g.fillRect(0, 0, 2048, 2048);
  for (let k = 0; k < 1400; k++) { g.fillStyle = srand() < 0.5 ? 'rgba(160,170,140,.35)' : 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(sr(0, 2048), sr(0, 2048), sr(4, 30), sr(3, 14), sr(0, 3), 0, 7); g.fill(); }
  const path = (pl) => { g.beginPath(); pl.forEach(([x, z], k) => k ? g.lineTo(gpx(x), gpx(z)) : g.moveTo(gpx(x), gpx(z))); };
  const stroke = (pl, w, col, dash) => { g.strokeStyle = col; g.lineWidth = w * s; g.lineJoin = g.lineCap = 'round'; g.setLineDash(dash || []); path(pl); g.stroke(); g.setLineDash([]); };
  const E = CITY.edges, asph = E.filter(e => e.type === 'asph'), dirt = E.filter(e => e.type !== 'asph');
  // села: протоптані подвір'я навколо хат
  for (const l of CITY.lots) if (l.type === 'house') { g.fillStyle = 'rgba(169,178,142,.55)'; g.beginPath(); g.arc(gpx(l.x), gpx(l.z), 9 * s, 0, 7); g.fill(); }
  // тротуари (світла плитка) вздовж міських вулиць
  for (const e of asph) stroke(e.pts, e.w + 9.2, '#b8bcc0');
  for (const e of asph) stroke(e.pts, e.w + 9.2, 'rgba(255,255,255,.0)');
  // річка: замерзла, зі сніговими берегами
  stroke(CITY.river.pts, CITY.river.w + 5, '#e9eef0'); stroke(CITY.river.pts, CITY.river.w + 1.2, '#9fb3bd'); stroke(CITY.river.pts, CITY.river.w, '#cfe3ee');
  for (let k = 0; k < 160; k++) { const q = CITY.at(CITY.river, sr(0, CITY.river.cum[CITY.river.cum.length - 1])); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = sr(0.3, 1.2) * s; g.beginPath(); const a = sr(0, 3); g.moveTo(gpx(q.x + sr(-5, 5)), gpx(q.z + sr(-5, 5))); g.lineTo(gpx(q.x + Math.cos(a) * sr(2, 7)), gpx(q.z + Math.sin(a) * sr(2, 7))); g.stroke(); }
  // ділянки особливих місць
  for (const P of CITY.places) {
    g.save(); g.translate(gpx(P.x), gpx(P.z)); g.rotate(-(P.ry + (P.k === 'wash' ? Math.PI / 2 : 0))); g.scale(s, s);
    drawPlot(g, P.k, (x, z, w, d, col) => { g.fillStyle = col; g.fillRect(x - w / 2, z - d / 2, w, d); });
    g.restore();
  }
  // проїзд від вулиці до ділянки
  for (const P of CITY.places) if (P.k !== 'square') stroke([[P.rx, P.rz], [P.ax + (P.ax - P.rx) * 0.15, P.az + (P.az - P.rz) * 0.15]], 12, '#8f949a');
  // дороги
  for (const e of dirt) stroke(e.pts, e.w + 1.5, '#a9b28e');
  for (const e of dirt) stroke(e.pts, e.w, '#7b5d40');
  for (const e of dirt) for (const o of [-1.9, 1.9]) stroke(offsetLine(e, o), 0.9, 'rgba(55,38,25,.55)');
  for (const e of dirt) for (let k = 0; k < e.len / 3; k++) { const q = CITY.at(e.line, sr(0, e.len)); g.fillStyle = srand() < .5 ? 'rgba(60,42,28,.5)' : 'rgba(150,120,90,.4)'; g.beginPath(); g.ellipse(gpx(q.x + sr(-2, 2)), gpx(q.z + sr(-2, 2)), sr(1, 4) * s, sr(.6, 2) * s, sr(0, 3), 0, 7); g.fill(); }
  for (const e of asph) stroke(e.pts, e.w + 0.7, 'rgba(240,242,244,.95)');   // бордюр зі снігом
  for (const e of asph) stroke(e.pts, e.w, '#4b4f55');
  for (const e of asph) for (let k = 0; k < e.len / 4; k++) { const q = CITY.at(e.line, sr(0, e.len)); g.fillStyle = srand() < .5 ? 'rgba(30,32,36,.25)' : 'rgba(110,115,120,.2)'; g.beginPath(); g.ellipse(gpx(q.x + sr(-e.w / 3, e.w / 3)), gpx(q.z + sr(-e.w / 3, e.w / 3)), sr(.3, 1.4) * s, sr(.3, .8) * s, sr(0, 3), 0, 7); g.fill(); }
  // розмітка: осьова пунктиром, біля перехресть — суцільна, «зебри»
  const NODES = CITY.nodes;
  for (const e of asph) {
    const cut0 = e.a >= 0 && !NODES[e.a].end ? e.w / 2 + 6 : 2, cut1 = e.b >= 0 && !NODES[e.b].end ? e.w / 2 + 6 : 2;
    if (e.len - cut0 - cut1 < 4) continue;
    if (e.w >= 9) {
      stroke(offsetLine(e, 0, cut0 + 4, e.len - cut1 - 4), 0.22, '#e9ecef', [3 * s, 3 * s]);
      stroke(offsetLine(e, 0, cut0, cut0 + 4), 0.22, '#e9ecef'); stroke(offsetLine(e, 0, e.len - cut1 - 4, e.len - cut1), 0.22, '#e9ecef');
    }
    if (e.w >= 11) for (const o of [-1, 1]) stroke(offsetLine(e, o * (e.w / 2 - 0.7), cut0, e.len - cut1), 0.16, 'rgba(240,242,244,.8)');
    // зебри перед вузлами
    for (const [sAt, nd] of [[cut0 - 2.2, e.a], [e.len - cut1 + 2.2, e.b]]) {
      if (nd < 0 || NODES[nd].end || e.name === 'Кільце на площі') continue;
      const q = CITY.at(e.line, sAt); g.fillStyle = 'rgba(240,242,244,.9)';
      for (let o = -e.w / 2 + 0.8; o <= e.w / 2 - 0.8; o += 1.3) {
        const x = q.x - q.dz * o, z = q.z + q.dx * o;
        g.save(); g.translate(gpx(x), gpx(z)); g.rotate(Math.atan2(q.dz, q.dx)); g.fillRect(-1.3 * s, -0.32 * s, 2.6 * s, 0.64 * s); g.restore();
      }
    }
  }
})();
const groundTex = tex(gC); groundTex.anisotropy = 16;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const field = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: '#d5dad3', roughness: 1 }));
field.rotation.x = -Math.PI / 2; field.position.y = -0.05; scene.add(field);

// бордюри вздовж міських вулиць (крім перехресть)
for (const e of CITY.edges) {
  if (e.type !== 'asph') continue;
  const nA = e.a >= 0 && !CITY.nodes[e.a].end, nB = e.b >= 0 && !CITY.nodes[e.b].end;
  for (const sd of [-1, 1]) for (let s = 0; s < e.len - 3; s += 3) {
    if ((nA && s < e.w / 2 + 5) || (nB && s > e.len - e.w / 2 - 8)) continue;
    const q = CITY.at(e.line, s + 1.5), x = q.x - q.dz * sd * (e.w / 2 + 0.15), z = q.z + q.dx * sd * (e.w / 2 + 0.15);
    if (CITY.surf(x, z) === 4 || Math.hypot(x, z) > 252) continue;
    if (CITY.places.some(P => P.k !== 'square' && Math.hypot(P.ax - x, P.az - z) < 7.5)) continue;
    put(GEO.box, MAT.concrete, x, 0.08, z, Math.atan2(q.dx, q.dz), 0.3, 0.16, 3.05, 0, 0, false);
  }
}

// калюжі на ґрунтових дорогах
const puddleMat = new THREE.MeshStandardMaterial({ color: '#5d5448', roughness: 0.05, metalness: 0.55 });
{
  const D = CITY.edges.filter(e => e.type !== 'asph');
  for (let k = 0; k < 40 && D.length; k++) {
    const e = D[Math.floor(srand() * D.length)], q = CITY.at(e.line, sr(4, e.len - 4)), o = sr(-2, 2), x = q.x - q.dz * o, z = q.z + q.dx * o;
    const r = sr(1.2, 2.6);
    put(GEO.disc, puddleMat, x, 0.03, z, sr(0, 3), r * 2 * sr(1, 1.6), 1, r * 2, 0, 0, false);
    puddles.push({ x, z, r: r * 1.1 });
  }
}
// лід на річці (крім мостів) — бус ковзає
for (let s = 4; s < CITY.river.cum[CITY.river.cum.length - 1] - 4; s += 6) {
  const q = CITY.at(CITY.river, s); if (Math.hypot(q.x, q.z) > 285) continue;
  if (CITY.bridges.some(b => Math.hypot(b.x - q.x, b.z - q.z) < b.w / 2 + 5)) continue;
  iceZones.push({ x: q.x, z: q.z, r: CITY.river.w / 2 + 0.5 });
}

// ---------------------------------------------------------------- world: buildings
function windowTex(wall, frame, lit) {
  const [c, g] = cv(128, 128), [e, h] = cv(128, 128);   // e — вікна, що світяться ввечері
  g.fillStyle = wall; g.fillRect(0, 0, 128, 128); h.fillStyle = '#000'; h.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = 14 + i * 64, y = 16 + j * 64;
    g.fillStyle = frame; g.fillRect(x - 3, y - 3, 42, 40);
    const on = srand() < lit;
    g.fillStyle = on ? '#f6dc8c' : (srand() < .5 ? '#3f5466' : '#55697a'); g.fillRect(x, y, 36, 34);
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 2, y + 2, 13, 30);
    if (on || Math.random() < 0.6) { h.fillStyle = on ? '#ffd27a' : pick(['#e8b85c', '#f3c879', '#d9a24e', '#bfd7ff']); h.fillRect(x, y, 36, 34); }
    g.fillStyle = frame; g.fillRect(x + 17, y, 2, 34); h.fillStyle = '#000'; h.fillRect(x + 17, y, 2, 34);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 3, y + 34, 42, 3);
  }
  return [tex(c, true), tex(e, true)];
}
const PALETTE = [
  windowTex('#9a4b37', '#e9e2d6', .15), windowTex('#8b9096', '#e6e9ec', .1), windowTex('#3f4449', '#2a2d31', .12),
  windowTex('#c8b89c', '#f0ebe2', .15), windowTex('#6f8a9c', '#e6eef3', .1), windowTex('#b5532f', '#f0e6dc', .12),
  windowTex('#d9cdb0', '#ffffff', .12), windowTex('#7d6a5a', '#efe6d8', .12), windowTex('#5e7a64', '#eef3ee', .1),
];
const roofMat = MAT.roofTop, snowMat = MAT.snow;
const NIGHT = { wins: [], k: -1, on: 0 };   // матеріали, що світяться ввечері
const BMAT = {};
function building(x, z, w, d, h, ti, opts = {}) {
  const rx = Math.max(1, Math.round(Math.max(w, d) / 6.5)), ry = Math.max(1, Math.round(h / 6.4)), key = ti + '_' + rx + '_' + ry;
  let m = BMAT[key];
  if (!m) {
    const t = PALETTE[ti][0].clone(), te = PALETTE[ti][1].clone();
    t.repeat.set(rx, ry); te.repeat.copy(t.repeat); t.needsUpdate = te.needsUpdate = true;
    m = BMAT[key] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, emissive: '#ffffff', emissiveMap: te, emissiveIntensity: 0 });
    NIGHT.wins.push(m);
  }
  put(GEO.box, m, x, h / 2, z, 0, w, h, d);
  put(GEO.box, roofMat, x, h + 0.01, z, 0, w - 0.05, 0.02, d - 0.05, 0, 0, false);
  put(GEO.box, MAT.snow, x, h + 0.12, z, 0, w - 0.6, 0.25, d - 0.6, 0, 0, false);
  // парапет і цоколь
  put(GEO.box, MAT.plinth, x, 0.6, z, 0, w + 0.12, 1.2, d + 0.12, 0, 0, false);
  for (const s of [-1, 1]) { put(GEO.box, MAT.dark, x + s * w / 2, h + 0.3, z, 0, 0.3, 0.6, d); put(GEO.box, MAT.dark, x, h + 0.3, z + s * d / 2, 0, w, 0.6, 0.3); }
  // дах: кондиціонери, вентиляція, антени, бак
  const n = 1 + Math.floor(srand() * 4);
  for (let k = 0; k < n; k++) {
    const ax = x + sr(-w / 2 + 2, w / 2 - 2), az = z + sr(-d / 2 + 2, d / 2 - 2), t = srand();
    if (t < 0.45) put(GEO.box, MAT.steel, ax, h + 0.6, az, sr(0, 3), 1.4, 1, 1);
    else if (t < 0.7) { put(GEO.cyl, MAT.steel, ax, h + 1.5, az, 0, 1.6, 2.2, 1.6); put(GEO.cone, MAT.steel, ax, h + 2.9, az, 0, 1.8, 0.6, 1.8); }
    else if (t < 0.85) put(GEO.box, MAT.plinth, ax, h + 1.2, az, 0, 2.2, 2.4, 2.2);
    else { put(GEO.cyl6, MAT.metal, ax, h + 2.5, az, 0, 0.08, 5, 0.08); put(GEO.box, MAT.metal, ax, h + 4.4, az, 0, 1.6, 0.06, 0.06); }
  }
  addBox(x, z, w, d);
}
// вітрини й балкони на сторонах, що дивляться на вулицю
function facade(x, z, w, d, h, cx, cz, only) {
  const sides = only || [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [sx, sz] of sides) {
    const fx = x + sx * w / 2, fz = z + sz * d / 2, len = sx ? d : w;
    if (!only && Math.abs((sx ? fx - cx : fz - cz)) < 9) continue;   // сторона всередині кварталу
    const ry = sx ? (sx > 0 ? Math.PI / 2 : -Math.PI / 2) : (sz > 0 ? 0 : Math.PI);
    const ox = sx * 0.04, oz = sz * 0.04;
    if (srand() < 0.75 && len > 7) {
      const n = Math.max(1, Math.floor(len / 9));
      for (let k = 0; k < n; k++) {
        const u = (k - (n - 1) / 2) * (len / n), px = sx ? fx : x + u, pz = sx ? z + u : fz, sw = Math.min(6.5, len / n - 1.4);
        put(GEO.plane, MAT.shopGlass, px + ox * 2, 1.55, pz + oz * 2, ry, sw, 2.1, 1, 0, 0, false);
        put(GEO.box, AWN[Math.floor(srand() * AWN.length)], px + sx * 0.75, 3.05, pz + sz * 0.75, ry, sw + 0.3, 0.12, 1.5, 0.28 * 0 + 0, 0);
        put(GEO.plane, SHOPS[Math.floor(srand() * SHOPS.length)], px + ox * 3, 3.6, pz + oz * 3, ry, Math.min(4.2, sw), 0.75, 1, 0, 0, false);
      }
    }
    if (h > 9 && srand() < 0.5) {
      const nb = Math.max(1, Math.floor(len / 6.5));
      for (let fl = 6.4; fl < h - 2; fl += 3.2) for (let k = 0; k < nb; k++) {
        if (srand() < 0.35) continue;
        const u = (k - (nb - 1) / 2) * (len / nb), px = sx ? fx : x + u, pz = sx ? z + u : fz;
        put(GEO.box, MAT.concrete, px + sx * 0.6, fl, pz + sz * 0.6, ry, 2.6, 0.18, 1.2);
        put(GEO.box, MAT.metal, px + sx * 1.18, fl + 0.5, pz + sz * 1.18, ry, 2.6, 0.9, 0.05);
      }
    }
  }
}
function sign(text, w, h, bg, fg, sub) {
  const [c, g] = cv(1024, Math.round(1024 * h / w));
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${c.height * (sub ? 0.46 : 0.6)}px ${FONT}`; g.fillText(text, c.width / 2, c.height * (sub ? 0.4 : 0.52));
  if (sub) { g.font = `700 ${c.height * 0.2}px ${FONT}`; g.fillText(sub, c.width / 2, c.height * 0.8); }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex(c), roughness: .5, emissive: '#ffffff', emissiveIntensity: 0.12, emissiveMap: tex(c) }));
}
function addSign(text, w, h, bg, fg, x, y, z, ry, sub) { const s = sign(text, w, h, bg, fg, sub); s.position.set(x, y, z); s.rotation.y = ry; xfObj(s); scene.add(s); return s; }

// дерева, ялинки, лавки, смітники — тверді (з колайдерами)
const barkMat = MAT.bark, firMat = MAT.fir, fenceMat = MAT.fence;
function bareTree(x, z, s = 1, solid = true) {
  put(GEO.trunk, MAT.bark, x, 2.25 * s, z, 0, s);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + sr(0, 1);
    put(GEO.branch, MAT.bark, x + Math.cos(a) * 0.6 * s, (3 + sr(0, 1.5)) * s, z + Math.sin(a) * 0.6 * s, 0, s, s, s, Math.sin(a) * 0.7, -Math.cos(a) * 0.7);
  }
  if (solid) addCircle(x, z, 0.3 * s);
}
function fir(x, z, s = 1, solid = true) {
  put(GEO.cyl6, MAT.bark, x, 0.6, z, 0, 0.35, 1.2, 0.35);
  for (let k = 0; k < 3; k++) {
    put(GEO.cone, MAT.fir, x, (1.6 + k * 1.3) * s, z, 0, (4 - k) * s, 2.4 * s, (4 - k) * s);
    put(GEO.cone, MAT.snow, x, (2.4 + k * 1.3) * s, z, 0, (2.4 - k * 0.6) * s, 0.8 * s, (2.4 - k * 0.6) * s);
  }
  if (solid) addCircle(x, z, 1.2 * s);
}
function snowPile(x, z, s) { put(GEO.sph, MAT.snow, x, 0, z, srand() * 3, s * 3.2, s * 0.9, s * 2, 0, 0, false); }
function bench(x, z, ry) {
  put(GEO.box, MAT.bench, x, 0.5, z, ry, 1.8, 0.08, 0.5); put(GEO.box, MAT.bench, x - Math.sin(ry) * 0.22, 0.85, z - Math.cos(ry) * 0.22, ry, 1.8, 0.5, 0.06);
  put(GEO.box, MAT.snow, x, 0.56, z, ry, 1.6, 0.06, 0.42, 0, 0, false);
  for (const o of [-0.75, 0.75]) put(GEO.box, MAT.metal, x + Math.cos(ry) * o, 0.25, z - Math.sin(ry) * o, ry, 0.08, 0.5, 0.45);
  addCircle(x, z, 0.6);
}
function bin(x, z) { put(GEO.cyl, MAT.bin, x, 0.45, z, 0, 0.55, 0.9, 0.55); put(GEO.cyl, MAT.snow, x, 0.93, z, 0, 0.5, 0.08, 0.5, 0, 0, false); addCircle(x, z, 0.35); }
function snowman(x, z, ry = 0) {
  put(GEO.sph, MAT.snow, x, 0.55, z, 0, 1.2); put(GEO.sph, MAT.snow, x, 1.35, z, 0, 0.85); put(GEO.sph, MAT.snow, x, 1.95, z, 0, 0.6);
  put(GEO.cone, MAT.orange, x + Math.sin(ry) * 0.35, 1.97, z + Math.cos(ry) * 0.35, ry, 0.1, 0.35, 0.1, Math.PI / 2);
  put(GEO.cyl, MAT.dark, x, 2.32, z, 0, 0.42, 0.35, 0.42);
  addCircle(x, z, 0.6);
}
function busStop(x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  put(GEO.box, MAT.metal, x, 2.6, z, ry, 3.6, 0.12, 1.6);
  put(GEO.box, MAT.glass, x - s * 0.75, 1.35, z - c * 0.75, ry, 3.4, 2.3, 0.05, 0, 0, false);
  for (const o of [-1.7, 1.7]) put(GEO.box, MAT.metal, x + c * o, 1.3, z - s * o, ry, 0.08, 2.6, 0.08);
  put(GEO.box, MAT.bench, x - s * 0.45, 0.5, z - c * 0.45, ry, 2.4, 0.08, 0.4);
  put(GEO.plane, STOP_SIGN, x + c * 1.95, 2.3, z - s * 1.95, ry + Math.PI / 2, 0.6, 0.6, 1, 0, 0, false);
  addCol({ o: 1, cx: x, cz: z, hw: 1.9, hd: 0.9, ry });
}
const STOP_SIGN = signMat('🚌', '#1f6fb0', '#ffffff', 128, 128);
const houseRoof = [M('#4b4f57', { roughness: .8 }), M('#7a3b2e', { roughness: .8 }), M('#2f5d74', { roughness: .8 })];
const housePlaster = [M('#a3553d', { roughness: 0.9 }), M('#e7dfcf', { roughness: .9 }), M('#c9d3c4', { roughness: .9 }), M('#e9d9a8', { roughness: .9 })];
const villageWin = new THREE.MeshStandardMaterial({ color: '#3c5263', roughness: .2, emissive: '#ffc970', emissiveIntensity: 0 });
NIGHT.wins.push(villageWin);
const CHIMNEYS = [];   // з них іде дим
function house(x, z, ry = 0) {
  const w = sr(7, 9), d = sr(6, 8), h = sr(3.2, 4.2), rot = Math.abs(Math.sin(ry)) > 0.5;
  const W = rot ? d : w, D = rot ? w : d;
  put(GEO.box, housePlaster[Math.floor(srand() * housePlaster.length)], x, h / 2, z, 0, W, h, D);
  const rh = sr(2.4, 3.4); put(GEO.cone4, houseRoof[Math.floor(srand() * 3)], x, h + rh / 2, z, 0, W * 1.15, rh, D * 1.15);
  put(GEO.box, MAT.snow, x, h + rh * 0.45, z, 0, W * 0.9, 0.2, D * 0.9, 0, 0, false);
  for (const s of [-1, 1]) {
    put(GEO.plane, villageWin, x + s * W * 0.25, h * 0.55, z + D / 2 + 0.02, 0, 1.1, 1.1, 1, 0, 0, false);
    put(GEO.plane, villageWin, x + s * W * 0.25, h * 0.55, z - D / 2 - 0.02, Math.PI, 1.1, 1.1, 1, 0, 0, false);
    put(GEO.box, MAT.white, x + s * W * 0.25, h * 0.55, z + D / 2 + 0.03, 0, 1.3, 1.3, 0.04, 0, 0, false);
  }
  put(GEO.box, MAT.wood, x, 1.0, z + D / 2 + 0.03, 0, 1.0, 2.0, 0.06, 0, 0, false);
  const chx = x + W * 0.25, chz = z - D * 0.15;
  put(GEO.box, MAT.plinth, chx, h + rh * 0.65, chz, 0, 0.6, rh * 0.8, 0.6);
  { const [wx, wz] = xp(chx, chz); CHIMNEYS.push([wx, h + rh * 1.05 + 0.2 + PUT_Y.v, wz]); }
  addBox(x, z, W, D);
}
function fenceLine(x0, z0, x1, z1) {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0);
  put(GEO.box, MAT.fence, (x0 + x1) / 2, 0.55, (z0 + z1) / 2, ry, 0.08, 0.12, len); put(GEO.box, MAT.fence, (x0 + x1) / 2, 1.05, (z0 + z1) / 2, ry, 0.08, 0.12, len);
  const n = Math.floor(len / 0.6);
  for (let k = 0; k <= n; k++) { const t = k / n; put(GEO.box, MAT.fence, x0 + (x1 - x0) * t, 0.65, z0 + (z1 - z0) * t, ry, 0.12, 1.3, 0.12); }
  addCol({ x0: Math.min(x0, x1) - 0.15, x1: Math.max(x0, x1) + 0.15, z0: Math.min(z0, z1) - 0.15, z1: Math.max(z0, z1) + 0.15 });
}
// паркан навколо сільської ділянки з хвірткою на кожному боці
function yardFence(cx, cz) {
  const R = 15.5, gap = 2.2;
  for (const s of [-1, 1]) {
    fenceLine(cx - R, cz + s * R, cx - gap, cz + s * R); fenceLine(cx + gap, cz + s * R, cx + R, cz + s * R);
    fenceLine(cx + s * R, cz - R, cx + s * R, cz - gap); fenceLine(cx + s * R, cz + gap, cx + s * R, cz + R);
  }
}
function haystack(x, z) { put(GEO.cyl, MAT.hay, x, 0.9, z, 0, 2.6, 1.8, 2.6); put(GEO.cone, MAT.hay, x, 2.3, z, 0, 2.7, 1.1, 2.7); put(GEO.cone, MAT.snow, x, 2.55, z, 0, 1.8, 0.6, 1.8, 0, 0, false); addCircle(x, z, 1.3); }
function woodpile(x, z, ry) { for (let k = 0; k < 9; k++) put(GEO.cyl6, MAT.wood, x + (k % 3 - 1) * 0.35 * Math.cos(ry), 0.2 + Math.floor(k / 3) * 0.32, z - (k % 3 - 1) * 0.35 * Math.sin(ry), ry, 0.3, 1.6, 0.3, 0, Math.PI / 2); addCircle(x, z, 0.9); }
function parkedCar(x, z, ry, color, kind = srand() < .5 ? 'Sedan' : 'Hatch') {
  const g = MODELS.getObjectByName(kind);
  const paint = PAINT[color] || (PAINT[color] = new THREE.MeshPhysicalMaterial({ name: 'Paint', color, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const root = new THREE.Matrix4().compose(_p.set(x, 0, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(1, 1, 1));
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  g.traverse(o => { if (o.isMesh) { const m = new THREE.Matrix4().multiplyMatrices(root, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); putM(o.geometry, o.material.name === 'Paint' ? paint : o.material, m); } });
  put(GEO.box, MAT.snow, x, 1.47, z, ry, 1.5, 0.1, 1.8, 0, 0, false);
  addCol({ o: 1, cx: x, cz: z, hw: 0.95, hd: 2.2, ry, car: 1 });
}
const PAINT = {};
function billboard(x, z, ry, text, sub, bg) {
  const c = Math.cos(ry), s = Math.sin(ry);
  for (const o of [-2.4, 2.4]) { put(GEO.cyl6, MAT.metal, x + c * o, 3, z - s * o, 0, 0.25, 6, 0.25); addCircle(x + c * o, z - s * o, 0.25); }
  put(GEO.box, MAT.dark, x, 5.6, z, ry, 7.4, 3.4, 0.25);
  addSign(text, 7, 3, bg, '#ffffff', x + s * 0.14, 5.6, z + c * 0.14, ry, sub);
}

// ---------------------------------------------------------------- квартали
let washZone = null, gasZone = null;
// паркінг офісу: тут забирають готові окуляри
const OFFICE = { x: 0, z: 0, r: 13, mk: null };
const MILL = [];
for (const P of CITY.places) {
  const cx = 0, cz = 0, k = P.k;
  xfSet(P.x, P.z, P.ry + (k === 'wash' ? Math.PI / 2 : 0));   // автомийка відкрита боком (-x) до вулиці
  if (k === 'hq') { const [ox, oz] = xp(-2, 10); OFFICE.x = ox; OFFICE.z = oz; }
  if (k === 'hq') {
    // офіс оптики з паркінгом
    const b = new THREE.Mesh(new THREE.BoxGeometry(26, 7, 12), [M('#59616b'), M('#59616b'), roofMat, roofMat, new THREE.MeshStandardMaterial({ color: '#2d3a46', roughness: .1, metalness: .5 }), M('#59616b')]);
    b.position.set(cx, 3.5, cz - 6); b.castShadow = b.receiveShadow = true; xfObj(b); scene.add(b);
    addBox(cx, cz - 6, 26, 12);
    addSign(B.name, 18, 2.6, '#5cb3e6', '#ffffff', cx, 5.6, cz + 0.06, 0, B.sub);
    const [lc, lg] = cv(256, 256); lg.clearRect(0, 0, 256, 256); logo(lg, 128, 128, 120);
    const lm = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ map: tex(lc), transparent: true })); lm.position.set(cx - 11, 5.6, cz + 0.07); xfObj(lm); scene.add(lm);
    put(GEO.box, MAT.snow, cx, 7.12, cz - 6, 0, 25.4, 0.25, 11.4, 0, 0, false);
    fir(cx - 16, cz - 16, .8); fir(cx + 16, cz - 16, .8);
    parkedCar(cx + 9, cz + 8, Math.PI, '#d9dcdf'); bench(cx - 15, cz + 2, Math.PI / 2);
    continue;
  }
  if (k === 'wash') {
    building(cx + 8, cz, 12, 24, 6, 2);
    addSign('АВТОМИЙКА', 10, 2, '#1e5a8c', '#ffffff', cx + 1.94, 4.6, cz, -Math.PI / 2, B.wash);
    put(GEO.box, MAT.white, cx - 7, 5, cz, 0, 16, 0.4, 12); put(GEO.box, MAT.snow, cx - 7, 5.3, cz, 0, 15.4, 0.2, 11.4, 0, 0, false);
    for (const [px, pz] of [[-14.6, -5.6], [-14.6, 5.6], [0.4, -5.6], [0.4, 5.6]]) { put(GEO.box, MAT.red, cx + px, 2.5, cz + pz, 0, 0.4, 5, 0.4); addCircle(cx + px, cz + pz, 0.3); }
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), new THREE.MeshStandardMaterial({ color: '#7fa6c4', roughness: .2, metalness: .3 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(cx - 7, 0.03, cz); xfObj(pad); scene.add(pad);
    { const [wx, wz] = xp(-7, 0); washZone = { x0: -15, x1: 1, z0: -5.5, z1: 5.5, ox: XF.x, oz: XF.z, c: XF.c, s: XF.s, cx: wx, cz: wz }; }
    continue;
  }
  if (k === 'square') {
    // головна ялинка з гірляндою, пам'ятник, замерзлий фонтан
    fir(cx, cz, 2.6); put(GEO.cone, MAT.gold, cx, 12.4, cz, 0, 1, 1.2, 1);
    for (let q = 0; q < 70; q++) { const a = q * 0.62, hgt = 1.8 + (q / 70) * 9, r = (1 - (q / 70)) * 4.8 + 0.6; const m = MAT.garland[q % 3]; put(GEO.sph, m, cx + Math.cos(a) * r, hgt, cz + Math.sin(a) * r, 0, 0.32, 0.32, 0.32, 0, 0, false); }
    for (const [ox, oz] of [[-11, -11], [11, 11]]) {
      put(GEO.cyl, MAT.concrete, cx + ox, 0.35, cz + oz, 0, 6, 0.7, 6); put(GEO.disc, MAT.ice, cx + ox, 0.72, cz + oz, 0, 5.4, 1, 5.4, 0, 0, false);
      put(GEO.cyl, MAT.concrete, cx + ox, 1.2, cz + oz, 0, 0.6, 1.6, 0.6); put(GEO.sph, MAT.ice, cx + ox, 2.1, cz + oz, 0, 1.2, 0.5, 1.2); addCircle(cx + ox, cz + oz, 3.1);
    }
    for (const [ox, oz] of [[11, -11], [-11, 11]]) { put(GEO.box, MAT.concrete, cx + ox, 1, cz + oz, 0, 2.2, 2, 2.2); put(GEO.box, MAT.dark, cx + ox, 4.5, cz + oz, 0, 0.9, 5, 0.9); put(GEO.cone4, MAT.gold, cx + ox, 7.4, cz + oz, 0, 1.1, 0.9, 1.1); addBox(cx + ox, cz + oz, 2.2, 2.2); }
    for (const a of [0, 1, 2, 3]) bench(cx + Math.cos(a * Math.PI / 2) * 8, cz + Math.sin(a * Math.PI / 2) * 8, a * Math.PI / 2 + Math.PI / 2);
    addSign('ПЛОЩА', 4, 0.9, '#2f5d8c', '#ffffff', cx, 2.2, cz + 18.4, 0);
    snowman(cx - 15, cz + 4); continue;
  }
  if (k === 'park' || k === 'park2') {
    for (let q = 0; q < 14; q++) { const x = cx + sr(-14, 14), z = cz + sr(-14, 14); if (Math.hypot(x - cx, z - cz) < (k === 'park' ? 9 : 3) || Math.abs(Math.abs(x - cx) - Math.abs(z - cz)) < 2) continue; (srand() < .5 ? fir : bareTree)(x, z, sr(.8, 1.2)); }
    if (k === 'park') {
      // ковзанка
      put(GEO.disc, MAT.ice, cx, 0.04, cz, 0, 15, 1, 15, 0, 0, false); { const [ix, iz] = xp(0, 0); iceZones.push({ x: ix, z: iz, r: 7.5 }); }
      for (let q = 0; q < 20; q++) { const a = q / 20 * Math.PI * 2; put(GEO.box, MAT.white, cx + Math.cos(a) * 7.8, 0.3, cz + Math.sin(a) * 7.8, -a, 0.2, 0.6, 2.5); }
      addSign('КОВЗАНКА', 4, 0.9, '#1f8a8a', '#ffffff', cx, 2.2, cz - 18.4, Math.PI);
    } else { put(GEO.cyl, MAT.concrete, cx, 0.5, cz, 0, 3, 1, 3); put(GEO.sph, MAT.snow, cx, 1.2, cz, 0, 2.6, 1, 2.6); addCircle(cx, cz, 1.6); }
    for (const [a, b] of [[-9, 4], [9, -4], [4, 9]]) bench(cx + a, cz + b, Math.atan2(-a, -b));
    snowman(cx + 12, cz - 12, 0.8); bin(cx + 3, cz + 15); continue;
  }
  if (k === 'stadium') {
    for (const s of [-1, 1]) { put(GEO.box, MAT.concrete, cx, 1.2, cz + s * 13.5, 0, 32, 2.4, 3); for (let r = 0; r < 3; r++) put(GEO.box, AWN[r + (s > 0 ? 0 : 3)], cx, 0.7 + r * 0.8, cz + s * (12.4 + r * 0.9), 0, 31, 0.4, 0.8); addBox(cx, cz + s * 13.5, 32, 3); }
    for (const s of [-1, 1]) { put(GEO.box, MAT.white, cx + s * 15, 1.2, cz, 0, 0.15, 2.4, 6); put(GEO.box, MAT.white, cx + s * 14, 2.35, cz, 0, 2, 0.15, 6); addBox(cx + s * 15, cz, 0.3, 6); }
    for (const [a, b] of [[-17, -17], [17, -17], [-17, 17], [17, 17]]) { put(GEO.cyl6, MAT.metal, cx + a, 6, cz + b, 0, 0.35, 12, 0.35); put(GEO.box, MAT.flood, cx + a * 0.95, 12.2, cz + b * 0.95, Math.atan2(a, b), 2.4, 1.4, 0.3); addCircle(cx + a, cz + b, 0.35); }
    addSign('СТАДІОН', 6, 1.2, '#d24a3a', '#ffffff', cx, 3.6, cz + 15.05, 0); continue;
  }
  if (k === 'church') {
    put(GEO.box, MAT.white, cx, 5, cz - 2, 0, 12, 10, 16); addBox(cx, cz - 2, 12, 16);
    put(GEO.box, MAT.white, cx, 9, cz + 8, 0, 6, 18, 5); addBox(cx, cz + 8, 6, 5);
    for (const [ox, oz, s] of [[0, -2, 3.2], [-4, -7, 1.6], [4, -7, 1.6], [-4, 3, 1.6], [4, 3, 1.6], [0, 8, 1.8]]) {
      const hh = ox === 0 && oz === 8 ? 18 : 10;
      put(GEO.cyl, MAT.white, cx + ox, hh + s * 0.5, cz + oz, 0, s * 1.4, s, s * 1.4); put(GEO.sph, MAT.gold, cx + ox, hh + s * 1.2, cz + oz, 0, s * 1.5, s * 1.9, s * 1.5);
      put(GEO.cyl6, MAT.gold, cx + ox, hh + s * 2.6, cz + oz, 0, 0.12, s * 1.1, 0.12); put(GEO.box, MAT.gold, cx + ox, hh + s * 2.8, cz + oz, 0, s * 0.6, 0.1, 0.1);
    }
    put(GEO.box, MAT.wood, cx, 1.6, cz + 10.52, 0, 2.2, 3.2, 0.1, 0, 0, false);
    for (const s of [-1, 1]) fir(cx + s * 13, cz + 12, .9); bench(cx - 12, cz - 12, Math.PI / 4); continue;
  }
  if (k === 'school') {
    building(cx - 5, cz - 6, 18, 12, 10, 6); addSign('ШКОЛА', 6, 1.3, '#e0453a', '#ffffff', cx - 5, 8, cz + 0.07, 0);
    // майданчик: гірка, гойдалка, турнік
    put(GEO.box, MAT.yellow, cx + 8, 1.6, cz + 6, 0, 1.4, 3.2, 1.4); put(GEO.box, MAT.red, cx + 8, 1.2, cz + 9, 0, 1, 0.1, 4.6, -0.6); addBox(cx + 8, cz + 7, 1.6, 6);
    put(GEO.box, MAT.blue, cx + 13, 2.4, cz + 4, 0, 4, 0.15, 0.15); for (const s of [-1, 1]) put(GEO.box, MAT.blue, cx + 13 + s * 2, 1.2, cz + 4, 0, 0.15, 2.4, 0.15); put(GEO.box, MAT.wood, cx + 13, 0.6, cz + 4, 0, 0.9, 0.08, 0.4); addBox(cx + 13, cz + 4, 4.2, 0.6);
    fenceLine(cx + 1.5, cz + 1.5, cx + 15, cz + 1.5); fenceLine(cx + 1.5, cz + 1.5, cx + 1.5, cz + 10);
    snowman(cx - 12, cz + 10); continue;
  }
  if (k === 'market') {
    put(GEO.halfCyl, M('#3f7a5a', { roughness: .6 }), cx, 5, cz - 5, 0, 26, 6, 8); put(GEO.box, MAT.white, cx, 2.5, cz - 5, 0, 26, 5, 16); addBox(cx, cz - 5, 26, 16);
    addSign('РИНОК', 6, 1.4, '#3f7a5a', '#ffffff', cx, 4, cz + 3.07, 0);
    for (let q = 0; q < 4; q++) { const x = cx - 12 + q * 8, z = cz + 10; put(GEO.box, MAT.wood, x, 0.5, z, 0, 3, 1, 1.4); put(GEO.cone4, AWN[q], x, 3, z, 0, 3.6, 1, 2.4); for (const s of [-1, 1]) put(GEO.cyl6, MAT.metal, x + s * 1.4, 1.3, z, 0, 0.08, 2.6, 0.08); addBox(x, z, 3, 1.4); }
    continue;
  }
  if (k === 'gas') {
    put(GEO.box, MAT.white, cx + 2, 5.2, cz + 4, 0, 18, 0.6, 10); put(GEO.box, MAT.red, cx + 2, 5.6, cz + 4, 0, 18.2, 0.3, 10.2);
    for (const [a, b] of [[-5, 1], [9, 1], [-5, 7], [9, 7]]) { put(GEO.box, MAT.white, cx + a, 2.5, cz + b, 0, 0.6, 5, 0.6); addCircle(cx + a, cz + b, 0.4); }
    for (const a of [-1, 5]) { put(GEO.box, MAT.concrete, cx + a, 0.15, cz + 4, 0, 1.2, 0.3, 3); put(GEO.box, MAT.red, cx + a, 1, cz + 4, 0, 0.8, 1.6, 0.6); addBox(cx + a, cz + 4, 1.2, 1.2); }
    building(cx - 6, cz - 10, 14, 9, 4.5, 6); addSign('АЗС · КАВА · ХОТ-ДОГ', 9, 1, '#b8322b', '#ffffff', cx - 6, 3.6, cz - 5.43, 0);
    put(GEO.cyl6, MAT.metal, cx + 14, 4, cz + 14, 0, 0.3, 8, 0.3); addSign('АЗС', 2.4, 1.6, '#b8322b', '#ffffff', cx + 14, 8.2, cz + 14.2, 0); addCircle(cx + 14, cz + 14, 0.3);
    { const [gx, gz] = xp(2, 4); gasZone = { cx: gx, cz: gz }; }
    continue;
  }
  if (k === 'hospital') {
    building(cx, cz - 4, 26, 16, 14, 6); addSign('ЛІКАРНЯ', 7, 1.4, '#ffffff', '#c0392b', cx, 11, cz + 4.07, 0);
    put(GEO.box, MAT.red, cx + 9, 11, cz + 4.1, 0, 0.6, 2, 0.05, 0, 0, false); put(GEO.box, MAT.red, cx + 9, 11, cz + 4.1, 0, 2, 0.6, 0.05, 0, 0, false);
    parkedCar(cx - 8, cz + 10, 0, '#f4f4f4'); parkedCar(cx + 6, cz + 10, 0, '#2a5da8'); bench(cx + 12, cz + 9, Math.PI);
    continue;
  }
  if (k === 'factory') {
    building(cx - 3, cz - 2, 26, 22, 9, 1);
    for (let q = -2; q <= 2; q++) put(GEO.box, MAT.steel, cx - 3, 9.8, cz - 2 + q * 4.4, 0, 25, 1.6, 0.25, 0.7);
    put(GEO.cyl, MAT.red, cx + 13, 11, cz + 12, 0, 2, 22, 2); for (let q = 0; q < 4; q++) put(GEO.cyl, MAT.white, cx + 13, 4 + q * 5, cz + 12, 0, 2.1, 1.1, 2.1); addCircle(cx + 13, cz + 12, 1.1);
    { const [hx, hz] = xp(13, 12); CHIMNEYS.push([hx, 22.3, hz, 3]); }
    addSign('ЗАВОД', 5, 1.2, '#4b4f57', '#ffffff', cx - 3, 7.5, cz + 9.07, 0);
    continue;
  }
  if (k === 'farm') {
    put(GEO.box, MAT.barn, cx - 4, 3.5, cz - 4, 0, 14, 7, 10); put(GEO.cone4, houseRoof[0], cx - 4, 8.4, cz - 4, 0, 16, 3, 11.5); put(GEO.box, MAT.snow, cx - 4, 8.6, cz - 4, 0, 13, 0.2, 9, 0, 0, false);
    put(GEO.box, MAT.white, cx - 4, 2.6, cz + 1.04, 0, 4.4, 5, 0.1, 0, 0, false); addBox(cx - 4, cz - 4, 14, 10);
    for (const [a, b] of [[8, -8], [10, -3], [7, 2]]) haystack(cx + a, cz + b);
    const t = makeTractor(); t.position.set(cx + 6, 0, cz + 10); t.rotation.y = 0.4; xfObj(t); addBox(cx + 6, cz + 10, 2.6, 3.6);
    yardFence(cx, cz); house(cx - 8, cz + 9); continue;
  }
  if (k === 'lake') {
    put(GEO.disc, MAT.ice, cx, 0.04, cz, 0, 30, 1, 26, 0, 0, false); { const [ix, iz] = xp(0, 0); iceZones.push({ x: ix, z: iz, r: 13 }); }
    for (let q = 0; q < 10; q++) { const a = q / 10 * Math.PI * 2; fir(cx + Math.cos(a) * 17, cz + Math.sin(a) * 17, sr(.8, 1.1)); }
    put(GEO.box, MAT.wood, cx + 4, 1, cz - 3, 0, 2, 2, 2); put(GEO.cone4, houseRoof[1], cx + 4, 2.5, cz - 3, 0, 2.6, 1, 2.6); addBox(cx + 4, cz - 3, 2, 2);
    snowman(cx - 5, cz + 6); continue;
  }
  if (k === 'forest') {
    for (let q = 0; q < 34; q++) fir(cx + sr(-17, 17), cz + sr(-17, 17), sr(.8, 1.4));
    continue;
  }
  if (k === 'mill') {
    put(GEO.cyl, MAT.white, cx, 5, cz, 0, 5, 10, 5); put(GEO.cone, houseRoof[1], cx, 11.2, cz, 0, 6, 2.6, 6); addCircle(cx, cz, 2.6);
    const blades = new THREE.Group(); blades.position.set(cx, 9.5, cz + 2.9);
    for (let q = 0; q < 4; q++) { const bl = new THREE.Mesh(GEO.box, MAT.wood); bl.scale.set(0.9, 8, 0.1); bl.position.y = 4; const arm = new THREE.Group(); arm.rotation.z = q * Math.PI / 2; arm.add(bl); blades.add(arm); }
    blades.traverse(o => { if (o.isMesh) o.castShadow = true; }); xfObj(blades); scene.add(blades); MILL.push(blades);
    house(cx + 9, cz - 9); haystack(cx - 10, cz - 8); yardFence(cx, cz); continue;
  }
}
xfOff();
// трактор — модель (повільний трактор на дорозі — випадкова подія)
function makeTractor() {
  const g = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({ color: '#283d8a', roughness: .5 });
  const blk = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: .9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 2.6), blue); body.position.set(0, 1.25, 0.4); g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 1.4), new THREE.MeshStandardMaterial({ color: '#9fb7c9', transparent: true, opacity: .45 })); cabin.position.set(0, 2.5, -0.6); g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 1.5), blue); roof.position.set(0, 3.3, -0.6); g.add(roof);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 6), blk); pipe.position.set(0.4, 2.3, 1.3); g.add(pipe);
  for (const [x, z, r, w] of [[0.95, -0.7, 0.85, 0.45], [-0.95, -0.7, 0.85, 0.45], [0.8, 1.3, 0.45, 0.3], [-0.8, 1.3, 0.45, 0.3]]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), blk); wh.rotation.z = Math.PI / 2; wh.position.set(x, r, z); wh.castShadow = true; g.add(wh);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g); return g;
}

// будинки вздовж вулиць: фасадом (вітрини, вивіски) до дороги; у селах — хати з подвір'ями
for (const l of CITY.lots) {
  xfSet(l.x, l.z, l.ry);
  if (l.type === 'house') house(0, 0, 0);
  else {
    const ti = Math.floor(srand() * PALETTE.length);
    building(0, 0, l.w, l.d, l.h, ti); facade(0, 0, l.w, l.d, l.h, 0, 0, [[0, 1]]);
    if (l.h > 12 && srand() < 0.5) facade(0, 0, l.w, l.d, l.h, 0, 0, [[0, -1]]);
  }
}
for (const y of CITY.yards) {
  xfSet(y.x, y.z, y.ry);
  if (y.t < 0.35) woodpile(0, 0, 0); else if (y.t < 0.6) haystack(0, 0); else if (y.t < 0.85) fir(0, 0, sr(.8, 1.1)); else snowman(0, 0, 0);
}
xfOff();
// дерева й кучугури на тротуарах
for (const [x, z] of CITY.trees) { if (srand() < 0.75) bareTree(x, z, sr(.8, 1.1)); else snowPile(x, z, sr(.6, 1)); }
// мости через річку: парапети з обох боків
for (const b of CITY.bridges) {
  const e = CITY.edges[b.e], L = CITY.river.w + 6;
  for (const sd of [-1, 1]) {
    const x = b.x - Math.cos(b.h) * sd * (e.w / 2 + 0.35), z = b.z + Math.sin(b.h) * sd * (e.w / 2 + 0.35);
    // парапет не ставимо, якщо він перекрив би іншу вулицю (міст біля перехрестя)
    let clash = false; for (let t = -L / 2; t <= L / 2; t += 1) { const v = CITY.surf(x + Math.sin(b.h) * t, z + Math.cos(b.h) * t); if (v === 2 || v === 1) { clash = true; break; } }
    if (clash) continue;
    put(GEO.box, MAT.concrete, x, 0.45, z, b.h, 0.5, 0.9, L); put(GEO.box, MAT.snow, x, 0.95, z, b.h, 0.5, 0.12, L - 0.2, 0, 0, false);
    put(GEO.box, MAT.metal, x, 1.25, z, b.h, 0.08, 0.08, L);
    for (let t = -L / 2; t <= L / 2; t += 1.6) put(GEO.cyl6, MAT.metal, x + Math.sin(b.h) * t, 1.05, z + Math.cos(b.h) * t, 0, 0.06, 0.5, 0.06);
    addCol(obbC(x, z, 0.3, L / 2, b.h));
  }
}
// зупинки, білборди, припарковані авто вздовж вулиць
{
  const CC = ['#f2c230', '#d9dcdf', '#2b2b2b', '#a8322e', '#2a5da8', '#f4f4f4', '#5b6b4a', '#8d9399'];
  const busy = (x, z) => CITY.places.some(P => ['hq', 'wash', 'gas', 'hospital', 'market'].includes(P.k) && Math.hypot(P.ax - x, P.az - z) < 16) || CITY.bridges.some(b => Math.hypot(b.x - x, b.z - z) < 14);
  for (const [x, z, h] of CITY.parked) if (!busy(x, z)) parkedCar(x, z, h, pick(CC));
  for (const [x, z, ry] of CITY.stops) if (!busy(x, z)) busStop(x, z, ry);
  const ads = [['ПЕРЕВІР ЗІР', 'безкоштовно — шукай бус!', '#2f8fcf'], ['ГАРЯЧИЙ ЧАЙ', 'на кожній АЗС · 20 ₴', '#b8322b'], ['ЗИМОВІ ШИНИ', 'не ковзай на ожеледиці', '#2b2f36'], ['КОНЦЕРТ', 'на площі в суботу', '#6b4a8a'], ['ЯРМАРОК', 'мед · сало · вареники', '#c98a2b'], ['БЕРЕЖІТЬ ОЧІ', 'перевіряйте зір щороку', '#1f8a8a']];
  CITY.exits.forEach((e, k) => {
    // білборд на виїзді, обличчям до тих, хто їде з міста
    const x = e.x - e.dx * 28 + e.dz * 13, z = e.z - e.dz * 28 - e.dx * 13;
    billboard(x, z, Math.atan2(-e.dx, -e.dz), ...ads[k % ads.length]);
  });
}

// ліхтарі (світяться ввечері) і світлофори на перехрестях бульвару
const LAMPS = CITY.lamps;   // [x, z, ry] — ry: напрям до дороги
const TL_NODES = CITY.nodes.filter(n => n.light);
for (const n of TL_NODES) {
  // опорний напрям — перша вулиця вузла; група 0 — рух уздовж неї, група 1 — поперек
  const e0 = CITY.edges[n.edges[0]], q = CITY.at(e0.line, e0.a === n.id ? 3 : e0.len - 3);
  n.ref = Math.atan2(q.dx, q.dz);
  const fx = Math.sin(n.ref), fz = Math.cos(n.ref), rx = -fz, rz = fx, W = Math.max(...n.edges.map(i => CITY.edges[i].w)) / 2 + 1.6;
  for (const sg of [1, -1]) {
    const px = n.x + (fx + rx) * W * sg, pz = n.z + (fz + rz) * W * sg;
    put(GEO.cyl6, MAT.metal, px, 2.2, pz, 0, 0.16, 4.4, 0.16); addCircle(px, pz, 0.2);
    // голова для групи 0 (дивиться вздовж ref) і для групи 1
    for (const [hx, hz, R, G] of [[fx * sg, fz * sg, MAT.bulbR, MAT.bulbG], [rx * sg, rz * sg, MAT.bulbR2, MAT.bulbG2]]) {
      const ry = Math.atan2(hx, hz);
      put(GEO.box, MAT.dark, px + hx * 0.35, 4.6, pz + hz * 0.35, ry, 0.45, 1.3, 0.3);
      put(GEO.sph, R, px + hx * 0.52, 5.0, pz + hz * 0.52, ry, 0.26, 0.26, 0.1, 0, 0, false); put(GEO.sph, G, px + hx * 0.52, 4.25, pz + hz * 0.52, ry, 0.26, 0.26, 0.1, 0, 0, false);
    }
  }
}
{
  const n = LAMPS.length, Mx = new THREE.Matrix4(), R = new THREE.Matrix4();
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 6, 6), MAT.metal, n);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 1.6), MAT.metal, n);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 0.8), new THREE.MeshStandardMaterial({ color: '#d8dde2', emissive: '#ffd590', emissiveIntensity: 0 }), n);
  const poolM = new THREE.MeshBasicMaterial({ color: '#ffcf80', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: (() => { const [c, g] = cv(128, 128); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c); })() });
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolM, n);
  LAMPS.forEach(([x, z, ry], k) => {
    const sx = Math.sin(ry), sz = Math.cos(ry);   // кронштейн — до дороги
    R.makeRotationY(ry);
    pole.setMatrixAt(k, Mx.makeTranslation(x, 3, z));
    arm.setMatrixAt(k, Mx.makeTranslation(x + sx * 0.7, 5.95, z + sz * 0.7).multiply(R));
    head.setMatrixAt(k, Mx.makeTranslation(x + sx * 1.4, 5.85, z + sz * 1.4).multiply(R));
    pool.setMatrixAt(k, Mx.makeTranslation(x + sx * 2.5, 0.05, z + sz * 2.5));
    addCircle(x, z, 0.18);
  });
  pole.castShadow = true; pool.renderOrder = 2; pool.frustumCulled = pole.frustumCulled = head.frustumCulled = arm.frustumCulled = false;
  scene.add(pole, arm, head, pool);
  NIGHT.lampHead = head.material; NIGHT.pool = poolM;
}

// ---------------------------------------------------------------- за містом: пагорби, звивисті дороги, розвилки й окружна траса
const MAPW = 1300, CEDGE = 610;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function terrH(x, z) {
  const r = Math.hypot(x, z); if (r < 288) return 0;
  const k = sstep(288, 350, r) * (1 - sstep(610, 650, r));
  return k * (5.5 * Math.sin(x / 68 + 1) * Math.cos(z / 83 - 0.5) + 3 * Math.sin((x + z) / 47) + 1.4 * Math.cos(x / 29 - z / 23) + 4);
}
const CROADS = [], CSIGNS = [];
const ringPt = th => { const r = 425 + 42 * Math.sin(3 * th + 0.4) + 22 * Math.sin(5 * th + 1.3); return [Math.cos(th) * r, Math.sin(th) * r]; };
{
  const ring = []; for (let k = 0; k <= 300; k++) ring.push(ringPt(k / 300 * Math.PI * 2)); CROADS.push(ring);
  const bez = (a, b, c, d, n = 60) => { const o = []; for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; o.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]); } return o; };
  // виїзд з міста: пряма ділянка, далі — звивиста дорога до траси; на деяких — розвилка на дві
  const conn = (sx, sz, dx, dz, th, wig, fork) => {
    const a = [sx + dx * 70, sz + dz * 70], e = ringPt(th), L = Math.hypot(e[0] - a[0], e[1] - a[1]);
    const b = [a[0] + dx * L * 0.45 - dz * wig, a[1] + dz * L * 0.45 + dx * wig], c = [e[0] - Math.cos(th) * L * 0.4 + dz * wig, e[1] - Math.sin(th) * L * 0.4 - dx * wig];
    const path = [[sx, sz], ...bez(a, b, c, e)]; CROADS.push(path);
    CSIGNS.push([sx + dx * 40 - dz * 7, sz + dz * 40 + dx * 7, Math.atan2(dx, dz), 'ОКРУЖНА ТРАСА', fork ? 'розвилка попереду' : '']);
    if (fork != null) {   // розвилка
      const m = path[Math.floor(path.length * 0.45)], m2 = path[Math.floor(path.length * 0.45) + 3], e2 = ringPt(fork);
      const fx = m2[0] - m[0], fz = m2[1] - m[1], fl = Math.hypot(fx, fz), L2 = Math.hypot(e2[0] - m[0], e2[1] - m[1]);
      CROADS.push(bez(m, [m[0] + fx / fl * L2 * 0.4, m[1] + fz / fl * L2 * 0.4], [e2[0] - Math.cos(fork) * L2 * 0.35, e2[1] - Math.sin(fork) * L2 * 0.35], e2));
      CSIGNS.push([m[0] - fz / fl * 8, m[1] + fx / fl * 8, Math.atan2(fx, fz), '⤢ РОЗВИЛКА', 'обидві — на трасу']);
    }
  };
  // виїзди — продовження міських проспектів
  const FORK = [0.55, null, -0.5, null, 0.6, null], WIG = [60, -55, 45, -50, 50, -40], TH = [-0.3, 0.25, -0.2, 0.3, 0.15, -0.2];
  CITY.exits.forEach((e, k) => conn(e.x, e.z, e.dx, e.dz, e.th + TH[k], WIG[k], FORK[k] == null ? undefined : e.th + FORK[k]));
}
// сітка «асфальт за містом» (крок 2 м) — для зчеплення й щоб не садити дерева на дорогу
const RGN = MAPW / 2, RG = new Uint8Array(RGN * RGN);
const rgI = (x, z) => { const i = Math.floor((x + MAPW / 2) / 2), j = Math.floor((z + MAPW / 2) / 2); return i < 0 || j < 0 || i >= RGN || j >= RGN ? -1 : j * RGN + i; };
for (const pl of CROADS) for (let k = 1; k < pl.length; k++) {
  const [x0, z0] = pl[k - 1], [x1, z1] = pl[k], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0));
  for (let q = 0; q <= n; q++) { const x = x0 + (x1 - x0) * q / n, z = z0 + (z1 - z0) * q / n; for (let a = -6; a <= 6; a += 2) for (let b = -6; b <= 6; b += 2) if (a * a + b * b <= 36) { const id = rgI(x + a, z + b); if (id >= 0) RG[id] = Math.max(RG[id], a * a + b * b <= 22 ? 2 : 1); } }
}
const onCRoad = (x, z) => { const id = rgI(x, z); return id >= 0 && RG[id] === 2; };
// текстура заміської місцевості
const tpx = v => (v + MAPW / 2) / MAPW * 2048;
const [tC, tG] = cv(2048, 2048);
{
  const g = tG, s = 2048 / MAPW;
  g.fillStyle = '#d6dbd6'; g.fillRect(0, 0, 2048, 2048);
  for (let k = 0; k < 2600; k++) { g.fillStyle = srand() < 0.45 ? 'rgba(150,160,130,.16)' : 'rgba(255,255,255,.4)'; g.beginPath(); g.ellipse(sr(0, 2048), sr(0, 2048), sr(3, 24), sr(2, 10), sr(0, 3), 0, 7); g.fill(); }
  const stroke = (pl, w, col, dash) => { g.strokeStyle = col; g.lineWidth = w * s; g.lineJoin = g.lineCap = 'round'; g.setLineDash(dash || []); g.beginPath(); pl.forEach(([x, z], k) => k ? g.lineTo(tpx(x), tpx(z)) : g.moveTo(tpx(x), tpx(z))); g.stroke(); g.setLineDash([]); };
  for (const pl of CROADS) stroke(pl, 13, '#e9ecee');
  for (const pl of CROADS) stroke(pl, 9.2, '#4b4f55');
  for (const pl of CROADS) stroke(pl, 7.8, 'rgba(255,255,255,.55)');
  for (const pl of CROADS) stroke(pl, 7.2, '#4f5359');
  for (const pl of CROADS) stroke(pl, 0.35, 'rgba(240,242,244,.9)', [5 * s, 5 * s]);
  // ті самі дороги — на землі міста (виїзди)
  const gs = 2048 / WORLD, gstroke = (pl, w, col, dash) => { gG.strokeStyle = col; gG.lineWidth = w * gs; gG.lineJoin = gG.lineCap = 'round'; gG.setLineDash(dash || []); gG.beginPath(); pl.forEach(([x, z], k) => k ? gG.lineTo(gpx(x), gpx(z)) : gG.moveTo(gpx(x), gpx(z))); gG.stroke(); gG.setLineDash([]); };
  for (const pl of CROADS.slice(1)) { const p2 = pl.slice(0, 14); gstroke(p2, 13, '#e9ecee'); gstroke(p2, 9.2, '#4b4f55'); gstroke(p2, 0.35, 'rgba(240,242,244,.9)', [5 * gs, 5 * gs]); }
  groundTex.needsUpdate = true;
}
const terrTex = tex(tC); terrTex.anisotropy = 8;
{
  const seg = 216, geo = new THREE.PlaneGeometry(MAPW, MAPW, seg, seg); geo.rotateX(-Math.PI / 2);
  const P = geo.attributes.position;
  for (let k = 0; k < P.count; k++) { const x = P.getX(k), z = P.getZ(k), h = terrH(x, z); P.setY(k, h > 0 ? h : (Math.hypot(x, z) < 288 ? -0.04 : h)); }
  geo.computeVertexNormals();
  const terr = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: terrTex, roughness: 0.95 })); terr.receiveShadow = true; scene.add(terr);
}
// дерева, хутори й знаки за містом (на висоті пагорба)
const nearCRoad = (x, z, m) => { for (let a = -m; a <= m; a += 2) for (let b = -m; b <= m; b += 2) { const id = rgI(x + a, z + b); if (id >= 0 && RG[id]) return true; } return false; };
for (let k = 0; k < 900; k++) {
  const x = sr(-CEDGE, CEDGE), z = sr(-CEDGE, CEDGE), r = Math.hypot(x, z); if (r < 292 || Math.max(Math.abs(x), Math.abs(z)) > CEDGE - 5) continue;
  if (nearCRoad(x, z, 8)) continue;
  PUT_Y.v = terrH(x, z) - 0.2; (srand() < 0.62 ? fir : bareTree)(x, z, sr(0.8, 1.25)); PUT_Y.v = 0;
}
for (let k = 0; k < 16; k++) {
  const th = k / 16 * Math.PI * 2 + sr(-.1, .1), [rx, rz] = ringPt(th), o = srand() < 0.5 ? 1 : -1, x = rx + Math.cos(th) * 20 * o, z = rz + Math.sin(th) * 20 * o;
  if (nearCRoad(x, z, 6)) continue;
  PUT_Y.v = terrH(x, z) - 0.3; house(x, z, -th + Math.PI / 2); PUT_Y.v = 0; addBox(x, z, 9, 9);
}
for (const [x, z, ry, t, sub] of CSIGNS) {
  const h = terrH(x, z); put(GEO.cyl6, MAT.metal, x, h + 1.4, z, 0, 0.12, 2.8, 0.12); addCircle(x, z, 0.2);
  const sg = sign(t, 6, 1.4, '#1f6f3a', '#ffffff', sub); sg.position.set(x, h + 3.3, z); sg.rotation.y = ry + Math.PI; sg.material.side = THREE.DoubleSide; scene.add(sg);
}
flushBatch();
// просторова сітка для перешкод (швидкі зіткнення)
const COLG = new Map(), COLC = 16;
for (const c of colliders) {
  const R = c.r || (c.o ? Math.hypot(c.hw, c.hd) : 0), x0 = R ? c.cx - R : c.x0, x1 = R ? c.cx + R : c.x1, z0 = R ? c.cz - R : c.z0, z1 = R ? c.cz + R : c.z1;
  for (let i = Math.floor((x0 - 4) / COLC); i <= Math.floor((x1 + 4) / COLC); i++) for (let j = Math.floor((z0 - 4) / COLC); j <= Math.floor((z1 + 4) / COLC); j++) { const key = i * 10007 + j; let L = COLG.get(key); if (!L) COLG.set(key, L = []); L.push(c); }
}
const NO_COL = [];
const colNear = (x, z) => COLG.get(Math.floor(x / COLC) * 10007 + Math.floor(z / COLC)) || NO_COL;

// дим із димарів — легкі частинки
const SMOKE_N = 260, smokeGeo = new THREE.BufferGeometry(), smokePos = new Float32Array(SMOKE_N * 3), smokeAge = new Float32Array(SMOKE_N);
const smokeSrc = []; for (let k = 0; k < SMOKE_N; k++) { const c = CHIMNEYS[k % CHIMNEYS.length]; smokeSrc.push(c); smokeAge[k] = Math.random() * 6; }
smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({ color: '#dfe3e6', size: 1.6, transparent: true, opacity: .45, depthWrite: false }));
smoke.frustumCulled = false; scene.add(smoke);
function updateSmoke(dt, t) {
  for (let k = 0; k < SMOKE_N; k++) {
    const c = smokeSrc[k], big = c[3] || 1; smokeAge[k] += dt; if (smokeAge[k] > 6) smokeAge[k] -= 6;
    const a = smokeAge[k];
    smokePos[k * 3] = c[0] + a * 0.5 * big + Math.sin(a * 1.5 + k) * 0.3 * big; smokePos[k * 3 + 1] = c[1] + a * 1.1 * big; smokePos[k * 3 + 2] = c[2] + a * 0.3 * big;
  }
  smokeGeo.attributes.position.needsUpdate = true;
  for (const b of MILL) b.rotation.z -= dt * 0.6;
}

// ---------------------------------------------------------------- van
const V = buildVan();
scene.add(V.grp);
V.tail = V.hl.filter(m => m.name === 'TailLight');
const VAN_LIGHTS = { V, spot: new THREE.SpotLight('#fff2d6', 0, 55, 0.62, 0.55, 1.2) };   // фари свого буса
VAN_LIGHTS.spot.position.set(0, 1.0, 2.9); VAN_LIGHTS.spot.target.position.set(0, 0, 16); V.grp.add(VAN_LIGHTS.spot, VAN_LIGHTS.spot.target);
// старт — на вулиці перед офісом, уздовж дороги
const SPAWN = (() => { const P = PLACE.hq, tx = Math.sin(P.ry), tz = Math.cos(P.ry); return { x: P.rx - tx * P.w / 4, z: P.rz - tz * P.w / 4, h: P.rh }; })();
const van = { pos: new THREE.Vector3(SPAWN.x, 0, SPAWN.z), h: SPAWN.h, speed: 0, vx: 0, vz: 0, yaw: 0, steer: 0, dirt: 0.1, wheelA: 0, locked: true, pitch: 0, pitchV: 0, roll: 0, rollV: 0, ax: 0, slip: 0, fuel: 1 };
const fwd = () => new THREE.Vector3(Math.sin(van.h), 0, Math.cos(van.h));
const rightV = () => new THREE.Vector3(-Math.cos(van.h), 0, Math.sin(van.h));

// ---------------------------------------------------------------- pedestrians
const NAMES = ['Олена', 'Петро', 'Марія', 'Іван', 'Галина', 'Василь', 'Оксана', 'Микола', 'Наталія', 'Степан', 'Ганна', 'Богдан', 'Ярослава', 'Тарас', 'Людмила', 'Орест', 'Зоряна', 'Михайло', 'Христина', 'Роман'];
const COATS = ['#2f4b7c', '#a23b3b', '#3b6b4a', '#6b4a8a', '#c98a2b', '#2b2b2b', '#7d8b96', '#b85c8a', '#355c7d'];
const SKIN = ['#f1c9a5', '#e0b08a', '#c68e62'];
function bubbleTex(sym, bg) {
  const [c, g] = cv(128, 128);
  g.fillStyle = bg; g.beginPath(); g.arc(64, 56, 48, 0, 7); g.fill();
  g.beginPath(); g.moveTo(50, 96); g.lineTo(64, 122); g.lineTo(78, 96); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke();
  g.beginPath(); g.arc(64, 56, 48, 0, 7); g.stroke();
  if (sym === 'glasses') { glasses(g, 64, 50, 30, 0, '#fff', 7, true); g.fillStyle = '#fff'; g.font = `900 34px ${FONT}`; g.textAlign = 'center'; g.fillText('?', 64, 94 - 8); }
  else { g.fillStyle = '#fff'; g.font = `900 60px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sym, 64, 58); }
  return tex(c);
}
const bubbleMat = new THREE.SpriteMaterial({ map: bubbleTex('glasses', '#5cb3e6'), depthTest: false });
const peds = [];
const PED_SRC = ['PedA', 'PedB'].map(n => MODELS.getObjectByName(n));
const PANTS = ['#2a2d33', '#3b3f4a', '#4a3f35', '#23272d', '#33405a'];
const HAIR = ['#4a3426', '#2b2018', '#8a6a45', '#bdb8ae', '#6b4a30'];
const spick = a => a[Math.floor(srand() * a.length)];
function makePed(i, j) {
  const k = srand() < 0.5 ? 0 : 1, name = k ? 'PedB' : 'PedA';
  const g = PED_SRC[k].clone(true); g.position.set(0, 0, 0);
  const mats = {};
  const col = { Coat: spick(COATS), Hat: spick(COATS), Scarf: spick(['#c98a2b', '#a23b3b', '#e7e1d6', '#3b6b4a', '#5cb3e6', '#6b4a8a']), Pants: spick(PANTS), Hair: spick(HAIR), Skin: spick(SKIN) };
  g.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const n = o.material.name;
    if (col[n]) { if (!mats[n]) { mats[n] = o.material.clone(); mats[n].color.set(col[n]); } o.material = mats[n]; }
  });
  g.scale.setScalar(sr(0.93, 1.06));
  const legs = [g.getObjectByName(name + '_LegL'), g.getObjectByName(name + '_LegR')];
  const arms = [g.getObjectByName(name + '_ArmL'), g.getObjectByName(name + '_ArmR')];
  const bub = new THREE.Sprite(bubbleMat); bub.scale.set(1.2, 1.2, 1); bub.position.y = 2.75; bub.visible = false; g.add(bub);
  scene.add(g);
  const p = { g, mats, legs, arms, bub, i, j, lo: sr(-0.6, 0.6), s: srand() * CITY.routes[j].len, dir: srand() < .5 ? 1 : -1, sp: sr(1.1, 1.6), state: 'walk', flagged: false, phase: srand() * 6, cust: null, cool: 0, dodge: 0 };
  peds.push(p); placePed(p, 0); return p;
}
// пішохід ходить своїм тротуаром туди-назад (p.j — маршрут, p.i — район)
function rectPos(p) {
  const R = CITY.routes[p.j] || CITY.routes[0], L = R.len;
  if (p.s > L) { p.s = Math.max(0, 2 * L - p.s); p.dir = -1; } else if (p.s < 0) { p.s = Math.min(L, -p.s); p.dir = 1; }
  const q = CITY.at(R, p.s);
  return { x: q.x - q.dz * p.lo, z: q.z + q.dx * p.lo, dx: q.dx * p.dir, dz: q.dz * p.dir };
}
// маршрути біля точки: щоб відправити людей до місця події чи завдання
function routesNear(x, z, d, vill) {
  const out = []; let best = 0, bd = 1e9;
  CITY.routes.forEach((r, k) => {
    if (vill != null && isVillage(r.zone) !== vill) return;
    let m = 1e9; for (let q = 0; q < r.pts.length; q += 2) m = Math.min(m, Math.hypot(r.pts[q][0] - x, r.pts[q][1] - z));
    if (m < d) out.push(k); if (m < bd) { bd = m; best = k; }
  });
  return out.length ? out : [best];
}
function sendPed(p, j) { p.j = j; p.i = CITY.routes[j].zone; p.s = Math.random() * CITY.routes[j].len; placePed(p); }
function placePed(p) { const r = rectPos(p); p.g.position.set(r.x, 0, r.z); p.g.rotation.y = Math.atan2(r.dx, r.dz); }
for (let k = 0; k < 84; k++) {
  let j; do { j = Math.floor(srand() * CITY.routes.length); } while (isVillage(CITY.routes[j].zone) && srand() < .35);
  makePed(CITY.routes[j].zone, j);
}
// особливі клієнти: бабуся (ходить повільно), бізнесмен (поспішає, дає чайові), дитина (лише яскрава оправа), блогерка (приводить людей)
const CTYPE = ['normal', 'granny', 'biz', 'child', 'blogger'];
const BUB = { normal: bubbleMat, granny: new THREE.SpriteMaterial({ map: bubbleTex('👵', '#d0679c'), depthTest: false }), biz: new THREE.SpriteMaterial({ map: bubbleTex('💼', '#2f3b48'), depthTest: false }), child: new THREE.SpriteMaterial({ map: bubbleTex('🧒', '#f0a020'), depthTest: false }), blogger: new THREE.SpriteMaterial({ map: bubbleTex('📱', '#8a5cd6'), depthTest: false }) };
const CT_TAG = { granny: '👵 Бабуся — ходить повільно, але розкаже всім подругам', biz: '💼 Бізнесмен — поспішає, за якість дає щедрі чайові', child: '🧒 Дитина — окуляри мають витримати перерву в школі', blogger: '📱 Блогерка — за ідеальну роботу приведе підписників' };
function pedLook(p, type) {
  if (p.look === type) return; p.look = type;
  if (!p.base) p.base = { sc: p.g.scale.x, hair: p.mats.Hair && p.mats.Hair.color.getHex(), coat: p.mats.Coat && p.mats.Coat.color.getHex() };
  const b = p.base;
  p.g.scale.setScalar(b.sc * (type === 'child' ? 0.66 : type === 'granny' ? 0.95 : 1));
  if (p.mats.Hair) p.mats.Hair.color.setHex(type === 'granny' ? 0xdcd8d0 : b.hair);
  if (p.mats.Coat) p.mats.Coat.color.setHex(type === 'biz' ? 0x23272e : b.coat);
  p.bub.material = BUB[type] || bubbleMat; const bs = type === 'child' ? 1.75 : 1.2; p.bub.scale.set(bs, bs, 1);
}
// клієнт: зір кожного ока окремо, діагноз, зовнішність (підказка до оправи й лінз)
const NAMES_F = NAMES.filter((_, k) => k % 2 === 0), NAMES_M = NAMES.filter((_, k) => k % 2 === 1);
const PERSONA = [
  { w: 3, g: 0, look: 'Охайний, у сорочці й краватці, з ноутбуком під пахвою. Каже, що працює в офісі', f: 'classic', l: 'blue' },
  { w: 2, g: 'f', look: 'Яскраво-руде волосся, кольоровий шарф, яскравий манікюр', f: 'bright', l: 'blue' },
  { w: 2, g: 'm', look: 'Неохайний, у старій потертій куртці, черевики в болоті, рахує дрібні монети', f: 'classic', l: 'basic', poor: 1 },
  { w: 2, g: 'f', look: 'Студентка з навушниками, на телефоні купа кольорових наліпок', f: 'bright', l: 'basic', young: 1 },
  { w: 2, g: 'm', look: 'Таксист у шкіряній куртці, крутить у руці ключі від авто', f: 'classic', l: 'photo' },
  { w: 1.5, g: 0, look: 'Засмаглий турист з великим рюкзаком — щойно з гір', f: 'sun', l: 'photo' },
  { w: 1.5, g: 'm', look: 'Підтягнутий, у спортивному костюмі, під пахвою м’яч', f: 'sport', l: 'poly', young: 1 },
  { w: 1.2, g: 'f', look: 'Елегантна пані в дизайнерському пальті, дорога сумочка, парфуми на весь бус', f: 'premium', l: 'thin' },
  { w: 2, g: 'm', look: 'Літній чоловік із газетою під пахвою, старі дідові окуляри вже не допомагають', f: 'classic', l: 'prog', old: 1 },
  { w: 1, g: 0, look: 'Носить старі окуляри з дуже товстими й важкими скельцями', f: 'classic', l: 'thin', strong: 1 },
  // спортсмени — спортивна оправа
  { w: 1.6, g: 'f', look: 'Бігунка в термокофті й кросівках, на руці фітнес-браслет: «Бігаю щоранку, окуляри злітають»', f: 'sport', l: 'poly', young: 1 },
  { w: 1.3, g: 'm', look: 'Велосипедист у шоломі й яскравій куртці: «Намотую по 30 км щодня»', f: 'sport', l: 'photo', young: 1 },
  { w: 1.2, g: 'm', look: 'Хокеїст із ключкою на плечі, на брові свіжий пластир', f: 'sport', l: 'poly', young: 1 },
  { w: 1, g: 'f', look: 'Тренерка з футбольним м’ячем і свистком на шиї', f: 'sport', l: 'poly' },
  // засліплює сонце — сонцезахисні
  { w: 1.6, g: 'f', look: 'Примружується навіть зараз: «Вдень сонце від снігу так сліпить, що аж сльози»', f: 'sun', l: 'photo' },
  { w: 1.3, g: 'm', look: 'Рибалка в камуфляжі з ящиком: «На льоду сонце б’є в очі — нічого не бачу»', f: 'sun', l: 'photo' },
  { w: 1.2, g: 'f', look: 'Лижниця з лижами на плечі, обличчя аж обгоріло на сонці', f: 'sun', l: 'poly', young: 1 },
  { w: 1.2, g: 'm', look: 'Далекобійник: «Вдень за кермом сонце сліпить у лобове скло»', f: 'sun', l: 'photo' },
  // багатії — все найдорожче
  { w: 1.3, g: 'm', look: 'Бізнесмен у кашеміровому пальті, біля нього чекає водій: «Давайте найдорожче, що у вас є!»', lux: 1 },
  { w: 1, g: 'f', look: 'Власниця мережі салонів, діамантові сережки: «Мені тільки найкраще й найдорожче»', lux: 1 },
];
// «все найдорожче»: найдорожча оправа й лінзи, які є в асортименті
const luxF = () => FRAMES.filter(owned).sort((a, b) => b.price - a.price)[0].id;
const luxL = () => LENSES.filter(owned).sort((a, b) => b.price - a.price)[0].id;
const TYPE_LOOK = {
  granny: { look: 'Бабуся в хустці з торбинкою, тримає лист від онука на витягнутій руці', f: ['classic', 'bright'], l: 'prog' },
  biz: { look: 'Дорогий костюм, весь час дивиться то на годинник, то в таблиці в телефоні. «Мені — все найдорожче»', lux: 1 },
  child: { look: 'Дитина з рюкзаком, обклеєним супергероями, не може всидіти на місці', f: ['kids', 'bright'], l: 'poly' },
  blogger: { look: 'Дівчина з кільцевою лампою і телефоном — знімає все на відео', f: ['bright', 'premium'], l: 'blue' },
};
function eyes(c) {
  // друге око часто трохи відрізняється — інколи помітно (анізометропія)
  const r = Math.random(), diff = c.d === 0 ? 0 : r < 0.3 ? 0 : r < 0.64 ? 0.5 : r < 0.82 ? 1 : r < 0.91 ? 1.5 : r < 0.97 ? 2 : 2.5;
  const sg = Math.random() < 0.5 ? 1 : -1;
  c.dR = c.d; c.dL = Math.max(-6, Math.min(6, c.d + sg * diff));
  if (Math.sign(c.dL) !== Math.sign(c.dR) && c.dR !== 0) c.dL = Math.max(-6, Math.min(6, c.d - sg * diff));   // обидва ока в один бік
  if (Math.random() < 0.5) [c.dR, c.dL] = [c.dL, c.dR];
  c.d = (c.dR + c.dL) / 2;
  c.dx = [];
  if (c.d < 0) c.dx.push('Міопія'); else if (c.d > 0) c.dx.push('Гіперметропія');
  if (c.d > 0 && c.age >= 45) c.dx.push('Пресбіопія');
  if (Math.abs(c.dR - c.dL) >= 1) c.dx.push('Анізометропія');
  return c;
}
function newCustomer(force) {
  const r = Math.random() * (holOf(S.day) ? 0.72 : 1), type = force || (r < 0.12 ? 'granny' : r < 0.22 ? 'biz' : r < 0.31 ? 'child' : r < 0.37 ? 'blogger' : 'normal');
  const c = baseCustomer(type === 'normal' ? null : type); c.type = type;
  if (type === 'granny') Object.assign(c, { name: pick(['баба Галя', 'баба Ніна', 'бабуся Оля', 'баба Марта', 'бабуся Віра']), age: Math.floor(rand(72, 89)), d: pick([1.5, 2, 2.5, 3, 3.5]), complaint: pick(['Онучок прислав листа, а я букв не розберу', 'Хочу сама читати газету, без дідових окулярів', 'Квасолю від камінчиків не відрізню']) });
  if (type === 'biz') Object.assign(c, { name: pick(['Аркадій', 'Віктор', 'Едуард', 'Ростислав']), age: Math.floor(rand(30, 52)), complaint: pick(['Тільки швидко — у мене нарада через пів години!', 'Цифри в таблицях розпливаються, а в мене звіт']) });
  if (type === 'child') Object.assign(c, { name: pick(['Марко', 'Соломійка', 'Даринка', 'Назарчик', 'Злата']), age: Math.floor(rand(6, 12)), d: -pick([0.5, 1, 1.5, 2]), complaint: pick(['Мама каже, що я мружусь на дошку в школі', 'Не бачу м’ячик, коли він далеко']) });
  if (type === 'blogger') Object.assign(c, { name: pick(['Аліна', 'Віка', 'Мирослава']), age: Math.floor(rand(18, 30)), complaint: 'Зніму про вас відео для підписників! Але спершу — зір 😉' });
  if (type === 'biz' && c.d === 0) c.d = -pick([0.5, 1, 1.5]);
  if (type !== 'granny' && Math.random() < 0.13) c.rush = Math.round(rand(40, 60));   // дуже поспішає: на всю перевірку є лише стільки секунд
  return eyes(c);
}
function baseCustomer(type) {
  let pe;
  const okF = id => frameOn(id), okL = id => owned(LENSES.find(x => x.id === id));
  if (type && TYPE_LOOK[type] && TYPE_LOOK[type].lux) pe = { look: TYPE_LOOK[type].look, f: luxF(), l: luxL(), lux: 1 };
  else if (type && TYPE_LOOK[type]) { const t = TYPE_LOOK[type], fs = t.f.filter(okF); pe = { look: t.look, f: fs.length ? pick(fs) : (type === 'biz' ? 'classic' : 'bright'), l: okL(t.l) ? t.l : (type === 'biz' || type === 'blogger' ? 'blue' : 'basic') }; }
  else {
    // клієнтам потрібне лише те, що вже є в асортименті (купиш нове — прийдуть і такі клієнти)
    const PS = PERSONA.filter(x => x.lux || (okF(x.f) && okL(x.l)));
    let w = Math.random() * PS.reduce((a, x) => a + x.w, 0); pe = PS[0];
    for (const x of PS) { w -= x.w; if (w <= 0) { pe = x; break; } }
    if (pe.lux) pe = { ...pe, f: luxF(), l: luxL() };
    if (S.wx === 'clear' && pe.f === 'classic' && !pe.poor && okF('sun') && okL('photo') && Math.random() < 0.15) pe = PERSONA[5];
  }
  let d = Math.random() < 0.1 ? 0 : (Math.random() < 0.65 ? -pick([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]) : pick([0.5, 1, 1.5, 2, 2.5, 3]));
  let age = d > 0 ? Math.floor(rand(45, 82)) : Math.floor(rand(16, 70));
  if (pe.old) { d = pick([1, 1.5, 2, 2.5, 3]); age = Math.floor(rand(55, 80)); }
  if (pe.young) { age = Math.floor(rand(16, 30)); if (d > 0) d = -d; }
  if (pe.strong) d = pick([-5, -4.5, -4, 3.5, 4]);
  if (pe.l === 'prog' && d <= 0 && !pe.lux) d = pick([1, 1.5, 2]);
  if (pe.l === 'prog' && age < 50 && !pe.lux) age = Math.floor(rand(55, 78));
  if (d > 0 && age < 45 && !type) age = Math.floor(rand(45, 75));
  const complaint = d === 0 ? pick(['Та я просто хочу перевірити зір, раз безкоштовно!', 'Давно не перевірялась, цікаво ж']) :
    d < 0 ? pick(['Не бачу номер маршрутки, поки вона не під’їде', 'Дорожні знаки розмиваються вдалині', 'Знайомих на вулиці не впізнаю здалеку', 'Телевізор дивлюсь — все пливе']) :
      pick(['Не можу прочитати дрібний шрифт на ліках', 'Телефон тримаю на витягнутій руці', 'Газету читати важко — букви стрибають', 'Нитку в голку не вставлю']);
  const name = pick(pe.g === 'f' ? NAMES_F : pe.g === 'm' ? NAMES_M : NAMES);
  return { name, age, d, pref: pe.f, lens: pe.l, look: pe.look, poor: !!pe.poor, lux: !!pe.lux, complaint, noBuy: Math.random() < 0.07 };
}
function flag(p, on) {
  p.flagged = on; p.bub.visible = on; if (on && !p.cust) p.cust = newCustomer(); if (!on) { p.cust = null; p.task = 0; }
  pedLook(p, on ? p.cust.type || 'normal' : 'normal');
  if (on && p.cust.type === 'biz' && !p.cust.until) p.cust.until = S.time + 55;
}

// ---------------------------------------------------------------- traffic
const traffic = [];
function carModel(color, kind) {
  const g = MODELS.getObjectByName(kind).clone(true); g.position.set(0, 0, 0);
  let paint = null; const wheels = [];
  g.traverse(o => {
    if (o.isMesh && o.material.name === 'Paint') { paint = paint || o.material.clone(); paint.color.set(color); o.material = paint; }
    if (/^(Sedan|Hatch)_W\d-?1$/.test(o.name)) wheels.push(o);
  });
  g.userData.wheels = wheels; scene.add(g); return g;
}
const CARCOL = ['#f2c230', '#d9dcdf', '#2b2b2b', '#a8322e', '#2a5da8', '#f4f4f4', '#5b6b4a', '#8d9399', '#f2c230', '#3c3c44'];
// машини їздять графом вулиць: ребро e, напрям dir (+1 — вздовж точок ребра), відстань s; на вузлах звертають куди випаде
const ED = CITY.edges, ND = CITY.nodes;
for (const e of ED) if (e.name === 'Кільце на площі') e.oneway = -1;   // по колу — проти годинникової стрілки
const TRAF_E = ED.filter(e => e.type === 'asph' && e.len > 15).map(e => e.id);
function nextEdge(nodeId, from, dirt) {
  const n = ND[nodeId]; if (!n || n.end) return null;
  const c = n.edges.filter(id => {
    if (id === from) return false; const e = ED[id];
    if (!dirt && e.type !== 'asph') return false;
    const dir = e.a === nodeId ? 1 : -1; return !e.oneway || e.oneway === dir;
  });
  if (!c.length) return null;
  const id = pick(c); return { e: id, dir: ED[id].a === nodeId ? 1 : -1 };
}
// просунути по графу на ds (з поворотами на вузлах); повертає false, якщо доїхали до глухого кінця
function graphMove(c, ds, dirt) {
  c.s += c.dir * ds;
  for (let guard = 0; guard < 4; guard++) {
    const e = ED[c.e];
    if (c.s >= 0 && c.s <= e.len) return true;
    const over = c.s > e.len ? c.s - e.len : -c.s, node = c.s > e.len ? e.b : e.a;
    const nx = nextEdge(node, c.e, dirt);
    if (!nx) { c.dir *= -1; c.s = Math.max(0, Math.min(e.len, c.s)); return false; }
    c.e = nx.e; c.dir = nx.dir; c.s = nx.dir > 0 ? over : ED[nx.e].len - over;
  }
  return true;
}
// найближча точка графа до (x, z)
function nearEdge(x, z, asphOnly) {
  let best = null, bd = 1e9;
  for (const e of ED) {
    if (asphOnly && e.type !== 'asph') continue;
    for (let k = 0; k < e.pts.length; k++) { const d = (e.pts[k][0] - x) ** 2 + (e.pts[k][1] - z) ** 2; if (d < bd) { bd = d; best = { e: e.id, s: e.cum[k] }; } }
  }
  best.d = Math.sqrt(bd); return best;
}
for (let k = 0; k < 30; k++) {
  const e = ED[pick(TRAF_E)], dir = e.oneway || (Math.random() < .5 ? 1 : -1);
  const c = { g: carModel(CARCOL[k % CARCOL.length], k % 3 ? 'Sedan' : 'Hatch'), e: e.id, dir, s: rand(2, e.len - 2), sp: rand(7, 11), cur: 0, stun: 0 };
  const q = carPose(c); c.g.position.set(q.x, 0, q.z); c.g.rotation.y = q.h; traffic.push(c);
}
// світлофори: 0–9 с зелене для групи 0 (вздовж опорної вулиці), 10–19 — для групи 1, між ними секунда «всім червоне»
const TL = { ph: -1 };
function tlGreen(grp, t) { const c = t % 20; return grp === 0 ? c < 9 : c >= 10 && c < 19; }
function updateTLights(t) {
  const c = Math.floor(t % 20), ph = c < 9 ? 0 : c < 10 ? 1 : c < 19 ? 2 : 3;
  if (ph === TL.ph) return; TL.ph = ph;
  MAT.bulbG.emissiveIntensity = ph === 0 ? 2.5 : 0; MAT.bulbR.emissiveIntensity = ph === 0 ? 0 : 2.5;
  MAT.bulbG2.emissiveIntensity = ph === 2 ? 2.5 : 0; MAT.bulbR2.emissiveIntensity = ph === 2 ? 0 : 2.5;
}
function carPose(c) {
  // правосторонній рух: смуга праворуч від напрямку руху
  const e = ED[c.e], q = CITY.at(e.line, c.s), tx = q.dx * c.dir, tz = q.dz * c.dir, lane = e.w / 4;
  return { x: q.x - tz * lane, z: q.z + tx * lane, h: Math.atan2(tx, tz) };
}
const angLerp = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

// ---------------------------------------------------------------- particles & snow
const partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const parts = [];
for (let k = 0; k < 260; k++) { const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true })); m.visible = false; scene.add(m); parts.push({ m, v: new THREE.Vector3(), life: 0, max: 1, grav: 9 }); }
let partI = 0;
function spawn(pos, vel, color, life = 1, size = 1, grav = 9) {
  const p = parts[partI = (partI + 1) % parts.length];
  p.m.position.copy(pos); p.v.copy(vel); p.m.material.color.set(color); p.life = p.max = life; p.grav = grav; p.m.scale.setScalar(size); p.m.visible = true;
}
// м'який дим (вихлоп, шини, пил): спрайти, що ростуть і тануть
const puffTex = (() => { const [c, g] = cv(64, 64); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.45, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
const puffs = [];
for (let k = 0; k < 160; k++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); m.visible = false; scene.add(m); puffs.push({ m, v: new THREE.Vector3(), life: 0, max: 1, s0: 1, s1: 2, a: 0.5 }); }
let puffI = 0;
function puff(pos, vel, color, life = 1.5, s0 = 0.5, s1 = 2.5, a = 0.5) {
  const p = puffs[puffI = (puffI + 1) % puffs.length];
  p.m.position.copy(pos); p.v.copy(vel); p.m.material.color.set(color); p.life = p.max = life; p.s0 = s0; p.s1 = s1; p.a = a; p.m.visible = true; p.m.material.rotation = Math.random() * 6;
}
function updatePuffs(dt) {
  for (const p of puffs) if (p.life > 0) {
    p.life -= dt; const f = 1 - p.life / p.max;
    p.m.position.addScaledVector(p.v, dt); p.v.multiplyScalar(Math.exp(-dt * 1.5)); p.v.y += dt * 0.4;
    p.m.scale.setScalar(p.s0 + (p.s1 - p.s0) * Math.sqrt(f)); p.m.material.opacity = p.a * Math.min(1, f * 6) * (1 - f);
    if (p.life <= 0) p.m.visible = false;
  }
}
function burst(pos, colors, n, spd, up, grav = 9, size = 1, life = 1.2) {
  for (let k = 0; k < n; k++) spawn(pos, new THREE.Vector3(rand(-spd, spd), rand(up * .5, up), rand(-spd, spd)), pick(colors), rand(life * .6, life), size * rand(.7, 1.4), grav);
}
const SNOW_N = 1800, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW_N * 3);
for (let k = 0; k < SNOW_N; k++) { snowPos[k * 3] = rand(-60, 60); snowPos[k * 3 + 1] = rand(0, 40); snowPos[k * 3 + 2] = rand(-60, 60); }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.22, transparent: true, opacity: .85, depthWrite: false }));
snow.frustumCulled = false; scene.add(snow);

// ---------------------------------------------------------------- погода і вечір
// Погоду на день обирає хост (або гра в соло). grip — зчеплення з дорогою.
const WX = {
  snow:  { ic: '❄️', name: 'сніжок', grip: 0.93, sky: '#d3dce4', sun: 1.7, fall: 1, pc: '#ffffff', ps: 0.22, pv: true },
  clear: { ic: '☀️', name: 'ясно й морозно', grip: 1, sky: '#cfe2f3', sun: 2.1, fall: 0, pv: false },
  rain:  { ic: '🌧', name: 'мокрий сніг з дощем', grip: 0.8, sky: '#9eabb7', sun: 0.95, fall: 7, pc: '#b9d3e8', ps: 0.13, pv: true },
  ice:   { ic: '🧊', name: 'ожеледиця', grip: 0.58, sky: '#dbe6ee', sun: 1.5, fall: 0, pv: false },
  fog:   { ic: '🌫', name: 'густий туман', grip: 0.9, sky: '#c3cacf', sun: 0.75, fall: 0, pv: false, fog: [8, 70] },
  storm: { ic: '🌨', name: 'хуртовина', grip: 0.74, sky: '#bcc6cf', sun: 0.7, fall: 2.4, pc: '#ffffff', ps: 0.3, pv: true, fog: [14, 105], wind: 7 },
};
const WX_TIP = { snow: 'Легкий сніжок — гарний день для роботи', clear: 'Ясно й морозно — дороги сухі', rain: 'Мокрий сніг з дощем — на дорозі слизько, гальмуй раніше', ice: 'Ожеледиця! Бус ковзає — повертай плавно і не жени', fog: 'Густий туман — ввімкни увагу: машини й люди з’являються раптово', storm: 'Хуртовина! Сніг стіною, видно погано — їдь обережно' };
function wxForDay(d) { return d === 1 ? 'snow' : pick(['snow', 'clear', 'rain', 'ice', 'snow', 'fog', 'storm', 'clear']); }
const carLights = [];
MODELS.traverse(o => { if (o.isMesh && (o.material.name === 'HeadLight' || o.material.name === 'TailLight') && !carLights.includes(o.material)) { o.material.userData.base = o.material.emissiveIntensity; carLights.push(o.material); } });
const skyCol = new THREE.Color(), NIGHT_SKY = new THREE.Color('#141c2a'), hemi = scene.children.find(o => o.isHemisphereLight);
function applyWeather() {
  const w = WX[S.wx] || WX.snow;
  snow.visible = w.pv; if (w.pv) { snow.material.color.set(w.pc); snow.material.size = w.ps; }
  const fg = w.fog || (S.wx === 'snow' ? [50, 200] : S.wx === 'rain' ? [40, 180] : [70, 240]); scene.fog.near = fg[0]; scene.fog.far = fg[1];
  // мокра дорога блищить, як дзеркало
  ground.material.roughness = S.wx === 'rain' ? 0.38 : S.wx === 'ice' ? 0.5 : 0.95; ground.material.metalness = S.wx === 'rain' ? 0.25 : S.wx === 'ice' ? 0.15 : 0;
  NIGHT.k = -1;
}
// 0 — день, 1 — ніч: вечоріє в останній третині робочого дня
function duskK() { if (S.mode === 'title') return 0; const f = S.time / dayLen(S.day); return Math.max(0, Math.min(1, (f - 0.6) / 0.35)); }
function updateLight() {
  const k = Math.round(duskK() * 100) / 100, w = WX[S.wx] || WX.snow;
  if (k === NIGHT.k) return; NIGHT.k = k;
  skyCol.set(w.sky).lerp(NIGHT_SKY, k); scene.background.copy(skyCol); scene.fog.color.copy(skyCol);
  sun.intensity = w.sun * (1 - k * 0.94); sun.color.set(k > 0.3 ? '#ffd0a0' : '#fff4e2');
  hemi.intensity = 0.75 * (1 - k * 0.8); scene.environmentIntensity = 0.55 * (1 - k * 0.85);
  renderer.toneMappingExposure = 1.05 + k * 0.1;
  const on = Math.max(0, (k - 0.25) / 0.75);
  NIGHT.wins.forEach(m => (m.emissiveIntensity = on * 0.9));
  NIGHT.lampHead.emissiveIntensity = on * 3; NIGHT.pool.opacity = on * 0.85;
  for (const m of carLights) m.emissiveIntensity = m.userData.base + on * 3;
  NIGHT.on = on;
  for (const V of [VAN_LIGHTS.V, ...NET.pool, ...rems().map(r => r.V)]) if (V) V.hl.forEach(m => { if (!(V.tail && V.tail.includes(m))) m.emissiveIntensity = m.userData.base + on * 3; });
  NIGHT_EXTRA.forEach(m => (m.emissiveIntensity = on * (m === MAT.flood ? 3 : 0.9)));
  MAT.garland.forEach((m, k) => (m.emissiveIntensity = 0.6 + Math.max(on, holOf(S.day) ? 0.7 + 0.3 * Math.sin(performance.now() / 300 + k * 2) : 0) * 2.5));
  VAN_LIGHTS.spot.intensity = on * 140;
}

// відблиски сонця в об'єктиві (у ясну/сонячну погоду, вдень)
const flareTex = (r0, col, ring) => { const [c, g] = cv(128, 128); const gr = g.createRadialGradient(64, 64, ring ? 40 : 0, 64, 64, 63); gr.addColorStop(0, ring ? 'rgba(0,0,0,0)' : col); gr.addColorStop(ring ? 0.5 : r0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); };
const sunFlare = new THREE.PointLight('#fff2d8', 0, 1); scene.add(sunFlare);
const LF = new Lensflare();
LF.addElement(new LensflareElement(flareTex(0.15, 'rgba(255,246,220,1)'), 420, 0, new THREE.Color('#fff4dc')));
LF.addElement(new LensflareElement(flareTex(0.3, 'rgba(255,220,160,.5)', true), 160, 0.35, new THREE.Color('#ffd9a0')));
LF.addElement(new LensflareElement(flareTex(0.2, 'rgba(170,220,255,.45)'), 70, 0.6, new THREE.Color('#b0dcff')));
LF.addElement(new LensflareElement(flareTex(0.2, 'rgba(255,200,140,.4)'), 110, 0.85, new THREE.Color('#ffcf9a')));
LF.addElement(new LensflareElement(flareTex(0.3, 'rgba(200,255,220,.3)', true), 200, 1.1, new THREE.Color('#d0ffe0')));
sunFlare.add(LF);
const SUN_DIR = new THREE.Vector3(-0.62, 0.2, -0.76).normalize();
function updateFlare() {
  const w = WX[S.wx] || WX.snow, on = (S.wx === 'clear' || S.wx === 'ice') && duskK() < 0.5;
  LF.visible = on; if (on) sunFlare.position.copy(camera.position).addScaledVector(SUN_DIR, 200);
}
// ореоли ліхтарів увечері
const glowTex = flareTex(0.05, 'rgba(255,214,150,.9)');
const lampGlow = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, color: '#ffd9a0' }), LAMPS.length);
lampGlow.frustumCulled = false; scene.add(lampGlow);
function updateGlow() {
  const on = NIGHT.on || 0; lampGlow.visible = on > 0.02; if (!lampGlow.visible) return;
  lampGlow.material.opacity = on * 0.85; const Mx = new THREE.Matrix4(), q = camera.quaternion;
  LAMPS.forEach(([x, z, ry], k) => { Mx.compose(tmp.set(x + Math.sin(ry) * 1.4, 5.7, z + Math.cos(ry) * 1.4), q, _s.set(1, 1, 1)); lampGlow.setMatrixAt(k, Mx); });
  lampGlow.instanceMatrix.needsUpdate = true;
}
// стрілка-навігатор та маркери доставки
const arrowGeo = new THREE.ConeGeometry(0.45, 1.3, 4); arrowGeo.rotateX(Math.PI / 2);
const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshStandardMaterial({ color: '#f5d33a', emissive: '#7a6200', emissiveIntensity: .5 }));
scene.add(arrow);
const boxBubble = new THREE.SpriteMaterial({ map: bubbleTex('📦', '#f0b400'), depthTest: false });
function deliveryMarker(x, z, mine = true) {
  const g = new THREE.Group(); g.userData.mine = mine;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 40, 20, 1, true), new THREE.MeshBasicMaterial({ color: mine ? '#ffd23a' : '#9fb6c8', transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 20; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.8, 32), new THREE.MeshBasicMaterial({ color: mine ? '#ffd23a' : '#9fb6c8', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  const sp = new THREE.Sprite(boxBubble); sp.scale.set(2.2, 2.2, 1); sp.position.y = 4; g.add(sp);
  g.position.set(x, 0, z); scene.add(g); return g;
}

// ---------------------------------------------------------------- audio
let AC = null, eng = null, muted = false;
function initAudio() {
  if (AC) { if (AC.resume) AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), gn = AC.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 380; gn.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(gn).connect(AC.destination); o.start(); o2.start();
    eng = { o, o2, f, gn };
    musicStart();
  } catch (e) { AC = null; }
}
// ---------------------------------------------------------------- музика: власна, генерується в грі (зимовий поп; увечері — спокійніша)
const MUS = { on: LS.get('vo-music', 1) !== 0, g: null, f: null, next: 0, step: 0, bar: 0, nb: null, iv: 0 };
const mN = n => 440 * Math.pow(2, (n - 69) / 12);
const PROG_DAY = [[48, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]]];   // C G Am F
const PROG_EVE = [[45, [60, 64, 69]], [41, [60, 65, 69]], [48, [60, 64, 67]], [43, [59, 62, 67]]];   // Am F C G
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];
const MEL = [   // 16 кроків, індекс у пентатоніці або -1 (пауза)
  [2, -1, 3, -1, 4, -1, 3, 2, -1, 2, 1, -1, 2, -1, -1, -1],
  [0, -1, 2, -1, 3, -1, 2, -1, 1, -1, 0, -1, -1, -1, 1, 2],
  [4, -1, 4, 5, -1, 4, 3, -1, 2, -1, 3, -1, 2, 1, -1, -1],
  [3, -1, 2, -1, 1, -1, 2, -1, 0, -1, -1, -1, -1, -1, -1, -1],
  [5, -1, 4, -1, 5, 6, -1, 5, 4, -1, 3, -1, 4, -1, -1, -1],
  [2, 3, 4, -1, 3, -1, 2, -1, 1, -1, 2, -1, 0, -1, -1, -1],
];
const SONG = [0, 1, 0, 3, 2, 4, 5, 3];   // мелодія по тактах (цикл 8 тактів)
function musVoice(freq, t, dur, type, vol, cut = 0, att = 0.01) {
  const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  let n = o; if (cut) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; o.connect(f); n = f; }
  n.connect(g).connect(MUS.g); o.start(t); o.stop(t + dur + 0.05);
}
function musNoise(t, dur, vol, type, freq) {
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = MUS.nb;
  f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g).connect(MUS.g); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
}
function musMood() {
  if (S.mode === 'title') return 'title';
  if (S.mode === 'modal' || S.mode === 'menu' || S.mode === 'summary' || menuOpen()) return 'calm';
  return duskK() > 0.55 ? 'eve' : 'day';
}
function musStep(k, t, mood, sd) {
  const bar = MUS.bar, prog = mood === 'eve' ? PROG_EVE : PROG_DAY, [root, ch] = prog[bar % 4], drums = mood === 'day' || mood === 'title';
  if (k === 0) {   // акорд-підкладка
    ch.forEach(n => musVoice(mN(n), t, sd * 16, 'triangle', mood === 'calm' ? 0.03 : 0.022, 1400, 0.25));
    musVoice(mN(root - 12), t, sd * 7, 'sine', 0.1, 0, 0.02);
  }
  if (mood !== 'calm' && (k === 6 || k === 8 || k === 14)) musVoice(mN(k === 8 ? root : root - 12), t, sd * 1.8, 'triangle', 0.07, 600);
  if (drums) {
    if (k % 4 === 0) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); g.gain.setValueAtTime(k % 8 === 0 ? 0.32 : 0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g).connect(MUS.g); o.start(t); o.stop(t + 0.25); }
    if (k === 4 || k === 12) musNoise(t, 0.16, 0.1, 'bandpass', 1900);
    if (k % 2 === 0) musNoise(t, 0.04, k % 4 === 2 ? 0.05 : 0.025, 'highpass', 7000);
  } else if (mood === 'eve' && k % 4 === 2) musNoise(t, 0.05, 0.018, 'highpass', 8000);
  // бубонці у свята
  if (holOf(S.day) && mood !== 'calm' && k % 2 === 1) musNoise(t, 0.07, 0.03, 'bandpass', 9000);
  // мелодія або арпеджіо
  if (mood === 'day' || mood === 'title') {
    const m = MEL[SONG[bar % SONG.length]][k];
    if (m >= 0) { musVoice(mN(PENTA[m]), t, sd * 2.4, 'square', 0.028, 2600); musVoice(mN(PENTA[m] - 12), t, sd * 2.4, 'triangle', 0.02); }
  } else if (k % 2 === 0) {
    const n = ch[(k / 2) % 3] + (k >= 8 ? 12 : 0);
    musVoice(mN(n), t, sd * 3, 'sine', mood === 'calm' ? 0.035 : 0.04, 0, 0.005);
  }
}
function musicStart() {
  if (!AC || MUS.g) return;
  MUS.g = AC.createGain(); MUS.g.gain.value = 0; MUS.g.connect(AC.destination);
  const len = AC.sampleRate; MUS.nb = AC.createBuffer(1, len, AC.sampleRate); const d = MUS.nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  MUS.next = AC.currentTime + 0.1;
  MUS.iv = setInterval(() => {
    if (!AC || AC.state !== 'running') return;
    const mood = musMood(), want = muted || !MUS.on ? 0 : mood === 'calm' ? 0.32 : mood === 'eve' ? 0.38 : 0.42;
    MUS.g.gain.setTargetAtTime(want, AC.currentTime, 0.6);
    if (MUS.next < AC.currentTime - 0.5) MUS.next = AC.currentTime + 0.05;   // вкладка спала
    const sd = 60 / (mood === 'calm' ? 92 : mood === 'eve' ? 96 : 108) / 4;
    while (MUS.next < AC.currentTime + 0.3) {
      if (want > 0) musStep(MUS.step, MUS.next, mood, sd);
      MUS.next += sd; MUS.step = (MUS.step + 1) % 16; if (MUS.step === 0) MUS.bar++;
    }
  }, 60);
}
function setMusic(on) { MUS.on = on; LS.set('vo-music', on ? 1 : 0); }
function tone(freq, dur, type = 'sine', vol = .15, delay = 0, slide = 0) {
  if (!AC || muted) return;
  const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol = .2, freq = 800, q = 1) {
  if (!AC || muted) return;
  const len = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f).connect(g).connect(AC.destination); s.start();
}
const sfx = {
  horn() { tone(392, .45, 'square', .08); tone(494, .45, 'square', .08); },
  coin() { [988, 1319, 1568].forEach((f, k) => tone(f, .25, 'triangle', .12, k * .08)); },
  good() { [523, 659, 784].forEach((f, k) => tone(f, .2, 'sine', .14, k * .07)); },
  bad() { tone(300, .3, 'sawtooth', .07, 0, -120); },
  click() { tone(880, .05, 'square', .05); },
  splash() { noise(.45, .35, 500, .8); },
  bump() { noise(.18, .4, 160, 1); tone(90, .15, 'sine', .25); },
  wash() { noise(2.2, .18, 2500, .5); },
};

// ---------------------------------------------------------------- нагороди, рекорди, репутація, завдання міста, свята, змагання, чат, наліпки
// (у кожного гравця свої нагороди, рекорди й наліпки — зберігаються в браузері; репутацію району веде хост)
const ST = Object.assign({ checks: 0, perfect: 0, grannies: 0, deliv: 0, village: 0, tasks: 0 }, LS.get('vo-st', {}) || {});
const ACHS = LS.get('vo-ach', {}) || {};
const ACH = [
  { id: 'first', ic: '👁', n: 'Перший пацієнт', d: 'Перевір зір першій людині', ok: () => ST.checks >= 1 },
  { id: 'checks25', ic: '🩺', n: 'Окуліст району', d: '25 перевірок зору', ok: () => ST.checks >= 25, r: 1500 },
  { id: 'perfect10', ic: '🎯', n: 'Снайпер діоптрій', d: '10 ідеально підібраних лінз', ok: () => ST.perfect >= 10, r: 1500 },
  { id: 'granny10', ic: '👵', n: 'Улюбленець бабусь', d: '10 задоволених бабусь', ok: () => ST.grannies >= 10, r: 2000 },
  { id: 'village10', ic: '🏡', n: 'Сільський лікар', d: '10 доставок у села', ok: () => ST.village >= 10, r: 1500 },
  { id: 'city5', ic: '🏛', n: 'Подяка від міста', d: 'Виконай 5 завдань міста', ok: () => ST.tasks >= 5, r: 2000 },
  { id: 'plan', ic: '🏆', n: 'План виконано', d: 'Виконай план дня' },
  { id: 'clean', ic: '🛡', n: 'Без жодної подряпини', d: 'Виконай план дня без жодної аварії', r: 1000 },
  { id: 'ice', ic: '🧊', n: 'Крізь ожеледицю', d: 'Доставка в ожеледицю', r: 500 },
  { id: 'night', ic: '🌙', n: 'Нічна доставка', d: 'Доставка після 17:00' },
  { id: 'biz', ic: '💼', n: 'Ділова хватка', d: 'Отримай чайові від бізнесмена' },
  { id: 'viral', ic: '📱', n: 'Вірусне відео', d: 'Блогерка привела підписників' },
  { id: 'shades', ic: '🕶', n: 'Модник', d: 'Продай сонцезахисні окуляри' },
  { id: 'chain', ic: '🔗', n: 'Турбота', d: 'Продай бабусі ланцюжок для окулярів' },
  { id: 'fuel', ic: '⛽', n: 'Повний бак', d: 'Заправся на АЗС' },
  { id: 'holiday', ic: '🎄', n: 'Святковий настрій', d: 'Попрацюй у свято' },
  { id: 'day5', ic: '📅', n: 'Ветеран', d: 'Дійди до 5-го дня', ok: () => S.day >= 5 && S.mode !== 'title', r: 2000 },
  { id: 'rich', ic: '💰', n: 'Заможна оптика', d: '50 000 ₴ у гаманці', ok: () => BANK >= 50000 },
  { id: 'team', ic: '🤝', n: 'Командний дух', d: 'Виконай спільну ціль з друзями', r: 1000 },
  { id: 'race', ic: '🏁', n: 'Найшвидший', d: 'Виграй змагання в кооперативі', r: 500 },
];
const achN = () => ACH.filter(a => ACHS[a.id]).length;
const REC = Object.assign({ money: 0, deliv: 0, fast: 0, clean: 0 }, LS.get('vo-rec', {}) || {});
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const REC_T = { money: ['💰', 'Заробіток за день', v => v.toLocaleString('uk-UA') + ' ₴'], deliv: ['📦', 'Доставок за день', v => v], fast: ['⚡', 'Найшвидша доставка', v => v.toFixed(1) + ' с'], clean: ['🛡', 'Без аварій поспіль', v => fmtT(v)] };
const CHAT = ['🚐 Їду до тебе!', '🆘 Допоможи в селі', '🚿 Я на мийці', '⛽ Я на заправці', '📦 Беру це замовлення', '⏳ Зачекай мене', '🏁 Погнали!', '🙏 Дякую!'];
const TASKS = [
  { k: 'school', ic: '🏫', t: 'Перевір зір школярам', type: 'child', n: 5, need: 3 },
  { k: 'hospital', ic: '🏥', t: 'Лікарня просить перевірити медсестер', type: 'normal', n: 4, need: 3 },
  { k: 'factory', ic: '🏭', t: 'Завод: перевір зір робітникам', type: 'normal', n: 5, need: 3 },
  { k: 'stadium', ic: '⚽', t: 'Футбольна команда на стадіоні хоче перевірити зір', type: 'sport', n: 4, need: 3 },
  { k: 'village', ic: '👵', t: 'Бабусі в селі давно чекають на перевірку', type: 'granny', n: 4, need: 3 },
  { k: 'church', ic: '⛪', t: 'Після служби біля церкви чекають люди', type: 'normal', n: 4, need: 3 },
];
function holOf(d) { return d === 3 ? { ic: '🎅', n: 'День святого Миколая' } : d === 6 ? { ic: '🎆', n: 'Новий рік' } : d === 8 ? { ic: '⭐', n: 'Різдво' } : d > 8 && d % 4 === 0 ? { ic: '🎉', n: 'День міста' } : null; }
const RACE_PRIZE = 700, RACE = { id: 0, g: null };

// ---------------------------------------------------------------- state & UI
const S = { rep: (v => isFinite(v) ? Math.max(0, Math.min(100, v)) : 50)(+LS.get('vo-rep', 50)), newRec: {}, dayAch: [], crashes: 0, cleanT: 0, bestClean: 0, task: null, taskPlan: [], team: null, race: null, day: 1, wx: 'snow', ev: null, evPlan: [], evLast: '', lastDone: false, mode: 'title', time: 0, money: 0, checks: 0, sold: 0, delivered: 0, reviews: [], orders: [], orderId: 100, hornCool: 0, msgCool: {}, invite: null, camMode: 0, flagTimer: 0 };
const rating = () => S.reviews.length ? (S.reviews.reduce((a, b) => a + b, 0) / S.reviews.length) : 0;
// гаманець і покращення буса — у кожного гравця свої, зберігаються в браузері
const UPG = [
  { id: 'engine', ic: '⚙️', name: 'Двигун', d: 'швидший розгін і вища максималка', price: [3000, 6000, 10000] },
  { id: 'tyres', ic: '🛞', name: 'Зимові шини', d: 'краще тримають на снігу, дощі й ожеледиці', price: [2500, 5000, 8000] },
  { id: 'horn', ic: '📢', name: 'Гучномовець', d: 'чути далі — підходить більше людей', price: [2000, 4500] },
  { id: 'device', ic: '🔬', name: 'Авторефрактометр', d: 'перевірка вдвічі швидша: прилад одразу ставить лінзу майже як треба й підказує', price: [7000] },
];
let BANK = LS.get('vo-bank', 0) | 0;   // може бути в мінусі через штрафи
const UP = { engine: 0, tyres: 0, horn: 0, device: 0 };
{ const u = LS.get('vo-up', {}); for (const k in UP) UP[k] = Math.max(0, Math.min(3, (u && u[k]) | 0)); }
let MYCOL = Math.max(0, Math.min(VCOL.length - 1, LS.get('vo-col', 0) | 0));
let MYSTK = Math.max(0, Math.min(STK.length - 1, LS.get('vo-stk', 0) | 0)); if (achN() < STK[MYSTK][2]) MYSTK = 0;
paintVan(V, MYCOL, MYSTK);
function buyUp(id) {
  const u = UPG.find(x => x.id === id); if (!u) return;
  const price = u.price[UP[id]]; if (price == null) return;
  if (!pay(price)) return;
  UP[id]++; LS.set('vo-up', UP); sfx.coin();
  toast(`🔧 ${u.name}: рівень ${UP[id]}!`); renderMenu();
}
function setColor(ci) { MYCOL = ci; LS.set('vo-col', ci); paintVan(V, ci, MYSTK); sfx.click(); renderMenu(); }
function setSticker(k) {
  const s = STK[k]; if (!s) return;
  if (achN() < s[2]) { sfx.bad(); toast(`🔒 Наліпка ${s[0]} відкриється за ${s[2]} нагород (зараз ${achN()})`); return; }
  MYSTK = k; LS.set('vo-stk', k); paintVan(V, MYCOL, k); sfx.click(); renderMenu();
}
const wxGrip = () => 1 - (1 - (WX[S.wx] || WX.snow).grip) * (1 - 0.22 * UP.tyres);
function toast(t, key, cool = 3) {
  if (key) { if ((S.msgCool[key] || 0) > S.time) return; S.msgCool[key] = S.time + cool; }
  const d = document.createElement('div'); d.textContent = t; $('toast').appendChild(d);
  setTimeout(() => d.remove(), 2800);
  while ($('toast').children.length > 3) $('toast').firstChild.remove();
}
let hudT = 0;
function updateHUD() {
  $('sMoney').textContent = S.money.toLocaleString('uk-UA'); $('sMoney').style.color = S.money < 0 ? '#c0392b' : '';
  const m = 9 * 60 + Math.floor(Math.min(1, S.time / dayLen(S.day)) * 9 * 60);
  $('cTime').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('cGoal').textContent = `${S.delivered}/${dayGoal(S.day)}`;
  const hol = holOf(S.day); $('cDay').textContent = 'Д' + S.day + (hol ? ' ' + hol.ic : ''); $('cWx').textContent = (WX[S.wx] || WX.snow).ic;
  $('fuelB').style.width = Math.round(van.fuel * 100) + '%'; $('fuelB').style.background = van.fuel < 0.2 ? '#e0453a' : van.fuel < 0.4 ? '#f0b400' : '#39a86a';
  const coop = NET.role !== 'solo'; $('emoBtn').style.display = coop ? 'block' : 'none'; if (!coop) { $('emoBar').style.display = 'none'; $('chatBar').style.display = 'none'; }
  $('cBar').style.width = Math.min(100, S.delivered / dayGoal(S.day) * 100) + '%';
  // підказки з'являються лише тоді, коли потрібні
  const dirty = van.dirt >= 0.35;
  $('dirt').style.display = dirty ? 'block' : 'none';
  if (dirty) $('dPct').textContent = Math.round(van.dirt * 100) + '%';
  const act = S.orders.filter(o => o.state !== 'done'), mineO = act.filter(o => ownerOk(o, NET.me)), oth = act.filter(o => !ownerOk(o, NET.me));
  const L = [];
  if (S.task) L.push(`<div class="o task"><span>${S.task.ic} ${S.task.n}/${S.task.need}</span><span>до ${S.task.dl}:00</span></div>`);
  if (S.team && NET.role !== 'solo') L.push(`<div class="o team"><span>🤝 разом</span><span>${S.team.done ? '✅' : S.team.n + '/' + S.team.need}</span></div>`);
  if (WP.me) L.push(`<div class="o wp"><span>📍 точка</span><span>${Math.round(Math.hypot(van.pos.x - WP.me.x, van.pos.z - WP.me.z))} м</span></div>`);
  if (S.race) L.push(`<div class="o race"><span>${S.race.k === 'point' ? '🏁 перегони' : '👁 змагання'}</span><span>${Math.max(0, Math.ceil(S.race.until - S.time))}с</span></div>`);
  const offN = mineO.filter(o => o.state === 'office').length;
  if (offN) L.push(`<div class="o office"><span>👓 в офіс</span><span>${offN}📦</span></div>`);
  for (const o of mineO.filter(o => o.state !== 'office').slice(0, 4)) L.push(o.state === 'making'
    ? `<div class="o"><span>🛠 ${esc(o.name)}</span><span>${Math.max(0, Math.ceil(o.readyAt - S.time))}с</span></div>`
    : `<div class="o ready"><span>📦 ${esc(o.name)}</span><span>везти!</span></div>`);
  if (oth.length) L.push(`<div class="o other"><span>📦 у друзів</span><span>${oth.length}</span></div>`);
  $('orders').style.display = L.length ? 'block' : 'none';
  $('orders').innerHTML = L.join('');
  if (menuOpen()) renderMenu(true);
}

// ---------------------------------------------------------------- меню
const CAMS = ['за бусом', 'близько', 'згори'];
const menuOpen = () => $('menu').style.display === 'flex';
let menuPrev = null, menuConfirm = false, menuSig = '';
function openMenu() {
  if (menuOpen() || S.mode === 'title') return;
  menuConfirm = false; menuSig = '';
  for (const k in keys) keys[k] = false; document.querySelectorAll('#touch button.on').forEach(b => b.classList.remove('on'));
  if (NET.role === 'solo' && S.mode === 'drive') { menuPrev = S.mode; S.mode = 'menu'; }   // сам — пауза
  $('menu').style.display = 'flex'; renderMenu();
}
function closeMenu() {
  if (!menuOpen()) return;
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  $('menu').style.display = 'none';
  if (menuPrev && S.mode === 'menu') S.mode = menuPrev;
  menuPrev = null;
}
function renderMenu(soft) {
  const players = [{ n: NET.n, name: myName(), me: true }, ...rems().map(r => ({ n: r.n, name: r.name }))].sort((a, b) => a.n - b.n);
  const act = S.orders.filter(o => o.state !== 'done');
  // м'яке оновлення (раз на секунду) — лише якщо щось змінилось і людина не друкує ім'я
  const sig = JSON.stringify([achN(), MYSTK, Math.round(S.rep), S.task, S.team, S.race && [S.race.id, S.race.board, Math.ceil(S.race.until - S.time)], act.map(o => o.owner), REC, Math.round(van.fuel * 20), BANK, UP, MYCOL, S.day, S.wx, S.money, S.checks, S.sold, S.delivered, S.reviews.length, act.map(o => o.state + Math.ceil(o.readyAt - S.time)), players, NET.role, NET.open, muted, S.camMode, menuConfirm]);
  if (soft && (sig === menuSig || document.activeElement === $('mName'))) return;
  menuSig = sig;
  const coop = NET.role === 'solo'
    ? `<button class="sec" id="mHost">👥 Грати з друзями — створити гру</button><div class="muted">Отримаєш код і посилання. До гри можуть приєднатися до ${MAX_PLAYERS - 1} друзів — без реєстрації.</div>`
    : `<div class="code">${esc(NET.code)}</div>
       ${NET.role === 'host' && players.length < MAX_PLAYERS ? '<button class="sec" id="mInvite">📋 Посилання для друзів</button>' : ''}
       <div class="list" style="margin-top:8px">${players.map(p => `<div><span class="dot" style="background:${PCOL[(p.n - 1) % 8]}"></span>${esc(p.name)}${p.me ? ' <span class="r">це ти</span>' : ''}</div>`).join('')}</div>
       <div class="muted">${NET.role === 'host' ? `Гравців: ${players.length} з ${MAX_PLAYERS}. Ти — хост: гроші, час і замовлення спільні для всіх.` : (NET.open ? 'Ти в грі ✅' : 'З’єднуємось…')}</div>`;
  $('menuBody').innerHTML = `
    <button class="primary" id="mResume" style="margin-top:0">▶ Продовжити</button>
    <div class="sec"><h3>День ${S.day} · ${(WX[S.wx] || WX.snow).ic} ${(WX[S.wx] || WX.snow).name}</h3><div class="muted" style="margin:-4px 0 8px">План — ${dayGoal(S.day)} доставок до 18:00. ${WX_TIP[S.wx] || ''}.</div><div class="mgrid">
      <div><b>${S.reviews.length ? rating().toFixed(1) : '—'}</b>⭐ рейтинг</div><div><b>${S.checks}</b>👁 перевірок</div>
      <div><b>${S.sold}</b>👓 продано</div><div><b>${S.delivered}/${dayGoal(S.day)}</b>📦 доставок</div></div>
      <div class="rep"><span>🏙 Репутація району ${repFace(S.rep)}</span><b>${Math.round(S.rep)}/100</b></div><div class="rbar"><i style="width:${Math.round(S.rep)}%"></i></div>
      <div class="muted">Гарні відгуки й доставки піднімають репутацію — і людей з бульбашками стає більше. Аварії, брудний бус і невдалі перевірки — знижують.</div>
      <div class="rep"><span>⛽ Пальне</span><b>${Math.round(van.fuel * 100)}%</b></div><div class="rbar fuel"><i style="width:${Math.round(van.fuel * 100)}%"></i></div>
      ${holOf(S.day) ? `<div class="task">${holOf(S.day).ic} Сьогодні ${holOf(S.day).n}: подвійні чайові, більше особливих клієнтів, гірлянди й салют!</div>` : ''}
      ${S.task ? `<div class="task">📋 <b>${esc(S.task.t)}</b> (${esc(S.task.place)}, ${S.task.ic} на мапі) — ${S.task.n}/${S.task.need} до ${S.task.dl}:00 · нагорода ${S.task.reward.toLocaleString('uk-UA')} ₴</div>` : ''}</div>
    <div class="sec"><h3>Замовлення</h3><div class="list">${act.length ? act.map(o => {
      const mine = ownerOk(o, NET.me), st = o.state === 'making' ? `готово через ${Math.max(0, Math.ceil(o.readyAt - S.time))} с` : o.state === 'office' ? 'забрати в офісі 👓' : 'у бусі — везти!';
      const who = mine ? '' : ` · везе ${esc(playerName(o.owner))}`;
      const pass = mine && o.owner && NET.role !== 'solo' && rems().length ? `<span class="pr">Передати: ${rems().map(r => `<button class="pass" data-pass="${o.id}" data-w="${esc(r.id)}">→ ${esc(r.name)}</button>`).join('')}</span>` : '';
      return `<div style="flex-wrap:wrap${mine ? '' : ';color:#8a98a3'}">${o.state === 'making' ? '🛠' : o.state === 'office' ? '👓' : '📦'} ${esc(o.name)}<span class="r">${st}${who}</span>${pass}</div>`;
    }).join('') : '<div style="color:#8a98a3">поки немає</div>'}</div>${NET.role !== 'solo' ? '<div class="muted">Кожен везе свої замовлення (жовтий 📦). Якщо друг ближче — передай йому.</div>' : ''}</div>
    <div class="sec"><h3>Кооператив</h3>${coop}${NET.role !== 'solo' ? `<div class="opts" style="grid-template-columns:repeat(5,1fr);margin-top:8px">${EMO.map(e => `<button data-emo="${e}">${e}</button>`).join('')}</div><div class="muted">📯 — посигналити друзям, решта — реакція над твоїм бусом. Також кнопка 😀 зліва.</div>` : ''}${NET.role !== 'solo' ? `
      ${S.team ? `<div class="task">🤝 Спільна ціль: разом ${S.team.need} перевірок зору — ${S.team.n}/${S.team.need}${S.team.done ? ' ✅ виконано!' : ''} · нагорода +1 000 ₴ кожному</div>` : ''}
      <h3 style="margin-top:12px">💬 Фрази</h3><div class="opts">${CHAT.map((c, i) => `<button data-chat="${i}" style="font-size:12px;padding:9px 6px">${c}</button>`).join('')}</div>
      <h3 style="margin-top:12px">🏁 Змагання</h3>${S.race ? `<div class="task">${raceLine(S.race)}</div>` : rems().length ? `<div class="opts"><button data-race="point">🏁 Перегони до точки</button><button data-race="checks">👁 Хто більше перевірок</button></div><div class="muted">Переможець отримує ${RACE_PRIZE} ₴ у гаманець.</div>` : '<div class="muted">Змагання з’являться, коли до гри приєднається друг.</div>'}` : ''}</div>
    <div class="sec" id="mGarage"><h3>🔧 Гараж</h3><div class="bank">👛 Гаманець: ${BANK.toLocaleString('uk-UA')} ₴${S.mode !== 'title' && S.money > 0 ? ` <small>+ сьогодні ${S.money.toLocaleString('uk-UA')} ₴</small>` : ''}</div>
      ${UPG.map(u => { const lv = UP[u.id], pr = u.price[lv]; return `<div class="up"><div class="t">${u.ic} ${u.name} <span class="lv">${'★'.repeat(lv)}${'☆'.repeat(u.price.length - lv)}</span><small>${u.d}</small></div><button data-up="${u.id}" class="${pr != null && !canPay(pr) ? 'poor' : ''}" ${pr == null ? 'disabled' : ''}>${pr == null ? 'Максимум' : pr.toLocaleString('uk-UA') + ' ₴'}</button></div>`; }).join('')}
      ${[['🕶 Оправи', FRAMES], ['🔍 Лінзи', LENSES]].map(([h, LIST]) => `<div class="shopH">${h}</div>` + LIST.map(it => `<div class="up${owned(it) ? ' own' : ''}"><div class="t">${it.ic || ''} ${it.name}<small>${it.s} · ціна для клієнта від ${it.price} ₴</small></div>${owned(it) ? '<span class="have">✅ є</span>' : `<button data-buy="${it.id}" class="${canPay(it.cost) ? '' : 'poor'}">${it.cost.toLocaleString('uk-UA')} ₴</button>`}</div>`).join('')).join('')}
      <div class="muted">Заробіток кожного дня додається в гаманець, коли день закінчується. Що більше оправ і лінз — то частіше вгадаєш, що потрібно клієнту.</div></div>
    <div class="sec"><h3>🏅 Нагороди · ${achN()} з ${ACH.length}</h3><div class="ach">${ACH.map(a => `<div class="${ACHS[a.id] ? 'on' : ''}"><span>${a.ic}</span><b>${a.n}</b><small>${a.d}${a.r ? ` · +${a.r.toLocaleString('uk-UA')} ₴` : ''}</small></div>`).join('')}</div></div>
    <div class="sec"><h3>📈 Рекорди</h3><div class="mgrid g2">${Object.keys(REC_T).map(k => `<div><b>${REC[k] ? REC_T[k][2](REC[k]) : '—'}</b>${REC_T[k][0]} ${REC_T[k][1]}</div>`).join('')}</div></div>
    <div class="sec"><h3>🎨 Бус: колір і наліпка</h3><div class="swatches">${VCOL.map((c, k) => `<button data-col="${k}" class="${k === MYCOL ? 'sel' : ''}" style="background:${c[0]}" aria-label="${c[1]}"></button>`).join('')}</div>
      <div class="swatches stk" style="margin-top:8px">${STK.map((s, k) => { const lock = achN() < s[2]; return `<button data-stk="${k}" class="${k === MYSTK ? 'sel' : ''}${lock ? ' lock' : ''}" aria-label="${s[1]}">${lock ? '🔒' : (s[0] || '∅')}</button>`; }).join('')}</div>
      <div class="muted">Смуги й наліпку бачать і друзі в кооперативі. Наліпки відкриваються за нагороди: ⭐ — 2, 🔥 — 4, ⚡ — 6, 🌈 — 9, 👑 — 12.</div></div>
    <div class="sec"><h3>Твоє ім’я</h3><div class="namerow" style="margin-top:0"><input id="mName" maxlength="14" placeholder="Напр. Оля" value="${esc(cleanName($('pName').value))}" autocomplete="nickname" enterkeyhint="done"></div></div>
    <div class="sec"><h3>Налаштування</h3><div class="opts">
      <button id="mSound">${muted ? '🔇 Звук вимкнено' : '🔊 Звук увімкнено'}</button>
      <button id="mMusic">${MUS.on ? '🎵 Музика увімкнена' : '🎵 Музика вимкнена'}</button>
      <button id="mCam">🎥 Камера: ${CAMS[S.camMode]}</button>
      ${isStandalone() ? '' : `<button id="mFS" style="grid-column:1/-1">⛶ ${inFS() ? 'Вийти з повного екрана' : 'На весь екран'}</button>`}</div>
      ${!canFS && !isStandalone() ? '<div class="muted">На iPhone: Поділитися ⬆️ → «На початковий екран» — гра відкриватиметься як застосунок, на весь екран, без панелей браузера.</div>' : ''}</div>
    <div class="sec"><details><summary>❓ Як грати</summary>
      Шукай людей з бульбашкою <b>?</b> — під’їдь і запроси на безкоштовну перевірку зору. Перевірка — 4 кроки, від кожного залежить <b>задоволеність</b> клієнта:
      1) підбери лінзу для <b>кожного ока</b> (вони можуть відрізнятися); 2) обери слова діагнозу; 3) вгадай оправу і 4) лінзи за описом людини. Задоволеність нижче 40% — клієнт піде без покупки.
      Коли окуляри готові, <b>забери коробку в офісі</b> (👓 на мапі, пригальмуй на паркінгу) і довези в руки (📦). Брудному бусу довіряють менше — заїжджай на автомийку 🚿.<br><br>
      <b>Камера:</b> крути її пальцем (на ПК — мишкою) по вільному місцю екрана; коли їдеш, вона сама вертається за бус.<br>
      <b>Дні:</b> щодня план більший, а часу менше; клієнти частіше в далеких селах. Виконав план — переходиш на наступний день. Увечері вмикаються фари й ліхтарі.<br>
      <b>Погода:</b> ❄️ сніжок, ☀️ ясно, 🌧 мокрий сніг з дощем, 🧊 ожеледиця — на слизькому бус ковзає.<br>
      <b>Особливі клієнти:</b> 👵 бабуся ходить повільно, але приведе подруг; 💼 бізнесмен чекає лише 55 с і дає чайові; 🧒 дитина хоче тільки яскраву оправу; 📱 блогерка за ідеальну роботу приводить підписників.<br>
      <b>Події:</b> 🎪 ярмарок з натовпом клієнтів, 🚧 ремонт дороги, 🚜 повільний трактор.<br>
      <b>Гараж:</b> заробіток іде в гаманець — купуй двигун, шини, гучномовець, авторефрактометр, нові оправи й лінзи.<br>
      <b>Мапа 🗺:</b> торкнись мінімапи — відкриється велика мапа з назвами місць і сіл. Торкнись на ній будь-де — поставиш точку 📍 (стрілка над бусом веде туди, друзі теж її бачать). Жовтим підсвічено квартали, де зараз багато клієнтів.<br>
      <b>Пальне:</b> бак витрачається в дорозі — заправляйся на АЗС ⛽ (на далекі села плануй маршрут).<br>
      <b>Завдання міста 📋:</b> встигни до вказаної години перевірити зір людям у потрібному місці — місто заплатить.<br>
      <b>Репутація 🏙:</b> вище репутація — більше клієнтів.<br>
      <b>Оправи:</b> з 2-го дня — сонцезахисні й дитячі, з 3-го — спортивні. Бабусям можна запропонувати ланцюжок 🔗.<br>
      <b>Свята 🎅🎆⭐:</b> подвійні чайові, більше особливих клієнтів і салют.<br>
      <b>Нагороди й рекорди:</b> у меню; за нагороди — гроші й наліпки на бус.<br>
      <b>Кооператив:</b> 😀 — реакції, 💬 — фрази, 📯 — посигналити друзям (клавіші 1–5). Спільна ціль 🤝, змагання 🏁 і передача замовлень — у меню.<br><br>
      <b>Клавіатура:</b> W A S D / стрілки — їхати, Пробіл — ручник, E — запросити / помити, H — гучномовець, C — камера, M — звук, Esc — меню.<br>
      <b>Телефон:</b> кнопки на екрані; 📢 — гучномовець, РУЧ — ручник.</details></div>
    <div class="sec">${menuConfirm
      ? `<div class="muted" style="margin:0 0 8px;font-weight:700;color:#b03a2e">Вийти в головне меню? ${NET.role === 'host' && rems().length ? 'Друзі гратимуть далі — хостом стане один із них.' : NET.role === 'host' ? 'Гра закінчиться.' : 'Прогрес дня не збережеться.'}</div><div class="opts"><button id="mNo">Залишитись</button><button id="mYes" class="danger">Так, вийти</button></div>`
      : '<div class="opts"><button id="mExit" class="danger" style="grid-column:1/-1">🏠 Головне меню</button></div>'}</div>`;
  const on = (id, f) => { const el = $(id); if (el) el.onclick = e => { e.stopPropagation(); f(); }; };
  on('mResume', closeMenu);
  $('menuBody').querySelectorAll('[data-up]').forEach(b => b.onclick = e => { e.stopPropagation(); buyUp(b.dataset.up); });
  $('menuBody').querySelectorAll('[data-buy]').forEach(b => b.onclick = e => { e.stopPropagation(); buyItem(b.dataset.buy); });
  $('menuBody').querySelectorAll('[data-col]').forEach(b => b.onclick = e => { e.stopPropagation(); setColor(+b.dataset.col); });
  $('menuBody').querySelectorAll('[data-emo]').forEach(b => b.onclick = e => { e.stopPropagation(); emote(b.dataset.emo); });
  $('menuBody').querySelectorAll('[data-stk]').forEach(b => b.onclick = e => { e.stopPropagation(); setSticker(+b.dataset.stk); });
  $('menuBody').querySelectorAll('[data-chat]').forEach(b => b.onclick = e => { e.stopPropagation(); chat(+b.dataset.chat); closeMenu(); });
  $('menuBody').querySelectorAll('[data-race]').forEach(b => b.onclick = e => { e.stopPropagation(); askRace(b.dataset.race); closeMenu(); });
  $('menuBody').querySelectorAll('[data-pass]').forEach(b => b.onclick = e => { e.stopPropagation(); passOrder(+b.dataset.pass, b.dataset.w); setTimeout(() => renderMenu(), 300); });
  on('mHost', () => { closeMenu(); hostGame(); });
  on('mInvite', copyInvite);
  on('mSound', () => { muted = !muted; renderMenu(); });
  on('mMusic', () => { setMusic(!MUS.on); renderMenu(); });
  on('mCam', () => { S.camMode = (S.camMode + 1) % 3; renderMenu(); });
  on('mFS', () => { toggleFullscreen(); setTimeout(() => renderMenu(), 400); });
  on('mExit', () => { menuConfirm = true; renderMenu(); });
  on('mNo', () => { menuConfirm = false; renderMenu(); });
  on('mYes', () => { netQuit(); location.hash = ''; location.reload(); });
  const ni = $('mName');
  ni.addEventListener('input', () => { $('pName').value = cleanName(ni.value); try { localStorage.setItem('vo-name', cleanName(ni.value)); } catch (e) { } });
  ni.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') ni.blur(); });
}
tap($('menuBtn'), () => openMenu());
tap($('menuX'), () => closeMenu());
$('menu').addEventListener('click', e => { if (e.target === $('menu')) closeMenu(); });

// ---------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', e => {
  if (e.code === 'Escape' || (e.code === 'Tab' && S.mode !== 'title')) { e.preventDefault(); menuOpen() ? closeMenu() : openMenu(); return; }
  if (menuOpen()) return;
  keys[e.code] = true;
  if (S.mode !== 'drive') return;
  if (e.code === 'KeyE' || e.code === 'Enter') action();
  if (e.code === 'KeyH') horn();
  if (e.code === 'KeyC') S.camMode = (S.camMode + 1) % 3;
  if (e.code === 'KeyF') toggleFullscreen();
  if (e.code === 'KeyN') toggleBigMap($('bigmap').style.display !== 'flex');
  if (e.code === 'Escape' && $('bigmap').style.display === 'flex') toggleBigMap(false);
  if (e.code === 'KeyM') { muted = !muted; toast(muted ? '🔇 Звук вимкнено' : '🔊 Звук увімкнено'); }
  if (e.code === 'KeyN') { setMusic(!MUS.on); toast(MUS.on ? '🎵 Музика увімкнена' : '🎵 Музика вимкнена'); }
  const dn = /^Digit([1-5])$/.exec(e.code); if (dn && NET.role !== 'solo') emote(EMO[dn[1] - 1]);
});
addEventListener('keyup', e => { keys[e.code] = false; });
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
// сенсорні кнопки: кожен палець окремо — можна тримати газ і кермо й водночас тиснути інше; палець можна переводити між кнопками
const TBTN = [...document.querySelectorAll('#touch button')];
let tOn = new Set();
function touchSync(e) {
  const now = new Set();
  for (const t of e.touches) {
    const el = document.elementFromPoint(t.clientX, t.clientY), b = el && el.closest && el.closest('#touch button');
    if (b) now.add(b);
  }
  for (const b of TBTN) {
    const was = tOn.has(b), is = now.has(b), k = b.dataset.key;
    if (is && !was) { b.classList.add('on'); if (k) keys['T' + k] = true; else horn(); }
    if (!is && was) { b.classList.remove('on'); if (k) keys['T' + k] = false; }
  }
  tOn = now;
}
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) document.addEventListener(ev, e => {
  if (menuOpen() && ev === 'touchstart' && !e.target.closest('#touch')) { touchSync(e); return; }
  touchSync(e);
  // гра: без прокрутки, без зуму подвійним торканням і щипком
  const tg = e.target;
  if (tg.closest && (tg.closest('#touch') || tg.closest('#game') || tg.closest('#hud') && !tg.closest('#menu'))) { if (e.cancelable) e.preventDefault(); }
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('dblclick', e => e.preventDefault());
// мишка (ПК)
TBTN.forEach(b => {
  const k = b.dataset.key;
  b.addEventListener('mousedown', () => { if (k) keys['T' + k] = true; else horn(); b.classList.add('on'); });
  for (const x of ['mouseup', 'mouseleave']) b.addEventListener(x, () => { if (k) keys['T' + k] = false; b.classList.remove('on'); });
});
tap($('prompt'), () => action());
// повний екран: Android / iPad — справжній; iPhone — через «На початковий екран»
const fsEl = document.documentElement;
const canFS = !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
const isStandalone = () => navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
const inFS = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function goFullscreen() {
  if (inFS() || isStandalone()) return true;
  try { const r = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => { }); return true; } catch (e) { return false; }
}
function toggleFullscreen() {
  if (inFS()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  if (canFS) { goFullscreen(); return; }
  toast(isStandalone() ? 'Гра вже на весь екран 👍' : '📱 На iPhone: Поділитися ⬆️ → «На початковий екран». Звідти гра відкривається на весь екран', 'fs', 4);
}
const inp = () => ({
  up: keys.KeyW || keys.ArrowUp || keys.TArrowUp, down: keys.KeyS || keys.ArrowDown || keys.TArrowDown,
  left: keys.KeyA || keys.ArrowLeft || keys.TArrowLeft, right: keys.KeyD || keys.ArrowRight || keys.TArrowRight, brake: keys.Space || keys.TSpace,
});

const INTEREST = 1.4;   // зацікавленість перехожих
function horn() {
  if (S.mode !== 'drive' || S.hornCool > S.time) return;
  S.hornCool = S.time + 4; sfx.horn();
  toast('📢 «Безкоштовна перевірка зору! Підходьте до буса!»');
  let n = 0;
  if (NET.role === 'guest') { netSend({ t: 'horn', x: van.pos.x, z: van.pos.z, u: UP.horn }); return; }
  n = hornAt(van.pos.x, van.pos.z, UP.horn);
  if (n) setTimeout(() => toast(`👀 Зацікавилось людей: ${n}`), 500);
}
function hornAt(x, z, u = 0) {
  let n = 0; u = Math.max(0, Math.min(2, u | 0));
  for (const p of peds) if (p.state === 'walk' && !p.flagged && p.cool < S.time && Math.hypot(p.g.position.x - x, p.g.position.z - z) < 22 + u * 9 && Math.random() < Math.min(0.97, (0.5 + u * 0.12) * INTEREST)) { flag(p, true); n++; }
  return n;
}

// ---------------------------------------------------------------- реакції та сигнал друзям (кооператив)
const EMO = ['📯', '👍', '😂', '🔥', '💨'];
const EMO_TEX = {};
function emoTex(e) {
  if (EMO_TEX[e]) return EMO_TEX[e];
  const [c, g] = cv(128, 128);
  g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.font = `76px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 70);
  return (EMO_TEX[e] = tex(c));
}
const emoters = new Set();
function showEmote(V, e) {
  if (!V.emo) { V.emo = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true })); V.emo.scale.set(1.9, 1.9, 1); V.emo.renderOrder = 5; V.grp.add(V.emo); }
  V.emo.material.map = emoTex(e); V.emo.material.needsUpdate = true; V.emo.visible = true; V.emoT = 2.6; emoters.add(V);
}
function updateEmotes(dt) {
  for (const V of emoters) {
    V.emoT -= dt; const k = 1 - V.emoT / 2.6;
    V.emo.position.y = 5.2 + k * 1.4 + Math.sin(k * 18) * 0.08 * (1 - k);
    V.emo.material.opacity = Math.min(1, V.emoT * 2);
    const sc = 1.9 * Math.min(1, k * 6); V.emo.scale.set(sc, sc, 1);
    if (V.emoT <= 0 || !V.grp.visible) { V.emo.visible = false; emoters.delete(V); }
  }
}
function signalSound(v) { [0, 0.22, 0.44].forEach((d, k) => { tone(k === 2 ? 659 : 523, .16, 'square', .09 * v, d); tone(k === 2 ? 830 : 659, .16, 'square', .06 * v, d); }); }
let emoCool = 0;
function emote(e) {
  if (!EMO.includes(e) || S.mode === 'title' || NET.role === 'solo') return;
  const now = performance.now(); if (now < emoCool) return; emoCool = now + 700;
  showEmote(V, e); $('emoBar').style.display = 'none';
  if (e === '📯') signalSound(0.8); else sfx.click();
  netSend({ t: 'emote', e });
}
function remoteEmote(m) {
  const r = NET.remotes[m.f]; if (!r || !r.V || !EMO.includes(m.e) || S.mode === 'title') return;
  showEmote(r.V, m.e);
  if (m.e === '📯') {
    const d = Math.hypot(r.V.grp.position.x - van.pos.x, r.V.grp.position.z - van.pos.z);
    signalSound(Math.max(0.25, 1 - d / 160)); toast(`📯 ${r.name} сигналить тобі! (${Math.round(d)} м)`, 'sig' + r.id, 2);
  }
}
tap($('emoBtn'), () => { const b = $('emoBar'); b.style.display = b.style.display === 'flex' ? 'none' : 'flex'; $('chatBar').style.display = 'none'; });
document.querySelectorAll('#emoBar button[data-e]').forEach(b => tap(b, () => emote(b.dataset.e)));
$('chatBar').innerHTML = CHAT.map((c, i) => `<button data-i="${i}">${c}</button>`).join('');
$('chatBar').querySelectorAll('button').forEach(b => tap(b, () => chat(+b.dataset.i)));
tap($('chatBtn'), () => { const c = $('chatBar'); c.style.display = c.style.display === 'flex' ? 'none' : 'flex'; });

// ---------------------------------------------------------------- interactions
let near = null;   // {type:'ped', p} | {type:'wash'}
function inWash() { const z = washZone; if (!z) return false; const dx = van.pos.x - z.ox, dz = van.pos.z - z.oz, a = dx * z.c - dz * z.s, b = dx * z.s + dz * z.c; return a > z.x0 && a < z.x1 && b > z.z0 && b < z.z1; }
function findNear() {
  if (Math.abs(van.speed) > 2.5) return null;
  if (inWash()) return { type: 'wash' };
  if (inGas() && van.fuel < 0.97) return { type: 'gas' };
  let best = null, bd = 9;
  for (const p of peds) if (p.flagged && (p.state === 'walk' || p.state === 'queue')) { const d = p.g.position.distanceTo(van.pos) - (p.state === 'queue' ? 3 : 0); if (d < bd) { bd = d; best = p; } }
  return best ? { type: 'ped', p: best } : null;
}
function action() {
  if (S.mode !== 'drive' || !near) return;
  if (near.type === 'wash') {
    if (van.dirt < 0.05) { toast('Бус і так блищить ✨'); return; }
    if (S.money < 50) { toast('Мийка коштує 50 ₴ — спершу заробіть 🙂'); return; }
    S.money -= 50; if (NET.role === 'guest') netSend({ t: 'spend', v: 50 });
    S.mode = 'wash'; S.washT = 2.2; sfx.wash(); toast('🚿 Миємо бус...'); return;
  }
  if (near.type === 'gas') { refuel(); return; }
  const p = near.p, pid = peds.indexOf(p);
  if (van.dirt > 0.6 && Math.random() < 0.65 / INTEREST) {
    sfx.bad(); toast(`${p.cust.name}: «Фу, який брудний бус... Може іншим разом»`);
    if (NET.role === 'guest') netSend({ t: 'refuse', pid }); else { flag(p, false); p.cool = S.time + 30; repAdd(-2); }
    return;
  }
  sfx.click();
  van.locked = true; van.speed = 0;
  if (NET.role === 'guest') { S.invite = { pid }; S.inviteT = S.time; netSend({ t: 'invite', pid }); toast(`Кличемо ${p.cust.name}... 🚶`); return; }
  p.state = 'toVan'; p.target = 'local'; p.inviteT = 0; S.invite = p;
  toast(`${p.cust.name} іде до буса 🚶`);
}

// ---------------------------------------------------------------- modal: eye test & frames
const modal = $('modal');
const FRAMES = [
  { id: 'classic', name: 'Класика', price: 850, s: 'чорна прямокутна', cost: 0 },
  { id: 'bright', name: 'Яскрава', price: 1250, s: 'кругла кольорова', cost: 0 },
  { id: 'kids', name: 'Дитячі', price: 900, s: 'гнучкі, не ламаються', cost: 2500 },
  { id: 'sun', name: 'Сонцезахисні', price: 1100, s: 'з UV-фільтром', cost: 3000 },
  { id: 'sport', name: 'Спортивні', price: 1500, s: 'міцні, не злітають', cost: 4000 },
  { id: 'premium', name: 'Преміум', price: 2300, s: 'титан, золото', cost: 6000 },
];
const LENSES = [
  { id: 'basic', ic: '🔘', name: 'Звичайні', price: 350, s: 'прості й недорогі', cost: 0 },
  { id: 'blue', ic: '💻', name: 'Антиблік', price: 650, s: 'для екранів і комп’ютера', cost: 0 },
  { id: 'poly', ic: '🛡', name: 'Ударостійкі', price: 700, s: 'не б’ються — для дітей і спорту', cost: 2500 },
  { id: 'photo', ic: '🌗', name: 'Хамелеон', price: 900, s: 'темніють на сонці', cost: 3500 },
  { id: 'thin', ic: '💎', name: 'Тонкі 1.67', price: 1100, s: 'тонкі й легкі при сильному зорі', cost: 5000 },
  { id: 'prog', ic: '👓', name: 'Прогресивні', price: 1400, s: 'і вдалину, і зблизька', cost: 7000 },
];
// куплені в гаражі оправи й лінзи
const SHOP = new Set((v => Array.isArray(v) ? v : [])(LS.get('vo-shop', [])));
const owned = it => !it.cost || SHOP.has(it.id);
const frameOn = id => owned(FRAMES.find(f => f.id === id));
const PREF = { classic: 'Мені щось класичне, без вибриків', bright: 'Хочу яскраве, щоб усі помітили!', premium: 'Хочу найкраще, на якості не економлю', sun: 'Сонце й сніг аж сліплять — захистіть очі!', kids: 'Хочу такі, щоб не зламались на перерві!', sport: 'Займаюсь спортом — потрібні міцні, щоб не злітали' };
const LPREF = { basic: 'Мені аби бачити — і щоб недорого', blue: 'Цілими днями дивлюсь в екран — очі втомлюються', poly: 'Окуляри в мене постійно падають і б’ються', photo: 'Я багато на вулиці й за кермом — сонце сліпить', thin: 'Старі скельця товсті й важкі, як лупи', prog: 'Хочу бачити і вдалину, і газету — без двох пар окулярів' };
// покупки: спершу з гаманця, решта — із сьогоднішнього заробітку
const canPay = sum => Math.max(0, BANK) + Math.max(0, S.mode === 'title' ? 0 : S.money) >= sum;
function pay(sum) {
  if (!canPay(sum)) { sfx.bad(); toast(`Не вистачає ${(sum - Math.max(0, BANK) - Math.max(0, S.money)).toLocaleString('uk-UA')} ₴ (гаманець + заробіток за сьогодні) — попрацюй ще 🙂`); return false; }
  const fromBank = Math.min(Math.max(0, BANK), sum), rest = sum - fromBank;
  BANK -= fromBank; LS.set('vo-bank', BANK);
  if (rest) { S.money -= rest; if (NET.role === 'guest') netSend({ t: 'spend', v: rest }); updateHUD(); }
  return true;
}
function buyItem(id) {
  const it = FRAMES.find(x => x.id === id) || LENSES.find(x => x.id === id); if (!it || owned(it)) return;
  if (!pay(it.cost)) return;
  SHOP.add(id); LS.set('vo-shop', [...SHOP]); sfx.coin(); fanfare();
  toast(`${FRAMES.includes(it) ? '🕶 Нова оправа' : '🔍 Нові лінзи'}: ${it.name}! Тепер можна пропонувати клієнтам`); renderMenu();
}
function frameSVG(id) {
  if (id === 'classic') return `<svg viewBox="0 0 120 50"><g fill="none" stroke="#1d1d1d" stroke-width="5"><rect x="8" y="10" width="44" height="30" rx="6"/><rect x="68" y="10" width="44" height="30" rx="6"/><path d="M52 20q8-6 16 0"/></g></svg>`;
  if (id === 'bright') return `<svg viewBox="0 0 120 50"><g fill="none" stroke-width="5"><circle cx="32" cy="26" r="19" stroke="#e0453a"/><circle cx="88" cy="26" r="19" stroke="#2f8fcf"/><path d="M51 22q9-7 18 0" stroke="#f5b400"/></g></svg>`;
  if (id === 'sun') return `<svg viewBox="0 0 120 50"><g stroke="#2b2b2b" stroke-width="4"><path d="M8 12h44l-3 18q-3 12-17 12h-6q-14 0-16-14z" fill="#3a4450"/><path d="M112 12h-44l3 18q3 12 17 12h6q14 0 16-14z" fill="#3a4450"/><path d="M52 18q8-6 16 0" fill="none"/></g><path d="M15 19h12M75 19h12" stroke="#a9bccb" stroke-width="3"/></svg>`;
  if (id === 'kids') return `<svg viewBox="0 0 120 50"><g fill="none" stroke-width="7"><circle cx="32" cy="27" r="17" stroke="#39a86a"/><circle cx="88" cy="27" r="17" stroke="#8a5cd6"/><path d="M49 24q11-8 22 0" stroke="#f5b400"/></g></svg>`;
  if (id === 'sport') return `<svg viewBox="0 0 120 50"><path d="M6 18q54-20 108 0l-6 15q-20 10-40 0l-8-4-8 4q-20 10-40 0z" fill="rgba(255,120,40,.35)" stroke="#e0453a" stroke-width="4"/><path d="M6 18l-4-5M114 18l4-5" stroke="#222" stroke-width="4"/></svg>`;
  return `<svg viewBox="0 0 120 50"><g fill="rgba(120,150,170,.18)" stroke="#c9a34a" stroke-width="3"><path d="M8 12h44q2 0 1 8l-4 14q-3 8-14 8h-10q-13 0-15-14z"/><path d="M112 12h-44q-2 0-1 8l4 14q3 8 14 8h10q13 0 15-14z"/><path d="M53 16q7-5 14 0" fill="none"/></g></svg>`;
}
function drawChart(c) {
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  const L = 'ШБМНКИ', sizes = [70, 52, 40, 31, 24, 18, 13];
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let y = 46;
  sizes.forEach((s, r) => {
    g.font = `700 ${s}px ${FONT}`; const n = Math.min(r + 1, 6) + (r > 4 ? 1 : 0);
    for (let k = 0; k < n; k++) g.fillText(L[Math.floor(Math.random() * 6)], c.width * (k + .5) / n, y);
    y += s * 1.28 + 4;
  });
}
// ---- перевірка: два ока → діагноз → оправа → лінзи; від кожного кроку залежить задоволеність клієнта
const DX_INFO = { 'Міопія': 'короткозорість: погано бачить вдалину, лінзи «мінус»', 'Гіперметропія': 'далекозорість: погано бачить зблизька, лінзи «плюс»', 'Пресбіопія': 'вікова далекозорість, буває після 45 років', 'Анізометропія': 'ока помітно різні — різниця від 1 D. У окулярах різниця лінз — не більше 1.5 D, інакше паморочиться голова: при більшій різниці роби компроміс' };
const DX_FAKE = ['Глаукома', 'Катаракта', 'Масло', 'Терапія', 'Кон’юнктивіт', 'Ячмінь', 'Дальтонізм', 'Ангіна', 'Вітамін', 'Мігрень'];
const fmtD = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
// задоволеність прихована: гравець бачить лише реакції клієнта
const SAT_SHOW = false;
function satHTML(v) { if (!SAT_SHOW) return rushHTML(); return `<div class="sat" id="sat"><span>${v >= 70 ? '😊' : v >= 45 ? '🙂' : v >= 30 ? '😕' : '😠'} Задоволеність</span><div class="rbar"><i style="width:${v}%"></i></div><b>${Math.round(v)}%</b></div>`; }
// клієнт, що поспішає: таймер на всю перевірку
let RUSH = null;
function rushHTML() { return RUSH ? `<div class="rush" id="rushT">⏱ Дуже поспішає · <b>${Math.max(0, Math.ceil((RUSH.end - performance.now()) / 1000))}</b> с</div>` : ''; }
let RUSH_OUT = null;
function rushStop() { if (RUSH) { clearInterval(RUSH.iv); RUSH = null; } }
function openCheck(p) {
  S.mode = 'modal'; const c = p.cust;
  if (c.dR == null) eyes(c);   // клієнт зі старої версії (кооператив)
  // у кооперативі клієнта міг «створити» хост — потреби підганяємо під свій асортимент
  if (c.lux) { c.pref = luxF(); c.lens = luxL(); }
  if (!frameOn(c.pref)) c.pref = c.type === 'child' || c.type === 'blogger' ? 'bright' : 'classic';
  if (!owned(LENSES.find(x => x.id === c.lens) || LENSES[0])) c.lens = c.type === 'biz' || c.type === 'blogger' ? 'blue' : 'basic';
  rushStop();
  if (c.rush) {
    RUSH = { end: performance.now() + c.rush * 1000, iv: 0 };
    RUSH.iv = setInterval(() => {
      if (!RUSH) return; const left = Math.ceil((RUSH.end - performance.now()) / 1000), el = $('rushT');
      if (el) { el.querySelector('b').textContent = Math.max(0, left); el.classList.toggle('hot', left <= 10); }
      if (left <= 10 && left > 0) tone(880, .05, 'square', .03);
      if (left <= 0 && S.mode === 'modal' && $('fin') == null) { rushStop(); sfx.bad(); RUSH_OUT.reviews.push(2); finishCard(RUSH_OUT, '⏱', `${c.name} не дочекалась`, '«Все, я запізнююсь! Іншим разом...» — клієнт поспішав і пішов, не дочекавшись кінця перевірки.'); }
    }, 250);
  }
  const out = { pid: peds.indexOf(p), reviews: [], sale: null, referral: false, my: {} }; RUSH_OUT = out;
  const ck = { p, c, out, sat: 40, frame: null, lensT: null, misses: 0 };
  const dev = v => UP.device ? Math.round(v / 2 / 0.5) * 0.5 : 0;
  const L = { R: dev(c.dR), L: dev(c.dL) }, last = { R: Math.abs(c.dR - L.R), L: Math.abs(c.dL - L.L) }, D = { R: c.dR, L: c.dL };
  let eye = 'R';
  modal.style.display = 'flex';
  modal.innerHTML = `<div class="card">${satHTML(ck.sat)}
    <div class="van-in"><span class="tag">Крок 1 з 4 · Перевіримо зір — кожне око окремо</span><h2>${c.name}, ${c.age} р.</h2><p class="quote">«${c.complaint}»</p>${CT_TAG[c.type] ? `<div class="hint" style="margin-top:6px;font-weight:800">${CT_TAG[c.type]}</div>` : ''}${c.rush ? '<div class="hint" style="margin-top:4px;font-weight:800;color:#ffd0c8">⏱ Весь час дивиться на годинник: «Тільки швидко, будь ласка!»</div>' : ''}</div>
    <div class="check"><canvas id="chart" width="440" height="560"></canvas>
      <div class="lens"><div class="lbl" id="eyeLbl"></div>
        ${['R', 'L'].map(e => `<div class="eye" data-e="${e}"><div class="en">${e === 'R' ? '👁 Праве (OD)' : '👁 Ліве (OS)'}</div><div class="lensrow"><button data-m="${e}">−</button><div id="lv${e}">0.00</div><button data-p="${e}">+</button></div><div class="rows" id="rows${e}"></div></div>`).join('')}
        <div class="diffL" id="diffL"></div>
        <div class="react" id="react">«Подивлюсь на таблицю...»</div>
        ${UP.device ? '<div class="hint" id="dev" style="font-weight:800;color:#1f6f9f"></div>' : ''}
        <div class="hint">Перевір обидва ока — вони можуть відрізнятися! Торкнись ока, щоб закрити інше заслінкою. «Мінус» — для тих, хто погано бачить вдалину, «плюс» — зблизька.</div>
        <button class="primary" id="ok">Зір підібрано ✔</button>
      </div></div></div>`;
  const chart = $('chart'); drawChart(chart);
  const rowsOf = err => Math.max(1, Math.min(7, 7 - Math.round(err * 2)));
  const upd = (changed) => {
    const err = Math.abs(D[eye] - L[eye]);
    chart.style.filter = `blur(${(err * 2.2).toFixed(1)}px)`;
    for (const e of ['R', 'L']) {
      $('lv' + e).textContent = fmtD(L[e]) + ' D';
      const r = rowsOf(Math.abs(D[e] - L[e]));
      $('rows' + e).innerHTML = Array.from({ length: 7 }, (_, k) => `<i class="${k < r ? 'on' : ''}"></i>`).join('') + ` ${r}/7`;
      modal.querySelector(`.eye[data-e="${e}"]`).classList.toggle('on', e === eye);
    }
    const dd = Math.abs(L.R - L.L), de = $('diffL'); de.textContent = `Різниця між лінзами: ${dd.toFixed(1)} D${dd > 1.5 ? ' — забагато! (макс 1.5)' : ''}`; de.classList.toggle('bad', dd > 1.5);
    $('eyeLbl').textContent = eye === 'R' ? 'Ліве око закрите — дивиться правим' : 'Праве око закрите — дивиться лівим';
    let r;
    if (!changed) r = err === 0 ? '«Цим оком я все бачу чудово!»' : err >= 2 ? '«Ой, бачу лише верхню букву...»' : '«Щось розмито, особливо внизу»';
    else if (err === 0) { r = '«Ого! Бачу навіть найменші букви!» 🤩'; sfx.good(); }
    else if (err < last[eye]) { r = pick(['«Краще! Ще трошки...» 👍', '«О, вже чіткіше!»', '«Так-так, краще!»']); sfx.click(); }
    else { r = pick(['«Ой, гірше стало...» 😵', '«Ні-ні, все попливло»', '«Гірше!»']); sfx.click(); }
    $('react').textContent = r; last[eye] = err;
    if ($('dev') && Math.abs(D.R - D.L) > 1.5 && Math.abs(L.R - L.L) > 1.5) $('dev').textContent = '🔬 Прилад: очі дуже різні — зблизь лінзи до різниці 1.5 D';
    else if ($('dev')) $('dev').textContent = err === 0 ? '🔬 Прилад: для цього ока лінза ідеальна ✔' : `🔬 Прилад: тисни «${D[eye] > L[eye] ? '+' : '−'}»`;
  };
  modal.querySelectorAll('.eye').forEach(el => el.onclick = () => { if (eye !== el.dataset.e) { eye = el.dataset.e; sfx.click(); upd(false); } });
  modal.querySelectorAll('[data-m]').forEach(b => b.onclick = e => { e.stopPropagation(); eye = b.dataset.m; if (L[eye] > -6) { L[eye] -= 0.5; upd(true); } });
  modal.querySelectorAll('[data-p]').forEach(b => b.onclick = e => { e.stopPropagation(); eye = b.dataset.p; if (L[eye] < 6) { L[eye] += 0.5; upd(true); } });
  $('ok').onclick = () => {
    // різниця між очима > 1.5 D: в окулярах різниця лінз має бути ≤ 1.5 D (компроміс) — тоді похибка на компроміс не штрафується
    const tol = Math.max(0, Math.abs(c.dR - c.dL) - 1.5);
    const eR = Math.max(0, Math.abs(c.dR - L.R) - tol), eL = Math.max(0, Math.abs(c.dL - L.L) - tol);
    const pts = e => e === 0 ? 10 : e <= 0.5 ? 0 : e <= 1 ? -10 : -18;
    ck.sat = Math.max(0, Math.min(100, ck.sat + pts(eR) + pts(eL)));
    ck.lens = { ...L }; ck.err = Math.max(eR, eL);
    if (eR === 0 && eL === 0 && c.d !== 0) out.my.perfect = 1;
    if (c.dR === 0 && c.dL === 0) {
      if (ck.err === 0) {
        out.reviews.push(5); out.referral = c.type === 'blogger' ? 4 : 2; sfx.good(); if (c.type === 'blogger') out.my.viral = 1;
        return finishCard(out, '👁️ 100%', `Зір у ${c.name} — відмінний! Окуляри не потрібні.`, '«Дякую! Розкажу сусідам про вас!» — кілька людей поруч теж захотіли перевіритись.');
      }
      out.reviews.push(3); sfx.bad();
      return finishCard(out, '🤨', 'Окуляри не знадобились', `«Здається, з цими лінзами гірше, ніж без них... Мабуть, зір у мене нормальний.» — у ${c.name} здоровий зір: обидва ока бачать без лінз (0.00).`);
    }
    if (ck.err >= 1.5) {
      out.reviews.push(2); sfx.bad();
      return finishCard(out, '😕', 'Лінзи підібрано неточно', `«Я все ще погано бачу... Мабуть, не буду замовляти.» — ${c.name} пішла без окулярів. Підбирай уважніше: стеж, скільки рядків читає <b>кожне</b> око.`);
    }
    if (Math.abs(L.R - L.L) > 1.5) {
      out.reviews.push(3); sfx.bad();
      return finishCard(out, '😵‍💫', 'Голова паморочиться', `Лінзи: праве ${fmtD(L.R)}, ліве ${fmtD(L.L)} — різниця між ними ${Math.abs(L.R - L.L).toFixed(1)} D, а більше 1.5 D очі не витримують. «Ой, у цих лінзах аж голова паморочиться... Ні, не буду брати.» Підказка: зменш різницю між лінзами до 1.5 D — це компроміс, і клієнт буде задоволений.`);
    }
    if (tol > 0) toast(`👍 Компроміс: різниця лінз ${Math.abs(L.R - L.L).toFixed(1)} D — голова не паморочиться`, 'aniso', 3);
    stepWords(ck);
  };
  upd(false);
}
function satBump(ck, v, el) {
  ck.sat = Math.max(0, Math.min(100, ck.sat + v));
  if (ck.sat < 18 && !ck.gone) { ck.gone = true; setTimeout(() => { if (S.mode !== 'modal' || $('fin')) return; ck.out.reviews.push(1); sfx.bad(); finishCard(ck.out, '😠', `${ck.c.name} пішла посеред перевірки`, '«Ви взагалі розумієте, що робите?! Піду в іншу оптику.» — клієнтові зовсім не сподобалось.'); }, 700); }
  const old = $('sat'); if (old) { old.outerHTML = satHTML(ck.sat); const n = $('sat'); n.classList.add(v >= 0 ? 'up' : 'down'); }
  if (el) { el.classList.remove('shake'); void el.offsetWidth; if (v < 0) el.classList.add('shake'); }
}
function stepWords(ck) {
  const c = ck.c, right = c.dx;
  const pool = ['Міопія', 'Гіперметропія', 'Пресбіопія', 'Анізометропія'].filter(w => right.includes(w) || w === 'Міопія' || w === 'Гіперметропія' || Math.random() < 0.6);
  const fake = DX_FAKE.slice().sort(() => Math.random() - 0.5).slice(0, 8 - pool.length);
  const words = [...pool, ...fake].sort(() => Math.random() - 0.5);
  modal.innerHTML = `<div class="card">${satHTML(ck.sat)}
    <div class="van-in"><span class="tag">Крок 2 з 4 · Діагноз</span><h2>Праве ${fmtD(ck.lens.R)} · Ліве ${fmtD(ck.lens.L)}</h2><p class="quote">${c.name}, ${c.age} р.: «Що там у мене, лікарю?»</p></div>
    <div class="body"><div class="say" style="padding:0 0 10px">Обери всі слова, які стосуються діагнозу ${c.name}. За кожне правильне задоволеність росте, за зайве — падає.</div>
      <div class="words">${words.map(w => `<button data-w="${w}">${w}</button>`).join('')}</div>
      <details class="crib"><summary>📖 Шпаргалка</summary>${Object.entries(DX_INFO).map(([k, v]) => `<div><b>${k}</b> — ${v}</div>`).join('')}</details>
      <button class="primary" id="dxOk" style="margin-top:12px">Діагноз поставлено ✔</button></div></div>`;
  modal.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    if (b.disabled) return; b.disabled = true;
    if (right.includes(b.dataset.w)) { b.classList.add('ok'); sfx.good(); satBump(ck, 7); }
    else { b.classList.add('bad'); sfx.bad(); satBump(ck, -11, b); }
  });
  $('dxOk').onclick = () => {
    const missed = right.filter(w => !modal.querySelector(`[data-w="${w}"]`).classList.contains('ok'));
    if (missed.length) { satBump(ck, -8 * missed.length); toast(`🩺 Пропущено: ${missed.join(', ')}`, 'dx', 3); }
    else if (right.length) { ck.out.my.dx = 1; }
    if (c.noBuy && !ck.gone) { ck.out.reviews.push(3); sfx.bad(); return finishCard(ck.out, '🤷', `${c.name} нічого не купуватиме`, `«Дякую, що перевірили, але окуляри мені не потрібні. Якось обійдусь...» — зір у ${c.name} поганий, але людина просто не хоче нічого купувати. Таке буває 🙂`); }
    stepPick(ck, 'frame');
  };
}
// крок 3 — оправа, крок 4 — лінзи: вгадай за описом клієнта, що йому треба
function stepPick(ck, kind) {
  const c = ck.c, isF = kind === 'frame', LIST = isF ? FRAMES : LENSES, need = isF ? c.pref : c.lens;
  const granny = isF && c.type === 'granny'; let misses = 0;
  const holK = holOf(S.day) ? 2 : 1;
  const strong = Math.max(Math.abs(ck.lens.R), Math.abs(ck.lens.L));
  const price = it => isF ? it.price : Math.round((it.price + strong * 80) / 10) * 10;
  modal.innerHTML = `<div class="card">${satHTML(ck.sat)}
    <div class="van-in"><span class="tag">Крок ${isF ? 3 : 4} з 4 · ${isF ? 'Оправа' : 'Лінзи'}</span><h2>${c.name}, ${c.age} р.</h2>
      <div class="look">🧍 ${c.look}</div>${isF ? '' : `<div class="hint" style="margin-top:4px">Оправа: ${ck.frame.name}</div>`}</div>
    <div class="frames">${LIST.map((it, k) => { const lock = !owned(it); return `<div class="frame${lock ? ' lock' : ''}" data-k="${k}">${isF ? frameSVG(it.id) : `<div class="lic">${it.ic}</div>`}<div class="n">${lock ? '🔒 ' : ''}${it.name}</div><div class="s">${it.s}</div><div class="p">${lock ? 'у гаражі ' + it.cost.toLocaleString('uk-UA') + ' ₴' : price(it) + ' ₴'}</div></div>`; }).join('')}</div>
    ${granny ? '<div style="padding:8px 20px 0"><button class="sec" id="chain">🔗 Запропонувати ланцюжок для окулярів · +150 ₴</button></div>' : ''}
    <div class="say" id="say">${isF ? 'Яка оправа пасуватиме цій людині? Вгадай з першого разу — задоволеність зросте.' : 'Які лінзи потрібні? Подумай, чим людина займається.'}${holK > 1 && isF ? ' 🎁 Сьогодні свято — чайові подвійні!' : ''}</div>
    <div style="padding:0 20px 18px"><button class="ghost" id="no">Клієнт іде без покупки</button></div></div>`;
  let chain = false;
  if (granny) $('chain').onclick = () => {
    chain = !chain; sfx.click(); ck.chain = chain;
    $('chain').textContent = chain ? '✅ Ланцюжок додано · +150 ₴ (натисни, щоб прибрати)' : '🔗 Запропонувати ланцюжок для окулярів · +150 ₴';
    $('say').textContent = chain ? '«Ой, ланцюжок! Тепер не загублю окуляри!» 👵' : 'Яка оправа пасуватиме цій людині?';
  };
  const choose = it => {
    if (isF) { ck.frame = it; ck.fPrice = price(it); ck.fMatch = it.id === need; stepPick(ck, 'lens'); }
    else { ck.lensT = it; ck.lPrice = price(it); ck.lMatch = it.id === need; checkout(ck); }
  };
  modal.querySelectorAll('.frame').forEach(el => el.onclick = () => {
    const it = LIST[+el.dataset.k];
    if (!owned(it)) { sfx.bad(); $('say').textContent = `🔒 ${it.name} ще не закуплено — відкрий у Гаражі за ${it.cost.toLocaleString('uk-UA')} ₴ (Меню → Гараж).`; return; }
    if (it.id === need) {
      sfx.good(); satBump(ck, misses ? 0 : 12);
      $('say').textContent = misses ? '«О, оце вже краще!»' : pick(['«Саме те, що треба!» 😍', '«Як ви вгадали?!»', '«Ідеально!»']);
      setTimeout(() => choose(it), 650); return;
    }
    misses++; sfx.bad(); satBump(ck, -14, el);
    if (ck.gone) return;
    if (misses >= 2) { $('say').textContent = '«Ну... гаразд, хай буде це.» 😐'; setTimeout(() => choose(it), 900); return; }
    $('say').textContent = c.lux ? '«Ні-ні! Я ж кажу — мені найдорожче, що у вас є!» 💎' : `«Хм, це не зовсім моє... ${isF ? PREF[need] : LPREF[need]}»`;
  });
  $('no').onclick = () => { ck.out.reviews.push(3); finishCard(ck.out, '🙂', 'Перевірку зроблено', '«Дякую за безкоштовну перевірку, подумаю над окулярами.»'); };
}
function checkout(ck) {
  if (ck.chain) ck.sat = Math.min(100, ck.sat + 5);
  const { c, out } = ck, holK = holOf(S.day) ? 2 : 1, sat = ck.sat, eyesOk = ck.err === 0;
  if (sat < 52) {
    out.reviews.push(sat < 25 ? 1 : 2); sfx.bad();
    return finishCard(out, '😠', 'Клієнт пішов без покупки', `«Щось мені все це не до душі...» — ${c.name} вирішила не замовляти. Уважніше з діагнозом, оправою й лінзами!`);
  }
  const stars = sat >= 85 ? 5 : sat >= 65 ? 4 : sat >= 50 ? 3 : 2;
  out.reviews.push(stars);
  const tip = ((sat >= 85 ? 150 : sat >= 70 ? 60 : 0) + (c.type === 'biz' && eyesOk && sat >= 75 ? 450 : 0)) * holK, extra = ck.chain ? 150 : 0;
  const total = ck.fPrice + ck.lPrice + tip + extra;
  if (c.type === 'granny' && sat >= 70) { out.my.granny = 1; out.referral = 2; }
  if (c.type === 'biz' && eyesOk && sat >= 75) out.my.biz = 1;
  if (c.type === 'blogger' && sat >= 90) { out.my.viral = 1; out.referral = 4; }
  if (ck.frame.id === 'sun') out.my.shades = 1;
  if (ck.chain) out.my.chain = 1;
  out.sale = { name: c.name, total, i: ck.p.i, j: ck.p.j }; sfx.coin();
  const say = c.type === 'biz' && out.my.biz ? `«Швидко і якісно — поважаю. Ось ${450 * holK} ₴ чайових!» 💼`
    : out.my.granny ? '«Ой, дякую, дитино! Усім подругам розкажу — чекайте гостей!» 👵'
    : out.my.viral ? '«Ідеально! Вже виклала сторіз — до вас ідуть мої підписники!» 📱'
    : c.type === 'child' && ck.fMatch ? '«Ура! Як у супергероя!» 🦸'
    : sat >= 85 ? `«Найкращі окуляри в моєму житті! Ось ${150 * holK} ₴ на каву» ☕` : sat >= 65 ? '«Дякую, гарно вийшло!»' : '«Ну... нормально.»';
  finishCard(out, '👓', `Замовлення для ${c.name} оформлено! ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}`,
    `${say}${ck.chain ? '<br>🔗 І ланцюжок — «щоб не загубити»!' : ''}${holK > 1 && tip ? '<br>🎁 Святкові чайові ×2!' : ''}
    <div class="recap">Праве ${fmtD(ck.lens.R)} · Ліве ${fmtD(ck.lens.L)} · ${ck.frame.name} ${ck.fMatch ? '✅' : '➖'} · ${ck.lensT.name} ${ck.lMatch ? '✅' : '➖'}</div>
    <span class="yel">Окуляри виготовлять в офісі 👓</span> — коли будуть готові, <b>забери коробку в офісі</b> (👓 на мапі) і довези клієнту в руки. Оплата ${total} ₴ при отриманні.`);
}
function finishCard(out, icon, title, text) {
  rushStop();
  modal.innerHTML = `<div class="card"><div class="body"><div class="big">${icon}</div><h2 style="text-align:center;margin:0 0 8px">${title}</h2><p style="font-weight:600;line-height:1.5">${text}</p><button class="primary" id="fin">Далі в дорогу 🚐</button></div></div>`;
  $('fin').onclick = () => {
    modal.style.display = 'none'; if (S.mode === 'modal') S.mode = 'drive';
    van.locked = false; S.invite = null;
    const my = out.my || {};
    if (my.perfect) stat('perfect', 1); if (my.granny) stat('grannies', 1);
    for (const k of ['biz', 'viral', 'shades', 'chain']) if (my[k]) unlock(k);
    stat('checks');
    if (NET.role === 'guest') netSend({ t: 'result', o: out }); else applyOutcome(out, { x: van.pos.x, z: van.pos.z, h: van.h }, false);
    updateHUD();
  };
}
// результат перевірки застосовує хост (або гра в соло)
function applyOutcome(o, vs, remote, rid) {
  const p = peds[o.pid]; if (!p) return;
  S.checks++; o.reviews.forEach(r => { S.reviews.push(r); repAdd(r >= 5 ? 2 : r >= 4 ? 1 : r <= 2 ? -3 : 0); });
  taskCheck(p); if (rems().length) { teamCount(); raceCheck(rid || NET.me); }
  if (o.sale) {
    S.sold++;
    const owner = rid || NET.me;
    S.orders.push({ id: ++S.orderId, ...o.sale, readyAt: S.time + MAKE_TIME, state: 'making', marker: null, owner, on: rid ? (NET.nums[rid] || 2) : NET.n });
    if (remote) toast(`👓 ${remote}: продано окуляри — ${o.sale.name}`);
  } else if (remote) toast(`👁 ${remote}: перевірено зір — ${p.cust ? p.cust.name : 'клієнт'}`);
  flag(p, false); p.cool = S.time + 40; p.state = 'leave'; p.inviteT = 0; p.g.visible = true;
  const h = vs.h || 0;
  p.g.position.set(vs.x - Math.cos(h) * 2 + Math.sin(h) * 0.3, 0, vs.z + Math.sin(h) * 2 + Math.cos(h) * 0.3);
  if (o.referral) {
    const R = Math.min(4, o.referral === true ? 2 : o.referral | 0), rad = R > 2 ? 90 : 45; let n = 0;
    for (const q of peds) if (n < R && q.state === 'walk' && !q.flagged && Math.hypot(q.g.position.x - vs.x, q.g.position.z - vs.z) < rad) { flag(q, true); n++; }
    if (n > 2) { toast(`📱 Підписники блогерки йдуть до вас: ${n} людей!`); netToast(`📱 Підписники блогерки йдуть до вас: ${n} людей!`); }
  }
}

// ---------------------------------------------------------------- нагороди, рекорди, репутація, завдання, змагання (функції)
function fanfare() { [523, 659, 784, 1046].forEach((f, k) => tone(f, .22, 'triangle', .13, k * .1)); }
function unlock(id) {
  const a = ACH.find(x => x.id === id); if (!a || ACHS[id]) return;
  ACHS[id] = 1; LS.set('vo-ach', ACHS); (S.dayAch = S.dayAch || []).push(a.ic + ' ' + a.n);
  if (a.r) { BANK += a.r; LS.set('vo-bank', BANK); }
  fanfare(); toast(`🏅 Нагорода «${a.n}» ${a.ic}${a.r ? ` · +${a.r.toLocaleString('uk-UA')} ₴ у гаманець` : ''}`);
  const st = STK.find(s => s[2] && s[2] === achN()); if (st) setTimeout(() => toast(`🎨 Нова наліпка на бус: ${st[0]} — у меню`), 1600);
  if (NET.role !== 'solo') netToast(`🏅 ${myName()}: нагорода «${a.n}» ${a.ic}`);
}
function checkAch() { for (const a of ACH) if (a.ok && !ACHS[a.id] && a.ok()) unlock(a.id); }
function stat(k, n = 1) { ST[k] = (ST[k] || 0) + n; LS.set('vo-st', ST); checkAch(); }
function record(k, v, lower) {
  if (!(v > 0)) return false;
  const old = REC[k]; if (old && (lower ? v >= old : v <= old)) return false;
  REC[k] = lower ? Math.round(v * 10) / 10 : Math.round(v); LS.set('vo-rec', REC); S.newRec[k] = 1; return true;
}
const hourNow = () => 9 + Math.min(1, S.time / dayLen(S.day)) * 9;
function onDeliver(m) {
  stat('deliv'); if (m.vil) stat('village');
  if (S.wx === 'ice') unlock('ice');
  if (hourNow() >= 17) unlock('night');
  const had = REC.fast; if (record('fast', +m.fast || 0, true) && had) toast(`⚡ Новий рекорд: доставка за ${REC.fast.toFixed(1)} с!`);
}
// штраф (відшкодування) — гроші можуть піти в мінус
function fine(sum, text, key) {
  if (S.mode !== 'drive') return;
  if (key && (S.msgCool['f' + key] || 0) > S.time) return; if (key) S.msgCool['f' + key] = S.time + 3;
  sum = Math.round(sum / 10) * 10; S.money -= sum; if (NET.role === 'guest') netSend({ t: 'spend', v: sum });
  sfx.bad(); toast(`${text} −${sum.toLocaleString('uk-UA')} ₴`); stat('fines', 1); updateHUD();
}
function crash() {
  S.crashes++; S.cleanT = 0;
  if (S.time > (S.repCool || 0)) { S.repCool = S.time + 4; repAdd(-1); }
}
// репутація району 0–100: від неї залежить, скільки людей шукає оптику
const repFace = r => r >= 75 ? '🤩' : r >= 50 ? '🙂' : r >= 25 ? '😐' : '😟';
function repAdd(v) {
  if (!v) return;
  if (NET.role === 'guest') { netSend({ t: 'rep', v }); return; }
  const a = Math.floor(S.rep / 25); S.rep = Math.max(0, Math.min(100, S.rep + v)); const b = Math.floor(S.rep / 25);
  if (b > a) msgAll(`🏙 Репутація району зросла ${repFace(S.rep)} — клієнтів побільшає!`);
  else if (b < a) msgAll(`🏙 Репутація району впала ${repFace(S.rep)} — клієнтів поменшає. Їдь обережніше й тримай бус чистим`);
}
// хто чим володіє в кооперативі
const playerName = id => id === NET.me ? myName() : (NET.remotes[id] && NET.remotes[id].name) || 'Гравець';
const ownerOk = (o, id) => !o.owner || o.owner === id || (o.owner !== NET.me && !NET.remotes[o.owner]);
function passOrder(id, w) {
  const o = S.orders.find(x => x.id === id && x.state !== 'done'); if (!o) return;
  if (NET.role === 'guest') { netSend({ t: 'pass', id, w }); toast('📦 Передаємо замовлення…'); return; }
  doPass(o, NET.me, w);
}
function doPass(o, from, w) {
  if (!o || o.owner !== from || from === w || !(w === NET.me || NET.remotes[w])) return;
  o.owner = w; o.on = w === NET.me ? NET.n : (NET.nums[w] || 2); NET.ts = 0;
  const fn = playerName(from), tn = playerName(w), a = `📦 ${fn} передає тобі замовлення для ${o.name}`, b = `📦 Замовлення для ${o.name} тепер везе ${tn}`;
  if (w === NET.me) { toast(a); sfx.good(); } else netSend({ t: 'toast', to: w, text: a, snd: 'good' });
  if (from === NET.me) toast(b); else netSend({ t: 'toast', to: from, text: b });
}
// завдання від міста

function planTasks() { S.task = null; const L = dayLen(S.day); S.taskPlan = [L * 0.03, L * 0.48]; }
function startTask() {
  const T = pick(TASKS.filter(t => t.k !== S.taskLast)); S.taskLast = T.k;
  let tx, tz, R;
  if (T.k !== 'village' && PLACE[T.k]) { const P = PLACE[T.k]; tx = P.x; tz = P.z; R = routesNear(P.ax, P.az, 35); }
  else { const V = CITY.zones.filter(z => z.vill), far = V.filter(z => farFromVans(z.x, z.z, 60)), Z = pick(far.length ? far : V); tx = Z.x; tz = Z.z; R = routesNear(Z.x, Z.z, 45, true); }
  const L = dayLen(S.day), until = Math.min(L - 5, S.time + L / 3), dl = Math.round(9 + until / L * 9);
  const id = (S.taskN = (S.taskN || 0) + 1), reward = 1200 + 200 * S.day;
  S.task = { id, k: T.k, ic: T.ic, t: T.t, x: tx, z: tz, n: 0, need: T.need, until, dl, reward, place: T.k === 'village' ? 'село' : PLACES[T.k] };
  let c = 0; NET.ts = 0;
  for (const p of peds) {
    if (c >= T.n) break;
    if (p.state !== 'walk' || p.flagged || !farFromVans(p.g.position.x, p.g.position.z, 50)) continue;
    sendPed(p, pick(R));
    p.cust = newCustomer(T.type === 'sport' ? 'normal' : T.type);
    if (T.type === 'sport' && frameOn('sport')) p.cust.pref = 'sport';
    flag(p, true); p.task = id; c++;
  }
  msgAll(`📋 Завдання від міста: ${T.t} — ${T.need} перевірки до ${dl}:00. Нагорода ${reward.toLocaleString('uk-UA')} ₴ (${T.ic} на мапі)`);
}
function updateTasks() {
  if (!S.task && S.taskPlan && S.taskPlan.length && S.time >= S.taskPlan[0]) { S.taskPlan.shift(); startTask(); }
  const T = S.task; if (!T || S.time <= T.until) return;
  msgAll(`⌛ Завдання не встигли: ${T.t.toLowerCase()}. Нічого, буде ще!`); S.task = null;
  for (const p of peds) if (p.task === T.id) p.task = 0;
}
function taskCheck(p) {
  const T = S.task; if (!T || p.task !== T.id) return; p.task = 0;
  if (++T.n < T.need) { msgAll(`📋 ${T.ic} ${T.n}/${T.need} — ще ${T.need - T.n}!`); return; }
  S.money += T.reward; S.task = null; sfx.coin();
  msgAll(`🏛 Завдання виконано! Місто дякує: +${T.reward.toLocaleString('uk-UA')} ₴`);
  stat('tasks'); netSend({ t: 'taskdone' }); repAdd(3);
}
// спільна ціль команди (кооператив)
function updateTeam() {
  if (NET.role !== 'host') return;
  const pl = 1 + rems().length;
  if (pl < 2) return;
  if (!S.team) { S.team = { n: 0, need: 0, done: false }; msgAll(`🤝 Спільна ціль: разом ${3 * pl + 2} перевірок зору — і кожен отримає +1 000 ₴`); }
  if (!S.team.done) S.team.need = 3 * pl + 2;
}
function teamCount() {
  const T = S.team; if (NET.role !== 'host' || !T || T.done) return;
  if (++T.n >= T.need) { T.done = true; teamBonus(); netSend({ t: 'team' }); }
}
function teamBonus() { BANK += 1000; LS.set('vo-bank', BANK); fanfare(); toast('🤝 Спільну ціль виконано! Кожен отримує +1 000 ₴ у гаманець'); unlock('team'); }
// міні-змагання (кооператив): перегони до точки або хто більше перевірить за 2 хвилини
function askRace(k) {
  if (NET.role === 'solo' || S.race || !rems().length) return;
  if (NET.role === 'host') startRace(k); else netSend({ t: 'race', k });
}
function startRace(k) {
  if (NET.role !== 'host' || S.race || !rems().length) return;
  const id = (S.raceN = (S.raceN || 0) + 1) * 10 + Math.floor(Math.random() * 10);
  if (k === 'point') {
    const all = CITY.places.filter(P => P.k !== 'hq'), far = all.filter(P => farFromVans(P.rx, P.rz, 110));
    const P = pick(far.length ? far : all), place = PLACES[P.k];
    S.race = { id, k, x: P.rx, z: P.rz, place, until: S.time + 150, board: [] };
    msgAll(`🏁 Перегони! Хто перший доїде до «${place}» (🏁 на мапі) — отримає ${RACE_PRIZE} ₴`);
  } else {
    S.race = { id, k: 'checks', until: S.time + 120, sc: {}, board: [] };
    msgAll(`👁 Змагання: хто більше перевірить зір за 2 хвилини — отримає ${RACE_PRIZE} ₴!`);
  }
  raceSync(); sfx.horn(); NET.ts = 0;
}
function raceCheck(rid) {
  const R = S.race; if (!R || R.k !== 'checks') return;
  R.sc[rid] = (R.sc[rid] || 0) + 1;
  R.board = Object.keys(R.sc).map(id => [playerName(id), R.sc[id]]).sort((a, b) => b[1] - a[1]);
}
function raceEnd(ids, what) {
  msgAll(ids.length ? `🏆 ${ids.map(playerName).join(', ')} ${what}! +${RACE_PRIZE} ₴` : what);
  for (const id of ids) if (id === NET.me) winPrize(); else netSend({ t: 'win', to: id });
  S.race = null; raceSync(); NET.ts = 0;
}
function winPrize() { BANK += RACE_PRIZE; LS.set('vo-bank', BANK); fanfare(); toast(`🏁 Перемога! +${RACE_PRIZE} ₴ у гаманець`); unlock('race'); }
function updateRace() {
  const R = S.race; if (!R || NET.role !== 'host') return;
  if (R.k === 'point') {
    const w = [[NET.me, van.pos], ...rems().map(r => [r.id, r.d])].find(([, p]) => Math.hypot(p.x - R.x, p.z - R.z) < 9);
    if (w) return raceEnd([w[0]], `першим доїхав до «${R.place}»`);
    if (S.time > R.until) raceEnd([], '🏁 Час вийшов — ніхто не доїхав');
  } else if (S.time > R.until) {
    const best = Math.max(0, ...Object.values(R.sc)), w = best ? Object.keys(R.sc).filter(id => R.sc[id] === best) : [];
    raceEnd(w, best ? `${w.length > 1 ? 'перевірили' : 'перевірив'} найбільше: ${best}` : '👁 Змагання завершено — ніхто нікого не перевірив');
  }
}
function raceSync() {
  const R = S.race, id = R && R.k === 'point' ? R.id : 0;
  if (RACE.id === id) return;
  if (RACE.g) { scene.remove(RACE.g); RACE.g = null; }
  RACE.id = id; if (!id) return;
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 60, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#39d26a', transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 30; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(7.5, 9, 40), new THREE.MeshBasicMaterial({ color: '#39d26a', side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; g.add(ring);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emoTex('🏁'), depthTest: false })); sp.scale.set(3.2, 3.2, 1); sp.position.y = 6.5; g.add(sp);
  g.position.set(R.x, 0, R.z); scene.add(g); RACE.g = g;
}
const raceLine = R => R.k === 'point' ? `🏁 Перегони до «${esc(R.place)}» — ${Math.max(0, Math.ceil(R.until - S.time))} с` : `👁 Хто більше перевірок — ${Math.max(0, Math.ceil(R.until - S.time))} с${R.board && R.board.length ? ': ' + R.board.map(b => `${esc(b[0])} ${b[1]}`).join(', ') : ''}`;
// чат-фрази
function chat(i) {
  if (!CHAT[i] || NET.role === 'solo' || S.mode === 'title') return;
  const now = performance.now(); if (now < emoCool) return; emoCool = now + 900;
  showEmote(V, '💬'); $('chatBar').style.display = 'none'; $('emoBar').style.display = 'none'; sfx.click();
  toast(`💬 Ти: ${CHAT[i]}`); netSend({ t: 'chat', i });
}
// свята: салют увечері
function updateHoliday(dt) {
  if (!holOf(S.day) || S.mode === 'title' || S.mode === 'summary') return;
  if (Math.random() < dt * (0.2 + duskK() * 1.4)) {
    const f = fwd(), r = rightV(), a = rand(25, 60), sd = rand(-30, 30), col = pick(['#ff4d4d', '#ffd23a', '#4dc3ff', '#7dff7a', '#ff7af0', '#ffffff']);
    const c = new THREE.Vector3(van.pos.x + f.x * a + r.x * sd, rand(13, 21), van.pos.z + f.z * a + r.z * sd);
    for (let k = 0; k < 50; k++) { const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(6, 9)); spawn(c, v, k % 4 ? col : '#ffffff', rand(1.2, 1.9), rand(1.8, 2.8), 2.2); }
    if (!muted && AC) noise(0.35, 0.1, 700, 0.8);
  }
}
// паливо: бак на ~3,6 км; АЗС на мапі ⛽

const inGas = () => gasZone && Math.hypot(van.pos.x - gasZone.cx, van.pos.z - gasZone.cz) < 11.5;
const fuelCost = () => Math.max(10, Math.round((1 - van.fuel) * 600 / 10) * 10);
function refuel() {
  const cost = fuelCost();
  if (S.money >= cost) { S.money -= cost; if (NET.role === 'guest') netSend({ t: 'spend', v: cost }); }
  else if (BANK >= cost) { BANK -= cost; LS.set('vo-bank', BANK); toast(`👛 Оплачено з гаманця: ${cost} ₴`); }
  else if (!S.loan) { S.loan = 1; van.fuel = Math.max(van.fuel, 0.4); sfx.good(); toast('⛽ Заправник налив трохи в борг: «Віддасте, коли заробите!»'); return; }
  else { sfx.bad(); toast(`Заправка коштує ${cost} ₴ — спершу заробіть 🙂`); return; }
  van.fuel = 1; sfx.coin(); noise(1.2, .08, 700, .7); toast(`⛽ Повний бак! −${cost} ₴`); unlock('fuel');
}

// ---------------------------------------------------------------- summary / start
function endDay() {
  if (S.mode === 'summary') return;
  if (NET.role === 'host') netSend({ t: 'end', st: stateSnap() });
  S.mode = 'summary'; modal.style.display = 'none'; van.locked = false; S.invite = null;
  const st = rating();
  const goal = dayGoal(S.day), done = S.delivered >= goal;
  BANK += S.money; LS.set('vo-bank', BANK);
  if (NET.role !== 'guest') { S.lastDone = done; LS.set('vo-day', done ? S.day + 1 : S.day); LS.set('vo-rep', Math.round(S.rep)); }
  if (done) unlock('plan'); if (done && !S.crashes) unlock('clean'); if (holOf(S.day)) unlock('holiday');
  record('money', S.money); record('deliv', S.delivered); record('clean', S.bestClean); checkAch();
  const recs = Object.keys(S.newRec);
  const nd = done ? S.day + 1 : S.day;
  $('summary').style.display = 'flex';
  $('summary').innerHTML = `<div class="card"><div class="top"><h1>18:00 — день ${S.day} завершено</h1><div class="sub">${B.name} · ЗВІТ</div></div><div class="body">
   <div class="big">${done ? '🏆' : '🌙'}</div>
   <p style="text-align:center;font-weight:700;margin:0">${done ? 'План виконано! Люди по всьому району тепер бачать чіткіше.' : `До плану не вистачило ${goal - S.delivered} доставок. Спробуй цей день ще раз!`}</p>
   <p style="text-align:center;font-weight:800;margin:8px 0 0;color:#1a7f3c">👛 ${S.money >= 0 ? '+' + S.money.toLocaleString('uk-UA') + ' ₴ у гаманець' : '−' + (-S.money).toLocaleString('uk-UA') + ' ₴ з гаманця (штрафи)'} · всього ${BANK.toLocaleString('uk-UA')} ₴</p>
   <p style="text-align:center;font-weight:700;margin:4px 0 0;color:#1f6f9f">🏙 Репутація району: ${Math.round(S.rep)}/100 ${repFace(S.rep)}</p>
   ${recs.length ? `<p style="text-align:center;font-weight:800;margin:6px 0 0;color:#8a5cd6">🎉 Новий рекорд: ${recs.map(k => REC_T[k][1].toLowerCase() + ' — ' + REC_T[k][2](REC[k])).join(' · ')}</p>` : ''}
   ${S.dayAch.length ? `<p style="text-align:center;font-weight:800;margin:6px 0 0;color:#b07b00">🏅 Нові нагороди: ${S.dayAch.map(esc).join(', ')}</p>` : ''}
   <p style="text-align:center;font-weight:700;margin:4px 0 0;color:#5b6b78">Далі: день ${nd}${holOf(nd) ? ' ' + holOf(nd).ic + ' ' + holOf(nd).n : ''} — план ${dayGoal(nd)} доставок, часу менше, клієнти частіше в селах.</p>
   <div class="sumgrid"><div><b>${S.money.toLocaleString('uk-UA')} ₴</b>заробіток</div><div><b class="stars">${S.reviews.length ? '★'.repeat(Math.round(st)) + '☆'.repeat(5 - Math.round(st)) : '—'}</b>рейтинг ${S.reviews.length ? st.toFixed(1) : ''}</div>
   <div><b>${S.checks}</b>перевірок зору</div><div><b>${S.sold} / ${S.delivered}</b>продано / доставлено</div></div>
   <button class="sec" id="garage" style="width:100%;margin-top:10px">🔧 Гараж — покращити бус</button>
   ${NET.role === 'guest' ? '<p style="text-align:center;font-weight:700;color:#5b6b78">Чекаємо, поки хост почне новий день…</p>' : `<button class="primary" id="again">${done ? `День ${nd} ☀️` : `Ще раз день ${nd} 🔁`}</button>`}</div></div>`;
  $('garage').onclick = () => { openMenu(); const g = $('mGarage'); if (g) g.scrollIntoView({ block: 'start' }); };
  if ($('again')) $('again').onclick = () => { newDay(); netSend({ t: 'newday', st: stateSnap() }); };
}
function newDay() {
  for (const o of S.orders) if (o.marker) scene.remove(o.marker);
  for (const m of Object.values(NET.markers)) scene.remove(m);
  NET.markers = {};
  Object.assign(S, { time: 0, money: 0, checks: 0, sold: 0, delivered: 0, reviews: [], orders: [], mode: 'drive', invite: null, newRec: {}, dayAch: [], crashes: 0, cleanT: 0, bestClean: 0, loan: 0, team: null, race: null });
  raceSync(); van.fuel = 1;
  $('summary').style.display = 'none'; van.locked = false;
  if (NET.role !== 'guest') {
    if (S.lastDone) S.day++; S.lastDone = false;
    S.wx = wxForDay(S.day); applyWeather(); planEvents(); planTasks(); checkAch();
    for (const p of peds) { if (p.state !== 'walk') { p.state = 'leave'; p.g.visible = true; } flag(p, false); } seedCustomers();
  }
  modal.style.display = 'none'; if (menuOpen()) closeMenu();
  if (NET.role !== 'guest') dayIntro(); updateHUD();
}
function dayIntro() {
  const w = WX[S.wx] || WX.snow, h = holOf(S.day);
  toast(`☀️ День ${S.day} · 09:00 · план: ${dayGoal(S.day)} доставок`);
  setTimeout(() => toast(`${w.ic} ${WX_TIP[S.wx]}`), 1400);
  if (h) setTimeout(() => { toast(`${h.ic} Сьогодні ${h.n}! Подвійні чайові й більше особливих клієнтів`); fanfare(); }, 2800);
}
function seedCustomers() {
  const town = Math.max(3, 7 - S.day);   // з кожним днем більше клієнтів у далеких селах
  let n = 0; for (const p of peds) if (n < town && !isVillage(p.i, p.j) && p.g.position.distanceTo(van.pos) > 20) { flag(p, true); n++; }
  for (const p of peds) if (n < (holOf(S.day) ? 12 : 9) && isVillage(p.i, p.j)) { flag(p, true); n++; }
}
function startGame() {
  initAudio(); $('start').style.display = 'none'; $('hud').style.display = 'block';
  if (isTouch) $('touch').style.display = 'block';
  S.mode = 'drive'; van.locked = false;
  if (NET.role === 'guest') { van.pos.addScaledVector(fwd(), -8 * Math.max(1, NET.n - 1)); camPos.copy(van.pos).addScaledVector(fwd(), -12).setY(6); }
  else { S.day = Math.max(1, LS.get('vo-day', 1) | 0); S.wx = wxForDay(S.day); applyWeather(); planEvents(); planTasks(); seedCustomers(); }
  van.fuel = 1; setTimeout(checkAch, 2500);
  toast('Доброго ранку! Знайдіть людей з бульбашкою 👓? і запросіть на перевірку');
  if (NET.role !== 'guest') setTimeout(dayIntro, 1600);
  updateHUD(); coopTag();
}
{ const d = LS.get('vo-day', 1) | 0; if (d > 1) $('btnStart').textContent = `Грати самому 🚐 · день ${d}`; }

// ---------------------------------------------------------------- випадкові події: ярмарок, ремонт дороги, повільний трактор
// Подію обирає хост, гостям вона приходить у стані гри (S.ev).
const EV = { id: 0, g: null, col: null, pos: null };
function planEvents() {
  S.evPlan = []; S.ev = null; evSync();
  const L = dayLen(S.day);
  if (S.day >= 2) S.evPlan.push(L * rand(0.12, 0.4));
  if (S.day >= 4) S.evPlan.push(L * rand(0.5, 0.7));
}
function vansPos() { return [van.pos, ...rems().map(r => r.d)]; }
function farFromVans(x, z, d) { return vansPos().every(v => Math.hypot(v.x - x, v.z - z) > d); }
function startEvent() {
  const kinds = ['fair', 'road', 'tractor'].filter(k => k !== S.evLast), k = pick(kinds);
  const id = (S.evN = (S.evN || 0) + 1) * 10 + Math.floor(Math.random() * 10);
  if (k === 'fair') {
    // ярмарок на тротуарі якоїсь міської вулиці
    const near = P => PLACE[P] && CITY.routes.map((r, k) => k).filter(k => Math.hypot(CITY.routes[k].mx - PLACE[P].ax, CITY.routes[k].mz - PLACE[P].az) < 30);
    const bad = new Set([...(near('hq') || []), ...(near('wash') || [])]);
    const C = CITY.routes.map((r, k) => k).filter(k => CITY.routes[k].len > 36 && !isVillage(CITY.routes[k].zone) && !bad.has(k));
    let r, tries = 0; do { r = pick(C); tries++; } while (tries < 40 && !farFromVans(CITY.routes[r].mx, CITY.routes[r].mz, 45));
    const R = CITY.routes[r];
    S.ev = { id, k, r, x: R.mx, z: R.mz, until: S.time + 100 };
    let n = 0;
    for (const p of peds) {
      if (n >= 7) break;
      if (p.state !== 'walk' || p.flagged || !farFromVans(p.g.position.x, p.g.position.z, 50)) continue;
      sendPed(p, r); flag(p, true); n++;
    }
    msgAll('🎪 На вулиці ярмарок — багато охочих перевірити зір! Дивись 🎪 на мапі');
  } else if (k === 'road') {
    const C = ED.filter(e => e.type === 'asph' && e.len > 40 && !e.oneway && !CITY.bridges.some(b => b.e === e.id));
    let e, q, tries = 0;
    do { e = pick(C); q = CITY.at(e.line, e.len / 2); tries++; } while (tries < 40 && !farFromVans(q.x, q.z, 35));
    S.ev = { id, k, e: e.id, s: e.len / 2, x: q.x, z: q.z, h: Math.atan2(q.dx, q.dz), w: e.w, until: S.time + 150 };
    msgAll('🚧 Ремонт дороги — проїзд перекрито, шукай об’їзд (🚧 на мапі)');
  } else {
    // трактор виїжджає попереду буса на найближчій вулиці
    const ne = nearEdge(van.pos.x, van.pos.z), e = ED[ne.e], q = CITY.at(e.line, ne.s);
    const dir = q.dx * Math.sin(van.h) + q.dz * Math.cos(van.h) >= 0 ? 1 : -1;
    const ev = { id, k, e: ne.e, dir: e.oneway || dir, s: ne.s, until: S.time + 80 };
    graphMove(ev, 38, true);
    S.ev = ev;
    msgAll('🚜 Попереду повільний трактор! Обганяй обережно');
  }
  S.evLast = k; evSync();
}
function msgAll(t) { toast(t); netToast(t, 'click'); }
function endEvent() {
  const k = S.ev && S.ev.k; S.ev = null; evSync();
  msgAll({ fair: '🎪 Ярмарок закінчився', road: '🚧 Дорогу відремонтували — проїзд відкрито', tractor: '🚜 Трактор звернув у поле' }[k] || '');
}
function updateEvents(dt) {
  if (!S.ev && S.evPlan.length && S.time >= S.evPlan[0]) { S.evPlan.shift(); startEvent(); }
  const ev = S.ev; if (!ev) return;
  if (ev.k === 'tractor') {
    const pose = carPose(ev), ahead = { x: Math.sin(pose.h), z: Math.cos(pose.h) };
    let blocked = false;
    for (const v of vansPos()) { const rx = v.x - pose.x, rz = v.z - pose.z, al = rx * ahead.x + rz * ahead.z, lat = Math.abs(rx * ahead.z - rz * ahead.x); if (al > 0 && al < 7 && lat < 2.6) blocked = true; }
    if (!blocked && !graphMove(ev, 3.6 * dt, true)) { endEvent(); return; }
    tractorPose();
  }
  if (S.time > ev.until) endEvent();
}
function tractorPose() { if (EV.g && S.ev && S.ev.k === 'tractor') { const q = carPose(S.ev); EV.g.position.set(q.x, 0, q.z); EV.g.rotation.y = q.h; EV.g.userData.wheel += 0.02; } }
function stall(x, z, col) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.ConeGeometry(2, 1.1, 4), new THREE.MeshStandardMaterial({ color: col, roughness: .6 })); top.rotation.y = Math.PI / 4; top.position.y = 3; g.add(top);
  const desk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1, 1.2), new THREE.MeshStandardMaterial({ color: '#8a5a35', roughness: .9 })); desk.position.y = 0.5; g.add(desk);
  for (const [a, b] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.5, 5), fenceMat); p.position.set(a, 1.25, b); g.add(p); }
  for (let k = 0; k < 4; k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.18, 8, 6), new THREE.MeshStandardMaterial({ color: pick(['#e0453a', '#f5d33a', '#39a86a', '#ff8c2e']) })); f.position.set(-0.8 + k * 0.53, 1.15, 0); g.add(f); }
  g.position.set(x, 0, z); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
function evSync() {
  const ev = S.ev, id = ev ? ev.id : 0;
  if (EV.id === id && (!ev || EV.g)) return;
  if (EV.g) { scene.remove(EV.g); EV.g = null; }
  if (EV.col) { const i = colliders.indexOf(EV.col); if (i >= 0) colliders.splice(i, 1); EV.col = null; }
  EV.id = id; if (!ev) return;
  const g = new THREE.Group();
  if (ev.k === 'fair') {
    const R = CITY.routes[ev.r] || CITY.routes[0], E = ED[R.edge], m = R.len / 2;
    // ятки — на узбіччі тротуару, з боку будинків
    [[-14, '#e0453a'], [-6, '#f5d33a'], [6, '#5cb3e6'], [14, '#39a86a']].forEach(([o, c]) => {
      const q = CITY.at(R, Math.max(1, Math.min(R.len - 1, m + o))), ox = -q.dz * R.side * 1.6, oz = q.dx * R.side * 1.6;
      const st = stall(q.x + ox, q.z + oz, c); st.rotation.y = Math.atan2(-ox, -oz); g.add(st);
    });
    const q = CITY.at(R, m), s1 = sign('ЯРМАРОК', 7, 1.6, '#e0453a', '#ffffff'); s1.material.side = THREE.DoubleSide;
    s1.position.set(q.x - q.dz * R.side * 2.2, 4.6, q.z + q.dx * R.side * 2.2); s1.rotation.y = Math.atan2(q.dz * R.side, -q.dx * R.side); g.add(s1);
  } else if (ev.k === 'road') {
    const [bc, bg] = cv(256, 32); for (let k = 0; k < 8; k++) { bg.fillStyle = k % 2 ? '#ffffff' : '#e0453a'; bg.fillRect(k * 32, 0, 32, 32); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(12, 0.45, 0.25), new THREE.MeshStandardMaterial({ map: tex(bc) })); bar.position.y = 1; g.add(bar);
    for (const sx of [-5.6, 5.6]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 0.8), new THREE.MeshStandardMaterial({ color: '#d9dde0' })); leg.position.set(sx, 0.55, 0); g.add(leg); }
    const coneM = new THREE.MeshStandardMaterial({ color: '#ff7a1a', emissive: '#ff5a00', emissiveIntensity: .25 });
    for (const sx of [-4.5, -1.5, 1.5, 4.5]) for (const sz of [-1.6, 1.6]) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.8, 10), coneM); c.position.set(sx, 0.4, sz); g.add(c); }
    const sg = sign('РЕМОНТ', 3.4, 1.1, '#f5b400', '#1f2b36'); sg.position.set(0, 2.1, 0.14); g.add(sg);
    const sb = sg.clone(); sb.position.z = -0.14; sb.rotation.y = Math.PI; g.add(sb);
    g.position.set(ev.x, 0, ev.z); g.rotation.y = ev.h; g.scale.x = Math.max(0.75, (ev.w || 12) / 11);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    EV.col = obbC(ev.x, ev.z, 6.2 * g.scale.x, 0.6, ev.h);
    colliders.push(EV.col);
  } else if (ev.k === 'tractor') {
    const t = makeTractor(); scene.remove(t); g.add(t); g.userData.wheel = 0;
  }
  scene.add(g); EV.g = g;
  if (ev.k === 'tractor') tractorPose();
}
$('btnStart').onclick = () => { if (S.mode === 'title') { if (isTouch && canFS) goFullscreen(); startGame(); } };

// ---------------------------------------------------------------- мапа: міні (навколо буса) і велика (торкнись мінімапи)
const mm = $('minimap'), mg = mm.getContext('2d');
const MB = 2048, [mbC, mbG] = cv(MB, MB);
mbG.drawImage(tC, 0, 0, 2048, 2048, 0, 0, MB, MB);
const w2m = v => (v + MAPW / 2) / MAPW * MB;
mbG.drawImage(gC, 0, 0, 2048, 2048, w2m(-WORLD / 2), w2m(-WORLD / 2), WORLD / MAPW * MB, WORLD / MAPW * MB);
// пагорби на мапі — легкі тіні
for (let k = 0; k < 4000; k++) { const x = sr(-MAPW / 2, MAPW / 2), z = sr(-MAPW / 2, MAPW / 2), h = terrH(x, z); if (h <= 6 || onCRoad(x, z)) continue; mbG.fillStyle = `rgba(120,135,110,${Math.min(0.12, (h - 6) * 0.02)})`; mbG.beginPath(); mbG.arc(w2m(x), w2m(z), 9, 0, 7); mbG.fill(); }
mbG.fillStyle = 'rgba(60,66,74,.78)';
for (const c of colliders) {
  if (c.r || c.car) continue;
  if (c.o) {
    if (c.hw * c.hd * 4 < 6) continue;
    mbG.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const x = c.cx + a * c.hw * c.c + b * c.hd * c.s, z = c.cz - a * c.hw * c.s + b * c.hd * c.c; mbG.lineTo(w2m(x), w2m(z)); } mbG.fill();
  } else if ((c.x1 - c.x0) * (c.z1 - c.z0) > 6) mbG.fillRect(w2m(c.x0), w2m(c.z0), (c.x1 - c.x0) / MAPW * MB, (c.z1 - c.z0) / MAPW * MB);
}
mbG.fillStyle = 'rgba(45,86,64,.55)';
for (const c of colliders) if (c.r && c.r > 0.5) { mbG.beginPath(); mbG.arc(w2m(c.cx), w2m(c.cz), Math.max(1.5, c.r / MAPW * MB), 0, 7); mbG.fill(); }
mbG.fillStyle = 'rgba(207,232,245,.9)';
for (const z of iceZones) { mbG.beginPath(); mbG.arc(w2m(z.x), w2m(z.z), z.r / MAPW * MB, 0, 7); mbG.fill(); }
const PLACE_IC = { hq: '👓', wash: '🚿', square: '🎄', park: '⛸️', park2: '🌳', stadium: '⚽', church: '⛪', school: '🏫', market: '🧺', gas: '⛽', hospital: '🏥', factory: '🏭', farm: '🐄', lake: '🎣', forest: '🌲', mill: '🌾' };
// підписи: назви місць, сіл; жовтим — квартали, де зараз багато клієнтів; 📍 — точки гравців
const MAP_NAME = { square: 'Площа', park: 'Ковзанка', park2: 'Сквер' };
// назви головних вулиць — посередині найдовшої ділянки, вздовж дороги
const STREET_LBL = [];
{ const seen = new Set(); for (const e of [...CITY.edges].sort((a, b) => b.len - a.len)) { if (e.len < 45 || seen.has(e.name) || e.type !== 'asph' || e.name === 'Кільце на площі') continue; seen.add(e.name); const q = CITY.at(e.line, e.len / 2); let a = Math.atan2(q.dz, q.dx); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; STREET_LBL.push({ t: e.name, x: q.x, z: q.z, a }); } }
function mapLabel(g, t, x, y, fs, col = '#1f2b36') {
  g.font = `800 ${fs}px ${FONT}`; g.lineJoin = 'round'; g.lineWidth = Math.max(3, fs / 3.5); g.strokeStyle = 'rgba(255,255,255,.93)';
  g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y);
}
// райони, де зараз багато охочих (ключ — номер району, значення — скільки людей)
const HOT = {};
function hotBlocks() {
  const h = {}; for (const k in HOT) delete HOT[k];
  for (const p of peds) if (p.flagged && p.state === 'walk') {
    const key = CITY.zoneAt(p.g.position.x, p.g.position.z); h[key] = (h[key] || 0) + 1;
    const o = HOT[key] || (HOT[key] = { x: 0, z: 0, n: 0 }); o.x += p.g.position.x; o.z += p.g.position.z; o.n++;
  }
  return h;
}
function drawMap(g, size, cx, cz, span, big) {
  const k = size / span, X = x => (x - cx) * k + size / 2, Z = z => (z - cz) * k + size / 2;
  g.fillStyle = '#d5dad3'; g.fillRect(0, 0, size, size);
  const sx = w2m(cx - span / 2), sz = w2m(cz - span / 2), sw = span / MAPW * MB;
  g.drawImage(mbC, sx, sz, sw, sw, 0, 0, size, size);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // гарячі квартали
  const hot = hotBlocks(), pulse = 0.85 + 0.15 * Math.sin(performance.now() / 260);
  for (const key in hot) {
    const n = hot[key]; if (n < 2) continue;
    const o = HOT[key], x = X(o.x / o.n), z = Z(o.z / o.n), r = 34 * k;
    g.fillStyle = `rgba(255,212,0,${Math.min(0.55, 0.16 + 0.1 * n) * pulse})`; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill();
    g.strokeStyle = '#f5b400'; g.lineWidth = big ? 4 : 3; g.stroke();
    if (big) mapLabel(g, `🔥${n}`, x + r * 0.7, z + r * 0.7, 14, '#8a5a00');
  }
  const ic = big ? 30 : 20;
  // села
  if (big && span < 700) for (const L of STREET_LBL) { g.save(); g.translate(X(L.x), Z(L.z)); g.rotate(L.a); mapLabel(g, L.t, 0, 0, 12, '#4b5560'); g.restore(); }
  for (const v of CITY.villages) {
    const x = X(v.x), z = Z(v.z); if (x < -80 || z < -20 || x > size + 80 || z > size + 20) continue;
    mapLabel(g, v.name, x, z, big ? 18 : 14, '#6b4a2b');
  }
  for (const P of CITY.places) {
    g.font = `${ic}px sans-serif`; g.fillText(PLACE_IC[P.k], X(P.x), Z(P.z));
    mapLabel(g, MAP_NAME[P.k] || PLACES[P.k], X(P.x), Z(P.z) + (big ? 26 : 20), big ? 15 : 14);
  }
  if (S.ev && EV.g) {
    const ev = S.ev, ex = ev.k === 'tractor' ? EV.g.position.x : ev.x, ez = ev.k === 'tractor' ? EV.g.position.z : ev.z;
    if (ev.k === 'road') { const rx = -Math.cos(ev.h) * 7, rz = Math.sin(ev.h) * 7; g.strokeStyle = '#e0453a'; g.lineWidth = big ? 7 : 5; g.beginPath(); g.moveTo(X(ex - rx), Z(ez - rz)); g.lineTo(X(ex + rx), Z(ez + rz)); g.stroke(); }
    g.font = `${ic + 4}px sans-serif`; g.fillText({ fair: '🎪', road: '🚧', tractor: '🚜' }[ev.k], X(ex), Z(ez) - (ev.k === 'road' ? 14 : 0));
    if (big) mapLabel(g, { fair: 'Ярмарок', road: 'Ремонт дороги', tractor: 'Трактор' }[ev.k], X(ex), Z(ez) + 22, 14, '#b03a2e');
  }
  if (S.task) { g.font = `${ic + 10}px sans-serif`; g.fillText('📋', X(S.task.x), Z(S.task.z) - (big ? 30 : 0)); if (big) mapLabel(g, 'Завдання', X(S.task.x), Z(S.task.z) - 56, 14, '#1f6f9f'); }
  if (S.race && S.race.k === 'point') { g.font = `${ic + 10}px sans-serif`; g.fillText('🏁', X(S.race.x), Z(S.race.z)); }
  const pr = big ? 7 : 6;
  // усі перехожі — однакові сірі точки: хто хоче перевіритись, з мапи не видно
  g.fillStyle = '#8a9096'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.5;
  for (const p of peds) if (p.g.visible) { const x = X(p.g.position.x), z = Z(p.g.position.z); if (x < -5 || z < -5 || x > size + 5 || z > size + 5) continue; g.beginPath(); g.arc(x, z, pr * 0.6, 0, 7); g.fill(); g.stroke(); }
  const offN = S.orders.filter(o => o.state === 'office' && ownerOk(o, NET.me)).length;
  if (offN) { const px = X(OFFICE.x), pz = Z(OFFICE.z), pu = 1 + Math.sin(performance.now() / 200) * 0.15; g.fillStyle = 'rgba(245,211,58,.45)'; g.beginPath(); g.arc(px, pz, (big ? 26 : 16) * pu, 0, 7); g.fill(); g.font = `${ic + 6}px sans-serif`; g.fillText('📦', px + (big ? 18 : 11), pz - (big ? 18 : 11)); if (big) mapLabel(g, `Забрати: ${offN}`, px, pz + 34, 14, '#b07800'); }
  for (const o of S.orders) if (o.state === 'ready') { g.fillStyle = ownerOk(o, NET.me) ? '#f0b400' : PCOL[((o.on || 1) - 1) % 8] + '99'; g.strokeStyle = '#000'; g.lineWidth = 2; g.fillRect(X(o.x) - pr - 1, Z(o.z) - pr - 1, pr * 2 + 2, pr * 2 + 2); g.strokeRect(X(o.x) - pr - 1, Z(o.z) - pr - 1, pr * 2 + 2, pr * 2 + 2); }
  // точки 📍 (свої й друзів); своя за краєм мінімапи — на краю
  // точка — велика булавка з пульсом; на мінімапі за краєм — стрілка на краю з відстанню
  const pin = (x, z, col, name, mark) => {
    const px = X(x), pz = Z(z), m = big ? 0 : 26, out = px < m || pz < m || px > size - m || pz > size - m;
    if (!big && out) {
      const c = size / 2, dx = px - c, dz = pz - c, f = (c - 22) / Math.max(Math.abs(dx), Math.abs(dz)), ex = c + dx * f, ez = c + dz * f, a = Math.atan2(dz, dx);
      g.save(); g.translate(ex, ez); g.rotate(a); g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(18, 0); g.lineTo(-12, -14); g.lineTo(-6, 0); g.lineTo(-12, 14); g.closePath(); g.stroke(); g.fill(); g.restore();
      const d = Math.round(Math.hypot(x - van.pos.x, z - van.pos.z));
      mapLabel(g, d + ' м', Math.max(40, Math.min(size - 40, ex - Math.cos(a) * 34)), Math.max(16, Math.min(size - 16, ez - Math.sin(a) * 30)), 17, col);
      return;
    }
    drawPin(g, px, pz, big ? 22 : 19, col, mark);
    if (big && name) mapLabel(g, name, px, pz + 18, 16, '#1f2b36');
  };
  for (const r of rems()) if (r.wp) pin(r.wp[0], r.wp[1], r.col, r.name, (r.name || '?')[0].toUpperCase());
  if (WP.me) pin(WP.me.x, WP.me.z, '#a020f0', big ? 'Твоя точка' : '', '★');
  const arrowAt = (x, z, h, col, line) => { g.save(); g.translate(X(x), Z(z)); g.rotate(-h + Math.PI); g.fillStyle = col; g.strokeStyle = line; g.lineWidth = 2.5; const a = big ? 1.4 : 1.2; g.beginPath(); g.moveTo(0, -11 * a); g.lineTo(8 * a, 9 * a); g.lineTo(-8 * a, 9 * a); g.closePath(); g.fill(); g.stroke(); g.restore(); };
  for (const r of remVis()) arrowAt(r.V.grp.position.x, r.V.grp.position.z, r.V.grp.rotation.y, r.col, '#1f2b36');
  arrowAt(van.pos.x, van.pos.z, van.h, VCOL[MYCOL][0], '#fff');
}
// ---------------------------------------------------------------- точка на мапі 📍 (торкнись великої мапи)
const WP = { me: null, g: null, rem: {} };
function drawPin(g, x, y, r, col, mark) {
  const t = performance.now() / 1000, k = (t * 0.9) % 1;
  g.save();
  // пульс навколо вістря
  g.strokeStyle = col; g.globalAlpha = 1 - k; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, r * (0.4 + k * 1.6), r * (0.2 + k * 0.8), 0, 0, 7); g.stroke(); g.globalAlpha = 1;
  const cy = y - r * 1.75;
  g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
  g.beginPath(); g.moveTo(x, y);
  g.bezierCurveTo(x - r * 0.25, y - r * 0.5, x - r, cy + r * 0.55, x - r, cy);
  g.arc(x, cy, r, Math.PI, 0);
  g.bezierCurveTo(x + r, cy + r * 0.55, x + r * 0.25, y - r * 0.5, x, y);
  g.closePath(); g.fillStyle = col; g.fill(); g.shadowColor = 'transparent';
  g.lineWidth = Math.max(3, r * 0.18); g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x, cy, r * 0.58, 0, 7); g.fill();
  g.fillStyle = col; g.font = `900 ${Math.round(r * 0.85)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(mark || '★', x, cy + 1);
  g.restore(); g.textAlign = 'center'; g.textBaseline = 'middle';
}
const PIN_TEX = {};
function pinTex(col, mark) {
  const key = col + mark; if (PIN_TEX[key]) return PIN_TEX[key];
  const [c, g] = cv(256, 256); drawPin(g, 128, 236, 70, col, mark);
  return (PIN_TEX[key] = tex(c));
}
function wpMarker(col, mark = '★') {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 70, 16, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .45, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = 35; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.4, 40), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTex(col, mark), depthTest: false, transparent: true })); sp.scale.set(5, 5, 1); sp.center.set(0.5, 0.08); sp.position.y = 4; sp.renderOrder = 6; g.add(sp);
  const wave = new THREE.Mesh(new THREE.RingGeometry(2.8, 3.3, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, side: THREE.DoubleSide, depthWrite: false })); wave.rotation.x = -Math.PI / 2; wave.position.y = 0.1; g.add(wave);
  scene.add(g); return g;
}
function setWP(p) {
  if (WP.g) { scene.remove(WP.g); WP.g = null; }
  WP.me = p;
  if (p) { WP.g = wpMarker('#a020f0', '★'); WP.g.position.set(p.x, terrH(p.x, p.z), p.z); sfx.click(); toast('📍 Точку поставлено — стрілка над бусом веде туди'); }
  $('bmClear').style.display = p ? 'inline-block' : 'none';
  drawMinimap();
}
function updateWaypoints(t) {
  for (const g of [WP.g, ...Object.values(WP.rem)]) if (g) {
    g.children[2].position.y = 4 + Math.abs(Math.sin(t * 3)) * 1.2;
    const k = (t * 0.7) % 1; g.children[3].scale.setScalar(1 + k * 3.5); g.children[3].material.opacity = 1 - k;
    const d = Math.hypot(camera.position.x - g.position.x, camera.position.z - g.position.z), s = Math.max(5, d * 0.07); g.children[2].scale.set(s, s, 1);
  }
  if (WP.me && S.mode === 'drive' && Math.hypot(van.pos.x - WP.me.x, van.pos.z - WP.me.z) < 9) { setWP(null); sfx.good(); toast('📍 Ти на місці!'); }
  const live = {};
  for (const r of rems()) if (r.wp) {
    live[r.id] = 1; let g = WP.rem[r.id];
    if (!g || g.userData.col !== r.col) { if (g) scene.remove(g); g = WP.rem[r.id] = wpMarker(r.col, (r.name || '?')[0].toUpperCase()); g.userData.col = r.col; }
    g.position.set(r.wp[0], terrH(r.wp[0], r.wp[1]), r.wp[1]);
  }
  for (const id in WP.rem) if (!live[id]) { scene.remove(WP.rem[id]); delete WP.rem[id]; }
}
const MINI_SPAN = 190, BIG_SPAN = 1000;
function drawMinimap() {
  drawMap(mg, mm.width, van.pos.x, van.pos.z, MINI_SPAN, false);
  mg.fillStyle = 'rgba(31,43,54,.75)'; mg.font = `800 17px ${FONT}`; mg.textAlign = 'right'; mg.textBaseline = 'alphabetic'; mg.fillText('🔍', mm.width - 8, mm.height - 8);
  if ($('bigmap').style.display === 'flex') drawMap($('bigC').getContext('2d'), $('bigC').width, 0, 0, BIG_SPAN, true);
}
function toggleBigMap(on) { $('bigmap').style.display = on ? 'flex' : 'none'; $('bmClear').style.display = WP.me ? 'inline-block' : 'none'; if (on) drawMinimap(); }
tap(mm, () => toggleBigMap(true));
tap($('bigmap'), e => { if (e.target === $('bigmap')) toggleBigMap(false); });
tap($('bmClose'), () => toggleBigMap(false));
tap($('bmClear'), () => { setWP(null); toast('📍 Точку прибрано'); });
tap($('bigC'), e => {
  const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e, c = $('bigC'), r = c.getBoundingClientRect(), size = c.width, k = size / BIG_SPAN;
  const x = ((t.clientX - r.left) / r.width * size - size / 2) / k, z = ((t.clientY - r.top) / r.height * size - size / 2) / k;
  if (WP.me && Math.hypot(x - WP.me.x, z - WP.me.z) < 14) { setWP(null); toast('📍 Точку прибрано'); return; }
  if (Math.abs(x) > CEDGE || Math.abs(z) > CEDGE || S.mode === 'title') return;
  setWP({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
});

// ---------------------------------------------------------------- update loops
const tmp = new THREE.Vector3();
let lastPuddle = -1;
// Фізика: «велосипедна» модель з обмеженим зчепленням, ковзанням, кермом,
// що повертається в центр, кривою двигуна з передачами та підвіскою (крен/тангаж).
const PH = { L: 3.6, a: 1.7, m: 2400, steerMax: 0.62, engine: 6.0, vmax: 35, vmaxDirt: 21, brake: 10, rev: 4, vrev: 7 };
const GEARS = [0, 7, 13.5, 20.5, 28, 50];
function updateVan(dt) {
  if (dt <= 0.0002) { placeVan(0); return; }
  let I = van.locked ? {} : inp();
  const dirt = isDirt(van.pos.x, van.pos.z) && !onCRoad(van.pos.x, van.pos.z);
  // пагорби: нахил вздовж і впоперек, політ над гребенем
  const f0 = fwd(), r0 = rightV(), px = van.pos.x, pz = van.pos.z;
  const slopeF = (terrH(px + f0.x * 1.6, pz + f0.z * 1.6) - terrH(px - f0.x * 1.6, pz - f0.z * 1.6)) / 3.2;
  const slopeR = (terrH(px + r0.x * 1, pz + r0.z * 1) - terrH(px - r0.x * 1, pz - r0.z * 1)) / 2;
  van.slopeF = slopeF; van.slopeR = slopeR;
  const air = (van.y || 0) > terrH(px, pz) + 0.12;
  if (air) I = { ...I, up: false, down: false, brake: false, left: I.left, right: I.right };
  let inP = -1;
  puddles.forEach((p, k) => { if (Math.hypot(van.pos.x - p.x, van.pos.z - p.z) < p.r + 0.8) inP = k; });
  let grip = (inP >= 0 ? 0.42 : dirt ? 0.62 : 0.88) * wxGrip() * (air ? 0.04 : 1);
  const onIce = iceZones.some(z => Math.hypot(van.pos.x - z.x, van.pos.z - z.z) < z.r);
  if (onIce) { grip *= 0.3; if (Math.abs(van.speed) > 3) toast('🧊 Лід! Бус ковзає', 'ice', 8); }
  let f = fwd(), r = rightV();
  // кермо: на швидкості менший кут і повільніше, перекладання в інший бік — швидше, саме вертається в центр
  const steerIn = (I.left ? 1 : 0) - (I.right ? 1 : 0);
  let vf0 = van.vx * f.x + van.vz * f.z;
  const maxS = PH.steerMax / (1 + Math.abs(vf0) / 11);
  const target = steerIn * maxS;
  const rate = !steerIn ? 4.8 : Math.sign(target) !== Math.sign(van.steer) && Math.abs(van.steer) > 0.02 ? 5.5 : 3.2 / (1 + Math.abs(vf0) / 25);
  van.steer += Math.max(-rate * dt, Math.min(rate * dt, target - van.steer));
  // ---- модель «велосипеда»: шини передньої й задньої осі з насиченням, перенесення ваги, ручник блокує задні колеса
  const vmax = van.fuel <= 0 ? 3.5 : dirt ? PH.vmaxDirt + UP.engine * 1.5 : PH.vmax + UP.engine * 2.5, engA = PH.engine * (1 + 0.16 * UP.engine);
  const m = PH.m, g = 9.81, A = PH.a, Bb = PH.L - PH.a, Hc = 0.95, Iz = m * A * Bb * 1.15, mu = grip * 1.08;
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  let vx = vf0, vy = -(van.vx * r.x + van.vz * r.z), w = van.yaw, ax = 0, slipR = 0;   // vy — вліво, w — проти год. стрілки
  for (let k = 0; k < n; k++) {
    // поздовжні сили
    let FxR = 0, FxF = 0;
    const dir = Math.sign(vx);
    if (I.up) { if (vx < -0.3) { FxF -= dir * m * PH.brake * 0.6; FxR -= dir * m * PH.brake * 0.4; } else FxR += m * engA * Math.max(0, 1 - Math.pow(Math.max(0, vx) / vmax, 2)); }
    else if (I.down) { if (vx > 0.3) { FxF -= m * PH.brake * 0.62; FxR -= m * PH.brake * 0.38; } else FxR -= m * PH.rev * Math.max(0, 1 + vx / PH.vrev); }
    else FxR -= dir * m * Math.min(Math.abs(vx) / h, 0.7 + Math.abs(vx) * 0.035);   // гальмування двигуном
    if (van.locked) { FxF -= dir * m * Math.min(Math.abs(vx) / h, 5); FxR -= dir * m * Math.min(Math.abs(vx) / h, 4); }
    // перенесення ваги (гальмування — на передок, розгін — на зад)
    const FzF = Math.max(0.15 * m * g, m * g * Bb / PH.L - m * Hc * ax / PH.L), FzR = Math.max(0.15 * m * g, m * g - FzF);
    // ручник: задні колеса заблоковані — ковзають і гальмують
    const hb = I.brake && !van.locked;
    // ручник: задні колеса заблоковані — ковзають у напрямку свого руху (тертя ковзання)
    const vxR = vx, vyR = vy - Bb * w, vR = Math.hypot(vxR, vyR), slideR = hb && vR > 0.6;
    if (hb) FxR = slideR ? -mu * FzR * 0.85 * vxR / vR : -vx * m / h * 0.5;
    // межа зчеплення (коло тертя): гальмо/газ «з'їдають» бічне зчеплення
    const capF = mu * FzF * 1.3, capR = mu * FzR * 1.3;
    if (!hb) { FxF = Math.max(-capF * 0.8, Math.min(capF * 0.8, FxF)); FxR = Math.max(-capR * 0.8, Math.min(capR * 0.55, FxR)); }   // ABS і антипробуксовка
    else FxF = Math.max(-capF, Math.min(capF, FxF));
    const latF = Math.sqrt(Math.max(0, capF * capF - FxF * FxF)), latR = Math.sqrt(Math.max(0, capR * capR - FxR * FxR));
    // кути ковзання шин — у системі координат самого колеса (працює і вперед, і назад, і боком)
    const spd0 = Math.hypot(vx, vy), cs0 = Math.cos(van.steer), sn0 = Math.sin(van.steer), vyF = vy + A * w;
    const lF = vx * cs0 + vyF * sn0, tF = -vx * sn0 + vyF * cs0;
    const aF = Math.atan2(tF, Math.max(Math.abs(lF), 0.5)), aR = Math.atan2(vyR, Math.max(Math.abs(vxR), 0.5));
    const tire = (al, cap, C) => -cap * Math.tanh(C * al / Math.max(cap, 1));
    const kinF = Math.max(0, Math.min(1, (spd0 - 1.2) / 3));   // на рушанні шини не «тормозять» вивернутими колесами
    const FyF = tire(aF, latF, 9.5 * FzF) * kinF, FyR = slideR ? -mu * FzR * 0.85 * vyR / vR : tire(aR, latR, 11 * FzR) * kinF;
    slipR = slideR ? vR * 0.5 : Math.abs(aR) * Math.abs(vx);
    const cs = Math.cos(van.steer), sn = Math.sin(van.steer);
    const drag = 0.0022 * vx * Math.abs(vx) * m + (inP >= 0 ? vx * 1.4 * m : 0) + (vx > vmax ? (vx - vmax) * 1.5 * m : 0);
    const Fx = FxR + FxF * cs - FyF * sn - drag - m * g * slopeF / Math.sqrt(1 + slopeF * slopeF), Fy = FyR + FyF * cs + FxF * sn + m * g * slopeR * 0.5;
    ax = Fx / m;
    let nvx = vx + (Fx / m + w * vy) * h, nvy = vy + (Fy / m - w * vx) * h, nw = w + (A * (FyF * cs + FxF * sn) - Bb * FyR) / Iz * h;
    // на малій швидкості і на звичайному задньому ході — проста кінематика: куди вивернуте кермо, туди й іде бус
    // (за повною швидкістю, а не поздовжньою — інакше бус, що ковзає боком, зупинявся б «як укопаний»)
    const nsp = Math.hypot(nvx, nvy), revK = nvx < -0.3 && Math.abs(nvy) < Math.abs(nvx) * 0.5 && !hb && !(van.driftT > 0);
    const kin = revK ? 0 : Math.max(0, Math.min(1, (nsp - 1.2) / 3));
    if (kin < 1) { const wk = nvx * Math.tan(van.steer) / PH.L; nw = nw * kin + wk * (1 - kin); nvy *= kin; }
    if (Math.sign(nvx) !== Math.sign(vx) && vx !== 0 && !I.up && !I.down && Math.abs(nvy) < 1) nvx = 0;   // гальмо не розганяє назад
    // стабілізація: кутова швидкість не більша, ніж тримають шини (без ручника — бус не розвертає)
    const wMax = (mu * g * (hb ? 1.7 : 1.15)) / Math.max(nsp, 3) + (hb ? 0.45 : 0.15);
    if (Math.abs(nw) > wMax) nw = Math.sign(nw) * (wMax + (Math.abs(nw) - wMax) * 0.3);
    if (!hb && Math.abs(nvx) > 3) nvy *= Math.exp(-h * 0.7 * Math.max(0, Math.abs(Math.atan2(nvy, Math.abs(nvx))) - 0.12) * 10);
    vx = nvx; vy = nvy; w = nw;
  }
  van.driftT = I.brake && Math.hypot(vx, vy) > 4 ? 1.2 : Math.max(0, (van.driftT || 0) - dt);
  if (!I.up && !I.down && Math.abs(vx) < 0.08) { vx = 0; if (Math.abs(vy) < 0.1) vy = 0; }
  if (Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05) w *= Math.exp(-dt * 10);
  let vf = vx, vl = -vy;
  van.slip = Math.max(Math.abs(vl), slipR * 0.6);
  van.vx = f.x * vf + r.x * vl; van.vz = f.z * vf + r.z * vl;
  van.yaw = w; van.h += w * dt;
  van.speed = vf; van.ax = ax;
  // пальне: повний бак ≈ 3,6 км
  if (S.mode === 'drive') {
    van.fuel = Math.max(0, van.fuel - Math.abs(vf) * dt / 3600 * (1 + 0.08 * UP.engine));
    if (van.fuel <= 0) toast('⛽ Пальне скінчилось! Бус ледве повзе — до АЗС (⛽ на мапі)', 'fuel0', 15);
    else if (van.fuel < 0.2) toast('⛽ Пального мало — заїдь на АЗС (⛽ на мапі)', 'fuel', 30);
  }
  const sp = vf;
  // калюжі
  if (inP >= 0) {
    van.dirt = Math.min(1, van.dirt + 0.05 * dt * Math.abs(sp));
    if (Math.abs(sp) > 2 && Math.random() < 0.8) for (const s of [-1, 1]) spawn(tmp.copy(van.pos).addScaledVector(rightV(), s * 1.1).setY(0.3), new THREE.Vector3(rand(-3, 3), rand(2, 5), rand(-3, 3)).addScaledVector(rightV(), s * 3), pick(['#5b4532', '#6e5440', '#4d3a2a']), 0.8, 1.2);
    if (inP !== lastPuddle && Math.abs(sp) > 3) { sfx.splash(); if (van.dirt > 0.5) toast('💦 Бус забруднився — заїдьте на автомийку', 'dirty', 20); }
  }
  lastPuddle = inP;
  if (dirt) van.dirt = Math.min(1, van.dirt + 0.0012 * Math.abs(sp) * dt);
  // занос: дим/бризки з-під коліс і писк шин
  if (van.slip > 2.2 && Math.abs(sp) > 4) {
    for (const sd of [-0.9, 0.9]) if (Math.random() < dt * 22) {
      const rr = tmp.copy(van.pos).addScaledVector(fwd(), -1.85).addScaledVector(rightV(), sd).setY(0.35);
      puff(rr, new THREE.Vector3(rand(-.6, .6), rand(.2, .7), rand(-.6, .6)), dirt ? '#8a6e52' : '#e4e7ea', rand(1.4, 2.2), 0.6, rand(2.8, 4.2), dirt ? 0.55 : 0.5);
    }
    if (!dirt && Math.random() < dt * 6) noise(0.25, 0.08, 2200, 6);
  }
  // рух малими кроками (щоб не проскакувати крізь стовпи й паркани) і зіткнення
  const steps = Math.max(1, Math.ceil(Math.hypot(van.vx, van.vz) * dt / 0.4));
  for (let k = 0; k < steps; k++) {
    van.pos.x += van.vx * dt / steps; van.pos.z += van.vz * dt / steps;
    collideStatic();
  }
  collideDynamic();
  van.pos.x = Math.max(-CEDGE, Math.min(CEDGE, van.pos.x)); van.pos.z = Math.max(-CEDGE, Math.min(CEDGE, van.pos.z));
  {
    const gh = terrH(van.pos.x, van.pos.z); if (van.y == null) { van.y = gh; van.vy = 0; }
    const vyT = (gh - van.y) / dt;
    if (van.y > gh + 0.02 || vyT < van.vy - 9.81 * dt * 1.6) {   // у повітрі
      van.vy -= 9.81 * dt; van.y += van.vy * dt;
      if (van.y <= gh) { const imp = van.vy - vyT; van.y = gh; if (imp < -3) { sfx.bump(); S.shake = Math.min(0.6, -imp * 0.06); van.pitchV -= Math.min(1.5, -imp * 0.12); } van.vy = vyT; }
      else if (!van.airT) van.airT = performance.now();
    } else { van.y = gh; van.vy = Math.max(-20, Math.min(20, vyT)); }
    if (van.y <= gh + 0.02 && van.airT) { const ms = performance.now() - van.airT; van.airT = 0; if (ms > 450) toast(`🚀 Стрибок! ${(ms / 1000).toFixed(1)} с у повітрі`, 'jump', 2); }
  }
  // стоп-сигнали і пара з вихлопу на морозі
  const braking = (I.down && vf > 0.3) || (I.brake && Math.abs(vf) > 0.3);
  V.tail.forEach(m => (m.emissiveIntensity = m.userData.base + NIGHT.on * 1.2 + (braking ? 3.5 : 0)));
  if (S.mode !== 'title' && Math.random() < dt * (I.up ? (Math.abs(vf) < 8 ? 16 : 7) : 3)) {   // пара з вихлопу на морозі
    const ex = tmp.copy(van.pos).addScaledVector(fwd(), -3.0).addScaledVector(rightV(), -0.55).setY(0.4);
    puff(ex, new THREE.Vector3(rand(-.3, .3), rand(.2, .5), rand(-.3, .3)).addScaledVector(fwd(), -1.2), '#eef1f3', rand(1.2, 2), 0.25, I.up ? 1.6 : 1.1, I.up ? 0.42 : 0.28);
  }
  // пил і сніг з-під коліс на ґрунтовці
  if (dirt && Math.abs(vf) > 9 && Math.random() < dt * 10) puff(tmp.copy(van.pos).addScaledVector(fwd(), -2.6).setY(0.4), new THREE.Vector3(rand(-.5, .5), rand(.3, .8), rand(-.5, .5)), '#c9c2b4', 1.8, 0.8, 3.5, 0.32);
  // підвіска: тангаж від розгону/гальмування, крен у поворотах
  const aLat = vf * van.yaw;
  const pT = Math.max(-0.06, Math.min(0.06, -ax * 0.0065)), rT = Math.max(-0.06, Math.min(0.06, aLat * 0.0085));
  van.pitchV += ((pT - van.pitch) * 70 - van.pitchV * 9) * dt; van.pitch += van.pitchV * dt;
  van.rollV += ((rT - van.roll) * 60 - van.rollV * 8) * dt; van.roll += van.rollV * dt;
  van.wheelA += sp * dt / 0.4;
  placeVan(dt, dirt);
  if (eng && AC) {
    const v = Math.abs(sp); let gi = 0; while (gi < GEARS.length - 2 && v > GEARS[gi + 1]) gi++;
    const rpm = 0.22 + 0.78 * Math.min(1, (v - GEARS[gi]) / (GEARS[gi + 1] - GEARS[gi])) * (gi === 0 ? 1 : 0.75) + (gi ? 0.25 : 0);
    const load = I.up ? 1 : 0.4, vol = muted || S.mode === 'title' ? 0 : 0.03 + rpm * 0.035 * load + 0.01;
    eng.gn.gain.setTargetAtTime(vol, AC.currentTime, .08);
    eng.o.frequency.setTargetAtTime(38 + rpm * 85, AC.currentTime, .06); eng.o2.frequency.setTargetAtTime(19 + rpm * 42, AC.currentTime, .06);
    eng.f.frequency.setTargetAtTime(220 + rpm * 520 * load, AC.currentTime, .08);
  }
}
// зіткнення: бус — 4 кола вздовж корпусу; перешкоди — прямокутники й кола
const VAN_R = 1.08, VAN_OFF = [2.15, 0.72, -0.72, -2.15];
function vanHit(nx, nz, push, soft) {
  van.pos.x += nx * push; van.pos.z += nz * push;
  const vn = van.vx * nx + van.vz * nz;
  if (vn >= 0) return 0;
  const imp = -vn;
  if (imp > 4) { sfx.bump(); van.pitchV += Math.min(2, imp * 0.15); S.shake = Math.min(0.5, imp * 0.04); }
  if (imp > 6 && S.mode === 'drive') crash();
  const e = soft ? 1.15 : 1.3, keep = soft ? 0.88 : 0.72;
  van.vx -= e * vn * nx; van.vz -= e * vn * nz; van.vx *= keep; van.vz *= keep; van.yaw *= soft ? 0.7 : 0.5;
  return imp;
}
function collideStatic() {
  const f = fwd();
  for (const off of VAN_OFF) {
    const cx = van.pos.x + f.x * off, cz = van.pos.z + f.z * off;
    const list = EV.col ? [...colNear(cx, cz), EV.col] : colNear(cx, cz);
    for (const c of list) {
      if (c.r) {
        const dx = cx - c.cx, dz = cz - c.cz; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
        const d = Math.hypot(dx, dz), m = VAN_R + c.r;
        if (d < m) { const imp = vanHit(d > 1e-4 ? dx / d : 1, d > 1e-4 ? dz / d : 0, m - d + 0.005); if (imp > 4) toast('💥 Обережно!', 'bump', 2); }
        continue;
      }
      // повернутий прямокутник — рахуємо в його власних координатах
      let px = cx, pz = cz, x0 = c.x0, x1 = c.x1, z0 = c.z0, z1 = c.z1;
      if (c.o) { const dx = cx - c.cx, dz = cz - c.cz; px = dx * c.c - dz * c.s; pz = dx * c.s + dz * c.c; x0 = -c.hw; x1 = c.hw; z0 = -c.hd; z1 = c.hd; }
      if (px < x0 - 1.2 || px > x1 + 1.2 || pz < z0 - 1.2 || pz > z1 + 1.2) continue;
      const toW = (a, b) => c.o ? [a * c.c + b * c.s, -a * c.s + b * c.c] : [a, b];
      const nx = Math.max(x0, Math.min(px, x1)), nz = Math.max(z0, Math.min(pz, z1));
      let dx = px - nx, dz = pz - nz, d = Math.hypot(dx, dz);
      if (d < 1e-4) {   // центр усередині — виштовхнути через найближчу грань
        const l = px - x0, r = x1 - px, t = pz - z0, b = z1 - pz, mn = Math.min(l, r, t, b);
        const n = toW(...(mn === l ? [-1, 0] : mn === r ? [1, 0] : mn === t ? [0, -1] : [0, 1]));
        vanHit(n[0], n[1], mn + VAN_R, !!c.car); continue;
      }
      if (d < VAN_R) { const n = toW(dx / d, dz / d); const imp = vanHit(n[0], n[1], VAN_R - d + 0.005, !!c.car); if (imp > 4) toast(c.car ? '💥 Ой, зачепили припарковане авто!' : '💥 Обережно!', 'bump', 2); }
    }
  }
}
// рухомі: машини, трактор, буси друзів — повернуті прямокутники за їхньою формою
function collideBox(x, z, h, hw, hl, onHit) {
  const f = fwd(), sh = Math.sin(h), ch = Math.cos(h);
  for (const off of VAN_OFF) {
    const cx = van.pos.x + f.x * off, cz = van.pos.z + f.z * off, dx = cx - x, dz = cz - z;
    if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue;
    const la = dx * sh + dz * ch, lt = dx * ch - dz * sh;   // уздовж і впоперек перешкоди
    const ca = Math.max(-hl, Math.min(hl, la)), ct = Math.max(-hw, Math.min(hw, lt));
    let ea = la - ca, et = lt - ct, d = Math.hypot(ea, et);
    if (d < 1e-4) { if (hl - Math.abs(la) < hw - Math.abs(lt)) { ea = Math.sign(la) || 1; et = 0; d = 0; } else { et = Math.sign(lt) || 1; ea = 0; d = 0; } }
    if (d >= VAN_R) continue;
    const L = Math.hypot(ea, et), na = ea / L, nt = et / L;
    const nx = na * sh + nt * ch, nz = na * ch - nt * sh;
    const imp = vanHit(nx, nz, VAN_R - d + 0.005, true);
    if (onHit) onHit(imp);
  }
}
function collideDynamic() {
  for (const c of traffic) {
    const p = c.g.position;
    collideBox(p.x, p.z, c.g.rotation.y, 0.95, 2.2, imp => { c.stun = 1.5; c.cur = 0; if (imp > 3.5) fine(150 + imp * 45, '💥 ДТП! Відшкодування водієві', 'car'); });
  }
  if (S.ev && S.ev.k === 'tractor' && EV.g) collideBox(EV.g.position.x, EV.g.position.z, EV.g.rotation.y, 1.25, 1.9);
  for (const r of remVis()) collideBox(r.V.grp.position.x, r.V.grp.position.z, r.V.grp.rotation.y, 1.05, 2.9);
}
function placeVan(dt, dirt) {
  V.grp.position.copy(van.pos);
  V.grp.position.y = (van.y || 0) + (dirt ? Math.sin(performance.now() * 0.018) * 0.025 * Math.min(1, Math.abs(van.speed) / 6) : 0);
  V.grp.rotation.order = 'YXZ';
  // нахил корпусу по схилу (плавно)
  van.tp = (van.tp || 0) + (-Math.atan(van.slopeF || 0) - (van.tp || 0)) * Math.min(1, dt * 10); van.tr = (van.tr || 0) + (-Math.atan(van.slopeR || 0) - (van.tr || 0)) * Math.min(1, dt * 10);
  V.grp.rotation.set(van.pitch + van.tp, van.h, van.roll + van.tr);
  V.wheels.forEach(w => (w.rotation.x = van.wheelA));
  V.steerPivots.forEach(p => (p.rotation.y = van.steer));
  V.dirtMats.forEach(m => (m.opacity = van.dirt * 0.95));
}
// ---- кат-сцена: двері відчиняються, людина заходить у бус, двері зачиняються
function updateDoor(V, dt) {
  const d = V.door; if (!d) return;
  d.a = Math.max(0, Math.min(1, d.a + (d.want ? 1 : -1) * dt * 1.9));
  const a = d.a, on = a > 0.005;
  d.hole.visible = d.seat.visible = d.panel.visible = on;
  const out = Math.min(1, a / 0.25), slide = Math.max(0, (a - 0.25) / 0.75);
  d.panel.position.x = -1.05 - out * 0.1; d.panel.position.z = -0.6 - slide * 1.28;
  if (d.wasA != null && (d.wasA === 0) !== (a === 0) && S.mode !== 'title') { noise(0.35, 0.06, 500, 2); if (a === 0) tone(90, 0.12, 'square', 0.08); }
  d.wasA = a;
}
const CUT = { p: null, t: 0, then: null };
function startCut(p, then) { CUT.p = p; CUT.t = 0; CUT.then = then; V.door.want = true; }
function updateCut(dt) {
  if (!CUT.then) { V.door.want = V.door.want && !!S.invite; return; }
  CUT.t += dt; const p = CUT.p;
  // людина робить крок у бус і зникає в прорізі дверей
  if (p && p.g.visible && CUT.t > 0.35) {
    const tg = tmp.copy(van.pos).addScaledVector(rightV(), 0.5).addScaledVector(fwd(), -0.6);
    const dx = tg.x - p.g.position.x, dz = tg.z - p.g.position.z, d = Math.hypot(dx, dz);
    if (d > 0.1) { p.g.position.x += dx / d * Math.min(d, 1.7 * dt); p.g.position.z += dz / d * Math.min(d, 1.7 * dt); p.g.rotation.y = Math.atan2(dx, dz); p.g.position.y = Math.min(0.35, (CUT.t - 0.35) * 0.5); }
    if (d < 0.25 || CUT.t > 1.3) p.g.visible = false;
  }
  if (CUT.t > 1.35) V.door.want = false;
  if (CUT.t > 2.1) { const f = CUT.then; CUT.then = null; CUT.p = null; if (p) p.g.position.y = 0; f(); }
}
// черга біля буса: зацікавлені самі підходять до бічних дверей і чекають (збоку, не під колесами)
function queueVans() {
  const L = [];
  if (NET.role !== 'guest') L.push({ id: 'local', x: van.pos.x, z: van.pos.z, h: van.h, s: S.mode === 'title' ? 99 : van.speed });
  for (const r of rems()) L.push({ id: r.id, x: r.d.x, z: r.d.z, h: r.d.h, s: r.d.s || 0 });
  return L;
}
const Q_MAX = 4;
function queueSpot(v, k) {
  const fx = Math.sin(v.h), fz = Math.cos(v.h), rx = -Math.cos(v.h), rz = Math.sin(v.h);
  return { x: v.x + rx * 2.8 + fx * (0.2 - k * 1.15), z: v.z + rz * 2.8 + fz * (0.2 - k * 1.15), fx, fz, rx, rz };
}
function updateQueue(dt) {
  if (NET.role === 'guest' || S.mode === 'title') return;
  const vs = queueVans(), byId = {}; for (const v of vs) byId[v.id] = v;
  const lines = {};
  for (const p of peds) if (p.state === 'queue') (lines[p.qv] = lines[p.qv] || []).push(p);
  // нові в чергу: бус стоїть поруч
  for (const v of vs) {
    if (Math.abs(v.s) > 0.8) continue;
    const line = lines[v.id] = lines[v.id] || [];
    if (line.length >= Q_MAX) continue;
    for (const p of peds) {
      if (line.length >= Q_MAX) break;
      if (!p.flagged || p.state !== 'walk' || (p.qCool || 0) > S.time || !p.g.visible) continue;
      if (Math.hypot(p.g.position.x - v.x, p.g.position.z - v.z) > 24) continue;
      p.state = 'queue'; p.qv = v.id; p.qT = S.time; p.qPat = rand(60, 95) * (p.cust && p.cust.type === 'biz' ? 0.5 : 1); p.qa = { x: v.x, z: v.z };
      line.push(p);
      if (v.id === 'local') toast(`🙋 ${p.cust.name} сам${p.cust.name.endsWith('а') || p.cust.name.endsWith('я') ? 'а' : ''} підходить до буса і чекає в черзі`, 'q' + peds.indexOf(p), 3);
      else netSend({ t: 'toast', to: v.id, text: `🙋 ${p.cust.name} підходить до твого буса і чекає в черзі` });
    }
  }
  for (const id in lines) {
    const v = byId[id];
    lines[id].sort((a, b) => a.qT - b.qT).forEach((p, k) => {
      // бус поїхав — людина повертається на тротуар (і ще зацікавлена)
      if (!v || Math.abs(v.s) > 1.5 || Math.hypot(v.x - p.qa.x, v.z - p.qa.z) > 5) { p.state = 'leave'; p.inviteT = 0; p.qCool = S.time + 6; return; }
      if (S.time - p.qT > p.qPat) {
        const nm = p.cust ? p.cust.name : 'Клієнт';
        flag(p, false); p.state = 'leave'; p.cool = S.time + 45; repAdd(-1);
        const msg = `⌛ ${nm} не дочекалась своєї черги й пішла`;
        if (id === 'local') toast(msg); else netSend({ t: 'toast', to: id, text: msg });
        return;
      }
      p.qk = k; p.qs = queueSpot(v, k);
    });
  }
}
function updatePeds(dt, t) {
  updateQueue(dt);
  for (const p of peds) {
    let moving = false;
    if (p.state === 'queue' && p.qs) {
      // іти до свого місця в черзі; якщо з іншого боку буса — в обхід через ріг
      const q = p.qs, vx = p.qa.x, vz = p.qa.z;
      let tx = q.x, tz = q.z;
      const rx = p.g.position.x - vx, rz = p.g.position.z - vz, side = rx * q.rx + rz * q.rz, along = rx * q.fx + rz * q.fz;
      if (side < 1.9 && Math.abs(along) < 3.6) { const sg = along >= 0 ? 1 : -1; tx = vx + q.rx * 2.8 + q.fx * sg * 3.9; tz = vz + q.rz * 2.8 + q.fz * sg * 3.9; }
      else if (side < 1.9) { tx = p.g.position.x + q.rx * 1.5; tz = p.g.position.z + q.rz * 1.5; if (side > -2.5) { tx += q.fx * Math.sign(along) * 0.5; tz += q.fz * Math.sign(along) * 0.5; } }
      const dx = tx - p.g.position.x, dz = tz - p.g.position.z, d = Math.hypot(dx, dz);
      if (d > 0.15) { const sp = Math.min(d / dt, p.cust && p.cust.type === 'granny' ? 1 : 1.9); p.g.position.x += dx / d * sp * dt; p.g.position.z += dz / d * sp * dt; p.g.rotation.y = Math.atan2(dx, dz); moving = d > 0.3; }
      else p.g.rotation.y = Math.atan2(vx - p.g.position.x, vz - p.g.position.z);
    }
    if (p.state === 'walk') {
      p.s += p.dir * p.sp * dt * (p.flagged && p.cust && p.cust.type === 'granny' ? 0.4 : 1); const r = rectPos(p);
      p.g.position.set(r.x, 0, r.z); p.g.rotation.y = Math.atan2(r.dx, r.dz); moving = true;
      // ухилитись від буса
      const d = p.g.position.distanceTo(van.pos);
      if (d < 2.6 && Math.abs(van.speed) > 4 && p.dodge < t) {
        p.dodge = t + 1.5; p.s -= p.dir * 3; toast('⚠️ Обережно з пішоходами!', 'ped', 4);
      }
    } else if (p.state === 'toVan' || p.state === 'leave') {
      let target;
      if (p.state === 'toVan' && p.target !== 'local') {
        const R = NET.remotes[p.target] && NET.remotes[p.target].d;
        if (!R) { p.state = 'leave'; flag(p, false); continue; }
        target = tmp.set(R.x - Math.cos(R.h) * 1.9 + Math.sin(R.h) * 0.3, 0, R.z + Math.sin(R.h) * 1.9 + Math.cos(R.h) * 0.3);
      } else if (p.state === 'toVan') { target = tmp.copy(van.pos).addScaledVector(rightV(), 1.9).addScaledVector(fwd(), -0.6); if (target.distanceTo(p.g.position) < 5) V.door.want = true; }
      else { const r = rectPos(p); target = tmp.set(r.x, 0, r.z); }
      const dx = target.x - p.g.position.x, dz = target.z - p.g.position.z, d = Math.hypot(dx, dz);
      p.inviteT = (p.inviteT || 0) + dt;
      const slow = p.cust && p.cust.type === 'granny';
      if (d < 0.4 || (p.state === 'toVan' && p.inviteT > (slow ? 18 : 12))) {
        if (p.state === 'toVan') { p.state = 'inVan'; if (p.target !== 'local') { p.g.visible = false; netSend({ t: 'check', to: p.target, pid: peds.indexOf(p), cust: p.cust, i: p.i, j: p.j }); } else startCut(p, () => { p.g.visible = false; openCheck(p); }); }
        else p.state = 'walk';
      } else {
        const sp = p.state === 'toVan' ? ({ granny: 1.1, biz: 3.3, child: 3 }[p.cust && p.cust.type] || 2.4) : 1.6;
        p.g.position.x += dx / d * sp * dt; p.g.position.z += dz / d * sp * dt;
        p.g.rotation.y = Math.atan2(dx, dz); moving = true;
      }
    }
    // анімація ходьби
    const sw = moving ? Math.sin(t * 7 * p.sp + p.phase) * 0.55 : 0;
    p.legs[0].rotation.x = sw * 0.75; p.legs[1].rotation.x = -sw * 0.75; p.arms[0].rotation.x = -sw * 0.65; p.arms[1].rotation.x = sw * 0.65;
    if (p.flagged) p.bub.position.y = 2.75 + Math.sin(t * 3 + p.phase) * 0.15;
    if (p.flagged && p.state === 'walk' && p.cust && p.cust.until && S.time > p.cust.until) { flag(p, false); p.cool = S.time + 40; msgAll('💼 Бізнесмен не дочекався й поїхав на таксі'); repAdd(-1); }
    p.g.children[0] && (p.g.position.y = moving ? Math.abs(Math.sin(t * 7 * p.sp + p.phase)) * 0.03 : 0);
  }
  // нові потенційні клієнти
  S.flagTimer -= dt;
  if (S.flagTimer <= 0) {
    S.flagTimer = 6 * (1.25 - S.rep / 200) / INTEREST;
    if (peds.filter(p => p.flagged).length < Math.round((Math.min(12, 7 + S.day) + Math.round((S.rep - 50) / 12) + (holOf(S.day) ? 3 : 0)) * INTEREST)) {
      const all = peds.filter(p => p.state === 'walk' && !p.flagged && p.cool < S.time);
      const vill = Math.random() < Math.min(0.6, 0.1 + 0.08 * S.day), c = all.filter(p => isVillage(p.i, p.j) === vill);
      const pool = c.length ? c : all;
      if (pool.length) {
        const p = pick(pool); flag(p, true);
        if (p.cust.type === 'biz') msgAll('💼 Десь поспішає бізнесмен — встигни за 55 с, він щедрий на чайові!');
        else if (p.cust.type === 'blogger') msgAll('📱 Блогерка шукає оптику — за ідеальну роботу приведе підписників!');
      }
    }
  }
}
function updateTraffic(dt) {
  const ev = S.ev, vans = [van.pos, ...rems().map(r => r.d)];
  if (ev && ev.k === 'tractor' && EV.g) vans.push(EV.g.position);
  for (const c of traffic) {
    const pose = carPose(c), e = ED[c.e];
    const ax = Math.sin(pose.h), az = Math.cos(pose.h);
    let blocked = false;
    // ремонт дороги: розвернутися перед загородженням
    if (ev && ev.k === 'road' && ev.e === c.e) { const along = (ev.s - c.s) * c.dir; if (along > 0 && along < 10) { c.dir *= -1; c.cur = 0; if (e.oneway) c.dir = e.oneway; } }
    // зупинка перед бусом, трактором і машиною попереду (у тому ж напрямку)
    for (const vp of vans) {
      const rx = vp.x - pose.x, rz = vp.z - pose.z; if (Math.abs(rx) > 9 || Math.abs(rz) > 9) continue;
      const al = rx * ax + rz * az, lat = Math.abs(rx * az - rz * ax); if (al > 0 && al < 8 && lat < 2.2) blocked = true;
    }
    if (!blocked) for (const o of traffic) {
      if (o === c) continue; const rx = o.g.position.x - pose.x, rz = o.g.position.z - pose.z; if (Math.abs(rx) > 9 || Math.abs(rz) > 9) continue;
      const al = rx * ax + rz * az, lat = Math.abs(rx * az - rz * ax);
      if (al > 0 && al < 7.5 && lat < 2 && Math.sin(o.g.rotation.y) * ax + Math.cos(o.g.rotation.y) * az > 0.2) { blocked = true; break; }
    }
    // червоне світло — зупинитись перед перехрестям
    const nId = c.dir > 0 ? e.b : e.a, left = c.dir > 0 ? e.len - c.s : c.s, n = ND[nId];
    if (n && n.light && left > 5 && left < 10.5) { const grp = Math.abs(Math.sin(pose.h - n.ref)) < 0.707 ? 0 : 1; if (!tlGreen(grp, S.time + 1000)) blocked = true; }
    if (c.stun > 0) { c.stun -= dt; blocked = true; }
    c.cur += ((blocked ? 0 : c.sp) - c.cur) * Math.min(1, dt * (blocked ? 6 : 1.5));
    graphMove(c, c.cur * dt, false);
    const q = carPose(c);
    c.g.position.set(q.x, 0, q.z); c.g.rotation.y = angLerp(c.g.rotation.y, q.h, Math.min(1, dt * 7));
    for (const w of c.g.userData.wheels) w.rotation.x += c.cur * dt / 0.32;
  }
}
function confetti(x, z) { burst(tmp.set(x, 2, z), ['#f5d33a', '#5cb3e6', '#e0453a', '#ffffff', '#39a86a'], 50, 5, 9, 7, 1, 1.6); }
// маркер над офісом, коли там чекають мої коробки
// наїзд на пішохода: штраф, людина відскакує й більше не хоче перевірятись
function pedHits(t) {
  if (S.mode !== 'drive' || Math.abs(van.speed) < 2.5) return;
  const f = fwd();
  for (const p of peds) {
    if (!p.g.visible || (p.hitT || 0) > t) continue;
    const dx = p.g.position.x - van.pos.x, dz = p.g.position.z - van.pos.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
    const la = dx * f.x + dz * f.z, lt = Math.abs(dx * f.z - dz * f.x);
    if (Math.abs(la) < 2.9 && lt < 1.25) {
      p.hitT = t + 4; const kmh = Math.abs(van.speed) * 3.6;
      fine(400 + kmh * 18, '🚑 Збили пішохода! Відшкодування', 'ped' + peds.indexOf(p));
      repAdd(-3); S.shake = 0.5; van.vx *= 0.6; van.vz *= 0.6;
      if (NET.role !== 'guest') { p.s -= p.dir * 4; if (p.flagged) flag(p, false); p.cool = S.time + 60; if (p.state === 'toVan') p.state = 'leave'; }
    }
  }
}
function updateOffice(t) {
  const n = S.mode === 'title' ? 0 : S.orders.filter(o => o.state === 'office' && ownerOk(o, NET.me)).length;
  if (n && !OFFICE.mk) OFFICE.mk = deliveryMarker(OFFICE.x, OFFICE.z, true);
  if (OFFICE.mk) {
    OFFICE.mk.visible = !!n;
    if (n) { OFFICE.mk.children[2].position.y = 4 + Math.sin(t * 3) * 0.3; OFFICE.mk.children[1].scale.setScalar(1.3 + Math.sin(t * 4) * 0.1); }
  }
  if (n && S.mode === 'drive' && Math.hypot(van.pos.x - OFFICE.x, van.pos.z - OFFICE.z) < OFFICE.r + 10 && Math.abs(van.speed) > 7) toast('👓 Пригальмуй на паркінгу офісу — заберемо коробки', 'hq', 2);
}
function updateOrders(t) {
  for (const o of S.orders) {
    if (o.state === 'making' && S.time >= o.readyAt) {
      o.state = 'office'; NET.ts = 0;
      const msg = `👓 Окуляри для ${o.name} готові — забери коробку в офісі!`;
      if (ownerOk(o, NET.me)) { sfx.good(); toast(msg); }
      if (o.owner && o.owner !== NET.me && NET.remotes[o.owner]) netSend({ t: 'toast', to: o.owner, text: msg, snd: 'good' });
      else if (!o.owner) netToast(msg, 'good');
    }
    if (o.state === 'office') {
      // забрати коробку: заїхати на паркінг офісу й пригальмувати
      const at = (x, z, sp) => Math.hypot(x - OFFICE.x, z - OFFICE.z) < OFFICE.r && Math.abs(sp) < 7;
      const me = ownerOk(o, NET.me) && at(van.pos.x, van.pos.z, van.speed);
      const mate = !me && rems().find(r => ownerOk(o, r.id) && at(r.d.x, r.d.z, r.d.s));
      if (me || mate) {
        o.state = 'ready'; o.readyAt = S.time; NET.ts = 0;
        // точка вручення — на тротуарі, де жила ця людина
        const R = CITY.routes[o.j] || CITY.routes[CITY.routes.length >> 1], q = CITY.at(R, R.len * rand(0.2, 0.8));
        o.x = q.x; o.z = q.z;
        if (mate && !o.owner) { o.owner = mate.id; o.on = NET.nums[mate.id] || 2; }
        if (me && !o.owner && NET.role !== 'solo') { o.owner = NET.me; o.on = NET.n; }
        o.mk = ownerOk(o, NET.me); o.marker = deliveryMarker(o.x, o.z, o.mk);
        const msg = `📦 Коробку для ${o.name} забрано — вези в руки (жовтий 📦 на мапі)`;
        if (me) { sfx.coin(); toast(msg); } else netSend({ t: 'toast', to: mate.id, text: msg, snd: 'coin' });
      }
    }
    if (o.state === 'ready' && ownerOk(o, NET.me) !== o.mk) { scene.remove(o.marker); o.mk = ownerOk(o, NET.me); o.marker = deliveryMarker(o.x, o.z, o.mk); }
    if (o.state === 'ready') {
      o.marker.children[2].position.y = 4 + Math.sin(t * 3) * 0.3;
      o.marker.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.08);
      const me = ownerOk(o, NET.me) && Math.hypot(van.pos.x - o.x, van.pos.z - o.z) < 6 && Math.abs(van.speed) < 6;
      const mateR = !me && rems().find(r => ownerOk(o, r.id) && Math.hypot(r.d.x - o.x, r.d.z - o.z) < 6 && Math.abs(r.d.s) < 6), mate = !!mateR;
      if ((me || mate) && o.refuse == null) o.refuse = Math.random() < 0.05;
      if ((me || mate) && o.refuse) {
        o.state = 'done'; scene.remove(o.marker); sfx.bad(); repAdd(-1);
        const msg = `🙅 ${o.name} відмовилась забирати окуляри: «Передумала, вибачте...» — гроші не заплачено`;
        if (me) toast(msg); netToast(msg, 'bad'); continue;
      }
      if (me || mate) {
        o.state = 'done'; scene.remove(o.marker);
        S.money += o.total; S.delivered++; S.reviews.push(5); sfx.coin(); repAdd(1);
        const info = { vil: isVillage(o.i, o.j) ? 1 : 0, fast: r1(S.time - o.readyAt) };
        if (me) onDeliver(info); else netSend({ t: 'did', to: mateR.id, ...info });
        confetti(o.x, o.z); netSend({ t: 'fx', x: o.x, z: o.z });
        toast(me ? `✅ Доставлено ${o.name}! +${o.total} ₴` : `✅ ${mateR.name}: доставлено ${o.name}! +${o.total} ₴`);
        netToast(me ? `✅ ${myName()}: доставлено ${o.name}! +${o.total} ₴` : `✅ ${mateR.name}: доставлено ${o.name}! +${o.total} ₴`, 'coin');
        if (S.delivered === dayGoal(S.day)) setTimeout(() => { toast('🏆 План дня виконано! Так тримати!'); netToast('🏆 План дня виконано! Так тримати!'); }, 900);
      }
    }
  }
}
function updateArrow(t) {
  let target = null, best = 1e9;
  if (van.fuel < 0.15 && gasZone) { target = [gasZone.cx, gasZone.cz, '#e0453a']; best = Math.hypot(van.pos.x - gasZone.cx, van.pos.z - gasZone.cz); }
  if (!target && WP.me) { target = [WP.me.x, WP.me.z, '#a020f0']; best = Math.hypot(van.pos.x - WP.me.x, van.pos.z - WP.me.z); }
  if (!target) for (const o of S.orders) if (o.state === 'ready' && ownerOk(o, NET.me)) { const d = Math.hypot(van.pos.x - o.x, van.pos.z - o.z); if (d < best) { best = d; target = [o.x, o.z, '#f5d33a']; } }
  if (!target && S.orders.some(o => o.state === 'office' && ownerOk(o, NET.me))) { target = [OFFICE.x, OFFICE.z, '#f5d33a']; best = Math.hypot(van.pos.x - OFFICE.x, van.pos.z - OFFICE.z); }
  if (!target) for (const p of peds) if (p.flagged && (p.state === 'walk' || p.state === 'queue')) { const d = p.g.position.distanceTo(van.pos); if (d < best) { best = d; target = [p.g.position.x, p.g.position.z, '#5cb3e6']; } }
  if (!target && van.dirt > 0.6 && washZone) { target = [washZone.cx, washZone.cz, '#7fa6c4']; best = Math.hypot(van.pos.x - washZone.cx, van.pos.z - washZone.cz); }
  arrow.visible = !!target && best > 12 && S.mode === 'drive';
  if (!arrow.visible) return;
  arrow.material.color.set(target[2]);
  arrow.position.set(van.pos.x, 4.3 + (van.y || 0) + Math.sin(t * 4) * 0.15, van.pos.z);
  arrow.lookAt(target[0], arrow.position.y, target[1]);
}

// ---------------------------------------------------------------- camera
const camPos = new THREE.Vector3(30, 20, 40), camLook = new THREE.Vector3();
let camH = Math.PI / 2;
// камеру можна крутити пальцем або мишкою по вільному місцю екрана; в русі вона сама плавно вертається за бус
const CAM = { yaw: 0, pitch: 0, id: null, x: 0, y: 0, rel: 0, drag: false };
function camDrag(x, y) {
  const k = 4.2 / Math.max(320, Math.min(innerWidth, innerHeight));
  CAM.yaw -= (x - CAM.x) * k; CAM.pitch = Math.max(-0.3, Math.min(0.95, CAM.pitch + (y - CAM.y) * k * 0.7));
  CAM.yaw = Math.atan2(Math.sin(CAM.yaw), Math.cos(CAM.yaw)); CAM.x = x; CAM.y = y;
}
const camOK = e => S.mode !== 'title' && !menuOpen() && e.target === renderer.domElement;
renderer.domElement.addEventListener('touchstart', e => {
  if (CAM.id !== null || !camOK(e)) return;
  const t = e.changedTouches[0]; CAM.id = t.identifier; CAM.x = t.clientX; CAM.y = t.clientY; CAM.drag = true;
}, { passive: true });
document.addEventListener('touchmove', e => { if (CAM.id === null) return; for (const t of e.changedTouches) if (t.identifier === CAM.id) camDrag(t.clientX, t.clientY); }, { passive: true });
for (const ev of ['touchend', 'touchcancel']) document.addEventListener(ev, e => { for (const t of e.changedTouches) if (t.identifier === CAM.id) { CAM.id = null; CAM.drag = false; CAM.rel = performance.now(); } });
renderer.domElement.addEventListener('mousedown', e => { if (!camOK(e) || e.button !== 0) return; CAM.drag = 'm'; CAM.x = e.clientX; CAM.y = e.clientY; e.preventDefault(); });
addEventListener('mousemove', e => { if (CAM.drag === 'm') camDrag(e.clientX, e.clientY); });
addEventListener('mouseup', () => { if (CAM.drag === 'm') { CAM.drag = false; CAM.rel = performance.now(); } });
function updateCamera(dt, t) {
  if (S.freeCam) return;
  if (S.mode === 'title') {
    const a = t * 0.15;
    camera.position.set(van.pos.x + Math.sin(a) * 11, 3.6 + Math.sin(t * .3) * .6, van.pos.z + Math.cos(a) * 11);
    camera.lookAt(van.pos.x, 1.6, van.pos.z); return;
  }
  const portrait = innerHeight > innerWidth;
  // камера відстає по куту, як справжня «chase»-камера
  let dh = van.h - camH; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  camH += dh * Math.min(1, dt * (S.camMode === 1 ? 6 : 3.2));
  const f = new THREE.Vector3(Math.sin(camH), 0, Math.cos(camH));
  const kmh = Math.abs(van.speed) * 3.6;
  // ручний поворот: у русі за ~1 с після того, як відпустив палець, камера плавно вертається за бус
  if (!CAM.drag && (Math.abs(van.speed) > 1.5 || S.mode !== 'drive') && performance.now() - CAM.rel > 900) { const k = Math.exp(-dt * 1.8); CAM.yaw *= k; CAM.pitch *= k; }
  if (Math.abs(CAM.yaw) < 0.002 && Math.abs(CAM.pitch) < 0.002) CAM.yaw = CAM.pitch = 0;
  const free = CAM.yaw !== 0 || CAM.pitch !== 0;
  let back = 11 + kmh * 0.03, up = 5.2, look = 4;
  if (S.camMode === 1) { back = 6.5; up = 3.2; look = 7; }
  if (S.camMode === 2) { back = 4; up = 28; look = 0; }
  if (portrait) { back *= 1.3; up *= 1.45; }
  if (S.mode === 'modal' || S.invite) { back = 9; up = 4; }
  let desired;
  if (free) {   // орбіта навколо буса
    const a = camH + CAM.yaw, r = Math.hypot(back, up - 1.5), p0 = Math.atan2(up - 1.5, back), p = Math.max(0.05, Math.min(1.45, p0 + CAM.pitch));
    desired = tmp.set(van.pos.x - Math.sin(a) * Math.cos(p) * r, 1.5 + Math.sin(p) * r, van.pos.z - Math.cos(a) * Math.cos(p) * r);
    look *= Math.max(0, Math.cos(CAM.yaw));
  } else desired = tmp.copy(van.pos).addScaledVector(f, -back).setY(up);
  desired.y += van.y || 0; desired.y = Math.max(desired.y, terrH(desired.x, desired.z) + 1.6);
  if (S.mode === 'modal' || S.invite) desired.addScaledVector(rightV(), 6);
  if (CUT.then || V.door.a > 0.02) {   // кат-сцена: бокова камера на двері
    const R = rightV(), F = fwd();
    desired = tmp.copy(van.pos).addScaledVector(R, 6.2).addScaledVector(F, 1.8).setY(2.3 + (van.y || 0));
    camPos.lerp(desired, 1 - Math.exp(-dt * 4)); camera.position.copy(camPos);
    camLook.lerp(new THREE.Vector3(van.pos.x + R.x * 0.9 - F.x * 0.7, 1.35, van.pos.z + R.z * 0.9 - F.z * 0.7), 1 - Math.exp(-dt * 6));
    camera.lookAt(camLook); return;
  }
  camPos.lerp(desired, 1 - Math.exp(-dt * (CAM.drag ? 16 : 6)));
  camera.position.copy(camPos);
  if (S.shake > 0.01) { camera.position.x += (Math.random() - .5) * S.shake; camera.position.y += (Math.random() - .5) * S.shake; S.shake *= Math.exp(-dt * 7); }
  camLook.lerp(new THREE.Vector3(van.pos.x + f.x * look, 1.5 + (van.y || 0), van.pos.z + f.z * look), 1 - Math.exp(-dt * 8));
  camera.lookAt(camLook);
  const fov = (portrait ? 74 : 60) + Math.min(12, kmh * 0.12);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}


// ---------------------------------------------------------------- кооператив (WebRTC через PeerJS)
// Хост веде «світ» (пішоходи, авто, час, гроші, замовлення), кожен гравець сам керує своїм бусом.
const NET = { role: 'solo', open: false, me: Math.random().toString(36).slice(2, 8), n: 1, remotes: {}, nums: {}, pool: [], code: '', markers: {}, tv: 0, tw: 0, ts: 0, snapPeds: null, snapCars: null };
const r2 = v => Math.round(v * 100) / 100;
function netSend(m) { if (!NET.open) return; if (ROOM.r) { roomSend(m); return; } wsSend(m); }
const r1 = v => Math.round(v * 10) / 10;
const MAX_PLAYERS = 8;
const PCOL = ['#f5d33a', '#5cb3e6', '#e0453a', '#39a86a', '#a066d3', '#ff8c2e', '#1fb5a8', '#ff6fae'];
const rems = () => Object.values(NET.remotes).filter(r => r.d);            // буси інших гравців
const remVis = () => rems().filter(r => r.V && r.V.grp.visible);
// ім'я гравця: зберігається в цьому браузері й показується іншим гравцям
const cleanName = v => String(v || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const myName = () => cleanName($('pName').value) || `Гравець ${NET.n}`;
{
  let saved = ''; try { saved = localStorage.getItem('vo-name') || ''; } catch (e) { }
  $('pName').value = cleanName(saved);
  $('pName').addEventListener('input', () => { try { localStorage.setItem('vo-name', cleanName($('pName').value)); } catch (e) { } });
  $('pName').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
}
const HOST_ONLY = new Set(['invite', 'result', 'refuse', 'horn', 'spend', 'pass', 'race', 'rep']);   // запити гостей — обробляє лише хост
function netToast(text, snd) { netSend({ t: 'toast', text, snd }); }
function netStatus(t, err) { const el = $('netStatus'); el.innerHTML = t; el.style.color = err ? '#c0392b' : '#1f6f9f'; }
// сторінка на claude.ai: там кооператив іде через кімнату сторінки, деінде — напряму (PeerJS), без акаунтів
function inClaude() { return PUB && !!(window.claude && window.claude.use); }
function inviteLink() { return location.href.split('#')[0] + '#join-' + NET.code; }
function copyInvite() {
  const link = inviteLink(), done = t => toast(t);
  if (navigator.share && !inClaude()) { navigator.share({ title: 'Виїзна оптика — грай зі мною', text: 'Код гри: ' + NET.code, url: link }).catch(() => { }); return; }
  (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => done('📋 Посилання скопійовано — надішли другу'), () => done('Код для друга: ' + NET.code));
}
function coopTag() { if (menuOpen()) renderMenu(true); }
function stateSnap() {
  return { rep: Math.round(S.rep * 10) / 10, task: S.task, team: S.team, race: S.race && { ...S.race, sc: undefined }, day: S.day, wx: S.wx, ev: S.ev, time: r2(S.time), money: S.money, checks: S.checks, sold: S.sold, delivered: S.delivered, reviews: S.reviews,
    orders: S.orders.filter(o => o.state !== 'done').map(o => ({ id: o.id, i: o.i, j: o.j, name: o.name, total: o.total, state: o.state, readyAt: o.readyAt, x: o.x, z: o.z, owner: o.owner, on: o.on })) };
}
function applyState(st) {
  Object.assign(S, { time: st.time, money: st.money, checks: st.checks, sold: st.sold, delivered: st.delivered, reviews: st.reviews, orders: st.orders });
  if (st.day) S.day = Math.max(1, st.day | 0);
  if (isFinite(st.rep)) S.rep = Math.max(0, Math.min(100, +st.rep));
  S.task = st.task && typeof st.task === 'object' ? st.task : null; S.team = st.team && typeof st.team === 'object' ? st.team : null;
  S.race = st.race && typeof st.race === 'object' && isFinite(st.race.x + st.race.until || st.race.until) ? st.race : null; raceSync();
  if (WX[st.wx] && st.wx !== S.wx) { S.wx = st.wx; applyWeather(); }
  const ev = st.ev && typeof st.ev === 'object' && ['fair', 'road', 'tractor'].includes(st.ev.k) ? st.ev : null;
  if ((ev ? ev.id : 0) !== EV.id) { S.ev = ev; evSync(); } else if (ev) S.ev = ev;
  const keep = {};
  for (const o of st.orders) if (o.state === 'ready') {
    keep[o.id] = 1; const mine = ownerOk(o, NET.me);
    if (NET.markers[o.id] && NET.markers[o.id].userData.mine !== mine) { scene.remove(NET.markers[o.id]); delete NET.markers[o.id]; }
    if (!NET.markers[o.id]) NET.markers[o.id] = deliveryMarker(o.x, o.z, mine);
  }
  for (const id in NET.markers) if (!keep[id]) { scene.remove(NET.markers[id]); delete NET.markers[id]; }
}
function newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let k = 0; k < 5; k++) c += A[Math.floor(Math.random() * A.length)]; return c; }
// ---------------------------------------------------------------- мережа: до 8 гравців
// Хост веде «світ» (пішоходи, авто, час, гроші, замовлення), кожен гравець сам керує своїм бусом.
// Кожне повідомлення несе f — id відправника; адресні — ще й to.
function netIn(m, from) {
  if (!m || typeof m.t !== 'string') return;
  if (from) m.f = from;
  if (m.to && m.to !== NET.me) return;
  if (HOST_ONLY.has(m.t) && NET.role !== 'host') return;
  onNet(m);
}
// хост: новий гравець або той самий після перепідключення
function hostJoin(id) {
  let n = NET.nums[id];
  if (!n) {
    const used = new Set(Object.values(NET.nums));
    for (let k = 2; k <= MAX_PLAYERS; k++) if (!used.has(k)) { n = k; break; }
    if (!n) { netSend({ t: 'full', to: id }); return; }
    NET.nums[id] = n;
  }
  netSend({ t: 'welcome', to: id, n, st: stateSnap() });
  coopTag();
}
function hostDrop(id) { delete NET.nums[id]; remoteLeft(id); }
function remoteLeft(id, quiet) {
  const r = NET.remotes[id]; if (!r) return;
  if (r.V) { r.V.grp.visible = false; NET.pool.push(r.V); }
  delete NET.remotes[id];
  for (const p of peds) if (p.target === id && (p.state === 'toVan' || p.state === 'inVan')) { p.state = 'leave'; p.g.visible = true; flag(p, false); }
  if (!quiet && r.d) toast(`👋 ${r.name} виходить з гри`);
  coopTag();
}
function tagTex(n, name) {
  const [c, g] = cv(320, 64), col = PCOL[(n - 1) % 8];
  g.fillStyle = col; g.beginPath(); g.roundRect(4, 4, 312, 56, 28); g.fill();
  g.fillStyle = '#1f2b36'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 32; do { g.font = `900 ${fs}px ${FONT}`; fs -= 2; } while (g.measureText(name).width > 290 && fs > 14);
  g.fillText(name, 160, 35);
  return tex(c);
}
function remoteVan(r) {
  let V = NET.pool.pop();
  if (!V) {
    V = buildVan(); scene.add(V.grp); V.grp.rotation.order = 'YXZ';
    V.tag = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false })); V.tag.scale.set(3.75, 0.75, 1); V.tag.position.y = 4; V.grp.add(V.tag);
  }
  V.grp.visible = true; V.grp.position.set(r.d.x, 0, r.d.z); V.grp.rotation.set(0, r.d.h, 0); V.wheelA = 0; V.key = ''; NIGHT.k = -1;
  return V;
}
function remoteUpdate(id, d) {
  let r = NET.remotes[id]; if (!r) r = NET.remotes[id] = { id };
  const first = !r.d; r.d = d; r.n = Math.max(1, Math.min(MAX_PLAYERS, d.n | 0 || 2)); r.col = PCOL[(r.n - 1) % 8];
  r.name = cleanName(d.nm) || `Гравець ${r.n}`;
  if (!r.V) r.V = remoteVan(r);
  paintVan(r.V, d.c | 0, d.k | 0);
  const w = Array.isArray(d.w) && d.w.length === 2 && isFinite(d.w[0]) && isFinite(d.w[1]) ? [+d.w[0], +d.w[1]] : null;
  if (w && (!r.wp || r.wp[0] !== w[0] || r.wp[1] !== w[1]) && !first && S.mode !== 'title') { toast(`📍 ${r.name} ставить точку на мапі`, 'wp' + id, 3); tone(988, .08, 'sine', .07); }
  r.wp = w;
  const key = r.n + '|' + r.name;
  if (r.V.key !== key) { r.V.key = key; if (r.V.tag.material.map) r.V.tag.material.map.dispose(); r.V.tag.material.map = tagTex(r.n, r.name); r.V.tag.material.needsUpdate = true; }
  if (first) { coopTag(); if (S.mode !== 'title') { toast(`👥 ${r.name} у грі!`); sfx.good(); } }
}
function partnerLeft() { for (const id of Object.keys(NET.remotes)) remoteLeft(id, true); NET.nums = {}; coopTag(); }
function hostLost() {
  if (NET.lost) return; NET.lost = true; NET.open = false;
  if (S.mode === 'title') { netStatus('З’єднання розірвано', true); return; }
  $('summary').style.display = 'flex'; S.mode = 'summary';
  $('summary').innerHTML = `<div class="card"><div class="body"><div class="big">📡</div><h2 style="text-align:center">Зв’язок з хостом втрачено</h2><p style="text-align:center;font-weight:600">Можливо, він закрив гру або зник інтернет.</p><button class="primary" onclick="location.reload()">На головну</button></div></div>`;
}
// ---------------------------------------------------------------- передача хоста: гра триває, навіть коли хост вийшов
// позиція пішохода на його маршруті навколо кварталу (обернене до rectPos)
function pedS(p) {
  const R = CITY.routes[p.j] || CITY.routes[0]; let best = 0, bd = 1e9;
  for (let k = 0; k < R.pts.length; k++) { const d = (R.pts[k][0] - p.g.position.x) ** 2 + (R.pts[k][1] - p.g.position.z) ** 2; if (d < bd) { bd = d; best = R.cum[k]; } }
  return best;
}
function becomeHost(ids) {
  if (NET.role === 'host') return;
  const was = NET.role; NET.role = 'host'; NET.wait = false; NET.open = true; NET.lost = false; NET.host = NET.me;
  // номери гравців — ті, що вони вже мають
  NET.nums = {}; const used = new Set([NET.n]);
  for (const id of ids) { const r = NET.remotes[id]; if (r && !used.has(r.n)) { NET.nums[id] = r.n; used.add(r.n); } }
  for (const id of ids) if (!NET.nums[id]) for (let k = 2; k <= MAX_PLAYERS; k++) if (!used.has(k)) { NET.nums[id] = k; used.add(k); break; }
  for (const id of Object.keys(NET.remotes)) if (!ids.includes(id)) remoteLeft(id, true);
  if (was !== 'guest' || S.mode === 'title') { coopTag(); return; }
  // кінець дня: новий день тепер починає цей гравець
  const wt = [...document.querySelectorAll('#summary p')].find(e => /Чекаємо, поки хост/.test(e.textContent));
  S.lastDone = S.delivered >= dayGoal(S.day);
  if (wt) { const b = document.createElement('button'); b.className = 'primary'; b.textContent = `День ${S.day + (S.lastDone ? 1 : 0)} ☀️`; b.onclick = () => { newDay(); netSend({ t: 'newday', st: stateSnap() }); }; wt.replaceWith(b); }
  // світ, який досі повторювали за хостом, тепер рахуємо самі
  for (const p of peds) {
    p.inviteT = 0; p.dodge = 0; if (!(p.cool > 0)) p.cool = 0;
    if (p.g.visible) { p.s = pedS(p); p.state = 'walk'; p.target = null; } else { p.state = 'inVan'; p.target = 'mig'; }
    if (p.flagged && p.state === 'walk') {
      const nm = p.cust && p.cust.name; p.cust = newCustomer(p.ctype || 'normal'); if (nm) p.cust.name = nm;
      if (p.cust.type === 'biz') p.cust.until = S.time + 55;
      pedLook(p, p.cust.type);
    } else if (!p.flagged) p.cust = null;
  }
  for (const c of traffic) {
    const h = c.g.rotation.y;
    const ne = nearEdge(c.g.position.x, c.g.position.z, true), q = CITY.at(ED[ne.e].line, ne.s);
    c.e = ne.e; c.s = ne.s; c.dir = ED[ne.e].oneway || (q.dx * Math.sin(h) + q.dz * Math.cos(h) >= 0 ? 1 : -1); c.cur = c.sp; c.stun = 0;
  }
  for (const o of S.orders) {
    S.orderId = Math.max(S.orderId, o.id | 0);
    const mk = NET.markers[o.id];
    if (o.state === 'ready') { o.marker = mk || deliveryMarker(o.x, o.z, ownerOk(o, NET.me)); o.mk = o.marker.userData.mine; delete NET.markers[o.id]; }
  }
  for (const id in NET.markers) { scene.remove(NET.markers[id]); delete NET.markers[id]; }
  if (S.invite && S.invite.pid != null) { const p = peds[S.invite.pid]; if (p && S.mode === 'drive') { S.invite = null; van.locked = false; } }
  // клієнт, якого саме перевіряв хтось, хто теж зник, — повертається на вулицю
  setTimeout(() => { for (const p of peds) if (p.target === 'mig' && p.state === 'inVan') { p.state = 'leave'; p.g.visible = true; flag(p, false); } }, 120000);
  NET.ts = 0; NET.tw = 0;
  toast('👑 Хост вийшов — тепер гру ведеш ти. Грайте далі!', 'neterr', 5); sfx.good();
  coopTag();
}
// колишній хост повернувся, а гру вже веде інший — приєднуємось до нього гостем
function becomeGuest() {
  if (NET.role !== 'host') return;
  NET.role = 'guest'; NET.wait = true; NET.open = true; NET.nums = {};
  for (const o of S.orders) if (o.marker) { scene.remove(o.marker); o.marker = null; }
  if (S.mode !== 'title') toast('👥 Поки тебе не було, гру вів інший гравець — повертаємось до нього', 'neterr', 5);
  coopTag();
}
function onNet(m) {
  switch (m.t) {
    case 'welcome':
      NET.n = m.n || 2; NET.open = true; NET.wait = false; NET.host = m.f;
      if (S.mode === 'title') { applyState(m.st); startGame(); sfx.good(); toast(`👥 ${myName()}, ти в грі! Працюйте разом`); netStatus(''); }
      else applyState(m.st);
      coopTag(); break;
    case 'full': if (S.mode === 'title') { netStatus(`У цій грі вже ${MAX_PLAYERS} гравців`, true); netQuit(); } break;
    case 'van': if (m.f && m.f !== NET.me) remoteUpdate(m.f, m); break;
    case 'world': NET.snapPeds = m.p; NET.snapCars = m.c; NET.snapTr = m.tr; break;
    case 'state': if (S.mode !== 'title' && S.mode !== 'summary') applyState(m.st); break;
    case 'toast': if (S.mode !== 'title') { toast(m.text); if (m.snd && sfx[m.snd]) sfx[m.snd](); } break;
    case 'fx': confetti(m.x, m.z); break;
    case 'end': if (S.mode !== 'title') { applyState(m.st); endDay(); } break;
    case 'newday': if (S.mode === 'summary') { newDay(); if (m.st) applyState(m.st); checkAch(); dayIntro(); } break;
    case 'emote': remoteEmote(m); break;
    case 'chat': { const r = NET.remotes[m.f]; if (r && CHAT[m.i] && S.mode !== 'title') { if (r.V) showEmote(r.V, '💬'); toast(`💬 ${r.name}: ${CHAT[m.i]}`); tone(1175, .08, 'sine', .08); tone(1568, .1, 'sine', .07, .09); } break; }
    case 'did': if (S.mode !== 'title') onDeliver(m); break;
    case 'win': if (S.mode !== 'title') winPrize(); break;
    case 'team': if (S.mode !== 'title') teamBonus(); break;
    case 'taskdone': if (S.mode !== 'title') stat('tasks'); break;
    case 'pass': doPass(S.orders.find(o => o.id === m.id), m.f, m.w); break;
    case 'race': askRace(m.k === 'checks' ? 'checks' : 'point'); break;
    case 'rep': repAdd(Math.max(-3, Math.min(3, +m.v || 0))); break;
    // запити гостей до хоста
    case 'invite': {
      const p = peds[m.pid], r = NET.remotes[m.f];
      if (p && p.flagged && (p.state === 'walk' || p.state === 'queue') && r && r.d) { p.state = 'toVan'; p.target = m.f; p.inviteT = 0; netSend({ t: 'inviteOk', to: m.f, name: p.cust.name }); }
      else netSend({ t: 'inviteNo', to: m.f });
      break;
    }
    case 'inviteOk': toast(`${m.name} іде до буса 🚶`); break;
    case 'inviteNo': S.invite = null; van.locked = false; toast('Цього клієнта вже запросив інший гравець 🙂'); break;
    case 'check': { const p = peds[m.pid]; if (p) { p.cust = m.cust; p.i = m.i; p.j = m.j; startCut(null, () => openCheck(p)); } break; }
    case 'result': { const r = NET.remotes[m.f]; applyOutcome(m.o, (r && r.d) || { x: 0, z: 0, h: 0 }, r ? r.name : 'Напарник', m.f); break; }
    case 'refuse': { const p = peds[m.pid]; if (p) { flag(p, false); p.cool = S.time + 30; repAdd(-2); } break; }
    case 'horn': { const n = hornAt(m.x, m.z, m.u); if (n) netSend({ t: 'toast', to: m.f, text: `👀 Зацікавилось людей: ${n}` }); break; }
    case 'spend': S.money -= Math.max(0, Math.min(5000, +m.v || 0)); break;
  }
}
function netQuit() {
  if (ROOM.r) roomLeave();
  const s = WS.s; WS.s = null; if (s) try { s.close(); } catch (e) { }
  NET.role = 'solo'; NET.open = false;
}

// ---------------------------------------------------------------- поза claude.ai: ретранслятор на Cloudflare
// WebSocket на порт 443 працює в будь-якій мережі (пряме WebRTC між телефонами в мобільних мережах часто блокується).
const RELAY = window.__RELAY || 'wss://vyizna-optyka.pages.dev/room/';
const WS = { s: null, retry: 0, timer: 0 };
function wsSend(m) {
  const s = WS.s; if (!s || s.readyState !== 1) return;
  if ((m.t === 'van' || m.t === 'world') && s.bufferedAmount > 65536) return;   // повільна мережа — пропускаємо кадр
  m.f = NET.me;
  try { s.send(JSON.stringify(m)); } catch (e) { }
}
function wsConnect() {
  clearTimeout(WS.timer);
  let s; try { s = new WebSocket(RELAY + NET.code + '?role=' + NET.role + '&id=' + NET.me + (S.mode !== 'title' ? '&mid=1' : '')); } catch (e) { wsDropped(); return; }
  WS.s = s;
  s.onopen = () => {
    WS.retry = 0;
    if (NET.role === 'host') {
      NET.open = true;
      if (S.mode === 'title') startGame();
      if (!WS.shown) { WS.shown = true; toast(`👥 Код гри: ${NET.code} — надішли його друзям`); }
      coopTag();
    }
  };
  s.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (!m || typeof m.t !== 'string') return;
    switch (m.t) {
      case '_join': if (NET.role === 'host' && m.id) hostJoin(m.id); return;
      case '_left':
        if (m.role === 'host') { if (m.id) remoteLeft(m.id); if (NET.role === 'guest' && NET.open) { NET.open = false; NET.wait = true; toast('📡 Хост вийшов — передаємо гру іншому гравцю…', 'neterr', 6); setTimeout(() => { if (NET.wait) hostLost(); }, 60000); } }
        else if (m.id) { if (NET.role === 'host') hostDrop(m.id); else remoteLeft(m.id); }
        return;
      case '_host': if (NET.role === 'guest' && NET.wait) { NET.wait = false; } return;
      case '_promote': becomeHost(Array.isArray(m.ids) ? m.ids : []); return;
      case '_newhost': if (NET.role === 'guest' && m.id && m.id !== NET.me) { NET.host = m.id; NET.wait = false; NET.open = true; const r = NET.remotes[m.id]; toast(`👑 Гру далі веде ${r ? r.name : 'інший гравець'}`, 'neterr', 4); coopTag(); } return;
      case '_asguest': becomeGuest(); return;
      case 'nohost': WS.nohost = true; return;
      case 'full_room': if (S.mode === 'title') { netStatus(`У цій грі вже ${MAX_PLAYERS} гравців`, true); netQuit(); } return;
    }
    netIn(m);
  };
  s.onclose = () => { if (WS.s === s) wsDropped(); };
}
function wsDropped() {
  WS.s = null;
  if (NET.role === 'solo' || NET.lost) return;
  if (S.mode === 'title') {
    netStatus(WS.nohost ? 'Гру з таким кодом не знайдено 🤷 Перевір код — або друг ще не створив гру.' : 'Не вдалося підключитися до сервера. Перевір інтернет і спробуй ще раз.', true);
    NET.role = 'solo'; NET.open = false; WS.nohost = false; return;
  }
  if (WS.nohost) { hostLost(); return; }   // гість: хост закрив гру
  // зв'язок обірвався посеред гри (телефон «заснув», зміна мережі) — перепідключаємось
  if (++WS.retry > 40) { NET.role === 'host' ? partnerLeft() : hostLost(); return; }
  WS.timer = setTimeout(wsConnect, Math.min(5000, 600 * WS.retry));
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && NET.role !== 'solo' && !inClaude() && !WS.s && !NET.lost) { WS.retry = 0; wsConnect(); } });
function hostGame() {
  if (inClaude()) { roomHost(); return; }
  NET.role = 'host'; NET.n = 1; NET.code = newCode(); netStatus('Підключаємось до сервера…');
  wsConnect();
}
function joinGame(code) {
  code = code.trim().toUpperCase(); if (code.length < 4) { netStatus('Введи код, який показав друг', true); return; }
  NET.role = 'guest'; NET.code = code; netStatus('З’єднуємось…');
  if (inClaude()) { roomJoin(); return; }
  wsConnect();
  setTimeout(() => { if (S.mode === 'title' && NET.role === 'guest' && !NET.lost) { netStatus('Хост не відповідає. Спробуй ще раз.', true); netQuit(); } }, 15000);
}

// ---------------------------------------------------------------- на сторінці claude.ai: кімната сторінки («room»)
// WebRTC там заблоковано, тож гравці обмінюються даними через свою «присутність» у кімнаті сторінки:
// кожен публікує останній стан свого буса (хост — ще й світу) та чергу свіжих повідомлень із номерами.
const ROOM = { api: null, r: null, me: '', hostPeer: '', hostSeen: false, q: [], qid: 0, seen: {}, slots: {}, last: 0, offs: [] };
const enc = new TextEncoder();
function roomApi() {
  if (ROOM.api) return Promise.resolve(ROOM.api);
  const use = window.claude && window.claude.use;
  if (!use) return Promise.resolve(null);
  return Promise.race([window.claude.use('room'), new Promise(r => setTimeout(() => r(null), 25000))])
    .then(a => (ROOM.api = a), () => null);
}
const ROOM_HELP = 'Кооператив тут працює, коли друзів запрошено до цієї сторінки (Share → додати людину за e-mail) і всі увійшли в claude.ai.';
function roomSend(m) {
  m.f = NET.me;
  if (m.t === 'van' || m.t === 'world' || m.t === 'state') ROOM.slots[m.t] = m;
  else ROOM.q.push([++ROOM.qid, Date.now(), m]);
}
function roomFlush(force) {
  if (!ROOM.r) return;
  const now = Date.now(); if (!force && now - ROOM.last < 66) return; ROOM.last = now;
  ROOM.q = ROOM.q.filter(e => now - e[1] < 4000).slice(-16);
  const sl = NET.open ? ROOM.slots : {};
  const p = { role: NET.role, code: NET.code, acc: NET.role === 'host' ? Object.keys(NET.nums) : null, v: sl.van || null, w: sl.world || null, s: sl.state || null, q: ROOM.q.map(e => [e[0], e[2]]) };
  const size = () => enc.encode(JSON.stringify(p)).length;
  if (size() > 4000) p.w = null;
  while (size() > 4000 && p.q.length > 1) p.q.shift();
  ROOM.r.presence(p).catch(() => { });
}
function roomQueue(peer, pr) {
  const seen = ROOM.seen[peer.peer] || 0;
  for (const e of pr.q || []) if (Array.isArray(e) && e[0] > (ROOM.seen[peer.peer] || 0)) { ROOM.seen[peer.peer] = e[0]; if (e[1]) netIn(e[1], peer.peer); }
  return seen;
}
function roomRecv(peer) {
  const pr = peer.presence || {};
  if (pr.code !== NET.code) return;
  if (NET.role === 'host') {
    if (pr.role !== 'guest') return;
    hostJoinOnce(peer.peer);
    if (!NET.nums[peer.peer]) return;
    roomQueue(peer, pr);
    if (pr.v && S.mode !== 'title') netIn(pr.v, peer.peer);
    return;
  }
  if (pr.role === 'host') {
    ROOM.hostSeen = true; ROOM.hostPeer = peer.peer;
    roomQueue(peer, pr);                                  // привітання, тости, «повна гра» — адресно
    if (!NET.open || S.mode === 'title') return;
    if (pr.v) netIn(pr.v, peer.peer);
    if (pr.w) netIn(pr.w, peer.peer);
    if (pr.s) netIn(pr.s, peer.peer);
  } else if (pr.role === 'guest' && NET.open && S.mode !== 'title' && pr.v) netIn(pr.v, peer.peer);   // інші гості — лише їхні буси
}
function hostJoinOnce(id) { if (!NET.nums[id] && !ROOM.full[id]) { hostJoin(id); if (!NET.nums[id]) ROOM.full[id] = 1; roomFlush(true); } }
ROOM.full = {};
async function roomEnter() {
  const api = await roomApi();
  if (!api) { netStatus('Кооператив тут недоступний. ' + ROOM_HELP, true); NET.role = 'solo'; return false; }
  let r = api;
  try { r = await api.join('vo-' + NET.code.toLowerCase()); } catch (e) {
    if (e && (e.code === 'not_granted' || e.code === 'revoked')) { netStatus('Кооператив недоступний. ' + ROOM_HELP, true); NET.role = 'solo'; return false; }
    r = api;                                              // без окремих кімнат — спільна кімната сторінки, фільтр за кодом
  }
  ROOM.r = r;
  ROOM.offs.push(r.onPeers(ch => {
    for (const p of ch.peers) if (p.sameTab) NET.me = ROOM.me = p.peer;
    for (const p of ch.joined.concat(ch.updated)) if (!p.sameTab) roomRecv(p);
    for (const p of ch.left) {
      delete ROOM.seen[p.peer];
      if (NET.role === 'host') hostDrop(p.peer);
      else if (p.peer === ROOM.hostPeer) hostLost();
      else remoteLeft(p.peer);
    }
  }, e => { if (NET.role === 'guest' && S.mode !== 'title') hostLost(); else netStatus('Зв’язок перервано (' + e.code + ')', true); }));
  roomFlush(true);
  return true;
}
function roomLeave() { ROOM.offs.forEach(f => f()); ROOM.offs = []; if (ROOM.r && ROOM.r.leave) ROOM.r.leave().catch(() => { }); ROOM.r = null; NET.role = 'solo'; NET.open = false; }
async function roomHost() {
  NET.role = 'host'; NET.n = 1; NET.code = newCode(); netStatus('Відкриваємо кімнату…');
  if (!(await roomEnter())) return;
  NET.open = true;
  if (S.mode === 'title') startGame();
  toast(`👥 Код гри: ${NET.code} — надішли його друзям`); coopTag();
}
async function roomJoin() {
  if (!(await roomEnter())) return;
  netStatus('Шукаємо гру ' + NET.code + '…');
  setTimeout(() => {
    if (S.mode !== 'title' || NET.role !== 'guest') return;
    netStatus(ROOM.hostSeen ? 'Хост не відповідає. Спробуй ще раз.' : 'Гру з таким кодом не знайдено 🤷 Перевір код. ' + ROOM_HELP, true);
    roomLeave();
  }, 15000);
}

function netTick(dt, t) {
  if (NET.role === 'solo') return;
  if (ROOM.r) roomFlush();
  // свій бус — 15 разів на секунду
  if ((NET.tv -= dt) <= 0 && S.mode !== 'title' && NET.open) {
    NET.tv = 1 / 15;
    netSend({ t: 'van', n: NET.n, nm: myName(), c: MYCOL, k: MYSTK, w: WP.me ? [r1(WP.me.x), r1(WP.me.z)] : 0, x: r2(van.pos.x), z: r2(van.pos.z), h: r2(van.h), p: r2(van.pitch + (van.tp || 0)), r: r2(van.roll + (van.tr || 0)), st: r2(van.steer), s: r2(van.speed), d: r2(van.dirt) });
  }
  if (NET.role === 'host' && S.mode !== 'title') updateTeam();
  if (NET.role === 'host' && NET.open && rems().length) {
    if ((NET.tw -= dt) <= 0) {
      NET.tw = 0.1;
      netSend({ t: 'world',
        p: peds.map(p => [r1(p.g.position.x), r1(p.g.position.z), r2(p.g.rotation.y), (p.flagged ? 1 : 0) | (p.state === 'walk' || p.state === 'queue' ? 2 : 0) | (p.g.visible ? 4 : 0), p.flagged && p.cust ? p.cust.name : 0, p.flagged && p.cust ? Math.max(0, CTYPE.indexOf(p.cust.type)) : 0]),
        tr: S.ev && S.ev.k === 'tractor' && EV.g ? [r1(EV.g.position.x), r1(EV.g.position.z), r2(EV.g.rotation.y)] : 0,
        c: traffic.map(c => [r1(c.g.position.x), r1(c.g.position.z), r2(c.g.rotation.y)]) });
    }
    if ((NET.ts -= dt) <= 0) { NET.ts = 0.25; netSend({ t: 'state', st: stateSnap() }); }
  }
  // буси інших гравців — плавна інтерполяція
  const k = 1 - Math.exp(-dt * 12);
  for (const r of rems()) {
    const R = r.d, V = r.V; if (!V) continue;
    if (Math.hypot(R.x - V.grp.position.x, R.z - V.grp.position.z) > 25) V.grp.position.set(R.x, 0, R.z);
    V.grp.position.x += (R.x - V.grp.position.x) * k; V.grp.position.z += (R.z - V.grp.position.z) * k; V.grp.position.y = terrH(V.grp.position.x, V.grp.position.z);
    let dh = R.h - V.grp.rotation.y; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    V.grp.rotation.set(V.grp.rotation.x + (R.p - V.grp.rotation.x) * k, V.grp.rotation.y + dh * k, V.grp.rotation.z + (R.r - V.grp.rotation.z) * k);
    V.wheelA += R.s * dt / 0.4;
    V.wheels.forEach(w => (w.rotation.x = V.wheelA)); V.steerPivots.forEach(w => (w.rotation.y = R.st));
    V.dirtMats.forEach(m => (m.opacity = R.d * 0.95));
  }
  if (NET.role === 'guest') for (const id in NET.markers) { const mk = NET.markers[id]; mk.children[2].position.y = 4 + Math.sin(t * 3) * 0.3; mk.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.08); }
}
// у гостя пішоходи й авто просто повторюють те, що надсилає хост
function guestWorld(dt, t) {
  const k = 1 - Math.exp(-dt * 10);
  if (NET.snapPeds) NET.snapPeds.forEach((d, i) => {
    const p = peds[i]; if (!p) return;
    const ox = p.g.position.x, oz = p.g.position.z;
    const far = Math.hypot(d[0] - ox, d[1] - oz) > 8;
    p.g.position.x = far ? d[0] : ox + (d[0] - ox) * k; p.g.position.z = far ? d[1] : oz + (d[1] - oz) * k;
    let dh = d[2] - p.g.rotation.y; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.g.rotation.y += dh * k;
    const fl = !!(d[3] & 1);
    p.flagged = fl; p.bub.visible = fl; p.state = d[3] & 2 ? 'walk' : 'busy'; p.g.visible = !!(d[3] & 4);
    p.ctype = fl ? CTYPE[d[5] | 0] || 'normal' : 'normal'; pedLook(p, p.ctype);
    if (fl) { if (!p.cust) p.cust = { name: d[4] }; else p.cust.name = d[4]; p.bub.position.y = 2.75 + Math.sin(t * 3 + p.phase) * 0.15; }
    const moving = Math.hypot(p.g.position.x - ox, p.g.position.z - oz) > dt * 0.4;
    const sw = moving ? Math.sin(t * 7 * p.sp + p.phase) * 0.55 : 0;
    p.legs[0].rotation.x = sw * 0.75; p.legs[1].rotation.x = -sw * 0.75; p.arms[0].rotation.x = -sw * 0.65; p.arms[1].rotation.x = sw * 0.65;
  });
  if (NET.snapCars) NET.snapCars.forEach((d, i) => {
    const c = traffic[i]; if (!c) return;
    const ox = c.g.position.x, oz = c.g.position.z;
    const far = Math.hypot(d[0] - ox, d[1] - oz) > 10;
    c.g.position.x = far ? d[0] : ox + (d[0] - ox) * k; c.g.position.z = far ? d[1] : oz + (d[1] - oz) * k; c.g.rotation.y = d[2];
    const v = Math.hypot(c.g.position.x - ox, c.g.position.z - oz) / Math.max(dt, 1e-3);
    for (const w of c.g.userData.wheels) w.rotation.x += v * dt / 0.32;
  });
  const tr = NET.snapTr;
  if (tr && EV.g && S.ev && S.ev.k === 'tractor') {
    const g = EV.g; if (Math.hypot(tr[0] - g.position.x, tr[1] - g.position.z) > 10) g.position.set(tr[0], 0, tr[1]);
    g.position.x += (tr[0] - g.position.x) * k; g.position.z += (tr[1] - g.position.z) * k; g.rotation.y = tr[2];
  }
  // якщо хост не відповів на запрошення — розблокувати
  if (S.invite && S.mode === 'drive' && S.time - (S.inviteT || 0) > 15) { S.invite = null; van.locked = false; }
}
$('btnHost').onclick = () => { if (NET.role === 'solo' && S.mode === 'title') { if (isTouch && canFS) goFullscreen(); hostGame(); } };
$('btnJoin').onclick = () => { if (NET.role === 'solo' && S.mode === 'title') { if (isTouch && canFS) goFullscreen(); joinGame($('joinCode').value); } };
$('joinCode').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('btnJoin').click(); });
{ const m = /join[=-]([A-Za-z0-9]+)/.exec(location.hash); if (m) { $('joinCode').value = m[1].toUpperCase(); $('btnJoin').style.background = '#f5d33a'; $('btnJoin').style.color = '#1f2b36'; netStatus('Тебе запросили в гру — натисни «Приєднатися» 👇'); } }
setTimeout(() => { const n = $('coopNote'); if (n && PUB && !inClaude()) n.textContent = 'Реєстрація не потрібна: створи гру й надішли другу код або посилання. Друг відкриває цю ж сторінку, вводить код і тисне «Приєднатися».'; }, 300);

// ---------------------------------------------------------------- окремий додаток (PWA): без адресного рядка, з іконкою на екрані
// Гра живе на сервері (Cloudflare) — додаток просто відкриває її на весь екран; сервісний воркер дає запуск навіть без мережі.
let installEv = null;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installUI() {
  const b = $('btnInstall'); if (!b) return;
  b.style.display = !inClaude() && !isStandalone() && (installEv || isIOS || isTouch) ? 'block' : 'none';
}
if (!inClaude() && location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; installUI(); });
addEventListener('appinstalled', () => { installEv = null; installUI(); toast('📲 Гру встановлено — шукай іконку «Оптика» на екрані'); });
$('btnInstall').onclick = () => {
  if (installEv) { installEv.prompt(); installEv.userChoice.finally(() => { installEv = null; installUI(); }); return; }
  modal.style.display = 'flex';
  modal.innerHTML = `<div class="card"><div class="body"><div class="big">📲</div><h2 style="text-align:center;margin:0 0 10px">Гра як окремий додаток</h2>
    ${isIOS ? `<p style="font-weight:600;line-height:1.6">На iPhone / iPad:<br>1. Відкрий цю сторінку в <b>Safari</b>.<br>2. Натисни <b>Поділитися</b> <span style="font-size:20px">⬆️</span> внизу екрана.<br>3. Обери <b>«На початковий екран»</b> і натисни <b>«Додати»</b>.<br><br>На екрані з’явиться іконка <b>«Оптика»</b> — гра відкриватиметься на весь екран, без адресного рядка.</p>`
      : `<p style="font-weight:600;line-height:1.6">На Android (Chrome):<br>1. Натисни меню <b>⋮</b> угорі праворуч.<br>2. Обери <b>«Установити додаток»</b> або <b>«Додати на головний екран»</b>.<br><br>На комп’ютері (Chrome / Edge): значок <b>⊕ Установити</b> в адресному рядку.<br><br>Гра відкриватиметься окремим вікном на весь екран.</p>`}
    <p class="muted" style="font-size:12px">Гра працює онлайн на сервері — оновлення приходять самі, нічого перевстановлювати не треба.</p>
    <button class="primary" id="instOk">Зрозуміло</button></div></div>`;
  $('instOk').onclick = () => { modal.style.display = 'none'; };
};
installUI();

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const coopHost = NET.role === 'host' && rems().length > 0;
  if (S.mode === 'drive' || (coopHost && (S.mode === 'modal' || S.mode === 'wash'))) {
    S.time += dt;
    if (S.time >= dayLen(S.day) && NET.role !== 'guest') endDay();
  } else if (NET.role === 'guest' && S.mode !== 'title' && S.mode !== 'summary') S.time += dt;
  if (S.mode === 'wash') {
    S.washT -= dt; van.dirt = Math.max(0, van.dirt - dt * 0.6);
    for (let k = 0; k < 4; k++) spawn(tmp.set(van.pos.x + rand(-1.5, 1.5), 4.6, van.pos.z + rand(-3, 3)), new THREE.Vector3(rand(-1, 1), rand(-6, -3), rand(-1, 1)), pick(['#bfe3ff', '#ffffff', '#8fcaf0']), 0.7, 1);
    if (S.washT <= 0) { S.mode = 'drive'; van.dirt = 0; sfx.good(); toast('✨ Бус сяє! Клієнти довірятимуть більше'); }
  }
  if (S.mode !== 'summary') {
    if (S.mode === 'drive' || S.mode === 'title' || S.mode === 'wash') updateVan(S.mode === 'drive' ? dt : 0);
    if (NET.role === 'guest') { if (S.mode !== 'title') guestWorld(dt, t); }
    else if ((S.mode !== 'modal' && S.mode !== 'menu') || coopHost) { updatePeds(dt, t); updateTraffic(dt); }
    if (NET.role !== 'guest' && (S.mode === 'drive' || coopHost)) { updateOrders(t); updateEvents(dt); updateTasks(); updateRace(); }
    if (S.mode === 'drive') { S.cleanT += dt; if (S.cleanT > S.bestClean) S.bestClean = S.cleanT; }
    if (S.mode === 'drive') near = findNear();
  }
  updateCut(dt); updateDoor(V, dt); updatePuffs(dt); updateFlare(); if ((S.glowT = (S.glowT || 0) - dt) <= 0) { S.glowT = 0.1; updateGlow(); }
  netTick(dt, t); updateOffice(t); pedHits(t);
  updateArrow(t); updateLight(); updateEmotes(dt); updateSmoke(dt, t); updateTLights(S.time + 1000); updateHoliday(dt); updateWaypoints(t);
  if (RACE.g) { RACE.g.children[2].position.y = 6.5 + Math.sin(t * 3) * 0.3; RACE.g.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.05); }
  // підказка
  const pr = $('prompt');
  if (S.mode === 'drive' && near && !S.invite) {
    pr.style.display = 'block';
    pr.textContent = near.type === 'gas' ? `⛽ Заправитись — ${fuelCost()} ₴ ${isTouch ? '(натисни)' : '[E]'}` : near.type === 'wash' ? `🚿 Помити бус — 50 ₴ ${isTouch ? '(натисни)' : '[E]'}` : `📢 Запросити ${near.p.cust.name} на безкоштовну перевірку ${isTouch ? '(натисни)' : '[E]'}`;
  } else pr.style.display = 'none';
  // частинки
  for (const p of parts) if (p.life > 0) {
    p.life -= dt; p.v.y -= p.grav * dt; p.m.position.addScaledVector(p.v, dt);
    if (p.m.position.y < 0.05) { p.m.position.y = 0.05; p.v.set(0, 0, 0); }
    p.m.rotation.x += dt * 5; p.m.material.opacity = Math.min(1, p.life / p.max * 2);
    if (p.life <= 0) p.m.visible = false;
  }
  // сніг
  const sp = snowGeo.attributes.position.array;
  for (let k = 0; k < SNOW_N; k++) {
    sp[k * 3 + 1] -= dt * (1.5 + (k % 5) * 0.3) * ((WX[S.wx] || WX.snow).fall || 1); sp[k * 3] += Math.sin(t + k) * dt * 0.3 + ((WX[S.wx] || WX.snow).wind || 0) * dt;
    if (sp[k * 3 + 1] < 0) sp[k * 3 + 1] += 40;
  }
  snowGeo.attributes.position.needsUpdate = true;
  for (let k = 0; k < SNOW_N; k++) {
    const x = sp[k * 3], z = sp[k * 3 + 2];
    if (x - camera.position.x > 60) sp[k * 3] -= 120; else if (x - camera.position.x < -60) sp[k * 3] += 120;
    if (z - camera.position.z > 60) sp[k * 3 + 2] -= 120; else if (z - camera.position.z < -60) sp[k * 3 + 2] += 120;
  }
  updateCamera(dt, t);
  sun.position.set(van.pos.x + 40, 70 + (van.y || 0), van.pos.z + 25); sun.target.position.copy(van.pos); sun.target.position.y = van.y || 0;
  if ((hudT -= dt) <= 0 && S.mode !== 'title') { hudT = 0.2; updateHUD(); drawMinimap(); }
  if (S.mode !== 'title') $('spd').textContent = Math.round(Math.abs(van.speed) * 3.6);
  renderer.render(scene, camera);
}
loop();

// для автотестів
window.__game = { MUS, CUT, CITY, PLACE, SPAWN, renderer, scene, colliders, traffic, iceZones, S, van, peds, openCheck, flag, camera, NET, ROOM, WS, UP, EV, V, startEvent, endDay, newDay, applyWeather, emote, setColor, buyUp, openMenu, closeMenu, bank: () => BANK, setBank: v => { BANK = v; }, ACHS, ACH, REC, ST, startTask, startRace, askRace, chat, passOrder, setSticker, unlock, buyItem, SHOP, FRAMES, LENSES, OFFICE, newCustomer, updateVan, keys, holOf, repAdd, gas: () => gasZone, refuel, WP, setWP, hotBlocks, toggleBigMap };
}

new GLTFLoader().parse(MODELS_GLB.buffer.slice(MODELS_GLB.byteOffset, MODELS_GLB.byteOffset + MODELS_GLB.byteLength), '', g => {
  MODELS = g.scene; boot();
}, e => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;bottom:0;left:0;color:red">' + e + '</pre>'); });
