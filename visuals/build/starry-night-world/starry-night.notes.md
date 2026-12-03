# starry-night.glb (3D world) — notes for the web session

Status: **draft**, in `visuals/build/starry-night-world/`. This replaces the layered cut-out scene in `visuals/build/starry-night/` (kept as a fallback). Nicole asked for a walk-around 3D world modelled on her reference recordings in `screen recordings/`.

## Update 2026-12-03: the sky was rebuilt (read this first; it overrides the sky parts below)

Nicole's feedback: the swirls and stars did not match the painting. The sky is now the painting's own paint, not invented rings and bands.

- `hs_sky` (material `m_sky`, opaque): the canvas projected onto the dome inside the painting's frame, untouched. Every star, the moon and both swirls are exactly where they are in the painting. `sky_edge` (`m_sky_soft`) feathers it out just beyond the frame.
- `hs_sky_flow_0…5` (`m_sky_soft`, alpha `BLEND`, keep `depthWrite = false`): ribbons of the same paint lying along Van Gogh's brush strokes. At rest they sit on the paint they were cut from and cannot be seen. Morph targets `travel` and `thin`.
- `hs_sky_gust_0…2`: wider ribbons, collapsed to nothing at rest. Morph target `gust`.
- `hs_sky_surround_0…3` (`m_sky_soft`): the sky beyond the frame, right round the dome except a 24° gap directly behind the viewer. Long ribbons of real brushwork lifted from star-free parts of the canvas, colour-matched to where they sit, at four depths (828–928 m). Static. `sky_far` is the plain ground colour behind them. Please stop the look from turning far enough to show the gap behind (keep the view's edge within about 165° of straight ahead).
- Depth: the flowing ribbons stand at 770–890 m, the gust ribbons at 720–750 m, the stars at about 660–700 m and the moon at 640 m, all lined up from `cam_main`. As the visitor walks they shift against the canvas at 912 m.
- Stars and moon: `hs_stars_a…k`, `hs_moon` are the painted discs only. The ring meshes (`hs_stars_*_ring_*`, `hs_moon_ring_*`, `hs_sky_swirl_*`, `hs_sky_band_*`) are gone.
- File: 12.9 MB. Validator: 0 errors.

Clips that changed:

| Clip | Length | Now |
|---|---|---|
| `flow` | 6 s loop (was 192 s) | Morph weights on `hs_sky_flow_*`: paint slides along the brush strokes, each group at its own point in the cycle. Scale by crank rate as before; it reverses cleanly. `glb_post.py` is no longer used. |
| `intro` | 6 s one-shot | Morph weights on `hs_sky_gust_*` only: streaming paint that settles into the still painting. |
| `react_sky` / `tap_sky` | 4 s loop / 1.5 s | Morph weights on `hs_sky_gust_*` only, so they no longer clash with `flow`. `intro` and `react_sky` still share meshes: one at a time. |

Rebuild: `Blender -b --factory-startup --python visuals/scripts/sn_world.py [-- video]`. The previous build is kept in `visuals/build/starry-night-world-v1/` (script `sn_world_v1_rings.py`).

Rebuild: run `sn_textures.py`, then `sn_world.py` in Blender, then `python3 visuals/scripts/glb_post.py <raw.glb> <flow.json> <out.glb>`. Check with `check_glb.py`.

## What changed from the contract

- The scene is a world in **metres**, not a 1-unit-tall painting. Y is up after export. The viewer stands on a knoll at the origin, eye 14 m above the valley floor, looking along −Z (glTF) at the village about 60–150 m away. Hills are at 255 m and 390 m. The sky is a dome of radius about 900 m centred on the eye, so set the camera far plane to at least 2000.
- `cam_main` is the painting's viewpoint: from there the composition matches the painting (vertical FOV 50°, pitched up 11.6°). Let the visitor look around and move from there. Sensible limits: stay above the ground (height function is not exported; the valley floor is y ≈ 0–2, the knoll under the camera is y ≈ 12), within about 250 m of the origin, and below y ≈ 150.
- No fixed layers for parallax any more: it is real depth. The `layer_*` groups remain only as an ordering hint (`layer_0_front` cypress, `layer_1_village`, `layer_2_hills`, `layer_3_sky`).
- 11 MB, about 168k triangles, 218 meshes. That is over the contract's triangle and draw-call budgets; it should still be fine on a laptop. Tell me if it is not and I will thin the sky strokes.

## Materials

All `KHR_materials_unlit`, colours come from vertex colours (`COLOR_0`) sampled from the painting.

| Material | Use | Alpha |
|---|---|---|
| `m_strokes` | Every brush stroke (sky, cypress, roofs, ground). Texture is a small atlas of stroke shapes. | `MASK`, cutoff 0.5: crisp edges, depth-writes, no sorting needed |
| `m_paint` | Solid painted surfaces | opaque |
| `m_outline` | Dark contour shells round houses, trees, hills. **Must stay single-sided** (back-face culled); they are inverted hulls. | opaque |
| `m_glow` | Star halos and window glow | `BLEND`: set `depthWrite = false` |
| `m_hills` | The painting itself projected onto the hills. Sampler is mirrored-repeat. | opaque |
| `fx_sky_flow` | The dark underpainting of the sky dome. No shader is needed: the motion is in the `flow` clip. | opaque |

## Hotspots (`extras.sound`)

| Sound | Meshes |
|---|---|
| `starry-night.sky` | `hs_sky_band_00…23` (wind bands), `hs_sky_swirl_a_ring_*`, `hs_sky_swirl_b_ring_*` |
| `starry-night.stars` | `hs_stars_a…k` (the eleven painted stars: disc) and `hs_stars_<x>_ring_*` (their rings); also a few invented stars outside the painting's frame, `hs_stars_x01…` |
| `starry-night.moon` | `hs_moon`, `hs_moon_ring_*` |
| `starry-night.cypress` | `hs_cypress` |
| `starry-night.steeple` | `hs_steeple` |
| `starry-night.village` | `hs_village` (houses and church), `hs_village_glow_a…f` (window glows) |

Check stars, moon, steeple, cypress and village before sky when picking: the sky bands cover everything.

## Clips

| Clip | Length | What it does |
|---|---|---|
| `flow` | 192 s loop | The sky turning: wind bands circle the zenith, every star, the moon and the two great swirls turn as rings at different speeds. Always on. Scale its speed by the crank rate; it reverses cleanly. |
| `intro` | 6 s one-shot | The sky assembles from floating flecks of paint. Starts scattered, ends as the painting. Play once on entry, then **stop it** (do not leave it clamped) so it does not fight `react_sky`. Reversed, it dissolves the sky. |
| `idle` | 8 s loop | Stars breathe, window glow flickers, cypress leans slightly |
| `react_sky` / `tap_sky` | 4 s loop / 1.5 s | Every sky stroke swells |
| `react_stars` / `tap_stars` | 2 s loop / 1.25 s | Stars swell with their rings / flare left to right |
| `react_moon` / `tap_moon` | 4 s loop / 1.25 s | Same for the moon |
| `react_cypress` / `tap_cypress` | 3 s loop / 1.5 s | Tree bends and ripples / shakes |
| `react_steeple` / `tap_steeple` | 1.5 s loop / 1.5 s | Spire rocks like a bell swinging |
| `react_village` / `tap_village` | 1 s loop / 1 s | Window glow swells |

`intro`, `react_sky` and `tap_sky` all drive morph weights on the same sky meshes (targets `scatter` and `swell`), so only one of them should be playing at a time. Everything else is on separate nodes and can overlap freely.

Keys are sparse and linear (no per-frame baking). `flow` has one key per quarter turn.

## Not built (by Nicole's instruction)

No characters, no controls, no weather. The rain in her reference is not included.
