"""Step 2: build the Starry Night scene, render previews, export a draft .glb.

Run after sn_textures.py:
  Blender -b --factory-startup --python visuals/scripts/sn_scene.py
Outputs: visuals/previews/starry-night_*.jpg, visuals/build/starry-night/starry-night.{blend,glb},
         visuals/build/starry-night/starry-night.flow.png
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sn_common import *

FPS = 24
PREVIEWS = os.path.join(ROOT, "previews")
os.makedirs(PREVIEWS, exist_ok=True)
layout = json.load(open(os.path.join(BUILD, "layout.json")))
ASPECT = layout["aspect"]
ITEMS = layout["items"]
cu0, cv0, cu1, cv1 = CROP

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
coll = scene.collection


def cu(u):
    return (u - cu0) / (cu1 - cu0)


def cv(v):
    return (v - cv0) / (cv1 - cv0)


def depth_scale(d):
    """Back layers are enlarged so they line up exactly when seen from cam_main."""
    return (CAM_DIST - d) / CAM_DIST


def world(nu, nv, d):
    """Cropped-normalised painting coords -> Blender world position on the layer at depth d."""
    s = depth_scale(d)
    return Vector(((nu - 0.5) * ASPECT * s, -d, (0.5 - nv) * s))


# ---------- materials ----------

def material(name, tex, alpha=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    img = nt.nodes.new("ShaderNodeTexImage")
    img.image = bpy.data.images.load(os.path.join(TEX, tex + ".png"))
    img.extension = 'EXTEND'
    # Unlit, in the node pattern the glTF exporter recognises as KHR_materials_unlit:
    # camera rays see the emission, every other ray sees straight through.
    emit = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(img.outputs["Color"], emit.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath")
    t1 = nt.nodes.new("ShaderNodeBsdfTransparent")
    unlit = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], unlit.inputs[0])
    nt.links.new(t1.outputs[0], unlit.inputs[1])
    nt.links.new(emit.outputs[0], unlit.inputs[2])
    if alpha:
        mix = nt.nodes.new("ShaderNodeMixShader")
        t2 = nt.nodes.new("ShaderNodeBsdfTransparent")
        nt.links.new(img.outputs["Alpha"], mix.inputs[0])
        nt.links.new(t2.outputs[0], mix.inputs[1])
        nt.links.new(unlit.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs["Surface"])
        mat.surface_render_method = 'BLENDED'
    else:
        nt.links.new(unlit.outputs[0], out.inputs["Surface"])
    return mat


# ---------- objects ----------

def empty(name, parent, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.02
    coll.objects.link(o)
    o.parent = parent
    o.location = loc
    return o


def plane(name, item, d, mat, parent, pivot=None, nx=1, ny=1, sound=None):
    """Textured grid for a layout item; object origin at `pivot` (cropped coords)."""
    bx0, by0, bx1, by1 = ITEMS[item]["box"]
    if pivot is None:
        pivot = ((bx0 + bx1) / 2, (by0 + by1) / 2)
    origin = world(pivot[0], pivot[1], d)
    verts, uvs, faces = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            fu, fv = i / nx, j / ny
            p = world(bx0 + (bx1 - bx0) * fu, by0 + (by1 - by0) * fv, d) - origin
            verts.append((p.x, 0.0, p.z))
            uvs.append((fu, 1 - fv))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + nx + 1, a + nx + 2, a + 1))  # normal faces -Y (the viewer)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    uvl = me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        uvl.data[loop.index].uv = uvs[loop.vertex_index]
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    coll.objects.link(o)
    # place in the parent's space: parents are pure translations in this scene
    o.parent = parent
    o.location = origin - parent.matrix_world.translation if parent else origin
    if sound:
        o["sound"] = ARTWORK + "." + sound
    bpy.context.view_layer.update()
    return o


def rig(prefix_names, parent, world_loc):
    """Chain of empties at world_loc; returns them in order (outermost first)."""
    out = []
    for n in prefix_names:
        bpy.context.view_layer.update()
        e = empty(n, parent, world_loc - parent.matrix_world.translation)
        out.append(e)
        parent = e
    bpy.context.view_layer.update()
    return out


root = empty("starry_night", None)
L = {
    "cypress": empty("layer_0_front", root),
    "village": empty("layer_1_village", root),
    "hills": empty("layer_2_hills", root),
    "stars": empty("layer_3_stars", root),
    "sky": empty("layer_4_back", root),
}
bpy.context.view_layer.update()

# sky
m_sky = material("fx_sky_flow", "sky", alpha=False)
(rig_tap_sky,) = rig(["rig_tap_sky"], L["sky"], world(0.5, 0.5, DEPTH["sky"]))
SKY_NX, SKY_NY = 80, 64
hs_sky = plane("hs_sky", "sky", DEPTH["sky"], m_sky, rig_tap_sky, nx=SKY_NX, ny=SKY_NY, sound="sky")

# hills (not a hotspot)
hills = plane("hills", "hills", DEPTH["hills"], material("m_hills", "hills"), L["hills"])

# stars and moon
star_objs = []
for suf, u, v, rad in STARS:
    c = world(cu(u), cv(v), DEPTH["stars"])
    ri, rr = rig([f"rig_idle_stars_{suf}", f"rig_react_stars_{suf}"], L["stars"], c)
    o = plane(f"hs_stars_{suf}", "star_" + suf, DEPTH["stars"], material("m_star_" + suf, "star_" + suf), rr, sound="stars")
    star_objs.append((suf, ri, rr, o, u))
c = world(cu(MOON[0]), cv(MOON[1]), DEPTH["stars"])
moon_idle, moon_react = rig(["rig_idle_moon", "rig_react_moon"], L["stars"], c)
hs_moon = plane("hs_moon", "moon", DEPTH["stars"], material("m_moon", "moon"), moon_react, sound="moon")

# village, windows, steeple
hs_village = plane("hs_village", "village", DEPTH["village"], material("m_village", "village"), L["village"], sound="village")
win_objs = []
for name in sorted(k for k in ITEMS if k.startswith("window_")):
    suf = name[-1]
    b = ITEMS[name]["box"]
    c = world((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, DEPTH["village"] + 0.01)
    ri, rr = rig([f"rig_idle_village_win_{suf}", f"rig_react_village_win_{suf}"], L["village"], c)
    o = plane(f"hs_village_win_{suf}", name, DEPTH["village"] + 0.01, material("m_" + name, name), rr, sound="village")
    win_objs.append((suf, ri, rr, o))
piv = ITEMS["spire"]["pivot"]
(steeple_react,) = rig(["rig_react_steeple"], L["village"], world(piv[0], piv[1], DEPTH["village"] + 0.02))
hs_steeple = plane("hs_steeple", "spire", DEPTH["village"] + 0.02, material("m_spire", "spire"), steeple_react, pivot=piv, sound="steeple")

# cypress
piv = ITEMS["cypress"]["pivot"]
cyp_idle, cyp_tap = rig(["rig_idle_cypress", "rig_tap_cypress"], L["cypress"], world(piv[0], piv[1], DEPTH["cypress"]))
hs_cypress = plane("hs_cypress", "cypress", DEPTH["cypress"], material("m_cypress", "cypress"), cyp_tap, pivot=piv, nx=16, ny=40, sound="cypress")

# ---------- shape keys ----------

def co_array(o):
    a = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
    o.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def add_key(o, name, delta):
    if o.data.shape_keys is None:
        o.shape_key_add(name="Basis")
    kb = o.shape_key_add(name=name)
    kb.slider_min, kb.slider_max = -2.0, 2.0
    kb.data.foreach_set("co", (co_array(o) + delta).astype(np.float32).ravel())
    kb.value = 0.0  # new keys start at 1.0 in current Blender; rest pose must be the painting
    return kb


# sky flow field, in the sky plane's own (x, z) coordinates
sky_scale = depth_scale(DEPTH["sky"])
VORTICES = [  # (u, v) original coords, radius in painting heights, spin (+1 = anticlockwise)
    (0.47, 0.36, 0.20, +1), (0.67, 0.475, 0.13, -1), (MOON[0], MOON[1], 0.12, +1),
] + [(u, v, rad * 1.6, +1 if i % 2 else -1) for i, (_, u, v, rad) in enumerate(STARS)]


def flow_field(x, z):
    """x, z in painting units (height = 1). Returns unit flow (fx, fz) and a phase angle."""
    fx = np.ones_like(x)
    fz = 0.30 * np.sin(2 * np.pi * (x / ASPECT) * 1.5)
    ph = np.exp(1j * (2 * np.pi * 2.5 * x / ASPECT + 2 * np.pi * 1.0 * z))
    keep = np.ones_like(x)
    vx = np.zeros_like(x); vz = np.zeros_like(x); vph = np.zeros_like(ph)
    for u, v, rad, spin in VORTICES:
        cx, cz = (cu(u) - 0.5) * ASPECT, 0.5 - cv(v)
        dx, dz = x - cx, z - cz
        r = np.hypot(dx, dz) + 1e-6
        g = np.exp(-(r / rad) ** 2)
        vx += g * spin * (-dz / r); vz += g * spin * (dx / r)
        vph += g * np.exp(1j * (spin * np.arctan2(dz, dx) + 6.0 * r / rad))
        keep *= (1 - g)
    fx = fx * keep + vx; fz = fz * keep + vz
    n = np.hypot(fx, fz) + 1e-6
    return fx / n, fz / n, np.angle(ph * keep + vph)


co = co_array(hs_sky)
px = (co[:, 0] + hs_sky.matrix_world.translation.x) / sky_scale
pz = (co[:, 2] + hs_sky.matrix_world.translation.z) / sky_scale
fx, fz, ph = flow_field(px, pz)
half_w, half_h = 0.5 * ASPECT * (1 + 2 * PAD), 0.5 * (1 + 2 * PAD)
edge = np.clip((half_w - np.abs(px)) / 0.08, 0, 1) * np.clip((half_h - np.abs(pz)) / 0.08, 0, 1)
AMP = 0.013 * sky_scale
for nm, w in (("flow_a", np.cos(ph)), ("flow_b", np.sin(ph))):
    d = np.zeros_like(co)
    d[:, 0] = AMP * fx * w * edge
    d[:, 2] = AMP * fz * w * edge
    add_key(hs_sky, nm, d)

# flow map for the browser shader, laid out like the sky texture's UVs
FW = 256; FH = int(round(FW / (ASPECT * (1 + 2 * PAD)) * (1 + 2 * PAD)))
gy, gx = np.mgrid[0:FH, 0:FW]
mx = ((gx + 0.5) / FW - 0.5) * 2 * half_w
mz = (0.5 - (gy + 0.5) / FH) * 2 * half_h
ffx, ffz, fph = flow_field(mx, mz)
flow_img = np.dstack([ffx * 0.5 + 0.5, ffz * 0.5 + 0.5, fph / (2 * np.pi) + 0.5, np.ones_like(ffx)]).astype(np.float32)
fimg = bpy.data.images.new("flow", FW, FH, alpha=False)
fimg.colorspace_settings.name = 'Non-Color'
fimg.pixels.foreach_set(np.ascontiguousarray(flow_img[::-1]).ravel())
fimg.filepath_raw = os.path.join(BUILD, "starry-night.flow.png"); fimg.file_format = 'PNG'; fimg.save()
bpy.data.images.remove(fimg)

# cypress: bend from the base, plus a ripple that travels up the tree
co = co_array(hs_cypress)
hgt = co[:, 2].max()
hn = np.clip(co[:, 2] / hgt, 0, 1)
d = np.zeros_like(co); d[:, 0] = 0.040 * hn ** 2
add_key(hs_cypress, "sway", d)
for nm, fn in (("rustle_a", np.sin), ("rustle_b", np.cos)):
    d = np.zeros_like(co)
    d[:, 0] = 0.0065 * fn(2 * np.pi * 3.0 * hn) * np.sqrt(hn)
    add_key(hs_cypress, nm, d)

# ---------- camera and render settings ----------
cam_data = bpy.data.cameras.new("cam_main")
cam_data.sensor_fit = 'VERTICAL'; cam_data.sensor_height = 24.0
FRAME = 0.94  # cam_main shows the middle 94% of the painting; the rest is real paint in reserve for parallax
cam_data.lens = 24.0 * CAM_DIST / FRAME
cam = bpy.data.objects.new("cam_main", cam_data)
coll.objects.link(cam)
cam.parent = root
cam.location = (0, -CAM_DIST, 0)
cam.rotation_euler = (math.radians(90), 0, 0)
scene.camera = cam

for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try:
        scene.render.engine = eng
        break
    except TypeError:
        pass
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = False
world_ = bpy.data.worlds.new("w"); scene.world = world_
world_.use_nodes = True
world_.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.014, 0.03, 1)
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 92


def render(name, width=1600, aspect=ASPECT):
    scene.render.resolution_x = width
    scene.render.resolution_y = int(round(width / aspect))
    scene.render.resolution_percentage = 100
    scene.render.filepath = os.path.join(PREVIEWS, name)
    bpy.ops.render.render(write_still=True)


# 1. at rest, straight on: should match the painting
render("starry-night_1_rest.jpg")

# 2. everything sounding at once (strong poses), camera nudged to show parallax
for suf, ri, rr, o, u in star_objs:
    rr.scale = (1.22, 1.22, 1.22); rr.rotation_euler = (0, math.radians(14), 0)
moon_react.scale = (1.10,) * 3
steeple_react.rotation_euler = (0, math.radians(5), 0)
for suf, ri, rr, o in win_objs:
    rr.scale = (2.2,) * 3
hs_sky.data.shape_keys.key_blocks["flow_a"].value = 1.0
hs_cypress.data.shape_keys.key_blocks["sway"].value = 0.9
hs_cypress.data.shape_keys.key_blocks["rustle_a"].value = 1.0
cam.location = (0.06, -CAM_DIST, 0.0)
cam.rotation_euler = (math.radians(90), 0, math.atan(0.06 / CAM_DIST))
render("starry-night_2_reacting.jpg")

# 3. side view showing the depth layers
for suf, ri, rr, o, u in star_objs:
    rr.scale = (1, 1, 1); rr.rotation_euler = (0, 0, 0)
moon_react.scale = (1, 1, 1); steeple_react.rotation_euler = (0, 0, 0)
for suf, ri, rr, o in win_objs:
    rr.scale = (1, 1, 1)
for kb in list(hs_sky.data.shape_keys.key_blocks) + list(hs_cypress.data.shape_keys.key_blocks):
    kb.value = 0.0
root_scale_y = 3.0  # exaggerate the depth just for this picture
for k, e in L.items():
    e.location.y = -DEPTH[k] * (root_scale_y - 1)
cam.location = (1.75, -1.9, 0.25)
direction = Vector((0, 0.3, 0)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
cam_data.lens = 38
render("starry-night_3_layers.jpg", width=1600, aspect=1.6)
for e in L.values():
    e.location.y = 0
cam.location = (0, -CAM_DIST, 0); cam.rotation_euler = (math.radians(90), 0, 0); cam_data.lens = 24.0 * CAM_DIST / FRAME

# ---------- animation clips ----------

def bake(clip, target, path, seconds, fn, step=2):
    """Key target.path over `seconds` with fn(t) -> value, and park it on an NLA track named `clip`."""
    owner = target.id_data  # Object, or Key for shape keys
    if owner.animation_data is None:
        owner.animation_data_create()
    ad = owner.animation_data
    key = (owner.name, clip)
    act = _actions.get(key)
    if act is None:
        act = bpy.data.actions.new(f"{clip}.{owner.name}")
        _actions[key] = act
    ad.action = act
    rest = getattr(target, path)
    rest = rest.copy() if hasattr(rest, "copy") else rest
    last = int(round(seconds * FPS))
    frames = list(range(0, last, step)) + [last]
    for f in frames:
        setattr(target, path, fn(f / FPS))
        target.keyframe_insert(path, frame=1 + f)
    setattr(target, path, rest)
    ad.action = None


_actions = {}


def push_all():
    owners = {}
    for (owner_name, clip), act in _actions.items():
        owners.setdefault(owner_name, []).append((clip, act))
    for owner_name, lst in owners.items():
        owner = bpy.data.objects.get(owner_name) or bpy.data.shape_keys.get(owner_name)
        ad = owner.animation_data
        for clip, act in lst:
            tr = ad.nla_tracks.new()
            tr.name = clip
            st = tr.strips.new(clip, 1, act)
            st.name = clip
            tr.mute = True
        ad.action = None


def uni(s):
    return (s, s, s)


def pulse(t, peak):
    """0 -> 1 at t=peak -> back to ~0; smooth both ways."""
    if t <= 0:
        return 0.0
    x = t / peak
    return x * math.exp(1 - x)


TAU = 2 * math.pi

# idle (8 s loop)
T = 8.0
for i, (suf, ri, rr, o, u) in enumerate(star_objs):
    n, phase = (1 if i % 3 else 2), i * 1.9
    bake("idle", ri, "scale", T, lambda t, n=n, p=phase: uni(1 + 0.035 * math.sin(TAU * n * t / T + p)), step=4)
bake("idle", moon_idle, "scale", T, lambda t: uni(1 + 0.02 * math.sin(TAU * t / T)), step=4)
bake("idle", cyp_idle, "rotation_euler", T, lambda t: (0, math.radians(0.35) * math.sin(TAU * t / T), 0), step=4)
for i, (suf, ri, rr, o) in enumerate(win_objs):
    bake("idle", ri, "scale", T, lambda t, p=i * 2.3: uni(1 + 0.10 * math.sin(TAU * 2 * t / T + p)), step=4)

# react_* loops
T = 2.0
for i, (suf, ri, rr, o, u) in enumerate(star_objs):
    p = i * 1.3
    bake("react_stars", rr, "scale", T, lambda t, p=p: uni(1 + 0.16 * (0.5 - 0.5 * math.cos(TAU * t / T + p))))
    bake("react_stars", rr, "rotation_euler", T, lambda t, p=p: (0, math.radians(11) * math.sin(TAU * t / T + p), 0))
T = 4.0
bake("react_moon", moon_react, "scale", T, lambda t: uni(1 + 0.08 * (0.5 - 0.5 * math.cos(TAU * t / T))))
T = 1.5
bake("react_steeple", steeple_react, "rotation_euler", T, lambda t: (0, math.radians(2.4) * math.sin(TAU * t / T), 0))
T = 1.0
for i, (suf, ri, rr, o) in enumerate(win_objs):
    bake("react_village", rr, "scale", T, lambda t, p=i * 0.8: uni(1 + 0.7 * (0.5 - 0.5 * math.cos(TAU * t / T + p))))
T = 4.0
kb = hs_sky.data.shape_keys.key_blocks
bake("react_sky", kb["flow_a"], "value", T, lambda t: math.sin(TAU * t / T))
bake("react_sky", kb["flow_b"], "value", T, lambda t: math.cos(TAU * t / T))
T = 3.0
kb = hs_cypress.data.shape_keys.key_blocks
bake("react_cypress", kb["sway"], "value", T, lambda t: 0.7 * math.sin(TAU * t / T))
bake("react_cypress", kb["rustle_a"], "value", T, lambda t: math.sin(TAU * 2 * t / T))
bake("react_cypress", kb["rustle_b"], "value", T, lambda t: math.cos(TAU * 2 * t / T))

# tap_* one-shots (all return exactly to rest on the last frame)
def ended(fn, seconds, rest):
    return lambda t: rest if t >= seconds - 1e-6 else fn(t)

T = 1.2
order = sorted(star_objs, key=lambda s: s[4])
for i, (suf, ri, rr, o, u) in enumerate(order):
    delay = 0.03 * i
    bake("tap_stars", o, "scale", T, ended(lambda t, d=delay: uni(1 + 0.45 * pulse(t - d, 0.12)), T, uni(1)), step=1)
bake("tap_moon", hs_moon, "scale", T, ended(lambda t: uni(1 + 0.18 * pulse(t, 0.18)), T, uni(1)), step=1)
T = 1.5
bake("tap_steeple", hs_steeple, "rotation_euler", T,
     ended(lambda t: (0, math.radians(4.5) * math.exp(-3.2 * t) * math.sin(TAU * 2.5 * t), 0), T, (0, 0, 0)), step=1)
bake("tap_sky", rig_tap_sky, "scale", T, ended(lambda t: uni(1 + 0.022 * pulse(t, 0.3)), T, uni(1)), step=1)
T = 1.4
bake("tap_cypress", cyp_tap, "rotation_euler", T,
     ended(lambda t: (0, math.radians(1.8) * math.exp(-3.0 * t) * math.sin(TAU * 2.0 * t), 0), T, (0, 0, 0)), step=1)
T = 1.0
for i, (suf, ri, rr, o) in enumerate(win_objs):
    bake("tap_village", o, "scale", T, ended(lambda t, d=0.04 * i: uni(1 + 1.3 * pulse(t - d, 0.1)), T, uni(1)), step=1)

push_all()
scene.frame_start, scene.frame_end = 1, 1 + int(8 * FPS)
scene.frame_set(1)

scene.render.resolution_x = 1600
scene.render.resolution_y = int(round(1600 / ASPECT))  # cam_main's exported aspect ratio comes from here
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "starry-night.blend"))

bpy.ops.export_scene.gltf(
    filepath=os.path.join(BUILD, "starry-night.glb"),
    export_format='GLB',
    export_yup=True,
    export_extras=True,
    export_cameras=True,
    export_image_format='WEBP',
    export_image_quality=88,
    export_morph=True,
    export_morph_normal=False,
    export_animations=True,
    export_animation_mode='NLA_TRACKS',
    export_anim_slide_to_zero=True,
    export_frame_range=False,
    export_optimize_animation_size=False,
)
print("EXPORT_OK")

# ---------- motion preview (not saved to the .blend): the loops all running, then each tap ----------
SECONDS = 12
taps = {"tap_stars": 2.0, "tap_moon": 4.0, "tap_steeple": 6.0, "tap_cypress": 8.0, "tap_village": 9.5, "tap_sky": 10.5}
for owner in list(bpy.data.objects) + list(bpy.data.shape_keys):
    ad = owner.animation_data
    if not ad:
        continue
    for tr in ad.nla_tracks:
        st = tr.strips[0]
        length = st.action_frame_end - st.action_frame_start
        if tr.name in taps:
            st.frame_start = 1 + taps[tr.name] * FPS
            st.frame_end = st.frame_start + length
            st.extrapolation = 'HOLD'
        else:
            st.repeat = math.ceil(SECONDS * FPS / length)
        tr.mute = False
scene.frame_start, scene.frame_end = 1, SECONDS * FPS
scene.render.resolution_x = 1000
scene.render.resolution_y = int(round(1000 / ASPECT / 2) * 2)
try:
    scene.render.image_settings.media_type = 'VIDEO'
except Exception:
    pass
scene.render.image_settings.file_format = 'FFMPEG'
scene.render.ffmpeg.format = 'MPEG4'
scene.render.ffmpeg.codec = 'H264'
scene.render.ffmpeg.constant_rate_factor = 'HIGH'
scene.render.filepath = os.path.join(PREVIEWS, "starry-night_4_motion.mp4")
bpy.ops.render.render(animation=True)
print("SCENE_OK")
