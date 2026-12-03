"""Parse a painting's sky into its brush strokes: the "blocks of colour".

Each stroke of The Starry Night is a dab of nearly one colour, about 1 cm wide and 3 to 5 cm long,
lying along the direction the brush moved. This finds them with a k-means in colour and position
whose idea of "near" is stretched along the local brush direction, so the cells it grows are
stroke-shaped and their edges settle on the edges of the paint.

numpy only (it runs inside Blender's Python).
"""
import numpy as np
from sn_common import blur


def oklab(rgb):
    """sRGB (0..1) -> OKLab, a colour space where equal distances look equally different."""
    c = np.clip(rgb, 0, 1)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    l = 0.4122214708 * lin[..., 0] + 0.5363325363 * lin[..., 1] + 0.0514459929 * lin[..., 2]
    m = 0.2119034982 * lin[..., 0] + 0.6806995451 * lin[..., 1] + 0.1073969566 * lin[..., 2]
    s = 0.0883024619 * lin[..., 0] + 0.2817188376 * lin[..., 1] + 0.6299787005 * lin[..., 2]
    l_, m_, s_ = np.cbrt(l), np.cbrt(m), np.cbrt(s)
    return np.stack([0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
                     1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
                     0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_], -1).astype(np.float32)


def segment(img, fx, fy, mask, sa=46.0, sb=13.0, mc=0.07, iters=7, seed=7):
    """img: H x W x 3 sRGB. fx, fy: brush direction at every pixel (x right, y UP). mask: bool, the sky.
    sa, sb: the least distance between two strokes' middles along and across the brush direction, pixels.
    mc: how big a colour difference counts as much as one stroke-length of distance.
    Returns label (H x W int32, -1 outside) and the number of strokes."""
    H, W = mask.shape
    rng = np.random.default_rng(seed)
    lab = oklab(blur(img.astype(np.float32), 1))
    ux, uy = fx.astype(np.float32), (-fy).astype(np.float32)          # image coords, y down

    # where the strokes start from: scattered so no two are closer than one stroke, measured along the brush
    ys, xs = np.nonzero(mask)
    order = rng.permutation(len(ys))[:90000]
    cell = int(sa) + 1
    grid = {}
    seeds = []
    for i in order:
        y, x = int(ys[i]), int(xs[i])
        cx, cy = float(ux[y, x]), float(uy[y, x])
        gy, gx = y // cell, x // cell
        ok = True
        for yy in (gy - 1, gy, gy + 1):
            for xx in (gx - 1, gx, gx + 1):
                for (sx, sy) in grid.get((yy, xx), ()):
                    dx, dy = sx - x, sy - y
                    a = dx * cx + dy * cy; b = -dx * cy + dy * cx
                    if (a / sa) ** 2 + (b / sb) ** 2 < 1.0:
                        ok = False; break
                if not ok: break
            if not ok: break
        if ok:
            grid.setdefault((gy, gx), []).append((x, y)); seeds.append((x, y))
    S = np.array(seeds, np.float32); n = len(S)
    cx = S[:, 0].copy(); cy = S[:, 1].copy()
    ccol = lab[cy.astype(int), cx.astype(int)].copy()
    Wn = int(1.7 * sa)
    yy_all, xx_all = np.mgrid[0:H, 0:W].astype(np.float32)
    label = None
    for it in range(iters):
        dist = np.full((H, W), np.inf, np.float32); label = np.full((H, W), -1, np.int32)
        for k in range(n):
            x0 = min(W - 1, max(0, int(round(float(cx[k]))))); y0 = min(H - 1, max(0, int(round(float(cy[k])))))
            xa, xb = max(0, x0 - Wn), min(W, x0 + Wn + 1); ya, yb = max(0, y0 - Wn), min(H, y0 + Wn + 1)
            dx = np.arange(xa, xb, dtype=np.float32)[None, :] - cx[k]; dy = np.arange(ya, yb, dtype=np.float32)[:, None] - cy[k]
            ox, oy = ux[y0, x0], uy[y0, x0]
            a = dx * ox + dy * oy; b = dy * ox - dx * oy
            dc = lab[ya:yb, xa:xb] - ccol[k]
            d = (dc * dc).sum(-1) / (mc * mc) + (a / sa) ** 2 + (b / sb) ** 2
            sub = dist[ya:yb, xa:xb]; lsub = label[ya:yb, xa:xb]
            m = (d < sub) & mask[ya:yb, xa:xb]
            sub[m] = d[m]; lsub[m] = k
        v = label >= 0
        L = label[v]
        cnt = np.bincount(L, minlength=n).astype(np.float32); has = cnt > 0; c1 = np.maximum(cnt, 1)
        cx = np.where(has, np.bincount(L, weights=xx_all[v], minlength=n) / c1, cx).astype(np.float32)
        cy = np.where(has, np.bincount(L, weights=yy_all[v], minlength=n) / c1, cy).astype(np.float32)
        for ch in range(3):
            ccol[:, ch] = np.where(has, np.bincount(L, weights=lab[..., ch][v], minlength=n) / c1, ccol[:, ch])
    return label, n


def describe(label, n, img, k_ang=14, grow=1.06, pad=1.5, min_px=40):
    """For every stroke: its middle, its outline as k_ang points round the middle (pixels), its long
    axis, mean colour, and which strokes touch it. Outlines are grown a little so neighbours overlap."""
    H, W = label.shape
    v = label >= 0
    L = label[v]
    yy, xx = np.nonzero(v)
    cnt = np.bincount(L, minlength=n).astype(np.float64); c1 = np.maximum(cnt, 1)
    mx = np.bincount(L, weights=xx, minlength=n) / c1; my = np.bincount(L, weights=yy, minlength=n) / c1
    dx = xx - mx[L]; dy = yy - my[L]
    sxx = np.bincount(L, weights=dx * dx, minlength=n) / c1; syy = np.bincount(L, weights=dy * dy, minlength=n) / c1
    sxy = np.bincount(L, weights=dx * dy, minlength=n) / c1
    th = 0.5 * np.arctan2(2 * sxy, sxx - syy)                         # long axis, image coords
    tr = sxx + syy; df = np.sqrt(np.maximum((sxx - syy) ** 2 + 4 * sxy ** 2, 0))
    s_a = np.sqrt(np.maximum((tr + df) / 2, 0.25)); s_b = np.sqrt(np.maximum((tr - df) / 2, 0.25))
    # outline: the furthest paint in each direction from the middle, kept close to the fitted ellipse
    ang = np.arctan2(dy, dx) - th[L]
    bin_ = np.floor((np.mod(ang, 2 * np.pi)) / (2 * np.pi) * k_ang).astype(np.int64) % k_ang
    r = np.hypot(dx, dy)
    rmax = np.zeros(n * k_ang); np.maximum.at(rmax, L * k_ang + bin_, r)
    rmax = rmax.reshape(n, k_ang)
    mid = (np.arange(k_ang) + 0.5) / k_ang * 2 * np.pi
    a_ = 2.0 * s_a[:, None]; b_ = 2.0 * s_b[:, None]
    r_e = 1.0 / np.sqrt((np.cos(mid)[None, :] / a_) ** 2 + (np.sin(mid)[None, :] / b_) ** 2)
    rr = np.where(rmax > 0, rmax, r_e)
    rr = np.clip(rr, 0.6 * r_e, 1.5 * r_e)
    rr = 0.25 * np.roll(rr, 1, axis=1) + 0.5 * rr + 0.25 * np.roll(rr, -1, axis=1)
    rr = rr * grow + pad
    px = mx[:, None] + rr * np.cos(mid[None, :] + th[:, None]); py = my[:, None] + rr * np.sin(mid[None, :] + th[:, None])
    col = np.stack([np.bincount(L, weights=img[..., ch][v], minlength=n) / c1 for ch in range(3)], 1)
    # which strokes touch
    pairs = []
    for a, b in ((label[:, :-1], label[:, 1:]), (label[:-1, :], label[1:, :])):
        m = (a != b) & (a >= 0) & (b >= 0)
        pairs.append(np.stack([np.minimum(a[m], b[m]), np.maximum(a[m], b[m])], 1))
    pairs = np.unique(np.concatenate(pairs), axis=0)
    keep = cnt >= min_px
    return dict(keep=keep, cx=mx, cy=my, px=px, py=py, th=th, s_a=s_a, s_b=s_b, col=col, pairs=pairs, count=cnt)


def stack_order(desc, layers=12):
    """Give every stroke a layer so that no two touching strokes share one: lighter paint lies on top.
    Returns layer per stroke, 0 = on top."""
    n = len(desc["cx"])
    nb = [[] for _ in range(n)]
    for a, b in desc["pairs"]:
        nb[a].append(b); nb[b].append(a)
    lum = desc["col"] @ np.array([0.30, 0.59, 0.11])
    layer = np.full(n, -1, np.int64)
    for i in np.argsort(-lum):
        used = {layer[j] for j in nb[i] if layer[j] >= 0}
        k = 0
        while k in used: k += 1
        layer[i] = min(k, layers - 1)
    return layer


def overlay(img, label):
    """The painting with every stroke's edge drawn on it, for checking by eye."""
    out = img.copy()
    e = np.zeros(label.shape, bool)
    e[:, 1:] |= label[:, 1:] != label[:, :-1]; e[1:, :] |= label[1:, :] != label[:-1, :]
    out[e] = np.array([1.0, 1.0, 1.0]) * 0.9 + out[e] * 0.1
    return out
