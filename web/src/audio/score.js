// Written parts for The Dream's sounds, in D minor pentatonic at 72 beats a
// minute. For now they are only used for the few notes a click on the painting
// plays (see `lick`); The Dream's symphony has not been composed yet. The
// Starry Night's symphonies are composed in tools/compose.mjs.
//
// A looping sound has a `level` curve: 17 values, one per bar line, 0 to 1.
// A played sound has `notes`: [bar, step, semitones, loudness, length].
//   bar 0-15 · step 0-15 (sixteenths) · semitones above the sound's own D ·
//   length in steps, for held notes only.

const D = 0, F = 3, G = 5, A = 7, C = 10, D2 = 12, A_ = -5, C_ = -2;
const flat = (v) => Array(17).fill(v);
const bars = (list, fn) => list.flatMap((bar) => fn(bar));

export const PARTS = {
  // ---- The Dream ----
  'the-dream.leaves': { level: [0.8, 0.7, 0.8, 0.9, 0.8, 0.7, 0.7, 0.8, 0.9, 0.8, 0.7, 0.8, 0.9, 0.9, 0.8, 0.8, 0.8] },
  'the-dream.moon': { level: [0.8, 0.8, 0.8, 0.8, 0.7, 0.7, 0.7, 0.7, 0.5, 0.5, 0.6, 0.6, 0.6, 0.7, 0.8, 0.8, 0.8] },
  'the-dream.dreamer': { level: flat(0.8) },
  'the-dream.lotus': {
    notes: bars([2, 4, 6, 8, 10, 12, 14], (b) => [[b, 3, A, 0.5], [b, 11, D2, 0.6], [b + 1, 6, G, 0.45], [b + 1, 14, C, 0.5]]),
  },
  // The tune. Four phrases: a question, the question again, an answer that
  // climbs, and the question once more, coming home to D.
  'the-dream.flute': {
    notes: [
      [4, 0, A_, 0.8, 6], [4, 6, C_, 0.7, 2], [4, 8, D, 0.9, 8], [5, 0, F, 0.8, 4], [5, 4, D, 0.7, 4], [5, 8, C_, 0.7, 7],
      [6, 0, A_, 0.8, 6], [6, 6, C_, 0.7, 2], [6, 8, D, 0.9, 6], [6, 14, F, 0.8, 2], [7, 0, G, 0.9, 9],
      [8, 0, A, 1, 6], [8, 6, G, 0.8, 2], [8, 8, F, 0.8, 4], [8, 12, D, 0.8, 4], [9, 0, C_, 0.7, 11],
      [10, 0, D, 0.8, 4], [10, 4, F, 0.8, 4], [10, 8, G, 0.9, 4], [10, 12, A, 1, 4], [11, 0, G, 0.9, 11],
      [12, 0, A_, 0.8, 6], [12, 6, C_, 0.7, 2], [12, 8, D, 0.9, 8], [13, 0, F, 0.8, 4], [13, 4, D, 0.7, 4], [13, 8, C_, 0.7, 6], [13, 14, A_, 0.6, 2],
      [14, 0, D, 0.9, 14],
    ],
  },
  // Birds answer in the flute's gaps.
  'the-dream.birds': {
    notes: [[1, 9, A, 0.5], [3, 9, D, 0.5], [5, 12, A, 0.7], [7, 10, D, 0.7], [7, 13, A, 0.6], [9, 13, G, 0.7], [11, 13, A, 0.7], [15, 4, D, 0.6], [15, 9, A, 0.5]],
  },
  // Timpani: a roll into bar 9, then the downbeats, with the low A as a pickup.
  'the-dream.lions': {
    notes: [
      ...[8, 10, 12, 13, 14, 15].map((s, i) => [7, s, D, 0.3 + i * 0.1]),
      ...bars([8, 9, 10, 11, 12, 13, 14], (b) => [[b, 0, D, 1], ...(b % 2 ? [[b, 12, A_, 0.6]] : [])]),
      [15, 0, D, 0.7],
    ],
  },
  // Brass: swells under the high points and the ending.
  'the-dream.elephant': {
    notes: [[8, 0, D, 0.8, 8], [8, 0, A, 0.6, 8], [11, 12, A_, 0.6, 4], [12, 0, D, 0.8, 8], [12, 0, A, 0.6, 8], [14, 0, D, 0.7, 12]],
  },
  // Woodblocks: a chattering figure, lighter every other bar. High and low block.
  'the-dream.monkeys': {
    notes: bars([8, 9, 10, 11, 12, 13], (b) =>
      (b % 2 ? [[3, G], [6, D], [11, G], [14, D]] : [[2, G], [3, G], [6, D], [10, G], [11, G], [14, D]])
        .map(([s, p], i) => [b, s, p, i % 3 ? 0.55 : 0.8])),
  },
  // Shaker: the backbeat alone at first, then steady eighths.
  'the-dream.snake': {
    notes: [
      ...bars([4, 5, 6, 7], (b) => [[b, 4, D, 0.7], [b, 12, D, 0.7]]),
      ...bars([8, 9, 10, 11, 12, 13, 14, 15], (b) => [0, 2, 4, 6, 8, 10, 12, 14].map((s) => [b, s, D, s % 8 === 4 ? 0.9 : 0.45])),
    ],
  },
};

// What a tap on the painting plays for a played sound: its first few notes.
export function lick(id, count = 4) {
  const notes = PARTS[id]?.notes;
  if (!notes) return [];
  const first = notes[0][0] * 16 + notes[0][1];
  return notes.slice(0, count).map(([b, s, semi, vel, len]) => ({ step: b * 16 + s - first, semi, vel, len }));
}
