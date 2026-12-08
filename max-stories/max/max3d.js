// max3d.js — ЄДИНИЙ ЕТАЛОННИЙ МАКС для «Max Stories». НЕ ЗМІНЮВАТИ між роликами.
// Версія: MAX_VERSION. Усе детерміновано (жодного Math.random), тож Макс завжди однаковий.
// Використання:
//   import * as THREE from 'three';
//   import { createMax } from './max3d.js';
//   const max = createMax(THREE, { outfit: 'winter' });   // 'winter' | 'summer'
//   scene.add(max.group);
//   max.setEmotion('happy');           // happy | scared | surprised | sad | angry | thinking | neutral
//   max.update(timeSec, 'idle');       // idle | walk | run | wave | point | shiver | panic | cheer | think
export const MAX_VERSION = '1.0.0';

const C = {
  outline: 0x1b1f3b, skin: 0xf6c9a0, iris: 0x3a2418, blush: 0xf28c8c,
  brow: 0x4a2c1a, hair: 0x8b4a2b, hat: 0xff7a1a, white: 0xffffff,
  jacket: 0x1fb5a8, jacketDark: 0x168f85, pants: 0x2b3a67, boot: 0x6b3f22,
  mouth: 0x7a1f2b, tongue: 0xe0626e, nose: 0xf4a07c,
};

function knitTexture(THREE, base, lines) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#' + base.toString(16).padStart(6, '0'); g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    for (let y = 0; y < 256; y += 12) {
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.beginPath(); g.ellipse(x + 4, y + 6, 4, 6, 0.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(x + 12, y + 6, 4, 6, -0.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); g.ellipse(x + 4, y + 5, 2, 4, 0.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(x + 12, y + 5, 2, 4, -0.5, 0, Math.PI * 2); g.fill();
    }
  }
  if (lines) { g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < 256; x += 16) g.fillRect(x, 0, 2, 256); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createMax(THREE, opts = {}) {
  const outfit = opts.outfit || 'winter';
  const OUT = opts.outline ?? 0.018;
  const mats = {};
  const M = (key, color, extra = {}) =>
    (mats[key] ||= new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...extra }));
  const outlineMat = new THREE.MeshBasicMaterial({ color: C.outline, side: THREE.BackSide });
  const hatTex = knitTexture(THREE, C.hat, true); hatTex.repeat.set(6, 3);
  const cuffTex = knitTexture(THREE, 0xfbfaf6, true); cuffTex.repeat.set(10, 1);
  const mitTex = knitTexture(THREE, C.hat, false); mitTex.repeat.set(2, 2);

  // меш + обвідка (inverted hull)
  function part(geo, mat, parent, pos = [0, 0, 0], scl = [1, 1, 1], rot = [0, 0, 0], outline = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos); m.scale.set(...scl); m.rotation.set(...rot);
    m.castShadow = true; m.receiveShadow = true;
    if (outline) {
      const o = new THREE.Mesh(geo, outlineMat);
      geo.computeBoundingSphere();
      const r = geo.boundingSphere.radius || 1;
      o.scale.setScalar(1 + OUT / r);
      m.add(o);
    }
    parent.add(m); return m;
  }
  const S = (r, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h);
  const Cap = (r, l) => new THREE.CapsuleGeometry(r, l, 8, 20);

  const group = new THREE.Group(); group.name = 'Max';
  const hips = new THREE.Group(); hips.position.y = 0.78; group.add(hips);

  // ---------- НОГИ ----------
  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0.17 * side, 0, 0); hips.add(hip);
    part(Cap(0.145, 0.32), M('pants', C.pants), hip, [0, -0.28, 0]);
    const knee = new THREE.Group(); knee.position.y = -0.5; hip.add(knee);
    const boot = new THREE.Group(); boot.position.y = -0.1; knee.add(boot);
    part(new THREE.CylinderGeometry(0.15, 0.16, 0.2, 24), M('boot', C.boot), boot, [0, -0.02, 0.02]);
    part(S(0.16), M('boot', C.boot), boot, [0, -0.1, 0.1], [1, 0.62, 1.35]);
    part(new THREE.CylinderGeometry(0.175, 0.175, 0.05, 28), M('sole', 0xf2eee6), boot, [0, -0.17, 0.08], [1, 1, 1.45]);
    legs.push({ hip, knee });
  }

  // ---------- ТУЛУБ ----------
  const torso = new THREE.Group(); torso.position.y = 0.05; hips.add(torso);
  const jMat = M(outfit === 'winter' ? 'jacket' : 'tee', C.jacket, { roughness: outfit === 'winter' ? 0.45 : 0.85 });
  part(S(0.44), jMat, torso, [0, 0.36, 0], [1.0, 1.08, 0.82]);
  if (outfit === 'winter') {
    // стьобані пояси пуховика
    for (const [y, s] of [[0.14, 0.97], [0.36, 1.03], [0.58, 0.9]]) {
      part(new THREE.TorusGeometry(0.4 * s, 0.065, 12, 40), jMat, torso, [0, y, 0], [1, 0.82, 1], [Math.PI / 2, 0, 0], false);
    }
    part(new THREE.TorusGeometry(0.21, 0.085, 14, 36), jMat, torso, [0, 0.79, 0], [1, 1, 0.9], [Math.PI / 2, 0, 0]); // комір
    part(new THREE.BoxGeometry(0.035, 0.62, 0.02), M('zip', 0xffffff, { roughness: 0.3 }), torso, [0, 0.42, 0.37], [1, 1, 1], [-0.12, 0, 0], false);
    part(new THREE.BoxGeometry(0.05, 0.08, 0.02), M('zip', 0xffffff), torso, [0, 0.74, 0.3], [1, 1, 1], [-0.4, 0, 0], false);
  } else {
    part(new THREE.TorusGeometry(0.17, 0.03, 10, 30), M('teeRim', C.jacketDark), torso, [0, 0.78, 0.02], [1, 1, 0.9], [Math.PI / 2, 0, 0], false);
  }

  // ---------- РУКИ ----------
  const arms = [];
  for (const side of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0.4 * side, 0.6, 0); torso.add(sh);
    const sleeveR = outfit === 'winter' ? 0.13 : 0.11;
    part(Cap(sleeveR, 0.22), jMat, sh, [0, -0.17, 0]);
    const elbow = new THREE.Group(); elbow.position.y = -0.33; sh.add(elbow);
    if (outfit === 'winter') {
      part(Cap(0.12, 0.12), jMat, elbow, [0, -0.08, 0]);
      part(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 20), M('mitten', 0xffffff, { map: mitTex }), elbow, [0, -0.2, 0]);
      const hand = new THREE.Group(); hand.position.y = -0.3; elbow.add(hand);
      part(S(0.115), M('mitten', 0xffffff, { map: mitTex }), hand, [0, 0, 0], [0.9, 1.15, 0.8]);
      part(S(0.05), M('mitten', 0xffffff, { map: mitTex }), hand, [0.08 * -side, 0.04, 0.05], [0.9, 1.4, 0.9], [0, 0, 0.5 * side]);
      arms.push({ sh, elbow, hand, side });
    } else {
      part(Cap(0.075, 0.14), M('skin', C.skin), elbow, [0, -0.1, 0]);
      const hand = new THREE.Group(); hand.position.y = -0.27; elbow.add(hand);
      part(S(0.085), M('skin', C.skin), hand, [0, 0, 0], [0.9, 1.1, 0.75]);
      arms.push({ sh, elbow, hand, side });
    }
  }

  // ---------- ГОЛОВА ----------
  const neck = new THREE.Group(); neck.position.y = 0.82; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.5; head.scale.setScalar(1.12); neck.add(head);
  const skin = M('skin', C.skin, { roughness: 0.6 });
  part(S(0.5, 48, 36), skin, head, [0, 0, 0], [1.04, 0.97, 0.96]);
  part(S(0.31), skin, head, [0, -0.2, 0.08], [1.25, 0.8, 1.1]); // щоки/підборіддя
  for (const side of [-1, 1]) {
    part(S(0.11), skin, head, [0.52 * side, -0.02, -0.02], [0.55, 1, 0.8]);
    // рум'янець
    part(S(0.085), M('blush', C.blush, { transparent: true, opacity: 0.55 }), head, [0.27 * side, -0.14, 0.4], [1.2, 0.75, 0.3], [0, 0.55 * side, 0], false);
  }
  part(S(0.055), M('nose', C.nose, { roughness: 0.5 }), head, [0, -0.07, 0.5], [1.15, 0.95, 0.9]);

  // очі (великі, як на референсі)
  const eyes = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group(); eye.position.set(0.185 * side, 0.02, 0.39); eye.rotation.y = 0.32 * side; head.add(eye);
    const white = part(S(0.135), M('eyeW', 0xffffff, { roughness: 0.2 }), eye, [0, 0, 0], [0.9, 1.1, 0.55]);
    const pupilG = new THREE.Group(); eye.add(pupilG);
    part(new THREE.CircleGeometry(0.092, 40), M('iris', 0x5a3420, { roughness: 0.25 }), pupilG, [0, -0.01, 0.075], [1, 1.1, 1], [0, 0, 0], false);
    part(new THREE.CircleGeometry(0.07, 32), M('iris2', C.iris, { roughness: 0.25 }), pupilG, [0, -0.012, 0.0755], [1, 1.1, 1], [0, 0, 0], false);
    part(new THREE.CircleGeometry(0.04, 24), M('pupil', 0x120a06), pupilG, [0, -0.012, 0.076], [1, 1.1, 1], [0, 0, 0], false);
    part(new THREE.CircleGeometry(0.026, 16), M('hl', 0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.8 }), pupilG, [0.032, 0.035, 0.077], [1, 1, 1], [0, 0, 0], false);
    part(new THREE.CircleGeometry(0.013, 12), M('hl', 0xffffff), pupilG, [-0.03, -0.045, 0.077], [1, 1, 1], [0, 0, 0], false);
    const lid = part(new THREE.SphereGeometry(0.138, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), skin, eye, [0, 0, 0], [0.93, 1.13, 0.6], [0, 0, 0], false);
    lid.rotation.x = -1.6;
    const brow = part(Cap(0.026, 0.13), M('brow', C.brow), head, [0.2 * side, 0.215, 0.42], [1, 1, 0.8], [0, 0.32 * side, Math.PI / 2 + 0.12 * side], false);
    eyes.push({ eye, white, pupilG, lid, brow, side });
  }

  // рот: група форм, які перемикаються емоцією
  const mouth = new THREE.Group(); mouth.position.set(0, -0.215, 0.425); mouth.rotation.x = -0.3; mouth.scale.set(0.92, 1, 1); head.add(mouth);
  function shapeMesh(drawFn, mat, z = 0) {
    const s = new THREE.Shape(); drawFn(s);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 24), mat); m.position.z = z; return m;
  }
  const mouthMat = M('mouth', C.mouth, { roughness: 0.6, side: THREE.DoubleSide });
  const teethMat = M('teeth', 0xffffff, { roughness: 0.3, side: THREE.DoubleSide });
  const tongueMat = M('tongue', C.tongue, { side: THREE.DoubleSide });
  const mouths = {};
  const smile = new THREE.Group();
  smile.add(shapeMesh(s => { s.moveTo(-0.12, 0.02); s.quadraticCurveTo(0, 0.04, 0.12, 0.02); s.quadraticCurveTo(0.1, -0.12, 0, -0.12); s.quadraticCurveTo(-0.1, -0.12, -0.12, 0.02); }, mouthMat));
  smile.add(shapeMesh(s => { s.moveTo(-0.1, 0.02); s.quadraticCurveTo(0, 0.035, 0.1, 0.02); s.lineTo(0.085, -0.015); s.quadraticCurveTo(0, -0.005, -0.085, -0.015); }, teethMat, 0.002));
  smile.add(shapeMesh(s => { s.moveTo(-0.06, -0.1); s.quadraticCurveTo(0, -0.05, 0.06, -0.1); s.quadraticCurveTo(0, -0.125, -0.06, -0.1); }, tongueMat, 0.002));
  mouths.smile = smile;
  const oMouth = new THREE.Group();
  oMouth.add(shapeMesh(s => { s.absellipse(0, -0.04, 0.06, 0.085, 0, Math.PI * 2); }, mouthMat));
  oMouth.add(shapeMesh(s => { s.absellipse(0, -0.09, 0.035, 0.025, 0, Math.PI * 2); }, tongueMat, 0.002));
  mouths.o = oMouth;
  const scared = new THREE.Group();
  scared.add(shapeMesh(s => { s.moveTo(-0.11, -0.06); s.quadraticCurveTo(0, 0.03, 0.11, -0.06); s.quadraticCurveTo(0, -0.02, -0.11, -0.06); }, mouthMat));
  scared.add(shapeMesh(s => { s.moveTo(-0.09, -0.035); s.quadraticCurveTo(0, 0.02, 0.09, -0.035); s.lineTo(0.08, -0.045); s.quadraticCurveTo(0, 0.0, -0.08, -0.045); }, teethMat, 0.002));
  mouths.scared = scared;
  const flat = shapeMesh(s => { s.moveTo(-0.07, -0.03); s.quadraticCurveTo(0, -0.045, 0.07, -0.03); s.lineTo(0.07, -0.045); s.quadraticCurveTo(0, -0.06, -0.07, -0.045); }, mouthMat);
  mouths.flat = flat;
  const sad = shapeMesh(s => { s.moveTo(-0.08, -0.07); s.quadraticCurveTo(0, 0.0, 0.08, -0.07); s.lineTo(0.07, -0.08); s.quadraticCurveTo(0, -0.02, -0.07, -0.08); }, mouthMat);
  mouths.sad = sad;
  for (const k in mouths) { mouths[k].visible = false; mouth.add(mouths[k]); }

  // волосся (фіксовані пасма) — чубчик видно з-під шапки
  const hairMat = M('hair', C.hair, { roughness: 0.7 });
  const tufts = [
    [-0.3, 0.3, 0.3, 0.75, -0.6, 0.26], [-0.16, 0.33, 0.37, 0.35, -0.35, 0.28], [0.0, 0.34, 0.39, -0.05, 0, 0.27],
    [0.15, 0.33, 0.37, -0.45, 0.35, 0.25], [0.3, 0.3, 0.3, -0.8, 0.6, 0.24], [-0.43, 0.14, 0.15, 1.1, -0.3, 0.24],
    [0.43, 0.14, 0.15, -1.1, 0.3, 0.24], [-0.45, -0.04, 0.02, 1.45, 0, 0.2], [0.45, -0.04, 0.02, -1.45, 0, 0.2],
  ];
  for (const [x, y, z, rz, ry, l] of tufts) {
    part(new THREE.ConeGeometry(0.085, l, 10), hairMat, head, [x, y, z], [1, 1, 0.55], [1.15, ry, rz + Math.PI], false);
  }
  part(S(0.49), hairMat, head, [0, 0.05, -0.07], [1.06, 0.95, 0.96]); // потилиця

  // шапка: товстий білий відворот над бровами + помаранчевий в'язаний купол
  const hatG = new THREE.Group(); hatG.position.set(0, 0.36, -0.02); hatG.rotation.x = -0.18; head.add(hatG);
  const hatMat = M('hatK', 0xffffff, { map: hatTex, roughness: 0.95 });
  part(new THREE.SphereGeometry(0.5, 40, 24, 0, Math.PI * 2, 0, Math.PI / 2), hatMat, hatG, [0, 0.06, 0], [1.06, 1.18, 1.04]);
  part(new THREE.TorusGeometry(0.47, 0.115, 16, 56), M('cuff', 0xffffff, { map: cuffTex, roughness: 0.95 }), hatG, [0, 0.03, 0], [1.06, 1.04, 1.6], [Math.PI / 2, 0, 0]);
  // помпон — бугриста сфера (детермінований шум)
  const pom = new THREE.IcosahedronGeometry(0.21, 5);
  const p = pom.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = 1 + 0.06 * Math.sin(v.x * 31) * Math.sin(v.y * 29) * Math.sin(v.z * 27) + 0.03 * Math.sin(v.x * 47 + v.y * 43);
    v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
  }
  pom.computeVertexNormals();
  const pomMesh = part(pom, M('pom', 0xfdfcf8, { roughness: 1 }), hatG, [0, 0.66, 0]);

  // ---------- ЕМОЦІЇ ----------
  const EMO = {
    neutral:   { mouth: 'flat',   brow: [0, -0.12],      pupil: 1.0,  lidOpen: 1.0 },
    happy:     { mouth: 'smile',  brow: [0.03, -0.22], pupil: 1.0,  lidOpen: 1.0 },
    cheer:     { mouth: 'smile',  brow: [0.05, -0.3],pupil: 1.0,  lidOpen: 1.0 },
    surprised: { mouth: 'o',      brow: [0.08, -0.2],   pupil: 0.8,  lidOpen: 1.0 },
    scared:    { mouth: 'scared', brow: [0.05, -0.35], pupil: 0.65, lidOpen: 1.0 },
    sad:       { mouth: 'sad',    brow: [-0.01, -0.4], pupil: 1.05, lidOpen: 0.75 },
    angry:     { mouth: 'flat',   brow: [-0.03, 0.45], pupil: 0.9,  lidOpen: 0.8 },
    thinking:  { mouth: 'flat',   brow: [0.04, -0.2],  pupil: 1.0,  lidOpen: 0.9, look: [0.03, 0.03] },
  };
  let emo = EMO.happy; let emoName = 'happy';
  function setEmotion(name) {
    emo = EMO[name] || EMO.neutral; emoName = name;
    for (const k in mouths) mouths[k].visible = (k === emo.mouth);
    for (const e of eyes) {
      e.brow.position.y = 0.2 + emo.brow[0];
      e.brow.rotation.z = Math.PI / 2 + (0.12 + emo.brow[1]) * e.side;
      e.pupilG.scale.set(emo.pupil, emo.pupil, 1);
    }
  }
  setEmotion(opts.emotion || 'happy');
  function lookAt(x = 0, y = 0) { for (const e of eyes) e.pupilG.position.set(x, y, 0); }

  // ---------- АНІМАЦІЯ ----------
  const rest = () => {
    hips.position.set(0, 0.78, 0); hips.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0); neck.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    for (const l of legs) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }
    for (const a of arms) { a.sh.rotation.set(0, 0, 0.2 * a.side); a.elbow.rotation.set(-0.15, 0, 0); }
  };
  function update(t, action = 'idle', k = 1) {
    rest();
    const s = Math.sin, c = Math.cos;
    // кліпання (детерміноване)
    const bl = (t % 3.7) < 0.12 ? 1 - Math.abs(((t % 3.7) - 0.06) / 0.06) : 0;
    const open = Math.max(0, emo.lidOpen - bl);
    for (const e of eyes) e.lid.rotation.x = -1.6 + (1 - open) * 3.17;
    pomMesh.position.x = 0.02 * s(t * 3);
    const breathe = 0.012 * s(t * 2);
    torso.scale.set(1 + breathe * 0.5, 1 + breathe, 1);
    if (emo.look) lookAt(...emo.look); else lookAt(0.012 * s(t * 0.7), 0);

    if (action === 'idle') {
      hips.rotation.z = 0.02 * s(t * 1.3); head.rotation.z = 0.04 * s(t * 1.1); head.rotation.y = 0.08 * s(t * 0.6);
    } else if (action === 'walk' || action === 'run') {
      const f = action === 'run' ? 11 : 6.5, amp = action === 'run' ? 0.85 : 0.5;
      const ph = t * f;
      hips.position.y = 0.78 + Math.abs(s(ph)) * (action === 'run' ? 0.08 : 0.04);
      hips.rotation.y = 0.08 * s(ph);
      torso.rotation.x = action === 'run' ? 0.25 : 0.06;
      legs[0].hip.rotation.x = amp * s(ph); legs[1].hip.rotation.x = -amp * s(ph);
      legs[0].knee.rotation.x = Math.max(0, -s(ph)) * amp * 1.2; legs[1].knee.rotation.x = Math.max(0, s(ph)) * amp * 1.2;
      arms[0].sh.rotation.x = -amp * s(ph); arms[1].sh.rotation.x = amp * s(ph);
      for (const a of arms) a.elbow.rotation.x = action === 'run' ? -1.2 : -0.4;
      head.rotation.x = action === 'run' ? -0.15 : 0;
    } else if (action === 'wave') {
      const a = arms[1]; a.sh.rotation.z = 2.5; a.elbow.rotation.z = 0.3 + 0.4 * s(t * 9); a.elbow.rotation.x = 0;
      head.rotation.z = -0.1; hips.rotation.z = 0.03 * s(t * 2);
    } else if (action === 'point') {
      const a = arms[1]; a.sh.rotation.z = 1.4; a.sh.rotation.y = -0.3; a.elbow.rotation.x = 0; head.rotation.y = 0.3;
    } else if (action === 'shiver') {
      const j = s(t * 55) * 0.025;
      hips.position.x = j; head.rotation.z = j * 2; torso.rotation.x = 0.15;
      for (const a of arms) { a.sh.rotation.z = -0.55 * a.side; a.sh.rotation.x = -0.7; a.elbow.rotation.x = -1.9; a.elbow.rotation.y = 0.6 * a.side; }
    } else if (action === 'panic') {
      hips.position.y = 0.78 + Math.abs(s(t * 14)) * 0.05;
      for (const a of arms) { a.sh.rotation.z = (2.4 + 0.4 * s(t * 16 + a.side)) * a.side; a.elbow.rotation.x = -0.4; }
      head.rotation.y = 0.35 * s(t * 7);
    } else if (action === 'cheer') {
      hips.position.y = 0.78 + Math.max(0, s(t * 8)) * 0.12;
      for (const a of arms) { a.sh.rotation.z = 2.7 * a.side; a.elbow.rotation.x = -0.2; }
    } else if (action === 'think') {
      const a = arms[1]; a.sh.rotation.x = -1.4; a.sh.rotation.z = 0.2; a.elbow.rotation.x = -2.1; a.elbow.rotation.y = 0.4;
      head.rotation.z = 0.12; head.rotation.x = -0.08;
    }
  }
  update(0, 'idle');

  return { group, head, setEmotion, lookAt, update, get emotion() { return emoName; }, version: MAX_VERSION, height: 2.85 };
}
