// MoMA's own 3D model of the painting: a photogrammetric scan of the canvas
// surface, published by the museum on Sketchfab. It is shown through
// Sketchfab's official viewer (an embedded frame), which is the way the museum
// offers it: the model's files are not downloaded or copied.
//
// The viewer tells this page where on the canvas a click landed and where
// points of the canvas are on screen. That is enough to pin the same hotspot
// dots to it and to make the same things clickable. Same interface as Stage.


const VIEWER = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js';
// The canvas in the model's own space, in metres: it lies in the X-Z plane
// (X across, Z up), 92.1 cm by 73.7 cm, facing the viewer along -Y.
// For The Starry Night: { x0: -0.4605, x1: 0.4605, top: 0.3426, bottom: -0.3944, y: 0.012 }. It is passed to load().
let CANVAS = null;
const at = (u, v) => [CANVAS.x0 + u * (CANVAS.x1 - CANVAS.x0), CANVAS.y, CANVAS.top + v * (CANVAS.bottom - CANVAS.top)];
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);

export class MomaStage {
  constructor(container, { onTap }) {
    this.container = container;
    this.onTap = onTap;
    this.zoom = { sound: null, want: 0, now: 0, sent: 0 };
    this.corners = null;   // where the canvas's four corners are on screen
    this.glows = [];
  }

  // uid: the model's id on Sketchfab. spots: { sound: [across, down, reach] } in the painting, 0 to 1.
  async load(uid, spots, canvas) {
    this.spots = spots;
    CANVAS = canvas;
    const frame = (this.frame = document.createElement('iframe'));
    frame.className = 'moma3d';
    frame.setAttribute('allow', 'autoplay; fullscreen; xr-spatial-tracking');
    frame.title = "MoMA's 3D model of the painting";
    this.container.appendChild(frame);
    // A clear sheet laid over the canvas to carry the hotspot dots. It never takes a click: those go to the model.
    this.sheet = document.createElement('div');
    this.sheet.className = 'sheet';
    this.sheet.style.width = '720px';
    this.container.appendChild(this.sheet);
    try {
      if (!window.Sketchfab) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = VIEWER; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      this.api = await new Promise((ok, no) => {
        setTimeout(() => no(new Error('timed out')), 45000);
        new window.Sketchfab(frame).init(uid, {
          autostart: 1, preload: 1, transparent: 1, scrollwheel: 0, dnt: 1,
          ui_controls: 0, ui_infos: 0, ui_stop: 0, ui_hint: 0, ui_help: 0, ui_inspector: 0, ui_settings: 0, ui_vr: 0, ui_ar: 0, ui_fullscreen: 0, ui_annotations: 0, annotations_visible: 0,
          success: (api) => { api.start(); api.addEventListener('viewerready', () => ok(api)); },
          error: () => no(new Error('viewer failed')),
        });
      });
    } catch {
      frame.remove(); this.sheet.remove();
      return false;
    }
    this.api.getCameraLookAt((err, cam) => { if (!err) this.home = cam; });
    // A click on the model: which glowing thing, if any, is there?
    this.api.addEventListener('click', (info) => {
      window.focus(); // so the crank's key presses keep reaching this page
      let found = null;
      if (info?.position3D) {
        const p = Array.from({ length: 3 }, (_, i) => info.position3D[i]);
        const u = (p[0] - CANVAS.x0) / (CANVAS.x1 - CANVAS.x0), v = (p[2] - CANVAS.top) / (CANVAS.bottom - CANVAS.top);
        let best = 1;
        for (const [sound, [su, sv, reach]] of Object.entries(this.spots)) {
          const d = Math.hypot(u - su, (v - sv) * 0.8) / reach;
          if (d < best) { best = d; found = sound; }
        }
      }
      // A click off the model altogether: turn it back to face the visitor, as it first appeared.
      if (!info?.position3D && this.home) {
        this.api.setCameraLookAt(this.home.position, this.home.target, 0.8);
        this.zoom.sent = this.zoom.want > 0 ? -1 : 0;
      }
      this.onTap?.(found, {});
    }, { pick: 'fast' });
    // A dot on the canvas for each thing.
    const height = Math.round(720 * (CANVAS.top - CANVAS.bottom) / (CANVAS.x1 - CANVAS.x0));
    this.sheet.style.height = `${height}px`;
    for (const [sound, [u, v]] of Object.entries(spots)) {
      const el = document.createElement('i');
      el.className = 'dot';
      el.style.left = `${u * 100}%`;
      el.style.top = `${v * 100}%`;
      this.sheet.appendChild(el);
      this.glows.push({ el, sound });
    }
    this.size = [720, height];
    return true;
  }

  enter() {}
  placeDots() {}
  setMotion() {}
  dispose() { this.api = null; this.container.remove(); }
  focus(sound, amount) { this.zoom.sound = sound ?? this.zoom.sound; this.zoom.want = Math.max(0, Math.min(1, amount)); }

  update(dt, levels, rate, awake) {
    if (!this.api) return;
    const z = this.zoom, t = performance.now() / 1000;
    z.now += (z.want - z.now) * Math.min(1, dt * 3.2);
    // Stepping towards something: look at it, and come a little closer. The viewer is asked once for each
    // change and makes the move itself; it ignores clicks while it is being steered, so it is not steered every frame.
    if (this.home && this.spots[z.sound] && z.want !== z.sent) {
      const far = Math.abs(z.want - (z.sent < 0 ? 0 : z.sent));
      z.sent = z.want;
      const k = z.want * z.want * (3 - 2 * z.want), [u, v] = this.spots[z.sound], p = at(u, v);
      const target = mix(this.home.target, p, k);
      const back = this.home.position.map((x, i) => x - this.home.target[i]);
      this.api.setCameraLookAt(target.map((x, i) => x + back[i] * (1 - 0.24 * k)), target, 0.25 + 0.65 * far);
    }
    // Keep the sheet of light pinned to the canvas, whichever way the model is turned.
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]], seen = [];
    corners.forEach(([u, v], i) => this.api.getWorldToScreenCoordinates(at(u, v), (c) => {
      seen[i] = c?.canvasCoord;
      if (seen.filter(Boolean).length === 4) this.corners = seen;
    }));
    if (this.corners && this.size) {
      this.sheet.style.transform = matrix3d(this.size[0], this.size[1], this.corners);
      this.sheet.style.visibility = 'visible';
    }
    for (const h of this.glows) {
      const level = Math.min(1, levels[h.sound] ?? 0);
      const shown = (awake ? 1 : 0) * (h.sound === z.sound ? 1 : Math.max(0, 1 - z.now * 2.5));
      h.el.style.opacity = shown.toFixed(3);
      h.el.style.setProperty('--glow', (0.3 + 0.2 * Math.sin(t * 2.2) + level).toFixed(3));
    }
  }
}

// The CSS transform that carries a w-by-h rectangle onto four screen points
// (top left, top right, bottom left, bottom right).
function matrix3d(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x3, dx2 = x2 - x3, dx3 = x0 - x1 + x3 - x2, dy1 = y1 - y3, dy2 = y2 - y3, dy3 = y0 - y1 + y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x2 - x0 + k * x2, d = y1 - y0 + g * y1, e = y2 - y0 + k * y2;
  // Columns of the matrix, for a unit square scaled down from w by h.
  return `matrix3d(${a / w},${d / w},0,${g / w}, ${b / h},${e / h},0,${k / h}, 0,0,1,0, ${x0},${y0},0,1)`;
}
