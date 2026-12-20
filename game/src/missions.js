// missions.js — the day's work for an archipelago mail pilot. Five jobs in
// sequence, each a different flying discipline: thread the rings, drop a
// mail sack on Karang Town, land on the strip, beat the clock through a
// slalom, then bring her home. This module owns objectives, targets and
// scoring rules; main.js feeds it plane positions and touchdown events.

import { clamp, angleDiff } from './rng.js';
import { RUNWAY, islandByName } from './terrain.js';

function ring(x, y, z, heading) {
  return { kind: 'ring', x, y, z, heading, radius: 27, done: false };
}

export function buildMissions(world) {
  const town = islandByName(world, 'Karang Town');
  const mango = islandByName(world, 'Mango Isle');
  const jade = islandByName(world, 'Jade Atoll');
  return [
    {
      id: 'rings', title: 'MISSION 1 · RING RUN',
      brief: 'Thread 5 golden rings over Palm Home bay',
      targets: [
        ring(120, 120, 620, 0.15), ring(430, 150, 1080, 0.55),
        ring(760, 135, 1330, 1.05), ring(560, 175, 1620, 2.4),
        ring(140, 150, 1450, -2.2),
      ],
      pointsEach: 400,
    },
    {
      id: 'delivery', title: 'MISSION 2 · MAIL DROP',
      brief: 'Drop the mail sack (X) onto Karang Town green',
      targets: [{
        kind: 'drop', x: town.x + 40, y: 0, z: town.z - 30,
        radius: 85, maxAlt: 190, done: false,
      }],
      pointsEach: 900,
    },
    {
      id: 'landing', title: 'MISSION 3 · TOUCH DOWN',
      brief: 'Land gently on the Palm Home runway',
      targets: [{
        kind: 'land', x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z,
        heading: RUNWAY.heading, radius: 60, done: false,
      }],
      pointsEach: 800,
    },
    {
      id: 'trial', title: 'MISSION 4 · SUNSET SLALOM',
      brief: '4 rings to Jade Atoll — beat the clock!',
      timeLimit: 95,
      targets: [
        ring(420, 150, 900, 0.6), ring(900, 170, 1450, 0.75),
        ring(mango.x + 260, 185, mango.z + 240, 0.9),
        ring(jade.x - 120, 160, jade.z - 60, 0.8),
      ],
      pointsEach: 500,
    },
    {
      id: 'home', title: 'MISSION 5 · BRING HER HOME',
      brief: 'Final landing at Palm Home before dark',
      targets: [{
        kind: 'land', x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z,
        heading: RUNWAY.heading, radius: 60, done: false,
      }],
      pointsEach: 1000,
    },
  ];
}

// The live objective the HUD arrow points at (first unfinished target).
export function currentTarget(mission) {
  return mission ? mission.targets.find((t) => !t.done) || null : null;
}
export function missionProgress(mission) {
  const done = mission.targets.filter((t) => t.done).length;
  return { done, total: mission.targets.length };
}

// Ring check: the plane must cross the ring's plane inside its radius.
// Returns centre accuracy 0..1 (1 = dead centre) or -1 for no pass yet.
// Crossing detection uses the signed distance along the ring normal, so
// orbiting near a ring cannot farm it — you must actually fly through.
export function checkRing(target, prev, plane) {
  const nx = Math.sin(target.heading), nz = Math.cos(target.heading);
  const signed = (p) => (p.x - target.x) * nx + (p.z - target.z) * nz;
  const before = signed(prev), after = signed(plane);
  if (before === 0 || Math.sign(before) === Math.sign(after)) return -1;
  const t = Math.abs(before) / (Math.abs(before) + Math.abs(after));
  const cx = prev.x + (plane.x - prev.x) * t;
  const cy = prev.y + (plane.y - prev.y) * t;
  const cz = prev.z + (plane.z - prev.z) * t;
  // Lateral offset within the ring plane.
  const rx = Math.cos(target.heading), rz = -Math.sin(target.heading);
  const lateral = (cx - target.x) * rx + (cz - target.z) * rz;
  const vertical = cy - target.y;
  const dist = Math.hypot(lateral, vertical);
  if (dist > target.radius) return -2; // crossed the plane but missed
  return clamp(1 - dist / target.radius, 0, 1);
}

// Where a dropped mail sack will land, given the plane's motion — the HUD
// shows this as a predicted impact marker so drops are a skill, not luck.
export function predictDrop(plane, groundY) {
  const vx = Math.sin(plane.heading) * plane.speed;
  const vz = Math.cos(plane.heading) * plane.speed;
  const fall = Math.max(plane.y - groundY, 1);
  const t = Math.sqrt((2 * fall) / 9.8);
  return { x: plane.x + vx * t * 0.82, z: plane.z + vz * t * 0.82, t };
}

// Score for a ring pass: base points scaled by centring, plus a combo
// multiplier that grows with consecutive clean passes.
export function ringScore(base, accuracy, combo) {
  const centreBonus = Math.round(accuracy * accuracy * base * 0.9);
  return Math.round((base + centreBonus) * (1 + Math.min(combo, 6) * 0.12));
}

export function gradeFor(score, hull, timeLeft) {
  const total = score + hull * 6 + Math.max(0, timeLeft) * 4;
  if (total >= 7800) return 'S';
  if (total >= 6500) return 'A';
  if (total >= 5200) return 'B';
  if (total >= 3800) return 'C';
  return 'D';
}

export function headingName(heading) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((heading * 180 / Math.PI) % 360 + 360) % 360 / 45) % 8;
  return names[idx];
}

export { angleDiff };
