// render.js — a small software-3D renderer on Canvas2D: dusk sky and sea,
// sun-shaded island terrain, harbour town, lighthouse, lantern rings and the
// mail plane, all drawn as painter-sorted polygons. No images, no library:
// every pixel is procedural, so the game loads offline from its own files.

import { terrainHeight, terrainColour, RUNWAY, LIGHTHOUSE, HARBOUR } from './world.js';
import { clamp, lerp } from './plane.js';

const DEG = Math.PI / 180;
// The sun sits low in the west-northwest: long amber light, indigo east.
export const SUN = (() => {
  const az = 288 * DEG, el = 8.5 * DEG;
  return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: -Math.cos(az) * Math.cos(el) };
})();
const FOG = [233, 168, 128]; // warm mauve haze at the horizon

function fogMix(c, dist) {
  const t = 1 - Math.exp(-dist / 4600);
  return [lerp(c[0], FOG[0], t), lerp(c[1], FOG[1], t), lerp(c[2], FOG[2], t)];
}
function css(c, a = 1) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

// Camera basis from yaw/pitch/roll (degrees). Forward, right, up.
export function cameraBasis(cam) {
  const yaw = cam.yaw * DEG, pitch = cam.pitch * DEG, roll = cam.roll * DEG;
  const f = { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  let r = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
  let u = {
    x: r.y * f.z - r.z * f.y, y: r.z * f.x - r.x * f.z, z: r.x * f.y - r.y * f.x,
  };
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const r2 = { x: r.x * cr + u.x * sr, y: r.y * cr + u.y * sr, z: r.z * cr + u.z * sr };
  const u2 = { x: u.x * cr - r.x * sr, y: u.y * cr - r.y * sr, z: u.z * cr - r.z * sr };
  return { f, r: r2, u: u2 };
}

class Projector {
  constructor(ctx, w, h, cam) {
    this.ctx = ctx; this.w = w; this.h = h; this.cam = cam;
    this.b = cameraBasis(cam);
    this.focal = h * 0.92;
    this.cx = w / 2; this.cy = h / 2;
  }
  // World point -> camera space {x right, y up, z forward}.
  toCam(p) {
    const dx = p.x - this.cam.pos.x, dy = p.y - this.cam.pos.y, dz = p.z - this.cam.pos.z;
    const { f, r, u } = this.b;
    return {
      x: dx * r.x + dy * r.y + dz * r.z,
      y: dx * u.x + dy * u.y + dz * u.z,
      z: dx * f.x + dy * f.y + dz * f.z,
    };
  }
  screen(c) {
    return { x: this.cx + (c.x / c.z) * this.focal, y: this.cy - (c.y / c.z) * this.focal, z: c.z };
  }
  point(p) {
    const c = this.toCam(p);
    if (c.z < 1.5) return null;
    return this.screen(c);
  }
  // Filled polygon from world points, clipped against the near plane.
  poly(points, fill, stroke = null) {
    let pts = points.map((p) => this.toCam(p));
    pts = clipNear(pts, 1.6);
    if (pts.length < 3) return;
    const ctx = this.ctx;
    ctx.beginPath();
    pts.forEach((c, i) => {
      const s = this.screen(c);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
  }
  line(a, b, style, width = 1) {
    const pa = this.point(a), pb = this.point(b);
    if (!pa || !pb) return;
    const ctx = this.ctx;
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }
  dist(p) {
    const dx = p.x - this.cam.pos.x, dy = p.y - this.cam.pos.y, dz = p.z - this.cam.pos.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
}

function clipNear(pts, near) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (a.z >= near) out.push(a);
    if ((a.z >= near) !== (b.z >= near)) {
      const t = (near - a.z) / (b.z - a.z);
      out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: near });
    }
  }
  return out;
}

// --- sky, sun, sea ------------------------------------------------------------
function drawSky(P, time) {
  const { ctx, w, h } = P;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#241b4a');
  g.addColorStop(0.34, '#4b2c63');
  g.addColorStop(0.52, '#9c4a6b');
  g.addColorStop(0.63, '#e07a4e');
  g.addColorStop(0.7, '#f7b267');
  g.addColorStop(0.74, '#e9a880');
  g.addColorStop(1, '#7a4a63');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Early stars in the indigo, fading toward the horizon.
  ctx.fillStyle = 'rgba(255,244,220,0.8)';
  for (let i = 0; i < 90; i++) {
    const sx = ((i * 7919) % 1000) / 1000 * w;
    const sy = ((i * 104729) % 1000) / 1000 * h * 0.34;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
    ctx.globalAlpha = tw * (1 - sy / (h * 0.4));
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;

  // Sun disc and halo, wherever the camera points.
  const sunPos = {
    x: P.cam.pos.x + SUN.x * 9000, y: P.cam.pos.y + SUN.y * 9000, z: P.cam.pos.z + SUN.z * 9000,
  };
  const sp = P.point(sunPos);
  if (sp) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, h * 0.55);
    halo.addColorStop(0, 'rgba(255,214,150,0.95)');
    halo.addColorStop(0.08, 'rgba(255,176,102,0.55)');
    halo.addColorStop(0.4, 'rgba(240,120,80,0.16)');
    halo.addColorStop(1, 'rgba(240,120,80,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9bd';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, h * 0.028, 0, 6.29); ctx.fill();
  }
}

function drawSea(P, time) {
  const { ctx } = P;
  const c = P.cam.pos, R = 15000;
  const corners = [
    { x: c.x - R, y: 0, z: c.z - R }, { x: c.x + R, y: 0, z: c.z - R },
    { x: c.x + R, y: 0, z: c.z + R }, { x: c.x - R, y: 0, z: c.z + R },
  ];
  let pts = corners.map((p) => P.toCam(p));
  pts = clipNear(pts, 2);
  if (pts.length >= 3) {
    const scr = pts.map((p) => P.screen(p));
    const horizonPt = P.point({ x: c.x + P.b.f.x * 12000, y: 0, z: c.z + P.b.f.z * 12000 });
    const top = horizonPt ? horizonPt.y : Math.min(...scr.map((s) => s.y));
    const g = ctx.createLinearGradient(0, top, 0, P.h);
    g.addColorStop(0, '#e3a37c');
    g.addColorStop(0.08, '#b5767d');
    g.addColorStop(0.4, '#63507c');
    g.addColorStop(1, '#33305e');
    ctx.beginPath();
    scr.forEach((s, i) => i === 0 ? ctx.moveTo(s.x, s.y) : ctx.lineTo(s.x, s.y));
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }
  // Sun glitter: short amber strokes on the water toward the sun.
  ctx.lineCap = 'round';
  for (let i = 0; i < 130; i++) {
    const a = (i * 2654435761 % 1000) / 1000;
    const b = (i * 40503 % 1000) / 1000;
    const dist = 260 + a * 4200;
    const spread = (b - 0.5) * dist * 0.55;
    const px = c.x + SUN.x * dist - SUN.z * spread;
    const pz = c.z + SUN.z * dist + SUN.x * spread;
    if (terrainHeight(px, pz) > 0.5) continue;
    const s = P.point({ x: px, y: 0.4, z: pz });
    if (!s) continue;
    const tw = 0.25 + 0.75 * Math.abs(Math.sin(time * 2.2 + i * 2.39));
    const len = clamp(900 / dist, 2, 26) * (0.6 + b);
    ctx.strokeStyle = `rgba(255,196,120,${0.5 * tw * clamp(1 - dist / 4800, 0, 1)})`;
    ctx.lineWidth = clamp(120 / dist, 1, 3);
    ctx.beginPath(); ctx.moveTo(s.x - len / 2, s.y); ctx.lineTo(s.x + len / 2, s.y); ctx.stroke();
  }
}

// --- terrain ------------------------------------------------------------------
let terrainCache = { key: '', verts: null, tris: null };
function buildTerrain(camPos) {
  const cell = clamp(30 + Math.max(0, camPos.y) * 0.085, 36, 108);
  const N = 84;
  const ox = Math.round(camPos.x / cell) * cell - (N / 2) * cell;
  const oz = Math.round(camPos.z / cell) * cell - (N / 2) * cell;
  const key = `${ox}|${oz}|${cell.toFixed(1)}`;
  if (terrainCache.key === key) return terrainCache;
  const verts = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      verts[j * (N + 1) + i] = terrainHeight(ox + i * cell, oz + j * cell);
    }
  }
  terrainCache = { key, verts, N, cell, ox, oz };
  return terrainCache;
}

function drawTerrain(P) {
  const T = buildTerrain(P.cam.pos);
  const { verts, N, cell, ox, oz } = T;
  const tris = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x0 = ox + i * cell, z0 = oz + j * cell;
      const h00 = verts[j * (N + 1) + i], h10 = verts[j * (N + 1) + i + 1];
      const h01 = verts[(j + 1) * (N + 1) + i], h11 = verts[(j + 1) * (N + 1) + i + 1];
      if (h00 < -2 && h10 < -2 && h01 < -2 && h11 < -2) continue; // under sea
      const cx = x0 + cell / 2, cz = z0 + cell / 2;
      const d = P.dist({ x: cx, y: (h00 + h11) / 2, z: cz });
      if (d > cell * N * 0.62) continue;
      tris.push({ i, j, d, flip: (i + j) % 2 === 0 });
    }
  }
  tris.sort((a, b) => b.d - a.d);
  for (const t of tris) {
    const x0 = ox + t.i * cell, z0 = oz + t.j * cell;
    const h00 = verts[t.j * (N + 1) + t.i], h10 = verts[t.j * (N + 1) + t.i + 1];
    const h01 = verts[(t.j + 1) * (N + 1) + t.i], h11 = verts[(t.j + 1) * (N + 1) + t.i + 1];
    const quads = t.flip
      ? [[x0, h00, z0, x0 + cell, h10, z0, x0, h01, z0 + cell],
         [x0 + cell, h10, z0, x0 + cell, h11, z0 + cell, x0, h01, z0 + cell]]
      : [[x0, h00, z0, x0 + cell, h10, z0, x0 + cell, h11, z0 + cell],
         [x0, h00, z0, x0 + cell, h11, z0 + cell, x0, h01, z0 + cell]];
    for (const q of quads) {
      const [ax, ay, az, bx, by, bz, cx2, cy, cz2] = q;
      // Face normal for sun shading.
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx2 - ax, vy = cy - ay, vz = cz2 - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const slope = 1 - ny;
      const midH = (ay + by + cy) / 3;
      const base = terrainColour((ax + bx + cx2) / 3, (az + bz + cz2) / 3, midH, slope * 2.4);
      const diffuse = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
      const light = 0.42 + diffuse * 0.95;
      const warm = diffuse * 26;
      const col = fogMix([
        base[0] * light + warm, base[1] * light + warm * 0.45, base[2] * (light * 0.92 + 0.14),
      ], t.d);
      P.poly([
        { x: ax, y: ay, z: az }, { x: bx, y: by, z: bz }, { x: cx2, y: cy, z: cz2 },
      ], css(col));
    }
  }
}

// --- runway -------------------------------------------------------------------
function drawRunway(P, time) {
  const { x, y, width, farZ, thresholdZ } = RUNWAY;
  const hw = width / 2;
  // Apron and strip.
  P.poly([
    { x: x - hw - 26, y: y + 0.15, z: farZ - 30 }, { x: x + hw + 26, y: y + 0.15, z: farZ - 30 },
    { x: x + hw + 26, y: y + 0.15, z: thresholdZ + 46 }, { x: x - hw - 26, y: y + 0.15, z: thresholdZ + 46 },
  ], css(fogMix([86, 84, 78], P.dist({ x, y, z: RUNWAY.z }))));
  P.poly([
    { x: x - hw, y: y + 0.3, z: farZ }, { x: x + hw, y: y + 0.3, z: farZ },
    { x: x + hw, y: y + 0.3, z: thresholdZ }, { x: x - hw, y: y + 0.3, z: thresholdZ },
  ], css(fogMix([52, 52, 62], P.dist({ x, y, z: RUNWAY.z }))));
  // Threshold piano keys and centreline dashes.
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    P.poly([
      { x: x + i * 4.4 - 1.3, y: y + 0.42, z: thresholdZ - 6 },
      { x: x + i * 4.4 + 1.3, y: y + 0.42, z: thresholdZ - 6 },
      { x: x + i * 4.4 + 1.3, y: y + 0.42, z: thresholdZ - 34 },
      { x: x + i * 4.4 - 1.3, y: y + 0.42, z: thresholdZ - 34 },
    ], 'rgba(245,240,225,0.92)');
  }
  for (let z = farZ + 30; z < thresholdZ - 60; z += 56) {
    P.poly([
      { x: x - 0.9, y: y + 0.42, z }, { x: x + 0.9, y: y + 0.42, z },
      { x: x + 0.9, y: y + 0.42, z: z + 26 }, { x: x - 0.9, y: y + 0.42, z: z + 26 },
    ], 'rgba(245,240,225,0.75)');
  }
  // PAPI lights beside the threshold: two white, two red on a good glide.
  for (let i = 0; i < 4; i++) {
    const s = P.point({ x: x - hw - 9, y: y + 1.4, z: thresholdZ - 70 - i * 7 });
    if (!s) continue;
    P.ctx.fillStyle = i < 2 ? '#fff6dd' : '#ff5a4a';
    P.ctx.beginPath(); P.ctx.arc(s.x, s.y, clamp(260 / s.z, 1.2, 5), 0, 6.29); P.ctx.fill();
  }
  // Windsock by the apron.
  const sockBase = { x: x + hw + 34, y, z: thresholdZ - 90 };
  const top = { x: sockBase.x, y: y + 13, z: sockBase.z };
  P.line(sockBase, top, 'rgba(230,225,210,0.9)', 2);
  const flap = Math.sin(time * 3.1) * 1.6;
  P.poly([top, { x: top.x + 11, y: top.y - 1 + flap, z: top.z + 3 },
    { x: top.x + 11, y: top.y - 4.4 + flap, z: top.z + 3 }], 'rgba(244,124,60,0.95)');
  // Hangar with a lit doorway.
  const hx = x + hw + 58, hz = thresholdZ - 170;
  drawBox(P, hx, y, hz, 44, 17, 34, 0, [122, 74, 58], [84, 52, 48]);
  P.poly([
    { x: hx - 13, y: y + 0.4, z: hz - 17.4 }, { x: hx + 13, y: y + 0.4, z: hz - 17.4 },
    { x: hx + 13, y: y + 12, z: hz - 17.4 }, { x: hx - 13, y: y + 12, z: hz - 17.4 },
  ], 'rgba(255,196,110,0.9)');
}

// Axis-aligned (optionally yawed) box with two visible faces + roof.
function drawBox(P, cx, baseY, cz, w, h, d, rot, wall, roof) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, ly, lz) => ({
    x: cx + lx * cos - lz * sin, y: baseY + ly, z: cz + lx * sin + lz * cos,
  });
  const hw = w / 2, hd = d / 2;
  const faces = [
    { pts: [corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, h, -hd), corner(-hw, h, -hd)], n: [sin, 0, -cos] },
    { pts: [corner(hw, 0, hd), corner(-hw, 0, hd), corner(-hw, h, hd), corner(hw, h, hd)], n: [-sin, 0, cos] },
    { pts: [corner(hw, 0, -hd), corner(hw, 0, hd), corner(hw, h, hd), corner(hw, h, -hd)], n: [cos, 0, sin] },
    { pts: [corner(-hw, 0, hd), corner(-hw, 0, -hd), corner(-hw, h, -hd), corner(-hw, h, hd)], n: [-cos, 0, -sin] },
  ];
  const dist = P.dist({ x: cx, y: baseY + h / 2, z: cz });
  for (const f of faces) {
    const diffuse = Math.max(0, f.n[0] * SUN.x + f.n[2] * SUN.z);
    const light = 0.4 + diffuse * 0.95;
    P.poly(f.pts, css(fogMix([wall[0] * light + diffuse * 22, wall[1] * light, wall[2] * (light * 0.9 + 0.16)], dist)));
  }
  // Gabled roof.
  const ridge = h + w * 0.24;
  const roofFaces = [
    [corner(-hw - 1, h, -hd - 1), corner(hw + 1, h, -hd - 1), corner(hw + 1, ridge, 0), corner(-hw - 1, ridge, 0)],
    [corner(hw + 1, h, hd + 1), corner(-hw - 1, h, hd + 1), corner(-hw - 1, ridge, 0), corner(hw + 1, ridge, 0)],
  ];
  for (const pts of roofFaces) {
    P.poly(pts, css(fogMix([roof[0] * 0.95, roof[1] * 0.95, roof[2] * 1.05], dist)));
  }
  return corner;
}

// --- scatter objects ----------------------------------------------------------
function drawScatter(P, scatter, time) {
  const items = [];
  const cam = P.cam.pos;
  for (const t of scatter.trees) {
    const dx = t.x - cam.x, dz = t.z - cam.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < 2100 * 2100) items.push({ kind: 'tree', o: t, d: Math.sqrt(d2) });
  }
  for (const hs of scatter.houses) {
    const d = P.dist(hs);
    if (d < 2600) items.push({ kind: 'house', o: hs, d });
  }
  for (const r of scatter.rocks) {
    const d = P.dist(r);
    if (d < 1500) items.push({ kind: 'rock', o: r, d });
  }
  items.sort((a, b) => b.d - a.d);
  for (const it of items) {
    if (it.kind === 'tree') drawTree(P, it.o, it.d);
    else if (it.kind === 'house') drawHouse(P, it.o, it.d, time);
    else drawRock(P, it.o, it.d);
  }
  // Glowing lamps last so they sit on top.
  for (const lamp of scatter.lamps) {
    const s = P.point(lamp);
    if (!s || s.z > 3200) continue;
    const r = clamp(340 / s.z, 1.1, 4.6);
    const glow = P.ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 4);
    glow.addColorStop(0, lamp.kind === 'edge' ? 'rgba(255,230,170,0.95)' : 'rgba(255,190,110,0.9)');
    glow.addColorStop(1, 'rgba(255,180,90,0)');
    P.ctx.fillStyle = glow;
    P.ctx.beginPath(); P.ctx.arc(s.x, s.y, r * 4, 0, 6.29); P.ctx.fill();
  }
}

function drawTree(P, t, dist) {
  const hgt = 15 * t.s, wid = 5.2 * t.s;
  const base = { x: t.x, y: t.y, z: t.z };
  const top = { x: t.x, y: t.y + hgt, z: t.z };
  // Two crossed triangles read as a pine from any angle; warm rim on sun side.
  const shade = fogMix([34 + t.hue * 22, 66 + t.hue * 26, 44], dist);
  const rim = fogMix([86 + t.hue * 30, 104, 58], dist);
  for (const ang of [0.4, 0.4 + Math.PI / 2]) {
    const dx = Math.cos(ang) * wid, dz = Math.sin(ang) * wid;
    P.poly([
      { x: base.x - dx, y: base.y + hgt * 0.16, z: base.z - dz },
      { x: base.x + dx, y: base.y + hgt * 0.16, z: base.z + dz }, top,
    ], css(ang < 1 ? shade : rim));
  }
  P.line(base, { x: t.x, y: t.y + hgt * 0.3, z: t.z }, css(fogMix([70, 48, 34], dist)), clamp(160 / dist, 1, 3));
}

function drawHouse(P, hs, dist, time) {
  const walls = [[196, 168, 138], [172, 120, 96], [150, 150, 158], [188, 140, 110]][Math.floor(hs.tone * 4) % 4];
  const roofs = [[96, 58, 62], [70, 62, 84], [120, 66, 52]][Math.floor(hs.tone * 3) % 3];
  const corner = drawBox(P, hs.x, hs.y, hs.z, hs.w, hs.hgt, hs.d, hs.rot, walls, roofs);
  if (dist > 1100) return;
  // Lit windows on the two long walls.
  const cols = Math.max(2, Math.floor(hs.w / 6));
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < cols; i++) {
      for (let row = 0; row < 2; row++) {
        const seed = Math.sin(hs.x * 12.9 + hs.z * 7.7 + i * 3.1 + row * 5.3 + side) * 43758.5;
        if ((seed - Math.floor(seed)) > hs.lit) continue;
        const lx = -hs.w / 2 + (i + 0.5) * (hs.w / cols);
        const ly = hs.hgt * (0.34 + row * 0.34);
        const p = corner(lx, ly, side * (hs.d / 2 + 0.15));
        const s = P.point(p);
        if (!s) continue;
        const flicker = 0.85 + 0.15 * Math.sin(time * 7 + seed * 40);
        P.ctx.fillStyle = `rgba(255,${196 + row * 14},110,${0.92 * flicker})`;
        const sz = clamp(300 / s.z, 1, 5);
        P.ctx.fillRect(s.x - sz / 2, s.y - sz / 2, sz, sz * 1.25);
      }
    }
  }
}

function drawRock(P, r, dist) {
  const s = 7 * r.s;
  const a = r.rot;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const ang = a + (i / 5) * Math.PI * 2;
    const rr = s * (0.7 + ((i * 37) % 10) / 22);
    pts.push({ x: r.x + Math.cos(ang) * rr, y: r.y + (i % 2) * s * 0.34, z: r.z + Math.sin(ang) * rr });
  }
  P.poly(pts, css(fogMix([104, 96, 102], dist)));
  P.poly([pts[0], pts[1], { x: r.x, y: r.y + s * 0.62, z: r.z }], css(fogMix([138, 126, 126], dist)));
}

function drawLighthouse(P, time) {
  const { x, z, baseY, height } = LIGHTHOUSE;
  const dist = P.dist({ x, y: baseY + height / 2, z });
  const seg = 10, bands = 5;
  for (let b = 0; b < bands; b++) {
    const y0 = baseY + (height * b) / bands, y1 = baseY + (height * (b + 1)) / bands;
    const r0 = lerp(11, 6.5, b / bands), r1 = lerp(11, 6.5, (b + 1) / bands);
    const col = b % 2 === 0 ? [226, 214, 196] : [178, 62, 54];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const midA = (a0 + a1) / 2;
      const diffuse = Math.max(0, Math.cos(midA) * SUN.x + Math.sin(midA) * SUN.z);
      const light = 0.42 + diffuse * 0.95;
      P.poly([
        { x: x + Math.cos(a0) * r0, y: y0, z: z + Math.sin(a0) * r0 },
        { x: x + Math.cos(a1) * r0, y: y0, z: z + Math.sin(a1) * r0 },
        { x: x + Math.cos(a1) * r1, y: y1, z: z + Math.sin(a1) * r1 },
        { x: x + Math.cos(a0) * r1, y: y1, z: z + Math.sin(a0) * r1 },
      ], css(fogMix([col[0] * light, col[1] * light, col[2] * light], dist)));
    }
  }
  const lampY = baseY + height + 5;
  drawBox(P, x, baseY + height, z, 11, 9, 11, 0.4, [52, 48, 60], [40, 38, 50]);
  // Rotating beam.
  const beamA = time * 0.55;
  for (const dir of [0, Math.PI]) {
    const bx = Math.cos(beamA + dir), bz = Math.sin(beamA + dir);
    const tip = { x: x + bx * 620, y: lampY - 26, z: z + bz * 620 };
    const spread = 46;
    P.poly([
      { x, y: lampY, z },
      { x: tip.x - bz * spread, y: tip.y, z: tip.z + bx * spread },
      { x: tip.x + bz * spread, y: tip.y, z: tip.z - bx * spread },
    ], 'rgba(255,232,170,0.13)');
  }
  const s = P.point({ x, y: lampY, z });
  if (s) {
    const r = clamp(900 / s.z, 2, 11);
    const glow = P.ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 5);
    glow.addColorStop(0, 'rgba(255,240,200,0.98)');
    glow.addColorStop(0.25, 'rgba(255,205,120,0.5)');
    glow.addColorStop(1, 'rgba(255,205,120,0)');
    P.ctx.fillStyle = glow;
    P.ctx.beginPath(); P.ctx.arc(s.x, s.y, r * 5, 0, 6.29); P.ctx.fill();
  }
}

// --- rings ----------------------------------------------------------------------
function drawRings(P, run, time) {
  if (!run) return;
  const rings = run.sortie.rings;
  const order = rings.map((r, i) => ({ r, i, d: P.dist(r) })).sort((a, b) => b.d - a.d);
  for (const { r, i } of order) {
    const state = i < run.next ? 'done' : i === run.next ? 'next' : 'later';
    drawRing(P, r, state, time);
  }
}

function drawRing(P, r, state, time) {
  const rad = r.heading * DEG;
  // Ring plane axes: right and up relative to crossing heading.
  const right = { x: Math.cos(rad), z: Math.sin(rad) };
  const seg = 30;
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push({
      x: r.x + right.x * Math.cos(a) * r.r,
      y: r.y + Math.sin(a) * r.r,
      z: r.z + right.z * Math.cos(a) * r.r,
    });
  }
  const dist = P.dist(r);
  const pulse = state === 'next' ? 0.82 + 0.18 * Math.sin(time * 4.2) : 1;
  const colours = {
    next: `rgba(255,${186 * pulse | 0},84,0.98)`,
    later: 'rgba(255,214,170,0.42)',
    done: 'rgba(120,230,160,0.4)',
  };
  const width = clamp(1500 / dist, 1.4, 7) * (state === 'next' ? 1.25 : 0.8);
  // Outer glow pass, then the bright core.
  for (const [wMul, alpha] of [[3.1, 0.16], [1, 1]]) {
    P.ctx.strokeStyle = colours[state];
    P.ctx.globalAlpha = alpha;
    P.ctx.lineWidth = width * wMul;
    P.ctx.beginPath();
    let started = false;
    for (const p of pts) {
      const s = P.point(p);
      if (!s) { started = false; continue; }
      if (!started) { P.ctx.moveTo(s.x, s.y); started = true; } else P.ctx.lineTo(s.x, s.y);
    }
    P.ctx.stroke();
  }
  P.ctx.globalAlpha = 1;
  if (state === 'next') {
    // Beacon column so the target reads from across the archipelago.
    const top = { x: r.x, y: r.y + 95, z: r.z };
    P.line({ x: r.x, y: Math.max(2, r.y - r.r), z: r.z }, top, 'rgba(255,196,110,0.08)', clamp(2600 / dist, 1, 5));
    // Lanterns strung around the rim.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + time * 0.35;
      const p = {
        x: r.x + right.x * Math.cos(a) * r.r, y: r.y + Math.sin(a) * r.r,
        z: r.z + right.z * Math.cos(a) * r.r,
      };
      const s = P.point(p);
      if (!s) continue;
      const rr = clamp(420 / s.z, 1.2, 6);
      const glow = P.ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, rr * 3.4);
      glow.addColorStop(0, 'rgba(255,236,190,0.98)');
      glow.addColorStop(1, 'rgba(255,190,100,0)');
      P.ctx.fillStyle = glow;
      P.ctx.beginPath(); P.ctx.arc(s.x, s.y, rr * 3.4, 0, 6.29); P.ctx.fill();
    }
  }
}

// --- clouds and gulls -----------------------------------------------------------
function drawClouds(P, clouds, time) {
  const sorted = clouds
    .map((c) => ({ c, d: P.dist({ x: c.x + (time * 6) % 9000 - 4500 * 0, y: c.y, z: c.z }) }))
    .sort((a, b) => b.d - a.d);
  for (const { c } of sorted) {
    const drift = ((time * 5 + c.seed * 900) % 9800) - 4900;
    const cx = c.x + drift * 0.12;
    const s = P.point({ x: cx, y: c.y, z: c.z });
    if (!s || s.z > 9000) continue;
    const scale = (c.s / s.z) * P.focal;
    if (scale < 6) continue;
    const alpha = clamp(1.15 - s.z / 8000, 0.1, 0.8) * 0.42;
    for (let i = 0; i < 6; i++) {
      const ox = Math.sin(c.seed * 7 + i * 2.4) * scale * 0.62;
      const oy = Math.cos(c.seed * 5 + i * 1.9) * scale * 0.13;
      const rx = scale * (0.34 + 0.13 * Math.sin(i * 3.7 + c.seed));
      const ry = rx * 0.36;
      const g = P.ctx.createRadialGradient(s.x + ox, s.y + oy - ry * 0.4, 2, s.x + ox, s.y + oy, rx);
      g.addColorStop(0, `rgba(255,206,178,${alpha})`);
      g.addColorStop(0.65, `rgba(216,138,150,${alpha * 0.75})`);
      g.addColorStop(1, 'rgba(150,100,140,0)');
      P.ctx.fillStyle = g;
      P.ctx.beginPath();
      P.ctx.ellipse(s.x + ox, s.y + oy, rx, ry, 0, 0, 6.29);
      P.ctx.fill();
    }
  }
}

function drawGulls(P, time) {
  P.ctx.strokeStyle = 'rgba(40,30,55,0.75)';
  P.ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const a = time * 0.16 + i * 0.9;
    const cx = HARBOUR.x + Math.cos(a) * (130 + i * 26);
    const cz = HARBOUR.z + Math.sin(a) * (130 + i * 26);
    const cy = 96 + Math.sin(time * 0.9 + i * 2) * 9 + i * 5;
    const s = P.point({ x: cx, y: cy, z: cz });
    if (!s || s.z > 1400) continue;
    const flap = Math.sin(time * 7 + i * 1.8) * 0.5;
    const wdt = clamp(520 / s.z, 3, 15);
    P.ctx.beginPath();
    P.ctx.moveTo(s.x - wdt, s.y + flap * wdt * 0.5);
    P.ctx.quadraticCurveTo(s.x - wdt * 0.4, s.y - wdt * 0.24, s.x, s.y);
    P.ctx.quadraticCurveTo(s.x + wdt * 0.4, s.y - wdt * 0.24, s.x + wdt, s.y + flap * wdt * 0.5);
    P.ctx.stroke();
  }
}

// --- the mail plane -------------------------------------------------------------
// Local space: x right wing, y up, z toward tail (nose at -z).
function planePolys() {
  const cream = [238, 222, 192], red = [176, 58, 50], teal = [38, 104, 112];
  const dark = [52, 48, 58], brass = [196, 148, 84];
  const polys = [];
  const quad = (a, b, c, d, col) => polys.push({ pts: [a, b, c, d], col });
  const tri = (a, b, c, col) => polys.push({ pts: [a, b, c], col });
  // Fuselage: three tapered sections.
  const sections = [
    { z: -4.6, w: 0.62, h: 0.72, y: 0.1 },
    { z: -2.4, w: 0.95, h: 1.05, y: 0.22 },
    { z: 0.8, w: 0.9, h: 1.0, y: 0.3 },
    { z: 3.4, w: 0.42, h: 0.55, y: 0.55 },
    { z: 5.2, w: 0.14, h: 0.24, y: 0.78 },
  ];
  for (let i = 0; i < sections.length - 1; i++) {
    const A = sections[i], B = sections[i + 1];
    const col = i === 0 ? red : cream;
    quad([-A.w, A.y + A.h, A.z], [A.w, A.y + A.h, A.z], [B.w, B.y + B.h, B.z], [-B.w, B.y + B.h, B.z], col); // top
    quad([A.w, A.y + A.h, A.z], [A.w, A.y - A.h, A.z], [B.w, B.y - B.h, B.z], [B.w, B.y + B.h, B.z], col); // right
    quad([-A.w, A.y - A.h, A.z], [-A.w, A.y + A.h, A.z], [-B.w, B.y + B.h, B.z], [-B.w, B.y - B.h, B.z], col); // left
    quad([-A.w, A.y - A.h, A.z], [A.w, A.y - A.h, A.z], [B.w, B.y - B.h, B.z], [-B.w, B.y - B.h, B.z], teal); // belly
  }
  // Cheatline stripe.
  quad([0.96, 0.28, -2.4], [0.96, 0.02, -2.4], [0.44, 0.5, 3.4], [0.44, 0.72, 3.4], teal);
  quad([-0.96, 0.02, -2.4], [-0.96, 0.28, -2.4], [-0.44, 0.72, 3.4], [-0.44, 0.5, 3.4], teal);
  // Canopy glass.
  quad([-0.55, 1.28, -1.7], [0.55, 1.28, -1.7], [0.5, 1.34, 0.5], [-0.5, 1.34, 0.5], [64, 92, 120]);
  quad([0.55, 1.28, -1.7], [0.72, 0.9, -2.1], [0.66, 0.95, 0.5], [0.5, 1.34, 0.5], [86, 118, 148]);
  quad([-0.72, 0.9, -2.1], [-0.55, 1.28, -1.7], [-0.5, 1.34, 0.5], [-0.66, 0.95, 0.5], [86, 118, 148]);
  // Main wing (high wing) with red tips.
  quad([-7.4, 1.42, -1.55], [7.4, 1.42, -1.55], [7.4, 1.42, 0.35], [-7.4, 1.42, 0.35], cream);
  quad([-7.4, 1.34, -1.55], [-7.4, 1.34, 0.35], [7.4, 1.34, 0.35], [7.4, 1.34, -1.55], [206, 188, 158]);
  quad([5.9, 1.44, -1.55], [7.4, 1.44, -1.55], [7.4, 1.44, 0.35], [5.9, 1.44, 0.35], red);
  quad([-7.4, 1.44, -1.55], [-5.9, 1.44, -1.55], [-5.9, 1.44, 0.35], [-7.4, 1.44, 0.35], red);
  // Wing struts.
  quad([0.8, -0.5, -1.2], [3.4, 1.36, -1.1], [3.4, 1.36, -0.8], [0.8, -0.5, -0.9], dark);
  quad([-3.4, 1.36, -1.1], [-0.8, -0.5, -1.2], [-0.8, -0.5, -0.9], [-3.4, 1.36, -0.8], dark);
  // Tailplane and fin with lantern emblem colour.
  quad([-2.7, 0.95, 4.35], [2.7, 0.95, 4.35], [2.5, 0.95, 5.45], [-2.5, 0.95, 5.45], cream);
  tri([0, 0.9, 3.6], [0, 2.75, 5.0], [0, 0.95, 5.5], red);
  tri([0.06, 1.5, 4.35], [0.06, 2.35, 4.95], [0.06, 1.5, 5.15], brass);
  tri([-0.06, 2.35, 4.95], [-0.06, 1.5, 4.35], [-0.06, 1.5, 5.15], brass);
  // Landing gear: legs, spats, wheels.
  for (const sx of [-1, 1]) {
    quad([sx * 0.7, -0.7, -1.5], [sx * 1.35, -2.05, -1.35], [sx * 1.35, -2.05, -0.95], [sx * 0.7, -0.7, -1.1], dark);
    quad([sx * 1.05, -1.55, -1.95], [sx * 1.62, -1.55, -1.95], [sx * 1.62, -2.5, -0.75], [sx * 1.05, -2.5, -0.75], red);
  }
  tri([0, -0.2, 4.9], [0.16, -1.15, 5.35], [-0.16, -1.15, 5.35], dark);
  // Exhaust stub.
  quad([0.62, -0.5, -3.6], [0.85, -0.62, -3.1], [0.85, -0.4, -3.0], [0.62, -0.3, -3.5], brass);
  return polys;
}
const PLANE_POLYS = planePolys();

export function drawPlane(P, plane, time) {
  const yaw = plane.heading * DEG, pitch = plane.pitch * DEG, roll = plane.roll * DEG;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // Local (x right, y up, z tail) -> world. Nose is -z locally.
  const S = 1.16;
  const toWorld = ([lx0, ly0, lz0]) => {
    const lx = lx0 * S, ly = ly0 * S, lz = lz0 * S;
    // roll about local z, then pitch about x, then yaw about y
    const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
    const y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp, x2 = x1;
    return {
      x: plane.pos.x + x2 * cy - z2 * sy,
      y: plane.pos.y + y2,
      z: plane.pos.z + x2 * sy + z2 * cy,
    };
  };
  const drawn = PLANE_POLYS.map((poly) => {
    const pts = poly.pts.map(toWorld);
    const centre = pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length, z: a.z + p.z / pts.length }), { x: 0, y: 0, z: 0 });
    return { pts, col: poly.col, d: P.dist(centre) };
  }).sort((a, b) => b.d - a.d);
  for (const poly of drawn) {
    // Cheap shading from the polygon normal.
    const [a, b, c] = poly.pts;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const diffuse = Math.abs(nx * SUN.x + ny * SUN.y + nz * SUN.z);
    const light = 0.68 + diffuse * 0.72;
    const col = fogMix([
      poly.col[0] * light + 24 + diffuse * 20, poly.col[1] * light + 12, poly.col[2] * (light * 0.92 + 0.12),
    ], poly.d);
    P.poly(poly.pts, css(col), 'rgba(40,26,40,0.18)');
  }
  // Propeller: blurred disc plus two blades at the spinner.
  const hub = toWorld([0, 0.12, -4.85]);
  const hubS = P.point(hub);
  if (hubS) {
    const r = (2.05 / hubS.z) * P.focal;
    P.ctx.fillStyle = 'rgba(60,48,58,0.10)';
    P.ctx.beginPath(); P.ctx.ellipse(hubS.x, hubS.y, r * 0.92, r, plane.roll * DEG, 0, 6.29); P.ctx.fill();
    P.ctx.strokeStyle = 'rgba(255,220,180,0.09)';
    P.ctx.lineWidth = 1.4;
    P.ctx.beginPath(); P.ctx.ellipse(hubS.x, hubS.y, r * 0.92, r, plane.roll * DEG, 0, 6.29); P.ctx.stroke();
    for (let i = 0; i < 2; i++) {
      const a = plane.propAngle + i * Math.PI;
      const tip = toWorld([Math.cos(a) * 1.95, 0.12 + Math.sin(a) * 1.95, -4.9]);
      P.line(hub, tip, 'rgba(46,36,44,0.85)', clamp(300 / hubS.z, 1.4, 5));
    }
    P.ctx.fillStyle = '#c0392b';
    P.ctx.beginPath(); P.ctx.arc(hubS.x, hubS.y, clamp(150 / hubS.z, 1.6, 6), 0, 6.29); P.ctx.fill();
  }
  // Navigation lights: red left, green right, white tail strobe.
  const lights = [
    { p: [-7.4, 1.42, -0.6], col: '255,70,60' },
    { p: [7.4, 1.42, -0.6], col: '80,255,150' },
    { p: [0, 1.0, 5.55], col: '255,250,235' },
  ];
  lights.forEach((L, i) => {
    const s = P.point(toWorld(L.p));
    if (!s) return;
    const blink = i === 2 ? (Math.sin(time * 5.2) > 0.82 ? 1 : 0.12) : 0.85;
    const r = clamp(240 / s.z, 1.2, 4.2);
    const glow = P.ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3.6);
    glow.addColorStop(0, `rgba(${L.col},${0.95 * blink})`);
    glow.addColorStop(1, `rgba(${L.col},0)`);
    P.ctx.fillStyle = glow;
    P.ctx.beginPath(); P.ctx.arc(s.x, s.y, r * 3.6, 0, 6.29); P.ctx.fill();
  });
  // Lantern cargo glow in the rear window.
  const cargo = P.point(toWorld([0, 0.72, 1.9]));
  if (cargo) {
    const r = clamp(420 / cargo.z, 2, 8);
    const glow = P.ctx.createRadialGradient(cargo.x, cargo.y, 0, cargo.x, cargo.y, r * 2.6);
    glow.addColorStop(0, 'rgba(255,214,140,0.9)');
    glow.addColorStop(1, 'rgba(255,190,100,0)');
    P.ctx.fillStyle = glow;
    P.ctx.beginPath(); P.ctx.arc(cargo.x, cargo.y, r * 2.6, 0, 6.29); P.ctx.fill();
  }
}

// Soft blob shadow on the ground or sea below the plane.
function drawPlaneShadow(P, plane) {
  const gy = Math.max(terrainHeight(plane.pos.x, plane.pos.z), 0);
  const agl = plane.pos.y - gy;
  if (agl > 260) return;
  const s = P.point({ x: plane.pos.x + agl * 0.55, y: gy + 0.6, z: plane.pos.z - agl * 0.18 });
  if (!s) return;
  const r = clamp((9 + agl * 0.05) / s.z * P.focal, 2, 90);
  P.ctx.fillStyle = `rgba(24,16,40,${clamp(0.34 - agl / 900, 0.04, 0.34)})`;
  P.ctx.beginPath();
  P.ctx.ellipse(s.x, s.y, r, r * 0.34, plane.heading * DEG, 0, 6.29);
  P.ctx.fill();
}

// --- particles ------------------------------------------------------------------
function drawParticles(P, particles) {
  for (const pt of particles) {
    const s = P.point(pt);
    if (!s) continue;
    const r = clamp((pt.size / s.z) * P.focal, 0.8, 19);
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    P.ctx.fillStyle = `rgba(${pt.col},${a * pt.alpha})`;
    P.ctx.beginPath(); P.ctx.arc(s.x, s.y, r, 0, 6.29); P.ctx.fill();
  }
}

// --- scene entry point ------------------------------------------------------------
export function renderScene(ctx, w, h, state) {
  const P = new Projector(ctx, w, h, state.cam);
  drawSky(P, state.time);
  drawSea(P, state.time);
  drawTerrain(P);
  drawRunway(P, state.time);
  drawScatter(P, state.scatter, state.time);
  drawLighthouse(P, state.time);
  drawRings(P, state.run, state.time);
  drawGulls(P, state.time);
  drawClouds(P, state.clouds, state.time);
  if (state.camMode !== 'cockpit') {
    drawPlaneShadow(P, state.plane);
    drawParticles(P, state.particles.filter((p) => p.behind));
    drawPlane(P, state.plane, state.time);
  }
  drawParticles(P, state.particles.filter((p) => !p.behind));
  // Gentle vignette to seat the dusk light.
  const v = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  v.addColorStop(0, 'rgba(20,10,36,0)');
  v.addColorStop(1, 'rgba(20,10,36,0.34)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  return P;
}
