"""The Dream as an object: the canvas in a frame, to turn and look across, after MoMA's own 3D
model of The Starry Night (Sketchfab 756b03a918544497b7a4ba644e37550b: a photogrammetric scan of
the canvas surface, texture + normal map, "frame digitally added").

What that model is: the flat painting, at its real size, whose only depth is the paint surface
itself (millimetres), in a thin black floater frame with a gap round the canvas. No scene depth.

Here: the source photo byte for byte as the colour; a paint-surface height map estimated from the
photo (there is no scan of The Dream) used for a normal map and a few millimetres of relief; a
black floater frame. The colour is emitted, so it is the photo's pixels under any lighting; lights
only add the sheen that shows the surface as the canvas turns.

  Blender -b --factory-startup --python td_canvas.py [-- --video]
"""
import bpy, bmesh, os, sys, math, shutil
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sn_common as sc
import td_common as td

ROOT = td.ROOT
OUT = os.path.join(ROOT, "build", "the-dream-canvas")
PREV = os.path.join(ROOT, "previews", "the-dream-canvas")
os.makedirs(OUT, exist_ok=True); os.makedirs(PREV, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TEX = os.path.join(OUT, "the-dream.jpg"); NRM = os.path.join(OUT, "the-dream_normal.jpg")
shutil.copyfile(td.SRC, TEX)                       # the painting, unchanged

ASPECT = 3840 / 2614
PW = 2.985; PH = PW / ASPECT                       # metres: the real canvas is 298.5 cm wide
THICK = 0.035                                      # stretcher depth
RELIEF = 0.003                                     # tallest paint ridge
NU, NV = 480, 326

# ---------------- paint surface, estimated from the photo ----------------
HW = 2560; HH = int(round(HW / ASPECT))
rgb = sc.resize(sc.load(td.SRC), HW, HH)[..., :3]
lum = (rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)).astype(np.float32)
# light paint was laid over dark: outlines of leaves and petals stand up as low ridges
H = np.clip(lum - sc.blur(lum, 5), -0.15, 0.15) + 0.6 * (sc.blur(lum, 1) - sc.blur(lum, 3))
# the weave of the canvas under thin paint
yy, xx = np.mgrid[0:HH, 0:HW].astype(np.float32)
H = H + 0.004 * np.sin(xx * (2 * math.pi / 3.0)) * np.sin(yy * (2 * math.pi / 3.0))
H = H.astype(np.float32)

S = 4.0
dx = np.zeros_like(H); dy = np.zeros_like(H)
dx[:, 1:-1] = (H[:, 2:] - H[:, :-2]) * 0.5; dy[1:-1, :] = (H[2:, :] - H[:-2, :]) * 0.5   # dy: down the image
n = np.dstack([-S * dx, S * dy, np.ones_like(H)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
nimg = bpy.data.images.new("nrm", HW, HH, alpha=False, is_data=True)
nimg.pixels.foreach_set(np.ascontiguousarray(np.dstack([n * 0.5 + 0.5, np.ones_like(H)])[::-1]).astype(np.float32).ravel())
bpy.context.scene.render.image_settings.quality = 92
nimg.filepath_raw = NRM; nimg.file_format = 'JPEG'; nimg.save(); bpy.data.images.remove(nimg)

Hs = sc.blur(H, 3)
def height_at(u, v):
    x = np.clip(u * HW - 0.5, 0, HW - 1.001); y = np.clip(v * HH - 0.5, 0, HH - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
    return (Hs[y0, x0] * (1 - fx) * (1 - fy) + Hs[y0, x0 + 1] * fx * (1 - fy)
            + Hs[y0 + 1, x0] * (1 - fx) * fy + Hs[y0 + 1, x0 + 1] * fx * fy)

# ---------------- scene ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.name = "The Dream"
root = bpy.data.objects.new("the_dream", None); scene.collection.objects.link(root)

def principled(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree, next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")

# the painted surface: the photo is emitted (exact under any light); black base; a varnish-like sheen
M_PAINT, nt, bsdf = principled("m_painting")
img = bpy.data.images.load(TEX)
tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.extension = 'EXTEND'
bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"]); bsdf.inputs["Emission Strength"].default_value = 1.0
bsdf.inputs["Roughness"].default_value = 0.5
bsdf.inputs["Specular IOR Level"].default_value = 0.3
nimg = bpy.data.images.load(NRM); nimg.colorspace_settings.name = 'Non-Color'
ntex = nt.nodes.new("ShaderNodeTexImage"); ntex.image = nimg; ntex.extension = 'EXTEND'
nmap = nt.nodes.new("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 1.0
nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"]); nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

M_EDGE, _, b = principled("m_canvas_edge")
b.inputs["Base Color"].default_value = (0.42, 0.36, 0.27, 1); b.inputs["Roughness"].default_value = 0.9
M_FRAME, _, b = principled("m_frame")
b.inputs["Base Color"].default_value = (0.012, 0.012, 0.013, 1); b.inputs["Roughness"].default_value = 0.45

# canvas face. Blender: X right, Z up, viewer on -Y; the paint faces -Y.
us = np.linspace(0, 1, NU + 1); vs = np.linspace(0, 1, NV + 1)
UU, VV = np.meshgrid(us, vs)
Y = -np.clip(height_at(UU, VV) / 0.10, -1, 1) * RELIEF
verts = np.stack([(UU - 0.5) * PW, Y, (0.5 - VV) * PH], -1).reshape(-1, 3)
idx = np.arange((NU + 1) * (NV + 1)).reshape(NV + 1, NU + 1)
faces = np.stack([idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:], idx[:-1, :-1]], -1).reshape(-1, 4)
me = bpy.data.meshes.new("painting"); me.from_pydata(verts.tolist(), [], faces.tolist())
uvl = me.uv_layers.new(name="UVMap")
loops = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", loops)
uvl.data.foreach_set("uv", np.stack([UU, 1.0 - VV], -1).reshape(-1, 2)[loops].ravel())
me.materials.append(M_PAINT)
for p in me.polygons: p.use_smooth = True
painting = bpy.data.objects.new("painting", me); scene.collection.objects.link(painting); painting.parent = root

def box_ring(name, mat, inner, outer, y0, y1, back=True):
    """A rectangular tube round the canvas from half-sizes inner to outer, between depths y0 < y1."""
    bm = bmesh.new()
    c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    def ring(h, y): return [bm.verts.new((sx * h[0], y, sz * h[1])) for sx, sz in c]
    loop = [ring(inner, y1), ring(inner, y0), ring(outer, y0), ring(outer, y1)]
    for a, b_ in zip(loop[:-1], loop[1:]):
        for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b_[(i + 1) % 4], b_[i]))
    if back: bm.faces.new(tuple(reversed(loop[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free(); m.materials.append(mat)
    o = bpy.data.objects.new(name, m); scene.collection.objects.link(o); o.parent = root
    return o

hx, hz = PW / 2, PH / 2
# the sides of the stretched canvas
bm = bmesh.new(); c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
a = [bm.verts.new((sx * hx, 0.0, sz * hz)) for sx, sz in c]; b_ = [bm.verts.new((sx * hx, THICK, sz * hz)) for sx, sz in c]
for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b_[(i + 1) % 4], b_[i]))
bm.faces.new(tuple(reversed(b_))); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
em = bpy.data.meshes.new("canvas_edge"); bm.to_mesh(em); bm.free(); em.materials.append(M_EDGE)
eo = bpy.data.objects.new("canvas_edge", em); scene.collection.objects.link(eo); eo.parent = root
# floater frame: a gap, then a thin black wall standing a little proud of the paint, and a floor behind
GAP = 0.018; WALL = 0.03; PROUD = 0.012; DEEP = THICK + 0.03
box_ring("frame", M_FRAME, (hx + GAP, hz + GAP), (hx + GAP + WALL, hz + GAP + WALL), -PROUD, DEEP)
fl = bpy.data.meshes.new("frame_floor")
fl.from_pydata([(-hx - GAP, THICK, -hz - GAP), (hx + GAP, THICK, -hz - GAP), (hx + GAP, THICK, hz + GAP), (-hx - GAP, THICK, hz + GAP)], [], [(0, 3, 2, 1)])
fl.materials.append(M_FRAME)
fo = bpy.data.objects.new("frame_floor", fl); scene.collection.objects.link(fo); fo.parent = root

def camera(name, pos, target=(0, 0, 0), lens=50):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.sensor_width = 36; cd.clip_start = 0.02
    cobj = bpy.data.objects.new(name, cd); scene.collection.objects.link(cobj); cobj.parent = root
    cobj.location = pos
    t = np.array(target, dtype=float) - np.array(pos, dtype=float)
    cobj.rotation_euler = (math.atan2(math.hypot(t[0], t[1]), -t[2]), 0, math.atan2(-t[0], t[1]))
    return cobj
CAM_D = 5.4
cam = camera("cam_main", (0, -CAM_D, 0)); scene.camera = cam

# gallery light: one soft lamp high on the left, pale grey room
ld = bpy.data.lights.new("lamp", 'AREA'); ld.energy = 70; ld.size = 1.6
lamp = bpy.data.objects.new("lamp", ld); scene.collection.objects.link(lamp)
lamp.location = (-3.2, -3.4, 2.6)
t = -np.array(lamp.location); lamp.rotation_euler = (math.atan2(math.hypot(t[0], t[1]), -t[2]), 0, math.atan2(-t[0], t[1]))
w = bpy.data.worlds.new("w"); w.use_nodes = True; wn = w.node_tree
bg = wn.nodes["Background"]; lp = wn.nodes.new("ShaderNodeLightPath"); mixn = wn.nodes.new("ShaderNodeMix"); mixn.data_type = 'RGBA'
wn.links.new(lp.outputs["Is Camera Ray"], mixn.inputs[0])
mixn.inputs[6].default_value = (0.02, 0.02, 0.02, 1); mixn.inputs[7].default_value = (0.78, 0.78, 0.78, 1)
wn.links.new(mixn.outputs[2], bg.inputs[0]); scene.world = w
scene.render.engine = 'BLENDER_EEVEE'; scene.view_settings.view_transform = 'Standard'
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 93

def orbit(yaw, pitch=0.0, dist=CAM_D):
    y, p = math.radians(yaw), math.radians(pitch)
    return (dist * math.sin(y) * math.cos(p), -dist * math.cos(y) * math.cos(p), dist * math.sin(p))

def shot(name, pos, target=(0, 0, 0), wpx=1920, lens=50):
    cobj = camera("tmp", pos, target, lens); scene.camera = cobj
    scene.render.resolution_x = wpx; scene.render.resolution_y = int(wpx * 9 / 16)
    scene.render.filepath = os.path.join(PREV, name); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cobj); scene.camera = cam

shot("the-dream-canvas_1_front.jpg", orbit(0))
shot("the-dream-canvas_2_turned-left.jpg", orbit(-38, 6))
shot("the-dream-canvas_3_turned-right.jpg", orbit(40, -8, 4.6))
shot("the-dream-canvas_4_close-lions.jpg", (-0.75, -0.75, -0.05), (0.25, 0, -0.32))
shot("the-dream-canvas_5_close-corner.jpg", (-1.75, -0.5, 0.75), (-1.3, 0, 0.95))

if "--video" in ARGS:
    scene.render.resolution_x = 1280; scene.render.resolution_y = 720
    fd = os.path.join(PREV, "frames"); os.makedirs(fd, exist_ok=True); N = 192
    for f in range(N):
        t = f / N * 2 * math.pi
        zoom = (0.5 - 0.5 * math.cos(t)) ** 2
        cobj = camera("tmp", orbit(42 * math.sin(t), 10 * math.sin(2 * t), CAM_D - 2.6 * zoom), (0.3 * zoom, 0, -0.25 * zoom))
        scene.camera = cobj
        scene.render.filepath = os.path.join(fd, f"f{f:04d}.jpg"); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cobj)
    scene.camera = cam

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "the-dream.blend"))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "the-dream.glb"), export_format='GLB',
                          export_image_format='AUTO', export_cameras=True, export_lights=True,
                          export_extras=True, export_yup=True, export_apply=True)
print("TRIS", sum(len(p.vertices) - 2 for o in scene.objects if o.type == 'MESH' for p in o.data.polygons))
print("CANVAS_OK")
