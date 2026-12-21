// Lantern Coast Patrol — browser entry: input, game loop, persistence and
// deterministic ?shot= staged frames for screenshots.

import { SORTIES } from './world.js';
import { newFlight, stageFlight, startFlight, stepFlight, clamp } from './flight.js';
import { buildScene, paintOps } from './render.js';
import { SoundDeck } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundDeck();

const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

let unlocked = clamp(store.get('lcp-unlocked', 0), 0, SORTIES.length - 1);
let best = store.get('lcp-best', []);
let state = newFlight(0);
state.allSorties = SORTIES;

const keys = new Set();
let mouseSteer = null;
let touchSteer = null;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
}
window.addEventListener('resize', resize);
resize();

function selectSortie(i) {
  if (i > unlocked) return;
  state = newFlight(i);
  state.allSorties = SORTIES;
}

function takeOff() {
  sound.ensure();
  state = startFlight(state);
  state.allSorties = SORTIES;
}

function toTitle() {
  const i = state.sortieIndex;
  state = newFlight(i);
  state.allSorties = SORTIES;
}

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  sound.ensure();
  if (state.phase === 'title') {
    if (k === 'enter' || k === ' ') takeOff();
    if (k === 'arrowdown' || k === 's') selectSortie(Math.min(SORTIES.length - 1, state.sortieIndex + 1));
    if (k === 'arrowup' || k === 'w') selectSortie(Math.max(0, state.sortieIndex - 1));
    if (['1', '2', '3'].includes(k)) selectSortie(Number(k) - 1);
  } else if (state.phase === 'flying') {
    if (k === 'p') state.phase = 'paused';
    if (k === 'escape') toTitle();
    if (k === 'm') sound.toggleMute();
  } else if (state.phase === 'paused') {
    if (k === 'p' || k === 'enter') state.phase = 'flying';
    if (k === 'escape') toTitle();
  } else if (state.phase === 'debrief') {
    if (k === 'enter' || k === ' ') takeOff();
    if (k === 'escape') toTitle();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') {
    mouseSteer = {
      roll: clamp((e.clientX / window.innerWidth - 0.5) * 2.4, -1, 1),
      pitch: clamp((0.5 - e.clientY / window.innerHeight) * 2.0, -1, 1),
    };
  }
});
canvas.addEventListener('pointerdown', (e) => {
  sound.ensure();
  if (state.phase === 'title') {
    // Tap a sortie row to select, tap again (or anywhere low) to take off.
    const yFrac = e.clientY / window.innerHeight;
    const row = Math.floor((yFrac - 0.46) / 0.108);
    if (row >= 0 && row < SORTIES.length && row !== state.sortieIndex) selectSortie(row);
    else takeOff();
  } else if (state.phase === 'debrief') takeOff();
  else if (state.phase === 'paused') state.phase = 'flying';
  touchSteer = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => { touchSteer = null; });
canvas.addEventListener('pointercancel', () => { touchSteer = null; });

function readInput() {
  let roll = 0, pitch = 0;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('arrowup') || keys.has('w')) pitch += 0.85;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 0.85;
  if (roll === 0 && pitch === 0 && mouseSteer) ({ roll, pitch } = mouseSteer);
  if (touchSteer) {
    roll = clamp((touchSteer.x / window.innerWidth - 0.5) * 2.6, -1, 1);
    pitch = clamp((0.55 - touchSteer.y / window.innerHeight) * 2.2, -1, 1);
  }
  return {
    roll, pitch,
    throttleUp: keys.has('shift') || keys.has('e'),
    throttleDown: keys.has('control') || keys.has('q'),
  };
}

let last = performance.now();
let recordedDebrief = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state.phase === 'flying') {
    recordedDebrief = false;
    // Two physics substeps keep ring crossing detection honest at low fps.
    for (const event of stepFlight(state, readInput(), dt / 2)) sound.event(event);
    for (const event of stepFlight(state, readInput(), dt / 2)) sound.event(event);
  }
  if (state.phase === 'title') {
    // Slow scenic drift behind the title.
    state.time += dt;
    state.heading = Math.sin(state.time * 0.05) * 0.22;
    state.roll = Math.sin(state.time * 0.4) * 0.08;
    state.z += dt * 9;
    if (state.z > 2600) state.z = -420;
  }
  if (state.phase === 'debrief' && !recordedDebrief) {
    recordedDebrief = true;
    if (state.grade !== '—') {
      best[state.sortieIndex] = Math.max(best[state.sortieIndex] || 0, state.score);
      store.set('lcp-best', best);
      if (state.ringsHit >= Math.ceil(state.sortie.rings.length * 0.6)) {
        unlocked = Math.max(unlocked, Math.min(SORTIES.length - 1, state.sortieIndex + 1));
        store.set('lcp-unlocked', unlocked);
      }
    }
  }
  sound.update(state);
  paintOps(ctx, buildScene(state, canvas.width, canvas.height, { unlocked, best }), canvas.width, canvas.height);
  requestAnimationFrame(frame);
}

// Deterministic staged frames: ?shot=title|ring|dusk|storm|debrief
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  if (shot === 'title') {
    state = newFlight(0);
    state.z = 700; state.y = 210; state.time = 12;
    unlocked = 2;
  } else if (shot === 'ring') {
    state = stageFlight(0, 900);
  } else if (shot === 'dusk') {
    state = stageFlight(1, 1600);
  } else if (shot === 'storm') {
    state = stageFlight(2, 1650);
  } else if (shot === 'debrief') {
    state = stageFlight(0, 900);
    state.phase = 'debrief';
    state.outcome = 'Mail delivered';
    state.outcomeDetail = 'Touchdown at 96 kt, descent 2.1 m/s.';
    state.grade = 'S';
    state.ringsHit = 8; state.lanternsGot = 11; state.bestCombo = 4.5;
    state.fuel = 38; state.hull = 94; state.score = 12480;
  }
  state.allSorties = SORTIES;
  paintOps(ctx, buildScene(state, canvas.width, canvas.height, { unlocked, best }), canvas.width, canvas.height);
} else {
  requestAnimationFrame(frame);
}
