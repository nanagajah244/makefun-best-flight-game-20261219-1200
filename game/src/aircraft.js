// aircraft.js — the mail plane herself, drawn in screen space. Chase view
// shows her from behind-above: cream fuselage with a red cheatline, teal
// wings with roundels, mail sacks slung under each wing, a blurred
// propeller disc and a banking silhouette that answers every roll input.
// Cockpit view draws the nose, coaming and instrument panel instead.
// Her shadow is projected onto the terrain so height reads at a glance.

import { clamp, TAU } from './rng.js';
import { groundHeight } from './terrain.js';
import { roundRect } from './render-world.js';

const CREAM = '#fdf3dc';
const CREAM_SHADE = '#ecd9ae';
const RED = '#d8402e';
const TEAL = '#1f7a8c';
const TEAL_DARK = '#155e6e';
const INK = '#26303c';

// Soft shadow blob on the ground/water beneath the plane.
export function drawPlaneShadow(ctx, world, plane, project) {
  const ground = groundHeight(world, plane.x, plane.z);
  const p = project(plane.x, ground + 0.8, plane.z);
  if (!p) return;
  const heightAbove = clamp(plane.y - ground, 0, 320);
  const alpha = clamp(0.42 - heightAbove / 700, 0.06, 0.42);
  const rx = clamp(46 * p.s * (1 + heightAbove / 260), 8, 130);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-plane.roll * 0.4);
  ctx.fillStyle = `rgba(16,34,44,${alpha})`;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, rx * 0.3, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, rx * 0.16, rx * 0.34, rx * 0.42, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

// Wingtip vapour trails when pulling hard or boosting.
export function drawTrails(ctx, plane, trailL, trailR, project) {
  for (const trail of [trailL, trailR]) {
    if (trail.length < 2) continue;
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = project(trail[i - 1].x, trail[i - 1].y, trail[i - 1].z);
      const b = project(trail[i].x, trail[i].y, trail[i].z);
      if (!a || !b) continue;
      const fade = i / trail.length;
      ctx.strokeStyle = `rgba(255,252,246,${fade * 0.4})`;
      ctx.lineWidth = 1 + fade * 5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
}

export function drawChasePlane(ctx, plane, time) {
  const bob = Math.sin(time * 2.1) * 2.2;
  const cx = 640 + plane.roll * 26;
  const cy = 512 + bob - plane.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.88);
  const squash = 1 - Math.abs(plane.pitch) * 0.12;
  ctx.scale(1, squash);

  // Boost flames licking from the exhausts.
  if (plane.boosting) {
    for (const side of [-1, 1]) {
      const flick = 26 + Math.random() * 30;
      const grad = ctx.createLinearGradient(side * 34, 34, side * 40, 34 + flick + 40);
      grad.addColorStop(0, 'rgba(140,220,255,0.9)');
      grad.addColorStop(0.4, 'rgba(255,170,60,0.75)');
      grad.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * 26, 30);
      ctx.lineTo(side * 44, 30);
      ctx.lineTo(side * 36, 40 + flick + 38);
      ctx.closePath(); ctx.fill();
    }
  }

  // Main wing (behind fuselage root), slight dihedral, teal with cream tips.
  wing(ctx, -1); wing(ctx, 1);
  // Tailplane.
  ctx.fillStyle = TEAL_DARK;
  ctx.beginPath();
  ctx.moveTo(-96, 96); ctx.lineTo(-30, 82); ctx.lineTo(30, 82); ctx.lineTo(96, 96);
  ctx.lineTo(88, 112); ctx.lineTo(-88, 112);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = RED;
  ctx.fillRect(-96, 96, 16, 13); ctx.fillRect(80, 96, 16, 13);

  // Fuselage: a tapered teardrop from nose (top) to tail (bottom, nearest).
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, CREAM_SHADE);
  body.addColorStop(0.38, CREAM);
  body.addColorStop(0.62, '#fffaf0');
  body.addColorStop(1, CREAM_SHADE);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -138);
  ctx.bezierCurveTo(30, -128, 42, -86, 44, -38);
  ctx.bezierCurveTo(45, 18, 38, 66, 26, 100);
  ctx.bezierCurveTo(18, 120, -18, 120, -26, 100);
  ctx.bezierCurveTo(-38, 66, -45, 18, -44, -38);
  ctx.bezierCurveTo(-42, -86, -30, -128, 0, -138);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,70,40,0.35)';
  ctx.lineWidth = 2; ctx.stroke();

  // Red cheatline running the length of the spine.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-7, -128);
  ctx.bezierCurveTo(-9, -60, -8, 40, -5, 104);
  ctx.lineTo(5, 104);
  ctx.bezierCurveTo(8, 40, 9, -60, 7, -128);
  ctx.bezierCurveTo(3, -134, -3, -134, -7, -128);
  ctx.closePath(); ctx.fill();

  // Engine cowling + air intakes at the nose.
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.ellipse(0, -118, 30, 27, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = TEAL_DARK;
  ctx.beginPath(); ctx.ellipse(-17, -108, 8, 6, 0.4, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(17, -108, 8, 6, -0.4, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f4c542';
  ctx.beginPath(); ctx.arc(0, -126, 7, 0, TAU); ctx.fill();

  // Propeller: translucent blur disc + two ghost blades + spinner.
  const propR = 86;
  const disc = ctx.createRadialGradient(0, -126, 8, 0, -126, propR);
  disc.addColorStop(0, 'rgba(60,52,44,0.05)');
  disc.addColorStop(0.75, 'rgba(60,52,44,0.16)');
  disc.addColorStop(0.97, 'rgba(60,52,44,0.34)');
  disc.addColorStop(1, 'rgba(60,52,44,0)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.ellipse(0, -126, propR, propR * 0.44, 0, 0, TAU); ctx.fill();
  ctx.save();
  ctx.translate(0, -126);
  ctx.scale(1, 0.44);
  ctx.rotate(plane.propAngle);
  ctx.fillStyle = 'rgba(74,56,38,0.55)';
  for (const dir of [0, Math.PI]) {
    ctx.save(); ctx.rotate(dir);
    ctx.beginPath();
    ctx.ellipse(propR * 0.52, 0, propR * 0.5, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(244,197,66,0.8)';
    ctx.beginPath(); ctx.ellipse(propR * 0.93, 0, propR * 0.09, 6.4, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(74,56,38,0.55)';
  }
  ctx.restore();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.ellipse(0, -126, 10, 8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-3, -129, 3.4, 2.4, -0.5, 0, TAU); ctx.fill();

  // Canopy: tinted glass with a sky reflection streak and frame bars.
  const glass = ctx.createLinearGradient(-24, -84, 24, -30);
  glass.addColorStop(0, '#bfe6f2');
  glass.addColorStop(0.45, '#5d94ad');
  glass.addColorStop(1, '#33566b');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -88);
  ctx.bezierCurveTo(22, -84, 27, -58, 25, -34);
  ctx.bezierCurveTo(23, -16, -23, -16, -25, -34);
  ctx.bezierCurveTo(-27, -58, -22, -84, 0, -88);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = TEAL_DARK; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-14, -76); ctx.quadraticCurveTo(-19, -52, -13, -34); ctx.stroke();
  ctx.strokeStyle = TEAL_DARK; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -88); ctx.lineTo(0, -18); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-25, -52); ctx.quadraticCurveTo(0, -44, 25, -52); ctx.stroke();
  // Pilot's helmet just visible inside.
  ctx.fillStyle = '#8a5a34';
  ctx.beginPath(); ctx.arc(0, -44, 10, Math.PI, TAU); ctx.fill();
  ctx.fillStyle = '#f4c542';
  ctx.fillRect(-10, -46, 20, 4);

  // Registration + mail markings on the rear fuselage.
  ctx.fillStyle = INK;
  ctx.font = '900 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('PK-MAIL', 0, 52);
  ctx.fillStyle = RED;
  ctx.font = '900 12px system-ui, sans-serif';
  ctx.fillText('★ AIR MAIL ★', 0, 72);

  // Vertical fin rising toward the camera, red with a white star.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(-5, 66);
  ctx.bezierCurveTo(-4, 96, -3, 118, 0, 134);
  ctx.bezierCurveTo(3, 118, 4, 96, 5, 66);
  ctx.bezierCurveTo(2, 60, -2, 60, -5, 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff';
  star(ctx, 0, 104, 9, 4);

  // Fixed landing gear: struts, spats and wheels peeking below the wing.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 30, 6); ctx.lineTo(side * 52, 44);
    ctx.stroke();
    ctx.fillStyle = TEAL;
    ctx.beginPath(); ctx.ellipse(side * 54, 46, 13, 19, side * 0.16, 0, TAU); ctx.fill();
    ctx.fillStyle = '#23272e';
    ctx.beginPath(); ctx.ellipse(side * 54, 60, 10, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#cfd6dd';
    ctx.beginPath(); ctx.arc(side * 54, 60, 4, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function wing(ctx, side) {
  // One wing half: tapered, teal top, cream tip, roundel, aileron line,
  // navigation light and a slung mail sack.
  ctx.save();
  ctx.scale(side, 1);
  const grad = ctx.createLinearGradient(30, 0, 238, 0);
  grad.addColorStop(0, TEAL);
  grad.addColorStop(0.78, '#2a93a8');
  grad.addColorStop(0.9, CREAM);
  grad.addColorStop(1, CREAM_SHADE);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(26, -34);
  ctx.lineTo(226, -16);
  ctx.quadraticCurveTo(244, -12, 242, 2);
  ctx.quadraticCurveTo(240, 16, 220, 18);
  ctx.lineTo(30, 30);
  ctx.quadraticCurveTo(20, -2, 26, -34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,50,60,0.45)';
  ctx.lineWidth = 2; ctx.stroke();
  // Red tip band + aileron hinge line.
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(196, -19); ctx.lineTo(214, -17); ctx.lineTo(212, 18); ctx.lineTo(194, 19);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,50,60,0.5)';
  ctx.beginPath(); ctx.moveTo(120, 22); ctx.lineTo(218, 12); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(120, 22); ctx.lineTo(122, 4); ctx.stroke();
  // Roundel.
  ctx.fillStyle = '#fdf3dc';
  ctx.beginPath(); ctx.ellipse(158, -1, 24, 15, 0.03, 0, TAU); ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.ellipse(158, -1, 16, 10, 0.03, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff';
  star(ctx, 158, -1, 8, 3.4);
  // Mail sack slung under the wing.
  ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(84, 22); ctx.lineTo(78, 40);
  ctx.moveTo(104, 21); ctx.lineTo(98, 40);
  ctx.stroke();
  ctx.fillStyle = '#b98a52';
  roundRect(ctx, 66, 40, 44, 34, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#8a6538';
  ctx.fillRect(66, 50, 44, 5);
  ctx.fillStyle = '#fff8ea';
  roundRect(ctx, 78, 58, 20, 12, 2); ctx.fill();
  ctx.strokeStyle = RED; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(78, 59); ctx.lineTo(88, 66); ctx.lineTo(98, 59);
  ctx.stroke();
  // Navigation light at the tip.
  ctx.fillStyle = side < 0 ? '#ff4040' : '#38e06c';
  ctx.beginPath(); ctx.arc(238, 0, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(236.5, -1.5, 1.8, 0, TAU); ctx.fill();
  ctx.restore();
}

export function star(ctx, x, y, rOuter, rInner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

// Cockpit view: nose and prop ahead, coaming and a full instrument panel
// below, canopy frame pillars at the edges. Gauges are drawn by hud.js
// into the panel circles this function lays out (exported positions).
export const COCKPIT_GAUGES = [
  { x: 468, y: 628, r: 52, kind: 'speed' },
  { x: 592, y: 640, r: 58, kind: 'horizon' },
  { x: 716, y: 628, r: 52, kind: 'alt' },
  { x: 828, y: 640, r: 44, kind: 'heading' },
];

export function drawCockpit(ctx, plane, time) {
  // Nose cowling + spinner + prop blur ahead.
  const noseY = 468 - plane.pitch * 60;
  ctx.fillStyle = CREAM;
  ctx.beginPath();
  ctx.moveTo(520, 720);
  ctx.bezierCurveTo(540, 560, 580, noseY + 30, 640, noseY + 18);
  ctx.bezierCurveTo(700, noseY + 30, 740, 560, 760, 720);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = TEAL;
  ctx.beginPath();
  ctx.moveTo(596, 720);
  ctx.bezierCurveTo(606, 580, 622, noseY + 40, 640, noseY + 26);
  ctx.bezierCurveTo(652, noseY + 40, 660, 580, 664, 720);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = RED;
  ctx.beginPath();
  ctx.moveTo(632, 720); ctx.lineTo(634, noseY + 34); ctx.lineTo(646, noseY + 34); ctx.lineTo(648, 720);
  ctx.closePath(); ctx.fill();
  const disc = ctx.createRadialGradient(640, noseY, 10, 640, noseY, 215);
  disc.addColorStop(0, 'rgba(60,52,44,0.04)');
  disc.addColorStop(0.8, 'rgba(60,52,44,0.13)');
  disc.addColorStop(0.98, 'rgba(60,52,44,0.3)');
  disc.addColorStop(1, 'rgba(60,52,44,0)');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.arc(640, noseY, 215, 0, TAU); ctx.fill();
  ctx.save();
  ctx.translate(640, noseY);
  ctx.rotate(plane.propAngle);
  ctx.fillStyle = 'rgba(74,56,38,0.5)';
  for (const dir of [0, Math.PI]) {
    ctx.save(); ctx.rotate(dir);
    ctx.beginPath(); ctx.ellipse(112, 0, 104, 13, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(244,197,66,0.85)';
    ctx.beginPath(); ctx.ellipse(198, 0, 17, 11, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(74,56,38,0.5)';
  }
  ctx.restore();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.arc(640, noseY, 17, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(634, noseY - 6, 5, 0, TAU); ctx.fill();

  // Wing roots sweeping out at the bottom corners.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(640, 0); ctx.scale(side, 1);
    const grad = ctx.createLinearGradient(120, 0, 640, 0);
    grad.addColorStop(0, TEAL); grad.addColorStop(1, '#2a93a8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(110, 648);
    ctx.lineTo(640, 596);
    ctx.lineTo(640, 720);
    ctx.lineTo(150, 720);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fdf3dc';
    ctx.beginPath(); ctx.ellipse(430, 656, 52, 20, -0.05, 0, TAU); ctx.fill();
    ctx.fillStyle = RED;
    ctx.beginPath(); ctx.ellipse(430, 656, 34, 13, -0.05, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    star(ctx, 430, 656, 15, 6);
    ctx.restore();
  }

  // Instrument panel: dark leather coaming with brass-rimmed gauges
  // (faces painted by hud.js), warning lamps and a throttle quadrant.
  ctx.fillStyle = '#2b2320';
  ctx.beginPath();
  ctx.moveTo(300, 720);
  ctx.lineTo(318, 566);
  ctx.quadraticCurveTo(640, 528, 962, 566);
  ctx.lineTo(980, 720);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#54453a'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#3a2f28';
  ctx.beginPath();
  ctx.moveTo(318, 566);
  ctx.quadraticCurveTo(640, 528, 962, 566);
  ctx.lineTo(966, 590);
  ctx.quadraticCurveTo(640, 552, 314, 590);
  ctx.closePath(); ctx.fill();
  for (const g of COCKPIT_GAUGES) {
    ctx.fillStyle = '#c9a24d';
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r + 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#141a20';
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU); ctx.fill();
  }
  // Warning lamps: stall (red), fuel (amber), gear (green).
  const lamps = [
    { x: 392, label: 'STALL', on: plane.stalled, color: '#ff4040' },
    { x: 392, label: 'FUEL', on: plane.fuel < 25, color: '#ffb02e', dy: 40 },
    { x: 902, label: 'GEAR', on: true, color: '#38e06c' },
    { x: 902, label: 'FLAP', on: plane.flaps, color: '#57c8ff', dy: 40 },
  ];
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const lamp of lamps) {
    const y = 606 + (lamp.dy || 0);
    ctx.fillStyle = lamp.on ? lamp.color : 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.arc(lamp.x, y, 9, 0, TAU); ctx.fill();
    if (lamp.on && lamp.label === 'STALL' && Math.sin(time * 10) > 0) {
      ctx.strokeStyle = '#ff8080'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(lamp.x, y, 13, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = '#e8dcc4';
    ctx.fillText(lamp.label, lamp.x, y + 19);
  }
  // Throttle lever on the left of the panel.
  ctx.fillStyle = '#1c1714';
  roundRect(ctx, 338, 648, 16, 62, 7); ctx.fill();
  const leverY = 702 - plane.throttle * 46;
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(346, 706); ctx.lineTo(346, leverY); ctx.stroke();
  ctx.fillStyle = RED;
  ctx.beginPath(); ctx.arc(346, leverY, 10, 0, TAU); ctx.fill();
  // Control stick between the pilot's knees, leaning with roll/pitch.
  const stickX = 640 + plane.roll * 44;
  const stickY = 664 - plane.pitch * 34;
  ctx.strokeStyle = '#1c1714'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(640, 720); ctx.lineTo(stickX, stickY + 16); ctx.stroke();
  ctx.fillStyle = '#4a3421';
  roundRect(ctx, stickX - 13, stickY - 16, 26, 34, 10); ctx.fill();

  // Canopy frame pillars + top arch.
  ctx.strokeStyle = 'rgba(21,64,76,0.92)';
  ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(28, 720); ctx.quadraticCurveTo(60, 330, 210, 84); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(1252, 720); ctx.quadraticCurveTo(1220, 330, 1070, 84); ctx.stroke();
  ctx.lineWidth = 13;
  ctx.beginPath(); ctx.moveTo(210, 84); ctx.quadraticCurveTo(640, -34, 1070, 84); ctx.stroke();
  // Compass card hanging from the arch.
  ctx.fillStyle = '#141a20';
  roundRect(ctx, 604, 26, 72, 40, 8); ctx.fill();
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 3; ctx.stroke();
}
