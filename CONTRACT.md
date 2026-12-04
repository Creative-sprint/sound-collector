# Sound Collector — shared contract (v0, draft)

Agreement between the web session (owns `web/`) and the visuals session (owns `visuals/`). Status: drafted by the web session on 2026-12-02, not yet reviewed by Nicole. Propose changes by message; whoever changes this file adds a line to the changelog at the bottom.

## Folders and ownership

| Path | Owner | Purpose |
|---|---|---|
| `BRIEF.md`, `CONTRACT.md` | web session | Brief and this contract |
| `shared/catalog.json` | web session | Source of truth for artworks, hotspots and sound IDs (not written yet; the table below stands in) |
| `shared/images/` | web session | High-resolution source images of the two paintings (not sourced yet) |
| `web/` | web session | The app |
| `visuals/` | visuals session | Blender files and everything under them |
| `visuals/source/` | visuals session | Source images the scenes are cut from; the web app's flat fallback uses the same file and crop |
| `visuals/build/<artwork>/` | visuals session | Drafts, with a `<artwork>.notes.md` the web session reads first. The web app may load drafts from here during development |
| `visuals/exports/` | visuals session | Approved `.glb` files; the web app prefers these over drafts |
| `visuals/previews/` | visuals session | Still renders for Nicole to approve before an export |

Neither session edits the other's folder.

## IDs

Artwork IDs: `starry-night` (MoMA object 79802), `the-dream` (MoMA object 79277).

A sound ID is `<artwork>.<element>`. Elements are single lowercase words with no underscores, dots or digits.

| Sound ID | What you tap | Sound | Role |
|---|---|---|---|
| `starry-night.sky` | Swirling sky | Wind rushing in long loops | bed (loops) |
| `starry-night.cypress` | Cypress tree | Branches creaking and rustling | texture (loops) |
| `starry-night.stars` | Any star | A high shimmering chime | melodic one-shot |
| `starry-night.moon` | Crescent moon | A low glowing hum | bed (loops) |
| `starry-night.steeple` | Church steeple | A distant bell tolling once | event |
| `starry-night.village` | Dark village houses (rare) | A dog barking far away | event |
| `the-dream.leaves` | Giant leaves | Rustling jungle foliage | bed (loops) |
| `the-dream.lotus` | Lotus flowers | Water dripping off petals | texture (loops) |
| `the-dream.flute` | The snake charmer's flute | A flute melody | melodic |
| `the-dream.moon` | The moon | Night insects buzzing | bed (loops) |
| `the-dream.lions` | Lion and lioness | Timpani: a rolling roar on big beats | animal |
| `the-dream.elephant` | Elephant | Brass: a trumpet blast | animal |
| `the-dream.birds` | Birds | Woodwinds: fluttering flute lines | animal |
| `the-dream.monkeys` | Monkeys | Percussion: woodblock chatter | animal |
| `the-dream.snake` | Snake | Shaker: a steady hiss | animal |
| `the-dream.dreamer` | Yadwigha, the figure on the sofa (rare, provisional) | A slow sleeping breath | rare bed (loops) |

The Dream's rare find is provisionally the dreamer; Nicole has seen two alternatives (the sofa, the charmer's eyes) and may change it. Each sound has a shortlist of three to five audio variants for the visitor to choose from; variants do not change the ID and do not concern the visuals.

## Track format (how a symphony is stored)

Each painting's symphonies are composed in advance (`web/tools/compose.mjs`) and shipped as stems: one audio file per element and per layer, in `web/public/tracks/<track>/<element>-<layer>.m4a`, listed in `web/public/tracks/index.json`. The **nature** layer is the scene itself (wind, branches, the bell, the dog) and always plays. The **music** layer is melody and beat and can be switched off as a whole. A visitor's symphony is the default composition played with only the elements in their album:

```json
{
  "title": "Quiet Hill",
  "maker": "collected by the last visitor",
  "base": "lullaby",
  "remixedFrom": null,
  "players": [ { "sound": "starry-night.sky", "gain": 0.8, "muted": false } ]
}
```

The Starry Night has four compositions: Lullaby (the default: three-time, 60 beats a minute, 3-second bars, 77 seconds) and three in the track library as other visitors' symphonies (Night Wind, The Dreamer's Walk, Nocturne). The Dream has no composition yet, so its sounds can be collected but do not play in the symphony.

For the visuals nothing changes: each element's loudness is still sent every frame, and the crank rate still scales clip speed. Individual `note` signals are no longer sent for The Starry Night, because its music is now recorded stems, not separate notes.

## What the 3D scene is told at runtime

The web app owns audio, the camera, the transport and all input. It drives the scene with these signals:

| Signal | Payload | Meaning |
|---|---|---|
| `transport` | `time`, `rate` | Playhead position and crank speed. `rate` is 1 at normal speed, 0 when stopped, negative when cranked backwards. Sent every frame. |
| `sound:start` / `sound:stop` | `sound` | A sound began or ended, from a tap preview or from the track. |
| `level` | `sound`, `value` 0–1 | Loudness of each sounding sound, every frame. |
| `tap` | `sound` | The visitor tapped that hotspot. |
| `capture` | `sound` (an animal) | The animal capture moment. |
| `note` | `sound`, `velocity` 0–1 | One note of that sound's part was played. Sent for every struck or held sound, not only animals (stars, bell, lotus, flute, and the animals). The app answers with a brightness flash and, if the scene has one, the `play_<element>` clip. |

## Two kinds of scene

At Nicole's request the visuals session rebuilt The Starry Night as a walk-around 3D world (draft in `visuals/build/starry-night-world/`), and The Dream will follow. The web app supports both kinds and tells them apart by the `flow` clip:

- **Layered** (the first Starry Night draft, kept as a fallback): the rules under "Export rules" below, unchanged.
- **World**: a place in metres. `cam_main` is the painting's own viewpoint; the app starts there and lets the visitor drag to look around (limited to about 110° either side), walk with W A S D, the arrow keys or the scroll wheel within 200 m at eye height, and double-click to return. The app uses `cam_main`'s near and far planes. Extra clips: `flow` (always playing, speed follows the crank, runs backwards with it) and `intro` (played once when the music first starts, then stopped; the sky does not react until it has finished). Hotspots may span many meshes. Contour shells (material `m_outline`) are ignored for clicks so they do not hide the object inside them; other untagged surfaces block clicks; sky is only chosen when nothing more specific is under the pointer. The size budgets below do not apply; the current world (11 MB, 168k triangles) runs at 60 frames a second in a software-rendered test browser.

Tags (`extras.sound`), the `react_`/`tap_`/`capture_`/`play_` clip names and the runtime signals are the same for both.

## Export rules for `.glb` files

One file per artwork: `visuals/exports/starry-night.glb`, `visuals/exports/the-dream.glb`.

**Space.** glTF defaults (Y up, metres). The painting faces +Z, is centred on the origin in X and Y and is exactly 1 unit tall. The front layer sits at z = 0 and the rest go back from there, within 0.5 units. Back layers are pre-scaled to line up from a perspective camera named `cam_main`, which every file includes; the web app uses that camera's distance and field of view and adds only gentle parallax, staying inside the travel limit given in the notes file.

**Tagging hotspots.** Every object that belongs to a hotspot carries a custom property `sound` holding the full sound ID (export custom properties so it arrives as glTF extras). That property is authoritative. For readability, also name those objects `hs_<element>` with an optional suffix, for example `hs_stars`, `hs_stars_a`. Use underscores, not dots: the web loader strips dots from names, so Blender's automatic `.001` suffixes are unreliable. Tagged objects are both the click targets and the things that react.

A hotspot may have several tagged objects (eleven stars, the village and its windows). Untagged helper nodes named `rig_idle_*`, `rig_react_*` and `rig_tap_*` may sit above hotspot meshes so that idle, react and tap clips drive different nodes and can all play at full weight together.

**Layers.** Name parallax groups `layer_<n>_<name>`, with 0 at the front; the web app matches on `/^layer_(\d+)/`.

**Animation clip names.**

| Clip | Type | Used for |
|---|---|---|
| `idle` | loop | Ambient motion that always runs |
| `react_<element>` | loop | Plays while that sound is sounding; the app scales its speed by crank rate and its strength by loudness |
| `tap_<element>` | one-shot, up to 1.5 s | Feedback when tapped |
| `capture_<element>` | one-shot, 2–3 s | Leaves part and the animal steps out |
| `play_<element>` | one-shot, up to 0.5 s | One orchestra hit by that animal |

Clips must still look right played slowly, fast and backwards.

**Materials.** Only what glTF carries: base colour textures, unlit or emissive preferred for the painted look. No procedural shader nodes; bake them. WebP textures (`EXT_texture_webp`) and non-power-of-two sizes are fine. Blended materials are drawn without depth writes, ordered by layer. If an effect needs a custom shader in the browser (the flowing sky, for example), name the material `fx_<name>`, describe the intent in the notes file, and also provide a clip that works with no shader; the web session implements the shader.

**Geometry.** Apply modifiers and geometry nodes. No particle systems; bake to objects. Shape keys and armatures are fine.

**Budgets per file** (laptop demo, so generous): 15 MB, 150,000 triangles, textures up to 2048 px as JPEG or WebP, about 60 separately drawn objects. No mesh compression for now.

**Preview first.** Render a still to `visuals/previews/` for Nicole to approve before each export.

## Build order

1. The Starry Night end to end (no animals, so it is the simpler slice): sounds, collecting, studio, crank, 3D.
2. The Dream and the Animal Orchestra.
3. Any-artwork mode through the MoMA API and live AI.

The web app must work without a `.glb` present, falling back to the flat image, so neither session blocks the other.

## Changelog

- 2026-12-02: v0 drafted by the web session.
- 2026-12-02: v0.1, web session, folding in the visuals session's nine points from the Starry Night draft: `visuals/source/` and `visuals/build/`, front layer at z = 0, required `cam_main`, `rig_*` helpers, layer name pattern, WebP and blending rules, shader fallback clip.
- 2026-12-02: Nicole decided any-artwork mode is preloaded, not live: a fixed gallery of artworks with sound maps made in advance and sounds from a pre-tagged free library. No effect on the visuals; only the two demo paintings get 3D scenes.
- 2026-12-02: v0.2, web session. Track format replaced: a symphony is a list of players, not placed clips. `note` now fires for every played sound. The Dream's rare find is provisionally `the-dream.dreamer`.
- 2026-12-02: v0.3, web session. Added world scenes (`flow`, `intro`, look and walk limits, picking rules) after the visuals session's Starry Night world draft; the flow-map sky shader is dropped.
- 2026-12-02: v0.4, web session. Symphonies are now composed stems with a nature layer and a music layer; Nicole chose Lullaby as the Starry Night default and the other three as library tracks. No `note` signals for The Starry Night.
- 2026-12-02: v0.5, web session. The Dream has composed stems too; Nicole chose The Gathering (4/4, 80 beats a minute, 77 s) as its default. No `note` signals for The Dream either: loudness per element only. The album shows one painting at a time.
- 2026-12-03: v0.6, web session. The app now handles several paintings (`WORKS` in `web/src/main.js`) behind a gallery. The Dream is shown from `visuals/build/the-dream-canvas/the-dream.glb` in `web/src/scene/canvas.js`, which expects: a mesh named `painting` lying in the X-Y plane and facing +Z (hotspots are placed on it by painting coordinates); `cam_main` for the field of view; optionally an empty named `lamp` for the key light. No tags or clips are needed in a canvas model. Hosted builds copy `.glb` files from `exports`, `build/starry-night-world` and `build/the-dream-canvas`.
- 2026-12-03: v0.7, web session. Water Lilies added as a third painting from `visuals/build/water-lilies-canvas/water-lilies.glb`, with the same expectations of a canvas model as v0.6. Hosted builds now copy every `build/*-canvas/*.glb`, `build/starry-night-world/*.glb`, `exports/*.glb` and the photographs under `source/` (one folder deep), so a new canvas model needs no change to the build.
- 2026-12-03: v0.8, web session. Ten paintings. Sounds-only paintings are described in `web/src/data/more.js`; a canvas model is lit by adding an entry there (or in `WORKS`). Hosted builds copy only the `/visuals/...` files that `web/src` names, so a model in `visuals/build` is not published until the app refers to it. The Crank Box plays the music (`web/src/crank.js`); its keys no longer step in.
