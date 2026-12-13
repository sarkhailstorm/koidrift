// Synthesized sound: every effect, the music and the pond ambience are generated with Web Audio,
// so there are no audio assets to license or download.
//
// How it is put together:
// - Everything sits in one garden-sized space: a short echo off the stones that darkens as it
//   fades, the way open air swallows high notes (two light delay lines, cheap for a phone).
// - Sounds come from where they happen: a koi on the left of the pond is heard on the left.
// - The notes are in key. Each koi dropped into a bowl plays the next note of a chord, the full
//   bowl resolves it, and bowls filled one after another climb in pitch (a streak ladder).
// - Music and pond sounds form a "bed" that dips under big rewards and is muffled behind pop-ups.
// - Water is filtered noise plus many tiny "bubble" chirps (a sine whose pitch shoots up as it
//   dies away), which is how real water sounds up close.

const PENTA = [
  261.63, 293.66, 329.63, 392.0, 440.0, // C4 D4 E4 G4 A4
  523.25, 587.33, 659.25, 783.99, 880.0, // C5 D5 E5 G5 A5
  1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0, // C6 D6 E6 G6 A6 C7
];
// the notes a bowl plays as it fills (C5 E5 G5), and its resolving chord an octave up
const FILL = [5, 7, 8];
const CHORD = [10, 12, 13];
// semitone steps for the streak ladder: each bowl filled soon after the last sounds a step higher
const LADDER = [0, 2, 4, 5, 7, 9, 12];
const STREAK_WINDOW = 6;

const rand = (a, b) => a + Math.random() * (b - a);
const clampPan = (p) => Math.max(-0.85, Math.min(0.85, p || 0));

class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.ambOn = true;
    this.musicTimer = null;
    this.ambTimers = [];
    this.ambBed = null;
    this.scene = 'day'; // day | night | winter: which wildlife you hear
    this.forcedMute = false;
    this.muffled = false;
    this.lastPlay = new Map();
    this.streak = 0;
    this.lastBowlAt = -100;
    this.tock = false;
  }

  /** Silence everything regardless of the player's sound settings (host page mute). */
  setForcedMute(on) {
    this.forcedMute = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  /**
   * Build the sound engine ahead of the first tap. It stays silent until unlock(); the samples of
   * the garden's echo and the water beds (about a million numbers) get computed meanwhile, a
   * slice at a time in idle moments, instead of all at once inside the player's first tap.
   */
  prepare() {
    if (!this.ctx) this._build();
  }

  /** Built (or impossible here), so a first tap never waits on it. */
  ready() {
    return !!this.ctx || !(window.AudioContext || window.webkitAudioContext);
  }

  /** Must be called from a user gesture (browsers block audio until then). */
  unlock() {
    if (!this.ctx) this._build();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.musicOn) this._startMusic();
    if (this.ambOn) this._startAmbience();
  }

  _build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const gain = (v, to) => {
      const g = ctx.createGain();
      g.gain.value = v;
      if (to) g.connect(to);
      return g;
    };
    const lowpass = (f, to) => {
      const b = ctx.createBiquadFilter();
      b.type = 'lowpass';
      b.frequency.value = f;
      b.Q.value = 0.4;
      if (to) b.connect(to);
      return b;
    };

    // master: a gentle roll-off of the very top (no harsh digital edge) into a soft compressor
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 7500;
    shelf.gain.value = -4;
    shelf.connect(comp);
    this.master = gain(this.forcedMute ? 0 : 0.9, shelf);

    // the garden's echo: two short delays feeding back through a darkening filter. (A convolution
    // reverb sounded a little richer, but kept a phone's CPU busy the whole time the game was open,
    // and setting it up stalled the screen.)
    this.reverb = gain(1);
    const out = gain(0.5, this.master);
    const tone = lowpass(2600, out);
    const early = ctx.createDelay(0.2);
    early.delayTime.value = 0.047;
    this.reverb.connect(early);
    early.connect(gain(0.6, tone));
    const tail = ctx.createDelay(0.5);
    tail.delayTime.value = 0.13;
    this.reverb.connect(tail);
    const back = lowpass(1800);
    tail.connect(back);
    back.connect(gain(0.42, tail));
    back.connect(tone);

    // effects: mostly dry, with a little of the garden around them
    this.sfx = gain(0.6, this.master);
    this.sfx.connect(gain(0.16, this.reverb));
    // bells, chimes and coins: a wetter bus, so rewards bloom into the space
    this.sparkle = gain(0.55, this.master);
    this.sparkle.connect(gain(0.5, this.reverb));

    // the bed: music and pond sounds share a filter (closed behind pop-ups, like hearing the
    // garden from indoors) and a ducker (dips under big rewards so they land clearly)
    this.bedDuck = gain(1, this.master);
    this.bedFilter = lowpass(18000, this.bedDuck);
    this.bedVerb = lowpass(18000, this.reverb);
    this.music = gain(0.15);
    this.music.connect(this.bedFilter);
    this.music.connect(gain(0.6, this.bedVerb));
    this.amb = gain(0.0001);
    this.amb.connect(this.bedFilter);
    this.amb.connect(gain(0.3, this.bedVerb));
    // far away: darker and wetter, for birds across the garden and the bamboo spout
    this.far = lowpass(3000);
    this.far.connect(gain(0.8, this.amb));
    this.far.connect(gain(0.7, this.bedVerb));

    // shared noise buffers: generating noise per sound would be the main cost of the effects
    this.noiseBuf = null;
    this.brownBuf = null;
    this._fill();
  }

  /** Computes the noise beds, then the echo, a few milliseconds at a time while nothing else runs. */
  _fill() {
    const self = this;
    const jobs = (function* () {
      self.noiseBuf = yield* self._noiseBuffer(2, 'white');
      self.brownBuf = yield* self._noiseBuffer(6, 'brown');
      // the pond's sound waited for its water bed
      if (self.ambOn && self.ctx.state === 'running') self._startAmbience();
    })();
    const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 6 }), 20));
    const step = (dl) => {
      const end = performance.now() + Math.max(3, Math.min(10, dl.timeRemaining()));
      while (performance.now() < end) if (jobs.next().done) return;
      idle(step);
    };
    idle(step);
  }

  setSfx(on) {
    this.sfxOn = on;
  }

  setMusic(on) {
    this.musicOn = on;
    if (on && this.ctx) this._startMusic();
    else this._stopMusic();
  }

  setAmbience(on) {
    this.ambOn = on;
    if (on && this.ctx) this._startAmbience();
    else this._stopAmbience();
  }

  /** Wildlife for the pond scene: 'day' (birds), 'night' (crickets, frogs) or 'winter' (wind). */
  setScene(scene) {
    if (scene === this.scene) return;
    this.scene = scene;
    if (this.ctx && this.ambOn) {
      this._stopAmbience();
      this._startAmbience();
    }
  }

  /** Behind a pop-up the music and the pond sound muffled and a little further away. */
  setMuffle(on) {
    if (on === this.muffled) return;
    this.muffled = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const f of [this.bedFilter.frequency, this.bedVerb.frequency]) {
      f.cancelScheduledValues(t);
      f.setTargetAtTime(on ? 800 : 18000, t, on ? 0.1 : 0.3);
    }
  }

  suspend() {
    this._stopMusic();
    this._stopAmbience();
    this.ctx?.suspend();
  }

  resume() {
    if (!this.ctx) return;
    this.ctx.resume();
    if (this.musicOn) this._startMusic();
    if (this.ambOn) this._startAmbience();
  }

  *_noiseBuffer(sec, kind) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * sec);
    const buf = this.ctx.createBuffer(1, len, rate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = w;
      if ((i & 16383) === 16383) yield;
    }
    // fade the loop point so a looping bed never clicks
    const f = Math.min(len >> 3, 2000);
    for (let i = 0; i < f; i++) {
      d[i] *= i / f;
      d[len - 1 - i] *= i / f;
    }
    return buf;
  }

  /**
   * Too many voices at once overload a phone's sound mixer, and its frames stutter: past 14 voices
   * started within an eighth of a second, the quiet ones (bubbles, high partials) are left out.
   */
  _crowded(gain) {
    const t = this.ctx.currentTime;
    if (t - (this.vT ?? -1) > 0.12) {
      this.vT = t;
      this.vN = 0;
    }
    this.vN++;
    return this.vN > 14 && gain < 0.06;
  }

  /** Connects a voice to its bus, through a stereo panner when it has a place (or a path). */
  _route(node, dest, pan, t, panTo, dur) {
    const out = dest || this.sfx;
    if (panTo === undefined && pan && this.ctx.createStereoPanner) {
      // a fixed place: one shared panner per bus and place (in steps of a quarter), not one per voice
      const q = Math.round(clampPan(pan) * 4) / 4;
      if (!q) return node.connect(out);
      const byBus = (this.pans ||= new Map());
      let m = byBus.get(out);
      if (!m) byBus.set(out, (m = new Map()));
      let p = m.get(q);
      if (!p) {
        p = this.ctx.createStereoPanner();
        p.pan.value = q;
        p.connect(out);
        m.set(q, p);
      }
      return node.connect(p);
    }
    if ((pan || panTo !== undefined) && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.setValueAtTime(clampPan(pan), t);
      if (panTo !== undefined) p.pan.linearRampToValueAtTime(clampPan(panTo), t + dur);
      node.connect(p);
      p.connect(out);
    } else node.connect(out);
  }

  _tone(freq, { type = 'sine', dur = 0.25, gain = 0.4, attack = 0.005, when = 0, slide = 0, slideTime, vib, dest, pan = 0 } = {}) {
    if (!this.ctx || this._crowded(gain)) return;
    // above about half the sample rate a tone only aliases into noise
    if (freq * Math.max(1, slide || 1) > this.ctx.sampleRate * 0.45) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + (slideTime || dur));
    if (vib) {
      const l = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      l.frequency.value = vib[0];
      lg.gain.value = vib[1];
      l.connect(lg);
      lg.connect(o.frequency);
      l.start(t);
      l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this._route(g, dest, pan, t);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Filtered noise: `type` is the filter (bandpass, lowpass, highpass); `panTo` moves it. */
  _noise({ dur = 0.25, gain = 0.2, freq = 1200, q = 1, when = 0, sweep = 1, type = 'bandpass', attack = 0.2, dest, pan = 0, panTo, buf } = {}) {
    // in the first moment, before the noise is computed, a sound plays without its noise layer
    if (!this.ctx || !(buf || this.noiseBuf) || this._crowded(gain)) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = buf || this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.max(0.003, dur * attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    this._route(g, dest, pan, t, panTo, dur);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  /** A pulsed tone from one oscillator: cricket trills and frog croaks. */
  _trill(f, { pulses = 8, rate = 30, gain = 0.012, when = 0, pan = 0, dest, type = 'sine', lp = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    const per = 1 / rate;
    for (let i = 0; i < pulses; i++) {
      const s = t + i * per;
      const peak = gain * (i === 0 || i === pulses - 1 ? 0.6 : 1);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(peak, s + per * 0.25);
      g.gain.linearRampToValueAtTime(0, s + per * 0.75);
    }
    let src = o;
    if (lp) {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = lp;
      o.connect(fl);
      src = fl;
    }
    src.connect(g);
    this._route(g, dest, pan, t);
    o.start(t);
    o.stop(t + pulses * per + 0.05);
  }

  /** One water bubble: a sine whose pitch shoots up as it decays (how bubbles really sound). */
  _bubble(when = 0, { f = rand(500, 1400), gain = 0.05, dest, pan = 0 } = {}) {
    this._tone(f, { dur: rand(0.04, 0.09), gain, slide: rand(1.6, 2.4), when, dest, pan, attack: 0.002 });
  }

  /** Something dropping into water: a soft thump, the rising "bloop" of the cavity closing, bubbles. */
  _plop(when = 0, size = 1, dest, pan = 0) {
    const f0 = rand(260, 330) / size;
    this._tone(f0 * 0.45, { dur: 0.08 * size, gain: 0.2, slide: 0.6, when, dest, pan, attack: 0.002 });
    this._tone(f0, { dur: 0.13 * size, gain: 0.24, slide: rand(1.9, 2.4), when: when + 0.01, dest, pan, attack: 0.003 });
    this._noise({ dur: 0.15 * size, gain: 0.07, freq: 2400, q: 0.6, sweep: 0.35, type: 'lowpass', when, dest, pan, attack: 0.04 });
    this._bubble(when + 0.07 + rand(0.03, 0.08), { gain: 0.028, dest, pan });
  }

  /** A glazed ceramic bowl ringing when something lands in it. */
  _ceramic(f, { when = 0, gain = 0.07, pan = 0 } = {}) {
    for (const [m, g, d] of [[1, 1, 0.7], [2.32, 0.5, 0.36], [4.25, 0.26, 0.18], [6.63, 0.12, 0.1]]) {
      this._tone(f * m, { dur: d, gain: gain * g, when, pan, attack: 0.001 });
    }
  }

  /** A struck bell: inharmonic partials with their own decays, and a slow shimmer of beating. */
  _bell(freq, { when = 0, gain = 0.2, dur = 1.2, dest, pan = 0 } = {}) {
    const out = dest || this.sparkle;
    for (const [m, g, d] of [[1, 1, 1], [1.0025, 0.5, 0.9], [2.76, 0.42, 0.5], [5.4, 0.22, 0.25], [8.93, 0.1, 0.14]]) {
      this._tone(freq * m, { dur: dur * d, gain: gain * g, when, dest: out, pan, attack: 0.002 });
    }
  }

  /** A koto-like pluck: bright attack that mellows as it rings. */
  _pluck(freq, { when = 0, gain = 0.3, dur = 2.2, dest, pan = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o.type = 'triangle';
    o2.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.004, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.08);
    o2.frequency.value = freq * 2;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.min(16000, freq * 7), t);
    f.frequency.exponentialRampToValueAtTime(freq * 1.4, t + dur * 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.18;
    o.connect(f);
    o2.connect(g2);
    g2.connect(f);
    f.connect(g);
    this._route(g, dest || this.music, pan, t);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }

  /** A small wooden block: the menu "tock" and the clock. */
  _wood(f, { when = 0, gain = 0.1, pan = 0, dest } = {}) {
    this._tone(f, { dur: 0.06, gain, when, slide: 0.92, attack: 0.001, pan, dest });
    this._tone(f * 2.7, { dur: 0.025, gain: gain * 0.3, when, attack: 0.001, pan, dest });
    this._noise({ dur: 0.02, gain: gain * 0.5, freq: f * 3, q: 2.5, when, attack: 0.05, pan, dest });
  }

  /** Air or water rushing past: band-passed noise sweeping between two pitches. */
  _whoosh(when, { dur = 0.3, from = 500, to = 1600, gain = 0.06, q = 1.2, pan = 0, panTo, dest } = {}) {
    this._noise({ dur, gain, freq: from, q, sweep: to / from, attack: 0.45, when, pan, panTo, dest });
  }

  /** A sprinkle of tiny high chimes scattered across the stereo field. */
  _shimmer(when, { dur = 0.6, n = 5, gain = 0.025 } = {}) {
    for (let i = 0; i < n; i++) {
      const f = PENTA[8 + Math.floor(Math.random() * (PENTA.length - 8))] * 2;
      this._tone(f, { dur: rand(0.18, 0.4), gain: gain * rand(0.6, 1), when: when + (i / n) * dur + rand(0, 0.04), attack: 0.002, dest: this.sparkle, pan: rand(-0.7, 0.7) });
    }
  }

  /** A low, soft swell under a reward: felt as much as heard. */
  _swell(f, { when = 0, dur = 1, gain = 0.14 } = {}) {
    this._tone(f, { dur, gain, when, attack: 0.04 });
    this._tone(f * 1.5, { dur: dur * 0.8, gain: gain * 0.35, when, attack: 0.06 });
  }

  /** The bigger hits of a taiko drum: a deep boom falling in pitch, its body and the stick. */
  _taiko(when, gain = 0.5) {
    this._tone(112, { dur: 0.6, gain, slide: 0.5, when, attack: 0.002 });
    this._tone(190, { dur: 0.16, gain: gain * 0.4, slide: 0.6, when, attack: 0.002 });
    this._noise({ dur: 0.07, gain: gain * 0.3, freq: 1400, q: 0.8, type: 'lowpass', when, attack: 0.05 });
  }

  /** The metallic ring of a gold coin: a disc's inharmonic partials, a beating pair and a click. */
  _coin(when = 0, gain = 0.16, f = rand(1900, 2300), pan = 0) {
    for (const [m, g, d] of [[1, 1, 0.45], [1.004, 0.6, 0.5], [2.32, 0.45, 0.22], [3.85, 0.25, 0.12], [5.12, 0.14, 0.07]]) {
      this._tone(f * m, { dur: d, gain: gain * g, when, attack: 0.001, pan });
    }
    this._noise({ dur: 0.025, gain: gain * 0.5, freq: 8000, q: 1, when, type: 'highpass', attack: 0.1, pan });
  }

  /** Dips the music and the pond for a moment, so a reward can be heard clearly. */
  _duck(depth = 0.5, hold = 0.4) {
    const g = this.bedDuck.gain;
    const t = this.ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(depth, t + 0.05);
    g.setValueAtTime(depth, t + 0.05 + hold);
    g.linearRampToValueAtTime(1, t + 0.05 + hold + 0.9);
  }

  /** How far up the streak ladder the bowl being filled now is. */
  _streakNow() {
    return this.ctx.currentTime - this.lastBowlAt < STREAK_WINDOW ? Math.min(LADDER.length - 1, this.streak + 1) : 0;
  }

  /**
   * Plays an effect. `arg` refines it (which note, how far, how urgent) and `pan` places it in
   * stereo, from -1 (left) to 1 (right).
   */
  /** `vol` scales a few quiet sounds (the notes between combo tiers). */
  play(name, arg, pan = 0, vol = 1) {
    if (!this.sfxOn || !this.ctx) return;
    // the same sound twice within 25 ms would just be louder, not richer
    const now = this.ctx.currentTime;
    const key = typeof arg === 'number' ? `${name}:${arg}` : name;
    if (now - (this.lastPlay.get(key) ?? -1) < 0.025) return;
    this.lastPlay.set(key, now);
    const v = rand(0.97, 1.03); // a touch of variation so repeated sounds never feel mechanical
    switch (name) {
      case 'tap':
        this._bubble(0, { f: rand(800, 950), gain: 0.07, pan });
        this._tone(rand(140, 170), { dur: 0.04, gain: 0.1, slide: 0.7, pan, attack: 0.002 });
        break;
      case 'swim': {
        // the tail's first stroke, the rush of water along the koi's body, and a trail of bubbles
        const d = Math.min(8, arg?.dist || 3);
        const dur = 0.26 + d * 0.035;
        const panTo = pan + (arg?.dx || 0) * 0.45;
        this._tone(rand(95, 115), { dur: 0.13, gain: 0.22, slide: 0.7, pan, attack: 0.01 });
        this._noise({ dur, gain: 0.21, freq: 360 * v, q: 1.3, sweep: 3.4 + d * 0.15, attack: 0.3, pan, panTo });
        this._noise({ dur: dur * 0.7, gain: 0.065, freq: 2600, q: 0.7, sweep: 0.6, type: 'highpass', attack: 0.5, when: 0.04, pan, panTo });
        const n = 1 + Math.min(2, d >> 2);
        for (let i = 0; i < n; i++) this._bubble(0.06 + i * rand(0.04, 0.07), { gain: 0.034, f: rand(700, 1600), pan: pan + (panTo - pan) * (i / n) });
        break;
      }
      case 'splash':
        // the koi breaks the surface: a bright crack of water, its body, droplets raining back
        this._noise({ dur: 0.05, gain: 0.16, freq: 5000, q: 0.6, type: 'highpass', attack: 0.05, pan });
        this._noise({ dur: 0.34, gain: 0.19, freq: 3000, q: 0.5, sweep: 0.3, type: 'lowpass', attack: 0.06, pan });
        this._tone(rand(280, 340), { dur: 0.1, gain: 0.17, slide: 1.9, attack: 0.003, pan });
        for (let i = 0; i < 2; i++) this._bubble(rand(0.08, 0.4), { f: rand(1400, 3000), gain: rand(0.018, 0.036), pan });
        break;
      case 'bump':
        // a dull knock through the water, and a couple of startled bubbles
        this._tone(rand(105, 125), { dur: 0.17, gain: 0.3, slide: 0.6, pan, attack: 0.003 });
        this._noise({ dur: 0.16, gain: 0.07, freq: 520, q: 0.7, sweep: 0.5, type: 'lowpass', attack: 0.08, pan });
        this._bubble(0.05, { gain: 0.03, pan });
        this._bubble(0.12, { gain: 0.022, pan });
        break;
      case 'turtle':
        // a koi noses into a shell: two hollow knocks
        this._wood(rand(400, 440), { gain: 0.2, pan });
        this._wood(rand(310, 340), { gain: 0.16, when: 0.09, pan });
        this._tone(120, { dur: 0.14, gain: 0.16, slide: 0.7, pan, attack: 0.003 });
        this._bubble(0.1, { gain: 0.03, pan });
        break;
      case 'locked':
        // tapping a closed lotus bud: a soft, papery tap
        this._tone(680 * v, { type: 'triangle', dur: 0.07, gain: 0.18, slide: 0.85, pan, attack: 0.002 });
        this._noise({ dur: 0.08, gain: 0.06, freq: 4200, q: 1.5, sweep: 0.8, attack: 0.1, pan });
        break;
      case 'bloom':
        // a lotus opens: a breath, a soft rising chord and a few glints of light
        this._whoosh(0, { dur: 0.7, from: 700, to: 2600, gain: 0.04, q: 0.8, pan });
        [5, 7, 8, 10].forEach((n, k) => this._tone(PENTA[n], { dur: 0.9, gain: 0.08, when: k * 0.08, attack: 0.04, dest: this.sparkle, pan }));
        this._shimmer(0.25, { dur: 0.6, n: 5, gain: 0.02 });
        break;
      case 'deposit': {
        // into the bowl's water, the glaze rings, and the next note of the bowl's chord
        const k = Math.max(0, Math.min(2, arg | 0));
        const m = Math.pow(2, LADDER[this._streakNow()] / 12);
        const f = PENTA[FILL[k]] * m;
        this._plop(0, 0.75, this.sfx, pan);
        this._ceramic(rand(1580, 1660), { gain: 0.055, pan });
        this._tone(f, { dur: 0.55, gain: 0.17, when: 0.02, dest: this.sparkle, pan });
        this._tone(f * 2, { dur: 0.25, gain: 0.035, when: 0.02, dest: this.sparkle, pan });
        break;
      }
      case 'hold':
        // the koi waits by a lily pad: a lower plop, the leaf's rustle, a note left unresolved
        this._plop(0, 1.2, this.sfx, pan);
        this._noise({ dur: 0.09, gain: 0.035, freq: 5200, q: 0.8, type: 'highpass', when: 0.01, attack: 0.2, pan });
        this._pluck(PENTA[1], { gain: 0.13, dur: 0.9, when: 0.02, dest: this.sfx, pan });
        break;
      case 'bowlDone': {
        // the full bowl resolves its chord and lifts away; bowls in quick succession climb
        const lvl = this._streakNow();
        this.streak = lvl;
        this.lastBowlAt = now;
        const m = Math.pow(2, LADDER[lvl] / 12);
        this._pluck(PENTA[0] * m, { gain: 0.26, dur: 1.6, dest: this.sfx, pan });
        CHORD.forEach((n, k) => this._bell(PENTA[n] * m, { gain: 0.075, dur: 1.4, when: 0.03 + k * 0.055, pan: pan + (k - 1) * 0.2 }));
        this._swell((PENTA[0] / 2) * m, { dur: 0.9, gain: 0.13 });
        this._whoosh(0.1, { dur: 0.5, from: 600, to: 2200, gain: 0.045, pan, panTo: pan * 0.3 });
        this._shimmer(0.14, { dur: 0.5 + lvl * 0.08, n: 3 + lvl, gain: 0.022 });
        this._duck(0.6, 0.35);
        break;
      }
      case 'ice':
        // a frozen koi: a crystalline tink
        this._tone(2100 * v, { dur: 0.18, gain: 0.09, attack: 0.001, pan });
        this._tone(3170 * v, { dur: 0.11, gain: 0.06, when: 0.02, attack: 0.001, pan });
        this._tone(5300 * v, { dur: 0.06, gain: 0.035, when: 0.01, attack: 0.001, pan });
        this._noise({ dur: 0.03, gain: 0.05, freq: 6000, q: 1, type: 'highpass', attack: 0.1, pan });
        break;
      case 'thaw':
        // the ice cracks, shards tinkle and it melts away in drips
        this._noise({ dur: 0.04, gain: 0.14, freq: 3500, q: 0.8, type: 'highpass', attack: 0.05, pan });
        this._noise({ dur: 0.05, gain: 0.1, freq: 2800, q: 0.8, type: 'highpass', attack: 0.05, when: 0.05, pan });
        for (let i = 0; i < 4; i++) this._tone(rand(2600, 4200) - i * 300, { dur: 0.12, gain: 0.04, when: 0.07 + i * 0.05, attack: 0.001, dest: this.sparkle, pan });
        this._bubble(0.32, { f: rand(900, 1200), gain: 0.04, pan });
        this._bubble(0.48, { f: rand(1100, 1400), gain: 0.03, pan });
        break;
      case 'reveal':
        // a hidden colour shows itself: a glassy upward bloop
        this._tone(600 * v, { dur: 0.14, gain: 0.08, slide: 2, attack: 0.004, pan });
        this._bell(PENTA[9], { gain: 0.05, dur: 0.7, when: 0.06, pan });
        break;
      case 'spin':
        // a whirlpool turns: water swirling past, left to right
        this._whoosh(0, { dur: 0.16, from: 900, to: 2200, gain: 0.09, q: 3, pan: pan - 0.25, panTo: pan + 0.25 });
        this._whoosh(0.14, { dur: 0.2, from: 2200, to: 800, gain: 0.075, q: 3, pan: pan + 0.25, panTo: pan - 0.1 });
        this._bubble(0.1, { gain: 0.04, pan });
        break;
      case 'star': {
        // stars ring out in turn, higher each time; the third gets the full chord
        const k = Math.max(0, Math.min(2, (arg || 1) - 1));
        const f = PENTA[CHORD[k]];
        this._bell(f, { gain: 0.14, dur: 1.6, pan: (k - 1) * 0.35 });
        this._shimmer(0.03, { dur: 0.35, n: 2 + k * 2, gain: 0.018 });
        if (k === 2) {
          this._bell(PENTA[10], { gain: 0.06, dur: 1.8, when: 0.05, pan: -0.3 });
          this._bell(PENTA[12], { gain: 0.05, dur: 1.8, when: 0.08, pan: 0.3 });
          this._swell(PENTA[0] / 2, { dur: 1.3, gain: 0.13 });
        }
        break;
      }
      case 'warn':
        // only one waiting spot left: two soft, low knocks
        this._wood(620, { gain: 0.1 });
        this._wood(470, { gain: 0.1, when: 0.12 });
        this._tone(PENTA[2] / 2, { type: 'triangle', dur: 0.3, gain: 0.08, when: 0.12 });
        break;
      case 'win':
        // a quick koto run up the scale, landing on a bell chord over a warm low note
        [0, 2, 3, 4, 5, 7, 8].forEach((n, k) => this._pluck(PENTA[n], { gain: 0.2, dur: 1.1, when: k * 0.07, dest: this.sparkle, pan: -0.5 + k * 0.16 }));
        CHORD.forEach((n, k) => this._bell(PENTA[n], { gain: 0.08, dur: 2.2, when: 0.52 + k * 0.03, pan: (k - 1) * 0.4 }));
        this._pluck(PENTA[0] / 2, { gain: 0.3, dur: 2.4, when: 0.5, dest: this.sfx });
        this._swell(PENTA[0] / 4, { when: 0.48, dur: 1.8, gain: 0.15 });
        this._shimmer(0.55, { dur: 1.2, n: 9, gain: 0.02 });
        for (let i = 0; i < 5; i++) this._bubble(0.6 + rand(0, 0.8), { f: rand(1200, 2600), gain: 0.02, pan: rand(-0.7, 0.7) });
        this._duck(0.35, 1.6);
        break;
      case 'fail':
        // a soft falling phrase and the pond settling: disappointing, never harsh
        [4, 3, 1].forEach((n, k) => this._pluck(PENTA[n], { gain: 0.22, dur: 1.5, when: k * 0.2, dest: this.sfx, pan: 0.2 - k * 0.2 }));
        this._pluck(PENTA[0] / 2, { gain: 0.22, dur: 2, when: 0.62, dest: this.sfx });
        this._noise({ dur: 1.3, gain: 0.05, freq: 900, q: 0.6, sweep: 0.3, type: 'lowpass', attack: 0.4, when: 0.2 });
        this._duck(0.55, 1.2);
        break;
      case 'click':
        this._wood(rand(1150, 1250), { gain: 0.13 });
        break;
      case 'open':
        // a pop-up rises: a light upward breath and a soft tap
        this._whoosh(0, { dur: 0.22, from: 500, to: 1600, gain: 0.04 });
        this._wood(1500, { gain: 0.045, when: 0.06 });
        break;
      case 'close':
        this._whoosh(0, { dur: 0.2, from: 1400, to: 450, gain: 0.09 });
        this._wood(1100, { gain: 0.035, when: 0.02 });
        break;
      case 'swipe':
        // swiped away: a swish of water downward, with a few drops
        this._whoosh(0, { dur: 0.28, from: 2200, to: 500, gain: 0.12, q: 0.9 });
        this._bubble(0.1, { f: rand(900, 1300), gain: 0.025 });
        this._bubble(0.17, { f: rand(700, 1000), gain: 0.02 });
        break;
      case 'page':
        this._whoosh(0, { dur: 0.3, from: 600, to: 1500, gain: 0.09, q: 0.7 });
        break;
      case 'coin':
        // the last coin in: two coins clink and a little bell rings
        this._coin(0, 0.14);
        this._coin(0.05, 0.09, rand(2400, 2700));
        this._bell(PENTA[12], { gain: 0.05, dur: 0.9, when: 0.05 });
        break;
      case 'coinLand': {
        // each coin of a tally lands a little higher than the last
        const u = typeof arg === 'number' ? arg : Math.random();
        this._coin(0, 0.1, 1900 * Math.pow(2, (u * 7) / 12) * rand(0.99, 1.01), rand(-0.3, 0.3));
        break;
      }
      case 'coins':
        for (let i = 0; i < 6; i++) this._coin(i * rand(0.04, 0.07), 0.07, rand(1900, 2700), rand(-0.5, 0.5));
        break;
      case 'purchase':
        // a shower of coins, a bell chord and a warm swell
        for (let i = 0; i < 6; i++) this._coin(i * rand(0.035, 0.06), 0.07, rand(1900, 2800), rand(-0.5, 0.5));
        CHORD.forEach((n, k) => this._bell(PENTA[n], { gain: 0.07, dur: 1.5, when: 0.18 + k * 0.06, pan: (k - 1) * 0.3 }));
        this._swell(PENTA[0] / 2, { when: 0.15, dur: 1.2, gain: 0.12 });
        this._shimmer(0.3, { dur: 0.8, n: 6 });
        this._duck(0.5, 0.8);
        break;
      case 'unlock':
        // a new level opens: a rising run of bells and a sprinkle of light
        [5, 7, 8, 10, 12].forEach((n, k) => this._bell(PENTA[n], { gain: 0.07, dur: 1.2, when: k * 0.075, pan: -0.4 + k * 0.2 }));
        this._swell(PENTA[0] / 2, { when: 0.2, dur: 1.2, gain: 0.11 });
        this._shimmer(0.35, { dur: 0.7, n: 6 });
        break;
      case 'hint':
        // a little magic: a breath rising into glass chimes
        this._whoosh(0, { dur: 0.5, from: 800, to: 3200, gain: 0.035, q: 0.8 });
        [9, 11, 13, 15].forEach((n, k) => this._bell(PENTA[n], { gain: 0.045, dur: 1, when: 0.08 + k * 0.07, pan: -0.3 + k * 0.2 }));
        this._shimmer(0.3, { dur: 0.5, n: 4, gain: 0.018 });
        break;
      case 'tick': {
        // the clock: tick, tock; in the last seconds a low heartbeat joins it
        this.tock = !this.tock;
        this._wood(this.tock ? 1500 : 1900, { gain: arg ? 0.13 : 0.08 });
        if (arg) this._tone(70, { dur: 0.14, gain: 0.26, slide: 0.7, attack: 0.004 });
        break;
      }
      case 'penalty':
        // a wrong tap costs time: a short, dull, slightly sour buzz
        this._tone(196, { type: 'triangle', dur: 0.22, gain: 0.22, slide: 0.8 });
        this._tone(208, { type: 'triangle', dur: 0.22, gain: 0.12, slide: 0.8 });
        this._tone(80, { dur: 0.16, gain: 0.2, slide: 0.7 });
        break;
      case 'timeup':
        this._bell(98, { gain: 0.16, dur: 2.4, dest: this.sfx });
        [6, 4, 2].forEach((n, k) => this._pluck(PENTA[n], { gain: 0.2, dur: 1, when: 0.05 + k * 0.12, dest: this.sfx }));
        this._duck(0.5, 1);
        break;
      case 'streak': {
        // each quick move in a combo: one soft note, a step higher every time, so a combo climbs
        const c = Math.max(2, arg || 2);
        const i = Math.min(PENTA.length - 1, c <= 12 ? 2 + c : 12 + (c % 3));
        this._pluck(PENTA[i], { gain: 0.15 * vol, dur: 0.6, dest: this.sparkle, pan });
        this._bell(PENTA[i] * 2, { gain: 0.02 * vol, dur: 0.5, when: 0.03 });
        break;
      }
      case 'combo': {
        // a quick run of correct moves: rising stabs, more sparkle the longer it goes
        const lvl = Math.max(0, Math.min(4, arg || 0));
        const i = Math.min(PENTA.length - 3, 5 + lvl);
        [0, 2].forEach((d, k) => this._pluck(PENTA[i + d], { gain: 0.18, dur: 0.7, when: k * 0.06, dest: this.sparkle }));
        this._bell(PENTA[i + 2] * 2, { gain: 0.035, dur: 0.7, when: 0.12 });
        this._shimmer(0.1, { dur: 0.3 + lvl * 0.1, n: 2 + lvl * 2, gain: 0.018 });
        if (lvl >= 2) this._swell(PENTA[0] / 2, { dur: 0.8, gain: 0.1 });
        break;
      }
      case 'booster':
        // a power-up: a rush of water rising, a swirl of bubbles and three climbing notes
        this._whoosh(0, { dur: 0.4, from: 400, to: 2400, gain: 0.06, q: 1 });
        [3, 5, 7].forEach((n, k) => this._pluck(PENTA[n], { gain: 0.16, dur: 0.6, when: 0.05 + k * 0.06, dest: this.sparkle }));
        for (let i = 0; i < 6; i++) this._bubble(0.05 + i * 0.045, { f: 600 + i * 220, gain: 0.025, pan: Math.sin(i) * 0.5 });
        break;
      case 'drum':
        // a Hard level: a grace stroke and a full taiko hit
        this._taiko(0, 0.22);
        this._taiko(0.13, 0.5);
        break;
      case 'gong':
        // a Super Hard level: two taiko hits and a deep, shimmering gong
        this._taiko(0, 0.5);
        this._taiko(0.17, 0.5);
        this._bell(98, { gain: 0.2, dur: 3.4, when: 0.32 });
        this._noise({ dur: 2.4, gain: 0.025, freq: 2400, q: 2, sweep: 0.6, attack: 0.3, when: 0.35, dest: this.sparkle });
        break;
    }
  }

  // ---------- music: a slow, calm koto line over a soft pad ----------

  _startMusic() {
    if (this.musicTimer || !this.ctx) return;
    let step = 0;
    const tick = () => {
      if (!this.musicOn || !this.ctx) return;
      const root = [0, 3, 4, 1][Math.floor(step / 4) % 4];
      const n = root + [0, 2, 4, 5, 7][Math.floor(Math.random() * 5)];
      const f = PENTA[Math.min(PENTA.length - 1, n)] / 2;
      const pan = rand(-0.3, 0.3);
      this._pluck(f, { gain: 0.42, dur: 2.6, pan });
      if (Math.random() < 0.3) this._pluck(f * 1.5, { gain: 0.18, dur: 1.8, when: 0.32, pan: -pan });
      if (step % 4 === 0) {
        // a soft pad: two slightly detuned sines that fade in and out
        this._tone(PENTA[root] / 4, { type: 'sine', dur: 5.5, gain: 0.28, attack: 1.2, dest: this.music });
        this._tone((PENTA[root] / 4) * 1.5 * 1.003, { type: 'sine', dur: 5.5, gain: 0.12, attack: 1.6, dest: this.music });
      }
      if (Math.random() < 0.12) {
        // a wind chime in the distance
        const p = rand(-0.7, 0.7);
        for (let k = 0; k < 3; k++) this._bell(PENTA[6 + Math.floor(Math.random() * 5)] * 2, { gain: 0.05, dur: 1.4, when: 0.5 + k * rand(0.12, 0.3), dest: this.music, pan: p });
      }
      step++;
      this.musicTimer = setTimeout(tick, 1500 + Math.random() * 1500);
    };
    this.musicTimer = setTimeout(tick, 500);
  }

  _stopMusic() {
    clearTimeout(this.musicTimer);
    this.musicTimer = null;
  }

  // ---------- ambience: the garden around the pond ----------

  _startAmbience() {
    // without its water beds yet: _fill starts it once they are ready
    if (this.ambBed || !this.ctx || !this.ambOn || !this.brownBuf || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const winter = this.scene === 'winter';
    const nodes = [];
    const lfoOn = (param, rate, depth) => {
      const l = ctx.createOscillator();
      l.frequency.value = rate;
      const g = ctx.createGain();
      g.gain.value = depth;
      l.connect(g);
      g.connect(param);
      l.start(t);
      nodes.push(l);
    };
    // 1) the body of the pond: two slowly breathing beds of low water noise, left and right
    for (const side of [-1, 1]) {
      const src = ctx.createBufferSource();
      src.buffer = this.brownBuf;
      src.loop = true;
      src.playbackRate.value = side < 0 ? 1 : 0.93;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = winter ? 900 : 600;
      lp.Q.value = 0.5;
      const g = ctx.createGain();
      g.gain.value = 0.28;
      lfoOn(g.gain, side < 0 ? 0.07 : 0.11, 0.1);
      src.connect(lp);
      lp.connect(g);
      this._route(g, this.amb, side * 0.6, t);
      src.start(t, Math.random() * 4);
      nodes.push(src);
    }
    // 2) a thin trickle somewhere across the garden: the bamboo spout slowly filling
    if (!winter) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2300;
      bp.Q.value = 1.1;
      lfoOn(bp.frequency, 0.37, 500);
      const g = ctx.createGain();
      g.gain.value = 0.014;
      lfoOn(g.gain, 2.3, 0.006);
      src.connect(bp);
      bp.connect(g);
      this._route(g, this.far, 0.55, t);
      src.start(t, Math.random());
      nodes.push(src);
    }
    this.ambBed = nodes;
    this.amb.gain.cancelScheduledValues(t);
    this.amb.gain.setValueAtTime(Math.max(0.0001, this.amb.gain.value), t);
    this.amb.gain.exponentialRampToValueAtTime(0.42, t + 2.5);

    const loop = (fn, min, max) => {
      const go = () => {
        if (!this.ambBed) return;
        fn();
        this.ambTimers.push(setTimeout(go, rand(min, max)));
      };
      this.ambTimers.push(setTimeout(go, rand(min, max)));
    };
    // 3) water lapping at the stones: slow swells with a drop or two at the crest
    loop(() => {
      const pan = rand(-0.85, 0.85);
      const dur = rand(1.2, 2.1);
      this._noise({ dur, gain: 0.045, freq: rand(800, 1100), q: 0.5, sweep: 0.5, type: 'lowpass', attack: 0.45, dest: this.amb, pan });
      for (let i = 0; i < 2; i++) this._bubble(dur * 0.4 + i * rand(0.05, 0.12), { f: rand(700, 1300), gain: 0.012, dest: this.amb, pan });
    }, 2600, 5200);
    // 4) babbling: little runs of bubbles across the stereo field (few under the ice)
    loop(
      () => {
        const pan = rand(-0.8, 0.8);
        const n = 1 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this._bubble(i * rand(0.03, 0.09), { f: rand(450, 1500), gain: rand(0.01, 0.024), dest: this.amb, pan });
      },
      winter ? 1200 : 260,
      winter ? 3200 : 1100,
    );
    // 5) now and then a koi rises to gulp at the surface, sometimes with a flick of its tail
    loop(() => {
      const pan = rand(-0.7, 0.7);
      this._tone(rand(180, 230), { dur: 0.09, gain: 0.06, slide: 1.9, dest: this.amb, pan, attack: 0.004 });
      this._bubble(0.08, { f: rand(500, 800), gain: 0.018, dest: this.amb, pan });
      if (Math.random() < 0.4) this._plop(0.22, rand(1, 1.4), this.amb, pan);
    }, 6000, 15000);
    if (!winter) {
      // 6) the shishi-odoshi: the bamboo spout fills, tips and knocks on its stone
      loop(() => {
        const f = rand(560, 600);
        this._tone(f, { dur: 0.1, gain: 0.14, slide: 0.95, attack: 0.001, dest: this.far, pan: 0.55 });
        this._tone(f * 2.1, { dur: 0.04, gain: 0.05, attack: 0.001, dest: this.far, pan: 0.55 });
        this._noise({ dur: 0.03, gain: 0.07, freq: 1800, q: 2, attack: 0.05, dest: this.far, pan: 0.55 });
        this._noise({ dur: 0.8, gain: 0.03, freq: 1700, q: 0.8, sweep: 0.6, attack: 0.15, when: 0.12, dest: this.far, pan: 0.55 });
      }, 22000, 40000);
    }
    if (this.scene === 'day') {
      // small birds: quick chirps in short phrases, somewhere off to the side
      loop(() => {
        const base = rand(2600, 4200);
        const pan = rand(-0.9, 0.9);
        const notes = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < notes; i++) {
          this._tone(base * rand(0.85, 1.2), { dur: rand(0.05, 0.1), gain: 0.03, slide: rand(0.7, 1.35), when: i * rand(0.08, 0.14), dest: this.far, pan, attack: 0.004 });
        }
      }, 5000, 12000);
      // a bush warbler far off: a long whistle slowly rising, then a quick tumbling flourish
      loop(() => {
        const b = rand(1250, 1550);
        const pan = rand(-0.9, 0.9);
        this._tone(b, { dur: 0.75, gain: 0.035, slide: 1.12, attack: 0.12, vib: [5, 6], dest: this.far, pan });
        this._tone(b * 1.95, { dur: 0.09, gain: 0.03, slide: 1.2, when: 0.86, attack: 0.01, dest: this.far, pan });
        this._tone(b * 2.35, { dur: 0.24, gain: 0.032, slide: 0.62, when: 0.97, attack: 0.01, dest: this.far, pan });
      }, 16000, 36000);
      // a breath of wind through the leaves
      loop(() => this._noise({ dur: rand(2, 3.5), gain: 0.016, freq: rand(3500, 5500), q: 0.5, sweep: rand(0.8, 1.2), attack: 0.45, dest: this.amb, pan: rand(-0.8, 0.8) }), 7000, 15000);
    } else if (this.scene === 'night') {
      // crickets: a high tone pulsed about thirty times a second, in short trills
      loop(() => this._trill(rand(4300, 4800), { pulses: 4 + Math.floor(Math.random() * 7), rate: rand(26, 32), gain: 0.013, dest: this.amb, pan: rand(-0.85, 0.85) }), 500, 1500);
      // frogs: a low, buzzing croak, once or twice
      loop(() => {
        const pan = rand(-0.8, 0.8);
        const f = rand(110, 150);
        const n = 1 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) this._trill(f, { pulses: 6 + Math.floor(Math.random() * 4), rate: 24, gain: 0.06, type: 'sawtooth', lp: 650, when: i * 0.5, dest: this.far, pan });
      }, 5000, 13000);
    } else if (winter) {
      // gusts of wind, sometimes with a thin whistle in them
      loop(() => {
        const pan = rand(-0.6, 0.6);
        const dur = rand(2.5, 4);
        this._noise({ dur, gain: 0.05, freq: rand(500, 900), q: 1.5, sweep: rand(1.4, 2.2), attack: 0.5, dest: this.amb, pan });
        if (Math.random() < 0.4) this._noise({ dur: dur * 0.8, gain: 0.012, freq: rand(900, 1200), q: 9, sweep: rand(1.1, 1.3), attack: 0.5, when: 0.3, dest: this.amb, pan });
      }, 4000, 9000);
      // the ice at the pond's edge creaking: a train of tiny clicks
      loop(() => {
        const pan = rand(-0.8, 0.8);
        let w = 0;
        const n = 8 + Math.floor(Math.random() * 10);
        for (let i = 0; i < n; i++) {
          this._noise({ dur: 0.014, gain: 0.03, freq: rand(300, 420), q: 6, when: w, attack: 0.3, dest: this.amb, pan });
          w += rand(0.012, 0.03);
        }
      }, 12000, 26000);
    }
  }

  _stopAmbience() {
    for (const id of this.ambTimers) clearTimeout(id);
    this.ambTimers = [];
    if (!this.ambBed) return;
    const nodes = this.ambBed;
    this.ambBed = null;
    const t = this.ctx.currentTime;
    this.amb.gain.cancelScheduledValues(t);
    this.amb.gain.setValueAtTime(Math.max(0.0001, this.amb.gain.value), t);
    this.amb.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    for (const n of nodes) {
      try {
        n.stop(t + 0.45);
      } catch {}
    }
  }
}

export const sound = new Sound();
