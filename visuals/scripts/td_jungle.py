"""The Dream (Rousseau, 1910) as a jungle you stand inside. No flat canvas anywhere.

Run:  Blender -b --factory-startup --python visuals/scripts/td_jungle.py [-- nopreview]
Outputs in visuals/build/the-dream-world/: the-dream.blend, the-dream.glb, textures/; stills in visuals/previews/.

How it is made
- Every plant in the painting is outlined by hand (ELEMENTS) and lifted out as its own object: three
  crossing, arching leaf-shells at its own distance. Straight ahead they stand where the painting has
  them; whole copies of the same plants stand apart from each other in every other direction.
- Each character is a body of rounded forms placed to match the painting. Faces of the body that look
  towards the painting's viewpoint wear the real paint (projected); the rest, and the parts Rousseau
  never painted, are plain forms in that character's own colours.
- Lotus flowers are modelled petal by petal in the painted colours. Moon, sky, ground are simple forms.
Colours are matched to MoMA's photograph (screen recordings/the dream.png).
"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sn_common import load, save, blur, resize, ROOT
import td_common as td

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.join(ROOT, "build", "the-dream-world"); TEXW = os.path.join(OUT, "textures")
PREVIEWS = os.path.join(ROOT, "previews")
os.makedirs(TEXW, exist_ok=True); os.makedirs(PREVIEWS, exist_ok=True)
ART = "the-dream"; FPS = 24
rng = np.random.default_rng(9)

# ================================================================== the painting
cu0, cv0, cu1, cv1 = td.CROP
cu = lambda u: (u - cu0) / (cu1 - cu0)
cv = lambda v: (v - cv0) / (cv1 - cv0)
WS = 1.0 / (cu1 - cu0)                                   # original-width fraction -> canvas fraction
full = load(td.SRC); H0, W0 = full.shape[:2]
hi = full[int(cv0 * H0):int(cv1 * H0), int(cu0 * W0):int(cu1 * W0), :3].copy()
HH, HW = hi.shape[:2]; ASPECT = HW / HH
ys = (np.arange(HH)[:, None] + 0.5) / HH; xs = (np.arange(HW)[None, :] + 0.5) / HW
lum = hi @ np.array([0.30, 0.59, 0.11], dtype=np.float32)
r_, g_, b_ = hi[..., 0], hi[..., 1], hi[..., 2]
mu, mv, mr = td.MOON
moon = (np.hypot((xs - cu(mu)) * HW, (ys - cv(mv)) * HH) / (mr * W0) < 1.15)
sky = (b_ > 0.40) & (b_ > r_ + 0.035) & (lum > 0.36) & (ys < cv(td.SKY_BOTTOM))
bx = td.BIRD_A_BOX
sky &= ~((xs > cu(bx[0])) & (xs < cu(bx[2])) & (ys > cv(bx[1])) & (ys < cv(bx[3])))
sky = (blur(sky.astype(np.float32), 2) > 0.5) | moon
scan_lum = lum.copy()
MOMA = os.path.join(os.path.dirname(ROOT), "screen recordings", "the dream.png")
if os.path.exists(MOMA):
    mo = load(MOMA)[..., :3]; dark = mo.mean(axis=2) < 0.80
    rows = np.where(dark.mean(axis=1) > 0.5)[0]; brk = np.where(np.diff(rows) > 1)[0]
    r0, r1 = rows[0], (rows[brk[0]] if len(brk) else rows[-1])
    cols_ = np.where(dark[r0:r1].mean(axis=0) > 0.5)[0]
    mo = mo[r0:r1 + 1, cols_[0]:cols_[-1] + 1]; mh, mw = mo.shape[:2]
    mo = mo[int(cv0 * mh):int(cv1 * mh), int(cu0 * mw):int(cu1 * mw)]
    sw_, sh_ = 1600, int(1600 / ASPECT)
    mo = resize(np.dstack([mo, np.ones(mo.shape[:2], np.float32)]), sw_, sh_)[..., :3]
    small = resize(np.dstack([hi, np.ones((HH, HW), np.float32)]), sw_, sh_)[..., :3]
    qs = np.linspace(0, 1, 257)
    for c_ in range(3):
        a_, b2 = np.quantile(small[..., c_], qs), np.quantile(mo[..., c_], qs)
        hi[..., c_] = np.interp(hi[..., c_], a_, b2); small[..., c_] = np.interp(small[..., c_], a_, b2)
    gain = np.clip(blur(mo, 10) / np.maximum(blur(small, 10), 0.03), 0.5, 2.0)
    hi = np.clip(hi * resize(np.dstack([gain, np.ones(gain.shape[:2], np.float32)]), HW, HH)[..., :3], 0, 1)
    print("MOMA_COLOURS ok")

def srgb_lin(c):
    c = np.clip(np.asarray(c, float), 0, 1); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def paint_at(u, v, rad=0.006):
    """Mean painted colour round an original-image point."""
    x, y = int(cu(u) * HW), int(cv(v) * HH); k = max(2, int(rad * HW))
    return hi[max(0, y - k):y + k, max(0, x - k):x + k].reshape(-1, 3).mean(axis=0)

# ================================================================== camera model (the painting's viewpoint)
EYE = np.array([0.0, 0.0, 1.6]); VFOV = math.radians(40.0)
TH = math.tan(VFOV / 2); TWN = TH * ASPECT; HALF = math.atan(TWN)
def ray(nu, nv):
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    d = np.stack([(2 * nu - 1) * TWN, np.ones_like(nu), (1 - 2 * nv) * TH], -1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)
def at(nu, nv, dist):
    return EYE + ray(nu, nv) * np.asarray(dist, float)[..., None]
def project(P):
    d = np.asarray(P, float) - EYE
    y = np.where(np.abs(d[..., 1]) < 1e-6, 1e-6, d[..., 1])
    return 0.5 + d[..., 0] / (y * 2 * TWN), 0.5 - d[..., 2] / (y * 2 * TH)
def metres(frac_w, dist):
    """Size in metres of something `frac_w` of the original image width wide, seen at `dist`."""
    return frac_w * WS * 2 * TWN * dist

# ================================================================== the characters: bodies of rounded forms
# Painted forms are given in original image coords: ("ball", (u, v), r) or ("limb", (u, v), (u, v), r0, r1),
# r as a fraction of image width, plus a depth offset in metres. They wear the real paint.
# Inferred forms (never painted) are given in metres relative to the character's anchor.
CHAR = {
    "dreamer": dict(sound=None, depth=6.3, anchor=(0.20, 0.66), tone=(0.185, 0.66), painted=[
        ("ball", (0.159, 0.474), 0.021, 0.00), ("limb", (0.150, 0.470), (0.132, 0.660), 0.017, 0.012, 0.12),      # head, hair
        ("limb", (0.160, 0.530), (0.176, 0.650), 0.031, 0.036, 0.00), ("ball", (0.168, 0.585), 0.022, -0.10),       # torso, chest
        ("ball", (0.186, 0.655), 0.040, 0.02), ("limb", (0.195, 0.655), (0.296, 0.728), 0.032, 0.022, -0.05),       # hips, near thigh
        ("limb", (0.296, 0.728), (0.384, 0.762), 0.021, 0.013, -0.05), ("ball", (0.394, 0.782), 0.016, -0.05),      # calf, foot
        ("limb", (0.215, 0.690), (0.310, 0.760), 0.028, 0.020, 0.14), ("limb", (0.310, 0.760), (0.392, 0.790), 0.018, 0.012, 0.14),
        ("limb", (0.168, 0.527), (0.250, 0.523), 0.014, 0.011, -0.04), ("limb", (0.250, 0.523), (0.318, 0.518), 0.011, 0.008, -0.04)]),  # the pointing arm
    "sofa": dict(sound=None, depth=6.75, anchor=(0.23, 0.70), tone=(0.30, 0.66), painted=[
        ("limb", (0.050, 0.700), (0.400, 0.700), 0.105, 0.105, 0.10),                                               # seat and body
        ("limb", (0.030, 0.640), (0.200, 0.555), 0.022, 0.022, 0.45), ("limb", (0.200, 0.555), (0.380, 0.560), 0.022, 0.022, 0.45),
        ("limb", (0.380, 0.560), (0.432, 0.640), 0.022, 0.024, 0.35), ("limb", (0.432, 0.640), (0.436, 0.820), 0.024, 0.020, 0.25)]),
    "lions": dict(sound="lions", depth=5.7, anchor=(0.59, 0.66), tone=(0.545, 0.585), painted=[
        ("ball", (0.541, 0.604), 0.034, 0.00), ("ball", (0.563, 0.578), 0.012, 0.10),                               # lioness head, ear
        ("ball", (0.628, 0.665), 0.046, 0.25), ("limb", (0.640, 0.612), (0.735, 0.598), 0.036, 0.030, 0.75)],        # lion head, his back
        inferred=[("limb", (-0.32, 0.55, 0.16), (-0.47, 1.6, 0.10), 0.19, 0.18), ("limb", (0.45, 0.95, -0.15), (1.05, 1.35, -0.15), 0.26, 0.24),
                  ("limb", (-0.30, 0.65, 0.0), (-0.26, 0.50, -0.86), 0.10, 0.06), ("limb", (0.50, 1.0, -0.3), (0.46, 0.85, -0.86), 0.11, 0.07),
                  ("limb", (-0.47, 1.55, 0.0), (-0.50, 1.65, -0.86), 0.11, 0.06), ("limb", (1.0, 1.35, -0.3), (1.05, 1.45, -0.86), 0.12, 0.07),
                  ("limb", (-0.47, 1.75, 0.05), (-0.60, 2.5, -0.35), 0.035, 0.03), ("limb", (1.2, 1.45, -0.1), (1.75, 1.9, -0.45), 0.04, 0.03)]),
    "elephant": dict(sound="elephant", depth=8.6, anchor=(0.37, 0.41), tone=(0.385, 0.385), painted=[
        ("ball", (0.372, 0.398), 0.047, 0.00), ("ball", (0.418, 0.385), 0.030, 0.25),                              # head, ear
        ("limb", (0.352, 0.420), (0.336, 0.470), 0.017, 0.011, -0.25), ("limb", (0.336, 0.470), (0.352, 0.500), 0.011, 0.008, -0.35),   # trunk
        ("limb", (0.338, 0.444), (0.378, 0.452), 0.006, 0.004, -0.40)],                                            # tusk
        inferred=[("limb", (0.35, 1.3, -0.75), (0.55, 3.0, -0.75), 0.80, 0.78), ("limb", (0.0, 1.3, -1.2), (0.0, 1.3, -2.1), 0.24, 0.22),
                  ("limb", (0.8, 1.4, -1.2), (0.8, 1.4, -2.1), 0.24, 0.22), ("limb", (0.2, 3.0, -1.2), (0.2, 3.0, -2.1), 0.24, 0.22), ("limb", (0.9, 3.0, -1.2), (0.9, 3.0, -2.1), 0.24, 0.22)]),
    "flute": dict(sound="flute", depth=7.6, anchor=(0.61, 0.46), tone=(0.612, 0.585), painted=[
        ("ball", (0.607, 0.318), 0.022, 0.00), ("limb", (0.608, 0.350), (0.610, 0.470), 0.030, 0.033, 0.00),        # head, body
        ("limb", (0.610, 0.470), (0.611, 0.560), 0.036, 0.034, 0.00), ("limb", (0.6125, 0.338), (0.6160, 0.442), 0.0055, 0.0075, -0.30),   # skirt, flute
        ("limb", (0.600, 0.560), (0.600, 0.640), 0.014, 0.012, 0.0), ("limb", (0.622, 0.560), (0.622, 0.640), 0.014, 0.012, 0.0)]),
    "birds_a": dict(sound="birds", depth=10.5, anchor=(0.157, 0.17), tone=(0.150, 0.20), painted=[
        ("limb", (0.150, 0.125), (0.158, 0.215), 0.022, 0.026, 0.00), ("ball", (0.146, 0.110), 0.014, 0.0),
        ("limb", (0.160, 0.215), (0.168, 0.250), 0.014, 0.008, 0.0)]),
    "birds_b": dict(sound="birds", depth=11.5, anchor=(0.523, 0.215), tone=(0.522, 0.225), painted=[
        ("limb", (0.527, 0.195), (0.520, 0.235), 0.013, 0.012, 0.0), ("ball", (0.531, 0.183), 0.008, 0.0), ("limb", (0.518, 0.235), (0.510, 0.255), 0.006, 0.004, 0.0)]),
    "monkeys": dict(sound="monkeys", depth=12.0, anchor=(0.652, 0.21), tone=(0.652, 0.21), painted=[
        ("limb", (0.644, 0.185), (0.646, 0.235), 0.012, 0.013, 0.0), ("ball", (0.644, 0.175), 0.008, 0.0),
        ("limb", (0.664, 0.190), (0.664, 0.240), 0.011, 0.012, 0.15), ("ball", (0.664, 0.180), 0.0075, 0.15)]),
    "snake": dict(sound="snake", depth=5.1, anchor=(0.745, 0.81), tone=(0.735, 0.775), painted=[
        ("limb", (0.687, 0.757), (0.728, 0.764), 0.0055, 0.0065, 0.0), ("limb", (0.728, 0.764), (0.746, 0.800), 0.0065, 0.007, 0.0),
        ("limb", (0.746, 0.800), (0.756, 0.842), 0.007, 0.007, 0.0), ("limb", (0.756, 0.842), (0.778, 0.864), 0.007, 0.0065, 0.0),
        ("limb", (0.778, 0.864), (0.802, 0.856), 0.0065, 0.005, 0.0)]),
}
# footprint of every painted form, so the same paint is never used twice (plants are cut round them)
fs = 3; fh, fw = HH // fs, HW // fs
fy, fx = np.mgrid[0:fh, 0:fw]; fxn = (fx + 0.5) / fw; fyn = (fy + 0.5) / fh
fig = np.zeros((fh, fw), bool)
def stamp(kind, a, b, r0, r1):
    ax, ay = cu(a[0]) * HW, cv(a[1]) * HH; bx_, by_ = cu(b[0]) * HW, cv(b[1]) * HH
    px, py = fxn * HW, fyn * HH
    dx, dy = bx_ - ax, by_ - ay; L2 = dx * dx + dy * dy
    t = np.clip(((px - ax) * dx + (py - ay) * dy) / max(L2, 1e-6), 0, 1)
    d = np.hypot(px - (ax + t * dx), py - (ay + t * dy))
    return d < (r0 + (r1 - r0) * t) * W0
for nm_, c_ in CHAR.items():
    for f_ in c_["painted"]:
        if f_[0] == "ball": fig |= stamp("b", f_[1], f_[1], f_[2], f_[2])
        else: fig |= stamp("l", f_[1], f_[2], f_[3], f_[4])
LOT = [(suf, u, v, rad) for suf, u, v, rad in td.LOTUS]
for suf, u, v, rad in LOT:
    fig |= np.hypot((fxn - cu(u)) * HW, (fyn - cv(v)) * HH) < rad * W0 * 0.92
fig_full = resize(fig.astype(np.float32), HW, HH) > 0.5

# ================================================================== foliage: every plant outlined on the canvas by hand
# name, kind, distance from you (m), brightness cut, outline in original-image (u, v), painted trunk (u, v) for trees.
# "ground" plants keep only their own leaves (the dark between them is cut away); "crown" masses stay solid, minus sky.
ELEMENTS = [
    ("arch_blades",   "ground", 3.80, 0.165, [(0.27,0.84),(0.30,0.80),(0.34,0.805),(0.40,0.82),(0.44,0.785),(0.47,0.76),(0.49,0.79),(0.47,0.90),(0.46,1.0),(0.28,1.0),(0.27,0.92)], None),
    ("veined_pale",   "ground", 3.95, 0.165, [(0.46,0.90),(0.49,0.81),(0.515,0.76),(0.535,0.76),(0.55,0.81),(0.575,0.81),(0.60,0.86),(0.625,0.93),(0.60,1.0),(0.48,1.0)], None),
    ("spikes_right",  "ground", 4.05, 0.165, [(0.79,0.73),(0.82,0.67),(0.86,0.66),(0.90,0.645),(0.94,0.635),(1.0,0.63),(1.0,1.0),(0.88,1.0),(0.83,0.90),(0.80,0.80)], None),
    ("yellow_b",      "ground", 4.30, 0.165, [(0.21,0.955),(0.225,0.885),(0.26,0.875),(0.305,0.89),(0.30,0.955),(0.25,0.975)], None),
    ("agave",         "ground", 4.45, 0.165, [(0.68,0.80),(0.715,0.775),(0.77,0.765),(0.80,0.80),(0.84,0.85),(0.87,0.93),(0.86,0.98),(0.72,0.99),(0.70,0.93)], None),
    ("blades_left",   "ground", 4.50, 0.165, [(0.0,0.69),(0.012,0.68),(0.05,0.70),(0.075,0.72),(0.06,0.80),(0.05,0.90),(0.03,1.0),(0.0,1.0)], None),
    ("veined_red",    "ground", 4.70, 0.165, [(0.60,0.775),(0.62,0.735),(0.655,0.735),(0.665,0.79),(0.70,0.795),(0.745,0.87),(0.74,0.92),(0.70,0.955),(0.63,0.955),(0.605,0.90),(0.58,0.85)], None),
    ("yellow_a",      "ground", 4.80, 0.165, [(0.035,0.87),(0.06,0.855),(0.085,0.86),(0.103,0.88),(0.10,0.945),(0.05,0.945)], None),
    ("blades_mid",    "ground", 4.90, 0.165, [(0.075,0.80),(0.11,0.76),(0.15,0.755),(0.21,0.765),(0.268,0.79),(0.25,0.88),(0.21,0.95),(0.12,0.95),(0.10,0.88)], None),
    ("lion_grass",    "ground", 5.30, 0.165, [(0.53,0.66),(0.56,0.61),(0.59,0.61),(0.61,0.66),(0.60,0.74),(0.55,0.74)], None),
    ("lily_left",     "ground", 5.60, 0.130, [(0.0,0.672),(0.05,0.67),(0.10,0.69),(0.127,0.73),(0.122,0.78),(0.11,0.80),(0.11,0.87),(0.06,0.89),(0.03,0.87),(0.0,0.80)], None),
    ("fern_right",    "ground", 5.90, 0.165, [(0.672,0.63),(0.70,0.595),(0.74,0.61),(0.745,0.68),(0.72,0.74),(0.68,0.74)], None),
    ("lily_right",    "ground", 6.40, 0.120, [(0.72,0.67),(0.745,0.63),(0.80,0.605),(0.85,0.62),(0.87,0.68),(0.85,0.74),(0.78,0.755),(0.73,0.74)], None),
    ("lily_mid",      "ground", 5.20, 0.120, [(0.447,0.645),(0.47,0.625),(0.50,0.64),(0.52,0.70),(0.555,0.70),(0.572,0.76),(0.555,0.80),(0.50,0.81),(0.45,0.80),(0.447,0.74)], None),
    ("thin_blades",   "ground", 8.20, 0.120, [(0.76,0.44),(0.80,0.39),(0.88,0.36),(0.96,0.36),(1.0,0.38),(1.0,0.64),(0.90,0.645),(0.86,0.60),(0.83,0.55),(0.78,0.52)], None),
    ("fern_centre",   "ground", 8.20, 0.120, [(0.44,0.47),(0.48,0.44),(0.55,0.445),(0.58,0.47),(0.575,0.56),(0.56,0.61),(0.50,0.60),(0.45,0.62),(0.435,0.55)], None),
    ("leaves_right",  "crown", 8.80, 0.20, [(0.65,0.36),(0.70,0.42),(0.76,0.44),(0.78,0.52),(0.79,0.60),(0.74,0.61),(0.70,0.595),(0.672,0.60),(0.67,0.50)], (0.725, 0.585)),
    ("banana",        "ground", 9.20, 0.120, [(0.47,0.37),(0.51,0.35),(0.555,0.36),(0.565,0.42),(0.55,0.445),(0.49,0.44)], None),
    ("leaves_left",   "crown", 9.20, 0.20, [(0.0,0.31),(0.10,0.30),(0.20,0.31),(0.19,0.42),(0.13,0.47),(0.03,0.50),(0.0,0.50)], (0.09, 0.47)),
    ("stems_left",    "crown", 9.80, 0.20, [(0.19,0.31),(0.34,0.35),(0.33,0.50),(0.26,0.52),(0.21,0.50),(0.185,0.42)], (0.265, 0.50)),
    ("palm_right",    "crown", 10.20, 0.20, [(0.77,0.17),(0.82,0.10),(0.85,0.03),(0.89,0.0),(1.0,0.0),(1.0,0.39),(0.93,0.38),(0.86,0.37),(0.80,0.36),(0.77,0.28)], (0.956, 0.36)),
    ("branches_right","crown", 11.20, 0.20, [(0.64,0.19),(0.80,0.15),(0.80,0.41),(0.76,0.45),(0.70,0.43),(0.64,0.37)], None),
    ("dark_left",     "crown", 11.20, 0.20, [(0.0,0.0),(0.27,0.0),(0.28,0.12),(0.30,0.20),(0.28,0.31),(0.20,0.33),(0.10,0.32),(0.0,0.34)], (0.10, 0.30)),
    ("orange_tree",   "crown", 12.00, 0.20, [(0.27,0.14),(0.36,0.11),(0.44,0.09),(0.51,0.13),(0.56,0.24),(0.58,0.30),(0.565,0.35),(0.45,0.37),(0.40,0.34),(0.35,0.37),(0.28,0.31)], (0.388, 0.33)),
    ("bigleaf_centre","crown", 12.60, 0.20, [(0.52,0.10),(0.535,0.04),(0.56,0.0),(0.71,0.0),(0.71,0.10),(0.70,0.21),(0.66,0.255),(0.60,0.26),(0.555,0.225),(0.535,0.19),(0.525,0.14)], (0.61, 0.25)),
    ("fronds_top",    "crown", 13.20, 0.20, [(0.25,0.0),(0.57,0.0),(0.545,0.09),(0.52,0.16),(0.44,0.12),(0.36,0.14),(0.30,0.16),(0.25,0.12)], (0.257, 0.14)),
    ("bigleaf_right", "crown", 13.60, 0.20, [(0.69,0.0),(0.80,0.0),(0.81,0.06),(0.80,0.16),(0.76,0.18),(0.73,0.20),(0.69,0.21)], (0.736, 0.19)),
]
from sn_common import poly_mask
# a plant loses paint only to characters and flowers standing in front of it
FOOT = []
for nm_, c_ in CHAR.items():
    f_m = np.zeros((fh, fw), bool)
    for f_ in c_["painted"]:
        f_m |= stamp("b", f_[1], f_[1], f_[2], f_[2]) if f_[0] == "ball" else stamp("l", f_[1], f_[2], f_[3], f_[4])
    FOOT.append((c_["depth"], f_m))
for suf, u, v, rad in []:      # flowers keep their paint on the leaves behind them; the modelled flower stands in front
    FOOT.append((4.0 + 9.5 * (1 - cv(v)) ** 1.35, np.hypot((fxn - cu(u)) * HW, (fyn - cv(v)) * HH) < rad * W0 * 0.62))
FOOT.sort(key=lambda f: f[0])
def full_res(m): return np.pad(np.repeat(np.repeat(m, fs, 0), fs, 1), ((0, HH - fh * fs), (0, HW - fw * fs)), mode='edge')
taken = sky.copy()
ELS = []
for name, kind, D, thr, poly, trunk in sorted(ELEMENTS, key=lambda e: e[2]):
    while FOOT and FOOT[0][0] < D: taken |= full_res(FOOT.pop(0)[1])
    pc = np.array([(cu(u), cv(v)) for u, v in poly])
    u0, v0 = np.clip(pc.min(axis=0) - 0.022, 0, 1); u1, v1 = np.clip(pc.max(axis=0) + 0.022, 0, 1)
    x0, x1, y0, y1 = int(u0 * HW), int(u1 * HW), int(v0 * HH), int(v1 * HH); w_, h_ = x1 - x0, y1 - y0
    u0, u1, v0, v1 = x0 / HW, x1 / HW, y0 / HH, y1 / HH
    pm = poly_mask([((u - u0) / (u1 - u0), (v - v0) / (v1 - v0)) for u, v in pc], w_, h_) > 0.5
    pb = pm.copy()
    if kind == "crown": pb[0, :] = pb[:, 0] = pb[:, -1] = False; pb[:6, :] = False; pb[:, :6] = False; pb[:, -6:] = False
    inside = np.clip((blur(pb.astype(np.float32), int(0.011 * HW)) - 0.5) * 2.2, 0, 1)      # 0 at the outline, 1 well inside
    Lm = scan_lum[y0:y1, x0:x1]
    if kind == "crown": m = (inside > 0.30) | (pm & (Lm > thr)) | ((inside > 0) & (Lm > thr + 0.12))   # solid, with a leafy edge
    else: m = (pm & (Lm > thr + 0.05 * (1 - inside))) | ((blur(pm.astype(np.float32), int(0.006 * HW)) > 0.25) & (Lm > thr + 0.13))  # its leaves, a little beyond the outline
    m &= ~taken[y0:y1, x0:x1]
    a = (blur(blur(m.astype(np.float32), 2), 2) > 0.5)
    taken[y0:y1, x0:x1] |= a
    ELS.append(dict(name=name, kind=kind, D=D, box=(u0, v0, u1, v1), px=(x0, y0, x1, y1), a=a, trunk=trunk, cover=float(a.mean())))
def pack(S):
    x = y = rowh = 0; pos = {}
    for e in sorted(ELS, key=lambda e: -(e["px"][3] - e["px"][1])):
        w_ = int((e["px"][2] - e["px"][0]) * S) + 8; h_ = int((e["px"][3] - e["px"][1]) * S) + 8
        if x + w_ > 4096: x = 0; y += rowh; rowh = 0
        pos[e["name"]] = (x, y, w_, h_); x += w_; rowh = max(rowh, h_)
    return pos, y + rowh
S_AT = 0.95
while pack(S_AT)[1] > 4096: S_AT -= 0.05
POS, AH = pack(S_AT); AH = int(math.ceil(AH / 4) * 4); AW = 4096
atlas = np.zeros((AH, AW, 4), np.float32)
for e in ELS:
    x0, y0, x1, y1 = e["px"]; ax, ay, w_, h_ = POS[e["name"]]
    im = resize(np.dstack([hi[y0:y1, x0:x1], e["a"].astype(np.float32)]), w_ - 8, h_ - 8); im[..., 3] = im[..., 3] > 0.5
    bl = blur(im[..., :3] * im[..., 3:4], 5) / np.maximum(blur(im[..., 3], 5), 1e-3)[..., None]
    im[..., :3] = np.where(im[..., 3:4] > 0, im[..., :3], bl)
    atlas[ay + 4:ay + h_ - 4, ax + 4:ax + w_ - 4] = im
    e["rect"] = ((ax + 4) / AW, 1 - (ay + h_ - 4) / AH, (ax + w_ - 4) / AW, 1 - (ay + 4) / AH)
save(atlas, os.path.join(TEXW, "foliage.png"))
print("ATLAS", AW, AH, "scale", round(S_AT, 2), "elements", len(ELS))
if "maskonly" in ARGS:
    k = 3; small = hi[::k, ::k].copy(); own = np.zeros(small.shape[:2], int)
    for i, e in enumerate(ELS):
        x0, y0, x1, y1 = e["px"]; sub = e["a"][::k, ::k]
        yy0, xx0 = -(-y0 // k), -(-x0 // k)
        sub = e["a"][(yy0 * k - y0)::k, (xx0 * k - x0)::k]
        own[yy0:yy0 + sub.shape[0], xx0:xx0 + sub.shape[1]][sub[:own.shape[0] - yy0, :own.shape[1] - xx0]] = i + 1
    pal = np.array([[0, 0, 0]] + [[0.5 + 0.5 * math.cos(i * 2.4), 0.5 + 0.5 * math.cos(i * 2.4 + 2.1), 0.5 + 0.5 * math.cos(i * 2.4 + 4.2)] for i in range(len(ELS))])
    out = np.where((own > 0)[..., None], small * 0.45 + pal[own] * 0.55, small * 0.5)
    left = ~(taken[::k, ::k])[:own.shape[0], :own.shape[1]]
    out[left] = out[left] * 0.5 + np.array([0.5, 0, 0])
    save(np.dstack([out, np.ones(out.shape[:2])]).astype(np.float32), os.path.join(ARGS[ARGS.index("maskonly") + 1], "elements_debug.png"))
    sys.exit(0)
PW_ = 4096; PH_ = int(round(PW_ / ASPECT))
save(resize(np.dstack([hi, np.ones((HH, HW), np.float32)]), PW_, PH_), os.path.join(TEXW, "painting.png"))
save(np.ones((4, 4, 4), np.float32), os.path.join(TEXW, "white.png"))
tl = resize(np.dstack([np.ones((HH, HW, 3), np.float32), (~(blur(sky.astype(np.float32), 3) > 0.35)).astype(np.float32)]), 1024, int(1024 / ASPECT)); tl[..., :3] = 1
save(tl, os.path.join(TEXW, "treeline.png"))
SKY_COL = hi[sky & ~moon].mean(axis=0); DARK_COL = np.quantile(hi.reshape(-1, 3)[::97], 0.12, axis=0)

# ================================================================== scene, materials, mesh helpers
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = FPS; coll = scene.collection
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def img(n): return bpy.data.images.load(os.path.join(TEXW, n + ".png"))
IMG_F, IMG_P, IMG_W = img("foliage"), img("painting"), img("white")

def material(name, image, alpha=None, ext='EXTEND'):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); emit = nt.nodes.new("ShaderNodeEmission")
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image; tex.extension = ext
    att = nt.nodes.new("ShaderNodeVertexColor"); att.layer_name = "Col"
    mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1.0
    nt.links.new(att.outputs["Color"], mul.inputs[6]); nt.links.new(tex.outputs["Color"], mul.inputs[7]); nt.links.new(mul.outputs[2], emit.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath"); t1 = nt.nodes.new("ShaderNodeBsdfTransparent"); unlit = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], unlit.inputs[0]); nt.links.new(t1.outputs[0], unlit.inputs[1]); nt.links.new(emit.outputs[0], unlit.inputs[2])
    if alpha == 'MASK':
        mix = nt.nodes.new("ShaderNodeMixShader"); t2 = nt.nodes.new("ShaderNodeBsdfTransparent")
        thr = nt.nodes.new("ShaderNodeMath"); thr.operation = 'GREATER_THAN'; thr.inputs[1].default_value = 0.5
        nt.links.new(tex.outputs["Alpha"], thr.inputs[0]); nt.links.new(thr.outputs[0], mix.inputs[0]); m.surface_render_method = 'DITHERED'
        nt.links.new(t2.outputs[0], mix.inputs[1]); nt.links.new(unlit.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs["Surface"])
    else:
        nt.links.new(unlit.outputs[0], out.inputs["Surface"])
    return m
M_LEAF = material("m_foliage", IMG_F, 'MASK')       # leaf-shells: the canvas cut along its own leaf edges
M_PAINT = material("m_painted", IMG_P)              # the real paint, projected onto bodies
M_FLAT = material("m_plain", IMG_W)
M_LINE = material("m_tree_line", img("treeline"), 'MASK')                 # plain colour: inferred parts, petals, sky

def new_obj(name, me=None, parent=None, loc=None, sound=None):
    o = bpy.data.objects.new(name, me); coll.objects.link(o)
    if parent is not None: o.parent = parent
    if loc is not None: o.location = loc
    if sound: o["sound"] = ART + "." + sound
    if me is None: o.empty_display_size = 0.2
    return o
def raw_mesh(name, V, F, UV, COL, mats, mat_index=None):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V, float).tolist(), [], [list(map(int, f)) for f in F])
    ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set("color", np.asarray(COL, np.float32).ravel())
    uvl = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", li)
    uvl.data.foreach_set("uv", np.asarray(UV, np.float32)[li].ravel())
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]): me.materials.append(m)
    if mat_index is not None: me.polygons.foreach_set("material_index", np.asarray(mat_index, np.int32))
    me.update(); return me
def add_key(o, name, delta):
    if o.data.shape_keys is None: o.shape_key_add(name="Basis")
    kb = o.shape_key_add(name=name); kb.slider_min, kb.slider_max = -2, 2
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co)
    kb.data.foreach_set("co", (co.reshape(-1, 3) + delta).astype(np.float32).ravel()); kb.value = 0.0
    return kb
def norm(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

root = new_obj("the_dream")
L_FRONT = new_obj("layer_0_front", parent=root); L_FIG = new_obj("layer_1_figures", parent=root)
L_JUNGLE = new_obj("layer_2_jungle", parent=root); L_SKY = new_obj("layer_3_sky", parent=root)

# ================================================================== rounded forms
class Body:
    """Collects rounded forms. Faces that look towards the painting's viewpoint wear the projected paint;
    all others are plain, in the given colour."""
    def __init__(self): self.V = []; self.F = []; self.UV = []; self.C = []; self.MI = []
    def add(self, P, quads, plain_col, painted=True):
        P = np.asarray(P, float); cen = P.mean(axis=0)
        for q in quads:
            pts = P[q]; n = np.cross(pts[1] - pts[0], pts[2] - pts[0])
            c = pts.mean(axis=0)
            if n @ (c - cen) < 0: pts = pts[::-1]; n = -n
            n = n / (np.linalg.norm(n) + 1e-9)
            facing = float(n @ norm(EYE - c))
            i = len(self.V); self.V.extend(pts.tolist()); self.F.append(list(range(i, i + len(pts))))
            nu_, nv_ = project(pts); self.UV.extend(np.stack([nu_, 1 - nv_], 1).tolist())
            if painted and facing > 0.10:
                self.C.extend([[1, 1, 1, 1]] * len(pts)); self.MI.append(0)
            else:
                k = 0.78 + 0.22 * max(0.0, float(n @ norm(np.array([0.3, -0.5, 0.8]))))       # a little form, Rousseau-flat
                self.C.extend([[*srgb_lin(np.asarray(plain_col) * k), 1.0]] * len(pts)); self.MI.append(1)
    def limb(self, p0, p1, r0, r1, col, painted=True, seg=16, rings=11):
        """A rounded limb from p0 to p1 (metres), radius r0 -> r1."""
        p0, p1 = np.asarray(p0, float), np.asarray(p1, float); ax = p1 - p0; L = np.linalg.norm(ax)
        if L < 1e-6: ax = np.array([0, 0, 1.0]); L = 0.0
        a = ax / max(L, 1e-9) if L else ax
        side = norm(np.cross(a, norm(EYE - p0))); 
        if np.linalg.norm(side) < 0.1: side = norm(np.cross(a, [1.0, 0, 0]))
        fwd = np.cross(side, a)
        P = []; rows = []
        ts = np.linspace(-1, 1, rings)
        for t in ts:
            # ends are rounded caps, the middle a tapering tube
            s = (t + 1) / 2; rr = r0 + (r1 - r0) * s
            cap = math.sqrt(max(0.0, 1 - (abs(t) * 1.0) ** 6)) if abs(t) > 0.72 else 1.0
            cap = math.sqrt(max(0.0, 1 - ((abs(t) - 0.72) / 0.28) ** 2)) if abs(t) > 0.72 else 1.0
            along = -r0 + s * (L + r0 + r1)
            c = p0 + a * along
            rows.append(len(P))
            for k in range(seg):
                th = 2 * math.pi * k / seg
                P.append(c + (side * math.cos(th) + fwd * math.sin(th)) * rr * max(cap, 0.06))
        quads = [[rows[j] + k, rows[j] + (k + 1) % seg, rows[j + 1] + (k + 1) % seg, rows[j + 1] + k] for j in range(rings - 1) for k in range(seg)]
        self.add(P, quads, col, painted)
    def ball(self, c, r, col, painted=True): self.limb(c, c, r, r, col, painted)
    def mesh(self, name, origin):
        org = np.asarray(origin, float)
        return raw_mesh(name, np.asarray(self.V) - org, self.F, self.UV, self.C, [M_PAINT, M_FLAT], self.MI)

chars = {}
for nm, c in CHAR.items():
    D = c["depth"]; tone = paint_at(*c["tone"], 0.012)
    anchor = at(cu(c["anchor"][0]), cv(c["anchor"][1]), D)
    B = Body()
    for f in c["painted"]:
        if f[0] == "ball":
            (u, v), r, off = f[1], f[2], f[3]
            B.ball(at(cu(u), cv(v), D + off), metres(r, D + off), tone)
        else:
            (ua, va), (ub, vb), r0, r1, off = f[1], f[2], f[3], f[4], f[5]
            B.limb(at(cu(ua), cv(va), D + off), at(cu(ub), cv(vb), D + off), metres(r0, D + off), metres(r1, D + off), tone)
    for f in c.get("inferred", []):
        B.limb(anchor + np.array(f[1]), anchor + np.array(f[2]), f[3], f[4], tone * 0.85, painted=False)      # in the shade of the leaves
    rig_cap = new_obj("rig_capture_" + nm, parent=L_FIG, loc=tuple(anchor))
    rig_react = new_obj("rig_react_" + nm, parent=rig_cap)
    name = ("hs_" + nm) if c["sound"] else nm
    chars[nm] = (c["sound"], rig_cap, rig_react, new_obj(name, B.mesh(name, anchor), rig_react, sound=c["sound"]))

# ================================================================== lotus flowers, petal by petal
lotus = []
def lotus_flower(suf, u, v, rad):
    D = 4.6 + 9.5 * (1 - cv(v)) ** 1.35 - 0.6
    c = at(cu(u), cv(v), D); R = metres(rad, D) * 0.95
    x0, y0, k = int(cu(u) * HW), int(cv(v) * HH), int(rad * W0 * 0.8)
    px = hi[max(0, y0 - k):y0 + k, max(0, x0 - k):x0 + k].reshape(-1, 3); pl = px @ np.array([0.3, 0.59, 0.11])
    bright = px[pl > np.quantile(pl, 0.55)]
    sat = bright.max(axis=1) - bright.min(axis=1)
    petal = bright[sat >= np.quantile(sat, 0.5)].mean(axis=0)                                  # the coloured petals, not their white edges
    m_ = petal.mean(); petal = np.clip(m_ + (petal - m_) * 1.35, 0, 1)
    deep = np.clip(petal * 0.62, 0, 1)
    tilt = norm(np.array([0.0, -0.45, 1.0]))                         # the cup opens up and a little towards you
    e1 = norm(np.cross(tilt, [1.0, 0, 0.01])); e2 = np.cross(tilt, e1)
    V, F, C = [], [], []
    for ring, (n, open_, ln, wd) in enumerate(((10, 1.10, 1.0, 0.36), (8, 0.62, 0.92, 0.32), (5, 0.22, 0.78, 0.26))):
        for p in range(n):
            th = 2 * math.pi * (p + 0.5 * ring) / n
            radial = e1 * math.cos(th) + e2 * math.sin(th); tang = np.cross(tilt, radial)
            i0 = len(V); NT = 6
            for t in np.linspace(0, 1, NT):
                ang = open_ * (0.35 + 0.65 * t) - 0.35 * t * t        # opens outward, then the tip curls up
                pos = c + (radial * math.sin(ang) + tilt * math.cos(ang)) * (R * ln * t) + radial * R * 0.06
                w = R * wd * math.sin(math.pi * min(1.0, t * 0.93 + 0.07)) ** 0.75 * (1 - 0.35 * t)
                cup = radial * (-0.25 * w)                            # the petal is cupped, not flat
                for sgn in (-1, 0, 1):
                    V.append(pos + tang * w * sgn + (cup if sgn else 0)); 
                    col = deep * (1 - t) + petal * t * (1.0 if sgn == 0 else 1.12)             # deeper at the heart, paler at the edges, as painted
                    C.append([*srgb_lin(np.clip(col * (0.92 + 0.10 * ring), 0, 1)), 1.0])
            for t in range(NT - 1):
                for s_ in range(2):
                    a = i0 + t * 3 + s_; F.append([a, a + 1, a + 4, a + 3])
    heart = paint_at(u, v + rad * 0.25, 0.004)
    Bc = Body(); Bc.ball(c + tilt * R * 0.10, R * 0.16, np.clip(heart * 1.1, 0, 1), painted=False)
    # stem down to the ground, with a gentle bend
    stem_col = paint_at(u, min(0.97, v + rad * 2.2), 0.004) * 0.9
    foot = np.array([c[0] + rng.uniform(-0.25, 0.25), c[1] + 0.25, 0.0]); mid = (c + foot) / 2 + np.array([rng.uniform(-0.2, 0.2), 0.12, 0])
    Bc.limb(c - tilt * R * 0.05, mid, R * 0.045, R * 0.05, stem_col, painted=False, seg=6, rings=5)
    Bc.limb(mid, foot, R * 0.05, R * 0.055, stem_col, painted=False, seg=6, rings=5)
    nV = len(V); V = np.concatenate([np.asarray(V), np.asarray(Bc.V)]); F = F + [[i + nV for i in f] for f in Bc.F]
    C = np.concatenate([np.asarray(C), np.asarray(Bc.C)])
    r_idle = new_obj("rig_idle_lotus_" + suf, parent=L_FIG, loc=tuple(foot)); r_react = new_obj("rig_react_lotus_" + suf, parent=r_idle)
    o = new_obj("hs_lotus_" + suf, raw_mesh("hs_lotus_" + suf, V - foot, F, np.zeros((len(V), 2)), C, M_FLAT), r_react, sound="lotus")
    lotus.append((r_idle, r_react, o))
for suf, u, v, rad in LOT: lotus_flower(suf, u, v, rad)

# ================================================================== the jungle: one object per plant
jungle = {}
def el_geo(el):
    """A plant from its cut-out: three arching leaf-shells crossing at its own centre line, rooted to the ground."""
    u0, v0, u1, v1 = el["box"]; D = el["D"]; crown = el["kind"] == "crown"
    uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
    Wm = (u1 - u0) * 2 * TWN * D; Hm = (v1 - v0) * 2 * TH * D
    nu = int(np.clip(round(Wm / 0.45), 3, 9)); nv = int(np.clip(round(Hm / 0.45), 3, 9))
    FU, FV = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); FU = FU.ravel(); FV = FV.ravel()
    bow = 0.20 * min(Wm, 3.0) * (2 * FU - 1) ** 2
    arch = -(0.06 if crown else 0.14) * min(Hm, 3.0) * (1 - FV) ** 2
    P = at(u0 + (u1 - u0) * FU, v0 + (v1 - v0) * FV, D + bow + arch)
    ru0, rv0, ru1, rv1 = el["rect"]
    UV = np.stack([ru0 + (ru1 - ru0) * FU, rv1 - (rv1 - rv0) * FV], 1); T = np.ones(len(P))
    quads = [[j * (nu + 1) + i + 1, j * (nu + 1) + i, (j + 1) * (nu + 1) + i, (j + 1) * (nu + 1) + i + 1] for j in range(nv) for i in range(nu)]
    if not crown:
        last = P[-(nu + 1):].copy(); zb = float(last[:, 2].mean())
        if zb > 0.06:                                              # painted off the ground: carry the plant down into shadow
            frac = min(0.9, zb / max(Hm, 1e-3)); starts = [nv * (nu + 1)]
            for t, tn in ((0.5, 0.70), (1.0, 0.45)):
                row = last.copy(); row[:, 2] = last[:, 2] * (1 - t)
                starts.append(len(P)); P = np.concatenate([P, row]); T = np.concatenate([T, np.full(nu + 1, tn)])
                UV = np.concatenate([UV, np.stack([ru0 + (ru1 - ru0) * FU[-(nu + 1):], np.full(nu + 1, rv1 - (rv1 - rv0) * (1 - t * frac))], 1)])
            for a_, b_ in zip(starts[:-1], starts[1:]):
                quads += [[a_ + i + 1, a_ + i, b_ + i, b_ + i + 1] for i in range(nu)]
    A = at(np.array(uc), np.array(vc), np.array(D)); root = np.array([A[0], A[1], 0.0])
    V, F, U, C = [], [], [], []
    if crown:
        # a crown is a closed lens of leaves: the painted face towards you, a second face bulging away behind it
        back = at(u0 + (u1 - u0) * FU, v0 + (v1 - v0) * FV, D + 0.20 * min(Wm, 3.0) + arch + 0.42 * min(Wm, 3.0) * (1 - (2 * FU - 1) ** 2))
        for Pk, tn in ((P, 1.0), (back, 0.70)):
            o_ = len(V); V.extend((Pk - root).tolist()); U.extend(UV.tolist()); C.extend((T * tn).tolist()); F.extend([[q + o_ for q in qd] for qd in quads])
    else:
        for rot, tn in ((0.0, 1.0), (1.05, 0.72), (-1.05, 0.72)):
            cr, sr = math.cos(rot), math.sin(rot); Q = P - root
            Q = np.stack([Q[:, 0] * cr + Q[:, 1] * sr, -Q[:, 0] * sr + Q[:, 1] * cr, Q[:, 2]], 1)
            o_ = len(V); V.extend(Q.tolist()); U.extend(UV.tolist()); C.extend((T * tn).tolist()); F.extend([[q + o_ for q in qd] for qd in quads])
    V = np.asarray(V); g = dict(V=V, F=F, UV=np.asarray(U), T=np.asarray(C), root=root, Wm=Wm, az=math.atan2(root[0], root[1]))
    if crown:                                                      # for the trees around you: a dome of the same leaves through the middle
        n = 5; fu = np.linspace(0, 1, n); CU, CV_ = np.meshgrid(fu, fu); CU = CU.ravel(); CV_ = CV_.ravel()
        zc = float(V[:, 2].mean()); rr = (2 * CU - 1) ** 2 + (2 * CV_ - 1) ** 2
        cap = np.stack([(CU - 0.5) * Wm, (CV_ - 0.5) * Wm * 0.8 + 0.3 * min(Wm, 3.0), zc + 0.16 * Wm * (1 - rr)], 1)
        o_ = len(V); g["capV"] = cap; g["capUV"] = np.stack([ru0 + (ru1 - ru0) * CU, rv0 + (rv1 - rv0) * CV_], 1)
        g["capF"] = [[jj * n + ii + 1 + o_, jj * n + ii + o_, (jj + 1) * n + ii + o_, (jj + 1) * n + ii + 1 + o_] for jj in range(n - 1) for ii in range(n - 1)]
    return g
def cols(T): return np.c_[np.repeat(srgb_lin(np.asarray(T))[:, None], 3, 1), np.ones(len(T))]
def sway_of(V, Wm):
    z = np.clip(V[:, 2], 0, None); top = max(float(z.max()), 1e-3)
    return np.stack([0.05 * min(Wm, 2.5) * (z / top) ** 1.5, np.zeros(len(V)), np.zeros(len(V))], 1)
TRUNK_COL = np.clip(paint_at(0.2575, 0.20, 0.002) * 0.75, 0, 1); trunks = Body()
def tube(p0, p1, r0, r1, col, seg=7):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    ring = [(math.cos(2 * math.pi * k / seg), math.sin(2 * math.pi * k / seg)) for k in range(seg)]
    P = [p0 + np.array([c * r0, s * r0, 0]) for c, s in ring] + [p1 + np.array([c * r1, s * r1, 0]) for c, s in ring]
    trunks.add(P, [[k, (k + 1) % seg, seg + (k + 1) % seg, seg + k] for k in range(seg)], col, painted=False)
for el in ELS:
    g = el_geo(el); el["geo"] = g
    o = new_obj("hs_leaves_" + el["name"], raw_mesh("leaves_" + el["name"], g["V"], g["F"], g["UV"], cols(g["T"]), M_LEAF),
                L_FRONT if el["D"] < 5.5 else L_JUNGLE, loc=tuple(g["root"]), sound="leaves")
    add_key(o, "sway", sway_of(g["V"], g["Wm"])); jungle[el["name"]] = o
    if el["trunk"]:
        top = at(np.array(cu(el["trunk"][0])), np.array(cv(el["trunk"][1])), np.array(el["D"] + 0.25))
        tube(top, (top[0], top[1], 0.0), 0.06, 0.09, TRUNK_COL)

# all round you: the same plants again, each one whole, standing apart from its neighbours
def in_frame(Q):
    ok = (Q[:, 1] - EYE[1]) > 0.2
    if not ok.any(): return False
    u_, v_ = project(Q[ok]); return bool(((u_ > -0.05) & (u_ < 1.05) & (v_ > -0.05) & (v_ < 1.05)).any())
placed = []; stood = []; around = {"near": [], "far": [], "trees": [], "over": []}
def scatter(grp, pool, n, r0, r1, s0, s1, t0, t1, lift=(0.0, 0.0), gap=0.75, trunk=False):
    done = 0
    for _ in range(n * 30):
        if done >= n: break
        el = pool[int(rng.integers(0, len(pool)))]; g = el["geo"]
        a = rng.uniform(-math.pi, math.pi); r = math.sqrt(rng.uniform(r0 * r0, r1 * r1)); pos = np.array([math.sin(a) * r, math.cos(a) * r, 0.0])
        s = rng.uniform(s0, s1); rad = 0.30 * g["Wm"] * s
        if any(math.hypot(pos[0] - p[0], pos[1] - p[1]) < gap * (rad + pr) for p, pr in (stood if trunk else placed)): continue
        yaw = a - g["az"] + rng.uniform(-0.7, 0.7); c_, s_ = math.cos(yaw), math.sin(yaw)
        mir = -1.0 if rng.integers(0, 2) else 1.0; lf = rng.uniform(*lift)
        Q = g["V"] * np.array([mir, 1, 1]) * s
        Q = np.stack([Q[:, 0] * c_ + Q[:, 1] * s_, -Q[:, 0] * s_ + Q[:, 1] * c_, Q[:, 2] + lf], 1) + pos
        if in_frame(np.concatenate([Q, [pos, pos + np.array([0, 0, 3.0])]]) if trunk else Q): continue
        (stood if trunk else placed).append((pos, rad))
        tn = rng.uniform(t0, t1); Fq, UVq, Tq = g["F"], g["UV"], g["T"] * tn
        if trunk:
            cz = float(Q[:, 2].mean()); foot = pos + np.array([0.0, 0.0, 0.0])
            cap = g["capV"] * np.array([mir, 1, 1]) * s
            cap = np.stack([cap[:, 0] * c_ + cap[:, 1] * s_, -cap[:, 0] * s_ + cap[:, 1] * c_, cap[:, 2] + lf], 1) + pos
            Q = np.concatenate([Q, cap]); Fq = Fq + g["capF"]; UVq = np.concatenate([UVq, g["capUV"]]); Tq = np.concatenate([Tq, np.full(len(cap), tn * 0.8)])
            tube((pos[0], pos[1], cz), foot, 0.07 * s, 0.11 * s, TRUNK_COL * rng.uniform(0.75, 1.0))
        around[grp].append((Q, Fq, UVq, Tq, sway_of(Q, g["Wm"] * s)))
        done += 1
    return done
low = [e for e in ELS if e["kind"] == "ground" and e["D"] < 7]; grd = [e for e in ELS if e["kind"] == "ground"]; crn = [e for e in ELS if e["kind"] == "crown"]
n1 = scatter("near", low, 120, 2.3, 8.0, 0.85, 1.2, 0.85, 1.0)
n2 = scatter("far", grd, 190, 7.0, 20.0, 0.9, 1.4, 0.80, 1.0)
n3 = scatter("trees", crn, 40, 5.0, 14.0, 1.1, 1.6, 0.80, 1.0, lift=(1.0, 3.5), gap=1.1, trunk=True)
n4 = scatter("trees", crn, 60, 14.0, 21.0, 1.6, 2.3, 0.65, 0.90, lift=(0.0, 2.5), gap=0.7, trunk=True)
print("AROUND", n1, n2, n3, n4)
# leaves overhead: crowns laid flat over the clearing, the sky showing through where Rousseau let it through
n5 = 0
for _ in range(400):
    if n5 >= 16: break
    el = crn[int(rng.integers(0, len(crn)))]
    a = rng.uniform(-math.pi, math.pi); rad = rng.uniform(0.0, 12.0); hgt = rng.uniform(7.5, 10.5); sz = rng.uniform(5.0, 9.0)
    n = 6; fu = np.linspace(0, 1, n); FU, FV = np.meshgrid(fu, fu)
    yaw = rng.uniform(0, 6.28); cy, sy = math.cos(yaw), math.sin(yaw)
    X = (FU.ravel() - 0.5) * sz; Y = (FV.ravel() - 0.5) * sz
    Z = hgt - 0.22 * sz * ((2 * FU.ravel() - 1) ** 2 + (2 * FV.ravel() - 1) ** 2)             # a shallow dome of leaves
    Q = np.stack([math.sin(a) * rad + X * cy - Y * sy, math.cos(a) * rad + X * sy + Y * cy, Z], 1)
    if in_frame(Q): continue
    ru0, rv0, ru1, rv1 = el["rect"]
    UV = np.stack([ru0 + (ru1 - ru0) * FU.ravel(), rv1 - (rv1 - rv0) * FV.ravel()], 1)
    quads = [[jj * n + ii + 1, jj * n + ii, (jj + 1) * n + ii, (jj + 1) * n + ii + 1] for jj in range(n - 1) for ii in range(n - 1)]
    around["over"].append((Q, quads, UV, np.full(len(Q), rng.uniform(0.6, 0.85)), np.zeros_like(Q))); n5 += 1
for grp, items in around.items():
    V, F, UV, C, S = [], [], [], [], []
    for (Q, quads, uv, tint, sway) in items:
        o_ = len(V); V.extend(Q.tolist()); UV.extend(np.asarray(uv).tolist()); S.extend(sway.tolist()); C.extend(np.asarray(tint).tolist())
        F.extend([[q + o_ for q in qd] for qd in quads])
    o = new_obj("hs_leaves_around_" + grp, raw_mesh("leaves_around_" + grp, V, F, UV, cols(C), M_LEAF), L_JUNGLE, sound="leaves")
    add_key(o, "sway", np.asarray(S)); jungle["around_" + grp] = o
new_obj("trunks", trunks.mesh("trunks", (0, 0, 0)), L_JUNGLE)

# ================================================================== sky, moon, far wall, ground
N_A, N_E = 48, 12
az_ = np.linspace(-math.pi, math.pi, N_A + 1); el_ = np.radians(np.linspace(-4, 90, N_E + 1)); A_, E_ = np.meshgrid(az_, el_)
Dm = np.stack([np.sin(A_) * np.cos(E_), np.cos(A_) * np.cos(E_), np.sin(E_)], -1).reshape(-1, 3) * 170.0 + EYE
Fm = [[j * (N_A + 1) + i, j * (N_A + 1) + i + 1, (j + 1) * (N_A + 1) + i + 1, (j + 1) * (N_A + 1) + i] for j in range(N_E) for i in range(N_A)]
new_obj("sky_dome", raw_mesh("sky_dome", Dm, Fm, np.zeros((len(Dm), 2)), np.tile([*srgb_lin(SKY_COL), 1.0], (len(Dm), 1)), M_FLAT), L_SKY)
moon_c = at(cu(mu), cv(mv), 140.0); MB = Body()
MB.ball(moon_c, metres(mr, 140.0) * 0.98, np.clip(paint_at(mu, mv, 0.01) * 0.9, 0, 1))
rig_idle_moon = new_obj("rig_idle_moon", parent=L_SKY, loc=tuple(moon_c)); rig_react_moon = new_obj("rig_react_moon", parent=rig_idle_moon)
hs_moon = new_obj("hs_moon", MB.mesh("hs_moon", moon_c), rig_react_moon, sound="moon")
def smooth(x): x = min(1.0, max(0.0, x)); return x * x * (3 - 2 * x)
# far darkness behind the trees (low where the painting shows sky), and the forest floor
nb = 30; fu = np.linspace(0, 1, nb + 1); BU, BV = np.meshgrid(fu, fu); BU = BU.ravel(); BV = BV.ravel()
Vb = at(BU, 1.25 * BV, np.full(len(BU), 17.0)); Vb[:, 2] = np.maximum(Vb[:, 2], -0.1)
soft = blur(np.where(sky[::8, ::8, None], DARK_COL, hi[::8, ::8]), 14)                       # no picture in it, only the painting's dark tones
bc = soft[np.clip((1.25 * BV * soft.shape[0]).astype(int), 0, soft.shape[0] - 1), np.clip((BU * soft.shape[1]).astype(int), 0, soft.shape[1] - 1)] * 0.8
Fb = [[j * (nb + 1) + i + 1, j * (nb + 1) + i, (j + 1) * (nb + 1) + i, (j + 1) * (nb + 1) + i + 1] for j in range(nb) for i in range(nb)]
new_obj("tree_line", raw_mesh("tree_line", Vb, Fb, np.stack([BU, 1 - 1.25 * BV], 1), np.c_[srgb_lin(bc), np.ones(len(Vb))], M_LINE), L_JUNGLE)
N_W = 96; aw = np.linspace(-math.pi, math.pi, N_W + 1); RW = 23.0
A0, A1 = math.atan((2 * 0.24 - 1) * TWN), math.atan((2 * 0.86 - 1) * TWN)             # the window of sky in the painting
topz = np.array([4.6 + 7.4 * smooth(max(A0 - a_, a_ - A1) / 0.10) for a_ in aw])
Vw = np.concatenate([np.stack([np.sin(aw) * RW, np.cos(aw) * RW, z_], 1) for z_ in (np.full(N_W + 1, -0.3), topz * 0.5, topz)])
Fw = [[k * (N_W + 1) + i + 1, k * (N_W + 1) + i, (k + 1) * (N_W + 1) + i, (k + 1) * (N_W + 1) + i + 1] for k in range(2) for i in range(N_W)]
wc = np.concatenate([np.tile([*srgb_lin(DARK_COL * f_), 1.0], (N_W + 1, 1)) for f_ in (0.7, 0.9, 0.8)])
new_obj("jungle_wall", raw_mesh("jungle_wall", Vw, Fw, np.zeros((len(Vw), 2)), wc, M_FLAT), L_JUNGLE)
gx_ = np.linspace(-25, 25, 36); GX_, GY_ = np.meshgrid(gx_, gx_)
Vg = np.stack([GX_.ravel(), GY_.ravel(), np.full(GX_.size, -0.02)], 1)
Fg = [[j * 36 + i, j * 36 + i + 1, (j + 1) * 36 + i + 1, (j + 1) * 36 + i] for j in range(35) for i in range(35)]
GROUND_COL = np.clip(paint_at(0.50, 0.725, 0.01) * 0.55, 0, 1)
gk = (np.clip(1.1 - np.hypot(Vg[:, 0], Vg[:, 1]) / 30, 0.4, 1.0) * rng.uniform(0.85, 1.0, len(Vg)))[:, None] * GROUND_COL
new_obj("ground", raw_mesh("ground", Vg, Fg, np.zeros((len(Vg), 2)), np.c_[srgb_lin(gk), np.ones(len(Vg))], M_FLAT), L_JUNGLE)

# ================================================================== camera and previews
cam_data = bpy.data.cameras.new("cam_main"); cam_data.sensor_fit = 'VERTICAL'; cam_data.sensor_height = 24.0
cam_data.lens = 12.0 / TH; cam_data.clip_start = 0.1; cam_data.clip_end = 500
cam = new_obj("cam_main", cam_data, root, loc=tuple(EYE)); cam.rotation_euler = (math.radians(90), 0, 0); scene.camera = cam
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: scene.render.engine = eng; break
    except TypeError: pass
scene.view_settings.view_transform = 'Standard'
w_ = bpy.data.worlds.new("w"); scene.world = w_; w_.use_nodes = True
w_.node_tree.nodes["Background"].inputs[0].default_value = (0.004, 0.008, 0.006, 1)
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92
def render(name, width=1600, aspect=ASPECT):
    scene.render.resolution_x = width; scene.render.resolution_y = int(round(width / aspect / 2) * 2); scene.render.resolution_percentage = 100
    scene.render.filepath = os.path.join(PREVIEWS, name); bpy.ops.render.render(write_still=True)
def look(pos, target, lens=None):
    cam.location = pos; cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam_data.lens = lens or 12.0 / TH
if "nopreview" not in ARGS:
    WIDE = 12.0 / math.tan(math.radians(32))
    render("the-dream-world_1_painting-view.jpg")
    look((0, 0, 1.6), (8, 5, 2.2), WIDE); render("the-dream-world_3_looking-right.jpg", aspect=16 / 9)
    look((0, 0, 1.6), (-3, -8, 2.4), WIDE); render("the-dream-world_4_looking-behind.jpg", aspect=16 / 9)
    look((0, 0, 1.6), (1, 3, 9), WIDE); render("the-dream-world_6_looking-up.jpg", aspect=16 / 9)
    look((1.6, 2.6, 1.5), (0.3, 6.5, 1.2), WIDE); render("the-dream-world_7_beside-the-lions.jpg", aspect=16 / 9)
    look((-0.3, 3.0, 1.6), (-2.6, 6.2, 1.0), WIDE); render("the-dream-world_8_beside-the-dreamer.jpg", aspect=16 / 9)
    look((0, -10, 16), (0, 5, 1), 18); render("the-dream-world_9_from-above.jpg", aspect=16 / 9)
    cam.location = tuple(EYE); cam.rotation_euler = (math.radians(90), 0, 0); cam_data.lens = 12.0 / TH

# ================================================================== animation
_actions = {}
def bake(clip, target, path, seconds, fn, step=2):
    owner = target.id_data
    if owner.animation_data is None: owner.animation_data_create()
    key = (owner.name, type(owner).__name__, clip)
    if key not in _actions: _actions[key] = (owner, bpy.data.actions.new(f"{clip}.{owner.name}"))
    owner.animation_data.action = _actions[key][1]
    rest = getattr(target, path); rest = rest.copy() if hasattr(rest, "copy") else rest
    last = int(round(seconds * FPS))
    for f in list(range(0, last, step)) + [last]:
        setattr(target, path, fn(f / FPS)); target.keyframe_insert(path, frame=1 + f)
    setattr(target, path, rest); owner.animation_data.action = None
def push_all():
    for (oname, tname, clip), (owner, act) in _actions.items():
        tr = owner.animation_data.nla_tracks.new(); tr.name = clip
        st = tr.strips.new(clip, 1, act); st.name = clip; tr.mute = True
        owner.animation_data.action = None
    _actions.clear()
uni = lambda s: (s, s, s); TAU = 2 * math.pi
def pulse(t, peak):
    if t <= 0: return 0.0
    x = t / peak; return x * math.exp(1 - x)
def ended(fn, seconds, rest): return lambda t: rest if t >= seconds - 1e-6 else fn(t)
def smooth(x): x = min(1.0, max(0.0, x)); return x * x * (3 - 2 * x)

T = 8.0
for i, o in enumerate(jungle.values()):
    bake("idle", o.data.shape_keys.key_blocks["sway"], "value", T, lambda t, p=i * 1.4: 0.6 * math.sin(TAU * t / T + p), step=4)
for i, (r_idle, r_react, o) in enumerate(lotus):
    bake("idle", r_idle, "rotation_euler", T, lambda t, p=i * 1.7: (0, math.radians(1.6) * math.sin(TAU * t / T + p), 0), step=4)
bake("idle", rig_idle_moon, "scale", T, lambda t: uni(1 + 0.015 * math.sin(TAU * t / T)), step=6)
for i, o in enumerate(jungle.values()):
    bake("react_leaves", o.data.shape_keys.key_blocks["sway"], "value", 3.0, lambda t, p=i * 1.1: 1.6 * math.sin(TAU * t / 3.0 + p), step=3)
    bake("tap_leaves", o.data.shape_keys.key_blocks["sway"], "value", 1.25, ended(lambda t: 2.4 * math.exp(-3.2 * t) * math.sin(TAU * 2.2 * t), 1.25, 0.0), step=1)
for i, (r_idle, r_react, o) in enumerate(lotus):
    bake("react_lotus", r_react, "rotation_euler", 2.5, lambda t, p=i * 1.1: (0, math.radians(4.5) * math.sin(TAU * t / 2.5 + p), 0), step=3)
    bake("tap_lotus", o, "scale", 1.25, ended(lambda t, d=0.04 * i: uni(1 + 0.22 * pulse(t - d, 0.14)), 1.25, uni(1)), step=1)
bake("react_moon", rig_react_moon, "scale", 4.0, lambda t: uni(1 + 0.08 * (0.5 - 0.5 * math.cos(TAU * t / 4.0))), step=4)
bake("tap_moon", hs_moon, "scale", 1.25, ended(lambda t: uni(1 + 0.2 * pulse(t, 0.18)), 1.25, uni(1)), step=1)
CAP = 2.5
for nm, (snd, r_cap, r_react, o) in chars.items():
    if not snd: continue
    base = r_cap.location.copy(); toward = (Vector(EYE) - base); toward.z = 0; toward.normalize()
    if snd == "flute":
        bake("react_flute", r_react, "rotation_euler", 2.0, lambda t: (0, math.radians(2.2) * math.sin(TAU * t / 2.0), 0), step=3)
        bake("tap_flute", o, "scale", 1.25, ended(lambda t: uni(1 + 0.08 * pulse(t, 0.15)), 1.25, uni(1)), step=1)
        continue
    # capture: the animal steps out of the leaves towards you, shakes itself, and stays out
    bake("capture_" + snd, r_cap, "location", CAP, lambda t, b=base, d=toward: tuple(b + d * (0.9 * smooth((t - 0.2) / 1.0)) + Vector((0, 0, 0.10 * pulse(t - 0.5, 0.2)))), step=1)
    bake("capture_" + snd, r_cap, "rotation_euler", CAP, ended(lambda t: (0, 0, math.radians(7) * math.exp(-3.0 * max(t - 0.9, 0)) * math.sin(TAU * 3 * max(t - 0.9, 0))), CAP, (0, 0, 0)), step=1)
    bake("react_" + snd, r_react, "scale", 1.0, lambda t: uni(1 + 0.04 * (0.5 - 0.5 * math.cos(TAU * t))), step=2)
    bake("play_" + snd, o, "scale", 0.5, ended(lambda t: uni(1 + 0.14 * pulse(t, 0.08)), 0.5, uni(1)), step=1)
push_all()
scene.frame_start, scene.frame_end = 1, int(8 * FPS); scene.frame_set(1)
scene.render.resolution_x = 1600; scene.render.resolution_y = int(round(1600 / ASPECT))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "the-dream.blend"))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, "the-dream.glb"), export_format='GLB', export_yup=True, export_extras=True, export_cameras=True,
    export_image_format='WEBP', export_image_quality=90, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
    export_morph=True, export_morph_normal=False, export_normals=False, export_animations=True, export_animation_mode='NLA_TRACKS',
    export_force_sampling=False, export_anim_slide_to_zero=True, export_frame_range=False, export_optimize_animation_size=False)
print("SCENE_OK")
