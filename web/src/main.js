import { ARTWORKS, SOUNDS, SCALE, BASE } from './data/catalog.js';
import { fromScan } from './data/library.js';
import { Engine } from './audio/engine.js';
import { Player, SHAPES } from './audio/player.js';
import { Scape } from './audio/scape.js';
import { lick } from './audio/score.js';
import { Stage } from './scene/stage.js';
import { FlatStage } from './scene/flat.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

// The library track offered as "what another visitor made".
const GREETING = 'dreamers-walk';
// What each element adds to the symphony, for the hints.
const BRINGS = {
  'starry-night.sky': 'the wind', 'starry-night.cypress': 'the low notes', 'starry-night.stars': 'the tune',
  'starry-night.moon': 'the warm chords', 'starry-night.steeple': 'the bell', 'starry-night.village': 'the heartbeat',
  'the-dream.leaves': 'the rustling leaves', 'the-dream.lotus': 'the plucked notes', 'the-dream.flute': 'the tune',
  'the-dream.moon': 'the warm chords and night insects', 'the-dream.lions': 'the drum', 'the-dream.elephant': 'the low horn',
  'the-dream.birds': 'the birdsong', 'the-dream.monkeys': 'the woodblocks', 'the-dream.snake': 'the shaker', 'the-dream.dreamer': 'her sleeping breath',
};
const MINE = { 'starry-night': 'My Starry Night', 'the-dream': 'My Dream' };

const engine = new Engine();
const player = new Player(engine);
const scape = new Scape(engine);
const state = {
  view: 'explore',
  artwork: 'starry-night',
  album: load('sc.album', []).filter((p) => SOUNDS[p.sound]), // [{ sound, variant, gain, muted, solo, shape, at }]
  picks: load('sc.picks', {}),        // extra popularity counts earned on this laptop
  choice: {},                         // sound -> variant chosen in the card
  title: load('sc.title', ''),
  lineage: load('sc.lineage', ''),
  musicOn: load('sc.music', true),    // in the studio: melody and beat; the nature sounds are always on
  library: [],                        // tracks to listen to: mine, earlier visitors', passed-on ones
  playing: 'mine-starry-night',       // id of the library entry being played
  guests: [],                         // mixer settings while listening to someone else's track
  selected: null,
  track: null,                        // in the studio: the row being changed
  auto: false,
  welcome: false,
  together: false,                    // on the painting: the collected sounds are playing together
  tunes: false,                       // on the painting: the music has been added to them
  pointer: { x: 0, y: 0 },            // where the pointer last was, within the painting area
};
const stages = {};

// ---------- sound choices ----------

const picks = (sound, i) => SOUNDS[sound].variants[i].picks + (state.picks[`${sound}@${i}`] ?? 0);
function favourite(sound) {
  let best = 0;
  SOUNDS[sound].variants.forEach((_, i) => { if (picks(sound, i) > picks(sound, best)) best = i; });
  return best;
}
const inAlbum = (sound) => state.album.find((p) => p.sound === sound);
const variantOf = (sound) => state.choice[sound] ?? inAlbum(sound)?.variant ?? favourite(sound);
const member = (sound, variant = favourite(sound)) => ({ sound, variant, gain: 0.8, muted: false, solo: false, at: Date.now() });
const from = (artwork) => state.album.filter((p) => SOUNDS[p.sound].artwork === artwork);

// How many notes of its part a click plays.
const LICK = { 'the-dream.flute': 5, 'the-dream.lions': 7, 'the-dream.monkeys': 6, 'the-dream.snake': 6, 'the-dream.lotus': 4, 'the-dream.elephant': 2 };

function hear(sound, info) {
  if (!engine.ready) return;
  const s = SOUNDS[sound], opts = {};
  if (sound === 'starry-night.stars' && info) {
    // Each star rings its own note, and sits where it is in the sky.
    // 3D star meshes are named hs_stars_<letter>, with rings hs_stars_<letter>_ring_<n>;
    // stars invented beyond the frame (hs_stars_x01...) get a note from their number.
    const m = /hs_stars_([a-z])(\d*)/.exec(info.name ?? '');
    const letter = m ? 'abcdefghijk'.indexOf(m[1]) : -1;
    const index = info.index ?? (letter >= 0 ? letter : Number(m?.[2] ?? 0));
    opts.semi = SCALE[index % SCALE.length];
    opts.pan = letter >= 0 || info.index !== undefined ? (s.spots[index % s.spots.length][0] - 0.5) * 1.4 : undefined;
  } else if (LICK[sound]) {
    opts.notes = lick(sound, LICK[sound]);
  }
  engine.preview(sound, variantOf(sound), opts);
}

// ---------- painting views ----------

async function buildStages() {
  for (const art of Object.values(ARTWORKS)) await addStage(art);
}

async function addStage(art) {
  const box = document.createElement('div');
  box.className = 'stagebox';
  box.dataset.artwork = art.id;
  $('#stages').prepend(box);
  const opts = {
    rare: new Set(art.sounds.filter((s) => s.rare).map((s) => s.id)),
    onTap: (sound, info) => tap(art.id, sound, info),
    onHover: (sound) => hint(sound ? SOUNDS[sound].label : ''),
  };
  let stage = new Stage(box, opts);
  if (!(await stage.load(art.scene))) {
    stage.renderer.domElement.remove();
    stage.renderer.dispose();
    stage = new FlatStage(box, opts);
    await stage.load(art.flat, art.sounds);
  }
  stages[art.id] = stage;
  state.album.forEach((p) => { if (SOUNDS[p.sound].artwork === art.id && SOUNDS[p.sound].animal) stage.capture(p.sound); });
}

// The name of whatever is under the pointer, shown beside it.
function hint(text) {
  $('#hint').textContent = text;
  $('#hint').classList.toggle('on', !!text);
}
$('#stages').addEventListener('pointermove', (e) => {
  const r = $('#stages').getBoundingClientRect();
  state.pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
  $('#hint').style.transform = `translate(${state.pointer.x + 16}px, ${state.pointer.y + 20}px)`;
});

// Browsers allow sound only after a click, so the first click anywhere wakes
// the audio and gets the sounds ready.
let waking;
function wake() {
  return (waking ??= (async () => {
    await engine.start();
    (async () => {
      for (const id of Object.keys(SOUNDS)) { await new Promise((r) => setTimeout(r, 30)); engine.ensure(id, favourite(id)); }
      if (entry(`mine-${state.artwork}`)) player.load(entry(`mine-${state.artwork}`).base);
    })();
  })());
}
document.addEventListener('pointerdown', wake, { capture: true });

async function tap(artwork, sound, info) {
  if (state.view !== 'explore' || guide.step === 'title' || guide.step === 'enter') return;
  state.selected = sound;
  renderCard(state.pointer);
  await wake();
  hear(sound, info);
  stages[artwork].tap(sound, info);
  guide.tapped(sound);
}

// ---------- the card for the thing just clicked ----------

// `near` is where to put it, in pixels within the painting area; without it the card stays where it is.
function renderCard(near) {
  const card = $('#card'), sound = state.selected;
  card.classList.toggle('on', !!sound);
  if (!sound) return;
  const s = SOUNDS[sound], chosen = variantOf(sound), fav = favourite(sound), saved = inAlbum(sound);
  card.innerHTML = `
    <button class="close" data-act="close" title="Close">×</button>
    ${s.rare ? '<span class="rare">Rare find</span>' : ''}
    <h3>${esc(s.label)}</h3>
    <p class="about">${esc(s.note)}</p>
    <p class="voices">Its voices</p>
    ${s.variants.map((v, i) => `
      <button class="option ${i === chosen ? 'on' : ''}" data-variant="${i}">
        <span>${esc(v.name)}</span>${i === fav ? '<small>★ most kept</small>' : ''}
      </button>`).join('')}
    <div class="row">
      ${saved
        ? `<span class="got">✓ In your collection</span><button data-act="remove">Remove</button>`
        : `<button class="primary" data-act="save">Keep this sound</button>`}
    </div>`;
  if (near) {
    const box = $('#stages').getBoundingClientRect(), w = 300, h = card.offsetHeight;
    const left = near.x + 36 + w < box.width - 12 ? near.x + 36 : near.x - 36 - w;
    card.style.left = `${Math.max(12, Math.min(box.width - w - 12, left))}px`;
    card.style.top = `${Math.max(64, Math.min(box.height - h - 150, near.y - h / 3))}px`;
  }
}

$('#card').addEventListener('click', (e) => {
  const sound = state.selected, opt = e.target.closest('.option'), act = e.target.closest('[data-act]')?.dataset.act;
  if (opt) {
    state.choice[sound] = Number(opt.dataset.variant);
    const saved = inAlbum(sound);
    if (saved) { saved.variant = state.choice[sound]; albumChanged(); }
    hear(sound);
    renderCard();
    guide.voiced();
  } else if (act === 'save') {
    collect(sound);
  } else if (act === 'remove') {
    drop(sound);
    renderCard();
  } else if (act === 'close') {
    state.selected = null;
    renderCard();
  }
});

function collect(sound) {
  const s = SOUNDS[sound], variant = variantOf(sound);
  state.album.push(member(sound, variant));
  const key = `${sound}@${variant}`;
  state.picks[key] = (state.picks[key] ?? 0) + 1;
  save('sc.picks', state.picks);
  if (s.animal) {
    // The capture moment: the animal calls and steps out.
    engine.call(sound);
    stages[s.artwork].capture(sound);
  }
  if (s.rare) toast(`A rare find: ${s.label.toLowerCase()}.`);
  state.selected = null;
  renderCard();
  albumChanged();
  guide.kept();
}

function drop(sound) {
  state.album = state.album.filter((p) => p.sound !== sound);
  stages[SOUNDS[sound].artwork].capture(sound, false);
  albumChanged();
}

// ---------- the collection tray, along the bottom of the painting ----------

function renderShelf() {
  const mine = from(state.artwork), total = ARTWORKS[state.artwork].sounds.length;
  $('#jars').innerHTML = mine.map((p) =>
    `<button class="jar ${Date.now() - p.at < 600 ? 'new' : ''}" data-sound="${p.sound}" title="${esc(SOUNDS[p.sound].variants[p.variant].name)}"><i></i>${esc(SOUNDS[p.sound].label)}</button>`).join('')
    + (mine.length ? `<span class="tally">${mine.length} of ${total}</span>` : '');
  $('#tray').classList.toggle('on', mine.length > 0);
  $('#together').classList.toggle('show', guide.reached('together') && mine.length > 0);
  $('#together').classList.toggle('on', state.together);
  $('#tunes').classList.toggle('show', guide.reached('music') && mine.length > 0 && !!entry(`mine-${state.artwork}`));
  $('#tunes').classList.toggle('on', state.tunes && state.together);
  $('#toggle').textContent = state.view === 'album' ? 'Back to the painting' : 'Open the studio';
}

$('#jars').addEventListener('click', (e) => {
  const jar = e.target.closest('.jar');
  if (!jar) return;
  state.selected = jar.dataset.sound;
  hear(state.selected);
  const a = jar.getBoundingClientRect(), b = $('#stages').getBoundingClientRect();
  renderCard({ x: a.left - b.left - 36, y: 0 });
  $('#card').style.top = `${a.top - b.top - $('#card').offsetHeight - 14}px`;
});
$('#together').addEventListener('click', () => { state.together = !state.together; syncSound(); renderShelf(); });
$('#tunes').addEventListener('click', () => {
  state.tunes = !(state.tunes && state.together);
  state.together = true;
  if (state.tunes && !state.musicOn) { state.musicOn = true; save('sc.music', true); }
  syncSound();
  renderShelf();
  guide.tuned(state.tunes);
});

// What should be sounding on the painting: nothing, the collected sounds
// together, or those with the music added (the painting's symphony).
function syncSound() {
  const mine = from(state.artwork), id = `mine-${state.artwork}`;
  scape.set(mine);
  if (state.view !== 'explore') { scape.stop(); return; }
  if (state.together && state.tunes && mine.length && entry(id)) {
    scape.stop();
    if (state.playing !== id || !state.auto) play(id);
    else player.setMix(band(), true);
  } else {
    if (state.auto) { setAuto(false); player.rewind(); }
    if (state.together && mine.length) scape.start(); else scape.stop();
  }
}

// ---------- the guide: a walk through what you can do ----------
//
// title     words over the painting; a click anywhere steps in
// enter     the brushstrokes gather
// find      a ring shows what to click (a star, the moon, the sky)
// voices    first time only: try another voice for it
// keep      keep it in the collection
// together  after three: the collected sounds play together
// music     add the music with the switch
// symphony  listen
// free      the header appears; go on collecting, or open the studio
// done

const STEPS = ['title', 'enter', 'find', 'voices', 'keep', 'together', 'music', 'symphony', 'free', 'done'];
const ROUTE = [
  ['starry-night.stars', 'a star', 'Everything in this painting has a sound. <b>Click a star.</b>'],
  ['starry-night.moon', 'the moon', 'One sound collected. <b>Now click the moon.</b>'],
  ['starry-night.sky', 'the sky', 'Two. <b>Now the swirling sky itself.</b>'],
];
const guide = {
  step: 'title', target: null, timer: null,
  reached(step) { return STEPS.indexOf(this.step) >= STEPS.indexOf(step); },
  go(step, words = '', target = null) {
    clearTimeout(this.timer);
    this.step = step;
    this.target = target;
    document.body.dataset.step = step;
    document.body.classList.toggle('guided', !this.reached('free'));
    $('#coach p').innerHTML = words;
    $('#coach').classList.toggle('on', !!words);
    $('#ring span').textContent = target ? `click ${target[1]}` : '';
    if (step === 'done') save('sc.toured', true);
    renderShelf();
  },
  after(ms, fn) { this.timer = setTimeout(fn, ms); },
  // Ring the next thing on the route that has not been collected.
  seek() {
    const next = ROUTE.find(([sound]) => !inAlbum(sound));
    if (!next || from('starry-night').length >= 3) return this.gather();
    this.go('find', next[2], next);
  },
  tapped() {
    if (this.step !== 'find') return;
    if (!state.album.length) this.go('voices', 'That is one of its voices. <b>Try another.</b>');
    else this.go('keep', 'Choose the voice you like, then <b>keep it.</b>');
  },
  voiced() { if (this.step === 'voices') this.go('keep', 'Found one you like? <b>Keep it.</b>'); },
  kept() { if (['find', 'voices', 'keep'].includes(this.step)) this.seek(); },
  gather() {
    state.together = true;
    syncSound();
    this.go('together', 'Three sounds collected. Listen: <b>here they are together.</b>');
    this.after(7500, () => this.go('music', 'Now <b>add the music.</b>'));
  },
  tuned(on) {
    if (this.step !== 'music' || !on) return;
    this.go('symphony', 'That is your Starry Night symphony.');
    this.after(7000, () => {
      this.go('free', 'Keep collecting: the cypress, the steeple, and something hidden in the village. Then <b>open the studio</b> to mix it.');
      this.after(14000, () => this.go('done'));
    });
  },
  skip() {
    if (state.album.length) state.together = true;
    syncSound();
    this.go('done');
  },
};
$('#skip').addEventListener('click', () => guide.skip());

// The title. A click anywhere steps into the painting.
$('#veil').addEventListener('click', async () => {
  if (guide.step !== 'title') return;
  $('#veil').classList.add('gone');
  guide.go('enter');
  await wake();
  Object.values(stages).forEach((stage) => stage.enter?.());
  engine.preview('starry-night.sky', favourite('starry-night.sky'));
  if (load('sc.toured', false) || state.artwork !== 'starry-night') return guide.go('done');
  guide.after(1200, () => {
    guide.go('enter', 'You are standing inside The Starry Night.');
    guide.after(3200, () => guide.seek());
  });
});

$('#restart').addEventListener('click', () => {
  ['sc.album', 'sc.title', 'sc.lineage', 'sc.toured', 'sc.music'].forEach((k) => localStorage.removeItem(k));
  location.reload();
});

// ---------- the track library ----------
//
// An entry is { id, artwork, title, maker, base, players }. Each symphony
// belongs to one painting. `base` is the composed track whose stems it plays;
// `players` says which elements are in and how loud. A "mine" entry is the
// visitor's own album for that painting, played with its default composition.

const everyone = (artwork) => ARTWORKS[artwork].sounds.map((s) => member(s.id));

async function buildLibrary() {
  const tracks = await player.list();
  const house = (artwork) => tracks.find((t) => t.default && t.artwork === artwork);
  state.library = [
    ...Object.keys(ARTWORKS).filter(house).map((a) => ({ id: `mine-${a}`, artwork: a, title: MINE[a], maker: null, base: house(a).id, mine: true })),
    ...tracks.filter((t) => !t.default).map((t) => ({ id: t.id, artwork: t.artwork, title: t.title, maker: t.maker, base: t.id, players: everyone(t.artwork) })),
    ...load('sc.pool', []).map((t, i) => {
      const artwork = SOUNDS[t.players[0].sound].artwork;
      return {
        id: `pool-${i}`, artwork, title: t.title, maker: t.maker, base: t.base ?? house(artwork).id, remixedFrom: t.remixedFrom,
        players: t.players.filter((p) => SOUNDS[p.sound].artwork === artwork).map((p) => ({ ...member(p.sound), ...p })),
      };
    }),
  ];
}
const entry = (id = state.playing) => state.library.find((t) => t.id === id);
// The elements playing now: my own album's for this painting, or the guest track's.
const band = () => (entry().mine ? from(entry().artwork) : state.guests);

// Start playing a library entry from the top.
async function play(id, { wind = true } = {}) {
  const e = entry(id);
  if (!e) return;
  state.playing = id;
  await wake();
  if (state.playing !== id) return;
  if (!e.mine) state.guests = e.players.map((p) => ({ ...p, solo: false }));
  if (!player.loaded.has(e.base)) toast('Tuning up…');
  await player.load(e.base);
  await player.voices(e.base, voicing());
  if (state.playing !== id) return; // another track was chosen while this one loaded
  player.use(e.base);
  // On the painting, the music switch has already asked for the music; the studio has its own switch.
  player.setMix(band(), state.view === 'explore' ? true : state.musicOn);
  setAuto(wind && band().length > 0);
  renderChrome();
  renderMixer();
}

// ---------- the studio: mix the symphony ----------
//
// One row per collected element, drawn across the whole piece: its sound layer
// in orange, its music layer in blue, and a blue line for how its loudness
// moves. Click a row to change it: a preset shape, its volume, its voice.

const voicing = () => Object.fromEntries(band().map((p) => [p.sound.split('.')[1], p.variant]));
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const persist = () => { if (entry().mine) save('sc.album', state.album); };

function advice() {
  const e = entry();
  if (!e.mine) return `${e.maker ?? ''}${e.remixedFrom ? `, remixed from ${e.remixedFrom}` : ''}`;
  const art = ARTWORKS[e.artwork], mine = band();
  if (!mine.length) return `Nothing collected from ${art.short} yet. Go back to the painting and keep some sounds.`;
  const missing = art.sounds.find((s) => !inAlbum(s.id) && !s.rare) ?? art.sounds.find((s) => !inAlbum(s.id));
  if (!missing) return `Everything in ${art.short} is playing.`;
  return `Still missing ${BRINGS[missing.id]}: ${missing.rare ? 'look closely at' : 'find'} the ${missing.label.toLowerCase().replace(/^the /, '')}.`;
}

function renderMixer() {
  const e = entry();
  if (!e) return;
  const shown = band(), art = ARTWORKS[e.artwork];
  if (!shown.find((p) => p.sound === state.track)) state.track = shown[0]?.sound ?? null;
  $('#title').value = e.mine ? state.title : e.title;
  $('#title').readOnly = !e.mine;
  $('#guide').textContent = advice();
  $('#music').classList.toggle('on', state.musicOn);
  $('#music').setAttribute('aria-pressed', state.musicOn);
  // Songs for the painting on screen; the tabs switch painting.
  $('#library').innerHTML = state.library.filter((t) => t.artwork === e.artwork).map((t) => `
    <button data-track="${t.id}" class="${t.id === state.playing ? 'on' : ''}">
      <i style="background-image:url(${ARTWORKS[t.artwork].flat.src})"></i>
      <span><b>${esc(t.mine ? (state.title.trim() || t.title) : t.title)}</b>
      <small>${esc(t.mine ? 'your collection, live' : t.maker ?? '')}</small></span>
    </button>`).join('');
  document.body.classList.toggle('guest', !e.mine);
  const ghosts = e.mine ? art.sounds.filter((s) => !inAlbum(s.id)) : [];
  $('#mixer').innerHTML = shown.map((p) => {
    const s = SOUNDS[p.sound];
    return `<div class="track ${p.sound === state.track ? 'sel' : ''} ${p.muted ? 'muted' : ''}" data-sound="${p.sound}">
      <div class="head">
        <div><b>${esc(s.label)}</b><small>${esc(s.variants[p.variant]?.name ?? '')}</small></div>
        <button class="m ${p.muted ? 'on' : ''}" data-act="mute" title="Mute">M</button>
        <button class="s ${p.solo ? 'on' : ''}" data-act="solo" title="Solo: hear only this">S</button>
      </div>
      <div class="lane"><canvas></canvas></div>
    </div>`;
  }).join('') + ghosts.map((s) => `<div class="track ghost">
      <div class="head"><div><b>${esc(s.rare ? 'Something hidden' : s.label)}</b><small>not collected yet</small></div></div>
      <div class="lane"><span>${s.rare ? 'Look closely at the painting to find it' : `Find it in the painting to add ${esc(BRINGS[s.id])}`}</span></div>
    </div>`).join('') + '<div id="playhead"></div>';
  renderInspector();
  drawLanes();
}

// The panel for the selected row.
function renderInspector() {
  const e = entry(), p = band().find((q) => q.sound === state.track), box = $('#inspector');
  if (!p) { box.innerHTML = '<p class="quiet">Collect sounds from the painting and they appear here as rows you can mix.</p>'; return; }
  const s = SOUNDS[p.sound], element = p.sound.split('.')[1];
  const voices = player.loaded.get(e.base)?.info.voices?.[element];
  box.innerHTML = `
    <h4>${esc(s.label)}</h4>
    <p class="quiet">It brings ${esc(BRINGS[p.sound] ?? 'its sound')}.</p>
    <div class="sep"><span>Presets</span></div>
    <div class="chips">${Object.entries(SHAPES).map(([key, sh]) =>
      `<button data-shape="${key}" class="${(p.shape ?? 'auto') === key ? 'on' : ''}" title="${esc(sh.hint)}">${key === 'auto' ? '✦ ' : ''}${sh.name}</button>`).join('')}</div>
    <label class="prop vol"><span>Volume</span><input type="range" min="0" max="1" step="0.01" value="${p.gain}" /></label>
    <div class="prop voice"><span>Voice</span><em>${esc(s.variants[p.variant]?.name ?? '')}</em></div>
    ${voices
      ? `<div class="voicelist">${s.variants.slice(0, voices.count).map((v, i) => `<button data-voice="${i}" class="${i === p.variant ? 'on' : ''}">${esc(v.name)}</button>`).join('')}</div>`
      : '<p class="quiet small">This song was recorded with one voice for each part.</p>'}
    ${e.mine ? '<button class="drop" data-act="drop">Remove from my collection</button>' : ''}`;
}

// Draw every row: the element's two layers across the piece, shaped by its volume and preset.
function drawLanes() {
  const track = player.track;
  document.querySelectorAll('#mixer .track[data-sound]').forEach((row) => {
    const p = band().find((q) => q.sound === row.dataset.sound), canvas = row.querySelector('canvas');
    const w = (canvas.width = canvas.clientWidth * 2), h = (canvas.height = canvas.clientHeight * 2), mid = h / 2;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, w, h);
    if (!track || !p || track.info.artwork !== SOUNDS[p.sound].artwork) return;
    const shape = (SHAPES[p.shape] ?? SHAPES.auto).at, level = (u) => shape(u) * Math.min(1.25, p.gain / 0.8);
    const stems = (layer) => track.stems.find((s) => p.sound === `${track.info.artwork}.${s.element}` && s.layer === layer);
    const music = stems('music'), nature = stems('nature'), bins = 600, bw = w / bins;
    const quiet = p.muted ? 0.25 : 1;
    const bars = (stem, color, scale, off) => {
      if (!stem) return;
      g.fillStyle = color;
      g.globalAlpha = quiet * (off ? 0.25 : 1);
      for (let b = 0; b < bins; b++) {
        const v = Math.min(1, stem.peaks[b] * 8) * level(b / bins) * mid * scale;
        if (v > 0.6) g.fillRect(b * bw, mid - v, bw + 0.6, v * 2);
      }
    };
    bars(music, '#2643d8', 0.95, !state.musicOn);
    bars(nature, '#c97f30', 0.8, false);
    bars(music ?? nature, '#f6ead6', 0.14, false);
    // The loudness line.
    g.globalAlpha = quiet;
    g.strokeStyle = '#3db1ee';
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= w; x += 4) {
      const y = h - 5 - Math.min(1, level(x / w) / 1.25) * (h - 10);
      if (x) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.stroke();
    g.globalAlpha = 1;
  });
}

$('#library').addEventListener('click', (e) => {
  const id = e.target.closest('[data-track]')?.dataset.track;
  if (id && id !== state.playing) play(id);
});
$('#music').addEventListener('click', () => {
  state.musicOn = !state.musicOn;
  save('sc.music', state.musicOn);
  player.setMix(band(), state.musicOn);
  renderMixer();
});
$('#mixer').addEventListener('click', (e) => {
  const row = e.target.closest('.track[data-sound]'), act = e.target.dataset.act;
  if (!row) return;
  const p = band().find((q) => q.sound === row.dataset.sound);
  if (act === 'mute') p.muted = !p.muted;
  else if (act === 'solo') p.solo = !p.solo;
  else if (e.target.closest('.lane') && player.track) {
    // Click along a row to move the playhead there.
    const r = row.querySelector('.lane').getBoundingClientRect();
    player.seek(((e.clientX - r.left) / r.width) * player.track.seconds);
  }
  state.track = p.sound;
  persist();
  renderMixer();
});
$('#inspector').addEventListener('click', (e) => {
  const p = band().find((q) => q.sound === state.track), b = e.target.closest('button');
  if (!p || !b) return;
  if (b.dataset.shape) p.shape = b.dataset.shape;
  else if (b.dataset.voice !== undefined) {
    p.variant = Number(b.dataset.voice);
    if (entry().mine) state.choice[p.sound] = p.variant;
    player.voices(entry().base, voicing()).then(() => drawLanes());
  } else if (b.dataset.act === 'drop') return drop(p.sound);
  persist();
  renderMixer();
});
$('#inspector').addEventListener('input', (e) => {
  const p = band().find((q) => q.sound === state.track);
  if (!p || e.target.type !== 'range') return;
  p.gain = Number(e.target.value);
  persist();
  drawLanes();
});

function albumChanged() {
  save('sc.album', state.album);
  if (entry()?.mine) {
    player.setMix(band(), state.view === 'explore' ? true : state.musicOn);
    player.voices(entry().base, voicing());
  }
  syncSound();
  renderShelf();
  if (state.view === 'album') renderMixer();
}

$('#title').addEventListener('input', (e) => { if (entry().mine) { state.title = e.target.value; save('sc.title', state.title); } });
// Save the mix as a song: it joins the saved songs for this painting.
$('#pass').addEventListener('click', async () => {
  const own = entry(`mine-${entry().artwork}`), mine = from(own.artwork);
  if (!mine.length) return toast(`Collect some sounds from ${ARTWORKS[own.artwork].short} first.`);
  const title = state.title.trim() || `${ARTWORKS[own.artwork].short}, take ${load('sc.pool', []).length + 1}`;
  save('sc.pool', [...load('sc.pool', []), {
    title, maker: 'saved by you', base: own.base,
    players: mine.map(({ sound, gain, muted, variant, shape }) => ({ sound, gain, muted, variant, shape })),
    remixedFrom: state.lineage || null,
  }]);
  await buildLibrary();
  renderMixer();
  toast(`Saved “${title}” to your songs.`);
});

// ---------- views ----------

function show(artwork) {
  state.artwork = artwork;
  if (SOUNDS[state.selected]?.artwork !== artwork) state.selected = null;
  if (!guide.reached('free')) guide.skip(); // the guide is for the first painting
  renderChrome();
  renderCard();
  renderShelf();
  if (state.view === 'album' && !entry(`mine-${artwork}`)) return setView('explore');
  if (state.view === 'album') play(`mine-${artwork}`);
  else syncSound();
}

function setView(view) {
  if (view === 'album' && !entry(`mine-${state.artwork}`)) return toast('A scanned work has its sounds, but no composed music to mix yet.');
  state.view = view;
  document.body.classList.remove('view-explore', 'view-album');
  document.body.classList.add(`view-${view}`);
  if (!guide.reached('done')) guide.go('done');
  state.selected = null;
  renderCard();
  engine.stopAll('tap');
  setAuto(false);
  player.rewind();
  renderChrome();
  renderShelf();
  if (view === 'album') { scape.stop(); play(`mine-${state.artwork}`); }
  else syncSound();
}

function renderChrome() {
  const art = ARTWORKS[state.artwork];
  $('#tabs').innerHTML = Object.values(ARTWORKS).map((a) =>
    `<button data-artwork="${a.id}" class="${a.id === (state.view === 'album' ? entry()?.artwork ?? state.artwork : state.artwork) ? 'on' : ''}">${esc(a.short)}</button>`).join('');
  $('#caption').innerHTML = state.view === 'album' ? '' :
    `<em>${esc(art.moma.title)}</em>, ${esc(art.moma.displayName)}, ${esc(art.moma.dated)} <span class="tag">${art.scanned && !art.moma.inCollection ? 'Scanned · not found in MoMA’s collection' : `${art.scanned ? 'Scanned · in MoMA’s collection · ' : ''}${art.moma.onView ? 'On view at MoMA' : 'Not on view right now'}`}</span>`;
  // In the album, the painting whose symphony is playing is shown.
  document.querySelectorAll('.stagebox').forEach((box) =>
    box.classList.toggle('active', box.dataset.artwork === (state.view === 'album' ? entry()?.artwork ?? state.artwork : state.artwork)));
}

$('#tabs').addEventListener('click', (e) => { if (e.target.dataset.artwork) show(e.target.dataset.artwork); });
$('#toggle').addEventListener('click', () => setView(state.view === 'album' ? 'explore' : 'album'));

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3800);
}

// ---------- the scanner: any artwork, through the camera or a photo ----------

// MoMA object numbers of the works that have a prepared scene and music.
const PREPARED = { 79802: 'starry-night', 79277: 'the-dream' };
let scans = 0, camera = null, scanning = false;
const scanSays = (text) => { $('#scanstatus').textContent = text; };

async function openScanner() {
  $('#scanner').classList.add('on');
  $('#scanner').classList.remove('shot');
  scanSays('');
  try {
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    $('#cam').srcObject = camera;
    $('#scanner').classList.add('live');
  } catch {
    $('#scanner').classList.remove('live');
    scanSays('No camera here. Choose a photo instead.');
  }
}
function closeScanner() {
  camera?.getTracks().forEach((t) => t.stop());
  camera = null;
  $('#scanner').classList.remove('on', 'live', 'shot');
}
// A JPEG no wider or taller than 1280 pixels, as a data URL.
function shrink(source, w, h) {
  const k = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

// Send a photo to be recognised, then open it: the prepared 3D scene if it is
// one of those works, otherwise the photo itself with clickable sounds.
async function scanImage(image, { flat = false } = {}) {
  if (scanning) return null;
  scanning = true;
  $('#shot').src = image;
  $('#scanner').classList.add('shot');
  scanSays('Looking at it…');
  try {
    const res = await fetch(`${BASE}/api/scan`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image }) });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error ?? 'The scan did not work.');
    const known = PREPARED[result.moma?.objectID];
    let id = known;
    if (known && !flat) {
      toast(`${result.moma.title}: stepping into its scene.`);
    } else {
      id = `scan-${++scans}`;
      const art = fromScan(id, result, image);
      if (!art.sounds.length) throw new Error('Nothing in that picture seemed to make a sound. Try another.');
      scanSays(`${art.short}: finding its sounds…`);
      ARTWORKS[id] = art;
      art.sounds.forEach((s) => { SOUNDS[s.id] = { ...s, artwork: id }; });
      await addStage(art);
      toast(`${art.short}${result.scan.artist ? `, ${result.scan.artist}` : ''}: ${art.sounds.length} sounds found. Click the glowing spots.`);
    }
    closeScanner();
    if (state.view === 'album') setView('explore');
    show(id);
    return id;
  } catch (e) {
    scanSays(e.message);
    $('#scanner').classList.remove('shot');
    return null;
  } finally {
    scanning = false;
  }
}

$('#scan').addEventListener('click', openScanner);
// The scanner needs the local server, which holds the keys. A hosted copy has none, so it goes without.
fetch(`${BASE}/api/scan`).then((r) => r.json()).then((j) => { if (!j.error) throw 0; }).catch(() => { $('#scan').hidden = true; });
$('#scanclose').addEventListener('click', closeScanner);
$('#snap').addEventListener('click', () => {
  const v = $('#cam');
  if (!camera || !v.videoWidth) return scanSays('No camera picture yet. Choose a photo instead.');
  scanImage(shrink(v, v.videoWidth, v.videoHeight));
});
$('#pick').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { return scanSays('That file is not a picture this browser can open.'); }
  scanImage(shrink(img, img.naturalWidth, img.naturalHeight));
  URL.revokeObjectURL(img.src);
});

// ---------- crank ----------

const crank = { angle: 0, dragging: false, last: 0, speed: 0, stamp: 0 };
function setAuto(on) {
  state.auto = on;
  $('#auto').classList.toggle('on', on);
  $('#auto').title = on ? 'Stop' : 'Play';
}
$('#auto').addEventListener('click', () => setAuto(!state.auto));
const angleOf = (e) => {
  const r = $('#crank').getBoundingClientRect();
  return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
};
$('#crank').addEventListener('pointerdown', (e) => {
  crank.dragging = true; crank.last = angleOf(e); crank.stamp = performance.now(); crank.speed = 0;
  $('#crank').setPointerCapture(e.pointerId);
  setAuto(false);
});
$('#crank').addEventListener('pointermove', (e) => {
  if (!crank.dragging) return;
  const a = angleOf(e), now = performance.now();
  let d = a - crank.last;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  const dt = Math.max(1, now - crank.stamp) / 1000;
  crank.speed += (d / dt - crank.speed) * 0.35; // radians a second, smoothed
  crank.last = a; crank.stamp = now;
});
const release = () => { crank.dragging = false; crank.speed = 0; };
$('#crank').addEventListener('pointerup', release);
$('#crank').addEventListener('pointercancel', release);

// ---------- welcome: a symphony someone else left ----------

// The most recently passed-on symphony, or else one from the library.
const greeting = () => state.library.filter((t) => t.id.startsWith('pool-')).pop() ?? entry(GREETING) ?? state.library.find((t) => !t.mine);

function renderWelcome() {
  const g = greeting();
  $('#wtitle').textContent = g.title;
  $('#wmaker').textContent = (g.maker ?? '') + (g.remixedFrom ? `, remixed from ${g.remixedFrom}` : '');
  const used = [...new Set(g.players.map((p) => SOUNDS[p.sound].artwork))];
  $('#wthumbs').innerHTML = used.map((id) =>
    `<figure data-artwork="${id}"><img src="${ARTWORKS[id].flat.src}" alt="" /><figcaption>${esc(ARTWORKS[id].short)}</figcaption></figure>`).join('');
}

$('#listen').addEventListener('click', async () => {
  const btn = $('#listen'), g = greeting();
  btn.disabled = true;
  btn.textContent = 'Tuning up…';
  await engine.start();
  await player.load(g.base, (f) => { btn.textContent = `Tuning up… ${Math.round(f * 100)}%`; });
  state.view = 'album';
  document.body.className = 'view-album welcome';
  await play(g.id);
  Object.values(stages).forEach((stage) => stage.enter?.());
  btn.hidden = true;
  $('#wchoice').hidden = false;
  $('#welcome').classList.add('playing');
  // Get the rest ready in the background: the click sounds, and the visitor's own composition.
  for (const id of Object.keys(SOUNDS)) { await new Promise((r) => setTimeout(r, 30)); engine.ensure(id, favourite(id)); }
  player.load(entry(`mine-${state.artwork}`).base);
});

function begin(remix) {
  const g = greeting();
  if (remix) {
    state.artwork = g.artwork;
    state.album = g.players.map((p) => ({ ...member(p.sound), gain: p.gain, muted: p.muted }));
    state.lineage = g.title;
    save('sc.lineage', state.lineage);
  }
  state.welcome = false;
  $('#welcome').classList.add('gone');
  Object.entries(stages).forEach(([id, stage]) => state.album.forEach((p) => {
    if (SOUNDS[p.sound].artwork === id && SOUNDS[p.sound].animal) stage.capture(p.sound);
  }));
  save('sc.album', state.album);
  setView('explore');
  renderCard();
}
$('#remix').addEventListener('click', () => begin(true));
$('#own').addEventListener('click', () => begin(false));

// ---------- every frame ----------

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  if (crank.dragging) {
    if (now - crank.stamp > 120) crank.speed *= 0.8; // holding still
    player.target = Math.max(-2.5, Math.min(2.5, crank.speed / (2 * Math.PI * 0.8)));
  } else {
    player.target = state.auto ? 1 : 0;
  }
  player.tick();
  scape.tick();
  crank.angle += player.rate * dt * 2 * Math.PI * 0.8;
  $('#arm').style.transform = `rotate(${crank.angle}rad)`;
  if (player.track && state.view === 'album') {
    const u = player.time / player.track.seconds;
    if ($('#playhead')) $('#playhead').style.left = `calc(var(--head) + (100% - var(--head)) * ${u.toFixed(4)})`;
    $('#time').textContent = `${clock(player.time)} / ${clock(player.track.seconds)}`;
  }

  const levels = engine.ready ? { ...engine.levels(), ...player.levels() } : {};
  const moving = Math.abs(player.rate) > 0.04;
  for (const stage of Object.values(stages)) {
    if (stage.container.offsetParent === null) continue;
    stage.update(dt, levels, moving ? player.rate : 1, state.view === 'explore' && !state.welcome);
  }
  document.querySelectorAll('.jar, .track[data-sound]').forEach((el) => el.style.setProperty('--level', (levels[el.dataset.sound] ?? 0).toFixed(2)));
  if (state.welcome) {
    document.querySelectorAll('#wthumbs figure').forEach((f) =>
      f.classList.toggle('lit', Object.keys(levels).some((id) => SOUNDS[id].artwork === f.dataset.artwork && levels[id] > 0.12)));
  }
  // The guide's ring follows the thing it is pointing at.
  const spot = guide.step === 'find' && state.view === 'explore' ? stages[state.artwork]?.anchor?.(guide.target[0]) : null;
  $('#ring').classList.toggle('on', !!spot);
  if (spot) $('#ring').style.transform = `translate(${spot.x}px, ${spot.y}px)`;
  requestAnimationFrame(frame);
}

window.addEventListener('resize', () => { if (state.view === 'album') drawLanes(); });

$('#vwork').textContent = `${ARTWORKS[state.artwork].moma.title} · ${ARTWORKS[state.artwork].moma.displayName}, ${/\d{4}/.exec(ARTWORKS[state.artwork].moma.dated)?.[0] ?? ''}`;
document.body.dataset.step = 'title';
document.body.classList.add('guided');
renderChrome();
renderCard();
renderShelf();
buildLibrary().then(renderWelcome);
buildStages().then(() => { renderChrome(); requestAnimationFrame(frame); });

// For checking from the browser console.
window.sc = { engine, player, scape, guide, state, stages, crank, scanImage, shrink };
