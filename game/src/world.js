// Lantern Coast Patrol — world definition: three sorties over one recognisable
// coastline. Pure data and pure functions; no DOM, so the same modules drive
// the browser game, the headless flight tests and the screenshot renderer.

export const WORLD = {
  seaLevel: 0,
  runway: { x: 420, z0: -260, z1: 240, width: 46, heading: 0 },
  home: { x: 420, z: -420, alt: 130 },
};

const RING_NAMES = [
  'Harbour Gate', 'Lighthouse Turn', 'Pine Ridge', 'River Bend',
  'Balloon Lane', 'Turbine Gap', 'Ember Cliffs', 'Lantern Row',
  'Fog Bell', 'Gull Stack', 'Copper Bluff', 'Final Approach',
];

function ringCourse(count, spacing, sway, climb) {
  const rings = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    rings.push({
      name: RING_NAMES[i % RING_NAMES.length],
      x: 420 + Math.sin(i * 1.35) * sway + (i % 3 - 1) * 90,
      y: 150 + Math.sin(i * 0.9 + 0.6) * climb + t * 60,
      z: 520 + i * spacing,
      r: 58 - t * 16,
      points: 300 + i * 60,
    });
  }
  return rings;
}

function lanternLine(rings) {
  const out = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let k = 1; k <= 2; k++) {
      const t = k / 3;
      out.push({
        x: a.x + (b.x - a.x) * t + (k === 1 ? 55 : -55),
        y: a.y + (b.y - a.y) * t + 18,
        z: a.z + (b.z - a.z) * t,
        taken: false,
      });
    }
  }
  return out;
}

export const SORTIES = [
  {
    id: 'dawn', title: 'Sortie 1 · Dawn Coast', brief: 'Thread eight sky rings from the harbour to the ember cliffs, then land before the fuel runs dry.',
    sky: ['#1d3a6e', '#7fb2d9', '#f6c98b'], sun: '#ffd9a0', sunAlt: 0.16,
    fog: 'rgba(246,201,139,0.20)', wind: 0.4, storm: 0, fuel: 100, time: '06:12',
    rings: ringCourse(8, 620, 300, 55),
  },
  {
    id: 'dusk', title: 'Sortie 2 · Dusk Harbour', brief: 'Ten tighter rings past the balloon lane and the turbines. The town lights are coming on — bring the mail home.',
    sky: ['#241a4d', '#8a4b7a', '#ff9d6c'], sun: '#ffb37a', sunAlt: 0.07,
    fog: 'rgba(255,157,108,0.16)', wind: 1.1, storm: 0, fuel: 92, time: '19:04',
    rings: ringCourse(10, 560, 380, 75),
  },
  {
    id: 'storm', title: 'Sortie 3 · Storm Line', brief: 'Twelve rings along a squall front. Gusts shove the wings, storm cells chew the hull — fly smooth, land gentle.',
    sky: ['#101c2e', '#33506e', '#7d94a8'], sun: '#cfe3f2', sunAlt: 0.30,
    fog: 'rgba(125,148,168,0.30)', wind: 2.6, storm: 1, fuel: 88, time: '15:47',
    rings: ringCourse(12, 520, 430, 90),
  },
];

for (const s of SORTIES) s.lanterns = lanternLine(s.rings);

// Landmarks that make the coast recognisable from the chase view.
export const LANDMARKS = [
  { kind: 'lighthouse', x: -120, z: 980, h: 120, name: 'Fog Bell Light' },
  { kind: 'turbine', x: 980, z: 2100, h: 150, name: 'Turbine One' },
  { kind: 'turbine', x: 1120, z: 2450, h: 150, name: 'Turbine Two' },
  { kind: 'turbine', x: 900, z: 2820, h: 150, name: 'Turbine Three' },
  { kind: 'mast', x: 1250, z: 3600, h: 210, name: 'Copper Mast' },
  { kind: 'town', x: 760, z: 300, h: 40, name: 'Lantern Town' },
  { kind: 'town', x: 1080, z: 4300, h: 40, name: 'Cliff Village' },
  { kind: 'balloon', x: 180, z: 1700, h: 230, name: 'Balloon A' },
  { kind: 'balloon', x: 760, z: 1980, h: 270, name: 'Balloon B' },
  { kind: 'balloon', x: 60, z: 3200, h: 250, name: 'Balloon C' },
  { kind: 'balloon', x: 900, z: 4700, h: 290, name: 'Balloon D' },
];

export const STORM_CELLS = [
  { x: 150, y: 240, z: 1900, r: 260 },
  { x: 820, y: 300, z: 3100, r: 300 },
  { x: 260, y: 260, z: 4400, r: 280 },
  { x: 700, y: 320, z: 5600, r: 320 },
];

// Deterministic terrain: sea to the west, a curving shoreline, pine ridges
// and copper cliffs to the east, two offshore islands. Height in metres.
export function terrainHeight(x, z) {
  const shore = 120 * Math.sin(z * 0.00045) + 60 * Math.sin(z * 0.0013 + 2.0);
  const inland = x - shore;
  let h;
  if (inland < 0) {
    h = -14 + inland * 0.01;
  } else {
    h = Math.min(190, inland * 0.16)
      + 46 * Math.sin(x * 0.004 + z * 0.0021)
      + 30 * Math.sin(z * 0.006 - x * 0.0016)
      + 16 * Math.sin(x * 0.013) * Math.cos(z * 0.011);
    h = Math.max(2, h);
  }
  // Offshore islands.
  for (const [ix, iz, ir, ih] of [[-620, 1500, 420, 95], [-480, 3900, 520, 120], [-900, 5600, 600, 80]]) {
    const d = Math.hypot(x - ix, z - iz);
    if (d < ir) h = Math.max(h, ih * Math.cos((d / ir) * Math.PI * 0.5) ** 2 - 4);
  }
  // Flatten the airfield plateau around the runway.
  const rw = WORLD.runway;
  const dx = Math.max(0, Math.abs(x - rw.x) - 130);
  const dz = Math.max(0, Math.max(rw.z0 - 160 - z, z - (rw.z1 + 160)));
  const dField = Math.hypot(dx, dz);
  if (dField < 320) {
    const t = dField / 320;
    h = 6 * (1 - t) + h * t;
  }
  return h;
}

export function isSea(x, z) {
  return terrainHeight(x, z) < 1.5;
}

// Colour ramp for terrain shading by height, used by the renderer.
export function terrainColour(h, shade) {
  const stops = [
    [-20, [16, 62, 96]], [0, [24, 96, 128]], [3, [214, 192, 140]],
    [26, [96, 142, 82]], [80, [62, 112, 66]], [140, [110, 96, 78]],
    [200, [168, 150, 132]], [280, [226, 224, 218]],
  ];
  let a = stops[0], b = stops[stops.length - 1];
  for (let i = 0; i + 1 < stops.length; i++) {
    if (h >= stops[i][0] && h <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
  }
  const t = Math.max(0, Math.min(1, (h - a[0]) / Math.max(1, b[0] - a[0])));
  const c = a[1].map((v, i) => Math.round((v + (b[1][i] - v) * t) * shade));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
