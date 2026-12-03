// The painting as a flat image with clickable spots. Used when an artwork has
// no 3D scene yet, and the model for any artwork that never gets one. Same
// interface as Stage in stage.js.

export class FlatStage {
  constructor(container, { onTap, onHover, onWheel, rare = new Set() }) {
    this.container = container;
    this.onTap = onTap;
    this.onHover = onHover;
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
