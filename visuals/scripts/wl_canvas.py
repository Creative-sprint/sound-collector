"""Monet's Water Lilies (1914-26, MoMA 712.1959, object 80298) as an object: the canvas in a frame.

The same thing as The Dream's canvas model (see canvas_common.py). The picture is MoMA's own
photograph, as served on its collection page at its largest (2000 x 656 px): the MoMA API's record
for the work names this image but serves only a 192 px thumbnail of it. Size from the API record:
199.5 x 599 cm.

  Blender -b --factory-startup --python wl_canvas.py [-- video | nopreview]
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canvas_common

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # visuals/
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
W = 5.99                                             # metres wide
H = W / (2000 / 656)                                 # its height at the photograph's proportions
at = lambda u, v: ((u - 0.5) * W, 0.0, (0.5 - v) * H)   # a place in the painting -> a point on the canvas

canvas_common.build(dict(
    key="water-lilies", name="Water Lilies",
    src=os.path.join(ROOT, "source", "water-lilies", "water-lilies_moma_2000.jpg"),
    out=os.path.join(ROOT, "build", "water-lilies-canvas"),
    previews=os.path.join(ROOT, "previews", "water-lilies-canvas"),
    width_m=W,
    grid_u=660,                                      # one grid square is about 9 mm of canvas
    map_w=4000, broad=4,                             # the surface map is worked at twice the photograph's size
    relief=0.004,                                    # Monet's paint is thicker than Rousseau's
    rough=0.6, spec=0.25,                            # and drier: little shine
    lamp=(-4.8, -5.2, 3.2, 230, 2.6),
    cam_d=9.4,
    closeups=[
        ("close-blossoms", (at(0.32, 0.31)[0] - 0.55, -1.0, at(0.32, 0.31)[2] - 0.12), at(0.32, 0.31)),
        ("close-corner", (-W / 2 - 0.45, -0.55, H / 2 - 0.25), (-W / 2 + 0.15, 0, H / 2 - 0.08)),
    ],
    video=dict(frames=192, zoom_to=(at(0.32, 0.31)[0], at(0.32, 0.31)[2]), near=3.2),
), ARGS)
