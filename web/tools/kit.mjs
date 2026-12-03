// Shared tools for composing: instruments, the mixing desk, and file writing.
// Used by compose.mjs (The Starry Night) and compose-dream.mjs (The Dream).

import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { render } from "../src/audio/synth.js";

export const SR = 44100;
export const TAU = Math.PI * 2;
// ---------- small tools ----------

export const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// 'F#5' -> frequency in Hz.
export function hz(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  const midi = NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((midi - 69) / 12);
}
export const buf = (sec) => new Float32Array(Math.ceil(sec * SR));
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export class LP { // one-pole low-pass, cheap and smooth
  constructor(f) { this.y = 0; this.set(f); }
  set(f) { this.a = 1 - Math.exp((-TAU * f) / SR); }
  run(x) { this.y += this.a * (x - this.y); return this.y; }
}

// ---------- instruments (each returns one mono note) ----------

// Struck and plucked things: partials that die away. parts: [ratio, level, seconds to fade].
export function struck(f, parts, { click = 0, seed = 1 } = {}) {
  const d = buf(Math.max(...parts.map((p) => p[2])) + 0.05), r = rng(seed);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    let s = 0;
    for (const [ratio, level, fade] of parts) s += level * Math.sin(TAU * f * ratio * t) * Math.exp((-6.9 * t) / fade);
    d[i] = s * Math.min(1, t / 0.003) + (i < 90 ? (r() * 2 - 1) * click * (1 - i / 90) : 0);
  }
  return d;
}
export const musicBox = (f) => struck(f, [[1, 0.6, 2.2], [3, 0.18, 0.7], [5.4, 0.07, 0.3]], { click: 0.08 });
export const chime = (f) => struck(f, [[1, 0.5, 3.4], [2.76, 0.22, 1.8], [5.4, 0.1, 1], [1.004, 0.25, 3]]);
export const kalimba = (f) => struck(f, [[1, 0.7, 1.3], [2, 0.12, 0.5], [6.3, 0.1, 0.12]], { click: 0.12 });
export const bell = (f) => struck(f, [[0.5, 0.35, 6], [1, 0.5, 4.5], [1.19, 0.3, 3.2], [1.5, 0.18, 2.6], [2, 0.26, 2.2], [2.51, 0.1, 1.5], [3.01, 0.07, 1]], { click: 0.2 });

// A harp string (a plucked string model: a burst of noise circulating in a delay line).
export function harp(f, seconds = 3, bright = 0.5) {
  const d = buf(seconds), n = Math.round(SR / f), line = new Float32Array(n), r = rng(Math.round(f * 7));
  const tone = new LP(1200 + bright * 5000);
  for (let i = 0; i < n; i++) line[i] = tone.run(r() * 2 - 1);
  let p = 0, last = 0;
  const keep = Math.exp(-6.9 / (f * seconds * 0.55));
  for (let i = 0; i < d.length; i++) {
    const x = line[p];
    line[p] = (x + last) * 0.5 * keep;
    last = x;
    p = (p + 1) % n;
    d[i] = x * Math.min(1, i / 60);
  }
  return d;
}

// A warm held chord tone: three slightly detuned buzzing waves, softened. Returns [left, right].
export function pad(f, seconds, { attack = 1.5, release = 2, bright = 900 } = {}) {
  const out = [buf(seconds + release), buf(seconds + release)];
  out.forEach((d, ch) => {
    const f1 = new LP(bright), f2 = new LP(bright), ph = [0, 0, 0];
    const det = ch ? [-0.0035, 0.001, 0.0045] : [-0.0045, -0.001, 0.0035];
    for (let i = 0; i < d.length; i++) {
      const t = i / SR;
      let s = 0;
      for (let k = 0; k < 3; k++) { ph[k] = (ph[k] + (f * (1 + det[k])) / SR) % 1; s += ph[k] * 2 - 1; }
      const env = Math.min(1, t / attack) ** 1.5 * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) ** 2 : 1);
      d[i] = f2.run(f1.run(s)) * env * 0.33;
    }
  });
  return out;
}

// A bowed low string: slow to speak, with vibrato that arrives late.
export function cello(f, seconds, { attack = 0.35, release = 0.6 } = {}) {
  const d = buf(seconds + release), f1 = new LP(1100), f2 = new LP(1600);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    const vib = 1 + 0.004 * Math.min(1, t / 1.2) * Math.sin(TAU * 5.2 * t);
    ph = (ph + (f * vib) / SR) % 1;
    const env = Math.min(1, t / attack) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) : 1);
    d[i] = f2.run(f1.run(ph * 2 - 1)) * env * 0.8;
  }
  return d;
}

// A breathy voice: a soft tone with air in it.
export function air(f, seconds, { attack = 2, release = 2.5, seed = 5 } = {}) {
  const d = buf(seconds + release), r = rng(seed), lo = new LP(f * 2.2), hi = new LP(f * 0.9);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, w = r() * 2 - 1;
    const band = lo.run(w) - hi.run(w); // noise around the note
    const env = Math.min(1, t / attack) ** 2 * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) ** 2 : 1);
    d[i] = (0.45 * Math.sin(TAU * f * t) + 0.12 * Math.sin(TAU * f * 2 * t) + band * 1.6) * env * 0.6;
  }
  return d;
}

export function bass(f, seconds) {
  const d = buf(seconds + 0.15);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    d[i] = (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * f * 2 * t)) * Math.min(1, t / 0.02) * Math.exp(-t / (seconds * 0.9)) * (t > seconds ? Math.max(0, 1 - (t - seconds) / 0.15) : 1);
  }
  return d;
}

// The soft pulse: a heartbeat-like thump, a brushed stroke, a small tick.
export function thump(level = 1) {
  const d = buf(0.5);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / SR;
    ph += (TAU * (48 + 55 * Math.exp(-t / 0.03))) / SR;
    d[i] = Math.sin(ph) * Math.exp(-t / 0.14) * Math.min(1, t / 0.004) * level;
  }
  return d;
}
export function brush(seconds = 0.22, seed = 9) {
  const d = buf(seconds), r = rng(seed), lo = new LP(6500), hi = new LP(1800);
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, w = r() * 2 - 1;
    d[i] = (lo.run(w) - hi.run(w)) * Math.sin((Math.PI * t) / seconds) ** 0.7 * 0.6;
  }
  return d;
}
export const tick = () => struck(1300, [[1, 0.5, 0.05], [2.7, 0.2, 0.03]], { click: 0.25 });

// ---------- the mixing desk ----------

export class Reverb { // a classic comb-and-allpass room, one per channel
  constructor(spread, room = 0.86, damp = 0.3) {
    this.combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((n) => ({ b: new Float32Array(n + spread), i: 0, s: 0 }));
    this.alls = [556, 441, 341, 225].map((n) => ({ b: new Float32Array(n + spread), i: 0 }));
    this.room = room; this.damp = damp;
  }
  run(x) {
    let out = 0;
    for (const c of this.combs) {
      const y = c.b[c.i];
      c.s = y * (1 - this.damp) + c.s * this.damp;
      c.b[c.i] = x + c.s * this.room;
      c.i = (c.i + 1) % c.b.length;
      out += y;
    }
    for (const a of this.alls) {
      const y = a.b[a.i];
      a.b[a.i] = out + y * 0.5;
      a.i = (a.i + 1) % a.b.length;
      out = y - out;
    }
    return out * 0.03;
  }
}

export class Piece {
  constructor(seconds) {
    this.n = Math.ceil((seconds + 6) * SR); // room for the last notes to ring
    this.seconds = seconds;
    this.stems = {};
  }
  stem(name) {
    return (this.stems[name] ??= { dry: [new Float32Array(this.n), new Float32Array(this.n)], wet: [new Float32Array(this.n), new Float32Array(this.n)] });
  }
  // Place a sound. `sound` is one mono array or [left, right]. pan: -1 left to 1 right. room: how much reverb.
  // `stem` is an element name; it goes in that element's music layer unless written 'element:nature'.
  add(stem, sound, at, gain = 1, pan = 0, room = 0.25) {
    const s = this.stem(stem.includes(':') ? stem : `${stem}:music`), chs = Array.isArray(sound) ? sound : [sound, sound];
    const a = (pan + 1) * Math.PI / 4, g = [Math.cos(a) * 1.414, Math.sin(a) * 1.414];
    const start = Math.round(at * SR);
    for (let ch = 0; ch < 2; ch++) {
      const d = chs[ch], dry = s.dry[ch], wet = s.wet[ch], k = gain * g[ch];
      for (let i = 0; i < d.length && start + i < this.n; i++) {
        if (start + i < 0) continue;
        dry[start + i] += d[i] * k;
        wet[start + i] += d[i] * k * room;
      }
    }
  }
  // Lay a seamless loop under the whole piece, with its loudness following shape(t) (0 to 1).
  bed(stem, recipe, gain, shape, room = 0.15) {
    const { chs } = render(recipe), s = this.stem(`${stem}:nature`), len = chs[0].length;
    for (let ch = 0; ch < 2; ch++) {
      for (let i = 0; i < this.n; i++) {
        const x = chs[ch][i % len] * gain * shape(i / SR);
        s.dry[ch][i] += x;
        s.wet[ch][i] += x * room;
      }
    }
  }
  // Add each stem's room sound, fade the ends, and set one shared level so the
  // stems add up to the full mix. Returns the mix, the stems and how much of
  // the energy each element carries.
  // `level` reuses another render's overall level, so its stems can be swapped in.
  finish(level) {
    const total = this.seconds + 5, end = Math.ceil(total * SR);
    const L = new Float32Array(end), R = new Float32Array(end), stems = {}, energy = {};
    for (const [name, s] of Object.entries(this.stems)) {
      const rl = new Reverb(0), rr = new Reverb(23), l = new Float32Array(end), r = new Float32Array(end);
      let sum = 0;
      for (let i = 0; i < end; i++) {
        const t = i / SR, fade = Math.min(1, t / 2.5) * Math.min(1, Math.max(0, (total - t) / 5));
        l[i] = (s.dry[0][i] + rl.run(s.wet[0][i])) * fade;
        r[i] = (s.dry[1][i] + rr.run(s.wet[1][i])) * fade;
        L[i] += l[i]; R[i] += r[i];
        sum += l[i] * l[i] + r[i] * r[i];
      }
      stems[name] = [l, r];
      const element = name.split(':')[0];
      energy[element] = (energy[element] ?? 0) + sum;
    }
    let peak = 0, sum = 0;
    for (let i = 0; i < end; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const k = level ?? 0.85 / peak;
    for (const chs of [[L, R], ...Object.values(stems)]) for (const d of chs) for (let i = 0; i < end; i++) d[i] *= k;
    for (let i = 0; i < end; i++) sum += L[i] * L[i] + R[i] * R[i];
    return { L, R, stems, seconds: total, rms: Math.sqrt(sum / (2 * end)), energy, level: k };
  }
}

export function writeWav(file, L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(file, b);
}

export function encode(file, L, R, rate) {
  const wav = file.replace(/\.\w+$/, '.wav');
  writeWav(wav, L, R);
  execFileSync('afconvert', ['-f', file.endsWith('.mp4') ? 'mp4f' : 'm4af', '-d', 'aac', '-b', String(rate), wav, file]);
  fs.rmSync(wav);
}

// Write a painting's symphonies: each one as a full mix to listen to (in
// `drafts`), and split into one file per element and layer for the app
// (public/tracks). The app's list of tracks keeps the other paintings' entries.
export function publish(artwork, versions, drafts) {
  const PUBLIC = new URL('../public/tracks/', import.meta.url).pathname;
  const index = PUBLIC + 'index.json';
  fs.mkdirSync(drafts, { recursive: true });
  const mine = versions.map((v, n) => {
    const mix = v.make().finish();
    encode(`${drafts}/${n + 1}-${v.id}.mp4`, mix.L, mix.R, 192000);
    const dir = PUBLIC + v.id;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    // v.voices: { element: { layer, count, usual } } says which stems come in
    // several voices. The usual one is in the full mix; the others are rendered
    // one at a time at the same level, so the app can swap them in.
    const voices = v.voices ?? {};
    const write = (name, [l, r], variant) => {
      const [element, layer] = name.split(':'), tag = variant === undefined ? '' : `@${variant}`;
      encode(`${dir}/${element}-${layer}${tag}.m4a`, l, r, 128000);
      return { element, layer, ...(variant === undefined ? {} : { variant }), file: `/tracks/${v.id}/${element}-${layer}${tag}.m4a` };
    };
    const stems = Object.entries(mix.stems).map(([name, chs]) => {
      const [element, layer] = name.split(':'), voice = voices[element];
      return write(name, chs, voice?.layer === layer ? voice.usual : undefined);
    });
    for (const [element, voice] of Object.entries(voices)) {
      for (let i = 0; i < voice.count; i++) {
        if (i === voice.usual) continue;
        const name = `${element}:${voice.layer}`;
        stems.push(write(name, v.make({ [element]: i }).finish(mix.level).stems[name], i));
      }
    }
    const all = Object.values(mix.energy).reduce((a, b) => a + b, 0);
    console.log(`${v.title}: ${mix.seconds.toFixed(0)} s, loudness ${(20 * Math.log10(mix.rms)).toFixed(1)} dB, ${stems.length} stems\n   energy by element: ${Object.entries(mix.energy).sort((a, b) => b[1] - a[1]).map(([e, x]) => `${e} ${Math.round((x / all) * 100)}%`).join(', ')}`);
    return { id: v.id, title: v.title, maker: v.maker ?? null, default: !!v.default, artwork, voices: v.voices ?? null, seconds: Math.round(mix.seconds * 100) / 100, stems };
  });
  const others = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')).filter((t) => t.artwork !== artwork) : [];
  const all = [...others, ...mine].sort((a, b) => (a.artwork === 'starry-night' ? 0 : 1) - (b.artwork === 'starry-night' ? 0 : 1));
  fs.writeFileSync(index, JSON.stringify(all, null, 1));
}
