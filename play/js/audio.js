// Synthesized sound: every effect is generated with Web Audio, so there are no audio assets to
// license or download. Notes come from a pentatonic scale, so everything sounds in key.

const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.musicTimer = null;
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.sfx = this.ctx.createGain();
      this.sfx.gain.value = 0.55;
      this.sfx.connect(this.master);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0.16;
      this.reverb = this.ctx.createConvolver();
      this.reverb.buffer = this._impulse(2.6);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.55;
      this.music.connect(this.reverb);
      this.reverb.connect(wet);
      wet.connect(this.master);
      this.music.connect(this.master);
      this.sfxVerb = this.ctx.createGain();
      this.sfxVerb.gain.value = 0.18;
      this.sfx.connect(this.sfxVerb);
      this.sfxVerb.connect(this.reverb);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.musicOn) this._startMusic();
  }

  setSfx(on) {
    this.sfxOn = on;
  }

  setMusic(on) {
    this.musicOn = on;
    if (on && this.ctx) this._startMusic();
    else this._stopMusic();
  }

  suspend() {
    this._stopMusic();
    this.ctx?.suspend();
  }

  resume() {
    if (!this.ctx) return;
    this.ctx.resume();
    if (this.musicOn) this._startMusic();
  }

  _impulse(sec) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * sec);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  _tone(freq, { type = 'sine', dur = 0.25, gain = 0.4, attack = 0.005, when = 0, slide = 0, dest } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _noise({ dur = 0.25, gain = 0.2, freq = 1200, q = 1, when = 0, sweep = 1 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfx);
    src.start(t);
  }

  play(name, arg) {
    if (!this.sfxOn || !this.ctx) return;
    switch (name) {
      case 'tap':
        this._tone(520, { dur: 0.09, gain: 0.25, slide: 1.4 });
        break;
      case 'swim':
        this._noise({ dur: 0.32, gain: 0.16, freq: 700, q: 0.8, sweep: 2.4 });
        break;
      case 'splash':
        this._noise({ dur: 0.22, gain: 0.14, freq: 2400, q: 0.6, sweep: 0.5 });
        break;
      case 'bump':
        this._tone(150, { type: 'triangle', dur: 0.14, gain: 0.35, slide: 0.6 });
        break;
      case 'deposit': {
        const i = Math.min(PENTA.length - 1, 4 + (arg || 0));
        this._tone(PENTA[i], { dur: 0.35, gain: 0.3 });
        this._tone(PENTA[i] * 2, { dur: 0.2, gain: 0.06 });
        break;
      }
      case 'hold':
        this._tone(PENTA[1], { type: 'triangle', dur: 0.25, gain: 0.22 });
        break;
      case 'bowlDone':
        [5, 7, 8, 10].forEach((n, k) => this._tone(PENTA[n], { dur: 0.4, gain: 0.22, when: k * 0.07 }));
        break;
      case 'ice':
        this._tone(1900, { dur: 0.12, gain: 0.12 });
        this._tone(2650, { dur: 0.09, gain: 0.08, when: 0.03 });
        break;
      case 'thaw':
        this._noise({ dur: 0.3, gain: 0.12, freq: 3200, q: 2, sweep: 0.6 });
        this._tone(1320, { dur: 0.25, gain: 0.08, when: 0.05 });
        break;
      case 'reveal':
        this._tone(PENTA[7], { dur: 0.18, gain: 0.12 });
        this._tone(PENTA[9], { dur: 0.22, gain: 0.1, when: 0.06 });
        break;
      case 'warn':
        this._tone(PENTA[2] / 2, { type: 'triangle', dur: 0.3, gain: 0.2 });
        break;
      case 'win':
        [0, 2, 4, 5, 7, 9, 10].forEach((n, k) => this._tone(PENTA[n], { dur: 0.5, gain: 0.22, when: k * 0.09 }));
        this._tone(PENTA[5] / 2, { type: 'triangle', dur: 1.2, gain: 0.15, when: 0.55 });
        break;
      case 'fail':
        [4, 2, 0].forEach((n, k) => this._tone(PENTA[n] / 2, { type: 'triangle', dur: 0.4, gain: 0.25, when: k * 0.16 }));
        break;
      case 'click':
        this._tone(880, { dur: 0.05, gain: 0.12 });
        break;
      case 'coin':
        this._tone(1318, { dur: 0.12, gain: 0.12 });
        this._tone(1760, { dur: 0.2, gain: 0.12, when: 0.07 });
        break;
      case 'tick':
        this._tone(arg ? 1480 : 1175, { dur: 0.06, gain: 0.12 });
        break;
      case 'penalty':
        this._tone(220, { type: 'triangle', dur: 0.18, gain: 0.3, slide: 0.7 });
        break;
      case 'timeup':
        [6, 4, 2].forEach((n, k) => this._tone(PENTA[n], { type: 'triangle', dur: 0.22, gain: 0.22, when: k * 0.1 }));
        break;
      case 'spin':
        this._noise({ dur: 0.18, gain: 0.07, freq: 1800, q: 3, sweep: 1.6 });
        break;
      case 'combo': {
        const i = Math.min(PENTA.length - 3, 5 + (arg || 0));
        [0, 2].forEach((d, k) => this._tone(PENTA[i + d], { dur: 0.22, gain: 0.16, when: k * 0.06 }));
        break;
      }
      case 'booster':
        [3, 5, 7].forEach((n, k) => this._tone(PENTA[n], { dur: 0.25, gain: 0.16, when: k * 0.05 }));
        break;
    }
  }

  _startMusic() {
    if (this.musicTimer || !this.ctx) return;
    let step = 0;
    const tick = () => {
      if (!this.musicOn || !this.ctx) return;
      const root = [0, 3, 4, 1][Math.floor(step / 4) % 4];
      const n = root + [0, 2, 4, 5, 7][Math.floor(Math.random() * 5)];
      const f = PENTA[Math.min(PENTA.length - 1, n)] / 2;
      this._tone(f, { type: 'sine', dur: 3.2, gain: 0.5, attack: 0.04, dest: this.music });
      if (step % 4 === 0) this._tone(PENTA[root] / 4, { type: 'triangle', dur: 5, gain: 0.35, attack: 0.6, dest: this.music });
      if (Math.random() < 0.35) this._tone(f * 2, { type: 'sine', dur: 2, gain: 0.18, attack: 0.02, when: 0.45, dest: this.music });
      step++;
      this.musicTimer = setTimeout(tick, 1300 + Math.random() * 1400);
    };
    this.musicTimer = setTimeout(tick, 400);
  }

  _stopMusic() {
    clearTimeout(this.musicTimer);
    this.musicTimer = null;
  }
}

export const sound = new Sound();
