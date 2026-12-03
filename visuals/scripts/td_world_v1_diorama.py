"""The Dream (Rousseau, 1910) as a 3D scene: the painting itself, given depth.

Run:  Blender -b --factory-startup --python visuals/scripts/td_world.py [-- nopreview]
Outputs in visuals/build/the-dream-world/: the-dream.blend, the-dream.glb, textures/,
and stills in visuals/previews/.

Nothing is added to the painting. Every surface is the canvas, projected from the painting's
viewpoint (cam_main), so from there the scene IS the painting. Depth comes from: the night sky
and moon far behind; the jungle as a relief that recedes upward; the figures, animals and
lotus flowers lifted forward on their own pieces; the foreground plants nearest of all.
Colours are matched to MoMA's photograph (screen recordings/the dream.png).
"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sn_common import load, save, blur, resize, inpaint, ROOT
import td_common as td

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.join(ROOT, "build", "the-dream-world"); TEXW = os.path.join(OUT, "textures")
PREVIEWS = os.path.join(ROOT, "previews")
os.makedirs(TEXW, exist_ok=True); os.makedirs(PREVIEWS, exist_ok=True)
ART = "the-dream"; FPS = 24
rng = np.random.default_rng(5)

# ------------------------------------------------------------------ the painting
cu0, cv0, cu1, cv1 = td.CROP
cu = lambda u: (u - cu0) / (cu1 - cu0)
cv = lambda v: (v - cv0) / (cv1 - cv0)
full = load(td.SRC); H0, W0 = full.shape[:2]
hi = full[int(cv0 * H0):int(cv1 * H0), int(cu0 * W0):int(cu1 * W0), :3].copy()
HH, HW = hi.shape[:2]; ASPECT = HW / HH
ys = (np.arange(HH)[:, None] + 0.5) / HH; xs = (np.arange(HW)[None, :] + 0.5) / HW

# sky and moon, found on the scan before recolouring (thresholds were tuned on it)
lum = hi @ np.array([0.30, 0.59, 0.11], dtype=np.float32)
r, g, b = hi[..., 0], hi[..., 1], hi[..., 2]
mu, mv, mr = td.MOON
moon = (np.hypot((xs - cu(mu)) * HW, (ys - cv(mv)) * HH) / (mr * W0) < 1.0) & (lum > 0.55)
sky = (b > 0.40) & (b > r + 0.035) & (lum > 0.36) & (ys < cv(td.SKY_BOTTOM))
bx = td.BIRD_A_BOX
sky &= ~((xs > cu(bx[0])) & (xs < cu(bx[2])) & (ys > cv(bx[1])) & (ys < cv(bx[3])))
sky = blur(sky.astype(np.float32), 2) > 0.5
open_sky = np.clip(blur((sky | moon).astype(np.float32), 1), 0, 1)

# colours from MoMA's photograph
MOMA = os.path.join(os.path.dirname(ROOT), "screen recordings", "the dream.png")
if os.path.exists(MOMA):
    mo = load(MOMA)[..., :3]
    dark = mo.mean(axis=2) < 0.80
    rows = np.where(dark.mean(axis=1) > 0.5)[0]; brk = np.where(np.diff(rows) > 1)[0]
    r0, r1 = rows[0], (rows[brk[0]] if len(brk) else rows[-1])
    cols_ = np.where(dark[r0:r1].mean(axis=0) > 0.5)[0]
    mo = mo[r0:r1 + 1, cols_[0]:cols_[-1] + 1]; mh, mw = mo.shape[:2]
    mo = mo[int(cv0 * mh):int(cv1 * mh), int(cu0 * mw):int(cu1 * mw)]
    sw_, sh_ = 1600, int(1600 / ASPECT)
    mo = resize(np.dstack([mo, np.ones(mo.shape[:2], np.float32)]), sw_, sh_)[..., :3]
    small = resize(np.dstack([hi, np.ones((HH, HW), np.float32)]), sw_, sh_)[..., :3]
    qs = np.linspace(0, 1, 257)
    for c_ in range(3):                      # same tonal range as MoMA's photograph, channel by channel
        a_, b_ = np.quantile(small[..., c_], qs), np.quantile(mo[..., c_], qs)
        hi[..., c_] = np.interp(hi[..., c_], a_, b_); small[..., c_] = np.interp(small[..., c_], a_, b_)
    gain = np.clip(blur(mo, 10) / np.maximum(blur(small, 10), 0.03), 0.5, 2.0)     # then the local colour
    hi = np.clip(hi * resize(np.dstack([gain, np.ones(gain.shape[:2], np.float32)]), HW, HH)[..., :3], 0, 1)
    print("MOMA_COLOURS painting found at rows", r0, r1, "cols", cols_[0], cols_[-1])
else:
    print("MOMA_COLOURS missing")
lum_small = resize(blur(hi @ np.array([0.30, 0.59, 0.11], dtype=np.float32), 6), 400, int(400 / ASPECT))

# textures: the whole canvas with the sky cut away; and the sky on its own, continued behind the trees
TW_ = 4096; TH_ = int(round(TW_ / ASPECT))
save(resize(np.dstack([hi, 1 - open_sky]), TW_, TH_), os.path.join(TEXW, "painting.png"))
SKY_V = cv(td.SKY_BOTTOM) + 0.02
sr = int(SKY_V * HH); q = 6
top = hi[:sr]; op = open_sky[:sr]
ts = resize(np.dstack([top, np.ones(top.shape[:2], np.float32)]), HW // q, sr // q)[..., :3]
os_ = resize(op, HW // q, sr // q) > 0.9
fill = inpaint(ts, (~os_).astype(np.float32))
fill = resize(np.dstack([fill, np.ones(fill.shape[:2], np.float32)]), HW, sr)[..., :3]
fill = blur(fill, 40)
opw = np.clip(blur((blur(op, 4) > 0.97).astype(np.float32), 3), 0, 1)[..., None]      # only pixels well inside open sky
skyimg = top * opw + fill * (1 - opw)
edge_w = np.clip(np.minimum(np.minimum(xs, 1 - xs) * HW, ys[:sr] * HH) / 60.0, 0, 1)[..., None]
skyimg = skyimg * edge_w + blur(skyimg, 40) * (1 - edge_w)                             # so clamping at the borders never streaks
save(resize(np.dstack([skyimg, np.ones(skyimg.shape[:2], np.float32)]), 2048, int(2048 * sr / HW)), os.path.join(TEXW, "sky.png"))

# ------------------------------------------------------------------ camera model
EYE = np.array([0.0, 0.0, 1.6]); VFOV = math.radians(40.0)
TH = math.tan(VFOV / 2); TWN = TH * ASPECT
def ray(nu, nv):
    nu = np.asarray(nu, float); nv = np.asarray(nv, float)
    d = np.stack([(2 * nu - 1) * TWN, np.ones_like(nu), (1 - 2 * nv) * TH], -1)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)
def at(nu, nv, dist):
    return EYE + ray(nu, nv) * np.asarray(dist, float)[..., None]
def relief(nu, nv):
    """How far away the jungle is at each point of the canvas: near at the bottom, deep at the top,
    with lit leaves standing a little proud of the shadows between them."""
    nvc = np.clip(nv, 0, 1); nuc = np.clip(nu, 0, 1)
    l = lum_small[np.clip((nvc * lum_small.shape[0]).astype(int), 0, lum_small.shape[0] - 1), np.clip((nuc * lum_small.shape[1]).astype(int), 0, lum_small.shape[1] - 1)]
    return base_depth(nv) - 1.6 * l
def base_depth(nv):
    return 9.0 + 15.0 * (1 - np.clip(nv, 0, 1)) ** 1.3

# ------------------------------------------------------------------ scene and materials
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.render.fps = FPS; coll = scene.collection
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
IMG_P = bpy.data.images.load(os.path.join(TEXW, "painting.png"))
IMG_S = bpy.data.images.load(os.path.join(TEXW, "sky.png"))

def material(name, image, alpha=None):
    """Unlit (KHR_materials_unlit pattern). alpha: None, 'MASK' (texture alpha, crisp) or 'BLEND' (texture x vertex alpha)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); emit = nt.nodes.new("ShaderNodeEmission")
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image; tex.extension = 'EXTEND'
    att = nt.nodes.new("ShaderNodeVertexColor"); att.layer_name = "Col"
    mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1.0
    nt.links.new(att.outputs["Color"], mul.inputs[6]); nt.links.new(tex.outputs["Color"], mul.inputs[7])
    nt.links.new(mul.outputs[2], emit.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath"); t1 = nt.nodes.new("ShaderNodeBsdfTransparent"); unlit = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], unlit.inputs[0]); nt.links.new(t1.outputs[0], unlit.inputs[1]); nt.links.new(emit.outputs[0], unlit.inputs[2])
    if alpha:
        mix = nt.nodes.new("ShaderNodeMixShader"); t2 = nt.nodes.new("ShaderNodeBsdfTransparent")
        if alpha == 'MASK':
            thr = nt.nodes.new("ShaderNodeMath"); thr.operation = 'GREATER_THAN'; thr.inputs[1].default_value = 0.5
            nt.links.new(tex.outputs["Alpha"], thr.inputs[0]); nt.links.new(thr.outputs[0], mix.inputs[0]); m.surface_render_method = 'DITHERED'
        else:
            am = nt.nodes.new("ShaderNodeMath"); am.operation = 'MULTIPLY'
            nt.links.new(tex.outputs["Alpha"], am.inputs[0]); nt.links.new(att.outputs["Alpha"], am.inputs[1])
            nt.links.new(am.outputs[0], mix.inputs[0]); m.surface_render_method = 'BLENDED'
        nt.links.new(t2.outputs[0], mix.inputs[1]); nt.links.new(unlit.outputs[0], mix.inputs[2]); nt.links.new(mix.outputs[0], out.inputs["Surface"])
    else:
        nt.links.new(unlit.outputs[0], out.inputs["Surface"])
    return m

M_JUNGLE = material("m_painting_cut", IMG_P, 'MASK')       # the canvas, sky cut away along the leaf edges
M_PIECE = material("m_painting_soft", IMG_P, 'BLEND')      # pieces of the canvas lifted forward, soft-edged
M_SKY = material("m_sky", IMG_S)
M_MOON = material("m_sky_soft", IMG_S, 'BLEND')

def new_obj(name, me=None, parent=None, loc=None, sound=None):
    o = bpy.data.objects.new(name, me); coll.objects.link(o)
    if parent is not None: o.parent = parent
    if loc is not None: o.location = loc
    if sound: o["sound"] = ART + "." + sound
    if me is None: o.empty_display_size = 0.2
    return o

def grid_mesh(name, NU, NV, dist_fn, mat, alpha_fn=None, origin=None, uv_fn=None):
    """A piece of the canvas: a grid over painting coords NU x NV pushed out along the view rays to
    dist_fn, textured by projection. Returns mesh and the world origin used."""
    U, V = np.meshgrid(NU, NV)
    P = at(U.ravel(), V.ravel(), dist_fn(U.ravel(), V.ravel()))
    org = np.zeros(3) if origin is None else np.asarray(origin, float)
    nu_, nv_ = len(NU), len(NV)
    F = [[j * nu_ + i + 1, j * nu_ + i, (j + 1) * nu_ + i, (j + 1) * nu_ + i + 1] for j in range(nv_ - 1) for i in range(nu_ - 1)]
    me = bpy.data.meshes.new(name); me.from_pydata((P - org).tolist(), [], F)
    a = np.ones(len(P)) if alpha_fn is None else alpha_fn(U.ravel(), V.ravel())
    ca = me.color_attributes.new("Col", 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set("color", np.c_[np.ones((len(P), 3)), a].astype(np.float32).ravel())
    uv = np.stack([U.ravel(), 1 - V.ravel()], 1) if uv_fn is None else uv_fn(U.ravel(), V.ravel())
    uvl = me.uv_layers.new(name="UVMap")
    li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", li)
    uvl.data.foreach_set("uv", uv.astype(np.float32)[li].ravel())
    me.materials.append(mat); me.update()
    return me

def add_key(o, name, delta):
    if o.data.shape_keys is None: o.shape_key_add(name="Basis")
    kb = o.shape_key_add(name=name); kb.slider_min, kb.slider_max = -2, 2
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co)
    kb.data.foreach_set("co", (co.reshape(-1, 3) + delta).astype(np.float32).ravel()); kb.value = 0.0
    return kb

def co_of(o):
    co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", co); return co.reshape(-1, 3)

root = new_obj("the_dream")
L_FRONT = new_obj("layer_0_front", parent=root); L_FIG = new_obj("layer_1_figures", parent=root)
L_JUNGLE = new_obj("layer_2_jungle", parent=root); L_SKY = new_obj("layer_3_sky", parent=root)

# ------------------------------------------------------------------ sky and moon
sky_uv = lambda u, v: np.stack([u, 1 - v / SKY_V], 1)
new_obj("sky", grid_mesh("sky", np.linspace(-0.12, 1.12, 31), np.linspace(-0.12, SKY_V, 16), lambda u, v: np.full(len(u), 150.0), M_SKY, uv_fn=sky_uv), L_SKY)
mnu, mnv = cu(mu), cv(mv); mrad = mr / (cu1 - cu0) * 1.9
moon_o = at(mnu, mnv, 140.0)
def soft_disc(cu_, cv_, ru, rv, edge=0.4, power=2.0):
    def f(u, v):
        d = (np.abs((u - cu_) / ru) ** power + np.abs((v - cv_) / rv) ** power) ** (1 / power)
        t = np.clip((1 - d) / edge, 0, 1); return t * t * (3 - 2 * t)
    return f
rig_idle_moon = new_obj("rig_idle_moon", parent=L_SKY, loc=tuple(moon_o))
rig_react_moon = new_obj("rig_react_moon", parent=rig_idle_moon)
hs_moon = new_obj("hs_moon", grid_mesh("hs_moon", np.linspace(mnu - mrad, mnu + mrad, 13), np.linspace(mnv - mrad * ASPECT, mnv + mrad * ASPECT, 13),
                  lambda u, v: np.full(len(u), 140.0), M_MOON, alpha_fn=soft_disc(mnu, mnv, mrad, mrad * ASPECT, 0.35), origin=moon_o, uv_fn=sky_uv), rig_react_moon, sound="moon")

# ------------------------------------------------------------------ the jungle, as a relief
jungle = new_obj("jungle", grid_mesh("jungle", np.linspace(0, 1, 250), np.linspace(0, 1, 170), relief, M_JUNGLE), L_JUNGLE, sound="leaves")
jungle.name = "hs_leaves_jungle"
co = co_of(jungle)
d = np.zeros_like(co); d[:, 0] = 0.07 * np.sin(co[:, 2] * 2.1 + co[:, 0] * 0.9); d[:, 2] = 0.03 * np.sin(co[:, 0] * 1.7)
add_key(jungle, "rustle_a", d)
d = np.zeros_like(co); d[:, 0] = 0.07 * np.cos(co[:, 2] * 2.1 + co[:, 0] * 0.9); d[:, 2] = 0.03 * np.cos(co[:, 0] * 1.7)
add_key(jungle, "rustle_b", d)

# ------------------------------------------------------------------ pieces lifted forward
def piece(name, box, lift, parent, sound=None, grow=0.14, power=2.6, edge=0.36, pivot_bottom=False, n=15):
    """A soft-edged piece of the canvas over `box` (original image coords), `lift` metres nearer
    than the jungle behind it. Origin at its centre (or the bottom, for things on stems)."""
    u0, v0, u1, v1 = cu(box[0]), cv(box[1]), cu(box[2]), cv(box[3])
    du, dv = (u1 - u0) * grow, (v1 - v0) * grow
    u0, u1, v0, v1 = u0 - du, u1 + du, v0 - dv, v1 + dv
    uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
    dfn = lambda u, v: base_depth(v) - 1.75 - lift
    org = at(uc, v1 if pivot_bottom else vc, float(dfn(0, np.array([v1 if pivot_bottom else vc]))[0]))
    NU_, NV_ = np.linspace(u0, u1, n), np.linspace(v0, v1, n)
    afn = soft_disc(uc, vc, (u1 - u0) / 2, (v1 - v0) / 2, edge, power)
    me = grid_mesh(name, NU_, NV_, dfn, M_PIECE, alpha_fn=afn, origin=org)
    # its shadow on the jungle behind: the same paint, darkened, hidden exactly behind the piece from the
    # painting's viewpoint. Stepping sideways reveals a shadow rather than a second copy of the thing.
    # (its origin sits behind the piece so that renderers which sort see-through objects by distance draw it first)
    sorg = at(uc, vc, float(base_depth(np.array([vc]))[0]) - 1.72)
    sm = grid_mesh("shade_" + name, NU_, NV_, lambda u, v: base_depth(v) - 1.72, M_PIECE, alpha_fn=lambda u, v: np.clip((afn(u, v) - 0.80) / 0.15, 0, 1), origin=sorg)
    ca_ = sm.color_attributes["Col"]; cc_ = np.empty(len(sm.vertices) * 4, np.float32); ca_.data.foreach_get("color", cc_)
    cc_ = cc_.reshape(-1, 4); cc_[:, :3] = 0.30; ca_.data.foreach_set("color", cc_.ravel())
    new_obj("shade_" + name.replace("hs_", ""), sm, L_JUNGLE, loc=tuple(sorg))
    return me, org

animals = {}
for nm, box, _ in td.ANIMALS:
    snd = td.SOUND_OF.get(nm, nm)
    lift = {"lions": 1.0, "elephant": 0.5, "birds_a": 0.7, "birds_b": 0.7, "monkeys": 0.5, "snake": 0.8}[nm]
    me, org = piece("hs_" + nm, box, lift, None)
    r_cap = new_obj("rig_capture_" + nm, parent=L_FIG, loc=tuple(org))
    r_react = new_obj("rig_react_" + nm, parent=r_cap)
    animals[nm] = (snd, r_cap, r_react, new_obj("hs_" + nm, me, r_react, sound=snd))
lotus = []
for suf, u, v, rad in td.LOTUS:
    ar = W0 / H0
    me, org = piece("hs_lotus_" + suf, (u - rad, v - rad * ar, u + rad, v + rad * ar * 1.25), 1.3, None, grow=0.0, power=2.0, edge=0.45, pivot_bottom=True, n=13)
    r_idle = new_obj("rig_idle_lotus_" + suf, parent=L_FIG, loc=tuple(org)); r_react = new_obj("rig_react_lotus_" + suf, parent=r_idle)
    lotus.append((r_idle, r_react, new_obj("hs_lotus_" + suf, me, r_react, sound="lotus")))
me, org = piece("hs_flute", td.FLUTE_BOX, 0.9, None, pivot_bottom=True)
rig_react_flute = new_obj("rig_react_flute", parent=L_FIG, loc=tuple(org)); hs_flute = new_obj("hs_flute", me, rig_react_flute, sound="flute")
# the dreamer on her sofa: part of the picture, not a hotspot
me, org = piece("dreamer", (0.02, 0.43, 0.475, 0.86), 1.2, None, grow=0.03, power=3.2, edge=0.20, n=27)
new_obj("dreamer", me, L_FIG, loc=tuple(org))

# ------------------------------------------------------------------ foreground plants
FL = [(cu(u), cv(v)) for u, v in td.FRONT_LINE]
line = lambda u: np.interp(u, [p[0] for p in FL], [p[1] for p in FL])
ftop = min(p[1] for p in FL) - 0.04
rig_tap_leaves = new_obj("rig_tap_leaves", parent=L_FRONT)
sorg = at(0.5, 0.9, float(base_depth(np.array([0.9]))[0]) + 6.0)
sm = grid_mesh("shade_leaves", np.linspace(0, 1, 120), np.linspace(ftop, 1.0, 40), lambda u, v: base_depth(v) - 1.70, M_PIECE,
               alpha_fn=lambda u, v: np.clip((v - line(u) - 0.03) / 0.02, 0, 1), origin=sorg)
ca_ = sm.color_attributes["Col"]; cc_ = np.empty(len(sm.vertices) * 4, np.float32); ca_.data.foreach_get("color", cc_)
cc_ = cc_.reshape(-1, 4); cc_[:, :3] = 0.30; ca_.data.foreach_set("color", cc_.ravel())
new_obj("shade_leaves", sm, L_JUNGLE, loc=tuple(sorg))
hs_leaves = new_obj("hs_leaves", grid_mesh("hs_leaves", np.linspace(0, 1, 170), np.linspace(ftop, 1.0, 56),
                    lambda u, v: 6.6 + 3.0 * (1 - np.clip(v, 0, 1)), M_PIECE,
                    alpha_fn=lambda u, v: np.clip((v - line(u)) / 0.022, 0, 1) ** 1.5, origin=at(0.5, 0.95, 5.0)), rig_tap_leaves, loc=tuple(at(0.5, 0.95, 5.0)), sound="leaves")
co = co_of(hs_leaves); hgt = np.clip((co[:, 2] - co[:, 2].min()) / (co[:, 2].max() - co[:, 2].min()), 0, 1)
for nm, fn in (("sway_a", np.sin), ("sway_b", np.cos)):
    d = np.zeros_like(co); d[:, 0] = 0.10 * hgt ** 1.5 * fn(co[:, 0] * 1.6)
    add_key(hs_leaves, nm, d)

# ------------------------------------------------------------------ camera and previews
cam_data = bpy.data.cameras.new("cam_main"); cam_data.sensor_fit = 'VERTICAL'; cam_data.sensor_height = 24.0
cam_data.lens = 12.0 / TH; cam_data.clip_start = 0.2; cam_data.clip_end = 500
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
    render("the-dream-world_1_painting-view.jpg")
    look((0.9, 0.0, 1.75), (0, 13, 1.6)); render("the-dream-world_2_stepped-right.jpg")
    look((-0.6, 3.0, 1.3), (1.5, 13, 1.2), 12.0 / TH * 0.9); render("the-dream-world_3_stepped-in.jpg")
    look((11, -4, 5), (0, 14, 2), 20); render("the-dream-world_4_from-the-side.jpg", aspect=16 / 9)
    cam.location = tuple(EYE); cam.rotation_euler = (math.radians(90), 0, 0); cam_data.lens = 12.0 / TH

# ------------------------------------------------------------------ animation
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

T = 8.0   # idle: the jungle breathes
kj = jungle.data.shape_keys.key_blocks
bake("idle", kj["rustle_a"], "value", T, lambda t: 0.5 * math.sin(TAU * t / T), step=4)
bake("idle", kj["rustle_b"], "value", T, lambda t: 0.5 * math.cos(TAU * t / T), step=4)
for i, (r_idle, r_react, o) in enumerate(lotus):
    bake("idle", r_idle, "rotation_euler", T, lambda t, p=i * 1.7: (0, math.radians(1.6) * math.sin(TAU * t / T + p), 0), step=4)
bake("idle", rig_idle_moon, "scale", T, lambda t: uni(1 + 0.015 * math.sin(TAU * t / T)), step=6)

kl = hs_leaves.data.shape_keys.key_blocks
bake("react_leaves", kl["sway_a"], "value", 3.0, lambda t: math.sin(TAU * t / 3.0), step=3)
bake("react_leaves", kl["sway_b"], "value", 3.0, lambda t: math.cos(TAU * t / 3.0), step=3)
bake("tap_leaves", rig_tap_leaves, "location", 1.25, ended(lambda t: (0.08 * math.exp(-3.2 * t) * math.sin(TAU * 2.2 * t), 0, 0), 1.25, (0, 0, 0)), step=1)
for i, (r_idle, r_react, o) in enumerate(lotus):
    bake("react_lotus", r_react, "rotation_euler", 2.5, lambda t, p=i * 1.1: (0, math.radians(4.5) * math.sin(TAU * t / 2.5 + p), 0), step=3)
    bake("tap_lotus", o, "scale", 1.25, ended(lambda t, d=0.04 * i: uni(1 + 0.22 * pulse(t - d, 0.14)), 1.25, uni(1)), step=1)
bake("react_flute", rig_react_flute, "rotation_euler", 2.0, lambda t: (0, math.radians(2.2) * math.sin(TAU * t / 2.0), 0), step=3)
bake("tap_flute", hs_flute, "scale", 1.25, ended(lambda t: uni(1 + 0.10 * pulse(t, 0.15)), 1.25, uni(1)), step=1)
bake("react_moon", rig_react_moon, "scale", 4.0, lambda t: uni(1 + 0.08 * (0.5 - 0.5 * math.cos(TAU * t / 4.0))), step=4)
bake("tap_moon", hs_moon, "scale", 1.25, ended(lambda t: uni(1 + 0.2 * pulse(t, 0.18)), 1.25, uni(1)), step=1)
CAP = 2.5
for nm, (snd, r_cap, r_react, o) in animals.items():
    base = r_cap.location.copy()
    toward = (Vector(EYE) - base).normalized()
    # capture: the animal comes forward out of the leaves, wiggles, and stays out
    bake("capture_" + snd, r_cap, "location", CAP, lambda t, b=base, d=toward: tuple(b + d * (1.1 * smooth((t - 0.2) / 1.0)) + Vector((0, 0, 0.12 * pulse(t - 0.5, 0.2)))), step=1)
    bake("capture_" + snd, r_cap, "scale", CAP, lambda t: uni(1 + 0.10 * smooth((t - 0.2) / 1.0) + 0.10 * pulse(t - 0.5, 0.22)) if t < CAP - 1e-6 else uni(1.10), step=1)
    bake("capture_" + snd, r_cap, "rotation_euler", CAP, ended(lambda t: (0, math.radians(6) * math.exp(-3.0 * max(t - 0.9, 0)) * math.sin(TAU * 3 * max(t - 0.9, 0)), 0), CAP, (0, 0, 0)), step=1)
    bake("react_" + snd, r_react, "scale", 1.0, lambda t: uni(1 + 0.04 * (0.5 - 0.5 * math.cos(TAU * t))), step=2)
    bake("play_" + snd, o, "scale", 0.5, ended(lambda t: uni(1 + 0.16 * pulse(t, 0.08)), 0.5, uni(1)), step=1)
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
