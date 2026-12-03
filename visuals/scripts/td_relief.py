"""The Dream as a framed relief: the painting's own pixels, untouched, on one surface that is
pushed back and forward in depth, set in a frame the visitor can turn.

Nothing is cut out, repainted, recoloured or duplicated. The texture is the source photo, byte for
byte; every vertex keeps the (u, v) it has in the flat painting and moves only along the view axis,
so from straight in front the scene is exactly the painting.

  Blender -b --factory-startup --python td_relief.py [-- --video]
"""
import bpy, bmesh, os, sys, math, shutil, hashlib
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sn_common as sc
import td_common as td

ROOT = td.ROOT
OUT = os.path.join(ROOT, "build", "the-dream-relief")
PREV = os.path.join(ROOT, "previews", "the-dream-relief")
os.makedirs(OUT, exist_ok=True); os.makedirs(PREV, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
TEX = os.path.join(OUT, "the-dream.jpg")
shutil.copyfile(td.SRC, TEX)                      # the painting, unchanged

W_IMG, H_IMG = 3840, 2614
ASPECT = W_IMG / H_IMG
PW = 3.0; PH = PW / ASPECT                        # painting size in scene units
DEPTH = 0.42                                      # sky sits this far behind the nearest leaves
NU, NV = 432, 294                                 # relief grid
CAM_D = 4.6                                       # cam_main stands this far in front

# ---------------- depth map (0 = far, 1 = near), from the painting itself ----------------
DW = 960; DH = int(round(DW / ASPECT))
rgb = sc.resize(sc.load(td.SRC), DW, DH)[..., :3]
lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
V = ((np.arange(DH) + 0.5) / DH)[:, None] * np.ones((1, DW), dtype=np.float32)
U = np.ones((DH, 1), dtype=np.float32) * ((np.arange(DW) + 0.5) / DW)[None, :]

d = 0.26 + 0.22 * V                               # the jungle wall, nearer towards the ground

def raise_to(mask, val):
    global d
    d = d + mask * np.maximum(val - d, 0.0)

def soft_poly(poly, r=5):
    return sc.blur(sc.poly_mask(poly, DW, DH), r)

def soft_ellipse(cu, cv, ru, rv, power=2.0):
    q = ((U - cu) / ru) ** 2 + ((V - cv) / rv) ** 2
    return np.clip(1.0 - q, 0, 1) ** (1.0 / power)

def box_ellipse(box, grow=1.1, power=2.0):
    u0, v0, u1, v1 = box
    return soft_ellipse((u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2 * grow, (v1 - v0) / 2 * grow, power)

# animals in the undergrowth
LIFT = {"lions": 0.60, "elephant": 0.44, "birds_a": 0.40, "birds_b": 0.40, "monkeys": 0.38, "snake": 0.70}
for name, box, _ in td.ANIMALS:
    raise_to(box_ellipse(box), LIFT[name])
# the flute player
raise_to(box_ellipse(td.FLUTE_BOX, 1.0, 3.0), 0.54)
# lotus flowers, on their stems in front of the wall
for _, cu, cv, r in td.LOTUS:
    raise_to(soft_ellipse(cu, cv, r, r * ASPECT), 0.50 + 0.25 * cv)
# the sofa and the dreamer on it
SOFA = [(0.012, 0.60), (0.04, 0.555), (0.11, 0.45), (0.17, 0.44), (0.20, 0.52), (0.32, 0.505),
        (0.335, 0.535), (0.40, 0.565), (0.44, 0.66), (0.44, 0.82), (0.35, 0.83), (0.18, 0.81),
        (0.11, 0.745), (0.02, 0.715)]
raise_to(soft_poly(SOFA, 7), 0.66)
DREAMER = [(0.105, 0.47), (0.135, 0.44), (0.17, 0.445), (0.19, 0.52), (0.31, 0.505), (0.325, 0.53),
           (0.22, 0.57), (0.26, 0.63), (0.33, 0.70), (0.40, 0.745), (0.41, 0.80), (0.36, 0.80),
           (0.25, 0.745), (0.17, 0.72), (0.12, 0.64), (0.10, 0.56)]
raise_to(soft_poly(DREAMER, 5), 0.74)
# the foreground plants
front = sc.blur(sc.below_line(td.FRONT_LINE, DW, DH), 8)
raise_to(front, 0.84 + 0.16 * np.clip((V - 0.74) / 0.26, 0, 1))

# fine relief: lit leaves stand a little proud of the dark between them
fine = np.clip(sc.blur(lum, 2) - sc.blur(lum, 14), -0.12, 0.12)
d = d + 0.35 * fine

# the sky: pale and blue-grey, top of the picture only. It goes right to the back.
sky = ((lum > 0.40) & (rgb[..., 2] > rgb[..., 0] + 0.01) & (rgb[..., 1] > rgb[..., 0] - 0.01)
       & (V < td.SKY_BOTTOM)).astype(np.float32)
mu, mv, mr = td.MOON
moon = (((U - mu) ** 2 + ((V - mv) / ASPECT) ** 2) < (mr * 1.15) ** 2).astype(np.float32)
sky = np.maximum(sky, moon)
sky = sc.blur((sc.blur(sky, 2) > 0.5).astype(np.float32), 2)   # drop specks, soften the edge
d = d * (1.0 - sky) + 0.04 * moon * sky

d = np.clip(sc.blur(d, 2), 0.0, 1.0)
sc.save(d, os.path.join(OUT, "the-dream_depth.png"))

def depth_at(u, v):
    x = np.clip(u * DW - 0.5, 0, DW - 1.001); y = np.clip(v * DH - 0.5, 0, DH - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
    return (d[y0, x0] * (1 - fx) * (1 - fy) + d[y0, x0 + 1] * fx * (1 - fy)
            + d[y0 + 1, x0] * (1 - fx) * fy + d[y0 + 1, x0 + 1] * fx * fy)

# ---------------- scene ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene; scene.name = "The Dream"
root = bpy.data.objects.new("the_dream", None); scene.collection.objects.link(root)

img = bpy.data.images.load(TEX)

def unlit(name, image=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial"); mix = nt.nodes.new("ShaderNodeMixShader")
    lp = nt.nodes.new("ShaderNodeLightPath"); tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    em = nt.nodes.new("ShaderNodeEmission")
    if image:
        tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = image; tex.extension = 'EXTEND'
        nt.links.new(tex.outputs["Color"], em.inputs["Color"])
    else:
        col = nt.nodes.new("ShaderNodeVertexColor"); col.layer_name = "Col"
        nt.links.new(col.outputs["Color"], em.inputs["Color"])
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1]); nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m

M_PAINT = unlit("m_painting", img)
M_FRAME = unlit("m_frame")

# the relief. Blender: X right, Z up, viewer on -Y looking +Y; near = -Y.
us = np.linspace(0, 1, NU + 1); vs = np.linspace(0, 1, NV + 1)
UU, VV = np.meshgrid(us, vs)
DD = depth_at(UU, VV)
Y = (1.0 - DD) * DEPTH                                                # sky at +DEPTH, front at 0
# Each point slides along its own line of sight from cam_main, so from there the relief is
# exactly the flat painting.
S = (CAM_D + Y) / CAM_D
X = (UU - 0.5) * PW * S; Z = (0.5 - VV) * PH * S
verts = np.stack([X, Y, Z], -1).reshape(-1, 3)
idx = np.arange((NU + 1) * (NV + 1)).reshape(NV + 1, NU + 1)
faces = np.stack([idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:], idx[:-1, :-1]], -1).reshape(-1, 4)
me = bpy.data.meshes.new("painting")
me.from_pydata(verts.tolist(), [], faces.tolist())
uvl = me.uv_layers.new(name="UVMap")
uv = np.stack([UU, 1.0 - VV], -1).reshape(-1, 2)
loops = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get("vertex_index", loops)
uvl.data.foreach_set("uv", uv[loops].ravel())
me.materials.append(M_PAINT)
for p in me.polygons: p.use_smooth = True
painting = bpy.data.objects.new("painting", me); scene.collection.objects.link(painting); painting.parent = root

# the frame: a moulded profile swept round the painting, plus a back board. Shading is baked
# into vertex colours so it needs no lights.
LIP = 0.012                      # how far the frame overlaps the edge of the canvas
# profile: (outward from the sight edge, y), y negative = towards the viewer
PROFILE = [(0.0, DEPTH + 0.01), (0.0, -0.035), (0.03, -0.06), (0.07, -0.075), (0.10, -0.06),
           (0.14, -0.085), (0.19, -0.10), (0.215, -0.085), (0.22, DEPTH + 0.05)]
GOLD = np.array([0.33, 0.21, 0.07]); SUN = np.array([-0.35, -0.75, 0.55]); SUN /= np.linalg.norm(SUN)
bm = bmesh.new()
hx, hz = PW / 2 - LIP, PH / 2 - LIP
corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
rings = []
for o, y in PROFILE:
    k = (CAM_D + y) / CAM_D if o == 0.0 else 1.0     # the inner wall lies along the sight lines
    rings.append([bm.verts.new((sx * (hx * k + o), y, sz * (hz * k + o))) for sx, sz in corners])
for a, b in zip(rings[:-1], rings[1:]):
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((a[i], a[j], b[j], b[i]))
bm.faces.new(tuple(reversed(rings[-1])))                    # back board
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
fme = bpy.data.meshes.new("frame"); bm.to_mesh(fme); bm.free()
col = fme.color_attributes.new("Col", 'BYTE_COLOR', 'CORNER')
for p in fme.polygons:
    n = np.array(p.normal); k = 0.42 + 0.58 * max(0.0, float(n @ SUN)) + 0.12 * max(0.0, n[2])
    c = np.clip(GOLD * k * 1.25, 0, 1) if n[1] < 0.9 else np.array([0.05, 0.045, 0.04])
    if p.index < 4: c = np.array([0.012, 0.014, 0.012])    # inside of the box: in shadow
    for li in p.loop_indices: col.data[li].color = (c[0], c[1], c[2], 1.0)
fme.materials.append(M_FRAME)
frame = bpy.data.objects.new("frame", fme); scene.collection.objects.link(frame); frame.parent = root

# cameras
def camera(name, pos, lens=50, target=None):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.sensor_width = 36
    c = bpy.data.objects.new(name, cd); scene.collection.objects.link(c); c.parent = root
    c.location = pos
    t = np.array(target if target is not None else [0, DEPTH * 0.5, 0]) - np.array(pos)
    c.rotation_euler = (math.atan2(math.hypot(t[0], t[1]), -t[2]), 0, math.atan2(-t[0], t[1]))
    return c
cam = camera("cam_main", (0, -CAM_D, 0)); scene.camera = cam

scene.render.engine = 'BLENDER_EEVEE'
scene.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new("w"); w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.045, 0.045, 0.05, 1); scene.world = w
scene.render.image_settings.file_format = 'JPEG'; scene.render.image_settings.quality = 92

def orbit(yaw, pitch=0.0, dist=4.6):
    y, p = math.radians(yaw), math.radians(pitch)
    return (dist * math.sin(y) * math.cos(p), DEPTH * 0.5 - dist * math.cos(y) * math.cos(p), dist * math.sin(p))

def shot(name, pos, wpx=1600):
    c = camera("tmp", pos); scene.camera = c
    scene.render.resolution_x = wpx; scene.render.resolution_y = int(wpx * 0.72)
    scene.render.filepath = os.path.join(PREV, name); bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(c); scene.camera = cam

shot("the-dream-relief_1_front.jpg", orbit(0))
shot("the-dream-relief_2_left.jpg", orbit(-32, 4))
shot("the-dream-relief_3_right.jpg", orbit(32, 4))
shot("the-dream-relief_4_low-close.jpg", orbit(22, -14, 2.6))
shot("the-dream-relief_5_edge-on.jpg", orbit(68, 6, 4.2))

if "--video" in ARGS:
    scene.render.resolution_x = 1280; scene.render.resolution_y = 720
    N = 168
    fd = os.path.join(PREV, "frames"); os.makedirs(fd, exist_ok=True)
    for f in range(N):
        t = f / N * 2 * math.pi
        c = camera("tmp", orbit(34 * math.sin(t), 9 * math.sin(2 * t), 4.3 - 0.9 * (0.5 - 0.5 * math.cos(t)) ** 2))
        scene.camera = c
        scene.render.filepath = os.path.join(fd, f"f{f:04d}.jpg"); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(c)
    scene.camera = cam

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "the-dream.blend"))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "the-dream.glb"), export_format='GLB',
                          export_image_format='AUTO', export_cameras=True, export_extras=True,
                          export_yup=True, export_apply=True)
print("TRIS", sum(len(p.vertices) - 2 for p in me.polygons) + sum(len(p.vertices) - 2 for p in fme.polygons))
print("SRC_MD5", hashlib.md5(open(td.SRC, "rb").read()).hexdigest())
print("RELIEF_OK")
