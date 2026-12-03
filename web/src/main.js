// The Sound Collector, as it is shown in the walkthrough:
//   1. The landing page is a scanner. Scanning The Starry Night opens it.
//   2. You are inside the painting in 3D, with every sound and the music playing.
//      Each thing that makes a sound has a glowing hotspot.
//   3. Turning the crank (or scrolling, or clicking a hotspot) steps towards one
//      thing: the cypress by default. Close up, everything else falls silent and
//      a panel opens for that one sound: pause, volume, and three sounds to choose from.
//   4. "Collection" plays what other visitors made. The switch at the top right swaps the 3D
//      scene for the painting as it hangs.

import { ARTWORKS, SOUNDS, BASE } from './data/catalog.js';
import { Engine } from './audio/engine.js';
import { Player } from './audio/player.js';
import { Scape } from './audio/scape.js';
import { Stage } from './scene/stage.js';
import { FlatStage } from './scene/flat.js';
import { MomaStage } from './scene/moma3d.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

const ART = ARTWORKS['starry-night'];
const id = (element) => `starry-night.${element}`;

// Where each hotspot sits in the painting: [across, down], 0 to 1 from the top left.
// The village has no hotspot: it is heard in the music (the heartbeat and a far-off dog) but is not visited.
const DOTS = { sky: [0.5, 0.37], cypress: [0.21, 0.71], stars: [0.345, 0.525], moon: [0.87, 0.165], steeple: [0.568, 0.8] };
const HOT = Object.keys(DOTS);
// How far from each place a click on MoMA's model still counts, as a fraction of the painting's width.
const REACH = { sky: 0.13, cypress: 0.12, stars: 0.07, moon: 0.09, steeple: 0.05 };

// The three sounds on offer for each thing. `draw` is the moving picture beside it,
// from the animation legend: wave (wind and the like: a sine wave whose height follows
// loudness), line (a hum: a line whose thickness follows loudness), dots (bells and
// chimes: dots that appear and fade with each ding), rings (water and the like:
// pulsing rings; nothing in this painting is water, so it is unused here).
// `v` is its number in the catalog's
// shortlist, which is also the number of the matching recording in the symphony.
// The first listed is the default.
const VOICES = {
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
};
const ELEMENTS = Object.keys(VOICES);
const CRANK_TARGET = 'cypress';   // what the crank steps towards unless something else is chosen
const NEAR = 0.55, FAR = 0.3;     // how far in before a sound is heard alone, and how far out before the rest returns

const engine = new Engine();
const player = new Player(engine);
const scape = new Scape(engine);
const stages = { world: null, flat: null, moma: null };
const state = {
  phase: 'scan',                  // scan | in
  tab: 'soundscape',              // soundscape | collection
  view: 'world',                  // world (the Gamescape) | moma (MoMA's own 3D model of the canvas)
  mix: load('sc.mix', {}),        // element -> { pick: 0-2 (which of its three sounds), gain }
  focus: { element: null, amount: 0 },
  alone: null,                    // the element being heard on its own
  paused: false,
  song: 'mine',                   // what is playing: 'mine' or a collection entry's id
  songs: [],
  hover: null,
  wind: load('sc.wind', true),    // the sky moving in the wind: on, or held still
};
for (const e of ELEMENTS) state.mix[e] = { pick: 0, gain: 0.8, ...state.mix[e] };

const voiceOf = (e) => VOICES[e][state.mix[e].pick];
// The band as the audio code wants it.
const members = () => ELEMENTS.map((e) => ({ sound: id(e), variant: voiceOf(e).v, gain: state.mix[e].gain, muted: false, solo: false }));
const voicing = (players) => Object.fromEntries(players.map((p) => [p.sound.split('.')[1], p.variant]));
const stage = () => stages[kindShown()];

// ---------- sound ----------

let waking;
// Browsers allow sound only after a tap, so this is called from one.
function wake() { return (waking ??= engine.start()); }

let home = null; // the composed piece the visitor's own soundscape plays
async function playSong(songId) {
  state.song = songId;
  renderSongs();
  const song = songId === 'mine' ? { base: home.id, players: members() } : state.songs.find((s) => s.id === songId);
  await player.load(song.base);
  await player.voices(song.base, voicing(song.players));
  if (state.song !== songId) return;
  player.use(song.base);
  player.setMix(song.players, true);
}
// After a change to my own mix.
function mixChanged() {
  save('sc.mix', state.mix);
  if (state.song === 'mine') {
    player.setMix(members(), true);
    if (!state.alone) player.voices(home.id, voicing(members()));
  }
  if (state.alone) scape.set(members().filter((p) => p.sound === id(state.alone)), { close: true });
}

// ---------- stepping in, and hearing one thing alone ----------

function setFocus(element, amount) {
  state.focus = { element, amount: clamp(amount) };
  for (const s of Object.values(stages)) s?.focus(id(element), state.focus.amount);
  if (state.focus.amount >= NEAR && state.alone !== element) hearAlone(element);
  else if (state.focus.amount <= FAR && state.alone) hearAll();
  if (state.focus.amount > 0.05) coach('');
}
// One turn of the crank, or a scroll: positive steps in, negative steps back.
function crank(step) {
  if (state.phase !== 'in' || state.tab !== 'soundscape') return;
  setFocus(state.focus.amount > 0.02 ? state.focus.element : state.hover ?? CRANK_TARGET, state.focus.amount + step);
}
function hearAlone(element) {
  state.alone = element;
  state.paused = false;
  scape.set(members().filter((p) => p.sound === id(element)), { close: true });
  scape.start();
  renderPanel();
  $('#panel').classList.add('on');
}
function hearAll() {
  state.alone = null;
  state.paused = false;
  scape.stop();
  $('#panel').classList.remove('on');
  if (state.song === 'mine') player.voices(home.id, voicing(members()));
}
function stepBack() { if (state.focus.element) setFocus(state.focus.element, 0); }

// ---------- the panel for one thing: its three sounds, pause and volume ----------

function renderPanel() {
  const e = state.alone;
  if (!e) return;
  const slider = $('#volume input');
  $('#options').innerHTML = VOICES[e].map((voice, i) => `
    <button class="opt ${i === state.mix[e].pick ? 'on' : ''}" data-pick="${i}">
      <span><b>${esc(voice.name)}</b><em>[${esc(voice.about)}]</em></span>
      <canvas class="viz" data-draw="${voice.draw}" width="104" height="72"></canvas>
    </button>`).join('');
  $('#pause').classList.toggle('paused', state.paused);
  slider.value = state.mix[e].gain;
  slider.style.setProperty('--fill', `${state.mix[e].gain * 100}%`);
  drawPictures(0, 0);
}
$('#options').addEventListener('click', (ev) => {
  const pick = ev.target.closest('[data-pick]')?.dataset.pick, e = state.alone;
  if (pick === undefined || !e) return;
  state.mix[e].pick = Number(pick);
  if (state.paused) { state.paused = false; scape.start(); }
  mixChanged();
  renderPanel();
});
$('#volume input').addEventListener('input', (ev) => {
  if (!state.alone) return;
  state.mix[state.alone].gain = Number(ev.target.value);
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

// ---------- the collection: what other visitors made ----------

async function buildSongs() {
  const tracks = (await player.list()).filter((t) => t.artwork === ART.id);
  home = tracks.find((t) => t.default);
  const everyone = ELEMENTS.map((e) => ({ sound: id(e), variant: VOICES[e][0].v, gain: 0.8, muted: false, solo: false }));
  state.songs = [
    ...tracks.filter((t) => !t.default).map((t) => ({ id: t.id, title: t.title, maker: t.maker, base: t.id, players: everyone })),
    ...load('sc.pool', []).filter((t) => t.players?.every((p) => SOUNDS[p.sound]?.artwork === ART.id)).map((t, i) => ({
      id: `pool-${i}`, title: t.title, maker: t.maker, base: t.base ?? home.id,
      players: t.players.map((p) => ({ variant: 0, gain: 0.8, muted: false, solo: false, ...p })),
    })),
  ];
  renderSongs();
}
function renderSongs() {
  $('#songs').innerHTML = state.songs.map((s) => `
    <button data-song="${s.id}" class="${s.id === state.song ? 'on' : ''}"><i></i><span><b>${esc(s.title)}</b><small>${esc(s.maker ?? '')}</small></span></button>`).join('');
}
$('#songs').addEventListener('click', (ev) => {
  const song = ev.target.closest('[data-song]')?.dataset.song;
  if (song) playSong(song);
});
$('#keep').addEventListener('click', async () => {
  const mine = load('sc.pool', []);
  mine.push({ title: `Starry Night, take ${mine.length + 1}`, maker: 'added by you just now', base: home.id, players: members().map(({ sound, variant, gain }) => ({ sound, variant, gain })) });
  save('sc.pool', mine);
  await buildSongs();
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
    if (state.song === 'mine' && state.songs.length) playSong(state.songs[0].id);
  } else if (state.song !== 'mine') playSong('mine');
}
$('#tabs').addEventListener('click', (ev) => { if (ev.target.dataset.tab) setTab(ev.target.dataset.tab); });

// The two views: the Gamescape (the Blender world) and MoMA's own 3D model of
// the canvas. MoMA's model is fetched the first time it is asked for. If it
// cannot be reached, the painting is shown flat in its place.
const MOMA_MODEL = '756b03a918544497b7a4ba644e37550b'; // The Starry Night, by The Museum of Modern Art, on Sketchfab
let momaAsked = null;
// Get MoMA's model ready. It streams from Sketchfab (its files cannot be kept on
// this site), so it is fetched ahead of time, out of sight, as soon as the
// visitor is inside the painting: by the time they switch to it, it is there.
function fetchMoma() {
  if (!momaAsked) {
    const box = document.createElement('div');
    box.className = 'stagebox';
    box.dataset.kind = 'moma';
    $('#stages').appendChild(box);
    const stageM = new MomaStage(box, { onTap });
    momaAsked = stageM.load(MOMA_MODEL, Object.fromEntries(HOT.map((e) => [id(e), [...DOTS[e], REACH[e]]]))).then((ok) => {
      if (ok) { stages.moma = stageM; stageM.focus(state.focus.element && id(state.focus.element), state.focus.amount); }
      else box.remove();
      return ok;
    });
  }
  return momaAsked;
}
async function setView(view) {
  if (view === 'moma' && !stages.moma) {
    toast("Fetching MoMA's 3D model…");
    fetchMoma().then((ok) => { if (!ok && state.view === 'moma') toast("MoMA's model could not be reached. Showing the painting flat."); });
  }
  state.view = view;
  document.querySelectorAll('#views button').forEach((b) => b.classList.toggle('on', b.dataset.view === view));
  showStage();
  if (view === 'moma') { await fetchMoma(); showStage(); }
}
$('#views').addEventListener('click', (ev) => { if (ev.target.dataset.view) setView(ev.target.dataset.view); });
// Which picture is on screen: the world, MoMA's model, or the flat painting standing in for either.
const kindShown = () => (state.view === 'moma' ? (stages.moma ? 'moma' : 'flat') : stages.world ? 'world' : 'flat');
function showStage() {
  const kind = kindShown();
  document.querySelectorAll('.stagebox').forEach((b) => b.classList.toggle('active', b.dataset.kind === kind));
  // Sketchfab's viewer shows the model's title and the museum's name at the top left, where our own name sits.
  document.body.classList.toggle('view-moma', kind === 'moma');
  document.body.classList.toggle('no-world', kind !== 'world'); // the sky-movement switch belongs to the 3D world only
}

// The switch for the sky's movement in the wind. Off, the sky is the still painting.
function setWind(on, atOnce = false) {
  state.wind = on;
  save('sc.wind', on);
  $('#wind').classList.toggle('on', on);
  $('#wind').setAttribute('aria-checked', String(on));
  stages.world?.setMotion(on, atOnce);
}
$('#wind').addEventListener('click', () => setWind(!state.wind));

// While one thing is being visited, a click anywhere else goes back to the whole painting.
function onTap(sound) {
  const e = sound?.split('.')[1] ?? null;
  if (state.tab !== 'soundscape') return;
  if (state.focus.amount > 0.02) { if (e !== state.focus.element) stepBack(); }
  else if (HOT.includes(e)) setFocus(e, 1);
}

// ---------- the painting ----------

async function buildStages() {
  const opts = {
    // Only things with a hotspot can be visited, and only one at a time.
    onTap,
    onHover: (sound) => { const e = sound?.split('.')[1]; state.hover = HOT.includes(e) ? e : null; hint(state.hover && state.focus.amount < 0.02 ? SOUNDS[sound].label : ''); },
    onWheel: (dy) => crank(-dy * 0.0016),
  };
  const box = (kind) => { const b = document.createElement('div'); b.className = 'stagebox'; b.dataset.kind = kind; $('#stages').appendChild(b); return b; };
  // The painting as it hangs, with the same hotspots.
  const [u0, v0, u1, v1] = ART.flat.crop;
  stages.flat = new FlatStage(box('flat'), opts);
  await stages.flat.load(ART.flat, HOT.map((e) => ({ ...SOUNDS[id(e)], rare: false, spots: [[u0 + DOTS[e][0] * (u1 - u0), v0 + DOTS[e][1] * (v1 - v0), 0.01]] })));
  showStage();
  // The 3D scene.
  const world = new Stage(box('world'), opts);
  if (await world.load(ART.scene)) {
        world.placeDots(Object.fromEntries(HOT.map((e) => [id(e), DOTS[e]])), { [id('sky')]: /^hs_sky_swirl_a/, [id('stars')]: 'anchor', [id('moon')]: /^hs_moon$/ });
    stages.world = world;
    setWind(state.wind, true);
  } else {
    world.renderer.domElement.parentElement.remove();
    world.renderer.dispose();
  }
  showStage();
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

// The crank box types "]" for each step forwards and "[" for each step back.
window.addEventListener('keydown', (ev) => {
  if (ev.key === ']') crank(0.08);
  else if (ev.key === '[') crank(-0.08);
  else if (ev.key === 'Escape') stepBack();
});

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
    if (await canRecognise) {
      const res = await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error ?? 'The scan did not work.');
      const isIt = String(result.moma?.objectID) === String(ART.moma.objectID) || /starry night/i.test(result.scan.title);
      if (!isIt) throw new Error(result.scan.recognised ? `That looks like ${result.scan.title}. Only The Starry Night has a scene so far.` : 'Could not tell what that is. Try again, a little closer.');
    } else {
      await wait(1300); // a hosted copy cannot recognise; it has one painting to offer
    }
    says(`${ART.moma.title} · ${ART.moma.displayName}, 1889`);
    await wait(1100);
    enter();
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
  scan(shrink(img, img.naturalWidth, img.naturalHeight));
});
$('#skip').addEventListener('click', () => { wake(); enter(); });

// Step into the painting: it is there, whole, from the first moment, and everything plays at once.
// (The scene's "brushstrokes gathering" opening is deliberately not played.)
let ready;
async function enter() {
  if (state.phase === 'in') return;
  state.phase = 'in';
  camera?.getTracks().forEach((t) => t.stop());
  $('#scanner').classList.add('gone');
  document.body.classList.remove('scanning');
  await Promise.all([wake(), ready]);
  await playSong('mine');
  // On a laptop or desktop, start fetching MoMA's model now so the switch to it is instant.
  // A phone is left alone: two 3D pictures at once is a lot for it, and it fetches on request.
  if (Math.min(innerWidth, innerHeight) >= 600) setTimeout(fetchMoma, 1500);
  setTimeout(() => { if (state.focus.amount < 0.05 && state.tab === 'soundscape') coach('Turn the crank to step closer'); }, 5000);
}

// ---------- every frame ----------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const playing = state.phase === 'in' && !state.alone && !state.paused;
  player.target = playing ? 1 : 0;
  if (state.alone) player.rate *= 0.88; // the rest falls away quickly
  player.tick();
  scape.tick();
  const levels = engine.ready ? { ...player.levels(), ...engine.levels() } : {};
  if (state.phase === 'in') stage()?.update(dt, levels, Math.abs(player.rate) > 0.04 ? player.rate : 1, true);
  if (state.alone) drawPictures(levels[id(state.alone)] ?? 0, dt);
  if (state.tab === 'collection') $('#collection').style.setProperty('--level', Math.min(1, Math.max(0, ...Object.values(levels)) * 1.3).toFixed(3));
  requestAnimationFrame(frame);
}

ready = Promise.all([buildSongs(), buildStages()]);
ready.then(() => requestAnimationFrame(frame));
openCamera();

// For checking from the browser console.
window.sc = { engine, player, scape, state, stages, crank, setFocus, enter, scan, shrink };
