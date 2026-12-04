"""A painting as an object: the canvas in a frame, to turn and look across.

After MoMA's own 3D model of The Starry Night (Sketchfab 756b03a918544497b7a4ba644e37550b: a
photogrammetric scan of the canvas surface, texture + normal map, "frame digitally added"): the
flat painting at its real size, whose only depth is the paint surface itself (millimetres), in a
thin black floater frame with a gap round the canvas. No scene depth.

build(cfg) makes one from a photograph: the photo byte for byte as the colour; a paint-surface
height map estimated from the photo (there is no scan) used for a normal map and a few millimetres
of relief; the frame. The colour is emitted, so it is the photo's pixels under any lighting; lights
only add the sheen that shows the surface as the canvas turns.

The web app's viewer (web/src/scene/canvas.js) relies on: a mesh named `painting` lying in the
X-Y plane facing +Z in the .glb and spanning the picture exactly, `cam_main` for the field of
view, and an object named `lamp` for where the light comes from. Keep those names.

This is td_canvas.py (The Dream) made general. numpy only.
"""
import bpy, bmesh, os, math, shutil
import numpy as np
import sn_common as sc


def build(cfg, args=()):
    """cfg keys: key, name, src, out, previews, width_m; optional thick, relief, grid_u, map_w, normal,
    broad, weave, rough, spec, lamp (x, y, z, watts, size), cam_d, frame (gap, wall, proud),
    closeups [(name, camera position, target)], video (dict), still_w."""
    key = cfg["key"]
    OUT, PREV = cfg["out"], cfg["previews"]
    os.makedirs(OUT, exist_ok=True); os.makedirs(PREV, exist_ok=True)
    TEX = os.path.join(OUT, key + os.path.splitext(cfg["src"])[1].lower()); NRM = os.path.join(OUT, key + "_normal.jpg")
    shutil.copyfile(cfg["src"], TEX)                                   # the painting, unchanged

    src = sc.load(cfg["src"])[..., :3]
    SH, SW = src.shape[:2]
    ASPECT = SW / SH
    PW = cfg["width_m"]; PH = PW / ASPECT
    THICK = cfg.get("thick", 0.035); RELIEF = cfg.get("relief", 0.003)
    NU = cfg.get("grid_u", 480); NV = max(2, int(round(NU / ASPECT)))

    # ---------------- paint surface, estimated from the photo ----------------
    HW = cfg.get("map_w", 2560); HH = int(round(HW / ASPECT))
    rgb = sc.resize(np.dstack([src, np.ones((SH, SW), np.float32)]), HW, HH)[..., :3]
    lum = (rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)).astype(np.float32)
    k = HW / 2560.0                                                    # blur radii were tuned at 2560 px
    broad = max(1, int(round(cfg.get("broad", 5) * k)))
    # light paint was laid over dark: the lighter touches stand up as low ridges
    H = np.clip(lum - sc.blur(lum, broad), -0.15, 0.15) + 0.6 * (sc.blur(lum, max(1, int(round(k)))) - sc.blur(lum, max(2, int(round(3 * k)))))
    # the weave of the canvas under thin paint
    yy, xx = np.mgrid[0:HH, 0:HW].astype(np.float32)
    H = (H + cfg.get("weave", 0.004) * np.sin(xx * (2 * math.pi / 3.0)) * np.sin(yy * (2 * math.pi / 3.0))).astype(np.float32)

    S = cfg.get("normal", 4.0)
    dx = np.zeros_like(H); dy = np.zeros_like(H)
    dx[:, 1:-1] = (H[:, 2:] - H[:, :-2]) * 0.5; dy[1:-1, :] = (H[2:, :] - H[:-2, :]) * 0.5       # dy: down the image
    n = np.dstack([-S * dx, S * dy, np.ones_like(H)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    nimg = bpy.data.images.new("nrm", HW, HH, alpha=False, is_data=True)
    nimg.pixels.foreach_set(np.ascontiguousarray(np.dstack([n * 0.5 + 0.5, np.ones_like(H)])[::-1]).astype(np.float32).ravel())
    bpy.context.scene.render.image_settings.quality = 92
    nimg.filepath_raw = NRM; nimg.file_format = 'JPEG'; nimg.save(); bpy.data.images.remove(nimg)

    Hs = sc.blur(H, max(1, int(round(3 * k))))
    def height_at(u, v):
        x = np.clip(u * HW - 0.5, 0, HW - 1.001); y = np.clip(v * HH - 0.5, 0, HH - 1.001)
        x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
        return (Hs[y0, x0] * (1 - fx) * (1 - fy) + Hs[y0, x0 + 1] * fx * (1 - fy)
                + Hs[y0 + 1, x0] * (1 - fx) * fy + Hs[y0 + 1, x0 + 1] * fx * fy)

    # ---------------- scene ----------------
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene; scene.name = cfg["name"]
    root = bpy.data.objects.new(key.replace("-", "_"), None); scene.collection.objects.link(root)

    def principled(name):
        m = bpy.data.materials.new(name); m.use_nodes = True
        return m, m.node_tree, next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED")

    # the painted surface: the photo is emitted (exact under any light); black base; a faint sheen
    M_PAINT, nt, bsdf = principled("m_painting")
    img = bpy.data.images.load(TEX)
    tex = nt.nodes.new("ShaderNodeTexImage"); tex.image = img; tex.extension = 'EXTEND'
    bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"]); bsdf.inputs["Emission Strength"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = cfg.get("rough", 0.5)
    bsdf.inputs["Specular IOR Level"].default_value = cfg.get("spec", 0.3)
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

    hx, hz = PW / 2, PH / 2
    c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    # the sides of the stretched canvas
    bm = bmesh.new()
    a = [bm.verts.new((sx * hx, 0.0, sz * hz)) for sx, sz in c]; b_ = [bm.verts.new((sx * hx, THICK, sz * hz)) for sx, sz in c]
    for i in range(4): bm.faces.new((a[i], a[(i + 1) % 4], b_[(i + 1) % 4], b_[i]))
    bm.faces.new(tuple(reversed(b_))); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    em = bpy.data.meshes.new("canvas_edge"); bm.to_mesh(em); bm.free(); em.materials.append(M_EDGE)
    eo = bpy.data.objects.new("canvas_edge", em); scene.collection.objects.link(eo); eo.parent = root
    # floater frame: a gap, then a thin black wall standing a little proud of the paint, and a floor behind
    GAP, WALL, PROUD = cfg.get("frame", (0.018, 0.03, 0.012)); DEEP = THICK + 0.03
    bm = bmesh.new()
    def ring(h, y): return [bm.verts.new((sx * h[0], y, sz * h[1])) for sx, sz in c]
    inner, outer = (hx + GAP, hz + GAP), (hx + GAP + WALL, hz + GAP + WALL)
    loop = [ring(inner, DEEP), ring(inner, -PROUD), ring(outer, -PROUD), ring(outer, DEEP)]
    for r0, r1 in zip(loop[:-1], loop[1:]):
        for i in range(4): bm.faces.new((r0[i], r0[(i + 1) % 4], r1[(i + 1) % 4], r1[i]))
    bm.faces.new(tuple(reversed(loop[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    fm = bpy.data.meshes.new("frame"); bm.to_mesh(fm); bm.free(); fm.materials.append(M_FRAME)
    fo = bpy.data.objects.new("frame", fm); scene.collection.objects.link(fo); fo.parent = root
    fl = bpy.data.meshes.new("frame_floor")
    fl.from_pydata([(-hx - GAP, THICK, -hz - GAP), (hx + GAP, THICK, -hz - GAP), (hx + GAP, THICK, hz + GAP), (-hx - GAP, THICK, hz + GAP)], [], [(0, 3, 2, 1)])
    fl.materials.append(M_FRAME)
    flo = bpy.data.objects.new("frame_floor", fl); scene.collection.objects.link(flo); flo.parent = root

    def aim(pos, target):
        t = np.array(target, dtype=float) - np.array(pos, dtype=float)
        return (math.atan2(math.hypot(t[0], t[1]), -t[2]), 0, math.atan2(-t[0], t[1]))
    def camera(name, pos, target=(0, 0, 0), lens=50):
        cd = bpy.data.cameras.new(name); cd.lens = lens; cd.sensor_width = 36; cd.clip_start = 0.02
        cobj = bpy.data.objects.new(name, cd); scene.collection.objects.link(cobj); cobj.parent = root
        cobj.location = pos; cobj.rotation_euler = aim(pos, target)
        return cobj
    CAM_D = cfg.get("cam_d", PW * 1.8)
    cam = camera("cam_main", (0, -CAM_D, 0)); scene.camera = cam

    # gallery light: one soft lamp high on the left, pale grey room
    lx, ly, lz, watts, lsize = cfg.get("lamp", (-3.2, -3.4, 2.6, 70, 1.6))
    ld = bpy.data.lights.new("lamp", 'AREA'); ld.energy = watts; ld.size = lsize
    lamp = bpy.data.objects.new("lamp", ld); scene.collection.objects.link(lamp)
    lamp.location = (lx, ly, lz); lamp.rotation_euler = aim((lx, ly, lz), (0, 0, 0))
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
    def shot(name, pos, target=(0, 0, 0), wpx=cfg.get("still_w", 1920), lens=50):
        cobj = camera("tmp", pos, target, lens); scene.camera = cobj
        scene.render.resolution_x = wpx; scene.render.resolution_y = int(wpx * 9 / 16)
        scene.render.filepath = os.path.join(PREV, name); bpy.ops.render.render(write_still=True)
        bpy.data.objects.remove(cobj); scene.camera = cam

    if "nopreview" not in args:
        shot(f"{key}-canvas_1_front.jpg", orbit(0))
        shot(f"{key}-canvas_2_turned-left.jpg", orbit(-38, 6))
        shot(f"{key}-canvas_3_turned-right.jpg", orbit(40, -8, CAM_D * 0.85))
        for i, (nm, pos, target) in enumerate(cfg.get("closeups", [])):
            shot(f"{key}-canvas_{4 + i}_{nm}.jpg", pos, target)
        if "video" in args:
            v = cfg.get("video", {}); N = v.get("frames", 192)
            zx, zz = v.get("zoom_to", (0.0, 0.0)); near = v.get("near", CAM_D * 0.5)
            scene.render.resolution_x = 1280; scene.render.resolution_y = 720
            fd = os.path.join(PREV, "frames"); os.makedirs(fd, exist_ok=True)
            for f in range(N):
                t = f / N * 2 * math.pi
                zoom = (0.5 - 0.5 * math.cos(t)) ** 2
                cobj = camera("tmp", orbit(42 * math.sin(t), 10 * math.sin(2 * t), CAM_D - (CAM_D - near) * zoom), (zx * zoom, 0, zz * zoom))
                scene.camera = cobj
                scene.render.filepath = os.path.join(fd, f"f{f:04d}.jpg"); bpy.ops.render.render(write_still=True)
                bpy.data.objects.remove(cobj)
            scene.camera = cam
    # what the exported camera frames: the app reads its field of view
    scene.render.resolution_x = 1920; scene.render.resolution_y = 1080

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, key + ".blend"))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, key + ".glb"), export_format='GLB',
                              export_image_format='AUTO', export_cameras=True, export_lights=True,
                              export_extras=True, export_yup=True, export_apply=True)
    tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == 'MESH' for p in o.data.polygons)
    print("CANVAS_OK", key, "size m %.3f x %.3f" % (PW, PH), "tris", tris)
    return dict(width=PW, height=PH, aspect=ASPECT, tris=tris)
