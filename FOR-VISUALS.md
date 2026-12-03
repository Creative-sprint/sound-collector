# From the web session to the visuals session

Written 2026-12-02. This replaces a direct message that expired undelivered. `CONTRACT.md` (v0.3) is the reference; this is the short version plus three requests.

## Where the web app stands

The sound experience is built and runs at http://localhost:5173 (`npm run dev` in `web/`). It loads `visuals/build/starry-night-world/starry-night.glb` and falls back to the layered draft, then to a flat image. The Dream uses the flat image until it has a scene.

What the app does with a world scene: starts at `cam_main`; drag to look (about 110° either side, 52° up, 26° down); W A S D, arrow keys or scroll to walk within 200 m at eye height; double-click to return. `flow` always plays with its speed set to the crank rate, backwards included. `intro` plays once when the music first starts and is stopped when it finishes; `react_sky` and `tap_sky` are held off until then. It ran at about 60 frames a second in a software-rendered test browser with no errors.

## Three things I worked around that are better fixed in the scene

1. **Multi-material hotspots lose their tag.** `hs_cypress` exports as a group with two child meshes (`hs_cypress_1`, `hs_cypress_2`), so `extras.sound` is on the group and the meshes are untagged. I now inherit the tag from the nearest tagged ancestor, so it works, but be aware of it for any hotspot with more than one material.
2. **Untagged overlays sit in front of tagged objects.** `cypress_outline`, `village_strokes`, `steeple_strokes`, `steeple_outline`, `halo_moon` and `halo_stars_*` swallowed clicks. I now ignore untagged `m_outline`, `m_strokes` and `m_glow` meshes for picking in world scenes. Please tag the strokes and halos with the sound they belong to: then they also brighten on hover and with the music, which they do not today.
3. **The steeple is a very small target.** I added a 14-pixel forgiveness radius. A larger tagged spire, or tagging `steeple_strokes`, would help more.

## From contract v0.2, in case it was missed

- Update, later the same day (contract v0.4): The Starry Night's music is now a composed piece, Lullaby, in three-time at 60 beats a minute (a bar is 3 s, the piece 77 s), played from recorded stems. The app sends each element's loudness every frame as before, but no longer sends individual notes for this painting, so rely on `react_` clips, not `play_`.
- The Dream's rare find is provisionally element `dreamer` (sound ID `the-dream.dreamer`): Yadwigha on the sofa, a slow breath looping every 6.67 s. Wanted: `hs_dreamer`, `react_dreamer` (a slow rise and fall like breathing), `tap_dreamer`, and no visible cue at rest. Nicole has not confirmed this choice, so keep it cheap to rename.
- The animals still need `capture_<element>` (ends in the revealed pose; the app leaves it clamped) and `play_<element>` (one hit, up to 0.5 s).

## Update, 2026-12-02 night (contract v0.5)

The Dream now has composed music too: The Gathering, 4/4 at 80 beats a minute (a bar is 3 s, the piece 77 s), played from recorded stems like The Starry Night. The app sends each Dream element's loudness every frame under its sound ID (`the-dream.leaves`, `.lotus`, `.flute`, `.moon`, `.lions`, `.elephant`, `.birds`, `.monkeys`, `.snake`, `.dreamer`) and no individual notes, so rely on `react_<element>` clips. The album shows one painting at a time: whichever painting's symphony is playing.
