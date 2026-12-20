// hud.js — everything the pilot reads: objective banner, score and clock,
// mission checklist, compass strip, minimap, round flight gauges
// (airspeed, artificial horizon, altimeter, heading), fuel/hull/throttle
// bars, target arrow with range, warnings, toasts, and the title / pause /
// results screens. Big type, dark glass panels, readable at half size.

import { clamp, angleDiff, TAU } from './rng.js';
import { roundRect, drawEnvelope } from './render-world.js';
import { COCKPIT_GAUGES, star } from './aircraft.js';
import { missionProgress, headingName } from './missions.js';

const PANEL = 'rgba(9,24,38,0.74)';
const PANEL_EDGE = 'rgba(160,220,240,0.4)';
const INK = '#f4f9fc';
const DIM = '#b9d4e2';
const GOLD = '#ffc832';
const RED = '#ff5040';
const GREEN = '#5ce88a';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, game, project) {
  const { plane, mission, missions, missionIndex, score, combo, timeLeft } = game;
  if (game.state === 'title') {
    drawMinimap(ctx, game);
    drawTitle(ctx, game);
    return;
  }
  drawScorePanel(ctx, game);
  if (mission) drawObjective(ctx, mission, game);
  drawMinimap(ctx, game);
  drawChecklist(ctx, missions, missionIndex, game.state);
  drawCompassStrip(ctx, plane);
  if (game.cameraMode === 'chase') {
    drawGaugeCluster(ctx, plane);
  } else {
    for (const g of COCKPIT_GAUGES) drawGauge(ctx, g.kind, g.x, g.y, g.r, plane);
  }
  drawBars(ctx, plane, game);
  drawControlsHint(ctx, game);
  if (game.target && game.state === 'playing') drawTargetMarker(ctx, game, project);
  drawWarnings(ctx, game);
  if (game.toast && game.toastT > 0) drawToast(ctx, game);
  if (plane.crashFlash > 0) {
    ctx.fillStyle = `rgba(220,40,30,${plane.crashFlash * 0.22})`;
    ctx.fillRect(0, 0, 1280, 720);
  }
  if (game.state === 'paused') drawPaused(ctx, game);
  if (game.state === 'over' || game.state === 'win') drawResults(ctx, game);
}

function drawScorePanel(ctx, game) {
  panel(ctx, 16, 14, 258, 104);
  text(ctx, 'SCORE', 34, 38, 15, DIM, 'left', 800);
  text(ctx, game.score.toLocaleString('en-US'), 34, 68, 38, GOLD, 'left', 900);
  const t = Math.max(0, Math.ceil(game.timeLeft));
  const clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  text(ctx, 'TIME', 168, 38, 15, DIM, 'left', 800);
  text(ctx, clock, 168, 68, 34, t < 45 ? RED : INK, 'left', 900);
  if (game.combo > 1) {
    text(ctx, `COMBO ×${game.combo}`, 34, 100, 16, '#ff9a3c', 'left', 900);
  } else {
    text(ctx, 'ARCHIPELAGO AIR MAIL', 34, 100, 13, DIM, 'left', 700);
  }
}

function drawObjective(ctx, mission, game) {
  panel(ctx, 336, 14, 608, 76);
  drawEnvelope(ctx, 376, 52, 40);
  text(ctx, mission.title, 408, 36, 17, GOLD, 'left', 900);
  text(ctx, mission.brief, 408, 64, 21, INK, 'left', 800);
  const { done, total } = missionProgress(mission);
  // Progress pips on the right of the banner.
  for (let i = 0; i < total; i++) {
    const x = 920 - (total - 1 - i) * 30;
    ctx.beginPath(); ctx.arc(x, 36, 10, 0, TAU);
    ctx.fillStyle = i < done ? GREEN : 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.strokeStyle = i < done ? GREEN : PANEL_EDGE;
    ctx.lineWidth = 2; ctx.stroke();
    if (i < done) text(ctx, '✓', x, 37, 13, '#0a2a18', 'center', 900);
  }
  if (mission.timeLimit && game.missionTimeLeft !== null) {
    const left = Math.max(0, game.missionTimeLeft);
    text(ctx, `${left.toFixed(0)}s`, 920, 84, 16, left < 20 ? RED : GOLD, 'right', 900);
  }
}

const MAP = { x: 1012, y: 14, w: 252, h: 196 };
function mapXY(wx, wz) {
  // World window covering the whole archipelago.
  const u = (wx + 1900) / 3900;
  const v = 1 - (wz + 1400) / 4400;
  return { x: MAP.x + 10 + u * (MAP.w - 20), y: MAP.y + 30 + v * (MAP.h - 42) };
}

function drawMinimap(ctx, game) {
  panel(ctx, MAP.x, MAP.y, MAP.w, MAP.h);
  text(ctx, 'CHART', MAP.x + 14, MAP.y + 16, 14, DIM, 'left', 800);
  text(ctx, 'N ↑', MAP.x + MAP.w - 14, MAP.y + 16, 14, GOLD, 'right', 900);
  // Sea chart background + islands.
  ctx.fillStyle = 'rgba(24,84,120,0.85)';
  roundRect(ctx, MAP.x + 8, MAP.y + 28, MAP.w - 16, MAP.h - 38, 8);
  ctx.fill();
  for (const island of game.world.islands) {
    const p = mapXY(island.x, island.z);
    const r = island.r * (MAP.w - 20) / 3900;
    ctx.fillStyle = '#57b06a';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.82, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8d194';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.9, r * 0.72, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3f9a55';
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.74, r * 0.58, 0, 0, TAU); ctx.fill();
  }
  // Runway tick.
  const rw = mapXY(game.world.runway.x, game.world.runway.z);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(rw.x - Math.sin(game.world.runway.heading) * 9, rw.y + Math.cos(game.world.runway.heading) * 9);
  ctx.lineTo(rw.x + Math.sin(game.world.runway.heading) * 9, rw.y - Math.cos(game.world.runway.heading) * 9);
  ctx.stroke();
  // Fuel balloons as tiny red dots.
  ctx.fillStyle = '#ff6a55';
  for (const f of game.world.fuelPickups) {
    if (f.taken) continue;
    const p = mapXY(f.x, f.z);
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill();
  }
  // Objective star, pulsing.
  if (game.target) {
    const p = mapXY(game.target.x, game.target.z);
    const pulse = 8 + Math.sin(game.time * 4) * 1.6;
    ctx.fillStyle = GOLD;
    star(ctx, p.x, p.y, pulse, pulse * 0.45);
    ctx.strokeStyle = 'rgba(255,200,50,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, pulse + 5, 0, TAU); ctx.stroke();
  }
  // The plane as a heading wedge.
  const pp = mapXY(game.plane.x, game.plane.z);
  ctx.save();
  ctx.translate(pp.x, pp.y);
  ctx.rotate(game.plane.heading);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#123';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

function drawChecklist(ctx, missions, missionIndex, state) {
  if (state === 'title') return;
  panel(ctx, 16, 130, 258, 158);
  text(ctx, 'TODAY’S MAIL RUN', 32, 150, 14, DIM, 'left', 800);
  const labels = ['Ring run ×5', 'Mail drop — Karang Town', 'Land on the strip',
                  'Sunset slalom ×4', 'Bring her home'];
  labels.forEach((label, i) => {
    const y = 178 + i * 22;
    const done = i < missionIndex || state === 'win';
    const current = i === missionIndex && state !== 'win';
    ctx.beginPath(); ctx.arc(38, y, 8, 0, TAU);
    ctx.fillStyle = done ? GREEN : current ? GOLD : 'rgba(255,255,255,0.16)';
    ctx.fill();
    if (done) text(ctx, '✓', 38, y + 1, 11, '#0a2a18', 'center', 900);
    else if (current) text(ctx, '›', 38, y, 13, '#4a3200', 'center', 900);
    text(ctx, label, 56, y, 15.5, done ? DIM : current ? INK : DIM, 'left', current ? 900 : 700);
  });
}

function drawCompassStrip(ctx, plane) {
  panel(ctx, 470, 100, 340, 34, 17);
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  ctx.save();
  roundRect(ctx, 545, 100, 265, 34, 17);
  ctx.clip();
  for (let d = -60; d <= 60; d += 15) {
    const deg = Math.round((headingDeg + d) / 15) * 15;
    const offset = ((deg - headingDeg + 540) % 360) - 180;
    const x = 640 + offset * 2.25;
    const norm = ((deg % 360) + 360) % 360;
    const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
    if (label) text(ctx, label, x, 117, 16, label === 'N' ? GOLD : INK, 'center', 900);
    else {
      ctx.fillStyle = DIM;
      ctx.fillRect(x - 1, 110, 2, 14);
    }
  }
  ctx.restore();
  // Centre caret + numeric heading.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(632, 100); ctx.lineTo(648, 100); ctx.lineTo(640, 112);
  ctx.closePath(); ctx.fill();
  text(ctx, `${String(Math.round(headingDeg)).padStart(3, '0')}°`, 484, 118, 16, GOLD, 'left', 900);
}

function drawGaugeCluster(ctx, plane) {
  panel(ctx, 16, 566, 352, 140);
  drawGauge(ctx, 'speed', 76, 628, 46, plane);
  drawGauge(ctx, 'horizon', 186, 628, 50, plane);
  drawGauge(ctx, 'alt', 296, 628, 46, plane);
  text(ctx, 'KNOTS', 76, 692, 13, DIM, 'center', 800);
  text(ctx, 'ATTITUDE', 186, 692, 13, DIM, 'center', 800);
  text(ctx, 'FEET', 296, 692, 13, DIM, 'center', 800);
}

export function drawGauge(ctx, kind, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.fillStyle = '#10161e';
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  if (kind === 'horizon') {
    ctx.translate(x, y);
    ctx.rotate(-plane.roll);
    const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.15;
    ctx.fillStyle = '#3d7ab8';
    ctx.fillRect(-r * 1.4, -r * 1.4 + pitchPx, r * 2.8, r * 1.4);
    ctx.fillStyle = '#8a5f36';
    ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-r * 1.4, pitchPx - 1.5, r * 2.8, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    for (const dy of [-0.45, -0.22, 0.22, 0.45]) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.34, pitchPx + dy * r);
      ctx.lineTo(r * 0.34, pitchPx + dy * r);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    // Fixed aircraft symbol + bank pointer.
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, y); ctx.lineTo(x - r * 0.18, y);
    ctx.lineTo(x - r * 0.18, y + r * 0.16);
    ctx.moveTo(x + r * 0.55, y); ctx.lineTo(x + r * 0.18, y);
    ctx.lineTo(x + r * 0.18, y + r * 0.16);
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(x, y, 3.4, 0, TAU); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 6, y - r + 3); ctx.lineTo(x + 6, y - r + 3); ctx.lineTo(x, y - r + 13);
    ctx.closePath(); ctx.fill();
  } else {
    let value, max, label, dangerFrom = null;
    if (kind === 'speed') {
      value = plane.speed * 1.944; max = 200; label = 'KT'; dangerFrom = 0;
    } else if (kind === 'alt') {
      value = Math.max(0, plane.y * 3.281); max = 2000; label = 'FT';
    } else { // heading gyro
      value = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
      max = 360; label = headingName(plane.heading);
    }
    // Dial ticks.
    const steps = kind === 'heading' ? 12 : 10;
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI * 0.75 + (i / steps) * Math.PI * 1.5;
      const inner = i % 2 === 0 ? r * 0.74 : r * 0.82;
      ctx.strokeStyle = '#dfeaf2'; ctx.lineWidth = i % 2 === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
      ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    if (kind === 'speed') {
      // Red stall arc under 47 kt.
      ctx.strokeStyle = RED; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.84, Math.PI * 0.75, Math.PI * 0.75 + (47 / 200) * Math.PI * 1.5);
      ctx.stroke();
      ctx.strokeStyle = GREEN;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.84, Math.PI * 0.75 + (60 / 200) * Math.PI * 1.5,
              Math.PI * 0.75 + (160 / 200) * Math.PI * 1.5);
      ctx.stroke();
    }
    const frac = clamp(value / max, 0, 1);
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r * 0.18, y - Math.sin(a) * r * 0.18);
    ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.stroke();
    ctx.fillStyle = '#e8eef4';
    ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
    const shown = kind === 'alt' ? Math.round(value / 10) * 10 : Math.round(value);
    text(ctx, String(shown), x, y + r * 0.52, r * 0.34, INK, 'center', 900);
    text(ctx, label, x, y - r * 0.52, r * 0.24, DIM, 'center', 800);
    void dangerFrom;
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(200,225,240,0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
}

function bar(ctx, x, y, w, label, frac, color, valueText) {
  text(ctx, label, x, y, 14, DIM, 'left', 800);
  text(ctx, valueText, x + w, y, 15, INK, 'right', 900);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, x, y + 11, w, 15, 7); ctx.fill();
  const fillW = Math.max(0, (w - 4) * clamp(frac, 0, 1));
  if (fillW > 4) {
    ctx.fillStyle = color;
    roundRect(ctx, x + 2, y + 13, fillW, 11, 5); ctx.fill();
  }
}

function drawBars(ctx, plane, game) {
  panel(ctx, 980, 520, 284, 186);
  const fuelColor = plane.fuel < 22 ? RED : plane.fuel < 45 ? '#ffb02e' : '#57c8ff';
  const hullColor = plane.hull < 32 ? RED : plane.hull < 60 ? '#ffb02e' : GREEN;
  bar(ctx, 1000, 546, 244, '⛽ FUEL', plane.fuel / 100, fuelColor, `${Math.round(plane.fuel)}%`);
  bar(ctx, 1000, 594, 244, '🛡 HULL', plane.hull / 100, hullColor, `${Math.round(plane.hull)}%`);
  bar(ctx, 1000, 642, 244, 'THROTTLE', plane.throttle, '#ff9a3c',
      plane.boosting ? 'BOOST!' : `${Math.round(plane.throttle * 100)}%`);
  const windKt = Math.round(Math.hypot(plane.windX, plane.windZ) * 1.944);
  text(ctx, `WIND ${windKt} kt`, 1000, 688, 14, DIM, 'left', 800);
  text(ctx, plane.flaps ? 'FLAPS DOWN' : plane.grounded ? 'ON GROUND' : 'GEAR DOWN',
       1244, 688, 14, plane.flaps ? GOLD : DIM, 'right', 800);
  void game;
}

function drawControlsHint(ctx, game) {
  if (game.state === 'title') return;
  panel(ctx, 392, 676, 496, 34, 17);
  text(ctx, 'W/S throttle · ARROWS fly · SPACE boost · F flaps · X drop · C camera',
       640, 693, 15.5, INK, 'center', 700);
}

function drawTargetMarker(ctx, game, project) {
  const t = game.target;
  const ty = t.kind === 'ring' ? t.y : Math.max(t.y + 30, 46);
  const p = project(t.x, ty, t.z);
  const dist = Math.round(Math.hypot(t.x - game.plane.x, t.z - game.plane.z));
  const label = t.kind === 'ring' ? `◎ RING ${dist}m`
    : t.kind === 'drop' ? `✉ DROP ZONE ${dist}m`
    : `🛬 RUNWAY ${dist}m`;
  if (p && p.x > 60 && p.x < 1220 && p.y > 120 && p.y < 640) {
    // Bracket + range tag floating by the objective.
    const s = clamp(30 * p.s, 18, 44);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sx * s, p.y + sy * s - sy * 13);
      ctx.lineTo(p.x + sx * s, p.y + sy * s);
      ctx.lineTo(p.x + sx * s - sx * 13, p.y + sy * s);
      ctx.stroke();
    }
    panel(ctx, p.x - 84, p.y + s + 8, 168, 30, 15);
    text(ctx, label, p.x, p.y + s + 24, 16, GOLD, 'center', 900);
    return;
  }
  // Off-screen: an arrow on a ring around screen centre pointing the way.
  const bearing = Math.atan2(t.x - game.plane.x, t.z - game.plane.z);
  const rel = angleDiff(bearing, game.plane.heading);
  const ax = 640 + Math.sin(rel) * 300;
  const ay = 340 - Math.cos(rel) * 190;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(rel);
  ctx.fillStyle = GOLD;
  ctx.strokeStyle = 'rgba(80,50,0,0.7)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -26); ctx.lineTo(17, 14); ctx.lineTo(0, 5); ctx.lineTo(-17, 14);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  panel(ctx, ax - 84, ay + 26, 168, 30, 15);
  text(ctx, label, ax, ay + 42, 16, GOLD, 'center', 900);
}

function drawWarnings(ctx, game) {
  const { plane } = game;
  let warning = null;
  if (plane.stalled) warning = '⚠ STALL — NOSE DOWN, ADD POWER';
  else if (plane.fuel <= 0.5 && !plane.grounded) warning = '⛽ OUT OF FUEL — GLIDE TO LAND';
  else if (plane.fuel < 18) warning = '⛽ LOW FUEL — FIND A RED BALLOON';
  else if (plane.hull < 30) warning = '🛡 HULL CRITICAL — LAND GENTLY';
  if (!warning || game.state !== 'playing') return;
  if (Math.sin(game.time * 7) < -0.35) return; // blink
  panel(ctx, 390, 196, 500, 44, 12);
  text(ctx, warning, 640, 219, 21, RED, 'center', 900);
}

function drawToast(ctx, game) {
  const alpha = clamp(game.toastT / 0.5, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  let size = 40;
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  while (ctx.measureText(game.toast).width > 700 && size > 22) {
    size -= 2;
    ctx.font = `900 ${size}px system-ui, sans-serif`;
  }
  const w = ctx.measureText(game.toast).width + 64;
  panel(ctx, 640 - w / 2, 140, w, 58, 16);
  text(ctx, game.toast, 640, 170, size, game.toastColor || GOLD, 'center', 900);
  ctx.restore();
}

function drawTitle(ctx, game) {
  // Title card over the live archipelago; the plane idles on the strip.
  panel(ctx, 56, 120, 560, 520);
  drawEnvelope(ctx, 116, 176, 56);
  text(ctx, 'ARCHIPELAGO', 156, 162, 44, INK, 'left', 900);
  text(ctx, 'AIR MAIL', 156, 206, 44, GOLD, 'left', 900);
  text(ctx, 'Five deliveries before sunset. Rings, a mail drop,', 88, 248, 18, DIM, 'left', 600);
  text(ctx, 'a slalom and two landings — mind fuel, hull & stall.', 88, 274, 18, DIM, 'left', 600);
  const rows = [
    ['W / S', 'throttle'], ['← → or A / D', 'bank & turn'],
    ['↑ / ↓', 'pitch (stick style)'], ['SPACE', 'boost (burns fuel)'],
    ['F', 'flaps — slow & steep'], ['X', 'drop the mail sack'],
    ['C', 'chase / cockpit camera'], ['Mouse', 'steer · hold = boost'],
    ['P pause · M mute · R restart', ''],
  ];
  rows.forEach(([key, what], i) => {
    const y = 312 + i * 27;
    text(ctx, key, 88, y, 17, GOLD, 'left', 900);
    text(ctx, what, 330, y, 17, INK, 'left', 600);
  });
  const pulse = 0.75 + 0.25 * Math.sin(game.time * 3.4);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = RED;
  roundRect(ctx, 88, 566, 496, 52, 14); ctx.fill();
  text(ctx, '▶  PRESS ENTER TO FLY', 336, 593, 24, '#fff', 'center', 900);
  ctx.restore();
}

function drawPaused(ctx, game) {
  ctx.fillStyle = 'rgba(6,16,26,0.45)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 440, 252, 400, 216);
  text(ctx, '⏸ PAUSED', 640, 306, 40, INK, 'center', 900);
  text(ctx, 'P to resume · R to restart', 640, 356, 19, DIM, 'center', 700);
  text(ctx, 'W/S throttle · arrows fly · SPACE boost', 640, 392, 17, DIM, 'center', 600);
  text(ctx, 'F flaps · X drop mail · C camera · M mute', 640, 420, 17, DIM, 'center', 600);
  void game;
}

function drawResults(ctx, game) {
  const win = game.state === 'win';
  ctx.fillStyle = 'rgba(6,16,26,0.38)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 340, 108, 600, 504);
  drawEnvelope(ctx, 640, 168, 64);
  text(ctx, win ? 'MAIL RUN COMPLETE!' : 'RUN OVER', 640, 226, 42, win ? GOLD : RED, 'center', 900);
  text(ctx, game.endReason, 640, 264, 19, DIM, 'center', 700);
  // Grade medallion.
  ctx.fillStyle = win ? GOLD : '#8fa5b5';
  ctx.beginPath(); ctx.arc(640, 348, 52, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff3c4'; ctx.lineWidth = 4; ctx.stroke();
  text(ctx, game.grade, 640, 350, 62, '#4a3200', 'center', 900);
  text(ctx, 'PILOT GRADE', 640, 420, 14, DIM, 'center', 800);
  const stats = [
    ['Final score', game.score.toLocaleString('en-US')],
    ['Rings threaded', `${game.stats.rings} / 9`],
    ['Mail delivered', game.stats.delivered ? 'Yes ✉' : 'No'],
    ['Clean landings', String(game.stats.landings)],
    ['Hull remaining', `${Math.round(game.plane.hull)}%`],
    ['Time to spare', `${Math.max(0, Math.ceil(game.timeLeft))}s`],
  ];
  stats.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 392 + col * 272, y = 462 + row * 34;
    text(ctx, label, x, y, 16, DIM, 'left', 700);
    text(ctx, value, x + 232, y, 17, INK, 'right', 900);
  });
  const pulse = 0.78 + 0.22 * Math.sin(game.time * 3.4);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = RED;
  roundRect(ctx, 452, 574, 376, 50, 14); ctx.fill();
  text(ctx, '↻  PRESS R TO FLY AGAIN', 640, 600, 22, '#fff', 'center', 900);
  ctx.restore();
}
