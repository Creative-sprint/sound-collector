# starry-night.glb — notes for the web session

Status: **draft**, in `visuals/build/starry-night/`. It moves to `visuals/exports/` once Nicole approves the previews in `visuals/previews/`. Safe to integrate against now; names and clip list will not change without a message.

Rebuild: `Blender -b --factory-startup --python visuals/scripts/sn_textures.py`, then `sn_scene.py`. Check: `python3 visuals/scripts/check_glb.py <file>`.

## Source image

`visuals/source/starry-night_commons_3840.jpg`: Wikimedia Commons, "Van Gogh - Starry Night - Google Art Project.jpg", 3840 px thumbnail (public domain). Cropped to the painted area: u 0.014–0.990, v 0.008–0.988 of that file (the raw canvas border is removed). Painting aspect after the crop is 1.2577, so the scene is 1.2577 wide and 1 tall. If you show the flat image as a fallback, use the same file and crop so the two match.

## Scene layout

- Front layer (cypress) is at z = 0. Everything else is behind it, down to z = −0.42 (sky).
- Back layers are **pre-scaled** so they line up exactly from `cam_main` (perspective, at z = 2.6, vertical FOV 20.5°). Use that camera or one with the same distance and FOV; an orthographic camera will show the back layers too large.
- `cam_main` frames the middle 94% of the painting, so 3% of real paint is in reserve on every side. Beyond the painting's edge the back layers carry 5% of mirrored paint, which looks wrong if it shows. Keep camera travel within about ±0.06 units sideways.
- Layer groups: `layer_0_front`, `layer_1_village`, `layer_2_hills`, `layer_3_stars`, `layer_4_back`. Match on `/^layer_(\d+)/`.

## Hotspots

Every mesh named `hs_*` has `extras.sound`. That property is the source of truth.

| Sound | Objects |
|---|---|
| `starry-night.sky` | `hs_sky` |
| `starry-night.cypress` | `hs_cypress` |
| `starry-night.stars` | `hs_stars_a` … `hs_stars_k` (11 stars) |
| `starry-night.moon` | `hs_moon` |
| `starry-night.steeple` | `hs_steeple` (the spire only; the church body is part of the village) |
| `starry-night.village` | `hs_village` (the whole strip of houses) and `hs_village_win_a` … `_h` (the lit windows) |

`hills` is not a hotspot. Decide whether a click on it falls through to the sky behind.

Picking: most hotspot meshes are rectangles with transparent texture edges, so a plain raycast hits transparent corners. Sort hits front to back and skip a hit where the texture alpha at the hit UV is low, or accept the first tagged hit and live with generous targets. `hs_village` covers the full width below about 77% of the height, so check stars, moon, steeple and cypress before it.

## Extra nodes: `rig_*`

Untagged empties named `rig_idle_*`, `rig_react_*`, `rig_tap_*` sit above the hotspot meshes. Each clip type animates a different node in the chain, so `idle`, `react_<element>` and `tap_<element>` can all play at once at full weight without fighting. No additive blending needed.

## Clips

| Clip | Length | What moves |
|---|---|---|
| `idle` | 8 s loop | Stars and windows twinkle, moon breathes, cypress leans very slightly |
| `react_sky` | 4 s loop | Sky mesh warps along the swirls (morph weights on `hs_sky`) |
| `react_cypress` | 3 s loop | Sway from the base plus a ripple running up the tree (morph weights) |
| `react_stars` | 2 s loop | All stars swell and rock, out of phase with each other |
| `react_moon` | 4 s loop | Moon swells |
| `react_steeple` | 1.5 s loop | Spire rocks about its base, like a bell swinging |
| `react_village` | 1 s loop | Window glows swell |
| `tap_sky` | 1.5 s | Whole sky swells once |
| `tap_cypress` | 1.4 s | Shake that dies away |
| `tap_stars` | 1.2 s | Every star flares, left to right, 0.03 s apart |
| `tap_moon` | 1.2 s | One flare |
| `tap_steeple` | 1.5 s | Swing that dies away |
| `tap_village` | 1.0 s | Windows flare in sequence |

All loops are sine-based and all one-shots end exactly at rest, so they hold up slow, fast and reversed.

`tap_stars` moves all eleven stars. To flare only the star that was tapped, build a clip from the tracks whose name starts with that node's name (`hs_stars_c.scale`).

No `capture_*` or `play_*` clips: this painting has no animals.

## Materials

- All unlit (`KHR_materials_unlit`). Everything except the sky is `alphaMode: BLEND`. Set `depthWrite = false` on the blended materials and give each layer a `renderOrder` (back to front) to avoid sorting flicker.
- Textures are WebP (`EXT_texture_webp` is required). Sizes are not powers of two.
- `fx_sky_flow` is the sky material. Intended effect: the paint flows along Van Gogh's swirls. A flow map is provided beside the export as `starry-night.flow.png`, laid out on the same UVs as the sky texture: R and G are the flow direction (x, y, each `value * 2 − 1`, y up), B is a phase offset (0–1) so neighbouring strokes do not pulse together. Suggested shader: sample the sky texture twice, offset along the flow by `fract(t)` and `fract(t + 0.5)` times a small distance, and cross-fade between the two (standard flow-map technique). Drive `t` from transport rate so it runs backwards when the crank does, and scale the distance by the `level` of `starry-night.sky`.
- Until that shader exists, `react_sky` gives a mesh-only version of the same motion. If you add the shader, you can drop `react_sky` or keep both.

## Known limits

- The paint behind the cypress and spire is invented (neighbouring strokes mirrored in). It only shows at the edges when those objects move.
- The stars are also still painted into the sky layer, so a star disc pulsing reveals the same star underneath. At these sizes it reads as a glow.
- The hills and village edges are hand-drawn outlines with a soft edge, accurate to about 1% of the picture width.
