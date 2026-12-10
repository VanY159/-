// Матеріали й процедурні текстури (полотно canvas)
import * as THREE from 'three';
import { RNG } from './util.js';

export const M = {};
export const TEX = {};
export const SIGN_SLOTS = {};

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function makeGradient() {
  const data = new Uint8Array([70, 70, 150, 150, 225, 255]);
  const t = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export function toon(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: M.grad, ...extra });
}

function asphalt() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#4a4f5c';
  g.fillRect(0, 0, 256, 256);
  const r = new RNG(7);
  for (let i = 0; i < 2600; i++) {
    const v = r.range(55, 110) | 0;
    g.fillStyle = `rgba(${v},${v + 4},${v + 14},${r.range(0.25, 0.6)})`;
    g.fillRect(r.range(0, 256), r.range(0, 256), r.range(1, 3), r.range(1, 3));
  }
  g.strokeStyle = 'rgba(20,22,30,0.55)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    let x = r.range(0, 256), y = r.range(0, 256);
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += r.range(-18, 18); y += r.range(-18, 18); g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function snowTex() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  const r = new RNG(11);
  for (let i = 0; i < 900; i++) {
    const b = r.range(225, 250) | 0;
    g.fillStyle = `rgba(${b - 12},${b - 4},${b},0.5)`;
    g.beginPath(); g.arc(r.range(0, 256), r.range(0, 256), r.range(1, 5), 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Фасад: 8x8 клітинок-вікон. Стіна біла, щоб її тонував колір вершин.
function facade() {
  const N = 8, S = 128;
  const [c, g] = canvas(N * S, N * S);
  const [ce, ge] = canvas(N * S, N * S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, N * S, N * S);
  ge.fillStyle = '#000000'; ge.fillRect(0, 0, N * S, N * S);
  const r = new RNG(42);
  const warm = ['#ffd27a', '#ffc35a', '#ffe3a6', '#ffb347', '#fff0c8', '#9fd8ff', '#ff9ad5', '#b6ffb0'];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = i * S, y = j * S;
    // цегляні шви
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(x, y + S - 6, S, 6);
    const wx = x + 30, wy = y + 22, ww = 68, wh = 78;
    g.fillStyle = '#10131f'; g.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
    g.fillStyle = '#25304a'; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = '#3c4a6b'; g.fillRect(wx + 4, wy + 4, 18, wh - 8);
    g.fillStyle = '#d8d8d8'; g.fillRect(wx - 10, wy + wh + 7, ww + 20, 8);
    const lit = r.chance(0.58);
    if (lit) {
      const col = r.chance(0.82) ? r.pick(warm.slice(0, 5)) : r.pick(warm.slice(5));
      ge.fillStyle = col; ge.fillRect(wx, wy, ww, wh);
      // фіранки
      ge.fillStyle = 'rgba(0,0,0,0.35)';
      if (r.chance(0.6)) { ge.fillRect(wx, wy, 14, wh); ge.fillRect(wx + ww - 14, wy, 14, wh); }
      if (r.chance(0.3)) { // силует ялинки у вікні
        ge.fillStyle = 'rgba(0,40,0,0.65)';
        ge.beginPath(); ge.moveTo(wx + ww * 0.5, wy + 14); ge.lineTo(wx + ww * 0.75, wy + wh); ge.lineTo(wx + ww * 0.25, wy + wh); ge.fill();
      }
      if (r.chance(0.35)) { // гірлянда у вікні
        for (let k = 0; k < 7; k++) {
          ge.fillStyle = r.pick(['#ff4040', '#40ff70', '#4080ff', '#ffff40']);
          ge.beginPath(); ge.arc(wx + 6 + k * 9.5, wy + 8 + Math.sin(k) * 3, 3, 0, 7); ge.fill();
        }
      }
    }
    // рами
    g.fillStyle = '#10131f';
    g.fillRect(wx + ww / 2 - 3, wy, 6, wh); g.fillRect(wx, wy + wh * 0.38, ww, 6);
    ge.fillStyle = '#000';
    ge.fillRect(wx + ww / 2 - 3, wy, 6, wh); ge.fillRect(wx, wy + wh * 0.38, ww, 6);
  }
  const t = new THREE.CanvasTexture(c), te = new THREE.CanvasTexture(ce);
  for (const x of [t, te]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; }
  return [t, te];
}

export const SIGN_NAMES = [
  'СУПЕРМАРКЕТ «СНІЖИНКА»', 'БУТІК «ЗІРКА»', 'ПЕКАРНЯ «ПАМПУШКА»', "КАВ'ЯРНЯ «КАКАО»", 'ІГРАШКИ «ВЕДМЕДИК»',
  'АПТЕКА «БУДЬ ЗДОРОВ»', 'КВІТИ «МІМОЗА»', 'ЕЛЕКТРОНІКА «ВОЛЬТ»', 'КНИГАРНЯ «ЛІТЕРА»', 'ВЗУТТЯ «КРОК»',
  'ПІЦЕРІЯ «СИРНА»', 'СОЛОДОЩІ «ЛЕДЯНИК»', 'ПОДАРУНКИ', 'ЛІКАРНЯ', 'ПОЛІЦІЯ', 'З НОВИМ РОКОМ!',
  'ЯРМАРОК', 'ОВОЧІ Й ФРУКТИ', 'ЮВЕЛІР «ПЕРЛИНА»', 'СПОРТ «ГОЛ»', 'ЗООМАГАЗИН «ХВІСТ»', 'ПЕРУКАРНЯ',
  'БАНК «ГРИВНЯ»', 'ГАРАЖНИЙ КООПЕРАТИВ «МОТОР»', 'КОВЗАНКА', 'ПАРК «СНІГОВИЙ»', 'ВАРЕНИЧНА «МАКІТРА»', 'ШАУРМА',
];
const SIGN_COLORS = ['#e8262b', '#1e5bd8', '#12a150', '#f08a00', '#8b2bd1', '#0aa3a8', '#d81b74', '#f2c200'];

function signAtlas(font) {
  const cols = 4, rows = 16, SW = 512, SH = 128;
  const [c, g] = canvas(cols * SW, rows * SH);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const r = new RNG(5);
  let idx = 0;
  const put = (name, bg, fg) => {
    const i = idx % cols, j = Math.floor(idx / cols);
    idx++;
    const x = i * SW, y = j * SH;
    g.fillStyle = '#0b0b12'; g.fillRect(x, y, SW, SH);
    g.fillStyle = bg; g.fillRect(x + 7, y + 7, SW - 14, SH - 14);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 7, y + 7, SW - 14, 18);
    let size = 64;
    g.font = `900 ${size}px ${font}`;
    while (g.measureText(name).width > SW - 44 && size > 18) { size -= 2; g.font = `900 ${size}px ${font}`; }
    g.lineWidth = Math.max(4, size / 9);
    g.strokeStyle = '#0b0b12';
    g.strokeText(name, x + SW / 2, y + SH / 2 + 3);
    g.fillStyle = fg;
    g.fillText(name, x + SW / 2, y + SH / 2 + 3);
    // UV (flipY=true: v=1 угорі)
    SIGN_SLOTS[name] = [i / cols, 1 - (j + 1) / rows, (i + 1) / cols, 1 - j / rows];
  };
  for (const n of SIGN_NAMES) put(n, r.pick(SIGN_COLORS), '#fff7d6');
  for (let n = 1; n <= 24; n++) put('№' + n, '#c9ccd6', '#1a1d29');
  put('НОВИЙ РІК', '#f4f4f4', '#14182a');
  put('ПОЛІЦІЯ ', '#1e5bd8', '#ffffff');
  put('ШВИДКА', '#f2c200', '#d01818');
  put('ТАКСІ', '#ffd21f', '#111111');
  put('+', '#ffffff', '#e01818');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function radial(inner, outer) {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.45, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function puff() {
  const [c, g] = canvas(128, 128);
  const blobs = [[64, 70, 34], [44, 64, 24], [84, 62, 26], [60, 46, 24], [80, 82, 20], [46, 84, 18]];
  g.fillStyle = '#0b0b12';
  for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r + 4, 0, 7); g.fill(); }
  for (const [x, y, r] of blobs) {
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#e3e6ee'); gr.addColorStop(1, '#b9bfcf');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function plateTex(text) {
  const [c, g] = canvas(256, 64);
  g.fillStyle = '#111'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f6f6f6'; g.fillRect(3, 3, 250, 58);
  g.fillStyle = '#1b56c9'; g.fillRect(3, 3, 30, 58);
  g.fillStyle = '#ffd500'; g.fillRect(3, 33, 30, 28);
  g.font = '900 34px Rubik, Arial, sans-serif';
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 145, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function initMaterials() {
  let font = 'Rubik, "Arial Black", Arial, sans-serif';
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.race([document.fonts.load('900 64px Rubik', 'ЇЄҐ'), new Promise((r) => setTimeout(r, 2500))]);
    }
  } catch (e) { /* шрифт не обов'язковий */ }
  M.grad = makeGradient();
  TEX.asphalt = asphalt();
  TEX.snow = snowTex();
  [TEX.facade, TEX.facadeE] = facade();
  TEX.signs = signAtlas(font);
  TEX.glow = radial('rgba(255,255,255,1)', 'rgba(255,255,255,0.35)');
  TEX.pool = radial('rgba(255,214,140,0.9)', 'rgba(255,190,110,0.25)');
  TEX.puff = puff();
  TEX.plate = plateTex('НОВИЙ РІК');

  M.static = toon(0xffffff, { vertexColors: true });
  M.emis = new THREE.MeshBasicMaterial({ vertexColors: true });
  M.road = toon(0xffffff, { map: TEX.asphalt, vertexColors: true });
  M.facade = toon(0xffffff, { map: TEX.facade, emissiveMap: TEX.facadeE, emissive: new THREE.Color(2.4, 2.2, 2.0), vertexColors: true });
  M.sign = new THREE.MeshBasicMaterial({ map: TEX.signs, color: new THREE.Color(1.7, 1.7, 1.7) });
  M.signDim = new THREE.MeshBasicMaterial({ map: TEX.signs, color: new THREE.Color(0.9, 0.9, 0.9) });
  M.terrain = toon(0xffffff, { vertexColors: true, map: TEX.snow });
  M.pool = new THREE.MeshBasicMaterial({ map: TEX.pool, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(0.9, 0.8, 0.6), polygonOffset: true, polygonOffsetFactor: -4 });
  M.lampHead = new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 3.0, 1.6) });
  M.black = toon(0x15161c);
}

// Повертає UV-прямокутник вивіски
export function signUV(name) {
  return SIGN_SLOTS[name] || SIGN_SLOTS['ПОДАРУНКИ'];
}
