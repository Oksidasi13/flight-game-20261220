// plane.js — the Vesper Post mail plane: a forgiving but honest flight model.
// Throttle and turn discipline matter: climb bleeds speed, steep bank sinks,
// slow flight stalls and drops the nose, and the ground is unforgiving.

import { terrainHeight, RUNWAY } from './world.js';

const DEG = Math.PI / 180;

export function makePlane() {
  return {
    pos: { x: RUNWAY.x, y: RUNWAY.y + 2.2, z: RUNWAY.thresholdZ - 40 },
    heading: 0,          // degrees, 0 north, clockwise
    pitch: 0,            // degrees, + nose up
    roll: 0,             // degrees, + right bank
    speed: 0,            // m/s along the flight path
    vy: 0,               // vertical speed m/s (derived, for HUD/landing)
    throttle: 0,         // 0..1
    fuel: 100,           // percent
    damage: 0,           // 0..100, 100 = wrecked
    onGround: true,
    stalled: false,
    propAngle: 0,
    gearDown: true,
    crashed: false,
    splashdown: false,
  };
}

export function resetOnRunway(p) {
  Object.assign(p, makePlane());
  return p;
}

// Forward unit vector from heading/pitch.
export function forwardVec(p) {
  const h = p.heading * DEG, pt = p.pitch * DEG;
  return {
    x: Math.sin(h) * Math.cos(pt),
    y: Math.sin(pt),
    z: -Math.cos(h) * Math.cos(pt),
  };
}

// controls: { pitchIn, rollIn, throttleIn } each -1..1 (throttleIn is a rate).
export function stepPlane(p, controls, dt, events) {
  if (p.crashed) return;
  const groundY = terrainHeight(p.pos.x, p.pos.z);
  const agl = p.pos.y - groundY;

  // Throttle lever moves at a human rate; an empty tank means no thrust.
  p.throttle = clamp(p.throttle + controls.throttleIn * dt * 0.55, 0, 1);
  const thrust = p.fuel > 0 ? p.throttle : 0;
  if (p.fuel > 0) p.fuel = Math.max(0, p.fuel - dt * (0.14 + thrust * thrust * 0.85));

  // Control authority grows with airspeed; on the ground the rudder steers.
  const authority = clamp(p.speed / 34, 0, 1);
  if (p.onGround) {
    p.heading += controls.rollIn * dt * clamp(p.speed, 0, 26) * 0.55;
    p.roll += (0 - p.roll) * Math.min(1, dt * 6);
    p.pitch += ((p.speed > 30 ? controls.pitchIn * 9 : 0) - p.pitch) * Math.min(1, dt * 3);
  } else {
    const targetRoll = controls.rollIn * 62;
    p.roll += (targetRoll - p.roll) * Math.min(1, dt * (1.6 + authority * 2.2));
    p.pitch += controls.pitchIn * dt * 46 * (0.35 + authority * 0.85) * (p.stalled ? 0.22 : 1);
    p.pitch = clamp(p.pitch, -52, 44);
    // Coordinated turn: bank turns the nose, more at low speed.
    p.heading += Math.tan(p.roll * DEG) * (620 / Math.max(p.speed, 18)) * dt;
    // Weathervane: the nose settles toward the horizon when hands off.
    if (Math.abs(controls.pitchIn) < 0.05) p.pitch += (2 - p.pitch) * Math.min(1, dt * 0.55);
  }
  p.heading = ((p.heading % 360) + 360) % 360;

  // Energy: thrust accelerates, drag and climb bleed, dive gains.
  const drag = 0.0016 * p.speed * p.speed + (p.gearDown ? 0.55 : 0) + Math.abs(p.roll) * 0.008;
  const accel = thrust * 11.5 - drag - Math.sin(p.pitch * DEG) * 9.8;
  p.speed = clamp(p.speed + accel * dt, 0, 92);
  if (p.onGround) p.speed = Math.max(0, p.speed - dt * (p.throttle < 0.05 ? 3.2 : 0.4));

  // Stall: below flying speed the wing gives up and the nose drops.
  const stallSpeed = 21 + Math.abs(p.roll) * 0.09;
  p.stalled = !p.onGround && p.speed < stallSpeed;
  if (p.stalled) {
    p.pitch += (-16 - p.pitch) * Math.min(1, dt * 1.8);
    p.roll += Math.sin(performance.now() * 0.011) * dt * 26; // buffet
  }

  const f = forwardVec(p);
  const liftSink = p.onGround ? 0 : clamp((stallSpeed - p.speed) * 0.34, 0, 9);
  p.vy = f.y * p.speed - liftSink - Math.max(0, Math.abs(p.roll) - 34) * 0.045;
  p.pos.x += f.x * p.speed * dt;
  p.pos.z += f.z * p.speed * dt;
  p.pos.y += p.vy * dt;
  p.propAngle += dt * (4 + thrust * 46 + p.speed * 0.12);

  // Ground contact.
  const floorY = Math.max(groundY, 0) + 2.0;
  if (p.pos.y <= floorY) {
    const onRunway = Math.abs(p.pos.x - RUNWAY.x) < RUNWAY.width / 2 + 6 &&
      p.pos.z > RUNWAY.farZ - 10 && p.pos.z < RUNWAY.thresholdZ + 10;
    const sink = -p.vy;
    if (!p.onGround) {
      if (groundY < 1 && !onRunway) {
        p.crashed = true; p.splashdown = true; events.push({ type: 'crash', why: 'sea' });
      } else if (sink > 7.5 || Math.abs(p.roll) > 26 || (p.speed > 58 && !onRunway)) {
        p.crashed = true; events.push({ type: 'crash', why: sink > 7.5 ? 'hard' : 'rough' });
      } else {
        const firm = sink > 3.4;
        if (firm) p.damage = Math.min(100, p.damage + (sink - 3) * 4.5);
        events.push({ type: 'touchdown', sink, onRunway, firm });
        p.onGround = true;
        p.pitch = Math.min(p.pitch, 4);
      }
    }
    p.pos.y = floorY;
    if (p.onGround && p.speed > 33 && controls.pitchIn > 0.25) {
      p.onGround = false; // rotate
      events.push({ type: 'liftoff' });
    }
    if (p.onGround && !onRunway && groundY >= 1) {
      p.speed = Math.max(0, p.speed - dt * 9); // rough grass drags
      if (p.speed > 24) p.damage = Math.min(100, p.damage + dt * 6);
    }
  } else if (agl > 6) {
    if (p.onGround && p.speed <= 33) {
      // A bounce, not a takeoff: settle back onto the gear.
      p.pos.y = Math.max(groundY, 0) + 2.0;
      p.pitch = Math.min(p.pitch, 1);
    } else {
      if (p.onGround) events.push({ type: 'liftoff' });
      p.onGround = false;
    }
  }

  if (p.damage >= 100 && !p.crashed) {
    p.crashed = true;
    events.push({ type: 'crash', why: 'damage' });
  }
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
