// Every sound in the app is made here, as plain arithmetic into sample arrays.
// Nothing is downloaded. Pitched sounds are built on D so that the whole
// collection shares one key; tempo-locked loops are built on the bar length.

import { BAR } from './time.js';

export const SR = 44100;
const TAU = Math.PI * 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const samples = (sec) => new Float32Array(Math.ceil(sec * SR - 1e-6));

function white(sec, seed) {
  const r = rng(seed), d = samples(sec);
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  return d;
}

function pink(sec, seed) {
  const r = rng(seed), d = samples(sec);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < d.length; i++) {
    const w = r() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
  }
  return d;
}

// A standard two-pole filter whose settings can be changed while it runs.
class Filter {
  constructor(type, f, q = 0.707) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(type, f, q); }
  set(type, f, q = 0.707) {
    const w = (TAU * Math.min(f, SR * 0.45)) / SR, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2;
    if (type === 'lowpass') { b1 = 1 - cs; b0 = b2 = b1 / 2; }
    else if (type === 'highpass') { b1 = -(1 + cs); b0 = b2 = (1 + cs) / 2; }
    else { b0 = al; b1 = 0; b2 = -al; } // bandpass
    const a0 = 1 + al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = (-2 * cs) / a0; this.a2 = (1 - al) / a0;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
  all(d) { for (let i = 0; i < d.length; i++) d[i] = this.run(d[i]); return d; }
}

// Fold the tail of a render over its head so it repeats without a click.
// Equal-power for noise; linear when the material repeats exactly (tones).
function loopify(d, loopSec, fadeSec, linear = false) {
  const n = Math.round(loopSec * SR), f = Math.floor(fadeSec * SR);
  const out = d.slice(0, n);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    out[i] = linear
      ? d[i] * t + d[n + i] * (1 - t)
      : d[i] * Math.sin((t * Math.PI) / 2) + d[n + i] * Math.cos((t * Math.PI) / 2);
  }
  return out;
}

function norm(chs, peak) {
  let max = 0;
  for (const d of chs) for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i]));
  if (max > 0) for (const d of chs) for (let i = 0; i < d.length; i++) d[i] *= peak / max;
  return chs;
}

// Short fade at both ends of a one-shot so it never clicks, forwards or reversed.
function edges(d, sec = 0.004) {
  const n = Math.min(Math.floor(sec * SR), d.length >> 1);
  for (let i = 0; i < n; i++) { d[i] *= i / n; d[d.length - 1 - i] *= i / n; }
  return d;
}

const ring = (t, attack, decay) => (t < 0 ? 0 : t < attack ? t / attack : Math.exp((-6.9 * (t - attack)) / decay));
const saw = (phase, harmonics) => {
  let s = 0;
  for (let h = 1; h <= harmonics; h++) s += Math.sin(phase * h) / h;
  return s * 0.6;
};

const GEN = {
  // Moving air: pink noise through band-passes that sweep slowly.
  wind({ L = 12, bands, seed = 1 }) {
    const X = 1.5;
    const chs = [0, 1].map((ch) => {
      const src = pink(L + X, seed + ch * 17), out = samples(L + X);
      bands.forEach(([centre, depth, cycles, phase, gain, q]) => {
        const f = new Filter('bandpass', centre, q);
        for (let i = 0; i < out.length; i++) {
          const t = i / SR, a = (TAU * cycles * t) / L + phase + ch * 0.5;
          if (i % 32 === 0) f.set('bandpass', centre + depth * Math.sin(a), q);
          out[i] += f.run(src[i]) * gain * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(a - 0.6)));
        }
      });
      return loopify(out, L, X);
    });
    return { chs: norm(chs, 0.7), loop: true };
  },

  // Leaves and branches: gusts of filtered noise, optional wooden creaks and rain ticks.
  rustle({ L = 8, f = 3800, q = 0.7, gusts = 2, flutter = 7.3, floor = 0.05, creaks = [], ticks = 0, seed = 2 }) {
    const X = 1;
    const chs = [0, 1].map((ch) => {
      const d = new Filter('bandpass', f, q).all(white(L + X, seed + ch * 31));
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        const gust = Math.pow(0.5 + 0.5 * Math.sin((TAU * gusts * t) / L - 1 + ch * 0.4), 2);
        const fl = 0.6 + 0.4 * Math.sin(TAU * flutter * t) * Math.sin(TAU * 1.1 * t + ch);
        d[i] *= floor + 0.5 * gust * fl;
      }
      const r = rng(seed + 99 + ch);
      for (let k = 0; k < ticks; k++) {
        const at = Math.floor(r() * L * SR), amp = 0.15 + 0.25 * r(), fq = 1800 + 2600 * r();
        for (let i = 0; i < 900 && at + i < d.length; i++) d[at + i] += amp * Math.sin((TAU * fq * i) / SR) * Math.exp(-i / 140);
      }
      const out = loopify(d, L, X);
      creaks.forEach(([at, f0, f1, len, amp = 0.2]) => {
        const bp = new Filter('bandpass', 520, 3);
        let ph = 0;
        for (let i = 0; i < len * SR; i++) {
          const t = i / SR, u = t / len;
          ph += (TAU * (f0 + (f1 - f0) * u)) / SR;
          const rough = 0.5 + 0.5 * Math.sin(TAU * 23 * t);
          const env = Math.sin(Math.PI * u) ** 1.5;
          out[Math.floor(at * SR) + i] += bp.run(saw(ph, 8) * rough * env) * amp * (ch ? 0.8 : 1);
        }
      });
      return out;
    });
    return { chs: norm(chs, 0.6), loop: true };
  },

  // A held chord of pure tones. Frequencies are multiples of 1/8 Hz so the
  // 8-second loop closes exactly.
  hum({ tones, bp }) {
    const L = 8;
    const chs = [0, 1].map((ch) => {
      const d = samples(L * 2);
      tones.forEach(([f, a], k) => {
        const g = a * ((k + ch) % 2 ? 0.75 : 1);
        for (let i = 0; i < d.length; i++) d[i] += g * Math.sin((TAU * f * i) / SR);
      });
      if (bp) new Filter('bandpass', bp[0], bp[1]).all(d);
      return d.slice(L * SR); // second pass, so the filter has settled
    });
    return { chs: norm(chs, 0.6), loop: true };
  },

  // Struck metal or glass: a handful of partials that die away at different speeds.
  chime({ base, parts, grace = 0, lp = 0, strike = 0, seed = 3 }) {
    const len = Math.max(...parts.map((p) => p[2])) + grace + 0.1;
    const d = samples(len);
    const hits = grace ? [[0, 0.5, 1.5], [grace, 1, 1]] : [[0, 1, 1]];
    hits.forEach(([at, amp, ratio]) => {
      parts.forEach(([r, a, decay]) => {
        for (let i = Math.floor(at * SR); i < d.length; i++) {
          const t = i / SR - at;
          d[i] += amp * a * Math.sin(TAU * base * ratio * r * t) * ring(t, 0.003, decay);
        }
      });
    });
    if (strike) {
      const n = white(0.05, seed);
      for (let i = 0; i < n.length; i++) d[i] += n[i] * strike * Math.exp(-i / 300);
    }
    if (lp) new Filter('lowpass', lp).all(d);
    return { chs: [edges(d)], peak: 0.75 };
  },

  // A dog, roughly: a buzzing tone that drops in pitch, through two mouth resonances.
  bark({ barks, lp = 1700, seed = 4 }) {
    const last = barks[barks.length - 1];
    const d = samples(last[0] + last[3] + 0.3);
    barks.forEach(([at, f0, f1, len, amp = 1], k) => {
      const f1a = new Filter('bandpass', 650, 5), f2a = new Filter('bandpass', 1250, 6);
      const breath = white(len, seed + k);
      let ph = 0;
      for (let i = 0; i < len * SR; i++) {
        const t = i / SR, u = t / len;
        ph += (TAU * f0 * Math.pow(f1 / f0, u)) / SR;
        const growl = 0.6 + 0.4 * Math.sin(TAU * 61 * t);
        const env = Math.min(1, t / 0.012) * Math.pow(1 - u, 1.5);
        const x = (saw(ph, 12) * growl + breath[i] * 0.35) * env;
        d[Math.floor(at * SR) + i] += (f1a.run(x) + f2a.run(x)) * amp;
      }
    });
    new Filter('lowpass', lp).all(d);
    return { chs: [edges(d)], peak: 0.5 };
  },

  // A drop of water: a quick upward blip that rings briefly.
  drip({ base = 880, decay = 0.3, tick = 0.15, seed = 5 }) {
    const d = samples(decay + 0.05), r = rng(seed);
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      ph += (TAU * base * (0.72 + 0.28 * Math.min(1, t / 0.025))) / SR;
      d[i] = Math.sin(ph) * ring(t, 0.002, decay) + (i < 200 ? (r() * 2 - 1) * tick * (1 - i / 200) : 0);
    }
    return { chs: [edges(d)], peak: 0.6 };
  },

  // Crickets that chirp on the beat: one bar long, two insects left and right.
  crickets({ f = 4300, groups = 8, pulses = 3, gap = 0.028, len = 0.012 }) {
    const chs = [0, 1].map((ch) => {
      const d = samples(BAR), fq = f + ch * 260;
      for (let g = 0; g < groups; g++) {
        const start = ((g + (ch ? 0.5 : 0)) / groups) * BAR;
        const loud = g % 2 ? 0.7 : 1;
        for (let p = 0; p < pulses; p++) {
          const at = Math.floor((start + p * gap) * SR), n = Math.floor(len * SR);
          for (let i = 0; i < n && at + i < d.length; i++) {
            d[at + i] += loud * Math.sin((TAU * fq * i) / SR) * Math.sin((Math.PI * i) / n);
          }
        }
      }
      return d;
    });
    return { chs: norm(chs, 0.35), loop: true };
  },

  // A continuous insect shimmer that swells once a bar.
  cicada({ f = 5200, am = 45, seed = 6 }) {
    const chs = [0, 1].map((ch) => {
      const d = new Filter('bandpass', f + ch * 300, 9).all(white(BAR * 2, seed + ch));
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        d[i] *= (0.6 + 0.4 * Math.sin(TAU * am * t)) * (0.55 + 0.45 * Math.sin((TAU * t) / BAR + ch));
      }
      return loopify(d, BAR, 0.4);
    });
    return { chs: norm(chs, 0.3), loop: true };
  },

  // A blown pipe, held: a tone with gentle vibrato and breath noise. Two
  // seconds, repeating exactly, so a note can last as long as its part needs.
  flute({ f = 587.5, h2 = 0.3, h3 = 0.1, odd = 0, breath = 0.12, vib = 5, depth = 0.004, seed = 7 }) {
    const L = 2, X = 0.25, d = samples(L + X);
    const air = new Filter('bandpass', f * 2, 2).all(white(L + X, seed));
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      ph += (TAU * f * (1 + depth * Math.sin(TAU * vib * t))) / SR;
      d[i] = Math.sin(ph) + h2 * Math.sin(2 * ph) + h3 * Math.sin(3 * ph) + odd * Math.sin(5 * ph) + air[i] * breath * 4;
    }
    return { chs: [loopify(d, L, X, true)], peak: 0.6, loop: true };
  },

  // Brass, held: two slightly detuned buzzing tones, softened by a low-pass.
  brass({ f = 147, bright = 1400 }) {
    const L = 2, d = samples(L * 2), lp = new Filter('lowpass', bright, 0.9);
    const hs = Math.min(40, Math.floor(8000 / f));
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      d[i] = lp.run(saw(TAU * f * t, hs) + 0.7 * saw(TAU * (f + 0.5) * t, hs));
    }
    return { chs: [d.slice(L * SR)], peak: 0.6, loop: true };
  },

  // A kettle drum on D: a thump whose pitch settles, optionally with a growl in its tail.
  timpani({ f = 73.42, decay = 1.6, growl = 0, seed = 8 }) {
    const d = samples(decay + 0.2);
    const thump = new Filter('lowpass', 220).all(white(0.08, seed));
    const rough = new Filter('lowpass', 260).all(white(decay + 0.2, seed + 1));
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      ph += (TAU * f * (1 + 0.5 * Math.exp(-t / 0.02))) / SR;
      d[i] = Math.sin(ph) * ring(t, 0.003, decay) + 0.35 * Math.sin(ph * 1.5) * ring(t, 0.003, decay * 0.5)
        + (i < thump.length ? thump[i] * 3 * (1 - i / thump.length) : 0)
        + growl * rough[i] * 4 * (0.5 + 0.5 * Math.sin(TAU * 28 * t)) * ring(t, 0.05, decay * 0.8);
    }
    return { chs: [edges(d)], peak: 0.8 };
  },

  // Bird calls: short whistles that slide in pitch. Pitches are semitones above D6.
  chirp({ base = 1174.66, notes, tone = 0 }) {
    const last = notes[notes.length - 1];
    const d = samples(last[0] + last[3] + 0.05);
    notes.forEach(([at, s0, s1, len, amp = 1]) => {
      let ph = 0;
      const n = Math.floor(len * SR);
      for (let i = 0; i < n; i++) {
        const u = i / n;
        ph += (TAU * base * Math.pow(2, (s0 + (s1 - s0) * u) / 12)) / SR;
        d[Math.floor(at * SR) + i] += amp * (Math.sin(ph) + tone * Math.sin(2 * ph)) * Math.sin(Math.PI * u) ** 0.7;
      }
    });
    return { chs: [edges(d)], peak: 0.45 };
  },

  // Wood struck: a very short tone with a click on the front.
  block({ f = 880, decay = 0.07, click = 0.5, seed = 9 }) {
    const d = samples(decay * 2 + 0.02), r = rng(seed);
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      d[i] = (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 2.7 * t)) * ring(t, 0.001, decay)
        + (i < 120 ? (r() * 2 - 1) * click * (1 - i / 120) : 0);
    }
    return { chs: [edges(d, 0.001)], peak: 0.6 };
  },

  // A shaker: one or more grains of bright noise.
  shaker({ f = 6000, q = 1.2, grains = [[0, 0.07]], seed = 10 }) {
    const last = grains[grains.length - 1];
    const d = samples(last[0] + last[1] * 2 + 0.02);
    const n = new Filter('bandpass', f, q).all(white(d.length / SR, seed));
    grains.forEach(([at, len]) => {
      for (let i = Math.floor(at * SR); i < d.length; i++) d[i] += n[i] * ring(i / SR - at, 0.005, len * 2);
    });
    return { chs: [edges(d, 0.002)], peak: 0.45 };
  },

  // Someone asleep: in for one bar, out for one bar, in time with the music.
  breath({ hum = 0, sigh = 1, seed = 11 }) {
    const L = BAR * 2;
    const chs = [0, 1].map((ch) => {
      const src = pink(L, seed + ch), d = samples(L);
      const fin = new Filter('bandpass', 950, 1.2), fout = new Filter('bandpass', 480, 1);
      for (let i = 0; i < d.length; i++) {
        const t = i / SR;
        const inh = t < BAR * 0.8 ? Math.sin((Math.PI * t) / (BAR * 0.8)) ** 2 : 0;
        const u = (t - BAR * 0.9) / (BAR * 1.05);
        const exh = u > 0 && u < 1 ? Math.sin(Math.PI * Math.pow(u, 0.6)) ** 2 : 0;
        d[i] = fin.run(src[i]) * inh * 0.8 + fout.run(src[i]) * exh * sigh + hum * exh * 0.05 * Math.sin(TAU * 146.83 * t);
      }
      return d;
    });
    return { chs: norm(chs, 0.4), loop: true };
  },

  // Animal voices for the capture moment. Rough sketches, not recordings.
  roar({ seed = 12 }) {
    const d = new Filter('lowpass', 420, 1.5).all(pink(1.6, seed));
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      d[i] = (d[i] * 6 + 0.5 * saw(TAU * (95 - 25 * t) * t, 6)) * (0.45 + 0.55 * Math.sin(TAU * (30 - 6 * t) * t)) * ring(t, 0.25, 1.3);
    }
    return { chs: [edges(d)], peak: 0.75 };
  },
  trumpet() {
    const d = samples(1.1), lp = new Filter('lowpass', 2600, 1.5);
    let ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / SR, u = t / 1.1;
      ph += (TAU * (330 + 260 * Math.sin(Math.PI * Math.min(1, u * 1.4)) + 14 * Math.sin(TAU * 31 * t))) / SR;
      d[i] = lp.run(saw(ph, 14)) * Math.sin(Math.PI * u) ** 0.6;
    }
    return { chs: [edges(d)], peak: 0.6 };
  },
  whoop() {
    const d = samples(0.9);
    [0, 0.22, 0.44, 0.62].forEach((at, k) => {
      let ph = 0;
      for (let i = 0; i < 0.16 * SR; i++) {
        const u = i / (0.16 * SR);
        ph += (TAU * (420 + 60 * k) * (1 + 0.7 * u)) / SR;
        d[Math.floor(at * SR) + i] += (Math.sin(ph) + 0.4 * Math.sin(2 * ph)) * Math.sin(Math.PI * u);
      }
    });
    return { chs: [edges(d)], peak: 0.5 };
  },
  hiss({ seed = 13 }) {
    const d = new Filter('highpass', 4500).all(white(1.2, seed));
    for (let i = 0; i < d.length; i++) d[i] *= ring(i / SR, 0.15, 1);
    return { chs: [edges(d)], peak: 0.35 };
  },

  // A frog: a rough low tone chopped into quick pulses, which is what makes it
  // a croak and not a note. calls: [when, pitch as a multiple of f, loudness].
  croak({ f = 190, rate = 38, len = 0.5, calls = [[0, 1, 1]], drop = 0.12 }) {
    const last = calls[calls.length - 1];
    const d = samples(last[0] + len + 0.15);
    calls.forEach(([at, ratio = 1, amp = 1]) => {
      const mouth = new Filter('bandpass', f * ratio * 3.2, 2.5), throat = new Filter('bandpass', f * ratio * 1.1, 1.5);
      const n = Math.floor(len * SR), start = Math.floor(at * SR);
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR, u = t / len;
        ph += (TAU * f * ratio * (1 - drop * u)) / SR;
        const pulse = Math.pow(0.5 + 0.5 * Math.cos(TAU * rate * t), 2.5);
        const x = saw(ph, 14) * pulse * Math.min(1, t / 0.02) * Math.pow(1 - u, 0.6);
        d[start + i] += (mouth.run(x) + 0.7 * throat.run(x)) * amp;
      }
    });
    return { chs: [edges(d)], peak: 0.5 };
  },

  // Insect wings: a rough low tone that flutters, drifting nearer and further
  // off. With `dart`, it passes by quickly, three times in the loop.
  buzz({ f = 165, flutter = 31, dart = 0, seed = 15 }) {
    const L = BAR * 2, X = 0.5;
    const chs = [0, 1].map((ch) => {
      const d = samples(L + X), air = new Filter('bandpass', f * 9, 1.2).all(white(L + X, seed + ch));
      const soften = new Filter('lowpass', 2600, 0.7);
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / SR, turn = (TAU * t) / L;
        const near = dart ? Math.pow(0.5 + 0.5 * Math.sin(3 * turn + ch * 0.9), 6) : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(2 * turn + ch * 1.3));
        ph += (TAU * f * (1 + (dart ? 0.08 : 0.02) * Math.sin(3 * turn + ch * 0.9 + 1.2))) / SR;
        const wing = 0.55 + 0.45 * Math.sin(TAU * flutter * t);
        d[i] = soften.run((saw(ph, 18) + air[i] * 0.5) * wing) * near;
      }
      return loopify(d, L, X);
    });
    return { chs: norm(chs, 0.3), loop: true };
  },

  // Water lapping at an edge: a wash that rises and falls once, with a soft low slap at the start.
  lap({ f = 700, len = 1.8, seed = 16 }) {
    const d = samples(len), wash = new Filter('bandpass', f, 0.7).all(pink(len, seed)), deep = new Filter('lowpass', 240).all(white(len, seed + 1));
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length;
      d[i] = (wash[i] * 3 + deep[i] * 0.6 * Math.exp(-u * 9)) * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.6)), 1.6);
    }
    return { chs: [edges(d, 0.02)], peak: 0.45 };
  },
};

// Make one sound from a recipe: [generator name, settings].
export function render([gen, p = {}]) {
  const r = GEN[gen](p);
  if (r.peak) norm(r.chs, r.peak);
  return { chs: r.chs.length === 1 ? [r.chs[0], r.chs[0]] : r.chs, loop: !!r.loop };
}
