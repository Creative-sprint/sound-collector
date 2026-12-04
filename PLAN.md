# Sound Collector — plan for the sound experience

Written 2026-12-02 by the web session after Nicole's direction: focus on sound, the Blender session owns the visuals, the pitch runs on Nicole's own laptop, ignore the judging criteria and the physical Crank Box.

## What the visitor does

1. **Listen.** The app opens on a previous visitor's symphony (one click starts it, because browsers block sound until a click).
2. **Explore a painting.** Hover an element and it lights up with its name. Click it and you hear its sound and read a one-line note.
3. **Choose.** Each element has a shortlist of three to five sounds. The most collected one is the default and plays first. In the demo the default is what you get unless you open "Other sounds" and pick another.
4. **Save.** "Save to my album" puts the sound in a jar on the album shelf. Animals take a chair in the orchestra.
5. **Open the album.** At the end, "Open my album" plays everything you saved as one symphony, arranged automatically. Each sound has mute, solo, volume and its sound choices. Both paintings move with the music.
6. **Pass it on.** Name the symphony; it becomes what the next visitor hears.

## The central problem: a symphony that sounds good untouched

Random sound effects layered together turn to mud. The fix is that the visitor never arranges anything; they only choose what is in the band. Everything else is composed in advance.

**One key, one tempo, one form.** Every sound is in D minor pentatonic (D F G A C), at 72 beats a minute, in a 16-bar piece of about 53 seconds that loops. Any five-note-scale melody sits over any other, so no combination can clash.

**Every sound has a written part.** A sound is not a clip the visitor places. It is a player with a part in the piece:

| Role | Part | Starry Night | The Dream |
|---|---|---|---|
| Bed | Plays throughout, swelling slowly | Sky wind, moon hum (the D drone) | Leaves, moon insects |
| Texture | Comes and goes in waves | Cypress | Lotus drips (pitched) |
| Melody | A written tune | Stars (chime figure) | Flute (the main tune), birds (answering trills) |
| Punctuation | Rare, at phrase boundaries | Steeple bell (bars 1 and 9), village dog (twice, far away) | Elephant brass swell |
| Rhythm | Steady pulse | none | Lion timpani, monkey woodblock, snake shaker |
| Rare find | A quiet surprise | Village dog | The dreamer's breath |

**The piece has a shape.** Bars 1–4 are beds only, 5–8 add texture and melody, 9–14 add rhythm and the animals, 15–16 thin out to a last bell. If the album lacks the sounds for the opening, the entries slide earlier so it never starts with silence.

**The mix is automatic.** Each role has a preset level. Each sound sits in the stereo field where its element sits in the painting. One shared reverb puts everything in the same room, and a limiter stops any combination from distorting. Overall level drops a little as more players join.

**Any shortlist choice stays in tune.** The alternatives for an element change its character (glass chime, music-box tine, soft bell), not its notes. The part is tied to the element; the choice only swaps the instrument.

**Hints, not errors.** If the album has no melody or no bed, the album view says where to find one ("Your symphony could use a melody. Try the stars in The Starry Night.").

## Where the sounds come from

For the two demo paintings every sound is synthesised in the browser when the app starts. That guarantees key and tempo, needs no downloads, no accounts and no licences, and gives each element several variants cheaply. The weak spot is realism for animal voices and the dog: a synthesised roar will not fool anyone. The engine can replace any sound with a recording by ID, so recordings from a free library can be swapped in for those few without touching anything else. The pre-tagged free library for other artworks is a later phase.

"Most collected" needs real visitors. For the demo each variant carries a seeded count, and the app adds to it locally whenever a variant is saved.

## The Dream's rare find: three proposals

1. **The dreamer's breath (my pick, built in).** Yadwigha on the sofa is the one dreaming all of this. A slow sleeping breath, in time with the music, hidden in plain sight.
2. **The red sofa.** A velvet creak: the one piece of Paris in the jungle.
3. **The charmer's eyes.** A soft heartbeat from the dark figure.

## Screen layout (laptop)

- Header: title, tabs for the two paintings, "Open my album".
- Painting view: the painting large (the Blender scene when it exists, otherwise the flat image with hotspots), and beside it the element card (name, note, sound choices, save) above the album shelf.
- Album view: both paintings side by side reacting to the music, the mixer below (one strip per saved sound), the crank and a "wind it for me" switch, the track name and "Pass it on".
- The crank stays as the way to perform: speed is tempo, backwards is reverse, letting go winds down.

## How it is built

- `catalog.js`: artworks, elements, notes, variants with seeded counts, flat-image hotspot positions.
- `synth.js`: about fifteen instrument makers (wind, rustle, hum, chime, bell, bark, drips, crickets, flute, breath, timpani, brass, bird, woodblock, shaker), each with presets for the variants.
- `score.js`: the 16-bar piece, one written part per sound.
- `conductor.js`: plays the parts for whatever is in the album, scheduled ahead on the audio clock so rhythm stays tight at any crank speed, forwards or backwards.
- `engine.js`: the audio graph, levels for the visuals.
- `stage.js` / `flat.js`: the 3D painting and the flat fallback, same interface.
- Saved in the browser: the album, mixer settings, and the pool of passed-on symphonies.

## Signals to the 3D scenes

Unchanged from `CONTRACT.md`: sound start and stop, per-sound loudness every frame, crank rate, taps, captures and animal hits. The track format in the contract changes from placed clips to a list of players with settings; this does not affect the Blender work.

## What I cannot verify

I cannot hear. I can check that every sound renders, nothing clips, the parts land on the beat and the page runs without errors. Whether the symphony is pleasant is a listening judgement for Nicole, so levels and parts are kept in two small files (`score.js`, the presets in `synth.js`) that are quick to adjust from her notes.

## Not in this phase

Extra preloaded artworks and their free-library sounds, webcam scanning, a shared online pool, free-form timeline editing.

## Update, later on 2026-12-02: composed symphonies

Nicole liked the individual sounds but wanted the symphony to feel like music, and asked to work on one painting at a time, starting with The Starry Night. What changed:

- Four complete Starry Night pieces were composed offline (`web/tools/compose.mjs`) and she listened to them as audio files (`audio-drafts/starry-night/`).
- She chose **Lullaby** as the default. The other three (Night Wind, The Dreamer's Walk, Nocturne) are in the track library as symphonies left by other visitors.
- Each piece is split into stems per element and layer. Nature sounds always play; melody and beat have one on/off switch.
- A visitor's symphony is Lullaby with only the elements they saved, so each element brings a part: sky the wind, cypress the low notes, stars the tune, moon the warm chords, steeple the bell, village the heartbeat.
- This replaces the single 16-bar piece described above for The Starry Night. The Dream still has only click sounds and no symphony.
- The shortlist of sounds for an element changes what a click plays, not yet the recorded symphony.

## Update, 2026-12-02 night: The Dream has its symphonies

- Four pieces were composed for The Dream (`web/tools/compose-dream.mjs`). Nicole chose **The Gathering** as the default; The Charmer's Song, Moonlit Garden and Jungle Lullaby are in the track library as other visitors' symphonies.
- Nature layer (always on): leaves, the moon's night insects, birds, the dreamer's breath. Music layer (one switch): flute tune, lotus plucked notes, moon chords, elephant horn, lion drum, snake shaker, monkey woodblocks.
- The album now holds one symphony per painting ("My Starry Night", "My Dream"). The tabs switch painting inside the album, and the library lists that painting's tracks.

## Update, 2026-12-03: the 3D Starry Night is the opening screen

The app no longer opens on the welcome overlay. It opens straight onto the 3D Starry Night with its brushstrokes gathering; the first click wakes the audio and plays that element. The previous visitor's symphony is a button in the side card.

## Update, 2026-12-03: guided experience, studio, scanner

Nicole asked for four parts, built in order, perfecting The Starry Night first.

1. **Guided painting.** The app opens on the 3D painting under a title veil ("Experience the painting"). A click steps in; a ring then leads the visitor to a star, the moon and the sky, has them try another voice, keep each sound, hear the three together as sound effects (`src/audio/scape.js`), and switch on the music. The header only appears afterwards. "Start over" replays it.
2. **Collection.** Kept sounds sit in a tray along the bottom of the painting; that collection is what the symphony plays.
3. **Studio.** A dark mixing desk modelled on her reference screenshots: one waveform row per collected element, preset loudness shapes (Auto, Rise, Fade, Wave, Slam, Dissolve), volume, voice, mute and solo, click-to-seek, Save to "Songs". The Lullaby is rendered with every voice of every element (`voices` in `tools/compose.mjs`), so a voice chosen on the painting or in the studio changes the recorded symphony. The music box is now the stars' default voice because the Lullaby was composed with it.
4. **Scanner.** "Scan an artwork" takes a camera frame or a photo. `server/scan.mjs` (inside the dev server, keys from `.env`) asks Claude what the work is and what in it could make a sound, then looks the work up through MoMA's artist search. A prepared work opens its 3D scene; anything else opens as the photo with clickable spots, with voices from the shared library by kind of thing (`src/data/library.js`).

Not done: composed music and a studio for scanned works; scanned works are forgotten on reload; The Dream has one voice per part in its symphony and still uses the flat image.

## Update, 2026-12-03 afternoon: the walkthrough flow

Nicole gave a demo walkthrough and a mock-up, and the app was rebuilt around it (`web/src/main.js` is new; the earlier guide, tray, studio and scanned-artwork views are in git history at commit 961cfa1).

- Landing page is a full-screen scanner. Scanning The Starry Night opens the 3D scene with the whole Lullaby and all six sounds playing.
- One glowing hotspot per element, at set places in the painting (`DOTS` in `main.js`), in both the 3D scene and the flat original.
- The crank box types `]` and `[`. Each `]` steps towards the cypress; past 55% the music stops and only that sound plays, and a glass panel opens (pause, volume, name between two rings that pulse with the sound, description). The rings step through three sounds per element (`VOICES`). Scroll and clicking a hotspot do the same.
- Top bar: Your soundscape, Collection (other visitors' soundscapes, plus "Add yours"), See original (3D or flat).
- On a hosted copy there is no recognition (no server for the key): any scan opens The Starry Night.

## Update, 2026-12-03 evening: gallery, and The Dream as the second painting

- **Gallery** (`web/src/gallery.js`): a white wall of MoMA paintings with no edges, dragged or scrolled in any direction, after Nicole's Cosmos reference. The list comes from the MoMA collection API (`web/tools/gallery.mjs` writes `web/src/data/gallery.json`: 38 public-domain paintings; thumbnails are loaded from MoMA's own server, which only offers 192-pixel ones). Prepared paintings are large, sharp and marked with a light, and open when clicked; the rest are quiet and say "Coming soon".
- **Flow**: the scanner is still the landing page. A scan opens the painting it recognises (The Starry Night or The Dream; on a hosted copy with no key, always The Starry Night). "Enter without scanning" goes to the gallery. Inside a painting, a "Gallery" button sits beside the tabs.
- **The Dream**: opens as the visuals session's framed-canvas model (`visuals/build/the-dream-canvas/the-dream.glb`) in a new viewer, `web/src/scene/canvas.js`: drag to turn it, dots pinned to the canvas, a click off the model faces it forward again. MoMA has no 3D model of The Dream online, so there is one view and no switch. Seven hotspots (flute, lions, elephant, birds, lotus, moon, dreamer), three sounds each; the leaves, monkeys and snake are heard in the music only. The Gathering is rendered in every voice (`voices` in `web/tools/compose-dream.mjs`), so a choice carries into the music.
- **Adding a painting**: sounds in `web/src/data/catalog.js`, music in `web/tools/`, then one entry in `WORKS` at the top of `web/src/main.js` (hotspot places, voices, views). The gallery marks it ready by its MoMA object number.
- The visuals session's "Sky movement" switch (bottom left, Gamescape only) is kept.

## Update, 2026-12-03 late: Water Lilies, the third painting

Nicole asked the visuals session for Monet's Water Lilies (MoMA 712.1959, object 80298) as a third painting to step into; it built the framed-canvas model (`visuals/build/water-lilies-canvas/water-lilies.glb`) and the web session added the rest:
- Four hotspots from her list: ripples, breeze, frog, dragonflies, three sounds each. Three new kinds of sound were added to `web/src/audio/synth.js` for it: `croak`, `buzz` (insect wings) and `lap` (water lapping).
- Music (`web/tools/compose-lilies.mjs`): Reflections is the default, rendered with every sound of every hotspot; Morning at Giverny and Dusk on the Pond are in its Collection. She has not chosen among drafts for this painting as she did for the other two.
- The picture is MoMA's own photograph, taken by the visuals session from MoMA's collection page (the API only serves a thumbnail). The other two paintings use Wikimedia Commons scans.
- The scanner knows a painting by MoMA's object number first, then by title, because MoMA has several Monets called Water Lilies.
- A row of pills at the top right of every painting: its 3D views, then Scan. (A hidden gallery button had been catching clicks meant for "MoMA 3D model"; fixed.)

## Update, 2026-12-03 night: the three-panel Water Lilies (waiting on its picture)

Nicole asked for Monet's other Water Lilies, the three panels (MoMA 666.1959.a-c, object 80220), as a framed 3D canvas and a gallery item, with the picture exactly as on MoMA's website.
- Done: it is on the gallery wall from the API record (a long tile across two columns, "Coming soon"); the wall now lets very long paintings lie across two columns; the canvas viewer steps in far enough on a very long canvas; a painting can share another's sounds and music (`sounds:` in `WORKS`); `visuals/scripts/wl3_canvas.py` builds its model with the visuals session's `canvas_common.py`.
- Blocked: the picture. The API serves only a 192-pixel thumbnail, and MoMA's website answers scripts with a bot check, which was not worked around. Nicole needs to save the picture from the page into `visuals/source/water-lilies-triptych/`. Then: run the Blender script, add the `WORKS` entry (hotspots chosen from the picture), make its gallery picture.
- `web/tools/gallery.mjs` now only adds to the gallery list (works named in `ALSO`); `--fresh` re-chooses everything, which reshuffles the wall.
- The visuals session has also built a canvas model of Monet's Agapanthus (object 79922) at her request; no sounds or gallery entry were asked for.

## Update, 2026-12-03 late night: ten paintings, the crank plays the music

Decisions Nicole made (asked directly): the Crank Box plays the music; new paintings get sounds but no composed music.

- **Crank** (`web/src/crank.js`, written by the hardware session; see `crank-box/FOR-WEB.md`): the box types `]`, `[` and `\`. With a box heard, the music goes at the crank's speed, backwards if turned backwards, and stops within about a third of a second when the hand stops. With no box, it plays by itself. The keys no longer step in; clicking a dot or scrolling does.
- **Sounds without music**: a painting with no composed piece plays all its sounds together (`soundscape()` in `main.js`, `web/src/audio/scape.js`), and a visited hotspot alone. It has no Collection tab. With a box attached, the soundscape plays only while the crank turns; a visited hotspot plays regardless.
- **Six more paintings**, all in one file, `web/src/data/more.js` (hotspots, three sounds each, notes): The Sleeping Gypsy, Evening Honfleur, The Olive Trees, Pines and Rocks, Agapanthus, The Park. Their framed-canvas models and hotspot places are the visuals session's (`visuals/build/canvas-models.notes.md`).
- **Water Lilies in three panels** (object 80220): built with `visuals/scripts/wl3_canvas.py` from MoMA's 1024-pixel picture; it shares the single canvas's sounds and music (`sounds: 'water-lilies'` in `WORKS`).
- **Pictures**: MoMA's open collection data (github.com/MuseumofModernArt/collection) lists a 1024-pixel image address for every work, which answers ordinary requests; MoMA's collection pages answer scripts with a bot check, which was not worked around. A fuller picture saved by hand rebuilds a sharper model.
- **Not lit, waiting on Nicole**: Kandinsky's four Campbell panels and Hartley's Evening Storm have models, but her own list says they are still in copyright. Hosted builds now copy only the scene files and pictures that `web/src` refers to, so unlit models are not published.
- Fixed on the way: a visited struck sound could wait out a long gap before first sounding; the gallery list script reshuffled the wall when re-run.

## Update, 2026-12-03: the gallery gathers the lit paintings in the middle

At Nicole's request the wall is no longer an even scatter. The paintings that can be stepped into form one block in the middle (as many columns as fit the screen, in `WORKS` order, a very long one beneath across two columns; a short column is centred; nothing still to come hangs inside the block). The "Coming soon" ones fill the columns round it and are met by dragging outward. On a 1440 x 900 screen all ten lit paintings fit on the first view.

## Update, 2026-12-03: scanning one thing, and the crank plays it

- **Scan an individual item** (scanner switch, gallery button, and the Scan pill inside a painting): the camera is pointed at one thing in the painting last visited (The Starry Night at first). `web/src/match.js` finds which part of the painting's picture the view shows, on the device, with no server, so it works on the hosted copy. Three of four looks must agree; then the thing opens on its own. It is picture matching against a known painting, not a general object detector. Tested by simulation and with a pretend camera in the browser, not with a real phone camera.
- **Crank**: `web/src/crank.js` is now the hardware session's latest (36 steps a turn, no direction, gyroscope keys). With a box, one thing heard alone also sounds only while the box is turned. `?box` on the address says a box is in use before it is heard. A small lamp shows what the box is doing.
- **iPhone**: any touch or key turns the sound on; the page declares itself as playback so the silent switch does not mute it.
- The Starry Night's hotspot sounds (cypress first) and music are made ready as soon as sound is on.

## Update, 2026-12-04: merged with the team's UI

A teammate's commit (23e875f) rebuilt the interface on the older single-painting version: shared menus, a panel with "Your sound" recording and "Add to soundscape", "Your soundscape" with rows and a timeline, a foldable Collection, "See original". At Nicole's request that UI is now the app's UI, carrying this version's features: ten paintings (`WORKS`, `more.js`), the gallery, canvas models, item scanning and the Crank Box. `web/src/main.js` is their file made per-painting (`use(key)` points the short names at a painting). Their village hotspot is back on The Starry Night. Paintings with no composed music have no timeline, recording or Collection. Mixes are no longer kept between visits (their choice).
