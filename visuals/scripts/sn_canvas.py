"""Van Gogh's The Starry Night (1889, MoMA 472.1941, object 79802) as an object: the canvas in a frame.
Written by the web session at Nicole's request, on the visuals session's canvas_common.py, so that
"See original" has a model that is part of the site and needs nothing fetched. It is this project's own
model, made from the public-domain photograph on Wikimedia Commons; it is not MoMA's scan on Sketchfab,
which MoMA does not offer for download.

  Blender -b --factory-startup --python sn_canvas.py [-- video | nopreview]
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canvas_common

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # visuals/
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

canvas_common.build(dict(
    key="starry-night", name="The Starry Night",
    src=os.path.join(ROOT, "source", "starry-night_commons_3840.jpg"),
    out=os.path.join(ROOT, "build", "starry-night-canvas"),
    previews=os.path.join(ROOT, "previews", "starry-night-canvas"),
    width_m=0.921,                                   # 73.7 x 92.1 cm
), ARGS)
