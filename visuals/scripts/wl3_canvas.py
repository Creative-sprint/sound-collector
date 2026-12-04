"""Monet's Water Lilies in three panels (1914-26, MoMA 666.1959.a-c, object 80220) as an object:
the canvas in a frame. Written by the web session at Nicole's request, on the visuals session's
canvas_common.py, exactly as wl_canvas.py does for the single canvas.

The picture is whatever .jpg lies in visuals/source/water-lilies-triptych/: MoMA's own photograph
of the three panels, saved from its collection page (the MoMA API names the image,
666_1959_a-c_CCCR.jpg, but serves only a 192 px thumbnail of it). It is used whole and unchanged.
Size from the API record: overall 200 x 1276 cm.

  Blender -b --factory-startup --python wl3_canvas.py [-- video | nopreview]
"""
import os, sys, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canvas_common

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # visuals/
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
found = sorted(glob.glob(os.path.join(ROOT, "source", "water-lilies-triptych", "*.jp*g")))
if not found:
    raise SystemExit("No picture yet: save MoMA's photograph of the work into visuals/source/water-lilies-triptych/")
W = 12.76                                            # metres wide, all three panels

canvas_common.build(dict(
    key="water-lilies-triptych", name="Water Lilies (three panels)",
    src=found[0],
    out=os.path.join(ROOT, "build", "water-lilies-triptych-canvas"),
    previews=os.path.join(ROOT, "previews", "water-lilies-triptych-canvas"),
    width_m=W,
    grid_u=900,                                      # one grid square is about 14 mm of canvas
    map_w=4000, broad=4,
    relief=0.004, rough=0.6, spec=0.25,              # as for the single canvas: thick, dry paint
    lamp=(-8.0, -7.5, 4.2, 520, 4.0),                # further off and stronger, for a wall four times as long
    cam_d=19.5,
), ARGS)
