// main.js — Vesper Post boot and game loop: screens (menu, briefing, flying,
// pause, results), chase and cockpit cameras, particles, and the wiring
// between the flight model, missions, renderer, HUD, input and sound.

import { buildScatter, buildClouds, RUNWAY, WORLD_R } from './world.js';
import { makePlane, resetOnRunway, stepPlane, forwardVec, clamp, lerp } from './plane.js';
import { SORTIES, makeRun, checkRing, ringsDone, finalScore } from './missions.js';
import { renderScene } from './render.js';
import { drawFlightHud, drawMenu, drawBrief, drawDone, drawFailed, drawPause } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const scatter = buildScatter();
const clouds = buildClouds();
const sound = new SoundBank();
const plane = makePlane();

const game = {
  screen: 'menu', // menu | brief | fly | pause | done | failed
  selected: 0,
  run: null,
  final: null,
  failReason: '',
  camMode: 'chase',
  time: 0,
  failAt: 0,
  best: loadBest(),
  particles: [],
  cam: { pos: { x: 0, y: 200, z: 900 }, yaw: 0, pitch: 0, roll: 0 },
  attract: { angle: 0 },
  startedTimer: false,
};

function loadBest() {
  try { return JSON.parse(localStorage.getItem('vesper-post-best') || '{}'); }
  catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem('vesper-post-best', JSON.stringify(game.best)); } catch { /* private mode */ }
}
function announce(msg) { if (statusEl) statusEl.textContent = msg; }

// --- sortie lifecycle -----------------------------------------------------------
function startSortie(index) {
  game.selected = index;
  game.run = makeRun(SORTIES[index]);
  resetOnRunway(plane);
  plane.fuel = SORTIES[index].fuel;
  game.particles = [];
  game.startedTimer = false;
  game.screen = 'brief';
  snapCamera();
  announce(`${SORTIES[index].title}. ${SORTIES[index].brief}`);
}
function beginFlight() {
  game.screen = 'fly';
  game.run.state = 'flying';
  sound.ensure();
  announce('Throttle up with W, pull back to lift off.');
}
function finishSortie() {
  game.final = finalScore(game.run, plane);
  game.screen = 'done';
  const id = game.run.sortie.id;
  if (!game.best[id] || game.final.total > game.best[id]) {
    game.best[id] = game.final.total;
    saveBest();
  }
  sound.fanfare();
  sound.stallHorn(false);
  announce(`Sortie complete. ${game.final.medal}, ${game.final.total} points.`);
}
function failSortie(reason) {
  game.failReason = reason;
  game.screen = 'failed';
  sound.stallHorn(false);
  announce(reason);
}

// --- input actions ---------------------------------------------------------------
const input = new Input(canvas, (action) => {
  sound.ensure();
  if (action === 'mute') { sound.toggleMute(); return; }
  if (action === 'camera' && (game.screen === 'fly' || game.screen === 'pause')) {
    game.camMode = game.camMode === 'chase' ? 'cockpit' : 'chase';
    sound.click();
    return;
  }
  if (action === 'gear' && game.screen === 'fly' && !plane.onGround) {
    plane.gearDown = !plane.gearDown;
    sound.click();
    return;
  }
  switch (game.screen) {
    case 'menu':
      if (action === 'menu-up') { game.selected = (game.selected + SORTIES.length - 1) % SORTIES.length; sound.click(); }
      if (action === 'menu-down') { game.selected = (game.selected + 1) % SORTIES.length; sound.click(); }
      if (action === 'confirm' || action === 'pointer') startSortie(game.selected);
      break;
    case 'brief':
      if (action === 'confirm' || action === 'pointer') beginFlight();
      if (action === 'back') game.screen = 'menu';
      break;
    case 'fly':
      if (action === 'pause') game.screen = 'pause';
      if (action === 'restart') startSortie(game.selected);
      if (action === 'back') { game.screen = 'menu'; sound.stallHorn(false); }
      break;
    case 'pause':
      if (action === 'pause' || action === 'confirm') game.screen = 'fly';
      if (action === 'restart') startSortie(game.selected);
      if (action === 'back') game.screen = 'menu';
      break;
    case 'done':
      if (action === 'confirm') startSortie((game.selected + 1) % SORTIES.length);
      if (action === 'back') game.screen = 'menu';
      break;
    case 'failed':
      if (action === 'restart' || action === 'confirm') startSortie(game.selected);
      if (action === 'back') game.screen = 'menu';
      break;
  }
});

// --- particles ---------------------------------------------------------------------
function spawnParticle(p) {
  if (game.particles.length > 460) game.particles.shift();
  game.particles.push(p);
}
function burst(pos, col, n, speed, life, size, alpha = 0.9) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = (Math.random() - 0.5) * Math.PI;
    const v = speed * (0.35 + Math.random() * 0.85);
    spawnParticle({
      x: pos.x, y: pos.y, z: pos.z,
      vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 2, vz: Math.sin(a) * Math.cos(e) * v,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      size: size * (0.6 + Math.random() * 0.8), col, alpha, behind: false, grav: -2.2,
    });
  }
}
function stepParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy += (p.grav ?? 0) * dt;
    p.vx *= (1 - dt * 0.7); p.vz *= (1 - dt * 0.7);
    if (p.grow) p.size += p.grow * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}
function emitTrailParticles(dt) {
  if (plane.crashed) {
    if (Math.random() < dt * 26) {
      spawnParticle({
        x: plane.pos.x + (Math.random() - 0.5) * 4, y: plane.pos.y + 1, z: plane.pos.z + (Math.random() - 0.5) * 4,
        vx: 1.5, vy: 5 + Math.random() * 4, vz: 0,
        life: 1.6, maxLife: 1.6, size: 2.6, grow: 3.4,
        col: Math.random() < 0.45 ? '255,150,70' : '70,62,78', alpha: 0.55, behind: false, grav: 1.6,
      });
    }
    return;
  }
  const f = forwardVec(plane);
  // Exhaust puffs, thicker at full throttle.
  if (plane.throttle > 0.25 && Math.random() < dt * (7 + plane.throttle * 15)) {
    spawnParticle({
      x: plane.pos.x + f.x * 3, y: plane.pos.y - 0.6, z: plane.pos.z + f.z * 3,
      vx: -f.x * 7, vy: -0.6, vz: -f.z * 7,
      life: 0.62, maxLife: 0.62, size: 0.5, grow: 1.25,
      col: '226,206,196', alpha: 0.16, behind: true, grav: 0.5,
    });
  }
  // Wingtip vapour in hard turns.
  if (Math.abs(plane.roll) > 30 && plane.speed > 38 && !plane.onGround) {
    const side = Math.sign(plane.roll);
    const rx = Math.cos(plane.heading * Math.PI / 180), rz = Math.sin(plane.heading * Math.PI / 180);
    for (const s of [-1, 1]) {
      spawnParticle({
        x: plane.pos.x + rx * 7.2 * s, y: plane.pos.y + 1.4 - Math.abs(plane.roll) * 0.05, z: plane.pos.z + rz * 7.2 * s,
        vx: -f.x * 4, vy: -0.4, vz: -f.z * 4,
        life: 0.55, maxLife: 0.55, size: 0.45, grow: 1.1,
        col: '255,238,222', alpha: 0.3, behind: true, grav: 0,
      });
    }
    void side;
  }
}

// --- camera --------------------------------------------------------------------------
function snapCamera() {
  updateCamera(10);
}
function updateCamera(dt) {
  const cam = game.cam;
  const f = forwardVec(plane);
  if (game.camMode === 'cockpit' && game.screen !== 'menu') {
    cam.pos.x = plane.pos.x + f.x * 1.4;
    cam.pos.y = plane.pos.y + 1.75;
    cam.pos.z = plane.pos.z + f.z * 1.4;
    cam.yaw = plane.heading;
    cam.pitch = plane.pitch - 1.5;
    cam.roll = plane.roll * 0.94;
    return;
  }
  const back = game.screen === 'menu' ? 27 : 20.5;
  const up = game.screen === 'menu' ? 8 : 6.4;
  const side = game.screen === 'menu' ? 11 : 0;
  const rx = Math.cos(plane.heading * Math.PI / 180), rz = Math.sin(plane.heading * Math.PI / 180);
  const desired = {
    x: plane.pos.x - f.x * back - rx * side,
    y: plane.pos.y - f.y * back * 0.55 + up,
    z: plane.pos.z - f.z * back - rz * side,
  };
  const t = 1 - Math.exp(-dt * 3.4);
  cam.pos.x = lerp(cam.pos.x, desired.x, t);
  cam.pos.y = lerp(cam.pos.y, desired.y, t);
  cam.pos.z = lerp(cam.pos.z, desired.z, t);
  let dyaw = ((plane.heading - cam.yaw + 540) % 360) - 180;
  cam.yaw += dyaw * (1 - Math.exp(-dt * 3.8));
  cam.pitch = lerp(cam.pitch, plane.pitch * 0.72 - 3.2, 1 - Math.exp(-dt * 3.8));
  cam.roll = lerp(cam.roll, plane.roll * 0.52, 1 - Math.exp(-dt * 3.2));
}

// --- attract mode behind the menu ------------------------------------------------------
function stepAttract(dt) {
  game.attract.angle += dt * 0.055;
  const a = game.attract.angle;
  const cx = 500, cz = 60, r = 1250;
  plane.pos.x = cx + Math.cos(a) * r;
  plane.pos.z = cz + Math.sin(a) * r;
  plane.pos.y = 235 + Math.sin(game.time * 0.24) * 36;
  plane.heading = ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180 / Math.PI) + 360) % 360;
  // Tangent heading for a clockwise circuit, banked into the turn.
  plane.heading = ((90 - a * 180 / Math.PI) % 360 + 360) % 360;
  plane.roll = -23 + Math.sin(game.time * 0.5) * 4;
  plane.pitch = 1.5;
  plane.speed = 46;
  plane.throttle = 0.72;
  plane.propAngle += dt * 38;
  plane.onGround = false;
  emitTrailParticles(dt);
}

// --- flying update -----------------------------------------------------------------------
function stepFlight(dt) {
  const run = game.run;
  const controls = input.controls();
  const events = [];
  const wasAirborne = !plane.onGround;
  stepPlane(plane, controls, dt, events);
  if (game.startedTimer && !plane.crashed) run.time += dt;
  emitTrailParticles(dt);

  for (const ev of events) {
    if (ev.type === 'liftoff') {
      game.startedTimer = true;
      sound.liftoff();
      run.message = 'Airborne — follow the amber diamond';
      run.messageUntil = game.time + 2.6;
    } else if (ev.type === 'touchdown') {
      sound.touchdown(ev.firm);
      burst({ x: plane.pos.x, y: plane.pos.y - 1.6, z: plane.pos.z }, '232,216,196', ev.firm ? 26 : 14, 7, 0.9, 1.5, 0.5);
      if (ringsDone(run) && run.sortie.finish === 'land') {
        run.message = ev.onRunway ? 'Touchdown! Roll to a stop' : 'Down — but the post lands at home. Take off and retry';
        run.messageUntil = game.time + 3;
      } else if (ev.onRunway) {
        run.message = 'Home strip: refuelling and patching while you sit';
        run.messageUntil = game.time + 3;
      }
    } else if (ev.type === 'crash') {
      sound.crash();
      burst(plane.pos, '255,170,90', 46, 15, 1.3, 2.1, 0.85);
      game.failAt = game.time + 1.7;
      game.failReason = {
        sea: 'You ditched in the bay. The lanterns are soggy and the keeper is still waiting.',
        hard: 'That arrival was more crater than landing. Ease her down under 700 feet a minute.',
        rough: 'You caught a wingtip on the rough. Keep the wings level until the wheels kiss.',
        damage: 'The old girl finally gave up. Gentler hands, and land before the hull complains.',
      }[ev.why] || 'The sortie ended early.';
    }
  }

  if (!plane.crashed) {
    const ringEvent = checkRing(run, plane, game.time);
    if (ringEvent?.type === 'ring') {
      const r = run.sortie.rings[ringEvent.index];
      burst({ x: r.x, y: r.y, z: r.z }, ringEvent.centred ? '255,220,140' : '255,190,110', ringEvent.centred ? 52 : 34, 13, 1.15, 1.5, 0.95);
      sound.ringChime(ringEvent.centred);
      if (ringsDone(run)) {
        if (run.sortie.finish === 'gate') { finishSortie(); return; }
        run.message = 'All rings threaded — bring her home and land';
        run.messageUntil = game.time + 3.4;
      }
    } else if (ringEvent?.type === 'near-miss') {
      sound.nearMiss();
    }

    // Stopped on the home strip: refuel, repair, or finish.
    const onStrip = plane.onGround && Math.abs(plane.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 8 &&
      plane.pos.z > RUNWAY.farZ - 12 && plane.pos.z < RUNWAY.thresholdZ + 12;
    if (onStrip && plane.speed < 2.5) {
      if (ringsDone(run) && run.sortie.finish === 'land' && game.startedTimer) {
        run.score += 200;
        finishSortie();
        return;
      }
      plane.fuel = Math.min(100, plane.fuel + dt * 14);
      plane.damage = Math.max(0, plane.damage - dt * 9);
    }
    if (plane.fuel <= 0 && plane.onGround && plane.speed < 1 && !onStrip) {
      failSortie('Out of fuel in a field. The post walks the rest of the way tonight.');
      return;
    }
    const distHome = Math.hypot(plane.pos.x, plane.pos.z);
    if (distHome > WORLD_R && game.time > (run.messageUntil || 0)) {
      run.message = 'Open sea and night ahead — turn back to the archipelago';
      run.messageUntil = game.time + 2.4;
    }
  } else if (game.time >= game.failAt && game.screen === 'fly') {
    failSortie(game.failReason);
    return;
  }
  void wasAirborne;
  sound.stallHorn(plane.stalled && game.screen === 'fly');
}

// --- screenshot poses (?shot=cover|cockpit|menu|town) -----------------------------------
// Deterministic composed states so the entry screenshots are real renders of
// the game at its best. The sim steps a fixed number of frames, then holds.
const shotParam = new URLSearchParams(location.search).get('shot');
let shotFrozen = false;
function seedTrail() {
  // A short, honest exhaust trail behind the posed plane for screenshots.
  const f = forwardVec(plane);
  for (let i = 0; i < 30; i++) {
    const back = 4 + i * 1.35;
    spawnParticle({
      x: plane.pos.x - f.x * back + (Math.sin(i * 12.9) * 0.5),
      y: plane.pos.y - 0.6 - f.y * back + i * 0.05,
      z: plane.pos.z - f.z * back + (Math.cos(i * 7.7) * 0.5),
      vx: 0, vy: 0.4, vz: 0,
      life: 0.62, maxLife: 0.62, size: 0.42 + i * 0.032, grow: 0,
      col: '226,206,196', alpha: 0.085 * (1 - i / 34), behind: true, grav: 0,
    });
  }
}

function setupShot(kind) {
  game.time = 12.4;
  if (kind === 'menu') {
    game.screen = 'menu';
    game.selected = 1;
    game.attract.angle = 2.25;
    for (let i = 0; i < 200; i++) { stepAttract(1 / 60); stepParticles(1 / 60); updateCamera(1 / 60); }
    return;
  }
  const sortieIndex = kind === 'cover' || kind === 'town' ? 1 : 0;
  startSortie(sortieIndex);
  game.screen = 'fly';
  game.run.state = 'flying';
  game.startedTimer = true;
  if (kind === 'cover') {
    // Approaching the lighthouse ring at sunset, banked, sea glitter ahead.
    game.run.next = 1; game.run.ringsHit = 1; game.run.score = 250; game.run.time = 52;
    plane.pos = { x: -598, y: 152, z: -548 };
    plane.heading = 302; plane.pitch = 2; plane.roll = -16;
    plane.speed = 44; plane.throttle = 0.74; plane.onGround = false; plane.fuel = 84;
  } else if (kind === 'cockpit') {
    game.camMode = 'cockpit';
    game.run.next = game.run.sortie.rings.length;
    game.run.ringsHit = game.run.sortie.rings.length;
    game.run.score = 1150; game.run.time = 132;
    plane.pos = { x: 4, y: 96, z: 1085 };
    plane.heading = 359; plane.pitch = -4.5; plane.roll = 2;
    plane.speed = 34; plane.throttle = 0.32; plane.onGround = false; plane.fuel = 63;
  } else if (kind === 'town') {
    // Southbound over the harbour rooftops toward the harbour gate.
    game.run.next = 6; game.run.ringsHit = 6; game.run.score = 1250; game.run.time = 154;
    plane.pos = { x: 872, y: 168, z: -238 };
    plane.heading = 189; plane.pitch = 1; plane.roll = -13;
    plane.speed = 43; plane.throttle = 0.68; plane.onGround = false; plane.fuel = 71;
  }
  plane.propAngle = 0.7;
  plane.vy = plane.pitch * 0.55;
  seedTrail();
  snapCamera();
  shotFrozen = true;
}

// --- main loop ------------------------------------------------------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

if (shotParam) setupShot(shotParam);
else { game.attract.angle = 2.25; snapCamera(); }

let lastTs = performance.now();
let accumulator = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const w = canvas.width, h = canvas.height;
  let dt = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;
  if (!shotFrozen) {
    accumulator += dt;
    const step = 1 / 120;
    let guard = 0;
    while (accumulator >= step && guard++ < 24) {
      accumulator -= step;
      game.time += step;
      if (game.screen === 'menu') stepAttract(step);
      else if (game.screen === 'fly') stepFlight(step);
      else if (game.screen === 'done' || game.screen === 'failed') {
        // Let the plane settle / smoulder behind the panel.
        if (!plane.onGround && !plane.crashed) {
          const events = [];
          stepPlane(plane, { pitchIn: 0, rollIn: 0, throttleIn: -1 }, step, events);
        }
        emitTrailParticles(step);
      }
      stepParticles(step);
      updateCamera(step);
    }
  }
  const ui = {
    plane, run: game.run, cam: game.cam, camMode: game.camMode, time: game.time,
    sorties: SORTIES, selected: game.selected, best: game.best,
    final: game.final, failReason: game.failReason, muted: sound.muted,
  };
  renderScene(ctx, w, h, {
    cam: game.cam, camMode: game.camMode, plane, run: game.run,
    scatter, clouds, particles: game.particles, time: game.time,
  });
  if (game.screen === 'menu') drawMenu(ctx, w, h, ui);
  else if (game.screen === 'brief') { drawFlightHud(ctx, w, h, ui); drawBrief(ctx, w, h, ui); }
  else if (game.screen === 'fly') drawFlightHud(ctx, w, h, ui);
  else if (game.screen === 'pause') { drawFlightHud(ctx, w, h, ui); drawPause(ctx, w, h); }
  else if (game.screen === 'done') { drawFlightHud(ctx, w, h, ui); drawDone(ctx, w, h, ui); }
  else if (game.screen === 'failed') { drawFlightHud(ctx, w, h, ui); drawFailed(ctx, w, h, ui); }
  sound.update(plane, game.screen === 'fly' || game.screen === 'menu');
}
requestAnimationFrame(frame);
