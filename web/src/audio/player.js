// Plays a composed symphony from its stems: one audio file per element of the
// painting and per layer. The "nature" layer is the scene itself (wind,
// branches, the bell, the dog; leaves, insects, birds, a sleeper's breath) and always plays. The "music" layer is melody
// and beat, and can be switched off as a whole.
//
// The stems are made by tools/compose.mjs and tools/compose-dream.mjs. All of a track's stems start
// together and run at the same speed, so they stay locked; the crank sets that
// speed (1 normal, 0 stopped, negative backwards).

import { BASE } from '../data/catalog.js';

const STOPPED = 0.04;

// How an element's loudness moves across the piece, as a fraction 0 to 1 of the way through.
const ease = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
export const SHAPES = {
  auto: { name: 'Auto', hint: 'as composed', at: () => 1 },
  rise: { name: 'Rise', hint: 'fades in slowly', at: (u) => ease(u / 0.5) },
  fade: { name: 'Fade', hint: 'fades away', at: (u) => ease((1 - u) / 0.5) },
  wave: { name: 'Wave', hint: 'comes and goes', at: (u) => 0.25 + 0.75 * Math.sin(Math.PI * u * 3) ** 2 },
  slam: { name: 'Slam', hint: 'drops in part way', at: (u) => ease((u - 0.3) / 0.02) },
  dissolve: { name: 'Dissolve', hint: 'in, then out', at: (u) => ease(u / 0.3) * ease((1 - u) / 0.3) },
};

export class Player {
  constructor(engine) {
    this.engine = engine;
    this.loaded = new Map();   // track id -> { info, stems: [{ element, layer, buffer, reversed, peaks }] }
    this.track = null;
    this.players = [];         // [{ sound, gain, muted, solo, shape }] : which elements are in, and their settings
    this.musicOn = true;
    this.time = 0;
    this.rate = 0;
    this.target = 0;
    this.dir = 1;
    this.sources = null;
    this.fades = null;         // one gain per playing stem, for fading a stem in or out on its own
    this.duck = 1;             // 0 to 1: the whole piece turned down, e.g. while recording
    this.asks = 0;
    this.last = null;
  }

  async list() {
    this.manifest ??= await (await fetch(`${BASE}/tracks/index.json`)).json();
    return this.manifest;
  }

  // Fetch and decode one stem, with a coarse outline of it for drawing.
  async stem(s) {
    const kept = this.raw?.get(s.file);
    const data = kept ? (await kept).slice(0) : await (await fetch(BASE + s.file)).arrayBuffer();
    const buffer = await this.engine.ctx.decodeAudioData(data);
    const d = buffer.getChannelData(0), bins = 600, peaks = new Float32Array(bins), per = Math.floor(d.length / bins);
    for (let b = 0; b < bins; b++) {
      let max = 0;
      for (let i = b * per; i < (b + 1) * per; i += 64) max = Math.max(max, Math.abs(d[i]));
      peaks[b] = max;
    }
    return { ...s, buffer, peaks };
  }

  // Fetch a track's files ahead of time and keep them, so that loading it later needs nothing from the network.
  // (This needs no sound to be on yet, so it can be done as the page opens.)
  async prefetch(id) {
    const info = (await this.list()).find((t) => t.id === id);
    if (!info) return;
    this.raw ??= new Map();
    const usual = (s) => s.variant === undefined || s.variant === info.voices?.[s.element]?.usual;
    for (const s of info.stems.filter(usual)) if (!this.raw.has(s.file)) this.raw.set(s.file, fetch(BASE + s.file).then((r) => r.arrayBuffer()));
    await Promise.all(this.raw.values()).catch(() => {});
  }

  // Load a track: every stem that has one voice, and the usual voice of those that have several.
  async load(id, progress) {
    if (this.loaded.has(id)) return this.loaded.get(id);
    const info = (await this.list()).find((t) => t.id === id);
    const usual = (s) => s.variant === undefined || s.variant === info.voices?.[s.element]?.usual;
    const wanted = info.stems.filter(usual);
    let done = 0;
    const stems = await Promise.all(wanted.map(async (s) => { const st = await this.stem(s); progress?.(++done / wanted.length); return st; }));
    const track = { info, stems, seconds: Math.min(...stems.map((s) => s.buffer.duration)) };
    this.loaded.set(id, track);
    return track;
  }

  // Give elements the voices chosen for them: { element: variant }. Elements
  // not named, or whose stems have only one voice, keep the usual one.
  async voices(id, choice = {}) {
    const track = this.loaded.get(id);
    if (!track?.info.voices) return;
    const ask = ++this.asks; // if asked again before these have loaded, the later choice wins
    let changed = false;
    await Promise.all(track.stems.map(async (st, i) => {
      const voice = track.info.voices[st.element];
      if (!voice || voice.layer !== st.layer) return;
      const want = choice[st.element] >= 0 && choice[st.element] < voice.count ? choice[st.element] : voice.usual;
      if (st.variant === want) return;
      const info = track.info.stems.find((s) => s.element === st.element && s.layer === st.layer && s.variant === want);
      if (!info) return;
      const stem = await this.stem(info);
      if (ask !== this.asks || this.loaded.get(id) !== track) return;
      track.stems[i] = stem;
      changed = true;
      if (this.track === track && this.sources) this.swap(i);
    }));
    return changed;
  }

  // One stem's source, through its own fade, starting from where the piece is now.
  source(i, when, speed, from) {
    const ctx = this.engine.ctx, s = this.track.stems[i];
    const src = ctx.createBufferSource();
    if (this.dir < 0 && !s.reversed) {
      s.reversed = ctx.createBuffer(s.buffer.numberOfChannels, s.buffer.length, s.buffer.sampleRate);
      for (let ch = 0; ch < s.buffer.numberOfChannels; ch++) s.reversed.copyToChannel(Float32Array.from(s.buffer.getChannelData(ch)).reverse(), ch);
    }
    src.buffer = this.dir < 0 ? s.reversed : s.buffer;
    src.playbackRate.value = speed;
    const fade = ctx.createGain();
    fade.gain.value = from;
    src.connect(fade).connect(this.wiring.gains[i]);
    const at = this.dir < 0 ? s.buffer.duration - this.time : this.time;
    src.start(when, Math.max(0, Math.min(s.buffer.duration - 0.01, at)));
    return { src, fade };
  }

  // A stem has a new voice: bring it in over the old one, in step, while the rest plays on.
  swap(i) {
    const now = this.engine.ctx.currentTime, old = this.sources[i], gone = this.fades[i];
    gone.gain.setTargetAtTime(0, now, 0.15);
    try { old.stop(now + 0.9); } catch { /* already stopped */ }
    old.onended = () => gone.disconnect();
    const { src, fade } = this.source(i, now + 0.03, Math.max(STOPPED, Math.abs(this.rate)), 0);
    fade.gain.setTargetAtTime(1, now + 0.03, 0.15);
    this.sources[i] = src;
    this.fades[i] = fade;
  }

  seek(time) { this.time = Math.max(0, Math.min((this.track?.seconds ?? 0) - 0.05, time)); this.halt(); }

  // Switch to a loaded track and build its wiring: stem -> its gain -> the element's meter -> speakers.
  use(id) {
    // What was playing fades out and is then let go.
    this.halt(0.12);
    const was = this.wiring?.out;
    if (was) setTimeout(() => was.disconnect(), 900);
    // Decoded stems are large, so keep only the track in use and the newest one loaded ahead.
    const keep = new Set([id, [...this.loaded.keys()].pop()]);
    for (const k of [...this.loaded.keys()]) if (!keep.has(k)) this.loaded.delete(k);
    const ctx = this.engine.ctx, track = (this.track = this.loaded.get(id));
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.engine.master);
    const meters = new Map();
    const gains = track.stems.map((s) => {
      if (!meters.has(s.element)) {
        const m = ctx.createAnalyser();
        m.fftSize = 256;
        m.connect(out);
        meters.set(s.element, { node: m, data: new Float32Array(256), level: 0 });
      }
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(meters.get(s.element).node);
      return g;
    });
    this.wiring = { out, gains, meters };
    this.time = 0;
  }

  setMix(players, musicOn) {
    this.players = players;
    this.musicOn = musicOn;
  }

  rewind() { this.halt(); this.time = 0; }

  halt(fade = 0.03) {
    if (!this.sources) return;
    const now = this.engine.ctx.currentTime;
    this.wiring.out.gain.cancelScheduledValues(now);
    this.wiring.out.gain.setTargetAtTime(0, now, fade);
    this.sources.forEach((src) => { try { src.stop(now + fade * 5); } catch { /* already stopped */ } });
    this.sources = this.fades = null;
  }

  // Let go of what is playing, each stem through its own fade, so that what starts next is not turned down with it.
  handOver() {
    const now = this.engine.ctx.currentTime;
    this.sources.forEach((src, i) => {
      const fade = this.fades[i];
      fade.gain.setTargetAtTime(0, now, 0.02);
      try { src.stop(now + 0.15); } catch { /* already stopped */ }
      src.onended = () => fade.disconnect();
    });
    this.sources = this.fades = null;
  }

  begin(speed) {
    const when = this.engine.ctx.currentTime + 0.03;
    const made = this.track.stems.map((s, i) => this.source(i, when, speed, 1));
    this.sources = made.map((m) => m.src);
    this.fades = made.map((m) => m.fade);
  }

  // Called every frame.
  tick() {
    const ctx = this.engine.ctx;
    if (!ctx || !this.track) return;
    const now = ctx.currentTime;
    const dt = Math.min(0.1, this.last === null ? 0 : now - this.last);
    this.last = now;

    // A music box has weight: it picks up quickly and winds down slowly. Turned by hand (`quick`), it stops with the hand.
    const ease = Math.abs(this.target) > Math.abs(this.rate) ? 6 : this.quick ? 12 : 1.6;
    if (this.quick) {
      // Played by the Crank Box: the speed never slides, because sliding the speed slides the pitch.
      // It starts at its speed, stops by fading, and changes speed with a short dip in loudness.
      // A change of speed carries on from the same moment of the piece (`this.time`): the old sound is
      // faded out on its own in a few hundredths of a second while the new one starts at that moment.
      if (this.target !== this.rate) {
        if (this.sources && this.target && this.rate) this.handOver();
        else if (this.sources) this.halt(0.08);
        this.rate = this.target;
      }
    } else this.rate += (this.target - this.rate) * Math.min(1, dt * ease);
    if (this.target === 0 && Math.abs(this.rate) < 0.01) this.rate = 0;
    const speed = Math.abs(this.rate), dir = this.rate < 0 ? -1 : 1, moving = speed >= STOPPED;

    if (!moving) { this.halt(0.08); return; } // stopping: a short fade, not a cut
    this.time += this.rate * dt;
    const wrapped = this.time >= this.track.seconds || this.time < 0;
    if (wrapped) this.time = ((this.time % this.track.seconds) + this.track.seconds) % this.track.seconds;
    if (wrapped || dir !== this.dir) { this.halt(); this.dir = dir; }
    if (!this.sources) this.begin(speed);
    this.sources.forEach((src) => src.playbackRate.setTargetAtTime(speed, now, 0.05));
    this.wiring.out.gain.setTargetAtTime(1.1 * Math.min(1, speed / 0.25) * this.duck, now, 0.12);

    const solo = this.players.some((p) => p.solo);
    this.track.stems.forEach((s, i) => {
      const p = this.players.find((q) => q.sound === `${this.track.info.artwork}.${s.element}`);
      // `from` and `to`, 0 to 1 of the way through: the part of the loop this element plays in.
      const u = this.time / this.track.seconds, within = p && u >= (p.from ?? 0) && u <= (p.to ?? 1);
      const on = within && !p.muted && (!solo || p.solo) && (s.layer === 'nature' || this.musicOn);
      // A mixer volume of 0.8 is the level the piece was composed at.
      const shape = (SHAPES[p?.shape] ?? SHAPES.auto).at(this.time / this.track.seconds);
      this.wiring.gains[i].gain.setTargetAtTime(on ? (p.gain / 0.8) * shape : 0, now, 0.2);
    });
  }

  // Loudness of each element, keyed by sound id, 0 to 1.
  levels() {
    const out = {};
    if (!this.track || !this.sources) return out;
    this.wiring.meters.forEach((m, element) => {
      m.node.getFloatTimeDomainData(m.data);
      let sum = 0;
      for (let i = 0; i < m.data.length; i++) sum += m.data[i] * m.data[i];
      m.level += (Math.min(1, Math.sqrt(sum / m.data.length) * 7) - m.level) * 0.3;
      if (m.level > 0.01) out[`${this.track.info.artwork}.${element}`] = m.level;
    });
    return out;
  }
}
