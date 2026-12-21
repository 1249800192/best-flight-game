// Headless checks: node tools/test.mjs
import assert from 'node:assert';
import { newFlight, stageFlight, startFlight, stepFlight, autopilotInput } from '../game/src/flight.js';
import { SORTIES, terrainHeight } from '../game/src/world.js';
import { buildScene } from '../game/src/render.js';

// Terrain: sea west, land east, flat airfield.
assert.ok(terrainHeight(-900, 1000) < 2, 'sea to the west');
assert.ok(terrainHeight(1400, 2000) > 40, 'ridges to the east');
assert.ok(Math.abs(terrainHeight(420, 0) - 6) < 2, 'runway plateau');

// The autopilot threads every ring of sortie 1 with fuel to spare.
const s1 = stageFlight(0, 4200);
assert.equal(s1.ringsHit, SORTIES[0].rings.length, `sortie 1 rings ${s1.ringsHit}`);
assert.ok(s1.score > 8000, `sortie 1 score ${s1.score}`);

// Sortie 2 autopilot clears most rings; sortie 3 survives deep into the course.
const s2 = stageFlight(1, 4200);
assert.ok(s2.ringsHit >= 8, `sortie 2 rings ${s2.ringsHit}`);
const s3 = stageFlight(2, 2600);
assert.ok(s3.ringsHit >= 5, `sortie 3 rings ${s3.ringsHit}`);

// Stall: throttle idle and nose high bleeds speed into a stall warning.
let st = startFlight(newFlight(0));
st.throttle = 0;
for (let i = 0; i < 600 && !st.stall; i++) stepFlight(st, { roll: 0, pitch: 1 }, 1 / 30);
assert.ok(st.stall || st.phase === 'debrief', 'stall or ground contact');

// Renderer produces a rich draw list for title and flight at 1280x720.
for (const state of [newFlight(0), stageFlight(0, 900), stageFlight(2, 1650)]) {
  const ops = buildScene(state, 1280, 720, { unlocked: 2, best: [] });
  assert.ok(ops.length > 700, `ops ${ops.length}`);
  assert.ok(ops.some((o) => o.t === 'text' && /LANTERN|Sortie|OBJECTIVE/.test(o.s)), 'hud/title text present');
}

// Determinism: same staged flight, same score and position.
const a = stageFlight(1, 1600), b = stageFlight(1, 1600);
assert.equal(a.score, b.score);
assert.equal(a.x, b.x);

console.log('all checks passed', { s1: s1.score, s2rings: s2.ringsHit, s3rings: s3.ringsHit });
