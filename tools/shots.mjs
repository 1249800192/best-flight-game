// Export deterministic staged frames as draw-op JSON for tools/raster.py.
// The ops come from the game's own renderer, so screenshots are real renders
// of the shipped code: node tools/shots.mjs && python3 tools/raster.py

import { mkdirSync, writeFileSync } from 'node:fs';
import { newFlight, stageFlight } from '../game/src/flight.js';
import { buildScene } from '../game/src/render.js';

const W = 1280, H = 720;
const frames = [];

const title = newFlight(0);
title.z = 700; title.y = 210; title.time = 12;
frames.push({ name: '1-title', state: title, meta: { unlocked: 2, best: [12480, 0, 0] } });

frames.push({ name: '2-ring-run', state: stageFlight(0, 900), meta: {} });
frames.push({ name: '3-dusk-harbour', state: stageFlight(1, 1600), meta: {} });
frames.push({ name: '4-storm-line', state: stageFlight(2, 1650), meta: {} });

mkdirSync(new URL('./frames/', import.meta.url), { recursive: true });
for (const frame of frames) {
  const ops = buildScene(frame.state, W, H, frame.meta);
  const path = new URL(`./frames/${frame.name}.json`, import.meta.url);
  writeFileSync(path, JSON.stringify({ w: W, h: H, ops }));
  const s = frame.state;
  console.log(frame.name, 'ops', ops.length, 'phase', s.phase, 'rings', s.ringsHit, 'score', s.score,
    'pos', Math.round(s.x), Math.round(s.y), Math.round(s.z));
}
