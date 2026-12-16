import * as THREE from 'three';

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
scene.add(new THREE.HemisphereLight('#f2f6ff', '#7d8577', 1.15));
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

// ---------------------------------------------------------------- van textures
function sideTex() {
  const W = 1024, H = 652; const [c, g] = cv(W, H);
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#eef7fc'; g.fillRect(0, H * 0.68, W, H * 0.32);
  pattern(g, 0, H * 0.68, W, H * 0.32, 110, 46);
  // синій банер
  g.fillStyle = '#5cb3e6'; g.fillRect(W * 0.03, H * 0.035, W * 0.94, H * 0.175);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${H * 0.1}px ${FONT}`; g.fillText('МОБІЛЬНА ОПТИКА', W * 0.5, H * 0.1);
  g.font = `700 ${H * 0.032}px ${FONT}`; spaced(g, '7px'); g.fillText('ПЕРША ВИЇЗНА ОПТИКА В УКРАЇНІ', W * 0.5, H * 0.18); spaced(g, '0px');
  // сіра панель з таблицею
  g.fillStyle = '#e9ecef'; g.fillRect(W * 0.03, H * 0.22, W * 0.94, H * 0.34);
  g.fillStyle = '#fff'; g.fillRect(W * 0.05, H * 0.235, W * 0.3, H * 0.31);
  eyeLetters(g, W * 0.06, H * 0.27, W * 0.28, [40, 30, 22, 16], true);
  glasses(g, W * 0.2, H * 0.36, 70, 0, '#222', 9, false);
  // список
  const items = ['ПРИЇДЕМО ДО ВАС', 'ПЕРЕВІРИМО ЗІР', 'ПІДБЕРЕМО ОКУЛЯРИ', 'ВИГОТОВИМО ЗА 1 ДЕНЬ', 'ДОСТАВИМО В РУКИ'];
  g.textAlign = 'left'; g.font = `800 ${H * 0.036}px ${FONT}`;
  g.strokeStyle = '#5cb3e6'; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.58, H * 0.25); g.lineTo(W * 0.58, H * 0.54); g.stroke();
  items.forEach((t, k) => {
    const y = H * (0.265 + k * 0.062);
    g.fillStyle = '#5cb3e6'; g.beginPath(); g.arc(W * 0.58, y, 9, 0, 7); g.fill();
    g.fillStyle = '#4a5560'; g.fillText(t, W * 0.6, y + 1);
  });
  // жовте коло + «безкоштовно»
  g.fillStyle = '#f5d33a'; g.beginPath(); g.arc(W * 0.455, H * 0.33, H * 0.085, 0, 7); g.fill();
  g.fillStyle = '#1f2b36'; g.textAlign = 'center'; g.font = `900 ${H * 0.03}px ${FONT}`;
  g.fillText('ПЕРЕВІР', W * 0.455, H * 0.31); g.fillText('ЗІР ТУТ', W * 0.455, H * 0.345);
  g.fillStyle = '#e0453a'; g.beginPath(); g.roundRect(W * 0.38, H * 0.415, W * 0.15, H * 0.055, 14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${H * 0.028}px ${FONT}`; g.fillText('БЕЗКОШТОВНО', W * 0.455, H * 0.443);
  // жовта смуга
  g.fillStyle = '#f5d33a'; g.fillRect(0, H * 0.57, W, H * 0.12);
  g.fillStyle = '#1f2b36'; g.font = `900 ${H * 0.045}px ${FONT}`;
  g.fillText('096 038 22 55', W * 0.7, H * 0.605); g.fillText('063 038 22 55', W * 0.7, H * 0.66);
  g.font = `800 ${H * 0.042}px ${FONT}`; g.fillText('opticmobile.com.ua', W * 0.24, H * 0.632);
  return tex(c);
}
function rearTex() {
  const W = 700, H = 820; const [c, g] = cv(W, H);
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#5cb3e6'; g.fillRect(0, H * 0.03, W, H * 0.15);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${H * 0.068}px ${FONT}`; g.fillText('МОБІЛЬНА ОПТИКА', W / 2, H * 0.085);
  g.font = `700 ${H * 0.024}px ${FONT}`; spaced(g, '4px'); g.fillText('ПЕРША ВИЇЗНА ОПТИКА В УКРАЇНІ', W / 2, H * 0.155); spaced(g, '0px');
  eyeLetters(g, W * 0.08, H * 0.27, W * 0.84, [70, 62, 54], true);
  glasses(g, W * 0.5, H * 0.33, 260, 0, '#1e1e1e', 26, false);
  g.fillStyle = '#5cb3e6'; g.fillRect(W * 0.52, H * 0.68, W * 0.48, H * 0.3);
  g.fillStyle = '#fff'; g.font = `800 ${H * 0.038}px ${FONT}`;
  g.fillText('096 038 22 55', W * 0.76, H * 0.75); g.fillText('063 038 22 55', W * 0.76, H * 0.81);
  g.font = `700 ${H * 0.03}px ${FONT}`; g.fillText('opticmobile.com.ua', W * 0.76, H * 0.88);
  g.fillStyle = '#f5d33a'; g.beginPath(); g.arc(W * 0.8, H * 0.5, H * 0.085, 0, 7); g.fill();
  g.fillStyle = '#1f2b36'; g.font = `900 ${H * 0.026}px ${FONT}`; g.fillText('ПЕРЕВІР', W * 0.8, H * 0.485); g.fillText('ЗІР ТУТ', W * 0.8, H * 0.517);
  g.fillStyle = '#e0453a'; g.beginPath(); g.roundRect(W * 0.66, H * 0.575, W * 0.28, H * 0.045, 14); g.fill();
  g.fillStyle = '#fff'; g.font = `900 ${H * 0.024}px ${FONT}`; g.fillText('БЕЗКОШТОВНО', W * 0.8, H * 0.598);
  g.fillStyle = '#333'; g.fillRect(W * 0.495, 0, W * 0.01, H);
  return tex(c);
}
function hoodTex() {
  const [c, g] = cv(512, 512);
  g.fillStyle = '#fbfcfc'; g.fillRect(0, 0, 512, 512);
  pattern(g, 0, 0, 512, 512, 70, 50);
  logo(g, 256, 230, 95);
  return tex(c);
}
function cabTex() {
  const [c, g] = cv(256, 256);
  g.fillStyle = '#f8f9f9'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#fff'; g.fillRect(150, 120, 70, 90);
  g.fillStyle = '#111';
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if (srand() < 0.5 || (i < 3 && j < 3) || (i > 5 && j < 3) || (i < 3 && j > 5)) g.fillRect(155 + i * 6.6, 135 + j * 6.6, 6.6, 6.6);
  g.fillRect(190, 40, 40, 6);
  return tex(c);
}
function frontTex() {
  const [c, g] = cv(512, 200);
  g.fillStyle = '#f4f5f5'; g.fillRect(0, 0, 512, 200);
  g.fillStyle = '#1b1d20'; g.beginPath(); g.roundRect(120, 40, 272, 150, 14); g.fill();
  g.fillStyle = '#2b2e33'; for (let k = 0; k < 6; k++) g.fillRect(132, 62 + k * 21, 248, 10);
  g.fillStyle = '#c9ced4'; g.fillRect(120, 34, 272, 12);
  g.fillStyle = '#d7dadd'; g.beginPath(); g.arc(256, 105, 24, 0, 7); g.fill();
  g.fillStyle = '#1b1d20'; g.beginPath(); g.arc(256, 105, 15, 0, 7); g.fill();
  for (const x of [10, 400]) {
    g.fillStyle = '#e8ecef'; g.beginPath(); g.roundRect(x, 18, 102, 74, 18); g.fill();
    g.fillStyle = '#fffbe6'; g.beginPath(); g.arc(x + 34, 55, 22, 0, 7); g.arc(x + 74, 52, 16, 0, 7); g.fill();
    g.fillStyle = '#f0a030'; g.fillRect(x + (x < 200 ? 80 : 4), 30, 18, 10);
  }
  return tex(c);
}
function plateTex() {
  const [c, g] = cv(256, 56);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 56); g.strokeStyle = '#111'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 52);
  g.fillStyle = '#1d5bbf'; g.fillRect(4, 4, 26, 48); g.fillStyle = '#f5d33a'; g.fillRect(9, 10, 16, 8);
  g.fillStyle = '#fff'; g.font = `700 13px ${FONT}`; g.textAlign = 'center'; g.fillText('UA', 17, 44);
  g.fillStyle = '#111'; g.font = `700 38px ${FONT}`; g.textBaseline = 'middle'; g.fillText('BC 6850 PM', 142, 30);
  return tex(c);
}
function stickerTex() {
  const [c, g] = cv(512, 64);
  g.fillStyle = '#e8dcc2'; g.fillRect(0, 0, 512, 64);
  g.fillStyle = '#4aa6dc'; g.font = `900 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('OPTICMOBILE.COM.UA', 256, 34);
  return tex(c);
}
function dirtTex() {
  const [c, g] = cv(512, 128);
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, 'rgba(110,80,50,0)'); grd.addColorStop(0.45, 'rgba(110,80,50,0.55)'); grd.addColorStop(1, 'rgba(85,60,38,0.95)');
  g.fillStyle = grd; g.fillRect(0, 0, 512, 128);
  for (let k = 0; k < 260; k++) {
    g.fillStyle = `rgba(${sr(70, 110)},${sr(50, 75)},${sr(30, 45)},${sr(0.3, 0.8)})`;
    g.beginPath(); g.arc(sr(0, 512), sr(20, 128), sr(1, 7), 0, 7); g.fill();
  }
  return tex(c);
}

// ---------------------------------------------------------------- van model
function buildVan() {
  const grp = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f6f7f7', roughness: 0.45, metalness: 0.1 });
  const black = new THREE.MeshStandardMaterial({ color: '#1d1f22', roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: '#46596b', roughness: 0.1, metalness: 0.35 });
  const sT = sideTex();
  const side = new THREE.MeshStandardMaterial({ map: sT, roughness: 0.45 });
  const side2 = side;
  const rear = new THREE.MeshStandardMaterial({ map: rearTex(), roughness: 0.45 });
  const add = (geo, mats, x, y, z) => { const m = new THREE.Mesh(geo, mats); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; };
  // кузов (вантажний відсік) — забиваємо текстури: +x ліво, -x право (правий бік із зсувними дверима)
  add(new THREE.BoxGeometry(2.1, 2.45, 3.85), [side2, side, white, black, white, rear], 0, 1.725, -0.825);
  // кабіна верх
  const cab = new THREE.MeshStandardMaterial({ map: cabTex(), roughness: 0.45 });
  const cabM = add(new THREE.BoxGeometry(2.1, 1.65, 0.8), [cab, cab, white, black, glass, white], 0, 2.125, 1.5);
  // бічні вікна кабіни
  for (const sx of [1, -1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.75), glass);
    w.position.set(sx * 1.056, 2.35, 1.55); w.rotation.y = sx * Math.PI / 2; grp.add(w);
    const tri = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.5), white);
    tri.position.set(sx * 1.03, 2.05, 2.05); tri.rotation.x = -0.3; grp.add(tri);
  }
  // нижня передня частина
  add(new THREE.BoxGeometry(2.1, 0.85, 1.55), [white, white, white, black, new THREE.MeshStandardMaterial({ map: frontTex(), roughness: 0.4 }), white], 0, 0.875, 1.875);
  // капот
  const hood = add(new THREE.BoxGeometry(2.06, 0.12, 0.8), [white, white, new THREE.MeshStandardMaterial({ map: hoodTex(), roughness: 0.4 }), white, white, white], 0, 1.33, 2.3);
  hood.rotation.x = 0.28;
  // лобове скло
  const ws = add(new THREE.BoxGeometry(2.04, 1.62, 0.06), glass, 0, 2.15, 2.0);
  ws.rotation.x = -0.3;
  const st = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.2), new THREE.MeshStandardMaterial({ map: stickerTex(), roughness: 0.6 }));
  st.position.set(0, 2.82, 1.85); st.rotation.x = -0.3; grp.add(st);
  // бампери, молдинги
  add(new THREE.BoxGeometry(2.2, 0.42, 0.3), black, 0, 0.55, 2.62);
  add(new THREE.BoxGeometry(2.2, 0.36, 0.25), black, 0, 0.55, -2.76);
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.06, 0.22, 4.6), black, sx * 1.07, 0.85, 0.1);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.14), new THREE.MeshBasicMaterial({ map: plateTex() }));
  plate.position.set(0, 0.55, 2.78); grp.add(plate);
  const plate2 = plate.clone(); plate2.position.set(-0.45, 0.95, -2.76); plate2.rotation.y = Math.PI; grp.add(plate2);
  // фари (світяться)
  const lightM = new THREE.MeshStandardMaterial({ color: '#fffbe8', emissive: '#fff3c4', emissiveIntensity: 0.6 });
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.4, 0.26, 0.05), lightM, sx * 0.82, 1.08, 2.66);
  const tailM = new THREE.MeshStandardMaterial({ color: '#b3141b', emissive: '#5a0000' });
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.18, 0.6, 0.06), tailM, sx * 0.98, 1.25, -2.77);
  // дзеркала
  for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.12, 0.42, 0.24), black, sx * 1.22, 2.05, 1.85);
  // антена
  add(new THREE.CylinderGeometry(0.012, 0.02, 0.6), black, 0.3, 3.24, 1.4);
  // колеса
  const tire = new THREE.MeshStandardMaterial({ color: '#191a1c', roughness: 0.9 });
  const hub = new THREE.MeshStandardMaterial({ color: '#9aa1a8', roughness: 0.4, metalness: 0.6 });
  const wheels = [], steerPivots = [];
  for (const [x, z] of [[1, 1.9], [-1, 1.9], [1, -1.85], [-1, -1.85]]) {
    const pivot = new THREE.Group(); pivot.position.set(x * 0.96, 0.4, z); grp.add(pivot);
    const w = new THREE.Group(); pivot.add(w);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 20), tire); t.rotation.z = Math.PI / 2; t.castShadow = true; w.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.31, 10), hub); h.rotation.z = Math.PI / 2; w.add(h);
    wheels.push(w); if (z > 0) steerPivots.push(pivot);
  }
  // бруд (накладка)
  const dT = dirtTex();
  const dirtMats = [];
  for (const sx of [1, -1]) {
    const m = new THREE.MeshStandardMaterial({ map: dT, transparent: true, opacity: 0, depthWrite: false, roughness: 1 });
    dirtMats.push(m);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.25), m);
    p.position.set(sx * 1.075, 1.05, -0.1); p.rotation.y = sx * Math.PI / 2; grp.add(p);
  }
  const mR = new THREE.MeshStandardMaterial({ map: dT, transparent: true, opacity: 0, depthWrite: false });
  dirtMats.push(mR);
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.1), mR); pr.position.set(0, 1.05, -2.78); pr.rotation.y = Math.PI; grp.add(pr);
  return { grp, wheels, steerPivots, dirtMats, cabM };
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
    const s = sign('МОБІЛЬНА ОПТИКА', 18, 2.6, '#5cb3e6', '#ffffff', 'ПЕРША ВИЇЗНА ОПТИКА В УКРАЇНІ'); s.position.set(cx, 5.6, cz + 0.06); scene.add(s);
    const [lc, lg] = cv(256, 256); lg.clearRect(0, 0, 256, 256); logo(lg, 128, 128, 120);
    const lm = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ map: tex(lc), transparent: true })); lm.position.set(cx - 11, 5.6, cz + 0.07); scene.add(lm);
    for (let k = -2; k <= 2; k++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' })); l.rotation.x = -Math.PI / 2; l.position.set(cx + k * 4.5, 0.03, cz + 8); scene.add(l); }
    fir(cx - 16, cz - 16, .8); fir(cx + 16, cz - 16, .8);
    continue;
  }
  if (i === WASH.i && j === WASH.j) {
    // автомийка
    building(cx + 8, cz, 12, 24, 6, 2);
    const s = sign('АВТОМИЙКА', 10, 2, '#1e5a8c', '#ffffff', 'SPRUT · 50 ₴'); s.position.set(cx + 1.94, 4.6, cz); s.rotation.y = -Math.PI / 2; scene.add(s);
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
const van = { pos: new THREE.Vector3(blockC(3) - 6, 0, roadC(4) + 3), h: Math.PI / 2, speed: 0, steer: 0, dirt: 0.1, wheelA: 0, locked: true };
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
const pedGeo = { leg: new THREE.BoxGeometry(0.18, 0.85, 0.2), body: new THREE.BoxGeometry(0.52, 0.75, 0.32), arm: new THREE.BoxGeometry(0.14, 0.7, 0.16), head: new THREE.SphereGeometry(0.19, 12, 10), hat: new THREE.CylinderGeometry(0.17, 0.2, 0.18, 10) };
const pantsMat = new THREE.MeshStandardMaterial({ color: '#23272d', roughness: .9 });
function makePed(i, j) {
  const g = new THREE.Group();
  const coat = new THREE.MeshStandardMaterial({ color: pick(COATS), roughness: .85 });
  const skin = new THREE.MeshStandardMaterial({ color: pick(SKIN), roughness: .7 });
  const hatM = new THREE.MeshStandardMaterial({ color: pick(COATS), roughness: .9 });
  const legs = [], arms = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.13, 0.88, 0); g.add(hip);
    const l = new THREE.Mesh(pedGeo.leg, pantsMat); l.position.y = -0.43; l.castShadow = true; hip.add(l); legs.push(hip);
    const sh = new THREE.Group(); sh.position.set(sx * 0.34, 1.55, 0); g.add(sh);
    const a = new THREE.Mesh(pedGeo.arm, coat); a.position.y = -0.33; a.castShadow = true; sh.add(a); arms.push(sh);
  }
  const b = new THREE.Mesh(pedGeo.body, coat); b.position.y = 1.25; b.castShadow = true; g.add(b);
  const h = new THREE.Mesh(pedGeo.head, skin); h.position.y = 1.83; h.castShadow = true; g.add(h);
  const hat = new THREE.Mesh(pedGeo.hat, hatM); hat.position.y = 2.0; g.add(hat);
  const bub = new THREE.Sprite(bubbleMat); bub.scale.set(1.3, 1.3, 1); bub.position.y = 3.0; bub.visible = false; g.add(bub);
  scene.add(g);
  const p = { g, legs, arms, bub, i, j, cx: blockC(i), cz: blockC(j), s: Math.random() * 8 * WALK, dir: Math.random() < .5 ? 1 : -1, sp: rand(1.1, 1.7), state: 'walk', flagged: false, phase: Math.random() * 6, cust: null, cool: 0, dodge: 0 };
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
  let i, j; do { i = Math.floor(Math.random() * N); j = Math.floor(Math.random() * N); } while (isVillage(i, j) && Math.random() < .5);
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
function carModel(color) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color, roughness: .35, metalness: .3 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 4.1), m); body.position.y = 0.65; body.castShadow = true; g.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 2.1), [m, m, m, m, new THREE.MeshStandardMaterial({ color: '#1c2733', roughness: .1, metalness: .5 }), new THREE.MeshStandardMaterial({ color: '#1c2733', roughness: .1, metalness: .5 })]);
  top.position.set(0, 1.28, -0.2); top.castShadow = true; g.add(top);
  const tm = new THREE.MeshStandardMaterial({ color: '#151515' });
  for (const [x, z] of [[.85, 1.3], [-.85, 1.3], [.85, -1.3], [-.85, -1.3]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.33, .33, .25, 12), tm); w.rotation.z = Math.PI / 2; w.position.set(x, .33, z); g.add(w); }
  const hl = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff6d0', emissiveIntensity: .5 });
  for (const x of [-.6, .6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.35, .15, .05), hl); l.position.set(x, .75, 2.06); g.add(l); }
  scene.add(g); return g;
}
const CARCOL = ['#f2c230', '#d9dcdf', '#2b2b2b', '#a8322e', '#2a5da8', '#f4f4f4', '#5b6b4a', '#8d9399', '#f2c230', '#3c3c44'];
for (let k = 0; k < 12; k++) {
  const vert = k % 2 === 0, road = roadC(1 + (k % 6)), dir = Math.random() < .5 ? 1 : -1;
  traffic.push({ g: carModel(CARCOL[k % CARCOL.length]), vert, road, dir, t: rand(-120, 120), sp: rand(7, 11), cur: 0 });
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
  $('sRate').textContent = S.reviews.length ? rating().toFixed(1) : '—';
  $('sChecks').textContent = S.checks; $('sSold').textContent = S.sold; $('sDeliv').textContent = S.delivered;
  const m = 9 * 60 + Math.floor(S.time / DAY_LEN * 9 * 60);
  $('cTime').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  $('cGoal').textContent = `План дня: доставлено ${S.delivered} / ${DAY_GOAL}`;
  $('cBar').style.width = Math.min(100, S.delivered / DAY_GOAL * 100) + '%';
  $('dPct').textContent = Math.round(van.dirt * 100) + '%'; $('dBar').style.width = van.dirt * 100 + '%';
  const act = S.orders.filter(o => o.state !== 'done');
  $('oList').innerHTML = act.length ? act.map(o => o.state === 'making'
    ? `<div class="o"><span>#${o.id} ${o.name}</span><span>🛠 ${Math.ceil(o.readyAt - S.time)}с</span></div>`
    : `<div class="o ready"><span>#${o.id} ${o.name}</span><span>📦 везти!</span></div>`).join('') : '<div class="o" style="border:0;color:#8a98a3">поки немає</div>';
}

// ---------------------------------------------------------------- input
const keys = {};
addEventListener('keydown', e => {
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
  left: keys.KeyA || keys.ArrowLeft || keys.TArrowLeft, right: keys.KeyD || keys.ArrowRight || keys.TArrowRight, brake: keys.Space,
});

function horn() {
  if (S.mode !== 'drive' || S.hornCool > S.time) return;
  S.hornCool = S.time + 4; sfx.horn();
  toast('📢 «Безкоштовна перевірка зору! Підходьте до буса!»');
  let n = 0;
  for (const p of peds) if (p.state === 'walk' && !p.flagged && p.cool < S.time && p.g.position.distanceTo(van.pos) < 22 && Math.random() < 0.5) { flag(p, true); n++; }
  if (n) setTimeout(() => toast(`👀 Зацікавилось людей: ${n}`), 500);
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
    S.money -= 50; S.mode = 'wash'; S.washT = 2.2; sfx.wash(); toast('🚿 Миємо бус...'); return;
  }
  const p = near.p;
  if (van.dirt > 0.6 && Math.random() < 0.65) {
    sfx.bad(); toast(`${p.cust.name}: «Фу, який брудний бус... Може іншим разом»`); flag(p, false); p.cool = S.time + 30; return;
  }
  sfx.click();
  p.state = 'toVan'; p.inviteT = 0; S.invite = p; van.locked = true; van.speed = 0;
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
    const err = Math.abs(c.d - lens); S.checks++;
    if (c.d === 0 && err === 0) {
      S.reviews.push(5); sfx.good();
      return finishCard(p, '👁️ 100%', `Зір у ${c.name} — відмінний! Окуляри не потрібні.`, '«Дякую! Розкажу сусідам про вас!» — кілька людей поруч теж захотіли перевіритись.', () => {
        let n = 0; for (const q of peds) if (n < 2 && q.state === 'walk' && !q.flagged && q.g.position.distanceTo(van.pos) < 45) { flag(q, true); n++; }
      });
    }
    if (err >= 1.5) {
      S.reviews.push(2); sfx.bad();
      return finishCard(p, '😕', 'Лінзу підібрано неточно.', `«Я все ще погано бачу... Мабуть, не буду замовляти.» — ${c.name} пішла без окулярів. Наступного разу підбирай уважніше: стеж за кількістю прочитаних рядків.`);
    }
    openFrames(p, lens, err);
  };
  upd(false);
}
function openFrames(p, lens, err) {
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
    S.reviews.push(Math.max(1, score)); S.sold++;
    const o = { id: ++S.orderId, name: c.name, total: total + tip, readyAt: S.time + MAKE_TIME, state: 'making', i: p.i, j: p.j, marker: null };
    S.orders.push(o); sfx.coin();
    finishCard(p, '👓', `Замовлення #${o.id} оформлено!`,
      `${match ? '«Саме те, що я хотіла! Ось вам ще 150 ₴ на каву» ☕' : '«Ну... хай буде ця.»'}<br><br><span class="yel">Виготовимо за 1 день</span> — коли окуляри будуть готові, на мапі з’явиться 📦. <b>Доставимо в руки</b> — оплата ${total + tip} ₴ при отриманні.`);
  });
  $('no').onclick = () => { S.reviews.push(3); finishCard(p, '🙂', 'Перевірку зроблено', '«Дякую за безкоштовну перевірку, подумаю над окулярами.»'); };
}
function finishCard(p, icon, title, text, after) {
  modal.innerHTML = `<div class="card"><div class="body"><div class="big">${icon}</div><h2 style="text-align:center;margin:0 0 8px">${title}</h2><p style="font-weight:600;line-height:1.5">${text}</p><button class="primary" id="fin">Далі в дорогу 🚐</button></div></div>`;
  $('fin').onclick = () => {
    modal.style.display = 'none'; S.mode = 'drive';
    flag(p, false); p.cool = S.time + 40; p.state = 'leave'; p.g.visible = true;
    const r = rightV(); p.g.position.copy(van.pos).addScaledVector(r, 2).addScaledVector(fwd(), 0.3);
    van.locked = false; S.invite = null; after && after(); updateHUD();
  };
}

// ---------------------------------------------------------------- summary / start
function endDay() {
  S.mode = 'summary';
  const st = rating();
  const done = S.delivered >= DAY_GOAL;
  $('summary').style.display = 'flex';
  $('summary').innerHTML = `<div class="card"><div class="top"><h1>18:00 — день завершено</h1><div class="sub">МОБІЛЬНА ОПТИКА · ЗВІТ</div></div><div class="body">
   <div class="big">${done ? '🏆' : '🌙'}</div>
   <p style="text-align:center;font-weight:700;margin:0">${done ? 'План виконано! Люди по всьому району тепер бачать чіткіше.' : `До плану не вистачило ${DAY_GOAL - S.delivered} доставок. Завтра вийде!`}</p>
   <div class="sumgrid"><div><b>${S.money.toLocaleString('uk-UA')} ₴</b>заробіток</div><div><b class="stars">${S.reviews.length ? '★'.repeat(Math.round(st)) + '☆'.repeat(5 - Math.round(st)) : '—'}</b>рейтинг ${S.reviews.length ? st.toFixed(1) : ''}</div>
   <div><b>${S.checks}</b>перевірок зору</div><div><b>${S.sold} / ${S.delivered}</b>продано / доставлено</div></div>
   <button class="primary" id="again">Новий робочий день ☀️</button></div></div>`;
  $('again').onclick = () => location.reload();
}
$('btnStart').onclick = () => {
  initAudio(); $('start').style.display = 'none'; $('hud').style.display = 'block';
  if (isTouch) $('touch').style.display = 'block';
  S.mode = 'drive'; van.locked = false;
  let n = 0; for (const p of peds) if (n < 6 && !isVillage(p.i, p.j) && p.g.position.distanceTo(van.pos) > 20) { flag(p, true); n++; }
  for (const p of peds) if (n < 9 && isVillage(p.i, p.j)) { flag(p, true); n++; }
  toast('Доброго ранку! Знайдіть людей з бульбашкою 👓? і запросіть на перевірку'); updateHUD();
};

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
  mg.save(); mg.translate(mp(van.pos.x), mp(van.pos.z)); mg.rotate(-van.h + Math.PI);
  mg.fillStyle = '#e0453a'; mg.strokeStyle = '#fff'; mg.lineWidth = 2;
  mg.beginPath(); mg.moveTo(0, -10); mg.lineTo(7, 8); mg.lineTo(-7, 8); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}

// ---------------------------------------------------------------- update loops
const tmp = new THREE.Vector3();
let lastPuddle = -1;
function updateVan(dt) {
  const I = van.locked ? {} : inp();
  const dirt = isDirt(van.pos.x, van.pos.z);
  const maxF = dirt ? 13 : 20, maxR = -7;
  if (I.up) van.speed += (van.speed < 0 ? 30 : 11) * dt;
  else if (I.down) van.speed -= (van.speed > 0 ? 28 : 7) * dt;
  else van.speed -= Math.sign(van.speed) * Math.min(Math.abs(van.speed), 4 * dt);
  if (I.brake || van.locked) van.speed -= Math.sign(van.speed) * Math.min(Math.abs(van.speed), 35 * dt);
  if (van.speed > maxF) van.speed = Math.max(maxF, van.speed - 15 * dt);
  if (van.speed < maxR) van.speed = maxR;
  const st = (I.left ? 1 : 0) - (I.right ? 1 : 0);
  van.steer += (st - van.steer) * Math.min(1, dt * 7);
  const sp = van.speed;
  van.h += van.steer * 1.9 * dt * Math.sign(sp) * Math.min(1, Math.abs(sp) / 5) * (1 - Math.abs(sp) / 55);
  van.pos.addScaledVector(fwd(), sp * dt);
  // калюжі
  let inP = -1;
  puddles.forEach((p, k) => { if (Math.hypot(van.pos.x - p.x, van.pos.z - p.z) < p.r + 0.8) inP = k; });
  if (inP >= 0) {
    van.speed *= 1 - 1.6 * dt;
    van.dirt = Math.min(1, van.dirt + 0.05 * dt * Math.abs(sp));
    if (Math.abs(sp) > 2 && Math.random() < 0.7) for (const s of [-1, 1]) spawn(tmp.copy(van.pos).addScaledVector(rightV(), s * 1.1).setY(0.3), new THREE.Vector3(rand(-3, 3), rand(2, 5), rand(-3, 3)).addScaledVector(rightV(), s * 3), pick(['#5b4532', '#6e5440', '#4d3a2a']), 0.8, 1.2);
    if (inP !== lastPuddle && Math.abs(sp) > 3) { sfx.splash(); if (van.dirt > 0.5) toast('💦 Бус забруднився — заїдьте на автомийку', 'dirty', 20); }
  }
  lastPuddle = inP;
  if (dirt) van.dirt = Math.min(1, van.dirt + 0.0012 * Math.abs(sp) * dt);
  // колізії з будівлями
  const f = fwd();
  for (const off of [2.0, 0, -2.0]) {
    const cx = van.pos.x + f.x * off, cz = van.pos.z + f.z * off, r = 1.2;
    for (const c of colliders) {
      const nx = Math.max(c.x0, Math.min(cx, c.x1)), nz = Math.max(c.z0, Math.min(cz, c.z1));
      const dx = cx - nx, dz = cz - nz, d = Math.hypot(dx, dz);
      if (d < r) {
        const push = r - d + 0.01; const ux = d > 1e-4 ? dx / d : 0, uz = d > 1e-4 ? dz / d : 1;
        van.pos.x += ux * push; van.pos.z += uz * push;
        if (Math.abs(van.speed) > 4) { sfx.bump(); toast('💥 Обережно!', 'bump', 2); }
        van.speed *= -0.25;
      }
    }
  }
  // колізії з авто
  for (const c of traffic) {
    const d = Math.hypot(van.pos.x - c.g.position.x, van.pos.z - c.g.position.z);
    if (d < 3.2) {
      const ux = (van.pos.x - c.g.position.x) / d, uz = (van.pos.z - c.g.position.z) / d;
      van.pos.x += ux * (3.2 - d); van.pos.z += uz * (3.2 - d);
      if (Math.abs(van.speed) > 4) { sfx.bump(); toast('💥 Дотримуйтесь дистанції!', 'carbump', 3); }
      van.speed *= -0.3;
    }
  }
  van.pos.x = Math.max(-205, Math.min(205, van.pos.x)); van.pos.z = Math.max(-205, Math.min(205, van.pos.z));
  // вигляд
  V.grp.position.copy(van.pos);
  V.grp.position.y = dirt ? Math.sin(performance.now() * 0.02) * 0.03 * Math.min(1, Math.abs(sp) / 6) : 0;
  V.grp.rotation.y = van.h;
  V.grp.rotation.z = -van.steer * Math.min(1, Math.abs(sp) / 20) * 0.04;
  van.wheelA += sp * dt / 0.4;
  V.wheels.forEach(w => (w.rotation.x = van.wheelA));
  V.steerPivots.forEach(p => (p.rotation.y = van.steer * 0.45));
  V.dirtMats.forEach(m => (m.opacity = van.dirt * 0.95));
  if (eng && AC) {
    const a = Math.abs(sp) / 20; const vol = muted ? 0 : 0.035 + a * 0.05;
    eng.gn.gain.setTargetAtTime(S.mode === 'title' ? 0 : vol, AC.currentTime, .1);
    eng.o.frequency.setTargetAtTime(48 + a * 70, AC.currentTime, .1); eng.o2.frequency.setTargetAtTime(24 + a * 35, AC.currentTime, .1);
    eng.f.frequency.setTargetAtTime(260 + a * 500, AC.currentTime, .1);
  }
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
      if (p.state === 'toVan') target = tmp.copy(van.pos).addScaledVector(rightV(), 1.9).addScaledVector(fwd(), 0.3);
      else { const r = rectPos(p); target = tmp.set(r.x, 0, r.z); }
      const dx = target.x - p.g.position.x, dz = target.z - p.g.position.z, d = Math.hypot(dx, dz);
      p.inviteT = (p.inviteT || 0) + dt;
      if (d < 0.4 || (p.state === 'toVan' && p.inviteT > 12)) {
        if (p.state === 'toVan') { p.g.visible = false; p.state = 'inVan'; openCheck(p); }
        else p.state = 'walk';
      } else {
        const sp = p.state === 'toVan' ? 2.4 : 1.6;
        p.g.position.x += dx / d * sp * dt; p.g.position.z += dz / d * sp * dt;
        p.g.rotation.y = Math.atan2(dx, dz); moving = true;
      }
    }
    // анімація ходьби
    const sw = moving ? Math.sin(t * 7 * p.sp + p.phase) * 0.55 : 0;
    p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw; p.arms[0].rotation.x = -sw * 0.8; p.arms[1].rotation.x = sw * 0.8;
    if (p.flagged) p.bub.position.y = 3 + Math.sin(t * 3 + p.phase) * 0.15;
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
    const rel = tmp.set(van.pos.x - pose.x, 0, van.pos.z - pose.z);
    const along = rel.dot(ahead), lat = Math.abs(rel.x * ahead.z - rel.z * ahead.x);
    const blocked = along > 0 && along < 9 && lat < 2.6;
    c.cur += ((blocked ? 0 : c.sp) - c.cur) * Math.min(1, dt * (blocked ? 6 : 1.5));
    c.t += c.dir * c.cur * dt;
    if (c.t > 132 || c.t < -132) { c.dir *= -1; c.t = Math.max(-131, Math.min(131, c.t)); }
    const q = carPose(c);
    c.g.position.set(q.x, 0, q.z); c.g.rotation.y = q.h;
  }
}
function updateOrders(t) {
  for (const o of S.orders) {
    if (o.state === 'making' && S.time >= o.readyAt) {
      o.state = 'ready';
      const side = Math.floor(Math.random() * 4), n = [[0, -1], [1, 0], [0, 1], [-1, 0]][side], tg = rand(-10, 10);
      o.x = blockC(o.i) + n[0] * 22.5 + (n[1] !== 0 ? tg : 0); o.z = blockC(o.j) + n[1] * 22.5 + (n[0] !== 0 ? tg : 0);
      o.marker = deliveryMarker(o.x, o.z); sfx.good();
      toast(`📦 Окуляри для ${o.name} готові — доставте в руки!`);
    }
    if (o.state === 'ready') {
      o.marker.children[2].position.y = 4 + Math.sin(t * 3) * 0.3;
      o.marker.children[1].scale.setScalar(1 + Math.sin(t * 4) * 0.08);
      if (Math.hypot(van.pos.x - o.x, van.pos.z - o.z) < 6 && Math.abs(van.speed) < 6) {
        o.state = 'done'; scene.remove(o.marker);
        S.money += o.total; S.delivered++; S.reviews.push(5); sfx.coin();
        burst(tmp.set(o.x, 2, o.z), ['#f5d33a', '#5cb3e6', '#e0453a', '#ffffff', '#39a86a'], 50, 5, 9, 7, 1, 1.6);
        toast(`✅ Доставлено ${o.name}! +${o.total} ₴`);
        if (S.delivered === DAY_GOAL) setTimeout(() => toast('🏆 План дня виконано! Так тримати!'), 900);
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
function updateCamera(dt, t) {
  if (S.freeCam) return;
  if (S.mode === 'title') {
    const a = t * 0.15;
    camera.position.set(van.pos.x + Math.sin(a) * 11, 3.6 + Math.sin(t * .3) * .6, van.pos.z + Math.cos(a) * 11);
    camera.lookAt(van.pos.x, 1.6, van.pos.z); return;
  }
  const f = fwd(), portrait = innerHeight > innerWidth;
  let back = 12.5, up = 6, look = 4;
  if (S.camMode === 1) { back = 7.5; up = 3.6; look = 6; }
  if (S.camMode === 2) { back = 4; up = 28; look = 0; }
  if (portrait) { back *= 1.3; up *= 1.45; }
  if (S.mode === 'modal' || S.invite) { back = 9; up = 4; }
  const desired = tmp.copy(van.pos).addScaledVector(f, -back).setY(up);
  if (S.mode === 'modal' || S.invite) desired.addScaledVector(rightV(), 6);
  camPos.lerp(desired, 1 - Math.exp(-dt * 4));
  camera.position.copy(camPos);
  camLook.lerp(new THREE.Vector3(van.pos.x + f.x * look, 1.4, van.pos.z + f.z * look), 1 - Math.exp(-dt * 6));
  camera.lookAt(camLook);
}

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  if (S.mode === 'drive') {
    S.time += dt;
    if (S.time >= DAY_LEN) endDay();
  }
  if (S.mode === 'wash') {
    S.washT -= dt; van.dirt = Math.max(0, van.dirt - dt * 0.6);
    for (let k = 0; k < 4; k++) spawn(tmp.set(van.pos.x + rand(-1.5, 1.5), 4.6, van.pos.z + rand(-3, 3)), new THREE.Vector3(rand(-1, 1), rand(-6, -3), rand(-1, 1)), pick(['#bfe3ff', '#ffffff', '#8fcaf0']), 0.7, 1);
    if (S.washT <= 0) { S.mode = 'drive'; van.dirt = 0; sfx.good(); toast('✨ Бус сяє! Клієнти довірятимуть більше'); }
  }
  if (S.mode !== 'summary') {
    if (S.mode === 'drive' || S.mode === 'title' || S.mode === 'wash') updateVan(S.mode === 'drive' ? dt : 0.0001);
    if (S.mode !== 'modal') { updatePeds(dt, t); updateTraffic(dt); }
    if (S.mode === 'drive') { updateOrders(t); near = findNear(); }
  }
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
  renderer.render(scene, camera);
}
loop();

// для автотестів
window.__game = { S, van, peds, openCheck, flag, camera };
