/** Low hum of the door and a rush of air when you step through. All made here, no recordings. */
export class Sound {
  private c?: AudioContext; private hum?: GainNode; private low?: BiquadFilterNode; private air?: AudioBuffer;
  start() {
    if (this.c) { void this.c.resume(); return; }
    const c = this.c = new AudioContext(); this.hum = c.createGain(); this.hum.gain.value = 0; this.low = c.createBiquadFilter(); this.low.frequency.value = 240;
    for (const [f, g] of [[55, .5], [55.4, .5], [82.5, .25], [110.3, .12]]) { const o = c.createOscillator(), v = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; v.gain.value = g * .25; o.connect(v).connect(this.low); o.start(); }
    this.low.connect(this.hum).connect(c.destination);
    this.air = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.air.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  /** far: metres to the door. */
  near(far: number, inside: boolean) { if (this.c && this.hum && this.low) { this.hum.gain.setTargetAtTime(inside ? .1 : .16 / (1 + far * far), this.c.currentTime, .2); this.low.frequency.setTargetAtTime(inside ? 150 : 320, this.c.currentTime, .3); } }
  rush(loud = .3, long = 1.1) {
    const c = this.c; if (!c || !this.air) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.air; f.type = 'bandpass'; f.Q.value = .8;
    f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(1500, t + long * .35); f.frequency.exponentialRampToValueAtTime(140, t + long); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + long * .3); g.gain.exponentialRampToValueAtTime(.0001, t + long); s.connect(f).connect(g).connect(c.destination); s.start(); s.stop(t + long);
  }
  stop() { void this.c?.suspend(); }
}
