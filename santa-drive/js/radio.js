// Рація поліції: черга повідомлень, панель на екрані, звук ефіру
export class Radio {
  constructor(ui, audio) {
    this.ui = ui; this.audio = audio;
    this.q = [];
    this.cur = null;
    this.t = 0;
    this.gap = 0;
    this.hideT = 0;
    this.log = [];
  }
  push(who, text, important = false) {
    if (important) this.q = this.q.filter((m) => m.important);
    while (this.q.length > 3) this.q.shift();
    this.q.push({ who, text, important });
    this.log.push({ who, text });
    if (this.log.length > 30) this.log.shift();
  }
  update(dt) {
    if (this.cur) {
      this.t -= dt;
      if (this.t > 0) return;
      this.cur = null; this.gap = 0.45; this.hideT = 1.2;
    }
    if (this.gap > 0) this.gap -= dt;
    if (!this.q.length || this.gap > 0) {
      if (this.hideT > 0) { this.hideT -= dt; if (this.hideT <= 0) this.ui.radio(null); }
      return;
    }
    const m = this.cur = this.q.shift();
    const disp = m.who === 'Диспетчер';
    const dur = this.audio.radio(m.text, { pitch: disp ? 1.15 : 0.8, disp }) || 0.9 + m.text.length * 0.058;
    this.t = Math.max(2.4, dur + 0.5);
    this.ui.radio(m.who, m.text, disp);
  }
}
