// crank.js: hears the Crank Box and reports how much it is moving.
//
// The Crank Box is a keyboard (USB cable or Bluetooth). Its firmware
// (../firmware/CrankBox/CrankBox.ino) types:
//
//     ]   for every 10 degrees of movement (36 per full turn)
//     \   once, when the movement stops
//     '   about twice a second while the box is only being nudged
//     ;   once, when the box comes to rest
//     [   only if the firmware is built as a one-axis crank: 10 degrees backwards
//
// The time between ] keys gives the speed. Use:
//
//     import { createCrank } from './crank.js';
//     const crank = createCrank();
//
//     // every animation frame
//     player.target = playing ? crank.rate() : 0;
//
// crank.rate()    playback rate: 0 when stopped, otherwise one of five steady speeds ("gears")
// crank.gear      which of them, 1 (slowest) to 5 (fastest)
//
// Why gears: the music is played like a tape, so its speed is also its pitch. Following the hand
// exactly makes the pitch wobble with every wobble of the hand, and the tune turns to mud. A gear is
// one fixed speed, so the tune stays in tune with itself; the box moves up or down a gear only when
// the hand has clearly been faster or slower for most of a second, and a pause shorter than `hold`
// (the turn of a rocking hand) does not stop the music.
// crank.speed()   turns a second (360 degrees of movement a second = 1)
// crank.turns     total movement since the page loaded, in turns
// crank.moving    true while it is moving
// crank.present   true once any key from the box has been heard (lets an app play by itself without a box)
// crank.gyro      'unheard', 'resting', 'handled' or 'cranking': what the box's gyroscope last reported
// crank.heardAgo() milliseconds since the box was last heard, Infinity if never
// crank.feed(key) pretend the box typed a key (for on-screen cranks and tests)
// Callbacks in the options: onStart(direction), onStep(direction), onStop().

export function createCrank(options = {}) {
  const o = {
    target: typeof window !== 'undefined' ? window : null, // where to listen for keys; null = feed() only
    stepsPerTurn: 36,   // must match STEPS_PER_TURN in CrankBox.ino
    oneWay: true,       // true = "[" counts the same as "]": movement has no direction
    normalSpeed: 0.5,   // turns a second that play the music at its normal speed
    minRate: 0.6,       // slowest and fastest rate() will return while moving
    maxRate: 2.2,
    steady: 0,          // 0 = follow the hand exactly, 1 = always normal speed while moving (only without gears)
    gears: [0.7937, 0.8909, 1, 1.1225, 1.2599],   // the five soundtracks: the piece 4 and 2 semitones lower and slower, as written, 2 and 4 higher and faster; null = follow the hand exactly
    gearSpeeds: [0.3, 0.5, 0.8, 1.2],      // turns a second where one gear gives way to the next
    gearDwell: 800,     // the hand must ask for another gear for this long, in milliseconds, before it changes
    hold: 450,          // keep playing through pauses shorter than this, in milliseconds
    onStart: null,
    onStep: null,
    onStop: null,
    ...options,
  };

  const WINDOW_MS = 250;   // speed is averaged over the keys of the last quarter second
  const STALL_MS = 900;    // no key for this long counts as stopped, in case the "\" was lost
  const HANDLED_MS = 1200; // "handled" lasts this long after the last ' key
  const FIRST_GUESS = 0.5; // share of normal speed assumed between the first key and the second
  const TOP_SPEED = 5;     // turns a second; nothing a hand does is faster

  const clock = () => performance.now();
  const times = [];        // when the recent steps arrived, in milliseconds, all in one direction
  let direction = 0;       // +1 forwards, -1 backwards
  let moving = false;
  let present = false;
  let turns = 0;
  let lastHeard = -Infinity;
  let handledUntil = -Infinity;
  const MIDDLE = o.gears ? Math.floor(o.gears.length / 2) : 0;
  const steps = [];        // when the steps of the last second and a half arrived, for the gear
  let gear = MIDDLE;       // index into o.gears
  let runStart = -Infinity, stoppedAt = -Infinity;
  let wanted = MIDDLE, wantedSince = 0;

  function halt() {
    const was = moving;
    moving = false;
    times.length = 0;
    if (was) stoppedAt = clock();
    if (was) o.onStop?.();
  }

  function feed(key, time = clock()) {
    present = true;
    lastHeard = time;
    if (key === "'") { handledUntil = time + HANDLED_MS; return; }
    if (key === ';') { handledUntil = -Infinity; return; }
    if (key === '\\') return halt();
    const d = key === ']' || o.oneWay ? 1 : -1;
    if (!moving || d !== direction) times.length = 0;
    direction = d;
    times.push(time);
    if (times.length > 24) times.shift();
    turns += d / o.stepsPerTurn;
    if (!moving && time - stoppedAt > 1500) {   // a fresh start, not a pause: begin again in the middle gear
      steps.length = 0;
      gear = wanted = MIDDLE;
      runStart = time;
    }
    steps.push(time);
    while (steps.length && time - steps[0] > 1500) steps.shift();
    if (!moving) {
      moving = true;
      o.onStart?.(d);
    }
    o.onStep?.(d);
  }

  // Turns a second right now. Zero when stopped; negative only for a one-axis crank turned backwards.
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
    // While the next key is overdue the movement is slowing down: it cannot be
    // going faster than one step in the time waited so far.
    if (wait > 0) s = Math.min(s, 1000 / o.stepsPerTurn / wait);
    return direction * Math.min(s, TOP_SPEED);
  }

  // Playback rate for the music: speed() scaled so normalSpeed gives 1, kept between minRate and maxRate while moving.
  function rate(now = clock()) {
    if (o.gears) return gearedRate(now);
    const r = speed(now) / o.normalSpeed;
    if (!moving) return 0;
    const size = 1 + (Math.abs(r) - 1) * (1 - o.steady);
    return (r < 0 ? -1 : 1) * Math.min(o.maxRate, Math.max(o.minRate, size));
  }

  // The steady speed of the hand over the last 1.2 seconds, in turns a second.
  function steadySpeed(now) {
    const span = Math.max(400, Math.min(1200, now - runStart));
    let n = 0;
    for (const t of steps) if (now - t <= span) n++;
    return n / o.stepsPerTurn / (span / 1000);
  }

  // Move one gear towards what the hand is asking for, once it has asked for long enough.
  function shift(now) {
    if (now - runStart < 600) return;
    const s = steadySpeed(now);
    let ask = 0;
    // A gear is a little sticky: the hand must pass a boundary by 8% to leave the gear it is in.
    o.gearSpeeds.forEach((edge, i) => { if (s > edge * (i >= gear ? 1.08 : 0.92)) ask = i + 1; });
    ask = Math.min(ask, o.gears.length - 1);
    if (ask === gear) { wanted = gear; return; }
    if (ask !== wanted) { wanted = ask; wantedSince = now; return; }
    if (now - wantedSince >= o.gearDwell) { gear += ask > gear ? 1 : -1; wantedSince = now; }
  }

  function gearedRate(now) {
    speed(now);                                   // notices a stall
    if (moving) { shift(now); return o.gears[gear]; }
    return now - stoppedAt < o.hold ? o.gears[gear] : 0;
  }

  const KEYS = { BracketRight: ']', BracketLeft: '[', Backslash: '\\', Quote: "'", Semicolon: ';' };
  function onKey(ev) {
    const key = KEYS[ev.code] ?? (Object.values(KEYS).includes(ev.key) ? ev.key : null);
    if (!key || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    ev.preventDefault();          // keep the box's keys out of text boxes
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
    get gear() { return o.gears ? gear + 1 : 0; },
    get moving() { speed(); return moving; },
    get present() { return present; },
    get gyro() {
      if (!present) return 'unheard';
      speed();
      return moving ? 'cranking' : clock() < handledUntil ? 'handled' : 'resting';
    },
    heardAgo(now = clock()) { return now - lastHeard; },
    destroy() { o.target?.removeEventListener('keydown', onKey); },
  };
}
