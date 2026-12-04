// Builds the gallery's list of artworks from the MoMA collection API.
// Run:  node tools/gallery.mjs            adds the works named in ALSO to the list, leaving the rest as it is
//       node tools/gallery.mjs --fresh    chooses the whole list again (the API's order changes, so the wall will too)
// Needs MOMA_API_TOKEN in .env.
//
// It asks the API for each artist below and keeps their paintings that have a
// picture, writing src/data/gallery.json: title, artist, date, whether it is on
// view, the picture's shape, and the address of MoMA's own thumbnail. The
// thumbnails stay on MoMA's server; the page loads them from there.
//
// Only works made before 1929 by artists who died more than seventy years ago
// are kept, so everything shown is in the public domain.

import fs from 'node:fs';

const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const TOKEN = env.MOMA_API_TOKEN;
if (!TOKEN) throw new Error('No MOMA_API_TOKEN in .env');

// [search word, the artist's name as MoMA writes it, how many works to keep at most]
const ARTISTS = [
  ['Gogh', 'Vincent van Gogh', 3], ['Rousseau', 'Henri Rousseau', 3], ['Cézanne', 'Paul Cézanne', 3], ['Seurat', 'Georges-Pierre Seurat', 2],
  ['Gauguin', 'Paul Gauguin', 2], ['Monet', 'Claude Monet', 2], ['Klimt', 'Gustav Klimt', 2], ['Redon', 'Odilon Redon', 2],
  ['Matisse', 'Henri Matisse', 3], ['Kandinsky', 'Vasily Kandinsky', 2], ['Malevich', 'Kazimir Malevich', 2], ['Mondrian', 'Piet Mondrian', 2],
  ['Modigliani', 'Amedeo Modigliani', 2], ['Munch', 'Edvard Munch', 1], ['Klee', 'Paul Klee', 2], ['Boccioni', 'Umberto Boccioni', 2],
  ['Kirchner', 'Ernst Ludwig Kirchner', 1], ['Signac', 'Paul Signac', 1], ['Schiele', 'Egon Schiele', 1], ['Ensor', 'James Ensor', 1],
];
// Works asked for by name, fetched by their object number whatever the rules above would choose.
// The three prepared paintings, and Monet's three-panel Water Lilies (666.1959.a-c).
const ALSO = ['79802', '79277', '80298', '80220'];

const year = (o) => Number(/\b(1[89]\d\d)\b/.exec(`${o.dated ?? ''}`)?.[1] ?? o.dateBegin ?? 0);
// "29 x 36 1/4" (73.7 x 92.1 cm)" is height by width. A work in several panels gives its overall size last: use that.
const shape = (o) => { const all = [...(o.dimensions ?? '').matchAll(/\(([\d.]+)\s*[x×]\s*([\d.]+)\s*cm\)/g)], m = all[all.length - 1]; return m ? Number(m[2]) / Number(m[1]) : null; };

const FILE = new URL('../src/data/gallery.json', import.meta.url);
const fresh = process.argv.includes('--fresh');
const works = fresh || !fs.existsSync(FILE) ? [] : JSON.parse(fs.readFileSync(FILE, 'utf8'));
for (const [word, name, most] of fresh ? ARTISTS : []) {
  const res = await fetch(`https://api.moma.org/api/artists?token=${TOKEN}&search=${encodeURIComponent(word)}`);
  if (!res.ok) { console.log(`${name}: the API answered ${res.status}`); continue; }
  const artist = ((await res.json()).artists ?? []).find((a) => a.displayName === name);
  const seen = new Set();
  const good = (artist?.objects ?? [])
    .filter((o) => o.classification === 'Painting' && o.thumbnail && shape(o) && year(o) && year(o) < 1929)
    .filter((o) => !seen.has(o.title) && seen.add(o.title))
    .sort((a, b) => Number(b.onView) - Number(a.onView));
  for (const o of good.slice(0, most)) {
    works.push({ objectID: String(o.objectID), title: o.title, artist: o.displayName, dated: o.dated, onView: String(o.onView) === '1', aspect: Math.round(shape(o) * 1000) / 1000, thumb: o.thumbnail });
  }
  console.log(`${name}: ${good.length} paintings with pictures, kept ${Math.min(most, good.length)}${good.length ? ': ' + good.slice(0, most).map((o) => o.title).join(' | ') : ''}`);
}
for (const id of ALSO) {
  if (works.some((w) => w.objectID === id)) continue;
  const res = await fetch(`https://api.moma.org/api/objects/${id}?token=${TOKEN}`);
  const o = res.ok ? ((await res.json()).objects ?? [])[0] : null;
  if (!o?.thumbnail || !shape(o)) { console.log(`object ${id}: not found, or no picture or size`); continue; }
  works.push({ objectID: String(o.objectID), title: o.title, artist: o.displayName, dated: o.dated, onView: String(o.onView) === '1', aspect: Math.round(shape(o) * 1000) / 1000, thumb: o.thumbnail });
  console.log(`also: ${o.displayName}, ${o.title} (${o.objectNumber}), shape ${shape(o).toFixed(2)}`);
}
fs.writeFileSync(FILE, JSON.stringify(works, null, 1));
console.log(`${works.length} works in src/data/gallery.json`);
