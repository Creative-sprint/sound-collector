// The Sound Collector.
//   1. The landing page is a scanner. Scanning a prepared painting opens it; "Enter without scanning" goes to the
//      gallery, a wall of MoMA artworks to drag around, where the prepared paintings can be stepped into.
//   2. Inside a painting, every sound and the music play at once, and each thing that makes a sound has a hotspot.
//   3. Clicking a hotspot (or scrolling) steps towards one thing. Close up, its sound is heard on its own: the
//      soundscape waits, and a panel opens for that one thing: three sounds to choose from, or record your own,
//      and the button that adds one. "Your soundscape" sits at the bottom right throughout: pause, volume and
//      remove for each sound, one button to pause or play them all, and a timeline of when in the loop each plays.
//   4. "Collection" plays what other visitors made. Where a painting has MoMA's own 3D model, "See original" swaps to it.
//   5. The scanner can also be shown one thing in a painting ("Scan an individual item"): it finds which thing that
//      is and opens it on its own.
//   The Crank Box, when one is attached, plays what is heard: the music as fast as the box is turned, one thing
//   alone while it is turned, and nothing when it is still. Without a box everything plays by itself.
//
// The interface (menus, panels, timeline, recording) is the shared one from the team's repository; the paintings,
// gallery, canvas models, item scanner and Crank Box are fitted into it.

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
    dots: { sky: [0.5, 0.37], cypress: [0.21, 0.71], stars: [0.345, 0.525], moon: [0.87, 0.165], steeple: [0.568, 0.8], village: [0.735, 0.875] },
    reach: { sky: 0.13, cypress: 0.12, stars: 0.07, moon: 0.09, steeple: 0.05, village: 0.05 },
    // In the walkthrough: which object each dot is pinned to, what cannot be clicked itself (the houses: around
    // the church only the steeple is), and how far the view may wander.
    anchors: { sky: /^hs_sky_swirl_a/, stars: 'anchor', moon: /^hs_moon$/ },
    scenery: ['village'],
    limits: { keep: 'cypress', near: 'steeple', top: /^hs_stars/ },
    crank: 'cypress',
    areas: {
      cypress: [[0.19, 0.36, 0.07, 0.32], [0.27, 0.8, 0.17, 0.2]],                 // the spire, and the wide foot of the tree
      moon: [[0.9, 0.16, 0.1, 0.14]],
      sky: [[0.47, 0.34, 0.14, 0.14], [0.7, 0.45, 0.09, 0.1]],                      // the great swirl and the smaller one
      stars: [[0.345, 0.525, 0.07, 0.085], [0.095, 0.035, 0.05, 0.06], [0.34, 0.03, 0.05, 0.06], [0.61, 0.07, 0.05, 0.06], [0.23, 0.165, 0.045, 0.06], [0.32, 0.32, 0.04, 0.05], [0.71, 0.225, 0.05, 0.06], [0.12, 0.48, 0.04, 0.05]],
      steeple: [[0.568, 0.77, 0.05, 0.12]],
      village: [[0.76, 0.88, 0.14, 0.08]],
    },
    views: [{ kind: 'world', label: 'Gamescape' }, { kind: 'moma', label: 'MoMA 3D model' }],
    // MoMA's own model: The Starry Night, by The Museum of Modern Art, on Sketchfab, and where the canvas lies in it (metres).
    sketchfab: { uid: '756b03a918544497b7a4ba644e37550b', canvas: { x0: -0.4605, x1: 0.4605, top: 0.3426, bottom: -0.3944, y: 0.012 } },
    // "See original": the canvas in its frame, a model that is part of this site (made in Blender from the photograph),
    // so it is there the moment it is asked for. (MoMA's own scan can only be streamed from Sketchfab, which takes seconds.)
    original: 'canvas',
    canvas: ['/visuals/build/starry-night-canvas/starry-night.glb'],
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
      village: [
        { v: 0, name: 'Far-off dog', draw: 'dots', about: 'a dog barking somewhere in the dark village' },
        { v: 1, name: 'Howling hound', draw: 'wave', about: "a hound's long howl" },
        { v: 2, name: 'Two yaps', draw: 'dots', about: 'a small dog, two quick yaps' },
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
  w.listed = Object.keys(w.voices).filter((e) => w.elements.includes(e));   // the things whose sound can be chosen, in "Your soundscape"
}
const LONGEST = 10;               // seconds of recording
const NEAR = 0.55, FAR = 0.3;     // how far in before a sound is heard alone, and how far out before the rest returns

const engine = new Engine();
const player = new Player(engine);
const scape = new Scape(engine);
const crankBox = createCrank();   // hears the Crank Box's keys: ] as it moves, \\ when it stops, ' and ; from its gyroscope
// Adding ?box to the address says a Crank Box is in use before it has been heard, so nothing plays until it moves.
const BOXED = new URLSearchParams(location.search).has('box');
// The "Hand crank" switch: off, the box is ignored and everything plays by itself.
const boxed = () => state.crank && (BOXED || crankBox.present);
const sets = {};                  // what has been made ready for each painting: its 3D pictures and its songs
const recs = {};                  // painting -> the visitor's own recordings there
const pool = [];                  // the soundscapes added to the collection on this visit
// The painting being visited, and its things under short names (set by use()).
let work = WORKS['starry-night'], set = null;
let VOICES = work.voices, ELEMENTS = work.listed, HOT = work.hot, stages = {}, recordings = {}, home = null;
const state = {
  phase: 'scan',                  // scan | gallery | in
  scan: 'painting',               // what the scanner is looking for: a whole painting, or one thing in it (item)
  tab: 'soundscape',              // soundscape | collection
  hold: false,                    // someone else's soundscape, from the collection, is paused
  pick: null,                     // the soundscape last chosen in the collection
  view: 'world',                  // which of the painting's 3D pictures is wanted
  mixes: {},                      // painting -> element -> { pick: 0-2 (which of its three sounds), gain, added, paused, span }
  mix: {},                        // the same for the painting being visited
  names: {},                      // painting -> the name the visitor gave their soundscape
  preview: 0,                     // the sound being tried out in the panel
  speaking: false,                // the panel is showing "Your sound"
  focus: { element: null, amount: 0 },
  alone: null,                    // the element being visited: its panel is open
  timeline: false,                // the timeline is open in place of the list
  song: 'mine',                   // what is playing: 'mine' or a collection entry's id
  songs: [],
  hover: null,
  crank: load('sc.crank', true),  // the hand crank plays what is heard (once a Crank Box has been heard)
  wind: load('sc.wind2', false),    // the world's own movement (the sky in the wind): on, or held still
};
// Nothing of a soundscape is kept from one visit to the next: on stepping in, it is always the whole piece, playing.
for (const w of Object.values(WORKS)) {
  state.mixes[w.key] = {};
  for (const e of w.listed) state.mixes[w.key][e] = { pick: 0, gain: 0.8, added: true, paused: false, span: [0, 1] };
}
for (const key of ['sc.mix2', 'sc.pool']) localStorage.removeItem(key); // what earlier versions kept
// Point the short names at a painting.
function use(key) {
  work = WORKS[key];
  set = sets[key] ?? null;
  VOICES = work.voices; ELEMENTS = work.listed; HOT = work.hot;
  stages = set?.stages ?? {};
  recordings = (recs[key] ??= {});
  home = set?.home ?? null;
  state.mix = state.mixes[key];
  state.songs = set?.songs ?? [];
}
use('starry-night');

const id = (element) => `${work.ns}.${element}`;
const short = (e) => SOUNDS[id(e)].label.replace(/^(The|A) /, '').toLowerCase();
const voiceOf = (e, w = work) => w.voices[e]?.[state.mixes[w.key][e]?.pick ?? 0] ?? { v: 0, draw: 'wave', name: e };
// The soundscape starts as the whole of the composed piece, one sound for each thing
// in the painting. Sounds can be swapped, paused, turned down or taken out.
const member = (e, pick = state.mix[e].pick) => ({ sound: id(e), variant: VOICES[e][pick].v, gain: state.mix[e].gain, from: state.mix[e].span[0], to: state.mix[e].span[1], muted: false, solo: false });
const added = () => ELEMENTS.filter((e) => state.mix[e].added);
// The band as the audio code wants it. (Things heard in the music that have no sounds to choose from simply play.)
const members = () => work.elements.map((e) => (state.mix[e] ? { ...member(e), muted: !state.mix[e].added || state.mix[e].paused } : { sound: id(e), variant: 0, gain: 0.8, from: 0, to: 1, muted: false, solo: false }));

// The sound being tried out in the panel. It is played apart from the soundscape, which
// waits while a thing is visited, so nothing there (a pause, a place on the timeline) touches it. Nothing is heard while "Your sound" is open.
function hearPreview() {
  const e = state.alone;
  if (e && !state.speaking) {
    scape.set([{ sound: id(e), variant: VOICES[e][state.preview].v, gain: 0.8, muted: false }], { close: true });
    scape.start();
  } else if (scape.on) scape.stop();
}
const voicing = (players) => Object.fromEntries(players.map((p) => [p.sound.split('.')[1], p.variant]));
const stage = () => stages[kindShown()];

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
  for (const key of PRIORITY) {
    const s = prepare(key);
    await s.ready;
    if (s.home) await player.load(s.home.id).catch(() => {});
  }
}
// The paintings that must open at once: their pictures, models and music are fetched as the page opens,
// before anyone asks for them.
const PRIORITY = ['starry-night', 'the-dream'];

const GAP = 400; // milliseconds for one soundscape to fade away before the next is heard
let quiet = 0; // until when nothing plays, after a change of soundscape
async function playSong(songId) {
  // The one that was playing fades away at once, and is gone by the time the next is heard.
  if (state.song !== songId) { quiet = performance.now() + GAP; player.halt(GAP / 5000); }
  state.song = songId;
  renderSongs();
  if (!home) return renderTimeline();   // a painting with no composed music: its sounds play together (see frame)
  const song = songId === 'mine' ? { base: home.id, players: members() } : state.songs.find((s) => s.id === songId);
  await player.load(song.base);
  await player.voices(song.base, voicing(song.players));
  if (state.song !== songId) return;
  player.use(song.base);
  player.setMix(song.players, true);
  renderTimeline();
}
// After a change to my own mix.
function mixChanged() {
  renderRows();
  if (!home) { if (!state.alone && scape.on) scape.set(members()); return; }
  if (state.song === 'mine') {
    player.setMix(members(), true);
    // A sound swapped for another has a new outline to draw.
    player.voices(home.id, voicing(members()))?.then((changed) => { if (changed) renderTimeline(); });
  }
}

// ---------- stepping in, and hearing one thing alone ----------

function setFocus(element, amount) {
  state.focus = { element, amount: clamp(amount) };
  for (const s of Object.values(stages)) s?.focus(id(element), state.focus.amount);
  if (state.focus.amount >= NEAR && state.alone !== element) hearAlone(element);
  else if (state.focus.amount <= FAR && state.alone) hearAll();
  if (state.focus.amount > 0.05 && !prompting) coach('');
}
// A scroll: positive steps in, negative steps back.
function crank(step) {
  if (state.phase !== 'in' || state.tab !== 'soundscape') return;
  setFocus(state.focus.amount > 0.02 ? state.focus.element : state.hover ?? work.crank, state.focus.amount + step);
}
function hearAlone(element) {
  endVoice();
  state.alone = element;
  state.preview = state.mix[element]?.pick ?? 0;
  if (home && state.song === 'mine') player.setMix(members(), true);
  renderPanel();
  $('#panel').classList.add('on');
}
function hearAll() {
  endVoice();
  state.alone = null;
  hearPreview();
  $('#panel').classList.remove('on');
  if (prompting) { prompting = false; coach(''); }
  if (home && state.song === 'mine') {
    player.setMix(members(), true);
    player.voices(home.id, voicing(members()));
  }
}
function stepBack() { if (state.focus.element) setFocus(state.focus.element, 0); }

// ---------- the panel for one thing: its sounds, your voice, and the soundscape so far ----------

const MIC = '<svg viewBox="0 0 16 16" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5"/><path d="M3 7.5a5 5 0 0010 0M8 12.5v2M5.5 14.5h5"/></svg>';
const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const ICONS = {
  wave: '<path d="M2 9c2-5 5-5 7 0s5 5 7 0"/>',
  line: '<path d="M3 9h12" stroke-width="2.6"/>',
  dots: dot(3.5, 6, 1.7) + dot(9, 3.5, 1.7) + dot(7, 11, 2) + dot(13.5, 9.5, 3),
  rings: dot(9, 9, 1.6) + '<circle cx="9" cy="9" r="4.2"/><circle cx="9" cy="9" r="7.2" opacity="0.55"/>',
  voice: '<rect x="6.5" y="2" width="5" height="9" rx="2.5"/><path d="M4 8.5a5 5 0 0010 0M9 13.5V16"/>',
};
const icon = (kind) => `<svg class="kind" viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${ICONS[kind]}</svg>`;

function renderPanel() {
  const e = state.alone;
  if (!e) return;
  $('#title').textContent = SOUNDS[id(e)].label;
  $('#options').innerHTML = VOICES[e].map((voice, i) => `
    <button class="opt ${!state.speaking && i === state.preview ? 'on' : ''}" data-pick="${i}" title="${esc(voice.about)}">
      <canvas class="viz" data-draw="${voice.draw}" width="104" height="72"></canvas>
      <b>${esc(voice.name)}</b>
    </button>`).join('') + `
    <button class="opt own ${state.speaking ? 'on' : ''}" data-own aria-pressed="${state.speaking}">${MIC}<b>Your sound</b></button>`;
  $('#panel').classList.toggle('speaking', state.speaking);
  const have = state.mix[e].added && state.mix[e].pick === state.preview;
  $('#record').hidden = !home;   // a recording loops with the composed piece; a painting without one has nowhere to put it
  $('#add').textContent = have ? 'Added to soundscape' : 'Add to soundscape';
  $('#add').disabled = have;
  renderRows();
  hearPreview();
  drawPictures(0, 0);
}
// Everything in the soundscape: the sounds added, then the visitor's own recordings.
// `t` holds each one's settings: { gain, paused, span: [from, to] of the loop }.
// The newest is first: `at` is when each was added (the piece's own sounds, there from the start, keep their order).
const tracks = () => [
  ...added().map((e) => ({ key: e, kind: voiceOf(e).draw, name: voiceOf(e).name, t: state.mix[e] })),
  ...Object.entries(recordings).map(([e, r]) => ({ key: `own:${e}`, kind: 'voice', name: `Your ${short(e)}`, t: r })),
].sort((a, b) => (b.t.at ?? 0) - (a.t.at ?? 0));
// The one button for everything shows "playing" while any sound is.
const allPaused = () => tracks().every((x) => x.t.paused);
// In the collection the timeline is someone's finished soundscape: to look at, not to change.
const fixed = () => state.tab === 'collection';
const songNow = () => state.songs.find((x) => x.id === state.song);
// What the timeline shows: my own sounds, or the sounds of the soundscape playing from the collection.
const lanes = () => (state.song === 'mine' || !songNow() ? tracks() : songNow().players.filter((p) => !p.muted).map((p) => {
  const e = p.sound.split('.')[1], voice = VOICES[e]?.find((v) => v.v === p.variant) ?? VOICES[e]?.[0] ?? { draw: 'wave', name: e };
  return { key: e, kind: voice.draw, name: voice.name, t: { paused: false, span: [p.from ?? 0, p.to ?? 1] } };
}));
// Whether what is playing has been paused, and the one button that says so, wherever it is shown.
const stopped = () => (state.song === 'mine' ? allPaused() : state.hold);
function togglePlay() {
  if (state.song === 'mine') return setPaused(!allPaused());
  state.hold = !state.hold;
  renderSongs();
}
const playButton = (name, t) => `<button class="play ${t.paused ? 'paused' : ''}" title="${t.paused ? 'Play' : 'Pause'}" aria-label="${t.paused ? 'Play' : 'Pause'} ${esc(name)}"></button>`;
// A sound's picture and name: pressing it goes to that thing in the painting, if it has a hotspot.
const goButton = (key, kind, name, also = '') => `<button class="go ${also}" ${HOT.includes(key.replace('own:', '')) ? `title="Go to the ${short(key.replace('own:', ''))}"` : 'disabled'}>${icon(kind)}<span>${esc(name)}</span></button>`;
function renderRows() {
  const list = tracks();
  $('#rows').innerHTML = list.map(({ key, kind, name, t }) => `
    <div class="row" data-key="${key}">
      ${playButton(name, t)}
      ${goButton(key, kind, name)}
      <input type="range" min="0" max="1" step="0.01" value="${t.gain}" style="--fill: ${t.gain * 100}%" aria-label="Volume of ${esc(name)}" />
      <button class="remove" title="Remove" aria-label="Remove ${esc(name)}">&times;</button>
    </div>`).join('') || '<p class="quiet">Nothing added yet.</p>';
  $('#count').textContent = `${list.length} sound${list.length === 1 ? '' : 's'}`;
  $('#collect').disabled = !list.length;
  renderSongs();
  renderTimeline();
}
// The one button: pause every sound, or play them all.
function setPaused(paused) {
  for (const { t } of tracks()) t.paused = paused;
  mixChanged();
  renderPanel();
}
$('#options').addEventListener('click', (ev) => {
  const button = ev.target.closest('.opt');
  if (!button || !state.alone) return;
  if (button.dataset.pick === undefined) {
    // "Your sound" opens, and a second press goes back.
    if (state.speaking) endVoice(); else state.speaking = true;
  } else {
    endVoice();
    state.preview = Number(button.dataset.pick);
  }
  renderPanel();
});
$('#close').addEventListener('click', stepBack);
$('#add').addEventListener('click', () => {
  if (!state.alone) return;
  Object.assign(state.mix[state.alone], { pick: state.preview, added: true, paused: false, at: Date.now() });
  mixChanged();
  renderPanel();
  fold(false); // open the list, so the sound is seen arriving in it
});
const trackOf = (key) => (key.startsWith('own:') ? recordings[key.slice(4)] : state.mix[key]);
function onTrackClick(ev) {
  const key = ev.target.closest('[data-key]')?.dataset.key, button = ev.target.closest('button');
  if (!key || !button) return;
  // Its name: go to that thing in the painting. From the collection that is only a look: step in, or back out again.
  if (button.classList.contains('go') && fixed()) {
    const e = key.replace('own:', ''), there = state.focus.element === e && state.focus.amount > 0.5;
    state.focus = { element: e, amount: there ? 0 : 1 };
    for (const st of Object.values(stages)) st?.focus(id(e), state.focus.amount);
    return;
  }
  if (fixed()) return;
  if (button.classList.contains('go')) return setFocus(key.replace('own:', ''), 1);
  if (button.classList.contains('remove')) {
    if (key.startsWith('own:')) { silence(key.slice(4)); delete recordings[key.slice(4)]; }
    else state.mix[key].added = false;
  } else trackOf(key).paused = !trackOf(key).paused;
  mixChanged();
  renderPanel();
}
$('#rows').addEventListener('click', onTrackClick);
$('#laneRows').addEventListener('click', onTrackClick);
$('#rows').addEventListener('input', (ev) => {
  const key = ev.target.closest('.row')?.dataset.key;
  if (!key) return;
  trackOf(key).gain = Number(ev.target.value);
  ev.target.style.setProperty('--fill', `${ev.target.value * 100}%`);
  mixChanged();
});
document.querySelectorAll('.all').forEach((b) => b.addEventListener('click', togglePlay));
// Fold the list away to leave just the bar, or bring it back.
function fold(folded) {
  $('#mine').classList.toggle('folded', folded);
  $('#fold').setAttribute('aria-expanded', !folded);
}
$('#fold').addEventListener('click', (ev) => { ev.stopPropagation(); fold(!$('#mine').classList.contains('folded')); });
// The whole bar opens and closes it (all but the pause button).
// A click on the name waits a moment first, in case it is the first of two: a double click renames the soundscape.
let nameClick;
$('#master').addEventListener('click', (ev) => {
  if (ev.target.closest('button') || $('#name').isContentEditable) return;
  const toggle = () => fold(!$('#mine').classList.contains('folded'));
  clearTimeout(nameClick);
  if (ev.target.id === 'name') nameClick = setTimeout(toggle, 280); else toggle();
});
// Renaming: Enter or a click elsewhere keeps the new name, Escape puts the old one back.
$('#name').addEventListener('dblclick', () => {
  clearTimeout(nameClick);
  const el = $('#name'), was = el.textContent;
  if (el.isContentEditable) return;
  el.contentEditable = 'plaintext-only';
  el.focus();
  getSelection().selectAllChildren(el);
  const done = (keep) => {
    el.removeEventListener('keydown', key);
    el.removeEventListener('blur', blur);
    el.removeAttribute('contenteditable');
    el.textContent = state.names[work.key] = (keep && el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)) || was;
    el.scrollLeft = 0;
  };
  const key = (ev) => {
    ev.stopPropagation(); // typing is not walking
    if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); done(ev.key === 'Enter'); }
  };
  const blur = () => done(true);
  el.addEventListener('keydown', key);
  el.addEventListener('blur', blur);
});
// So does the open list's own title (all but its timeline button).
$('#list .mine').addEventListener('click', (ev) => { if (!ev.target.closest('button')) fold(true); });
// Looking or walking around the painting: leave the thing being visited, and fold the list out of the way.
function roam() {
  if (state.phase !== 'in') return;
  if (state.focus.amount > 0.02) stepBack();
  tuck();
}
// Fold away whichever list is open, to leave the painting clear.
function tuck() {
  if (state.tab === 'collection') foldSongs(true);
  else if (!$('#mine').classList.contains('folded')) fold(true);
}

// ---------- the timeline: when in the loop each sound plays ----------

const SHORTEST = 5; // seconds: a bar cannot be made shorter than this
const loopSeconds = () => player.track?.seconds ?? home?.seconds ?? 60;
const clock = (seconds) => { const r = Math.round(seconds); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
// Which of the bottom panels is showing: the list, the timeline, or (in the collection) neither.
function showPanels() {
  const inside = state.phase === 'in', mine = inside && state.tab === 'soundscape', theirs = inside && state.tab === 'collection';
  $('#mine').classList.toggle('on', mine && !state.timeline);
  $('#open-timeline').hidden = !home;   // the timeline is of the composed piece
  $('#collection').classList.toggle('on', theirs && !state.timeline);
  placeCoach();
  $('#timeline').classList.toggle('on', inside && state.timeline);
  $('#timeline').classList.toggle('fixed', fixed());
  renderTimeline();
}
// The outline of a sound across the whole loop, as loudness 0 to 1 in `bins` steps.
function outline(key, bins) {
  const out = new Float32Array(bins);
  if (key.startsWith('own:')) {
    // A recording: it repeats for as long as the loop runs.
    const b = recordings[key.slice(4)]?.buffer;
    if (!b) return out;
    const d = b.getChannelData(0), per = (loopSeconds() / bins) * b.sampleRate;
    for (let i = 0; i < bins; i++) {
      const start = Math.floor(i * per) % d.length, end = Math.min(d.length, start + Math.max(1, Math.floor(per)));
      for (let k = start; k < end; k += 32) out[i] = Math.max(out[i], Math.abs(d[k]));
    }
  } else {
    // A part of the composed piece: its recordings, the louder of them at each moment.
    for (const st of ((player.track ?? player.loaded.get(home?.id))?.stems ?? []).filter((x) => x.element === key)) {
      const span = (loopSeconds() / st.buffer.duration) * st.peaks.length;
      for (let i = 0; i < bins; i++) out[i] = Math.max(out[i], st.peaks[Math.min(st.peaks.length - 1, Math.floor((i / bins) * span))]);
    }
  }
  const top = Math.max(...out) || 1;
  return out.map((x) => x / top);
}
// Draw that outline as thin upright strokes, the full width of the lane. Each bar shows the stretch of it it covers.
function drawWave(canvas, key, width) {
  const k = Math.min(2, devicePixelRatio || 1), h = canvas.parentElement.clientHeight || 32, step = 3, n = Math.max(1, Math.floor(width / step));
  canvas.width = Math.round(width * k);
  canvas.height = Math.round(h * k);
  canvas.style.width = `${width}px`;
  const g = canvas.getContext('2d'), wave = outline(key, n);
  g.scale(k, k);
  g.fillStyle = 'rgba(29, 43, 82, 0.72)';
  for (let i = 0; i < n; i++) {
    const tall = Math.max(1.5, Math.sqrt(wave[i]) * (h - 8));
    g.fillRect(i * step, (h - tall) / 2, 1.6, tall);
  }
}
function placeBar(bar, [from, to]) {
  bar.style.left = `${from * 100}%`;
  bar.style.width = `${(to - from) * 100}%`;
  // The sound wave stays where it is in time while the bar moves over it.
  bar.querySelector('canvas').style.left = `${-from * bar.parentElement.clientWidth}px`;
  bar.querySelector('b').textContent = clock((to - from) * loopSeconds());
}
function renderTimeline() {
  if (!state.timeline || drag) return;
  const total = loopSeconds();
  $('#loop').textContent = `${clock(total)} loop`;
  $('#ruler').innerHTML = [0, 0.25, 0.5, 0.75, 1].map((u) => `<span style="left: ${u * 100}%">${clock(u * total)}</span>`).join('');
  const list = lanes(), still = fixed();
  $('#tl-title').textContent = still ? (state.song === 'mine' ? 'Your soundscape' : songNow()?.title ?? 'Timeline') : 'Timeline';
  $('#tl-tip').textContent = still ? 'Press a sound to see where it was found.' : 'Drag a bar to delay it. Drag an edge to shorten it.';
  $('#laneRows').innerHTML = list.map(({ key, kind, name, t }, i) => `
    <div class="lane ${t.paused ? 'off' : ''}" data-key="${key}" style="--i: ${i}">
      ${still ? '<span></span>' : playButton(name, t)}
      ${goButton(key, kind, name, 'name')}
      <div class="track"><div class="clip"><canvas class="wave" aria-hidden="true"></canvas><i class="edge" data-edge="from"></i><b></b><i class="edge" data-edge="to"></i></div></div>
    </div>`).join('') || '<p class="quiet">Nothing added yet.</p>';
  document.querySelectorAll('#laneRows .lane').forEach((lane, i) => {
    drawWave(lane.querySelector('.wave'), lane.dataset.key, lane.querySelector('.track').clientWidth);
    placeBar(lane.querySelector('.clip'), (list[i].t.span ??= [0, 1]));
  });
}
// The timeline grows out of the "Your soundscape" panel and shrinks back into it:
// it is cut to that panel's outline at one end of the move and whole at the other.
const stillness = matchMedia('(prefers-reduced-motion: reduce)');
let opening, moving, fading;
function morph(open) {
  fading?.cancel();
  moving?.cancel();
  fading = null;
  if (stillness.matches) return (moving = null);
  const m = $(fixed() ? '#collection' : '#mine').getBoundingClientRect(), t = $('#timeline').getBoundingClientRect();
  const small = `inset(${m.top - t.top}px ${t.right - m.right}px ${t.bottom - m.bottom}px ${m.left - t.left}px round 22px)`;
  const whole = 'inset(-40px -40px -40px -40px round 22px)'; // wide of the edges, so its shadow shows
  return (moving = $('#timeline').animate({ clipPath: open ? [small, whole] : [whole, small] }, { duration: open ? 520 : 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: open ? 'none' : 'forwards' }));
}
addEventListener('resize', () => renderTimeline());
for (const b of [$('#open-timeline'), $('#view-timeline')]) b.addEventListener('click', () => {
  state.timeline = true;
  // Its contents fade in, the lanes rise and the bars draw out only on opening, not each time they are redrawn.
  $('#timeline').classList.remove('closing');
  $('#timeline').classList.add('opening');
  clearTimeout(opening);
  opening = setTimeout(() => $('#timeline').classList.remove('opening'), 1300);
  showPanels();
  morph(true);
});
$('#close-timeline').addEventListener('click', () => {
  state.timeline = false;
  clearTimeout(opening);
  $('#timeline').classList.remove('opening');
  $('#timeline').classList.add('closing'); // stays in view while it shrinks, with the panel back underneath
  // It shrinks back into the open list, which is unfolded at once, before the panel is measured.
  const panel = $(fixed() ? '#collection' : '#mine');
  panel.classList.add('instant');
  if (fixed()) foldSongs(false); else fold(false);
  showPanels();
  panel.getBoundingClientRect();
  panel.classList.remove('instant');
  const done = () => $('#timeline').classList.remove('closing');
  const move = morph(false);
  if (!move) return done();
  // Over the last part of the move it fades away, leaving the panel that was underneath.
  fading = $('#timeline').animate({ opacity: [1, 1, 0], offset: [0, 0.45, 1] }, { duration: 420, fill: 'forwards' });
  move.onfinish = done;
});

// The yellow marker can be dragged along the loop, and a press on the times above it jumps there.
// The sound waits while it is held and goes on from wherever it is let go.
let scrub = null;
function scrubTo(ev) {
  const box = $('#lanes .over').getBoundingClientRect();
  player.seek(clamp((ev.clientX - box.left) / box.width) * loopSeconds());
  $('#playhead').style.left = `${(player.time / loopSeconds()) * 100}%`;
}
for (const el of [$('#playhead'), $('#ruler')]) {
  el.addEventListener('pointerdown', (ev) => {
    if (!player.track) return;
    scrub = el;
    el.setPointerCapture(ev.pointerId);
    $('#playhead').classList.add('held');
    scrubTo(ev);
    ev.preventDefault();
  });
  el.addEventListener('pointermove', (ev) => { if (scrub === el) scrubTo(ev); });
  const letGo = () => { if (scrub === el) { scrub = null; $('#playhead').classList.remove('held'); } };
  el.addEventListener('pointerup', letGo);
  el.addEventListener('pointercancel', letGo);
}

// Dragging a bar moves it along the loop; dragging one of its edges shortens or lengthens it.
let drag = null;
$('#laneRows').addEventListener('pointerdown', (ev) => {
  const bar = ev.target.closest('.clip');
  if (!bar || fixed()) return;
  const t = trackOf(bar.closest('.lane').dataset.key);
  drag = { bar, t, edge: ev.target.dataset.edge ?? null, x: ev.clientX, span: [...t.span], width: bar.parentElement.clientWidth };
  bar.setPointerCapture(ev.pointerId);
  bar.classList.add('held');
  bar.classList.toggle('sizing', !!drag.edge);
  ev.preventDefault();
});
$('#laneRows').addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const d = (ev.clientX - drag.x) / drag.width, [from, to] = drag.span, least = Math.min(1, SHORTEST / loopSeconds());
  if (drag.edge === 'from') drag.t.span = [clamp(from + d, 0, to - least), to];
  else if (drag.edge === 'to') drag.t.span = [from, clamp(to + d, from + least, 1)];
  else { const start = clamp(from + d, 0, 1 - (to - from)); drag.t.span = [start, start + (to - from)]; }
  placeBar(drag.bar, drag.t.span);
  if (state.song === 'mine') player.setMix(members(), true);
});
const drop = () => {
  if (!drag) return;
  drag.bar.classList.remove('held', 'sizing');
  drag = null;
  mixChanged();
};
$('#laneRows').addEventListener('pointerup', drop);
$('#laneRows').addEventListener('pointercancel', drop);

// ---------- your voice: record up to ten seconds, which then loops in the soundscape ----------

// recordings: element -> { buffer, gain, paused, source, amp }. Kept until the page is closed.
let tape = null;         // the recording in progress

async function startVoice() {
  const element = state.alone;
  if (tape || !element) return;
  const mine = (tape = { element, chunks: [] });
  try {
    await wake();
    mine.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    if (tape === mine) tape = null;
    return toast('The microphone could not be opened.');
  }
  // Closed while the browser was still asking for the microphone.
  if (tape !== mine) return mine.stream.getTracks().forEach((t) => t.stop());
  // Three, two, one: time to draw breath. Leaving "Your sound" meanwhile calls it off.
  // The count is shown in the button that was pressed.
  for (const n of [3, 2, 1]) {
    $('#record-label').textContent = `Recording in ${n}`;
    await wait(1000);
    if (tape !== mine) return;
  }
  $('#record-label').textContent = 'Record a sound';
  mine.input = engine.ctx.createMediaStreamSource(mine.stream);
  mine.meter = engine.ctx.createAnalyser();
  mine.meter.fftSize = 512;
  mine.input.connect(mine.meter);
  mine.data = new Float32Array(mine.meter.fftSize);
  mine.bars = [];
  mine.recorder = new MediaRecorder(mine.stream);
  mine.recorder.ondataavailable = (ev) => mine.chunks.push(ev.data);
  mine.recorder.onstop = () => keepVoice(mine);
  mine.recorder.start();
  mine.at = performance.now();
  mine.timer = setTimeout(finishVoice, LONGEST * 1000);
  $('#panel').classList.add('recording');
  drawTape();
}
function release(t) {
  clearTimeout(t.timer);
  t.input?.disconnect();
  t.stream?.getTracks().forEach((track) => track.stop());
  $('#panel').classList.remove('recording');
  $('#record-label').textContent = 'Record a sound';
}
// The stop button, or ten seconds up: keep what was recorded.
function finishVoice() {
  if (tape?.recorder?.state === 'recording') tape.recorder.stop();
}
async function keepVoice(mine) {
  if (tape !== mine) return;
  tape = null;
  release(mine);
  try {
    const buffer = await engine.ctx.decodeAudioData(await new Blob(mine.chunks, { type: mine.recorder.mimeType }).arrayBuffer());
    silence(mine.element);
    recordings[mine.element] = { buffer, gain: 0.8, paused: false, span: [0, 1], at: Date.now() };
    fold(false); // open the list, so the new sound is seen arriving in it
  } catch { toast('That recording did not work. Try again.'); }
  state.speaking = false;
  mixChanged();
  renderPanel();
}
// Leave "Your sound", throwing away anything half recorded.
function endVoice() {
  state.speaking = false;
  const mine = tape;
  if (!mine) return;
  tape = null;
  release(mine);
  if (mine.recorder?.state === 'recording') mine.recorder.stop();
}
$('#record').addEventListener('click', startVoice);
$('#stop').addEventListener('click', finishVoice);

function silence(element) {
  const r = recordings[element];
  if (!r?.source) return;
  r.source.stop();
  r.source = r.amp = null;
}
// Called every frame: start, stop and level the recordings in the soundscape.
function playVoices() {
  const open = engine.ready && state.phase === 'in' && state.tab === 'soundscape' && state.song === 'mine' && !state.alone;
  for (const [element, r] of Object.entries(recordings)) {
    if (!open || r.paused) { silence(element); continue; }
    if (!r.source) {
      r.source = engine.ctx.createBufferSource();
      r.source.buffer = r.buffer;
      r.source.loop = true;
      r.amp = engine.ctx.createGain();
      r.amp.gain.value = 0;
      r.source.connect(r.amp).connect(engine.out);
      r.source.start();
    }
    const u = player.track ? player.time / player.track.seconds : 0, within = u >= r.span[0] && u <= r.span[1];
    r.amp.gain.setTargetAtTime(within ? r.gain / 0.8 : 0, engine.ctx.currentTime, 0.2);
  }
}

// The moving bars and the clock while recording.
function drawTape() {
  if (!tape?.recorder) return;
  const seconds = Math.min(LONGEST, (performance.now() - tape.at) / 1000);
  tape.meter.getFloatTimeDomainData(tape.data);
  let peak = 0;
  for (const x of tape.data) peak = Math.max(peak, Math.abs(x));
  const c = $('#wave'), g = c.getContext('2d'), n = 15, gap = c.width / n;
  // One new bar every tenth of a second; the empty places show as dots.
  if (seconds * 10 >= tape.bars.length) tape.bars.push(peak);
  const shown = tape.bars.slice(-(n - 4));
  g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  for (let i = 0; i < n; i++) {
    const loud = shown[i], tall = loud === undefined ? 10 : 18 + Math.min(1, loud * 3) * (c.height - 18);
    g.globalAlpha = loud === undefined ? 0.45 : 1;
    g.beginPath();
    g.roundRect(i * gap + (gap - 10) / 2, (c.height - tall) / 2, 10, tall, 5);
    g.fill();
  }
  g.globalAlpha = 1;
  $('#elapsed').textContent = `0:${String(Math.floor(seconds)).padStart(2, '0')}`;
  $('#progress').style.width = `${(seconds / LONGEST) * 100}%`;
  requestAnimationFrame(drawTape);
}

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
  document.querySelectorAll('#options .opt[data-pick]').forEach((opt) => {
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
  s.home = tracks.find((t) => t.default) ?? null;
  s.songs = [];
  if (!s.home) return;
  const everyone = w.elements.map((e) => ({ sound: `${w.ns}.${e}`, variant: w.voices[e]?.[0].v ?? 0, gain: 0.8, muted: false, solo: false }));
  // A few more, made from the piece's own recordings: which sound each thing makes, how loud, and when in the loop.
  const made = (idOf, title, parts) => ({
    id: idOf, title, base: s.home.id,
    players: Object.entries(parts).map(([e, [pick, gain = 0.8, from = 0, to = 1]]) => ({ sound: `${w.ns}.${e}`, variant: w.voices[e][pick].v, gain, from, to, muted: false, solo: false })),
  });
  const more = w.key !== 'starry-night' ? [] : [
    made('made-bells', 'Bells at midnight', { steeple: [2, 0.9], stars: [2, 0.7, 0.15, 1], moon: [2, 0.6], village: [0, 0.5, 0.5, 0.9] }),
    made('made-storm', 'Storm over Saint-Rémy', { sky: [1, 0.9], cypress: [2, 0.8, 0, 0.75], village: [1, 0.6, 0.3, 0.8], steeple: [1, 0.5, 0.55, 1] }),
    made('made-quiet', 'Quiet hours', { moon: [1, 0.8], stars: [1, 0.6, 0.2, 0.9], cypress: [1, 0.5, 0.4, 1] }),
  ];
  // The ones added here come first, the newest at the top; then the ones the painting came with.
  s.songs = [
    ...pool.filter((t) => t.work === w.key).map((t, i) => ({
      id: `pool-${i}`, title: t.title, maker: t.maker, base: t.base ?? s.home.id,
      players: t.players.map((p) => ({ variant: 0, gain: 0.8, muted: false, solo: false, ...p })),
    })).reverse(),
    ...more,
    ...tracks.filter((t) => !t.default).map((t) => ({ id: t.id, title: t.title, maker: t.maker, base: t.id, players: everyone })),
  ];
  if (s === set) { state.songs = s.songs; renderSongs(); }
}

// The collection: everyone's soundscapes. Under the list, the one that is playing.
const sounds = (n) => `${n} sound${n === 1 ? '' : 's'}`;
function renderSongs() {
  // The row last chosen stays chosen, playing or not. Only the one that is playing shows a pause button.
  state.pick = state.songs.some((s) => s.id === state.pick) ? state.pick : state.songs[0]?.id;
  $('#songs').innerHTML = state.songs.map((s) => `
    <div class="song ${s.id === state.pick ? 'on' : ''}" data-song="${s.id}">
      ${playButton(s.title, { paused: !(s.id === state.song && !state.hold) })}
      <button class="pick"><span>${esc(s.title)}</span><small>${sounds(s.players.filter((p) => !p.muted).length)}</small></button>
    </div>`).join('');
  for (const b of document.querySelectorAll('.all')) b.classList.toggle('paused', stopped());
}
// A press on a row, or on its button, plays that one and stops any other. The button of the one playing pauses it.
$('#songs').addEventListener('click', (ev) => {
  const song = ev.target.closest('[data-song]')?.dataset.song;
  if (!song) return;
  const playing = song === state.song && !state.hold;
  state.pick = song;
  state.hold = playing && !!ev.target.closest('.play');
  if (song !== state.song) playSong(song); else renderSongs();
});
// It folds like "Your soundscape": a press on its title, leaving the title alone.
function foldSongs(folded) {
  $('#collection').classList.toggle('folded', folded);
  $('#songs-fold').setAttribute('aria-expanded', !folded);
}
$('#songs-fold').addEventListener('click', (ev) => { ev.stopPropagation(); foldSongs(!$('#collection').classList.contains('folded')); });
$('#collection .songs-head').addEventListener('click', (ev) => { if (!ev.target.closest('button')) foldSongs(!$('#collection').classList.contains('folded')); });
// The bar at the top of the collection: dragged up, the list grows taller, as far as the header or the end of the list; down, shorter.
// It never goes shorter than the list is when the tab is first opened.
let sizing = null, songsLeast = null;
$('#songs-grip').addEventListener('pointerdown', (ev) => {
  const list = $('#songs'), panel = $('#collection').getBoundingClientRect(), under = $('header').getBoundingClientRect().bottom;
  if (!$('#collection').style.getPropertyValue('--songs-height')) songsLeast = list.clientHeight; // not yet dragged: this is its own size
  sizing = { y: ev.clientY, height: list.clientHeight, most: Math.min(list.scrollHeight, list.clientHeight + Math.max(0, panel.top - under)) };
  ev.currentTarget.setPointerCapture(ev.pointerId);
  ev.currentTarget.classList.add('held');
  ev.preventDefault();
});
$('#songs-grip').addEventListener('pointermove', (ev) => {
  if (sizing) $('#collection').style.setProperty('--songs-height', `${clamp(sizing.height + sizing.y - ev.clientY, Math.min(songsLeast ?? 0, sizing.most), Math.max(songsLeast ?? 0, sizing.most))}px`);
});
for (const type of ['pointerup', 'pointercancel']) $('#songs-grip').addEventListener(type, (ev) => { sizing = null; ev.currentTarget.classList.remove('held'); });

async function share() {
  if (!home) return;
  pool.push({ work: work.key, title: state.names[work.key] ?? `${work.art.short.replace(/^The /, '')}, take ${pool.filter((t) => t.work === work.key).length + 1}`, maker: 'added by you just now', base: home.id, players: added().filter((e) => !state.mix[e].paused).map((e) => member(e)).map(({ sound, variant, gain, from, to }) => ({ sound, variant, gain, from, to })) });
  await buildSongs(set);
  toast('Your soundscape is in the collection.');
}
$('#collect').addEventListener('click', () => share());


// Changing tabs, one panel becomes the other: they share a corner, so the first's outline slides to the
// second's height while what was in it fades out and what is in the second fades in.
let swapping = [];
function swapPanels(from, to) {
  swapping.forEach((a) => a.cancel());
  swapping = [];
  if (stillness.matches || !from || !to || from === to) return;
  const f = from.getBoundingClientRect(), t = to.getBoundingClientRect();
  if (!f.height || !t.height) return;
  const cut = (top) => `inset(${top}px -40px -40px -40px round 22px)`; // wide of the other edges, so its shadow shows
  const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)', time = 380, grows = t.height >= f.height;
  const run = (el, frames, options) => swapping.push(el.animate(frames, { easing: ease, ...options }));
  const insides = (el, frames, options) => [...el.children].forEach((c) => run(c, frames, { easing: 'ease', ...options }));
  if (grows) {
    // The new one is there at once, cut down to the old one's outline, and opens out.
    run(from, { opacity: [0, 0] }, { duration: time });
    run(to, { opacity: [1, 1], clipPath: [cut(t.height - f.height), cut(-40)] }, { duration: time });
    insides(to, { opacity: [0, 1] }, { duration: time, delay: 60, fill: 'backwards' });
  } else {
    // The old one closes down to the new one's outline, and only then is the new one there.
    run(from, { opacity: [1, 1], clipPath: [cut(-40), cut(f.height - t.height)] }, { duration: time });
    insides(from, { opacity: [1, 0] }, { duration: time * 0.6, fill: 'forwards' });
    run(to, { opacity: [0, 0] }, { duration: time });
    insides(to, { opacity: [0, 1] }, { duration: 220, delay: time, fill: 'backwards' });
  }
}
function setTab(tab) {
  const panels = [$('#mine'), $('#collection')], from = panels.find((el) => el.classList.contains('on'));
  state.tab = tab;
  state.timeline = false; // each tab opens on its list
  $('#timeline').classList.remove('opening', 'closing');
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  // The two swap with no fade of their own: the move between them is drawn by swapPanels.
  panels.forEach((el) => el.classList.add('instant'));
  showPanels();
  swapPanels(from, panels.find((el) => el.classList.contains('on')));
  requestAnimationFrame(() => panels.forEach((el) => el.classList.remove('instant')));
  if (tab === 'collection') {
    stepBack();
    hearAll();
    coach('');
    // The visitor's own soundscape stops. The one last chosen here is still chosen, and waits, paused.
    state.hold = true;
    renderSongs();
    if (state.pick) playSong(state.pick);
  } else {
    stepBack(); // a look taken from someone's timeline ends with it
    // The collection's stops, and the visitor's own is back as it was left: playing, or paused.
    if (state.song !== 'mine') playSong('mine');
  }
}
$('#tabs').addEventListener('click', (ev) => { if (ev.target.dataset.tab) setTab(ev.target.dataset.tab); });

// ---------- the painting's 3D pictures ----------

const box = (key, kind) => { const b = document.createElement('div'); b.className = 'stagebox'; b.dataset.work = key; b.dataset.kind = kind; $('#stages').appendChild(b); return b; };
const onHover = (sound) => { const e = sound?.split('.')[1]; state.hover = HOT.includes(e) ? e : null; hint(state.hover && state.focus.amount < 0.02 ? SOUNDS[sound].label : ''); };
const stageOpts = (w) => ({
  // Only things with a hotspot can be visited, and only one at a time.
  onTap,
  clickable: (sound) => w.hot.includes(sound?.split('.')[1]) && !(w.scenery ?? []).includes(sound.split('.')[1]),
  onHover,
  onWheel: (dy) => { crank(-dy * 0.0016); tuck(); },
  onRoam: roam,
});
// The hotspots of a painting, as its flat 3D pictures want them: { sound: [across, down, reach] }.
const spotsOf = (w) => Object.fromEntries(w.hot.map((e) => [`${w.ns}.${e}`, [...w.dots[e], w.reach[e]]]));

// Make a painting's first 3D picture ready. (MoMA's own model, where there is one, is fetched separately.)
async function buildStages(s) {
  const w = WORKS[s.key], first = w.views[0].kind, sid = (e) => `${w.ns}.${e}`;
  if (first === 'world') {
    const world = new Stage(box(w.key, 'world'), stageOpts(w));
    if (await world.load(w.art.scene)) {
      world.placeDots(Object.fromEntries(w.hot.map((e) => [sid(e), w.dots[e]])), Object.fromEntries(Object.entries(w.anchors ?? {}).map(([e, rule]) => [sid(e), rule])));
      if (w.limits) world.setLimits({ keep: sid(w.limits.keep), near: sid(w.limits.near), top: w.limits.top, inset: () => $('#tabs').getBoundingClientRect().bottom });
      world.setMotion(state.wind, true);
      s.stages.world = world;
    } else world.dispose();
  } else if (first === 'canvas') {
    const canvas = new CanvasStage(box(w.key, 'canvas'), stageOpts(w));
    if (await canvas.load(w.canvas.map((u) => BASE + u))) {
      canvas.placeDots(spotsOf(w));
      s.stages.canvas = canvas;
    } else canvas.dispose();
  }
  // The original, where it is a model of this site's own, is made ready with the rest.
  // It does not hold up stepping in: it loads behind the first picture, and is there well before it is asked for.
  if (w.original === 'canvas' && first !== 'canvas') {
    const canvas = new CanvasStage(box(w.key, 'canvas'), stageOpts(w));
    s.original = canvas.load(w.canvas.map((u) => BASE + u)).then((ok) => {
      if (!ok) return canvas.dispose();
      canvas.placeDots(spotsOf(w));
      s.stages.canvas = canvas;
      if (s === set) { if (state.focus.element) canvas.focus(id(state.focus.element), state.focus.amount); showStage(); }
    });
  }
  if (!s.stages[first]) await flatFor(s);
}
// The painting as it hangs, with the same hotspots: what is shown when a 3D picture cannot be had.
async function flatFor(s) {
  if (s.stages.flat) return;
  const w = WORKS[s.key], [u0, v0, u1, v1] = w.art.flat.crop, flat = new FlatStage(box(w.key, 'flat'), stageOpts(w));
  await flat.load(w.art.flat, w.hot.map((e) => ({ ...SOUNDS[`${w.ns}.${e}`], rare: false, spots: [[u0 + w.dots[e][0] * (u1 - u0), v0 + w.dots[e][1] * (v1 - v0), 0.01]] })));
  s.stages.flat = flat;
}
// Get MoMA's own model ready. It streams from Sketchfab (its files cannot be kept on this site), so it is
// fetched ahead of time, out of sight, once the visitor is inside the painting.
function fetchMoma(s) {
  const w = WORKS[s.key];
  if (!w.sketchfab) return Promise.resolve(false);
  return (s.momaAsked ??= (async () => {
    const stageM = new MomaStage(box(w.key, 'moma'), { onTap, onRoam: roam, onHover });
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
// "See original" names the other view. A painting with no model of MoMA's has only the one.
function renderViews() {
  const moma = state.view !== work.views[0].kind;
  $('#original').hidden = !work.original;
  $('#original span').textContent = moma ? 'See walkthrough' : 'See original';
  $('#original .to-walk').toggleAttribute('hidden', !moma);
  $('#original .to-original').toggleAttribute('hidden', moma);
}
$('#original').addEventListener('click', () => setView(state.view === work.views[0].kind ? work.original : work.views[0].kind));
$('#rescan').addEventListener('click', () => toScan('item'));
// Which picture is on screen: the one wanted; while MoMA's model is on its way, the first one; failing those, the flat painting.
function kindShown() {
  const st = set?.stages ?? {}, first = work.views[0].kind;
  if (st[state.view]) return state.view;
  if (st[first] && !(state.view === 'moma' && set.noMoma)) return first;
  return st.flat ? 'flat' : null;
}
function showStage() {
  const kind = kindShown();
  document.querySelectorAll('.stagebox').forEach((b) => b.classList.toggle('active', b.dataset.work === work.key && b.dataset.kind === kind));
  document.body.classList.toggle('view-moma', kind === 'moma');
  // The movement switch belongs to a world that has movement of its own.
  const moves = kind === 'world' && !!work.motion && !!set.stages.world?.flow;
  document.body.classList.toggle('no-world', !moves);
  if (moves) $('#wind span').textContent = work.motion;
}
// The switch for the world's own movement (the sky in the wind). Off, it is the still painting.
function setWind(on, atOnce = false) {
  state.wind = on;
  save('sc.wind2', on);
  $('#wind').classList.toggle('on', on);
  $('#wind').setAttribute('aria-checked', String(on));
  for (const s of Object.values(sets)) s.stages.world?.setMotion(on, atOnce);
}
$('#wind').addEventListener('click', () => setWind(!state.wind));
setWind(state.wind, true);
// The switch for the hand crank. Off, a thing being heard alone starts playing by itself again.
function setCrank(on) {
  state.crank = on;
  save('sc.crank', on);
  $('#crank').classList.toggle('on', on);
  $('#crank').setAttribute('aria-checked', String(on));
  if (!on && state.phase === 'in' && state.alone && !state.speaking) scape.start();
  if (!on && prompting) { prompting = false; coach(''); }
}
$('#crank').addEventListener('click', () => setCrank(!state.crank));
setCrank(state.crank);

// While one thing is being visited, a click on it again, or anywhere else, goes back to the whole painting.
function onTap(sound) {
  const e = sound?.split('.')[1] ?? null;
  if (state.phase !== 'in' || state.tab !== 'soundscape') return;
  if (state.focus.amount > 0.02) stepBack();
  else if (HOT.includes(e)) setFocus(e, 1);
}


function hint(text) {
  $('#hint').textContent = text;
  $('#hint').classList.toggle('on', !!text);
}
$('#stages').addEventListener('pointermove', (ev) => { $('#hint').style.transform = `translate(${ev.clientX + 16}px, ${ev.clientY + 20}px)`; });
// The coach sits at the foot of the picture, in the middle. Where "Your soundscape" is in its way, it moves up above it.
function placeCoach() {
  const el = $('#coach'), mine = $('#mine');
  el.style.bottom = '';
  if (!mine.classList.contains('on')) return;
  const c = el.getBoundingClientRect(), m = mine.getBoundingClientRect();
  if (c.right < m.left || c.left > m.right || c.bottom < m.top) return;
  el.style.bottom = `${el.offsetParent.getBoundingClientRect().bottom - m.top + 12}px`;
}
new ResizeObserver(placeCoach).observe($('#mine'));
addEventListener('resize', placeCoach);
function coach(text) {
  if (text) $('#coach').textContent = text;
  placeCoach();
  $('#coach').classList.toggle('on', !!text);
}
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), 3600);
}

// Escape steps back from a hotspot. (The Crank Box's keys are heard by crank.js: it plays what is heard.)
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
let entering = false, prompting = false;   // prompting: "Turn the crank…" is on screen until the crank turns
async function openWork(key, { alone = null } = {}) {
  if (entering || !WORKS[key]) return;
  entering = true;
  wake();
  camera?.getTracks().forEach((t) => t.stop());
  if (state.phase === 'gallery') $('#opening').textContent = `Stepping into ${WORKS[key].art.short}…`;
  // Leave whatever was being listened to.
  if (set) { endVoice(); scape.stop(); player.halt(0.1); for (const el of Object.keys(recordings)) silence(el); $('#panel').classList.remove('on'); for (const s of Object.values(set.stages)) s?.focus(null, 0); }
  state.alone = null; state.hover = null; state.focus = { element: null, amount: 0 }; state.song = 'mine'; state.hold = false; state.timeline = false; state.pick = null;
  const next = prepare(key);
  // (If no touch has turned the sound on yet, the painting opens all the same; the first touch or turn of the crank starts it.)
  await Promise.all([Promise.race([wake(), wait(1500)]), next.ready]);
  if (!next.home) for (const sound of WORKS[key].art.sounds) { engine.ensure(sound.id, voiceOf(sound.id.split('.')[1], WORKS[key]).v); await wait(0); }
  // On a phone, let go of the other paintings' 3D pictures.
  if (small()) for (const other of Object.keys(sets)) if (other !== key && !PRIORITY.includes(other)) { Object.values(sets[other].stages).forEach((s) => s?.dispose()); delete sets[other]; }
  use(key);
  state.view = work.views[0].kind;
  state.tab = 'soundscape';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'soundscape'));
  $('[data-tab=collection]').hidden = !home;   // a painting with no composed music has no pieces to collect
  $('#collect').hidden = !home;
  $('#name').textContent = state.names[key] ?? work.art.short.replace(/^The /, '');
  $('#timeline').classList.remove('opening', 'closing');
  renderViews();
  showStage();
  state.phase = 'in';
  $('#scanner').classList.add('gone');
  gallery.hide();
  document.body.classList.remove('scanning', 'browsing');
  $('#opening').textContent = '';
  renderRows();
  showPanels();
  if (alone && work.hot.includes(alone)) {
    setFocus(alone, 1);
    if (boxed()) { prompting = true; coach(`Turn the crank to hear the ${short(alone)}`); }
  } else stages.world?.arrive(); // drift slowly into the landscape
  await playSong('mine');
  // MoMA's model, if it is not already on its way (a laptop asks for The Starry Night's as the page opens; a phone waits until now).
  if (work.original === 'moma') setTimeout(() => fetchMoma(next), small() ? 2500 : 300);
  setTimeout(() => { if (state.phase === 'in' && work.key === key && state.focus.amount < 0.05 && state.tab === 'soundscape') coach(boxed() ? 'Turn the crank to play · tap a dot to hear it alone' : `${'ontouchstart' in window ? 'Tap' : 'Click'} a dot to hear it alone`); }, 5000);
  entering = false;
}
// Leaving a painting, for the gallery or the scanner.
function leave() {
  if (state.phase !== 'in') return;
  stepBack(); hearAll(); endVoice(); coach(''); hint('');
  scape.stop(0.2);
  player.halt(0.15);
  engine.stopAll();                      // a bell still ringing, a recording, anything at all
  for (const el of Object.keys(recordings)) silence(el);
  state.phase = 'out';
  showPanels();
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
  leave();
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
  leave();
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
// The line under the corner marks: what to do, or what was found.
const says = (text) => { $('#scanstatus').textContent = text || (state.scan === 'item' ? `Point at one thing in ${itemWork.art.short}` : 'Scan a painting to step inside it'); };
// The scanner's title sits exactly where the header's is once inside, so it does not move on stepping in.
function placeTitle() {
  const el = $('#scanner .title'), h = $('header h1').getBoundingClientRect(), box = $('#scanner').getBoundingClientRect();
  el.style.left = el.style.top = '';
  if (!h.height) return; // the header has no title on a narrow screen
  el.style.left = `${h.left - box.left}px`;
  el.style.top = `${h.top - box.top}px`;
}
placeTitle();
addEventListener('resize', placeTitle);
document.fonts?.ready.then(placeTitle);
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

let last = performance.now(), wasRunning = false;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // With every sound paused the loop itself stops where it is, and so does the timeline's marker.
  // So does visiting one thing: its own sound is heard alone, and the loop picks up where it was afterwards.
  const running = state.phase === 'in' && !scrub && performance.now() >= quiet && (state.song !== 'mine' ? !state.hold : !state.alone && !allPaused());
  // With a Crank Box attached everything goes as the box goes; without one it plays by itself.
  const box = boxed(), turning = box ? crankBox.rate() : 1;
  player.quick = scape.quick = box;                      // a cranked box starts and stops with the hand
  if (!box && running !== wasRunning) player.rate = running ? 1 : 0; // at once, with no winding down or up
  wasRunning = running;
  player.target = running && home ? turning : 0;
  player.duck = state.speaking ? 0 : 1; // nothing plays while "Your sound" is open
  // A painting with no music: its sounds, together, are the soundscape.
  if (set && !home && !state.alone) {
    if (running && turning) { if (!scape.on) { scape.set(members()); scape.start(); } }
    else if (scape.on) scape.stop(box ? 0.3 : 0.9);
  }
  // One thing heard alone is the crank's to play as well: it sounds while the box is turned.
  // Faster turning, faster sound: running sounds (leaves, wind) speed up, struck ones (bells) come sooner.
  scape.rate = box ? turning || 1 : 1;
  if (box && state.phase === 'in' && state.alone && !state.speaking) { if (turning) scape.start(); else if (scape.on) scape.stop(0.3); }
  if (prompting && turning) { prompting = false; coach(''); }
  showBox(box);
  gate();
  player.tick();
  scape.tick();
  playVoices();
  const levels = engine.ready ? { ...player.levels(), ...engine.levels() } : {};
  if (state.phase === 'in') stage()?.update(dt, levels, Math.abs(player.rate) > 0.04 ? player.rate : 1, true);
  if (state.timeline && player.track) $('#playhead').style.left = `${(player.time / player.track.seconds) * 100}%`;
  if (state.alone) drawPictures(engine.levels()[id(state.alone)] ?? 0, dt);
  if (state.tab === 'collection') $('#collection').style.setProperty('--level', Math.min(1, Math.max(0, ...Object.values(levels)) * 1.3).toFixed(3));
  requestAnimationFrame(frame);
}

// The last word on silence: outside a painting (the scanner, the gallery) the whole output is shut, so nothing
// that is still ringing, echoing or late to stop can be heard there. Inside one it is open.
let gateWas = null;
function gate() {
  if (!engine.master) return;
  const open = state.phase === 'in';
  if (open === gateWas) return;
  gateWas = open;
  const g = engine.master.gain, now = engine.ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(open ? 0.9 : 0, now, open ? 0.05 : 0.04);
}

// The Crank Box's lamp: whether a box has been heard, and what it is doing.
let boxMood = null;
function showBox(box) {
  const mood = box ? crankBox.gyro : null;
  if (mood === boxMood) return;
  boxMood = mood;
  $('#box').hidden = !mood;
  $('#box').className = mood ?? '';
  $('#crank').classList.toggle('cranking', mood === 'cranking');
  $('#box span').textContent = { cranking: `Crank Box · soundtrack ${crankBox.gear} of 5`, handled: 'Crank Box · in hand', resting: 'Crank Box · still', unheard: 'Crank Box · not heard yet' }[mood] ?? '';
}

// The first painting is made ready while the visitor is still at the scanner.
prepare('starry-night').ready.then(() => {
  if (work.key === 'starry-night') use('starry-night');
  for (const key of PRIORITY) prepare(key);
  // Their music files too, so the browser already holds them when the sound is turned on.
  player.list().then((tracks) => { for (const key of PRIORITY) { const t = tracks.find((x) => x.artwork === WORKS[key].ns && x.default); if (t) player.prefetch?.(t.id); } });
  // MoMA's own 3D model streams from Sketchfab and takes a few seconds: on a laptop, start now, while the visitor
  // is still at the scanner or the gallery, so "See original" is there the moment it is pressed.
  if (!small() && WORKS['starry-night'].original === 'moma') fetchMoma(sets['starry-night']);
});
requestAnimationFrame(frame);
says('');
openCamera();

// For checking from the browser console.
window.sc = { engine, player, scape, state, sets, gallery, crank, crankBox, setFocus, openWork, toGallery, toScan, scan, shrink, refFor, locate, thingAt, get work() { return work; }, get stages() { return set?.stages ?? {}; } };
