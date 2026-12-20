// flight-model.js — how the little mail plane flies. An arcade model with
// real discipline: throttle makes speed, pitch trades speed for height,
// bank turns the nose, too slow in a climb stalls, flaps add lift and drag,
// boost burns fuel, wind gusts shove you sideways, and the ground is
// unforgiving unless you meet the runway gently and straight.

import { clamp, angleDiff, wrapAngle } from './rng.js';
import { groundHeight, onRunway, RUNWAY } from './terrain.js';

export const PLANE = {
  stallSpeed: 24,        // m/s — below this the wing stops flying
  maxSpeed: 92,
  cruiseThrottle: 0.62,
  fuelBurnCruise: 0.55,  // % per second at full throttle
};

export function newPlane() {
  return {
    x: RUNWAY.x - Math.sin(RUNWAY.heading) * 150,
    z: RUNWAY.z - Math.cos(RUNWAY.heading) * 150,
    y: RUNWAY.elevation + 2,
    heading: RUNWAY.heading,
    pitch: 0, roll: 0,
    speed: 0, throttle: 0, vy: 0,
    fuel: 100, hull: 100,
    grounded: true, stalled: false, boosting: false, flaps: false,
    propAngle: 0, gearDown: true,
    windX: 0, windZ: 0, gustPhase: 0,
    crashFlash: 0, lastLanding: '',
  };
}

// Advance the plane one step. `input` carries the pilot's wishes
// (pitch/roll in -1..1, throttleDelta, boost, flaps); `events` collects
// one-shot happenings (landed, crashed, splashed) for main.js to score.
export function stepFlight(plane, world, input, dt, events) {
  plane.gustPhase += dt;
  // Wind: a slow veering breeze plus gusts that arrive in swells.
  const gust = Math.max(0, Math.sin(plane.gustPhase * 0.35) +
                           0.6 * Math.sin(plane.gustPhase * 0.9 + 2)) - 0.55;
  plane.windX = 2.2 + gust * 7;
  plane.windZ = -1.4 + gust * 4;

  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt, 0, 1);
  plane.flaps = input.flaps;
  plane.boosting = input.boost && plane.fuel > 0 && !plane.grounded;

  // --- attitude -----------------------------------------------------------
  const rollTarget = input.roll * 1.05;
  plane.roll += (rollTarget - plane.roll) * Math.min(1, dt * 3.2);
  const pitchTarget = input.pitch * 0.52 - (plane.stalled ? 0.34 : 0);
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, dt * 2.6);
  if (!plane.grounded) {
    // Banked lift turns the aircraft; steep bank turns hard and sinks.
    plane.heading = wrapAngle(plane.heading +
      Math.tan(plane.roll) * 9.8 / Math.max(plane.speed, 18) * dt * 1.55);
  } else if (plane.speed > 4) {
    plane.heading = wrapAngle(plane.heading + input.roll * dt * 0.35);
    plane.roll *= 0.8;
  }

  // --- speed --------------------------------------------------------------
  const thrust = plane.throttle * 26 + (plane.boosting ? 17 : 0);
  const drag = 0.0030 * plane.speed * plane.speed + (plane.flaps ? 1.7 : 0) +
               (plane.grounded ? 2.2 : 0);
  const gravityAlongPath = -Math.sin(plane.pitch) * 9.8;
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlongPath) * dt,
                      0, PLANE.maxSpeed + (plane.boosting ? 22 : 0));

  // --- stall --------------------------------------------------------------
  const stallAt = PLANE.stallSpeed * (plane.flaps ? 0.78 : 1);
  plane.stalled = !plane.grounded && plane.speed < stallAt && plane.pitch > -0.12;

  // --- vertical -----------------------------------------------------------
  const lift = clamp((plane.speed - stallAt * 0.55) / 20, 0, 1.25) *
               (plane.flaps ? 1.18 : 1);
  let vy = Math.sin(plane.pitch) * plane.speed * lift * 0.62 -
           (1 - Math.min(lift, 1)) * 7.5 -
           Math.abs(Math.sin(plane.roll)) * 2.4 -
           (plane.grounded ? 0 : (1 - plane.throttle) * 2.2);
  // Ground effect: a cushion of air in the last metres softens the flare,
  // and a stall just above the strip settles rather than drops.
  const agl = plane.y - groundHeight(world, plane.x, plane.z);
  if (plane.stalled) vy -= 6 * clamp(agl / 14, 0.22, 1);
  if (vy < 0 && agl < 13) vy *= 0.45 + (agl / 13) * 0.55;
  plane.vy = vy;

  // --- move ---------------------------------------------------------------
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const drift = plane.grounded ? 0 : 0.32;
  plane.x += (fx * plane.speed * Math.cos(plane.pitch) + plane.windX * drift) * dt;
  plane.z += (fz * plane.speed * Math.cos(plane.pitch) + plane.windZ * drift) * dt;
  plane.y += vy * dt;
  plane.propAngle += dt * (6 + plane.throttle * 46 + plane.speed * 0.22);

  // --- fuel ---------------------------------------------------------------
  if (plane.throttle > 0.02) {
    plane.fuel = clamp(plane.fuel -
      PLANE.fuelBurnCruise * (0.25 + plane.throttle) *
      (plane.boosting ? 2.6 : 1) * dt, 0, 100);
    if (plane.fuel <= 0) plane.throttle = Math.min(plane.throttle, 0.0);
  }

  // --- ground contact -----------------------------------------------------
  const ground = groundHeight(world, plane.x, plane.y ? plane.z : plane.z);
  const floorY = ground + 2;
  if (plane.y <= floorY) {
    const wasAirborne = !plane.grounded;
    plane.y = floorY;
    if (wasAirborne) judgeTouchdown(plane, ground, vy, events);
    plane.grounded = true;
    plane.pitch = Math.max(plane.pitch, 0);
    if (plane.speed < 3 && plane.throttle < 0.1) plane.speed = 0;
    // Rolling resistance off-runway is brutal; the beach grabs your wheels.
    if (!onRunway(plane.x, plane.z, 6)) plane.speed *= (1 - dt * 0.55);
  } else if (plane.y > floorY + 1.2 && plane.speed > stallAt * 0.9) {
    if (plane.grounded) events.push({ type: 'takeoff' });
    plane.grounded = false;
  }
  plane.crashFlash = Math.max(0, plane.crashFlash - dt * 2);
}

// Decide what a touchdown means: a greased runway landing, a bumpy beach
// arrival, a hull-bending thump, or a write-off. Pushes an event and
// applies hull damage; main.js turns events into score and mission credit.
function judgeTouchdown(plane, ground, vy, events) {
  const headingErr = Math.abs(angleDiff(plane.heading, RUNWAY.heading));
  const headingErrRev = Math.abs(angleDiff(plane.heading, RUNWAY.heading + Math.PI));
  const aligned = Math.min(headingErr, headingErrRev) < 0.38;
  const onStrip = onRunway(plane.x, plane.z, 4);
  const sink = -vy;

  if (ground < 0.8) { // ditched in the sea
    const hard = sink > 7 || plane.speed > 46;
    plane.hull = clamp(plane.hull - (hard ? 55 : 26), 0, 100);
    plane.crashFlash = 1;
    plane.speed *= 0.25;
    events.push({ type: 'splash', hard });
    plane.lastLanding = 'DITCHED IN THE SEA';
    return;
  }
  if (onStrip && aligned && sink < 5.2 && plane.speed < 52 && Math.abs(plane.roll) < 0.35) {
    const quality = sink < 1.6 ? 'GREASED IT!' : sink < 3.2 ? 'SMOOTH LANDING' : 'FIRM ARRIVAL';
    events.push({ type: 'landed', quality, sink });
    plane.lastLanding = quality;
    return;
  }
  if (sink < 6.5 && plane.speed < 42 && Math.abs(plane.roll) < 0.45) {
    plane.hull = clamp(plane.hull - (onStrip ? 6 : 13), 0, 100);
    plane.crashFlash = 0.6;
    events.push({ type: 'rough-landing', onStrip });
    plane.lastLanding = onStrip ? 'CROOKED ON THE STRIP' : 'BUMPY BEACH LANDING';
    return;
  }
  const damage = 14 + sink * 3.2 + Math.max(0, plane.speed - 45) * 0.7;
  plane.hull = clamp(plane.hull - damage, 0, 100);
  plane.crashFlash = 1;
  plane.speed *= 0.3;
  events.push({ type: 'crash', damage });
  plane.lastLanding = 'CRASH LANDING';
}

// Service stop: landing on the home strip refuels and patches the hull.
export function serviceAtStrip(plane) {
  plane.fuel = 100;
  plane.hull = clamp(plane.hull + 34, 0, 100);
}
