// MoMA's own 3D model of the painting: a photogrammetric scan of the canvas
// surface, published by the museum on Sketchfab. It is shown through
// Sketchfab's official viewer (an embedded frame), which is the way the museum
// offers it: the model's files are not downloaded or copied.
//
// The viewer tells this page where points of the canvas are on screen. That is
// enough to pin the same hotspot dots to it, and to know what the pointer is
// over. The pointer itself is taken by a clear pad laid over the viewer, and
// the camera is moved from here: so the same hover names, taps and limits as
// in the walkthrough apply. Same interface as Stage.


const VIEWER = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js';
// The canvas in the model's own space, in metres: it lies in the X-Z plane
// (X across, Z up), 92.1 cm by 73.7 cm, facing the viewer along -Y.
// For The Starry Night: { x0: -0.4605, x1: 0.4605, top: 0.3426, bottom: -0.3944, y: 0.012 }. It is passed to load().
let CANVAS = null;
const at = (u, v) => [CANVAS.x0 + u * (CANVAS.x1 - CANVAS.x0), CANVAS.y, CANVAS.top + v * (CANVAS.bottom - CANVAS.top)];
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// How far the painting can be turned (radians: never round to its back), and how close you can come (a share of the starting distance).
const TURN = { yaw: 0.95, pitch: 0.55 }, CLOSEST = 0.2;

export class MomaStage {
  constructor(container, { onTap, onHover, onRoam }) {
    this.container = container;
    this.onTap = onTap;
    this.onHover = onHover;
    this.onRoam = onRoam;
    this.look = { yaw: 0, pitch: 0, scale: 1, pan: [0, 0], moved: false }; // how the visitor has turned, zoomed and slid the painting
    this.zoom = { sound: null, want: 0, now: 0, sent: 0 };
    this.map = null;       // how the canvas lies on screen (see mapping)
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
    // The hotspot dots, and over everything a clear pad that takes the pointer.
    this.dots = document.createElement('div');
    this.dots.className = 'dots';
    this.pad = document.createElement('div');
    this.pad.className = 'pad';
    this.container.append(this.dots, this.pad);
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
      frame.remove(); this.dots.remove(); this.pad.remove();
      return false;
    }
    this.api.getCameraLookAt((err, cam) => { if (!err) this.home = cam; });
    for (const sound of Object.keys(spots)) {
      const el = document.createElement('i');
      el.className = 'mdot';
      this.dots.appendChild(el);
      this.glows.push({ el, sound });
    }
    this.listen();
    return true;
  }

  // Where on the canvas (0 to 1 across and down) a place on screen is, or null before the canvas has been found.
  uvAt(x, y) {
    const m = this.map;
    if (!m) return null;
    const X = m.inv[0] * x + m.inv[1] * y + m.inv[2], Y = m.inv[3] * x + m.inv[4] * y + m.inv[5], W = m.inv[6] * x + m.inv[7] * y + m.inv[8];
    return [X / W, Y / W];
  }
  // The thing with a hotspot at that place on the canvas, if any.
  spotAt(uv) {
    let best = 1, found = null;
    if (uv) for (const [sound, [su, sv, reach]] of Object.entries(this.spots)) {
      if (this.zoom.want > 0 && sound !== this.zoom.sound) continue; // while one is visited the others are away
      const d = Math.hypot(uv[0] - su, (uv[1] - sv) * 0.8) / reach;
      if (d < best) { best = d; found = sound; }
    }
    return found;
  }
  // Come closer or go back by `by` (under 1 is closer), keeping the place under the pointer where it is.
  zoomAt(x, y, by) {
    const v = this.look, was = v.scale, uv = this.uvAt(x, y);
    v.scale = clamp(was * by, CLOSEST, 1);
    if (uv && uv[0] >= 0 && uv[0] <= 1 && uv[1] >= 0 && uv[1] <= 1 && this.home) {
      const p = at(uv[0], uv[1]), k = v.scale / was, t = [this.home.target[0] + v.pan[0], this.home.target[2] + v.pan[1]];
      v.pan = [p[0] + (t[0] - p[0]) * k - this.home.target[0], p[2] + (t[1] - p[2]) * k - this.home.target[2]];
    }
    this.settle();
  }
  // Keep the turn and the slide within bounds: the closer in, the further the painting can be slid.
  settle() {
    const v = this.look, room = 1 - v.scale;
    v.yaw = clamp(v.yaw, -TURN.yaw, TURN.yaw);
    v.pitch = clamp(v.pitch, -TURN.pitch, TURN.pitch);
    v.pan = [clamp(v.pan[0], -room * (CANVAS.x1 - CANVAS.x0) / 2, room * (CANVAS.x1 - CANVAS.x0) / 2), clamp(v.pan[1], -room * (CANVAS.top - CANVAS.bottom) / 2, room * (CANVAS.top - CANVAS.bottom) / 2)];
    v.moved = true;
  }
  // Put the camera where the visitor's turning, zooming and sliding say.
  aim(seconds = 0) {
    const to = this.pose();
    if (to) this.api.setCameraLookAt(to[0], to[1], seconds);
  }
  // Where the camera and what it looks at should be, for the visitor's turning, zooming and sliding.
  pose() {
    const h = this.home, v = this.look;
    if (!h) return null;
    const b = h.position.map((x, i) => x - h.target[i]), far = Math.hypot(...b);
    const yaw = Math.atan2(b[0], -b[1]) + v.yaw, pitch = Math.asin(b[2] / far) + v.pitch, r = far * v.scale;
    const target = [h.target[0] + v.pan[0], h.target[1], h.target[2] + v.pan[1]];
    return [[target[0] + r * Math.cos(pitch) * Math.sin(yaw), target[1] - r * Math.cos(pitch) * Math.cos(yaw), target[2] + r * Math.sin(pitch)], target];
  }
  straighten() { this.look = { yaw: 0, pitch: 0, scale: 1, pan: [0, 0], moved: false }; }

  // The pointer: over a hotspot it names the thing; a press there visits it; a drag turns the painting
  // (or, zoomed in, slides it); the wheel or a pinch comes closer.
  listen() {
    const pad = this.pad, down = new Map();
    let dragged = false, apart = 0, trackpad = false, sliding = false;
    const place = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const hover = (sound) => {
      if (sound === this.hovered) return;
      this.hovered = sound;
      pad.classList.toggle('over', !!sound);
      this.onHover?.(sound);
    };
    pad.addEventListener('pointerdown', (e) => {
      down.set(e.pointerId, place(e));
      pad.setPointerCapture(e.pointerId);
      if (down.size === 1) { dragged = false; sliding = e.shiftKey || e.button === 2; }
      else { dragged = true; const [a, b] = [...down.values()]; apart = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    pad.addEventListener('pointermove', (e) => {
      const now = place(e), was = down.get(e.pointerId);
      if (!was) return hover(this.spotAt(this.uvAt(...now)));
      if (down.size === 2) {
        // A pinch: the further apart the fingers, the closer in.
        down.set(e.pointerId, now);
        const [a, b] = [...down.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (apart > 0 && d > 0) this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, apart / d);
        apart = d;
        return;
      }
      const dx = now[0] - was[0], dy = now[1] - was[1];
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      if (!dragged) { dragged = true; hover(null); pad.classList.add('held'); this.onRoam?.(); }
      down.set(e.pointerId, now);
      const v = this.look;
      if (sliding && v.scale < 0.99 && this.map) {
        // Zoomed in, with Shift or the right button held: slide the painting under the pointer.
        v.pan = [v.pan[0] - dx / this.map.perMetre, v.pan[1] + dy / this.map.perMetre];
      } else {
        // Drag the painting round: pull right and its right side comes towards you.
        const k = 2.4 / pad.clientWidth;
        v.yaw -= dx * k;
        v.pitch += dy * k;
      }
      this.settle();
    });
    const up = (e) => {
      const was = down.get(e.pointerId);
      down.delete(e.pointerId);
      pad.classList.remove('held');
      if (!was || dragged || e.type === 'pointercancel') return;
      // A press: on a hotspot, visit it; off the painting altogether, turn it back to face the visitor.
      const uv = this.uvAt(...place(e)), found = this.spotAt(uv);
      if (!found && uv && (uv[0] < 0 || uv[0] > 1 || uv[1] < 0 || uv[1] > 1)) { this.straighten(); this.aim(0.8); }
      this.onTap?.(found, {});
    };
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    pad.addEventListener('pointerleave', () => { if (!down.size) hover(null); });
    pad.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.onRoam?.();
      // A trackpad sends small steps, sideways ones too; a mouse wheel sends big upright notches.
      if (e.deltaX || (e.deltaMode === 0 && Math.abs(e.deltaY) < 40 && !e.ctrlKey)) trackpad = true;
      const v = this.look;
      if (trackpad && !e.ctrlKey) {
        // Two fingers on a trackpad: zoomed in they slide the painting; a pinch (below) does the zooming.
        if (v.scale < 0.99 && this.map) {
          v.pan = [v.pan[0] + e.deltaX / this.map.perMetre, v.pan[1] - e.deltaY / this.map.perMetre];
          this.settle();
        } else if (e.deltaY < 0) this.zoomAt(...place(e), Math.exp(clamp(e.deltaY, -120, 120) * 0.0022));
        return;
      }
      this.zoomAt(...place(e), Math.exp(clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)));
    }, { passive: false });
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
      this.straighten(); // a visit starts from the painting as it first appeared, and ends there
      const was = z.sent < 0 ? 0 : z.sent, far = Math.abs(z.want - was);
      z.sent = z.want;
      const [u, v] = this.spots[z.sound], p = at(u, v), back = this.home.position.map((x, i) => x - this.home.target[i]);
      const near = (amount) => {
        const k = amount * amount * (3 - 2 * amount), target = mix(this.home.target, p, k);
        return [target.map((x, i) => x + back[i] * (1 - 0.24 * k)), target];
      };
      if (z.want === 0) {
        // Stepping back: we carry the camera out ourselves, so a drag that began the step back joins it
        // smoothly rather than snapping the painting to where the drag says.
        this.glide = { from: near(was), t0: t, seconds: 0.5 + 0.6 * far };
      } else {
        this.glide = null;
        this.api.setCameraLookAt(...near(z.want), 0.25 + 0.65 * far);
      }
    }
    if (this.glide && z.want === 0) {
      const g = this.glide, x = Math.min(1, (t - g.t0) / g.seconds), k = x * x * (3 - 2 * x), to = this.pose();
      this.api.setCameraLookAt(mix(g.from[0], to[0], k), mix(g.from[1], to[1], k), 0);
      this.look.moved = false;
      if (x >= 1) this.glide = null;
    }
    // The visitor's own turning, zooming and sliding, while nothing is being visited.
    if (this.look.moved && z.want === 0) { this.look.moved = false; this.aim(0); }
    // Where the canvas is on screen, whichever way the model is turned: for the dots, and for the pointer.
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]], seen = [];
    corners.forEach(([u, v], i) => this.api.getWorldToScreenCoordinates(at(u, v), (c) => {
      seen[i] = c?.canvasCoord;
      if (seen.filter(Boolean).length === 4) this.map = mapping(seen);
    }));
    for (const h of this.glows) {
      const level = Math.min(1, levels[h.sound] ?? 0);
      const shown = (awake ? 1 : 0) * (h.sound === z.sound ? 1 : Math.max(0, 1 - z.now * 2.5));
      h.el.style.opacity = (this.map ? shown : 0).toFixed(3);
      if (this.map) {
        const [u, v] = this.spots[h.sound], m = this.map.to, w = m[6] * u + m[7] * v + 1;
        h.el.style.left = `${(m[0] * u + m[1] * v + m[2]) / w}px`;
        h.el.style.top = `${(m[3] * u + m[4] * v + m[5]) / w}px`;
      }
    }
  }
}

// How the canvas (0 to 1 across and down) lies on screen, from where its four corners are
// (top left, top right, bottom left, bottom right): `to` takes a place on the canvas to the screen,
// `inv` the other way, and `perMetre` is how many pixels a metre of canvas covers.
function mapping([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x3, dx2 = x2 - x3, dx3 = x0 - x1 + x3 - x2, dy1 = y1 - y3, dy2 = y2 - y3, dy3 = y0 - y1 + y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det, k = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x2 - x0 + k * x2, d = y1 - y0 + g * y1, e = y2 - y0 + k * y2;
  const to = [a, b, x0, d, e, y0, g, k, 1];
  const [A, B, C, D, E, F, G, H, I] = to, n = A * (E * I - F * H) - B * (D * I - F * G) + C * (D * H - E * G) || 1e-9;
  const inv = [(E * I - F * H) / n, (C * H - B * I) / n, (B * F - C * E) / n, (F * G - D * I) / n, (A * I - C * G) / n, (C * D - A * F) / n, (D * H - E * G) / n, (B * G - A * H) / n, (A * E - B * D) / n];
  return { to, inv, perMetre: Math.hypot(x1 - x0, y1 - y0) / (CANVAS.x1 - CANVAS.x0) };
}
