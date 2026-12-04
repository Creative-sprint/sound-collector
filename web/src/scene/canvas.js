import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// A painting as an object: the canvas in its frame, to turn and look across,
// in the manner of MoMA's own 3D model of The Starry Night. The model is a
// file in this project (made in Blender from the photograph of the painting),
// so it loads at once and needs no connection.
//
// The model's `painting` mesh lies in the X-Y plane facing +Z; hotspots are
// given as places in the painting ([across, down], 0 to 1 from the top left)
// and shown as small dots pinned to the canvas. Same interface as Stage.

const TURN = { yaw: 1.1, pitch: 0.55 };   // how far the canvas can be turned, in radians
const STEP_IN = 0.38;                      // how much closer the view comes when a hotspot is visited

export class CanvasStage {
  constructor(container, { onTap, onHover, onWheel }) {
    this.container = container;
    this.onTap = onTap;
    this.onHover = onHover;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.pins = document.createElement('div');   // the hotspot dots, drawn over the picture; they never take a click
    this.pins.className = 'pins';
    container.appendChild(this.pins);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(22.9, 1.6, 0.05, 200);
    this.turn = { yaw: 0, pitch: 0, wantYaw: 0, wantPitch: 0 };
    this.zoom = { sound: null, want: 0, now: 0 };
    this.dots = [];            // { sound, point, reach, el }
    this.raycaster = new THREE.Raycaster();
    this.hovered = null;

    const el = this.renderer.domElement;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => { this.press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      const p = this.press;
      if (!p) return this.setHover(this.soundAt(e));
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return;
      p.moved = true;
      // Drag to turn the canvas, like turning an object in your hands.
      this.turn.wantYaw = THREE.MathUtils.clamp(this.turn.wantYaw - (e.clientX - p.lx) * 0.006, -TURN.yaw, TURN.yaw);
      this.turn.wantPitch = THREE.MathUtils.clamp(this.turn.wantPitch + (e.clientY - p.ly) * 0.005, -TURN.pitch, TURN.pitch);
      p.lx = e.clientX; p.ly = e.clientY;
      el.style.cursor = 'grabbing';
    });
    el.addEventListener('pointerup', (e) => {
      const p = this.press;
      this.press = null;
      el.style.cursor = '';
      if (!p || p.moved) return;
      const hit = this.hitAt(e);
      // A click off the model altogether turns it back to face the visitor.
      if (!hit) this.front();
      this.onTap?.(hit ? this.nearest(hit.u, hit.v) : null, {});
    });
    el.addEventListener('pointerleave', () => { if (!this.press) this.setHover(null); });
    el.addEventListener('dblclick', () => this.front());
    el.addEventListener('wheel', (e) => { e.preventDefault(); onWheel?.(e.deltaY); }, { passive: false });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
  }

  // Tries each address in turn.
  async load(urls) {
    const loader = new GLTFLoader();
    let gltf = null;
    for (const url of urls) {
      try { gltf = await loader.loadAsync(url); break; } catch { /* try the next */ }
    }
    if (!gltf) return false;
    this.scene.add(gltf.scene);
    this.painting = gltf.scene.getObjectByName('painting');
    if (!this.painting) gltf.scene.traverse((o) => { if (o.isMesh && (!this.painting || o.geometry.attributes.position.count > this.painting.geometry.attributes.position.count)) this.painting = o; });
    gltf.scene.updateMatrixWorld(true);
    this.box = new THREE.Box3().setFromObject(this.painting);        // the canvas itself
    this.whole = new THREE.Box3().setFromObject(gltf.scene);         // with its frame
    this.centre = this.box.getCenter(new THREE.Vector3());
    const cam = gltf.cameras?.[0];
    if (cam) this.camera.fov = cam.fov;
    // The painting's colour is its own (it is lit from within, so it is the photograph under any light).
    // These lights only add the sheen that shows the paint's surface as the canvas turns.
    const lamp = gltf.scene.getObjectByName('lamp');
    const key = new THREE.DirectionalLight(0xfff4e6, 2.6);
    key.position.copy(lamp ? lamp.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(-3.2, 2.6, 3.4));
    const fill = new THREE.DirectionalLight(0xdfe8ff, 0.9);
    fill.position.set(3.4, 1.2, 2.6);
    this.scene.add(key, fill, new THREE.AmbientLight(0xffffff, 0.5));
    this.resize();
    return true;
  }

  // The hotspots: { sound: [across, down, reach] }. `reach` is how far from the
  // place a click still counts, as a fraction of the painting's width.
  placeDots(designs) {
    for (const [sound, [u, v, reach = 0.06]] of Object.entries(designs)) {
      const el = document.createElement('i');
      el.className = 'dot';
      this.pins.appendChild(el);
      this.dots.push({ sound, u, v, reach, point: this.pointAt(u, v), el, phase: Math.random() * 6.28 });
    }
  }
  pointAt(u, v) {
    const { min, max } = this.box;
    return new THREE.Vector3(min.x + u * (max.x - min.x), max.y - v * (max.y - min.y), max.z + 0.004);
  }

  enter() {}
  setMotion() {}
  // Step towards a hotspot: amount 0 is the whole canvas, 1 is close up.
  focus(sound, amount) { this.zoom.sound = sound ?? this.zoom.sound; this.zoom.want = Math.max(0, Math.min(1, amount)); }
  // Turn the canvas back to face the visitor.
  front() { this.turn.wantYaw = this.turn.wantPitch = 0; }

  resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.whole) {
      // Far enough back that the frame fits, with room above for the page's own bar.
      const size = this.whole.getSize(new THREE.Vector3()), half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      this.far = Math.max(size.y / 2 / half, size.x / 2 / (half * this.camera.aspect)) * 1.16;
      // How near a visit comes: a step in from there, but for a very long canvas, near enough that its height fills the view.
      this.near = Math.min(this.far * (1 - STEP_IN), (size.y / 2 / half) * 1.25);
    }
  }

  // ---- what is under the pointer ----

  // Where on the canvas a pointer event lands: { u, v }, or null if it misses the model.
  hitAt(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = this.raycaster.intersectObject(this.scene, true)[0];
    if (!hit) return null;
    const { min, max } = this.box;
    return { u: (hit.point.x - min.x) / (max.x - min.x), v: (max.y - hit.point.y) / (max.y - min.y) };
  }
  // The hotspot within reach of a place on the canvas, if any. While one is being visited, only that one.
  nearest(u, v) {
    const tall = (this.box.max.y - this.box.min.y) / (this.box.max.x - this.box.min.x);
    let found = null, best = 1;
    for (const dot of this.dots) {
      if (this.zoom.want > 0 && dot.sound !== this.zoom.sound) continue;
      const d = Math.hypot(u - dot.u, (v - dot.v) * tall) / dot.reach;
      if (d < best) { best = d; found = dot.sound; }
    }
    return found;
  }
  soundAt(e) { const hit = this.hitAt(e); return hit ? this.nearest(hit.u, hit.v) : null; }
  setHover(sound) {
    this.renderer.domElement.style.cursor = sound ? 'pointer' : 'grab';
    if (sound === this.hovered) return;
    this.hovered = sound;
    this.onHover?.(sound, null);
  }

  // levels: { soundId: 0..1 } from the audio engine.
  update(dt, levels, rate, awake) {
    if (!this.far) return;
    const z = this.zoom, t = this.turn, dot = this.dots.find((d) => d.sound === z.sound);
    z.now += (z.want - z.now) * Math.min(1, dt * 3.2);
    t.yaw += (t.wantYaw - t.yaw) * Math.min(1, dt * 7);
    t.pitch += (t.wantPitch - t.pitch) * Math.min(1, dt * 7);
    // Visiting a hotspot: look at it, come closer, and straighten up to face it.
    const k = dot ? z.now * z.now * (3 - 2 * z.now) : 0;
    const target = dot ? this.centre.clone().lerp(dot.point, k) : this.centre;
    const yaw = t.yaw * (1 - 0.7 * k), pitch = t.pitch * (1 - 0.7 * k), far = this.far + (this.near - this.far) * k;
    this.camera.position.set(target.x + far * Math.sin(yaw) * Math.cos(pitch), target.y + far * Math.sin(pitch), target.z + far * Math.cos(yaw) * Math.cos(pitch));
    this.camera.lookAt(target);
    this.renderer.render(this.scene, this.camera);

    // Pin each dot to its place on the canvas.
    const w = this.container.clientWidth, h = this.container.clientHeight, now = performance.now() / 1000;
    for (const d of this.dots) {
      const p = d.point.clone().project(this.camera);
      const level = Math.min(1, levels[d.sound] ?? 0), lit = this.hovered === d.sound ? 1 : 0;
      const shown = (awake ? 1 : 0) * (d.sound === z.sound ? 1 : Math.max(0, 1 - z.now * 2.5));
      d.el.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px)`;
      d.el.style.opacity = shown.toFixed(3);
      d.el.style.setProperty('--glow', (0.3 + 0.2 * Math.sin(now * 2.2 + d.phase) + level + 0.6 * lit).toFixed(3));
    }
  }

  dispose() {
    this.observer.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.container.remove();
  }
}
