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
    this.last = null;
  }

  async list() {
    this.manifest ??= await (await fetch(`${BASE}/tracks/index.json`)).json();
    return this.manifest;
  }

  // Fetch and decode one stem, with a coarse outline of it for drawing.
  async stem(s) {
    const data = await (await fetch(BASE + s.file)).arrayBuffer();
    const buffer = await this.engine.ctx.decodeAudioData(data);
    const d = buffer.getChannelData(0), bins = 600, peaks = new Float32Array(bins), per = Math.floor(d.length / bins);
    for (let b = 0; b < bins; b++) {
      let max = 0;
      for (let i = b * per; i < (b + 1) * per; i += 64) max = Math.max(max, Math.abs(d[i]));
      peaks[b] = max;
    }
    return { ...s, buffer, peaks };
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
    let changed = false;
    await Promise.all(track.stems.map(async (st, i) => {
      const voice = track.info.voices[st.element];
      if (!voice || voice.layer !== st.layer) return;
      const want = choice[st.element] >= 0 && choice[st.element] < voice.count ? choice[st.element] : voice.usual;
      if (st.variant === want) return;
      const info = track.info.stems.find((s) => s.element === st.element && s.layer === st.layer && s.variant === want);
      if (!info) return;
      track.stems[i] = await this.stem(info);
      changed = true;
    }));
    if (changed && this.track === track) this.halt(); // the next tick starts the stems again, together
    return changed;
  }

  seek(time) { this.time = Math.max(0, Math.min((this.track?.seconds ?? 0) - 0.05, time)); this.halt(); }

  // Switch to a loaded track and build its wiring: stem -> its gain -> the element's meter -> speakers.
  use(id) {
    this.halt();
    this.wiring?.out.disconnect();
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

  halt() {
    if (!this.sources) return;
    const now = this.engine.ctx.currentTime;
    this.wiring.out.gain.setTargetAtTime(0, now, 0.03);
    this.sources.forEach((src) => { try { src.stop(now + 0.15); } catch { /* already stopped */ } });
    this.sources = null;
  }

  begin(speed) {
    const ctx = this.engine.ctx, when = ctx.currentTime + 0.03;
    this.sources = this.track.stems.map((s, i) => {
      const src = ctx.createBufferSource();
      if (this.dir < 0 && !s.reversed) {
        s.reversed = ctx.createBuffer(s.buffer.numberOfChannels, s.buffer.length, s.buffer.sampleRate);
        for (let ch = 0; ch < s.buffer.numberOfChannels; ch++) s.reversed.copyToChannel(Float32Array.from(s.buffer.getChannelData(ch)).reverse(), ch);
      }
      src.buffer = this.dir < 0 ? s.reversed : s.buffer;
      src.playbackRate.value = speed;
      src.connect(this.wiring.gains[i]);
      const at = this.dir < 0 ? s.buffer.duration - this.time : this.time;
      src.start(when, Math.max(0, Math.min(s.buffer.duration - 0.01, at)));
      return src;
    });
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
    this.rate += (this.target - this.rate) * Math.min(1, dt * ease);
    if (this.target === 0 && Math.abs(this.rate) < 0.01) this.rate = 0;
    const speed = Math.abs(this.rate), dir = this.rate < 0 ? -1 : 1, moving = speed >= STOPPED;

    if (!moving) { this.halt(); return; }
    this.time += this.rate * dt;
    const wrapped = this.time >= this.track.seconds || this.time < 0;
    if (wrapped) this.time = ((this.time % this.track.seconds) + this.track.seconds) % this.track.seconds;
    if (wrapped || dir !== this.dir) { this.halt(); this.dir = dir; }
    if (!this.sources) this.begin(speed);
    this.sources.forEach((src) => src.playbackRate.setTargetAtTime(speed, now, 0.05));
    this.wiring.out.gain.setTargetAtTime(1.1 * Math.min(1, speed / 0.25), now, 0.05);

    const solo = this.players.some((p) => p.solo);
    this.track.stems.forEach((s, i) => {
      const p = this.players.find((q) => q.sound === `${this.track.info.artwork}.${s.element}`);
      const on = p && !p.muted && (!solo || p.solo) && (s.layer === 'nature' || this.musicOn);
      // A mixer volume of 0.8 is the level the piece was composed at.
      const shape = (SHAPES[p?.shape] ?? SHAPES.auto).at(this.time / this.track.seconds);
      this.wiring.gains[i].gain.setTargetAtTime(on ? (p.gain / 0.8) * shape : 0, now, 0.08);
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
