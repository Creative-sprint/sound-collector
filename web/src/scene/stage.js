import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The painting as a live 3D scene, built to CONTRACT.md: objects tagged with
// userData.sound are both the click targets and the things that react; clips
// are named idle / flow / intro / react_<element> / tap_<element> /
// capture_<element> / play_<element>.
//
// Two kinds of scene are supported:
//   layered  the painting cut into flat layers, 1 unit tall, seen from cam_main
//   world    a place in metres you can look around and walk in, starting from
//            cam_main, which is the painting's own viewpoint

const LOOK = { yaw: 1.9, up: 0.9, down: 0.45 };   // how far you can turn, in radians
const GLOW = false;                                // the light round each thing's outline; off: hotspots are dots
const STEP_IN = 0.12;                             // how much of the way to a hotspot you move when stepping in
const ARRIVE = { back: 2.5, seconds: 2, wait: 0.2 }; // arriving: how far back the view starts, metres, how long it takes to drift in, and how long it waits first
// Keeping to the painted part of the world: how wide the kept thing is (half, metres), how far from it you
// can walk and how close to it you can come (metres), how near the far thing you can come (as a share of the
// distance from where you start), and, once you are level with the kept thing or past it, how far ahead it
// is still taken to be when working out how far you can turn (metres).
const KEEP = { half: 2.5, far: 14, clear: 2.6, near: 0.5, ahead: 4 };
const ROAM = { radius: 200, speed: 22 };           // how far you can walk, metres and metres a second

export class Stage {
  constructor(container, { onTap, onHover, onWheel, onRoam, clickable = () => true, rare = new Set() }) {
    this.onRoam = onRoam;       // called when the visitor starts to look around, and while they walk
    this.container = container;
    this.clickable = clickable; // which sounds answer to the pointer; the rest are scenery
    this.onTap = onTap;
    this.onHover = onHover;
    this.onWheel = onWheel;
    this.dots = [];            // designated hotspots: { sound, point, core, halo }
    this.zoom = { sound: null, want: 0, now: 0 };
    this.rare = rare;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(21.8, 1.2577, 0.1, 100);
    this.aspect = 1.2577;      // of the painting
    this.baseFov = 21.8;
    this.world = false;
    this.pointer = new THREE.Vector2(0, 0);
    this.drift = new THREE.Vector2(0, 0);
    this.look = { yaw: 0, pitch: 0 };
    this.keys = new Set();
    this.raycaster = new THREE.Raycaster();
    this.targets = [];
    this.bySound = new Map();  // sound id -> materials to brighten
    this.react = new Map();    // sound id -> { action, weight }
    this.taps = new Map();     // element -> clip
    this.plays = new Map();    // element -> play_ clip (one orchestra hit)
    this.captures = new Map(); // element -> capture_ clip
    this.flash = new Map();    // sound id -> brightness that decays
    this.spots = [];
    this.alpha = new WeakMap();
    this.hovered = null;
    this.awake = 0;
    this.busySky = false;      // the intro is playing, so the sky must not react yet
    this.motion = { want: 1, now: 1 }; // the sky's own movement in the wind (the flow clip): 1 on, 0 held still

    const el = this.renderer.domElement;
    el.tabIndex = 0;
    el.style.outline = 'none';
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointerleave', () => { if (!this.drag) { this.pointer.set(0, 0); this.setHover(null); } });
    el.addEventListener('dblclick', () => this.goHome());
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.onWheel) this.onWheel(e.deltaY); else if (this.world) this.walk(-e.deltaY * 0.06, 0);
    }, { passive: false });
    el.addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    el.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    el.addEventListener('blur', () => this.keys.clear());
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
  }

  // Tries each URL in turn, so an approved export wins over a draft.
  async load(urls) {
    const loader = new GLTFLoader();
    let gltf = null;
    for (const url of urls) {
      try { gltf = await loader.loadAsync(url); break; } catch { /* try the next */ }
    }
    if (!gltf) return false;
    this.scene.add(gltf.scene);
    this.world = gltf.animations.some((c) => c.name === 'flow');

    const cam = gltf.cameras?.[0];
    if (cam) {
      cam.updateWorldMatrix(true, false);
      cam.getWorldPosition(this.camera.position);
      cam.getWorldQuaternion(this.camera.quaternion);
      this.baseFov = cam.fov;
      this.aspect = cam.aspect || this.aspect;
      this.camera.near = cam.near;
      this.camera.far = Math.max(cam.far, this.world ? 3000 : 100);
    }
    this.home = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone() };
    this.where = this.home.position.clone();

    const shared = new Map(); // one tinted material per sound and source material
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      // A tagged object with several materials arrives as a group of meshes,
      // with the tag on the group, so look up the tree for it.
      let sound = o.userData.sound;
      for (let p = o.parent; !sound && p; p = p.parent) sound = p.userData.sound;
      if (sound) o.userData.sound = sound;
      if (this.world) {
        o.renderOrder = o.material.transparent ? 10 : 0;
      } else {
        // Layer number sets draw order, back to front, so blended paint stacks cleanly.
        let layer = 0;
        for (let p = o; p; p = p.parent) {
          const m = /^layer_(\d+)/.exec(p.name);
          if (m) { layer = Number(m[1]); break; }
        }
        o.renderOrder = (20 - layer) * 100 + Math.round(o.getWorldPosition(new THREE.Vector3()).z * 100);
      }
      if (sound) {
        const key = `${sound}|${o.material.uuid}`;
        if (!shared.has(key)) {
          const m = o.material.clone();
          shared.set(key, m);
          if (!this.bySound.has(sound)) this.bySound.set(sound, []);
          this.bySound.get(sound).push(m);
        }
        o.material = shared.get(key);
      }
      if (o.material.transparent) o.material.depthWrite = false;
      // Untagged solid surfaces block what is behind them. Untagged brush
      // strokes, glows and contour shells are decoration laid over tagged
      // objects, so in a world they are ignored for clicks.
      const decoration = this.world && ['m_outline', 'm_strokes', 'm_glow'].includes(o.material.name);
      if (sound || !decoration) this.targets.push(o);
    });

    this.mixer = new THREE.AnimationMixer(gltf.scene);
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.intro) { this.intro.stop(); this.busySky = false; }
    });
    for (const clip of gltf.animations) {
      const [kind, ...rest] = clip.name.split('_');
      const element = rest.join('_');
      if (clip.name === 'idle') this.mixer.clipAction(clip).play();
      else if (clip.name === 'flow') { this.flow = this.mixer.clipAction(clip); this.flow.play(); }
      else if (clip.name === 'intro') this.intro = this.mixer.clipAction(clip);
      else if (kind === 'react') {
        const sound = [...this.bySound.keys()].find((id) => id.endsWith('.' + element));
        if (!sound) continue;
        const action = this.mixer.clipAction(clip);
        action.setEffectiveWeight(0);
        action.play();
        this.react.set(sound, { action, weight: 0 });
      } else if (kind === 'tap') this.taps.set(element, clip);
      else if (kind === 'play') this.plays.set(element, clip);
      else if (kind === 'capture') this.captures.set(element, clip);
    }
    if (!this.world) this.addSpots(gltf.scene);
    this.resize();
    return true;
  }

  // Designated hotspots: one glowing dot per sound, at the place in the
  // painting given as [u, v] (0-1 from the top left). Each is pinned to
  // whatever the painting's own viewpoint sees there, so it stays on its
  // object as you move.
  // `only` narrows which of a sound's objects glow, to keep the light small:
  // { sound: RegExp on the object's name, or 'anchor' for just the one object found at its place }.
  placeDots(designs, only = {}) {
    const view = new THREE.PerspectiveCamera(this.baseFov, this.aspect, this.camera.near, this.camera.far);
    view.position.copy(this.home.position);
    view.quaternion.copy(this.home.quaternion);
    view.updateMatrixWorld();
    const real = this.camera, tex = dotTexture(), haloTex = glowTexture();
    const make = (map, blending) => new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, blending }));
    this.camera = view;
    for (const [sound, [u, v]] of Object.entries(designs)) {
      let hit = null;
      // Look at the given place, then in widening rings around it, for this sound's object.
      for (let ring = 0; ring < 7 && !hit; ring++) {
        for (let k = 0; k < (ring ? 8 : 1) && !hit; k++) {
          const p = new THREE.Vector2(2 * u - 1 + Math.cos(k * 0.785) * ring * 0.03, 1 - 2 * v + Math.sin(k * 0.785) * ring * 0.03);
          const h = this.pickAt(p);
          if (h?.object.userData.sound === sound) hit = h;
        }
      }
      if (!hit) continue;
      const dot = { sound, point: hit.point.clone(), name: hit.object.name.replace(/_ring_\d+$/, ''), phase: Math.random() * 6.28, halo: make(haloTex, THREE.AdditiveBlending), core: make(tex, THREE.NormalBlending) };
      for (const s of [dot.halo, dot.core]) { s.position.copy(dot.point); s.renderOrder = 100000; this.scene.add(s); }
      this.dots.push(dot);
    }
    this.camera = real;
    if (GLOW) this.setupGlow(Object.keys(designs), only);
  }

  // ---- the glow behind each thing that makes a sound ----
  //
  // Each frame the scene is drawn a second time into a small picture where the
  // glowing things are bright shapes and everything else is black. That picture
  // is blurred, and the blur is laid over the view only where the shape itself
  // is not, so the light seems to come from behind the thing and spill round
  // its outline.

  setupGlow(sounds, only = {}) {
    this.glow = { level: new Map(sounds.map((id) => [id, { value: new THREE.Vector3() }])), list: [] };
    const made = new Map();
    const mask = (orig, uniform, key) => {
      if (!made.has(key)) {
        const cut = orig.alphaTest > 0 || orig.transparent;
        const m = new THREE.MeshBasicMaterial({ map: cut ? orig.map : null, alphaTest: cut ? Math.max(orig.alphaTest, 0.4) : 0, side: orig.side });
        m.onBeforeCompile = (shader) => {
          shader.uniforms.maskColor = uniform;
          shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 maskColor;\nvoid main() {')
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor = vec4(maskColor, 1.0);');
        };
        m.customProgramCacheKey = () => 'glow-mask';
        made.set(key, m);
      }
      return made.get(key);
    };
    const dark = { value: new THREE.Vector3(0, 0, 0) };
    this.scene.traverse((o) => {
      if (!o.isMesh) return;
      const sound = o.userData.sound, uniform = this.glow.level.get(sound);
      // Of a sound made of many objects (the whole sky, eleven stars, the moon's
      // rings) only the chosen one glows. The rest are left out of this picture
      // altogether: they lie over one another and would smother it.
      const rule = uniform && only[sound];
      const chosen = !rule || (rule === 'anchor' ? o.name === this.dots.find((d) => d.sound === sound)?.name : rule.test(o.name));
      if (!chosen) return this.glow.list.push({ mesh: o, hide: true });
      this.glow.list.push({ mesh: o, mask: uniform ? mask(o.material, uniform, `${sound}|${o.material.uuid}`) : mask(o.material, dark, `dark|${o.material.uuid}`) });
    });
    const target = () => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: true });
    this.glow.mask = target(); this.glow.a = target(); this.glow.b = target();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false;
    this.glow.quad = quad;
    this.glow.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    this.glow.blur = new THREE.ShaderMaterial({
      uniforms: { src: { value: null }, step: { value: new THREE.Vector2() } }, vertexShader: vert, depthTest: false, depthWrite: false,
      fragmentShader: 'uniform sampler2D src; uniform vec2 step; varying vec2 vUv; void main() { vec4 c = texture2D(src, vUv) * 0.227; c += (texture2D(src, vUv + step * 1.385) + texture2D(src, vUv - step * 1.385)) * 0.316; c += (texture2D(src, vUv + step * 3.231) + texture2D(src, vUv - step * 3.231)) * 0.0703; gl_FragColor = c; }',
    });
    this.glow.lay = new THREE.ShaderMaterial({
      uniforms: { soft: { value: null }, sharp: { value: null } }, vertexShader: vert, depthTest: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending,
      // Red is how bright each thing glows; green marks where a glowing thing itself is. The light sits in a band
      // along the outer edge: none on the thing, and none deep inside it or in the gaps between its brushstrokes.
      fragmentShader: 'uniform sampler2D soft; uniform sampler2D sharp; varying vec2 vUv; void main() { vec4 s = texture2D(soft, vUv); float g = s.r * (1.0 - smoothstep(0.42, 0.8, s.g)) * (1.0 - smoothstep(0.15, 0.85, texture2D(sharp, vUv).g)); gl_FragColor = vec4(vec3(1.0, 0.93, 0.74) * g * 1.0, 1.0); }',
    });
    this.resize();
  }

  drawGlow() {
    const g = this.glow, r = this.renderer;
    if (!g) return;
    // The scene again, as bright shapes on black.
    for (const it of g.list) { it.was = it.mesh.material; it.seen = it.mesh.visible; if (it.hide) it.mesh.visible = false; else it.mesh.material = it.mask; }
    r.setRenderTarget(g.mask);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, this.camera);
    for (const it of g.list) { it.mesh.material = it.was; it.mesh.visible = it.seen; }
    // Blur it, across then down, three times over for a wide soft light.
    const pass = (material, to) => { g.quad.material = material; r.setRenderTarget(to); r.render(g.quad, g.cam); };
    let from = g.mask;
    for (let i = 0; i < 2; i++) {
      const reach = 1 + i * 0.7;
      g.blur.uniforms.src.value = from.texture; g.blur.uniforms.step.value.set(reach / g.a.width, 0); pass(g.blur, g.a);
      g.blur.uniforms.src.value = g.a.texture; g.blur.uniforms.step.value.set(0, reach / g.a.height); pass(g.blur, g.b);
      from = g.b;
    }
    // Lay the light over the view, outside the shapes only.
    g.lay.uniforms.soft.value = g.b.texture; g.lay.uniforms.sharp.value = g.mask.texture;
    const auto = r.autoClear;
    r.autoClear = false;
    pass(g.lay, null);
    r.autoClear = auto;
  }

  // The hotspot within reach of a pointer position (in -1..1 view units), if any.
  dotNear(point, reach = 34) {
    const el = this.renderer.domElement;
    let best = null, bestD = reach;
    for (const dot of this.dots) {
      if (this.zoom.want > 0 && dot.sound !== this.zoom.sound) continue;
      const v = dot.point.clone().project(this.camera);
      if (v.z > 1) continue;
      const d = Math.hypot(((v.x - point.x) / 2) * el.clientWidth, ((v.y - point.y) / 2) * el.clientHeight);
      if (d < bestD) { best = dot; bestD = d; }
    }
    return best;
  }

  // Step towards a sound's hotspot: amount 0 is where you were, 1 is close up.
  focus(sound, amount) { this.zoom.sound = sound ?? this.zoom.sound; this.zoom.want = Math.max(0, Math.min(1, amount)); }

  // Let the sky move in the wind, or hold it still. It eases between the two;
  // held still, the sky is the painting exactly as it was painted.
  setMotion(on, atOnce = false) { this.motion.want = on ? 1 : 0; if (atOnce) this.motion.now = this.motion.want; }

  // Let go of the graphics memory and take the picture off the page.
  dispose() {
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    this.container.remove();
  }

  // Arriving: the view starts a way back and drifts slowly in to where the painter stood.
  // It waits a moment first, while the scanner fades away over it, and is timed by the clock, so a slow frame cannot stretch it.
  arrive(seconds = ARRIVE.seconds, wait = ARRIVE.wait) { this.arrival = { from: performance.now() / 1000 + wait, seconds }; }
  // How far back the view still is, from 1 (just arrived) to 0 (there), easing away and to a stop.
  arriving() {
    const a = this.arrival;
    if (!a) return 0;
    const p = (performance.now() / 1000 - a.from) / a.seconds;
    if (p >= 1) { this.arrival = null; return 0; }
    return p <= 0 ? 1 : 1 - p * p * (3 - 2 * p);
  }

  // Play the scene's opening once (the sky assembling from flecks of paint).
  enter() {
    if (!this.intro || this.entered) return;
    this.entered = true;
    this.busySky = true;
    this.intro.setLoop(THREE.LoopOnce, 1);
    this.intro.reset().play();
  }

  // Soft glowing dots that show where a layered painting can be heard. Rare
  // finds get none: you have to look.
  addSpots(root) {
    const tex = glowTexture();
    root.traverse((mesh) => {
      const sound = mesh.userData.sound;
      if (!mesh.isMesh || !sound || this.rare.has(sound) || /_win_/.test(mesh.name)) return;
      const box = new THREE.Box3().setFromObject(mesh);
      const size = box.getSize(new THREE.Vector3());
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      const s = THREE.MathUtils.clamp(Math.min(size.x, size.y) * 0.9, 0.06, 0.16);
      sprite.position.copy(box.getCenter(new THREE.Vector3()));
      sprite.renderOrder = 99999;
      sprite.userData = { sound, phase: Math.random() * 6.28, base: s };
      this.scene.add(sprite);
      this.spots.push(sprite);
    });
  }

  resize() {
    const cw = this.container.clientWidth || 1;
    const ch = this.container.clientHeight || 1;
    const el = this.renderer.domElement;
    if (this.world) {
      // A world fills its box. If the box is narrower than the painting, widen
      // the view so the painting's width still fits.
      this.renderer.setSize(cw, ch);
      el.style.left = el.style.top = '0px';
      const view = cw / ch, half = Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
      this.camera.aspect = view;
      this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(view >= this.aspect ? half : (half * this.aspect) / view));
    } else {
      // A layered scene shows exactly what cam_main frames, letterboxed: it
      // only keeps a little real paint in reserve beyond that frame.
      const w = Math.min(cw, ch * this.aspect), h = w / this.aspect;
      this.renderer.setSize(w, h);
      el.style.left = `${(cw - w) / 2}px`;
      el.style.top = `${(ch - h) / 2}px`;
      this.camera.aspect = this.aspect;
      this.camera.fov = this.baseFov;
    }
    this.camera.updateProjectionMatrix();
    if (this.glow) {
      const w = Math.max(2, Math.round(el.clientWidth / 2)), h = Math.max(2, Math.round(el.clientHeight / 2));
      this.glow.mask.setSize(w, h);
      this.glow.a.setSize(Math.round(w / 2), Math.round(h / 2));
      this.glow.b.setSize(Math.round(w / 2), Math.round(h / 2));
    }
  }

  // ---- pointer: click to hear, drag to look around (worlds only) ----

  locate(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  down(e) {
    this.renderer.domElement.focus();
    this.press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    if (this.world) { this.drag = true; this.renderer.domElement.setPointerCapture(e.pointerId); }
  }

  move(e) {
    this.locate(e);
    if (this.drag && this.press) {
      const p = this.press;
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return;
      p.moved = true;
      this.onRoam?.();
      // Drag the scene: pull right to turn left, like dragging a photo.
      const k = THREE.MathUtils.degToRad(this.camera.fov) / this.renderer.domElement.clientHeight;
      const b = this.bounds();
      this.look.yaw = THREE.MathUtils.clamp(this.look.yaw - (e.clientX - p.lx) * k, b.left, b.right);
      this.look.pitch = THREE.MathUtils.clamp(this.look.pitch + (e.clientY - p.ly) * k, -LOOK.down, b.up);
      p.lx = e.clientX; p.ly = e.clientY;
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }
    const dot = this.dotNear(this.pointer);
    this.setHover(dot ? { object: { userData: { sound: dot.sound }, name: 'dot' } } : this.pick());
  }

  up(e) {
    this.drag = false;
    const press = this.press;
    this.press = null;
    if (!press || press.moved) return;
    this.locate(e);
    const dot = this.dotNear(this.pointer);
    if (dot) return this.onTap?.(dot.sound, { dot: true });
    const hit = this.pick();
    if (hit && this.clickable(hit.object.userData.sound)) this.onTap?.(hit.object.userData.sound, { object: hit.object, name: hit.object.name });
    else this.onTap?.(null, {}); // a click on nothing in particular
  }

  goHome() {
    if (!this.world) return;
    this.look.yaw = this.look.pitch = 0;
    this.where.copy(this.home.position);
  }

  // Move along the ground: forward and sideways in metres, staying inside the valley.
  // Keep the visitor where the painting was made to be seen from. `keep` is the sound that must stay in view
  // (not left of the middle of the picture, not off its left edge) and near; `near` is the sound not to walk
  // up to; `top` names the highest things worth seeing, which may come no lower than `inset()` pixels from
  // the top of the picture when looking up.
  setLimits({ keep, near, top, inset }) {
    const point = (sound) => this.dots.find((d) => d.sound === sound)?.point;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.home.quaternion);
    const flat = forward.clone().setY(0).normalize();
    let high = null;
    this.scene.traverse((o) => {
      if (!o.isMesh || !top?.test(o.name)) return;
      o.geometry.computeBoundingBox();
      const c = o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld).sub(this.home.position);
      const rise = Math.atan2(c.y, Math.hypot(c.x, c.z));
      if (high === null || rise > high) high = rise;
    });
    // The kept thing also hides the other hotspots' dots while they are behind it.
    this.blockers = [];
    this.scene.traverse((o) => { if (o.isMesh && o.userData.sound === keep) this.blockers.push(o); });
    this.limits = { sound: keep, keep: point(keep), near: point(near), high, inset, flat, right: new THREE.Vector3(-flat.z, 0, flat.x), tilt: Math.asin(forward.y) };
  }
  // How far the view may turn, in radians, standing at `at`: { left, right, up }.
  bounds(at = this.where) {
    const m = this.limits, b = { left: -LOOK.yaw, right: LOOK.yaw, up: LOOK.up };
    if (!m) return b;
    const halfV = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    if (m.keep) {
      const d = m.keep.clone().sub(at), r = d.dot(m.right), f = Math.max(KEEP.ahead, d.dot(m.flat));
      const bearing = Math.atan2(r, f); // where it is: left of the painter's line of sight is negative
      b.left = Math.max(b.left, bearing);
      b.right = Math.min(b.right, bearing + Math.atan(Math.tan(halfV) * this.camera.aspect) + Math.atan2(KEEP.half, Math.hypot(r, f)));
    }
    if (m.high !== null) {
      const h = this.renderer.domElement.clientHeight || 1, line = Math.atan(Math.tan(halfV) * (1 - (2 * (m.inset?.() ?? 0)) / h));
      b.up = THREE.MathUtils.clamp(m.high - m.tilt - line, 0, b.up);
    }
    return b;
  }
  // Whether the visitor may stand at `at`, looking the way they are.
  allowed(at) {
    const m = this.limits;
    if (!m) return true;
    const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    if (m.keep && flat(at, m.keep) > Math.max(KEEP.far, flat(this.home.position, m.keep))) return false;
    if (m.keep && flat(at, m.keep) < KEEP.clear) return false;
    if (m.near && flat(at, m.near) < KEEP.near * flat(this.home.position, m.near)) return false;
    const b = this.bounds(at);
    return this.look.yaw >= b.left - 1e-4 && this.look.yaw <= b.right + 1e-4;
  }

  // Which hotspots' dots are behind the kept thing, seen from where the camera is. Looked at only when the view has moved.
  hide() {
    if (!this.blockers?.length) return;
    const c = this.camera, view = [...c.position.toArray(), ...c.quaternion.toArray()].map((v) => v.toFixed(3)).join();
    if (view === this.viewed) return;
    this.viewed = view;
    for (const dot of this.dots) {
      if (dot.sound === this.limits.sound) continue;
      const to = dot.point.clone().sub(c.position), far = to.length();
      this.raycaster.set(c.position, to.normalize());
      this.raycaster.far = far - 0.5;
      dot.hidden = this.raycaster.intersectObjects(this.blockers, false).length > 0;
    }
    this.raycaster.far = Infinity;
  }

  walk(forward, sideways) {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    // A step that would break a limit is tried again as its forward part alone, then its sideways part alone.
    const step = [[forward, sideways], [forward, 0], [0, sideways]]
      .map(([f, s]) => this.where.clone().addScaledVector(dir, f).addScaledVector(right, s))
      .find((at) => this.allowed(at));
    if (!step) return;
    this.where.copy(step);
    const flat = new THREE.Vector2(this.where.x - this.home.position.x, this.where.z - this.home.position.z);
    if (flat.length() > ROAM.radius) {
      flat.setLength(ROAM.radius);
      this.where.x = this.home.position.x + flat.x;
      this.where.z = this.home.position.z + flat.y;
    }
  }

  // The front-most tagged object under the pointer. In a world, thin things
  // like the steeple are hard to hit, so if the pointer is on sky or nothing,
  // look a few pixels around it for something more specific.
  pick(point = this.pointer) {
    const hit = this.pickAt(point);
    if (!this.world || (hit && !hit.object.userData.sound.endsWith('.sky'))) return hit;
    const r = 14 / this.renderer.domElement.clientHeight * 2, near = new THREE.Vector2();
    for (let i = 0; i < 8; i++) {
      near.set(point.x + Math.cos(i * 0.785) * r / this.camera.aspect, point.y + Math.sin(i * 0.785) * r);
      const other = this.pickAt(near);
      if (other && !other.object.userData.sound.endsWith('.sky')) return other;
    }
    return hit;
  }

  // Where a sound can be pointed at on screen right now, in pixels from the
  // container's top left, or null if none of it is in view. Used by the guide
  // to ring the next thing to click. Checked a few times a second.
  anchor(sound) {
    if (!this.home) return null;
    const cache = (this.anchors ??= new Map()), now = performance.now(), old = cache.get(sound);
    if (old && now - old.at < 300) return old.value;
    if (!this.centers) {
      this.centers = new Map();
      this.targets.forEach((o) => {
        const id = o.userData.sound;
        if (!id) return;
        if (!this.centers.has(id)) this.centers.set(id, []);
        this.centers.get(id).push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()));
      });
    }
    this.camera.updateMatrixWorld();
    const el = this.renderer.domElement, found = [];
    const hits = (x, y) => this.pick(new THREE.Vector2(x, y))?.object.userData.sound === sound;
    // First the middles of its own objects, nearest the centre of the view first.
    const seen = (this.centers.get(sound) ?? []).map((c) => c.clone().project(this.camera))
      .filter((v) => v.z < 1 && Math.abs(v.x) < 0.9 && v.y > -0.72 && v.y < 0.78)
      .sort((a, b) => Math.hypot(a.x, a.y - 0.15) - Math.hypot(b.x, b.y - 0.15)).slice(0, 14);
    const own = seen.find((v) => hits(v.x, v.y));
    if (own) found.push([own.x, own.y]);
    // Otherwise sweep the view (the sky is everywhere and nowhere in particular).
    if (!found.length) for (let y = -0.6; y <= 0.75; y += 0.225) for (let x = -0.8; x <= 0.81; x += 0.2) if (hits(x, y)) found.push([x, y]);
    let value = null;
    if (found.length) {
      const cx = found.reduce((a, p) => a + p[0], 0) / found.length, cy = found.reduce((a, p) => a + p[1], 0) / found.length;
      const [x, y] = found.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))[0];
      value = { x: el.offsetLeft + ((x + 1) / 2) * el.clientWidth, y: el.offsetTop + ((1 - y) / 2) * el.clientHeight };
    }
    cache.set(sound, { at: now, value });
    return value;
  }

  pickAt(point) {
    this.raycaster.setFromCamera(point, this.camera);
    const hits = this.raycaster.intersectObjects(this.targets, false);
    if (this.world) {
      // The sky's wind bands lie over the stars and moon, so keep looking past
      // sky for something more specific; solid untagged ground and hills block.
      let sky = null;
      for (const hit of hits) {
        const sound = hit.object.userData.sound;
        if (!sound) break;
        if (!sound.endsWith('.sky')) return hit;
        sky ??= hit;
      }
      return sky;
    }
    // Layered: ignore the transparent parts of each cut-out; untagged paint
    // (the hills) lets the click through to what is behind.
    hits.sort((a, b) => b.object.renderOrder - a.object.renderOrder);
    for (const hit of hits) {
      if (hit.object.userData.sound && this.opaqueAt(hit)) return hit;
    }
    return null;
  }

  opaqueAt(hit) {
    const map = hit.object.material.map;
    if (!map?.image || !hit.uv || !hit.object.material.transparent) return true;
    let a = this.alpha.get(map);
    if (!a) {
      const w = 256, h = Math.max(1, Math.round((256 * map.image.height) / map.image.width));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(map.image, 0, 0, w, h);
      a = { w, h, data: g.getImageData(0, 0, w, h).data };
      this.alpha.set(map, a);
    }
    const uv = hit.uv.clone();
    map.transformUv(uv);
    const x = Math.min(a.w - 1, Math.max(0, Math.floor(uv.x * a.w)));
    const y = Math.min(a.h - 1, Math.max(0, Math.floor((map.flipY ? uv.y : 1 - uv.y) * a.h)));
    return a.data[(y * a.w + x) * 4 + 3] > 40;
  }

  setHover(hit) {
    if (hit && hit.object.name !== 'dot' && !this.clickable(hit.object.userData.sound)) hit = null; // a dot always answers
    const sound = hit?.object.userData.sound ?? null;
    this.renderer.domElement.style.cursor = sound ? 'pointer' : this.world ? 'grab' : 'default';
    if (sound === this.hovered) return;
    this.hovered = sound;
    this.onHover?.(sound, hit ? { name: hit.object.name } : null);
  }

  // ---- reactions ----

  once(clip, { clamp = false, reverse = false } = {}) {
    const action = this.mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = clamp;
    action.timeScale = reverse ? -1 : 1;
    action.reset();
    if (reverse) action.time = clip.duration;
    action.play();
  }

  // Feedback for a click. If the clicked object has its own tracks in the clip
  // (one star out of eleven), only those play.
  tap(sound, { object } = {}) {
    const element = sound.split('.')[1];
    const clip = this.taps.get(element);
    if (!clip || !this.mixer || (element === 'sky' && this.busySky)) return;
    let use = clip;
    if (object) {
      const own = clip.tracks.filter((t) => t.name.startsWith(object.name + '.'));
      if (own.length && own.length < clip.tracks.length) {
        const start = Math.min(...own.map((t) => t.times[0]));
        use = new THREE.AnimationClip(`${clip.name}:${object.name}`, -1, own.map((t) => t.clone().shift(-start)));
        use.resetDuration();
      }
    }
    this.once(use);
  }

  // One note of a sound's part was just played: a quick flash, and the
  // animal's hit if the scene has one.
  pulse(sound, loudness = 1) {
    this.flash.set(sound, Math.max(this.flash.get(sound) ?? 0, 0.5 * loudness));
    const clip = this.plays.get(sound.split('.')[1]);
    if (clip && this.mixer) this.once(clip);
  }

  // The capture moment: leaves part and the animal steps out, and stays out.
  capture(sound, shown = true) {
    const clip = this.captures.get(sound.split('.')[1]);
    if (clip && this.mixer) this.once(clip, { clamp: true, reverse: !shown });
  }

  // levels: { soundId: 0..1 } from the audio engine. rate: crank speed, signed.
  update(dt, levels, rate, awake) {
    this.awake += ((awake ? 1 : 0) - this.awake) * Math.min(1, dt * 2);
    if (this.mixer) {
      this.react.forEach((r, sound) => {
        const want = sound.endsWith('.sky') && this.busySky ? 0 : Math.min(1, (levels[sound] ?? 0) * 1.6);
        r.weight += (want - r.weight) * Math.min(1, dt * (want > r.weight ? 8 : 2.5));
        r.action.setEffectiveWeight(r.weight);
        r.action.timeScale = rate;
      });
      if (this.flow) {
        const m = this.motion;
        m.now += (m.want - m.now) * Math.min(1, dt * 2.2);
        if (Math.abs(m.want - m.now) < 0.002) m.now = m.want;
        this.flow.setEffectiveWeight(m.now);   // at 0 the mixer puts every stroke back where it was painted
        this.flow.timeScale = rate;
      }
      this.mixer.update(dt);
    }
    const t = performance.now() / 1000;
    this.spots.forEach((s) => {
      const lit = this.hovered === s.userData.sound ? 1 : 0;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + s.userData.phase);
      s.material.opacity = this.awake * (0.25 + 0.35 * pulse + 0.4 * lit);
      const k = s.userData.base * (1 + 0.25 * pulse + 0.4 * lit);
      s.scale.set(k, k, 1);
    });
    // Hotspots: a steady white point with a steady halo. While one thing is
    // being visited, the others' dots are gone.
    this.hide();
    for (const dot of this.dots) {
      dot.seen = (dot.seen ?? 1) + ((dot.hidden ? 0 : 1) - (dot.seen ?? 1)) * Math.min(1, dt * 10);
      const shown = this.awake * dot.seen * (dot.sound === this.zoom.sound ? 1 : Math.max(0, 1 - this.zoom.now * 2.5));
      dot.core.scale.set(0.022, 0.022, 1);
      dot.halo.scale.set(0.095, 0.095, 1);
      dot.core.material.opacity = shown;
      dot.halo.material.opacity = shown * 0.85;
      this.glow?.level.get(dot.sound).value.set(shown * 0.4, shown > 0.02 ? 1 : 0, 0);
    }
    // The paint itself brightens only for a moment when struck (see flash), not under the pointer or with loudness.
    this.bySound.forEach((materials, sound) => {
      const f = (this.flash.get(sound) ?? 0) * Math.exp(-dt * 6);
      this.flash.set(sound, f);
      materials.forEach((m) => m.color.setScalar(1 + f));
    });

    if (this.home && this.world) {
      const k = this.keys, step = ROAM.speed * dt;
      const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
      const s = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      if (f || s) { this.walk(f * step, s * step); this.onRoam?.(); }
      this.spot ??= this.where.clone();
      this.spot.lerp(this.where, Math.min(1, dt * 6));
      this.camera.position.copy(this.spot);
      // Turn from the painting's own line of sight: yaw about the vertical, then pitch.
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.look.yaw);
      const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), this.look.pitch);
      this.camera.quaternion.copy(yaw).multiply(this.home.quaternion).multiply(pitch);
      // Stepping in towards a hotspot: turn so it sits in the middle of the view, and move only a little closer.
      const z = this.zoom, dot = this.dots.find((d) => d.sound === z.sound);
      z.now += (z.want - z.now) * Math.min(1, dt * 3.2);
      if (dot && z.now > 0.002) {
        const k = z.now * z.now * (3 - 2 * z.now);
        const facing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(this.spot, dot.point, new THREE.Vector3(0, 1, 0)));
        this.camera.quaternion.slerp(facing, k);
        this.camera.position.lerpVectors(this.spot, dot.point, STEP_IN * k);
      }
      const back = this.arriving();
      if (back) this.camera.position.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(this.home.quaternion), ARRIVE.back * back);
    } else if (this.home) {
      this.drift.lerp(this.pointer, Math.min(1, dt * 2));
      this.camera.position.set(this.home.position.x + this.drift.x * 0.045, this.home.position.y + this.drift.y * 0.03, this.home.position.z);
      this.camera.lookAt(0, 0, -0.2);
    }
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    this.drawGlow();
  }
}

// A crisp white point for the middle of a hotspot.
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,1)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,250,225,0.9)');
  grad.addColorStop(0.25, 'rgba(255,240,190,0.45)');
  grad.addColorStop(1, 'rgba(255,230,160,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
