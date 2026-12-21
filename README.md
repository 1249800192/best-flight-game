# best-flight-game

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/1249800192/best-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/1249800192/best-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Lantern Coast Patrol** — fly the mail plane through sky rings over a lantern-lit coast at dawn, dusk and through a storm line, collect drifting lanterns, and land on the runway before the fuel runs dry.

## How it plays

- **Three sorties** over one recognisable coastline: Dawn Coast (8 rings), Dusk Harbour (10 tighter rings past balloons and turbines), Storm Line (12 rings, gusts and hull-chewing storm cells). Finishing a sortie unlocks the next; best scores persist.
- **A real little flight model**: bank to turn, pitch trades speed for height, work the throttle, mind the stall — too slow and the nose drops until you recover.
- **Chase view over low-poly terrain**: sea, shoreline, pine ridges, copper cliffs, offshore islands, a striped lighthouse with a sweeping beam, spinning turbines, balloon lane, two lantern-lit towns and a runway with edge lights.
- **Full instruments**: compass tape with target marker, objective panel with distance and climb/descent, airspeed / altitude / throttle gauges, heading readout, fuel and hull bars, and a live minimap of coast, rings and runway.
- **Scoring**: rings pay more as the course goes on, dead-centre threading pays 1.5×, combos build to ×5, lanterns pay and top up fuel, and a gentle touchdown adds ring, fuel and hull bonuses with an S–D grade and a debrief that explains a rough arrival.
- **Sound**: synthesised engine and wind tied to throttle and airspeed, chimes for rings and lanterns. `M` mutes.

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ or W / S | pitch (climb / descend) |
| ← / → or A / D | bank and turn |
| Shift / Ctrl (or E / Q) | throttle up / down |
| Mouse | steer |
| Touch drag | steer |
| Enter / tap | take off, fly again |
| P | pause · Esc title · M mute |

## Run it

Static files, fully offline, no network requests, no build step, no dependencies:

```sh
node serve.ts
# then open http://localhost:8080
```

Or open `game/index.html` through any static file server. Node 22.18+ runs the hand-in program:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json` with the vendored make.fun library.

## Layout

- `game/index.html` — the page; loads `game/src/main.js`
- `game/src/world.js` — sorties, ring courses, landmarks, deterministic terrain
- `game/src/flight.js` — pure flight model and rules (no DOM), plus an autopilot used for staged frames and tests
- `game/src/render.js` — builds a draw list per frame; the browser paints it on Canvas2D
- `game/src/audio.js` — WebAudio engine, wind and chimes
- `game/src/main.js` — input, loop, persistence, `?shot=` staged frames
- `tools/shots.mjs` + `tools/raster.py` — export staged frames from the game's own renderer and rasterise the screenshots
- `tools/test.mjs` — headless checks: the autopilot threads every ring of sortie 1, terrain and scoring invariants hold
- `main.ts`, `vendor/makefun-game.ts` — the make.fun hand-in program and its vendored library

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
