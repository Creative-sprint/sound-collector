// The shared sound library: voices by kind of thing, not by painting. A star
// in any artwork draws on the same star voices, a bell on the same bells. The
// scanner gives each thing it finds one of these tags; the two prepared
// paintings use the same voices through the catalog.
//
// role and kind mean what they do in catalog.js. Keep the tags in step with
// server/scan.mjs.

import { SOUNDS } from './catalog.js';

const of = (id) => SOUNDS[id].variants;
const D = 293.66;

export const LIBRARY = {
  star: { role: 'melody', kind: 'shot', base: D * 2, voices: of('starry-night.stars') },
  light: { role: 'melody', kind: 'shot', base: D * 2, voices: of('starry-night.stars').slice(0, 3) },
  moon: { role: 'bed', kind: 'loop', trim: 0.32, voices: of('starry-night.moon') },
  sun: { role: 'bed', kind: 'loop', trim: 0.32, voices: [of('starry-night.moon')[1], of('starry-night.moon')[0]] },
  sky: { role: 'bed', kind: 'loop', voices: of('starry-night.sky') },
  cloud: { role: 'bed', kind: 'loop', voices: [of('starry-night.sky')[3], of('starry-night.sky')[1]] },
  mountain: { role: 'bed', kind: 'loop', voices: [of('starry-night.sky')[1], of('starry-night.moon')[2]] },
  tree: { role: 'texture', kind: 'loop', trim: 1.3, voices: of('starry-night.cypress') },
  plants: { role: 'bed', kind: 'loop', trim: 2, voices: of('the-dream.leaves') },
  flower: { role: 'texture', kind: 'shot', trim: 1.3, base: D * 2, voices: of('the-dream.lotus') },
  water: {
    role: 'texture', kind: 'shot', trim: 1.3, base: D * 2,
    voices: [of('the-dream.lotus')[0], of('the-dream.lotus')[2], { name: 'Slow waves on a shore', picks: 120, make: ['wind', { bands: [[300, 220, 1, 0, 1, 0.8], [900, 500, 1, 0.6, 0.3, 1.2]], seed: 61 }] }],
  },
  bird: { role: 'melody', kind: 'shot', trim: 0.6, base: D * 4, voices: of('the-dream.birds') },
  insects: { role: 'bed', kind: 'loop', trim: 2.2, voices: of('the-dream.moon') },
  bell: { role: 'punctuation', kind: 'shot', base: D, voices: of('starry-night.steeple') },
  building: { role: 'punctuation', kind: 'shot', base: D, voices: [of('starry-night.steeple')[1], of('starry-night.village')[0], of('starry-night.steeple')[0]] },
  dog: { role: 'rare', kind: 'shot', voices: of('starry-night.village') },
  person: { role: 'bed', kind: 'loop', trim: 3, voices: of('the-dream.dreamer') },
  animal: { role: 'rhythm', kind: 'shot', trim: 0.75, base: 73.42, voices: of('the-dream.lions') },
  clock: { role: 'rhythm', kind: 'shot', base: 880, voices: of('the-dream.monkeys') },
  instrument: { role: 'melody', kind: 'hold', trim: 0.38, base: 587.5, voices: of('the-dream.flute') },
};

// Turn a scan's findings into an artwork the rest of the app can use.
// result: { scan, moma } from the server; image: the photo as a data URL.
export function fromScan(id, result, image) {
  const { scan, moma } = result;
  const [l = 0, t = 0, r = 1, b = 1] = scan.frame ?? [];
  const crop = r - l > 0.2 && b - t > 0.2 ? [Math.max(0, l), Math.max(0, t), Math.min(1, r), Math.min(1, b)] : [0, 0, 1, 1];
  const seen = new Set();
  const sounds = scan.elements.filter((e) => LIBRARY[e.tag] && !seen.has(e.tag) && seen.add(e.tag) && e.spots?.length).map((e) => {
    const lib = LIBRARY[e.tag];
    const spots = e.spots.filter((p) => p.length >= 2).map(([x, y]) => [x, y, 0.045]);
    return {
      id: `${id}.${e.tag}`, tag: e.tag, label: e.label, note: e.note, role: lib.role, kind: lib.kind, trim: lib.trim, base: lib.base,
      at: [spots[0][0], spots[0][1]], spots,
      // The library's order is by how often each voice is kept; a scanned work starts from that.
      variants: lib.voices.map((v, i) => ({ ...v, picks: 100 - i })),
    };
  });
  return {
    id, scanned: true, short: scan.title, scene: [], flat: { src: image, crop }, intro: scan.about, sounds,
    moma: {
      title: moma?.title ?? scan.title, displayName: moma?.displayName ?? (scan.artist || 'Unknown artist'), dated: moma?.dated ?? scan.year,
      onView: !!moma?.onView, inCollection: !!moma, objectID: moma?.objectID ?? null,
    },
  };
}
