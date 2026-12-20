// terrain.js — the archipelago itself: islands, runway, lighthouse, town,
// palms, boats and clouds, all generated from a seed. This module owns the
// world data and the ground-height question every other system asks
// ("how high is the land under this point?"). Drawing lives in
// render-world.js; flying lives in flight-model.js.

import { makeRng, clamp, lerp, TAU } from './rng.js';

// Island layout is hand-placed (so missions always make sense) while the
// dressing — palms, houses, rocks, clouds — is seeded scatter.
// Coordinates: metres. x = east, z = north, y = up. Heading 0 = north.
const ISLAND_DEFS = [
  // name,        x,     z,    radius, peak height, kind
  ['Palm Home',      0,     0,    430, 62, 'home'],     // runway + hangar
  ['Karang Town',  950,   780,    380, 84, 'town'],     // houses + lighthouse
  ['Turtle Cay',  -820,   980,    300, 48, 'wild'],
  ['Mango Isle',   520,  1750,    340, 98, 'wild'],
  ['Siren Rock',  -420,  2350,    260, 120, 'rock'],
  ['Jade Atoll',  1450,  2050,    420, 54, 'wild'],
  ['Ember Isle', -1500,  350,    360, 88, 'wild'],
  ['South Reef',   300, -1050,    300, 42, 'wild'],
];

// The home runway: a flat strip on Palm Home pointing north-north-east.
export const RUNWAY = {
  x: -60, z: 40, heading: 0.18, length: 420, width: 34, elevation: 14,
};

export function buildWorld(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const islands = ISLAND_DEFS.map(([name, x, z, r, h, kind], i) => {
    const island = { name, x, z, r, h, kind, seedPhase: rng() * TAU };
    island.palms = scatterOnIsland(rng, island, kind === 'rock' ? 14 : 46, 0.5, 0.92);
    island.rocks = scatterOnIsland(rng, island, 10, 0.86, 1.02);
    island.houses = kind === 'town' ? scatterHouses(rng, island) : [];
    island.huts = kind === 'home' ? scatterHouses(rng, island, 7) : [];
    if (kind === 'town') {
      island.lighthouse = { x: x - r * 0.72, z: z + r * 0.55 };
    }
    island.index = i;
    return island;
  });

  const clouds = [];
  for (let i = 0; i < 56; i++) {
    clouds.push({
      x: (rng() - 0.5) * 5200,
      z: rng() * 4600 - 1400,
      y: 315 + rng() * 210,
      size: 44 + rng() * 74,
      puffs: 4 + Math.floor(rng() * 4),
      phase: rng() * TAU,
    });
  }

  const boats = [];
  for (let i = 0; i < 9; i++) {
    boats.push({
      x: (rng() - 0.5) * 3200,
      z: rng() * 3400 - 800,
      heading: rng() * TAU,
      speed: 3 + rng() * 4,
      hue: rng(),
    });
  }

  // Fuel balloons: red jerrycans hanging under striped balloons, bobbing
  // over the sea lanes between islands. Fly through one to refuel.
  const fuelPickups = [
    { x: 430, z: 420, y: 95 }, { x: -380, z: 560, y: 110 },
    { x: 760, z: 1350, y: 120 }, { x: -120, z: 1600, y: 100 },
    { x: 1050, z: 1750, y: 130 }, { x: -900, z: 1500, y: 115 },
    { x: 150, z: -520, y: 90 }, { x: -1050, z: 700, y: 105 },
  ].map((p, i) => ({ ...p, id: i, taken: false, phase: i * 1.7 }));

  return { seed, islands, clouds, boats, fuelPickups, runway: RUNWAY };
}

function scatterOnIsland(rng, island, count, rMin, rMax) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU;
    const rr = island.r * (rMin + rng() * (rMax - rMin));
    const x = island.x + Math.sin(a) * rr;
    const z = island.z + Math.cos(a) * rr;
    // Keep the runway strip and its approach corridor clear.
    if (island.kind === 'home' && inApproachCorridor(x, z)) continue;
    out.push({ x, z, s: 0.75 + rng() * 0.7, lean: (rng() - 0.5) * 0.5, phase: rng() * TAU });
  }
  return out;
}

function scatterHouses(rng, island, count = 26) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU;
    const rr = island.r * (0.18 + rng() * 0.5);
    const x = island.x + Math.sin(a) * rr;
    const z = island.z + Math.cos(a) * rr;
    if (island.kind === 'home' && inApproachCorridor(x, z)) continue;
    out.push({
      x, z, w: 14 + rng() * 12, d: 12 + rng() * 10, h: 8 + rng() * 9,
      rot: Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.3,
      wall: Math.floor(rng() * 5), roof: Math.floor(rng() * 4),
    });
  }
  return out;
}

// The runway plus the glide path south of it: no palms or houses here,
// so final approach is never blocked by a surprise rooftop.
export function inApproachCorridor(x, z) {
  const { along, across } = runwayLocal(x, z);
  return Math.abs(across) < 100 && along > -720 && along < 360;
}

// Signed distance helpers for the runway rectangle (local frame).
export function runwayLocal(x, z) {
  const dx = x - RUNWAY.x, dz = z - RUNWAY.z;
  const s = Math.sin(RUNWAY.heading), c = Math.cos(RUNWAY.heading);
  return { along: dx * s + dz * c, across: dx * c - dz * s };
}
export function runwayDistance(x, z) {
  const { along, across } = runwayLocal(x, z);
  const da = Math.max(0, Math.abs(along) - RUNWAY.length / 2);
  const dc = Math.max(0, Math.abs(across) - RUNWAY.width / 2);
  return Math.hypot(da, dc);
}
export function onRunway(x, z, margin = 0) {
  const { along, across } = runwayLocal(x, z);
  return Math.abs(along) <= RUNWAY.length / 2 + margin &&
         Math.abs(across) <= RUNWAY.width / 2 + margin;
}

// Height profile of one island: a smooth dome with a flattened summit and a
// beach shelf. The wobble term makes coastlines irregular, not perfect discs.
export function islandHeight(island, x, z) {
  const dx = x - island.x, dz = z - island.z;
  const dist = Math.hypot(dx, dz);
  const wobble = 1 + 0.13 * Math.sin(Math.atan2(dx, dz) * 3 + island.seedPhase)
                   + 0.07 * Math.sin(Math.atan2(dx, dz) * 7 + island.seedPhase * 2);
  const t = dist / (island.r * wobble);
  if (t >= 1) return 0;
  const dome = Math.pow(Math.cos(t * Math.PI * 0.5), 1.12);
  return island.h * dome + 1.2 * (1 - t);
}

// Ground height anywhere: sea is 0, land is the tallest island dome, and
// the runway plateau is carved flat into Palm Home.
export function groundHeight(world, x, z) {
  let h = 0;
  for (const island of world.islands) {
    const dx = x - island.x, dz = z - island.z;
    if (dx * dx + dz * dz > (island.r * 1.25) ** 2) continue;
    h = Math.max(h, islandHeight(island, x, z));
  }
  if (onRunway(x, z, 55)) {
    const d = runwayDistance(x, z);
    const blend = clamp(1 - d / 55, 0, 1);
    h = h * (1 - blend) + RUNWAY.elevation * blend;
  }
  // Carve a flat valley along the approach corridor south of the strip,
  // so final approach is a glide over low ground, not a wall of hill.
  const { along, across } = runwayLocal(x, z);
  if (Math.abs(across) < 150 && along > -580 && along < 360) {
    const sideBlend = clamp(1 - (Math.abs(across) - 72) / 78, 0, 1);
    const endBlend = clamp(1 - Math.max(0, -580 - along, along - 360) / 60, 0, 1);
    const blend = Math.min(sideBlend, endBlend);
    h = lerp(h, Math.min(h, RUNWAY.elevation + 2.5), blend);
  }
  return h;
}

export function islandByName(world, name) {
  return world.islands.find((i) => i.name === name);
}
