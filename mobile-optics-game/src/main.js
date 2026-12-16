import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import MODELS_GLB from './assets/models.glb';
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

const CELL = 50, N = 7, HALF = N * CELL / 2, WALK = 17.3, WORLD = 440;
const DAY_LEN = 480;      // секунд реального часу на робочий день 09:00–18:00
const MAKE_TIME = 25;     // «виготовимо за 1 день» (ігрові секунди)
const DAY_GOAL = 6;
const blockC = i => -HALF + (i + 0.5) * CELL;
const roadC = k => -HALF + k * CELL;
const isDirt = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 128;
const isVillage = (i, j) => i === 0 || j === 0 || i === N - 1 || j === N - 1;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
let seed = 20261216;
const srand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const sr = (a, b) => a + srand() * (b - a);
const FONT = "'Montserrat','Segoe UI',Arial,'DejaVu Sans',sans-serif";
const $ = id => document.getElementById(id);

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
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 700);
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
function sideTex(frontLeft) {
  const W = 1024, H = Math.round(W * SIDE_H / SIDE_W); const [c, g] = cv(W, H);
  const X = f => (frontLeft ? (0.95 - f) : (f + 2.65)) / SIDE_W * W, Y = u => (2.78 - u) / SIDE_H * H, R = m => m / SIDE_W * W;
  const x0 = frontLeft ? 0 : W, sgn = frontLeft ? 1 : -1, L = (a) => frontLeft ? a : W - a;  // L: позиція від передньої кромки
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#eef7fc'; g.fillRect(0, H * 0.68, W, H * 0.32);
  pattern(g, 0, H * 0.68, W, H * 0.32, 110, 46);
  g.fillStyle = '#5cb3e6'; g.fillRect(W * 0.03, H * 0.035, W * 0.94, H * 0.175);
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
  g.strokeStyle = '#5cb3e6'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, H * 0.25); g.lineTo(lx, H * 0.54); g.stroke();
  items.forEach((t, k) => { const y = H * (0.265 + k * 0.062); g.fillStyle = '#5cb3e6'; g.beginPath(); g.arc(lx, y, 9, 0, 7); g.fill(); g.fillStyle = '#4a5560'; g.fillText(t, lx + W * 0.02, y + 1); });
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
  // шви зсувних дверей / задніх дверей
  g.strokeStyle = 'rgba(30,35,40,.45)'; g.lineWidth = 3;
  for (const f of [-0.45, 0.92]) { g.beginPath(); g.moveTo(X(f), 0); g.lineTo(X(f), H); g.stroke(); }
  g.beginPath(); g.moveTo(X(-0.45), Y(2.45)); g.lineTo(X(-2.6), Y(2.45)); g.stroke();
  // виріз під колісну арку
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(X(-1.85), Y(0.42), R(0.52), 0, 7); g.fill();
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}
function rearTex() {
  const W = 700, H = 820; const [c, g] = cv(W, H);
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#5cb3e6'; g.fillRect(0, H * 0.03, W, H * 0.15);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${H * 0.068}px ${FONT}`; g.fillText(B.name, W / 2, H * 0.085);
  g.font = `700 ${H * 0.024}px ${FONT}`; spaced(g, '4px'); g.fillText(B.sub, W / 2, H * 0.155); spaced(g, '0px');
  eyeLetters(g, W * 0.08, H * 0.27, W * 0.84, [70, 62, 54], true);
  glasses(g, W * 0.5, H * 0.33, 260, 0, '#1e1e1e', 26, false);
  g.fillStyle = '#5cb3e6'; g.fillRect(W * 0.52, H * 0.68, W * 0.48, H * 0.3);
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
  decal(sideTex(true), SIDE_W, SIDE_H, 1.034, 1.665, -0.85, Math.PI / 2);
  decal(sideTex(false), SIDE_W, SIDE_H, -1.034, 1.665, -0.85, -Math.PI / 2);
  decal(rearTex(), 1.86, 2.2, 0, 1.65, -2.818, Math.PI);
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
  return { grp, wheels, steerPivots, dirtMats };
}

// ---------------------------------------------------------------- world: ground
const colliders = [];   // {x0,x1,z0,z1}
const puddles = [];     // {x,z,r}
const gpx = x => (x + WORLD / 2) / WORLD * 2048;
const [gC, gG] = cv(2048, 2048);
(function drawGround() {
  const g = gG;
  g.fillStyle = '#d9ded9'; g.fillRect(0, 0, 2048, 2048);
  for (let k = 0; k < 900; k++) { g.fillStyle = srand() < 0.5 ? 'rgba(160,170,140,.35)' : 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(sr(0, 2048), sr(0, 2048), sr(4, 30), sr(3, 14), sr(0, 3), 0, 7); g.fill(); }
  const s = 2048 / WORLD;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const cx = blockC(i), cz = blockC(j);
    if (isVillage(i, j)) {
      g.fillStyle = '#a9b28e'; g.fillRect(gpx(cx - 19), gpx(cz - 19), 38 * s, 38 * s);
      for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(250,250,250,.75)'; g.beginPath(); g.ellipse(gpx(cx + sr(-18, 18)), gpx(cz + sr(-18, 18)), sr(5, 22), sr(3, 10), sr(0, 3), 0, 7); g.fill(); }
    } else {
      g.fillStyle = '#b8bcc0'; g.fillRect(gpx(cx - 19), gpx(cz - 19), 38 * s, 38 * s);
      g.fillStyle = '#a3a8ad'; g.fillRect(gpx(cx - 15.5), gpx(cz - 15.5), 31 * s, 31 * s);
      g.strokeStyle = 'rgba(80,85,90,.18)'; g.lineWidth = 1;
      for (let t = -15; t <= 15; t += 1.5) {
        g.beginPath(); g.moveTo(gpx(cx - 15.5), gpx(cz + t)); g.lineTo(gpx(cx + 15.5), gpx(cz + t)); g.stroke();
      }
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.strokeRect(gpx(cx - 18.8), gpx(cz - 18.8), 37.6 * s, 37.6 * s);
    }
  }
  // дороги сегментами
  const seg = (x0, z0, x1, z1) => {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; const dirt = isDirt(mx, mz);
    g.fillStyle = dirt ? '#7b5d40' : '#4b4f55';
    g.fillRect(gpx(Math.min(x0, x1)), gpx(Math.min(z0, z1)), Math.abs(x1 - x0) * s, Math.abs(z1 - z0) * s);
    if (dirt) {
      for (let k = 0; k < 30; k++) { g.fillStyle = srand() < .5 ? 'rgba(60,42,28,.5)' : 'rgba(150,120,90,.4)'; g.beginPath(); g.ellipse(gpx(sr(Math.min(x0, x1), Math.max(x0, x1))), gpx(sr(Math.min(z0, z1), Math.max(z0, z1))), sr(3, 14), sr(2, 6), sr(0, 3), 0, 7); g.fill(); }
    }
  };
  for (let k = 0; k <= N; k++) {
    const r = roadC(k);
    for (let m = 0; m < N; m++) {
      const a = roadC(m) + 6, b = roadC(m + 1) - 6;
      seg(r - 6, a, r + 6, b); seg(a, r - 6, b, r + 6);
    }
    for (let m = 0; m <= N; m++) seg(r - 6, roadC(m) - 6, r + 6, roadC(m) + 6);
  }
  // розмітка / колії
  for (let k = 0; k <= N; k++) {
    const r = roadC(k);
    for (let m = 0; m < N; m++) {
      const a = roadC(m) + 7, b = roadC(m + 1) - 7;
      for (const [vert] of [[true], [false]]) {
        const mid = (a + b) / 2;
        const dirt = vert ? isDirt(r, mid) : isDirt(mid, r);
        if (dirt) {
          g.strokeStyle = 'rgba(55,38,25,.55)'; g.lineWidth = 7;
          for (const o of [-3.8, -2, 2, 3.8]) {
            g.beginPath();
            if (vert) { g.moveTo(gpx(r + o), gpx(a)); g.lineTo(gpx(r + o + sr(-.5, .5)), gpx(b)); }
            else { g.moveTo(gpx(a), gpx(r + o)); g.lineTo(gpx(b), gpx(r + o + sr(-.5, .5))); }
            g.stroke();
          }
        } else {
          g.strokeStyle = '#e9ecef'; g.lineWidth = 3; g.setLineDash([16, 16]);
          g.beginPath();
          if (vert) { g.moveTo(gpx(r), gpx(a)); g.lineTo(gpx(r), gpx(b)); } else { g.moveTo(gpx(a), gpx(r)); g.lineTo(gpx(b), gpx(r)); }
          g.stroke(); g.setLineDash([]);
          // сніг на узбіччі
          g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 6;
          for (const o of [-5.6, 5.6]) { g.beginPath(); if (vert) { g.moveTo(gpx(r + o), gpx(a)); g.lineTo(gpx(r + o), gpx(b)); } else { g.moveTo(gpx(a), gpx(r + o)); g.lineTo(gpx(b), gpx(r + o)); } g.stroke(); }
        }
      }
    }
  }
})();
const groundTex = tex(gC); groundTex.anisotropy = 16;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const field = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ color: '#d5dad3', roughness: 1 }));
field.rotation.x = -Math.PI / 2; field.position.y = -0.05; scene.add(field);

// калюжі на ґрунтових дорогах
const puddleMat = new THREE.MeshStandardMaterial({ color: '#5d5448', roughness: 0.05, metalness: 0.55 });
for (let k = 0; k < 60; k++) {
  let x, z;
  for (let tries = 0; tries < 50; tries++) {
    const kk = Math.floor(sr(0, N + 1)), along = sr(-HALF, HALF);
    const vert = srand() < .5; x = vert ? roadC(kk) + sr(-4, 4) : along; z = vert ? along : roadC(kk) + sr(-4, 4);
    if (isDirt(x, z)) break;
  }
  if (!isDirt(x, z)) continue;
  const r = sr(1.4, 3.2);
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 20), puddleMat);
  m.rotation.x = -Math.PI / 2; m.scale.set(r * sr(1, 1.6), r, 1); m.rotation.z = sr(0, 3);
  m.position.set(x, 0.03, z); m.receiveShadow = true; scene.add(m);
  puddles.push({ x, z, r: r * 1.1 });
}

// ---------------------------------------------------------------- world: buildings
function windowTex(wall, frame, lit) {
  const [c, g] = cv(128, 128);
  g.fillStyle = wall; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = 14 + i * 64, y = 16 + j * 64;
    g.fillStyle = frame; g.fillRect(x - 3, y - 3, 42, 40);
    g.fillStyle = srand() < lit ? '#f6dc8c' : (srand() < .5 ? '#3f5466' : '#55697a'); g.fillRect(x, y, 36, 34);
    g.fillStyle = frame; g.fillRect(x + 17, y, 2, 34);
  }
  return tex(c, true);
}
const PALETTE = [
  windowTex('#9a4b37', '#e9e2d6', .15), windowTex('#8b9096', '#e6e9ec', .1), windowTex('#3f4449', '#2a2d31', .12),
  windowTex('#c8b89c', '#f0ebe2', .15), windowTex('#6f8a9c', '#e6eef3', .1), windowTex('#b5532f', '#f0e6dc', .12),
];
const roofMat = new THREE.MeshStandardMaterial({ color: '#5a5f66', roughness: 0.9 });
const snowMat = new THREE.MeshStandardMaterial({ color: '#f7fbff', roughness: 0.8 });
function building(x, z, w, d, h, ti) {
  const t = PALETTE[ti].clone(); t.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 6.5)), Math.max(1, Math.round(h / 6.4))); t.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [m, m, roofMat, roofMat, m, m]);
  b.position.set(x, h / 2, z); b.castShadow = b.receiveShadow = true; scene.add(b);
  const s = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.25, d - 0.6), snowMat); s.position.set(x, h + 0.12, z); scene.add(s);
  colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  return b;
}
function sign(text, w, h, bg, fg, sub) {
  const [c, g] = cv(1024, Math.round(1024 * h / w));
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${c.height * (sub ? 0.46 : 0.6)}px ${FONT}`; g.fillText(text, c.width / 2, c.height * (sub ? 0.4 : 0.52));
  if (sub) { g.font = `700 ${c.height * 0.2}px ${FONT}`; g.fillText(sub, c.width / 2, c.height * 0.8); }
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex(c), roughness: .5, emissive: '#ffffff', emissiveIntensity: 0.12, emissiveMap: tex(c) }));
}

// дерева
const barkMat = new THREE.MeshStandardMaterial({ color: '#4a3b30', roughness: 1 });
const firMat = new THREE.MeshStandardMaterial({ color: '#2d5640', roughness: 1 });
function bareTree(x, z, s = 1) {
  const g = new THREE.Group();
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.25 * s, 4.5 * s, 6), barkMat); tr.position.y = 2.25 * s; tr.castShadow = true; g.add(tr);
  for (let k = 0; k < 5; k++) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04 * s, 0.1 * s, 2.6 * s, 5), barkMat);
    const a = k / 5 * Math.PI * 2 + sr(0, 1);
    b.position.set(Math.cos(a) * 0.6 * s, (3 + sr(0, 1.5)) * s, Math.sin(a) * 0.6 * s);
    b.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); b.castShadow = true; g.add(b);
  }
  g.position.set(x, 0, z); scene.add(g);
}
function fir(x, z, s = 1) {
  const g = new THREE.Group();
  const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6), barkMat); tr.position.y = 0.6; g.add(tr);
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.ConeGeometry((2 - k * 0.5) * s, 2.4 * s, 8), firMat); c.position.y = (1.6 + k * 1.3) * s; c.castShadow = true; g.add(c);
    const sn = new THREE.Mesh(new THREE.ConeGeometry((1.2 - k * 0.3) * s, 0.8 * s, 8), snowMat); sn.position.y = (2.4 + k * 1.3) * s; g.add(sn);
  }
  g.position.set(x, 0, z); scene.add(g);
}
function snowPile(x, z, s) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), snowMat); m.scale.set(s * 1.6, s * 0.45, s); m.position.set(x, 0, z); m.receiveShadow = true; scene.add(m); }

// спец. блоки
const HQ = { i: 3, j: 3 }, WASH = { i: 4, j: 3 };
let washZone = null;
const brickMat = new THREE.MeshStandardMaterial({ color: '#a3553d', roughness: 0.9 });
const houseRoof = [new THREE.MeshStandardMaterial({ color: '#4b4f57', roughness: .8 }), new THREE.MeshStandardMaterial({ color: '#7a3b2e', roughness: .8 }), new THREE.MeshStandardMaterial({ color: '#2f5d74', roughness: .8 })];
const housePlaster = [brickMat, new THREE.MeshStandardMaterial({ color: '#e7dfcf', roughness: .9 }), new THREE.MeshStandardMaterial({ color: '#c9d3c4', roughness: .9 })];
const fenceMat = new THREE.MeshStandardMaterial({ color: '#5a4030', roughness: 1 });

for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  const cx = blockC(i), cz = blockC(j);
  if (i === HQ.i && j === HQ.j) {
    // офіс «Мобільна оптика»
    const b = new THREE.Mesh(new THREE.BoxGeometry(26, 7, 12), [new THREE.MeshStandardMaterial({ color: '#59616b' }), new THREE.MeshStandardMaterial({ color: '#59616b' }), roofMat, roofMat, new THREE.MeshStandardMaterial({ color: '#2d3a46', roughness: .1, metalness: .5 }), new THREE.MeshStandardMaterial({ color: '#59616b' })]);
    b.position.set(cx, 3.5, cz - 6); b.castShadow = b.receiveShadow = true; scene.add(b);
    colliders.push({ x0: cx - 13, x1: cx + 13, z0: cz - 12, z1: cz });
    const s = sign(B.name, 18, 2.6, '#5cb3e6', '#ffffff', B.sub); s.position.set(cx, 5.6, cz + 0.06); scene.add(s);
    const [lc, lg] = cv(256, 256); lg.clearRect(0, 0, 256, 256); logo(lg, 128, 128, 120);
    const lm = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ map: tex(lc), transparent: true })); lm.position.set(cx - 11, 5.6, cz + 0.07); scene.add(lm);
    for (let k = -2; k <= 2; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' })); l.rotation.x = -Math.PI / 2; l.position.set(cx + k * 4.5, 0.03, cz + 8); scene.add(l); }
    fir(cx - 16, cz - 16, .8); fir(cx + 16, cz - 16, .8);
    continue;
  }
  if (i === WASH.i && j === WASH.j) {
    // автомийка
    building(cx + 8, cz, 12, 24, 6, 2);
    const s = sign('АВТОМИЙКА', 10, 2, '#1e5a8c', '#ffffff', B.wash); s.position.set(cx + 1.94, 4.6, cz); s.rotation.y = -Math.PI / 2; scene.add(s);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(16, 0.4, 12), new THREE.MeshStandardMaterial({ color: '#e9ecef' }));
    canopy.position.set(cx - 7, 5, cz); canopy.castShadow = true; scene.add(canopy);
    const snc = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.2, 11.4), snowMat); snc.position.set(cx - 7, 5.3, cz); scene.add(snc);
    const red = new THREE.MeshStandardMaterial({ color: '#c23a32' });
    for (const [px, pz] of [[-14.6, -5.6], [-14.6, 5.6], [0.4, -5.6], [0.4, 5.6]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 0.4), red); p.position.set(cx + px, 2.5, cz + pz); p.castShadow = true; scene.add(p); }
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(15, 11), new THREE.MeshStandardMaterial({ color: '#7fa6c4', roughness: .2, metalness: .3 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(cx - 7, 0.03, cz); scene.add(pad);
    washZone = { x0: cx - 15, x1: cx + 1, z0: cz - 5.5, z1: cz + 5.5, cx: cx - 7, cz };
    continue;
  }
  if (isVillage(i, j)) {
    // село: хати з дахами, ялинки, паркани
    for (const [qx, qz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
      if (srand() < 0.15) { fir(cx + qx, cz + qz, sr(.8, 1.2)); continue; }
      const w = sr(7, 9), d = sr(6, 8), h = sr(3.2, 4.2);
      const hm = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pick(housePlaster)); hm.position.set(cx + qx, h / 2, cz + qz); hm.castShadow = hm.receiveShadow = true; scene.add(hm);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.71, 1, 4), houseRoof[Math.floor(srand() * 3)]);
      roof.rotation.y = Math.PI / 4; roof.scale.set(w * 1.15, sr(2.4, 3.4), d * 1.15); roof.position.set(cx + qx, h + roof.scale.y / 2, cz + qz); roof.castShadow = true; scene.add(roof);
      const win = new THREE.MeshStandardMaterial({ color: '#3c5263', roughness: .2 });
      for (const sx of [-1, 1]) { const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), win); wm.position.set(cx + qx + sx * w * 0.25, h * 0.55, cz + qz + d / 2 + 0.02); scene.add(wm); }
      colliders.push({ x0: cx + qx - w / 2, x1: cx + qx + w / 2, z0: cz + qz - d / 2, z1: cz + qz + d / 2 });
    }
    // паркан по периметру ділянки
    for (const s of [-1, 1]) for (const vert of [true, false]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(vert ? 0.12 : 30, 1.3, vert ? 30 : 0.12), fenceMat);
      f.position.set(cx + (vert ? s * 15.5 : 0), 0.65, cz + (vert ? 0 : s * 15.5)); f.castShadow = true; scene.add(f);
    }
    (srand() < .5 ? fir : bareTree)(cx + sr(-1.5, 1.5), cz + sr(-1.5, 1.5), sr(.8, 1.1));
    for (const s of [-1, 1]) if (srand() < .6) (srand() < .5 ? fir : bareTree)(cx + sr(-1, 1), cz + s * 13.5, sr(.7, 1));
    continue;
  }
  // місто
  const layout = srand(), center = 1 - Math.max(Math.abs(i - 3), Math.abs(j - 3)) / 3;
  const H = () => sr(9, 16) + center * sr(4, 16);
  const ti = () => Math.floor(srand() * PALETTE.length);
  if (layout < 0.3) building(cx, cz, sr(24, 28), sr(24, 28), H(), ti());
  else if (layout < 0.65) { building(cx - 7.3, cz, 13, sr(22, 28), H(), ti()); building(cx + 7.3, cz, 13, sr(22, 28), H(), ti()); }
  else for (const [qx, qz] of [[-7.3, -7.3], [7.3, -7.3], [-7.3, 7.3], [7.3, 7.3]]) building(cx + qx, cz + qz, sr(10, 13.5), sr(10, 13.5), H() * 0.8, ti());
  // дерева та сніг на тротуарах
  for (let t = -14; t <= 14; t += 7) {
    if (srand() < 0.45) bareTree(cx + t, cz - 16, sr(.8, 1.1));
    if (srand() < 0.45) bareTree(cx + t, cz + 16, sr(.8, 1.1));
    if (srand() < 0.3) snowPile(cx - 18.3, cz + t, sr(.6, 1));
    if (srand() < 0.3) snowPile(cx + 18.3, cz + t, sr(.6, 1));
  }
}

// трактор у селі (як на фото 🙂)
(function tractor() {
  const g = new THREE.Group();
  const blue = new THREE.MeshStandardMaterial({ color: '#283d8a', roughness: .5 });
  const blk = new THREE.MeshStandardMaterial({ color: '#1b1c1e', roughness: .9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 2.6), blue); body.position.set(0, 1.25, 0.4); g.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.5, 1.4), new THREE.MeshStandardMaterial({ color: '#9fb7c9', transparent: true, opacity: .45 })); cabin.position.set(0, 2.5, -0.6); g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.12, 1.5), blue); roof.position.set(0, 3.3, -0.6); g.add(roof);
  for (const [x, z, r, w] of [[0.95, -0.7, 0.85, 0.45], [-0.95, -0.7, 0.85, 0.45], [0.8, 1.3, 0.45, 0.3], [-0.8, 1.3, 0.45, 0.3]]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), blk); wh.rotation.z = Math.PI / 2; wh.position.set(x, r, z); wh.castShadow = true; g.add(wh);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.position.set(roadC(0) + 3, 0, blockC(2) + 6); g.rotation.y = 0.1; scene.add(g);
  colliders.push({ x0: g.position.x - 1.3, x1: g.position.x + 1.3, z0: g.position.z - 1.7, z1: g.position.z + 1.9 });
})();

// ---------------------------------------------------------------- van
const V = buildVan();
scene.add(V.grp);
const van = { pos: new THREE.Vector3(blockC(3) - 6, 0, roadC(4) + 3), h: Math.PI / 2, speed: 0, vx: 0, vz: 0, yaw: 0, steer: 0, dirt: 0.1, wheelA: 0, locked: true, pitch: 0, pitchV: 0, roll: 0, rollV: 0, ax: 0, slip: 0 };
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
  const p = { g, legs, arms, bub, i, j, cx: blockC(i), cz: blockC(j), s: srand() * 8 * WALK, dir: srand() < .5 ? 1 : -1, sp: sr(1.1, 1.6), state: 'walk', flagged: false, phase: srand() * 6, cust: null, cool: 0, dodge: 0 };
  peds.push(p); placePed(p, 0); return p;
}
function rectPos(p) {
  const L = 2 * WALK, P = 4 * L; let s = ((p.s % P) + P) % P; const side = Math.floor(s / L), u = s % L;
  const W = WALK; let x, z, dx, dz;
  if (side === 0) { x = -W + u; z = -W; dx = 1; dz = 0; } else if (side === 1) { x = W; z = -W + u; dx = 0; dz = 1; }
  else if (side === 2) { x = W - u; z = W; dx = -1; dz = 0; } else { x = -W; z = W - u; dx = 0; dz = -1; }
  return { x: p.cx + x, z: p.cz + z, dx: dx * p.dir, dz: dz * p.dir };
}
function placePed(p) { const r = rectPos(p); p.g.position.set(r.x, 0, r.z); p.g.rotation.y = Math.atan2(r.dx, r.dz); }
for (let k = 0; k < 64; k++) {
  let i, j; do { i = Math.floor(srand() * N); j = Math.floor(srand() * N); } while (isVillage(i, j) && srand() < .5);
  makePed(i, j);
}
function newCustomer() {
  const d = Math.random() < 0.13 ? 0 : (Math.random() < 0.65 ? -pick([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]) : pick([0.5, 1, 1.5, 2, 2.5, 3]));
  const pref = pick(['classic', 'bright', 'premium']);
  const complaint = d === 0 ? pick(['Та я просто хочу перевірити зір, раз безкоштовно!', 'Давно не перевірялась, цікаво ж']) :
    d < 0 ? pick(['Не бачу номер маршрутки, поки вона не під’їде', 'Дорожні знаки розмиваються вдалині', 'Онуків у дворі не впізнаю здалеку', 'Телевізор дивлюсь — все пливе']) :
      pick(['Не можу прочитати дрібний шрифт на ліках', 'Телефон тримаю на витягнутій руці', 'Газету читати важко — букви стрибають', 'Нитку в голку не вставлю']);
  return { name: pick(NAMES), age: d > 0 ? Math.floor(rand(45, 82)) : Math.floor(rand(16, 70)), d, pref, complaint };
}
function flag(p, on) { p.flagged = on; p.bub.visible = on; if (on && !p.cust) p.cust = newCustomer(); if (!on) p.cust = null; }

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
for (let k = 0; k < 12; k++) {
  const vert = k % 2 === 0, road = roadC(1 + (k % 6)), dir = Math.random() < .5 ? 1 : -1;
  traffic.push({ g: carModel(CARCOL[k % CARCOL.length], k % 3 ? 'Sedan' : 'Hatch'), vert, road, dir, t: rand(-120, 120), sp: rand(7, 11), cur: 0 });
}
function carPose(c) {
  // правосторонній рух: смуга праворуч від напрямку руху
  const lane = 3;
  if (c.vert) return { x: c.road - c.dir * lane, z: c.t, h: c.dir > 0 ? 0 : Math.PI };
  return { x: c.t, z: c.road + c.dir * lane, h: c.dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
}

// ---------------------------------------------------------------- particles & snow
const partGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const parts = [];
for (let k = 0; k < 260; k++) { const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true })); m.visible = false; scene.add(m); parts.push({ m, v: new THREE.Vector3(), life: 0, max: 1, grav: 9 }); }
let partI = 0;
function spawn(pos, vel, color, life = 1, size = 1, grav = 9) {
  const p = parts[partI = (partI + 1) % parts.length];
  p.m.position.copy(pos); p.v.copy(vel); p.m.material.color.set(color); p.life = p.max = life; p.grav = grav; p.m.scale.setScalar(size); p.m.visible = true;
}
function burst(pos, colors, n, spd, up, grav = 9, size = 1, life = 1.2) {
  for (let k = 0; k < n; k++) spawn(pos, new THREE.Vector3(rand(-spd, spd), rand(up * .5, up), rand(-spd, spd)), pick(colors), rand(life * .6, life), size * rand(.7, 1.4), grav);
}
const SNOW_N = 1800, snowGeo = new THREE.BufferGeometry(), snowPos = new Float32Array(SNOW_N * 3);
for (let k = 0; k < SNOW_N; k++) { snowPos[k * 3] = rand(-60, 60); snowPos[k * 3 + 1] = rand(0, 40); snowPos[k * 3 + 2] = rand(-60, 60); }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.22, transparent: true, opacity: .85, depthWrite: false }));
snow.frustumCulled = false; scene.add(snow);

// стрілка-навігатор та маркери доставки
const arrowGeo = new THREE.ConeGeometry(0.45, 1.3, 4); arrowGeo.rotateX(Math.PI / 2);
const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshStandardMaterial({ color: '#f5d33a', emissive: '#7a6200', emissiveIntensity: .5 }));
scene.add(arrow);
const boxBubble = new THREE.SpriteMaterial({ map: bubbleTex('📦', '#f0b400'), depthTest: false });
function deliveryMarker(x, z) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 40, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, opacity: .22, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 20; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.8, 32), new THREE.MeshBasicMaterial({ color: '#ffd23a', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; g.add(ring);
  const sp = new THREE.Sprite(boxBubble); sp.scale.set(2.2, 2.2, 1); sp.position.y = 4; g.add(sp);
  g.position.set(x, 0, z); scene.add(g); return g;
}

// ---------------------------------------------------------------- audio
let AC = null, eng = null, muted = false;
function initAudio() {
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), gn = AC.createGain();
    o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 380; gn.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(gn).connect(AC.destination); o.start(); o2.start();
    eng = { o, o2, f, gn };
  } catch (e) { AC = null; }
}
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

// ---------------------------------------------------------------- state & UI
const S = { mode: 'title', time: 0, money: 0, checks: 0, sold: 0, delivered: 0, reviews: [], orders: [], orderId: 100, hornCool: 0, msgCool: {}, invite: null, camMode: 0, flagTimer: 0 };
const rating = () => S.reviews.length ? (S.reviews.reduce((a, b) => a + b, 0) / S.reviews.length) : 0;
function toast(t, key, cool = 3) {
  if (key) { if ((S.msgCool[key] || 0) > S.time) return; S.msgCool[key] = S.time + cool; }
  const d = document.createElement('div'); d.textContent = t; $('toast').appendChild(d);
  setTimeout(() => d.remove(), 2800);
  while ($('toast').children.length > 3) $('toast').firstChild.remove();
}
let hudT = 0;
function updateHUD() {
  $('sMoney').textContent = S.money.toLocaleString('uk-UA');
  const m = 9 * 60 + Math.floor(S.time / DAY_LEN * 9 * 60);
  $('cTime').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('cGoal').textContent = `${S.delivered}/${DAY_GOAL}`;
  $('cBar').style.width = Math.min(100, S.delivered / DAY_GOAL * 100) + '%';
  // підказки з'являються лише тоді, коли потрібні
  const dirty = van.dirt >= 0.35;
  $('dirt').style.display = dirty ? 'block' : 'none';
  if (dirty) $('dPct').textContent = Math.round(van.dirt * 100) + '%';
  const act = S.orders.filter(o => o.state !== 'done');
  $('orders').style.display = act.length ? 'block' : 'none';
  $('orders').innerHTML = act.slice(0, 4).map(o => o.state === 'making'
    ? `<div class="o"><span>🛠 ${esc(o.name)}</span><span>${Math.max(0, Math.ceil(o.readyAt - S.time))}с</span></div>`
    : `<div class="o ready"><span>📦 ${esc(o.name)}</span><span>везти!</span></div>`).join('');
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
  const sig = JSON.stringify([S.money, S.checks, S.sold, S.delivered, S.reviews.length, act.map(o => o.state + Math.ceil(o.readyAt - S.time)), players, NET.role, NET.open, muted, S.camMode, menuConfirm]);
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
    <div class="sec"><h3>Сьогодні</h3><div class="mgrid">
      <div><b>${S.reviews.length ? rating().toFixed(1) : '—'}</b>⭐ рейтинг</div><div><b>${S.checks}</b>👁 перевірок</div>
      <div><b>${S.sold}</b>👓 продано</div><div><b>${S.delivered}/${DAY_GOAL}</b>📦 доставок</div></div></div>
    <div class="sec"><h3>Замовлення</h3><div class="list">${act.length ? act.map(o => o.state === 'making'
      ? `<div>🛠 ${esc(o.name)}<span class="r">готово через ${Math.max(0, Math.ceil(o.readyAt - S.time))} с</span></div>`
      : `<div>📦 ${esc(o.name)}<span class="r">готове — везти!</span></div>`).join('') : '<div style="color:#8a98a3">поки немає</div>'}</div></div>
    <div class="sec"><h3>Кооператив</h3>${coop}</div>
    <div class="sec"><h3>Твоє ім’я</h3><div class="namerow" style="margin-top:0"><input id="mName" maxlength="14" placeholder="Напр. Оля" value="${esc(cleanName($('pName').value))}" autocomplete="nickname" enterkeyhint="done"></div></div>
    <div class="sec"><h3>Налаштування</h3><div class="opts">
      <button id="mSound">${muted ? '🔇 Звук вимкнено' : '🔊 Звук увімкнено'}</button>
      <button id="mCam">🎥 Камера: ${CAMS[S.camMode]}</button></div></div>
    <div class="sec"><details><summary>❓ Як грати</summary>
      Шукай людей з бульбашкою <b>?</b> — під’їдь і запроси на безкоштовну перевірку зору. Підбери лінзи, щоб людина прочитала таблицю, і запропонуй оправу.
      Готові окуляри (📦 на карті) довези в руки. Брудному бусу довіряють менше — заїжджай на автомийку 🚿.<br><br>
      <b>Клавіатура:</b> W A S D / стрілки — їхати, Пробіл — ручник, E — запросити / помити, H — гучномовець, C — камера, M — звук, Esc — меню.<br>
      <b>Телефон:</b> кнопки на екрані; 📢 — гучномовець, РУЧ — ручник.</details></div>
    <div class="sec">${menuConfirm
      ? `<div class="muted" style="margin:0 0 8px;font-weight:700;color:#b03a2e">Вийти в головне меню? ${NET.role === 'host' ? 'Гра закінчиться для всіх гравців.' : 'Прогрес дня не збережеться.'}</div><div class="opts"><button id="mNo">Залишитись</button><button id="mYes" class="danger">Так, вийти</button></div>`
      : '<div class="opts"><button id="mExit" class="danger" style="grid-column:1/-1">🏠 Головне меню</button></div>'}</div>`;
  const on = (id, f) => { const el = $(id); if (el) el.onclick = e => { e.stopPropagation(); f(); }; };
  on('mResume', closeMenu);
  on('mHost', () => { closeMenu(); hostGame(); });
  on('mInvite', copyInvite);
  on('mSound', () => { muted = !muted; renderMenu(); });
  on('mCam', () => { S.camMode = (S.camMode + 1) % 3; renderMenu(); });
  on('mExit', () => { menuConfirm = true; renderMenu(); });
  on('mNo', () => { menuConfirm = false; renderMenu(); });
  on('mYes', () => { netQuit(); location.hash = ''; location.reload(); });
  const ni = $('mName');
  ni.addEventListener('input', () => { $('pName').value = cleanName(ni.value); try { localStorage.setItem('vo-name', cleanName(ni.value)); } catch (e) { } });
  ni.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') ni.blur(); });
}
$('menuBtn').addEventListener('click', e => { e.stopPropagation(); openMenu(); });
$('menuX').addEventListener('click', e => { e.stopPropagation(); closeMenu(); });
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
  if (e.code === 'KeyM') { muted = !muted; toast(muted ? '🔇 Звук вимкнено' : '🔊 Звук увімкнено'); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
document.querySelectorAll('#touch button').forEach(b => {
  const k = b.dataset.key;
  const on = e => { e.preventDefault(); if (k) keys['T' + k] = true; else horn(); b.classList.add('on'); };
  const off = e => { e.preventDefault(); if (k) keys['T' + k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
});
$('prompt').addEventListener('pointerdown', e => { e.preventDefault(); action(); });
const inp = () => ({
  up: keys.KeyW || keys.ArrowUp || keys.TArrowUp, down: keys.KeyS || keys.ArrowDown || keys.TArrowDown,
  left: keys.KeyA || keys.ArrowLeft || keys.TArrowLeft, right: keys.KeyD || keys.ArrowRight || keys.TArrowRight, brake: keys.Space || keys.TSpace,
});

function horn() {
  if (S.mode !== 'drive' || S.hornCool > S.time) return;
  S.hornCool = S.time + 4; sfx.horn();
  toast('📢 «Безкоштовна перевірка зору! Підходьте до буса!»');
  let n = 0;
  if (NET.role === 'guest') { netSend({ t: 'horn', x: van.pos.x, z: van.pos.z }); return; }
  n = hornAt(van.pos.x, van.pos.z);
  if (n) setTimeout(() => toast(`👀 Зацікавилось людей: ${n}`), 500);
}
function hornAt(x, z) {
  let n = 0;
  for (const p of peds) if (p.state === 'walk' && !p.flagged && p.cool < S.time && Math.hypot(p.g.position.x - x, p.g.position.z - z) < 22 && Math.random() < 0.5) { flag(p, true); n++; }
  return n;
}

// ---------------------------------------------------------------- interactions
let near = null;   // {type:'ped', p} | {type:'wash'}
function inWash() { const z = washZone; return z && van.pos.x > z.x0 && van.pos.x < z.x1 && van.pos.z > z.z0 && van.pos.z < z.z1; }
function findNear() {
  if (Math.abs(van.speed) > 2.5) return null;
  if (inWash()) return { type: 'wash' };
  let best = null, bd = 9;
  for (const p of peds) if (p.flagged && p.state === 'walk') { const d = p.g.position.distanceTo(van.pos); if (d < bd) { bd = d; best = p; } }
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
  const p = near.p, pid = peds.indexOf(p);
  if (van.dirt > 0.6 && Math.random() < 0.65) {
    sfx.bad(); toast(`${p.cust.name}: «Фу, який брудний бус... Може іншим разом»`);
    if (NET.role === 'guest') netSend({ t: 'refuse', pid }); else { flag(p, false); p.cool = S.time + 30; }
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
  { id: 'classic', name: 'Класика', price: 850, s: 'чорна прямокутна' },
  { id: 'bright', name: 'Яскрава', price: 1250, s: 'кругла кольорова' },
  { id: 'premium', name: 'Преміум', price: 2300, s: 'титан, золото' },
];
const PREF = { classic: 'Хочу щось класичне, без вибриків', bright: 'Хочу яскраві, щоб онуки сказали «вау»!', premium: 'Хочу найкращі, на якості не економлю' };
function frameSVG(id) {
  if (id === 'classic') return `<svg viewBox="0 0 120 50"><g fill="none" stroke="#1d1d1d" stroke-width="5"><rect x="8" y="10" width="44" height="30" rx="6"/><rect x="68" y="10" width="44" height="30" rx="6"/><path d="M52 20q8-6 16 0"/></g></svg>`;
  if (id === 'bright') return `<svg viewBox="0 0 120 50"><g fill="none" stroke-width="5"><circle cx="32" cy="26" r="19" stroke="#e0453a"/><circle cx="88" cy="26" r="19" stroke="#2f8fcf"/><path d="M51 22q9-7 18 0" stroke="#f5b400"/></g></svg>`;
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
function openCheck(p) {
  S.mode = 'modal'; const c = p.cust; let lens = 0, lastErr = Math.abs(c.d);
  const out = { pid: peds.indexOf(p), reviews: [], sale: null, referral: false };
  modal.style.display = 'flex';
  modal.innerHTML = `<div class="card">
    <div class="van-in"><span class="tag">Крок 1 · Перевіримо зір — безкоштовно</span><h2>${c.name}, ${c.age} р.</h2><p class="quote">«${c.complaint}»</p></div>
    <div class="check"><canvas id="chart" width="440" height="560"></canvas>
      <div class="lens"><div class="lbl">Пробна лінза</div>
        <div class="lensrow"><button id="lm">−</button><div id="lv">0.00</div><button id="lp">+</button></div>
        <div class="react" id="react">«Подивлюсь на таблицю...»</div>
        <div class="rows" id="rows"></div>
        <div class="hint">Підказка: «мінус» — для тих, хто погано бачить вдалину, «плюс» — для тих, хто погано бачить зблизька. Підбирай, доки клієнт не прочитає всі 7 рядків.</div>
        <button class="primary" id="ok">Зір підібрано ✔</button>
      </div></div></div>`;
  const chart = $('chart'); drawChart(chart);
  const upd = (changed) => {
    const err = Math.abs(c.d - lens);
    chart.style.filter = `blur(${(err * 2.2).toFixed(1)}px)`;
    $('lv').textContent = (lens > 0 ? '+' : lens < 0 ? '−' : '') + Math.abs(lens).toFixed(2) + ' D';
    const rows = Math.max(1, Math.min(7, 7 - Math.round(err * 2)));
    $('rows').innerHTML = 'Читає рядків: ' + Array.from({ length: 7 }, (_, k) => `<i class="${k < rows ? 'on' : ''}"></i>`).join('') + ` ${rows}/7`;
    let r;
    if (!changed) r = err === 0 ? '«Та я все бачу чудово!»' : err >= 2 ? '«Ой, бачу лише верхню букву...»' : '«Щось розмито, особливо внизу»';
    else if (err === 0) { r = '«Ого! Бачу навіть найменші букви! Ідеально!» 🤩'; sfx.good(); }
    else if (err < lastErr) { r = pick(['«Краще! Ще трошки...» 👍', '«О, вже чіткіше!»', '«Так-так, краще!»']); sfx.click(); }
    else { r = pick(['«Ой, гірше стало...» 😵', '«Ні-ні, все попливло»', '«Гірше!»']); sfx.click(); }
    $('react').textContent = r; lastErr = err;
  };
  $('lm').onclick = () => { if (lens > -6) { lens -= 0.5; upd(true); } };
  $('lp').onclick = () => { if (lens < 6) { lens += 0.5; upd(true); } };
  $('ok').onclick = () => {
    const err = Math.abs(c.d - lens);
    if (c.d === 0 && err === 0) {
      out.reviews.push(5); out.referral = true; sfx.good();
      return finishCard(out, '👁️ 100%', `Зір у ${c.name} — відмінний! Окуляри не потрібні.`, '«Дякую! Розкажу сусідам про вас!» — кілька людей поруч теж захотіли перевіритись.');
    }
    if (err >= 1.5) {
      out.reviews.push(2); sfx.bad();
      return finishCard(out, '😕', 'Лінзу підібрано неточно.', `«Я все ще погано бачу... Мабуть, не буду замовляти.» — ${c.name} пішла без окулярів. Наступного разу підбирай уважніше: стеж за кількістю прочитаних рядків.`);
    }
    openFrames(p, lens, err, out);
  };
  upd(false);
}
function openFrames(p, lens, err, out) {
  const c = p.cust;
  const lensPrice = 350 + Math.round(Math.abs(lens) * 100);
  const prices = FRAMES.map(f => Math.round(f.price * rand(.9, 1.15) / 10) * 10);
  const prefIdx = FRAMES.findIndex(f => f.id === c.pref);
  const tight = Math.random() < 0.22 && prefIdx > 0;
  const budget = tight ? prices[prefIdx] + lensPrice - 150 : prices[prefIdx] + lensPrice + Math.round(rand(100, 700) / 10) * 10;
  modal.innerHTML = `<div class="card">
    <div class="van-in"><span class="tag">Крок 2 · Підберемо окуляри</span><h2>Лінзи ${lens > 0 ? '+' : lens < 0 ? '−' : ''}${Math.abs(lens).toFixed(2)} D · ${lensPrice} ₴</h2><p class="quote">«${PREF[c.pref]}»</p></div>
    <div class="frames">${FRAMES.map((f, k) => `<div class="frame" data-k="${k}">${frameSVG(f.id)}<div class="n">${f.name}</div><div class="s">${f.s}</div><div class="p">${prices[k] + lensPrice} ₴</div></div>`).join('')}</div>
    <div class="say" id="say">Ціна вказана разом з лінзами. Оберіть оправу для клієнта.</div>
    <div style="padding:0 20px 18px"><button class="ghost" id="no">Клієнт іде без покупки</button></div></div>`;
  modal.querySelectorAll('.frame').forEach(el => el.onclick = () => {
    const k = +el.dataset.k, total = prices[k] + lensPrice;
    if (total > budget) {
      sfx.bad(); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      $('say').textContent = `«Ой, ${total} ₴ — задорого для мене... Є щось дешевше?»`; return;
    }
    const match = k === prefIdx;
    const tip = match ? 150 : 0;
    let score = err === 0 ? 5 : 4; if (!match) score -= 1;
    out.reviews.push(Math.max(1, score));
    out.sale = { name: c.name, total: total + tip, i: p.i, j: p.j }; sfx.coin();
    finishCard(out, '👓', `Замовлення для ${c.name} оформлено!`,
      `${match ? '«Саме те, що я хотіла! Ось вам ще 150 ₴ на каву» ☕' : '«Ну... хай буде ця.»'}<br><br><span class="yel">Виготовимо за 1 день</span> — коли окуляри будуть готові, на мапі з’явиться 📦. <b>Доставимо в руки</b> — оплата ${total + tip} ₴ при отриманні.`);
  });
  $('no').onclick = () => { out.reviews.push(3); finishCard(out, '🙂', 'Перевірку зроблено', '«Дякую за безкоштовну перевірку, подумаю над окулярами.»'); };
}
function finishCard(out, icon, title, text) {
  modal.innerHTML = `<div class="card"><div class="body"><div class="big">${icon}</div><h2 style="text-align:center;margin:0 0 8px">${title}</h2><p style="font-weight:600;line-height:1.5">${text}</p><button class="primary" id="fin">Далі в дорогу 🚐</button></div></div>`;
  $('fin').onclick = () => {
    modal.style.display = 'none'; if (S.mode === 'modal') S.mode = 'drive';
    van.locked = false; S.invite = null;
    if (NET.role === 'guest') netSend({ t: 'result', o: out }); else applyOutcome(out, { x: van.pos.x, z: van.pos.z, h: van.h }, false);
    updateHUD();
  };
}
// результат перевірки застосовує хост (або гра в соло)
function applyOutcome(o, vs, remote) {
  const p = peds[o.pid]; if (!p) return;
  S.checks++; o.reviews.forEach(r => S.reviews.push(r));
  if (o.sale) {
    S.sold++;
    S.orders.push({ id: ++S.orderId, ...o.sale, readyAt: S.time + MAKE_TIME, state: 'making', marker: null });
    if (remote) toast(`👓 ${remote}: продано окуляри — ${o.sale.name}`);
  } else if (remote) toast(`👁 ${remote}: перевірено зір — ${p.cust ? p.cust.name : 'клієнт'}`);
  flag(p, false); p.cool = S.time + 40; p.state = 'leave'; p.inviteT = 0; p.g.visible = true;
  const h = vs.h || 0;
  p.g.position.set(vs.x - Math.cos(h) * 2 + Math.sin(h) * 0.3, 0, vs.z + Math.sin(h) * 2 + Math.cos(h) * 0.3);
  if (o.referral) { let n = 0; for (const q of peds) if (n < 2 && q.state === 'walk' && !q.flagged && Math.hypot(q.g.position.x - vs.x, q.g.position.z - vs.z) < 45) { flag(q, true); n++; } }
}

// ---------------------------------------------------------------- summary / start
function endDay() {
  if (S.mode === 'summary') return;
  if (NET.role === 'host') netSend({ t: 'end', st: stateSnap() });
  S.mode = 'summary'; modal.style.display = 'none'; van.locked = false; S.invite = null;
  const st = rating();
  const done = S.delivered >= DAY_GOAL;
  $('summary').style.display = 'flex';
  $('summary').innerHTML = `<div class="card"><div class="top"><h1>18:00 — день завершено</h1><div class="sub">${B.name} · ЗВІТ</div></div><div class="body">
   <div class="big">${done ? '🏆' : '🌙'}</div>
   <p style="text-align:center;font-weight:700;margin:0">${done ? 'План виконано! Люди по всьому району тепер бачать чіткіше.' : `До плану не вистачило ${DAY_GOAL - S.delivered} доставок. Завтра вийде!`}</p>
   <div class="sumgrid"><div><b>${S.money.toLocaleString('uk-UA')} ₴</b>заробіток</div><div><b class="stars">${S.reviews.length ? '★'.repeat(Math.round(st)) + '☆'.repeat(5 - Math.round(st)) : '—'}</b>рейтинг ${S.reviews.length ? st.toFixed(1) : ''}</div>
   <div><b>${S.checks}</b>перевірок зору</div><div><b>${S.sold} / ${S.delivered}</b>продано / доставлено</div></div>
   ${NET.role === 'guest' ? '<p style="text-align:center;font-weight:700;color:#5b6b78">Чекаємо, поки напарник почне новий день…</p>' : '<button class="primary" id="again">Новий робочий день ☀️</button>'}</div></div>`;
  if ($('again')) $('again').onclick = () => { newDay(); netSend({ t: 'newday' }); };
}
function newDay() {
  for (const o of S.orders) if (o.marker) scene.remove(o.marker);
  for (const m of Object.values(NET.markers)) scene.remove(m);
  NET.markers = {};
  Object.assign(S, { time: 0, money: 0, checks: 0, sold: 0, delivered: 0, reviews: [], orders: [], mode: 'drive', invite: null });
  $('summary').style.display = 'none'; van.locked = false;
  if (NET.role !== 'guest') { for (const p of peds) { if (p.state !== 'walk') { p.state = 'leave'; p.g.visible = true; } flag(p, false); } seedCustomers(); }
  modal.style.display = 'none';
  toast('☀️ Новий робочий день! 09:00'); updateHUD();
}
function seedCustomers() {
  let n = 0; for (const p of peds) if (n < 6 && !isVillage(p.i, p.j) && p.g.position.distanceTo(van.pos) > 20) { flag(p, true); n++; }
  for (const p of peds) if (n < 9 && isVillage(p.i, p.j)) { flag(p, true); n++; }
}
function startGame() {
  initAudio(); $('start').style.display = 'none'; $('hud').style.display = 'block';
  if (isTouch) $('touch').style.display = 'block';
  S.mode = 'drive'; van.locked = false;
  if (NET.role === 'guest') { van.pos.x -= 8 * Math.max(1, NET.n - 1); camPos.set(van.pos.x - 12, 6, van.pos.z); }
  else seedCustomers();
  toast('Доброго ранку! Знайдіть людей з бульбашкою 👓? і запросіть на перевірку'); updateHUD(); coopTag();
}
$('btnStart').onclick = () => { if (S.mode === 'title') startGame(); };

// ---------------------------------------------------------------- minimap
const mm = $('minimap'), mg = mm.getContext('2d');
const [mbC, mbG] = cv(300, 300); mbG.drawImage(gC, 0, 0, 2048, 2048, 0, 0, 300, 300);
mbG.fillStyle = 'rgba(60,66,74,.75)';
for (const c of colliders) mbG.fillRect((c.x0 + 220) / 440 * 300, (c.z0 + 220) / 440 * 300, (c.x1 - c.x0) / 440 * 300, (c.z1 - c.z0) / 440 * 300);
const mp = v => (v + 220) / 440 * 300;
function drawMinimap() {
  mg.drawImage(mbC, 0, 0);
  if (washZone) { mg.fillStyle = '#1e5a8c'; mg.font = 'bold 18px sans-serif'; mg.textAlign = 'center'; mg.fillText('🚿', mp(washZone.cx), mp(washZone.cz) + 6); }
  mg.fillStyle = '#5cb3e6'; mg.beginPath(); mg.arc(mp(blockC(3)), mp(blockC(3) - 6), 7, 0, 7); mg.fill();
  for (const p of peds) if (p.flagged) { mg.fillStyle = '#2f8fcf'; mg.strokeStyle = '#fff'; mg.lineWidth = 2; mg.beginPath(); mg.arc(mp(p.g.position.x), mp(p.g.position.z), 5, 0, 7); mg.fill(); mg.stroke(); }
  for (const o of S.orders) if (o.state === 'ready') { mg.fillStyle = '#f0b400'; mg.strokeStyle = '#000'; mg.lineWidth = 2; mg.fillRect(mp(o.x) - 6, mp(o.z) - 6, 12, 12); mg.strokeRect(mp(o.x) - 6, mp(o.z) - 6, 12, 12); }
  for (const r of remVis()) {
    const g = r.V.grp;
    mg.save(); mg.translate(mp(g.position.x), mp(g.position.z)); mg.rotate(-g.rotation.y + Math.PI);
    mg.fillStyle = r.col; mg.strokeStyle = '#1f2b36'; mg.lineWidth = 2;
    mg.beginPath(); mg.moveTo(0, -10); mg.lineTo(7, 8); mg.lineTo(-7, 8); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
  }
  mg.save(); mg.translate(mp(van.pos.x), mp(van.pos.z)); mg.rotate(-van.h + Math.PI);
  mg.fillStyle = '#e0453a'; mg.strokeStyle = '#fff'; mg.lineWidth = 2;
  mg.beginPath(); mg.moveTo(0, -10); mg.lineTo(7, 8); mg.lineTo(-7, 8); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}

// ---------------------------------------------------------------- update loops
const tmp = new THREE.Vector3();
let lastPuddle = -1;
// Фізика: «велосипедна» модель з обмеженим зчепленням, ковзанням, кермом,
// що повертається в центр, кривою двигуна з передачами та підвіскою (крен/тангаж).
const PH = { L: 3.8, steerMax: 0.6, engine: 4.6, vmax: 25, vmaxDirt: 14, brake: 9.5, rev: 3.5, vrev: 6 };
const GEARS = [0, 6, 11.5, 17, 22, 40];
function updateVan(dt) {
  if (dt <= 0.0002) { placeVan(0); return; }
  const I = van.locked ? {} : inp();
  const dirt = isDirt(van.pos.x, van.pos.z);
  let inP = -1;
  puddles.forEach((p, k) => { if (Math.hypot(van.pos.x - p.x, van.pos.z - p.z) < p.r + 0.8) inP = k; });
  let grip = inP >= 0 ? 0.42 : dirt ? 0.62 : 0.88;
  if (I.brake) grip *= 0.55;   // ручник — задня вісь ковзає
  let f = fwd(), r = rightV();
  let vf = van.vx * f.x + van.vz * f.z, vl = van.vx * r.x + van.vz * r.z;
  // кермо: чим більша швидкість, тим менший кут; плавно повертається в центр
  const steerIn = (I.left ? 1 : 0) - (I.right ? 1 : 0);
  const maxS = PH.steerMax / (1 + Math.abs(vf) / 8);
  const target = steerIn * maxS, rate = steerIn ? 1.5 : 3.2;
  van.steer += Math.max(-rate * dt, Math.min(rate * dt, target - van.steer));
  // поздовжня динаміка
  const vmax = dirt ? PH.vmaxDirt : PH.vmax;
  let ax = 0;
  if (I.up) ax = vf < -0.3 ? PH.brake * grip : PH.engine * Math.max(0, 1 - Math.pow(Math.max(0, vf) / vmax, 2)) * (0.7 + 0.3 * grip);
  else if (I.down) ax = vf > 0.3 ? -PH.brake * grip : -PH.rev * Math.max(0, 1 + vf / PH.vrev);
  else ax = -Math.sign(vf) * Math.min(Math.abs(vf) / dt, 0.9 + Math.abs(vf) * 0.04);   // гальмування двигуном
  if (I.brake) ax -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 6.5 * grip);
  if (van.locked) ax = -Math.sign(vf) * Math.min(Math.abs(vf) / dt, 8);
  ax -= 0.0022 * vf * Math.abs(vf);
  if (inP >= 0) ax -= vf * 1.4;
  if (vf > vmax) ax -= (vf - vmax) * 1.5;
  vf += ax * dt;
  if (!I.up && !I.down && Math.abs(vf) < 0.08) vf = 0;
  // бічне ковзання гаситься зчепленням
  vl *= Math.exp(-dt * 7.5 * grip);
  van.slip = Math.abs(vl);
  van.vx = f.x * vf + r.x * vl; van.vz = f.z * vf + r.z * vl;
  // поворот
  let yawT = vf * Math.tan(van.steer) / PH.L;
  const aLatMax = 8.2 * grip;
  if (Math.abs(yawT * vf) > aLatMax) yawT = Math.sign(yawT) * aLatMax / Math.max(Math.abs(vf), 0.1);
  if (I.brake && Math.abs(vf) > 5) yawT *= 1.35;   // ручник додає занос
  van.yaw += (yawT - van.yaw) * Math.min(1, dt * 9 * grip);
  van.h += van.yaw * dt;
  van.pos.x += van.vx * dt; van.pos.z += van.vz * dt;
  van.speed = vf; van.ax = ax;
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
    const rr = tmp.copy(van.pos).addScaledVector(fwd(), -1.85).setY(0.2);
    spawn(rr, new THREE.Vector3(rand(-.5, .5), rand(.5, 1.5), rand(-.5, .5)), dirt ? '#6e5440' : '#d9dde0', 0.9, 1.6, -0.5);
    if (!dirt && Math.random() < dt * 6) noise(0.25, 0.08, 2200, 6);
  }
  // колізії з будівлями
  f = fwd();
  const hit = (nx, nz, push) => {
    van.pos.x += nx * push; van.pos.z += nz * push;
    const vn = van.vx * nx + van.vz * nz;
    if (vn < 0) {
      if (-vn > 4) { sfx.bump(); toast('💥 Обережно!', 'bump', 2); van.pitchV += 1.2; }
      van.vx -= 1.25 * vn * nx; van.vz -= 1.25 * vn * nz; van.vx *= 0.7; van.vz *= 0.7; van.yaw *= 0.5;
    }
  };
  for (const off of [2.1, 0.7, -0.7, -2.1]) {
    const cx = van.pos.x + f.x * off, cz = van.pos.z + f.z * off, rad = 1.15;
    for (const c of colliders) {
      const nx = Math.max(c.x0, Math.min(cx, c.x1)), nz = Math.max(c.z0, Math.min(cz, c.z1));
      const dx = cx - nx, dz = cz - nz, d = Math.hypot(dx, dz);
      if (d < rad) hit(d > 1e-4 ? dx / d : 0, d > 1e-4 ? dz / d : 1, rad - d + 0.01);
    }
  }
  const obst = traffic.map(c => c.g.position);
  for (const r of remVis()) obst.push(r.V.grp.position);
  for (const c of obst.map(position => ({ g: { position } }))) {
    const d = Math.hypot(van.pos.x - c.g.position.x, van.pos.z - c.g.position.z);
    if (d < 3.2) { if (Math.hypot(van.vx, van.vz) > 4) toast('💥 Дотримуйтесь дистанції!', 'carbump', 3); hit((van.pos.x - c.g.position.x) / d, (van.pos.z - c.g.position.z) / d, 3.2 - d); }
  }
  van.pos.x = Math.max(-205, Math.min(205, van.pos.x)); van.pos.z = Math.max(-205, Math.min(205, van.pos.z));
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
function placeVan(dt, dirt) {
  V.grp.position.copy(van.pos);
  V.grp.position.y = dirt ? Math.sin(performance.now() * 0.018) * 0.025 * Math.min(1, Math.abs(van.speed) / 6) : 0;
  V.grp.rotation.order = 'YXZ';
  V.grp.rotation.set(van.pitch, van.h, van.roll);
  V.wheels.forEach(w => (w.rotation.x = van.wheelA));
  V.steerPivots.forEach(p => (p.rotation.y = van.steer));
  V.dirtMats.forEach(m => (m.opacity = van.dirt * 0.95));
}
function updatePeds(dt, t) {
  for (const p of peds) {
    let moving = false;
    if (p.state === 'walk') {
      p.s += p.dir * p.sp * dt; const r = rectPos(p);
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
      } else if (p.state === 'toVan') target = tmp.copy(van.pos).addScaledVector(rightV(), 1.9).addScaledVector(fwd(), 0.3);
      else { const r = rectPos(p); target = tmp.set(r.x, 0, r.z); }
      const dx = target.x - p.g.position.x, dz = target.z - p.g.position.z, d = Math.hypot(dx, dz);
      p.inviteT = (p.inviteT || 0) + dt;
      if (d < 0.4 || (p.state === 'toVan' && p.inviteT > 12)) {
        if (p.state === 'toVan') { p.g.visible = false; p.state = 'inVan'; if (p.target !== 'local') netSend({ t: 'check', to: p.target, pid: peds.indexOf(p), cust: p.cust, i: p.i, j: p.j }); else openCheck(p); }
        else p.state = 'walk';
      } else {
        const sp = p.state === 'toVan' ? 2.4 : 1.6;
        p.g.position.x += dx / d * sp * dt; p.g.position.z += dz / d * sp * dt;
        p.g.rotation.y = Math.atan2(dx, dz); moving = true;
      }
    }
    // анімація ходьби
    const sw = moving ? Math.sin(t * 7 * p.sp + p.phase) * 0.55 : 0;
    p.legs[0].rotation.x = sw * 0.75; p.legs[1].rotation.x = -sw * 0.75; p.arms[0].rotation.x = -sw * 0.65; p.arms[1].rotation.x = sw * 0.65;
    if (p.flagged) p.bub.position.y = 2.75 + Math.sin(t * 3 + p.phase) * 0.15;
    p.g.children[0] && (p.g.position.y = moving ? Math.abs(Math.sin(t * 7 * p.sp + p.phase)) * 0.03 : 0);
  }
  // нові потенційні клієнти
  S.flagTimer -= dt;
  if (S.flagTimer <= 0) {
    S.flagTimer = 6;
    if (peds.filter(p => p.flagged).length < 8) {
      const c = peds.filter(p => p.state === 'walk' && !p.flagged && p.cool < S.time);
      if (c.length) flag(pick(c), true);
    }
  }
}
function updateTraffic(dt) {
  for (const c of traffic) {
    const pose = carPose(c);
    // зупинка перед бусом
    const ahead = new THREE.Vector3(Math.sin(pose.h), 0, Math.cos(pose.h));
    let blocked = false;
    for (const vp of [van.pos, ...rems().map(r => r.d)]) {
      const rel = tmp.set(vp.x - pose.x, 0, vp.z - pose.z);
      const along = rel.dot(ahead), lat = Math.abs(rel.x * ahead.z - rel.z * ahead.x);
      if (along > 0 && along < 9 && lat < 2.6) blocked = true;
    }
    c.cur += ((blocked ? 0 : c.sp) - c.cur) * Math.min(1, dt * (blocked ? 6 : 1.5));
    c.t += c.dir * c.cur * dt;
    if (c.t > 132 || c.t < -132) { c.dir *= -1; c.t = Math.max(-131, Math.min(131, c.t)); }
    const q = carPose(c);
    c.g.position.set(q.x, 0, q.z); c.g.rotation.y = q.h;
    for (const w of c.g.userData.wheels) w.rotation.x += c.cur * dt / 0.32;
  }
}
function confetti(x, z) { burst(tmp.set(x, 2, z), ['#f5d33a', '#5cb3e6', '#e0453a', '#ffffff', '#39a86a'], 50, 5, 9, 7, 1, 1.6); }
function updateOrders(t) {
  for (const o of S.orders) {
    if (o.state === 'making' && S.time >= o.readyAt) {
      o.state = 'ready';
      const side = Math.floor(Math.random() * 4), n = [[0, -1], [1, 0], [0, 1], [-1, 0]][side], tg = rand(-10, 10);
      o.x = blockC(o.i) + n[0] * 22.5 + (n[1] !== 0 ? tg : 0); o.z = blockC(o.j) + n[1] * 22.5 + (n[0] !== 0 ? tg : 0);
      o.marker = deliveryMarker(o.x, o.z); sfx.good();
      toast(`📦 Окуляри для ${o.name} готові — доставте в руки!`); netToast(`📦 Окуляри для ${o.name} готові — доставте в руки!`, 'good');
    }
    if (o.state === 'ready') {
      o.marker.children[2].position.y = 4 + Math.sin(t * 3) * 0.3;
      o.marker.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.08);
      const me = Math.hypot(van.pos.x - o.x, van.pos.z - o.z) < 6 && Math.abs(van.speed) < 6;
      const mateR = !me && rems().find(r => Math.hypot(r.d.x - o.x, r.d.z - o.z) < 6 && Math.abs(r.d.s) < 6), mate = !!mateR;
      if (me || mate) {
        o.state = 'done'; scene.remove(o.marker);
        S.money += o.total; S.delivered++; S.reviews.push(5); sfx.coin();
        confetti(o.x, o.z); netSend({ t: 'fx', x: o.x, z: o.z });
        toast(me ? `✅ Доставлено ${o.name}! +${o.total} ₴` : `✅ ${mateR.name}: доставлено ${o.name}! +${o.total} ₴`);
        netToast(me ? `✅ ${myName()}: доставлено ${o.name}! +${o.total} ₴` : `✅ ${mateR.name}: доставлено ${o.name}! +${o.total} ₴`, 'coin');
        if (S.delivered === DAY_GOAL) setTimeout(() => { toast('🏆 План дня виконано! Так тримати!'); netToast('🏆 План дня виконано! Так тримати!'); }, 900);
      }
    }
  }
}
function updateArrow(t) {
  let target = null, best = 1e9;
  for (const o of S.orders) if (o.state === 'ready') { const d = Math.hypot(van.pos.x - o.x, van.pos.z - o.z); if (d < best) { best = d; target = [o.x, o.z, '#f5d33a']; } }
  if (!target) for (const p of peds) if (p.flagged && p.state === 'walk') { const d = p.g.position.distanceTo(van.pos); if (d < best) { best = d; target = [p.g.position.x, p.g.position.z, '#5cb3e6']; } }
  if (!target && van.dirt > 0.6 && washZone) { target = [washZone.cx, washZone.cz, '#7fa6c4']; best = Math.hypot(van.pos.x - washZone.cx, van.pos.z - washZone.cz); }
  arrow.visible = !!target && best > 12 && S.mode === 'drive';
  if (!arrow.visible) return;
  arrow.material.color.set(target[2]);
  arrow.position.set(van.pos.x, 4.3 + Math.sin(t * 4) * 0.15, van.pos.z);
  arrow.lookAt(target[0], arrow.position.y, target[1]);
}

// ---------------------------------------------------------------- camera
const camPos = new THREE.Vector3(30, 20, 40), camLook = new THREE.Vector3();
let camH = Math.PI / 2;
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
  let back = 11 + kmh * 0.03, up = 5.2, look = 4;
  if (S.camMode === 1) { back = 6.5; up = 3.2; look = 7; }
  if (S.camMode === 2) { back = 4; up = 28; look = 0; }
  if (portrait) { back *= 1.3; up *= 1.45; }
  if (S.mode === 'modal' || S.invite) { back = 9; up = 4; }
  const desired = tmp.copy(van.pos).addScaledVector(f, -back).setY(up);
  if (S.mode === 'modal' || S.invite) desired.addScaledVector(rightV(), 6);
  camPos.lerp(desired, 1 - Math.exp(-dt * 6));
  camera.position.copy(camPos);
  camLook.lerp(new THREE.Vector3(van.pos.x + f.x * look, 1.5, van.pos.z + f.z * look), 1 - Math.exp(-dt * 8));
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
const HOST_ONLY = new Set(['invite', 'result', 'refuse', 'horn', 'spend']);   // запити гостей — обробляє лише хост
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
  return { time: r2(S.time), money: S.money, checks: S.checks, sold: S.sold, delivered: S.delivered, reviews: S.reviews,
    orders: S.orders.filter(o => o.state !== 'done').map(o => ({ id: o.id, name: o.name, total: o.total, state: o.state, readyAt: o.readyAt, x: o.x, z: o.z })) };
}
function applyState(st) {
  Object.assign(S, { time: st.time, money: st.money, checks: st.checks, sold: st.sold, delivered: st.delivered, reviews: st.reviews, orders: st.orders });
  const keep = {};
  for (const o of st.orders) if (o.state === 'ready') { keep[o.id] = 1; if (!NET.markers[o.id]) NET.markers[o.id] = deliveryMarker(o.x, o.z); }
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
  V.grp.visible = true; V.grp.position.set(r.d.x, 0, r.d.z); V.grp.rotation.set(0, r.d.h, 0); V.wheelA = 0; V.key = '';
  return V;
}
function remoteUpdate(id, d) {
  let r = NET.remotes[id]; if (!r) r = NET.remotes[id] = { id };
  const first = !r.d; r.d = d; r.n = Math.max(1, Math.min(MAX_PLAYERS, d.n | 0 || 2)); r.col = PCOL[(r.n - 1) % 8];
  r.name = cleanName(d.nm) || `Гравець ${r.n}`;
  if (!r.V) r.V = remoteVan(r);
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
function onNet(m) {
  switch (m.t) {
    case 'welcome':
      NET.n = m.n || 2; NET.open = true; NET.wait = false; NET.host = m.f;
      if (S.mode === 'title') { applyState(m.st); startGame(); sfx.good(); toast(`👥 ${myName()}, ти в грі! Працюйте разом`); netStatus(''); }
      else applyState(m.st);
      coopTag(); break;
    case 'full': if (S.mode === 'title') { netStatus(`У цій грі вже ${MAX_PLAYERS} гравців`, true); netQuit(); } break;
    case 'van': if (m.f && m.f !== NET.me) remoteUpdate(m.f, m); break;
    case 'world': NET.snapPeds = m.p; NET.snapCars = m.c; break;
    case 'state': if (S.mode !== 'title' && S.mode !== 'summary') applyState(m.st); break;
    case 'toast': if (S.mode !== 'title') { toast(m.text); if (m.snd && sfx[m.snd]) sfx[m.snd](); } break;
    case 'fx': confetti(m.x, m.z); break;
    case 'end': if (S.mode !== 'title') { applyState(m.st); endDay(); } break;
    case 'newday': if (S.mode === 'summary') newDay(); break;
    // запити гостей до хоста
    case 'invite': {
      const p = peds[m.pid], r = NET.remotes[m.f];
      if (p && p.flagged && p.state === 'walk' && r && r.d) { p.state = 'toVan'; p.target = m.f; p.inviteT = 0; netSend({ t: 'inviteOk', to: m.f, name: p.cust.name }); }
      else netSend({ t: 'inviteNo', to: m.f });
      break;
    }
    case 'inviteOk': toast(`${m.name} іде до буса 🚶`); break;
    case 'inviteNo': S.invite = null; van.locked = false; toast('Цього клієнта вже запросив інший гравець 🙂'); break;
    case 'check': { const p = peds[m.pid]; if (p) { p.cust = m.cust; p.i = m.i; p.j = m.j; openCheck(p); } break; }
    case 'result': { const r = NET.remotes[m.f]; applyOutcome(m.o, (r && r.d) || { x: 0, z: 0, h: 0 }, r ? r.name : 'Напарник'); break; }
    case 'refuse': { const p = peds[m.pid]; if (p) { flag(p, false); p.cool = S.time + 30; } break; }
    case 'horn': { const n = hornAt(m.x, m.z); if (n) netSend({ t: 'toast', to: m.f, text: `👀 Зацікавилось людей: ${n}` }); break; }
    case 'spend': S.money = Math.max(0, S.money - m.v); break;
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
  let s; try { s = new WebSocket(RELAY + NET.code + '?role=' + NET.role + '&id=' + NET.me); } catch (e) { wsDropped(); return; }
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
        if (m.role === 'host') { if (NET.role === 'guest' && NET.open) { NET.open = false; NET.wait = true; toast('📡 Хост зник зі зв’язку — чекаємо…', 'neterr', 20); setTimeout(() => { if (NET.wait) hostLost(); }, 60000); } }
        else if (m.id) { if (NET.role === 'host') hostDrop(m.id); else remoteLeft(m.id); }
        return;
      case '_host': if (NET.role === 'guest' && NET.wait) { NET.wait = false; } return;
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
    netSend({ t: 'van', n: NET.n, nm: myName(), x: r2(van.pos.x), z: r2(van.pos.z), h: r2(van.h), p: r2(van.pitch), r: r2(van.roll), st: r2(van.steer), s: r2(van.speed), d: r2(van.dirt) });
  }
  if (NET.role === 'host' && NET.open && rems().length) {
    if ((NET.tw -= dt) <= 0) {
      NET.tw = 0.1;
      netSend({ t: 'world',
        p: peds.map(p => [r1(p.g.position.x), r1(p.g.position.z), r2(p.g.rotation.y), (p.flagged ? 1 : 0) | (p.state === 'walk' ? 2 : 0) | (p.g.visible ? 4 : 0), p.flagged && p.cust ? p.cust.name : 0]),
        c: traffic.map(c => [r1(c.g.position.x), r1(c.g.position.z), r2(c.g.rotation.y)]) });
    }
    if ((NET.ts -= dt) <= 0) { NET.ts = 0.25; netSend({ t: 'state', st: stateSnap() }); }
  }
  // буси інших гравців — плавна інтерполяція
  const k = 1 - Math.exp(-dt * 12);
  for (const r of rems()) {
    const R = r.d, V = r.V; if (!V) continue;
    if (Math.hypot(R.x - V.grp.position.x, R.z - V.grp.position.z) > 25) V.grp.position.set(R.x, 0, R.z);
    V.grp.position.x += (R.x - V.grp.position.x) * k; V.grp.position.z += (R.z - V.grp.position.z) * k;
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
  // якщо хост не відповів на запрошення — розблокувати
  if (S.invite && S.mode === 'drive' && S.time - (S.inviteT || 0) > 15) { S.invite = null; van.locked = false; }
}
$('btnHost').onclick = () => { if (NET.role === 'solo' && S.mode === 'title') hostGame(); };
$('btnJoin').onclick = () => { if (NET.role === 'solo' && S.mode === 'title') joinGame($('joinCode').value); };
$('joinCode').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('btnJoin').click(); });
{ const m = /join[=-]([A-Za-z0-9]+)/.exec(location.hash); if (m) { $('joinCode').value = m[1].toUpperCase(); $('btnJoin').style.background = '#f5d33a'; $('btnJoin').style.color = '#1f2b36'; netStatus('Тебе запросили в гру — натисни «Приєднатися» 👇'); } }
setTimeout(() => { const n = $('coopNote'); if (n && PUB && !inClaude()) n.textContent = 'Реєстрація не потрібна: створи гру й надішли другу код або посилання. Друг відкриває цю ж сторінку, вводить код і тисне «Приєднатися».'; }, 300);

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const coopHost = NET.role === 'host' && rems().length > 0;
  if (S.mode === 'drive' || (coopHost && (S.mode === 'modal' || S.mode === 'wash'))) {
    S.time += dt;
    if (S.time >= DAY_LEN && NET.role !== 'guest') endDay();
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
    if (NET.role !== 'guest' && (S.mode === 'drive' || coopHost)) updateOrders(t);
    if (S.mode === 'drive') near = findNear();
  }
  netTick(dt, t);
  updateArrow(t);
  // підказка
  const pr = $('prompt');
  if (S.mode === 'drive' && near && !S.invite) {
    pr.style.display = 'block';
    pr.textContent = near.type === 'wash' ? `🚿 Помити бус — 50 ₴ ${isTouch ? '(натисни)' : '[E]'}` : `📢 Запросити ${near.p.cust.name} на безкоштовну перевірку ${isTouch ? '(натисни)' : '[E]'}`;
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
    sp[k * 3 + 1] -= dt * (1.5 + (k % 5) * 0.3); sp[k * 3] += Math.sin(t + k) * dt * 0.3;
    if (sp[k * 3 + 1] < 0) sp[k * 3 + 1] += 40;
  }
  snowGeo.attributes.position.needsUpdate = true;
  for (let k = 0; k < SNOW_N; k++) {
    const x = sp[k * 3], z = sp[k * 3 + 2];
    if (x - camera.position.x > 60) sp[k * 3] -= 120; else if (x - camera.position.x < -60) sp[k * 3] += 120;
    if (z - camera.position.z > 60) sp[k * 3 + 2] -= 120; else if (z - camera.position.z < -60) sp[k * 3 + 2] += 120;
  }
  updateCamera(dt, t);
  sun.position.set(van.pos.x + 40, 70, van.pos.z + 25); sun.target.position.copy(van.pos);
  if ((hudT -= dt) <= 0 && S.mode !== 'title') { hudT = 0.2; updateHUD(); drawMinimap(); }
  if (S.mode !== 'title') $('spd').textContent = Math.round(Math.abs(van.speed) * 3.6);
  renderer.render(scene, camera);
}
loop();

// для автотестів
window.__game = { S, van, peds, openCheck, flag, camera, NET, ROOM, WS };
}

new GLTFLoader().parse(MODELS_GLB.buffer.slice(MODELS_GLB.byteOffset, MODELS_GLB.byteOffset + MODELS_GLB.byteLength), '', g => {
  MODELS = g.scene; boot();
}, e => { document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;bottom:0;left:0;color:red">' + e + '</pre>'); });
