// hud.js — lit instruments and every screen the pilot reads: altitude,
// speed and heading tapes, compass ribbon, minimap, the cockpit dashboard
// with round gauges, and the menu / briefing / results / pause panels.
// Amber lamplight on dark bakelite, to match the dusk outside.

import { ISLANDS, RUNWAY, terrainHeight } from './world.js';
import { cameraBasis } from './render.js';
import { clamp } from './plane.js';

const AMBER = '#ffc978';
const AMBER_DIM = 'rgba(255,201,120,0.55)';
const INK = '#ffeeda';
const PANEL = 'rgba(24,18,38,0.72)';
const PANEL_LINE = 'rgba(255,201,120,0.4)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
function text(ctx, str, x, y, size, colour = INK, align = 'left', font = 'Georgia, serif', weight = '') {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
const MONO = '"DejaVu Sans Mono", monospace';

export function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// --- flight HUD ---------------------------------------------------------------
export function drawFlightHud(ctx, w, h, ui) {
  const { plane, run, cam } = ui;
  const agl = Math.max(0, plane.pos.y - Math.max(terrainHeight(plane.pos.x, plane.pos.z), 0));
  drawCompass(ctx, w, plane.heading);
  drawTape(ctx, 26, h / 2, plane.speed * 1.944, 'KT', 10, '#9fe8ff');       // knots
  drawTape(ctx, w - 26, h / 2, plane.pos.y * 3.281, 'FT', 100, AMBER);      // feet
  drawReticle(ctx, w, h, plane);
  drawObjective(ctx, w, h, ui);
  drawStatusBlock(ctx, w, h, ui, agl);
  if (ui.camMode !== 'cockpit') drawMinimap(ctx, w, h, ui);
  if (ui.camMode === 'cockpit') drawCockpit(ctx, w, h, ui);
  // Stall warning, big and unmissable.
  if (plane.stalled) {
    const blink = Math.sin(ui.time * 9) > -0.2;
    if (blink) {
      panel(ctx, w / 2 - 92, h * 0.3 - 24, 184, 48, 10);
      text(ctx, '⚠ STALL', w / 2, h * 0.3, 27, '#ff7a5c', 'center', MONO, 'bold');
    }
  }
  if (plane.fuel < 18 && !plane.onGround) {
    text(ctx, 'LOW FUEL', w / 2, h * 0.36, 19, '#ffb35c', 'center', MONO, 'bold');
  }
  if (run && ui.time < run.messageUntil && run.message) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 8;
    text(ctx, run.message, w / 2, h * 0.2, 30, AMBER, 'center', 'Georgia, serif', 'bold');
    ctx.restore();
  }
}

function drawCompass(ctx, w, heading) {
  const cw = Math.min(460, w * 0.46), x0 = w / 2 - cw / 2, y = 30;
  panel(ctx, x0, y - 17, cw, 36, 9);
  const pxPerDeg = cw / 110;
  ctx.save();
  ctx.beginPath(); ctx.rect(x0 + 4, y - 15, cw - 8, 32); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const hd = ((Math.round(heading / 5) * 5 + d) % 360 + 360) % 360;
    const x = w / 2 + (hd - heading + (hd - heading > 180 ? -360 : hd - heading < -180 ? 360 : 0)) * pxPerDeg;
    if (x < x0 + 6 || x > x0 + cw - 6) continue;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[hd];
    if (cardinal) text(ctx, cardinal, x, y + 1, 17, hd === 0 ? '#ff9d7a' : INK, 'center', MONO, 'bold');
    else if (hd % 30 === 0) text(ctx, String(hd / 10), x, y + 1, 13, AMBER_DIM, 'center', MONO);
    else {
      ctx.fillStyle = AMBER_DIM;
      ctx.fillRect(x - 0.7, y + 6, 1.4, 7);
    }
  }
  ctx.restore();
  // Heading bug and digital readout.
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 21); ctx.lineTo(w / 2 + 8, y + 21); ctx.lineTo(w / 2, y + 12);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 34, y + 22, 68, 26, 7);
  text(ctx, `${String(Math.round(heading)).padStart(3, '0')}°`, w / 2, y + 36, 17, AMBER, 'center', MONO, 'bold');
}

function drawTape(ctx, x, cy, value, unit, step, colour) {
  const th = 300, tw = 64;
  const left = x < 100;
  panel(ctx, left ? x : x - tw, cy - th / 2, tw, th, 10);
  ctx.save();
  ctx.beginPath(); ctx.rect(left ? x : x - tw, cy - th / 2 + 4, tw, th - 8); ctx.clip();
  const pxPer = th / (step * 7);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const y = cy - (v - value) * pxPer;
    ctx.fillStyle = AMBER_DIM;
    ctx.fillRect(left ? x + tw - 14 : x - tw, y - 0.8, 14, 1.6);
    text(ctx, String(Math.round(v)), left ? x + tw - 20 : x - tw + 20, y, 14.5, INK, left ? 'right' : 'left', MONO);
  }
  ctx.restore();
  // Current-value window.
  panel(ctx, left ? x - 4 : x - tw - 4, cy - 19, tw + 8, 38, 8);
  ctx.strokeStyle = colour; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(left ? x - 4 : x - tw - 4, cy - 19, tw + 8, 38, 8); ctx.stroke();
  text(ctx, String(Math.round(value)), left ? x + tw / 2 : x - tw / 2, cy - 4, 21, colour, 'center', MONO, 'bold');
  text(ctx, unit, left ? x + tw / 2 : x - tw / 2, cy + 12, 10.5, AMBER_DIM, 'center', MONO);
}

function drawReticle(ctx, w, h, plane) {
  const cx = w / 2, cy = h / 2;
  ctx.strokeStyle = 'rgba(255,238,200,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, 15, 0, 6.29); ctx.stroke();
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 20, cy + dy * 20);
    ctx.lineTo(cx + dx * 34, cy + dy * 34);
    ctx.stroke();
  }
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, 6.29); ctx.fill();
  // Bank indicator arc.
  ctx.strokeStyle = 'rgba(255,201,120,0.5)';
  ctx.beginPath(); ctx.arc(cx, cy - 6, 58, Math.PI * 1.22, Math.PI * 1.78); ctx.stroke();
  const ba = -Math.PI / 2 + plane.roll * Math.PI / 180;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ba) * 58, cy - 6 + Math.sin(ba) * 58);
  ctx.lineTo(cx + Math.cos(ba + 0.09) * 48, cy - 6 + Math.sin(ba + 0.09) * 48);
  ctx.lineTo(cx + Math.cos(ba - 0.09) * 48, cy - 6 + Math.sin(ba - 0.09) * 48);
  ctx.closePath(); ctx.fill();
}

function drawObjective(ctx, w, h, ui) {
  const { run, plane, cam } = ui;
  if (!run) return;
  let target = null, label = '';
  if (run.next < run.sortie.rings.length) {
    target = run.sortie.rings[run.next];
    label = `RING ${run.next + 1}/${run.sortie.rings.length}`;
  } else if (run.sortie.finish === 'land') {
    target = { x: RUNWAY.x, y: RUNWAY.y + 30, z: RUNWAY.thresholdZ - 160 };
    label = 'LAND AT HOME STRIP';
  } else return;
  const basis = cameraBasis(cam);
  const dx = target.x - cam.pos.x, dy = target.y - cam.pos.y, dz = target.z - cam.pos.z;
  const cz = dx * basis.f.x + dy * basis.f.y + dz * basis.f.z;
  const cxv = dx * basis.r.x + dy * basis.r.y + dz * basis.r.z;
  const cyv = dx * basis.u.x + dy * basis.u.y + dz * basis.u.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  let sx, sy, onScreen = false;
  if (cz > 4) {
    sx = w / 2 + (cxv / cz) * h * 0.92;
    sy = h / 2 - (cyv / cz) * h * 0.92;
    onScreen = sx > 70 && sx < w - 70 && sy > 90 && sy < h - 90;
  }
  if (!onScreen) {
    // Edge arrow pointing the way.
    const ang = Math.atan2(-cyv, cz <= 4 ? -cxv : cxv);
    const ex = w / 2 + Math.cos(ang) * (w * 0.36);
    const ey = h / 2 + Math.sin(ang) * (h * 0.34);
    ctx.save();
    ctx.translate(clamp(ex, 56, w - 56), clamp(ey, 96, h - 96));
    ctx.rotate(ang);
    ctx.fillStyle = AMBER;
    ctx.beginPath();
    ctx.moveTo(16, 0); ctx.lineTo(-10, -10); ctx.lineTo(-4, 0); ctx.lineTo(-10, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    sx = clamp(ex, 56, w - 56); sy = clamp(ey, 96, h - 96) + 30;
  } else {
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.restore();
    sy += 34;
  }
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 6;
  text(ctx, `${label} · ${Math.round(dist)} m`, sx, sy, 15.5, AMBER, 'center', MONO, 'bold');
  ctx.restore();
  void plane;
}

function drawStatusBlock(ctx, w, h, ui, agl) {
  const { plane, run } = ui;
  // Top-left: sortie, time, score.
  panel(ctx, 18, 16, 252, 86, 11);
  text(ctx, run ? run.sortie.title.toUpperCase() : 'FREE FLIGHT', 34, 38, 14.5, AMBER, 'left', MONO, 'bold');
  text(ctx, `TIME ${fmtTime(run ? run.time : ui.time)}`, 34, 62, 17, INK, 'left', MONO);
  text(ctx, `SCORE ${run ? run.score : 0}`, 150, 62, 17, INK, 'left', MONO);
  text(ctx, run ? `RINGS ${run.ringsHit}/${run.sortie.rings.length} · PAR ${fmtTime(run.sortie.par)}` : '', 34, 84, 13, AMBER_DIM, 'left', MONO);
  // Bottom-left: throttle, fuel, hull, vertical speed.
  const bx = 18, by = ui.camMode === 'cockpit' ? 116 : h - 128;
  panel(ctx, bx, by, 252, 112, 11);
  bar(ctx, bx + 16, by + 24, 150, 'THROTTLE', plane.throttle, '#ffb35c');
  text(ctx, `${Math.round(plane.throttle * 100)}%`, bx + 238, by + 24, 14, INK, 'right', MONO);
  bar(ctx, bx + 16, by + 52, 150, 'FUEL', plane.fuel / 100, plane.fuel < 18 ? '#ff7a5c' : '#ffd98a');
  text(ctx, `${Math.round(plane.fuel)}%`, bx + 238, by + 52, 14, INK, 'right', MONO);
  bar(ctx, bx + 16, by + 80, 150, 'HULL', 1 - plane.damage / 100, plane.damage > 55 ? '#ff7a5c' : '#9fe8a8');
  text(ctx, `${Math.round(100 - plane.damage)}%`, bx + 238, by + 80, 14, INK, 'right', MONO);
  const vsi = plane.vy * 196.85;
  text(ctx, `V/S ${vsi >= 0 ? '+' : ''}${Math.round(vsi)} fpm · AGL ${Math.round(agl * 3.281)} ft`,
    bx + 16, by + 101, 12.5, AMBER_DIM, 'left', MONO);
  // Gear and view hints, bottom centre.
  text(ctx, `GEAR ${plane.gearDown ? 'DOWN' : 'UP'} · ${ui.camMode === 'cockpit' ? 'COCKPIT' : 'CHASE'} VIEW (C)${ui.muted ? ' · MUTED (M)' : ''}`,
    w / 2, h - 24, 13.5, 'rgba(255,238,218,0.75)', 'center', MONO);
}

function bar(ctx, x, y, wdt, label, frac, colour) {
  text(ctx, label, x, y - 11, 10.5, AMBER_DIM, 'left', MONO, 'bold');
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath(); ctx.roundRect(x, y - 4, wdt, 9, 4); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x, y - 4, Math.max(4, wdt * clamp(frac, 0, 1)), 9, 4); ctx.fill();
}

function drawMinimap(ctx, w, h, ui) {
  const { plane, run } = ui;
  const R = 84, cx = w - R - 22, cy = h - R - 22;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.29); ctx.clip();
  ctx.fillStyle = 'rgba(28,34,72,0.82)';
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  const scale = R / 4300;
  const mx = (x) => cx + x * scale, mz = (z) => cy + z * scale;
  for (const isl of ISLANDS) {
    ctx.fillStyle = 'rgba(96,140,92,0.9)';
    ctx.beginPath(); ctx.arc(mx(isl.x), mz(isl.z), isl.r * scale, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(222,192,138,0.9)';
    ctx.beginPath(); ctx.arc(mx(isl.x), mz(isl.z), isl.r * scale * 0.82, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(74,116,72,0.95)';
    ctx.beginPath(); ctx.arc(mx(isl.x), mz(isl.z), isl.r * scale * 0.62, 0, 6.29); ctx.fill();
  }
  // Runway tick.
  ctx.strokeStyle = '#ffeeda'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(mx(RUNWAY.x), mz(RUNWAY.farZ));
  ctx.lineTo(mx(RUNWAY.x), mz(RUNWAY.thresholdZ));
  ctx.stroke();
  if (run) {
    run.sortie.rings.forEach((r, i) => {
      ctx.strokeStyle = i < run.next ? 'rgba(120,230,160,0.8)' : i === run.next ? AMBER : 'rgba(255,214,170,0.45)';
      ctx.lineWidth = i === run.next ? 2.4 : 1.4;
      ctx.beginPath(); ctx.arc(mx(r.x), mz(r.z), i === run.next ? 5 : 3.6, 0, 6.29); ctx.stroke();
    });
  }
  // Plane arrow.
  ctx.translate(mx(plane.pos.x), mz(plane.pos.z));
  ctx.rotate(plane.heading * Math.PI / 180);
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PANEL_LINE; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.29); ctx.stroke();
  text(ctx, 'N', cx, cy - R + 12, 13, AMBER, 'center', MONO, 'bold');
}

// --- cockpit dashboard ----------------------------------------------------------
function drawCockpit(ctx, w, h, ui) {
  const { plane } = ui;
  const dashY = h * 0.76;
  // Nose cowl and spinning prop arc above the panel.
  ctx.fillStyle = '#8e342c';
  ctx.beginPath();
  ctx.moveTo(w * 0.36, dashY + 6);
  ctx.quadraticCurveTo(w / 2, h * 0.6, w * 0.64, dashY + 6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,214,170,0.16)';
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.665, w * 0.085, h * 0.155, 0, 0, 6.29);
  ctx.fill();
  const pa = plane.propAngle;
  ctx.strokeStyle = 'rgba(40,30,40,0.8)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 2; i++) {
    const a = pa + i * Math.PI;
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.665);
    ctx.lineTo(w / 2 + Math.cos(a) * w * 0.082, h * 0.665 + Math.sin(a) * h * 0.15);
    ctx.stroke();
  }
  ctx.fillStyle = '#c0392b';
  ctx.beginPath(); ctx.arc(w / 2, h * 0.665, 11, 0, 6.29); ctx.fill();
  // Panel.
  const grad = ctx.createLinearGradient(0, dashY, 0, h);
  grad.addColorStop(0, '#33283f');
  grad.addColorStop(1, '#171126');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, dashY + 34);
  ctx.quadraticCurveTo(w / 2, dashY - 26, w, dashY + 34);
  ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,120,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Six round gauges.
  const gauges = [
    { label: 'KNOTS', value: plane.speed * 1.944, max: 180, fmt: (v) => Math.round(v) },
    { label: 'FEET', value: plane.pos.y * 3.281, max: 4000, fmt: (v) => Math.round(v / 10) * 10 },
    { label: 'HEADING', value: plane.heading, max: 360, fmt: (v) => `${String(Math.round(v)).padStart(3, '0')}°` },
    { label: 'V/S FPM', value: plane.vy * 196.85, max: 2000, min: -2000, fmt: (v) => Math.round(v / 50) * 50 },
    { label: 'FUEL %', value: plane.fuel, max: 100, fmt: (v) => Math.round(v) },
    { label: 'THROTTLE', value: plane.throttle * 100, max: 100, fmt: (v) => `${Math.round(v)}%` },
  ];
  const gw = Math.min(w * 0.86, 860);
  gauges.forEach((g, i) => {
    const gx = w / 2 - gw / 2 + (i + 0.5) * (gw / gauges.length);
    const gy = dashY + (h - dashY) * 0.52;
    const gr = Math.min(gw / gauges.length * 0.4, (h - dashY) * 0.34);
    drawGauge(ctx, gx, gy, gr, g);
  });
  // Yoke.
  ctx.strokeStyle = '#0f0b1c';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(w / 2, h + 26, 92, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,201,120,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w / 2, h + 26, 92, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
}

function drawGauge(ctx, x, y, r, g) {
  ctx.fillStyle = '#100c1e';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,120,0.65)';
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.stroke();
  const min = g.min ?? 0;
  const frac = clamp((g.value - min) / (g.max - min), 0, 1);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i % 5 === 0 ? AMBER : AMBER_DIM;
    ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = '#ff9d5c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * r * 0.18, y - Math.sin(na) * r * 0.18);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(x, y, 4, 0, 6.29); ctx.fill();
  text(ctx, g.label, x, y + r * 0.52, Math.max(10, r * 0.24), AMBER_DIM, 'center', MONO, 'bold');
  text(ctx, String(g.fmt(g.value)), x, y - r * 0.42, Math.max(12, r * 0.34), INK, 'center', MONO, 'bold');
  // Glass highlight.
  ctx.fillStyle = 'rgba(255,240,215,0.07)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.32, y - r * 0.42, r * 0.5, r * 0.26, -0.6, 0, 6.29); ctx.fill();
}

// --- menu / briefing / results ----------------------------------------------------
export function drawMenu(ctx, w, h, ui) {
  // Title block, top-left, over the live dusk scene.
  ctx.save();
  ctx.shadowColor = 'rgba(10,6,26,0.85)';
  ctx.shadowBlur = 16;
  text(ctx, 'VESPER POST', 54, 86, 64, '#ffe9c4', 'left', 'Georgia, serif', 'bold');
  text(ctx, '— L A N T E R N   R U N —', 58, 132, 21, AMBER, 'left', MONO, 'bold');
  text(ctx, 'Fly the evening post over the archipelago. Thread the lantern rings,', 58, 168, 18.5, INK, 'left');
  text(ctx, 'mind your fuel, and bring her home before dark.', 58, 194, 18.5, INK, 'left');
  ctx.restore();

  const cardW = Math.min(560, w * 0.52), cardH = 86, x0 = 54;
  let y = 238;
  ui.sorties.forEach((s, i) => {
    const sel = i === ui.selected;
    panel(ctx, x0, y, cardW, cardH, 13);
    if (sel) {
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.roundRect(x0, y, cardW, cardH, 13); ctx.stroke();
      ctx.fillStyle = AMBER;
      ctx.beginPath();
      ctx.moveTo(x0 - 20, y + cardH / 2 - 9); ctx.lineTo(x0 - 20, y + cardH / 2 + 9); ctx.lineTo(x0 - 6, y + cardH / 2);
      ctx.closePath(); ctx.fill();
    }
    text(ctx, s.title, x0 + 24, y + 28, 22, sel ? '#ffe9c4' : INK, 'left', 'Georgia, serif', 'bold');
    text(ctx, `${s.rings.length} rings · par ${fmtTime(s.par)} · ${s.finish === 'land' ? 'land to finish' : 'gate finish'} · fuel ${s.fuel}%`,
      x0 + 24, y + 58, 15, AMBER_DIM, 'left', MONO);
    const best = ui.best[s.id];
    if (best) text(ctx, `BEST ${best}`, x0 + cardW - 24, y + 28, 15, '#9fe8a8', 'right', MONO, 'bold');
    y += cardH + 14;
  });

  panel(ctx, x0, y + 2, cardW, 92, 13);
  text(ctx, 'CONTROLS', x0 + 24, y + 26, 14, AMBER, 'left', MONO, 'bold');
  text(ctx, '↑↓ pitch · ←→ / A D bank · W S throttle · G gear · C cockpit', x0 + 24, y + 50, 15.5, INK, 'left', MONO);
  text(ctx, 'Mouse steers while held · wheel throttle · P pause · M mute · R restart', x0 + 24, y + 72, 15.5, INK, 'left', MONO);
  text(ctx, '↑↓ choose sortie · ENTER fly', w / 2, h - 34, 18, AMBER, 'center', MONO, 'bold');
}

export function drawBrief(ctx, w, h, ui) {
  const bw = Math.min(640, w * 0.72), bh = 300;
  const x0 = w / 2 - bw / 2, y0 = h / 2 - bh / 2;
  panel(ctx, x0, y0, bw, bh, 16);
  const s = ui.run.sortie;
  text(ctx, s.title.toUpperCase(), w / 2, y0 + 52, 30, '#ffe9c4', 'center', 'Georgia, serif', 'bold');
  wrapText(ctx, s.brief, w / 2, y0 + 104, bw - 90, 26, 19, INK);
  text(ctx, `${s.rings.length} lantern rings · par ${fmtTime(s.par)} · fuel ${s.fuel}% · ${s.finish === 'land' ? 'land on the home strip to finish' : 'finish through the last gate'}`,
    w / 2, y0 + 196, 16, AMBER, 'center', MONO);
  text(ctx, 'You are lined up on the home strip, engine idling.', w / 2, y0 + 228, 16.5, AMBER_DIM, 'center');
  text(ctx, 'ENTER — throttle up and go', w / 2, y0 + 264, 19, AMBER, 'center', MONO, 'bold');
}

export function drawDone(ctx, w, h, ui) {
  const bw = Math.min(600, w * 0.7), bh = 372;
  const x0 = w / 2 - bw / 2, y0 = h / 2 - bh / 2;
  panel(ctx, x0, y0, bw, bh, 16);
  const f = ui.final;
  text(ctx, '✦ ' + f.medal + ' ✦', w / 2, y0 + 54, 34, AMBER, 'center', 'Georgia, serif', 'bold');
  text(ctx, ui.run.sortie.title, w / 2, y0 + 94, 19, INK, 'center');
  const rows = [
    ['Rings threaded', `${ui.run.ringsHit}/${ui.run.sortie.rings.length}  (${ui.run.centreHits} dead centre)`],
    ['Ring score', String(ui.run.score)],
    ['Time', `${fmtTime(ui.run.time)}  (par ${fmtTime(ui.run.sortie.par)})`],
    ['Time bonus', `+${f.timeBonus}`],
    ['Fuel remaining bonus', `+${f.fuelBonus}`],
    ['Hull intact bonus', `+${f.hullBonus}`],
  ];
  rows.forEach(([k, v], i) => {
    text(ctx, k, x0 + 56, y0 + 140 + i * 30, 17, AMBER_DIM, 'left');
    text(ctx, v, x0 + bw - 56, y0 + 140 + i * 30, 17, INK, 'right', MONO);
  });
  ctx.strokeStyle = PANEL_LINE;
  ctx.beginPath(); ctx.moveTo(x0 + 56, y0 + 140 + rows.length * 30 - 14); ctx.lineTo(x0 + bw - 56, y0 + 140 + rows.length * 30 - 14); ctx.stroke();
  text(ctx, 'TOTAL', x0 + 56, y0 + 140 + rows.length * 30 + 12, 20, AMBER, 'left', MONO, 'bold');
  text(ctx, String(f.total), x0 + bw - 56, y0 + 140 + rows.length * 30 + 12, 24, '#ffe9c4', 'right', MONO, 'bold');
  text(ctx, 'ENTER next sortie · ESC menu', w / 2, y0 + bh - 28, 16, AMBER, 'center', MONO, 'bold');
}

export function drawFailed(ctx, w, h, ui) {
  const bw = Math.min(560, w * 0.66), bh = 240;
  const x0 = w / 2 - bw / 2, y0 = h / 2 - bh / 2;
  panel(ctx, x0, y0, bw, bh, 16);
  text(ctx, 'THE POST IS LATE', w / 2, y0 + 56, 32, '#ff9d7a', 'center', 'Georgia, serif', 'bold');
  wrapText(ctx, ui.failReason, w / 2, y0 + 108, bw - 90, 26, 18.5, INK);
  text(ctx, `Rings ${ui.run.ringsHit}/${ui.run.sortie.rings.length} · score ${ui.run.score} · time ${fmtTime(ui.run.time)}`,
    w / 2, y0 + 168, 16, AMBER_DIM, 'center', MONO);
  text(ctx, 'R fly it again · ESC menu', w / 2, y0 + bh - 34, 17, AMBER, 'center', MONO, 'bold');
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(16,10,32,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 240, h / 2 - 120, 480, 240, 16);
  text(ctx, 'PAUSED', w / 2, h / 2 - 66, 34, '#ffe9c4', 'center', 'Georgia, serif', 'bold');
  text(ctx, '↑↓ pitch · ←→ bank · W S throttle', w / 2, h / 2 - 16, 17, INK, 'center', MONO);
  text(ctx, 'G gear · C cockpit/chase · M mute', w / 2, h / 2 + 12, 17, INK, 'center', MONO);
  text(ctx, 'P resume · R restart sortie · ESC menu', w / 2, h / 2 + 58, 16.5, AMBER, 'center', MONO, 'bold');
}

function wrapText(ctx, str, cx, y, maxW, lineH, size, colour) {
  ctx.font = `${size}px Georgia, serif`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxW && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, cx, y + i * lineH, size, colour, 'center'));
}
