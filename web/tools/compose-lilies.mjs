// Composes the music for Monet's Water Lilies. Run:  node tools/compose-lilies.mjs
// Like compose.mjs, it writes each piece as a full mix (../audio-drafts/water-lilies)
// and as stems for the app (public/tracks).
//
// Four things make a sound in the painting. Each has a nature layer (the pond
// itself, always on) and a music layer:
//   breeze       wind over the water                | the warm chords
//   ripples      drops and ripples, now and then    | the harp figure that spreads like rings
//   frog         a croak, a few times               | the low notes
//   dragonflies  wings humming, quietly             | the tune: light notes that dart about
// The visitor's choice of sound for each is one of three nature layers.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../src/audio/synth.js';
import { TAU, hz, rng, musicBox, chime, kalimba, harp, pad, cello, air, bass, Piece, publish } from './kit.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../audio-drafts/water-lilies');

// ---------- the pond's own sounds: the same recipes as the catalog, in the catalog's order ----------

const BREEZE = [
  ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9], [260, 100, 2, 2, 0.5, 1.1]], seed: 23 }],   // a soft breeze crossing the water
  ['rustle', { f: 4200, q: 0.6, gusts: 2, flutter: 6, floor: 0.06, seed: 71 }],              // reeds whispering
  ['wind', { bands: [[220, 120, 1, 0, 1, 1.2], [500, 250, 2, 2, 0.4, 1.4]], seed: 72 }],     // a low, warm gust
];
const WINGS = [['buzz', {}], ['buzz', { f: 210, flutter: 37, dart: 1, seed: 17 }], ['cicada', { f: 6200, am: 62, seed: 81 }]];
const FROG = [
  ['croak', {}],
  ['croak', { f: 1150, rate: 62, len: 0.16, calls: [[0, 1, 1], [0.3, 1.04, 0.9]], drop: 0.04 }],
  ['croak', { f: 240, rate: 34, len: 0.42, calls: [[0, 1, 1], [0.55, 1.5, 0.7], [1.05, 0.8, 0.9]] }],
].map((recipe) => render(recipe).chs[0]);
// Ripples at a few pitches, so they do not all sound alike: small ripples, bell-like drops, water lapping.
const NOTES = ['D5', 'G5', 'A5', 'B5'];
const RIPPLE = [
  NOTES.map((n) => render(['drip', { base: hz(n) }]).chs[0]),
  NOTES.map((n) => render(['chime', { base: hz(n), parts: [[1, 0.5, 0.9], [3.2, 0.15, 0.3]] }]).chs[0]),
  [render(['lap', {}]).chs[0], render(['lap', { f: 520, len: 2.2, seed: 18 }]).chs[0]],
];
const USUAL = { breeze: 0, ripples: 0, frog: 0, dragonflies: 0 };
const swell = (period, phase = 0, low = 0.55) => (t) => low + (1 - low) * (0.5 + 0.5 * Math.sin((TAU * t) / period + phase));

// The pond, shared by every piece: breeze, wings, ripples at unhurried uneven
// moments, and a frog at the given times.
function pond(p, v, { frogs = [], level = 1 } = {}) {
  p.bed('breeze', BREEZE[v.breeze], 0.4 * level, swell(19, 0, 0.5));
  p.bed('dragonflies', WINGS[v.dragonflies], 0.2 * level, swell(13, 2, 0.15), 0.3);
  const r = rng(5), kinds = RIPPLE[v.ripples];
  for (let t = 3; t < p.seconds - 3; t += 2.4 + r() * 3.2) {
    // The same random numbers are drawn whichever sound is chosen, so the ripples fall at the same moments.
    const which = r(), loud = r(), side = r();
    p.add('ripples:nature', kinds[Math.floor(which * kinds.length)], t, (0.2 + 0.1 * loud) * level, (side * 2 - 1) * 0.6, 0.6);
  }
  frogs.forEach((at, i) => p.add('frog:nature', FROG[v.frog], at, 0.2 * level, i % 2 ? 0.5 : 0.3, 0.55));
}

// ---------- the pieces ----------

// 1. Reflections. Slow and open: a harp figure spreading like rings, warm chords, and a light tune that darts about above.
function reflections(voice = {}) {
  const v = { ...USUAL, ...voice };
  const beat = 60 / 56, bar = 4 * beat, bars = 18, p = new Piece(bars * bar);
  const at = (b, s = 0) => b * bar + (s * beat) / 4; // s counts sixteenths
  pond(p, v, { frogs: [at(3, 6), at(8, 10), at(12, 2), at(16, 8)] });
  const chords = [ // two bars each: G major 9, E minor 9, C major 7, D with its sixth and ninth
    ['G2', ['G3', 'B3', 'D4', 'A4'], ['G3', 'D4', 'A4', 'B4', 'D5', 'B4', 'A4', 'D4']],
    ['E2', ['E3', 'G3', 'B3', 'F#4'], ['E3', 'B3', 'F#4', 'G4', 'B4', 'G4', 'F#4', 'B3']],
    ['C2', ['C3', 'E3', 'G3', 'B3'], ['C3', 'G3', 'B3', 'E4', 'G4', 'E4', 'B3', 'G3']],
    ['D2', ['D3', 'F#3', 'A3', 'E4'], ['D3', 'A3', 'E4', 'F#4', 'A4', 'F#4', 'E4', 'A3']],
  ];
  for (let b = 0; b < bars; b++) {
    const [root, tones, figure] = b >= 16 ? chords[0] : chords[Math.floor(b / 2) % 4];
    if (b % 2 === 0) tones.forEach((n) => p.add('breeze', pad(hz(n), 2 * bar - 0.4, { attack: 2, release: 2.6, bright: 760 }), at(b), 0.12, 0, 0.4));
    if (b >= 2) figure.forEach((n, e) => p.add('ripples', harp(hz(n), 2.6, 0.32), at(b, e * 2), (e === 0 ? 0.46 : 0.32) * (b >= 16 ? 0.75 : 1), -0.3 + e * 0.08, 0.45));
    if (b >= 4 && b < 16) p.add('frog', bass(hz(root) * 2, beat * 2.6), at(b), 0.15, 0.2, 0.08);
  }
  const tune = [ // [bar, sixteenth, note]: pairs a sixteenth apart are the darting
    [4, 0, 'B5'], [4, 3, 'D6'], [4, 4, 'B5'], [4, 8, 'A5'], [5, 0, 'G5'], [5, 10, 'A5'], [5, 12, 'B5'],
    [6, 0, 'G5'], [6, 3, 'B5'], [6, 4, 'G5'], [6, 8, 'F#5'], [7, 0, 'E5'], [7, 8, 'G5'], [7, 12, 'B5'],
    [8, 0, 'E5'], [8, 3, 'G5'], [8, 4, 'E5'], [8, 8, 'D5'], [9, 0, 'C5'], [9, 8, 'E5'], [9, 12, 'G5'],
    [10, 0, 'A5'], [10, 3, 'B5'], [10, 4, 'A5'], [10, 8, 'F#5'], [11, 0, 'D5'], [11, 8, 'E5'], [11, 12, 'F#5'],
    [12, 0, 'B5'], [12, 3, 'D6'], [12, 4, 'B5'], [12, 8, 'A5'], [13, 0, 'G5'], [13, 8, 'D6'],
    [14, 0, 'E6'], [14, 4, 'D6'], [14, 8, 'B5'], [15, 0, 'G5'], [15, 8, 'A5'], [16, 0, 'B5'], [17, 0, 'G5'],
  ];
  tune.forEach(([b, s, n], i) => p.add('dragonflies', (i % 3 === 1 ? chime : kalimba)(hz(n)), at(b, s), i % 3 === 1 ? 0.3 : 0.44, -0.5 + (i % 5) * 0.25, 0.5));
  return p;
}

// 2. Morning at Giverny. A lilt in three: a rocking harp and a music-box tune, with reeds and tree frogs.
function morning() {
  const v = { breeze: 1, ripples: 1, frog: 1, dragonflies: 2 };
  const beat = 60 / 66, bar = 3 * beat, bars = 24, p = new Piece(bars * bar);
  const at = (b, q = 0) => b * bar + q * beat;
  pond(p, v, { frogs: [at(2, 1), at(9, 2), at(15, 1), at(21, 2)] });
  const chords = [ // two bars each: D, B minor, G, A
    ['D3', ['A3', 'D4', 'F#4', 'A4']], ['B2', ['F#3', 'B3', 'D4', 'A4']], ['G2', ['G3', 'B3', 'D4', 'G4']], ['A2', ['A3', 'C#4', 'E4', 'G4']],
  ];
  for (let b = 0; b < bars; b += 2) {
    const [root, tones] = b >= 22 ? chords[0] : chords[(b / 2) % 4];
    tones.forEach((n) => p.add('breeze', pad(hz(n), 2 * bar - 0.4, { attack: 1.5, release: 2.2, bright: 820 }), at(b), 0.13, 0, 0.38));
    for (let k = 0; k < 2; k++) {
      if (b >= 2) [tones[0], tones[1], tones[2]].forEach((n, q) => p.add('ripples', harp(hz(n), 2.4, 0.34), at(b + k, q), q ? 0.3 : 0.38, -0.25 + q * 0.2, 0.42));
      if (b >= 4 && b < 22) p.add('frog', bass(hz(root), 2.1), at(b + k), 0.14, 0.2, 0.08);
    }
  }
  const tune = [ // [bar, beat, note]
    [4, 0, 'A5'], [4, 2, 'F#5'], [5, 0, 'D5'], [5, 2, 'F#5'], [6, 0, 'B5'], [6, 2, 'A5'], [7, 0, 'F#5'],
    [8, 0, 'G5'], [8, 2, 'B5'], [9, 0, 'D6'], [9, 2, 'B5'], [10, 0, 'A5'], [10, 2, 'G5'], [11, 0, 'E5'],
    [12, 0, 'F#5'], [12, 1, 'A5'], [12, 2, 'D6'], [13, 0, 'A5'], [14, 0, 'B5'], [14, 2, 'D6'], [15, 0, 'F#6'], [15, 2, 'D6'],
    [16, 0, 'B5'], [16, 2, 'G5'], [17, 0, 'D5'], [17, 2, 'G5'], [18, 0, 'E5'], [18, 1, 'G5'], [18, 2, 'A5'], [19, 0, 'C#6'],
    [20, 0, 'D6'], [20, 2, 'A5'], [21, 0, 'F#5'], [22, 1, 'A5'], [22, 2, 'F#5'], [23, 0, 'D5'],
  ];
  tune.forEach(([b, q, n], i) => p.add('dragonflies', musicBox(hz(n)), at(b, q), 0.4, -0.3 + (i % 4) * 0.2, 0.5));
  return p;
}

// 3. Dusk on the Pond. No beat: long chords, a breath of a voice, bell-like drops falling in, a low bowed line under the frogs.
function dusk() {
  const v = { breeze: 2, ripples: 2, frog: 2, dragonflies: 0 };
  const span = 9, seconds = span * 8, p = new Piece(seconds), r = rng(21);
  pond(p, v, { frogs: [11, 30, 47, 63], level: 1.1 });
  const chords = [
    ['E2', ['E3', 'G3', 'B3', 'F#4', 'D5']], ['C2', ['C3', 'E3', 'G3', 'B3', 'D4']], ['G2', ['G3', 'B3', 'D4', 'A4']], ['D2', ['D3', 'F#3', 'A3', 'E4']],
    ['E2', ['E3', 'G3', 'B3', 'D4', 'A4']], ['A2', ['A3', 'C4', 'E4', 'G4']], ['C2', ['C3', 'E3', 'G3', 'D4']], ['G2', ['G3', 'B3', 'D4', 'G4']],
  ];
  chords.forEach(([root, tones], i) => {
    const t0 = i * span;
    tones.forEach((n) => p.add('breeze', pad(hz(n), span - 0.8, { attack: 3.2, release: 3.8, bright: 680 }), t0, 0.12, 0, 0.45));
    p.add('frog', cello(hz(root) * 2, span - 1.5, { attack: 1.8, release: 2.4 }), t0 + 0.6, 0.13, 0.2, 0.4);
    if (i % 2 === 1) p.add('dragonflies', air(hz(tones[2]) * 2, 5.5, { seed: i }), t0 + 2, 0.11, -0.3, 0.6);
  });
  // Bell-like drops for the ripples' music, thicker in the middle of the piece.
  const scale = ['D5', 'E5', 'G5', 'A5', 'B5', 'D6', 'E6'];
  for (let t = 5; t < seconds - 5; t += 1.7 + (1 - Math.sin((Math.PI * t) / seconds)) * 3 + r() * 2.2) {
    p.add('ripples', chime(hz(scale[Math.floor(r() * scale.length)])), t, 0.36 + 0.14 * r(), (r() * 2 - 1) * 0.7, 0.6);
  }
  // A few high notes for the dragonflies.
  [[14, 'B5'], [15.2, 'D6'], [32, 'E6'], [33, 'D6'], [50, 'A5'], [51.3, 'B5'], [66, 'G5']].forEach(([t, n], i) => p.add('dragonflies', kalimba(hz(n)), t, 0.3, i % 2 ? 0.4 : -0.4, 0.55));
  return p;
}

// The default is what the visitor's own soundscape plays; the others are in the painting's Collection.
const three = { layer: 'nature', count: 3, usual: 0 };
const VERSIONS = [
  { id: 'reflections', title: 'Reflections', make: reflections, default: true, voices: { breeze: three, ripples: three, frog: three, dragonflies: three } },
  { id: 'morning-at-giverny', title: 'Morning at Giverny', maker: 'collected by a visitor this morning', make: morning },
  { id: 'dusk-on-the-pond', title: 'Dusk on the Pond', maker: 'collected by a visitor yesterday', make: dusk },
];

publish('water-lilies', VERSIONS, OUT);
