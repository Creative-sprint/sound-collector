"""The Dream (Rousseau, 1910) as a jungle you stand inside. No flat canvas anywhere.

Run:  Blender -b --factory-startup --python visuals/scripts/td_jungle.py [-- nopreview]
Outputs in visuals/build/the-dream-world/: the-dream.blend, the-dream.glb, textures/; stills in visuals/previews/.

How it is made
- The canvas is cut into ~30 pieces of foliage along the real leaf edges, with the characters cut out.
  Each piece becomes a plant of three crossing, arching leaf-shells standing at its own depth; straight
  ahead they stand where the painting has them, and reshuffled copies fill every other direction.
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
        inferred=[("limb", (-0.50, 0.55, -0.32), (-0.35, 1.9, -0.30), 0.27, 0.25), ("limb", (0.55, 1.2, -0.42), (1.45, 2.0, -0.40), 0.30, 0.27),
                  ("limb", (-0.55, 0.6, -0.45), (-0.55, 0.6, -0.95), 0.08, 0.07), ("limb", (0.45, 1.2, -0.5), (0.45, 1.2, -0.95), 0.09, 0.08),
                  ("limb", (-0.30, 1.9, -0.45), (-0.30, 1.9, -0.95), 0.08, 0.07), ("limb", (1.4, 2.0, -0.5), (1.4, 2.0, -0.95), 0.09, 0.08)]),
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

# ================================================================== foliage cut from the canvas
COLS, ROWS = 6, 5
CW_, CH_ = 0.262, 0.305                                   # cell size as a fraction of the canvas (cells overlap)
cells = []
for j in range(ROWS):
    for i in range(COLS):
        uc = (i + 0.5) / COLS + rng.uniform(-0.012, 0.012); vc = (j + 0.5) / ROWS + rng.uniform(-0.012, 0.012)
        cells.append((max(0, uc - CW_ / 2), max(0, vc - CH_ / 2), min(1, uc + CW_ / 2), min(1, vc + CH_ / 2), j, i))
leaf = (scan_lum > 0.165) & ~sky & ~fig_full
APX_W, APX_H = 640, 512
atlas = np.zeros((ROWS * APX_H, COLS * APX_W, 4), np.float32)
RECT, COVER = [], []
for k, (u0, v0, u1, v1, j, i) in enumerate(cells):
    y0, y1, x0, x1 = int(v0 * HH), int(v1 * HH), int(u0 * HW), int(u1 * HW)
    m = leaf[y0:y1, x0:x1]; hh_, ww_ = m.shape
    yy_, xx_ = np.mgrid[0:hh_, 0:ww_]
    wy = yy_ / (0.12 * hh_) if j > 0 else np.full((hh_, ww_), 9.0)                             # no taper at the top of the canvas
    wyb = (hh_ - 1 - yy_) / (0.12 * hh_) if j < ROWS - 1 else np.full((hh_, ww_), 9.0)        # ... nor at the roots
    wnd = np.clip(np.minimum(np.minimum(np.minimum(xx_, ww_ - 1 - xx_) / (0.12 * ww_), wy), wyb), 0, 1)
    m = m & (scan_lum[y0:y1, x0:x1] > 0.165 + 0.30 * (1 - wnd) ** 1.5)                         # ragged, leafy edges
    a = (blur(blur(m.astype(np.float32), 2), 2) > 0.5).astype(np.float32)
    im = resize(np.dstack([hi[y0:y1, x0:x1], a]), APX_W - 8, APX_H - 8); im[..., 3] = im[..., 3] > 0.5
    bl = blur(im[..., :3] * im[..., 3:4], 6) / np.maximum(blur(im[..., 3], 6), 1e-3)[..., None]
    im[..., :3] = np.where(im[..., 3:4] > 0, im[..., :3], bl)
    ay, ax = j * APX_H + 4, i * APX_W + 4
    atlas[ay:ay + APX_H - 8, ax:ax + APX_W - 8] = im
    AW, AH = COLS * APX_W, ROWS * APX_H
    RECT.append((ax / AW, 1 - (ay + APX_H - 8) / AH, (ax + APX_W - 8) / AW, 1 - ay / AH))
    COVER.append(1.0 - float(fig_full[y0:y1, x0:x1].mean()))
save(atlas, os.path.join(TEXW, "foliage.png"))
PW_ = 4096; PH_ = int(round(PW_ / ASPECT))
save(resize(np.dstack([hi, np.ones((HH, HW), np.float32)]), PW_, PH_), os.path.join(TEXW, "painting.png"))
gt = hi[int(0.70 * HH):int(0.79 * HH), int(0.44 * HW):int(0.56 * HW)]
save(resize(np.dstack([gt, np.ones(gt.shape[:2], np.float32)]), 512, 256), os.path.join(TEXW, "ground.png"))
save(np.ones((4, 4, 4), np.float32), os.path.join(TEXW, "white.png"))
SKY_COL = hi[sky & ~moon].mean(axis=0); DARK_COL = np.quantile(hi.reshape(-1, 3)[::97], 0.12, axis=0)

# ================================================================== scene, materials, mesh helpers
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = FPS; coll = scene.collection
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
def img(n): return bpy.data.images.load(os.path.join(TEXW, n + ".png"))
IMG_F, IMG_P, IMG_G, IMG_W = img("foliage"), img("painting"), img("ground"), img("white")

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
M_FLAT = material("m_plain", IMG_W)                 # plain colour: inferred parts, petals, sky
M_GROUND = material("m_ground", IMG_G, ext='MIRROR')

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
        B.limb(anchor + np.array(f[1]), anchor + np.array(f[2]), f[3], f[4], tone * 0.55, painted=False)      # in the shade of the leaves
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

# ================================================================== the jungle: leaf-shells in every direction
shell_data = {"front": [], "mid": [], "back": [], "over": []}
def depth_of(v):                       # low on the canvas = near you; high = deep in the trees
    return 4.4 + 10.5 * (1 - v) ** 1.35
def add_plant(k, az0, mirror, depth_jit, tint, group=None, rooted=False):
    """Cell k of the canvas as a plant: three arching leaf-shells crossing at its centre line.
    az0 turns the whole thing round the viewer (0 = where the painting has it)."""
    u0, v0, u1, v1, j, i = cells[k]; uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
    D = depth_of(vc) + depth_jit
    ca, sa = math.cos(az0), math.sin(az0)
    turn = lambda P: np.stack([P[..., 0] * ca + P[..., 1] * sa, -P[..., 0] * sa + P[..., 1] * ca, P[..., 2]], -1)
    n = 7; fu = np.linspace(0, 1, n); FU, FV = np.meshgrid(fu, fu)
    NU = u0 + (u1 - u0) * FU.ravel(); NV = v0 + (v1 - v0) * FV.ravel()
    Wm = (u1 - u0) * 2 * TWN * D
    bow = 0.22 * Wm * (2 * FU.ravel() - 1) ** 2                      # each shell bows away at its sides
    arch = -0.16 * Wm * (1 - FV.ravel()) ** 2                         # ... and arches towards you at the top
    P0 = at(NU, NV, D + bow + arch) - EYE
    ru0, rv0, ru1, rv1 = RECT[k]
    fuu = (1 - FU.ravel()) if mirror else FU.ravel()
    UV = np.stack([ru0 + (ru1 - ru0) * fuu, rv1 - (rv1 - rv0) * FV.ravel()], 1)
    axis = at(np.array([uc]), np.array([vc]), np.array([D]))[0] - EYE
    grp = group or ("front" if vc > 0.68 else ("mid" if vc > 0.36 else "back"))
    quads = [[jj * n + ii + 1, jj * n + ii, (jj + 1) * n + ii, (jj + 1) * n + ii + 1] for jj in range(n - 1) for ii in range(n - 1)]
    drop = 0.0
    if rooted:
        zmin = float((turn(P0) + EYE)[:, 2].min()); drop = -0.05 - zmin                       # stand it on the ground wherever it is
    for rot, tn in ((0.0, 1.0), (1.05, 0.72), (-1.05, 0.72)):
        cr, sr = math.cos(rot), math.sin(rot)
        Q = P0 - axis
        Q = np.stack([Q[:, 0] * cr + Q[:, 1] * sr, -Q[:, 0] * sr + Q[:, 1] * cr, Q[:, 2]], 1) + axis
        if mirror: Q = Q * np.array([-1.0, 1, 1]) + np.array([2 * axis[0] * 0, 0, 0])
        Q = turn(Q) + EYE + np.array([0, 0, drop])
        sway = turn(np.tile([0.05 * Wm, 0, 0], (len(Q), 1))) * ((1 - FV.ravel()) ** 1.5)[:, None]
        shell_data[grp].append((Q, quads, UV, tint * tn, sway))

# straight ahead: the painting's own arrangement
for k in range(len(cells)):
    add_plant(k, 0.0, False, rng.uniform(-0.45, 0.45) + (0.5 if (cells[k][5] + cells[k][4]) % 2 else -0.3), 1.0)
# every other direction: the same plants reshuffled, characters left out
SECT = 2 * HALF * 0.97
for s_i in range(1, 7):
    az0 = s_i * SECT if s_i * SECT <= math.pi + 0.3 else s_i * SECT - 2 * math.pi
    if abs(az0) < SECT * 0.9: continue
    perm = rng.permutation(COLS)
    for j in range(ROWS):
        for i in range(COLS):
            src = j * COLS + int(perm[i])
            if COVER[src] < 0.62:                                    # mostly a character's place: use a neighbour of the same height
                cand = [j * COLS + q for q in range(COLS) if COVER[j * COLS + q] > 0.8]
                src = int(rng.choice(cand)) if cand else src
            u0, v0, u1, v1, _, _ = cells[src]; tgt_u = (i + 0.5) / COLS
            shift = (tgt_u - (u0 + u1) / 2) * 2 * HALF               # move it to column i of this sector
            add_plant(src, az0 + shift, bool(rng.integers(0, 2)), rng.uniform(-0.8, 0.8), rng.uniform(0.82, 1.0))
# more undergrowth near you on every side but the painting's, and tree crowns deep in the distance
def outside():
    a = rng.uniform(HALF + 0.22, 2 * math.pi - HALF - 0.22); return a if a < math.pi else a - 2 * math.pi
good = lambda rows_: [k for k in range(len(cells)) if cells[k][4] in rows_ and COVER[k] > 0.85]
for _ in range(90):
    k = int(rng.choice(good((3, 4)))); a = outside()
    add_plant(k, a - (cells[k][0] + cells[k][2] - 1) * HALF, bool(rng.integers(0, 2)), rng.uniform(-1.6, 5.5), rng.uniform(0.8, 1.0), rooted=True)
for _ in range(40):
    k = int(rng.choice(good((0, 1)))); a = outside()
    add_plant(k, a - (cells[k][0] + cells[k][2] - 1) * HALF, bool(rng.integers(0, 2)), rng.uniform(1.0, 5.0), rng.uniform(0.6, 0.8), group="back")
# leaves overhead: crowns from the top of the canvas, laid over the clearing
for k in range(14):
    src = int(rng.integers(0, COLS)); u0, v0, u1, v1, _, _ = cells[src]
    a = rng.uniform(-math.pi, math.pi); rad = rng.uniform(1.0, 7.0); hgt = rng.uniform(6.5, 9.0); sz = rng.uniform(5.0, 8.0)
    n = 6; fu = np.linspace(0, 1, n); FU, FV = np.meshgrid(fu, fu)
    yaw = rng.uniform(0, 6.28); cy, sy = math.cos(yaw), math.sin(yaw)
    X = (FU.ravel() - 0.5) * sz; Y = (FV.ravel() - 0.5) * sz
    Z = hgt - 0.10 * sz * ((2 * FU.ravel() - 1) ** 2 + (2 * FV.ravel() - 1) ** 2)             # a shallow dome of leaves
    Q = np.stack([math.sin(a) * rad + X * cy - Y * sy, math.cos(a) * rad + X * sy + Y * cy, Z], 1)
    ru0, rv0, ru1, rv1 = RECT[src]
    UV = np.stack([ru0 + (ru1 - ru0) * FU.ravel(), rv1 - (rv1 - rv0) * FV.ravel()], 1)
    quads = [[jj * n + ii + 1, jj * n + ii, (jj + 1) * n + ii, (jj + 1) * n + ii + 1] for jj in range(n - 1) for ii in range(n - 1)]
    shell_data["over"].append((Q, quads, UV, 0.7, np.zeros_like(Q)))
jungle = {}
for grp, items in shell_data.items():
    V, F, UV, C, S = [], [], [], [], []
    for (Q, quads, uv, tint, sway) in items:
        o_ = len(V); V.extend(Q.tolist()); UV.extend(uv.tolist()); S.extend(sway.tolist())
        C.extend([[*srgb_lin(np.ones(3) * tint), 1.0]] * len(Q)); F.extend([[q + o_ for q in qd] for qd in quads])
    o = new_obj("hs_leaves_" + grp, raw_mesh("leaves_" + grp, V, F, UV, C, M_LEAF), L_FRONT if grp == "front" else L_JUNGLE, sound="leaves")
    add_key(o, "sway", np.asarray(S)); jungle[grp] = o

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
N_W = 72; aw = np.linspace(-math.pi, math.pi, N_W + 1); RW = 22.0
Vw = np.concatenate([np.stack([np.sin(aw) * RW, np.cos(aw) * RW, np.full(N_W + 1, z_)], 1) for z_ in (-0.3, 4.0, 7.5)])
Fw = [[k * (N_W + 1) + i + 1, k * (N_W + 1) + i, (k + 1) * (N_W + 1) + i, (k + 1) * (N_W + 1) + i + 1] for k in range(2) for i in range(N_W)]
wc = np.concatenate([np.tile([*srgb_lin(DARK_COL * 0.7), 1.0], (N_W + 1, 1)), np.tile([*srgb_lin(DARK_COL * 0.95), 1.0], (N_W + 1, 1)), np.tile([*srgb_lin(DARK_COL * 0.85), 1.0], (N_W + 1, 1))])
new_obj("jungle_wall", raw_mesh("jungle_wall", Vw, Fw, np.zeros((len(Vw), 2)), wc, M_FLAT), L_JUNGLE)
gx_ = np.linspace(-24, 24, 36); GX_, GY_ = np.meshgrid(gx_, gx_)
Vg = np.stack([GX_.ravel(), GY_.ravel(), np.full(GX_.size, -0.02)], 1)
Fg = [[j * 36 + i, j * 36 + i + 1, (j + 1) * 36 + i + 1, (j + 1) * 36 + i] for j in range(35) for i in range(35)]
gk = np.clip(1.1 - np.hypot(Vg[:, 0], Vg[:, 1]) / 30, 0.4, 1.0) * 0.62
new_obj("ground", raw_mesh("ground", Vg, Fg, Vg[:, :2] / np.array([2.6, 1.3]), np.c_[np.repeat(gk[:, None], 3, 1), np.ones(len(Vg))], M_GROUND), L_JUNGLE)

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
