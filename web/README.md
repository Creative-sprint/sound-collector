# The Sound Collector — web app

Run it:

    cd ~/moma/web
    npm run dev

then open http://localhost:5173 in Chrome.

What to read: `../PLAN.md` (the design), `../CONTRACT.md` (the agreement with the Blender session).

Where to change how it sounds:

- `tools/compose.mjs` — the Starry Night symphonies (Lullaby is the default). After editing, run `node tools/compose.mjs`: it rewrites the stems in `public/tracks/` and the full mixes in `../audio-drafts/`.
- `tools/compose-dream.mjs` — four draft symphonies for The Dream. It only writes full mixes to `../audio-drafts/the-dream/`; nothing is in the app until one is chosen. Shared instruments live in `tools/kit.mjs`.
- `src/data/catalog.js` — elements, notes, and the shortlist of click sounds for each.
- `src/audio/synth.js` — how each kind of click sound is made.

The album, the popularity counts and passed-on symphonies are kept in the browser. To start fresh, run `localStorage.clear()` in the browser console and reload.

## Scanner and keys

`.env` (never shared) holds `ANTHROPIC_API_KEY` and `MOMA_API_TOKEN`. They are read only by the dev server (`server/scan.mjs`), so the scanner works under `npm run dev` or `npm run preview`, not from static files. Each scan is one Claude request.

## Where things are now

- `src/main.js`: the guide (search for "the guide"), the collection tray, the studio, the scanner.
- `src/audio/scape.js`: collected sounds played together without music.
- `src/audio/player.js`: the symphony from stems, with voice swapping and loudness presets (`SHAPES`).
- `src/data/library.js`: the shared sound library by tag.

## Gallery and paintings (added 2026-12-03)

- `src/main.js`: `WORKS` at the top describes each prepared painting (hotspot places, the three sounds for each, its 3D views). The rest of the file is the flow: scanner, gallery, inside a painting.
- `src/gallery.js`: the draggable wall of artworks. Its list is `src/data/gallery.json`, rebuilt with `node tools/gallery.mjs` (needs `MOMA_API_TOKEN` in `.env`).
- `src/scene/stage.js` (a Blender world), `src/scene/canvas.js` (a framed canvas model in this project), `src/scene/moma3d.js` (MoMA's own model through Sketchfab's viewer), `src/scene/flat.js` (the plain image, used only when a 3D picture cannot be had).
- `tools/compose.mjs` (The Starry Night), `tools/compose-dream.mjs` (The Dream) and `tools/compose-lilies.mjs` (Water Lilies) render each painting's music, the default piece in every voice of every hotspot.

## Adding a painting (2026-12-03)

- With sounds only: one entry in `src/data/more.js` (its model, hotspot places, three sounds each), its MoMA record in `src/data/moma.json`, its picture in `public/gallery/`, and its object number in `ALSO` in `tools/gallery.mjs` if it is not on the wall yet.
- With composed music as well: sounds in `src/data/catalog.js`, a `tools/compose-*.mjs`, and an entry in `WORKS` in `src/main.js`.
- `src/crank.js` hears the Crank Box (keys `]`, `[`, `\`); the music follows it when one is attached.
