// Радіо в авто: грає пісні, які гравець сам додав зі свого пристрою (зберігаються в IndexedDB браузера).
// Гучність — 30 %; поза авто радіо стихає й ставиться на паузу з того ж місця.
const DB = 'santa-radio', STORE = 'tracks';

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx(db, mode, fn) {
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE);
    const out = fn(s);
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}

export class CarRadio {
  constructor(audio) {
    this.audio = audio;
    this.tracks = []; // { id, name, blob }
    this.i = 0;
    this.on = true;
    this.active = false;
    this.el = null;
    this.vol = 0.3;
    this.onTrack = null;
    this.ready = this.load();
  }

  async load() {
    try {
      this.db = await openDB();
      const all = await tx(this.db, 'readonly', (s) => s.getAll());
      this.tracks = (all || []).sort((a, b) => a.id - b.id);
      this.i = Math.floor(Math.random() * Math.max(1, this.tracks.length));
    } catch (e) { this.tracks = []; }
  }

  get count() { return this.tracks.length; }

  // вибір файлів (викликати з обробника кліку)
  pick() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'audio/*'; inp.multiple = true;
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const files = [...(inp.files || [])];
        inp.remove();
        let n = 0;
        for (const f of files) {
          const rec = { name: f.name.replace(/\.[^.]+$/, '').replace(/^y2mate\.com\s*-\s*/i, '').replace(/_/g, ' ').trim(), blob: f };
          try { if (this.db) rec.id = await tx(this.db, 'readwrite', (s) => s.add(rec)); } catch (e) { }
          if (rec.id === undefined) rec.id = Date.now() + n;
          this.tracks.push(rec); n++;
        }
        resolve(n);
      }, { once: true });
      inp.click();
    });
  }

  async clear() {
    this.stop();
    this.tracks = [];
    try { if (this.db) await tx(this.db, 'readwrite', (s) => s.clear()); } catch (e) { }
  }

  ensureEl() {
    if (this.el) return;
    const a = this.audio;
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.setAttribute('playsinline', '');
    this.el.addEventListener('ended', () => this.next());
    this.el.addEventListener('error', () => { if (this.tracks.length > 1) this.next(); });
    // через WebAudio: на iPhone властивість volume не працює, а так голоси ще й приглушують радіо
    if (a.ctx) {
      try {
        const src = a.ctx.createMediaElementSource(this.el);
        this.gain = a.ctx.createGain(); this.gain.gain.value = 0;
        src.connect(this.gain); this.gain.connect(a.duck);
      } catch (e) { this.gain = null; }
    }
  }

  load_(k) {
    const t = this.tracks[k];
    if (!t) return;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(t.blob);
    this.el.src = this.url;
    this.cur = k;
    this.onTrack && this.onTrack(t.name);
  }

  setVol(v, tc = 0.4) {
    if (this.gain) this.gain.gain.setTargetAtTime(v, this.audio.ctx.currentTime, tc);
    else if (this.el) this.el.volume = v;
  }

  // викликати щокадру: inCar — гравець у авто
  update(inCar) {
    const want = inCar && this.on && this.tracks.length > 0 && this.audio.ready;
    if (want === this.active) return;
    this.active = want;
    if (want) {
      this.ensureEl();
      if (this.cur !== this.i || !this.el.src) this.load_(this.i);
      this.setVol(this.vol, 0.5);
      const p = this.el.play(); if (p && p.catch) p.catch(() => { });
      this.audio.radioOn = true;
    } else this.stop();
  }

  stop() {
    this.audio.radioOn = false;
    if (!this.el) return;
    this.setVol(0, 0.15);
    const el = this.el;
    clearTimeout(this.pt);
    this.pt = setTimeout(() => { if (!this.active) el.pause(); }, 500);
    this.active = false;
  }

  next() {
    if (!this.tracks.length) return;
    this.i = (this.cur === undefined ? this.i : this.cur + 1) % this.tracks.length;
    if (!this.el) return;
    this.load_(this.i);
    if (this.active) { const p = this.el.play(); if (p && p.catch) p.catch(() => { }); }
  }

  toggle() { this.on = !this.on; return this.on; }
}
