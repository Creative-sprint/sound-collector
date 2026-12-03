"""Put the real motion back into a .glb's shape-key clips.

Blender 5.3's glTF exporter, exporting NLA tracks, writes every clip that animates shape keys with
the weights frozen at a single value for the whole clip (object rotations and scales come out
right). Found 2026-12-03: every morph clip in every Starry Night build had been still.

fix() recomputes each such clip's samples from the F-curves in the open .blend and writes them into
the .glb. The key times the exporter chose are kept; only the values change. New data is appended,
never written over the old, because the exporter may share one block of numbers between clips.

Run inside Blender with the scene that was exported still loaded:
    import glb_weights; glb_weights.fix(path_to_glb, scene.render.fps)
"""
import bpy, json, struct


def _fcurves(action, slot):
    """F-curves of an action for one slot (Blender 4.4+ keeps them per slot), by data path."""
    out = {}
    layers = getattr(action, "layers", None)
    if layers is not None and slot is not None:
        for layer in layers:
            for strip in layer.strips:
                bag = strip.channelbag(slot)
                if bag:
                    for fc in bag.fcurves: out[fc.data_path] = fc
    if not out and hasattr(action, "fcurves"):
        for fc in action.fcurves: out[fc.data_path] = fc
    return out


def fix(path, fps):
    data = open(path, "rb").read()
    assert data[:4] == b"glTF"
    jlen = struct.unpack_from("<I", data, 12)[0]
    g = json.loads(data[20:20 + jlen])
    boff = 20 + jlen
    blen = struct.unpack_from("<I", data, boff)[0]
    buf = bytearray(data[boff + 8: boff + 8 + blen])

    def floats(acc_i):
        a = g["accessors"][acc_i]
        assert a["componentType"] == 5126 and "sparse" not in a, "unexpected accessor layout"
        bv = g["bufferViews"][a["bufferView"]]
        assert "byteStride" not in bv
        n = a["count"] * {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return struct.unpack_from("<%df" % n, buf, bv.get("byteOffset", 0) + a.get("byteOffset", 0))

    fixed, skipped = [], []
    for anim in g.get("animations", []):
        for ch in anim["channels"]:
            if ch["target"]["path"] != "weights": continue
            node = g["nodes"][ch["target"]["node"]]
            names = g["meshes"][node["mesh"]].get("extras", {}).get("targetNames")
            obj = bpy.data.objects.get(node["name"])
            key = obj.data.shape_keys if obj is not None and obj.data is not None else None
            ad = key.animation_data if key is not None else None
            track = next((t for t in ad.nla_tracks if t.name == anim["name"]), None) if ad else None
            if not names or track is None or not track.strips:
                skipped.append((anim["name"], node["name"])); continue
            strip = track.strips[0]
            curves = _fcurves(strip.action, getattr(strip, "action_slot", None))
            s = anim["samplers"][ch["sampler"]]
            if s.get("interpolation", "LINEAR") == "CUBICSPLINE":
                skipped.append((anim["name"], node["name"])); continue
            times = floats(s["input"])
            k = len(names)
            if g["accessors"][s["output"]]["count"] != len(times) * k:
                skipped.append((anim["name"], node["name"])); continue
            vals = []
            for t in times:
                frame = strip.action_frame_start + t * fps          # the export slides each clip to start at 0
                for nm in names:
                    fc = curves.get('key_blocks["%s"].value' % nm)
                    vals.append(fc.evaluate(frame) if fc is not None else 0.0)
            while len(buf) % 4: buf.append(0)
            g["bufferViews"].append({"buffer": 0, "byteOffset": len(buf), "byteLength": 4 * len(vals)})
            buf.extend(struct.pack("<%df" % len(vals), *vals))
            g["accessors"].append({"bufferView": len(g["bufferViews"]) - 1, "componentType": 5126, "count": len(vals), "type": "SCALAR"})
            anim["samplers"].append({"input": s["input"], "output": len(g["accessors"]) - 1, "interpolation": s.get("interpolation", "LINEAR")})
            ch["sampler"] = len(anim["samplers"]) - 1
            fixed.append((anim["name"], node["name"], round(max(vals) - min(vals), 3)))

    while len(buf) % 4: buf.append(0)
    g["buffers"][0]["byteLength"] = len(buf)
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(buf)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(buf), 0x004E4942)); f.write(buf)
    still = [x for x in fixed if x[2] == 0]
    print("WEIGHTS fixed %d clips-on-meshes (%d of them have no movement in their curves either), skipped %d %s" % (len(fixed), len(still), len(skipped), skipped[:6]))
    return fixed, skipped
