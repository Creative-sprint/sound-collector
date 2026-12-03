# Builds an assembled view of only the printed parts: one .blend to orbit and one combined .stl.
# Run: /Applications/Blender.app/Contents/MacOS/Blender -b crankbox.blend --python assemble_print.py
import bpy, bmesh, os
from mathutils import Matrix

HERE = os.path.dirname(bpy.data.filepath)
scene = bpy.context.scene
PARTS = {
    "1 Box": ["Body", "Front faceplate", "Screen gasket", "Back faceplate", "Lens ring", "Label plate",
              "Label SOUND COLLECTOR", "Label CRANK TO PLAY", "Carry handle", "Axle boss"],
    "2 Knob": ["Knob cup", "Knob grip ridges", "Arm", "Handle pin", "Handle"],
    "3 Knob lid": ["Front ring (removable)", "Front ring collar", "Lid peg 1", "Lid peg 2", "Lid peg 3", "Lid peg 4"],
    "4 Axle pin": ["Axle pin", "Axle pin head"],
}
TINT = {"1 Box": (0.84, 0.84, 0.82), "2 Knob": (0.80, 0.82, 0.86), "3 Knob lid": (0.86, 0.82, 0.78), "4 Axle pin": (0.78, 0.84, 0.80)}


def baked(ob):
    for m in ob.modifiers:
        if m.type == "EDGE_SPLIT":
            m.show_viewport = False
    if ob.type == "CURVE":
        ob.data.use_fill_caps = True
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.transform(ob.matrix_world)
    return me


made = []
for name, names in PARTS.items():
    bm = bmesh.new()
    for n in names:
        bm.from_mesh(baked(bpy.data.objects[n]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    mat = bpy.data.materials.new("PLA " + name)
    mat.diffuse_color = (*TINT[name], 1)
    mat.use_nodes = True
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*TINT[name], 1)
    b.inputs["Roughness"].default_value = 0.5
    me.materials.append(mat)
    made.append((name, me))

keep_types = {"LIGHT", "CAMERA"}
for ob in list(scene.objects):
    if ob.type not in keep_types and ob.name != "Floor":
        bpy.data.objects.remove(ob, do_unlink=True)
objs = []
for name, me in made:
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    objs.append(ob)
scene.name = "Crank Box printed parts"
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "crankbox_printed_assembled.blend"))

for o in scene.objects:
    o.select_set(o in objs)
bpy.context.view_layer.objects.active = objs[0]
bpy.ops.wm.stl_export(filepath=os.path.join(HERE, "stl", "crankbox_assembled_preview.stl"), export_selected_objects=True, global_scale=1000.0)
scene.camera = bpy.data.objects["Cam front"]
scene.render.filepath = os.path.join(HERE, "render_printed_assembled.png")
bpy.ops.render.render(write_still=True)
print("DONE")
