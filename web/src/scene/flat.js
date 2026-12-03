// The painting as a flat image with clickable spots. Used when an artwork has
// no 3D scene yet, and the model for any artwork that never gets one. Same
// interface as Stage in stage.js.

export class FlatStage {
  constructor(container, { onTap, onHover, onWheel, rare = new Set() }) {
    this.container = container;
    this.onTap = onTap;
    this.onHover = onHover;
    // A click on the painting that is not on one of its spots.
    container.addEventListener('click', (e) => { if (this.frame && !e.target.closest('.spot')) onTap?.(null, {}); });
    container.addEventListener('wheel', (e) => { if (this.frame && onWheel) { e.preventDefault(); onWheel(e.deltaY); } }, { passive: false });
    this.zoom = { sound: null, want: 0, now: 0 };
    this.rare = rare;
    this.spots = [];
    this.flash = new Map();
    this.hovered = null;
  }

  // flat: { src, crop: [u0, v0, u1, v1] }; sounds: catalog entries with `spots`.
  async load(flat, sounds) {
    const img = new Image();
    img.src = flat.src;
    await img.decode();
    const [u0, v0, u1, v1] = flat.crop;
    const sw = img.naturalWidth * (u1 - u0), sh = img.naturalHeight * (v1 - v0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(2400, Math.round(sw));
    canvas.height = Math.round((canvas.width * sh) / sw);
    canvas.getContext('2d').drawImage(img, img.naturalWidth * u0, img.naturalHeight * v0, sw, sh, 0, 0, canvas.width, canvas.height);

    const frame = (this.frame = document.createElement('div'));
    frame.className = 'flat';
    frame.style.setProperty('--aspect', canvas.width / canvas.height);
    frame.appendChild(canvas);
    sounds.forEach((s) => {
      (s.spots ?? []).forEach(([u, v, r = 0.04], index) => {
        const b = document.createElement('button');
        b.className = 'spot' + (this.rare.has(s.id) ? ' hidden' : '');
        // Spot positions are given on the uncropped image.
        b.style.left = `${((u - u0) / (u1 - u0)) * 100}%`;
        b.style.top = `${((v - v0) / (v1 - v0)) * 100}%`;
        b.style.width = `${r * 200}%`;
        b.setAttribute('aria-label', s.label);
        const info = { name: `${s.id}#${index}`, index };
        b.addEventListener('click', () => this.onTap?.(s.id, info));
        b.addEventListener('pointerenter', () => { this.hovered = s.id; this.onHover?.(s.id, info); });
        b.addEventListener('pointerleave', () => { this.hovered = null; this.onHover?.(null, null); });
        frame.appendChild(b);
        this.spots.push({ el: b, sound: s.id, phase: Math.random() * 6.28 });
      });
    });
    this.container.appendChild(frame);
    return true;
  }

  enter() {}
  placeDots() {}
  setMotion() {}
  dispose() { this.container.remove(); }

  // The light behind each thing (see buildHalos below).
  async halos(base, shapes, rings = {}) {
    const made = await buildHalos(base, shapes, rings, Number(this.frame.style.getPropertyValue('--aspect')));
    this.glows = made.halos;
    for (const h of made.halos) this.frame.insertBefore(h.el, this.frame.querySelector('.spot'));
  }

  // Step towards a sound's hotspot: amount 0 is the whole painting, 1 is close up.
  focus(sound, amount) { this.zoom.sound = sound ?? this.zoom.sound; this.zoom.want = Math.max(0, Math.min(1, amount)); }

  // Where a sound can be pointed at, in pixels from the container's top left.
  anchor(sound) {
    const el = this.spots.find((s) => s.sound === sound)?.el;
    if (!el) return null;
    const a = el.getBoundingClientRect(), b = this.container.getBoundingClientRect();
    return { x: a.left + a.width / 2 - b.left, y: a.top + a.height / 2 - b.top };
  }

  tap(sound, info) {
    const mine = this.spots.filter((s) => s.sound === sound);
    const el = (mine[info?.index ?? 0] ?? mine[0])?.el;
    if (!el) return;
    el.classList.remove('tapped');
    void el.offsetWidth; // restart the animation
    el.classList.add('tapped');
  }

  pulse(sound, loudness = 1) {
    this.flash.set(sound, Math.max(this.flash.get(sound) ?? 0, 0.6 * loudness));
  }

  capture(sound) { this.tap(sound); }

  update(dt, levels, rate, awake) {
    const t = performance.now() / 1000;
    const z = this.zoom, at = this.spots.find((s) => s.sound === z.sound)?.el;
    z.now += (z.want - z.now) * Math.min(1, dt * 3.2);
    if (at) {
      // A small step in: slide the hotspot to the middle of the view and enlarge a little around it.
      const k = z.now * z.now * (3 - 2 * z.now), u = parseFloat(at.style.left) / 100, v = parseFloat(at.style.top) / 100;
      const box = this.container.getBoundingClientRect(), w = this.frame.offsetWidth, h = this.frame.offsetHeight;
      const dx = (box.width / 2 - ((box.width - w) / 2 + u * w)) * k, dy = (box.height / 2 - ((box.height - h) / 2 + v * h)) * k;
      this.frame.style.transformOrigin = `${at.style.left} ${at.style.top}`;
      this.frame.style.transform = k > 0.002 ? `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(1 + 0.45 * k).toFixed(3)})` : '';
    }
    // The light behind each thing: faint and breathing, stronger with its sound and under the pointer.
    for (const h of this.glows ?? []) {
      const level = Math.min(1, levels[h.sound] ?? 0), lit = this.hovered === h.sound ? 1 : 0;
      const shown = (awake ? 1 : 0) * (h.sound === z.sound ? 1 : Math.max(0, 1 - z.now * 2.5));
      h.el.style.opacity = (shown * Math.min(1, 0.3 + 0.04 * Math.sin(t * 1.6) + 0.2 * level + 0.4 * lit)).toFixed(3);
    }
    // The other hotspots fade away while one is being visited.
    for (const s of this.spots) {
      s.el.style.opacity = s.sound === z.sound ? 1 : Math.max(0, 1 - z.now * 2.5);
      s.el.style.pointerEvents = z.want > 0 && s.sound !== z.sound ? 'none' : '';
    }
    this.flash.forEach((f, sound) => this.flash.set(sound, f * Math.exp(-dt * 6)));
    for (const s of this.spots) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + s.phase);
      const level = Math.min(1, (levels[s.sound] ?? 0) + (this.flash.get(s.sound) ?? 0));
      s.el.style.setProperty('--glow', (awake ? 0.25 + 0.3 * pulse : 0) + level * 0.7);
      s.el.style.setProperty('--size', 1 + 0.15 * pulse + level * 0.6);
    }
  }
}

// A soft light behind each thing, spilling round its outline, as canvases the
// size of the painting (720 wide). `shapes` says
// which cut-outs make up each sound ({ sound: [name, ...] }, files in `base`
// with their places in layout.json); `rings` gives a ring of light instead,
// for something with no edge of its own: { sound: [across, down, radius] }.
export async function buildHalos(base, shapes, rings = {}, aspect = 1.2577) {
  const layout = await (await fetch(`${base}/layout.json`)).json();
  const W = 720, H = Math.round(W / aspect);
  const sheet = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const halos = [];
  for (const sound of [...Object.keys(shapes), ...Object.keys(rings)]) {
    // The shape itself, in white.
    const sharp = sheet(), g = sharp.getContext('2d');
    for (const name of shapes[sound] ?? []) {
      const img = new Image();
      img.src = `${base}/${name}.png`;
      try { await img.decode(); } catch { continue; }
      const [x0, y0, x1, y1] = layout[name];
      g.drawImage(img, x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H);
    }
    if (rings[sound]) {
      const [u, v, r] = rings[sound];
      g.lineWidth = r * W * 0.22;
      g.strokeStyle = '#fff';
      g.beginPath(); g.arc(u * W, v * H, r * W, 0, Math.PI * 2); g.stroke();
    }
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    // Blurred by shrinking it and stretching it back, then the shape cut out of the middle.
    const out = sheet(), o = out.getContext('2d');
    for (const k of rings[sound] ? [22, 30] : [9, 15]) {
      const small = sheet(Math.ceil(W / k), Math.ceil(H / k));
      small.getContext('2d').drawImage(sharp, 0, 0, small.width, small.height);
      o.drawImage(small, 0, 0, W, H);
    }
    if (!rings[sound]) { o.globalCompositeOperation = 'destination-out'; o.drawImage(sharp, 0, 0); }
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = 'rgb(255, 240, 194)';
    o.fillRect(0, 0, W, H);
    out.className = 'halo';
    halos.push({ el: out, sound });
  }
  return { halos, height: H };
}

