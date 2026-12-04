import moma from './moma.json';
import { MORE } from './more.js';

// Source of truth for artworks, elements and sound IDs (see ../../CONTRACT.md).
//
// Each element has:
//   role      bed | texture | melody | punctuation | rhythm | rare (its job in the symphony)
//   kind      loop (plays continuously), shot (a struck note), hold (a sustained note)
//   at        [u, v] position in the painting, 0-1 from the top left; also sets left/right in the mix
//   spots     where it can be clicked on the flat image: [u, v, radius]
//   variants  the shortlist of sounds. `picks` is a seeded popularity count; the
//             highest is the default. `make` is a recipe for audio/synth.js.
//   call      for animals, the voice heard at the capture moment

const D = 293.66; // D4

export const ARTWORKS = {
  'starry-night': {
    id: 'starry-night',
    short: 'The Starry Night',
    moma: moma['starry-night'],
    scene: ['/visuals/exports/starry-night.glb', '/visuals/build/starry-night-world/starry-night.glb', '/visuals/build/starry-night/starry-night.glb'],
    flat: { src: '/visuals/source/starry-night_commons_3840.jpg', crop: [0.014, 0.008, 0.99, 0.988] },
    intro: 'Van Gogh painted the view from his window at the asylum in Saint-Rémy, adding a village from imagination. The sky is the loudest thing in it.',
    sounds: [
      {
        id: 'starry-night.sky', label: 'Swirling sky', role: 'bed', kind: 'loop', at: [0.5, 0.38], spots: [[0.52, 0.4, 0.07]],
        note: 'He painted this by day, from memory. The view is the one from his east-facing bedroom window.',
        variants: [
          { name: 'Wind rushing in long loops', picks: 412, make: ['wind', { bands: [[420, 300, 2, 0, 0.8, 1.6], [900, 600, 3, 1.3, 0.35, 1.6]] }] },
          { name: 'A low rolling gale', picks: 240, make: ['wind', { bands: [[220, 120, 1, 0, 1, 1.2], [500, 250, 2, 2, 0.4, 1.4]], seed: 21 }] },
          { name: 'High whistling gusts', picks: 187, make: ['wind', { bands: [[1400, 700, 3, 0, 0.6, 6], [600, 300, 2, 1, 0.5, 1.5]], seed: 22 }] },
          { name: 'A soft night breeze', picks: 156, make: ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9]], seed: 23 }] },
        ],
      },
      {
        id: 'starry-night.cypress', trim: 1.3, label: 'Cypress tree', role: 'texture', kind: 'loop', at: [0.28, 0.55], spots: [[0.28, 0.55, 0.08]],
        note: 'Van Gogh wrote that cypresses were always on his mind, as fine in line and proportion as an Egyptian obelisk.',
        variants: [
          { name: 'Branches creaking and rustling', picks: 301, make: ['rustle', { creaks: [[1.2, 92, 118, 0.9], [3.1, 131, 104, 0.6], [5.6, 84, 99, 1.1]] }] },
          { name: 'Dry needles rustling', picks: 140, make: ['rustle', { f: 5200, flutter: 11, seed: 31 }] },
          { name: 'Deep trunk groans', picks: 95, make: ['rustle', { f: 2400, floor: 0.03, creaks: [[0.8, 62, 84, 1.6, 0.35], [4.2, 88, 66, 1.8, 0.35]], seed: 32 }] },
        ],
      },
      {
        id: 'starry-night.stars', trim: 1.4, label: 'Stars', role: 'melody', kind: 'shot', at: [0.35, 0.2], base: D * 2,
        spots: [[0.096, 0.032], [0.222, 0.025], [0.337, 0.032], [0.408, 0.058], [0.612, 0.075], [0.227, 0.165], [0.709, 0.227], [0.32, 0.32], [0.032, 0.453], [0.122, 0.48], [0.35, 0.53]].map(([u, v]) => [u, v, 0.035]),
        note: 'The brightest one, just right of the cypress, is thought to be Venus. He wrote of seeing the morning star, very big, before sunrise.',
        variants: [
          { name: 'A high, shimmering chime', picks: 256, make: ['chime', { base: D * 2, parts: [[1, 0.5, 3], [2.76, 0.25, 1.6], [5.4, 0.12, 0.9], [1.004, 0.25, 2.6]] }] },
          { name: 'A music-box tine', picks: 388, make: ['chime', { base: D * 2, parts: [[1, 0.6, 1.4], [3, 0.2, 0.5], [6.3, 0.1, 0.2]], strike: 0.15 }] },
          { name: 'A soft bell', picks: 171, make: ['chime', { base: D * 2, parts: [[1, 0.6, 2.4], [2, 0.3, 1.8], [3, 0.1, 1]] }] },
          { name: 'A double sparkle', picks: 90, make: ['chime', { base: D * 2, parts: [[1, 0.5, 1.8], [2.76, 0.2, 0.9]], grace: 0.09 }] },
        ],
      },
      {
        id: 'starry-night.moon', trim: 0.32, label: 'Crescent moon', role: 'bed', kind: 'loop', tuned: true, at: [0.87, 0.16], spots: [[0.913, 0.161, 0.06]],
        note: 'Astronomers reckon the real moon that week was nearly full. He painted the crescent he wanted.',
        variants: [
          { name: 'A low, glowing hum', picks: 290, make: ['hum', { tones: [[73.375, 0.5], [73.875, 0.35], [110, 0.3], [146.75, 0.2], [220.25, 0.08]] }] },
          { name: 'A far-off choir', picks: 205, make: ['hum', { tones: [1, 2, 3, 4, 5, 6, 7, 8].flatMap((h) => [[146.75 * h, 1 / h], [146.875 * h, 0.7 / h]]), bp: [620, 1.6] }] },
          { name: 'A deep organ note', picks: 118, make: ['hum', { tones: [[36.75, 0.5], [73.375, 0.6], [146.75, 0.3], [220.125, 0.15], [293.625, 0.1]] }] },
        ],
      },
      {
        id: 'starry-night.steeple', label: 'Church steeple', role: 'punctuation', kind: 'shot', at: [0.57, 0.73], base: D, spots: [[0.568, 0.74, 0.04]],
        note: 'The spire looks more like the churches of his Dutch childhood than anything in Provence.',
        variants: [
          { name: 'A distant bell tolling once', picks: 350, make: ['chime', { base: D, lp: 2600, strike: 0.25, parts: [[0.5, 0.35, 5.5], [1, 0.5, 4.2], [1.19, 0.3, 3], [1.5, 0.18, 2.4], [2, 0.28, 2], [2.51, 0.12, 1.4], [3.01, 0.08, 1]] }] },
          { name: 'A small chapel bell', picks: 160, make: ['chime', { base: D * 2, lp: 4000, strike: 0.2, parts: [[1, 0.5, 2.2], [1.19, 0.25, 1.5], [2, 0.3, 1.2], [2.7, 0.12, 0.7]] }] },
          { name: 'A great low bell', picks: 120, make: ['chime', { base: D / 2, lp: 1800, strike: 0.3, parts: [[0.5, 0.3, 7], [1, 0.5, 6], [1.19, 0.3, 4.5], [1.5, 0.2, 3.5], [2, 0.25, 3], [3.01, 0.1, 1.6]] }] },
        ],
      },
      {
        id: 'starry-night.village', label: 'The dark village houses', role: 'rare', kind: 'shot', rare: true, at: [0.72, 0.88], spots: [[0.72, 0.88, 0.07], [0.5, 0.9, 0.05]],
        note: 'You could not see a village from his window. He invented this one.',
        variants: [
          { name: 'A dog barking far away', picks: 265, make: ['bark', { barks: [[0.1, 330, 170, 0.16], [0.42, 318, 170, 0.16], [1.25, 306, 170, 0.16]] }] },
          { name: 'A hound howling', picks: 175, make: ['bark', { barks: [[0.1, 260, 410, 0.5], [0.55, 410, 300, 1.3, 0.9]], lp: 1400 }] },
          { name: 'A small dog, two yaps', picks: 130, make: ['bark', { barks: [[0.1, 520, 300, 0.1], [0.32, 500, 300, 0.1]], lp: 2400 }] },
        ],
      },
    ],
  },

  'the-dream': {
    id: 'the-dream',
    short: 'The Dream',
    moma: moma['the-dream'],
    scene: ['/visuals/exports/the-dream.glb', '/visuals/build/the-dream/the-dream.glb'],
    flat: { src: '/visuals/source/the-dream_commons_3840.jpg', crop: [0.006, 0.008, 0.994, 0.992] },
    intro: 'Rousseau never left France. His jungle came from the Paris botanical garden, and his poem for the painting has a snake charmer playing a flute, so this one already has music in it.',
    sounds: [
      {
        id: 'the-dream.leaves', trim: 2, label: 'Giant leaves', role: 'bed', kind: 'loop', at: [0.55, 0.87], spots: [[0.55, 0.87, 0.07], [0.925, 0.81, 0.06], [0.15, 0.85, 0.06]],
        note: 'He studied these plants in the hothouses of the Jardin des Plantes, then painted them far larger than life.',
        variants: [
          { name: 'Rustling jungle foliage', picks: 330, make: ['rustle', { f: 2600, q: 0.6, gusts: 3, flutter: 5.1, floor: 0.12, seed: 41 }] },
          { name: 'A slow breeze through palms', picks: 210, make: ['rustle', { f: 1700, q: 0.5, gusts: 1, flutter: 2.3, floor: 0.15, seed: 42 }] },
          { name: 'Heavy leaves in rain', picks: 150, make: ['rustle', { f: 3000, q: 0.6, gusts: 2, floor: 0.1, ticks: 40, seed: 43 }] },
        ],
      },
      {
        id: 'the-dream.lotus', trim: 1.3, label: 'Lotus flowers', role: 'texture', kind: 'shot', at: [0.4, 0.45], base: D * 2,
        spots: [[0.065, 0.37, 0.04], [0.17, 0.35, 0.04], [0.255, 0.35, 0.04], [0.4, 0.45, 0.04], [0.5, 0.52, 0.04], [0.685, 0.45, 0.04], [0.82, 0.53, 0.04]],
        note: 'Rousseau is said to have used more than twenty shades of green here. The lotuses are his relief from it.',
        variants: [
          { name: 'Water dripping off petals', picks: 300, make: ['drip', { base: D * 2 }] },
          { name: 'A tiny bell drop', picks: 190, make: ['chime', { base: D * 2, parts: [[1, 0.5, 0.9], [3.2, 0.15, 0.3]] }] },
          { name: 'A hollow plop', picks: 140, make: ['drip', { base: D * 2, decay: 0.16, tick: 0.3 }] },
        ],
      },
      {
        id: 'the-dream.flute', trim: 0.38, label: "The snake charmer's flute", role: 'melody', kind: 'hold', at: [0.61, 0.4], base: 587.5, spots: [[0.612, 0.4, 0.04]],
        note: "Rousseau's poem for the painting says Yadwigha, dreaming, hears a well-meaning snake charmer's pipe.",
        variants: [
          { name: 'A flute melody drifting through the trees', picks: 360, make: ['flute', {}] },
          { name: 'A breathy reed pipe', picks: 180, make: ['flute', { h2: 0.1, h3: 0.35, odd: 0.15, breath: 0.25, vib: 4.5 }] },
          { name: 'Someone whistling', picks: 150, make: ['flute', { h2: 0.05, h3: 0, breath: 0.05, vib: 6, depth: 0.006 }] },
        ],
      },
      {
        id: 'the-dream.moon', trim: 2.2, label: 'The moon', role: 'bed', kind: 'loop', sync: true, at: [0.8, 0.073], spots: [[0.8, 0.073, 0.045]],
        note: 'A full moon in a daylight-blue sky. In a dream it can be both at once.',
        variants: [
          { name: 'Night insects buzzing', picks: 310, make: ['crickets', {}] },
          { name: 'Slow tree crickets', picks: 170, make: ['crickets', { f: 3100, groups: 4, pulses: 5, gap: 0.04, len: 0.02 }] },
          { name: 'A cicada shimmer', picks: 120, make: ['cicada', {}] },
        ],
      },
      {
        id: 'the-dream.lions', trim: 0.75, label: 'Lion and lioness', role: 'rhythm', kind: 'shot', animal: 'Timpani', at: [0.59, 0.63], base: 73.42, spots: [[0.54, 0.6, 0.045], [0.63, 0.67, 0.05]],
        note: 'Their round, staring eyes came from stuffed animals he drew at the natural history museum.',
        call: ['roar', {}],
        variants: [
          { name: 'A rolling roar on the big beats', picks: 340, make: ['timpani', { growl: 0.5 }] },
          { name: 'A deep kettle drum', picks: 200, make: ['timpani', {}] },
          { name: 'Soft thunder', picks: 110, make: ['timpani', { f: 55, decay: 2.2, growl: 0.9 }] },
        ],
      },
      {
        id: 'the-dream.elephant', trim: 0.45, label: 'Elephant', role: 'punctuation', kind: 'hold', animal: 'Brass', at: [0.37, 0.41], base: 147, spots: [[0.37, 0.41, 0.05]],
        note: 'Easy to miss: only an eye, an ear and a raised trunk show through the leaves.',
        call: ['trumpet', {}],
        variants: [
          { name: 'A trumpet blast for the fanfare', picks: 320, make: ['brass', { bright: 1800 }] },
          { name: 'A mellow horn', picks: 210, make: ['brass', { bright: 700 }] },
          { name: 'A low tuba swell', picks: 130, make: ['brass', { f: 73.5, bright: 500 }] },
        ],
      },
      {
        id: 'the-dream.birds', trim: 0.6, label: 'Birds', role: 'melody', kind: 'shot', animal: 'Woodwinds', at: [0.33, 0.18], base: D * 4, spots: [[0.155, 0.147, 0.05], [0.515, 0.22, 0.04]],
        note: 'Two birds sit in the canopy: one pale with gold plumes on the left, one dark with an orange breast near the middle.',
        variants: [
          { name: 'Bright, fluttering flute lines', picks: 290, make: ['chirp', { notes: [[0, 0, 4, 0.07], [0.09, 2, 5, 0.07], [0.18, 0, 4, 0.07], [0.27, 5, 0, 0.12]] }] },
          { name: 'A two-note whistle', picks: 200, make: ['chirp', { notes: [[0, 0, 0, 0.18], [0.2, 5, 5, 0.26]], tone: 0.15 }] },
          { name: 'A fast warble', picks: 120, make: ['chirp', { notes: [0, 1, 2, 3, 4, 5, 6].map((k) => [k * 0.05, k % 2 ? 3 : 0, k % 2 ? 0 : 3, 0.045]) }] },
        ],
      },
      {
        id: 'the-dream.monkeys', label: 'Monkeys', role: 'rhythm', kind: 'shot', animal: 'Percussion', at: [0.65, 0.2], base: 880, spots: [[0.65, 0.2, 0.04], [0.307, 0.217, 0.035]],
        note: 'Dark shapes among the oranges. Look for the tails.',
        call: ['whoop', {}],
        variants: [
          { name: 'Chattering woodblock rhythms', picks: 280, make: ['block', {}] },
          { name: 'Hollow bamboo', picks: 170, make: ['block', { f: 520, decay: 0.12, click: 0.3 }] },
          { name: 'Tongue clicks', picks: 95, make: ['block', { f: 1500, decay: 0.025, click: 0.9 }] },
        ],
      },
      {
        id: 'the-dream.snake', trim: 1.7, label: 'Snake', role: 'rhythm', kind: 'shot', animal: 'Shaker', at: [0.72, 0.78], spots: [[0.72, 0.78, 0.045]],
        note: 'A pink-bellied snake slides out of the undergrowth towards the music.',
        call: ['hiss', {}],
        variants: [
          { name: 'A steady hiss that keeps the beat', picks: 270, make: ['shaker', {}] },
          { name: 'A dry seed rattle', picks: 180, make: ['shaker', { f: 4200, q: 2, grains: [[0, 0.02], [0.03, 0.02], [0.06, 0.04]] }] },
          { name: 'Soft sand', picks: 100, make: ['shaker', { f: 3000, q: 0.8, grains: [[0, 0.14]] }] },
        ],
      },
      {
        id: 'the-dream.dreamer', trim: 3, label: 'The dreamer', role: 'rare', kind: 'loop', sync: true, rare: true, at: [0.16, 0.47], spots: [[0.16, 0.47, 0.04]],
        note: 'Yadwigha fell asleep on a sofa in Paris. Everything else in the painting is her dream.',
        variants: [
          { name: 'A slow, sleeping breath', picks: 60, make: ['breath', {}] },
          { name: 'Humming in her sleep', picks: 40, make: ['breath', { hum: 1 }] },
          { name: 'A soft sigh', picks: 25, make: ['breath', { sigh: 1.5, seed: 51 }] },
        ],
      },
    ],
  },
  'water-lilies': {
    id: 'water-lilies',
    short: 'Water Lilies',
    moma: moma['water-lilies'],
    scene: [],
    flat: { src: '/visuals/source/water-lilies/water-lilies_moma_2000.jpg', crop: [0, 0, 1, 1] },
    intro: 'Monet made this pond himself, at Giverny, and spent his last decades painting it. There is no bank and no horizon here: only the water, what floats on it, and the sky it reflects.',
    // The recipes below are repeated in tools/compose-lilies.mjs, which renders the music: keep the two in step.
    sounds: [
      {
        id: 'water-lilies.breeze', label: 'Breeze on the water', role: 'bed', kind: 'loop', at: [0.45, 0.48], spots: [[0.45, 0.48, 0.08]],
        note: 'The pale mass in the middle is a cloud, seen upside down in the pond.',
        variants: [
          { name: 'A soft breeze crossing the water', picks: 300, make: ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9], [260, 100, 2, 2, 0.5, 1.1]], seed: 23 }] },
          { name: 'Reeds whispering at the edge', picks: 200, make: ['rustle', { f: 4200, q: 0.6, gusts: 2, flutter: 6, floor: 0.06, seed: 71 }] },
          { name: 'A low, warm gust', picks: 140, make: ['wind', { bands: [[220, 120, 1, 0, 1, 1.2], [500, 250, 2, 2, 0.4, 1.4]], seed: 72 }] },
        ],
      },
      {
        id: 'water-lilies.ripples', trim: 1.3, label: 'Ripples', role: 'texture', kind: 'shot', at: [0.86, 0.24], base: D * 2, spots: [[0.86, 0.24, 0.06]],
        note: 'Thin strokes of light lie where the open water moves.',
        variants: [
          { name: 'Small ripples spreading', picks: 310, make: ['drip', { base: D * 2 }] },
          { name: 'Drops that ring like tiny bells', picks: 190, make: ['chime', { base: D * 2, parts: [[1, 0.5, 0.9], [3.2, 0.15, 0.3]] }] },
          { name: 'Water lapping at the lily pads', picks: 150, make: ['lap', {}] },
        ],
      },
      {
        id: 'water-lilies.frog', label: 'A frog among the pads', role: 'punctuation', kind: 'shot', at: [0.8, 0.68], spots: [[0.8, 0.68, 0.06]],
        note: 'No frog is painted. This is the thickest raft of lily pads, where one would sit.',
        variants: [
          { name: 'A bullfrog, low and unhurried', picks: 280, make: ['croak', {}] },
          { name: 'A tree frog, two quick calls', picks: 210, make: ['croak', { f: 1150, rate: 62, len: 0.16, calls: [[0, 1, 1], [0.3, 1.04, 0.9]], drop: 0.04 }] },
          { name: 'Three frogs answering one another', picks: 130, make: ['croak', { f: 240, rate: 34, len: 0.42, calls: [[0, 1, 1], [0.55, 1.5, 0.7], [1.05, 0.8, 0.9]] }] },
        ],
      },
      {
        id: 'water-lilies.dragonflies', trim: 1.6, label: 'Dragonflies', role: 'bed', kind: 'loop', at: [0.32, 0.31], spots: [[0.32, 0.31, 0.05]],
        note: 'Red blossoms, left of centre: the kind of place dragonflies hover over.',
        variants: [
          { name: 'Wings humming close by', picks: 260, make: ['buzz', {}] },
          { name: 'A dragonfly darting past', picks: 200, make: ['buzz', { f: 210, flutter: 37, dart: 1, seed: 17 }] },
          { name: 'A high shimmer of many wings', picks: 120, make: ['cicada', { f: 6200, am: 62, seed: 81 }] },
        ],
      },
    ],
  },
};

// The paintings that have sounds but no composed music (see more.js).
for (const [key, m] of Object.entries(MORE)) {
  ARTWORKS[key] = {
    id: key, short: m.short, moma: moma[key], scene: [], flat: m.flat, intro: m.intro,
    sounds: Object.entries(m.things).map(([thing, t]) => ({
      id: `${key}.${thing}`, label: t.label, role: t.role, kind: t.kind, trim: t.trim, base: t.base, at: t.at, spots: [[...t.at, t.reach]], note: t.note,
      variants: t.sounds.map(([, , about, make, gain = 1], i) => ({ name: about, picks: 100 - i, make, gain })),
    })),
  };
}

// When the site is hosted in a folder, file addresses start with that folder.
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
for (const art of Object.values(ARTWORKS)) {
  art.scene = art.scene.map((u) => BASE + u);
  art.flat = { ...art.flat, src: BASE + art.flat.src };
}

export const SOUNDS = Object.fromEntries(
  Object.values(ARTWORKS).flatMap((a) => a.sounds.map((s) => [s.id, { ...s, artwork: a.id }])),
);

// The orchestra's chairs, and where to look when one is empty.
export const CHAIRS = Object.values(SOUNDS).filter((s) => s.animal).map((s) => ({
  section: s.animal, sound: s.id,
  hint: `Your ${s.animal.toLowerCase()} chair is empty. Try the ${s.label.toLowerCase()} in ${ARTWORKS[s.artwork].short}.`,
}));

// D minor pentatonic in semitones. Each star rings its own note of it.
export const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];

// How loud each role sits in the automatic mix, and how much room sound it gets.
export const ROLE_MIX = {
  bed: { gain: 0.5, send: 0.15 },
  texture: { gain: 0.45, send: 0.3 },
  melody: { gain: 0.5, send: 0.45 },
  punctuation: { gain: 0.55, send: 0.6 },
  rhythm: { gain: 0.42, send: 0.2 },
  rare: { gain: 0.32, send: 0.75 },
};
