# Sound Collector crank box, v2: sized from measured parts.
# Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python build_crankbox.py
import bpy, bmesh, math, os
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.dirname(os.path.abspath(__file__))
MM = 0.001

# ---------- measured parts (mm, leeway already included) ----------
PHONE_L, PHONE_W, PHONE_T = 150.0, 72.0, 10.0     # phone pocket, no case
BOARD_D, BOARD_T = 48.0, 12.0                     # Waveshare round board
WINDOW_D = 42.0                                   # display opening in the knob
PORT_W, PORT_T = 12.0, 5.0                        # USB-C port, 6 o'clock, back half of the board
BATT_L, BATT_W, BATT_T = 45.0, 28.0, 9.0          # battery, sits behind the board
# real iPhone 17 body drawn inside the pocket
PH_L, PH_H, PH_T = 149.6, 71.5, 7.95

# ---------- derived box (X length, Y depth, Z height) ----------
WALL = 3.0
BAY = 27.5                                        # cable bay at the crank end
DIV = 2.5                                         # divider between phone and bay
BOX_L = WALL + PHONE_L + DIV + BAY + WALL         # 186
BOX_D, BOX_H = 40.0, 86.0
hx, hy = BOX_L / 2, BOX_D / 2
SLOT_X0 = -hx + WALL
SLOT_X1 = SLOT_X0 + PHONE_L
SLOT_Y0 = -hy + WALL
SLOT_Y1 = SLOT_Y0 + PHONE_T
FLOOR_Z = 10.5
BAY_X0, BAY_X1 = SLOT_X1 + DIV, hx - WALL
PH_CX = (SLOT_X0 + SLOT_X1) / 2
PH_Y0 = SLOT_Y0 + 0.3
PORT_Y = PH_Y0 + PH_T / 2                         # phone USB-C port centre
PORT_Z = FLOOR_Z + PH_H / 2

# ---------- derived knob ----------
AXLE_Z = 50.0
BATT_DIAG = math.hypot(BATT_L, BATT_W)            # 53: battery needs a wider bore than the board
BATT_BORE = math.ceil(BATT_DIAG) + 1.0            # 54
HUB_R = BATT_BORE / 2 + 6.0                       # 33: 6 mm wall takes the lid pegs                       # 31
CAP_T, LIP_T = 6.0, 2.0                          # thick back so the axle pin presses 5 mm in
X_CAP = hx + 6.0                                  # back cap starts after the axle boss
X_BATT = X_CAP + CAP_T
X_BOARD = X_BATT + BATT_T
X_LIP = X_BOARD + BOARD_T
X_FRONT = X_LIP + LIP_T
X_PORT = X_BOARD + 0.5 + PORT_T / 2               # port centre, in the board's back half
SLOT_W, SLOT_T = 13.0, 7.0                        # charging opening (fits a USB-C plug shell)
ARM_R = 60.0

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = "Crank Box"
col = scene.collection


def mat(name, color, rough=0.5, metal=0.0, emit_img=None, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit_img is not None:
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = emit_img
        nt.links.new(t.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = strength
    return m


def finish(bm, name, material, smooth=True, bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    if material:
        me.materials.append(material)
    if bevel:
        bv = ob.modifiers.new("Bevel", "BEVEL")
        bv.width = bevel * MM
        bv.segments = 3
        bv.limit_method = "ANGLE"
        bv.angle_limit = math.radians(40)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
        es = ob.modifiers.new("Split", "EDGE_SPLIT")
        es.split_angle = math.radians(35)
    return ob


def rbox(name, x0, x1, y0, y1, z0, z1, r=0.0, material=None, seg=10, bevel=0.0, uv=False):
    """Box whose XZ outline has corner radius r, extruded along Y. mm in."""
    if r <= 0:
        pts = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    else:
        pts = []
        for cx, cz, a0 in ((x1 - r, z0 + r, -90), (x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180)):
            for i in range(seg + 1):
                a = math.radians(a0 + 90 * i / seg)
                pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    bm = bmesh.new()
    front = [bm.verts.new((x * MM, y0 * MM, z * MM)) for x, z in pts]
    back = [bm.verts.new((x * MM, y1 * MM, z * MM)) for x, z in pts]
    n = len(pts)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if uv:
        layer = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for l in f.loops:
                l[layer].uv = ((l.vert.co.x / MM - x0) / (x1 - x0), (l.vert.co.z / MM - z0) / (z1 - z0))
    return finish(bm, name, material, bevel=bevel)


def cyl(name, r, a0, a1, c1, c2, material=None, axis="X", seg=72, bevel=0.0, uv=False):
    """Cylinder along X from a0..a1 centred at (y=c1, z=c2); or along Y centred at (x=c1, z=c2)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r * MM, radius2=r * MM, depth=(a1 - a0) * MM)
    if uv:
        layer = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            for l in f.loops:
                l[layer].uv = (l.vert.co.x / (2 * r * MM) + .5, l.vert.co.y / (2 * r * MM) + .5)
    mid = (a0 + a1) / 2
    if axis == "X":
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=Matrix.Rotation(math.radians(90), 3, "Y"))
        bmesh.ops.translate(bm, verts=bm.verts[:], vec=(mid * MM, c1 * MM, c2 * MM))
    else:
        bmesh.ops.rotate(bm, verts=bm.verts[:], matrix=Matrix.Rotation(math.radians(90), 3, "X"))
        bmesh.ops.translate(bm, verts=bm.verts[:], vec=(c1 * MM, mid * MM, c2 * MM))
    return finish(bm, name, material, bevel=bevel)


def cut(target, cutter):
    m = target.modifiers.new("cut", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.object = cutter
    bpy.context.view_layer.objects.active = target
    while target.modifiers[0] != m:
        bpy.ops.object.modifier_move_up(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def pond_image(name, w, h, crosshair=True, round_face=False):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w, y / h
    top, mid, bot = np.array([.36, .42, .78]), np.array([.22, .46, .62]), np.array([.10, .36, .32])
    t = v[..., None]
    img = np.where(t > .5, mid + (top - mid) * (t - .5) * 2, bot + (mid - bot) * t * 2)
    asp = w / h
    pads = [(.18, .72, .075), (.70, .66, .085), (.34, .28, .09), (.80, .25, .07), (.5, .5, .1), (.10, .22, .06), (.92, .80, .05)]
    for px, py, pr in pads:
        d = np.sqrt(((u - px) * asp) ** 2 + ((v - py) * 1.9) ** 2)
        ang = np.arctan2((v - py) * 1.9, (u - px) * asp)
        m = (d < pr) & ~((np.abs(ang - .5) < .22) & (d > pr * .15))
        img[m] = np.array([.30, .52, .24]) * (1 - .35 * (d[m] / pr))[:, None]
    d = np.sqrt(((u - .73) * asp) ** 2 + (v - .70) ** 2)
    img[d < .035] = [.95, .55, .70]
    img[d < .014] = [1, .85, .4]
    if crosshair:
        d = np.sqrt(((u - .5) * asp) ** 2 + (v - .5) ** 2)
        ring = np.abs(d - .16) < .008
        tick = ((np.abs(u - .5) * asp < .006) & (np.abs(v - .5) > .2) & (np.abs(v - .5) < .27)) | \
               ((np.abs(v - .5) < .006) & (np.abs(u - .5) * asp > .2) & (np.abs(u - .5) * asp < .27))
        img[ring | tick] = [1, 1, 1]
        pill = (np.abs(u - .5) * asp < .42) & (np.abs(v - .1) < .045)
        img[pill] = img[pill] * .25
        dots = np.zeros_like(pill)
        for i in range(9):
            dots |= np.sqrt(((u - .5) * asp - (-.3 + i * .075)) ** 2 + (v - .1) ** 2) < (.012 + .008 * math.sin(i * 1.3) ** 2)
        img[dots] = [.95, .45, .62]
    if crosshair:
        band = v > .80
        img[band] = [.04, .04, .05]
        k = np.round((u - .06) / .022)
        near = np.abs(u - (.06 + k * .022)) * asp < .004
        span = (u > .055) & (u < .945)
        ticks = band & span & near & (v > .86) & (v < np.where(k % 5 == 0, .95, .91))
        base = band & span & (np.abs(v - .86) < .006)
        img[base | ticks] = [.92, .88, .75]
        img[band & (np.abs(u - .61) * asp < .008)] = [.9, .15, .08]
    if round_face:
        d = np.sqrt((u - .5) ** 2 + (v - .5) ** 2)
        groove = (np.abs(np.sin(d * 120)) > .96) & (d < .48)
        img[groove] *= .8
        img[d < .03] = [1, 1, 1]
    rgba = np.concatenate([np.clip(img, 0, 1), np.ones((h, w, 1), np.float32)], axis=2)
    im = bpy.data.images.new(name, w, h)
    im.pixels.foreach_set(rgba.astype(np.float32).ravel())
    im.pack()
    return im


# ---------- materials ----------
RED = mat("Body red", (0.80, 0.075, 0.02), rough=0.42)
CREAM = mat("Cream faceplate", (0.80, 0.70, 0.50), rough=0.5)
BLACK = mat("Black plastic", (0.015, 0.015, 0.017), rough=0.35)
STEEL = mat("Steel", (0.72, 0.73, 0.75), rough=0.22, metal=1.0)
ALU = mat("Phone aluminium", (0.82, 0.83, 0.86), rough=0.3, metal=1.0)
GLASS = mat("Glass black", (0.02, 0.02, 0.025), rough=0.08)
LENS = mat("Lens", (0.01, 0.01, 0.02), rough=0.03, metal=0.6)
PCB = mat("Board PCB", (0.02, 0.10, 0.22), rough=0.5)
BATT = mat("Battery pouch", (0.55, 0.57, 0.60), rough=0.35, metal=0.8)
CABLE = mat("Cable white", (0.85, 0.85, 0.85), rough=0.5)
# everything that gets 3D printed is one white material
PRINT = mat("White PLA", (0.84, 0.84, 0.82), rough=0.5)
RED = CREAM = BLACK = PRINT
SCREEN = mat("Phone screen", (0, 0, 0), rough=0.1, emit_img=pond_image("scanner_ui", 1196, 572), strength=2.0)
ROUND = mat("Round display", (0, 0, 0), rough=0.1, emit_img=pond_image("round_ui", 480, 480, crosshair=False, round_face=True), strength=2.0)

# ---------- body ----------
body = rbox("Body", -hx, hx, -hy, hy, 0, BOX_H, r=8, material=RED)
for p_ in body.data.polygons:
    p_.use_smooth = False
body.modifiers.remove(body.modifiers["Split"])
TOP = BOX_H + 5
cut(body, rbox("c_slot", SLOT_X0, SLOT_X1, SLOT_Y0, SLOT_Y1, FLOOR_Z, TOP))
WX0, WX1, WZ0, WZ1 = SLOT_X0 + 4, SLOT_X1 - 4, 14.0, 78.0
cut(body, rbox("c_window", WX0, WX1, -hy - 2, SLOT_Y0 + 1, WZ0, WZ1, r=7))
# camera window on the back; the channel above it lets the camera bump slide in from the top
CAM_X0, CAM_X1, CAM_Z0, CAM_Z1 = SLOT_X0 + 4, SLOT_X0 + 51, 44.0, 76.5
cut(body, rbox("c_cam", CAM_X0, CAM_X1, SLOT_Y1 - 1, hy + 2, CAM_Z0, CAM_Z1, r=9))
cut(body, rbox("c_bump_channel", CAM_X0, CAM_X1, SLOT_Y1 - 1, SLOT_Y1 + 3.5, CAM_Z0 + 9, TOP))
cut(body, cyl("c_scoop", 15, SLOT_Y1 - 0.5, hy + 2, PH_CX, BOX_H + 5, axis="Y"))
# cable bay at the crank end, open on top
cut(body, rbox("c_bay", BAY_X0, BAY_X1, SLOT_Y0, hy - WALL, FLOOR_Z, TOP))
# notch in the divider so a plug reaches the phone's USB-C port; open to the top so it drops in with the phone
cut(body, rbox("c_plug_notch", SLOT_X1 - 1, BAY_X0 + 1, PORT_Y - 4.5, PORT_Y + 4.5, PORT_Z - 8, TOP))
# cable exit through the end wall, below the axle
EXIT_Z = 20.0
cut(body, rbox("c_cable_exit", BAY_X1 - 1, hx + 2, -10, 10, EXIT_Z - 6, EXIT_Z + 6, r=0))   # 20 x 12 mm
# hole for the knob's snap axle
cut(body, cyl("c_axle", 5.3, BAY_X1 - 1, hx + 1, 0, AXLE_Z))
# speaker grille in front of the bay
for i in range(3):
    gx = BAY_X0 + 8 + i * 5.0
    cut(body, rbox("c_grille", gx - 1, gx + 1, -hy - 2, SLOT_Y0 + 1, 22, 58, r=1, seg=4))
bv = body.modifiers.new("Bevel", "BEVEL")
bv.width = 0.6 * MM
bv.segments = 2
bv.limit_method = "ANGLE"
bv.angle_limit = math.radians(40)

ring = rbox("Lens ring", CAM_X0 - 4, CAM_X1 + 4, hy - 0.5, hy + 3.5, CAM_Z0 - 4, CAM_Z1 + 4, r=11, material=BLACK, bevel=0.8)
cut(ring, rbox("c_ring", CAM_X0, CAM_X1, hy - 2, hy + 6, CAM_Z0, CAM_Z1, r=9))
# ---------- radio dress: cream faceplates, gasket, grilles, label, screws ----------
PLX0, PLX1, PLZ0, PLZ1 = -hx + 4, hx - 4, 4.0, BOX_H - 4
front = rbox("Front faceplate", PLX0, PLX1, -hy - 1.2, -hy + 0.5, PLZ0, PLZ1, r=6, material=CREAM, bevel=0.4)
cut(front, rbox("c_fw", WX0 - 2.5, WX1 + 2.5, -hy - 3, -hy + 1, WZ0 - 2.5, WZ1 + 2.5, r=9))
for i in range(3):
    gx = BAY_X0 + 8 + i * 5.0
    cut(front, rbox("c_fg", gx - 1, gx + 1, -hy - 3, -hy + 1, 22, 58, r=1, seg=4))
gasket = rbox("Screen gasket", WX0 - 2.5, WX1 + 2.5, -hy - 1.6, -hy + 0.5, WZ0 - 2.5, WZ1 + 2.5, r=9, material=BLACK, bevel=0.4)
cut(gasket, rbox("c_gk", WX0, WX1, -hy - 3, -hy + 1, WZ0, WZ1, r=7))

back = rbox("Back faceplate", PLX0, PLX1, hy - 0.5, hy + 1.2, PLZ0, PLZ1, r=6, material=CREAM, bevel=0.4)
cut(back, rbox("c_bw", CAM_X0 - 4.3, CAM_X1 + 4.3, hy - 1, hy + 3, CAM_Z0 - 4.3, CAM_Z1 + 4.3, r=11))
cut(back, cyl("c_bscoop", 15, hy - 1, hy + 3, PH_CX, BOX_H + 5, axis="Y"))
GX0, GX1 = -18.0, 64.0
rbox("Grille backing", GX0 - 2, GX1 + 2, hy - 0.05, hy + 0.3, 12, 66, r=0, material=BLACK)
for i in range(8):
    gz = 17 + i * 6.0
    cut(back, rbox("c_bg", GX0, GX1, hy - 1, hy + 3, gz - 1.3, gz + 1.3, r=1.2, seg=4))
rbox("Label plate", CAM_X0 + 2, CAM_X1 - 2, hy + 0.5, hy + 1.9, 15, 33, r=3, material=BLACK, bevel=0.3)


def label(txt, size, x, z):
    cu = bpy.data.curves.new("Label", "FONT")
    cu.body = txt
    cu.size = size * MM
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.4 * MM
    cu.materials.append(CREAM)
    ob = bpy.data.objects.new("Label " + txt, cu)
    col.objects.link(ob)
    ob.location = (x * MM, (hy + 1.95) * MM, z * MM)
    ob.rotation_euler = (math.radians(90), 0, math.radians(180))


label("SOUND COLLECTOR", 3.6, (CAM_X0 + CAM_X1) / 2, 27)
label("CRANK TO PLAY", 2.3, (CAM_X0 + CAM_X1) / 2, 20)

# ---------- phone ----------
px0, px1 = SLOT_X0 + 0.2, SLOT_X0 + 0.2 + PH_L
pz0, pz1 = FLOOR_Z, FLOOR_Z + PH_H
phone = rbox("iPhone 17", px0, px1, PH_Y0, PH_Y0 + PH_T, pz0, pz1, r=11, seg=14, material=ALU, bevel=1.2)
kids = [
    rbox("Phone front glass", px0 + 1.2, px1 - 1.2, PH_Y0 - 0.05, PH_Y0 + 0.3, pz0 + 1.2, pz1 - 1.2, r=10, seg=14, material=GLASS),
    rbox("Phone screen", px0 + 3, px1 - 3, PH_Y0 - 0.12, PH_Y0 + 0.2, pz0 + 3, pz1 - 3, r=8.5, seg=14, material=SCREEN, uv=True),
    rbox("Dynamic island", px0 + 7, px0 + 11, PH_Y0 - 0.16, PH_Y0, pz0 + PH_H / 2 - 5.5, pz0 + PH_H / 2 + 5.5, r=1.9, seg=6, material=GLASS),
    rbox("Camera bump", px0 + 8, px0 + 45, PH_Y0 + PH_T - 0.2, PH_Y0 + PH_T + 2.6, pz1 - 27, pz1 - 6, r=10, seg=12, material=ALU, bevel=0.6),
    cyl("Lens A", 7.2, PH_Y0 + PH_T + 2.4, PH_Y0 + PH_T + 3.6, px0 + 18, pz1 - 16.5, material=LENS, axis="Y", seg=40, bevel=0.4),
    cyl("Lens B", 7.2, PH_Y0 + PH_T + 2.4, PH_Y0 + PH_T + 3.6, px0 + 35, pz1 - 16.5, material=LENS, axis="Y", seg=40, bevel=0.4),
]
for o in kids:
    o.parent = phone

# ---------- knob: back cap | battery | board | shell with 42 mm window ----------
boss = cyl("Axle boss", 10, hx - 0.5, X_CAP - 0.4, 0, AXLE_Z, material=BLACK, bevel=0.8)
cut(boss, cyl("c_bossh", 5.3, hx - 1, X_CAP + 1, 0, AXLE_Z))
# cup: closed back, open front, one 54 mm bore so the battery then the board drop in from the front
shell = cyl("Knob cup", HUB_R, X_CAP, X_LIP, 0, AXLE_Z, material=BLACK, seg=96)
cut(shell, cyl("c_bore", BATT_BORE / 2, X_BATT, X_LIP + 1, 0, AXLE_Z, seg=96))
cut(shell, rbox("c_charge", X_PORT - SLOT_T / 2, X_PORT + SLOT_T / 2, -SLOT_W / 2, SLOT_W / 2, AXLE_Z - HUB_R - 2, AXLE_Z - BOARD_D / 2 + 3))
sb = shell.modifiers.new("Bevel", "BEVEL")
sb.width = 1.0 * MM
sb.segments = 3
sb.limit_method = "ANGLE"
sb.angle_limit = math.radians(40)
# removable front ring: 42 mm window, plus a collar that centres the 48 mm board in the 54 mm bore
ringf = cyl("Front ring (removable)", HUB_R, X_LIP, X_FRONT, 0, AXLE_Z, material=BLACK, seg=96, bevel=0.6)
cut(ringf, cyl("c_win", WINDOW_D / 2, X_LIP - 1, X_FRONT + 1, 0, AXLE_Z, seg=96))
collar = cyl("Front ring collar", BATT_BORE / 2 - 0.2, X_BOARD, X_LIP + 1, 0, AXLE_Z, material=BLACK, seg=96)
cut(collar, cyl("c_col", BOARD_D / 2, X_BOARD - 1, X_LIP + 1, 0, AXLE_Z, seg=96))
cut(collar, rbox("c_colport", X_BOARD - 1, X_PORT + SLOT_T / 2, -SLOT_W / 2, SLOT_W / 2, AXLE_Z - HUB_R, AXLE_Z - BOARD_D / 2 + 3))
# push-fit pegs: four "sticks" on the lid that press into holes in the knob wall (no screws)
PEG_R, PEG_L = 1.5, 10.0
RP = (BATT_BORE / 2 + HUB_R) / 2
pegs = []
for i in range(4):
    a = math.radians(45 + 90 * i)
    py_, pz_ = RP * math.sin(a), AXLE_Z + RP * math.cos(a)
    cut(shell, cyl("c_peg", PEG_R + 0.15, X_LIP - PEG_L - 1, X_LIP + 1, py_, pz_, seg=24))
    pg = cyl("Lid peg %d" % (i + 1), PEG_R, X_LIP - PEG_L, X_LIP + 1, py_, pz_, material=BLACK, seg=24)
    pegs.append(pg)
# axle pin: a separate printed pin. Its head sits inside the cable bay, the shaft spins in the
# box wall, and the tip presses 5 mm into the back of the knob.
cut(shell, cyl("c_pinhole", 5.05, X_CAP - 1, X_CAP + 5.2, 0, AXLE_Z, seg=48))
axle = cyl("Axle pin", 5.0, BAY_X1 - 2.5, X_CAP + 5.0, 0, AXLE_Z, material=BLACK, seg=48)
axhead = cyl("Axle pin head", 8.0, BAY_X1 - 2.5, BAY_X1 - 0.3, 0, AXLE_Z, material=BLACK, seg=48)
battery = rbox("Battery 45x28x9", X_BATT, X_BOARD, -BATT_L / 2, BATT_L / 2, AXLE_Z - BATT_W / 2, AXLE_Z + BATT_W / 2, r=0, material=BATT, bevel=1.5)
board = cyl("Waveshare board", BOARD_D / 2 - 0.2, X_BOARD, X_LIP - 2.5, 0, AXLE_Z, material=PCB, seg=96)
glass = cyl("Display glass", BOARD_D / 2 - 0.2, X_LIP - 2.5, X_LIP, 0, AXLE_Z, material=GLASS, seg=96)
disp = cyl("Round display", 16.3, X_LIP, X_LIP + 0.15, 0, AXLE_Z, material=ROUND, uv=True)
usb = rbox("Board USB-C port", X_PORT - PORT_T / 2 + 0.6, X_PORT + PORT_T / 2 - 0.6, -4.5, 4.5, AXLE_Z - BOARD_D / 2 - 0.5, AXLE_Z - BOARD_D / 2 + 7, r=0, material=STEEL, bevel=0.5)
arm = rbox("Arm", X_CAP, X_CAP + 5, -6, 6, AXLE_Z + HUB_R - 6, AXLE_Z + ARM_R + 7, r=0, material=PRINT, bevel=1.0)
pin = cyl("Handle pin", 3, X_CAP + 1, X_CAP + 12, 0, AXLE_Z + ARM_R, material=PRINT)
handle = cyl("Handle", 7.5, X_CAP + 4, X_CAP + 44, 0, AXLE_Z + ARM_R, material=BLACK, bevel=2.0)

kbm = bmesh.new()
for i in range(48):
    a = math.radians(i * 7.5)
    if abs(math.degrees(a) - 180) < 16 or math.degrees(a) < 12 or math.degrees(a) > 348:
        continue   # leave the charging slot and the arm clear
    M = Matrix.Translation(((X_BATT + X_FRONT) / 2 * MM, HUB_R * math.sin(a) * MM, (AXLE_Z + HUB_R * math.cos(a)) * MM)) @ Matrix.Rotation(math.radians(90), 4, "Y")
    bmesh.ops.create_cone(kbm, cap_ends=True, segments=10, radius1=1.3 * MM, radius2=1.3 * MM, depth=(X_FRONT - X_BATT - 5) * MM, matrix=M)
knurl = finish(kbm, "Knob grip ridges", BLACK)

crank = bpy.data.objects.new("Crank (spins)", None)
col.objects.link(crank)
for o in (shell, ringf, collar, axle, axhead, *pegs, battery, board, glass, disp, usb, arm, pin, handle, knurl):
    o.parent = crank
for o in (glass, disp, usb):
    pass

# ---------- charging cable: phone port -> bay -> exit hole -> up into the knob ----------
def cable(name, pts, radius=1.7, material=None, order=4):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius * MM
    cu.bevel_resolution = 6
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts) - 1)
    for p, c in zip(sp.points, pts):
        p.co = (c[0] * MM, c[1] * MM, c[2] * MM, 1)
    sp.use_endpoint_u = True
    sp.order_u = order
    sp.resolution_u = 16
    ob = bpy.data.objects.new(name, cu)
    cu.materials.append(material or CABLE)
    col.objects.link(ob)
    return ob


KNOB_BOTTOM = AXLE_Z - HUB_R
cable_parts = [
    rbox("Plug at phone", SLOT_X1 + 0.5, SLOT_X1 + 17, PORT_Y - 3.2, PORT_Y + 3.2, PORT_Z - 6, PORT_Z + 6, r=2, seg=6, material=CABLE),
    rbox("Plug at knob", X_PORT - 3.2, X_PORT + 3.2, -6, 6, KNOB_BOTTOM - 16, KNOB_BOTTOM + 3, r=0, material=CABLE, bevel=1.5),
    cable("Charging cable", [
        (SLOT_X1 + 17, PORT_Y, PORT_Z), (BAY_X1 - 4, PORT_Y, PORT_Z - 2), (BAY_X1 - 3, -4, EXIT_Z + 10), (BAY_X1 - 2, 0, EXIT_Z),
        (hx + 6, 0, EXIT_Z - 2), (hx + 12, 0, KNOB_BOTTOM - 26), (X_PORT - 4, 0, KNOB_BOTTOM - 38), (X_PORT, 0, KNOB_BOTTOM - 30), (X_PORT, 0, KNOB_BOTTOM - 16),
    ]),
]
cab = bpy.data.objects.new("Charging cable (unplug to crank)", None)
col.objects.link(cab)
for o in cable_parts:
    o.parent = cab

# chrome carry handle, set behind the phone slot so the phone still drops in
HZ = BOX_H + 11
cable("Carry handle", [(-72, 9, BOX_H - 2), (-72, 9, HZ - 3), (-72, 9, HZ), (-68, 9, HZ), (42, 9, HZ), (46, 9, HZ), (46, 9, HZ - 3), (46, 9, BOX_H - 2)], radius=2.0, material=PRINT, order=3)

# ---------- assembly, floor, light, cameras ----------
rig = bpy.data.objects.new("Crank Box assembly", None)
col.objects.link(rig)
for o in list(col.objects):
    if o.parent is None and o is not rig:
        o.parent = rig
fbm = bmesh.new()
bmesh.ops.create_grid(fbm, x_segments=1, y_segments=1, size=6)
floor_ob = finish(fbm, "Floor", mat("Floor grey", (0.42, 0.42, 0.43), rough=0.6), smooth=False)
floor_ob.hide_select = True

world = bpy.data.worlds.new("Studio")
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (1, 1, 1, 1)
bg.inputs[1].default_value = 0.45
scene.world = world


def aim(o, loc, target):
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def area(name, loc, size, power, target=(0, 0, 0.04)):
    l = bpy.data.lights.new(name, "AREA")
    l.size = size
    l.energy = power
    o = bpy.data.objects.new(name, l)
    col.objects.link(o)
    aim(o, loc, target)


area("Key", (0.5, -0.6, 0.67), 0.6, 22)
area("Fill", (-0.6, -0.3, 0.27), 0.8, 5)
area("Back", (-0.3, 0.7, 0.47), 0.6, 14)


def camera(name, loc, target, lens=70):
    c = bpy.data.cameras.new(name)
    c.lens = lens
    o = bpy.data.objects.new(name, c)
    col.objects.link(o)
    aim(o, loc, target)
    return o


cams = {
    "front": camera("Cam front", (0.38, -0.52, 0.27), (0.04, 0, 0.05)),
    "back": camera("Cam back", (-0.36, 0.54, 0.25), (0.025, 0, 0.05)),
    "phone_in": camera("Cam phone in", (0.22, -0.58, 0.33), (0.035, 0, 0.075)),
    "side": camera("Cam crank side", (0.64, -0.16, 0.13), (0.08, 0, 0.055)),
    "charging": camera("Cam charging", (0.46, -0.36, 0.05), (0.095, 0, 0.03)),
    "knob_exploded": camera("Cam knob exploded", (0.50, -0.50, 0.27), (0.165, 0, 0.05)),
}

scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_denoising = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU not set:", e)
scene.render.resolution_x, scene.render.resolution_y = 1600, 1100
scene.view_settings.view_transform = "Standard"
scene.view_settings.exposure = -1.0
scene.render.image_settings.file_format = "PNG"
scene.camera = cams["front"]

EXPLODE = {ringf.name: 66, collar.name: 66, **{p_.name: 66 for p_ in pegs}, axle.name: -28, axhead.name: -28, glass.name: 40, disp.name: 40.2, board.name: 40, usb.name: 40, battery.name: 16}


def set_state(key):
    phone.location = (0, 0, 0.048) if key == "phone_in" else (0, 0, 0)
    show_cable = key == "charging"
    for o in cable_parts:
        o.hide_render = not show_cable
    floor_ob.hide_render = key == "charging"
    crank.location.x = 28 * MM if key == "knob_exploded" else 0
    for name, dx in EXPLODE.items():
        bpy.data.objects[name].location.x = dx * MM if key == "knob_exploded" else 0


for key, cam in cams.items():
    set_state(key)
    scene.camera = cam
    scene.render.filepath = os.path.join(OUT, f"render_{key}.png")
    bpy.ops.render.render(write_still=True)
    print("rendered", key)
set_state("front")
for o in cable_parts:
    o.hide_render = False
scene.camera = cams["front"]
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "crankbox.blend"))
print("BOX", BOX_L, BOX_D, BOX_H, "KNOB dia", HUB_R * 2, "thick", X_FRONT - X_CAP)
print("DONE")
