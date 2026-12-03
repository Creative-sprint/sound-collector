"""Print what a .glb actually contains, checked against the contract budgets.

Run: python3 visuals/scripts/check_glb.py path/to/file.glb
"""
import json, struct, sys, os

path = sys.argv[1]
data = open(path, "rb").read()
magic, version, length = struct.unpack_from("<4sII", data, 0)
assert magic == b"glTF"
jlen, jtype = struct.unpack_from("<II", data, 12)
g = json.loads(data[20:20 + jlen])

print(f"file: {os.path.getsize(path) / 1e6:.2f} MB (budget 15)")
tris = 0
for m in g.get("meshes", []):
    for p in m["primitives"]:
        tris += g["accessors"][p["indices"]]["count"] // 3
print(f"triangles: {tris} (budget 150000)   meshes: {len(g.get('meshes', []))} (budget ~60 drawn)")
print("extensions used:", g.get("extensionsUsed"))
print("images:", sorted({i.get('mimeType') for i in g.get('images', [])}), len(g.get("images", [])))

nodes = g["nodes"]
bad = [n["name"] for n in nodes if "." in n.get("name", "")]
print("node names containing dots:", bad or "none")
print("\nnodes:")
for n in nodes:
    kind = "mesh" if "mesh" in n else "camera" if "camera" in n else "empty"
    ex = n.get("extras", {})
    morph = ""
    if "mesh" in n:
        t = g["meshes"][n["mesh"]]["primitives"][0].get("targets")
        if t:
            morph = f"  morph targets: {g['meshes'][n['mesh']].get('extras', {}).get('targetNames', len(t))}"
    print(f"  {n.get('name', '?'):34s} {kind:6s} {('sound=' + ex['sound']) if 'sound' in ex else '':28s}{morph}")

hs_untagged = [n["name"] for n in nodes if n.get("name", "").startswith("hs_") and "sound" not in n.get("extras", {})]
print("hs_ nodes without a sound tag:", hs_untagged or "none")

print("\nmaterials:")
for m in g.get("materials", []):
    print(f"  {m['name']:22s} alpha={m.get('alphaMode', 'OPAQUE'):6s} unlit={'KHR_materials_unlit' in m.get('extensions', {})}")

print("\nanimations:")
for a in g.get("animations", []):
    dur = max(g["accessors"][s["input"]]["max"][0] for s in a["samplers"])
    start = min(g["accessors"][s["input"]]["min"][0] for s in a["samplers"])
    targets = sorted({nodes[c["target"]["node"]]["name"] + ":" + c["target"]["path"] for c in a["channels"]})
    print(f"  {a['name']:16s} {start:.2f}-{dur:.2f}s  {len(a['channels'])} channels  e.g. {targets[:3]}")
