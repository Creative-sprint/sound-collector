import { render } from './synth.js';
import { SOUNDS, ROLE_MIX } from '../data/catalog.js';
import { STEP } from './time.js';

// One audio graph for the whole app:
//   voice -> gain -> pan -> meter -> limiter -> speakers
//                                 -> reverb -^
// A "voice" is one playing instance of a sound. Each sound sits left or right
// according to where its element is in the painting, at a level set by its
// role, and they all share one reverb so they sound like one room.

export class Engine {
  constructor() {
    this.ctx = null;
    this.buffers = new Map(); // "sound@variant" -> { fwd, rev, loop }
    this.voices = new Set();
    this.listeners = new Set();
    this.ready = false;
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, detail) { this.listeners.forEach((fn) => fn(type, detail)); }

  // Browsers only allow sound after a click, so this runs from the first one.
  // `wanted` lists [sound, variant] pairs to have ready before returning.
  async start(wanted = [], progress) {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
      this.out = ctx.createDynamicsCompressor();
      this.out.threshold.value = -16;
      this.out.knee.value = 10;
      this.out.ratio.value = 5;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.out.connect(this.master).connect(ctx.destination);
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = impulse(ctx, 3.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.6;
      this.reverb.connect(wet).connect(this.out);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
    for (let i = 0; i < wanted.length; i++) {
      this.ensure(...wanted[i]);
      progress?.((i + 1) / wanted.length);
      await new Promise((r) => setTimeout(r)); // let the page breathe between sounds
    }
    this.ready = true;
  }

  // Make a sound if it has not been made yet. `variant` is an index into the
  // sound's shortlist, or 'call' for an animal's voice.
  ensure(id, variant = 0) {
    const key = `${id}@${variant}`;
    let b = this.buffers.get(key);
    if (b) return b;
    const s = SOUNDS[id];
    const recipe = variant === 'call' ? s.call : s.variants[variant].make;
    const { chs, loop } = render(recipe);
    const mk = (flip) => {
      const buf = this.ctx.createBuffer(2, chs[0].length, 44100);
      chs.forEach((d, ch) => buf.copyToChannel(flip ? Float32Array.from(d).reverse() : d, ch));
      return buf;
    };
    b = { fwd: mk(false), rev: mk(true), loop };
    this.buffers.set(key, b);
    return b;
  }

  duration(id, variant) { return this.ensure(id, variant).fwd.duration; }

  // Start a voice now or at an exact time. Returns a handle.
  voice(id, variant = 0, { when = 0, offset = 0, rate = 1, reverse = false, gain = 1, semi = 0, attack = 0.01, hold = 0, pan, tag = 'tap' } = {}) {
    const ctx = this.ctx, s = SOUNDS[id], b = this.ensure(id, variant);
    const role = ROLE_MIX[s.role];
    const mix = { gain: role.gain * (s.trim ?? 1) * (s.variants[variant]?.gain ?? 1), send: role.send };
    const at = Math.max(when, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = reverse ? b.rev : b.fwd;
    src.loop = b.loop;
    src.playbackRate.value = Math.max(0.05, rate);
    src.detune.value = semi * 100;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain * mix.gain, at + attack);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan ?? Math.max(-0.7, Math.min(0.7, (s.at[0] - 0.5) * 1.4));
    const meter = ctx.createAnalyser();
    meter.fftSize = 256;
    const send = ctx.createGain();
    send.gain.value = mix.send;
    src.connect(amp).connect(panner).connect(meter);
    meter.connect(this.out);
    meter.connect(send).connect(this.reverb);
    src.start(at, Math.min(Math.max(0, offset), src.buffer.duration - 0.001));

    const v = { id, tag, src, amp, meter, mix, done: false, data: new Float32Array(meter.fftSize), level: 0 };
    v.setGain = (g, time = 0.06) => amp.gain.setTargetAtTime(g * mix.gain, ctx.currentTime, time);
    v.setRate = (r) => src.playbackRate.setTargetAtTime(Math.max(0.05, r), ctx.currentTime, 0.05);
    v.stop = (fade = 0.15, from = ctx.currentTime) => {
      if (v.done) return;
      v.done = true;
      amp.gain.cancelScheduledValues(from);
      amp.gain.setTargetAtTime(0, from, fade / 3);
      try { src.stop(from + fade + 0.05); } catch { /* already stopped */ }
    };
    // A held note: sound for `hold` seconds, then release.
    if (hold) {
      amp.gain.setTargetAtTime(0, at + hold, 0.06);
      src.stop(at + hold + 0.4);
    }
    src.onended = () => {
      v.done = true;
      setTimeout(() => { try { meter.disconnect(); } catch { /* gone */ } this.voices.delete(v); }, 3500);
    };
    this.voices.add(v);
    return v;
  }

  stopAll(tag) {
    this.voices.forEach((v) => { if (!tag || v.tag === tag) v.stop(0.25); });
  }

  // Loudness of each sounding sound, 0 to 1. Called once per frame.
  levels() {
    const out = {};
    this.voices.forEach((v) => {
      v.meter.getFloatTimeDomainData(v.data);
      let sum = 0;
      for (let i = 0; i < v.data.length; i++) sum += v.data[i] * v.data[i];
      const rms = Math.sqrt(sum / v.data.length);
      v.level += (Math.min(1, rms * 6) - v.level) * 0.3;
      if (v.level > 0.01) out[v.id] = Math.max(out[v.id] ?? 0, v.level);
    });
    return out;
  }

  // What a click on the painting plays. Loops run for a few seconds; struck
  // and held sounds play the notes given (see score.lick), or a single note.
  preview(id, variant = 0, { notes, semi = 0, pan } = {}) {
    if (!this.ready) return;
    const s = SOUNDS[id];
    this.voices.forEach((v) => { if (v.id === id && v.tag === 'tap') v.stop(0.3); });
    const now = this.ctx.currentTime + 0.03;
    if (s.kind === 'loop') {
      const v = this.voice(id, variant, { attack: 0.5, pan });
      v.stop(1.5, now + 5);
      return;
    }
    const list = notes?.length ? notes : [{ step: 0, semi: 0, vel: 1, len: 6 }];
    list.forEach((n) => {
      this.voice(id, variant, {
        when: now + n.step * STEP, semi: n.semi + semi, gain: n.vel, pan,
        attack: s.kind === 'hold' ? 0.05 : 0.004,
        hold: s.kind === 'hold' ? (n.len ?? 4) * STEP * 0.92 : 0,
      });
    });
  }

  call(id) {
    if (this.ready && SOUNDS[id].call) this.voice(id, 'call', { gain: 1.3 });
  }
}

// A soft synthetic hall: decaying noise that darkens towards the tail.
function impulse(ctx, seconds) {
  const n = Math.floor(seconds * ctx.sampleRate);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const w = (Math.random() * 2 - 1) * Math.pow(1 - t, 3);
      last += (w - last) * (0.9 - 0.75 * t);
      d[i] = last;
    }
  }
  return buf;
}
