const A1 = 55;

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = typeof localStorage !== 'undefined' && localStorage.getItem('flippa-muted') === '1';
    this.step = 0;
    this.nextTime = 0;
    this.timer = null;
    this.noiseBuf = null;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.3;
      this.musicGain.connect(this.master);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.65;
      this.sfxGain.connect(this.master);
      this.delay = this.ctx.createDelay(1);
      this.delay.delayTime.value = 0.27;
      this.delayFb = this.ctx.createGain();
      this.delayFb.gain.value = 0.28;
      this.delay.connect(this.delayFb);
      this.delayFb.connect(this.delay);
      this.delay.connect(this.musicGain);
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.nextTime = this.ctx.currentTime + 0.06;
      this.timer = setInterval(() => this.schedule(), 25);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    try {
      localStorage.setItem('flippa-muted', m ? '1' : '0');
    } catch (e) {}
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  tone(type, freq, t, dur, vol, dest, opts = {}) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (opts.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfxGain);
    if (opts.delaySend) {
      const s = this.ctx.createGain();
      s.gain.value = opts.delaySend;
      g.connect(s);
      s.connect(this.delay);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(t, dur, vol, dest, filterType, filterFreq) {
    if (!this.ctx || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = src;
    if (filterType) {
      const f = this.ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = filterFreq;
      src.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  schedule() {
    if (!this.ctx) return;
    const spb = 60 / 92 / 4;
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime, spb);
      this.step = (this.step + 1) % 64;
      this.nextTime += spb;
    }
  }

  playStep(s, t, spb) {
    const bar = Math.floor(s / 16) % 4;
    const b = s % 16;
    const roots = [0, 0, 8, 7];
    const rootSt = roots[bar];
    const freq = (st) => A1 * Math.pow(2, st / 12);
    if ([0, 3, 6, 8, 11, 14].includes(b)) {
      const oct = b === 6 || b === 14 ? 12 : 0;
      this.tone('square', freq(rootSt + oct), t, spb * 1.7, 0.16, this.musicGain);
    }
    if (b === 0 || b === 7 || b === 10) {
      this.tone('sine', 130, t, 0.14, 0.5, this.musicGain, { slideTo: 42 });
    }
    if (b === 4 || b === 12) {
      this.noise(t, 0.11, 0.22, this.musicGain, 'bandpass', 1700);
      this.tone('triangle', 190, t, 0.07, 0.18, this.musicGain, { slideTo: 120 });
    }
    if (b % 2 === 0) {
      this.noise(t + (b % 4 === 2 ? spb * 0.16 : 0), 0.028, b === 14 ? 0.05 : 0.028, this.musicGain, 'highpass', 7200);
    }
    const lead = [12, null, 15, 19, null, 22, 19, null, 15, null, 12, 10, null, 12, 15, null];
    const n = lead[b];
    if (n !== null && bar % 2 === 1) {
      this.tone('square', freq(rootSt + n + 24), t, spb * 1.4, 0.07, this.musicGain, { delaySend: 0.5 });
    }
    if (b === 14 && bar === 3) {
      this.tone('sine', freq(36), t, 0.5, 0.12, this.musicGain, { delaySend: 0.7 });
      this.tone('sine', freq(43), t + 0.09, 0.5, 0.09, this.musicGain, { delaySend: 0.7 });
    }
  }

  now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  flip() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone('square', 170, t, 0.05, 0.2, this.sfxGain, { slideTo: 70 });
    this.noise(t, 0.03, 0.1, this.sfxGain, 'highpass', 3000);
  }

  bumper() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone('triangle', 520, t, 0.12, 0.3, this.sfxGain, { slideTo: 190 });
    this.tone('square', 1040, t, 0.05, 0.08, this.sfxGain, { slideTo: 500 });
  }

  sling() {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.06, 0.2, this.sfxGain, 'bandpass', 2400);
    this.tone('square', 340, t, 0.07, 0.14, this.sfxGain, { slideTo: 680 });
  }

  target() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone('square', 830, t, 0.07, 0.2);
    this.tone('square', 1245, t + 0.07, 0.12, 0.2);
  }

  spinner() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone('square', 660, t, 0.04, 0.12, this.sfxGain, { slideTo: 990 });
  }

  wall(speed) {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.04, Math.min(0.16, speed / 6000), this.sfxGain, 'lowpass', 900);
  }

  launch(charge) {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.22, 0.18 + charge * 0.12, this.sfxGain, 'bandpass', 500 + charge * 1500);
    this.tone('sine', 90, t, 0.18, 0.35, this.sfxGain, { slideTo: 45 });
  }

  drain() {
    if (!this.ctx) return;
    const t = this.now();
    this.tone('sawtooth', 300, t, 0.5, 0.22, this.sfxGain, { slideTo: 55 });
  }

  save() {
    if (!this.ctx) return;
    const t = this.now();
    [440, 554, 659, 880].forEach((f, i) => this.tone('square', f, t + i * 0.06, 0.1, 0.16));
  }

  jackpot() {
    if (!this.ctx) return;
    const t = this.now();
    [440, 523, 659, 880, 1046, 1318].forEach((f, i) =>
      this.tone('square', f, t + i * 0.055, 0.14, 0.2, this.sfxGain, { delaySend: 0.4 })
    );
    this.noise(t, 0.5, 0.14, this.sfxGain, 'highpass', 5000);
  }

  extraBall() {
    if (!this.ctx) return;
    const t = this.now();
    [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) =>
      this.tone('square', f, t + i * 0.08, 0.16, 0.22, this.sfxGain, { delaySend: 0.35 })
    );
  }

  levelup() {
    if (!this.ctx) return;
    const t = this.now();
    [330, 415, 494, 659].forEach((f, i) => this.tone('square', f, t + i * 0.05, 0.09, 0.15));
  }

  start() {
    if (!this.ctx) return;
    const t = this.now();
    [220, 330, 440, 660].forEach((f, i) => this.tone('square', f, t + i * 0.07, 0.12, 0.2));
  }

  gameover() {
    if (!this.ctx) return;
    const t = this.now();
    [440, 349, 293, 220, 146].forEach((f, i) =>
      this.tone('triangle', f, t + i * 0.16, 0.25, 0.25, this.sfxGain, { delaySend: 0.3 })
    );
  }
}
