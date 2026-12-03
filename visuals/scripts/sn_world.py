"""The Starry Night as a 3D world (reference: Nicole's screen recording).

Run:  Blender -b --factory-startup --python visuals/scripts/sn_world.py [-- nopreview]
Needs sn_textures.py to have run (uses its clean plate).
Outputs in visuals/build/starry-night-world/: starry-night.blend, starry-night.glb, textures/,
and stills + a motion video in visuals/previews/.

World: metres, Z up. The viewer stands on a knoll at the origin (eye 14 m above the valley
floor) looking along +Y. From cam_main the scene lines up with the painting's composition.
"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sn_common as sc
from sn_common import load, save, blur, resize, ROOT, STARS, MOON, HORIZON, VILLAGE_TOP, CROP, PAD

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.join(ROOT, "build", "starry-night-world")
TEXW = os.path.join(OUT, "textures")
PREVIEWS = os.path.join(ROOT, "previews")
os.makedirs(TEXW, exist_ok=True); os.makedirs(PREVIEWS, exist_ok=True)
ART = "starry-night"
FPS = 24
rng = np.random.default_rng(11)

# ------------------------------------------------------------------ painting data
cu0, cv0, cu1, cv1 = CROP
cu = lambda u: (u - cu0) / (cu1 - cu0)
cv = lambda v: (v - cv0) / (cv1 - cv0)
full = load(sc.SRC)
H0, W0 = full.shape[:2]
img = full[int(cv0 * H0):int(cv1 * H0), int(cu0 * W0):int(cu1 * W0), :3]
img = resize(np.dstack([img, np.ones(img.shape[:2], np.float32)]), 1600, int(1600 * img.shape[0] / img.shape[1]))[..., :3]
ASPECT = img.shape[1] / img.shape[0]
pl = load(os.path.join(sc.TEX, "sky.png"))[..., :3]           # clean plate, with mirrored padding
ph, pw = pl.shape[:2]
py_, px_ = int(round(ph * PAD / (1 + 2 * PAD))), int(round(pw * PAD / (1 + 2 * PAD)))
plate = pl[py_:ph - py_, px_:pw - px_]
plate = resize(np.dstack([plate, np.ones(plate.shape[:2], np.float32)]), img.shape[1], img.shape[0])[..., :3]
# Colours come from MoMA's own photograph (Nicole's screenshot of the collection page); the
# higher-resolution scan only supplies the brushwork detail.
MOMA = os.path.join(os.path.dirname(ROOT), "screen recordings", "starry night.png")
hi = full[int(cv0 * H0):int(cv1 * H0), int(cu0 * W0):int(cu1 * W0), :3].copy()
if os.path.exists(MOMA):
    mo = load(MOMA)[..., :3]
    dark = mo.mean(axis=2) < 0.80
    rows = np.where(dark.mean(axis=1) > 0.5)[0]
    brk = np.where(np.diff(rows) > 1)[0]
    r0, r1 = rows[0], (rows[brk[0]] if len(brk) else rows[-1])
    cols_ = np.where(dark[r0:r1].mean(axis=0) > 0.5)[0]
    mo = mo[r0:r1 + 1, cols_[0]:cols_[-1] + 1]
    mh, mw = mo.shape[:2]
    mo = mo[int(cv0 * mh):int(cv1 * mh), int(cu0 * mw):int(cu1 * mw)]
    mo = resize(np.dstack([mo, np.ones(mo.shape[:2], np.float32)]), img.shape[1], img.shape[0])[..., :3]
    gain = np.clip(blur(mo, 14) / np.maximum(blur(img, 14), 0.03), 0.45, 2.4)
    img = np.clip(img * gain, 0, 1); plate = np.clip(plate * gain, 0, 1)
    gh = resize(np.dstack([gain, np.ones(gain.shape[:2], np.float32)]), hi.shape[1], hi.shape[0])[..., :3]
    hi = np.clip(hi * gh, 0, 1)
    print("MOMA_COLOURS painting found at rows", r0, r1, "cols", cols_[0], cols_[-1])
else:
    print("MOMA_COLOURS missing, using the scan's own colours")
HH, HW = hi.shape[:2]
# the lower part of the painting at full resolution, for projecting onto the valley, houses and church:
# one copy as painted, one with the cypress and spire painted out
LOW_V = 0.70
hole = blur((np.abs(plate - img).max(axis=2) > 0.05).astype(np.float32), 5)
r0_ = int(LOW_V * HH)
hole_hi = resize(hole, HW, HH)[r0_:, :, None]
plate_hi = resize(np.dstack([plate, np.ones(plate.shape[:2], np.float32)]), HW, HH)[r0_:, :, :3]
low_full = hi[r0_:]
low_clean = low_full * (1 - np.clip(hole_hi * 2, 0, 1)) + plate_hi * np.clip(hole_hi * 2, 0, 1)
LW_, LH_ = 3072, int(round(3072 * low_full.shape[0] / HW))
for nm_, a_ in (("land_painted", low_full), ("land_clean", low_clean)):
    save(resize(np.dstack([a_, np.ones(a_.shape[:2], np.float32)]), LW_, LH_), os.path.join(TEXW, nm_ + ".png"))
del plate_hi, hole_hi
save(np.dstack([plate, np.ones(plate.shape[:2], np.float32)]), os.path.join(TEXW, "plate.png"))
save(np.dstack([img, np.ones(img.shape[:2], np.float32)]), os.path.join(TEXW, "painting.png"))
plate_b = blur(plate, 1)
plate_bb = blur(plate, 22)
IH, IW = img.shape[:2]

def lin(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def reflect01(x):
    x = np.mod(x, 2.0)
    return np.where(x > 1, 2 - x, x)

def sample(arr, nu, nv):
    x = np.clip((np.asarray(nu) * IW).astype(int), 0, IW - 1)
    y = np.clip((np.asarray(nv) * IH).astype(int), 0, IH - 1)
    return arr[y, x]

HZ = [(cu(u), cv(v)) for u, v in HORIZON]
VT = [(cu(u), cv(v)) for u, v in VILLAGE_TOP]
hz = lambda nu: np.interp(nu, [p[0] for p in HZ], [p[1] for p in HZ])
vt = lambda nu: np.interp(nu, [p[0] for p in VT], [p[1] for p in VT])

plate_far = blur(plate, 80)
def sky_color(nu, nv, src=None):
    """Sky paint at painting coords. Outside the frame nothing is repeated: the sky just carries on
    in the soft colour of the nearest edge, so no star, moon or swirl appears twice."""
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    nu_c = np.clip(nu, 0, 1); nv_c = np.minimum(np.clip(nv, 0, 1), hz(nu_c) - 0.035)
    out = np.maximum(np.abs(nu - nu_c) * ASPECT, np.abs(np.minimum(nv, 0)))
    w = np.clip(out / 0.10, 0, 1)[..., None]
    return sample(plate_b if src is None else src, nu_c, nv_c) * (1 - w) + sample(plate_far, nu_c, nv_c) * w

# Which way Van Gogh's brush was moving at every point of the canvas (structure tensor of the
# image). Moving strokes are laid along it, so at rest they sit inside his own brushwork.
_l = blur(plate @ np.array([0.30, 0.59, 0.11], dtype=np.float32), 1)
_gy, _gx = np.gradient(_l)
_th = 0.5 * np.arctan2(2 * blur(_gx * _gy, 7), blur(_gx * _gx, 7) - blur(_gy * _gy, 7)) + np.pi / 2
FLOW_X, FLOW_Y = np.cos(_th), -np.sin(_th)                # y up

def sky_dir(nu, nv):
    """Brush direction (x right, y up) at painting coords, mirrored outside the frame like the paint."""
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    fu = np.where(np.mod(nu, 2.0) > 1, -1.0, 1.0); fv = np.where(np.mod(nv, 2.0) > 1, -1.0, 1.0)
    nu_r = reflect01(nu); nv_r = np.minimum(reflect01(nv), hz(nu_r) - 0.035)
    return sample(FLOW_X, nu_r, nv_r) * fu, sample(FLOW_Y, nu_r, nv_r) * fv

# ------------------------------------------------------------------ camera model
EYE = Vector((0.0, 0.0, 14.0))
C = np.array(EYE)
VFOV = math.radians(50.0)
TH = math.tan(VFOV / 2); TW = TH * ASPECT
HORIZON_NV = 0.72                                   # where eye level sits in the painting
PITCH = math.atan((HORIZON_NV - 0.5) * 2 * TH)
Fv = np.array([0, math.cos(PITCH), math.sin(PITCH)])
Rv = np.array([1.0, 0, 0])
Uv = np.array([0, -math.sin(PITCH), math.cos(PITCH)])

def ray(nu, nv):
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    d = Fv + ((2 * nu - 1) * TW)[..., None] * Rv + ((1 - 2 * nv) * TH)[..., None] * Uv
    return d / np.linalg.norm(d, axis=-1, keepdims=True)

def project(P):
    d = np.asarray(P) - C
    z = d @ Fv
    zs = np.where(np.abs(z) < 1e-6, 1e-6, z)
    return 0.5 + (d @ Rv) / (zs * 2 * TW), 0.5 - (d @ Uv) / (zs * 2 * TH), z

def dir_to_painting(d):
    """Unit directions -> painting coords, continued smoothly round the back of the viewer."""
    z = d @ Fv
    nu_g = 0.5 + (d @ Rv) / (np.maximum(z, 0.2) * 2 * TW)
    nv_g = 0.5 - (d @ Uv) / (np.maximum(z, 0.2) * 2 * TH)
    az = np.arctan2(d[..., 0], d[..., 1]); el = np.arcsin(np.clip(d[..., 2], -1, 1))
    nu_a = 0.5 + az / (2 * math.atan(TW)); nv_a = HORIZON_NV - el / VFOV
    w = np.clip((z - 0.2) / 0.25, 0, 1)
    return nu_g * w + nu_a * (1 - w), nv_g * w + nv_a * (1 - w)

def ground_h(x, y):
    x = np.asarray(x, float); y = np.asarray(y, float)
    knoll = 12.3 * np.exp(-(x ** 2 + (y + 4) ** 2) / (2 * 22.0 ** 2))
    back = 9.0 * np.clip((-y - 30) / 120, 0, 1)
    roll = 0.9 * np.sin(x / 37.0) * np.cos(y / 41.0) + 0.9
    return knoll + back + roll * np.clip((np.hypot(x, y) - 40) / 60, 0, 1)

def ground_hit(nu, nv):
    d = ray(nu, nv)
    t = (0.9 - C[2]) / np.minimum(d[..., 2], -1e-3)
    p = C + d * t[..., None]
    p[..., 2] = ground_h(p[..., 0], p[..., 1])
    return p

# ------------------------------------------------------------------ scene, materials
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
coll = scene.collection
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'

def tex_image(name, arr=None, path=None, noncolor=False):
    if arr is not None:
        path = os.path.join(TEXW, name + ".png")
        save(arr, path)
    return bpy.data.images.load(path)

# brush atlas: 4 x 2 stroke shapes, white paint with bristle streaks, crisp ragged edge
CELL = 128
atlas = np.zeros((2 * CELL, 4 * CELL, 4), np.float32)
for ci in range(8):
    r_ = np.random.default_rng(100 + ci)
    yy, xx = np.mgrid[0:CELL, 0:CELL]
    x = (xx + 0.5) / CELL * 2 - 1; y = (yy + 0.5) / CELL * 2 - 1
    edge_noise = np.interp(np.linspace(0, 1, CELL), np.linspace(0, 1, 9), r_.uniform(0.72, 1.0, 9))
    hw = 0.80 * edge_noise[None, :] * np.ones_like(y)
    bend = 0.10 * np.sin(x * 2.2 + r_.uniform(0, 6))
    end_noise = np.interp(np.linspace(0, 1, CELL), np.linspace(0, 1, 7), r_.uniform(0.80, 0.97, 7))[:, None]
    body = (np.abs(y - bend) / hw) ** 2.6 + (np.abs(x) / end_noise) ** 5.0
    a = (body < 1.0).astype(np.float32)
    streak = np.interp(np.linspace(0, 1, CELL), np.linspace(0, 1, 18), r_.uniform(0.70, 1.0, 18))[:, None]
    lum = np.clip(streak * (0.96 + 0.04 * np.sin(x * 9)) * np.ones_like(x), 0, 1)
    cy_, cx_ = divmod(ci, 4)
    cell = np.dstack([lum, lum, lum, a])
    atlas[cy_ * CELL:(cy_ + 1) * CELL, cx_ * CELL:(cx_ + 1) * CELL] = cell
# bleed colour into the transparent texels so mip-mapping never darkens the edges
atlas[..., :3] = np.where(atlas[..., 3:4] > 0, atlas[..., :3], 0.92)
IMG_BRUSH = tex_image("brush_atlas", atlas)
yy, xx = np.mgrid[0:128, 0:128]
d_ = np.hypot(xx + 0.5 - 64, yy + 0.5 - 64) / 64
glow = np.dstack([np.ones((128, 128, 3), np.float32), (np.clip(1 - d_, 0, 1) ** 2.2).astype(np.float32)])
IMG_GLOW = tex_image("glow", glow)
IMG_PLATE = bpy.data.images.load(os.path.join(TEXW, "plate.png"))
IMG_LAND = bpy.data.images.load(os.path.join(TEXW, "land_painted.png"))
IMG_LAND_CLEAN = bpy.data.images.load(os.path.join(TEXW, "land_clean.png"))

def hi_patch(u0, v0, u1, v1, w, h, rot=False):
    """A piece of the painting (original image coords), colour-matched, as an RGBA tile."""
    a = hi[int(cv(v0) * HH):int(cv(v1) * HH), int(cu(u0) * HW):int(cu(u1) * HW)]
    if rot: a = np.rot90(a)
    return resize(np.dstack([a, np.ones(a.shape[:2], np.float32)]), w, h)

# village atlas, 4 x 2 cells: three roofs, three walls, the swirling trees, the cypress (on its side)
ATLAS_SRC = [(0.611, 0.920, 0.694, 0.962), (0.690, 0.952, 0.764, 0.993), (0.828, 0.927, 0.900, 0.962), (0.467, 0.908, 0.559, 0.981),
             (0.505, 0.828, 0.565, 0.874), (0.516, 0.883, 0.596, 0.916), (0.800, 0.745, 0.990, 0.830), (0.170, 0.550, 0.270, 0.930)]
CW, CHH = 256, 128
vat = np.zeros((2 * CHH, 4 * CW, 4), np.float32)
for ci, r_ in enumerate(ATLAS_SRC):
    cy_, cx_ = divmod(ci, 4)
    vat[cy_ * CHH:(cy_ + 1) * CHH, cx_ * CW:(cx_ + 1) * CW] = hi_patch(*r_, CW, CHH, rot=(ci == 7))
IMG_VILLAGE = tex_image("village_atlas", vat)
IMG_GROUND = tex_image("ground_tile", hi_patch(0.467, 0.908, 0.559, 0.981, 512, 320))
GROUND_MEAN = hi_patch(0.467, 0.908, 0.559, 0.981, 64, 40)[..., :3].mean(axis=(0, 1))

# the painted stars and moon themselves, cut out with a soft edge: 4 x 3 cells
SC = 160
sat = np.zeros((3 * SC, 4 * SC, 4), np.float32)
yy, xx = np.mgrid[0:SC, 0:SC]
dd_ = np.hypot(xx + 0.5 - SC / 2, yy + 0.5 - SC / 2) / (SC / 2)
tt_ = np.clip((0.92 - dd_) / 0.34, 0, 1); star_alpha = (tt_ * tt_ * (3 - 2 * tt_)).astype(np.float32)
hip = np.pad(hi, ((400, 400), (400, 400), (0, 0)), mode='reflect')
for si, (u, v, rad) in enumerate([(s_[1], s_[2], s_[3]) for s_ in STARS] + [MOON]):
    cxp, cyp_ = cu(u) * HW + 400, cv(v) * HH + 400; rp = rad * W0
    a = hip[int(cyp_ - rp):int(cyp_ + rp), int(cxp - rp):int(cxp + rp)]
    a = resize(np.dstack([a, np.ones(a.shape[:2], np.float32)]), SC, SC); a[..., 3] = star_alpha
    cy_, cx_ = divmod(si, 4)
    sat[cy_ * SC:(cy_ + 1) * SC, cx_ * SC:(cx_ + 1) * SC] = a
IMG_STARS = tex_image("star_atlas", sat)

def cell_rect(ci, frac=(0.55, 0.95)):
    cx_, cy_ = ci % 4, ci // 4
    U0, U1 = cx_ / 4 + 0.008, (cx_ + 1) / 4 - 0.008; V1, V0 = 1 - cy_ / 2 - 0.014, 1 - (cy_ + 1) / 2 + 0.014
    fw, fh = rng.uniform(*frac, 2); ou, ov = rng.uniform(0, 1 - fw), rng.uniform(0, 1 - fh)
    return (U0 + (U1 - U0) * ou, V0 + (V1 - V0) * ov, U0 + (U1 - U0) * (ou + fw), V0 + (V1 - V0) * (ov + fh))
def quv(r): return [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]
def tuv(r): return [[r[0], r[1]], [r[2], r[1]], [(r[0] + r[2]) / 2, r[3]]]
def puv(pts):
    """UVs that project the painting onto these points from the painting's viewpoint."""
    nu_, nv_, _ = project(np.asarray(pts, float))
    return np.stack([nu_, 1 - (nv_ - LOW_V) / (1 - LOW_V)], 1).tolist()
def faces_camera(pts, limit=0.22):
    """True if this face looks towards the painting's viewpoint squarely enough to take projected paint."""
    pts = np.asarray(pts, float)
    n = norm(np.cross(pts[1] - pts[0], pts[2] - pts[0]))
    return float(n @ norm(C - pts.mean(axis=0))) > limit
def lathe_uv(ci, j, i, rings, seg, along):
    cx_, cy_ = ci % 4, ci // 4
    U0, U1 = cx_ / 4 + 0.01, (cx_ + 1) / 4 - 0.01; V1, V0 = 1 - cy_ / 2 - 0.016, 1 - (cy_ + 1) / 2 + 0.016
    tri = lambda q: 1 - abs(2 * q - 1)
    a0, a1, h0, h1 = tri(i / seg), tri((i + 1) / seg), j / rings, (j + 1) / rings
    if along: f = lambda h, a: [U0 + (U1 - U0) * (1 - h), V0 + (V1 - V0) * a]     # cypress cell lies on its side, tip at the left
    else: f = lambda h, a: [U0 + (U1 - U0) * a, V0 + (V1 - V0) * h]
    return [f(h0, a0), f(h0, a1), f(h1, a1), f(h1, a0)]

def material(name, image=None, alpha=None, vcol=True, cull=False, mirror=False, color=None):
    """Unlit material in the node pattern the glTF exporter writes as KHR_materials_unlit.
    alpha: None (opaque), 'MASK' (crisp cut-out) or 'BLEND'."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    tex = None
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image
        tex.extension = 'MIRROR' if mirror else 'EXTEND'
    if vcol:
        att = nt.nodes.new("ShaderNodeVertexColor"); att.layer_name = "Col"
    if tex and vcol:
        mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 1.0
        nt.links.new(att.outputs["Color"], mul.inputs[6]); nt.links.new(tex.outputs["Color"], mul.inputs[7])
        nt.links.new(mul.outputs[2], emit.inputs["Color"])
    elif tex:
        nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    elif vcol:
        nt.links.new(att.outputs["Color"], emit.inputs["Color"])
    else:
        emit.inputs["Color"].default_value = (*color, 1)
    lp = nt.nodes.new("ShaderNodeLightPath"); t1 = nt.nodes.new("ShaderNodeBsdfTransparent")
    unlit = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], unlit.inputs[0])
    nt.links.new(t1.outputs[0], unlit.inputs[1]); nt.links.new(emit.outputs[0], unlit.inputs[2])
    if alpha:
        mix = nt.nodes.new("ShaderNodeMixShader"); t2 = nt.nodes.new("ShaderNodeBsdfTransparent")
        if alpha == 'MASK':
            thr = nt.nodes.new("ShaderNodeMath"); thr.operation = 'GREATER_THAN'; thr.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs["Alpha"], thr.inputs[0]); nt.links.new(thr.outputs[0], mix.inputs[0])
            m.surface_render_method = 'DITHERED'
        else:
            if vcol:
                am = nt.nodes.new("ShaderNodeMath"); am.operation = 'MULTIPLY'
                nt.links.new(tex.outputs["Alpha"], am.inputs[0]); nt.links.new(att.outputs["Alpha"], am.inputs[1])
                nt.links.new(am.outputs[0], mix.inputs[0])
            else:
                nt.links.new(tex.outputs["Alpha"], mix.inputs[0])
            m.surface_render_method = 'BLENDED'
        nt.links.new(t2.outputs[0], mix.inputs[1]); nt.links.new(unlit.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
    else:
        nt.links.new(unlit.outputs[0], out.inputs["Surface"])
    m.use_backface_culling = cull
    return m

M_STROKE = material("m_strokes", IMG_BRUSH, alpha='MASK')
M_VCOL = material("m_paint")
M_OUTLINE = material("m_outline", vcol=False, cull=True, color=(0.012, 0.02, 0.07))
M_GLOW = material("m_glow", IMG_GLOW, alpha='BLEND')
M_HILLS = material("m_hills", IMG_PLATE, vcol=False, mirror=True)
M_SKYBASE = material("fx_sky_flow")
M_VILLAGE = material("m_village", IMG_VILLAGE)
M_GROUND = material("m_ground", IMG_GROUND, mirror=True)
M_STARS = material("m_stars", IMG_STARS, alpha='BLEND')
M_PLATE = material("m_land_clean", IMG_LAND_CLEAN, mirror=True)
M_PAINTING = material("m_land_painted", IMG_LAND, mirror=True)
EDGE_DARK = np.array([0.055, 0.075, 0.17])

# ------------------------------------------------------------------ mesh helpers
def new_obj(name, me=None, parent=None, loc=None, sound=None, matrix=None):
    o = bpy.data.objects.new(name, me); coll.objects.link(o)
    if parent is not None: o.parent = parent
    if matrix is not None: o.matrix_local = matrix
    if loc is not None: o.location = loc
    if sound: o["sound"] = ART + "." + sound
    if me is None: o.empty_display_size = 0.5
    return o

def build_mesh(name, verts, faces, cols=None, uvs=None, mats=(), mat_index=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(np.asarray(verts, float).tolist(), [], [list(map(int, f)) for f in faces])
    if cols is not None:
        ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set("color", np.asarray(cols, np.float32).ravel())
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
    if uvs is not None:
        uvl = me.uv_layers.new(name="UVMap")
        li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", li)
        uvl.data.foreach_set("uv", np.asarray(uvs, np.float32)[li].ravel())
    for m in mats: me.materials.append(m)
    if mat_index is not None:
        me.polygons.foreach_set("material_index", np.asarray(mat_index, np.int32))
    me.update()
    return me

def add_key(o, name, delta):
    if o.data.shape_keys is None: o.shape_key_add(name="Basis")
    kb = o.shape_key_add(name=name); kb.slider_min, kb.slider_max = -2, 2
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co)
    kb.data.foreach_set("co", (co.reshape(-1, 3) + delta).astype(np.float32).ravel())
    kb.value = 0.0
    return kb

def norm(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)

def stroke_quads(P, T, Nn, L, Wd, colors, colors_b=None):
    """Quads for brush strokes. P centres, T along-stroke, Nn facing. `colors` is the paint at the
    start of the stroke, `colors_b` at its end, so each stroke carries its own blend."""
    n = len(P)
    T = norm(T); Nn = norm(Nn); B = norm(np.cross(Nn, T))
    hl = (L / 2)[:, None] * T; hwv = (Wd / 2)[:, None] * B
    v = np.stack([P - hl - hwv, P + hl - hwv, P + hl + hwv, P - hl + hwv], axis=1).reshape(-1, 3)
    cell = rng.integers(0, 8, n); cx_ = cell % 4; cy_ = cell // 4
    u0 = cx_ / 4 + 0.004; u1 = (cx_ + 1) / 4 - 0.004; v0 = 1 - (cy_ + 1) / 2 + 0.006; v1 = 1 - cy_ / 2 - 0.006
    uv = np.stack([np.stack([u0, v0], 1), np.stack([u1, v0], 1), np.stack([u1, v1], 1), np.stack([u0, v1], 1)], axis=1).reshape(-1, 2)
    ca = np.concatenate([lin(colors), np.ones((n, 1))], axis=1)
    cb = ca if colors_b is None else np.concatenate([lin(colors_b), np.ones((n, 1))], axis=1)
    c = np.stack([ca, cb, cb, ca], axis=1).reshape(-1, 4)
    f = np.arange(n * 4).reshape(n, 4)
    return v, f, uv, c, np.repeat(P, 4, axis=0)

class Geo:
    """Accumulates faces (vertex-tinted, optionally textured from the village atlas), an inverted
    hull for the dark outline, and optional painted contour strokes along every edge."""
    LIGHT = norm(np.array([0.45, -0.55, 0.7]))
    def __init__(self, mat=None, edges=None, shading=0.24):
        self.v = []; self.f = []; self.c = []; self.uv = []; self.ov = []; self.of = []; self.paint = []
        self.mat = mat; self.edges = edges; self.shading = shading
    def face(self, pts, col, shade=True, uv=None):
        pts = np.asarray(pts, float)
        n = norm(np.cross(pts[1] - pts[0], pts[2] - pts[0]))
        k = (1 - self.shading * 0.75 + self.shading * max(0.0, float(n @ self.LIGHT))) if shade else 1.0
        i = len(self.v)
        self.v.extend(pts.tolist()); self.f.append(list(range(i, i + len(pts))))
        self.c.extend([[*(lin(np.clip(np.asarray(col) * k, 0, 1))), 1.0]] * len(pts))
        self.uv.extend(uv if uv is not None else [[0.0, 0.0]] * len(pts))
        if shade: self.paint.append((pts, n))
    def hull(self, pts_faces, centre, grow):
        centre = np.asarray(centre, float)
        for pts in pts_faces:
            pts = np.asarray(pts, float)
            d = pts - centre
            p2 = centre + d * (1 + grow / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6))
            i = len(self.ov); self.ov.extend(p2.tolist()); self.of.append(list(range(i + len(pts) - 1, i - 1, -1)))
    def solid(self, faces, col, centre, grow=0.16, cols=None, uvs=None, hull=True):
        for k, pts in enumerate(faces):
            self.face(pts, col if cols is None else cols[k], uv=None if uvs is None else uvs[k])
        if hull: self.hull(faces, centre, grow)
    def objects(self, name, parent, sound=None, origin=(0, 0, 0)):
        org = np.asarray(origin, float)
        if not self.v:
            return new_obj(name, None, parent, loc=tuple(org))
        me = build_mesh(name, np.asarray(self.v) - org, self.f, cols=self.c, uvs=self.uv if self.mat else None, mats=[self.mat or M_VCOL])
        o = new_obj(name, me, parent, loc=tuple(org), sound=sound)
        base = name.replace("hs_", "")
        if self.of:
            new_obj(base + "_outline", build_mesh(name + "_outline", np.asarray(self.ov) - org, self.of, mats=[M_OUTLINE]), o)
        if self.edges:
            P_, T_, N_, L_, W_ = [], [], [], [], []
            for pts, n in self.paint:
                m = len(pts)
                for e in range(m):
                    a, b = pts[e], pts[(e + 1) % m]; ln = float(np.linalg.norm(b - a))
                    if ln < 0.7: continue
                    P_.append((a + b) / 2 + n * 0.07 + rng.normal(0, 0.04, 3)); T_.append(b - a + rng.normal(0, 0.03 * ln, 3)); N_.append(n)
                    L_.append(ln * rng.uniform(0.92, 1.10)); W_.append(rng.uniform(*self.edges))
            if P_:
                cc_ = np.clip(EDGE_DARK * rng.uniform(0.6, 1.5, (len(P_), 1)), 0, 1)
                v, f, uv, c, cen = stroke_quads(np.asarray(P_) - org, np.asarray(T_), np.asarray(N_), np.asarray(L_), np.asarray(W_), cc_)
                new_obj(base + "_contours", build_mesh(name + "_contours", v, f, cols=c, uvs=uv, mats=[M_STROKE]), o)
        return o

def box_faces(c, w, d, h, yaw):
    cs, sn = math.cos(yaw), math.sin(yaw)
    def P(x, y, z): return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs, c[2] + z]
    a, b = w / 2, d / 2
    return [[P(-a, -b, 0), P(a, -b, 0), P(a, -b, h), P(-a, -b, h)], [P(a, -b, 0), P(a, b, 0), P(a, b, h), P(a, -b, h)],
            [P(a, b, 0), P(-a, b, 0), P(-a, b, h), P(a, b, h)], [P(-a, b, 0), P(-a, -b, 0), P(-a, -b, h), P(-a, b, h)]], P

def gable_roof(P, w, d, h, rh, over=0.35):
    a, b = w / 2 + over, d / 2 + over
    return [[P(-a, -b, h), P(a, -b, h), P(a, 0, h + rh), P(-a, 0, h + rh)], [P(a, b, h), P(-a, b, h), P(-a, 0, h + rh), P(a, 0, h + rh)],
            [P(a, -b, h), P(a, b, h), P(a, 0, h + rh)], [P(-a, b, h), P(-a, -b, h), P(-a, 0, h + rh)]]

# ------------------------------------------------------------------ roots
root = new_obj("starry_night")
L_SKY = new_obj("layer_3_sky", parent=root)
L_HILLS = new_obj("layer_2_hills", parent=root)
L_VILLAGE = new_obj("layer_1_village", parent=root)
L_FRONT = new_obj("layer_0_front", parent=root)
bpy.context.view_layer.update()

_before_sky = set(bpy.data.objects.keys())
# ------------------------------------------------------------------ sky
R_DOME = 900.0
sky_meshes = []      # (object, world centres of each vertex's stroke, delay)

def finish_strokes(o, centres_local, world_from_local):
    """Add the two morph targets every sky stroke mesh has: 'scatter' (intro) and 'swell' (react)."""
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    n = len(co) // 4
    # scatter: every stroke shrinks to a fleck floating in a cloud in front of the viewer
    az = rng.uniform(-1.2, 1.2, n); el = rng.uniform(-0.25, 0.9, n); rad = rng.uniform(25, 160, n)
    Sw = C + np.stack([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)], 1) * rad[:, None]
    inv = np.linalg.inv(world_from_local)
    Sl = (np.c_[Sw, np.ones(n)] @ inv.T)[:, :3]
    Sl = np.repeat(Sl, 4, axis=0)
    add_key(o, "scatter", (Sl + 0.012 * (co - centres_local)) - co)
    add_key(o, "swell", 0.38 * (co - centres_local))

# dome underpainting: the dark blue between strokes
N_AZ, N_EL = 144, 40
az = np.linspace(-math.pi, math.pi, N_AZ + 1); el = np.radians(np.linspace(-16, 90, N_EL + 1))
A, E = np.meshgrid(az, el)
D = np.stack([np.sin(A) * np.cos(E), np.cos(A) * np.cos(E), np.sin(E)], -1).reshape(-1, 3)
nu_, nv_ = dir_to_painting(D)
base_col = sky_color(nu_, nv_, plate_bb) * np.array([0.50, 0.56, 0.74])       # the dark blue between strokes
faces = [[j * (N_AZ + 1) + i, j * (N_AZ + 1) + i + 1, (j + 1) * (N_AZ + 1) + i + 1, (j + 1) * (N_AZ + 1) + i] for j in range(N_EL) for i in range(N_AZ)]
new_obj("sky_base", build_mesh("sky_base", D * (R_DOME + 40), faces, cols=np.c_[lin(base_col), np.ones(len(D))], mats=[M_SKYBASE]), L_SKY, loc=tuple(C))

# wind: bands of strokes circling the zenith
bands = []
EL0, DEL = -9.0, 4.25
for k in range(24):
    e0 = EL0 + k * DEL
    if e0 >= 89: break
    rows = 6
    per_row = int(360 * max(math.cos(math.radians(min(e0 + DEL / 2, 89))), 0.06) / (3.4 * 0.62)) + 4
    n = rows * per_row
    az = rng.uniform(-math.pi, math.pi, n)
    el = np.radians(e0 + rng.uniform(0, DEL, n))
    Dd = np.stack([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)], 1)
    east = np.stack([np.cos(az), -np.sin(az), np.zeros(n)], 1)
    north = np.cross(Dd, east)
    tilt = 0.28 * np.sin(3 * az + el * 6) + rng.normal(0, 0.13, n)
    T = east * np.cos(tilt)[:, None] + north * np.sin(tilt)[:, None]
    P = Dd * (R_DOME + rng.uniform(-6, 6, n))[:, None]
    Ls = R_DOME * np.radians(rng.uniform(2.8, 4.8, n)); Ws = R_DOME * np.radians(rng.uniform(0.85, 1.35, n))
    jit = rng.uniform(0.93, 1.07, (n, 1))
    ca = sky_color(*dir_to_painting(norm(P - T * (Ls / 2)[:, None]))) * jit
    cb = sky_color(*dir_to_painting(norm(P + T * (Ls / 2)[:, None]))) * jit
    v, f, uv, c, cen = stroke_quads(P, T, -Dd, Ls, Ws, ca, cb)
    o = new_obj(f"hs_sky_band_{k:02d}", build_mesh(f"sky_band_{k:02d}", v, f, cols=c, uvs=uv, mats=[M_STROKE]), L_SKY, loc=tuple(C), sound="sky")
    finish_strokes(o, cen, np.array(Matrix.Translation(EYE)))
    bands.append(o)

# vortices: the two great swirls, every star and the moon, as counter-rotating rings of strokes
def dome_frame(nu, nv, radius):
    d = ray(nu, nv); P = C + d * radius
    e = 1e-3
    du = (C + ray(nu + e, nv) * radius - P) / (e * ASPECT)
    s = float(np.linalg.norm(du))                       # metres per painting-height unit
    X = norm(du); Z = -d; Y = norm(np.cross(Z, X)); X = np.cross(Y, Z)
    M = np.eye(4); M[:3, 0] = X; M[:3, 1] = Y; M[:3, 2] = Z; M[:3, 3] = P
    return M, s

features = []   # kind, name, nu, nv, radius (painting heights), spin
for i, (suf, u, v, rad) in enumerate(STARS):
    features.append(("stars", suf, cu(u), cv(v), rad * ASPECT * 2.1, 1 if i % 2 else -1, rad * ASPECT, i))
features.append(("moon", "", cu(MOON[0]), cv(MOON[1]), MOON[2] * ASPECT * 1.9, 1, MOON[2] * ASPECT, 11))
features.append(("sky", "swirl_a", cu(0.47), cv(0.36), 0.215, 1, 0, -1))
features.append(("sky", "swirl_b", cu(0.675), cv(0.475), 0.135, -1, 0, -1))
star_rigs = []; ring_objs = []
order = sorted(range(len(features)), key=lambda i: -features[i][4])       # big ones furthest back
for depth_i, fi in enumerate(order):
    kind, nm, nu, nv, rad, spin, core, cell_ = features[fi]
    Rr = R_DOME - 14 - depth_i * 1.6
    M, s = dome_frame(nu, nv, Rr)
    label = kind + (("_" + nm) if nm else "")
    vroot = new_obj("vortex_" + label, parent=L_SKY, matrix=Matrix(M.tolist()))
    r_react = new_obj("rig_react_" + label, parent=vroot)
    r_tap = new_obj("rig_tap_" + label, parent=r_react)
    r_idle = new_obj("rig_idle_" + label, parent=r_tap)
    big = 1.45 if kind == "sky" else 1.0
    sw, sl = 0.0135 * (1.15 if kind == "sky" else 1.0), 0.050 * big   # stroke width / length in painting heights
    r_in = max(core * 0.50, 0.012) if core else 0.012
    radii = np.arange(r_in + sw * 0.5, rad, sw * 0.66)
    n_rings = 7 if rad > 0.18 else (5 if rad > 0.1 else 4)
    groups = np.array_split(radii, n_rings)
    for gi, grp in enumerate(groups):
        Pl, Tl, cols, colsb = [], [], [], []
        for r in grp:
            cnt = max(5, int(2 * math.pi * r / (sl * 0.66)))
            th = rng.uniform(0, 2 * math.pi) + np.arange(cnt) * 2 * math.pi / cnt + rng.normal(0, 0.04, cnt)
            rr = r + rng.normal(0, sw * 0.18, cnt)
            fade = (r - grp[0]) / max(rad, 1e-6)
            keep = rng.uniform(0, 1, cnt) > max(0.0, (r / rad - 0.80) * 2.2)      # ragged outer edge
            th, rr = th[keep], rr[keep]
            x, y = rr * np.cos(th), rr * np.sin(th)
            Pl.append(np.stack([x * s, y * s, rng.uniform(0, 1.2, len(x)) + gi * 0.25], 1))
            pitch_in = (0.5 if kind == "sky" else 0.16) * spin
            Tl.append(np.stack([-np.sin(th + pitch_in), np.cos(th + pitch_in), np.zeros(len(x))], 1))
            hx, hy = -np.sin(th + pitch_in) * sl * 0.5, np.cos(th + pitch_in) * sl * 0.5
            jit = rng.uniform(0.94, 1.06, (len(x), 1))
            cols.append(sky_color(nu + (x - hx) / ASPECT, nv - (y - hy)) * jit)
            colsb.append(sky_color(nu + (x + hx) / ASPECT, nv - (y + hy)) * jit)
        Pl = np.concatenate(Pl); Tl = np.concatenate(Tl); cols = np.concatenate(cols); colsb = np.concatenate(colsb)
        n = len(Pl)
        Ls = s * sl * rng.uniform(0.75, 1.2, n) * np.clip(np.hypot(Pl[:, 0], Pl[:, 1]) / (s * 0.03), 0.45, 1.0)
        v, f, uv, c, cen = stroke_quads(Pl, Tl, np.tile([0, 0, 1.0], (n, 1)), Ls, s * sw * rng.uniform(0.85, 1.25, n), cols, colsb)
        nmo = f"hs_{label}_ring_{gi}"
        o = new_obj(nmo, build_mesh(nmo, v, f, cols=c, uvs=uv, mats=[M_STROKE]), r_idle, sound=kind)
        bpy.context.view_layer.update()
        finish_strokes(o, cen, np.array(o.matrix_world))
        turns = int(round(np.interp(gi, [0, len(groups) - 1], [16 if rad < 0.15 else 12, 4 if rad < 0.15 else 3])))
        ring_objs.append((o, turns * spin))
    if core:
        # the star itself: the painted star, lifted from the canvas with a soft edge
        hr = core * s; cxi, cyi = cell_ % 4, cell_ // 4
        u0, u1, v1, v0 = cxi / 4, (cxi + 1) / 4, 1 - cyi / 3, 1 - (cyi + 1) / 3
        V = [[-hr, -hr, 3.6], [hr, -hr, 3.6], [hr, hr, 3.6], [-hr, hr, 3.6]]
        new_obj("hs_" + label, build_mesh("core_" + label, V, [[0, 1, 2, 3]], cols=np.ones((4, 4)), uvs=[[u0, v0], [u1, v0], [u1, v1], [u0, v1]], mats=[M_STARS]), r_idle, sound=kind)
    star_rigs.append((kind, label, r_react, r_tap, r_idle, nu))

# ------------------------------------------------------------------ sky, second version
# The sky is the painting's own paint. Inside the painting's frame the canvas is projected onto the
# dome untouched, so every star, the moon and both swirls sit exactly where Van Gogh put them.
# Motion: ribbons of that same paint slide along his brush strokes (direction read from the canvas)
# and fade out at their ends. At rest every ribbon lies on the paint it was cut from: invisible.
for _n in set(bpy.data.objects.keys()) - _before_sky:
    _o = bpy.data.objects[_n]; _m = _o.data
    bpy.data.objects.remove(_o)
    if _m is not None and _m.users == 0: bpy.data.meshes.remove(_m)
rng_world = rng; rng = np.random.default_rng(23)

SKY_V1 = 0.80
_ones = lambda a: np.ones(a.shape[:2], np.float32)
# The cypress and the spire are painted out of the backdrop (they stand in front of it as 3D objects):
# the colour of the sky round them is run across the gap, and ribbons of real sky brushwork are laid
# over it further down.
holem = (blur((blur((hole > 0.5).astype(np.float32), 3) > 0.6).astype(np.float32), 16) > 0.02).astype(np.float32)   # drop specks, then grow
print("HOLE fraction", float(holem.mean()))
fill = sc.inpaint(img.astype(np.float32), holem)
fill_b = blur(fill, 3)
_m = np.clip(resize(blur(holem, 4), HW, HH) * 1.6, 0, 1)[..., None]
hi_f = hi * (1 - _m) + resize(np.dstack([fill, _ones(fill)]), HW, HH)[..., :3] * _m
del _m
sky_hi = hi_f[:int(SKY_V1 * HH)]
# the star discs are re-cut from the cleaned canvas, so none carries a piece of the tree
hip = np.pad(hi_f, ((400, 400), (400, 400), (0, 0)), mode='reflect')
for si, (u, v, rad) in enumerate([(s_[1], s_[2], s_[3]) for s_ in STARS] + [MOON]):
    cxp, cyp_ = cu(u) * HW + 400, cv(v) * HH + 400; rp = rad * W0
    a_ = hip[int(cyp_ - rp):int(cyp_ + rp), int(cxp - rp):int(cxp + rp)]
    a_ = resize(np.dstack([a_, _ones(a_)]), SC, SC); a_[..., 3] = star_alpha
    cy_, cx_ = divmod(si, 4)
    sat[cy_ * SC:(cy_ + 1) * SC, cx_ * SC:(cx_ + 1) * SC] = a_
save(sat, os.path.join(TEXW, "star_atlas.png")); IMG_STARS.reload()
del hip, hi_f
SW_ = 3072; SH_ = int(round(SW_ * sky_hi.shape[0] / HW))
save(resize(np.dstack([sky_hi, _ones(sky_hi)]), SW_, SH_), os.path.join(TEXW, "sky_painted.png"))
del sky_hi
IMG_SKY = bpy.data.images.load(os.path.join(TEXW, "sky_painted.png"))
M_SKY = material("m_sky", IMG_SKY, vcol=False, mirror=True)
M_SKY_SOFT = material("m_sky_soft", IMG_SKY, alpha='BLEND', mirror=True)
def sky_uv(nu, nv): return np.stack([np.asarray(nu, float), 1 - np.asarray(nv, float) / SKY_V1], -1)
R_PAINT, R_RIBBON, R_WIND = R_DOME + 12, R_DOME - 2, R_DOME + 18
O_SOFT = C + Fv * 1300; O_RIBBON = C + Fv * 1150            # origins set the draw order of see-through meshes

# beyond the frame: quiet sky in the colours of the nearest edge
def sky_out(nu, nv, src=None):
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    nu_c = np.clip(nu, 0.01, 0.99); nv_c = np.minimum(np.clip(nv, 0.01, 1), hz(nu_c) - 0.05)
    out = np.maximum(np.abs(nu - nu_c) * ASPECT, np.abs(np.minimum(nv, 0)))
    w = np.clip(out / 0.9, 0, 1)[..., None] * 0.45
    return sample(plate_bb if src is None else src, nu_c, nv_c) * (1 - w) + SKY_MEAN * w
_skym = (np.mgrid[0:IH, 0:IW][0] / IH) < 0.5
SKY_MEAN = plate[_skym].reshape(-1, 3).mean(axis=0)
# All round the visitor, beyond the frame: a ground of sky colour (covered below by ribbons of real paint).
A_MAX = math.atan(TW); KX = 7 * TW / (math.pi - A_MAX); Q_MAX = math.atan(TH)
def ext_map(d):
    """Directions -> painting coords: exact inside the frame, carried on smoothly right round the dome."""
    x = d @ Rv; y = d @ Uv; z = d @ Fv
    tx = np.arctan2(x, z); ax = np.abs(tx)
    f = np.where(ax <= A_MAX, np.tan(np.clip(tx, -A_MAX, A_MAX)), np.sign(tx) * (TW + (ax - A_MAX) * KX))
    txc = np.clip(tx, -A_MAX, A_MAX); ty = np.arcsin(np.clip(y, -1, 1))
    tq = np.arctan2(np.sin(ty), np.cos(ty) * np.cos(txc))
    q = np.where(tq <= Q_MAX, np.tan(np.clip(tq, -1.2, Q_MAX)), TH + (tq - Q_MAX) * (1 + TH * TH))
    return 0.5 + f / (2 * TW), 0.5 - q / (2 * TH)
def inv_map(nu, nv):
    f = (2 * np.asarray(nu, float) - 1) * TW; q = (1 - 2 * np.asarray(nv, float)) * TH
    tx = np.where(np.abs(f) <= TW, np.arctan(f), np.sign(f) * (A_MAX + (np.abs(f) - TW) / KX))
    tq = np.where(q <= TH, np.arctan(q), np.minimum(Q_MAX + (q - TH) / (1 + TH * TH), 1.52))
    txc = np.clip(tx, -A_MAX, A_MAX)
    ty = np.arctan2(np.sin(tq) * np.cos(txc), np.cos(tq))
    x = np.cos(ty) * np.sin(tx); y = np.sin(ty); z = np.cos(ty) * np.cos(tx)
    return x[..., None] * Rv + y[..., None] * Uv + z[..., None] * Fv
N_AZ, N_EL = 144, 40
az = np.linspace(-math.pi, math.pi, N_AZ + 1); el = np.radians(np.linspace(-16, 90, N_EL + 1))
A, E = np.meshgrid(az, el)
D = np.stack([np.sin(A) * np.cos(E), np.cos(A) * np.cos(E), np.sin(E)], -1).reshape(-1, 3)
nu_, nv_ = ext_map(D)
base_col = sky_out(nu_, nv_) * 0.9
faces = [[j * (N_AZ + 1) + i, j * (N_AZ + 1) + i + 1, (j + 1) * (N_AZ + 1) + i + 1, (j + 1) * (N_AZ + 1) + i] for j in range(N_EL) for i in range(N_AZ)]
new_obj("sky_far", build_mesh("sky_far", D * (R_DOME + 40), faces, cols=np.c_[lin(base_col), np.ones(len(D))], mats=[M_SKYBASE]), L_SKY, loc=tuple(C))

# the canvas on the dome: opaque inside the frame, feathering out beyond it
MRG = 0.07
nus = np.concatenate([np.linspace(-MRG / ASPECT, 0, 6)[:-1], np.linspace(0, 1, 97), np.linspace(1, 1 + MRG / ASPECT, 6)[1:]])
nvs = np.concatenate([np.linspace(-MRG, 0, 6)[:-1], np.linspace(0, 0.79, 61)])
GU, GV = np.meshgrid(nus, nvs)
gp = ray(GU, GV).reshape(-1, 3) * R_PAINT
outd = np.maximum(np.maximum(-GU, GU - 1) * ASPECT, -GV).ravel()
ga = 1 - np.clip(outd / MRG, 0, 1); ga = ga * ga * (3 - 2 * ga)
_e = 0.007                                                  # fold just inside the edge, so the bare canvas border never shows
_tu = np.where(GU < _e, 2 * _e - GU, np.where(GU > 1 - _e, 2 * (1 - _e) - GU, GU)); _tv = np.where(GV < _e, 2 * _e - GV, GV)
guv = sky_uv(_tu, _tv).reshape(-1, 2)
ncol = len(nus)
fin, fout = [], []
for j in range(len(nvs) - 1):
    for i in range(ncol - 1):
        q = [j * ncol + i, j * ncol + i + 1, (j + 1) * ncol + i + 1, (j + 1) * ncol + i]
        (fin if max(outd[k] for k in q) <= 1e-9 else fout).append(q)
def sub_mesh(name, faces_, mat, origin, alpha=None):
    used = sorted({k for q in faces_ for k in q}); re = {k: n for n, k in enumerate(used)}
    cols = None if alpha is None else np.c_[np.ones((len(used), 3)), alpha[used]]
    me = build_mesh(name, gp[used] + C - origin, [[re[k] for k in q] for q in faces_], cols=cols, uvs=guv[used], mats=[mat])
    return new_obj(name, me, L_SKY, loc=tuple(origin))
o_ = sub_mesh("hs_sky", fin, M_SKY, C); o_["sound"] = ART + ".sky"
sub_mesh("sky_edge", fout, M_SKY_SOFT, O_SOFT, alpha=ga)

# which way the paint runs: Van Gogh's stroke direction, given a sense by the turn of each swirl
VORT = [(cu(u), cv(v), rad * ASPECT * 1.6, 1 if i % 2 else -1) for i, (suf, u, v, rad) in enumerate(STARS)]
VORT += [(cu(MOON[0]), cv(MOON[1]), MOON[2] * ASPECT * 1.5, 1), (cu(0.47), cv(0.36), 0.20, 1), (cu(0.675), cv(0.475), 0.12, -1)]
def guide(nu, nv):
    gx = np.full(np.shape(nu), 0.35); gy = np.zeros(np.shape(nu))
    for cu_, cv_, rad, spin in VORT:
        dx = (nu - cu_) * ASPECT; dy = -(nv - cv_); r = np.hypot(dx, dy) + 1e-6
        w = 3 * np.exp(-(r / rad) ** 2) * spin
        gx += w * dy / r; gy += -w * dx / r
    return gx, gy
def fld(nu, nv, dx, dy):
    fx, fy = sample(FLOW_X, nu, nv), sample(FLOW_Y, nu, nv)
    s = np.where(fx * dx + fy * dy < 0, -1.0, 1.0)
    return fx * s, fy * s
def trace(nu0, nv0, back, fwd, h):
    d0 = fld(nu0, nv0, *guide(nu0, nv0))
    def march(sign, steps):
        pu, pv = nu0.copy(), nv0.copy(); dx, dy = d0[0] * sign, d0[1] * sign; out = []
        for _ in range(steps):
            mx, my = fld(pu + dx * h / 2 / ASPECT, pv - dy * h / 2, dx, dy)      # midpoint step
            pu = pu + mx * h / ASPECT; pv = pv - my * h
            dx, dy = fld(pu, pv, mx, my)
            out.append((pu, pv))
        return out
    b = march(-1, back)[::-1]; f = march(1, fwd)
    return (np.stack([p[0] for p in b] + [nu0] + [p[0] for p in f], 1), np.stack([p[1] for p in b] + [nu0 * 0 + nv0] + [p[1] for p in f], 1))

def ribbons(n_seeds, K, S, h, wr, R):
    """Ribbon geometry along traced strokes. Returns rest, travelled and thinned vertex positions (world,
    relative to the eye), uvs, vertex alpha, faces."""
    nu0 = rng.uniform(0, 1, n_seeds); nv0 = rng.uniform(0, 0.77, n_seeds)
    U, V = trace(nu0, nv0, K // 2, K - K // 2 + S, h)
    ok = ((U > -0.02) & (U < 1.02) & (V > -0.02) & (V < hz(np.clip(U, 0, 1)) - 0.012) & (sample(holem, U, V) < 0.5)).all(axis=1)
    U, V = U[ok], V[ok]; n = len(U)
    x = U * ASPECT; y = -V
    tx = np.gradient(x, axis=1); ty = np.gradient(y, axis=1); tl = np.hypot(tx, ty) + 1e-9
    nx, ny = -ty / tl, tx / tl
    w = rng.uniform(*wr, n)[:, None]
    offs = np.array([-0.5, -0.2, 0.2, 0.5]); aj = np.array([0.0, 1.0, 1.0, 0.0])
    def pts(sl, k_off):
        xs = x[:, sl, None] + nx[:, sl, None] * (offs * k_off)[None, None, :] * w[:, :, None]
        ys = y[:, sl, None] + ny[:, sl, None] * (offs * k_off)[None, None, :] * w[:, :, None]
        return xs / ASPECT, -ys
    ru, rv = pts(slice(0, K + 1), 1.0)
    rest = (ray(ru, rv) * R).reshape(-1, 3)
    trav = (ray(*pts(slice(S, S + K + 1), 1.0)) * R).reshape(-1, 3)
    thin = (ray(*pts(slice(0, K + 1), 0.0)) * R).reshape(-1, 3)
    kk = np.arange(K + 1); ak = np.clip(np.minimum(kk, K - kk) / 3.0, 0, 1); ak = ak * ak * (3 - 2 * ak)
    alpha = np.broadcast_to(ak[None, :, None] * aj[None, None, :], (n, K + 1, 4)).reshape(-1)
    base = (np.arange(n) * (K + 1) * 4)[:, None, None] + (kk[:-1] * 4)[None, :, None] + np.arange(3)[None, None, :]
    f = np.stack([base, base + 4, base + 5, base + 1], -1).reshape(-1, 4)
    strip_id = np.repeat(np.arange(n), (K + 1) * 4)
    return rest, trav, thin, sky_uv(ru, rv).reshape(-1, 2), alpha, f, strip_id, n

def ribbon_objects(prefix, groups, rest, trav, thin, uv, alpha, f, strip_id, n, collapsed, radii):
    objs = []
    grp = rng.integers(0, groups, n)
    per = len(rest) // n; fper = len(f) // n
    for g in range(groups):
        ids = np.where(grp == g)[0]
        vi = (ids[:, None] * per + np.arange(per)[None, :]).ravel()
        re = np.full(len(rest), -1); re[vi] = np.arange(len(vi))
        ff = re[f[(ids[:, None] * fper + np.arange(fper)[None, :]).ravel()]]
        shift = C - O_RIBBON
        k_ = radii[g] / R_RIBBON
        b = (thin if collapsed else rest)[vi] * k_ + shift
        me = build_mesh(f"{prefix}_{g}", b, ff, cols=np.c_[np.ones((len(vi), 3)), alpha[vi]], uvs=uv[vi], mats=[M_SKY_SOFT])
        o = new_obj(f"hs_{prefix}_{g}", me, L_SKY, loc=tuple(O_RIBBON), sound="sky")
        if collapsed:
            add_key(o, "gust", (trav[vi] - thin[vi]) * k_)
        else:
            add_key(o, "travel", (trav[vi] - rest[vi]) * k_); add_key(o, "thin", (thin[vi] - rest[vi]) * k_)
        objs.append(o)
    return objs

# ---- the sky's brush strokes, one by one ("the blocks of colour") ----
import sn_strokes as sk
_vv, _uu = np.mgrid[0:IH, 0:IW]
sky_mask = (((_vv + 0.5) / IH) < hz((_uu + 0.5) / IW) - 0.006) & (holem < 0.5)
SK_PARAMS = dict(sa=46.0, sb=13.0, mc=0.085, iters=7)
stroke_label, n_strokes = sk.segment(img, FLOW_X, FLOW_Y, sky_mask, **SK_PARAMS)
SD = sk.describe(stroke_label, n_strokes, img)
print("STROKES", n_strokes, "kept", int(SD["keep"].sum()), "median px", float(np.median(SD["count"][SD["keep"]])))
if "nopreview" not in ARGS:      # the parse, drawn over the painting, to check by eye
    save(np.dstack([sk.overlay(img, stroke_label), np.ones((IH, IW), np.float32)]), os.path.join(PREVIEWS, "starry-night-world_13_strokes-parsed.png"))

# Each stroke becomes its own piece of the canvas: a flat shape cut to the stroke's outline, carrying
# the paint under it, a metre or so in front of the canvas and stacked so that touching strokes never
# share a level (lighter paint on top). At rest every piece lies exactly on the paint it was cut from,
# so the still sky is the painting, untouched.
SWAY_T1, SWAY_T2 = 6.0, 12.0
ids = np.where(SD["keep"])[0]; n_p = len(ids)
layer = sk.stack_order(SD)[ids]
pcu = (SD["cx"][ids] + 0.5) / IW; pcv = (SD["cy"][ids] + 0.5) / IH
VU = np.concatenate([pcu[:, None], (SD["px"][ids] + 0.5) / IW], 1); VV = np.concatenate([pcv[:, None], (SD["py"][ids] + 0.5) / IH], 1)
K_A = VU.shape[1] - 1
R_p = (899.0 + layer * 1.0)[:, None, None]
rest = ray(VU, VV) * R_p
b_ = (np.arange(n_p) * (K_A + 1))[:, None]; kk_ = np.arange(K_A)[None, :]
pf = np.stack([b_ + 0 * kk_, b_ + 1 + kk_, b_ + 1 + (kk_ + 1) % K_A], -1).reshape(-1, 3)
_fu = np.where(VU < _e, 2 * _e - VU, np.where(VU > 1 - _e, 2 * (1 - _e) - VU, VU)); _fv = np.where(VV < _e, 2 * _e - VV, VV)
me = build_mesh("sky_strokes", rest.reshape(-1, 3), pf, uvs=sky_uv(_fu, _fv).reshape(-1, 2), mats=[M_SKY])
strokes_obj = new_obj("hs_sky_strokes", me, L_SKY, loc=tuple(C), sound="sky")
print("STROKE pieces", n_p, "levels", int(layer.max()) + 1)

# How the sky moves in the wind. Every stroke moves as one block, and all of them answer the same slow
# fields, so the sky sways as a whole rather than each stroke doing its own thing:
#   a gust that crosses the sky from left to right every SWAY_T1 seconds (strokes ride it in small loops,
#   like weed in a swell, sliding more readily along their length than sideways);
#   the two great swirls carried round in a small circle, the middle leading and the rim following;
#   over SWAY_T2 seconds, a long slow lift and fall of the bands, and each swirl, star and the moon
#   turning a few degrees one way and back.
# Everything is a sum of two sine waves, so four shapes (two per rhythm) describe all of it.
_x = pcu * ASPECT; _y = -pcv
_ax = SD["th"][ids]; _tx, _ty = np.cos(_ax), -np.sin(_ax)                  # the stroke's long axis, y up
_kap = 1.0 - 0.5 * np.clip((SD["s_a"][ids] / SD["s_b"][ids] - 1.2) / 1.8, 0, 1)
def respond(v):
    al = v[:, 0] * _tx + v[:, 1] * _ty; ac = -v[:, 0] * _ty + v[:, 1] * _tx
    return np.stack([al * _tx - _kap * ac * _ty, al * _ty + _kap * ac * _tx], 1)
# x, y, radius, turning (+1 anticlockwise), circle carried round, twist in radians, where in its cycle
SWIRLS = [(cu(0.47) * ASPECT, -cv(0.36), 0.20, -1.0, 0.0120, 0.125, 0.4), (cu(0.675) * ASPECT, -cv(0.475), 0.12, 1.0, 0.0100, 0.15, 2.6)]
STAR_SWAY = [(cu(u) * ASPECT, -cv(v), rad * ASPECT, 0.11 * (1 if i % 2 else -1), float(rng.uniform(0, 2 * math.pi))) for i, (suf, u, v, rad) in enumerate(STARS)]
STAR_SWAY.append((cu(MOON[0]) * ASPECT, -cv(MOON[1]), MOON[2] * ASPECT, 0.06, float(rng.uniform(0, 2 * math.pi))))
_two = 2 * math.pi
g1 = np.array([1.0, 0.12]); g1 /= np.linalg.norm(g1); g1p = np.array([-g1[1], g1[0]])
ph1 = _two * (_x + 0.25 * _y) / 0.55
_w = sum(np.exp(-(np.hypot(_x - q_[0], _y - q_[1]) / q_[2]) ** 2) for q_ in SWIRLS)
aW = (0.0095 * (1 - 0.8 * np.clip(_w, 0, 1)))[:, None]
A1 = respond(aW * (g1[None] * np.cos(ph1)[:, None] - 0.6 * g1p[None] * np.sin(ph1)[:, None]))
B1 = respond(aW * (g1[None] * np.sin(ph1)[:, None] + 0.6 * g1p[None] * np.cos(ph1)[:, None]))
g2 = np.array([0.35, 1.0]); g2 /= np.linalg.norm(g2)
ph2 = _two * (_x - 0.2 * _y) / 1.5
A2 = respond(0.0056 * g2[None] * np.cos(ph2)[:, None]); B2 = respond(0.0056 * g2[None] * np.sin(ph2)[:, None])
for sx_, sy_, ri_, rot_, orb_, tw_, psi_ in SWIRLS:
    dx_, dy_ = _x - sx_, _y - sy_; r_ = np.hypot(dx_, dy_) + 1e-6
    w_ = (orb_ * np.exp(-(r_ / ri_) ** 2))[:, None]; lag_ = 2.0 * r_ / ri_ + psi_
    A1 += w_ * np.stack([np.cos(lag_), -rot_ * np.sin(lag_)], 1); B1 += w_ * np.stack([np.sin(lag_), rot_ * np.cos(lag_)], 1)
    m_ = (tw_ * r_ * np.exp(-(r_ / ri_) ** 2))[:, None]; th_ = np.stack([-dy_ / r_, dx_ / r_], 1); q_ = 2.2 * r_ / ri_ + psi_
    A2 += m_ * th_ * np.cos(q_)[:, None]; B2 += m_ * th_ * np.sin(q_)[:, None]
for sx_, sy_, disc_, tw_, psi_ in STAR_SWAY:
    dx_, dy_ = _x - sx_, _y - sy_; r_ = np.hypot(dx_, dy_) + 1e-6
    m_ = (tw_ * r_ * np.exp(-(r_ / (1.8 * disc_)) ** 2))[:, None]; th_ = np.stack([-dy_ / r_, dx_ / r_], 1)
    A2 += m_ * th_ * math.cos(psi_); B2 += m_ * th_ * math.sin(psi_)
# each stroke its own block: a little more or less than its neighbours, a little early or late
_sc = rng.uniform(0.8, 1.25, (n_p, 1))
def late(A, B, sd):
    d = rng.normal(0, sd, n_p)[:, None]
    return (A * np.cos(d) - B * np.sin(d)) * _sc, (A * np.sin(d) + B * np.cos(d)) * _sc
A1, B1 = late(A1, B1, 0.30); A2, B2 = late(A2, B2, 0.20)
def lift(Vp): return (ray(VU + Vp[:, 0:1] / ASPECT, VV - Vp[:, 1:2]) * R_p - rest).reshape(-1, 3)
for nm_, Vp_ in (("w1a", A1), ("w1b", B1), ("w2a", A2), ("w2b", B2)): add_key(strokes_obj, nm_, lift(Vp_))
_tt = np.linspace(0, SWAY_T2, 97)[:, None, None]
_d = A1[None] * np.cos(_two * _tt / SWAY_T1) + B1[None] * np.sin(_two * _tt / SWAY_T1) + A2[None] * np.cos(_two * _tt / SWAY_T2) + B2[None] * np.sin(_two * _tt / SWAY_T2)
_far = np.hypot(_d[..., 0], _d[..., 1]).max(axis=0)
print("SWAY furthest any stroke moves from rest, %% of the painting's height: median %.2f, largest %.2f" % (100 * np.median(_far), 100 * _far.max()))

gust_objs = ribbon_objects("sky_gust", 3, *ribbons(420, 18, 9, 0.008, (0.026, 0.040), R_RIBBON), collapsed=True, radii=[750, 735, 720])

# The sky beyond the frame: long ribbons of Van Gogh's own brushwork. Each is real paint lifted from a
# star-free run of strokes in the canvas, chosen to match the colour the sky has at that place, laid
# along a slow current and feathered into its neighbours. They stand at four depths.
KS, HS = 8, 0.045
su = rng.uniform(0.02, 0.98, 6000); sv = rng.uniform(0.02, 0.74, 6000)
SU, SV = trace(su, sv, KS // 2, KS - KS // 2, HS)
ok = ((SU > 0.01) & (SU < 0.99) & (SV > 0.01) & (SV < hz(np.clip(SU, 0, 1)) - 0.03) & (sample(hole, SU, SV) < 0.2)).all(axis=1)
for su_, sv_, rad_ in [(cu(q_[1]), cv(q_[2]), q_[3] * ASPECT) for q_ in STARS] + [(cu(MOON[0]), cv(MOON[1]), MOON[2] * ASPECT * 0.85)]:
    ok &= (np.hypot((SU - su_) * ASPECT, SV - sv_) > rad_ * 1.2).all(axis=1)
SU, SV = SU[ok], SV[ok]
plate_b4 = blur(plate, 4)
src_col = sample(plate_b4, SU, SV).mean(axis=1)
n = 3000
az = np.radians(rng.uniform(-168, 168, n)); el = np.arcsin(rng.uniform(math.sin(math.radians(-9)), math.sin(math.radians(86)), n))
Dd = np.stack([np.sin(az) * np.cos(el), np.cos(az) * np.cos(el), np.sin(el)], 1)
gu, gv = ext_map(Dd)
keep = ~((gu > 0.05) & (gu < 0.95) & (gv > 0.06) & (gv < 1.0))
gu, gv = gu[keep], gv[keep]; n = len(gu)
def cur(x, y): return 0.45 * np.sin(1.1 * x + 0.8 * np.sin(1.7 * y)) + 0.30 * np.sin(2.1 * y + 0.6 * x)
def gtrace(sign):
    x, y = gu * ASPECT, -gv; out = []
    for _ in range(KS // 2):
        a_ = cur(x, y); x = x + sign * np.cos(a_) * HS; y = y + sign * np.sin(a_) * HS; out.append((x, y))
    return out
gb = gtrace(-1)[::-1]; gf = gtrace(1)
GX = np.stack([p_[0] for p_ in gb] + [gu * ASPECT] + [p_[0] for p_ in gf], 1); GY = np.stack([p_[1] for p_ in gb] + [-gv] + [p_[1] for p_ in gf], 1)
target = sky_out(gu, gv)
cand = rng.integers(0, len(SU), (n, 80))
pick = cand[np.arange(n), np.argmin(((src_col[cand] - target[:, None, :]) ** 2).sum(axis=2) + rng.uniform(0, 0.004, (n, 80)), axis=1)]
PU, PV = SU[pick], SV[pick]
def nrm2(x, y):
    tx = np.gradient(x, axis=1); ty = np.gradient(y, axis=1); tl = np.hypot(tx, ty) + 1e-9
    return -ty / tl, tx / tl
gnx, gny = nrm2(GX, GY); snx, sny = nrm2(PU * ASPECT, -PV)
w = rng.uniform(0.12, 0.18, n)[:, None, None]
offs = np.array([-0.5, -0.18, 0.18, 0.5])[None, None, :]; aj = np.array([0.0, 1.0, 1.0, 0.0])
flip = np.where(rng.uniform(0, 1, n) < 0.5, -1.0, 1.0)[:, None, None]
gxx = GX[:, :, None] + gnx[:, :, None] * offs * w; gyy = GY[:, :, None] + gny[:, :, None] * offs * w
sxx = PU[:, :, None] * ASPECT + snx[:, :, None] * offs * w * flip; syy = -PV[:, :, None] + sny[:, :, None] * offs * w * flip
gdir = inv_map(gxx / ASPECT, -gyy).reshape(-1, 3)
suv = sky_uv(sxx / ASPECT, -syy).reshape(-1, 2)
kk = np.arange(KS + 1); ak = np.clip(np.minimum(kk, KS - kk) / 2.0, 0, 1); ak = ak * ak * (3 - 2 * ak)
_vu = gxx / ASPECT; _vv = -gyy
_outd = np.maximum(np.maximum(-_vu, _vu - 1) * ASPECT, -_vv)          # how far outside the painting's frame
_ed = np.clip((_outd + 0.01) / 0.05, 0, 1); _ed = np.where(_vv > 0.99, 1.0, _ed)
salpha = (ak[None, :, None] * aj[None, None, :] * _ed).reshape(-1)
base = (np.arange(n) * (KS + 1) * 4)[:, None, None] + (kk[:-1] * 4)[None, :, None] + np.arange(3)[None, None, :]
sf = np.stack([base, base + 4, base + 5, base + 1], -1).reshape(-1, 4)
O_SURR = C + Fv * 1450
surround_rigs = []
sg = rng.integers(0, 4, n); per = (KS + 1) * 4; fper = KS * 3
for g, Rg in enumerate([928, 896, 862, 828]):
    ids = np.where(sg == g)[0]
    vi = (ids[:, None] * per + np.arange(per)[None, :]).ravel()
    re = np.full(len(gdir), -1); re[vi] = np.arange(len(vi))
    ff = re[sf[(ids[:, None] * fper + np.arange(fper)[None, :]).ravel()]]
    me = build_mesh(f"sky_surround_{g}", gdir[vi] * Rg + C - O_SURR, ff, cols=np.c_[np.ones((len(vi), 3)), salpha[vi]], uvs=suv[vi], mats=[M_SKY_SOFT])
    rig_ = new_obj(f"rig_sway_surround_{g}", parent=L_SKY, loc=tuple(C)); surround_rigs.append(rig_)
    new_obj(f"hs_sky_surround_{g}", me, rig_, loc=tuple(O_SURR - C), sound="sky")
print("SURROUND ribbons", n, "sources", len(SU))

# Where the tree was: ribbons of real sky brushwork over the gap, following the strokes either side.
KP, HP = 8, 0.02
pu = rng.uniform(0.02, 0.98, 9000); pv = rng.uniform(0.02, 0.74, 9000)
QU, QV = trace(pu, pv, KP // 2, KP - KP // 2, HP)
ok = ((QU > 0.01) & (QU < 0.99) & (QV > 0.01) & (QV < hz(np.clip(QU, 0, 1)) - 0.03) & (sample(holem, QU, QV) < 0.5)).all(axis=1)
for su_, sv_, rad_ in [(cu(q_[1]), cv(q_[2]), q_[3] * ASPECT) for q_ in STARS] + [(cu(MOON[0]), cv(MOON[1]), MOON[2] * ASPECT * 0.85)]:
    ok &= (np.hypot((QU - su_) * ASPECT, QV - sv_) > rad_ * 1.2).all(axis=1)
QU, QV = QU[ok], QV[ok]; q_col = sample(plate_b4, QU, QV).mean(axis=1)
# stroke direction carried across the gap from both sides
_ok = 1 - holem; _c2 = FLOW_X * FLOW_X - FLOW_Y * FLOW_Y; _s2 = 2 * FLOW_X * FLOW_Y
_th2 = 0.5 * np.arctan2(blur(_s2 * _ok, 40), blur(_c2 * _ok, 40))
GFX, GFY = np.cos(_th2), np.sin(_th2)
cand_u = rng.uniform(0, 1, 60000); cand_v = rng.uniform(0, 0.8, 60000)
inh = (sample(holem, cand_u, cand_v) > 0.5) & (cand_v < hz(cand_u) + 0.03)
hu, hv = cand_u[inh][:900], cand_v[inh][:900]; n = len(hu)
def htrace(sign):
    x, y = hu.copy(), hv.copy(); out = []
    dx, dy = sample(GFX, x, y), sample(GFY, x, y); f0 = np.where(dx < 0, -1.0, 1.0) * sign; dx, dy = dx * f0, dy * f0
    for _ in range(KP // 2):
        x = x + dx * HP / ASPECT; y = y - dy * HP; out.append((x, y))
        nx_, ny_ = sample(GFX, x, y), sample(GFY, x, y); f_ = np.where(nx_ * dx + ny_ * dy < 0, -1.0, 1.0); dx, dy = nx_ * f_, ny_ * f_
    return out
hb = htrace(-1)[::-1]; hf = htrace(1)
HU = np.stack([p_[0] for p_ in hb] + [hu] + [p_[0] for p_ in hf], 1); HV = np.stack([p_[1] for p_ in hb] + [hv] + [p_[1] for p_ in hf], 1)
h_target = sample(fill_b, hu, hv)
cand = rng.integers(0, len(QU), (n, 120))
pick = cand[np.arange(n), np.argmin(((q_col[cand] - h_target[:, None, :]) ** 2).sum(axis=2) + rng.uniform(0, 0.002, (n, 120)), axis=1)]
PU2, PV2 = QU[pick], QV[pick]
hnx, hny = nrm2(HU * ASPECT, -HV); qnx, qny = nrm2(PU2 * ASPECT, -PV2)
w = rng.uniform(0.035, 0.055, n)[:, None, None]
hxx = HU[:, :, None] * ASPECT + hnx[:, :, None] * offs * w; hyy = -HV[:, :, None] + hny[:, :, None] * offs * w
qxx = PU2[:, :, None] * ASPECT + qnx[:, :, None] * offs * w; qyy = -PV2[:, :, None] + qny[:, :, None] * offs * w
hpos = (ray(hxx / ASPECT, -hyy) * 895.0).reshape(-1, 3)
kk = np.arange(KP + 1); ak = np.clip(np.minimum(kk, KP - kk) / 2.0, 0, 1); ak = ak * ak * (3 - 2 * ak)
halpha = (ak[None, :, None] * aj[None, None, :] * np.clip(sample(blur(holem, 16), hxx / ASPECT, -hyy) * 3.0, 0, 1)).reshape(-1)
base = (np.arange(n) * (KP + 1) * 4)[:, None, None] + (kk[:-1] * 4)[None, :, None] + np.arange(3)[None, None, :]
hfc = np.stack([base, base + 4, base + 5, base + 1], -1).reshape(-1, 4)
O_PATCH = C + Fv * 1250
me = build_mesh("sky_patch", hpos + C - O_PATCH, hfc, cols=np.c_[np.ones((len(hpos), 3)), halpha], uvs=sky_uv(qxx / ASPECT, -qyy).reshape(-1, 2), mats=[M_SKY_SOFT])
new_obj("hs_sky_patch", me, L_SKY, loc=tuple(O_PATCH), sound="sky")
print("PATCH ribbons", n, "sources", len(QU))

# the stars and the moon: the painted discs, lifted a little so they can swell with the music
def dome_frame(nu, nv, radius):
    d = ray(nu, nv); P_ = C + d * radius
    e = 1e-3
    du = (C + ray(nu + e, nv) * radius - P_) / (e * ASPECT)
    s = float(np.linalg.norm(du))
    X = norm(du); Z = -d; Y = norm(np.cross(Z, X)); X = np.cross(Y, Z)
    M = np.eye(4); M[:3, 0] = X; M[:3, 1] = Y; M[:3, 2] = Z; M[:3, 3] = P_
    return M, s
feats = [("stars", suf, cu(u), cv(v), rad * ASPECT, i) for i, (suf, u, v, rad) in enumerate(STARS)]
feats.append(("moon", "", cu(MOON[0]), cv(MOON[1]), MOON[2] * ASPECT, 11))
star_rigs = []; star_sway = []
for di, (kind, nm, nu, nv, core, cell_) in enumerate(feats):
    M, s = dome_frame(nu, nv, (640 if kind == "moon" else 700 - di * 4))
    label = kind + (("_" + nm) if nm else "")
    vroot = new_obj("vortex_" + label, parent=L_SKY, matrix=Matrix(M.tolist()))
    r_sway = new_obj("rig_sway_" + label, parent=vroot); star_sway.append((r_sway, STAR_SWAY[di][3], STAR_SWAY[di][4]))
    r_react = new_obj("rig_react_" + label, parent=r_sway)
    r_tap = new_obj("rig_tap_" + label, parent=r_react)
    r_idle = new_obj("rig_idle_" + label, parent=r_tap)
    hr = core * s * W0 / HW; cxi, cyi = cell_ % 4, cell_ // 4
    u0, u1, v1, v0 = cxi / 4, (cxi + 1) / 4, 1 - cyi / 3, 1 - (cyi + 1) / 3
    Vq = [[-hr, -hr, 0.0], [hr, -hr, 0.0], [hr, hr, 0.0], [-hr, hr, 0.0]]
    new_obj("hs_" + label, build_mesh("core_" + label, Vq, [[0, 1, 2, 3]], cols=np.ones((4, 4)), uvs=[[u0, v0], [u1, v0], [u1, v1], [u0, v1]], mats=[M_STARS]), r_idle, sound=kind)
    star_rigs.append((kind, label, r_react, r_tap, r_idle, nu))
rng = rng_world

# ------------------------------------------------------------------ hills
def ridge(name, dist, top_nv, front_w, back_w, min_h, clamp_village):
    nus = np.arange(-2.5, 3.5001, 0.0125)
    phi_h = math.atan(TW)
    V, UV, cols_n = [], [], len(nus)
    ts = [0, 0.06, 0.16, 0.3, 0.46, 0.62, 0.8, 1.0]
    rows = [("b", 1.0), ("b", 0.5)] + [("f", t) for t in ts]
    for nu in nus:
        nin = float(reflect01(nu)); nvt = float(top_nv(nin))
        d = ray(nin, nvt); az_in = math.atan2(d[0], d[1]); tan_el = d[2] / math.hypot(d[0], d[1])
        if 0 <= nu <= 1: az = az_in
        else:
            edge = 0.0 if nu < 0 else 1.0
            de = ray(edge, float(top_nv(edge))); az = math.atan2(de[0], de[1]) + (nu - edge) * 2 * phi_h
        htop = max(C[2] + dist * tan_el, min_h)
        for kind, t in rows:
            if kind == "b": dd, z = dist + back_w * t, htop * (1 - t) * 0.9
            else: dd, z = dist - front_w * t, htop * (1 - t ** 1.5)
            g = float(ground_h(math.sin(az) * dd, math.cos(az) * dd))
            z = max(z, 0) + (g if kind == "f" else 0) * (t if kind == "f" else 0)
            V.append([math.sin(az) * dd, math.cos(az) * dd, z])
            pin = np.array([math.sin(az_in) * dd, math.cos(az_in) * dd, z])
            _, nvp, _ = project(pin)
            lo = (float(vt(nin)) - 0.012) if clamp_village else min(0.97, float(vt(nin)) + 0.05)
            nvp = (nvt + (max(lo, nvt + 0.03) - nvt) * t) if kind == "f" else nvt
            UV.append([nu, 1 - nvp])
    nr = len(rows)
    F = [[i * nr + j, (i + 1) * nr + j, (i + 1) * nr + j + 1, i * nr + j + 1] for i in range(cols_n - 1) for j in range(nr - 1)]
    o = new_obj(name, build_mesh(name, V, F, uvs=UV, mats=[M_HILLS]), L_HILLS)
    # dark contour along the crest, as in the reference
    Vn = np.asarray(V).reshape(cols_n, nr, 3); top = Vn[:, 2]
    w = dist * 0.0026
    ov = np.concatenate([top + [0, 0, -w * 0.3], top + [0, 0, w]]); ov[:, :2] *= (1 - 1.5 / dist)
    of = [[i, i + 1, cols_n + i + 1, cols_n + i] for i in range(cols_n - 1)]
    new_obj(name + "_contour", build_mesh(name + "_contour", ov, of, mats=[M_OUTLINE]), o)
    return o

M_OUTLINE2 = M_OUTLINE
ridge("hills_far", 390.0, hz, 120.0, 90.0, 16.0, True)
ridge("hills_near", 255.0, lambda nu: 0.45 * hz(nu) + 0.55 * vt(nu) + 0.012 * np.sin(nu * 23), 80.0, 50.0, 6.0, False)

# ground: tiled with the painting's own dark blue village ground, tinted by where it lies
gx = np.linspace(-460, 460, 116); gy = np.linspace(-460, 460, 116)
GX, GY = np.meshgrid(gx, gy)
GP = np.stack([GX, GY, ground_h(GX, GY)], -1).reshape(-1, 3)
nu_, nv_, z_ = project(GP)
nu_r = reflect01(np.where(z_ > 1, nu_, 0.5 + np.arctan2(GP[:, 0], GP[:, 1]) / (2 * math.atan(TW))))
nv_r = np.clip(np.where(z_ > 1, nv_, 0.9), vt(nu_r) + 0.04, 0.985)
gtint = np.clip(sample(plate_bb, nu_r, nv_r) / np.maximum(GROUND_MEAN, 0.05), 0.6, 1.45)
gf = [[j * 116 + i, j * 116 + i + 1, (j + 1) * 116 + i + 1, (j + 1) * 116 + i] for j in range(115) for i in range(115)]
new_obj("ground", build_mesh("ground", GP, gf, cols=np.c_[lin(gtint * 0.9), np.ones(len(GP))], uvs=GP[:, :2] / np.array([34.0, 21.0]), mats=[M_GROUND]), L_VILLAGE)

# where the painting shows the valley, lay the painting itself on the ground (exact from the painting's viewpoint)
PN_U, PN_V = 80, 34
pu = np.linspace(-0.04, 1.04, PN_U + 1); pv = np.linspace(0.775, 1.06, PN_V + 1)
PU, PV = np.meshgrid(pu, pv)
PG = ground_hit(PU.ravel(), PV.ravel()); PG[:, 2] += 0.18
pf = [[j * (PN_U + 1) + i + 1, j * (PN_U + 1) + i, (j + 1) * (PN_U + 1) + i, (j + 1) * (PN_U + 1) + i + 1] for j in range(PN_V) for i in range(PN_U)]
new_obj("ground_painted", build_mesh("ground_painted", PG, pf, cols=np.ones((len(PG), 4)), uvs=np.stack([PU.ravel(), 1 - (PV.ravel() - LOW_V) / (1 - LOW_V)], 1), mats=[M_PLATE]), L_VILLAGE)

# ------------------------------------------------------------------ village
hproj = Geo(M_PLATE, shading=0.10)       # houses inside the painting's frame wear the painting itself
hfar = Geo(M_VILLAGE, shading=0.12)      # ... and their far sides, unseen from the painting's viewpoint, use the atlas
houses = Geo(M_VILLAGE, edges=(0.26, 0.46)); windows = Geo(); glows = [[] for _ in range(6)]
spire_nu, spire_tip_nv, spire_base_nv = cu(0.5665), cv(0.627), cv(0.885)
church_p = ground_hit(spire_nu, spire_base_nv)
placed = [church_p[:2]]

def free(p, r=9.5):
    return all(np.hypot(*(p[:2] - q)) > r for q in placed)

sites = []
for _ in range(4000):
    nu, nv = rng.uniform(0.34, 1.02), rng.uniform(0.80, 0.995)
    p = ground_hit(nu, nv)
    if free(p) and len(sites) < 46:
        sites.append((p, nu, nv)); placed.append(p[:2])
N_FRAME = len(sites)

WIN = np.array([1.0, 0.86, 0.40])
def add_windows(P, w, d, h, n, toward):
    """Lit windows on the wall that faces the viewer."""
    lst = []
    for k in range(n):
        side = toward
        x = rng.uniform(-w / 2 + 0.9, w / 2 - 0.9)
        z = rng.uniform(1.0, max(1.2, h - 1.5))
        yy = (-d / 2 - 0.05) if side < 0 else (d / 2 + 0.05)
        a, b = 0.34, 0.5
        q = [P(x - a, yy, z), P(x + a, yy, z), P(x + a, yy, z + 2 * b), P(x - a, yy, z + 2 * b)]
        if side > 0: q = q[::-1]
        windows.face(q, np.array([0.86, 0.52, 0.13]), shade=False)                 # orange surround, as painted
        ctr = np.mean(q, axis=0); qi = [ctr + (np.asarray(p_) - ctr) * 0.62 + (np.asarray(P(x, yy * 1.02, z + b)) - np.asarray(P(x, yy, z + b))) for p_ in q]
        windows.face(qi, WIN, shade=False)
        lst.append((np.mean(q, axis=0), np.asarray(P(x, yy * 1.05, z + b)) - np.asarray(P(x, yy, z + b))))
    return lst

for i, (p, nu, nv) in enumerate(sites):
    w, d, h = rng.uniform(5.0, 8.5), rng.uniform(5.5, 10.0), rng.uniform(2.8, 4.6)
    yaw = rng.choice([0, math.pi / 2]) + rng.normal(0, 0.22)
    wc = int(rng.choice([3, 4, 5], p=[0.30, 0.22, 0.48])); rc = int(rng.choice([0, 1, 2, 3], p=[0.30, 0.30, 0.25, 0.15]))
    tint = np.ones(3) * rng.uniform(0.86, 1.06)
    walls, P = box_faces(p, w, d, h, yaw)
    rh = rng.uniform(1.6, 2.8)
    rf = gable_roof(P, w, d, h, rh)
    if i < N_FRAME:
        for f_, kind_ in [(f_, "w") for f_ in walls] + [(f_, "r") for f_ in rf[:2]] + [(f_, "g") for f_ in rf[2:]]:
            if faces_camera(f_): hproj.face(f_, np.ones(3), uv=puv(f_))
            else: hfar.face(f_, tint, uv=(tuv if kind_ == "g" else quv)(cell_rect(rc if kind_ == "r" else wc)))
        continue
    houses.solid(walls, tint, p + [0, 0, h / 2], uvs=[quv(cell_rect(wc)) for _ in walls])
    houses.solid(rf, tint, p + [0, 0, h + rh / 2], grow=0.2, uvs=[quv(cell_rect(rc)), quv(cell_rect(rc)), tuv(cell_rect(wc)), tuv(cell_rect(wc))])
    if rng.uniform() < 0.62:
        to_cam = C[:2] - p[:2]
        fwd = np.array([-math.sin(yaw), math.cos(yaw)])
        for (cen, nrm) in add_windows(P, w, d, h, int(rng.integers(1, 3)), 1 if fwd @ to_cam > 0 else -1):
            glows[i % 6].append((cen, norm(nrm)))

# church: nave to the left of the tower, tall spire, as in the painting
cd = math.hypot(*(church_p[:2] - C[:2]))
dtip = ray(spire_nu, spire_tip_nv)
spire_top = C[2] + cd * dtip[2] / math.hypot(dtip[0], dtip[1])
church = Geo(M_PAINTING, shading=0.10)        # the church wears the painted church
nave_c = church_p + np.array([-6.5, 1.0, 0])
walls, P = box_faces(nave_c, 11.0, 7.0, 5.5, 0.0)
for f_ in walls:
    (church.face(f_, np.ones(3), uv=puv(f_)) if faces_camera(f_) else hfar.face(f_, np.ones(3), uv=quv(cell_rect(4, (0.7, 0.98)))))
cs_ = [[P(-5.9, -3.9, 5.5), P(5.9, -3.9, 5.5), P(5.9, 0, 9.2), P(-5.9, 0, 9.2)], [P(5.9, 3.9, 5.5), P(-5.9, 3.9, 5.5), P(-5.9, 0, 9.2), P(5.9, 0, 9.2)],
       [P(-5.9, 3.9, 5.5), P(-5.9, -3.9, 5.5), P(-5.9, 0, 9.2)], [P(5.9, -3.9, 5.5), P(5.9, 3.9, 5.5), P(5.9, 0, 9.2)]]
for k_, f_ in enumerate(cs_):
    (church.face(f_, np.ones(3), uv=puv(f_)) if faces_camera(f_) else hfar.face(f_, np.ones(3), uv=(quv if k_ < 2 else tuv)(cell_rect(1 if k_ < 2 else 4))))
hs_village = houses.objects("hs_village", L_VILLAGE, sound="village")
hproj.objects("hs_village_painted", hs_village, sound="village")
hfar.objects("village_far_sides", hs_village)
church.objects("hs_village_church", hs_village, sound="village")
# glow on the windows Van Gogh actually lit
for k_, it in sorted(json.load(open(os.path.join(sc.BUILD, "layout.json")))["items"].items()):
    if not k_.startswith("window_"): continue
    b_ = it["box"]; wu, wv = (b_[0] + b_[2]) / 2, (b_[1] + b_[3]) / 2
    d_ = ray(wu, wv); t_ = (0.9 - C[2]) / d_[2]
    glows[ord(k_[-1]) % 6].append((C + d_ * t_ * 0.93, norm(-d_ * np.array([1, 1, 0]))))
windows.objects("village_windows", hs_village)

steeple = Geo(M_PAINTING, shading=0.10); steeple_back = Geo(M_VILLAGE, shading=0.12)
th_ = (spire_top - church_p[2]) * 0.46
walls, P = box_faces(church_p, 2.6, 2.6, th_, 0.0)
for f_ in walls:
    (steeple.face(f_, np.ones(3), uv=puv(f_)) if faces_camera(f_) else steeple_back.face(f_, np.ones(3), uv=quv(cell_rect(4, (0.7, 0.98)))))
tip = P(0, 0, spire_top - church_p[2]); a = 1.3
sp = [[P(-a, -a, th_), P(a, -a, th_), tip], [P(a, -a, th_), P(a, a, th_), tip], [P(a, a, th_), P(-a, a, th_), tip], [P(-a, a, th_), P(-a, -a, th_), tip]]
for f_ in sp:
    (steeple.face(f_, np.ones(3), uv=puv(f_)) if faces_camera(f_, 0.12) else steeple_back.face(f_, np.ones(3) * 0.9, uv=tuv(cell_rect(4, (0.5, 0.8)))))
rig_react_steeple = new_obj("rig_react_steeple", parent=L_VILLAGE, loc=tuple(church_p))
bpy.context.view_layer.update()
hs_steeple = steeple.objects("hs_steeple", rig_react_steeple, sound="steeple", origin=church_p)
hs_steeple.location = (0, 0, 0)
sb_ = steeple_back.objects("steeple_far_side", hs_steeple, origin=church_p); sb_.location = (0, 0, 0)

# window glow: soft halos that can swell (morph 'bright')
glow_objs = []
for gi, lst in enumerate(glows):
    if not lst: continue
    V, F, UVs, Cs, Cen = [], [], [], [], []
    for (cen, nrm) in lst:
        side = norm(np.cross(nrm, [0, 0, 1.0])); up = np.array([0, 0, 1.0]); r = 1.15
        p0 = cen + nrm * 0.25
        q = [p0 - side * r - up * r, p0 + side * r - up * r, p0 + side * r + up * r, p0 - side * r + up * r]
        i = len(V); V.extend(q); F.append([i, i + 1, i + 2, i + 3]); UVs.extend([[0, 0], [1, 0], [1, 1], [0, 1]])
        Cs.extend([[*lin(WIN), 0.42]] * 4); Cen.extend([p0] * 4)
    o = new_obj(f"hs_village_glow_{'abcdef'[gi]}", build_mesh(f"village_glow_{gi}", V, F, cols=Cs, uvs=UVs, mats=[M_GLOW]), L_VILLAGE, sound="village")
    add_key(o, "bright", 0.9 * (np.asarray(V) - np.asarray(Cen)))
    glow_objs.append(o)

# trees: slim cypresses and round olive-like bushes
trees = Geo(M_VILLAGE)
def lathe(c, h, r, prof, cell, along, seg=9, rings=7, lean=0.0, tint=1.0):
    pts = []
    for j in range(rings + 1):
        t = j / rings; rr = r * prof(t)
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False) + j * 0.35
        pts.append(np.stack([c[0] + rr * np.cos(ang) + lean * t * t * h, c[1] + rr * np.sin(ang), np.full(seg, c[2] + t * h)], 1))
    fs, uvs = [], []
    for j in range(rings):
        for i in range(seg):
            fs.append([pts[j][i], pts[j][(i + 1) % seg], pts[j + 1][(i + 1) % seg], pts[j + 1][i]]); uvs.append(lathe_uv(cell, j, i, rings, seg, along))
    trees.solid(fs, np.ones(3) * tint * rng.uniform(0.9, 1.08), np.asarray(c) + [0, 0, h * 0.45], grow=0.18, uvs=uvs)

cyp_prof = lambda t: (1 - t) ** 0.7 * (0.5 + 0.5 * min(1.0, t * 7)) + 0.02
# bushes at the viewer's feet, bottom left of the painting
for (nu, nv) in ((0.07, 1.0), (-0.06, 0.98), (0.02, 1.08)):
    d = ray(nu, nv); p = C + d * (15.0 / math.hypot(d[0], d[1])); p[2] = ground_h(p[0], p[1]) - 0.4
    lathe(p, 3.4, 2.6, lambda t: math.sin(math.pi * min(1, t * 0.97 + 0.03)) ** 0.6, 6, False, seg=10, rings=6)
trees.objects("village_trees", L_VILLAGE)

# ------------------------------------------------------------------ the great cypress
dbase = ray(cu(0.285), 1.0); base_dist = 9.5
cb = C + dbase * (base_dist / math.hypot(dbase[0], dbase[1])); cb[2] = ground_h(cb[0], cb[1]) - 0.3
dt = ray(cu(0.199), cv(0.059))
CH = C[2] + base_dist * dt[2] / math.hypot(dt[0], dt[1]) - cb[2]
frame_w = 2 * TW * base_dist
main_dx = (cu(0.199) - cu(0.285)) * frame_w
LOBES = [(main_dx, 0.0, 1.00, 1.05, 0.3), (main_dx - 0.55, 0.35, 0.73, 0.62, 1.7), (0.05, -0.25, 0.47, 0.78, 2.9),
         (0.95, 0.05, 0.35, 0.95, 4.1), (main_dx - 0.9, -0.15, 0.34, 0.75, 5.2), (-0.35, 0.3, 0.26, 1.85, 0.9)]
cyp = Geo(M_VILLAGE); sP, sT, sN = [], [], []
def lobe_centre(ox, oy, h, ph, t):
    return np.array([ox * (0.25 + 0.75 * min(1, t * 1.6)) + 0.22 * t * math.sin(2 * math.pi * 0.9 * t + ph), oy, t * h])
def lobe_r(r0, t):
    return r0 * ((1 - t) ** 0.72) * (0.55 + 0.45 * min(1.0, t / 0.18)) + 0.015
for (ox, oy, hf, r0, ph) in LOBES:
    h = CH * hf; seg, rings = 10, 14
    pts = []
    for j in range(rings + 1):
        t = j / rings; cc_ = lobe_centre(ox, oy, h, ph, t); rr = lobe_r(r0, t)
        ang = np.linspace(0, 2 * math.pi, seg, endpoint=False) + t * 1.4
        pts.append(cb + cc_ + np.stack([rr * np.cos(ang), rr * 0.8 * np.sin(ang), np.zeros(seg)], 1))
    fs = [[pts[j][i], pts[j][(i + 1) % seg], pts[j + 1][(i + 1) % seg], pts[j + 1][i]] for j in range(rings) for i in range(seg)]
    cyp.solid(fs, np.ones(3) * 0.85, cb + [ox * 0.8, oy, h * 0.4], grow=0.12, uvs=[lathe_uv(7, j, i, rings, seg, True) for j in range(rings) for i in range(seg)])
    n = int(520 * hf * r0 / 0.8) + 90
    t = rng.uniform(0.02, 0.97, n) ** 1.15; ang = rng.uniform(0, 2 * math.pi, n)
    for k in range(n):
        cc_ = lobe_centre(ox, oy, h, ph, t[k]); c2 = lobe_centre(ox, oy, h, ph, min(1, t[k] + 0.03)); rr = lobe_r(r0, t[k]) * 1.04
        nrm = np.array([math.cos(ang[k]), 0.8 * math.sin(ang[k]), 0.25])
        sP.append(cb + cc_ + np.array([rr * math.cos(ang[k]), rr * 0.8 * math.sin(ang[k]), 0]) + norm(nrm) * 0.03)
        sT.append(norm(c2 - cc_) + 0.45 * np.array([-math.sin(ang[k]), math.cos(ang[k]), 0]) * math.sin(6 * t[k] + ph)); sN.append(nrm)
sP = np.asarray(sP); n = len(sP)
nu_, nv_, _ = project(sP)
cc = sample(img, np.clip(nu_, 0.14, 0.47), np.clip(nv_, 0.03, 0.99))
bad = (cc[:, 2] > np.maximum(cc[:, 0], cc[:, 1]) * 1.15 + 0.02) | (cc @ np.array([0.3, 0.59, 0.11]) > 0.30)
palette = np.array([[0.06, 0.16, 0.12], [0.10, 0.22, 0.14], [0.20, 0.13, 0.07], [0.04, 0.09, 0.08], [0.13, 0.27, 0.16]])
cc[bad] = palette[rng.integers(0, len(palette), int(bad.sum()))]
cc = np.clip(cc * rng.uniform(0.72, 1.12, (n, 1)), 0, 1)       # the painted cypress is dark: keep it so
v, f, uv, c, cen = stroke_quads(sP, np.asarray(sT), np.asarray(sN), rng.uniform(0.9, 2.0, n), rng.uniform(0.13, 0.24, n), cc)
rig_idle_cyp = new_obj("rig_idle_cypress", parent=L_FRONT, loc=tuple(cb))
bpy.context.view_layer.update()
rig_tap_cyp = new_obj("rig_tap_cypress", parent=rig_idle_cyp)
nb = len(cyp.v)
allv = np.concatenate([np.asarray(cyp.v), v]) - cb
allf = cyp.f + (f + nb).tolist()
allc = np.concatenate([np.asarray(cyp.c), c])
alluv = np.concatenate([np.asarray(cyp.uv), uv])
me = build_mesh("hs_cypress", allv, allf, cols=allc, uvs=alluv, mats=[M_VILLAGE, M_STROKE], mat_index=[0] * len(cyp.f) + [1] * len(f))
hs_cypress = new_obj("hs_cypress", me, rig_tap_cyp, sound="cypress")
cyp_outline = new_obj("cypress_outline", build_mesh("cypress_outline", np.asarray(cyp.ov) - cb, cyp.of, mats=[M_OUTLINE]), rig_tap_cyp)
for o in (hs_cypress, cyp_outline):
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    hn = np.clip(co[:, 2] / CH, 0, 1)
    d = np.zeros_like(co); d[:, 0] = 0.75 * hn ** 2; d[:, 1] = 0.2 * hn ** 2
    add_key(o, "sway", d)
    d = np.zeros_like(co); d[:, 0] = 0.10 * np.sin(2 * np.pi * 2.5 * hn) * np.sqrt(hn)
    add_key(o, "rustle", d)

# ------------------------------------------------------------------ camera, render settings
cam_data = bpy.data.cameras.new("cam_main")
cam_data.sensor_fit = 'VERTICAL'; cam_data.sensor_height = 24.0; cam_data.lens = 12.0 / TH
cam_data.clip_start = 0.5; cam_data.clip_end = 3000
cam = new_obj("cam_main", cam_data, root, loc=tuple(C))
cam.rotation_euler = (math.radians(90) + PITCH, 0, 0)
scene.camera = cam
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try: scene.render.engine = eng; break
    except TypeError: pass
scene.view_settings.view_transform = 'Standard'
w_ = bpy.data.worlds.new("w"); scene.world = w_; w_.use_nodes = True
w_.node_tree.nodes["Background"].inputs[0].default_value = (0.01, 0.014, 0.04, 1)
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92

def render(name, width=1500, aspect=ASPECT):
    scene.render.resolution_x = width; scene.render.resolution_y = int(round(width / aspect / 2) * 2)
    scene.render.resolution_percentage = 100
    scene.render.filepath = os.path.join(PREVIEWS, name)
    bpy.ops.render.render(write_still=True)

def look(pos, target, lens=None):
    cam.location = pos
    cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam_data.lens = lens or 12.0 / TH

if "nopreview" not in ARGS:
    render("starry-night-world_1_painting-view.jpg")
    look((0, 0, 14), (30, 100, 95), 18); render("starry-night-world_2_looking-up.jpg", aspect=16 / 9)
    look((22, 62, 9), (16, 130, 12), 20); render("starry-night-world_3_in-the-village.jpg", aspect=16 / 9)
    look((120, -60, 95), (0, 120, 20), 22); render("starry-night-world_4_from-above.jpg", aspect=16 / 9)
    cam.location = tuple(C); cam.rotation_euler = (math.radians(90) + PITCH, 0, 0); cam_data.lens = 12.0 / TH

# ------------------------------------------------------------------ animation
_actions = {}
def bake(clip, target, path, seconds, fn, step=2, index=None):
    owner = target.id_data
    if owner.animation_data is None: owner.animation_data_create()
    ad = owner.animation_data
    key = (owner.name, type(owner).__name__, clip)
    if key not in _actions: _actions[key] = (owner, bpy.data.actions.new(f"{clip}.{owner.name}"))
    ad.action = _actions[key][1]
    rest = getattr(target, path); rest = rest.copy() if hasattr(rest, "copy") else rest
    last = int(round(seconds * FPS))
    for f in list(range(0, last, step)) + [last]:
        setattr(target, path, fn(f / FPS)); target.keyframe_insert(path, frame=1 + f)
    setattr(target, path, rest); ad.action = None

def push_all():
    for (oname, tname, clip), (owner, act) in _actions.items():
        ad = owner.animation_data
        tr = ad.nla_tracks.new(); tr.name = clip
        st = tr.strips.new(clip, 1, act); st.name = clip; tr.mute = True
        ad.action = None
    _actions.clear()

uni = lambda s: (s, s, s)
TAU = 2 * math.pi
def pulse(t, peak):
    if t <= 0: return 0.0
    x = t / peak; return x * math.exp(1 - x)
def ended(fn, seconds, rest): return lambda t: rest if t >= seconds - 1e-6 else fn(t)

# intro: the painting assembles out of floating flecks of paint (play reversed to dissolve it)
INTRO = 6.0
for i, o in enumerate(gust_objs):
    def w(t, d=0.7 * i):
        x = min(1.0, max(0.0, (t - d) / (INTRO - 1.6)))
        return 1.7 * (1 - (x * x * (3 - 2 * x)))
    bake("intro", o.data.shape_keys.key_blocks["gust"], "value", INTRO, w, step=3)

# idle: twinkle, glow and a breath of wind in the cypress
T = 8.0
for i, (kind, label, r_react, r_tap, r_idle, nu) in enumerate(star_rigs):
    if kind == "sky": continue
    bake("idle", r_idle, "scale", T, lambda t, p=i * 1.9, n=1 + i % 2: uni(1 + 0.03 * math.sin(TAU * n * t / T + p)), step=6)
for i, o in enumerate(glow_objs):
    bake("idle", o.data.shape_keys.key_blocks["bright"], "value", T, lambda t, p=i * 1.1: 0.25 + 0.25 * math.sin(TAU * 2 * t / T + p), step=4)
bake("idle", rig_idle_cyp, "rotation_euler", T, lambda t: (0, math.radians(0.5) * math.sin(TAU * t / T), 0), step=6)

# react_* loops
T = 4.0
# (No react_sky: the sky answers its sound by swaying, which `flow` does all the time, and by the glow the
# app adds. The gust ribbons smear the paint, so they are kept for the moment of a click only.)
for i, (kind, label, r_react, r_tap, r_idle, nu) in enumerate(star_rigs):
    if kind == "stars":
        bake("react_stars", r_react, "scale", 2.0, lambda t, p=i * 1.3: uni(1 + 0.10 * (0.5 - 0.5 * math.cos(TAU * t / 2.0 + p))), step=3)
    elif kind == "moon":
        bake("react_moon", r_react, "scale", 4.0, lambda t: uni(1 + 0.07 * (0.5 - 0.5 * math.cos(TAU * t / 4.0))), step=4)
for o in (hs_cypress, cyp_outline):
    kb = o.data.shape_keys.key_blocks
    bake("react_cypress", kb["sway"], "value", 3.0, lambda t: 0.8 * math.sin(TAU * t / 3.0), step=3)
    bake("react_cypress", kb["rustle"], "value", 3.0, lambda t: math.sin(TAU * 2 * t / 3.0), step=3)
bake("react_steeple", rig_react_steeple, "rotation_euler", 1.5, lambda t: (0, math.radians(1.6) * math.sin(TAU * t / 1.5), 0), step=3)
for i, o in enumerate(glow_objs):
    bake("react_village", o.data.shape_keys.key_blocks["bright"], "value", 1.0, lambda t, p=i * 0.9: 0.5 - 0.5 * math.cos(TAU * t + p), step=2)

# tap_* one-shots, ending exactly at rest
T = 1.5
for i, o in enumerate(gust_objs):
    bake("tap_sky", o.data.shape_keys.key_blocks["gust"], "value", T, ended(lambda t, d=0.08 * i: 0.9 * pulse(t - d, 0.25), T, 0.0), step=2)
order_ = sorted([s for s in star_rigs if s[0] == "stars"], key=lambda s: s[5])
for i, (kind, label, r_react, r_tap, r_idle, nu) in enumerate(order_):
    bake("tap_stars", r_tap, "scale", 1.25, ended(lambda t, d=0.03 * i: uni(1 + 0.35 * pulse(t - d, 0.12)), 1.25, uni(1)), step=1)
for (kind, label, r_react, r_tap, r_idle, nu) in star_rigs:
    if kind == "moon":
        bake("tap_moon", r_tap, "scale", 1.25, ended(lambda t: uni(1 + 0.2 * pulse(t, 0.18)), 1.25, uni(1)), step=1)
bake("tap_steeple", hs_steeple, "rotation_euler", T, ended(lambda t: (0, math.radians(3.5) * math.exp(-3.2 * t) * math.sin(TAU * 2.5 * t), 0), T, (0, 0, 0)), step=1)
bake("tap_cypress", rig_tap_cyp, "rotation_euler", 1.5, ended(lambda t: (0, math.radians(2.2) * math.exp(-3.0 * t) * math.sin(TAU * 2.0 * t), 0), 1.5, (0, 0, 0)), step=1)
for i, o in enumerate(glow_objs):
    bake("tap_village", o.data.shape_keys.key_blocks["bright"], "value", 1.0, ended(lambda t, d=0.05 * i: 1.6 * pulse(t - d, 0.12), 1.0, 0.0), step=1)

# flow: the sky swaying in the wind (see "How the sky moves" above). One 12 s loop.
FLOW = SWAY_T2
W1_, W2_ = TAU / SWAY_T1, TAU / SWAY_T2
def surround_rot(g, t):
    sg_ = 1 if g % 2 == 0 else -1
    return (math.radians(0.22) * math.sin(W2_ * t + g * 1.7), 0.0, sg_ * math.radians(0.5) * math.sin(W1_ * t + g * 1.3))
_kb = strokes_obj.data.shape_keys.key_blocks
bake("flow", _kb["w1a"], "value", FLOW, lambda t: math.cos(W1_ * t), step=3)
bake("flow", _kb["w1b"], "value", FLOW, lambda t: math.sin(W1_ * t), step=3)
bake("flow", _kb["w2a"], "value", FLOW, lambda t: math.cos(W2_ * t), step=3)
bake("flow", _kb["w2b"], "value", FLOW, lambda t: math.sin(W2_ * t), step=3)
for rig_, th_, psi_ in star_sway:
    bake("flow", rig_, "rotation_euler", FLOW, lambda t, th_=th_, psi_=psi_: (0.0, 0.0, th_ * math.cos(W2_ * t - psi_)), step=6)
for g_, rig_ in enumerate(surround_rigs):
    bake("flow", rig_, "rotation_euler", FLOW, lambda t, g_=g_: surround_rot(g_, t), step=6)

push_all()
scene.frame_set(1)
scene.render.resolution_x = 1600; scene.render.resolution_y = int(round(1600 / ASPECT))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, "starry-night.glb"), export_format='GLB', export_yup=True, export_extras=True,
    export_cameras=True, export_image_format='WEBP', export_image_quality=88,
    export_vertex_color='ACTIVE', export_all_vertex_colors=False,
    export_morph=True, export_morph_normal=False, export_normals=False,
    export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=False,
    export_anim_slide_to_zero=True, export_frame_range=False, export_optimize_animation_size=False)
# The exporter writes shape-key clips with their weights frozen; put the real motion back.
import glb_weights
glb_weights.fix(os.path.join(OUT, "starry-night.glb"), FPS)
print("EXPORT_OK")

scene.frame_start, scene.frame_end = 1, int(FLOW * FPS)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "starry-night.blend"))

if "nopreview" not in ARGS:
    def set_flow(t, gust=0.0, on=1.0):
        _kb["w1a"].value = on * math.cos(W1_ * t); _kb["w1b"].value = on * math.sin(W1_ * t)
        _kb["w2a"].value = on * math.cos(W2_ * t); _kb["w2b"].value = on * math.sin(W2_ * t)
        for rig_, th_, psi_ in star_sway: rig_.rotation_euler = (0.0, 0.0, on * th_ * math.cos(W2_ * t - psi_))
        for g_, rig_ in enumerate(surround_rigs): rig_.rotation_euler = tuple(on * a_ for a_ in surround_rot(g_, t))
        for o in gust_objs: o.data.shape_keys.key_blocks["gust"].value = gust
    if "quick" not in ARGS:
        set_flow(2.0); render("starry-night-world_6_sky-flowing.jpg")
        set_flow(4.0, 0.9); render("starry-night-world_7_sky-clicked.jpg")
        look((0, 0, 14), (-80, 100, 70), 14); set_flow(1.0); render("starry-night-world_8_looking-left.jpg", aspect=16 / 9)
        look((0, 0, 14), (100, 30, 80), 14); render("starry-night-world_10_looking-right.jpg", aspect=16 / 9)
        look((60, 40, 14), (30, 200, 110), 14); render("starry-night-world_11_walked-right.jpg", aspect=16 / 9)
        set_flow(0.0, 0.0, 0.0)
        for o_ in (hs_cypress, cyp_outline): o_.hide_render = True
        look((0, 0, 14), (-40, 100, 45), 26); render("starry-night-world_12_sky-behind-tree.jpg", aspect=1.0)
        for o_ in (hs_cypress, cyp_outline): o_.hide_render = False
        cam.location = tuple(C); cam.rotation_euler = (math.radians(90) + PITCH, 0, 0); cam_data.lens = 12.0 / TH
    fd = os.path.join(PREVIEWS, "sn_frames"); os.makedirs(fd, exist_ok=True)
    scene.render.resolution_x = 1280; scene.render.resolution_y = 1016; scene.render.resolution_percentage = 100
    def frame_to(name):
        scene.render.filepath = os.path.join(fd, name); bpy.ops.render.render(write_still=True)
    set_flow(0.0, 0.0, 0.0); frame_to("rest.jpg")
    if "video" in ARGS:
        for fr in range(int(FLOW * 12)):
            set_flow(fr / 12.0); frame_to(f"f{fr:04d}.jpg")
    else:
        for i_, t_ in enumerate((0.0, 1.5, 3.0, 4.5)):
            set_flow(t_); frame_to(f"t{i_}.jpg")
    set_flow(0.0, 0.0, 0.0)
print("SCENE_OK")
