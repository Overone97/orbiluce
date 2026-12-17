// ───────────────────────── Son : 100 % procédural (WebAudio) ─────────────────────────
// Aucun fichier audio : tout est synthétisé, donc aucun problème de droits.

const Sfx = {
  ctx: null, out: null, sfx: null, mus: null, verb: null, noise: null,
  musicTimer: 0, nextBar: 0, bar: 0, intensity: 0,

  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.out = c.createGain(); this.out.gain.value = 0.9;
    this.out.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = Save.d.sound ? 1 : 0; this.sfx.connect(this.out);
    this.mus = c.createGain(); this.mus.gain.value = Save.d.music ? 0.55 : 0; this.mus.connect(this.out);
    // Réverbe : réponse impulsionnelle générée (bruit à décroissance exponentielle).
    const len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.5; this.verb.connect(wet); wet.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.nextBar = c.currentTime + 0.2;
    this.musicTimer = setInterval(() => this.schedule(), 60);
  },
  setSound(on) { if (this.sfx) this.sfx.gain.value = on ? 1 : 0; },
  setMusic(on) { if (this.mus) this.mus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.3); },
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); },
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); },

  midi: n => 440 * Math.pow(2, (n - 69) / 12),

  tone(freq, t0, dur, type = 'sine', vol = 0.2, dest = this.sfx, verb = 0, attack = 0.004) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest);
    if (verb) { const s = c.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verb); }
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  },
  noiseHit(t0, dur, f0, f1, vol, q = 1.2, type = 'bandpass') {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t0); src.stop(t0 + dur + 0.05);
  },

  ok() { return this.ctx && this.ctx.state === 'running'; },
  launch() { if (!this.ok()) return; this.noiseHit(this.ctx.currentTime, 0.2, 500, 2600, 0.22); },
  capture(n, perfect) {
    if (!this.ok()) return;
    const t = this.ctx.currentTime, sc = [0, 2, 4, 7, 9], k = Math.min(n, 11);
    const m = 74 + sc[k % 5] + 12 * Math.floor(k / 5);
    this.tone(this.midi(m), t, 0.55, 'sine', 0.2, this.sfx, 0.35);
    this.tone(this.midi(m - 12), t, 0.4, 'triangle', 0.08);
    if (perfect) [12, 19, 24].forEach((d, i) => this.tone(this.midi(m + d), t + 0.05 + i * 0.045, 0.5, 'sine', 0.06, this.sfx, 0.6));
  },
  relight() { if (!this.ok()) return; this.tone(this.midi(69), this.ctx.currentTime, 0.25, 'sine', 0.08); },
  dust(chain) {
    if (!this.ok()) return;
    const sc = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    this.tone(this.midi(86 + sc[Math.min(chain, sc.length - 1)]), this.ctx.currentTime, 0.12, 'sine', 0.06, this.sfx, 0.2);
  },
  warn() { if (!this.ok()) return; this.tone(980, this.ctx.currentTime, 0.06, 'square', 0.035); },
  burn() { if (!this.ok()) return; const t = this.ctx.currentTime; this.noiseHit(t, 0.4, 900, 120, 0.25, 0.8, 'lowpass'); this.tone(110, t, 0.35, 'sine', 0.2); },
  die() {
    if (!this.ok()) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.7);
    f.type = 'lowpass'; f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(150, t + 0.7);
    g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(f); f.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.85);
    this.noiseHit(t, 0.5, 2000, 200, 0.15);
  },
  zone() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    [62, 69, 74, 78, 81].forEach((m, i) => this.tone(this.midi(m), t + i * 0.07, 2.2, 'sine', 0.07, this.sfx, 0.8, 0.05));
  },
  revive() {
    if (!this.ok()) return;
    const t = this.ctx.currentTime;
    [74, 78, 81, 86, 90].forEach((m, i) => this.tone(this.midi(m), t + i * 0.05, 0.6, 'triangle', 0.08, this.sfx, 0.6));
  },
  tick(k) { if (!this.ok()) return; this.tone(700 + k * 700, this.ctx.currentTime, 0.04, 'sine', 0.035); },
  // Carillon doux des pages d'histoire (pentatonique, réverbéré)
  page(i) { if (!this.ok()) return; const t = this.ctx.currentTime, n = [72, 74, 76, 79, 81, 84][i % 6]; this.tone(this.midi(n), t, 1.2, 'sine', 0.05, this.sfx, 0.7, 0.02); this.tone(this.midi(n + 7), t + 0.08, 1.0, 'triangle', 0.025, this.sfx, 0.7, 0.02); },
  memory() { if (!this.ok()) return; const t = this.ctx.currentTime; [76, 79, 83, 88].forEach((m, i) => this.tone(this.midi(m), t + i * 0.14, 1.4, 'sine', 0.05, this.sfx, 0.8, 0.02)); },
  ui() { if (!this.ok()) return; this.tone(660, this.ctx.currentTime, 0.08, 'sine', 0.06); },
  buy() { if (!this.ok()) return; const t = this.ctx.currentTime; [79, 83, 86, 91].forEach((m, i) => this.tone(this.midi(m), t + i * 0.06, 0.4, 'sine', 0.08, this.sfx, 0.5)); },

  // Musique d'ambiance générative : nappes + arpèges pentatoniques, ne se répète jamais.
  schedule() {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const barLen = 60 / 76 * 4;
    const chords = [[50, 57, 60, 64, 69], [46, 53, 57, 62, 65], [53, 57, 60, 64, 67], [48, 55, 60, 62, 67]];
    while (this.nextBar < c.currentTime + 0.25) {
      const t0 = this.nextBar, ch = chords[this.bar % 4];
      for (let i = 0; i < 4; i++) {
        const o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
        o.type = i % 2 ? 'triangle' : 'sine';
        o.frequency.value = this.midi(ch[i]); o.detune.value = (Math.random() - 0.5) * 12;
        f.type = 'lowpass'; f.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.035, t0 + 1.1);
        g.gain.linearRampToValueAtTime(0.028, t0 + barLen - 0.2);
        g.gain.linearRampToValueAtTime(0.0001, t0 + barLen + 0.9);
        o.connect(f); f.connect(g); g.connect(this.mus);
        const s = c.createGain(); s.gain.value = 0.6; g.connect(s); s.connect(this.verb);
        o.start(t0); o.stop(t0 + barLen + 1);
      }
      for (let k = 0; k < 8; k++) {
        if (Math.random() < 0.42 + this.intensity * 0.08) {
          const n = ch[(Math.random() * ch.length) | 0] + (Math.random() < 0.5 ? 12 : 24);
          this.tone(this.midi(n), t0 + k * barLen / 8, 0.9, 'sine', 0.03 + this.intensity * 0.004, this.mus, 0.9);
        }
      }
      if (this.intensity >= 1) {
        [0, 2].forEach(b => this.tone(this.midi(ch[0] - 12), t0 + b * barLen / 4, 0.7, 'sine', 0.09, this.mus));
      }
      this.nextBar += barLen; this.bar++;
    }
  },
};
