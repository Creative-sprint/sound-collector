"""Add the long, compact 'flow' clip to the exported world and write the final .glb.

The Blender exporter bakes one key per frame, which made this 192 s loop 21 MB. Each ring only
needs a key every quarter turn (glTF interpolates rotations along the arc), so it is written here.

Run: python3 visuals/scripts/glb_post.py <raw.glb> <flow.json> <out.glb>
"""
import json, struct, sys, math

raw, flow_path, out = sys.argv[1:4]
data = open(raw, "rb").read()
jlen = struct.unpack_from("<I", data, 12)[0]
g = json.loads(data[20:20 + jlen])
boff = 20 + jlen
blen = struct.unpack_from("<I", data, boff)[0]
buf = bytearray(data[boff + 8: boff + 8 + blen])
flow = json.load(open(flow_path))
T = flow["seconds"]
index = {n.get("name"): i for i, n in enumerate(g["nodes"])}

def add(blob, count, ctype, atype, minmax=None):
    while len(buf) % 4: buf.append(0)
    g["bufferViews"].append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(blob)})
    buf.extend(blob)
    acc = {"bufferView": len(g["bufferViews"]) - 1, "componentType": ctype, "count": count, "type": atype}
    if minmax: acc["min"], acc["max"] = [minmax[0]], [minmax[1]]
    g["accessors"].append(acc)
    return len(g["accessors"]) - 1

anim = {"name": "flow", "channels": [], "samplers": []}
time_acc = {}
missing = []
for name, turns in flow["turns"].items():
    if name not in index: missing.append(name); continue
    q = abs(turns) * 4
    if q not in time_acc:
        ts = [T * k / q for k in range(q + 1)]
        time_acc[q] = add(struct.pack(f"<{q + 1}f", *ts), q + 1, 5126, "SCALAR", (0.0, T))
    sgn = 1 if turns > 0 else -1
    quats = []
    for k in range(q + 1):
        th = sgn * k * math.pi / 2          # Blender's Z axis is glTF's Y axis
        quats += [0.0, math.sin(th / 2), 0.0, math.cos(th / 2)]
    oa = add(struct.pack(f"<{len(quats)}f", *quats), q + 1, 5126, "VEC4")
    anim["samplers"].append({"input": time_acc[q], "output": oa, "interpolation": "LINEAR"})
    anim["channels"].append({"sampler": len(anim["samplers"]) - 1, "target": {"node": index[name], "path": "rotation"}})
g["animations"] = [a for a in g.get("animations", []) if a["name"] != "flow"] + [anim]
for m in g["materials"]:
    if m.get("alphaMode") == "MASK": m.setdefault("alphaCutoff", 0.5)
while len(buf) % 4: buf.append(0)
g["buffers"][0]["byteLength"] = len(buf)
js = json.dumps(g, separators=(",", ":")).encode()
js += b" " * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(buf)
with open(out, "wb") as f:
    f.write(struct.pack("<4sII", b"glTF", 2, total))
    f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack("<II", len(buf), 0x004E4942)); f.write(buf)
print("flow channels", len(anim["channels"]), "missing", missing, "size MB", round(total / 1e6, 2))
