// crank.js: hears the Crank Box and reports how fast it is turning.
//
// The Crank Box is a keyboard (USB cable or Bluetooth). Its firmware
// (../firmware/CrankBox/CrankBox.ino) types:
//
//     ]   for every 15 degrees turned forwards (24 a turn)
//     [   for every 15 degrees turned backwards
//     \   once, the moment the crank stops
//
// The time between keys gives the speed. Use:
//
//     import { createCrank } from './crank.js';
//     const crank = createCrank();
//
//     // every animation frame
//     player.target = playing ? crank.rate() : 0;
//
// crank.rate()    playback rate: 1 at one turn a second, 0 when stopped, negative backwards
// crank.speed()   turns a second, signed
// crank.turns     total turns since the page loaded, signed (a position, for step sequencers)
// crank.moving    true while it is being turned
// crank.present   true once any crank key has been heard (lets an app play by itself without a box)
// crank.feed(key) pretend the box typed "]", "[" or "\" (for on-screen cranks and tests)
// Callbacks in the options: onStart(direction), onStep(direction), onStop().

export function createCrank(options = {}) {
  const o = {
    target: typeof window !== 'undefined' ? window : null, // where to listen for keys; null = feed() only
    stepsPerTurn: 24,   // must match STEPS_PER_TURN in CrankBox.ino
    normalSpeed: 1,     // turns a second that play the music at its normal speed
    minRate: 0.25,      // slowest and fastest rate() will return while turning
    maxRate: 2.5,
    steady: 0,          // 0 = follow the hand exactly, 1 = always normal speed while turning
    onStart: null,
    onStep: null,
    onStop: null,
    ...options,
  };

  const WINDOW_MS = 250;   // speed is averaged over the keys of the last quarter second
  const STALL_MS = 450;    // no key for this long counts as stopped, in case the "\" was lost
  const FIRST_GUESS = 0.5; // share of normal speed assumed between the first key and the second
  const TOP_SPEED = 5;     // turns a second; nothing a hand does is faster

  const clock = () => performance.now();
  const times = [];        // when the recent steps arrived, in milliseconds, all in one direction
  let direction = 0;       // +1 forwards, -1 backwards
  let moving = false;
  let present = false;
  let turns = 0;

  function halt() {
    const was = moving;
    moving = false;
    times.length = 0;
    if (was) o.onStop?.();
  }

  function feed(key, time = clock()) {
    present = true;
    if (key === '\\') return halt();
    const d = key === ']' ? 1 : -1;
    if (!moving || d !== direction) times.length = 0;
    direction = d;
    times.push(time);
    if (times.length > 20) times.shift();
    turns += d / o.stepsPerTurn;
    if (!moving) {
      moving = true;
      o.onStart?.(d);
    }
    o.onStep?.(d);
  }

  // Turns a second right now, signed. Zero when stopped.
  function speed(now = clock()) {
    if (!moving) return 0;
    const last = times[times.length - 1];
    const wait = now - last;
    if (wait > STALL_MS) {
      halt();
      return 0;
    }
    let s;
    if (times.length < 2) {
      s = FIRST_GUESS * o.normalSpeed;
    } else {
      let first = times.length - 2;
      while (first > 0 && last - times[first - 1] <= WINDOW_MS) first--;
      const span = Math.max(last - times[first], 1);
      s = (times.length - 1 - first) / o.stepsPerTurn / (span / 1000);
    }
    // While the next key is overdue the crank is slowing down: it cannot be
    // going faster than one step in the time waited so far.
    if (wait > 0) s = Math.min(s, 1000 / o.stepsPerTurn / wait);
    return direction * Math.min(s, TOP_SPEED);
  }

  // Playback rate for the music: speed() scaled so normalSpeed gives 1.
  function rate(now = clock()) {
    const r = speed(now) / o.normalSpeed;
    if (r === 0) return 0;
    const size = 1 + (Math.abs(r) - 1) * (1 - o.steady);
    return Math.sign(r) * Math.min(o.maxRate, Math.max(o.minRate, size));
  }

  function onKey(ev) {
    const key = ev.code === 'BracketRight' || ev.key === ']' ? ']'
      : ev.code === 'BracketLeft' || ev.key === '[' ? '['
      : ev.code === 'Backslash' || ev.key === '\\' ? '\\'
      : null;
    if (!key || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();          // keep the crank's keys out of text boxes
    if (ev.repeat) return;        // a key held down on a real keyboard, not the box
    // The event's own time is when the key arrived, even if the page was busy.
    const now = clock();
    const stamp = ev.timeStamp > 0 && Math.abs(now - ev.timeStamp) < 250 ? ev.timeStamp : now;
    feed(key, stamp);
  }
  o.target?.addEventListener('keydown', onKey);

  return {
    speed,
    rate,
    feed,
    options: o,
    get turns() { return turns; },
    get moving() { speed(); return moving; },
    get present() { return present; },
    destroy() { o.target?.removeEventListener('keydown', onKey); },
  };
}
