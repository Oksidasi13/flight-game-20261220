// missions.js — the evening's sorties for the Vesper Post.
// Each sortie is a chain of glowing lantern rings over the archipelago, a par
// time, and a finish: either a fly-through gate or a full-stop landing back
// on the home strip. Rings must be flown in order; only the next one burns
// bright, the rest smoulder so the route reads at a glance.

import { RUNWAY, LIGHTHOUSE, HARBOUR } from './world.js';

// Ring: centre, radius, and the heading you should cross it on (degrees).
function ring(x, y, z, heading, r = 26) { return { x, y, z, heading, r }; }

export const SORTIES = [
  {
    id: 'first-light',
    title: 'Sortie 1 · First Light',
    brief: 'A gentle circuit of Lantern Isle. Take off north, thread five rings, and bring her home to the strip.',
    par: 150, fuel: 100, finish: 'land',
    rings: [
      ring(0, 150, -700, 0),
      ring(760, 190, -1050, 80),
      ring(1150, 170, -150, 170),
      ring(620, 150, 760, 235),
      ring(-80, 130, 1150, 350),
    ],
  },
  {
    id: 'lighthouse-post',
    title: 'Sortie 2 · Lighthouse Post',
    brief: 'The keeper wants his letters before dark. Low past the lighthouse, round Brine Cay, and home over the harbour.',
    par: 210, fuel: 88, finish: 'land',
    rings: [
      ring(-420, 160, -480, 315),
      ring(LIGHTHOUSE.x - 60, 120, LIGHTHOUSE.z - 160, 300, 22),
      ring(-1650, 230, -1150, 300),
      ring(-2150, 300, -1750, 350),
      ring(-1300, 260, -2100, 105),
      ring(-250, 200, -1250, 120),
      ring(HARBOUR.x + 260, 140, HARBOUR.z - 420, 190, 22),
      ring(180, 120, 1250, 345),
    ],
  },
  {
    id: 'sister-slalom',
    title: 'Sortie 3 · Sister Slalom',
    brief: 'Thread the Sisters at dusk: tight gates, honest bank angles, no room for lazy turns. Finish through the harbour gate.',
    par: 195, fuel: 80, finish: 'gate',
    rings: [
      ring(700, 180, -650, 55, 22),
      ring(1500, 260, -1400, 45, 20),
      ring(2050, 330, -2050, 10, 20),
      ring(2650, 260, -1500, 130, 20),
      ring(2900, 200, -350, 180, 20),
      ring(2450, 170, 650, 215, 20),
      ring(1600, 150, 1050, 250, 22),
      ring(HARBOUR.x + 330, 120, HARBOUR.z + 60, 270, 22),
    ],
  },
  {
    id: 'last-post',
    title: 'Sortie 4 · The Last Post',
    brief: 'The full round before nightfall: Anvil, Ember Holm and home in the dark. Fuel is tight — fly clean, land softer.',
    par: 330, fuel: 72, finish: 'land',
    rings: [
      ring(-150, 220, -1100, 350),
      ring(250, 420, -2650, 0, 24),
      ring(700, 480, -3350, 60, 24),
      ring(-500, 380, -3100, 230, 24),
      ring(-1500, 280, -1500, 200),
      ring(-2150, 220, 500, 175),
      ring(-1400, 190, 1850, 140),
      ring(-650, 240, 2750, 95),
      ring(350, 200, 2350, 40),
      ring(120, 140, 1300, 350),
    ],
  },
];

export function makeRun(sortie) {
  return {
    sortie,
    next: 0,               // index of the ring to fly next
    time: 0,
    score: 0,
    ringsHit: 0,
    centreHits: 0,
    state: 'brief',        // brief | flying | done | failed
    message: '',
    messageUntil: 0,
    prevSide: null,        // which side of the ring plane we were on
    landed: false,
  };
}

// Check ring crossing: sign change of the plane through the ring centre,
// facing the crossing heading, with the crossing point inside the radius.
export function checkRing(run, plane, now) {
  const r = run.sortie.rings[run.next];
  if (!r) return null;
  const rad = r.heading * Math.PI / 180;
  const nx = Math.sin(rad), nz = -Math.cos(rad); // plane normal, flight dir
  const dx = plane.pos.x - r.x, dy = plane.pos.y - r.y, dz = plane.pos.z - r.z;
  const side = dx * nx + dz * nz;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let result = null;
  if (run.prevSide !== null && run.prevSide < 0 && side >= 0) {
    // Crossed the plane this step: how far from the centre, in the plane?
    const inPlane = Math.sqrt(Math.max(0, dist * dist - side * side));
    if (inPlane <= r.r) {
      const centred = inPlane <= r.r * 0.42;
      result = { type: 'ring', centred, index: run.next };
      run.ringsHit++;
      if (centred) run.centreHits++;
      run.score += centred ? 250 : 150;
      run.next++;
      run.message = centred ? 'Dead centre! +250' : 'Ring threaded +150';
      run.messageUntil = now + 2.2;
    } else if (inPlane <= r.r * 2.1) {
      result = { type: 'near-miss', index: run.next };
      run.message = 'So close — circle back through the ring';
      run.messageUntil = now + 2.2;
    }
  }
  run.prevSide = side;
  return result;
}

export function ringsDone(run) { return run.next >= run.sortie.rings.length; }

// Final tally with time bonus, fuel bonus and a soft-landing bonus.
export function finalScore(run, plane) {
  const timeBonus = Math.max(0, Math.round((run.sortie.par - run.time) * 4));
  const fuelBonus = Math.round(plane.fuel * 2);
  const hullBonus = Math.round((100 - plane.damage) * 1.5);
  const total = run.score + timeBonus + fuelBonus + hullBonus;
  const medal = total >= run.sortie.rings.length * 330 ? 'GOLD LANTERN'
    : total >= run.sortie.rings.length * 250 ? 'SILVER LANTERN'
    : total >= run.sortie.rings.length * 170 ? 'BRONZE LANTERN' : 'POST DELIVERED';
  return { timeBonus, fuelBonus, hullBonus, total, medal };
}

export const RUNWAY_HOME = RUNWAY;
