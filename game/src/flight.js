// Flight model and game rules. Pure logic, no DOM: step(state, input, dt)
// advances one tick and returns event names for sound and banners.

import { SORTIES, STORM_CELLS, WORLD, terrainHeight } from './world.js';

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function newFlight(sortieIndex) {
  const sortie = SORTIES[sortieIndex];
  return {
    phase: 'title', // title | flying | paused | debrief
    sortieIndex,
    sortie,
    x: WORLD.home.x, y: WORLD.home.alt, z: WORLD.home.z,
    heading: 0, pitch: 0.02, roll: 0,
    speed: 46, throttle: 0.62,
    fuel: sortie.fuel, hull: 100,
    score: 0, combo: 1, bestCombo: 1,
    ringIndex: 0, ringsHit: 0, lanternsGot: 0,
    lanterns: sortie.lanterns.map((l) => ({ ...l })),
    time: 0, message: '', messageUntil: 0,
    outcome: '', outcomeDetail: '', grade: '',
    stall: false, inStorm: false, nearMissCooldown: 0,
    trail: [], shake: 0, seed: 7,
  };
}

export function startFlight(state) {
  const fresh = newFlight(state.sortieIndex);
  fresh.phase = 'flying';
  fresh.message = `Fly to ${fresh.sortie.rings[0].name}`;
  fresh.messageUntil = 4;
  return fresh;
}

function say(state, text, seconds = 3) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

export function targetRing(state) {
  return state.sortie.rings[state.ringIndex] || null;
}

// Bearing/distance helper for HUD guidance.
export function guidance(state) {
  const ring = targetRing(state);
  const goal = ring || { x: WORLD.runway.x, y: 30, z: 0, name: 'Runway' };
  const dx = goal.x - state.x, dz = goal.z - state.z;
  const bearing = Math.atan2(dx, dz);
  return {
    name: goal.name,
    dist: Math.hypot(dx, dz, goal.y - state.y),
    relBearing: wrapAngle(bearing - state.heading),
    altDelta: goal.y - state.y,
  };
}

export function stepFlight(state, input, dt) {
  const events = [];
  if (state.phase !== 'flying') return events;
  state.time += dt;
  const s = state.sortie;

  // --- controls: bank to turn, pitch trades speed for height -------------
  const rollTarget = clamp(input.roll, -1, 1) * 1.05;
  state.roll = lerp(state.roll, rollTarget, 1 - Math.exp(-dt * 3.2));
  state.heading += Math.sin(state.roll) * 0.62 * dt * clamp(52 / Math.max(24, state.speed), 0.6, 1.5);
  const pitchTarget = clamp(input.pitch, -1, 1) * 0.52;
  state.pitch = lerp(state.pitch, pitchTarget, 1 - Math.exp(-dt * 2.4));
  if (input.throttleUp) state.throttle = clamp(state.throttle + dt * 0.45, 0, 1);
  if (input.throttleDown) state.throttle = clamp(state.throttle - dt * 0.45, 0, 1);

  // --- energy: engine, gravity along the flight path, drag ---------------
  const thrust = state.throttle * 13;
  const gravity = -Math.sin(state.pitch) * 21;
  const drag = (state.speed - 30) * 0.24 + Math.abs(state.roll) * 2.2;
  state.speed = clamp(state.speed + (thrust + gravity - drag) * dt, 12, 96);
  state.stall = state.speed < 27;
  if (state.stall) {
    state.pitch = lerp(state.pitch, -0.34, dt * 1.6);
    if (state.time > state.messageUntil) say(state, 'STALL — nose down, add throttle', 1.2);
  }

  // --- wind and storm -----------------------------------------------------
  const gust = Math.sin(state.time * 0.7 + state.z * 0.002) * s.wind;
  state.x += Math.sin(state.heading) * Math.cos(state.pitch) * state.speed * dt + gust * dt * 3;
  state.z += Math.cos(state.heading) * Math.cos(state.pitch) * state.speed * dt;
  state.y += Math.sin(state.pitch) * state.speed * dt - (state.stall ? 9 * dt : 0);
  state.y = Math.min(state.y, 640);
  state.fuel = Math.max(0, state.fuel - dt * (0.55 + state.throttle * 0.85));
  if (state.fuel <= 0) state.throttle = 0;

  state.inStorm = false;
  if (s.storm) {
    for (const cell of STORM_CELLS) {
      const d = Math.hypot(state.x - cell.x, state.y - cell.y, state.z - cell.z);
      if (d < cell.r) {
        state.inStorm = true;
        state.hull -= dt * 2.6;
        state.shake = Math.min(1, state.shake + dt * 3);
        state.roll += Math.sin(state.time * 9) * dt * 0.35;
        if (state.time > state.messageUntil) say(state, 'Storm cell — hull taking damage', 1.4);
        events.push('storm');
      }
    }
  }
  state.shake = Math.max(0, state.shake - dt * 1.8);
  state.nearMissCooldown = Math.max(0, state.nearMissCooldown - dt);

  // --- rings ---------------------------------------------------------------
  const ring = targetRing(state);
  if (ring) {
    const prevZ = state.z - Math.cos(state.heading) * state.speed * dt;
    const crossed = (prevZ - ring.z) * (state.z - ring.z) <= 0 && Math.abs(state.z - ring.z) < 90;
    const radial = Math.hypot(state.x - ring.x, state.y - ring.y);
    if (crossed && radial < ring.r) {
      const centre = radial < ring.r * 0.36;
      const gained = Math.round(ring.points * state.combo * (centre ? 1.5 : 1));
      state.score += gained;
      state.ringsHit++;
      state.combo = Math.min(5, state.combo + 0.5);
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.ringIndex++;
      events.push(centre ? 'ringCentre' : 'ring');
      const next = targetRing(state);
      say(state, `${centre ? 'Dead centre! ' : ''}+${gained} · ${next ? 'Next: ' + next.name : 'All rings — land on the runway'}`, 3.4);
    } else if (crossed && radial < ring.r * 2.1 && state.nearMissCooldown <= 0) {
      state.nearMissCooldown = 4;
      state.combo = 1;
      say(state, `Missed ${ring.name} — circle back through the ring`, 3);
      events.push('miss');
    }
  }

  // --- lanterns -------------------------------------------------------------
  for (const l of state.lanterns) {
    if (!l.taken && Math.hypot(state.x - l.x, state.y - l.y, state.z - l.z) < 34) {
      l.taken = true;
      state.lanternsGot++;
      state.score += 120;
      state.fuel = Math.min(100, state.fuel + 2.5);
      events.push('lantern');
      say(state, '+120 · Lantern collected', 1.6);
    }
  }

  // --- ground, landing, crash ------------------------------------------------
  const ground = Math.max(terrainHeight(state.x, state.z), 0);
  const rw = WORLD.runway;
  const onRunway = Math.abs(state.x - rw.x) < rw.width / 2 + 8 && state.z > rw.z0 && state.z < rw.z1;
  if (state.y <= ground + 3) {
    const descent = -Math.sin(state.pitch) * state.speed;
    const aligned = Math.abs(wrapAngle(state.heading)) < 0.22 || Math.abs(wrapAngle(state.heading - Math.PI)) < 0.22;
    if (onRunway && aligned && state.speed < 58 && descent < 9 && Math.abs(state.roll) < 0.4) {
      finish(state, events, true,
        state.ringIndex >= s.rings.length ? 'Mail delivered' : 'Landed safely',
        `Touchdown at ${Math.round(state.speed * 1.94)} kt, descent ${descent.toFixed(1)} m/s.`);
    } else if (onRunway) {
      finish(state, events, false, 'Rough arrival',
        !aligned ? 'You touched down across the runway.' : state.speed >= 58 ? 'Too fast at touchdown.' : 'Descent too steep at touchdown.');
    } else {
      finish(state, events, false, ground <= 1 ? 'Ditched in the sea' : 'Struck the terrain',
        'The patrol boat fishes you out, soggy but smiling.');
    }
  }
  if (state.hull <= 0 && state.phase === 'flying') {
    finish(state, events, false, 'Hull gave out', 'The storm was stronger than the airframe.');
  }
  if (state.fuel <= 0 && state.y < ground + 60 && state.phase === 'flying' && state.time > state.messageUntil) {
    say(state, 'Fuel empty — glide to the runway', 2);
  }

  // Contrail trail for the renderer.
  state.trail.push({ x: state.x, y: state.y, z: state.z });
  if (state.trail.length > 90) state.trail.shift();
  return events;
}

function finish(state, events, landed, outcome, detail) {
  state.phase = 'debrief';
  state.outcome = outcome;
  state.outcomeDetail = detail;
  if (landed) {
    const ringBonus = state.ringsHit * 150;
    const fuelBonus = Math.round(state.fuel * 6);
    const hullBonus = Math.round(state.hull * 4);
    state.score += ringBonus + fuelBonus + hullBonus;
    state.breakdown = { ringBonus, fuelBonus, hullBonus };
    const frac = state.ringsHit / state.sortie.rings.length;
    state.grade = frac >= 1 && state.hull > 80 ? 'S' : frac >= 0.85 ? 'A' : frac >= 0.6 ? 'B' : frac >= 0.35 ? 'C' : 'D';
    events.push('landed');
  } else {
    state.grade = '—';
    state.breakdown = { ringBonus: 0, fuelBonus: 0, hullBonus: 0 };
    events.push('crash');
  }
}

// Deterministic staged states for screenshots and tests: fly the autopilot
// toward the current ring for a fixed number of ticks.
export function autopilotInput(state) {
  const g = guidance(state);
  return {
    roll: clamp(g.relBearing * 1.6, -1, 1),
    pitch: clamp(g.altDelta / 160, -0.7, 0.7),
    throttleUp: state.speed < 54,
    throttleDown: state.speed > 64,
  };
}

export function stageFlight(sortieIndex, ticks) {
  let state = startFlight(newFlight(sortieIndex));
  for (let i = 0; i < ticks && state.phase === 'flying'; i++) {
    stepFlight(state, autopilotInput(state), 1 / 30);
  }
  return state;
}
