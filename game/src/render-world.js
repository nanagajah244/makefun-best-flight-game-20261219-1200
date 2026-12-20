// render-world.js — painting the archipelago. Everything is drawn with
// canvas paths from the seeded world data: gradient sky and sun, glittering
// sea, low-poly banded islands with beaches and hills, palms, a striped
// lighthouse, a little harbour town, the home runway, sailboats, clouds,
// golden mission rings and fuel balloons. Painter's algorithm throughout:
// far things first, sorted by camera distance each frame.

import { clamp, lerp, mix, rgb, shade, hash2, TAU } from './rng.js';
import { islandHeight, groundHeight, RUNWAY } from './terrain.js';
import { camDistance } from './camera.js';

// Day progression: dayT 0 = golden afternoon, 1 = deep sunset. The whole
// palette slides warm as the mail run wears on.
function palette(dayT) {
  const P = (a, b) => mix(a, b, dayT);
  return {
    skyTop: P([58, 118, 196], [43, 52, 116]),
    skyMid: P([126, 184, 228], [196, 108, 118]),
    skyLow: P([252, 214, 150], [255, 138, 76]),
    seaFar: P([38, 110, 158], [52, 66, 122]),
    seaNear: P([24, 132, 152], [38, 84, 118]),
    glitter: P([255, 236, 180], [255, 176, 110]),
    sand: P([242, 214, 150], [232, 178, 128]),
    grassLight: P([104, 186, 92], [92, 152, 84]),
    grass: P([62, 158, 76], [54, 124, 70]),
    grassDark: P([38, 122, 62], [36, 96, 58]),
    hill: P([86, 128, 70], [78, 98, 66]),
    rock: P([128, 118, 110], [112, 96, 96]),
    cloud: P([255, 250, 240], [255, 214, 196]),
    cloudShade: P([206, 222, 240], [198, 158, 176]),
  };
}

export function drawWorld(ctx, world, cam, project, state) {
  const pal = palette(state.dayT);
  drawSky(ctx, cam, project, pal, state);
  drawSea(ctx, world, cam, project, pal, state);

  // Islands and boats share one far-to-near paint order.
  const drawables = [];
  for (const island of world.islands) {
    drawables.push({ d: camDistance(cam, island.x, 0, island.z), island });
  }
  for (const boat of world.boats) {
    drawables.push({ d: camDistance(cam, boat.x, 0, boat.z), boat });
  }
  drawables.sort((a, b) => b.d - a.d);
  for (const item of drawables) {
    if (item.d > 4200) continue;
    if (item.island) drawIsland(ctx, world, item.island, cam, project, pal, state);
    else drawBoat(ctx, item.boat, project, state);
  }

  drawClouds(ctx, world, cam, project, pal, state);
  drawFuelPickups(ctx, world, project, state);
  if (state.target) drawTarget(ctx, world, state.target, project, state, pal);
  if (state.sack) drawSack(ctx, state.sack, project);
  if (state.dropMarker) drawDropMarker(ctx, world, state.dropMarker, project, state);
}

function drawSky(ctx, cam, project, pal, state) {
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, rgb(pal.skyTop));
  g.addColorStop(0.42, rgb(pal.skyMid));
  g.addColorStop(0.68, rgb(pal.skyLow));
  g.addColorStop(1, rgb(pal.skyLow));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 720);

  // The sun sits low in the west-north-west and sinks as dayT grows.
  const sunAz = -0.25, sunEl = lerp(0.34, 0.1, state.dayT);
  const sx = cam.x + Math.sin(sunAz) * Math.cos(sunEl) * 3800;
  const sy = cam.y + Math.sin(sunEl) * 3800;
  const sz = cam.z + Math.cos(sunAz) * Math.cos(sunEl) * 3800;
  const p = project(sx, sy, sz);
  if (p) {
    const glow = ctx.createRadialGradient(p.x, p.y, 10, p.x, p.y, 340);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.18, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(p.x - 340, p.y - 340, 680, 680);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(p.x, p.y, 34, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,226,160,0.85)';
    ctx.beginPath(); ctx.arc(p.x, p.y, 46, 0, TAU); ctx.fill();
  }
  // Distant birds: tiny dark chevrons drifting over the bay.
  ctx.strokeStyle = 'rgba(40,48,72,0.75)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 7; i++) {
    const bx = cam.x + Math.sin(i * 2.4 + state.time * 0.014) * 900;
    const bz = cam.z + 700 + i * 130;
    const by = 190 + Math.sin(state.time * 0.7 + i * 1.9) * 9 + i * 7;
    const bp = project(bx, by, bz);
    if (!bp || bp.s > 1.4) continue;
    const w = 13 * bp.s, flap = Math.sin(state.time * 6 + i * 2) * 4 * bp.s;
    ctx.beginPath();
    ctx.moveTo(bp.x - w, bp.y - flap);
    ctx.quadraticCurveTo(bp.x - w * 0.4, bp.y + 3 * bp.s, bp.x, bp.y);
    ctx.quadraticCurveTo(bp.x + w * 0.4, bp.y + 3 * bp.s, bp.x + w, bp.y - flap);
    ctx.stroke();
  }
}

function drawSea(ctx, world, cam, project, pal, state) {
  // Sea fill: a quad from the far horizon line down past the bottom edge.
  const fx = Math.sin(cam.heading), fz = Math.cos(cam.heading);
  const rx = fz, rz = -fx;
  const far = 4200, wide = 4600;
  const left = project.clamped(cam.x + fx * far - rx * wide, 0, cam.z + fz * far - rz * wide);
  const right = project.clamped(cam.x + fx * far + rx * wide, 0, cam.z + fz * far + rz * wide);
  const g = ctx.createLinearGradient(0, Math.min(left.y, right.y), 0, 720);
  g.addColorStop(0, rgb(pal.seaFar));
  g.addColorStop(1, rgb(pal.seaNear));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(left.x - 200, left.y);
  ctx.lineTo(right.x + 200, right.y);
  ctx.lineTo(1480, 760);
  ctx.lineTo(-200, 760);
  ctx.closePath();
  ctx.fill();

  // Sun glitter: hash-glued sparkles on a world grid, twinkling with time.
  const cell = 54, range = 1150;
  const gx0 = Math.floor((cam.x - range) / cell), gx1 = Math.floor((cam.x + range) / cell);
  const gz0 = Math.floor((cam.z - range) / cell), gz1 = Math.floor((cam.z + range) / cell);
  ctx.lineCap = 'round';
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const h = hash2(gx, gz, world.seed);
      if (h < 0.42) continue;
      const x = gx * cell + h * 40, z = gz * cell + ((h * 7) % 1) * 40;
      const p = project(x, 0.4, z);
      if (!p || p.x < -30 || p.x > 1310 || p.y < 0 || p.y > 740) continue;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(state.time * 1.6 + h * 40));
      const alpha = clamp(1.55 - p.z / 950, 0, 0.72) * tw;
      if (alpha <= 0.02) continue;
      const len = clamp(13 * p.s, 2, 22);
      ctx.strokeStyle = rgb(pal.glitter, alpha);
      ctx.lineWidth = clamp(2.6 * p.s, 1, 3.4);
      ctx.beginPath();
      ctx.moveTo(p.x - len / 2, p.y);
      ctx.lineTo(p.x + len / 2, p.y);
      ctx.stroke();
    }
  }
}

const BANDS = [
  { frac: 1.0, key: 'sand' }, { frac: 0.92, key: 'sand' },
  { frac: 0.84, key: 'grassLight' }, { frac: 0.74, key: 'grassLight' },
  { frac: 0.64, key: 'grass' }, { frac: 0.54, key: 'grass' },
  { frac: 0.44, key: 'grassDark' }, { frac: 0.34, key: 'grassDark' },
  { frac: 0.24, key: 'grass' }, { frac: 0.14, key: 'hill' },
  { frac: 0.05, key: 'hill' }, { frac: 0.0, key: 'hill' },
];

function coastWobble(island, angle) {
  return 1 + 0.13 * Math.sin(angle * 3 + island.seedPhase) +
             0.07 * Math.sin(angle * 7 + island.seedPhase * 2);
}

function ringPoint(island, angle, frac) {
  const rr = island.r * frac * coastWobble(island, angle);
  const x = island.x + Math.sin(angle) * rr;
  const z = island.z + Math.cos(angle) * rr;
  return { x, z, y: Math.max(islandHeight(island, x, z), frac >= 1 ? 0.4 : 1) };
}

function drawIsland(ctx, world, island, cam, project, pal, state) {
  const distC = camDistance(cam, island.x, 0, island.z);
  const segs = distC > 1700 ? 28 : 52;
  // Foam collar where surf meets sand.
  ctx.beginPath();
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * TAU;
    const pt = ringPoint(island, a, 1.045);
    const p = project.clamped(pt.x, 0.5, pt.z);
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(240,252,250,0.5)';
  ctx.fill();

  // Banded low-poly dome: quads between concentric rings, shaded by how
  // each facet faces the western sun.
  for (let b = 0; b < BANDS.length - 1; b++) {
    const outer = BANDS[b], inner = BANDS[b + 1];
    let base = pal[outer.key];
    if (island.kind === 'rock' && b >= 3) base = pal.rock;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU, a1 = ((i + 1) / segs) * TAU;
      const o0 = ringPoint(island, a0, outer.frac);
      const o1 = ringPoint(island, a1, outer.frac);
      const i1 = ringPoint(island, a1, inner.frac);
      const i0 = ringPoint(island, a0, inner.frac);
      // Flatten the runway plateau into the dome on Palm Home.
      const jitter = (pt, a) => groundHeight(world, pt.x, pt.z) +
        (outer.frac >= 1 ? 0.4 : Math.sin(a * 7 + b * 3.1 + island.seedPhase) * 2.4);
      o0.y = jitter(o0, a0); o1.y = jitter(o1, a1);
      i1.y = jitter(i1, a1); i0.y = jitter(i0, a0);
      const p0 = project.clamped(o0.x, o0.y, o0.z);
      const p1 = project.clamped(o1.x, o1.y, o1.z);
      const p2 = project.clamped(i1.x, i1.y, i1.z);
      const p3 = project.clamped(i0.x, i0.y, i0.z);
      const facing = (0.84 + 0.28 * Math.cos((a0 + a1) / 2 + 0.35)) *
        (0.93 + hash2(i, b * 31 + island.index, world.seed) * 0.14);
      ctx.fillStyle = rgb(shade(base, facing));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.closePath(); ctx.fill();
    }
  }

  if (island.kind === 'home') drawRunway(ctx, project, state);
  // Dressing, far to near within the island.
  const items = [];
  for (const palm of island.palms) items.push({ d: camDistance(cam, palm.x, 0, palm.z), palm });
  for (const rock of island.rocks) items.push({ d: camDistance(cam, rock.x, 0, rock.z), rock });
  for (const house of [...island.houses, ...island.huts]) {
    items.push({ d: camDistance(cam, house.x, 0, house.z), house });
  }
  if (island.lighthouse) {
    items.push({ d: camDistance(cam, island.lighthouse.x, 0, island.lighthouse.z), lighthouse: island.lighthouse });
  }
  items.sort((a, b) => b.d - a.d);
  for (const item of items) {
    if (item.d > 2100) continue;
    if (item.palm && item.d > 1500) continue;
    if (item.palm) drawPalm(ctx, world, item.palm, project, state);
    else if (item.rock) drawRock(ctx, item.rock, project);
    else if (item.house) drawHouse(ctx, world, item.house, project, state);
    else if (item.lighthouse) drawLighthouse(ctx, world, item.lighthouse, project, state);
  }
}

function drawRunway(ctx, project, state) {
  const { x, z, heading, length, width, elevation } = RUNWAY;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = fz, rz = -fx;
  const corner = (along, across, y = elevation + 0.35) => project.clamped(
    x + fx * along + rx * across, y, z + fz * along + rz * across);
  // Apron + strip.
  ctx.fillStyle = '#8d8578';
  poly(ctx, [corner(-length / 2 - 14, -width / 2 - 8), corner(-length / 2 - 14, width / 2 + 8),
             corner(length / 2 + 14, width / 2 + 8), corner(length / 2 + 14, -width / 2 - 8)]);
  ctx.fillStyle = '#3c4148';
  poly(ctx, [corner(-length / 2, -width / 2), corner(-length / 2, width / 2),
             corner(length / 2, width / 2), corner(length / 2, -width / 2)]);
  // Edge lines, threshold bars and centreline dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    const a = corner(-length / 2, side * (width / 2 - 1.6));
    const b = corner(length / 2, side * (width / 2 - 1.6));
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = -2; i <= 2; i++) {
    poly(ctx, [corner(-length / 2 + 4, i * 6 - 1.8), corner(-length / 2 + 4, i * 6 + 1.8),
               corner(-length / 2 + 26, i * 6 + 1.8), corner(-length / 2 + 26, i * 6 - 1.8)]);
    poly(ctx, [corner(length / 2 - 26, i * 6 - 1.8), corner(length / 2 - 26, i * 6 + 1.8),
               corner(length / 2 - 4, i * 6 + 1.8), corner(length / 2 - 4, i * 6 - 1.8)]);
  }
  for (let along = -length / 2 + 44; along < length / 2 - 40; along += 42) {
    poly(ctx, [corner(along, -1.3), corner(along, 1.3),
               corner(along + 20, 1.3), corner(along + 20, -1.3)]);
  }
  // Runway edge lights, amber and blinking in sequence.
  for (let along = -length / 2; along <= length / 2; along += 52) {
    for (const side of [-1, 1]) {
      const p = project(x + fx * along + rx * side * (width / 2 + 3),
                        elevation + 1.6, z + fz * along + rz * side * (width / 2 + 3));
      if (!p) continue;
      const blink = 0.55 + 0.45 * Math.sin(state.time * 3 - along * 0.05);
      ctx.fillStyle = `rgba(255,190,80,${blink})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(3.4 * p.s, 1.6, 5), 0, TAU); ctx.fill();
    }
  }
  // Hangar + windsock beside the strip.
  drawHangar(ctx, project, x + rx * 58, z + rz * 58, heading);
  const sockBase = project(x - rx * 40, elevation, z - rz * 40);
  const sockTop = project(x - rx * 40, elevation + 15, z - rz * 40);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#e8e4da'; ctx.lineWidth = Math.max(2, 2.4 * sockTop.s);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const wave = Math.sin(state.time * 5) * 3 * sockTop.s;
    ctx.fillStyle = '#ff7a3c';
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + 34 * sockTop.s, sockTop.y + 4 * sockTop.s + wave);
    ctx.lineTo(sockTop.x, sockTop.y + 9 * sockTop.s);
    ctx.closePath(); ctx.fill();
  }
}

function drawHangar(ctx, project, x, z, heading) {
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = fz, rz = -fx;
  const pt = (along, across, y) => project.clamped(
    x + fx * along + rx * across, y, z + fz * along + rz * across);
  const base = RUNWAY.elevation;
  // Arched roof hangar in faded teal with a white door.
  ctx.fillStyle = '#2e7d86';
  poly(ctx, [pt(-34, -20, base), pt(-34, 20, base), pt(-34, 20, base + 17),
             pt(-34, 8, base + 25), pt(-34, -8, base + 25), pt(-34, -20, base + 17)]);
  ctx.fillStyle = '#35919c';
  poly(ctx, [pt(-34, 8, base + 25), pt(34, 8, base + 25), pt(34, 20, base + 17), pt(-34, 20, base + 17)]);
  ctx.fillStyle = '#f2ede0';
  poly(ctx, [pt(-34.5, -13, base), pt(-34.5, 13, base), pt(-34.5, 13, base + 15),
             pt(-34.5, 0, base + 21), pt(-34.5, -13, base + 15)]);
  ctx.strokeStyle = 'rgba(60,70,80,0.6)'; ctx.lineWidth = 2;
  for (const across of [-7, 0, 7]) {
    const a = pt(-34.6, across, base), b = pt(-34.6, across, base + 17);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

function drawPalm(ctx, world, palm, project, state) {
  const ground = groundHeight(world, palm.x, palm.z);
  const h = 15 * palm.s;
  const sway = Math.sin(state.time * 1.3 + palm.phase) * 0.7;
  const base = project(palm.x, ground, palm.z);
  const top = project(palm.x + palm.lean * 6 + sway, ground + h, palm.z + palm.lean * 3);
  if (!base || !top) return;
  const s = top.s;
  ctx.strokeStyle = '#7a5a38';
  ctx.lineWidth = clamp(3.2 * s, 1, 5);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.quadraticCurveTo((base.x + top.x) / 2 + palm.lean * 8 * s, (base.y + top.y) / 2, top.x, top.y);
  ctx.stroke();
  // Fronds: drooping arcs radiating from the crown.
  ctx.strokeStyle = '#2e8b4f';
  ctx.lineWidth = clamp(2.6 * s, 1, 4);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + palm.phase;
    const len = 13 * palm.s * s;
    const ex = top.x + Math.cos(a) * len;
    const ey = top.y + Math.sin(a) * len * 0.32 + len * 0.34;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + Math.cos(a) * len * 0.6, top.y - len * 0.28, ex, ey);
    ctx.stroke();
  }
  ctx.fillStyle = '#5d4426';
  ctx.beginPath(); ctx.arc(top.x, top.y + 2 * s, clamp(2.6 * s, 1, 4), 0, TAU); ctx.fill();
}

const WALLS = ['#fdf3e0', '#ffe3c2', '#d8ecf5', '#f9d5d3', '#e6f2d8'];
const ROOFS = ['#c2503c', '#a83e32', '#2e7d86', '#7a4a8c'];

function drawHouse(ctx, world, house, project, state) {
  const ground = groundHeight(world, house.x, house.z);
  const fx = Math.sin(house.rot), fz = Math.cos(house.rot);
  const rx = fz, rz = -fx;
  const pt = (along, across, y) => project.clamped(
    house.x + fx * along + rx * across, ground + y, house.z + fz * along + rz * across);
  const w = house.w / 2, d = house.d / 2, h = house.h;
  // Two visible walls + prism roof; windows glow warmer as dusk falls.
  ctx.fillStyle = shadeHex(WALLS[house.wall], 0.82);
  poly(ctx, [pt(-d, w, 0), pt(d, w, 0), pt(d, w, h), pt(-d, w, h)]);
  ctx.fillStyle = WALLS[house.wall];
  poly(ctx, [pt(d, -w, 0), pt(d, w, 0), pt(d, w, h), pt(d, -w, h)]);
  ctx.fillStyle = ROOFS[house.roof];
  poly(ctx, [pt(-d - 1.5, -w - 1.5, h), pt(d + 1.5, -w - 1.5, h),
             pt(d + 1.5, 0, h + h * 0.55), pt(-d - 1.5, 0, h + h * 0.55)]);
  ctx.fillStyle = shadeHex(ROOFS[house.roof], 0.8);
  poly(ctx, [pt(d + 1.5, -w - 1.5, h), pt(d + 1.5, w + 1.5, h),
             pt(d + 1.5, 0, h + h * 0.55)]);
  const win = pt(d + 0.2, 0, h * 0.55);
  if (win.s > 0.25) {
    ctx.fillStyle = state.dayT > 0.45 ? '#ffd97a' : '#9fc6d8';
    const ws = clamp(3.4 * win.s, 2, 7);
    ctx.fillRect(win.x - ws / 2, win.y - ws / 2, ws, ws);
  }
}

function drawLighthouse(ctx, world, lh, project, state) {
  const ground = groundHeight(world, lh.x, lh.z);
  const height = 64;
  const bands = 6;
  for (let i = 0; i < bands; i++) {
    const y0 = ground + (height * i) / bands;
    const y1 = ground + (height * (i + 1)) / bands;
    const r0 = lerp(9, 5.5, i / bands), r1 = lerp(9, 5.5, (i + 1) / bands);
    const a = project(lh.x - r0, y0, lh.z), b = project(lh.x + r0, y0, lh.z);
    const c = project(lh.x + r1, y1, lh.z), d = project(lh.x - r1, y1, lh.z);
    if (!a || !b || !c || !d) return;
    ctx.fillStyle = i % 2 ? '#f4efe4' : '#d8402e';
    poly(ctx, [a, b, c, d]);
  }
  const top = project(lh.x, ground + height, lh.z);
  if (!top) return;
  const s = top.s;
  // Lamp room, cap and the rotating beam.
  ctx.fillStyle = '#2c3440';
  ctx.fillRect(top.x - 7 * s, top.y - 11 * s, 14 * s, 11 * s);
  ctx.fillStyle = '#ffd97a';
  ctx.fillRect(top.x - 4.5 * s, top.y - 9 * s, 9 * s, 7 * s);
  ctx.fillStyle = '#d8402e';
  ctx.beginPath();
  ctx.moveTo(top.x - 9 * s, top.y - 11 * s);
  ctx.lineTo(top.x, top.y - 20 * s);
  ctx.lineTo(top.x + 9 * s, top.y - 11 * s);
  ctx.closePath(); ctx.fill();
  const beamA = state.time * 0.55;
  const beamEnd = project(lh.x + Math.sin(beamA) * 520, ground + height - 26,
                          lh.z + Math.cos(beamA) * 520);
  if (beamEnd) {
    const grad = ctx.createLinearGradient(top.x, top.y - 6 * s, beamEnd.x, beamEnd.y);
    grad.addColorStop(0, 'rgba(255,236,170,0.5)');
    grad.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - 9 * s);
    ctx.lineTo(beamEnd.x, beamEnd.y - 34 * beamEnd.s);
    ctx.lineTo(beamEnd.x, beamEnd.y + 34 * beamEnd.s);
    ctx.lineTo(top.x, top.y - 3 * s);
    ctx.closePath(); ctx.fill();
  }
}

function drawRock(ctx, rock, project) {
  const p = project(rock.x, 2, rock.z);
  if (!p) return;
  const s = p.s * rock.s;
  ctx.fillStyle = '#8a7f74';
  ctx.beginPath();
  ctx.moveTo(p.x - 14 * s, p.y);
  ctx.lineTo(p.x - 6 * s, p.y - 11 * s);
  ctx.lineTo(p.x + 5 * s, p.y - 14 * s);
  ctx.lineTo(p.x + 15 * s, p.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 2 * s, 17 * s, 3.4 * s, 0, 0, TAU); ctx.fill();
}

function drawBoat(ctx, boat, project, state) {
  const bob = Math.sin(state.time * 1.4 + boat.x * 0.01) * 0.7;
  const p = project(boat.x, bob, boat.z);
  if (!p || p.s < 0.12) return;
  const s = p.s;
  const flip = Math.sin(boat.heading) >= 0 ? 1 : -1;
  // Hull, mast and two sails; wake trailing behind.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = Math.max(1, 2 * s);
  ctx.beginPath();
  ctx.moveTo(p.x - flip * 16 * s, p.y + 3 * s);
  ctx.lineTo(p.x - flip * 58 * s, p.y + 7 * s);
  ctx.stroke();
  ctx.fillStyle = boat.hue > 0.5 ? '#b84a34' : '#2e6d8c';
  ctx.beginPath();
  ctx.moveTo(p.x - 17 * s, p.y);
  ctx.lineTo(p.x + 18 * s, p.y);
  ctx.lineTo(p.x + 11 * s, p.y + 6 * s);
  ctx.lineTo(p.x - 10 * s, p.y + 6 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6b4a2c';
  ctx.lineWidth = Math.max(1, 2.2 * s);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 30 * s); ctx.stroke();
  ctx.fillStyle = '#fdf6e6';
  ctx.beginPath();
  ctx.moveTo(p.x + flip * 2 * s, p.y - 29 * s);
  ctx.lineTo(p.x + flip * 17 * s, p.y - 3 * s);
  ctx.lineTo(p.x + flip * 2 * s, p.y - 3 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e2c2';
  ctx.beginPath();
  ctx.moveTo(p.x - flip * 2 * s, p.y - 26 * s);
  ctx.lineTo(p.x - flip * 12 * s, p.y - 3 * s);
  ctx.lineTo(p.x - flip * 2 * s, p.y - 3 * s);
  ctx.closePath(); ctx.fill();
}

function drawClouds(ctx, world, cam, project, pal, state) {
  const sorted = world.clouds
    .map((c) => ({ c, d: camDistance(cam, c.x, c.y, c.z) }))
    .sort((a, b) => b.d - a.d);
  for (const { c, d } of sorted) {
    if (d > 3800 || d < 430) continue;
    const drift = (state.time * 4 + c.phase * 40) % 200;
    const p = project(c.x + drift, c.y, c.z);
    if (!p || p.x < -260 || p.x > 1540 || p.y < -120 || p.y > 640) continue;
    const s = Math.min(p.s * c.size, 150);
    const alpha = clamp(1.05 - d / 3400, 0.2, 0.8);
    for (let i = 0; i < c.puffs; i++) {
      const off = (i - (c.puffs - 1) / 2) * s * 0.52;
      const r = s * (0.34 + 0.16 * Math.sin(c.phase + i * 2.1) ** 2);
      ctx.fillStyle = rgb(pal.cloudShade, alpha * 0.85);
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + r * 0.34, r * 1.25, r * 0.62, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgb(pal.cloud, alpha);
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y, r * 1.25, r * 0.66, 0, 0, TAU);
      ctx.fill();
    }
  }
}

function drawFuelPickups(ctx, world, project, state) {
  for (const f of world.fuelPickups) {
    if (f.taken) continue;
    const bobY = f.y + Math.sin(state.time * 1.5 + f.phase) * 3;
    const p = project(f.x, bobY, f.z);
    if (!p || p.s < 0.1) continue;
    const s = p.s;
    // Striped balloon, ropes, red jerrycan with a white F.
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#f4efe4' : '#e2483a';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 26 * s, (13 - Math.abs(i - 2) * 1.6) * s, 15 * s, 0, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(70,55,40,0.85)';
    ctx.lineWidth = Math.max(1, 1.6 * s);
    ctx.beginPath();
    ctx.moveTo(p.x - 8 * s, p.y - 14 * s); ctx.lineTo(p.x - 5 * s, p.y + 2 * s);
    ctx.moveTo(p.x + 8 * s, p.y - 14 * s); ctx.lineTo(p.x + 5 * s, p.y + 2 * s);
    ctx.stroke();
    ctx.fillStyle = '#c22e22';
    roundRect(ctx, p.x - 7 * s, p.y + 2 * s, 14 * s, 16 * s, 2.5 * s);
    ctx.fill();
    if (s > 0.4) {
      ctx.fillStyle = '#fff';
      ctx.font = `900 ${Math.round(13 * s)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('F', p.x, p.y + 10.5 * s);
    }
  }
}

// The current objective in the world: a glowing ring to thread, a beacon
// column over the drop zone, or approach chevrons over the runway.
function drawTarget(ctx, world, target, project, state, pal) {
  if (target.kind === 'ring') {
    const rx = Math.cos(target.heading), rz = -Math.sin(target.heading);
    const pulse = 1 + Math.sin(state.time * 3.2) * 0.035;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU;
      const x = target.x + rx * Math.cos(a) * target.radius * pulse;
      const y = target.y + Math.sin(a) * target.radius * pulse;
      const z = target.z + rz * Math.cos(a) * target.radius * pulse;
      pts.push(project(x, y, z));
    }
    if (pts.some((p) => !p)) return;
    const centre = project(target.x, target.y, target.z);
    const width = clamp(7 * centre.s, 3, 15);
    // Halo, rim, inner glow.
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,205,80,0.13)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,170,40,0.45)';
    ctx.lineWidth = width * 2.6;
    ctx.stroke();
    ctx.strokeStyle = '#ffc832';
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = width * 0.38;
    ctx.stroke();
    // Rotating chevrons on the rim point the way through.
    ctx.fillStyle = '#ff8c2e';
    for (let i = 0; i < 4; i++) {
      const a = state.time * 0.9 + (i * TAU) / 4;
      const x = target.x + rx * Math.cos(a) * target.radius;
      const y = target.y + Math.sin(a) * target.radius;
      const z = target.z + rz * Math.cos(a) * target.radius;
      const p = project(x, y, z);
      if (!p) continue;
      const cs = clamp(11 * p.s, 4, 16);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - cs);
      ctx.lineTo(p.x + cs * 0.8, p.y + cs * 0.6);
      ctx.lineTo(p.x - cs * 0.8, p.y + cs * 0.6);
      ctx.closePath(); ctx.fill();
    }
    return;
  }

  if (target.kind === 'drop') {
    const ground = groundHeight(world, target.x, target.z);
    // Pulsing target circles on the green + a translucent beacon column.
    for (let ringI = 0; ringI < 3; ringI++) {
      const rr = target.radius * (0.38 + ringI * 0.31) *
                 (1 + Math.sin(state.time * 2.6 - ringI) * 0.03);
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * TAU;
        const x = target.x + Math.sin(a) * rr;
        const z = target.z + Math.cos(a) * rr;
        const p = project.clamped(x, groundHeight(world, x, z) + 1.2, z);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.strokeStyle = ringI === 1 ? 'rgba(255,255,255,0.95)' : 'rgba(255,140,46,0.95)';
      ctx.lineWidth = 5;
      ctx.stroke();
    }
    const base = project(target.x, ground, target.z);
    const top = project(target.x, ground + 260, target.z);
    if (base && top) {
      const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
      grad.addColorStop(0, 'rgba(255,180,70,0)');
      grad.addColorStop(1, 'rgba(255,180,70,0.34)');
      ctx.fillStyle = grad;
      const bw = clamp(46 * base.s, 8, 90);
      ctx.fillRect(base.x - bw / 2, top.y, bw, base.y - top.y);
      // Bouncing mail icon at the top of the beacon.
      const bounce = Math.abs(Math.sin(state.time * 2.4)) * 14;
      drawEnvelope(ctx, top.x, top.y - 26 - bounce, clamp(30 * top.s, 16, 34));
    }
    return;
  }

  if (target.kind === 'land') {
    // Approach chevrons floating down the glide path to the threshold.
    const fx = Math.sin(target.heading), fz = Math.cos(target.heading);
    for (let i = 0; i < 4; i++) {
      const back = 150 + i * 130;
      const x = target.x - fx * (RUNWAY.length / 2 + back) + fx * 60;
      const z = target.z - fz * (RUNWAY.length / 2 + back) + fz * 60;
      const y = RUNWAY.elevation + 16 + i * 21;
      const p = project(x, y, z);
      if (!p) continue;
      const s = clamp(17 * p.s, 5, 24);
      const alpha = 0.45 + 0.55 * Math.abs(Math.sin(state.time * 2.2 - i * 0.7));
      ctx.strokeStyle = `rgba(120,255,170,${alpha})`;
      ctx.lineWidth = clamp(5 * p.s, 2, 7);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - s * 0.55);
      ctx.lineTo(p.x, p.y + s * 0.45);
      ctx.lineTo(p.x + s, p.y - s * 0.55);
      ctx.stroke();
    }
  }
}

export function drawEnvelope(ctx, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#fff8ea';
  roundRect(ctx, -size / 2, -size * 0.34, size, size * 0.68, size * 0.1);
  ctx.fill();
  ctx.strokeStyle = '#d8402e';
  ctx.lineWidth = Math.max(2, size * 0.09);
  ctx.beginPath();
  ctx.moveTo(-size / 2, -size * 0.3);
  ctx.lineTo(0, size * 0.14);
  ctx.lineTo(size / 2, -size * 0.3);
  ctx.stroke();
  ctx.fillStyle = '#d8402e';
  ctx.beginPath(); ctx.arc(size * 0.34, -size * 0.16, size * 0.11, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawSack(ctx, sack, project) {
  const p = project(sack.x, sack.y, sack.z);
  if (!p) return;
  const s = p.s;
  // Parachute canopy + mail sack swinging beneath.
  ctx.fillStyle = '#e2483a';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 16 * s, 17 * s, 8 * s, 0, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = '#f4efe4';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y - 16 * s, 8 * s, 8 * s, 0, Math.PI, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,40,0.8)';
  ctx.lineWidth = Math.max(1, 1.5 * s);
  ctx.beginPath();
  ctx.moveTo(p.x - 16 * s, p.y - 15 * s); ctx.lineTo(p.x - 4 * s, p.y + 2 * s);
  ctx.moveTo(p.x + 16 * s, p.y - 15 * s); ctx.lineTo(p.x + 4 * s, p.y + 2 * s);
  ctx.stroke();
  ctx.fillStyle = '#b98a52';
  roundRect(ctx, p.x - 7 * s, p.y + 2 * s, 14 * s, 15 * s, 3 * s);
  ctx.fill();
  drawEnvelope(ctx, p.x, p.y + 9.5 * s, 11 * s);
}

function drawDropMarker(ctx, world, marker, project, state) {
  const ground = groundHeight(world, marker.x, marker.z);
  const p = project(marker.x, ground + 1.5, marker.z);
  if (!p) return;
  const s = clamp(p.s, 0.3, 2.2);
  const pulse = 1 + Math.sin(state.time * 5) * 0.12;
  ctx.strokeStyle = marker.onTarget ? '#7dff9a' : 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, 30 * s * pulse, 11 * s * pulse, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x - 12 * s, p.y); ctx.lineTo(p.x + 12 * s, p.y);
  ctx.moveTo(p.x, p.y - 7 * s); ctx.lineTo(p.x, p.y + 7 * s);
  ctx.stroke();
}

export function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
  const b = clamp(Math.round((n & 255) * f), 0, 255);
  return `rgb(${r},${g},${b})`;
}
