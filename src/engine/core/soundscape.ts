/**
 * Procedural winter soundscape — no audio assets.
 * Wind: looped 12s noise bed, low-passed by irrational-ratio LFOs.
 * Music: a slow music-box motif with detuned partials.
 * Space: algorithmic "fresh snow" impulse response (short, dry, pre-delayed).
 * Master: glue compressor -> high shelf -> trim, loosely following the
 * Vitrine soundscape gain staging.
 */

const MOTIF = [
  // A gentle original six-note music-box motif (MIDI note, start beat, length).
  { note: 79, at: 0, len: 1.4 },
  { note: 81, at: 1.6, len: 1.2 },
  { note: 83, at: 3.2, len: 2.2 },
  { note: 81, at: 5.8, len: 1.2 },
  { note: 79, at: 7.4, len: 1.4 },
  { note: 76, at: 9.2, len: 1.2 },
  { note: 74, at: 10.8, len: 2.8 },
  { note: 79, at: 14.4, len: 3.6 },
];
const MOTIF_BEATS = 19;
const BEAT_SECONDS = 0.72;

function midiToHz(note: number) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

export class SoundscapeController {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private motifTimer: ReturnType<typeof setInterval> | null = null;
  private nextMotifStart = 0;
  private revision = 0;
  private started = false;

  get isMuted() {
    return !this.started;
  }

  private makeNoiseBuffer(ctx: AudioContext, seconds: number) {
    // Brown-ish noise, two independent channels, cross-faded loop seam.
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    const fade = Math.floor(ctx.sampleRate * 0.5);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        data[i] = data[length - fade + i] * (1 - t) + data[i] * t;
      }
    }
    return buffer;
  }

  private makeSnowIR(ctx: AudioContext) {
    // Fresh snow: short 0.35s tail, k~26, 12ms pre-delay, damped highs.
    const seconds = 0.35;
    const length = Math.floor(ctx.sampleRate * seconds);
    const ir = ctx.createBuffer(2, length, ctx.sampleRate);
    const preDelay = Math.floor(ctx.sampleRate * 0.012);
    for (let channel = 0; channel < 2; channel++) {
      const data = ir.getChannelData(channel);
      let damp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / ctx.sampleRate;
        const fadeIn = Math.min(1, i / Math.max(1, preDelay));
        const noise = Math.random() * 2 - 1;
        const coefficient = 0.35 + 0.4 * (i / length);
        damp += coefficient * (noise - damp);
        data[i] = damp * fadeIn * Math.exp(-26 * t) * (1 - i / length);
      }
    }
    return ir;
  }

  private buildGraph(ctx: AudioContext) {
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.2;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.22;

    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 6200;
    shelf.gain.value = -4.5;

    const master = ctx.createGain();
    master.gain.value = 0.75;
    compressor.connect(shelf).connect(master).connect(ctx.destination);
    this.master = master;

    const convolver = ctx.createConvolver();
    convolver.buffer = this.makeSnowIR(ctx);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.12;
    const send = ctx.createGain();
    send.gain.value = 1;
    send.connect(convolver).connect(reverbReturn).connect(compressor);
    this.reverbSend = send;

    // ————— Wind bed —————
    const noise = ctx.createBufferSource();
    noise.buffer = this.makeNoiseBuffer(ctx, 12);
    noise.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 520;
    lowpass.Q.value = 0.6;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    noise.connect(lowpass).connect(windGain).connect(compressor);
    windGain.connect(send);

    // Two irrational-ratio LFOs keep the wind from sounding periodic.
    for (const [ratio, depth, base] of [
      [Math.SQRT2, 240, 0],
      [1.6180339887, 140, 0],
    ] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 * ratio;
      const amount = ctx.createGain();
      amount.gain.value = depth;
      lfo.connect(amount).connect(lowpass.frequency);
      lfo.start(ctx.currentTime + base);
    }
    const breathLfo = ctx.createOscillator();
    breathLfo.frequency.value = 0.031;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.05;
    breathLfo.connect(breathDepth).connect(windGain.gain);
    breathLfo.start();

    noise.start();
  }

  /** One music-box note: fundamental + two decaying partials. */
  private pluck(ctx: AudioContext, destination: AudioNode, hz: number, at: number, len: number, velocity = 0.16) {
    const partials: Array<[number, number, number]> = [
      [1, 1, len],
      [2.756, 0.32, len * 0.45],
      [5.404, 0.08, len * 0.2],
    ];
    for (const [ratio, level, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz * ratio;
      osc.detune.value = (Math.random() - 0.5) * 6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(velocity * level, at + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.2, decay));
      osc.connect(gain).connect(destination);
      osc.start(at);
      osc.stop(at + Math.max(0.3, decay) + 0.1);
    }
  }

  private scheduleMotif() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.reverbSend) return;
    const horizon = ctx.currentTime + 1.5;
    while (this.nextMotifStart < horizon) {
      for (const { note, at, len } of MOTIF) {
        const when = this.nextMotifStart + at * BEAT_SECONDS + (Math.random() - 0.5) * 0.03;
        const velocity = 0.1 + Math.random() * 0.04;
        this.pluck(ctx, this.master, midiToHz(note), when, len * BEAT_SECONDS * 1.6, velocity);
        this.pluck(ctx, this.reverbSend, midiToHz(note), when, len * BEAT_SECONDS * 1.6, velocity * 0.9);
      }
      this.nextMotifStart += MOTIF_BEATS * BEAT_SECONDS;
    }
  }

  /** Called from a user gesture; safe to call repeatedly. */
  async setMuted(muted: boolean) {
    const revision = ++this.revision;
    if (this.motifTimer) clearInterval(this.motifTimer);
    this.motifTimer = null;
    if (muted) {
      if (this.ctx) await this.ctx.suspend();
      if (revision !== this.revision) return;
      this.started = false;
      return;
    }
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.buildGraph(this.ctx);
    }
    await this.ctx.resume();
    if (revision !== this.revision) return;
    this.nextMotifStart = Math.max(this.nextMotifStart, this.ctx.currentTime + 0.4);
    this.scheduleMotif();
    this.motifTimer = setInterval(() => this.scheduleMotif(), 500);
    this.started = true;
  }

  chime() {
    if (!this.started || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    [76, 83, 88].forEach((note, i) => this.pluck(ctx, this.master!, midiToHz(note), ctx.currentTime + i * 0.12, 0.9, 0.09));
  }

  async dispose() {
    ++this.revision;
    if (this.motifTimer) clearInterval(this.motifTimer);
    this.motifTimer = null;
    this.started = false;
    if (this.ctx && this.ctx.state !== 'closed') await this.ctx.close();
    this.ctx = null;
  }
}
