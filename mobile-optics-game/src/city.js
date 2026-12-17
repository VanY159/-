// Генерація міста без квадратної сітки: кільцева розв'язка в центрі, хвилястий бульвар, вигнуті проспекти,
// криві вулиці й провулки, річка з мостами, села на околицях. Лише дані — без three.js.
// Система координат: x — схід, z — південь (як у грі). Кути: th = atan2(z, x).

export function genCity(rnd) {
  const sr = (a, b) => a + rnd() * (b - a);
  const D2R = Math.PI / 180;
  const polar = (r, th) => [Math.cos(th) * r, Math.sin(th) * r];

  // ---------------------------------------------------------------- геометрія ліній
  function resample(pts, step = 3, closed = false) {
    const P = closed ? [...pts, pts[0]] : pts, out = [P[0]];
    let carry = 0;
    for (let k = 1; k < P.length; k++) {
      const [x0, z0] = P[k - 1], [x1, z1] = P[k], L = Math.hypot(x1 - x0, z1 - z0);
      let d = step - carry;
      while (d <= L) { out.push([x0 + (x1 - x0) * d / L, z0 + (z1 - z0) * d / L]); d += step; }
      carry = L - (d - step);
    }
    const last = P[P.length - 1], pl = out[out.length - 1];
    if (Math.hypot(last[0] - pl[0], last[1] - pl[1]) > 0.5) out.push([last[0], last[1]]);
    if (closed) out[out.length - 1] = [out[0][0], out[0][1]];
    return out;
  }
  function measure(pts) { const c = [0]; for (let k = 1; k < pts.length; k++) c.push(c[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); return c; }
  function at(line, s) {   // точка й напрямок на лінії за відстанню s
    const { pts, cum } = line; s = Math.max(0, Math.min(cum[cum.length - 1], s));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const L = cum[hi] - cum[lo] || 1, t = (s - cum[lo]) / L, [x0, z0] = pts[lo], [x1, z1] = pts[hi];
    const dx = (x1 - x0) / L, dz = (z1 - z0) / L;
    return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, dx, dz };
  }
  const polarCurve = (fn, t0, t1, n) => { const o = []; for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n, [r, th] = fn(t); o.push(polar(r, th)); } return o; };
  const bez = (a, b, c, d, n = 40) => { const o = []; for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; o.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]); } return o; };

  // ---------------------------------------------------------------- вулиці (сирі лінії)
  const RAW = [];
  const road = (pts, w, type, name, closed = false) => RAW.push({ pts: resample(pts, 3, closed), w, type, name, closed });
  const RB = 26;   // радіус кільця на площі
  road(polarCurve(t => [RB, t], 0, Math.PI * 2, 64).slice(0, -1), 10, 'asph', 'Кільце на площі', true);
  const ringR = th => 122 + 15 * Math.sin(2 * th + 0.6) + 8 * Math.sin(3 * th + 1.9);
  road(polarCurve(t => [ringR(t), t], 0, Math.PI * 2, 160).slice(0, -1), 12, 'asph', 'Бульвар', true);
  // проспекти від площі на околиці (злегка вигнуті)
  const RAD = [-95, -28, 22, 88, 148, 212].map(a => a * D2R), BEND = [0.16, -0.12, 0.14, -0.18, 0.12, -0.15], REND = 262;
  const radTh = (k, t) => RAD[k] + BEND[k] * Math.sin(Math.PI * t) + BEND[k] * 0.35 * Math.sin(Math.PI * 2 * t);
  RAD.forEach((_, k) => road(polarCurve(t => [RB - 4 + t * (REND - RB + 4), radTh(k, t)], 0, 1, 90), 11, 'asph', ['Північний проспект', 'Вишнева вулиця', 'Соборна вулиця', 'Південний проспект', 'Річкова вулиця', 'Заводська вулиця'][k]));
  const radPt = (k, r) => { const t = (r - RB + 4) / (REND - RB + 4); return polar(r, radTh(k, t)); };
  // зовнішні дуги
  const outR = th => 202 + 12 * Math.sin(3 * th + 0.3);
  for (const [a0, a1, nm] of [[-118, -8, 'Лісова вулиця'], [58, 178, 'Садова вулиця'], [190, 238, 'Польова вулиця']]) road(polarCurve(t => [outR(t), t], a0 * D2R, a1 * D2R, 60), 9, 'asph', nm);
  // вигнуті вулиці між бульваром і дугами
  [-61, -3, 55, 118, 180, 240].forEach((a, k) => {
    const th = a * D2R, w = k % 2 ? 0.1 : -0.1;
    road(polarCurve(t => [112 + t * 102, th + w * Math.sin(Math.PI * 2 * t) + (k % 3 - 1) * 0.05 * t], 0, 1, 40), 8.5, 'asph', ['Кленова', 'Тиха', 'Липова', 'Шкільна', 'Ярова', 'Затишна'][k] + ' вулиця');
  });
  // старе місто: провулки півколами всередині бульвару
  road(polarCurve(t => [72 + 6 * Math.sin(t * 3), t], -158 * D2R, -36 * D2R, 40), 8, 'asph', 'Старий провулок');
  road(polarCurve(t => [68 + 5 * Math.sin(t * 2), t], 38 * D2R, 136 * D2R, 40), 8, 'asph', 'Кривий провулок');
  // села: ґрунтові провулки збоку від проспектів
  const VIL = [[1, 'с. Вишневе', 1], [2, 'с. Березівка', -1], [4, 'с. Заріччя', 1], [5, 'с. Соснівка', -1], [0, 'с. Дубки', -1]];
  const villages = [];
  for (const [k, name, side] of VIL) {
    const r0 = 244, p = radPt(k, r0), q = radPt(k, r0 + 3), dx = (q[0] - p[0]) / 3, dz = (q[1] - p[1]) / 3;
    const nx = -dz * side, nz = dx * side;
    const e = [p[0] + nx * 62 + dx * 6, p[1] + nz * 62 + dz * 6];
    road(bez([p[0] - nx * 4, p[1] - nz * 4], [p[0] + nx * 22 - dx * 8, p[1] + nz * 22 - dz * 8], [e[0] - nx * 18 - dx * 10, e[1] - nz * 18 - dz * 10], e, 24), 7, 'dirt', name);
    villages.push({ name, k, x: p[0] + nx * 22, z: p[1] + nz * 22, r0 });
  }

  // ---------------------------------------------------------------- річка (з мостами там, де її перетинають вулиці)
  const river = { pts: resample(bez([-285, -60], [-120, 60], [20, 100], [262, 130], 80), 4), w: 15 };
  river.cum = measure(river.pts);

  // ---------------------------------------------------------------- граф: перетини → вузли → ребра
  RAW.forEach(r => { r.cum = measure(r.pts); });
  const hits = [];   // {r, s, x, z}
  const segX = (a, b, c, d) => {
    const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
  };
  for (let i = 0; i < RAW.length; i++) for (let j = i + 1; j < RAW.length; j++) {
    const A = RAW[i], B = RAW[j];
    for (let a = 1; a < A.pts.length; a++) {
      const a0 = A.pts[a - 1], a1 = A.pts[a];
      for (let b = 1; b < B.pts.length; b++) {
        const b0 = B.pts[b - 1], b1 = B.pts[b];
        if (Math.max(a0[0], a1[0]) < Math.min(b0[0], b1[0]) || Math.max(b0[0], b1[0]) < Math.min(a0[0], a1[0]) || Math.max(a0[1], a1[1]) < Math.min(b0[1], b1[1]) || Math.max(b0[1], b1[1]) < Math.min(a0[1], a1[1])) continue;
        const h = segX(a0, a1, b0, b1); if (!h) continue;
        const x = a0[0] + (a1[0] - a0[0]) * h[0], z = a0[1] + (a1[1] - a0[1]) * h[0];
        hits.push({ r: i, s: A.cum[a - 1] + (A.cum[a] - A.cum[a - 1]) * h[0], x, z }, { r: j, s: B.cum[b - 1] + (B.cum[b] - B.cum[b - 1]) * h[1], x, z });
      }
    }
  }
  // кластери перетинів (≤ 7 м) — один вузол
  const nodes = [];
  for (const h of hits) {
    let n = nodes.find(n => Math.hypot(n.x - h.x, n.z - h.z) < 7);
    if (!n) { n = { id: nodes.length, x: h.x, z: h.z, edges: [], k: 0 }; nodes.push(n); }
    h.n = n;
  }
  const edges = [];
  const sub = (r, s0, s1) => {   // частина лінії між s0 і s1
    const o = [at(r, s0)].map(p => [p.x, p.z]);
    for (let k = 0; k < r.pts.length; k++) if (r.cum[k] > s0 && r.cum[k] < s1) o.push(r.pts[k]);
    const e = at(r, s1); o.push([e.x, e.z]); return o;
  };
  RAW.forEach((r, ri) => {
    const L = r.cum[r.cum.length - 1];
    const cuts = hits.filter(h => h.r === ri).sort((a, b) => a.s - b.s);
    // злити близькі розрізи одного вузла
    const C = []; for (const h of cuts) if (!C.length || C[C.length - 1].n !== h.n || h.s - C[C.length - 1].s > 12) C.push(h);
    const mk = (pts, a, b) => {
      if (pts.length < 2) return;
      if (a) { pts[0] = [a.x, a.z]; } if (b) { pts[pts.length - 1] = [b.x, b.z]; }
      const e = { id: edges.length, pts: resample(pts, 3), w: r.w, type: r.type, name: r.name, a: a ? a.id : -1, b: b ? b.id : -1 };
      e.cum = measure(e.pts); e.len = e.cum[e.cum.length - 1];
      if (e.len < 4) return;
      edges.push(e); if (a) a.edges.push(e.id); if (b) b.edges.push(e.id);
    };
    if (r.closed) {
      if (!C.length) { mk(r.pts.slice(), null, null); return; }
      for (let k = 0; k < C.length; k++) {
        const c0 = C[k], c1 = C[(k + 1) % C.length];
        let pts;
        if (k + 1 < C.length) pts = sub(r, c0.s, c1.s);
        else pts = [...sub(r, c0.s, L), ...sub(r, 0, c1.s).slice(1)];
        mk(pts, c0.n, c1.n);
      }
      return;
    }
    // відкриті: «хвости» коротші за 14 м від краю до першого вузла — відрізаємо
    const ends = [{ s: 0, n: null }, ...C, { s: L, n: null }];
    for (let k = 0; k < ends.length - 1; k++) {
      const e0 = ends[k], e1 = ends[k + 1];
      if ((!e0.n && e1.s - e0.s < 14) || (!e1.n && e1.s - e0.s < 14)) continue;
      let a = e0.n, b = e1.n;
      if (!a) { const p = at(r, e0.s); a = { id: nodes.length, x: p.x, z: p.z, edges: [], k: 0, end: 1 }; nodes.push(a); }
      if (!b) { const p = at(r, e1.s); b = { id: nodes.length, x: p.x, z: p.z, edges: [], k: 0, end: 1 }; nodes.push(b); }
      mk(sub(r, e0.s, e1.s), a, b);
    }
  });
  edges.forEach(e => { e.line = { pts: e.pts, cum: e.cum }; });
  // світлофори — на перехрестях бульвару з проспектами
  for (const n of nodes) {
    const names = new Set(n.edges.map(i => edges[i].name));
    if (n.edges.length >= 4 && names.has('Бульвар')) n.light = 1;
  }

  // ---------------------------------------------------------------- растр «тут не можна будувати» (1 м) для розміщення будинків і ділянок
  const NBH = 300, NBN = NBH * 2, NB = new Uint8Array(NBN * NBN);
  const nbI = (x, z) => { const i = Math.floor(x + NBH), j = Math.floor(z + NBH); return i < 0 || j < 0 || i >= NBN || j >= NBN ? -1 : j * NBN + i; };
  const stamp = (x, z, r) => { for (let a = Math.floor(x - r); a <= x + r; a++) for (let b = Math.floor(z - r); b <= z + r; b++) if ((a - x) ** 2 + (b - z) ** 2 <= r * r) { const id = nbI(a, b); if (id >= 0) NB[id] = 1; } };
  for (const e of edges) for (let s = 0; s <= e.len; s += 1.5) { const p = at(e.line, s); stamp(p.x, p.z, e.w / 2 + 3.2); }
  for (let s = 0; s <= river.cum[river.cum.length - 1]; s += 2) { const p = at(river, s); stamp(p.x, p.z, river.w / 2 + 3); }
  stamp(0, 0, RB + 6);
  const obbPts = (x, z, w, d, ry, m = 0) => { const o = [], c = Math.cos(ry), sn = Math.sin(ry); for (let a = -w / 2 - m; a <= w / 2 + m + 0.01; a += 1) for (let b = -d / 2 - m; b <= d / 2 + m + 0.01; b += 1) o.push([x + a * c + b * sn, z - a * sn + b * c]); return o; };
  const free = (x, z, w, d, ry) => obbPts(x, z, w, d, ry).every(([a, b]) => { const id = nbI(a, b); return id >= 0 && !NB[id]; });
  const occupy = (x, z, w, d, ry, m = 1) => obbPts(x, z, w, d, ry, m).forEach(([a, b]) => { const id = nbI(a, b); if (id >= 0) NB[id] = 1; });

  // ---------------------------------------------------------------- особливі місця (ділянки 40×40, передом до вулиці)
  const edgeByName = n => edges.filter(e => e.name === n).sort((a, b) => b.len - a.len);
  const places = [];
  function tryPlace(kind, e, f, sd, size) {
    const p = at(e.line, e.len * f), nx = -p.dz * sd, nz = p.dx * sd, off = e.w / 2 + 3.8 + size / 2;
    const x = p.x + nx * off, z = p.z + nz * off, ry = Math.atan2(-nx, -nz);   // перед (+z ділянки) дивиться на вулицю
    if (Math.hypot(x, z) > 272) return null;
    if (!free(x, z, size, size, ry)) return null;
    occupy(x, z, size, size, ry, 1.5);
    const pl = { k: kind, x, z, ry, size, ax: p.x + nx * (e.w / 2 + 1), az: p.z + nz * (e.w / 2 + 1), rx: p.x, rz: p.z, rh: Math.atan2(p.dx, p.dz), edge: e.id, w: e.w };
    places.push(pl); return pl;
  }
  function placeOn(kind, roadName, frac, side, size = 38, rr = [0, 300]) {
    for (const e of edgeByName(roadName)) for (let q = 0; q < 14; q++) {
      const f = Math.min(0.9, Math.max(0.1, frac + (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.06));
      for (const sd of [side, -side]) { const pl = tryPlace(kind, e, f, sd, size); if (pl) return pl; }
    }
    // запасний варіант: будь-яка асфальтована вулиця в потрібному поясі міста
    const cand = edges.filter(e => e.type === 'asph' && e.len > 50 && e.name !== 'Кільце на площі');
    for (let q = 0; q < 300; q++) {
      const e = cand[Math.floor(rnd() * cand.length)], f = sr(0.15, 0.85), m = at(e.line, e.len * f), R = Math.hypot(m.x, m.z);
      if (R < rr[0] || R > rr[1]) continue;
      const pl = tryPlace(kind, e, f, rnd() < 0.5 ? 1 : -1, size); if (pl) return pl;
    }
    return null;
  }
  placeOn('hq', 'Соборна вулиця', 0.35, 1, 38, [40, 150]);
  placeOn('wash', 'Бульвар', 0.08, -1, 38, [60, 200]);
  placeOn('park', 'Північний проспект', 0.25, 1);
  placeOn('park2', 'Бульвар', 0.55, -1);
  placeOn('market', 'Південний проспект', 0.22, -1);
  placeOn('hospital', 'Бульвар', 0.75, -1, 38, [50, 200]);
  placeOn('church', 'Старий провулок', 0.5, -1);
  placeOn('school', 'Шкільна вулиця', 0.5, 1, 38, [60, 220]);
  placeOn('stadium', 'Лісова вулиця', 0.35, 1);
  placeOn('gas', 'Вишнева вулиця', 0.72, 1);
  placeOn('factory', 'Заводська вулиця', 0.68, 1);
  placeOn('farm', 'Південний проспект', 0.93, 1, 38, [205, 275]);
  placeOn('mill', 'Річкова вулиця', 0.93, -1, 38, [205, 275]);
  placeOn('forest', 'Північний проспект', 0.93, -1, 38, [205, 275]);
  placeOn('lake', 'Садова вулиця', 0.2, 1, 38, [180, 275]);
  places.push({ k: 'square', x: 0, z: 0, ry: 0, size: 2 * (RB - 5), ax: 0, az: RB + 4, rx: 0, rz: RB, rh: Math.PI / 2 });

  // ---------------------------------------------------------------- райони (для клієнтів, гарячих зон і доставок)
  const zones = [];
  const DN = ['Центр', 'Набережна', 'Старе місто', 'Соборний', 'Південний', 'Заводський', 'Північний', 'Кленовий', 'Липовий', 'Садовий', 'Ярова', 'Польовий'];
  for (let k = 0; k < 6; k++) {
    const a0 = RAD[k], a1 = k < 5 ? RAD[k + 1] : RAD[0] + Math.PI * 2, th = (a0 + a1) / 2;
    zones.push({ name: DN[k * 2], x: Math.cos(th) * 70, z: Math.sin(th) * 70, vill: false, r: 60 });
    zones.push({ name: DN[k * 2 + 1], x: Math.cos(th) * 172, z: Math.sin(th) * 172, vill: false, r: 60 });
  }
  for (const v of villages) zones.push({ name: v.name, x: v.x, z: v.z, vill: true, r: 55 });
  zones.forEach((z, k) => (z.id = k));
  const zoneAt = (x, z) => {
    for (const v of zones) if (v.vill && Math.hypot(v.x - x, v.z - z) < 60) return v.id;
    let best = 0, bd = 1e9; for (const v of zones) if (!v.vill) { const d = Math.hypot(v.x - x, v.z - z); if (d < bd) { bd = d; best = v.id; } } return best;
  };

  // ---------------------------------------------------------------- будинки вздовж вулиць (фасадом до дороги)
  const lots = [];
  const isVill = (x, z) => villages.some(v => Math.hypot(v.x - x, v.z - z) < 62) || Math.hypot(x, z) > 226;
  for (const e of edges) {
    const vill = e.type === 'dirt';
    for (const sd of [1, -1]) {
      let s = sr(2, 8);
      while (s < e.len - 4) {
        const p = at(e.line, s), nx = -p.dz * sd, nz = p.dx * sd, R = Math.hypot(p.x, p.z);
        const village = vill || isVill(p.x, p.z);
        const w = village ? sr(7, 9.5) : sr(11, 24), d = village ? sr(6.5, 8.5) : sr(10, 18);
        const off = e.w / 2 + (village ? sr(6, 9) : 4.6) + d / 2, x = p.x + nx * off, z = p.z + nz * off, ry = Math.atan2(-nx, -nz);
        if (R > 272 || Math.hypot(x, z) > 274) { s += 8; continue; }
        if (free(x, z, w, d, ry)) {
          occupy(x, z, w, d, ry, village ? 1.2 : 0.8);
          const center = Math.max(0, 1 - R / 215);
          lots.push({ x, z, w, d, ry, h: village ? 0 : 8 + center * sr(6, 26) + sr(0, 7), type: village ? 'house' : 'city', zone: zoneAt(x, z) });
          s += (village ? sr(14, 22) : w + sr(1.2, 4));
        } else s += 3;
      }
    }
  }

  // ---------------------------------------------------------------- тротуари — маршрути пішоходів
  const routes = [];
  for (const e of edges) {
    if (e.len < 22) continue;
    for (const sd of [1, -1]) {
      const off = e.w / 2 + (e.type === 'dirt' ? 1.6 : 2.3), pts = [];
      for (let s = 0; s <= e.len; s += 3) { const p = at(e.line, s); pts.push([p.x - p.dz * sd * off, p.z + p.dx * sd * off]); }
      const cut = e.a >= 0 && !nodes[e.a].end ? 3 : 0, cut2 = e.b >= 0 && !nodes[e.b].end ? 3 : 0;   // не заходити на перехрестя
      const P = pts.slice(cut, pts.length - cut2); if (P.length < 4) continue;
      const r = { pts: P, cum: measure(P), edge: e.id, side: sd };
      r.len = r.cum[r.cum.length - 1];
      const m = at(r, r.len / 2); r.zone = zoneAt(m.x, m.z); r.mx = m.x; r.mz = m.z;
      if (Math.hypot(m.x, m.z) > 275) continue;
      routes.push(r);
    }
  }

  // ---------------------------------------------------------------- ліхтарі, припарковані авто, зупинки
  const lamps = [], parked = [], stops = [];
  for (const e of edges) {
    if (e.type === 'dirt') continue;
    let k = 0;
    for (let s = 10; s < e.len - 8; s += 26) {
      const p = at(e.line, s), sd = k++ % 2 ? 1 : -1, nx = -p.dz * sd, nz = p.dx * sd, off = e.w / 2 + 2.9;
      if (Math.hypot(p.x, p.z) > 268) continue;
      lamps.push([p.x + nx * off, p.z + nz * off, Math.atan2(-nx, -nz)]);
    }
    if (e.name === 'Бульвар' || e.name === 'Кільце на площі') continue;
    for (let s = 16; s < e.len - 16; s += sr(14, 30)) {
      const p = at(e.line, s), sd = rnd() < 0.5 ? 1 : -1, nx = -p.dz * sd, nz = p.dx * sd;
      if (Math.hypot(p.x, p.z) > 225) continue;
      if (e.w >= 10 && rnd() < 0.5 && parked.length < 46) parked.push([p.x + nx * (e.w / 2 - 0.9), p.z + nz * (e.w / 2 - 0.9), Math.atan2(p.dx * sd, p.dz * sd)]);
      else if (rnd() < 0.3 && stops.length < 14) stops.push([p.x + nx * (e.w / 2 + 3.4), p.z + nz * (e.w / 2 + 3.4), Math.atan2(-nx, -nz) + Math.PI]);
    }
  }

  // ---------------------------------------------------------------- мости: де вулиця перетинає річку
  const bridges = [];
  for (const e of edges) for (let k = 1; k < e.pts.length; k++) for (let q = 1; q < river.pts.length; q++) {
    const h = segX(e.pts[k - 1], e.pts[k], river.pts[q - 1], river.pts[q]); if (!h) continue;
    const s = e.cum[k - 1] + (e.cum[k] - e.cum[k - 1]) * h[0], p = at(e.line, s);
    if (!bridges.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 10)) bridges.push({ x: p.x, z: p.z, h: Math.atan2(p.dx, p.dz), w: e.w, e: e.id, s });
  }


  // ---------------------------------------------------------------- покриття (1 м): 0 — сніг/земля, 1 — ґрунтова дорога, 2 — асфальт, 3 — тротуар/майданчик, 4 — лід річки
  const SURF = new Uint8Array(NBN * NBN);
  const paint = (x, z, r, v, over) => { for (let a = Math.floor(x - r); a <= x + r; a++) for (let b = Math.floor(z - r); b <= z + r; b++) if ((a + 0.5 - x) ** 2 + (b + 0.5 - z) ** 2 <= r * r) { const id = nbI(a, b); if (id >= 0 && (over || SURF[id] < v)) SURF[id] = v; } };
  for (let s = 0; s <= river.cum[river.cum.length - 1]; s += 2) { const p = at(river, s); paint(p.x, p.z, river.w / 2, 4, true); }
  for (const e of edges) if (e.type === 'asph') for (let s = 0; s <= e.len; s += 1.5) { const p = at(e.line, s); if (Math.hypot(p.x, p.z) < 250) paint(p.x, p.z, e.w / 2 + 4.6, 3); }
  for (const pl of places) if (['hq', 'wash', 'gas', 'market', 'hospital', 'school', 'church', 'factory'].includes(pl.k)) obbPts(pl.x, pl.z, pl.size, pl.size, pl.ry).forEach(([a, b]) => { const id = nbI(a, b); if (id >= 0 && SURF[id] !== 4) SURF[id] = 3; });
  paint(0, 0, RB - 4.5, 3, true);
  for (const e of edges) for (let s = 0; s <= e.len; s += 1) { const p = at(e.line, s); paint(p.x, p.z, e.w / 2, e.type === 'asph' ? 2 : 1, true); }
  const surf = (x, z) => { const id = nbI(x, z); return id < 0 ? 0 : SURF[id]; };

  // ---------------------------------------------------------------- дерева вздовж тротуарів і подвір'я в селах
  const trees = [], yards = [];
  const nearNode = (x, z, d) => nodes.some(n => !n.end && Math.hypot(n.x - x, n.z - z) < d);
  for (const e of edges) {
    if (e.type !== 'asph' || e.name === 'Кільце на площі') continue;
    for (const sd of [1, -1]) for (let s = sr(4, 10); s < e.len - 4; s += sr(9, 17)) {
      const p = at(e.line, s), x = p.x - p.dz * sd * (e.w / 2 + 1.3), z = p.z + p.dx * sd * (e.w / 2 + 1.3);
      if (Math.hypot(x, z) > 245 || nearNode(x, z, 13)) continue;
      let ok = true; for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1; b++) { const v = surf(x + a * 1.2, z + b * 1.2); if (v === 2 || v === 4) { ok = false; break; } }
      if (!ok || lamps.some(l => Math.hypot(l[0] - x, l[1] - z) < 3) || stops.some(l => Math.hypot(l[0] - x, l[1] - z) < 4) || places.some(pl => Math.hypot(pl.ax - x, pl.az - z) < 12)) continue;
      trees.push([x, z]);
    }
  }
  for (const l of lots) if (l.type === 'house') {
    const c = Math.cos(l.ry), sn = Math.sin(l.ry), la = sr(-2.5, 2.5), lb = -l.d / 2 - 3.6, x = l.x + la * c + lb * sn, z = l.z - la * sn + lb * c;
    if (free(x, z, 3.5, 3.5, l.ry)) { occupy(x, z, 3.5, 3.5, l.ry, 0.5); yards.push({ x, z, ry: l.ry, t: rnd() }); }
  }

  // виїзди за місто (далі — заміські дороги)
  const exits = RAD.map((_, k) => { const p = radPt(k, REND), q = radPt(k, REND - 3); const dx = (p[0] - q[0]) / 3, dz = (p[1] - q[1]) / 3, L = Math.hypot(dx, dz); return { x: p[0], z: p[1], dx: dx / L, dz: dz / L, th: Math.atan2(p[1], p[0]) }; });

  return { edges, nodes, river, places, zones, lots, routes, lamps, parked, stops, bridges, villages, exits, trees, yards, RB, at, measure, resample, surf, zoneAt, NBH };
}
