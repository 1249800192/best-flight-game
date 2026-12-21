// Renderer: builds a resolution-independent draw list (ops) for one frame.
// The browser executes ops on Canvas2D; the screenshot tool rasterises the
// same ops, so screenshots are real renders of this code.

import { LANDMARKS, SORTIES, STORM_CELLS, WORLD, terrainColour, terrainHeight } from './world.js';
import { clamp, guidance, targetRing, wrapAngle } from './flight.js';

const TAU = Math.PI * 2;

function project(cam, x, y, z, w, h) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const sin = Math.sin(-cam.heading), cos = Math.cos(-cam.heading);
  const rx = dx * cos - dz * sin;
  const rz = dx * sin + dz * cos;
  if (rz < 8) return null;
  const f = h * 1.05;
  const pitchShift = Math.tan(cam.pitch) * f * 0.55;
  return {
    x: w / 2 + (rx / rz) * f,
    y: h * 0.52 - (dy / rz) * f + pitchShift,
    z: rz,
    scale: f / rz,
  };
}

function poly(ops, pts, colour) {
  if (pts.length >= 3 && pts.every(Boolean)) {
    ops.push({ t: 'poly', pts: pts.map((p) => [p.x, p.y]), c: colour });
  }
}

function drawSky(ops, state, w, h) {
  const s = state.sortie;
  ops.push({ t: 'grad', x: 0, y: 0, w, h, stops: [[0, s.sky[0]], [0.55, s.sky[1]], [0.78, s.sky[2]]] });
  const sunX = w * (0.72 - wrapAngle(state.heading) * 0.25);
  const sunY = h * (0.52 - s.sunAlt) + Math.tan(state.pitch) * h * 0.3;
  ops.push({ t: 'circle', x: sunX, y: sunY, r: h * 0.16, c: 'rgba(255,214,150,0.22)' });
  ops.push({ t: 'circle', x: sunX, y: sunY, r: h * 0.055, c: s.sun });
  // Distant ridge silhouettes.
  for (const [base, amp, colour] of [[0.50, 26, 'rgba(38,58,92,0.55)'], [0.54, 18, 'rgba(28,46,74,0.7)']]) {
    const pts = [[0, h * base + amp]];
    for (let i = 0; i <= 24; i++) {
      const x = (i / 24) * w;
      const y = h * base - Math.abs(Math.sin(i * 1.7 + state.heading * 3 + base * 40)) * amp;
      pts.push([x, y]);
    }
    pts.push([w, h * base + amp]);
    ops.push({ t: 'poly', pts, c: colour });
  }
  // Clouds: deterministic puffs drifting with the world.
  for (let i = 0; i < 26; i++) {
    const cx = ((i * 1733 + 400 - state.x * 0.4) % 5200 + 5200) % 5200 - 2600 + state.x;
    const cz = state.z + 500 + ((i * 977) % 3600);
    const cy = 330 + (i % 5) * 46;
    const p = project(state, cx, cy, cz, w, h);
    if (!p || p.x < -200 || p.x > w + 200) continue;
    const r = clamp(90 * p.scale, 8, 120);
    const c = state.sortie.storm ? 'rgba(70,88,108,0.75)' : 'rgba(255,244,230,0.55)';
    ops.push({ t: 'ellipse', x: p.x, y: p.y, rx: r * 1.7, ry: r * 0.42, c });
    ops.push({ t: 'ellipse', x: p.x - r * 0.6, y: p.y + r * 0.1, rx: r, ry: r * 0.34, c });
    ops.push({ t: 'ellipse', x: p.x + r * 0.7, y: p.y + r * 0.08, rx: r * 1.1, ry: r * 0.36, c });
  }
}

function drawTerrain(ops, state, w, h) {
  const cam = { x: state.x - Math.sin(state.heading) * 46, y: state.y + 15, z: state.z - Math.cos(state.heading) * 46, heading: state.heading, pitch: state.pitch };
  const step = 150, range = 3300;
  const x0 = Math.floor((state.x - range) / step) * step;
  const z0 = Math.floor((state.z - 500) / step) * step;
  const quads = [];
  for (let gz = z0; gz < state.z + range; gz += step) {
    for (let gx = x0; gx < state.x + range; gx += step) {
      const corners = [[gx, gz], [gx + step, gz], [gx + step, gz + step], [gx, gz + step]];
      const pts = corners.map(([x, z]) => project(cam, x, Math.max(terrainHeight(x, z), 0), z, w, h));
      if (pts.some((p) => !p)) continue;
      const centreZ = pts.reduce((a, p) => a + p.z, 0) / 4;
      if (centreZ > range) continue;
      const hgt = terrainHeight(gx + step / 2, gz + step / 2);
      const slope = clamp(1 - Math.abs(terrainHeight(gx + step, gz) - terrainHeight(gx, gz)) / 90, 0.72, 1.05);
      const fogT = clamp(centreZ / range, 0, 1) * 0.45;
      quads.push({ pts, z: centreZ, colour: terrainColour(hgt, slope * (1 - fogT) + fogT * 0.9) });
    }
  }
  quads.sort((a, b) => b.z - a.z);
  for (const q of quads) poly(ops, q.pts, q.colour);
  return cam;
}

function drawRunway(ops, state, cam, w, h) {
  const rw = WORLD.runway;
  const c = [
    [rw.x - rw.width / 2, rw.z0], [rw.x + rw.width / 2, rw.z0],
    [rw.x + rw.width / 2, rw.z1], [rw.x - rw.width / 2, rw.z1],
  ].map(([x, z]) => project(cam, x, 7, z, w, h));
  poly(ops, c, '#3c4148');
  for (let z = rw.z0 + 30; z < rw.z1; z += 52) {
    const a = project(cam, rw.x, 7.5, z, w, h);
    const b = project(cam, rw.x, 7.5, z + 26, w, h);
    if (a && b) ops.push({ t: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y, lw: Math.max(1, a.scale * 2.4), c: '#f4f1e4' });
  }
  // Threshold bars and edge lights.
  for (const z of [rw.z0 + 12, rw.z1 - 12]) {
    for (let i = -2; i <= 2; i++) {
      const p = project(cam, rw.x + i * 8, 7.5, z, w, h);
      if (p) ops.push({ t: 'circle', x: p.x, y: p.y, r: Math.max(1.2, p.scale * 2), c: '#ffd76a' });
    }
  }
  for (let z = rw.z0; z <= rw.z1; z += 64) {
    for (const side of [-1, 1]) {
      const p = project(cam, rw.x + side * (rw.width / 2 + 5), 9, z, w, h);
      if (p) ops.push({ t: 'circle', x: p.x, y: p.y, r: Math.max(1, p.scale * 1.7), c: '#7ce7ff' });
    }
  }
}

function drawLandmark(ops, state, cam, lm, w, h) {
  const ground = Math.max(terrainHeight(lm.x, lm.z), 0);
  const base = project(cam, lm.x, ground, lm.z, w, h);
  const top = project(cam, lm.x, ground + lm.h, lm.z, w, h);
  if (!base || !top || base.z > 4200) return;
  const s = base.scale;
  if (lm.kind === 'lighthouse') {
    const bw = Math.max(2, 11 * s), tw = Math.max(1.4, 6 * s);
    for (let i = 0; i < 5; i++) {
      const y1 = base.y + (top.y - base.y) * (i / 5);
      const y2 = base.y + (top.y - base.y) * ((i + 1) / 5);
      const w1 = bw + (tw - bw) * (i / 5), w2 = bw + (tw - bw) * ((i + 1) / 5);
      ops.push({ t: 'poly', pts: [[base.x - w1, y1], [base.x + w1, y1], [top.x + w2, y2], [top.x - w2, y2]], c: i % 2 ? '#c33d2e' : '#f2ead8' });
    }
    ops.push({ t: 'circle', x: top.x, y: top.y - 4 * s, r: Math.max(2, 7 * s), c: '#ffe9a8' });
    const sweep = state.time * 0.7;
    ops.push({ t: 'poly', pts: [[top.x, top.y - 4 * s], [top.x + Math.cos(sweep) * 260 * s, top.y - 30 * s], [top.x + Math.cos(sweep) * 260 * s, top.y + 18 * s]], c: 'rgba(255,233,168,0.20)' });
  } else if (lm.kind === 'turbine') {
    ops.push({ t: 'line', x1: base.x, y1: base.y, x2: top.x, y2: top.y, lw: Math.max(1.4, 4 * s), c: '#e8edf2' });
    for (let i = 0; i < 3; i++) {
      const a = state.time * 1.9 + (i * TAU) / 3 + lm.x;
      ops.push({ t: 'line', x1: top.x, y1: top.y, x2: top.x + Math.cos(a) * 52 * s, y2: top.y + Math.sin(a) * 52 * s, lw: Math.max(1.2, 3.4 * s), c: '#f4f7fa' });
    }
    ops.push({ t: 'circle', x: top.x, y: top.y, r: Math.max(1.6, 5 * s), c: '#cfd8e0' });
  } else if (lm.kind === 'mast') {
    ops.push({ t: 'line', x1: base.x, y1: base.y, x2: top.x, y2: top.y, lw: Math.max(1.2, 3 * s), c: '#8a5a44' });
    ops.push({ t: 'circle', x: top.x, y: top.y, r: Math.max(2, 5 * s), c: Math.sin(state.time * 4) > 0 ? '#ff5a4e' : '#7a2a24' });
  } else if (lm.kind === 'town') {
    for (let i = 0; i < 26; i++) {
      const bx = lm.x + ((i * 67) % 260) - 130;
      const bz = lm.z + ((i * 113) % 300) - 150;
      const bh = 16 + (i % 5) * 9;
      const g = Math.max(terrainHeight(bx, bz), 0);
      const p1 = project(cam, bx, g, bz, w, h);
      const p2 = project(cam, bx, g + bh, bz, w, h);
      if (!p1 || !p2) continue;
      const bw = Math.max(1.5, 15 * p1.scale);
      ops.push({ t: 'rect', x: p2.x - bw / 2, y: p2.y, w: bw, h: Math.max(2, p1.y - p2.y), c: i % 3 ? '#5a4a52' : '#6e5648' });
      ops.push({ t: 'rect', x: p2.x - bw * 0.28, y: p2.y + (p1.y - p2.y) * 0.3, w: Math.max(1, bw * 0.2), h: Math.max(1, bw * 0.2), c: '#ffd76a' });
    }
  } else if (lm.kind === 'balloon') {
    const bob = Math.sin(state.time * 0.5 + lm.x) * 8;
    const p = project(cam, lm.x, lm.h + bob, lm.z, w, h);
    if (!p) return;
    const r = Math.max(3, 30 * p.scale);
    const cols = ['#d94f3d', '#f2b544', '#3d7ea6', '#7fb069'];
    for (let i = 0; i < 4; i++) {
      ops.push({ t: 'ellipse', x: p.x + (i - 1.5) * r * 0.42, y: p.y, rx: r * 0.34, ry: r, c: cols[(i + Math.floor(lm.x)) % 4] });
    }
    ops.push({ t: 'line', x1: p.x - r * 0.4, y1: p.y + r * 0.85, x2: p.x - r * 0.25, y2: p.y + r * 1.45, lw: 1.4, c: '#3a2e28' });
    ops.push({ t: 'line', x1: p.x + r * 0.4, y1: p.y + r * 0.85, x2: p.x + r * 0.25, y2: p.y + r * 1.45, lw: 1.4, c: '#3a2e28' });
    ops.push({ t: 'rect', x: p.x - r * 0.3, y: p.y + r * 1.45, w: r * 0.6, h: r * 0.42, c: '#7a5230' });
  }
}

function drawRingsAndLanterns(ops, state, cam, w, h) {
  const active = targetRing(state);
  const items = [];
  state.sortie.rings.forEach((ring, i) => items.push({ kind: 'ring', ring, i, z: ring.z }));
  state.lanterns.forEach((l) => { if (!l.taken) items.push({ kind: 'lantern', l, z: l.z }); });
  items.sort((a, b) => b.z - a.z);
  for (const item of items) {
    if (item.kind === 'lantern') {
      const p = project(cam, item.l.x, item.l.y + Math.sin(state.time * 2 + item.l.z) * 3, item.l.z, w, h);
      if (!p || p.z > 2600) continue;
      const r = clamp(9 * p.scale, 2, 26);
      ops.push({ t: 'circle', x: p.x, y: p.y, r: r * 2.1, c: 'rgba(255,190,90,0.20)' });
      ops.push({ t: 'ellipse', x: p.x, y: p.y, rx: r * 0.72, ry: r, c: '#ffb84e' });
      ops.push({ t: 'rect', x: p.x - r * 0.4, y: p.y - r * 1.15, w: r * 0.8, h: r * 0.22, c: '#8a4b2a' });
    } else {
      const { ring, i } = item;
      const p = project(cam, ring.x, ring.y, ring.z, w, h);
      if (!p || p.z > 3800) continue;
      const isActive = ring === active;
      const done = i < state.ringIndex;
      const r = ring.r * p.scale;
      if (r < 3) continue;
      const colour = done ? 'rgba(126,231,160,0.35)' : isActive ? '#ffd76a' : 'rgba(180,220,255,0.55)';
      if (isActive) ops.push({ t: 'ring', x: p.x, y: p.y, r: r * 1.14, lw: Math.max(2, r * 0.05), c: 'rgba(255,215,106,0.35)' });
      ops.push({ t: 'ring', x: p.x, y: p.y, r, lw: clamp(r * 0.09, 2, 16), c: colour });
      ops.push({ t: 'ring', x: p.x, y: p.y, r: r * 0.36, lw: 1.6, c: isActive ? 'rgba(255,240,190,0.8)' : 'rgba(255,255,255,0.25)' });
      if (isActive && p.z < 2200) {
        ops.push({ t: 'text', s: ring.name.toUpperCase(), x: p.x, y: p.y - r - 14, size: clamp(15 * p.scale + 9, 11, 22), c: '#fff3cf', align: 'center', weight: 700 });
      }
    }
  }
  if (state.sortie.storm) {
    for (const cell of STORM_CELLS) {
      const p = project(cam, cell.x, cell.y, cell.z, w, h);
      if (!p || p.z > 3800) continue;
      const r = cell.r * p.scale;
      ops.push({ t: 'ellipse', x: p.x, y: p.y - r * 0.4, rx: r, ry: r * 0.34, c: 'rgba(52,66,84,0.82)' });
      ops.push({ t: 'ellipse', x: p.x, y: p.y + r * 0.25, rx: r * 0.8, ry: r * 0.5, c: 'rgba(90,112,134,0.35)' });
      for (let i = 0; i < 7; i++) {
        const lx = p.x + (i - 3) * r * 0.22;
        ops.push({ t: 'line', x1: lx, y1: p.y + r * 0.1, x2: lx - r * 0.08, y2: p.y + r * 0.85, lw: 1.3, c: 'rgba(190,220,245,0.5)' });
      }
      if (Math.sin(state.time * 2.3 + cell.z) > 0.93) {
        ops.push({ t: 'poly', pts: [[p.x, p.y], [p.x + r * 0.12, p.y + r * 0.5], [p.x - r * 0.02, p.y + r * 0.5], [p.x + r * 0.1, p.y + r * 1.05], [p.x - r * 0.16, p.y + r * 0.42], [p.x - r * 0.03, p.y + r * 0.42]], c: '#ffe98a' });
      }
    }
  }
}

function drawPlane(ops, state, w, h) {
  const cx = w / 2 + Math.sin(state.time * 31) * state.shake * 7;
  const cy = h * 0.70 + Math.sin(state.time * 27) * state.shake * 5;
  const s = h / 720;
  const roll = -state.roll * 0.85;
  const rot = (x, y) => [cx + (x * Math.cos(roll) - y * Math.sin(roll)) * s, cy + (x * Math.sin(roll) + y * Math.cos(roll)) * s];
  // Contrail puffs.
  for (let i = 0; i < 7; i++) {
    const t = i / 7;
    ops.push({ t: 'circle', x: cx - 120 * s - t * 130 * s, y: cy + 26 * s + t * 34 * s, r: (7 + t * 17) * s, c: `rgba(255,255,255,${0.20 - t * 0.15})` });
    ops.push({ t: 'circle', x: cx + 120 * s + t * 130 * s, y: cy + 26 * s + t * 34 * s, r: (7 + t * 17) * s, c: `rgba(255,255,255,${0.20 - t * 0.15})` });
  }
  // Wings with lantern-tip lights.
  ops.push({ t: 'poly', pts: [rot(-18, -6), rot(-168, 30), rot(-158, 48), rot(-16, 22)], c: '#b8433a' });
  ops.push({ t: 'poly', pts: [rot(18, -6), rot(168, 30), rot(158, 48), rot(16, 22)], c: '#c94f42' });
  ops.push({ t: 'poly', pts: [rot(-168, 30), rot(-158, 48), rot(-128, 42), rot(-136, 27)], c: '#f2b544' });
  ops.push({ t: 'poly', pts: [rot(168, 30), rot(158, 48), rot(128, 42), rot(136, 27)], c: '#f2b544' });
  // Tailplane and fin.
  ops.push({ t: 'poly', pts: [rot(-58, 74), rot(58, 74), rot(48, 92), rot(-48, 92)], c: '#a53a32' });
  ops.push({ t: 'poly', pts: [rot(-6, 58), rot(0, 8), rot(10, 58)], c: '#8f312b' });
  // Fuselage.
  ops.push({ t: 'poly', pts: [rot(-21, 66), rot(-24, -6), rot(-13, -58), rot(0, -74), rot(13, -58), rot(24, -6), rot(21, 66), rot(0, 80)], c: '#e8ddc8' });
  ops.push({ t: 'poly', pts: [rot(-21, 66), rot(-24, -6), rot(-13, -58), rot(0, -74), rot(0, 80)], c: '#d9cbae' });
  // Canopy with lit instruments glow.
  ops.push({ t: 'ellipse', x: rot(0, -34)[0], y: rot(0, -34)[1], rx: 15 * s, ry: 25 * s, c: '#274b63' });
  ops.push({ t: 'ellipse', x: rot(-4, -42)[0], y: rot(-4, -42)[1], rx: 6 * s, ry: 12 * s, c: 'rgba(160,225,255,0.75)' });
  ops.push({ t: 'circle', x: rot(-7, -18)[0], y: rot(-7, -18)[1], r: 3.2 * s, c: '#7ce7a0' });
  ops.push({ t: 'circle', x: rot(0, -15)[0], y: rot(0, -15)[1], r: 3.2 * s, c: '#ffd76a' });
  ops.push({ t: 'circle', x: rot(7, -18)[0], y: rot(7, -18)[1], r: 3.2 * s, c: '#ff8a6a' });
  // Propeller blur and spinner.
  ops.push({ t: 'ellipse', x: rot(0, -76)[0], y: rot(0, -76)[1], rx: 52 * s, ry: 9 * s, c: 'rgba(40,36,34,0.30)' });
  ops.push({ t: 'circle', x: rot(0, -76)[0], y: rot(0, -76)[1], r: 8 * s, c: '#c94f42' });
  // Wing-tip lanterns.
  const lt = rot(-163, 38), rt = rot(163, 38);
  ops.push({ t: 'circle', x: lt[0], y: lt[1], r: 13 * s, c: 'rgba(255,90,78,0.30)' });
  ops.push({ t: 'circle', x: lt[0], y: lt[1], r: 5 * s, c: '#ff6a5e' });
  ops.push({ t: 'circle', x: rt[0], y: rt[1], r: 13 * s, c: 'rgba(110,255,160,0.28)' });
  ops.push({ t: 'circle', x: rt[0], y: rt[1], r: 5 * s, c: '#6effa0' });
}

function panel(ops, x, y, w, h) {
  ops.push({ t: 'roundRect', x, y, w, h, r: 12, c: 'rgba(10,20,34,0.62)' });
  ops.push({ t: 'roundRectStroke', x, y, w, h, r: 12, lw: 1.2, c: 'rgba(160,210,240,0.35)' });
}

function gauge(ops, x, y, r, frac, label, value, colour) {
  ops.push({ t: 'circle', x, y, r, c: 'rgba(8,16,28,0.78)' });
  ops.push({ t: 'ring', x, y, r, lw: 2, c: 'rgba(170,215,245,0.5)' });
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ops.push({ t: 'line', x1: x + Math.cos(a) * r * 0.82, y1: y + Math.sin(a) * r * 0.82, x2: x + Math.cos(a) * r * 0.94, y2: y + Math.sin(a) * r * 0.94, lw: 1.6, c: '#cfe6f5' });
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ops.push({ t: 'line', x1: x, y1: y, x2: x + Math.cos(a) * r * 0.78, y2: y + Math.sin(a) * r * 0.78, lw: 3, c: colour });
  ops.push({ t: 'circle', x, y, r: 4, c: '#e8f2fa' });
  ops.push({ t: 'text', s: label, x, y: y + r * 0.52, size: 11, c: '#9fc6de', align: 'center', weight: 700 });
  ops.push({ t: 'text', s: value, x, y: y - r * 0.34, size: 15, c: '#ffffff', align: 'center', weight: 800 });
}

function drawHud(ops, state, w, h) {
  const s = h / 720;
  const headingDeg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
  const knots = Math.round(state.speed * 1.94);
  const altFt = Math.round(state.y * 3.281);
  const g = guidance(state);

  // Top-left: mission panel.
  panel(ops, 18 * s, 16 * s, 300 * s, 96 * s);
  ops.push({ t: 'text', s: state.sortie.title.toUpperCase(), x: 34 * s, y: 44 * s, size: 17 * s, c: '#ffd76a', align: 'left', weight: 800 });
  ops.push({ t: 'text', s: `Rings ${state.ringsHit}/${state.sortie.rings.length}   Lanterns ${state.lanternsGot}   Combo x${state.combo.toFixed(1)}`, x: 34 * s, y: 70 * s, size: 15 * s, c: '#eaf4fc', align: 'left', weight: 600 });
  ops.push({ t: 'text', s: `Score ${state.score.toLocaleString('en-US')}    Time ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`, x: 34 * s, y: 94 * s, size: 15 * s, c: '#bcd9ee', align: 'left', weight: 600 });

  // Top-centre: compass tape with target marker.
  const cw = 380 * s, cx = w / 2 - cw / 2;
  panel(ops, cx, 16 * s, cw, 52 * s);
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round((headingDeg + d) / 15) * 15) % 360 + 360) % 360;
    const x = w / 2 + d * 3 * s;
    if (d % 30 === 0) {
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10).padStart(2, '0');
      ops.push({ t: 'text', s: label, x, y: 42 * s, size: 14 * s, c: deg % 90 === 0 ? '#ffd76a' : '#cfe6f5', align: 'center', weight: 700 });
    }
    ops.push({ t: 'line', x1: x, y1: 48 * s, x2: x, y2: 58 * s, lw: 1.6, c: '#9fc6de' });
  }
  const tx = w / 2 + clamp(g.relBearing * 180 / Math.PI, -58, 58) * 3 * s;
  ops.push({ t: 'poly', pts: [[tx - 7 * s, 20 * s], [tx + 7 * s, 20 * s], [tx, 32 * s]], c: '#ffd76a' });
  ops.push({ t: 'line', x1: w / 2, y1: 18 * s, x2: w / 2, y2: 64 * s, lw: 2, c: '#ffffff' });

  // Top-right: objective.
  panel(ops, w - 318 * s, 16 * s, 300 * s, 96 * s);
  ops.push({ t: 'text', s: 'OBJECTIVE', x: w - 302 * s, y: 42 * s, size: 13 * s, c: '#9fc6de', align: 'left', weight: 800 });
  ops.push({ t: 'text', s: g.name, x: w - 302 * s, y: 68 * s, size: 20 * s, c: '#ffffff', align: 'left', weight: 800 });
  ops.push({ t: 'text', s: `${(g.dist / 1000).toFixed(2)} km · ${g.altDelta >= 0 ? 'climb' : 'descend'} ${Math.abs(Math.round(g.altDelta))} m`, x: w - 302 * s, y: 94 * s, size: 15 * s, c: '#bcd9ee', align: 'left', weight: 600 });

  // Bottom-left gauges: speed, altitude, throttle.
  gauge(ops, 86 * s, h - 92 * s, 62 * s, knots / 190, 'KNOTS', String(knots), state.stall ? '#ff6a5e' : '#7ce7ff');
  gauge(ops, 216 * s, h - 92 * s, 62 * s, altFt / 2100, 'ALT FT', String(altFt), '#ffd76a');
  gauge(ops, 346 * s, h - 92 * s, 62 * s, state.throttle, 'THROTTLE', `${Math.round(state.throttle * 100)}%`, '#6effa0');
  ops.push({ t: 'text', s: `HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, x: 216 * s, y: h - 172 * s, size: 16 * s, c: '#ffffff', align: 'center', weight: 800 });

  // Bottom-right: fuel and hull bars plus minimap.
  panel(ops, w - 300 * s, h - 196 * s, 282 * s, 180 * s);
  const bar = (y, frac, label, colour) => {
    ops.push({ t: 'text', s: label, x: w - 284 * s, y: y + 5 * s, size: 13 * s, c: '#cfe6f5', align: 'left', weight: 800 });
    ops.push({ t: 'roundRect', x: w - 214 * s, y: y - 8 * s, w: 150 * s, h: 14 * s, r: 7 * s, c: 'rgba(255,255,255,0.14)' });
    ops.push({ t: 'roundRect', x: w - 214 * s, y: y - 8 * s, w: 150 * s * clamp(frac, 0, 1), h: 14 * s, r: 7 * s, c: colour });
    ops.push({ t: 'text', s: `${Math.round(frac * 100)}`, x: w - 52 * s, y: y + 5 * s, size: 13 * s, c: '#ffffff', align: 'left', weight: 800 });
  };
  bar(h - 168 * s, state.fuel / 100, 'FUEL', state.fuel < 22 ? '#ff6a5e' : '#ffb84e');
  bar(h - 140 * s, state.hull / 100, 'HULL', state.hull < 35 ? '#ff6a5e' : '#6effa0');
  // Minimap: coast, rings, runway, plane.
  const mx = w - 284 * s, my = h - 118 * s, mw = 250 * s, mh = 88 * s;
  ops.push({ t: 'roundRect', x: mx, y: my, w: mw, h: mh, r: 8 * s, c: 'rgba(18,52,84,0.85)' });
  const mapX = (x) => mx + clamp((x + 900) / 2600, 0, 1) * mw;
  const mapY = (z) => my + mh - clamp((z + 600) / 7200, 0, 1) * mh;
  const coast = [];
  for (let z = -600; z <= 6600; z += 400) coast.push([mapX(120 * Math.sin(z * 0.00045)), mapY(z)]);
  coast.push([mx + mw, my], [mx + mw, my + mh]);
  ops.push({ t: 'poly', pts: coast, c: 'rgba(84,128,84,0.9)' });
  state.sortie.rings.forEach((ring, i) => {
    ops.push({ t: 'circle', x: mapX(ring.x), y: mapY(ring.z), r: i === state.ringIndex ? 5 * s : 3 * s, c: i < state.ringIndex ? '#6effa0' : i === state.ringIndex ? '#ffd76a' : 'rgba(200,230,255,0.7)' });
  });
  ops.push({ t: 'rect', x: mapX(WORLD.runway.x) - 2 * s, y: mapY(WORLD.runway.z1), w: 4 * s, h: 12 * s, c: '#ffffff' });
  const px = mapX(state.x), py = mapY(state.z);
  ops.push({ t: 'poly', pts: [[px + Math.sin(state.heading) * 9 * s, py - Math.cos(state.heading) * 9 * s], [px - 6 * s, py + 6 * s], [px + 6 * s, py + 6 * s]], c: '#ffdf6a' });

  // Centre reticle and guidance arrow.
  ops.push({ t: 'ring', x: w / 2, y: h * 0.46, r: 26 * s, lw: 2, c: 'rgba(255,255,255,0.55)' });
  ops.push({ t: 'line', x1: w / 2 - 44 * s, y1: h * 0.46, x2: w / 2 - 30 * s, y2: h * 0.46, lw: 2.4, c: 'rgba(255,255,255,0.8)' });
  ops.push({ t: 'line', x1: w / 2 + 30 * s, y1: h * 0.46, x2: w / 2 + 44 * s, y2: h * 0.46, lw: 2.4, c: 'rgba(255,255,255,0.8)' });
  if (Math.abs(g.relBearing) > 0.12) {
    const dir = Math.sign(g.relBearing);
    const ax = w / 2 + dir * 92 * s, ay = h * 0.46;
    ops.push({ t: 'poly', pts: [[ax + dir * 18 * s, ay], [ax - dir * 10 * s, ay - 13 * s], [ax - dir * 10 * s, ay + 13 * s]], c: '#ffd76a' });
  }

  // Message banner.
  if (state.message && state.time < state.messageUntil) {
    const tw = Math.max(340 * s, state.message.length * 12.5 * s);
    panel(ops, w / 2 - tw / 2, h * 0.145, tw, 46 * s);
    ops.push({ t: 'text', s: state.message, x: w / 2, y: h * 0.145 + 30 * s, size: 19 * s, c: '#fff3cf', align: 'center', weight: 800 });
  }
  if (state.stall) {
    ops.push({ t: 'text', s: 'STALL', x: w / 2, y: h * 0.34, size: 34 * s, c: '#ff6a5e', align: 'center', weight: 900 });
  }
}

function drawTitle(ops, state, w, h, unlocked, best) {
  const s = h / 720;
  ops.push({ t: 'rect', x: 0, y: 0, w, h, c: 'rgba(6,14,28,0.34)' });
  ops.push({ t: 'text', s: 'LANTERN COAST', x: w / 2, y: h * 0.185, size: 72 * s, c: '#fff6dd', align: 'center', weight: 900 });
  ops.push({ t: 'text', s: 'P A T R O L', x: w / 2, y: h * 0.20 + 66 * s, size: 38 * s, c: '#ffd76a', align: 'center', weight: 900 });
  ops.push({ t: 'text', s: 'Fly the mail plane through the sky rings and bring her home.', x: w / 2, y: h * 0.20 + 104 * s, size: 20 * s, c: '#eaf4fc', align: 'center', weight: 600 });
  const bw = 560 * s, bx = w / 2 - bw / 2;
  let y = h * 0.46;
  SORTIES.forEach((sortie, i) => {
    const selected = i === state.sortieIndex;
    const locked = i > unlocked;
    panel(ops, bx, y, bw, 64 * s);
    if (selected) ops.push({ t: 'roundRectStroke', x: bx, y, w: bw, h: 64 * s, r: 12 * s, lw: 3, c: '#ffd76a' });
    ops.push({ t: 'text', s: `${locked ? '🔒 ' : ''}${sortie.title}`, x: bx + 24 * s, y: y + 28 * s, size: 20 * s, c: locked ? '#8aa4ba' : '#ffffff', align: 'left', weight: 800 });
    ops.push({ t: 'text', s: `${sortie.rings.length} rings · ${sortie.time} · best ${best[i] ? best[i].toLocaleString('en-US') : '—'}`, x: bx + 24 * s, y: y + 52 * s, size: 15 * s, c: '#bcd9ee', align: 'left', weight: 600 });
    y += 78 * s;
  });
  ops.push({ t: 'text', s: state.sortie.brief, x: w / 2, y: y + 16 * s, size: 17 * s, c: '#fff3cf', align: 'center', weight: 600 });
  ops.push({ t: 'text', s: 'ENTER / TAP  take off      ↑↓ pitch · ←→ bank · SHIFT/CTRL throttle · mouse steers · P pause', x: w / 2, y: h - 34 * s, size: 16 * s, c: '#d7ecfa', align: 'center', weight: 700 });
}

function drawDebrief(ops, state, w, h) {
  const s = h / 720;
  ops.push({ t: 'rect', x: 0, y: 0, w, h, c: 'rgba(6,14,28,0.45)' });
  const bw = 620 * s, bh = 430 * s, bx = w / 2 - bw / 2, by = h / 2 - bh / 2;
  panel(ops, bx, by, bw, bh);
  ops.push({ t: 'text', s: state.outcome.toUpperCase(), x: w / 2, y: by + 66 * s, size: 40 * s, c: '#ffd76a', align: 'center', weight: 900 });
  ops.push({ t: 'text', s: state.outcomeDetail, x: w / 2, y: by + 102 * s, size: 17 * s, c: '#eaf4fc', align: 'center', weight: 600 });
  ops.push({ t: 'circle', x: w / 2, y: by + 178 * s, r: 52 * s, c: 'rgba(255,215,106,0.16)' });
  ops.push({ t: 'ring', x: w / 2, y: by + 178 * s, r: 52 * s, lw: 3, c: '#ffd76a' });
  ops.push({ t: 'text', s: state.grade, x: w / 2, y: by + 198 * s, size: 58 * s, c: '#fff6dd', align: 'center', weight: 900 });
  const rows = [
    ['Rings', `${state.ringsHit}/${state.sortie.rings.length}`],
    ['Lanterns', String(state.lanternsGot)],
    ['Best combo', `x${state.bestCombo.toFixed(1)}`],
    ['Fuel / hull left', `${Math.round(state.fuel)}% / ${Math.round(state.hull)}%`],
    ['Final score', state.score.toLocaleString('en-US')],
  ];
  rows.forEach(([k, v], i) => {
    const y = by + 268 * s + i * 30 * s;
    ops.push({ t: 'text', s: k, x: bx + 70 * s, y, size: 17 * s, c: '#bcd9ee', align: 'left', weight: 600 });
    ops.push({ t: 'text', s: v, x: bx + bw - 70 * s, y, size: 17 * s, c: '#ffffff', align: 'right', weight: 800 });
  });
  ops.push({ t: 'text', s: 'ENTER  fly again      ESC  title', x: w / 2, y: by + bh - 24 * s, size: 16 * s, c: '#ffd76a', align: 'center', weight: 800 });
}

export function buildScene(state, w, h, meta = {}) {
  const ops = [];
  drawSky(ops, state, w, h);
  const cam = drawTerrain(ops, state, w, h);
  drawRunway(ops, state, cam, w, h);
  const landmarks = [...LANDMARKS].sort((a, b) => Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
  for (const lm of landmarks) drawLandmark(ops, state, cam, lm, w, h);
  drawRingsAndLanterns(ops, state, cam, w, h);
  ops.push({ t: 'rect', x: 0, y: 0, w, h, c: state.sortie.fog });
  drawPlane(ops, state, w, h);
  if (state.phase === 'title') drawTitle(ops, state, w, h, meta.unlocked ?? 2, meta.best ?? []);
  else if (state.phase === 'debrief') drawDebrief(ops, state, w, h);
  else {
    drawHud(ops, state, w, h);
    if (state.phase === 'paused') {
      ops.push({ t: 'rect', x: 0, y: 0, w, h, c: 'rgba(6,14,28,0.45)' });
      ops.push({ t: 'text', s: 'PAUSED', x: w / 2, y: h * 0.46, size: 54 * (h / 720), c: '#fff6dd', align: 'center', weight: 900 });
      ops.push({ t: 'text', s: 'P resume · ESC title', x: w / 2, y: h * 0.46 + 44 * (h / 720), size: 18 * (h / 720), c: '#d7ecfa', align: 'center', weight: 700 });
    }
  }
  return ops;
}

// Execute ops on a Canvas2D context (browser).
export function paintOps(ctx, ops, w, h) {
  for (const op of ops) {
    ctx.fillStyle = op.c || '#fff';
    ctx.strokeStyle = op.c || '#fff';
    if (op.t === 'rect') ctx.fillRect(op.x, op.y, op.w, op.h);
    else if (op.t === 'grad') {
      const g = ctx.createLinearGradient(0, op.y, 0, op.y + op.h);
      for (const [t, c] of op.stops) g.addColorStop(t, c);
      ctx.fillStyle = g;
      ctx.fillRect(op.x, op.y, op.w, op.h);
    } else if (op.t === 'poly') {
      ctx.beginPath();
      op.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fill();
    } else if (op.t === 'circle') {
      ctx.beginPath(); ctx.arc(op.x, op.y, Math.max(0, op.r), 0, TAU); ctx.fill();
    } else if (op.t === 'ellipse') {
      ctx.beginPath(); ctx.ellipse(op.x, op.y, Math.max(0, op.rx), Math.max(0, op.ry), 0, 0, TAU); ctx.fill();
    } else if (op.t === 'ring') {
      ctx.lineWidth = op.lw;
      ctx.beginPath(); ctx.arc(op.x, op.y, Math.max(0, op.r), 0, TAU); ctx.stroke();
    } else if (op.t === 'line') {
      ctx.lineWidth = op.lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(op.x1, op.y1); ctx.lineTo(op.x2, op.y2); ctx.stroke();
    } else if (op.t === 'roundRect' || op.t === 'roundRectStroke') {
      ctx.beginPath();
      ctx.roundRect(op.x, op.y, op.w, op.h, op.r);
      if (op.t === 'roundRect') ctx.fill(); else { ctx.lineWidth = op.lw; ctx.stroke(); }
    } else if (op.t === 'text') {
      ctx.font = `${op.weight || 600} ${op.size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = op.align || 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 4;
      ctx.fillText(op.s, op.x, op.y);
      ctx.shadowBlur = 0;
    }
  }
}
