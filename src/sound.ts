/** Every sound is made here, no recordings: a bed for each world, the door's rush of air, and the notes and thuds of things you touch. */
type Bed = { kind: BiquadFilterType; f: number; q: number; loud: number; sway: number; tones?: number[] };
const BEDS: Record<string, Bed> = {
  space: { kind: 'lowpass', f: 90, q: 1, loud: .5, sway: .1, tones: [55, 55.4, 82.5, 110.3] }, reef: { kind: 'lowpass', f: 260, q: 2, loud: .8, sway: .5 },
  city: { kind: 'highpass', f: 1900, q: .4, loud: .13, sway: .06, tones: [58, 87.2] }, cave: { kind: 'bandpass', f: 210, q: 3, loud: .4, sway: .3, tones: [98, 147.2] }, gallery: { kind: 'lowpass', f: 140, q: 1, loud: .4, sway: .3, tones: [65.4, 98, 130.8] }, forest: { kind: 'bandpass', f: 420, q: 1.1, loud: .34, sway: .7 },
};
export class Sound {
  private c?: AudioContext; private main!: GainNode; private hall!: ConvolverNode; private air!: AudioBuffer; private beds: Record<string, GainNode> = {}; private vol = .8;
  start() {
    if (this.c) { void this.c.resume(); return; }
    const c = this.c = new AudioContext(), lim = c.createDynamicsCompressor(); this.main = c.createGain(); this.main.gain.value = this.vol; this.main.connect(lim).connect(c.destination);
    this.air = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const d = this.air.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const echo = c.createBuffer(2, c.sampleRate * 2.6, c.sampleRate); for (let k = 0; k < 2; k++) { const e = echo.getChannelData(k); for (let i = 0; i < e.length; i++) e[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / e.length, 3); }
    this.hall = c.createConvolver(); this.hall.buffer = echo; const wet = c.createGain(); wet.gain.value = .5; this.hall.connect(wet).connect(this.main);
  }
  volume(v: number) { this.vol = v; if (this.c) this.main.gain.setTargetAtTime(v, this.c.currentTime, .05); }
  /** How loud each world's own sound is right now, 0 to 1. */
  hear(id: string, level: number) {
    const c = this.c; if (!c) return; let g = this.beds[id];
    if (!g) { if (level < .01) return; const b = BEDS[id]; g = this.beds[id] = c.createGain(); g.gain.value = 0; g.connect(this.main); const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(), lfo = c.createOscillator(), dep = c.createGain(); s.buffer = this.air; s.loop = true; f.type = b.kind; f.frequency.value = b.f; f.Q.value = b.q; v.gain.value = b.loud; lfo.frequency.value = .13; dep.gain.value = b.loud * b.sway; lfo.connect(dep).connect(v.gain); s.connect(f).connect(v).connect(g); s.start(); lfo.start();
      if (b.tones) { const low = c.createBiquadFilter(); low.frequency.value = 260; low.connect(g); b.tones.forEach((t, i) => { const o = c.createOscillator(), w = c.createGain(); o.type = 'sawtooth'; o.frequency.value = t; w.gain.value = .09 / (1 + i); o.connect(w).connect(low); o.start(); }); } }
    g.gain.setTargetAtTime(level * .5, c.currentTime, .25);
  }
  private puff(kind: BiquadFilterType, f0: number, f1: number, loud: number, long: number, wait = 0, hall = false) { const c = this.c; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + wait; s.buffer = this.air; f.type = kind; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + long); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + Math.min(.02, long / 4)); g.gain.exponentialRampToValueAtTime(.0001, t + long); s.connect(f).connect(g).connect(this.main); if (hall) g.connect(this.hall); s.start(t, Math.random() * 2); s.stop(t + long + .05); }
  private tone(type: OscillatorType, f0: number, f1: number, loud: number, long: number, wait = 0, hall = true) { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + wait; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + long); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + long); o.connect(g).connect(this.main); if (hall) g.connect(this.hall); o.start(t); o.stop(t + long + .05); }
  /** A struck crystal. */
  ping(f: number, loud: number, wait = 0) { this.tone('sine', f, f, .22 * loud, 2.4, wait); this.tone('sine', f * 2.76, f * 2.76, .07 * loud, 1.1, wait); this.tone('sine', f * 5.4, f * 5.4, .03 * loud, .5, wait); }
  drip() { this.tone('sine', 700 + Math.random() * 500, 1700, .06, .09); }
  plop() { this.tone('sine', 190, 520, .16, .13); this.tone('sine', 260, 640, .09, .1, .1); }
  boom(wait: number, loud: number) { this.puff('lowpass', 420, 50, loud, 2, wait, true); this.tone('sine', 90, 34, loud * .5, .7, wait); }
  thud() { this.puff('lowpass', 900, 120, .4, .5); this.puff('highpass', 2500, 1800, .05, .9, .08); }
  crackle() { for (let i = 0; i < 16; i++) this.puff('bandpass', 1400 + Math.random() * 2600, 900, .16 + Math.random() * .3, .03 + Math.random() * .03, Math.random() * 1.3); }
  whale() { for (const [f0, f1, long, wait] of [[130, 210, 2.6, 0], [215, 120, 2.2, 2.8], [105, 290, 3.2, 6], [240, 95, 3.4, 9.6]]) { this.tone('sine', f0, f1, .26, long, wait); this.tone('triangle', f0 * 2, f1 * 2.02, .05, long, wait); } }
  whoosh() { this.puff('bandpass', 2600, 300, .16, 1.3, 0, true); }
  rush(loud = .3, long = 1.1) { const c = this.c; if (!c) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.air; f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(1500, t + long * .35); f.frequency.exponentialRampToValueAtTime(140, t + long); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + long * .3); g.gain.exponentialRampToValueAtTime(.0001, t + long); s.connect(f).connect(g).connect(this.main); s.start(); s.stop(t + long); }
  stop() { void this.c?.suspend(); }
}
