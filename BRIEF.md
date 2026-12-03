# The Sound Collector — project brief

Condensed from Nicole's concept brief, plus decisions made on 2026-12-02. Where this file and `CONTRACT.md` disagree, `CONTRACT.md` wins.

## The idea

The Sound Collector lets you hear MoMA's paintings. Point at a painting, tap something in it, and you pocket the sound it would make (all sounds are imagined). You also catch the animals hiding in the art; each one joins your Animal Orchestra as an instrument. In the studio you layer your sounds into a one-minute soundscape, then "crank" it: a hand-crank music box plays it back, and the speed and direction you turn sets the tempo. Your finished track is what the next visitor hears when they open the app, so the collection becomes a chain of strangers passing songs through the same paintings.

Three parts: the scanner (collect), the studio (compose), the Crank Box (perform). We are building the web app, with an on-screen crank standing in for the physical box.

## Context: MoMA Creative Sprint

- Prompt: "Create Connections". Teams of two. Must include a digitally native component.
- Final: a three-minute pitch on a single shared laptop, later this week. Five judging criteria, each out of 10.
- So: the demo runs in a laptop browser, full laptop layout, and has to be flawless on one rehearsed path.

## Decisions (Nicole, 2026-12-02)

- Demo artworks: Van Gogh, The Starry Night, and Rousseau, The Dream. These two get hand-made, polished treatment and Blender visuals.
- It must also work for any artwork: live AI (vision finds the sound-making elements, AI generates the sounds), using MoMA's Collection API for artwork data.
- Layout: full laptop layout, not a phone frame.
- Visuals: live 3D inside the app, exported from Blender, reacting to taps, the track and crank speed.

## Visitor journey

1. Open and listen: a previous visitor's track is already playing. As each sound plays, the painting it came from lights up. Buttons: "Remix this" or "Start my own".
2. Find a painting. It "wakes up": soft glowing spots appear over the things that make sound.
3. Tap to listen. A one-line note about the art pops up.
4. Collect it. The sound lands like a specimen in a jar, labelled with painting, element and time.
5. Spot an animal: a special capture moment. It wiggles, makes its call and hops into the orchestra pit.
6. Keep hunting. Each painting hides one rare sound that only turns up if you look closely.
7. Compose in the studio: drag sounds onto a timeline, layer, set volume and fades, drop in the orchestra.
8. Crank it: sound only plays while you turn; speed is tempo; backwards plays in reverse; stopping winds down like a music box.
9. Pass it on: name the track; it joins the pool that greets the next visitor.

## The Starry Night (Van Gogh, 1889) — MoMA object 79802, on view

Van Gogh painted the view from his window at the asylum in Saint-Rémy, adding a village from imagination. The sky is the loudest thing in it.

| Tap this | You collect |
|---|---|
| Swirling sky | Wind rushing in long loops |
| Cypress tree | Branches creaking and rustling |
| Stars | A high, shimmering chime for each star |
| Crescent moon | A low, glowing hum |
| Church steeple | A distant bell tolling once |
| Rare: the dark village houses | A dog barking far away |

Visual direction: animate the swirls as flowing wind, make the stars pulse with a chime when tapped, sway the cypress, ring the church bell. MoMA has already published an interactive 3D Starry Night, so sound has to be what makes ours different.

## The Dream (Rousseau, 1910) — MoMA object 79277, not on view

Rousseau never left France: his jungle came from Paris's natural history museum and the Jardin des Plantes. His poem for the painting describes a snake charmer blowing his flute, so this one already has music in it. It is the "orchestra pit" painting.

| Tap this | You collect |
|---|---|
| Giant leaves | Rustling jungle foliage |
| Lotus flowers | Water dripping off petals |
| The snake charmer's flute | A flute melody drifting through the trees |
| The moon | Night insects buzzing |

| Animal | Section | What it plays |
|---|---|---|
| Lion and lioness | Timpani | A rolling roar on the big beats |
| Elephant | Brass | A trumpet blast for the fanfare |
| Birds | Woodwinds | Bright, fluttering flute lines |
| Monkeys | Percussion | Chattering woodblock rhythms |
| Snake | Shaker | A steady hiss that keeps the beat |

Visual direction: flat, layered, crisp outlines. Split into four or five depth layers (front leaves, sofa, animals, back trees, sky) for parallax. Put each animal behind a leaf, so tapping makes the leaves part and the animal step out.

## The Animal Orchestra

- The orchestra starts as a row of empty chairs, one per section. Empty chairs give hints about where to look.
- In the studio the orchestra plays a short tune with each animal on its own part; mute one, solo one, or let them all play.
- The crank speed sets the orchestra's tempo.

## The studio

Collection of jar cards (tap to preview); a timeline with lanes; stretch, loop and slide clips; per-layer volume and fades; an orchestra lane; a friendly guide that suggests what is missing and where to find it; remix lineage ("remixed from Night Pond"); name the track.

## The Crank Box (physical, not built here)

A shoebox-sized wooden music box with a brass crank and a small window where a punched paper strip scrolls past as the music plays. The web app's crank mode should echo this: a crank you turn, a punched strip scrolling, the scene moving at the speed you turn.
