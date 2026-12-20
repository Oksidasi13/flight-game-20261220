// world.js — the Vesper archipelago: seeded island terrain, the home runway,
// scattered pines and harbour houses, the lighthouse, and the lantern-ring
// routes each sortie flies. Everything is a pure function of position, so the
// world is identical on every load and costs nothing to store.
//
// Coordinates: x east, y up, z south. Heading 0 faces north (-z), 90 east.
// Sea level is y = 0; the home runway sits on Lantern Isle at RUNWAY.y.

export const SEA_Y = 0;
export const WORLD_R = 4600; // playable radius before the "turn back" nudge

// --- deterministic value noise ---------------------------------------------
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm; // 0..1
}

// --- islands ----------------------------------------------------------------
// name, centre, radius, peak height. Lantern Isle (home) is first.
export const ISLANDS = [
  { name: 'Lantern Isle', x: 0, z: 0, r: 1150, h: 150 },
  { name: 'Brine Cay', x: -2100, z: -1500, r: 780, h: 210 },
  { name: 'Sister Rock', x: 1900, z: -1900, r: 640, h: 300 },
  { name: 'Moth Island', x: 2600, z: 900, r: 900, h: 170 },
  { name: 'Gullspit', x: -2500, z: 1300, r: 700, h: 120 },
  { name: 'The Anvil', x: 300, z: -3200, r: 820, h: 380 },
  { name: 'Ember Holm', x: -700, z: 2900, r: 760, h: 190 },
  { name: 'Pale Sister', x: 3300, z: -600, r: 520, h: 240 },
];

// The home strip: heading 360/180, threshold at the south end.
export const RUNWAY = {
  x: 0, z: 260, y: 26, heading: 0, length: 620, width: 34,
  thresholdZ: 570, farZ: -50,
};
export const LIGHTHOUSE = { x: -880, z: -620, baseY: 0, height: 86 };
export const HARBOUR = { x: 640, z: 520 }; // town centre on Lantern Isle

function islandHeight(isl, x, z) {
  const dx = x - isl.x, dz = z - isl.z;
  const d = Math.sqrt(dx * dx + dz * dz) / isl.r;
  if (d >= 1.25) return -40;
  const fall = Math.max(0, 1 - d * d);
  const ridge = fbm(x * 0.0016 + isl.x * 0.01, z * 0.0016 + isl.z * 0.01, 4);
  const detail = fbm(x * 0.012, z * 0.012, 3);
  return isl.h * fall * fall * (0.45 + 0.85 * ridge) + detail * 14 * fall - 26 * (1 - fall);
}

// Flatten a pad around the runway and the harbour so buildings sit level.
function flatten(h, x, z, cx, cz, rx, rz, target) {
  const dx = Math.abs(x - cx) / rx, dz = Math.abs(z - cz) / rz;
  const d = Math.max(dx, dz);
  if (d >= 1) return h;
  const t = smooth(Math.min(1, Math.max(0, (1 - d) / 0.45)));
  return h + (target - h) * t;
}

export function terrainHeight(x, z) {
  let h = -34 + fbm(x * 0.0009, z * 0.0009, 3) * 10; // sea floor
  for (const isl of ISLANDS) {
    const ih = islandHeight(isl, x, z);
    if (ih > h) h = ih;
  }
  h = flatten(h, x, z, RUNWAY.x, RUNWAY.z, 150, 470, RUNWAY.y);
  h = flatten(h, x, z, HARBOUR.x, HARBOUR.z, 300, 260, 14);
  h = flatten(h, x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 90, 90, 18);
  return h;
}

// Surface colour by height, slope and moisture noise. Returns [r,g,b] 0..255
// in dusk light; the renderer adds sun shading and fog on top.
export function terrainColour(x, z, h, slope) {
  const moist = fbm(x * 0.004 + 40, z * 0.004 - 17, 3);
  const grain = 0.92 + hash2(Math.floor(x / 9), Math.floor(z / 9)) * 0.16;
  let r, g, b;
  if (h < 1.2) { r = 196; g = 164; b = 116; }                    // wet sand
  else if (h < 5) { r = 222; g = 192; b = 138; }                 // dry sand
  else if (slope > 0.85) { r = 118; g = 102; b = 96; }           // cliff rock
  else if (h > 190) { r = 150; g = 138; b = 140; }               // high rock
  else if (h > 120) { r = 104; g = 116; b = 84; }                // moor
  else if (moist > 0.58) { r = 62; g = 112; b = 62; }            // pine green
  else { r = 96; g = 140; b = 70; }                              // meadow
  if (slope > 0.55 && h >= 5) { const t = Math.min(1, (slope - 0.55) * 1.6); r += (122 - r) * t; g += (106 - g) * t; b += (98 - b) * t; }
  return [r * grain, g * grain, b * grain];
}

// --- scatter: pines, harbour houses, rocks ----------------------------------
// Generated once from the seed; each item knows its ground height.
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildScatter() {
  const rnd = mulberry(20261220);
  const trees = [], houses = [], rocks = [], lamps = [];
  for (const isl of ISLANDS) {
    const n = Math.floor(isl.r * 0.55);
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * isl.r * 0.92;
      const x = isl.x + Math.cos(ang) * rad, z = isl.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h < 4 || h > 165) continue;
      if (Math.abs(x - RUNWAY.x) < 90 && z > RUNWAY.farZ - 120 && z < RUNWAY.thresholdZ + 160) continue;
      const slope = Math.abs(terrainHeight(x + 14, z) - h) / 14;
      if (slope > 0.7) continue;
      trees.push({ x, z, y: h, s: 0.75 + rnd() * 0.9, hue: rnd() });
    }
    for (let i = 0; i < 26; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = isl.r * (0.72 + rnd() * 0.3);
      const x = isl.x + Math.cos(ang) * rad, z = isl.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h > 6) continue;
      rocks.push({ x, z, y: Math.max(h, -3), s: 0.6 + rnd() * 1.8, rot: rnd() * 6.28 });
    }
  }
  // Harbour town: rows of gabled houses around the bay, windows lit at dusk.
  for (let i = 0; i < 64; i++) {
    const gx = (i % 8) - 3.5, gz = Math.floor(i / 8) - 3.5;
    const x = HARBOUR.x + gx * 52 + (rnd() - 0.5) * 22;
    const z = HARBOUR.z + gz * 46 + (rnd() - 0.5) * 20;
    const h = terrainHeight(x, z);
    if (h < 3) continue;
    houses.push({
      x, z, y: h, w: 15 + rnd() * 9, d: 13 + rnd() * 7, hgt: 9 + rnd() * 8,
      rot: (rnd() - 0.5) * 0.5, tone: rnd(), lit: 0.45 + rnd() * 0.55,
    });
  }
  // A few farmhouses on the other islands.
  for (const isl of ISLANDS.slice(1)) {
    for (let i = 0; i < 7; i++) {
      const ang = rnd() * Math.PI * 2, rad = isl.r * (0.35 + rnd() * 0.4);
      const x = isl.x + Math.cos(ang) * rad, z = isl.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h < 5 || h > 90) continue;
      houses.push({ x, z, y: h, w: 14 + rnd() * 8, d: 12 + rnd() * 6, hgt: 8 + rnd() * 6, rot: rnd() * 6.28, tone: rnd(), lit: 0.5 + rnd() * 0.5 });
    }
  }
  // Runway edge lamps and harbour street lamps (drawn as glowing points).
  for (let z = RUNWAY.farZ; z <= RUNWAY.thresholdZ; z += 52) {
    lamps.push({ x: RUNWAY.x - RUNWAY.width / 2 - 4, y: RUNWAY.y + 1.2, z, kind: 'edge' });
    lamps.push({ x: RUNWAY.x + RUNWAY.width / 2 + 4, y: RUNWAY.y + 1.2, z, kind: 'edge' });
  }
  for (let i = 0; i < 22; i++) {
    const x = HARBOUR.x + (rnd() - 0.5) * 380, z = HARBOUR.z + (rnd() - 0.5) * 320;
    const h = terrainHeight(x, z);
    if (h > 3) lamps.push({ x, y: h + 7, z, kind: 'street' });
  }
  LIGHTHOUSE.baseY = terrainHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
  return { trees, houses, rocks, lamps };
}

// --- clouds: fixed puffy billboards drifting slowly east --------------------
export function buildClouds() {
  const rnd = mulberry(777);
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 9000, z: (rnd() - 0.5) * 9000,
      y: 430 + rnd() * 260, s: 130 + rnd() * 260, seed: rnd() * 10,
    });
  }
  return clouds;
}
