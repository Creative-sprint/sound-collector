// Composes The Dream's symphonies offline. Run:  node tools/compose-dream.mjs
// Like compose.mjs for The Starry Night, it writes each one as a full mix
// (../audio-drafts/the-dream) and as stems for the app (public/tracks).
//
// Every sound belongs to one element of the painting. Nature layer: leaves,
// the moon's night insects, birds, the dreamer's breath. Music layer: the
// charmer's flute, lotus (plucked drops), moon (warm chords), elephant (low
// horn), lions (soft drum), snake (shaker), monkeys (woodblock).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../src/audio/synth.js';
import { SR, TAU, hz, buf, rng, LP, struck, kalimba, harp, pad, air, brush, Piece, publish } from './kit.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../audio-drafts/the-dream');

// ---------- instruments for this painting ----------

// The charmer's flute: a soft tone with breath in it and a vibrato that arrives late.
const PIPES = [
  { h2: 0.26, h3: 0.07, h5: 0, air: 1, vib: 4.8, depth: 0.0045, level: 1 },      // a flute
  { h2: 0.1, h3: 0.36, h5: 0.15, air: 2.4, vib: 4.3, depth: 0.003, level: 0.85 },   // a breathy reed pipe
  { h2: 0.04, h3: 0, h5: 0, air: 0.4, vib: 6, depth: 0.006, level: 1.05 },          // someone whistling
];
function flute(f, seconds, { attack = 0.14, release = 0.4, breath = 0.1, voice = 0 } = {}) {
  const P = PIPES[voice];
  const d = buf(seconds + release), r = rng(Math.round(f * 3 + seconds * 100)), lo = new LP(f * 3), hi = new LP(f * 1.2);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, w = r() * 2 - 1;
    ph += (TAU * f * (1 + P.depth * Math.min(1, t / 0.6) * Math.sin(TAU * P.vib * t))) / SR;
    const env = Math.min(1, t / attack) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) ** 2 : 1);
    const shape = 0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t / seconds)); // each note swells a little
    d[i] = (Math.sin(ph) + P.h2 * Math.sin(2 * ph) + P.h3 * Math.sin(3 * ph) + P.h5 * Math.sin(5 * ph) + (lo.run(w) - hi.run(w)) * breath * 5 * P.air) * env * shape * 0.5 * P.level;
  }
  return d;
}

// The elephant: a round, far-off horn.
function horn(f, seconds, { attack = 0.7, release = 1.2, bright = 1 } = {}) {
  const d = buf(seconds + release), f1 = new LP(f * 3.2 * bright), f2 = new LP(f * 4 * bright);
  let ph = 0, ph2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph = (ph + f / SR) % 1; ph2 = (ph2 + (f * 1.003) / SR) % 1;
    const env = Math.min(1, t / attack) ** 1.5 * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) ** 2 : 1);
    d[i] = f2.run(f1.run(ph + ph2 - 1)) * env * 0.9;
  }
  return d;
}

// The lions: a soft hand on a low drum, tuned to a note.
function drum(f, level = 1, decay = 0.32) {
  const d = buf(decay * 4);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (TAU * f * (1 + 0.6 * Math.exp(-t / 0.025))) / SR;
    d[i] = (Math.sin(ph) + 0.2 * Math.sin(ph * 1.5)) * Math.exp(-t / decay) * Math.min(1, t / 0.005) * level;
  }
  return d;
}

// The lotus, as water: a drop whose pitch rises as it lands.
function drop(f) {
  const d = buf(0.9);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (TAU * f * (1 - 0.22 * Math.exp(-t / 0.018))) / SR;
    d[i] = (Math.sin(ph) + 0.12 * Math.sin(2 * ph)) * Math.exp(-t / 0.16) * Math.min(1, t / 0.002) * 0.7;
  }
  return d;
}
const marimba = (f) => struck(f, [[1, 0.7, 1.0], [4, 0.14, 0.22], [9.2, 0.05, 0.08]], { click: 0.05 });
const block = (f) => struck(f, [[1, 0.6, 0.1], [2.7, 0.18, 0.05]], { click: 0.12 });
const shake = (seed, seconds = 0.09) => brush(seconds, seed);

// ---------- nature sounds (the same recipes the app uses for clicks) ----------

const LEAVES = ['rustle', { f: 2600, q: 0.6, gusts: 3, flutter: 5.1, floor: 0.12, seed: 41 }];
const PALMS = ['rustle', { f: 1700, q: 0.5, gusts: 1, flutter: 2.3, floor: 0.15, seed: 42 }];
const INSECTS = ['crickets', {}];
const TREE_CRICKETS = ['crickets', { f: 3100, groups: 4, pulses: 5, gap: 0.04, len: 0.02 }];
const BREATH = ['breath', {}];
const BIRDS = [
  [[0, 0, 4, 0.07], [0.09, 2, 5, 0.07], [0.18, 0, 4, 0.07], [0.27, 5, 0, 0.12]],
  [[0, 0, 0, 0.18], [0.2, 5, 5, 0.26]],
  [[0, 7, 9, 0.08], [0.1, 7, 9, 0.08], [0.2, 5, 3, 0.14]],
].map((notes, i) => render(['chirp', { notes, tone: i === 1 ? 0.15 : 0 }]).chs[0]);
// ---------- voices: the three sounds on offer for each thing with a hotspot ----------
// The number is the sound's place in the catalog's shortlist. `USUAL` is the one
// The Gathering was composed with; the others are rendered so the app can swap them in.

const USUAL = { flute: 0, lions: 1, elephant: 1, birds: 0, lotus: 0, moon: 0, dreamer: 0 };
const NIGHT = [INSECTS, TREE_CRICKETS, ['cicada', {}]];                       // the moon's night insects
const SLEEP = [BREATH, ['breath', { hum: 1 }], ['breath', { sigh: 1.5, seed: 51 }]]; // the dreamer
const WARBLE = render(['chirp', { notes: [0, 1, 2, 3, 4, 5, 6].map((k) => [k * 0.05, k % 2 ? 3 : 0, k % 2 ? 0 : 3, 0.045]) }]).chs[0];
// The lions' drum: a rolling roar, the soft kettle drum it was composed with, thunder a long way off.
const ROAR = render(['timpani', { growl: 0.5 }]).chs[0], THUNDER = render(['timpani', { f: 55, decay: 2.2, growl: 0.9 }]).chs[0];
const beatOf = (voice, f, level = 1, decay) => (voice === 1 ? drum(f, level, decay) : (voice === 0 ? ROAR : THUNDER).map((x) => x * 0.42 * level));
// The elephant's horn: a bright brass call, the mellow horn it was composed with, a low tuba.
const hornOf = (voice, f, seconds, opts) => (voice === 0 ? horn(f, seconds, { ...opts, bright: 2.4 }).map((x) => x * 0.8) : voice === 2 ? horn(f / 2, seconds * 1.15, { ...opts, attack: (opts.attack ?? 0.7) * 1.8, bright: 0.9 }).map((x) => x * 1.25) : horn(f, seconds, opts));
// The lotus's plucked notes: the kalimba it was composed with, a tiny bell, a hollow drop.
const pluckOf = (voice, f) => (voice === 1 ? struck(f * 2, [[1, 0.5, 0.9], [3.2, 0.15, 0.3]]) : voice === 2 ? drop(f) : kalimba(f));

const swell = (period, phase = 0, low = 0.55) => (t) => low + (1 - low) * (0.5 + 0.5 * Math.sin((TAU * t) / period + phase));

// Where each element sits left to right, from its place in the painting.
const PAN = { leaves: 0, lotus: -0.2, flute: 0.2, moon: 0.5, lions: 0.15, elephant: -0.2, birds: -0.3, monkeys: 0.25, snake: 0.35, dreamer: -0.55 };

// The scene itself, shared by every version: leaves, night insects, the sleeper's breath, birds now and then.
function scene(p, { leaves = LEAVES, insects = INSECTS, breath = BREATH, birds = [], call = null, level = 1 } = {}) {
  p.bed('leaves', leaves, 0.95 * level, swell(17, 0, 0.45));
  p.bed('moon', insects, 0.13 * level, swell(23, 1, 0.35), 0.4);
  p.bed('dreamer', breath, 0.34 * level, () => 1, 0.2);
  // `call`, if given, is one bird call used every time in place of the mixture.
  birds.forEach(([at, which = 0, gain = 0.2], i) => p.add('birds:nature', call ?? BIRDS[which], at, gain, i % 2 ? 0.25 : -0.55, 0.8));
}

// ---------- the versions ----------

// 1. The charmer's flute leads: a slow song over a plucked harp, with a soft hand drum once it settles.
function charmersSong() {
  const beat = 60 / 66, bar = 4 * beat, bars = 20, p = new Piece(bars * bar);
  const at = (b, q = 0) => b * bar + q * beat;
  scene(p, { birds: [[at(1, 2), 1], [at(3, 1), 0], [at(7, 3), 0], [at(11, 3.2), 2], [at(15, 3), 1], [at(19, 2), 0, 0.07]] });
  const chords = [ // one bar each: D minor, G, D minor, C
    ['D2', ['A3', 'D4', 'F4', 'C5'], ['D3', 'A3', 'D4', 'F4', 'A4', 'F4', 'D4', 'A3']],
    ['G2', ['G3', 'B3', 'D4', 'A4'], ['G3', 'B3', 'D4', 'G4', 'B4', 'G4', 'D4', 'B3']],
    ['D2', ['A3', 'D4', 'F4', 'E5'], ['D3', 'A3', 'D4', 'F4', 'A4', 'F4', 'D4', 'A3']],
    ['C2', ['G3', 'C4', 'E4', 'D5'], ['C3', 'G3', 'C4', 'E4', 'G4', 'E4', 'C4', 'G3']],
  ];
  for (let b = 0; b < bars; b++) {
    const [root, tones, arp] = b === bars - 1 ? chords[0] : chords[b % 4];
    tones.forEach((n) => p.add('moon', pad(hz(n), bar, { attack: 1, release: 1.8, bright: 800 }), at(b), 0.12, PAN.moon * 0.5, 0.35));
    if (b >= 2) arp.forEach((n, e) => p.add('lotus', harp(hz(n), 2.4, 0.3), at(b, e / 2), e === 0 ? 0.42 : 0.3, PAN.lotus + e * 0.05, 0.4));
    if (b >= 4) p.add('elephant', horn(hz(root) * 2, bar * 0.8), at(b), 0.13, PAN.elephant, 0.4);
    if (b >= 8 && b < 17) {
      p.add('lions', drum(hz('D2')), at(b), 0.26, PAN.lions * 0.5, 0.08);
      p.add('lions', drum(hz('A2'), 0.7, 0.22), at(b, 2.5), 0.18, PAN.lions * 0.5, 0.08);
      [1, 3].forEach((q) => p.add('snake', shake(b * 4 + q, 0.14), at(b, q), 0.16, PAN.snake, 0.25));
      [0.5, 1.5, 2.5, 3.5].forEach((q) => p.add('snake', shake(b * 9 + q), at(b, q), 0.08, PAN.snake, 0.25));
    }
    if (b >= 12 && b < 16) [[1.5, 'A5'], [3.5, 'D5'], [3.75, 'D5']].forEach(([q, n]) => p.add('monkeys', block(hz(n)), at(b, q), 0.1, PAN.monkeys, 0.3));
  }
  const tune = [ // [bar, beat, note, beats]
    [4, 0, 'A4', 1.5], [4, 1.5, 'C5', 0.5], [4, 2, 'D5', 2], [5, 0, 'B4', 1], [5, 1, 'D5', 1], [5, 2, 'G5', 2], [6, 0, 'F5', 1.5], [6, 1.5, 'E5', 0.5], [6, 2, 'D5', 2], [7, 0, 'E5', 3],
    [8, 0, 'A4', 1.5], [8, 1.5, 'C5', 0.5], [8, 2, 'D5', 1], [8, 3, 'F5', 1], [9, 0, 'G5', 2], [9, 2, 'D5', 1], [9, 3, 'B4', 1], [10, 0, 'A4', 2], [10, 2, 'D5', 1], [10, 3, 'F5', 1], [11, 0, 'E5', 1], [11, 1, 'D5', 1], [11, 2, 'C5', 2],
    [12, 0, 'A5', 2], [12, 2, 'F5', 1], [12, 3, 'D5', 1], [13, 0, 'G5', 2], [13, 2, 'B4', 1], [13, 3, 'D5', 1], [14, 0, 'F5', 1.5], [14, 1.5, 'E5', 0.5], [14, 2, 'D5', 1], [14, 3, 'A4', 1], [15, 0, 'C5', 3],
    [16, 0, 'A4', 1.5], [16, 1.5, 'C5', 0.5], [16, 2, 'D5', 2], [17, 0, 'B4', 1], [17, 1, 'D5', 1], [17, 2, 'G5', 2], [18, 0, 'F5', 1], [18, 1, 'E5', 1], [18, 2, 'D5', 2], [19, 0, 'D5', 4],
  ];
  tune.forEach(([b, q, n, len]) => p.add('flute', flute(hz(n), len * beat * 0.92), at(b, q), 0.2, PAN.flute, 0.5));
  p.add('dreamer', air(hz('D4'), bar * 3, { attack: 3, release: 4, seed: 3 }), at(16), 0.06, PAN.dreamer, 0.6);
  return p;
}

// 2. No beat at all. The garden at night: insects, leaves, slow warm chords, the flute far away, drops falling from the lotus.
function moonlitGarden() {
  const span = 12, chordsN = 7, seconds = span * chordsN, p = new Piece(seconds), r = rng(77);
  scene(p, { leaves: PALMS, insects: TREE_CRICKETS, level: 1.15, birds: [[9, 1], [20, 0, 0.08], [33, 2], [46, 1, 0.08], [58, 0], [71, 2, 0.07]] });
  const chords = [
    ['D2', ['A3', 'D4', 'F4', 'C5']], ['Bb1', ['F3', 'Bb3', 'D4', 'A4']], ['F2', ['F3', 'A3', 'C4', 'G4']], ['C2', ['G3', 'C4', 'E4', 'D5']],
    ['D2', ['A3', 'D4', 'F4', 'E5']], ['Bb1', ['F3', 'Bb3', 'D4', 'C5']], ['D2', ['A3', 'D4', 'F4', 'A4']],
  ];
  const phrases = [ // the flute, one unhurried phrase per chord: [seconds in, note, seconds long]
    [], [[2, 'D5', 3], [5.2, 'F5', 4.5]], [[1.5, 'A5', 3], [4.7, 'G5', 2], [6.9, 'F5', 4]], [[2, 'E5', 2.5], [4.7, 'G5', 2.5], [7.4, 'D5', 3.5]],
    [[1, 'A4', 2], [3.2, 'D5', 2], [5.4, 'F5', 2], [7.6, 'A5', 3.5]], [[2, 'G5', 2.5], [4.7, 'F5', 2.5], [7.4, 'D5', 3.5]], [[2, 'A4', 3], [5.2, 'D5', 6]],
  ];
  chords.forEach(([root, tones], i) => {
    const t0 = i * span;
    tones.forEach((n) => p.add('moon', pad(hz(n), span - 1, { attack: 4, release: 4.5, bright: 650 }), t0, 0.12, PAN.moon * 0.5, 0.45));
    p.add('elephant', horn(hz(root) * 2, span - 3, { attack: 3, release: 3.5 }), t0 + 0.5, 0.11, PAN.elephant, 0.5);
    phrases[i].forEach(([s, n, len]) => p.add('flute', flute(hz(n), len, { attack: 0.5, release: 1.2, breath: 0.14 }), t0 + s, 0.14, PAN.flute, 0.75));
    if (i === 2 || i === 5) [0, 0.9].forEach((s, k) => p.add('lions', drum(hz('D2'), 1, 0.5), t0 + s, k ? 0.16 : 0.24, PAN.lions, 0.5));
    if (i % 2 === 1) p.add('snake', shake(i, 2.6), t0 + 8, 0.06, PAN.snake, 0.5);
    if (i === 3 || i === 4) [0, 0.28].forEach((s) => p.add('monkeys', block(hz('A4')), t0 + 6.3 + s, 0.05, PAN.monkeys, 0.6));
  });
  const scale = ['D5', 'F5', 'G5', 'A5', 'C6', 'D6', 'F6'];
  let t = 5;
  while (t < seconds - 5) { // lotus drops, uneven, a little busier in the middle
    const busy = Math.sin((Math.PI * t) / seconds);
    p.add('lotus', drop(hz(scale[Math.floor(r() * scale.length)])), t, 0.3 + 0.12 * r(), PAN.lotus + (r() * 2 - 1) * 0.5, 0.7);
    t += 1.4 + (1 - busy) * 2.6 + r() * 2;
  }
  p.add('dreamer', air(hz('D4'), 16, { attack: 5, release: 6, seed: 4 }), 50, 0.06, PAN.dreamer, 0.6);
  return p;
}

// 3. A lullaby that rocks in six: marimba for the lotus, the flute singing the sleeper's tune, a heartbeat from the lions.
function jungleLullaby() {
  const eighth = 0.42, bar = 6 * eighth, bars = 28, p = new Piece(bars * bar);
  const at = (b, e = 0) => b * bar + e * eighth;
  scene(p, { leaves: PALMS, birds: [[at(1, 3), 1], [at(3, 2), 0, 0.08], [at(7, 3), 2], [at(11, 3), 1], [at(19, 3), 0, 0.08], [at(23, 3), 2, 0.08]] });
  const C = {
    F: ['F2', ['A3', 'C4', 'F4', 'G4'], ['F3', 'C4', 'A4', 'C4', 'F4', 'C4']],
    Dm: ['D2', ['A3', 'D4', 'F4', 'E4'], ['D3', 'A3', 'F4', 'A3', 'D4', 'A3']],
    Bb: ['Bb1', ['Bb3', 'D4', 'F4', 'A4'], ['Bb2', 'F3', 'D4', 'F3', 'Bb3', 'F3']],
    C: ['C2', ['G3', 'C4', 'E4', 'D4'], ['C3', 'G3', 'E4', 'G3', 'C4', 'G3']],
  };
  const order = ['F', 'F', 'Dm', 'Dm', 'F', 'F', 'Dm', 'Dm', 'Bb', 'Bb', 'C', 'C', 'F', 'F', 'Dm', 'Dm', 'Bb', 'Bb', 'C', 'C', 'F', 'F', 'Dm', 'Dm', 'Bb', 'C', 'F', 'F'];
  order.forEach((name, b) => {
    const [root, tones, rock] = C[name];
    if (b === 0 || order[b - 1] !== name) {
      const len = order[b + 1] === name ? 2 : 1;
      tones.forEach((n) => p.add('moon', pad(hz(n), len * bar - 0.3, { attack: 1.4, release: 2, bright: 780 }), at(b), 0.12, PAN.moon * 0.5, 0.38));
    }
    if (b >= 2) rock.forEach((n, e) => p.add('lotus', marimba(hz(n)), at(b, e), e === 0 ? 0.34 : e === 3 ? 0.26 : 0.19, PAN.lotus + (e % 3) * 0.12, 0.4));
    if (b >= 4) p.add('elephant', horn(hz(root) * 2, bar * 0.75, { attack: 0.5, release: 1 }), at(b), 0.18, PAN.elephant, 0.35);
    if (b >= 8 && b < 24) {
      p.add('lions', drum(hz('F2')), at(b), 0.24, PAN.lions * 0.5, 0.06);
      p.add('lions', drum(hz('F2'), 0.6, 0.2), at(b, 2.5), 0.14, PAN.lions * 0.5, 0.06);
      p.add('snake', shake(b, 0.16), at(b, 3), 0.15, PAN.snake, 0.3);
      if (b % 2) p.add('snake', shake(b + 40), at(b, 5), 0.08, PAN.snake, 0.3);
    }
    if (b >= 12 && b < 20 && b % 2 === 1) [4, 5].forEach((e) => p.add('monkeys', block(hz('C5')), at(b, e), 0.09, PAN.monkeys, 0.35));
  });
  const tune = [ // [bar, eighth, note, eighths]
    [4, 0, 'A4', 3], [4, 3, 'C5', 3], [5, 0, 'F5', 6], [6, 0, 'F5', 3], [6, 3, 'D5', 3], [7, 0, 'A4', 6],
    [8, 0, 'Bb4', 3], [8, 3, 'D5', 3], [9, 0, 'F5', 6], [10, 0, 'E5', 3], [10, 3, 'G5', 3], [11, 0, 'C5', 6],
    [12, 0, 'A4', 2], [12, 2, 'C5', 1], [12, 3, 'F5', 3], [13, 0, 'A5', 6], [14, 0, 'F5', 3], [14, 3, 'D5', 3], [15, 0, 'D5', 2], [15, 2, 'E5', 1], [15, 3, 'F5', 3],
    [16, 0, 'G5', 3], [16, 3, 'F5', 3], [17, 0, 'D5', 6], [18, 0, 'E5', 3], [18, 3, 'C5', 3], [19, 0, 'C5', 6],
    [20, 0, 'A4', 3], [20, 3, 'C5', 3], [21, 0, 'F5', 6], [22, 0, 'D5', 3], [22, 3, 'F5', 3], [23, 0, 'A4', 6],
    [24, 0, 'Bb4', 3], [24, 3, 'D5', 3], [25, 0, 'C5', 3], [25, 3, 'E5', 3], [26, 0, 'F5', 11],
  ];
  tune.forEach(([b, e, n, len]) => p.add('flute', flute(hz(n), len * eighth * 0.94, { attack: 0.18 }), at(b, e), 0.19, PAN.flute, 0.5));
  [[12, 'F4'], [20, 'F4']].forEach(([b, n]) => p.add('dreamer', air(hz(n), bar * 3, { attack: 3, release: 4, seed: b }), at(b), 0.07, PAN.dreamer, 0.6)); // she hums in her sleep
  return p;
}

// 4. The animals come towards the music: a gentle walking pulse, plucked drops, woodblocks, the flute calling and the birds answering.
function theGathering(voice = {}) {
  const v = { ...USUAL, ...voice };
  const beat = 60 / 80, bar = 4 * beat, bars = 24, p = new Piece(bars * bar);
  const at = (b, s = 0) => b * bar + (s * beat) / 4;
  scene(p, { insects: NIGHT[v.moon], breath: SLEEP[v.dreamer], call: v.birds === 1 ? BIRDS[1] : v.birds === 2 ? WARBLE : null, birds: [[at(2, 8), 0], [at(5, 10), 1], [at(11, 10), 0], [at(15, 10), 2], [at(19, 10), 0], [at(23, 6), 1, 0.07]] });
  const chords = [ // one bar each: D minor, F, G, D minor
    ['D2', 'A2', ['A3', 'D4', 'F4', 'C5'], ['D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'A4', 'D5']],
    ['F2', 'C3', ['A3', 'C4', 'F4', 'G4'], ['C4', 'F4', 'A4', 'C5', 'A4', 'F4', 'A4', 'C5']],
    ['G2', 'D3', ['G3', 'B3', 'D4', 'A4'], ['D4', 'G4', 'B4', 'D5', 'B4', 'G4', 'B4', 'D5']],
    ['D2', 'A2', ['A3', 'D4', 'F4', 'E5'], ['D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'A4', 'D5']],
  ];
  for (let b = 0; b < bars; b++) {
    const [root, fifth, tones, fig] = chords[b % 4], full = b >= 8 && b < 20;
    tones.forEach((n) => p.add('moon', pad(hz(n), bar, { attack: 0.9, release: 1.6, bright: 820 }), at(b), 0.11, PAN.moon * 0.5, 0.35));
    fig.forEach((n, e) => p.add('lotus', pluckOf(v.lotus, hz(n)), at(b, e * 2), (e % 2 ? 0.15 : 0.22) * (b < 2 || b >= 22 ? 0.7 : 1), PAN.lotus - 0.2 + e * 0.07, 0.35));
    if (b >= 4 && b < 22) { // the elephant walks: root, then the fifth
      p.add('elephant', hornOf(v.elephant, hz(root) * 2, beat * 1.6, { attack: 0.12, release: 0.5 }), at(b), 0.2, PAN.elephant, 0.2);
      p.add('elephant', hornOf(v.elephant, hz(fifth) * 2, beat * 1.2, { attack: 0.12, release: 0.5 }), at(b, 8), 0.15, PAN.elephant, 0.2);
    }
    if (b >= 6 && b < 21) for (let e = 0; e < 8; e++) p.add('snake', shake(b * 8 + e, e % 4 === 2 ? 0.13 : 0.08), at(b, e * 2), e % 4 === 2 ? 0.15 : 0.07, PAN.snake, 0.25);
    if (full) {
      p.add('lions', beatOf(v.lions, hz('D2')), at(b), 0.25, PAN.lions * 0.5, 0.06);
      if (v.lions === 1) p.add('lions', drum(hz('D2'), 0.6, 0.2), at(b, 10), 0.16, PAN.lions * 0.5, 0.06); // the roar and the thunder are long: one to a bar
    }
    if (b >= 10 && b < 20) (b % 2 ? [[6, 'A5'], [14, 'D5']] : [[3, 'A5'], [6, 'A5'], [11, 'D5'], [14, 'A5']]).forEach(([s, n]) => p.add('monkeys', block(hz(n)), at(b, s), 0.11, PAN.monkeys, 0.3));
  }
  const call = [ // [bar offset, sixteenth, note, sixteenths] over four bars
    [0, 0, 'D5', 6], [0, 6, 'F5', 2], [0, 8, 'A5', 8], [1, 0, 'A5', 4], [1, 4, 'G5', 4], [1, 8, 'F5', 4], [1, 12, 'C5', 4],
    [2, 0, 'D5', 4], [2, 4, 'E5', 4], [2, 8, 'G5', 8], [3, 0, 'F5', 4], [3, 4, 'E5', 4], [3, 8, 'D5', 6],
  ];
  const ending = [[20, 0, 'A5', 8], [20, 8, 'F5', 8], [21, 0, 'G5', 8], [21, 8, 'C5', 8], [22, 0, 'D5', 6], [22, 6, 'E5', 2], [22, 8, 'G5', 8], [23, 0, 'D5', 16]];
  const play = ([b, s, n, len], start = 0) => p.add('flute', flute(hz(n), (len * beat) / 4 * 0.92, { voice: v.flute }), at(start + b, s), 0.19, PAN.flute, 0.5);
  [8, 12, 16].forEach((start) => call.forEach((note) => play(note, start)));
  ending.forEach((note) => play(note));
  return p;
}

// The default is what a visitor's own album plays. The others sit in the track
// library as symphonies left by earlier visitors.
const VERSIONS = [
  {
    id: 'the-gathering', title: 'The Gathering', make: theGathering, default: true,
    voices: {
      flute: { layer: 'music', count: 3, usual: USUAL.flute }, lions: { layer: 'music', count: 3, usual: USUAL.lions }, elephant: { layer: 'music', count: 3, usual: USUAL.elephant },
      lotus: { layer: 'music', count: 3, usual: USUAL.lotus }, birds: { layer: 'nature', count: 3, usual: USUAL.birds }, moon: { layer: 'nature', count: 3, usual: USUAL.moon },
      dreamer: { layer: 'nature', count: 3, usual: USUAL.dreamer },
    },
  },
  { id: 'charmers-song', title: "The Charmer's Song", maker: 'collected by a visitor this afternoon', make: charmersSong },
  { id: 'moonlit-garden', title: 'Moonlit Garden', maker: 'collected by a visitor last night', make: moonlitGarden },
  { id: 'jungle-lullaby', title: 'Jungle Lullaby', maker: 'collected by a visitor on Sunday', make: jungleLullaby },
];

publish('the-dream', VERSIONS, OUT);
