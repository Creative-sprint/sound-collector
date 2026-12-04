// The gallery: a wall of artworks with no edges. Drag it (or scroll) in any
// direction and it keeps coming round. Paintings that have been prepared can
// be stepped into; the rest are waiting their turn.
//
// tiles: [{ key, title, artist, year, aspect, src, ready, order }]. `order` puts the
// prepared paintings in sequence, the first nearest the middle. `key` is passed
// to onOpen when a ready tile is clicked, and to onSoon for the others.

const rand = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const wrap = (x, size) => ((x % size) + size) % size;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class Gallery {
  constructor(root, { tiles, onOpen, onSoon }) {
    this.root = root;
    this.wall = root.querySelector('.wall');
    this.tiles = tiles;
    this.onOpen = onOpen;
    this.onSoon = onSoon;
    this.at = { x: 0, y: 0 };      // how far the wall has been dragged
    this.speed = { x: 0, y: 0 };   // it glides on after a drag
    this.shown = false;

    root.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, a')) return;
      this.press = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, tile: e.target.closest('.tile') };
      this.speed = { x: 0, y: 0 };
      root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', (e) => {
      const p = this.press;
      if (!p) return;
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      p.moved = true;
      root.classList.add('dragging');
      const now = performance.now(), dt = Math.max(1, now - p.t);
      const dx = e.clientX - p.lx, dy = e.clientY - p.ly;
      this.at.x += dx; this.at.y += dy;
      this.speed = { x: this.speed.x * 0.6 + (dx / dt) * 0.4, y: this.speed.y * 0.6 + (dy / dt) * 0.4 }; // pixels a millisecond
      p.lx = e.clientX; p.ly = e.clientY; p.t = now;
    });
    const up = () => {
      const p = this.press;
      this.press = null;
      root.classList.remove('dragging');
      if (!p) return;
      if (performance.now() - p.t > 90) this.speed = { x: 0, y: 0 }; // held still before letting go: no glide
      if (p.moved || !p.tile) return;
      const tile = this.tiles[Number(p.tile.dataset.tile)];
      if (tile.ready) this.onOpen?.(tile.key, p.tile); else this.onSoon?.(tile);
    };
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('wheel', (e) => { e.preventDefault(); this.at.x -= e.deltaX; this.at.y -= e.deltaY; }, { passive: false });
    window.addEventListener('resize', () => { if (this.shown) this.build(); });
  }

  // Lay the wall out for the present window: columns of pictures of different
  // sizes, each column starting at a different height, enough of them to go
  // right round.
  // Lay the wall out for the present window. The paintings that can be stepped
  // into are gathered in one block in the middle: the main attraction. The ones
  // still to come fill the columns round it, above, below and to either side,
  // so they are met only on the way out from the middle.
  build() {
    const vw = this.root.clientWidth, vh = this.root.clientHeight, r = rand(7);
    const small = Math.min(vw, vh) < 560, k = small ? 0.62 : 1;
    const pitch = Math.round(268 * k), cols = Math.max(8, Math.ceil(vw / pitch) + 3);
    const ready = this.tiles.map((t, i) => (t.ready ? i : -1)).filter((i) => i >= 0).sort((a, b) => (this.tiles[a].order ?? 0) - (this.tiles[b].order ?? 0));
    const rest = this.tiles.map((t, i) => (t.ready ? -1 : i)).filter((i) => i >= 0);
    // A very long, low picture (a painting in three panels, say) lies across two columns.
    const spans = (i) => this.tiles[i].aspect > 4;
    const singles = ready.filter((i) => !spans(i)), longs = ready.filter(spans);
    // The block: as many neighbouring columns as fit on the screen (screens are wider than they are tall), up to one for each painting.
    const wide = Math.max(2, Math.min(cols - 3, Math.floor((vw - 80 * k) / pitch), Math.max(2, singles.length)));
    const c0 = Math.floor(cols / 2) - Math.floor(wide / 2), inBlock = (c) => c >= c0 && c < c0 + wide;
    // Every column is filled from the top; `foot` is how far down each has got. The block's columns
    // start almost level; the others start at different heights.
    const foot = Array.from({ length: cols }, (_, c) => Math.round(r() * (inBlock(c) ? 46 : 260) * k));
    const top = Math.min(...foot.slice(c0, c0 + wide));
    this.items = [];
    this.wall.innerHTML = '';
    const put = (i, c) => {
      const t = this.tiles[i], across = spans(i), c2 = wrap(c + 1, cols);
      // Prepared paintings are shown large and sharp; the others smaller (MoMA's thumbnails are small).
      const base = (t.ready ? 226 : 135 + r() * 40) * k;
      // Upright pictures are narrower; a long, low one may be nearly as wide as its column, or two columns if it lies across them.
      const room = (across ? 2 * pitch : pitch) - 16 * k;
      const w = Math.round(t.aspect >= 1 ? Math.min(room, base * Math.sqrt(Math.max(1, t.aspect / 1.35))) : base * Math.max(0.62, t.aspect) * 1.1), h = Math.round(w / t.aspect);
      const y = across ? Math.max(foot[c], foot[c2]) : foot[c];
      const el = document.createElement('figure');
      el.className = `tile ${t.ready ? 'ready' : 'soon'}`;
      el.dataset.tile = i;
      el.style.width = `${w}px`;
      el.innerHTML = `<div class="pic" style="height:${h}px"><img src="${esc(t.src)}" alt="${esc(t.title)}" draggable="false" loading="lazy" /></div>
        <figcaption><b>${esc(t.title)}</b><span>${esc(t.artist)}${t.year ? `, ${esc(t.year)}` : ''}</span><em>${t.ready ? 'Step inside' : 'Coming soon'}</em></figcaption>`;
      this.wall.appendChild(el);
      this.items.push({ el, col: c, x: Math.round(((across ? 2 * pitch : pitch) - w) / 2), y, h, across, ready: t.ready });
      // Room beneath for the caption; the block is packed a little closer than the rest of the wall.
      foot[c] = y + h + Math.round((t.ready ? 84 + r() * 14 : 92 + r() * 40) * k);
      if (across) foot[c2] = foot[c];
      return y + h;
    };
    // The block: the prepared paintings in order, left to right and then down; the very long ones beneath, across two of its columns.
    let bottom = top;
    // After the first row each goes under the shortest column, so the block's lower edge stays even.
    const shortest = (from, to, pair = false) => { let best = from; for (let c = from; c < to; c++) if ((pair ? Math.max(foot[c], foot[c + 1]) : foot[c]) < (pair ? Math.max(foot[best], foot[best + 1]) : foot[best])) best = c; return best; };
    singles.forEach((i, n) => { bottom = Math.max(bottom, put(i, n < wide ? c0 + n : shortest(c0, c0 + wide))); });
    longs.forEach((i) => { bottom = Math.max(bottom, put(i, shortest(c0, c0 + wide - 1, true))); });
    // Keep the block whole: a column of it that ends short has its paintings set in the middle of the block's
    // height, and nothing that is still to come is hung inside the block, only beneath it.
    for (let c = c0; c < c0 + wide; c++) {
      const mine = this.items.filter((it) => it.ready && (it.col === c || (it.across && it.col === c - 1)));
      const ends = Math.max(top, ...mine.map((it) => it.y + it.h));
      if (bottom - ends > 120 * k && !mine.some((it) => it.across)) for (const it of mine) it.y += Math.round((bottom - ends) / 2);
      foot[c] = Math.max(foot[c], bottom + Math.round(130 * k));
    }
    // Everything else: the ones still to come, added to whichever column has got least far, until the wall is tall enough to go round.
    const tall = Math.max(vh + 560 * k, bottom + 420 * k);
    for (let next = 0; rest.length; next++) {
      let c = 0;
      for (let j = 1; j < cols; j++) if (foot[j] < foot[c]) c = j;
      if (foot[c] >= tall) break;
      put(rest[next % rest.length], c);
    }
    this.pitch = pitch;
    this.width = cols * pitch;
    this.height = Math.max(...foot);
    this.pad = Math.round(460 * k);   // room for the tallest picture to slide fully off before it comes round
    this.cols = cols;
    // Start with the block in the middle of the screen: centred if it fits under the bar, otherwise from its top.
    const room = vh - 150 * k, deep = bottom - top;
    this.at = { x: Math.round(vw / 2 - (c0 + wide / 2) * pitch), y: Math.round((deep <= room ? 96 * k + (room - deep) / 2 : 100 * k) - top) };
    this.block = { top, bottom, c0, wide };
    this.place();
  }

  place() {
    const vh = this.root.clientHeight;
    for (const it of this.items) {
      // Two columns' room is kept off-screen on the left, so a picture lying across two columns never shows half-wrapped.
      const x = wrap(it.col * this.pitch + this.at.x + 2 * this.pitch, this.width) - 2 * this.pitch;
      const y = wrap(it.y + this.at.y + this.pad, this.height) - this.pad;
      it.el.style.transform = `translate3d(${x + it.x}px, ${y}px, 0)`;
      it.el.style.visibility = y > vh + 40 || y + it.h < -80 ? 'hidden' : '';
    }
  }

  show() {
    this.shown = true;
    this.root.classList.add('on');
    if (!this.items) this.build();
    let last = performance.now();
    const step = (now) => {
      if (!this.shown) return;
      const dt = Math.min(50, now - last);
      last = now;
      if (!this.press) {
        this.at.x += this.speed.x * dt; this.at.y += this.speed.y * dt;
        const slow = Math.exp(-dt / 320);
        this.speed.x *= slow; this.speed.y *= slow;
      }
      this.place();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  hide() {
    this.shown = false;
    this.root.classList.remove('on');
  }
}
