# water-lilies.glb (framed canvas) — notes for the web session

Monet, *Water Lilies*, 1914-26. MoMA object 80298 (712.1959), on view, Gallery 515. It is already on the gallery wall (`web/src/data/gallery.json`, aspect 3.003). Nicole asked on 2026-12-03 for "the same 3D thing you did for the dream", with a frame, pulled from the MoMA API, and added to the gallery; her sounds for it are **ripples, breeze, frog, dragonflies**.

## Files

| What | Where |
|---|---|
| The model | `visuals/build/water-lilies-canvas/water-lilies.glb` (9.3 MB, 285k triangles) |
| The picture, flat | `visuals/source/water-lilies/water-lilies_moma_2000.jpg` (2000 x 656; use the whole of it: crop `[0, 0, 1, 1]`) |
| MoMA's record, from the API | `visuals/source/water-lilies/moma_api_80298.json` (the fields `moma.json` keeps) |
| Stills and a turning video | `visuals/previews/water-lilies-canvas/` |
| Build | `Blender -b --factory-startup --python visuals/scripts/wl_canvas.py [-- video]` (shared code: `canvas_common.py`) |

## The model

Built exactly as The Dream's: a mesh named `painting` in the X-Y plane facing +Z, spanning the picture exactly (5.990 x 1.965 m, the real canvas is 599 cm wide); `cam_main` (same field of view as The Dream's, 22.9 degrees); an object named `lamp` up and to the left; a thin black floater frame with a gap; `canvas_edge` for the sides of the stretcher. The colour is MoMA's photograph byte for byte, emitted, so it is the same under any light; a normal map estimated from the photograph gives the paint surface.

Checked in `CanvasStage` (headless Chrome, dev server, 2560 x 1600): loads, 61 frames a second, dots pin to the canvas, turning and stepping in to a dot both work.

## Where the picture comes from

The MoMA API's record names the image (`712_1959_CCCR.jpg`) but serves only a 192 px thumbnail of it; its `fullImage` address is on a host that does not answer outside the museum. The picture used is the same image as MoMA's collection page serves it at its largest, 2000 px wide. That is 3.3 pixels to the centimetre, so close up it is softer than The Dream.

## Suggested hotspots: [across, down] from the top left, and reach

| Sound | Dot | Reach | What is there |
|---|---|---|---|
| `ripples` | [0.86, 0.24] | 0.06 | thin horizontal pads and lines of light on open water, upper right |
| `breeze` | [0.45, 0.48] | 0.08 | the big pale cloud reflected in the middle |
| `frog` | [0.80, 0.68] | 0.06 | the thickest raft of lily pads, lower right |
| `dragonflies` | [0.32, 0.31] | 0.05 | the cluster of red blossoms, left of centre |

Crank target: `ripples`. The dark violet mass right of centre ([0.61, 0.33]) is the reflection of trees, if another place is wanted.
