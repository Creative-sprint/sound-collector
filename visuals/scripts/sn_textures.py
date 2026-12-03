"""Step 1: cut the Starry Night source image into layer textures.

Run:  Blender -b --factory-startup --python visuals/scripts/sn_textures.py
Writes PNG textures, layout.json and a debug sheet to visuals/build/starry-night/.
"""
import bpy, sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sn_common import *

os.makedirs(TEX, exist_ok=True)
full = load(SRC)
H0, W0 = full.shape[:2]
cu0, cv0, cu1, cv1 = CROP
x0, y0, x1, y1 = int(cu0 * W0), int(cv0 * H0), int(cu1 * W0), int(cv1 * H0)
img = full[y0:y1, x0:x1, :3].copy()
H, W = img.shape[:2]
print("painted area", W, H, "aspect", W / H)


def cu(u):  # original u -> cropped 0..1
    return (u - cu0) / (cu1 - cu0)


def cv(v):
    return (v - cv0) / (cv1 - cv0)


def cpoly(poly):
    return [(cu(u), cv(v)) for u, v in poly]


lum = img @ np.array([0.30, 0.59, 0.11], dtype=np.float32)
r, g, b = img[..., 0], img[..., 1], img[..., 2]

# ---------- cypress: generous polygon AND dark-and-not-blue pixels ----------
cyp_poly = poly_mask(cpoly(CYPRESS_POLY), W // 4, H // 4)
cyp_poly = resize(cyp_poly, W, H) > 0.5
dark = (lum < 0.40) & (b < np.maximum(r, g) * 1.22 + 0.03)
m = blur((cyp_poly & dark).astype(np.float32), 7)
m = (m > 0.38).astype(np.float32)          # close the gaps between strokes
m = blur(m, 5)
m = (m > 0.5).astype(np.float32) * cyp_poly
cyp_alpha = blur(m, 3)
cyp_hole = blur(m, 14) > 0.04              # dilated, for the clean plate

# ---------- spire ----------
sp = resize(poly_mask(cpoly(SPIRE_POLY), W // 2, H // 2), W, H)
spire_alpha = blur((sp > 0.5).astype(np.float32), 2)
# fade the bottom of the spire into the church so the cut never shows
ys = (np.arange(H)[:, None] + 0.5) / H
spire_alpha = spire_alpha * np.clip((cv(0.818) - ys) / (cv(0.818) - cv(0.795)), 0, 1)
spire_hole = blur((sp > 0.5).astype(np.float32), 8) > 0.04
spire_hole &= ys < cv(0.80)

# ---------- clean plate: painting with the cypress and spire painted out ----------
hole = (cyp_hole | spire_hole).astype(np.float32)
hard = blur(hole, 4) > 0.02
filled = mirror_fill(img, hard)
# a wide hole borrows strokes from far away; soften those a little so nothing reads as a copy
soft = blur(filled, 3)
far = np.clip(blur(hard.astype(np.float32), 40) * 1.6 - 0.6, 0, 1)[..., None]
filled = filled * (1 - far) + soft * far
k = blur(hole, 6)[..., None]
plate = img * (1 - k) + filled * k


def padded(a):
    py, px = int(H * PAD), int(W * PAD)
    pads = ((py, py), (px, px)) + (((0, 0),) if a.ndim == 3 else ())
    return np.pad(a, pads, mode='reflect')


def rgba(rgb, alpha):
    return np.dstack([rgb, alpha]).astype(np.float32)


layout = {"aspect": W / H, "pad": PAD, "items": {}}


def write(name, arr, max_px=2048, opaque=False):
    h, w = arr.shape[:2]
    s = min(1.0, max_px / max(w, h))
    if s < 1.0:
        arr = resize(arr, max(1, round(w * s)), max(1, round(h * s)))
    arr = np.clip(arr, 0, 1)
    if opaque:
        arr[..., 3] = 1
    save(arr, os.path.join(TEX, name + ".png"))
    return arr.shape[1], arr.shape[0]


def crop_box(alpha, margin=6):
    ys_, xs_ = np.where(alpha > 0.01)
    return (max(0, xs_.min() - margin), max(0, ys_.min() - margin),
            min(W, xs_.max() + margin), min(H, ys_.max() + margin))


def item(name, box, size, **extra):
    bx0, by0, bx1, by1 = box
    layout["items"][name] = dict(box=[bx0 / W, by0 / H, bx1 / W, by1 / H], px=list(size), **extra)


# sky: the whole clean plate, mirror padded
size = write("sky", padded(rgba(plate, np.ones((H, W), np.float32))), opaque=True)
item("sky", (-PAD * W, -PAD * H, W + PAD * W, H + PAD * H), size)

# hills: everything below the horizon, soft top edge, mirror padded
hills_a = blur(below_line(cpoly(HORIZON), W, H), 5)
pa = padded(rgba(plate, hills_a))
py = int(H * PAD)
top = int(hills_a.argmax(axis=0).min() if False else np.where(hills_a.max(axis=1) > 0.01)[0].min()) + py - 8
size = write("hills", pa[top:], max_px=2048)
item("hills", (-PAD * W, top - py, W + PAD * W, H + PAD * H), size)

# village: below the village line, softer edge
vil_a = blur(below_line(cpoly(VILLAGE_TOP), W, H), 12)
pa = padded(rgba(plate, vil_a))
top = int(np.where(vil_a.max(axis=1) > 0.01)[0].min()) + py - 8
size = write("village", pa[top:], max_px=2048)
item("village", (-PAD * W, top - py, W + PAD * W, H + PAD * H), size)

# cypress
box = crop_box(cyp_alpha)
bx0, by0, bx1, by1 = box
size = write("cypress", rgba(img, cyp_alpha)[by0:by1, bx0:bx1], max_px=2048)
item("cypress", box, size, pivot=[cu(CYPRESS_PIVOT[0]), 1.0])

# spire
box = crop_box(spire_alpha)
bx0, by0, bx1, by1 = box
size = write("spire", rgba(img, spire_alpha)[by0:by1, bx0:bx1], max_px=512)
item("spire", box, size, pivot=[cu(SPIRE_PIVOT[0]), cv(SPIRE_PIVOT[1])])


# stars and moon: discs with a soft radial edge, cut from the ORIGINAL image
def disc(name, u, v, rad, px):
    cx, cy, rr = cu(u) * W, cv(v) * H, rad * W0
    bx0, by0 = int(round(cx - rr)), int(round(cy - rr))
    n = int(round(2 * rr))
    yy, xx = np.mgrid[0:n, 0:n]
    d = np.hypot(xx + 0.5 - n / 2, yy + 0.5 - n / 2) / (n / 2)
    t = np.clip((1.0 - d) / 0.42, 0, 1)
    alpha = (t * t * (3 - 2 * t)).astype(np.float32)
    out = np.zeros((n, n, 4), np.float32)
    sx0, sy0, sx1, sy1 = max(bx0, 0), max(by0, 0), min(bx0 + n, W), min(by0 + n, H)
    out[sy0 - by0:sy1 - by0, sx0 - bx0:sx1 - bx0, :3] = img[sy0:sy1, sx0:sx1]
    out[..., 3] = alpha
    out[:sy0 - by0, :, 3] = 0
    out[:, :sx0 - bx0, 3] = 0
    # never let the cypress ride along with a star
    ca = np.zeros((n, n), np.float32)
    ca[sy0 - by0:sy1 - by0, sx0 - bx0:sx1 - bx0] = blur(cyp_hole.astype(np.float32), 3)[sy0:sy1, sx0:sx1]
    out[..., 3] *= (1 - ca)
    size = write(name, out, max_px=px)
    item(name, (bx0, by0, bx0 + n, by0 + n), size)


for suf, u, v, rad in STARS:
    disc("star_" + suf, u, v, rad, 384 if rad > 0.04 else 256)
disc("moon", *MOON, 512)

# lit windows in the village: find yellow blobs
vb = VILLAGE_BOX
wx0, wy0, wx1, wy1 = int(cu(vb[0]) * W), int(cv(vb[1]) * H), int(cu(vb[2]) * W), int(cv(vb[3]) * H)
yel = ((r > 0.55) & (g > 0.45) & (b < 0.42) & (r - b > 0.25)).astype(np.float32)
yel[:wy0] = 0; yel[wy1:] = 0; yel[:, :wx0] = 0; yel[:, wx1:] = 0
cell = 12
gh, gw = H // cell, W // cell
grid = yel[:gh * cell, :gw * cell].reshape(gh, cell, gw, cell).mean(axis=(1, 3)) > 0.18
seen = np.zeros_like(grid)
blobs = []
for gy, gx in zip(*np.where(grid)):
    if seen[gy, gx]:
        continue
    stack, cells = [(gy, gx)], []
    seen[gy, gx] = True
    while stack:
        y_, x_ = stack.pop()
        cells.append((y_, x_))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y_ + dy, x_ + dx
                if 0 <= ny < gh and 0 <= nx < gw and grid[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    stack.append((ny, nx))
    cy_ = np.mean([c[0] for c in cells]) * cell + cell / 2
    cx_ = np.mean([c[1] for c in cells]) * cell + cell / 2
    blobs.append((len(cells), cx_, cy_))
blobs.sort(reverse=True)
blobs = sorted(blobs[:8], key=lambda t: t[1])
print("windows:", [(n, round(x / W, 3), round(y / H, 3)) for n, x, y in blobs])
glow_src = np.clip(img * 1.25 + 0.05, 0, 1)
for i, (n, cx_, cy_) in enumerate(blobs):
    rr = int(18 + 9 * np.sqrt(n))
    bx0, by0 = int(cx_ - rr), int(cy_ - rr)
    bx1, by1 = min(W, bx0 + 2 * rr), min(H, by0 + 2 * rr)
    sub = glow_src[by0:by1, bx0:bx1]
    yy, xx = np.mgrid[0:by1 - by0, 0:bx1 - bx0]
    d = np.hypot(xx + 0.5 - rr, yy + 0.5 - rr) / rr
    fall = np.clip(1 - d, 0, 1) ** 1.5
    a = np.clip(blur(yel[by0:by1, bx0:bx1], 3) * 3.0, 0, 1) * fall
    name = "window_" + "abcdefgh"[i]
    size = write(name, rgba(sub, a.astype(np.float32)), max_px=128)
    item(name, (bx0, by0, bx1, by1), size)

with open(os.path.join(BUILD, "layout.json"), "w") as f:
    json.dump(layout, f, indent=1)

# ---------- debug sheet: masks tinted over the painting, and the clean plate ----------
dbg = img.copy()
dbg[..., 0] = np.clip(dbg[..., 0] + cyp_alpha * 0.6, 0, 1)
dbg[..., 1] = np.clip(dbg[..., 1] + spire_alpha * 0.9 + (hills_a - vil_a).clip(0, 1) * 0.25, 0, 1)
dbg[..., 0] = np.clip(dbg[..., 0] + vil_a * 0.3 + blur(yel, 4) * 3, 0, 1)
sheet = np.concatenate([dbg, plate], axis=1)
sheet = resize(np.dstack([sheet, np.ones(sheet.shape[:2], np.float32)]), 2000, int(2000 * H / (2 * W)))
save(sheet, os.path.join(BUILD, "debug_masks.jpg"), fmt='JPEG')
print("TEXTURES_OK")
