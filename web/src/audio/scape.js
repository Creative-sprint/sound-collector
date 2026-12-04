// The soundscape: the sounds a visitor has collected from one painting, heard
// together as sound effects with no music. Looping sounds (wind, branches, a
// hum) run continuously; struck sounds (a star's chime, the bell, the dog)
// come back at unhurried, uneven intervals. Each uses the voice the visitor
// chose for it.

import { SOUNDS, SCALE } from '../data/catalog.js';

// Seconds between hits, by the sound's job: [shortest, longest].
const GAP = { melody: [1.1, 2.8], punctuation: [9, 13], rare: [13, 19], rhythm: [1.6, 3.4], texture: [2.5, 5], bed: [6, 9] };

export class Scape {
  constructor(engine) {
    this.engine = engine;
    this.on = false;
    this.members = [];       // [{ sound, variant, gain, muted }]
    this.loops = new Map();  // sound -> { variant, voice }
    this.next = new Map();   // sound -> time of its next hit
    this.struck = new Map(); // sound -> which of its sounds was last struck
    this.quick = false;      // played by the Crank Box: a sound comes in at once, as the hand begins
    this.rate = 1;           // and goes as fast as the box is turned: running sounds play faster, struck ones come sooner
  }

  // `close`: a single sound heard up close, so struck sounds come round sooner.
  set(members, { close = false } = {}) {
    this.members = members.filter((m) => !m.muted);
    // Coming close to one sound, or stepping back to them all: forget when the next hits were due, so nothing waits out an old gap.
    if (close !== this.close) this.next.clear();
    this.close = close;
  }
  start() { this.on = true; }
  // `fade`: seconds for the running sounds to die away.
  stop(fade = 0.9) {
    this.on = false;
    this.loops.forEach((l) => l.voice.stop(fade));
    this.loops.clear();
    this.next.clear();
    this.struck.clear();
  }

  // Called every frame.
  tick() {
    if (!this.on || !this.engine.ready) return;
    const now = this.engine.ctx.currentTime;
    const want = new Map(this.members.map((m) => [m.sound, m]));
    this.loops.forEach((l, sound) => {
      const m = want.get(sound);
      if (!m || m.variant !== l.variant) { l.voice.stop(0.9); this.loops.delete(sound); }
    });
    [...this.next.keys()].forEach((sound) => { if (!want.has(sound)) this.next.delete(sound); });
    for (const m of this.members) {
      const s = SOUNDS[m.sound], level = m.gain / 0.8;
      if (s.kind === 'loop') {
        const l = this.loops.get(m.sound);
        const g = (this.close ? 1 : 0.7) * level;
        if (l) { l.voice.setGain(g, 0.3); l.voice.setRate(this.rate); }
        else this.loops.set(m.sound, { variant: m.variant, voice: this.engine.voice(m.sound, m.variant, { attack: this.quick ? 0.14 : this.close ? 0.6 : 1.6, gain: g, rate: this.rate, tag: 'scape' }) });
        continue;
      }
      let at = this.next.get(m.sound);
      // Heard alone, a struck sound starts almost at once; and a newly chosen sound is struck straight away.
      if (at === undefined) this.next.set(m.sound, (at = now + (this.close ? 0.12 : 0.3 + Math.random() * 1.6)));
      if (this.close && this.struck.has(m.sound) && this.struck.get(m.sound) !== m.variant) at = now;
      if (now < at) continue;
      this.struck.set(m.sound, m.variant);
      const tune = s.role === 'melody';
      this.engine.voice(m.sound, m.variant, {
        semi: tune ? SCALE[Math.floor(Math.random() * 8)] : 0,
        gain: (tune ? 0.4 + Math.random() * 0.4 : s.rare && !this.close ? 0.45 : 0.7) * level,
        pan: tune ? Math.random() * 1.2 - 0.6 : undefined,
        attack: s.kind === 'hold' ? 0.05 : 0.004,
        hold: s.kind === 'hold' ? 1.4 : 0,
        tag: 'scape',
      });
      const [a, b] = this.close ? (tune ? [0.9, 2.2] : [3, 4.6]) : GAP[s.role] ?? [4, 8];
      this.next.set(m.sound, now + (a + Math.random() * (b - a)) / this.rate);
    }
  }
}
