"""Step 1 for The Dream: cut the source image into layer textures.

Run:  Blender -b --factory-startup --python visuals/scripts/td_textures.py
Writes PNG textures, layout.json and a debug sheet to visuals/build/the-dream/.
All coordinates are (u, v) in the ORIGINAL source image, v from the top.
"""
import bpy, sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sn_common import load, save, resize, blur, below_line, inpaint, ROOT
from td_common import *

os.makedirs(TEX, exist_ok=True)
full = load(SRC)
H0, W0 = full.shape[:2]
cu0, cv0, cu1, cv1 = CROP
x0, y0, x1, y1 = int(cu0 * W0), int(cv0 * H0), int(cu1 * W0), int(cv1 * H0)
img = full[y0:y1, x0:x1, :3].copy()
H, W = img.shape[:2]
print("painted area", W, H, "aspect", W / H)
cu = lambda u: (u - cu0) / (cu1 - cu0)
cv = lambda v: (v - cv0) / (cv1 - cv0)
lum = img @ np.array([0.30, 0.59, 0.11], dtype=np.float32)
r, g, b = img[..., 0], img[..., 1], img[..., 2]
ys = (np.arange(H)[:, None] + 0.5) / H
xs = (np.arange(W)[None, :] + 0.5) / W

layout = {"aspect": W / H, "pad": PAD, "items": {}}


def rgba(rgb, alpha):
    return np.dstack([rgb, alpha]).astype(np.float32)


def padded(a):
    py, px = int(H * PAD), int(W * PAD)
    pads = ((py, py), (px, px)) + (((0, 0),) if a.ndim == 3 else ())
    return np.pad(a, pads, mode='reflect')


def write(name, arr, max_px=2048):
    h, w = arr.shape[:2]
    s = min(1.0, max_px / max(w, h))
    if s < 1.0:
        arr = resize(arr, max(1, round(w * s)), max(1, round(h * s)))
    save(np.clip(arr, 0, 1), os.path.join(TEX, name + ".png"))
    return [arr.shape[1], arr.shape[0]]


def item(name, box, size, **extra):
    bx0, by0, bx1, by1 = box
    layout["items"][name] = dict(box=[bx0 / W, by0 / H, bx1 / W, by1 / H], px=size, **extra)


# ---------- sky: light blue pixels in the upper part of the picture ----------
mu, mv, mr = MOON
moon_d = np.hypot((xs - cu(mu)) * W, (ys - cv(mv)) * H) / (mr * W0)
moon_mask = ((moon_d < 1.0) & (lum > 0.55)).astype(np.float32)
sky = (b > 0.40) & (b > r + 0.035) & (lum > 0.36) & (ys < cv(SKY_BOTTOM))
bx = BIRD_A_BOX  # the first bird has blue-grey feathers; never treat them as sky
sky &= ~((xs > cu(bx[0])) & (xs < cu(bx[2])) & (ys > cv(bx[1])) & (ys < cv(bx[3])))
sky = blur(sky.astype(np.float32), 2) > 0.5
open_sky = np.clip(blur((sky | (moon_mask > 0.5)).astype(np.float32), 2), 0, 1)

# back layer: just sky colour everywhere (the sky is flat paint, so diffusion is the right fill)
q = 8
small = resize(rgba(img, np.ones((H, W), np.float32)), W // q, H // q)[..., :3]
sky_s = resize(sky.astype(np.float32), W // q, H // q) > 0.9
back = inpaint(small, (~sky_s).astype(np.float32))
size = write("sky", rgba(back, np.ones(back.shape[:2], np.float32)), max_px=512)
item("sky", (-PAD * W, -PAD * H, W + PAD * W, H + PAD * H), size)

# trees layer: the whole painting with the sky cut out
size = write("trees", padded(rgba(img, 1 - open_sky)))
item("trees", (-PAD * W, -PAD * H, W + PAD * W, H + PAD * H), size)

# front foliage: below a hand-drawn line, soft edge
front_a = blur(below_line([(cu(u), cv(v)) for u, v in FRONT_LINE], W, H), 9)
pa = padded(rgba(img, front_a))
py = int(H * PAD)
top = int(np.where(front_a.max(axis=1) > 0.01)[0].min()) + py - 8
size = write("front", pa[top:])
item("front", (-PAD * W, top - py, W + PAD * W, H + PAD * H), size)


# ---------- soft patches lifted straight from the painting ----------
def patch(name, box, px, power=2.6, edge=0.38, grow=0.16):
    """Soft-edged super-ellipse patch covering `box` (original coords), grown a little."""
    u0, v0, u1, v1 = box
    du, dv = (u1 - u0) * grow, (v1 - v0) * grow
    bx0, by0 = int(cu(u0 - du) * W), int(cv(v0 - dv) * H)
    bx1, by1 = int(cu(u1 + du) * W), int(cv(v1 + dv) * H)
    n_w, n_h = bx1 - bx0, by1 - by0
    yy, xx = np.mgrid[0:n_h, 0:n_w]
    d = (np.abs((xx + 0.5) / n_w * 2 - 1) ** power + np.abs((yy + 0.5) / n_h * 2 - 1) ** power) ** (1 / power)
    t = np.clip((1 - d) / edge, 0, 1)
    alpha = (t * t * (3 - 2 * t)).astype(np.float32)
    out = np.zeros((n_h, n_w, 4), np.float32)
    sx0, sy0, sx1, sy1 = max(bx0, 0), max(by0, 0), min(bx1, W), min(by1, H)
    out[sy0 - by0:sy1 - by0, sx0 - bx0:sx1 - bx0, :3] = img[sy0:sy1, sx0:sx1]
    out[..., 3] = alpha
    out[:sy0 - by0, :, 3] = 0; out[sy1 - by0:, :, 3] = 0
    out[:, :sx0 - bx0, 3] = 0; out[:, sx1 - bx0:, 3] = 0
    size = write(name, out, max_px=px)
    item(name, (bx0, by0, bx1, by1), size)


for name, box, leaves in ANIMALS:
    patch(name, box, 512)
for suf, u, v, rad in LOTUS:
    ar = W0 / H0
    patch("lotus_" + suf, (u - rad, v - rad * ar, u + rad, v + rad * ar), 320, power=2.0, edge=0.45, grow=0.0)
patch("flute", FLUTE_BOX, 512)
ar = W0 / H0
patch("moon", (mu - mr * 1.5, mv - mr * 1.5 * ar, mu + mr * 1.5, mv + mr * 1.5 * ar), 256, power=2.0, edge=0.3, grow=0.0)


# ---------- leaves for the curtains: leaf-shaped windows onto real paint ----------
def leaf(name, src_box, hue_shift=0.0):
    """A flat painted leaf in the painting's own greens: pale rim, midrib and side veins."""
    LH, LW = 640, 288
    u0, v0, u1, v1 = src_box
    src = img[int(cv(v0) * H):int(cv(v1) * H), int(cu(u0) * W):int(cu(u1) * W)].reshape(-1, 3)
    order = np.argsort(src @ np.array([0.30, 0.59, 0.11], dtype=np.float32))
    dark = src[order[: len(order) // 3]].mean(axis=0)          # the shadows of that foliage
    light = src[order[-len(order) // 4:]].mean(axis=0)         # and its lit greens
    pale = np.clip(light * 1.25 + np.array([0.10, 0.12, 0.02]), 0, 1)
    yy, xx = np.mgrid[0:LH, 0:LW]
    t = 1 - (yy + 0.5) / LH                      # 0 at the base, 1 at the tip
    mid = 0.5 + 0.07 * np.sin(t * np.pi * 0.9)   # gently curved midrib
    half = 0.37 * np.sin(np.pi * np.clip(t * 0.97 + 0.03, 0, 1)) ** 0.75
    x = (xx + 0.5) / LW
    side = (x - mid) / np.maximum(half, 1e-4)    # -1 .. 1 across the blade
    d = np.abs(side)
    alpha = np.clip((1 - d) * half * LW / 2.0, 0, 1).astype(np.float32)
    shade = np.clip(0.45 + 0.30 * side + 0.25 * t, 0, 1)[..., None]
    tex = dark * (1 - shade) + light * shade
    rim = (np.clip((d - 0.84) / 0.05, 0, 1) * np.clip((0.99 - d) / 0.04, 0, 1))[..., None]
    rib = np.exp(-((x - mid) * LW / 2.4) ** 2)[..., None]
    vein = np.abs(((t * 9 - d * 1.6) % 1.0) - 0.5) < 0.035
    vein = (vein & (d < 0.84) & (d > 0.06))[..., None]
    tex = tex * (1 - 0.75 * rim) + pale * 0.75 * rim
    tex = tex * (1 - 0.6 * rib) + pale * 0.6 * rib
    tex = tex * (1 - 0.28 * vein) + pale * 0.28 * vein
    tex[..., 1] += hue_shift
    size = write(name, rgba(np.clip(tex, 0, 1), alpha), max_px=640)
    layout["items"][name] = dict(px=size)


for name, box, shift in LEAF_SOURCES:
    leaf(name, box, shift)

with open(os.path.join(BUILD, "layout.json"), "w") as f:
    json.dump(layout, f, indent=1)

# ---------- debug sheet ----------
dbg = img.copy()
dbg[..., 0] = np.clip(dbg[..., 0] + open_sky * 0.7, 0, 1)
dbg[..., 1] = np.clip(dbg[..., 1] + front_a * 0.25, 0, 1)
for name, box, leaves in ANIMALS:
    u0, v0, u1, v1 = box
    a, b_, c, d_ = int(cu(u0) * W), int(cv(v0) * H), int(cu(u1) * W), int(cv(v1) * H)
    for sl in ((slice(b_, d_), slice(a, a + 6)), (slice(b_, d_), slice(c - 6, c)), (slice(b_, b_ + 6), slice(a, c)), (slice(d_ - 6, d_), slice(a, c))):
        dbg[sl] = (1, 1, 0)
sheet = resize(rgba(dbg, np.ones((H, W), np.float32)), 1600, int(1600 * H / W))
save(sheet, os.path.join(BUILD, "debug_masks.jpg"), fmt='JPEG')
print("TEXTURES_OK")
