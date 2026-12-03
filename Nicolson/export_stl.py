# Exports the printable parts of crankbox.blend as STLs in print orientation (mm, sitting on the bed).
# Run: /Applications/Blender.app/Contents/MacOS/Blender -b crankbox.blend --python export_stl.py
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(bpy.data.filepath), "stl")
os.makedirs(OUT, exist_ok=True)
scene = bpy.context.scene

UP = Matrix.Identity(4)
X_UP = Matrix.Rotation(math.radians(-90), 4, "Y")     # +X becomes up: low-X face on the bed
X_DOWN = Matrix.Rotation(math.radians(90), 4, "Y")    # +X becomes down: high-X face on the bed

PARTS = {
    "1_box": (UP, ["Body", "Front faceplate", "Screen gasket", "Back faceplate", "Lens ring", "Label plate",
                   "Label SOUND COLLECTOR", "Label CRANK TO PLAY", "Carry handle", "Axle boss"]),
    "2_knob": (X_UP, ["Knob cup", "Knob grip ridges", "Arm", "Handle pin", "Handle"]),
    "3_knob_lid": (X_DOWN, ["Front ring (removable)", "Front ring collar", "Lid peg 1", "Lid peg 2", "Lid peg 3", "Lid peg 4"]),
    "4_axle_pin": (X_UP, ["Axle pin", "Axle pin head"]),
}


def baked(ob):
    """Copy of the object as a plain mesh in world space, bevels applied, no edge split."""
    for m in ob.modifiers:
        if m.type == "EDGE_SPLIT":
            m.show_viewport = False
    if ob.type == "CURVE":
        ob.data.use_fill_caps = True
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.transform(ob.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    new = bpy.data.objects.new("x_" + ob.name, me)
    scene.collection.objects.link(new)
    return new


def bad_edges(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    n = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()
    return n


for fname, (orient, names) in PARTS.items():
    pieces = [baked(bpy.data.objects[n]) for n in names]
    for pc in pieces:
        if bad_edges(pc.data):
            print("  open piece:", pc.name, bad_edges(pc.data))
    loose = [pc for pc in pieces[1:] if bad_edges(pc.data)]
    base = pieces[0]
    for other in [pc for pc in pieces[1:] if pc not in loose]:
        m = base.modifiers.new("u", "BOOLEAN")
        m.operation = "UNION"
        m.object = other
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(base.evaluated_get(dg))
    mode = "union"
    if bad_edges(me) == 0 and loose:
        bm = bmesh.new()
        bm.from_mesh(me)
        for pc in loose:
            bm.from_mesh(pc.data)
        me = bpy.data.meshes.new(fname)
        bm.to_mesh(me)
        bm.free()
        mode = "union + %d overlapping" % len(loose)
    elif bad_edges(me) > 0:
        # fall back to overlapping shells, which slicers merge when slicing
        bm = bmesh.new()
        for pc in pieces:
            bm.from_mesh(pc.data)
        me = bpy.data.meshes.new(fname)
        bm.to_mesh(me)
        bm.free()
        mode = "overlapping shells"
    me.transform(Matrix.Scale(1000, 4))
    me.transform(orient)
    lo = Vector((min(v.co.x for v in me.vertices), min(v.co.y for v in me.vertices), min(v.co.z for v in me.vertices)))
    hi = Vector((max(v.co.x for v in me.vertices), max(v.co.y for v in me.vertices), max(v.co.z for v in me.vertices)))
    me.transform(Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
    out = bpy.data.objects.new(fname, me)
    scene.collection.objects.link(out)
    for o in scene.objects:
        o.select_set(False)
    out.select_set(True)
    bpy.context.view_layer.objects.active = out
    path = os.path.join(OUT, fname + ".stl")
    bpy.ops.wm.stl_export(filepath=path, export_selected_objects=True, global_scale=1.0)
    size = hi - lo
    print(f"PART {fname}: {size.x:.1f} x {size.y:.1f} x {size.z:.1f} mm, {mode}, open edges {bad_edges(me)}, {os.path.getsize(path)//1024} KB")
print("DONE")
