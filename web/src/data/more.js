// Paintings that have sounds but no composed music. Stepping into one plays all
// its sounds together as a soundscape; visiting a hotspot plays that one alone.
//
// This one file is all such a painting needs on the web side. catalog.js turns
// each entry into an artwork with sounds, and main.js into a painting that can
// be stepped into. Each entry has:
//   short    its name
//   moma     MoMA's object number (the gallery and the scanner know it by this; its record is in moma.json)
//   year     as shown under its gallery tile
//   model    the framed-canvas model, made in Blender by the visuals session
//   flat     the picture itself, used if the model cannot be had
//   tile     the shape (width over height) of its picture in public/gallery/
//   intro    a line about the work
//   things   what can be visited. For each: its label, where its dot sits ([across, down], 0 to 1 from the top
//            left), how far from the dot a click still counts (reach), its job and kind of sound as in
//            catalog.js, a note, and its three sounds: [name, picture, description, recipe, loudness]. The picture is
//            one of wave | line | dots | rings, from the animation legend; the recipe is for audio/synth.js;
//            loudness (optional, 1 if left out) evens out a sound that is much louder than its two neighbours.
//            All three sounds of a thing must be the same kind (all looping, or all struck).

const D = 293.66; // D4

// Moving air and water, used by several paintings.
const AIR = {
  soft: ['wind', { bands: [[520, 150, 1, 0, 0.7, 0.9], [260, 100, 2, 2, 0.5, 1.1]], seed: 23 }],
  low: ['wind', { bands: [[220, 120, 1, 0, 1, 1.2], [500, 250, 2, 2, 0.4, 1.4]], seed: 21 }],
  high: ['wind', { bands: [[1400, 700, 3, 0, 0.6, 6], [600, 300, 2, 1, 0.5, 1.5]], seed: 22 }],
  sea: ['wind', { bands: [[300, 220, 1, 0, 1, 0.8], [900, 500, 1, 0.6, 0.3, 1.2]], seed: 61 }],
  surf: ['wind', { bands: [[180, 90, 1, 0, 1, 0.9], [420, 160, 2, 1, 0.3, 1]], seed: 62 }],
};
const HUM = {
  glow: ['hum', { tones: [[73.375, 0.5], [73.875, 0.35], [110, 0.3], [146.75, 0.2], [220.25, 0.08]] }],
  choir: ['hum', { tones: [1, 2, 3, 4, 5, 6, 7, 8].flatMap((h) => [[146.75 * h, 1 / h], [146.875 * h, 0.7 / h]]), bp: [620, 1.6] }],
  organ: ['hum', { tones: [[36.75, 0.5], [73.375, 0.6], [146.75, 0.3], [220.125, 0.15], [293.625, 0.1]] }],
  rumble: ['hum', { tones: [[55, 0.5], [55.4, 0.4], [73.4, 0.35], [110, 0.2], [146.8, 0.08]] }],
};
const LEAF = {
  branches: ['rustle', { creaks: [[1.2, 92, 118, 0.9], [3.1, 131, 104, 0.6], [5.6, 84, 99, 1.1]] }],
  thin: ['rustle', { f: 5200, flutter: 11, seed: 31 }],
  tops: ['rustle', { f: 4600, flutter: 9, floor: 0.04, seed: 31 }],
  thick: ['rustle', { f: 3200, flutter: 5.3, seed: 34 }],
  groan: ['rustle', { f: 2400, floor: 0.03, creaks: [[0.8, 62, 84, 1.6, 0.35], [4.2, 88, 66, 1.8, 0.35]], seed: 32 }],
  stir: ['rustle', { f: 2600, q: 0.6, gusts: 3, flutter: 5.1, floor: 0.12, seed: 41 }],
  slow: ['rustle', { f: 1700, q: 0.5, gusts: 1, flutter: 2.3, floor: 0.15, seed: 42 }],
  knock: ['rustle', { f: 3000, q: 0.6, gusts: 2, floor: 0.08, ticks: 30, seed: 74 }],
  reeds: ['rustle', { f: 4200, q: 0.6, gusts: 2, flutter: 6, floor: 0.06, seed: 71 }],
};
const BREATHS = [
  ['Sleeping breath', 'wave', 'a slow, sleeping breath', ['breath', {}]],
  ['Humming', 'line', 'humming in her sleep', ['breath', { hum: 1 }]],
  ['Soft sigh', 'wave', 'a long, soft sigh', ['breath', { sigh: 1.5, seed: 51 }]],
];
const BIRDSONG = [
  ['Hidden song', 'dots', 'a bird singing, out of sight', ['chirp', { notes: [[0, 0, 4, 0.07], [0.09, 2, 5, 0.07], [0.18, 0, 4, 0.07], [0.27, 5, 0, 0.12]] }]],
  ['Two-note call', 'dots', 'a rising two-note call', ['chirp', { notes: [[0, 0, 0, 0.18], [0.2, 5, 5, 0.26]], tone: 0.15 }]],
  ['Fast warble', 'dots', 'a fast, bubbling warble', ['chirp', { notes: [0, 1, 2, 3, 4, 5, 6].map((k) => [k * 0.05, k % 2 ? 3 : 0, k % 2 ? 0 : 3, 0.045]) }]],
];

export const MORE = {
  'the-sleeping-gypsy': {
    short: 'The Sleeping Gypsy', moma: '80172', year: '1897', tile: 1.54,
    model: '/visuals/build/the-sleeping-gypsy-canvas/the-sleeping-gypsy.glb',
    flat: { src: '/visuals/source/the-sleeping-gypsy/the-sleeping-gypsy_moma_1024.jpg', crop: [0, 0, 1, 1] },
    intro: 'Rousseau described it himself: a wandering mandolin player in a deep sleep, and a lion that picks up her scent and does not devour her. The moonlight, he added, was very poetic.',
    things: {
      lion: {
        label: 'The lion', at: [0.61, 0.46], reach: 0.08, role: 'punctuation', kind: 'shot',
        note: 'The lion sniffs at her and walks on.',
        sounds: [
          ['Low growl', 'wave', 'a low growl, close by', ['roar', {}]],
          ['Deep huff', 'dots', 'one deep huff of breath', ['bark', { barks: [[0.1, 150, 95, 0.7, 1]], lp: 700 }]],
          ['Far rumble', 'line', 'a rumble like thunder a long way off', ['timpani', { f: 55, decay: 2.2, growl: 0.9 }], 0.5],
        ],
      },
      mandolin: {
        label: 'The mandolin', at: [0.775, 0.8], reach: 0.07, role: 'melody', kind: 'shot', base: D,
        note: 'A mandolin and a water jar lie beside her on the sand.',
        sounds: [
          ['Plucked string', 'dots', 'one string, plucked and left to ring', ['chime', { base: D, parts: [[1, 0.6, 1.2], [2, 0.3, 0.7], [3, 0.15, 0.4], [4, 0.08, 0.25]], strike: 0.1 }]],
          ['Soft strum', 'dots', 'two strings brushed together', ['chime', { base: D, parts: [[1, 0.5, 1.4], [1.5, 0.35, 1.1], [2, 0.3, 0.8], [3, 0.1, 0.4]], grace: 0.05 }]],
          ['High string', 'dots', 'a high, thin string', ['chime', { base: D * 2, parts: [[1, 0.6, 0.8], [2, 0.25, 0.45], [3, 0.1, 0.25]], strike: 0.12 }]],
        ],
      },
      sleeper: {
        label: 'The sleeper', at: [0.7, 0.64], reach: 0.07, role: 'bed', kind: 'loop', trim: 2,
        note: 'She sleeps in a striped robe, her walking stick still in her hand.',
        sounds: BREATHS,
      },
      moon: {
        label: 'The moon', at: [0.835, 0.095], reach: 0.05, role: 'bed', kind: 'loop', trim: 0.32,
        note: 'A full moon with a face, and a few small stars.',
        sounds: [
          ['Moon hum', 'line', 'a low, even hum of light', HUM.glow],
          ['Far choir', 'line', 'voices held a long way off', HUM.choir],
          ['Organ note', 'line', 'a deep organ pipe, barely moving', HUM.organ],
        ],
      },
      desert: {
        label: 'The desert night', at: [0.2, 0.62], reach: 0.09, role: 'bed', kind: 'loop',
        note: 'A river and bare hills under a cold sky: a desert Rousseau never saw.',
        sounds: [
          ['Night air', 'wave', 'cool air moving over the sand', AIR.soft],
          ['Low wind', 'wave', 'a low wind off the hills', AIR.low],
          ['Dry whisper', 'wave', 'sand hissing along the ground', LEAF.thin],
        ],
      },
    },
  },

  'evening-honfleur': {
    short: 'Evening, Honfleur', moma: '79333', year: '1886', tile: 1.201,
    model: '/visuals/build/evening-honfleur-canvas/evening-honfleur.glb',
    flat: { src: '/visuals/source/evening-honfleur/evening-honfleur_moma_1024.jpg', crop: [0.0244, 0.03, 0.9766, 0.9654] },
    intro: 'Seurat painted this beach near Honfleur in dots of colour, then painted the frame the same way, so the light of the picture carries on past its edge.',
    things: {
      waves: {
        label: 'Waves on the breakwater', at: [0.42, 0.71], reach: 0.07, role: 'texture', kind: 'shot',
        note: 'The dark posts are a breakwater, running out into the tide.',
        sounds: [
          ['Waves on the posts', 'wave', 'small waves breaking on the breakwater', ['lap', {}]],
          ['Slow swell', 'wave', 'a slow swell drawing back', ['lap', { f: 520, len: 2.2, seed: 18 }]],
          ['Quick laps', 'wave', 'quick, light laps at the sand', ['lap', { f: 950, len: 1.2, seed: 19 }]],
        ],
      },
      gulls: {
        label: 'Gulls', at: [0.59, 0.29], reach: 0.1, role: 'punctuation', kind: 'shot', trim: 0.7,
        note: 'No birds are painted. The sky is banded with evening cloud, where gulls would be.',
        sounds: [
          ['Calling gull', 'dots', 'a gull calling, three falling cries', ['chirp', { notes: [[0, 7, 2, 0.32], [0.38, 7, 1, 0.3], [0.74, 6, 0, 0.42]], tone: 0.3 }]],
          ['Far gulls', 'dots', 'gulls far out over the water', ['chirp', { base: 1568, notes: [[0, 5, 2, 0.2, 0.6], [0.3, 6, 2, 0.2, 0.5], [0.62, 4, 0, 0.26, 0.6], [1, 5, 1, 0.22, 0.4]], tone: 0.25 }]],
          ['Long cry', 'wave', 'one long, falling cry', ['chirp', { notes: [[0, 9, 2, 0.9]], tone: 0.35 }]],
        ],
      },
      sea: {
        label: 'The calm sea', at: [0.84, 0.66], reach: 0.07, role: 'bed', kind: 'loop',
        note: 'The bright band is calm water under the last of the light.',
        sounds: [
          ['Calm sea', 'wave', 'the calm sea, breathing in and out', AIR.sea],
          ['Far surf', 'line', 'surf a long way down the beach', AIR.surf],
          ['Evening air', 'wave', 'evening air coming in off the water', AIR.soft],
        ],
      },
    },
  },

  'the-olive-trees': {
    short: 'The Olive Trees', moma: '80013', year: '1889', tile: 1.249,
    model: '/visuals/build/the-olive-trees-canvas/the-olive-trees.glb',
    flat: { src: '/visuals/source/the-olive-trees/the-olive-trees_moma_1024.jpg', crop: [0, 0, 1, 1] },
    intro: 'Van Gogh painted these olive trees at Saint-Rémy in the weeks after The Starry Night, and thought of this one as that painting’s daylight companion.',
    things: {
      olives: {
        label: 'The olive trees', at: [0.55, 0.58], reach: 0.1, role: 'bed', kind: 'loop', trim: 1.3,
        note: 'The trunks twist the way the hills and the cloud do: everything here is moving.',
        sounds: [
          ['Rustling branches', 'wave', 'wind working through the olive branches', LEAF.branches],
          ['Silver leaves', 'wave', 'thin leaves hissing as they turn', LEAF.thin],
          ['Old trunks', 'line', 'old trunks groaning as they lean', LEAF.groan],
        ],
      },
      cloud: {
        label: 'The cloud', at: [0.5, 0.1], reach: 0.09, role: 'bed', kind: 'loop',
        note: 'One white cloud, as solid as the mountains under it.',
        sounds: [
          ['High wind', 'wave', 'wind high up, where the cloud is', AIR.high],
          ['Soft updraft', 'wave', 'warm air rising off the hills', AIR.soft],
          ['Low rumble', 'line', 'a rumble inside the cloud', HUM.rumble, 0.4],
        ],
      },
      mountains: {
        label: 'The Alpilles', at: [0.82, 0.27], reach: 0.08, role: 'bed', kind: 'loop', trim: 0.6,
        note: 'The blue hills are the Alpilles, the range he could see from the asylum.',
        sounds: [
          ['Rolling gale', 'wave', 'a low wind rolling down from the hills', AIR.low],
          ['Stone hum', 'line', 'the deep hum of warm stone', HUM.organ, 0.5],
          ['Echoing air', 'line', 'air echoing between the peaks', HUM.choir],
        ],
      },
      earth: {
        label: 'The dry ground', at: [0.72, 0.88], reach: 0.08, role: 'bed', kind: 'loop', trim: 1.6,
        note: 'The ground rolls like water, in the same strokes as the sky.',
        sounds: [
          ['Cicadas', 'wave', 'cicadas in the dry grass', ['cicada', {}]],
          ['Crickets', 'dots', 'crickets, taking turns', ['crickets', {}]],
          ['Dry grass', 'wave', 'dry grass brushing in the wind', LEAF.reeds],
        ],
      },
    },
  },

  'pines-and-rocks': {
    short: 'Pines and Rocks', moma: '78454', year: 'c. 1897', tile: 0.801,
    model: '/visuals/build/pines-and-rocks-canvas/pines-and-rocks.glb',
    flat: { src: '/visuals/source/pines-and-rocks/pines-and-rocks_moma_1024.jpg', crop: [0, 0, 1, 1] },
    intro: 'Cézanne built this from short parallel strokes, so that trees, rocks and light seem made of the same stuff. It may show the forest of Fontainebleau; nobody is sure.',
    things: {
      needles: {
        label: 'The pine tops', at: [0.42, 0.24], reach: 0.1, role: 'bed', kind: 'loop', trim: 1.3,
        note: 'The foliage is laid on in slanting strokes, all leaning the same way.',
        sounds: [
          ['Wind in the pines', 'wave', 'wind high in the pine tops', LEAF.tops],
          ['Long sigh', 'wave', 'one long sigh through the branches', AIR.soft],
          ['Needles hissing', 'wave', 'dry needles hissing', ['rustle', { f: 5600, flutter: 12, floor: 0.05, seed: 33 }]],
        ],
      },
      trunk: {
        label: 'A pine trunk', at: [0.645, 0.4], reach: 0.05, role: 'bed', kind: 'loop', trim: 1.3,
        note: 'Thin trunks stand like the bars of a screen across the picture.',
        sounds: [
          ['Groaning trunk', 'line', 'a tall trunk groaning as it sways', LEAF.groan],
          ['Creaking branches', 'wave', 'branches creaking against each other', LEAF.branches],
          ['Ticking bark', 'dots', 'bark ticking as it dries', ['rustle', { f: 3000, q: 0.6, gusts: 2, floor: 0.06, ticks: 40, seed: 43 }]],
        ],
      },
      rocks: {
        label: 'The rocks', at: [0.66, 0.82], reach: 0.09, role: 'bed', kind: 'loop',
        note: 'The boulders are built from the same blues and ochres as the air between the trees.',
        sounds: [
          ['Wind round stone', 'wave', 'wind finding its way round the rocks', AIR.low],
          ['Hollow hum', 'line', 'a hollow under the rock, humming', HUM.glow, 0.4],
          ['Shifting grit', 'wave', 'grit shifting on the stone', ['rustle', { f: 1500, q: 0.5, gusts: 1, flutter: 1.6, floor: 0.1, seed: 44 }]],
        ],
      },
      undergrowth: {
        label: 'The undergrowth', at: [0.16, 0.74], reach: 0.08, role: 'bed', kind: 'loop', trim: 1.6,
        note: 'Low growth at the foot of the trees, where the light does not reach.',
        sounds: [
          ['Insects', 'dots', 'insects in the bracken', ['crickets', { f: 3100, groups: 4, pulses: 5, gap: 0.04, len: 0.02 }]],
          ['Stirring leaves', 'wave', 'dry leaves stirring on the ground', LEAF.stir],
          ['Cicada shimmer', 'wave', 'a steady shimmer of cicadas', ['cicada', {}]],
        ],
      },
    },
  },

  agapanthus: {
    short: 'Agapanthus', moma: '79922', year: '1914–26', tile: 0.9,
    model: '/visuals/build/agapanthus-canvas/agapanthus.glb',
    flat: { src: '/visuals/source/agapanthus/agapanthus_moma_1024.jpg', crop: [0, 0, 1, 1] },
    intro: 'Monet grew these agapanthus beside his water-lily pond at Giverny, and painted them on the same great scale as the pond itself.',
    // Nicole asked for this one to be calm and peaceful, like water in a lake, with no insects in it.
    things: {
      blooms: {
        label: 'The flower heads', at: [0.27, 0.25], reach: 0.09, role: 'bed', kind: 'loop',
        note: 'Violet flower heads, each a burst of small strokes.',
        sounds: [
          ['Still air', 'wave', 'still, warm air round the flower heads', AIR.soft, 0.6],
          ['Petals stirring', 'wave', 'petals stirring, barely', LEAF.tops, 0.45],
          ['Soft glow', 'line', 'a soft, held note, like light on water', HUM.choir, 0.5],
        ],
      },
      stems: {
        label: 'The long stems', at: [0.71, 0.37], reach: 0.08, role: 'bed', kind: 'loop',
        note: 'Two flower heads sway out on long stems.',
        sounds: [
          ['Swaying stems', 'wave', 'long stems swaying slowly', LEAF.slow, 0.7],
          ['Soft breeze', 'wave', 'a soft breeze off the water', ['wind', { bands: [[420, 120, 1, 0, 0.7, 0.9]], seed: 64 }], 0.7],
          ['Reed whisper', 'wave', 'reeds whispering by the pond', LEAF.reeds, 0.6],
        ],
      },
      pond: {
        label: 'The pond behind', at: [0.19, 0.6], reach: 0.08, role: 'bed', kind: 'loop',
        note: 'The loose blue-green behind the plants is the water-lily pond.',
        sounds: [
          ['Calm lake', 'wave', 'calm water, breathing in and out', AIR.sea],
          ['Far shore', 'line', 'water lapping on a far shore', AIR.surf],
          ['Still water', 'wave', 'still water under a light breeze', ['wind', { bands: [[260, 100, 1, 0, 0.8, 0.9], [640, 180, 1, 1.4, 0.25, 1.1]], seed: 63 }]],
        ],
      },
      leaves: {
        label: 'Leaves at the water’s edge', at: [0.5, 0.82], reach: 0.09, role: 'texture', kind: 'shot', trim: 1.2, base: D * 2,
        note: 'A fan of long leaves at the foot of the plant, where the pond begins.',
        sounds: [
          ['Lapping water', 'wave', 'water lapping gently among the leaves', ['lap', { f: 520, len: 2.2, seed: 18 }]],
          ['Slow ripples', 'rings', 'slow ripples spreading from the bank', ['drip', { base: D * 2, decay: 0.42, tick: 0.06 }]],
          ['Soft drops', 'dots', 'soft drops falling from the leaves', ['chime', { base: D * 2, parts: [[1, 0.5, 1.1], [2, 0.18, 0.6], [3.2, 0.08, 0.3]] }], 0.8],
        ],
      },
    },
  },

  'the-park': {
    short: 'The Park', moma: '78411', year: 'by 1910', tile: 0.998,
    model: '/visuals/build/the-park-canvas/the-park.glb',
    flat: { src: '/visuals/source/the-park/the-park_moma_1024.jpg', crop: [0, 0, 1, 1] },
    intro: 'Almost all of Klimt’s canvas is leaves, in thousands of small touches. Only the strip along the bottom, with its tree trunks, says that this is a park.',
    things: {
      'leaves-high': {
        label: 'The highest leaves', at: [0.5, 0.16], reach: 0.1, role: 'bed', kind: 'loop',
        note: 'There is no sky: the leaves go all the way to the top edge.',
        sounds: [
          ['High leaves', 'wave', 'the topmost leaves, quick and bright', LEAF.thin],
          ['Tree-top wind', 'wave', 'wind passing over the tree tops', AIR.high],
          ['Light shimmer', 'wave', 'a light shimmer of leaves', LEAF.tops],
        ],
      },
      'leaves-middle': {
        label: 'The deep foliage', at: [0.62, 0.46], reach: 0.1, role: 'bed', kind: 'loop', trim: 1.2,
        note: 'Dots of green, blue and yellow, with no one leaf drawn.',
        sounds: [
          ['Deep foliage', 'wave', 'the thick middle of the trees, rustling', LEAF.thick],
          ['Swaying boughs', 'line', 'boughs swaying, slow and heavy', LEAF.groan],
          ['Soft breeze', 'wave', 'a soft breeze through the leaves', AIR.soft],
        ],
      },
      'leaves-low': {
        label: 'The lowest leaves', at: [0.7, 0.74], reach: 0.09, role: 'bed', kind: 'loop', trim: 1.2,
        note: 'The foliage ends in a ragged line just above the ground.',
        sounds: [
          ['Low leaves', 'wave', 'the lowest leaves, slow and soft', LEAF.slow],
          ['Stirring shade', 'wave', 'leaves stirring in the shade', LEAF.stir],
          ['Leaves knocking', 'dots', 'leaves knocking lightly together', LEAF.knock],
        ],
      },
      birds: {
        label: 'Hidden birds', at: [0.215, 0.395], reach: 0.05, role: 'melody', kind: 'shot', trim: 0.6, base: D * 4,
        note: 'No bird is painted. This is the one gap in the leaves, where a trunk shows through.',
        sounds: BIRDSONG,
      },
      trunks: {
        label: 'The trunks', at: [0.24, 0.85], reach: 0.07, role: 'bed', kind: 'loop', trim: 1.2,
        note: 'A few trunks and a strip of grass: all there is of the ground.',
        sounds: [
          ['Creaking trunks', 'line', 'trunks creaking where they stand', LEAF.branches],
          ['Low wind', 'wave', 'wind low between the trunks', AIR.low],
          ['Ticking bark', 'dots', 'bark ticking as it dries', ['rustle', { f: 3000, q: 0.6, gusts: 2, floor: 0.06, ticks: 40, seed: 43 }]],
        ],
      },
    },
  },
};
