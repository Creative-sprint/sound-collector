// Composes the Starry Night symphonies offline. Run:  node tools/compose.mjs
// It writes each one twice: as a full mix to listen to (../audio-drafts), and
// split into one file per element and layer for the app (public/tracks), where
// the nature layer is the scene itself and the music layer is melody and beat.
//
// Every sound belongs to one element of the painting (sky, cypress, stars,
// moon, steeple, village), so whichever version is chosen can be split back
// into the parts the app assigns to those elements.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { render } from '../src/audio/synth.js';

import { SR, TAU, hz, buf, rng, struck, musicBox, chime, kalimba, bell, harp, pad, cello, air, bass, thump, brush, tick, Piece, publish } from "./kit.mjs";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../audio-drafts/starry-night');

// ---------- shared nature sounds (the same recipes the app uses) ----------

const WIND = ['wind', { bands: [[420, 300, 2, 0, 0.8, 1.6], [900, 600, 3, 1.3, 0.35, 1.6]] }];
const BREEZE = ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9], [260, 100, 2, 2, 0.5, 1.1]], seed: 23 }];
const RUSTLE = ['rustle', { f: 3200, flutter: 5.3, creaks: [[1.2, 92, 118, 0.9, 0.12], [5.6, 84, 99, 1.1, 0.12]] }];
const NEEDLES = ['rustle', { f: 4600, flutter: 9, floor: 0.04, seed: 31 }];
const DOG = render(['bark', { barks: [[0.1, 330, 170, 0.16], [0.42, 318, 170, 0.16], [1.25, 306, 170, 0.16]], lp: 1300 }]).chs[0];
const swell = (period, phase = 0, low = 0.55) => (t) => low + (1 - low) * (0.5 + 0.5 * Math.sin((TAU * t) / period + phase));

// ---------- voices: the shortlist for each element, in the catalog's order ----------
// The visitor's choice of voice for an element picks which of these plays its
// part in their symphony. `usual` is the one the piece was composed with.

const SKY = [
  WIND,
  ['wind', { bands: [[220, 120, 1, 0, 1, 1.2], [500, 250, 2, 2, 0.4, 1.4]], seed: 21 }],
  ['wind', { bands: [[1400, 700, 3, 0, 0.6, 6], [600, 300, 2, 1, 0.5, 1.5]], seed: 22 }],
  ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9]], seed: 23 }],
];
const CYPRESS = [
  RUSTLE,
  ['rustle', { f: 5200, flutter: 11, seed: 31 }],
  ['rustle', { f: 2400, floor: 0.03, creaks: [[0.8, 62, 84, 1.6, 0.3], [4.2, 88, 66, 1.8, 0.3]], seed: 32 }],
];
const STARS = [
  (f) => struck(f, [[1, 0.5, 3], [2.76, 0.25, 1.6], [5.4, 0.12, 0.9], [1.004, 0.25, 2.6]]),   // a high, shimmering chime
  musicBox,                                                                                  // a music-box tine
  (f) => struck(f, [[1, 0.6, 2.4], [2, 0.3, 1.8], [3, 0.1, 1]]),                             // a soft bell
  (f) => { // a double sparkle: the note, with a quick one just before it
    const one = struck(f, [[1, 0.5, 1.8], [2.76, 0.2, 0.9]]), d = buf(one.length / SR + 0.1), gap = Math.round(0.09 * SR);
    for (let i = 0; i < one.length; i++) { d[i] += one[i] * 0.55; d[i + gap] += one[i]; }
    return d;
  },
];
// A held organ tone for the moon's chords.
function organ(f, seconds, { attack = 1.2, release = 1.8 } = {}) {
  const d = buf(seconds + release);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, env = Math.min(1, t / attack) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) ** 2 : 1);
    d[i] = (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2 * t) + 0.22 * Math.sin(TAU * f * 3 * t) + 0.3 * Math.sin(TAU * f * 0.5 * t)) * env * 0.22;
  }
  return d;
}
const MOON = [
  (f, seconds) => pad(f, seconds, { attack: 1.6, release: 2.2, bright: 800 }),               // a low, glowing hum
  (f, seconds) => air(f, seconds, { attack: 1.8, release: 2.4, seed: Math.round(f) }).map((x) => x * 0.55), // a far-off choir
  (f, seconds) => organ(f, seconds),                                                         // a deep organ note
];
const STEEPLE = [
  () => bell(hz('D4')),                                                                      // a distant bell
  () => struck(hz('D5'), [[1, 0.5, 2.2], [1.19, 0.25, 1.5], [2, 0.3, 1.2], [2.7, 0.12, 0.7]], { click: 0.2 }), // a small chapel bell
  () => struck(hz('D3'), [[0.5, 0.3, 7], [1, 0.5, 6], [1.19, 0.3, 4.5], [1.5, 0.2, 3.5], [2, 0.25, 3], [3.01, 0.1, 1.6]], { click: 0.3 }), // a great low bell
];
const VILLAGE = [
  DOG,
  render(['bark', { barks: [[0.1, 260, 410, 0.5], [0.55, 410, 300, 1.3, 0.9]], lp: 1400 }]).chs[0],  // a hound howling
  render(['bark', { barks: [[0.1, 520, 300, 0.1], [0.32, 500, 300, 0.1]], lp: 2400 }]).chs[0],        // a small dog, two yaps
];
const USUAL = { sky: 0, cypress: 0, stars: 1, moon: 0, steeple: 0, village: 0 };

// Where each element sits left to right, from its place in the painting.
const PAN = { sky: 0, cypress: -0.45, stars: -0.2, moon: 0.6, steeple: 0.12, village: 0.35 };

// ---------- the versions ----------

// 1. A lullaby in three-time. Music box over a slow rocking harp, a heartbeat for the sleeping village.
function lullaby(voice = {}) {
  const v = { ...USUAL, ...voice };
  const beat = 1.0, bar = 3 * beat, bars = 24, p = new Piece(bars * bar);
  const at = (b, q = 0) => b * bar + q * beat;
  p.bed('sky', SKY[v.sky], 0.72, swell(18, 0, 0.5));
  p.bed('cypress', CYPRESS[v.cypress], 0.24, swell(11, 2, 0.25));
  const chords = [ // two bars each
    ['D3', ['A3', 'D4', 'F#4', 'A4']], ['B2', ['F#3', 'B3', 'D4', 'A4']], ['G2', ['G3', 'B3', 'D4', 'G4']], ['A2', ['A3', 'D4', 'E4', 'G4']],
  ];
  for (let b = 0; b < bars; b += 2) {
    const [root, tones] = b >= 22 ? chords[0] : chords[(b / 2) % 4];
    tones.forEach((n) => p.add('moon', MOON[v.moon](hz(n), 2 * bar - 0.5), at(b), 0.2, PAN.moon * 0.5, 0.35));
    for (let k = 0; k < 2; k++) {
      p.add('cypress', bass(hz(root), 2.4), at(b + k), 0.2, PAN.cypress * 0.3, 0.1);
      if (b >= 2) { // the rocking harp: low, middle, high
        [tones[0], tones[1], tones[2]].forEach((n, q) => p.add('moon', harp(hz(n), 2.6, 0.3), at(b + k, q), q ? 0.2 : 0.26, 0.25, 0.4));
      }
      if (b >= 8 && b < 20) { // the heartbeat
        p.add('village', thump(), at(b + k), 0.42, PAN.village * 0.3, 0.05);
        p.add('village', brush(0.25, b + k), at(b + k, 1), 0.08, 0.3, 0.3);
        p.add('village', brush(0.25, b + k + 50), at(b + k, 2), 0.06, 0.3, 0.3);
      }
    }
  }
  const tune = [ // [bar, beat, note, beats]
    [4, 0, 'F#5', 2], [4, 2, 'A5', 1], [5, 0, 'F#5', 2], [5, 2, 'D5', 1], [6, 0, 'B4', 2], [6, 2, 'D5', 1], [7, 0, 'F#5', 3],
    [8, 0, 'G5', 2], [8, 2, 'B5', 1], [9, 0, 'G5', 2], [9, 2, 'E5', 1], [10, 0, 'E5', 2], [10, 2, 'G5', 1], [11, 0, 'A5', 3],
    [12, 0, 'F#5', 1], [12, 1, 'A5', 1], [12, 2, 'D6', 1], [13, 0, 'A5', 2], [13, 2, 'F#5', 1], [14, 0, 'B5', 2], [14, 2, 'A5', 1], [15, 0, 'F#5', 3],
    [16, 0, 'G5', 1], [16, 1, 'B5', 1], [16, 2, 'D6', 1], [17, 0, 'B5', 2], [17, 2, 'G5', 1], [18, 0, 'E5', 1], [18, 1, 'F#5', 1], [18, 2, 'E5', 1], [19, 0, 'D5', 3],
    [20, 0, 'D5', 1], [20, 1, 'F#5', 1], [20, 2, 'A5', 1], [21, 0, 'D6', 3], [22, 1, 'A5', 1], [22, 2, 'F#5', 1], [23, 0, 'D5', 3],
  ];
  tune.forEach(([b, q, n], i) => p.add('stars', STARS[v.stars](hz(n)), at(b, q), 0.44, PAN.stars + (i % 3 - 1) * 0.15, 0.5));
  [0, 12, 23].forEach((b, i) => p.add('steeple:nature', STEEPLE[v.steeple](), at(b), i === 2 ? 0.3 : 0.4, PAN.steeple, 0.7));
  p.add('village:nature', VILLAGE[v.village], at(10, 1.5), 0.1, 0.55, 0.9);
  return p;
}

// 2. No beat at all. Wind, a slow warm glow, chimes that fall like stars coming out, a low bowed line.
function nightWind() {
  const seconds = 80, p = new Piece(seconds), r = rng(42);
  p.bed('sky', WIND, 0.75, swell(22, -1, 0.45));
  p.bed('cypress', RUSTLE, 0.3, swell(13, 1, 0.2));
  const chords = [ // ten seconds each
    ['D3', ['A3', 'D4', 'F#4', 'C#5', 'E5']], ['C#3', ['A3', 'C#4', 'E4', 'F#4']], ['B2', ['F#3', 'A3', 'D4', 'C#5']], ['G2', ['G3', 'B3', 'D4', 'F#4', 'A4']],
    ['D3', ['A3', 'D4', 'F#4', 'E5']], ['B2', ['F#3', 'B3', 'D4', 'A4']], ['G2', ['G3', 'B3', 'D4', 'C#5']], ['D3', ['A3', 'D4', 'F#4', 'A4']],
  ];
  chords.forEach(([root, tones], i) => {
    tones.forEach((n) => p.add('moon', pad(hz(n), 9, { attack: 3.5, release: 4, bright: 700 }), i * 10, 0.2, PAN.moon * 0.5, 0.45));
    p.add('cypress', cello(hz(root), 8.5, { attack: 1.8, release: 2.5 }), i * 10 + 0.5, 0.14, PAN.cypress, 0.4);
    if (i % 2 === 1) p.add('sky', air(hz(tones[2]) * 2, 6, { seed: i }), i * 10 + 2, 0.12, -0.3, 0.6);
  });
  // Chimes: notes of the five-note scale at unhurried, uneven intervals, thickening in the middle.
  const scale = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6'];
  let t = 6;
  while (t < seconds - 6) {
    const busy = 0.5 + 0.5 * Math.sin((Math.PI * t) / seconds);
    p.add('stars', chime(hz(scale[Math.floor(r() * scale.length)])), t, 0.28 + 0.14 * r(), (r() * 2 - 1) * 0.7, 0.6);
    t += 1.6 + (1 - busy) * 3 + r() * 2.2;
  }
  [0, 40, 76].forEach((s, i) => p.add('steeple:nature', bell(hz('D4')), s, i === 2 ? 0.3 : 0.4, PAN.steeple, 0.75));
  p.add('village:nature', DOG, 47, 0.11, 0.55, 0.95);
  return p;
}

// 3. A dreamer walking home: a soft, slow beat, a kalimba figure, a simple tune on top.
function dreamersWalk() {
  const beat = 60 / 72, bar = 4 * beat, bars = 20, p = new Piece(bars * bar);
  const at = (b, step = 0) => b * bar + (step * beat) / 4;
  p.bed('sky', BREEZE, 0.62, swell(16, 0, 0.5));
  p.bed('cypress', NEEDLES, 0.2, swell(9, 2, 0.3));
  const chords = [ // one bar each: D minor, B flat, F, C
    ['D2', ['A3', 'C4', 'E4', 'F4'], ['D4', 'F4', 'A4', 'C5', 'E5']], ['Bb1', ['Bb3', 'D4', 'F4', 'A4'], ['D4', 'F4', 'A4', 'Bb4', 'D5']],
    ['F2', ['A3', 'C4', 'E4', 'F4'], ['C4', 'F4', 'A4', 'C5', 'E5']], ['C2', ['G3', 'C4', 'D4', 'E4'], ['C4', 'E4', 'G4', 'C5', 'D5']],
  ];
  for (let b = 0; b < bars; b++) {
    const [root, tones, arp] = chords[b % 4];
    tones.forEach((n) => p.add('moon', pad(hz(n), bar, { attack: 0.9, release: 1.6, bright: 850 }), at(b), 0.19, PAN.moon * 0.5, 0.35));
    const beatOn = b >= 4 && b < 16;
    if (b >= 2) { // kalimba: up and back down the chord, eighth notes, a little uneven in loudness
      [0, 1, 2, 3, 4, 3, 2, 1].forEach((k, e) => p.add('stars', kalimba(hz(arp[k])), at(b, e * 2), (e % 2 ? 0.17 : 0.25) * (beatOn ? 1 : 0.8), -0.5 + e * 0.1, 0.35));
    }
    if (b >= 4 && b < 18) { // bass: a long note and a pickup
      p.add('cypress', bass(hz(root) * 2, beat * 2.4), at(b), 0.22, 0, 0.05);
      p.add('cypress', bass(hz(root) * 2, beat * 0.9), at(b, 10), 0.15, 0, 0.05);
    }
    if (beatOn) {
      p.add('village', thump(), at(b), 0.5, 0, 0.04);
      p.add('village', thump(0.7), at(b, 10), 0.36, 0, 0.04);
      p.add('village', brush(0.2, b), at(b, 4), 0.12, 0.2, 0.25);
      p.add('village', brush(0.24, b + 9), at(b, 12), 0.13, 0.2, 0.25);
      for (let e = 0; e < 8; e++) p.add('steeple', tick(), at(b, e * 2 + (e % 2 ? 0.25 : 0)), e % 2 ? 0.035 : 0.02, -0.25, 0.2);
    }
  }
  const tune = [ // [bar offset, sixteenth, note] over four bars, played three times with a changed ending
    [0, 0, 'A5'], [0, 6, 'G5'], [0, 8, 'F5'], [0, 12, 'E5'], [1, 0, 'D5'], [1, 10, 'F5'], [1, 12, 'A5'],
    [2, 0, 'C6'], [2, 6, 'A5'], [2, 8, 'G5'], [2, 12, 'F5'], [3, 0, 'G5'], [3, 8, 'E5'],
  ];
  [8, 12].forEach((start) => tune.forEach(([b, s, n]) => p.add('stars', chime(hz(n)), at(start + b, s), 0.3, 0.3, 0.55)));
  [[16, 0, 'A5'], [16, 8, 'F5'], [17, 0, 'D5'], [18, 0, 'C6'], [18, 8, 'A5'], [19, 0, 'D6']].forEach(([b, s, n]) => p.add('stars', chime(hz(n)), at(b, s), 0.3, 0.3, 0.6));
  [0, 8, 16].forEach((b) => p.add('steeple:nature', bell(hz('D4')), at(b), 0.36, PAN.steeple, 0.7));
  p.add('village:nature', DOG, at(11, 6), 0.09, 0.6, 0.95);
  return p;
}

// 4. A nocturne: the cypress sings a slow low melody over a rolling harp, and the stars answer.
function nocturne() {
  const eighth = 0.435, bar = 6 * eighth, bars = 28, p = new Piece(bars * bar);
  const at = (b, e = 0) => b * bar + e * eighth;
  p.bed('sky', WIND, 0.68, swell(20, 1, 0.45));
  p.bed('cypress', RUSTLE, 0.2, swell(12, 0, 0.2));
  const chords = [ // two bars each: B minor, G, D, A
    [['B2', 'F#3', 'B3', 'D4', 'F#4', 'D4'], ['B3', 'D4', 'F#4']], [['G2', 'D3', 'G3', 'B3', 'D4', 'B3'], ['G3', 'B3', 'D4']],
    [['D3', 'A3', 'D4', 'F#4', 'A4', 'F#4'], ['A3', 'D4', 'F#4']], [['A2', 'E3', 'A3', 'C#4', 'E4', 'C#4'], ['A3', 'C#4', 'E4']],
  ];
  for (let b = 0; b < bars; b++) {
    const [roll, tones] = b >= 26 ? chords[0] : chords[Math.floor(b / 2) % 4];
    if (b % 2 === 0) tones.forEach((n) => p.add('moon', pad(hz(n), 2 * bar - 0.3, { attack: 1.4, release: 2, bright: 750 }), at(b), 0.19, PAN.moon * 0.5, 0.4));
    roll.forEach((n, e) => p.add('moon', harp(hz(n), 2.8, 0.35), at(b, e), e === 0 ? 0.24 : 0.15, 0.2 + e * 0.05, 0.45));
    if (b >= 12 && b < 24) p.add('village', thump(0.8), at(b), 0.3, 0, 0.05);
  }
  const song = [ // the cypress: [bar, eighth, note, eighths long]
    [4, 0, 'F#3', 6], [5, 0, 'B3', 3], [5, 3, 'A3', 3], [6, 0, 'G3', 6], [7, 0, 'B3', 3], [7, 3, 'D4', 3],
    [8, 0, 'F#4', 6], [9, 0, 'E4', 3], [9, 3, 'D4', 3], [10, 0, 'C#4', 6], [11, 0, 'E4', 3], [11, 3, 'A3', 3],
    [12, 0, 'B3', 6], [13, 0, 'D4', 3], [13, 3, 'F#4', 3], [14, 0, 'G4', 6], [15, 0, 'F#4', 3], [15, 3, 'D4', 3],
    [16, 0, 'A4', 6], [17, 0, 'F#4', 3], [17, 3, 'D4', 3], [18, 0, 'E4', 6], [19, 0, 'C#4', 6],
    [20, 0, 'B3', 3], [20, 3, 'D4', 3], [21, 0, 'F#4', 6], [22, 0, 'E4', 3], [22, 3, 'G3', 3], [23, 0, 'D4', 6], [24, 0, 'C#4', 6], [25, 0, 'A3', 6], [26, 0, 'B3', 11],
  ];
  song.forEach(([b, e, n, len]) => p.add('cypress', cello(hz(n), len * eighth * 0.94), at(b, e), 0.21, PAN.cypress, 0.4));
  const answers = [ // the stars reply in the gaps
    [2, 3, 'F#5'], [3, 3, 'B5'], [6, 3, 'D6'], [8, 3, 'B5'], [10, 3, 'A5'], [10, 4, 'C#6'], [12, 3, 'F#6'], [14, 3, 'D6'], [14, 4, 'B5'],
    [16, 3, 'F#6'], [16, 4, 'D6'], [18, 3, 'C#6'], [19, 3, 'A5'], [21, 3, 'B5'], [23, 3, 'A5'], [24, 3, 'E6'], [26, 4, 'F#6'], [27, 2, 'B5'],
  ];
  answers.forEach(([b, e, n], i) => p.add('stars', chime(hz(n)), at(b, e), 0.32, -0.6 + (i % 5) * 0.3, 0.6));
  [0, 14, 27].forEach((b, i) => p.add('steeple:nature', bell(hz('B3')), at(b), i === 2 ? 0.3 : 0.38, PAN.steeple, 0.75));
  p.add('village:nature', DOG, at(19, 2), 0.09, 0.6, 0.95);
  return p;
}

// The default is what a visitor's own album plays. The others sit in the track
// library as symphonies left by earlier visitors.
const VERSIONS = [
  {
    id: 'lullaby', title: 'Lullaby', make: lullaby, default: true,
    voices: {
      sky: { layer: 'nature', count: SKY.length, usual: USUAL.sky }, cypress: { layer: 'nature', count: CYPRESS.length, usual: USUAL.cypress },
      stars: { layer: 'music', count: STARS.length, usual: USUAL.stars }, moon: { layer: 'music', count: MOON.length, usual: USUAL.moon },
      steeple: { layer: 'nature', count: STEEPLE.length, usual: USUAL.steeple }, village: { layer: 'nature', count: VILLAGE.length, usual: USUAL.village },
    },
  },
  { id: 'night-wind', title: 'Night Wind', maker: 'collected by a visitor this morning', make: nightWind },
  { id: 'dreamers-walk', title: "The Dreamer's Walk", maker: 'collected by a visitor yesterday', make: dreamersWalk },
  { id: 'nocturne', title: 'Nocturne', maker: 'collected by a visitor last week', make: nocturne },
];

publish('starry-night', VERSIONS, OUT);
