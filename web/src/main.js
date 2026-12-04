// The Sound Collector.
//   1. The landing page is a scanner. Scanning a prepared painting opens it;
//      "Enter without scanning" goes to the gallery.
//   2. The gallery is a wall of MoMA artworks to drag around. The prepared
//      paintings can be stepped into.
//   3. Inside a painting, every sound and the music play at once, and each
//      thing that makes a sound has a hotspot dot.
//   4. Clicking a dot (or scrolling) steps towards one thing. Close up,
//      everything else falls silent and a panel opens for it: three sounds to
//      choose from, pause and volume.
//   The scanner can also be shown one thing in a painting ("Scan an individual
//   item"): it finds which thing that is and opens it on its own.
//   The Crank Box, when one is attached, plays what is heard: the music as fast
//   as the box is turned, one thing alone while it is turned, and nothing when it
//   is still. Without a box everything plays by itself.
//   5. "Collection" plays what other visitors made from that painting. Where a
//      painting has more than one 3D view, a switch at the top right swaps them.

import { ARTWORKS, SOUNDS, BASE } from './data/catalog.js';
import { MORE } from './data/more.js';
import { createCrank } from './crank.js';
import { makeRef, locate, thingAt } from './match.js';
import LIST from './data/gallery.json';
import { Engine } from './audio/engine.js';
import { Player } from './audio/player.js';
import { Scape } from './audio/scape.js';
import { Stage } from './scene/stage.js';
import { FlatStage } from './scene/flat.js';
import { MomaStage } from './scene/moma3d.js';
import { CanvasStage } from './scene/canvas.js';
import { Gallery } from './gallery.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// A phone: one 3D picture at a time is enough for it.
const small = () => Math.min(innerWidth, innerHeight) < 600;

// ---------- the prepared paintings ----------
//
// To add a painting: give it sounds in data/catalog.js and music in tools/, then
// describe it here. Each has:
//   moma     its object number at MoMA (the scanner and the gallery know it by this)
//   dots     where each hotspot sits in the painting: [across, down], 0 to 1 from the top left
//   reach    how far from a dot a click on a flat model still counts, as a fraction of the painting's width
//   crank    what scrolling steps towards unless the pointer is on something else
//   areas    (optional) where each thing lies, for the scanner's "one thing" mode: ovals [across, down,
//            radius across, radius down], as fractions of the painting. Without them, a round patch at each dot.
//   views    the 3D pictures of it, first one first: world (a Blender world to stand in),
//            canvas (the framed canvas as an object, a file in this project), moma (MoMA's own model, on Sketchfab)
//   sounds   (optional) the key of another painting whose sounds and music this one shares: its own
//            hotspots, model and choices, the same things to hear
//   voices   the three sounds on offer for each hotspot, the first being the default. `v` is the sound's
//            number in the catalog's shortlist, which is also the number of the matching recording in the
//            music. `draw` is the moving picture beside it, from the animation legend: wave (wind and the
//            like: a sine wave whose height follows loudness), line (a hum: a line whose thickness follows
//            loudness), dots (bells, chimes and struck things: dots that appear and fade with each one),
//            rings (water and the like: rings spreading from a point).
// Things with no hotspot (the village; the Dream's leaves, monkeys and snake) are heard in the music but not visited.

const WORKS = {
  'starry-night': {
    key: 'starry-night', moma: '79802', year: '1889', match: /starry night/i,
    dots: { sky: [0.5, 0.37], cypress: [0.21, 0.71], stars: [0.345, 0.525], moon: [0.87, 0.165], steeple: [0.568, 0.8] },
    reach: { sky: 0.13, cypress: 0.12, stars: 0.07, moon: 0.09, steeple: 0.05 },
    crank: 'cypress',
    areas: {
      cypress: [[0.19, 0.36, 0.07, 0.32], [0.27, 0.8, 0.17, 0.2]],                 // the spire, and the wide foot of the tree
      moon: [[0.9, 0.16, 0.1, 0.14]],
      sky: [[0.47, 0.34, 0.14, 0.14], [0.7, 0.45, 0.09, 0.1]],                      // the great swirl and the smaller one
      stars: [[0.345, 0.525, 0.07, 0.085], [0.095, 0.035, 0.05, 0.06], [0.34, 0.03, 0.05, 0.06], [0.61, 0.07, 0.05, 0.06], [0.23, 0.165, 0.045, 0.06], [0.32, 0.32, 0.04, 0.05], [0.71, 0.225, 0.05, 0.06], [0.12, 0.48, 0.04, 0.05]],
      steeple: [[0.568, 0.77, 0.05, 0.12]],
    },
    views: [{ kind: 'world', label: 'Gamescape' }, { kind: 'moma', label: 'MoMA 3D model' }],
    // MoMA's own model: The Starry Night, by The Museum of Modern Art, on Sketchfab, and where the canvas lies in it (metres).
    sketchfab: { uid: '756b03a918544497b7a4ba644e37550b', canvas: { x0: -0.4605, x1: 0.4605, top: 0.3426, bottom: -0.3944, y: 0.012 } },
    motion: 'Sky movement',   // the world's own movement can be switched off
    voices: {
      sky: [
        { v: 0, name: 'Spiral wind', draw: 'wave', about: 'wind curling through the sky in long, hollow loops' },
        { v: 1, name: 'Rolling gale', draw: 'wave', about: 'a low wind rolling in over the hills' },
        { v: 2, name: 'Whistling gusts', draw: 'wave', about: 'high, thin gusts whistling past' },
      ],
      cypress: [
        { v: 0, name: 'Creaking branches', draw: 'wave', about: 'branches creaking and rustling in the dark' },
        { v: 1, name: 'Dry needles', draw: 'wave', about: 'fine needles hissing in the wind' },
        { v: 2, name: 'Trunk groans', draw: 'line', about: 'the deep groan of an old trunk leaning' },
      ],
      stars: [
        { v: 1, name: 'Music box', draw: 'dots', about: 'a music-box tine picking out the tune' },
        { v: 0, name: 'Shimmer chime', draw: 'dots', about: 'a high chime shimmering, one note for each star' },
        { v: 2, name: 'Soft bell', draw: 'dots', about: 'a small, round bell' },
      ],
      moon: [
        { v: 0, name: 'Glowing hum', draw: 'line', about: 'a low, warm hum under everything' },
        { v: 1, name: 'Far choir', draw: 'line', about: 'voices held a long way off' },
        { v: 2, name: 'Organ note', draw: 'line', about: 'a deep organ pipe, barely moving' },
      ],
      steeple: [
        { v: 0, name: 'Distant bell', draw: 'dots', about: 'one bell tolling across the valley' },
        { v: 1, name: 'Chapel bell', draw: 'dots', about: 'a small, bright chapel bell' },
        { v: 2, name: 'Great bell', draw: 'dots', about: 'a great low bell, slow to fade' },
      ],
    },
  },
  'the-dream': {
    key: 'the-dream', moma: '79277', year: '1910', match: /^\s*the dream\s*$/i,
    dots: { flute: [0.612, 0.4], lions: [0.63, 0.665], elephant: [0.37, 0.41], birds: [0.155, 0.147], lotus: [0.82, 0.53], moon: [0.8, 0.073], dreamer: [0.16, 0.47] },
    reach: { flute: 0.05, lions: 0.075, elephant: 0.05, birds: 0.055, lotus: 0.05, moon: 0.045, dreamer: 0.085 },
    crank: 'flute',
    // MoMA has no 3D model of The Dream. This one was made in Blender from the photograph, in the manner of MoMA's Starry Night.
    views: [{ kind: 'canvas', label: '3D model' }],
    canvas: ['/visuals/build/the-dream-canvas/the-dream.glb'],
    voices: {
      flute: [
        { v: 0, name: "Charmer's flute", draw: 'wave', about: 'a flute melody drifting through the trees' },
        { v: 1, name: 'Reed pipe', draw: 'wave', about: 'a breathy reed pipe, close and dry' },
        { v: 2, name: 'Whistling', draw: 'wave', about: 'someone whistling the tune' },
      ],
      lions: [
        { v: 1, name: 'Kettle drum', draw: 'dots', about: 'a deep, soft drum under the lions’ stare' },
        { v: 0, name: 'Rolling roar', draw: 'dots', about: 'a drum roll with a growl in its tail' },
        { v: 2, name: 'Soft thunder', draw: 'line', about: 'thunder a long way off' },
      ],
      elephant: [
        { v: 1, name: 'Mellow horn', draw: 'line', about: 'a round, far-off horn' },
        { v: 0, name: 'Trumpet call', draw: 'wave', about: 'a bright brass call through the leaves' },
        { v: 2, name: 'Low tuba', draw: 'line', about: 'a slow, low swell' },
      ],
      birds: [
        { v: 0, name: 'Fluttering song', draw: 'dots', about: 'quick, fluttering notes from the canopy' },
        { v: 1, name: 'Two-note whistle', draw: 'dots', about: 'a rising two-note call' },
        { v: 2, name: 'Fast warble', draw: 'dots', about: 'a fast, bubbling warble' },
      ],
      lotus: [
        { v: 0, name: 'Dripping petals', draw: 'rings', about: 'water dripping off the petals' },
        { v: 1, name: 'Bell drop', draw: 'dots', about: 'a drop that rings like a tiny bell' },
        { v: 2, name: 'Hollow plop', draw: 'rings', about: 'a drop into still water' },
      ],
      moon: [
        { v: 0, name: 'Night insects', draw: 'dots', about: 'insects buzzing in the warm dark' },
        { v: 1, name: 'Tree crickets', draw: 'dots', about: 'slow crickets, taking turns' },
        { v: 2, name: 'Cicada shimmer', draw: 'wave', about: 'a steady shimmer of cicadas' },
      ],
      dreamer: [
        { v: 0, name: 'Sleeping breath', draw: 'wave', about: 'a slow, sleeping breath' },
        { v: 1, name: 'Humming', draw: 'line', about: 'humming in her sleep' },
        { v: 2, name: 'Soft sigh', draw: 'wave', about: 'a long, soft sigh' },
      ],
    },
  },
  'water-lilies': {
    // Monet's single large canvas, MoMA 712.1959. MoMA has several Monets called Water Lilies, so the title alone also counts.
    key: 'water-lilies', moma: '80298', year: '1914–26', match: /water lil/i,
    dots: { ripples: [0.86, 0.24], breeze: [0.45, 0.48], frog: [0.8, 0.68], dragonflies: [0.32, 0.31] },
    reach: { ripples: 0.06, breeze: 0.08, frog: 0.06, dragonflies: 0.05 },
    crank: 'ripples',
    // Made in Blender from MoMA's photograph of the canvas, in the manner of MoMA's Starry Night.
    views: [{ kind: 'canvas', label: '3D model' }],
    canvas: ['/visuals/build/water-lilies-canvas/water-lilies.glb'],
    voices: {
      ripples: [
        { v: 0, name: 'Ripples', draw: 'rings', about: 'small ripples spreading where the water moves' },
        { v: 1, name: 'Bell drops', draw: 'dots', about: 'drops that ring like tiny bells' },
        { v: 2, name: 'Slow lapping', draw: 'wave', about: 'water lapping slowly at the lily pads' },
      ],
      breeze: [
        { v: 0, name: 'Pond breeze', draw: 'wave', about: 'a soft breeze crossing the water' },
        { v: 1, name: 'Reed whisper', draw: 'wave', about: 'reeds whispering at the edge of the pond' },
        { v: 2, name: 'Warm gust', draw: 'wave', about: 'a low, warm gust rolling over the surface' },
      ],
      frog: [
        { v: 0, name: 'Bullfrog', draw: 'dots', about: 'a bullfrog, low and unhurried' },
        { v: 1, name: 'Tree frog', draw: 'dots', about: 'a tree frog, two quick calls' },
        { v: 2, name: 'Small chorus', draw: 'dots', about: 'three frogs answering one another' },
      ],
      dragonflies: [
        { v: 0, name: 'Wing hum', draw: 'line', about: 'wings humming close by' },
        { v: 1, name: 'Darting past', draw: 'wave', about: 'a dragonfly darting past and away' },
        { v: 2, name: 'Wing shimmer', draw: 'wave', about: 'a high shimmer of many wings' },
      ],
    },
  },
  'water-lilies-triptych': {
    // Monet's Water Lilies in three panels, MoMA 666.1959.a-c: nearly thirteen metres of the same pond. It shares
    // the single canvas's sounds and music; its hotspots are its own, one or two to a panel.
    key: 'water-lilies-triptych', moma: '80220', year: '1914–26', match: /water lil/i, tile: 6.481,
    sounds: 'water-lilies', short: 'Water Lilies, in three panels',
    record: { objectID: 80220, objectNumber: '666.1959.a-c', medium: 'Oil on canvas, three panels', dimensions: 'Each 6\' 6 3/4" x 13\' 11 1/4" (200 x 424.8 cm), overall 6\' 6 3/4" x 41\' 10 3/8" (200 x 1276 cm)' },
    flat: { src: '/visuals/source/water-lilies-triptych/water-lilies-triptych_moma_1024.jpg', crop: [0, 0, 1, 1] },
    dots: { frog: [0.09, 0.62], dragonflies: [0.41, 0.46], breeze: [0.62, 0.28], ripples: [0.86, 0.72] },
    reach: { frog: 0.03, dragonflies: 0.03, breeze: 0.035, ripples: 0.03 },
    crank: 'breeze',
    // Made in Blender from MoMA's photograph of the three panels.
    views: [{ kind: 'canvas', label: '3D model' }],
    canvas: ['/visuals/build/water-lilies-triptych-canvas/water-lilies-triptych.glb'],
  },
};
// The paintings with sounds but no composed music, from data/more.js: each is a framed canvas with a dot for each thing.
for (const [key, m] of Object.entries(MORE)) {
  WORKS[key] = {
    key, moma: m.moma, year: m.year, tile: m.tile, match: new RegExp(m.short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'),
    dots: Object.fromEntries(Object.entries(m.things).map(([thing, t]) => [thing, t.at])),
    reach: Object.fromEntries(Object.entries(m.things).map(([thing, t]) => [thing, t.reach])),
    crank: Object.keys(m.things)[0],
    views: [{ kind: 'canvas', label: '3D model' }],
    canvas: [m.model],
    voices: Object.fromEntries(Object.entries(m.things).map(([thing, t]) => [thing, t.sounds.map(([name, draw, about], v) => ({ v, name, draw, about }))])),
  };
}
for (const w of Object.values(WORKS)) {
  w.ns = w.sounds ?? w.key;                                    // whose sounds and music it uses
  w.art = { ...ARTWORKS[w.ns], ...(w.sounds ? { short: w.short, moma: { ...ARTWORKS[w.ns].moma, ...w.record }, flat: w.flat ?? ARTWORKS[w.ns].flat } : {}) };
  w.voices ??= WORKS[w.ns].voices;
  w.elements = w.art.sounds.map((s) => s.id.split('.')[1]);   // everything heard in its music
  w.hot = Object.keys(w.dots);                                 // the things with a hotspot
}
const NEAR = 0.55, FAR = 0.3;     // how far in before a sound is heard alone, and how far out before the rest returns

const engine = new Engine();
const player = new Player(engine);
const crankBox = createCrank();   // hears the Crank Box's keys: ] as it moves, \\ when it stops, ' and ; from its gyroscope
// Adding ?box to the address says a Crank Box is in use before it has been heard, so nothing plays until it moves.
const BOXED = new URLSearchParams(location.search).has('box');
const boxed = () => BOXED || crankBox.present;
const scape = new Scape(engine);
const sets = {};                  // what has been made ready for each painting: its 3D pictures and its songs
let work = WORKS['starry-night']; // the painting being visited
let set = null;                   // and what has been made ready for it
const state = {
  phase: 'scan',                  // scan | gallery | in
  scan: 'painting',               // what the scanner is looking for: a whole painting, or one thing in it (item)
  tab: 'soundscape',              // soundscape | collection
  view: 'world',                  // which of the painting's 3D pictures is wanted
  mix: load('sc.mix2', {}),       // painting -> element -> { pick: 0-2 (which of its three sounds), gain }
  focus: { element: null, amount: 0 },
  alone: null,                    // the element being heard on its own
  paused: false,
  song: 'mine',                   // what is playing: 'mine' or a collection entry's id
  hover: null,
  wind: load('sc.wind', true),    // the world's own movement (the sky in the wind): on, or held still
};
for (const w of Object.values(WORKS)) {
  state.mix[w.key] ??= {};
  for (const e of w.elements) state.mix[w.key][e] = { pick: 0, gain: 0.8, ...state.mix[w.key][e] };
}

const id = (element) => `${work.ns}.${element}`;
const mixOf = (e) => state.mix[work.key][e];
const voiceOf = (e, w = work) => w.voices[e]?.[state.mix[w.key][e].pick] ?? { v: 0 };
// The band as the audio code wants it.
const members = () => work.elements.map((e) => ({ sound: id(e), variant: voiceOf(e).v, gain: mixOf(e).gain, muted: false, solo: false }));
const voicing = (players) => Object.fromEntries(players.map((p) => [p.sound.split('.')[1], p.variant]));
const stage = () => set?.stages[kindShown()];

// ---------- sound ----------

let waking;
// Browsers allow sound only after a tap, so this is called from one.
function wake() { return (waking ??= engine.start().then(() => { setTimeout(warm, 250); })); }
// Any touch or key (the Crank Box's included) turns the sound on. An iPhone with its silent switch on mutes a
// web page unless the page says it is playing something.
function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* not this browser */ }
  wake();
  if (engine.ctx && engine.ctx.state !== 'running') engine.ctx.resume().catch(() => {});
}
for (const type of ['pointerup', 'touchend', 'keydown']) window.addEventListener(type, unlock, true);
// The first painting's sounds and music are made ready as soon as there is sound at all, the cypress first:
// it is the first thing scanned.
async function warm() {
  const w = WORKS['starry-night'];
  for (const e of [w.crank, ...w.hot.filter((h) => h !== w.crank)]) { engine.ensure(`${w.ns}.${e}`, voiceOf(e, w).v); await wait(40); }
  const s = prepare(w.key);
  await s.ready;
  if (s.home) player.load(s.home.id).catch(() => {});
}

// A painting with no composed music plays all its sounds together instead.
function soundscape() {
  scape.set(members());
  scape.start();
}
async function playSong(songId) {
  state.song = songId;
  renderSongs();
  if (!set.home) { if (!state.alone) soundscape(); return; }
  const song = songId === 'mine' ? { base: set.home.id, players: members() } : set.songs.find((s) => s.id === songId);
  await player.load(song.base);
  await player.voices(song.base, voicing(song.players));
  if (state.song !== songId) return;
  player.use(song.base);
  player.setMix(song.players, true);
}
// After a change to my own mix.
function mixChanged() {
  save('sc.mix2', state.mix);
  if (!set.home) { if (!state.alone) scape.set(members()); }
  else if (state.song === 'mine') {
    player.setMix(members(), true);
    if (!state.alone) player.voices(set.home.id, voicing(members()));
  }
  if (state.alone) scape.set(members().filter((p) => p.sound === id(state.alone)), { close: true });
}

// ---------- stepping in, and hearing one thing alone ----------

function setFocus(element, amount) {
  state.focus = { element, amount: clamp(amount) };
  for (const s of Object.values(set.stages)) s?.focus(id(element), state.focus.amount);
  if (state.focus.amount >= NEAR && state.alone !== element) hearAlone(element);
  else if (state.focus.amount <= FAR && state.alone) hearAll();
  if (state.focus.amount > 0.05) coach('');
}
// One turn of the crank, or a scroll: positive steps in, negative steps back.
function crank(step) {
  if (state.phase !== 'in' || state.tab !== 'soundscape') return;
  setFocus(state.focus.amount > 0.02 ? state.focus.element : state.hover ?? work.crank, state.focus.amount + step);
}
function hearAlone(element) {
  state.alone = element;
  state.paused = false;
  scape.set(members().filter((p) => p.sound === id(element)), { close: true });
  scape.start();
  renderPanel();
  $('#panel').classList.add('on');
}
// Back to everything at once. `resume` is false when the painting is being left.
function hearAll(resume = true) {
  state.alone = null;
  state.paused = false;
  scape.stop();
  $('#panel').classList.remove('on');
  if (prompting) { prompting = false; coach(''); }
  if (!resume || !set) return;
  if (!set.home) soundscape();
  else if (state.song === 'mine') player.voices(set.home.id, voicing(members()));
}
function stepBack() { if (state.focus.element) setFocus(state.focus.element, 0); }

// ---------- the panel for one thing: its three sounds, pause and volume ----------

function renderPanel() {
  const e = state.alone;
  if (!e) return;
  const slider = $('#volume input');
  $('#options').innerHTML = work.voices[e].map((voice, i) => `
    <button class="opt ${i === mixOf(e).pick ? 'on' : ''}" data-pick="${i}">
      <span><b>${esc(voice.name)}</b><em>[${esc(voice.about)}]</em></span>
      <canvas class="viz" data-draw="${voice.draw}" width="104" height="72"></canvas>
    </button>`).join('');
  $('#pause').classList.toggle('paused', state.paused);
  slider.value = mixOf(e).gain;
  slider.style.setProperty('--fill', `${mixOf(e).gain * 100}%`);
  drawPictures(0, 0);
}
$('#options').addEventListener('click', (ev) => {
  const pick = ev.target.closest('[data-pick]')?.dataset.pick, e = state.alone;
  if (pick === undefined || !e) return;
  mixOf(e).pick = Number(pick);
  if (state.paused) { state.paused = false; scape.start(); }
  mixChanged();
  renderPanel();
});
$('#volume input').addEventListener('input', (ev) => {
  if (!state.alone) return;
  mixOf(state.alone).gain = Number(ev.target.value);
  ev.target.style.setProperty('--fill', `${ev.target.value * 100}%`);
  mixChanged();
});
$('#pause').addEventListener('click', () => {
  state.paused = !state.paused;
  if (state.alone) { if (state.paused) scape.stop(); else scape.start(); }
  $('#pause').classList.toggle('paused', state.paused);
});

// The moving picture beside each sound. The chosen sound's picture follows its
// loudness (level, 0 to 1); the others rest.
const pulse = { was: 0, at: -9, which: 0, dots: [0, 0, 0, 0] };
function drawPictures(level, dt) {
  const now = performance.now() / 1000;
  // A ding: the loudness jumps.
  if (level - pulse.was > 0.05 && now - pulse.at > 0.12) {
    pulse.at = now;
    pulse.which = (pulse.which + 1 + Math.floor(Math.random() * 2)) % 4;
    pulse.dots[pulse.which] = 1;
  }
  pulse.was += (level - pulse.was) * 0.5;
  pulse.dots = pulse.dots.map((d) => d * Math.exp(-dt * 2.6));
  document.querySelectorAll('#options .opt').forEach((opt) => {
    const c = opt.querySelector('canvas'), g = c.getContext('2d'), w = c.width, h = c.height, live = opt.classList.contains('on');
    const loud = live ? Math.min(1, level * 1.6) : 0;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineCap = 'round';
    const draw = c.dataset.draw;
    if (draw === 'wave') {
      // A sine wave: taller when louder, drifting along while it sounds.
      const tall = 9 + loud * 20, drift = live ? now * 5 : 0;
      g.lineWidth = 5;
      g.beginPath();
      for (let x = 14; x <= w - 14; x += 2) {
        const y = h / 2 + Math.sin(((x - 14) / (w - 28)) * Math.PI * 2 - drift) * tall;
        if (x === 14) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    } else if (draw === 'line') {
      // A level line: thicker when louder.
      g.lineWidth = 5 + loud * 26;
      g.beginPath(); g.moveTo(18, h / 2); g.lineTo(w - 18, h / 2); g.stroke();
    } else if (draw === 'dots') {
      // Dots that appear with each ding and fade.
      [[30, 24, 5], [56, 16, 5], [44, 46, 6], [74, 38, 11]].forEach(([x, y, r], i) => {
        const lit = live ? pulse.dots[i] : 1;
        g.globalAlpha = live ? 0.22 + 0.78 * lit : 0.9;
        g.beginPath(); g.arc(x, y, r * (live ? 0.85 + 0.35 * lit : 1), 0, Math.PI * 2); g.fill();
      });
      g.globalAlpha = 1;
    } else {
      // Rings spreading from a point, one with each pulse.
      const age = now - pulse.at, spread = live ? Math.min(1, age / 0.9) : 0.55;
      g.beginPath(); g.arc(w / 2, h / 2, 6, 0, Math.PI * 2); g.fill();
      for (const k of [1, 0.6]) {
        g.globalAlpha = live ? Math.max(0.15, 1 - spread) * k : 0.45 * k;
        g.lineWidth = 7;
        g.beginPath(); g.arc(w / 2, h / 2, 10 + spread * 18 * (2 - k), 0, Math.PI * 2); g.stroke();
      }
      g.globalAlpha = 1;
    }
  });
}

// ---------- the collection: what other visitors made from this painting ----------

async function buildSongs(s) {
  const w = WORKS[s.key], tracks = (await player.list()).filter((t) => t.artwork === w.ns);
  s.home = tracks.find((t) => t.default);
  const everyone = w.elements.map((e) => ({ sound: `${w.ns}.${e}`, variant: w.voices[e]?.[0].v ?? 0, gain: 0.8, muted: false, solo: false }));
  s.songs = [
    ...tracks.filter((t) => !t.default).map((t) => ({ id: t.id, title: t.title, maker: t.maker, base: t.id, players: everyone })),
    ...load('sc.pool', []).filter((t) => t.players?.every((p) => SOUNDS[p.sound]?.artwork === w.ns)).map((t, i) => ({
      id: `pool-${i}`, title: t.title, maker: t.maker, base: t.base ?? s.home.id,
      players: t.players.map((p) => ({ variant: 0, gain: 0.8, muted: false, solo: false, ...p })),
    })),
  ];
}
function renderSongs() {
  $('#songs').innerHTML = (set?.songs ?? []).map((s) => `
    <button data-song="${s.id}" class="${s.id === state.song ? 'on' : ''}"><i></i><span><b>${esc(s.title)}</b><small>${esc(s.maker ?? '')}</small></span></button>`).join('');
}
$('#songs').addEventListener('click', (ev) => {
  const song = ev.target.closest('[data-song]')?.dataset.song;
  if (song) playSong(song);
});
$('#keep').addEventListener('click', async () => {
  const mine = load('sc.pool', []);
  mine.push({ title: `${work.art.short.replace(/^The /, '')}, take ${mine.length + 1}`, maker: 'added by you just now', base: set.home.id, players: members().map(({ sound, variant, gain }) => ({ sound, variant, gain })) });
  save('sc.pool', mine);
  await buildSongs(set);
  renderSongs();
  toast('Your soundscape is in the collection.');
});

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#collection').classList.toggle('on', tab === 'collection');
  if (tab === 'collection') {
    stepBack();
    hearAll();
    coach('');
    if (state.song === 'mine' && set.songs.length) playSong(set.songs[0].id);
  } else if (state.song !== 'mine') playSong('mine');
}
$('#tabs').addEventListener('click', (ev) => { if (ev.target.dataset.tab) setTab(ev.target.dataset.tab); });

// ---------- the painting's 3D pictures ----------

const box = (key, kind) => { const b = document.createElement('div'); b.className = 'stagebox'; b.dataset.work = key; b.dataset.kind = kind; $('#stages').appendChild(b); return b; };
const stageOpts = {
  onTap,
  onHover: (sound) => { const e = sound?.split('.')[1]; state.hover = work.hot.includes(e) ? e : null; hint(state.hover && state.focus.amount < 0.02 ? SOUNDS[sound].label : ''); },
  onWheel: (dy) => crank(-dy * 0.0016),
};
// The hotspots of a painting, as its flat 3D pictures want them: { sound: [across, down, reach] }.
const spotsOf = (w) => Object.fromEntries(w.hot.map((e) => [`${w.ns}.${e}`, [...w.dots[e], w.reach[e]]]));

// Make a painting's first 3D picture ready. (MoMA's own model, where there is one, is fetched separately.)
async function buildStages(s) {
  const w = WORKS[s.key], first = w.views[0].kind;
  if (first === 'world') {
    const world = new Stage(box(w.key, 'world'), stageOpts);
    if (await world.load(w.art.scene)) {
      world.placeDots(Object.fromEntries(w.hot.map((e) => [`${w.ns}.${e}`, w.dots[e]])));
      world.setMotion(state.wind, true);
      s.stages.world = world;
    } else world.dispose();
  } else if (first === 'canvas') {
    const canvas = new CanvasStage(box(w.key, 'canvas'), stageOpts);
    if (await canvas.load(w.canvas.map((u) => BASE + u))) {
      canvas.placeDots(spotsOf(w));
      s.stages.canvas = canvas;
    } else canvas.dispose();
  }
  if (!s.stages[first]) await flatFor(s);
}
// The painting as it hangs, with the same hotspots: what is shown when a 3D picture cannot be had.
async function flatFor(s) {
  if (s.stages.flat) return;
  const w = WORKS[s.key], [u0, v0, u1, v1] = w.art.flat.crop, flat = new FlatStage(box(w.key, 'flat'), stageOpts);
  await flat.load(w.art.flat, w.hot.map((e) => ({ ...SOUNDS[`${w.ns}.${e}`], rare: false, spots: [[u0 + w.dots[e][0] * (u1 - u0), v0 + w.dots[e][1] * (v1 - v0), 0.01]] })));
  s.stages.flat = flat;
}
// Get MoMA's own model ready. It streams from Sketchfab (its files cannot be kept on this site), so it is
// fetched ahead of time, out of sight, once the visitor is inside the painting.
function fetchMoma(s) {
  const w = WORKS[s.key];
  if (!w.sketchfab) return Promise.resolve(false);
  return (s.momaAsked ??= (async () => {
    const stageM = new MomaStage(box(w.key, 'moma'), { onTap });
    if (await stageM.load(w.sketchfab.uid, spotsOf(w), w.sketchfab.canvas)) {
      s.stages.moma = stageM;
      if (s === set && state.focus.element) stageM.focus(id(state.focus.element), state.focus.amount);
      return true;
    }
    stageM.dispose();
    s.noMoma = true;
    await flatFor(s);
    return false;
  })());
}

async function setView(view) {
  if (view === 'moma' && !set.stages.moma) {
    toast("Fetching MoMA's 3D model…");
    fetchMoma(set).then((ok) => { if (!ok && state.view === 'moma') toast("MoMA's model could not be reached. Showing the painting flat."); });
  }
  state.view = view;
  renderViews();
  showStage();
  if (view === 'moma') { await fetchMoma(set); showStage(); }
}
$('#views').addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.view) setView(b.dataset.view); else if ('scan' in b.dataset) toScan('item');
});
// The pills at the top right: one for each of the painting's 3D pictures, then one that goes to the scanner.
const SCAN_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><circle cx="12" cy="12" r="3.2"/></svg>';
function renderViews() {
  $('#views').innerHTML = work.views.map((v) => `<button data-view="${v.kind}" class="${v.kind === state.view ? 'on' : ''}">${esc(v.label)}</button>`).join('')
    + `<button data-scan title="Scan one thing in this painting, or another painting">${SCAN_ICON}<span>Scan</span></button>`;
}
// Which picture is on screen: the one wanted; while MoMA's model is on its way, the first one; failing those, the flat painting.
function kindShown() {
  const st = set.stages, first = work.views[0].kind;
  if (st[state.view]) return state.view;
  if (st[first] && !(state.view === 'moma' && set.noMoma)) return first;
  return st.flat ? 'flat' : null;
}
function showStage() {
  const kind = kindShown();
  document.querySelectorAll('.stagebox').forEach((b) => b.classList.toggle('active', b.dataset.work === work.key && b.dataset.kind === kind));
  // Sketchfab's viewer shows the model's title and the museum's name at the top left, where our own name sits.
  document.body.classList.toggle('view-moma', kind === 'moma');
  // The movement switch belongs to a world that has movement of its own.
  const moves = kind === 'world' && !!work.motion && !!set.stages.world?.flow;
  document.body.classList.toggle('no-world', !moves);
  if (moves) $('#wind span').textContent = work.motion;
}

// The switch for the world's own movement (the sky in the wind). Off, it is the still painting.
function setWind(on, atOnce = false) {
  state.wind = on;
  save('sc.wind', on);
  $('#wind').classList.toggle('on', on);
  $('#wind').setAttribute('aria-checked', String(on));
  for (const s of Object.values(sets)) s.stages.world?.setMotion(on, atOnce);
}
$('#wind').addEventListener('click', () => setWind(!state.wind));

// A click on the painting. While one thing is being visited, a click anywhere else goes back to the whole painting.
function onTap(sound) {
  const e = sound?.split('.')[1] ?? null;
  if (state.phase !== 'in' || state.tab !== 'soundscape') return;
  if (state.focus.amount > 0.02) { if (e !== state.focus.element) stepBack(); }
  else if (work.hot.includes(e)) setFocus(e, 1);
}

function hint(text) {
  $('#hint').textContent = text;
  $('#hint').classList.toggle('on', !!text);
}
$('#stages').addEventListener('pointermove', (ev) => { $('#hint').style.transform = `translate(${ev.clientX + 16}px, ${ev.clientY + 20}px)`; });
function coach(text) {
  if (text) $('#coach').textContent = text;
  $('#coach').classList.toggle('on', !!text);
}
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 3600);
}

// Escape steps back from a hotspot. (The Crank Box's keys are heard by crank.js: it plays the music.)
window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') stepBack(); });

// ---------- opening a painting ----------

// Everything a painting needs before it can be stepped into: made once, then kept.
function prepare(key) {
  if (!sets[key]) {
    const s = (sets[key] = { key, stages: {}, home: null, songs: [], momaAsked: null, noMoma: false });
    s.ready = Promise.all([buildSongs(s), buildStages(s)]);
  }
  return sets[key];
}

// Step into a painting: it is there, whole, from the first moment, and everything plays at once.
// `alone`: one thing in it was scanned, so go straight to that thing and hear it by itself.
let opening = false, prompting = false;   // prompting: "Turn the crank…" is on screen until the crank turns
async function openWork(key, { alone = null } = {}) {
  if (opening || !WORKS[key]) return;
  opening = true;
  wake();
  camera?.getTracks().forEach((t) => t.stop());
  if (state.phase === 'gallery') $('#opening').textContent = `Stepping into ${WORKS[key].art.short}…`;
  // Leave whatever was being listened to.
  if (set) { scape.stop(); $('#panel').classList.remove('on'); for (const s of Object.values(set.stages)) s?.focus(null, 0); }
  state.alone = null; state.paused = false; state.hover = null; state.focus = { element: null, amount: 0 }; state.song = 'mine';
  const next = prepare(key);
  // (If no touch has turned the sound on yet, the painting opens all the same; the first touch or turn of the crank starts it.)
  await Promise.all([Promise.race([wake(), wait(1500)]), next.ready]);
  if (!next.home) for (const sound of WORKS[key].art.sounds) { engine.ensure(sound.id, voiceOf(sound.id.split('.')[1], WORKS[key]).v); await wait(0); }
  // On a phone, let go of the other paintings' 3D pictures.
  if (small()) for (const other of Object.keys(sets)) if (other !== key) { Object.values(sets[other].stages).forEach((s) => s?.dispose()); delete sets[other]; }
  work = WORKS[key];
  set = next;
  state.view = work.views[0].kind;
  state.tab = 'soundscape';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'soundscape'));
  $('#collection').classList.remove('on');
  renderViews();
  renderSongs();
  $('[data-tab=collection]').hidden = !set.home;   // a painting with no composed music has no pieces to collect
  showStage();
  state.phase = 'in';
  $('#scanner').classList.add('gone');
  gallery.hide();
  document.body.classList.remove('scanning', 'browsing');
  $('#opening').textContent = '';
  if (alone && work.hot.includes(alone)) {
    setFocus(alone, 1);
    if (boxed()) { coach(`Turn the crank to hear the ${SOUNDS[id(alone)].label.replace(/^(The|A) /, '').toLowerCase()}`); prompting = true; }
  }
  await playSong('mine');
  // On a laptop or desktop, start fetching MoMA's model now so the switch to it is instant.
  if (work.sketchfab && !small()) setTimeout(() => fetchMoma(next), 1500);
  setTimeout(() => { if (state.phase === 'in' && work.key === key && state.focus.amount < 0.05 && state.tab === 'soundscape') coach(boxed() ? 'Turn the crank to play · tap a dot to hear it alone' : `${'ontouchstart' in window ? 'Tap' : 'Click'} a dot to hear it alone`); }, 5000);
  opening = false;
}

// ---------- the gallery ----------

const byMoma = Object.fromEntries(Object.values(WORKS).map((w) => [w.moma, w]));
const gallery = new Gallery($('#gallery'), {
  // MoMA's list, with the prepared paintings shown from this project's own sharper pictures.
  tiles: LIST.map((a) => {
    const w = byMoma[a.objectID];
    return { key: w?.key ?? a.objectID, ready: !!w, order: w ? Object.keys(WORKS).indexOf(w.key) : 0, title: a.title, artist: a.artist, year: w?.year ?? /\b(1[89]\d\d)\b/.exec(a.dated ?? '')?.[1] ?? '', aspect: w?.tile ?? a.aspect, src: w ? `${BASE}/gallery/${w.key}.jpg` : a.thumb };
  }),
  onOpen: (key) => openWork(key),
  onSoon: (tile) => toast(`${tile.title} is not ready yet. The paintings marked with a light are.`),
});
function toGallery() {
  wake();
  camera?.getTracks().forEach((t) => t.stop());
  if (state.phase === 'in') { stepBack(); hearAll(false); coach(''); hint(''); }
  state.phase = 'gallery';
  $('#scanner').classList.add('gone');
  document.body.classList.remove('scanning');
  document.body.classList.add('browsing');
  gallery.show();
}
$('#togallery').addEventListener('click', toGallery);
// Back to the scanner, from the gallery or from inside a painting: to scan a whole painting, or one thing
// in the painting last visited.
function toScan(mode = state.scan) {
  if (state.phase === 'in') { stepBack(); hearAll(false); coach(''); hint(''); }
  state.phase = 'scan';
  gallery.hide();
  document.body.classList.remove('browsing');
  document.body.classList.add('scanning');
  $('#scanner').classList.remove('gone', 'shot');
  setScanMode(mode);
  openCamera();
}
$('#toscan').addEventListener('click', () => toScan('painting'));
$('#toitem').addEventListener('click', () => toScan('item'));

// ---------- the scanner: the landing page ----------

let camera = null, busy = false;
const says = (text) => { $('#scanstatus').textContent = text; };
// The scanner's recognition runs on the local server, which holds the keys. A hosted copy has none.
const canRecognise = fetch(`${BASE}/api/scan`).then((r) => r.json()).then((j) => !!j.error).catch(() => false);

async function openCamera() {
  try {
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
    $('#cam').srcObject = camera;
    $('#scanner').classList.add('live');
  } catch {
    says('No camera here. Choose a photo, or enter without scanning.');
  }
}
function shrink(source, w, h) {
  const k = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

async function scan(image) {
  if (busy) return;
  busy = true;
  wake();
  $('#shot').src = image;
  $('#scanner').classList.add('shot', 'busy');
  says('Looking…');
  try {
    let found = WORKS['starry-night']; // a hosted copy cannot recognise: it opens the first painting
    if (await canRecognise) {
      const res = await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? 'The scan did not work.');
      found = Object.values(WORKS).find((w) => String(result.moma?.objectID) === w.moma) ?? Object.values(WORKS).find((w) => w.match.test(result.scan.title));
      if (!found) throw new Error(result.scan.recognised ? `That looks like ${result.scan.title}. It is not ready yet: try the gallery.` : 'Could not tell what that is. Try again, a little closer.');
    } else {
      await wait(1300);
    }
    says(`${found.art.moma.title} · ${found.art.moma.displayName}, ${found.year}`);
    await wait(1100);
    await openWork(found.key);
  } catch (e) {
    says(e.message);
    $('#scanner').classList.remove('shot');
  } finally {
    $('#scanner').classList.remove('busy');
    busy = false;
  }
}
$('#snap').addEventListener('click', () => {
  const v = $('#cam');
  if (!camera || !v.videoWidth) return says('No camera picture yet. Choose a photo, or enter without scanning.');
  if (state.scan === 'item') return snapItem([glimpse(v, marked())]);
  scan(shrink(v, v.videoWidth, v.videoHeight));
});
$('#pick').addEventListener('change', async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  wake();
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { return says('That file is not a picture this browser can open.'); }
  if (state.scan === 'item') {
    // A photo of one thing: the thing is taken to be in the middle, filling most of it or only some.
    const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
    return snapItem([1, 0.72, 0.5].map((k) => glimpse(img, { x: (w - side * k) / 2, y: (h - side * k) / 2, side: side * k })), img.src);
  }
  scan(shrink(img, img.naturalWidth, img.naturalHeight));
});
// "Enter without scanning" goes to the gallery, to choose a painting there.
$('#skip').addEventListener('click', toGallery);

// ---------- the scanner, shown one thing in a painting ----------
//
// "Scan an individual item": the camera is pointed at one thing (the cypress, say). The page finds which part of
// the painting it is being shown (match.js: it compares the camera's view with the painting's picture, here on
// the device) and opens that thing on its own. It looks in the painting last visited, which at first is The
// Starry Night. Nothing is sent anywhere, so this works on the hosted copy as well.

const LOOK_MS = 180;                             // between looks while the camera is live
const SURE = { score: 0.42, local: 0.42 };       // a look counts when the view fits the painting this well...
const GUESS = { score: 0.36, local: 0.3 };       // ...and the shutter, pressed, settles for a little less
const refs = {};                                 // painting -> its picture, made ready for searching
const eye = document.createElement('canvas');
eye.width = eye.height = 96;
const eyeCtx = eye.getContext('2d', { willReadFrequently: true });
let itemWork = work, recent = [], lookTimer = 0, quietUntil = 0;   // quietUntil: leave a message on screen until then

function refFor(w) {
  return (refs[w.key] ??= (async () => {
    const img = new Image();
    img.src = `${BASE}/gallery/${w.key}.jpg`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.min(480, img.naturalWidth);
    c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    const ref = makeRef({ w: c.width, h: c.height, rgba: g.getImageData(0, 0, c.width, c.height).data });
    // Where each thing lies: the painting's own ovals, or a round patch at each dot.
    ref.areas = w.areas ?? Object.fromEntries(w.hot.map((e) => { const r = Math.max(0.09, w.reach[e] * 1.5); return [e, [[...w.dots[e], r, r * ref.aspect]]]; }));
    ref.work = w;
    refs[w.key].now = ref;
    return ref;
  })());
}
// The square between the corner marks, in the camera picture's own pixels. (The picture is scaled to cover the screen.)
function marked() {
  const v = $('#cam'), box = v.getBoundingClientRect(), f = $('#scanner .frame').getBoundingClientRect();
  const k = Math.max(box.width / v.videoWidth, box.height / v.videoHeight);
  return { x: (f.left - box.left - (box.width - v.videoWidth * k) / 2) / k, y: (f.top - box.top - (box.height - v.videoHeight * k) / 2) / k, side: f.width / k };
}
// That square of a picture, small.
function glimpse(source, { x, y, side }) {
  eyeCtx.imageSmoothingQuality = 'high';
  eyeCtx.drawImage(source, x, y, side, side, 0, 0, 96, 96);
  return { w: 96, h: 96, rgba: eyeCtx.getImageData(0, 0, 96, 96).data };
}
const thingName = (w, thing) => SOUNDS[`${w.ns}.${thing}`].label;
const passes = (hit, bar) => hit.score >= bar.score && hit.local >= bar.local && hit.detail >= 0.03;

// One look through the camera. The thing is known when three of the last four looks make out the same thing
// in the same place: a hand that is still on it, not one passing over.
function look() {
  lookTimer = 0;
  if (state.phase !== 'scan' || state.scan !== 'item') return;
  lookTimer = setTimeout(look, LOOK_MS);
  const v = $('#cam'), ref = refs[itemWork.key]?.now;
  if (busy || !ref || !camera || !v.videoWidth) return;
  const hit = locate(ref, glimpse(v, marked()));
  const thing = passes(hit, SURE) ? thingAt(ref.areas, hit, ref.aspect) : null;
  recent.push(thing ? { thing, u: hit.u, v: hit.v } : null);
  if (recent.length > 4) recent.shift();
  const last = recent[recent.length - 1];
  const agree = last ? recent.filter((r) => r && r.thing === last.thing && Math.hypot(r.u - last.u, r.v - last.v) < 0.1).length : 0;
  state.look = { ...hit, thing, agree };
  $('#scanner').classList.toggle('seen', agree > 0);
  if (agree || performance.now() > quietUntil) says(agree ? `${thingName(itemWork, last.thing)}…` : '');
  if (agree >= 3) found(last.thing);
}
// The shutter, or a chosen photo: the best of the views given, on a single look.
async function snapItem(views, picture) {
  if (busy) return;
  wake();
  const ref = await refFor(itemWork);
  let best = null;
  for (const view of views) {
    const hit = locate(ref, view), thing = passes(hit, GUESS) ? thingAt(ref.areas, hit, ref.aspect) : null;
    if (thing && (!best || hit.score > best.hit.score)) best = { hit, thing };
  }
  if (best) found(best.thing, picture);
  else { quietUntil = performance.now() + 4000; says(`Could not tell which part of ${itemWork.art.short} that is. Fill the corners with one thing and hold still.`); }
}
// It is known: hold the picture, name the thing, and open it on its own.
async function found(thing, picture) {
  if (busy) return;
  busy = true;
  recent = [];
  wake();
  const v = $('#cam'), w = itemWork;
  if (picture) $('#shot').src = picture;
  else if (camera && v.videoWidth) $('#shot').src = shrink(v, v.videoWidth, v.videoHeight);
  $('#scanner').classList.add('shot', 'seen', 'found');
  says(`${thingName(w, thing)} · ${w.art.moma.title}`);
  try {
    await wait(900);
    await openWork(w.key, { alone: thing });
  } finally {
    $('#scanner').classList.remove('seen', 'found');
    busy = false;
  }
}
function setScanMode(mode) {
  state.scan = mode;
  itemWork = work;
  recent = [];
  clearTimeout(lookTimer);
  lookTimer = 0;
  document.querySelectorAll('#scanmode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('#scanner').classList.toggle('item', mode === 'item');
  $('#scanner').classList.remove('seen', 'found');
  $('#scantitle').textContent = mode === 'item' ? `Point at one thing in ${itemWork.art.short}` : 'Scan a painting to step inside it';
  says('');
  if (mode === 'item') {
    prepare(itemWork.key);      // so the painting is there the moment the thing is known
    refFor(itemWork);
    lookTimer = setTimeout(look, LOOK_MS);
  }
}
$('#scanmode').addEventListener('click', (ev) => {
  const mode = ev.target.closest('[data-mode]')?.dataset.mode;
  if (mode && mode !== state.scan && !busy) setScanMode(mode);
});

// ---------- every frame ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const playing = state.phase === 'in' && !state.alone && !state.paused;
  // With a Crank Box attached the music goes as the box goes; without one it plays by itself.
  const box = boxed(), turning = box ? crankBox.rate() : 1;
  player.quick = scape.quick = box;                      // a cranked box starts and stops with the hand
  player.target = playing && set?.home ? turning : 0;
  if (state.alone || state.phase !== 'in' || !set?.home) player.rate *= 0.88; // the rest falls away quickly
  // A painting with no music: its soundscape is what the crank plays.
  if (playing && set && !set.home && box) { if (turning) scape.start(); else if (scape.on) scape.stop(); }
  // One thing heard alone is the crank's to play as well: it sounds while the box is turned.
  if (box && state.phase === 'in' && state.alone && !state.paused) { if (turning) scape.start(); else if (scape.on) scape.stop(0.3); }
  if (prompting && turning) { prompting = false; coach(''); }
  showBox(box);
  player.tick();
  scape.tick();
  const levels = engine.ready ? { ...player.levels(), ...engine.levels() } : {};
  if (state.phase === 'in') stage()?.update(dt, levels, Math.abs(player.rate) > 0.04 ? player.rate : 1, true);
  if (state.alone) drawPictures(levels[id(state.alone)] ?? 0, dt);
  if (state.tab === 'collection') $('#collection').style.setProperty('--level', Math.min(1, Math.max(0, ...Object.values(levels)) * 1.3).toFixed(3));
  requestAnimationFrame(frame);
}

// The Crank Box's lamp: whether a box has been heard, and what it is doing.
let boxMood = null;
function showBox(box) {
  const mood = box ? crankBox.gyro : null;
  if (mood === boxMood) return;
  boxMood = mood;
  $('#box').hidden = !mood;
  $('#box').className = mood ?? '';
  $('#box span').textContent = { cranking: 'Crank Box · turning', handled: 'Crank Box · in hand', resting: 'Crank Box · still', unheard: 'Crank Box · not heard yet' }[mood] ?? '';
}

// The first painting is made ready while the visitor is still at the scanner.
prepare('starry-night');
requestAnimationFrame(frame);
openCamera();

// For checking from the browser console.
window.sc = { engine, player, scape, state, sets, gallery, crank, crankBox, setFocus, openWork, toGallery, toScan, scan, shrink, refFor, locate, thingAt, get work() { return work; }, get stages() { return set?.stages ?? {}; } };
