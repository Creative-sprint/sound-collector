"""Shared layout data and image helpers for the Starry Night build.

All painting coordinates are (u, v) in the ORIGINAL source image, u from the
left edge, v from the TOP edge, both 0..1. CROP removes the raw canvas border.
"""
import bpy
import numpy as np
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # visuals/
SRC = os.path.join(ROOT, "source", "starry-night_commons_3840.jpg")
BUILD = os.path.join(ROOT, "build", "starry-night")
TEX = os.path.join(BUILD, "textures")

ARTWORK = "starry-night"
CROP = (0.014, 0.008, 0.990, 0.988)  # u0, v0, u1, v1 of the painted area

# (suffix, u, v, radius as a fraction of image width)
STARS = [
    ("a", 0.108, 0.040, 0.046),
    ("b", 0.231, 0.033, 0.026),
    ("c", 0.343, 0.040, 0.036),
    ("d", 0.412, 0.065, 0.028),
    ("e", 0.612, 0.082, 0.046),
    ("f", 0.236, 0.170, 0.038),
    ("g", 0.706, 0.230, 0.040),
    ("h", 0.326, 0.322, 0.028),
    ("i", 0.045, 0.452, 0.024),
    ("j", 0.133, 0.478, 0.030),
    ("k", 0.356, 0.527, 0.058),
]
MOON = (0.905, 0.165, 0.082)

CYPRESS_POLY = [
    (0.190, 0.045), (0.207, 0.045), (0.216, 0.15), (0.221, 0.24), (0.236, 0.30),
    (0.242, 0.40), (0.256, 0.50), (0.270, 0.58), (0.280, 0.64), (0.286, 0.58),
    (0.302, 0.575), (0.316, 0.66), (0.346, 0.70), (0.372, 0.78), (0.397, 0.84),
    (0.422, 0.88), (0.452, 0.93), (0.472, 0.97), (0.477, 1.0), (0.108, 1.0),
    (0.110, 0.90), (0.123, 0.80), (0.130, 0.70), (0.134, 0.60), (0.136, 0.50),
    (0.138, 0.40), (0.142, 0.31), (0.158, 0.30), (0.165, 0.35), (0.171, 0.30),
    (0.177, 0.20), (0.183, 0.10),
]
CYPRESS_PIVOT = (0.29, 1.0)

SPIRE_POLY = [
    (0.5640, 0.626), (0.5672, 0.626), (0.5700, 0.70), (0.5730, 0.75),
    (0.5785, 0.786), (0.5805, 0.80), (0.5810, 0.818), (0.5580, 0.818),
    (0.5585, 0.80), (0.5605, 0.786), (0.5640, 0.75), (0.5642, 0.70),
]
SPIRE_PIVOT = (0.569, 0.818)

# top edge of the hills (everything below is "land")
HORIZON = [
    (0.0, 0.745), (0.10, 0.75), (0.14, 0.745), (0.38, 0.727), (0.41, 0.705),
    (0.454, 0.683), (0.48, 0.70), (0.50, 0.712), (0.53, 0.70), (0.555, 0.675),
    (0.589, 0.642), (0.63, 0.622), (0.686, 0.617), (0.72, 0.64), (0.744, 0.668),
    (0.765, 0.655), (0.80, 0.61), (0.83, 0.60), (0.86, 0.595), (0.875, 0.57),
    (0.90, 0.55), (0.915, 0.525), (0.94, 0.51), (0.97, 0.51), (1.0, 0.525),
]
# top edge of the village (houses and church)
VILLAGE_TOP = [
    (0.0, 0.81), (0.14, 0.81), (0.38, 0.83), (0.42, 0.815), (0.47, 0.80),
    (0.51, 0.775), (0.53, 0.76), (0.55, 0.775), (0.60, 0.80), (0.66, 0.80),
    (0.72, 0.775), (0.80, 0.775), (0.88, 0.77), (0.95, 0.77), (1.0, 0.77),
]
# region searched for lit windows
VILLAGE_BOX = (0.40, 0.76, 0.99, 0.985)

PAD = 0.05  # mirror padding added round the back layers, fraction of each side

# Depth of each layer (Blender -Y = glTF -Z, i.e. away from the viewer)
CAM_DIST = 2.6
DEPTH = {"cypress": 0.0, "village": -0.14, "hills": -0.26, "stars": -0.38, "sky": -0.42}


# ---------- image helpers (arrays are float32 RGBA, row 0 = top) ----------

def load(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()


def _to_image(a, name="tmp"):
    h, w = a.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.alpha_mode = 'STRAIGHT'
    img.pixels.foreach_set(np.ascontiguousarray(a[::-1]).ravel())
    return img


def save(a, path, fmt='PNG', quality=92):
    if a.ndim == 2:
        a = np.dstack([a, a, a, np.ones_like(a)])
    img = _to_image(a.astype(np.float32))
    img.filepath_raw = path
    img.file_format = fmt
    if fmt == 'JPEG':
        bpy.context.scene.render.image_settings.quality = quality
    img.save()
    bpy.data.images.remove(img)


def resize(a, w, h):
    two_d = a.ndim == 2
    if two_d:
        a = np.dstack([a, a, a, a])
    # halve with a box filter while more than 2x too big, to avoid aliasing
    while a.shape[1] >= 2 * w and a.shape[0] >= 2 * h:
        hh, ww = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
        a = a[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2, 4).mean(axis=(1, 3))
    if a.shape[1] != w or a.shape[0] != h:
        img = _to_image(a.astype(np.float32))
        img.scale(w, h)
        out = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(out)
        bpy.data.images.remove(img)
        a = out.reshape(h, w, 4)[::-1].copy()
    return a[..., 0].copy() if two_d else a


def blur(a, r):
    """Box blur applied twice (roughly gaussian), radius r pixels."""
    r = int(r)
    if r < 1:
        return a
    for _ in range(2):
        for axis in (0, 1):
            pad = [(0, 0)] * a.ndim
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
            n = a.shape[axis]
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a


def poly_mask(poly, w, h):
    """Even-odd fill of a (u, v) polygon into an h x w float mask."""
    ys, xs = np.mgrid[0:h, 0:w]
    x = (xs + 0.5) / w
    y = (ys + 0.5) / h
    inside = np.zeros((h, w), dtype=bool)
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if y0 == y1:
            continue
        cond = (y0 > y) != (y1 > y)
        xi = x0 + (y - y0) * (x1 - x0) / (y1 - y0)
        inside ^= cond & (x < xi)
    return inside.astype(np.float32)


def below_line(line, w, h):
    """Mask of everything below a left-to-right (u, v) polyline."""
    us = (np.arange(w) + 0.5) / w
    vs = np.interp(us, [p[0] for p in line], [p[1] for p in line])
    y = (np.arange(h)[:, None] + 0.5) / h
    return (y > vs[None, :]).astype(np.float32)


def inpaint(rgb, mask):
    """Fill mask>0.5 areas of rgb by multigrid diffusion from the surroundings."""
    h, w = mask.shape
    levels = []
    a, m = rgb, mask
    while min(a.shape[:2]) > 48:
        levels.append((a, m))
        hh, ww = a.shape[0] // 2 * 2, a.shape[1] // 2 * 2
        a = a[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2, 3).mean(axis=(1, 3))
        m = m[:hh, :ww].reshape(hh // 2, 2, ww // 2, 2).max(axis=(1, 3))
    levels.append((a, m))
    cur = None
    for a, m in reversed(levels):
        hole = m > 0.5
        a = a.copy()
        if cur is None:
            a[hole] = a[~hole].mean(axis=0) if (~hole).any() else 0.3
        else:
            up = np.repeat(np.repeat(cur, 2, axis=0), 2, axis=1)
            full = np.zeros_like(a)
            hh, ww = min(up.shape[0], a.shape[0]), min(up.shape[1], a.shape[1])
            full[:hh, :ww] = up[:hh, :ww]
            full[hh:, :] = full[hh - 1:hh, :]
            full[:, ww:] = full[:, ww - 1:ww]
            a[hole] = full[hole]
        for _ in range(60):
            p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode='edge')
            avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4
            a[hole] = avg[hole]
        cur = a
    return cur


def mirror_fill(rgb, hole):
    """Fill each row's hole spans with the strokes either side of them, mirrored and cross-faded.
    Keeps brush texture, unlike diffusion. `hole` is a boolean mask."""
    out = rgb.copy()
    h, w = hole.shape
    for y in range(h):
        row = hole[y]
        if not row.any():
            continue
        d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
        for a, b in zip(np.where(d == 1)[0], np.where(d == -1)[0]):
            x = np.arange(a, b)
            left = np.clip(2 * a - 1 - x, 0, w - 1)
            right = np.clip(2 * b - x, 0, w - 1)
            t = ((x - a + 0.5) / (b - a))[:, None]
            if a == 0:
                t = np.ones_like(t)
            if b == w:
                t = np.zeros_like(t)
            out[y, a:b] = rgb[y, left] * (1 - t) + rgb[y, right] * t
    return out
