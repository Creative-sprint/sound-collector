// Which part of a painting is the camera looking at?
//
// The scanner's "one thing" mode shows the camera a piece of a painting this
// app already has a picture of. This finds where that piece sits in the
// picture, by sliding a small copy of the camera's view over small copies of
// the painting, at several sizes, and scoring how well the light-and-dark and
// the colours line up (normalised cross-correlation, which a change of
// lighting or of the print's colours does not upset much). It runs in the
// page, on the phone, with no server: nothing leaves the device.
//
// It is picture matching against a known painting, not a general detector of
// objects: it can only find places in paintings it has been given.
//
// No browser calls in here, so it can be tested from the command line.

export const SIDE = 24;                                        // the camera's view is compared as a SIDE x SIDE picture
const FRACS = [0.14, 0.18, 0.23, 0.3, 0.38, 0.48, 0.6, 0.75];  // the share of the painting's width the view may cover
const OVER = 0.3;                                              // how far the view may hang over the painting's edge
const WEIGHTS = [0.5, 0.25, 0.25];                             // lightness, red against green, blue against yellow

// Shrink a picture ({ w, h, rgba }) by averaging: every pixel of the result is the mean of the area it covers.
export function shrink(src, w, h) {
  const out = new Float32Array(w * h * 4), kx = src.w / w, ky = src.h / h;
  for (let y = 0; y < h; y++) {
    const y0 = y * ky, y1 = (y + 1) * ky;
    for (let x = 0; x < w; x++) {
      const x0 = x * kx, x1 = (x + 1) * kx;
      let r = 0, g = 0, b = 0, area = 0;
      for (let sy = Math.floor(y0); sy < Math.min(src.h, Math.ceil(y1)); sy++) {
        const hy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.min(src.w, Math.ceil(x1)); sx++) {
          const a = hy * (Math.min(x1, sx + 1) - Math.max(x0, sx)), i = (sy * src.w + sx) * 4;
          r += src.rgba[i] * a; g += src.rgba[i + 1] * a; b += src.rgba[i + 2] * a; area += a;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r / area; out[o + 1] = g / area; out[o + 2] = b / area; out[o + 3] = 255;
    }
  }
  return { w, h, rgba: out };
}

// A picture made ready for comparing: three planes (lightness and two colour differences), and for each
// plane the running totals that give the sum over any rectangle in four look-ups.
function layer(pic) {
  const { w, h, rgba } = pic, n = w * h, W = w + 1;
  const planes = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4] / 255, g = rgba[i * 4 + 1] / 255, b = rgba[i * 4 + 2] / 255;
    planes[0][i] = (r + g + b) / 3; planes[1][i] = r - g; planes[2][i] = b - (r + g) / 2;
  }
  const sums = planes.map((p) => {
    const s = new Float64Array(W * (h + 1)), q = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let rs = 0, rq = 0;
      for (let x = 0; x < w; x++) {
        const v = p[y * w + x];
        rs += v; rq += v * v;
        s[(y + 1) * W + x + 1] = s[y * W + x + 1] + rs;
        q[(y + 1) * W + x + 1] = q[y * W + x + 1] + rq;
      }
    }
    return { s, q };
  });
  return { w, h, planes, sums };
}
const total = (t, W, x0, y0, x1, y1) => t[y1 * W + x1] - t[y0 * W + x1] - t[y1 * W + x0] + t[y0 * W + x0];

// Make a painting ready to be searched. `pic` is the painting ({ w, h, rgba }), at least 350 pixels wide.
// For each size the view might be, there is a copy of the painting in which that view would be SIDE pixels
// across, and a half-size copy for the first, quick pass.
export function makeRef(pic) {
  const aspect = pic.w / pic.h, levels = [];
  for (const frac of FRACS) {
    const w = Math.round(SIDE / frac), h = Math.round(w / aspect);
    if (h < SIDE * 0.6) continue;               // the view would be much taller than the painting
    const fine = shrink(pic, w, h);
    levels.push({ frac, fine: layer(fine), coarse: layer(shrink(fine, Math.round(w / 2), Math.round(h / 2))) });
  }
  return { aspect, levels };
}

// How well the view `q` (a layer, t pixels square) fits copy `L` of the painting with its top left corner at
// (x, y). Only the part of the view that lies on the painting is compared. -1 to 1; null if too little overlaps.
// `part` ([left, top, right, bottom] in the view's own pixels) compares only that piece of the view.
function fit(L, q, t, x, y, part) {
  const [p0, q0, p1, q1] = part ?? [0, 0, t, t];
  const x0 = Math.max(0, x + p0), y0 = Math.max(0, y + q0), x1 = Math.min(L.w, x + p1), y1 = Math.min(L.h, y + q1);
  const n = (x1 - x0) * (y1 - y0), whole = (p1 - p0) * (q1 - q0);
  if (x1 <= x0 || y1 <= y0 || n < 0.6 * whole) return null;
  const W = L.w + 1, Q = t + 1, a0 = x0 - x, b0 = y0 - y, a1 = x1 - x, b1 = y1 - y;
  let score = 0;
  for (let c = 0; c < 3; c++) {
    const st = total(q.sums[c].s, Q, a0, b0, a1, b1), stt = total(q.sums[c].q, Q, a0, b0, a1, b1);
    const sr = total(L.sums[c].s, W, x0, y0, x1, y1), srr = total(L.sums[c].q, W, x0, y0, x1, y1);
    const vt = stt - (st * st) / n, vr = srr - (sr * sr) / n;
    if (vt < 2e-4 * n || vr < 2e-4 * n) continue;   // a flat patch of one colour says nothing
    const P = L.planes[c], T = q.planes[c];
    let str = 0;
    for (let j = y0; j < y1; j++) {
      const pr = j * L.w, tr = (j - y) * t - x;
      for (let i = x0; i < x1; i++) str += P[pr + i] * T[tr + i];
    }
    score += (WEIGHTS[c] * (str - (st * sr) / n)) / Math.sqrt(vt * vr);
  }
  // A view lying wholly on the painting is a little likelier than one hanging off its edge.
  return score * (0.88 + 0.12 * (n / whole));
}

// Find the view in the painting. `view` is the camera's picture of the thing ({ w, h, rgba }, square, at
// least SIDE pixels). Returns { score, local, u, v, frac, second, detail }:
//   score   how well the best place fits as a whole
//   local   how well the small pieces of the view fit there, each on its own
//   u, v    the middle of the view in the painting, 0 to 1 from the top left
//   frac    how much of the painting's width the view covers
//   second  the best fit found anywhere else in the painting (a place far from the best one)
//   detail  how much there is to see in the view at all; a blank wall scores near 0
export function locate(ref, view) {
  const fine = layer(view.w === SIDE && view.h === SIDE ? view : shrink(view, SIDE, SIDE));
  const half = SIDE / 2, coarse = layer(shrink(view, half, half));
  const detail = Math.sqrt(Math.max(0, total(fine.sums[0].q, SIDE + 1, 0, 0, SIDE, SIDE) / (SIDE * SIDE) - (total(fine.sums[0].s, SIDE + 1, 0, 0, SIDE, SIDE) / (SIDE * SIDE)) ** 2));
  // First pass: every place, in the half-size copies. Keep the best few that are not neighbours of one another.
  const over = Math.round(half * OVER), found = [];
  ref.levels.forEach((level, li) => {
    const L = level.coarse;
    for (let y = -over; y <= L.h - half + over; y++) for (let x = -over; x <= L.w - half + over; x++) {
      const score = fit(L, coarse, half, x, y);
      if (score !== null) found.push({ li, x, y, score, u: (x + half / 2) / L.w, v: (y + half / 2) / L.h });
    }
  });
  found.sort((a, b) => b.score - a.score);
  const far = (a, b) => Math.hypot(a.u - b.u, (a.v - b.v) / ref.aspect) > 0.08 || Math.abs(a.li - b.li) > 1;
  const kept = [];
  for (const f of found) { if (kept.every((k) => far(k, f))) kept.push(f); if (kept.length === 8) break; }
  // Second pass: look closely round each of those, in the full-size copy.
  let best = null;
  const results = kept.map((k) => {
    const L = ref.levels[k.li].fine;
    let top = { score: -2 };
    for (let y = 2 * k.y - 2; y <= 2 * k.y + 2; y++) for (let x = 2 * k.x - 2; x <= 2 * k.x + 2; x++) {
      const score = fit(L, fine, SIDE, x, y);
      if (score !== null && score > top.score) top = { score, x, y, L, u: (x + SIDE / 2) / L.w, v: (y + SIDE / 2) / L.h, frac: ref.levels[k.li].frac };
    }
    if (!best || top.score > best.score) best = top;
    return top;
  });
  if (!best || best.score < -1) return { score: 0, local: 0, u: 0.5, v: 0.5, frac: 0, second: 0, detail };
  const second = Math.max(0, ...results.filter((r) => r.score > -2 && Math.hypot(r.u - best.u, (r.v - best.v) / ref.aspect) > 0.2).map((r) => r.score));
  // A second opinion. A chance likeness is mostly one of broad layout (dark to the left, light above). At the
  // true place the smaller pieces of the view match as well, each on its own: nine pieces, three by three.
  const third = SIDE / 3, parts = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    let p = null;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {   // each piece may sit a pixel off, as it will in a view seen at an angle
      const s = fit(best.L, fine, SIDE, best.x + dx, best.y + dy, [i * third, j * third, (i + 1) * third, (j + 1) * third]);
      if (s !== null && (p === null || s > p)) p = s;
    }
    if (p !== null) parts.push(p);
  }
  const local = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
  const { score, u, v, frac } = best;
  return { score, local, u, v, frac, second, detail };
}

// Which thing is that? `areas` is { name: [[u, v, ru, rv], ...] }: ovals in the painting that belong to each
// thing (middle and radii, as fractions of the painting's width and height). The thing whose oval the middle
// of the view lies in, or nearest to; a wide view is given more leeway. null if nothing is near.
export function thingAt(areas, hit, aspect = 1) {
  const slack = hit.frac * 0.12;
  let found = null, least = 1.25;
  for (const [name, ovals] of Object.entries(areas)) {
    for (const [u, v, ru, rv] of ovals) {
      const d = Math.hypot((hit.u - u) / (ru + slack), (hit.v - v) / (rv + slack * aspect));
      if (d < least) { least = d; found = name; }
    }
  }
  return found;
}
