// Радіо в авто «Радіо Сніжногірськ»: новорічні мелодії (власні аранжування народних/класичних колядок
// і записи CC0 з Freesound) та короткі вставки ді-джея між піснями.
// Гучність — 30 % (повзунок у паузі); поза авто радіо стихає й ставиться на паузу з того ж місця.
const SONGS = [
  { f: 'shchedryk', name: 'Щедрик (М. Леонтович)' },
  { f: 'jingle_bells', name: 'Jingle Bells' },
  { f: 'deck_the_halls', name: 'Deck the Halls' },
  { f: 'we_wish_you', name: 'We Wish You a Merry Christmas' },
  { f: 'jingle_remix', name: 'Winter Melody — Jingle Bells Remix' },
  { f: 'joy_music_box', name: 'Joy to the World (музична скринька)' },
  { f: 'wish_snow_globe', name: 'We Wish You… (снігова куля)' },
  { f: 'wish_music_box', name: 'We Wish You… (музична скринька)' },
  { f: 'winter_melody', name: 'Зимова мелодія' },
  { f: 'winter_groove', name: 'Зимовий ґрув' },
];
const DJ = ['dj1', 'dj2', 'dj3', 'dj4', 'dj5', 'dj6', 'dj7'];

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class CarRadio {
  constructor(audio) {
    this.audio = audio;
    this.order = shuffle(SONGS.map((_, i) => i));
    // Щедрик — першим, щоб одразу було чути, що це святкове радіо
    this.order.splice(this.order.indexOf(0), 1); this.order.unshift(0);
    this.k = 0;
    this.dj = shuffle(DJ.slice()); this.dk = 0;
    this.on = true;
    this.active = false;
    this.el = null;
    this.vol = 0.3;
    this.onTrack = null;
    this.item = null; // поточний файл { f, name, dj }
    // пісні, додані гравцем у попередній версії, більше не потрібні
    try { indexedDB.deleteDatabase('santa-radio'); } catch (e) { }
  }

  get count() { return SONGS.length; }

  ensureEl() {
    if (this.el) return;
    const a = this.audio;
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.setAttribute('playsinline', '');
    this.el.addEventListener('ended', () => this.advance());
    this.el.addEventListener('error', () => { clearTimeout(this.et); this.et = setTimeout(() => this.advance(true), 1500); });
    // через WebAudio: на iPhone властивість volume не працює, а так голоси ще й приглушують радіо
    if (a.ctx) {
      try {
        const src = a.ctx.createMediaElementSource(this.el);
        this.gain = a.ctx.createGain(); this.gain.gain.value = 0;
        src.connect(this.gain); this.gain.connect(a.duck);
      } catch (e) { this.gain = null; }
    }
  }

  setItem(it) {
    this.item = it;
    this.el.src = 'assets/radio/' + it.f + '.mp3';
    if (!it.dj) this.onTrack && this.onTrack(it.name);
  }
  song() { const s = SONGS[this.order[this.k % this.order.length]]; return { f: s.f, name: s.name }; }

  // наступний файл: після пісні інколи — вставка ді-джея
  advance(skipDj = false) {
    if (!this.el) return;
    if (this.item && !this.item.dj) {
      this.k++;
      if (!skipDj && Math.random() < 0.45) { this.setItem({ f: this.dj[this.dk++ % this.dj.length], dj: true }); this.play(); return; }
    }
    this.setItem(this.song());
    this.play();
  }
  play() { if (this.active) { const p = this.el.play(); if (p && p.catch) p.catch(() => { }); } }

  setVol(v, tc = 0.4) {
    if (this.gain) this.gain.gain.setTargetAtTime(v, this.audio.ctx.currentTime, tc);
    else if (this.el) this.el.volume = Math.min(1, v);
  }
  setLevel(v) { this.vol = v; if (this.active) this.setVol(v, 0.1); }

  // викликати щокадру: inCar — гравець у авто
  update(inCar) {
    const want = inCar && this.on && this.vol > 0.001 && this.audio.ready;
    if (want === this.active) return;
    this.active = want;
    if (want) {
      this.ensureEl();
      if (!this.item) this.setItem(this.song());
      this.setVol(this.vol, 0.5);
      this.play();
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

  // кнопка 📻 / B — наступна пісня (без ді-джея)
  next() {
    if (!this.el) { this.k++; this.item = null; return; }
    if (this.item && !this.item.dj) this.k++;
    this.setItem(this.song());
    this.play();
  }

  toggle() { this.on = !this.on; return this.on; }
}
