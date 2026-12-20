// main.js — ARCHIPELAGO AIR MAIL: a chase-view mail-run flight game over a
// seeded island chain at golden hour. This module wires the pieces
// together: world (terrain.js), flight (flight-model.js), jobs
// (missions.js), painting (render-world.js, aircraft.js, hud.js), input
// and synthesised sound. It owns game state — title, flying, paused,
// results — plus scoring, toasts and the ?shot= staging used for the
// entry screenshots (real renders of this same code, posed mid-action).

import { clamp } from './rng.js';
import { buildWorld, groundHeight, onRunway } from './terrain.js';
import { newPlane, stepFlight, serviceAtStrip } from './flight-model.js';
import {
  buildMissions, currentTarget, checkRing, predictDrop, ringScore, gradeFor,
} from './missions.js';
import { createCamera, updateCamera, makeProjector, toggleCamera } from './camera.js';
import { drawWorld } from './render-world.js';
import { drawChasePlane, drawCockpit, drawPlaneShadow, drawTrails } from './aircraft.js';
import { drawHud } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = 1280;
canvas.height = 720;

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 1;
const shot = params.get('shot');

const input = createInput(canvas);
const audio = createAudio();

let game;
function newGame() {
  const world = buildWorld(seed);
  const missions = buildMissions(world);
  return {
    world,
    missions,
    missionIndex: 0,
    plane: newPlane(),
    camera: createCamera(),
    state: 'title',
    score: 0,
    combo: 0,
    time: 0,
    timeLeft: 360,
    missionTimeLeft: null,
    toast: '',
    toastT: 0,
    toastColor: '#ffc832',
    sack: null,
    dropMarker: null,
    stats: { rings: 0, delivered: false, landings: 0 },
    grade: 'D',
    endReason: '',
    trailL: [],
    trailR: [],
    stallHornT: 0,
    prevPos: null,
    get mission() { return this.missions[this.missionIndex] || null; },
    get target() { return currentTarget(this.mission); },
    get cameraMode() { return this.camera.mode; },
    get dayT() {
      // Golden afternoon sliding to sunset across the run.
      return clamp(0.08 + (1 - this.timeLeft / 360) * 0.85, 0, 1);
    },
  };
}
game = newGame();

function toast(message, color = '#ffc832', seconds = 2.2) {
  game.toast = message;
  game.toastColor = color;
  game.toastT = seconds;
}

function startRun() {
  const keepCamera = game.camera.mode;
  game = newGame();
  game.camera.mode = keepCamera;
  game.state = 'playing';
  game.plane.throttle = 0.0;
  toast('THROTTLE UP — W TO ROLL!', '#5ce88a', 2.6);
  audio.unlock();
}

function endRun(won, reason) {
  game.state = won ? 'win' : 'over';
  game.endReason = reason;
  game.grade = gradeFor(game.score, game.plane.hull, game.timeLeft);
  audio.silence();
  if (won) audio.fanfare(); else audio.gameOver();
}

function completeMission() {
  const mission = game.mission;
  game.score += 250; // job-completion bonus
  game.missionIndex++;
  game.combo = 0;
  if (game.missionIndex >= game.missions.length) {
    endRun(true, 'Every letter delivered before dark. The islands thank you!');
    return;
  }
  const next = game.mission;
  game.missionTimeLeft = next.timeLimit || null;
  toast(`✓ ${mission.title.split('·')[1].trim()} DONE — NEXT: ${next.title.split('·')[1].trim()}`,
        '#5ce88a', 3);
  audio.delivered();
}

// --- per-frame update ------------------------------------------------------
function update(dt) {
  game.time += dt;
  game.toastT = Math.max(0, game.toastT - dt);

  if (input.take('any')) audio.unlock();
  if (input.take('mute')) {
    toast(audio.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#b9d4e2', 1.2);
  }

  if (game.state === 'title') {
    if (input.take('start')) startRun();
    idleWorld(dt);
    return;
  }
  if (game.state === 'over' || game.state === 'win') {
    if (input.take('restart') || input.take('start')) startRun();
    idleWorld(dt);
    return;
  }
  if (input.take('pause')) {
    game.state = game.state === 'paused' ? 'playing' : 'paused';
    if (game.state === 'paused') audio.silence();
  }
  if (game.state === 'paused') return;
  if (input.take('restart')) { startRun(); return; }
  if (input.take('camera')) {
    const mode = toggleCamera(game.camera);
    toast(mode === 'cockpit' ? 'COCKPIT VIEW' : 'CHASE VIEW', '#b9d4e2', 1.1);
  }

  const plane = game.plane;
  const prev = { x: plane.x, y: plane.y, z: plane.z };
  const wishes = input.flightWishes();
  const events = [];
  stepFlight(plane, game.world, wishes, dt, events);
  audio.engine(plane.throttle, plane.speed, plane.boosting);

  // Clocks.
  game.timeLeft -= dt;
  if (game.missionTimeLeft !== null) {
    game.missionTimeLeft -= dt;
    if (game.missionTimeLeft <= 0) {
      endRun(false, 'The sun set on the slalom — out of time.');
      return;
    }
  }
  if (game.timeLeft <= 0) {
    endRun(false, 'Darkness fell over the archipelago.');
    return;
  }

  handleFlightEvents(events);
  if (game.state !== 'playing') return;
  updateObjective(prev, dt);
  updateSack(dt);
  updatePickups();
  updateTrails(dt);

  // Stall horn, twice a second while stalled.
  game.stallHornT -= dt;
  if (plane.stalled && game.stallHornT <= 0) {
    audio.stallHorn();
    game.stallHornT = 0.5;
  }
  if (plane.hull <= 0) {
    endRun(false, 'The old girl broke up — hull gone.');
  }
}

// Gentle life behind title/results: boats sail, clouds drift, prop idles.
function idleWorld(dt) {
  for (const boat of game.world.boats) {
    boat.x += Math.sin(boat.heading) * boat.speed * dt;
    boat.z += Math.cos(boat.heading) * boat.speed * dt;
    if (Math.abs(boat.x) > 2400 || boat.z > 3200 || boat.z < -1400) {
      boat.heading += Math.PI;
    }
  }
  game.plane.propAngle += dt * (game.state === 'title' ? 7 : 2);
}

function handleFlightEvents(events) {
  const plane = game.plane;
  for (const ev of events) {
    if (ev.type === 'takeoff') {
      toast('AIRBORNE! ✈', '#5ce88a', 1.6);
    } else if (ev.type === 'landed') {
      game.stats.landings++;
      const points = ev.quality === 'GREASED IT!' ? 450 : 300;
      game.score += points;
      toast(`${ev.quality} +${points}`, '#5ce88a', 2.6);
      audio.thump(false);
      serviceAtStrip(plane);
      toast('REFUELLED + PATCHED UP', '#57c8ff', 2.2);
      const target = game.target;
      if (target && target.kind === 'land') {
        target.done = true;
        game.score += game.mission.pointsEach;
        completeMission();
        if (game.state === 'playing') {
          toast('JOB DONE — THROTTLE UP TO DEPART', '#5ce88a', 2.8);
        }
      }
    } else if (ev.type === 'rough-landing') {
      toast('ROUGH ARRIVAL — HULL DENTED', '#ffb02e', 2.4);
      audio.thump(true);
      game.camera.shake = 0.8;
      game.combo = 0;
      if (ev.onStrip) {
        serviceAtStrip(plane);
        const target = game.target;
        if (target && target.kind === 'land') {
          target.done = true;
          game.score += Math.round(game.mission.pointsEach / 2);
          completeMission();
        }
      }
    } else if (ev.type === 'crash') {
      toast('CRASH LANDING!', '#ff5040', 2.8);
      audio.thump(true);
      game.camera.shake = 1.4;
      game.combo = 0;
    } else if (ev.type === 'splash') {
      toast(ev.hard ? 'HARD DITCHING!' : 'DITCHED — TAXI TO SHORE, SLOWLY', '#57c8ff', 2.8);
      audio.splash();
      game.camera.shake = 1;
      game.combo = 0;
    }
  }
}

function updateObjective(prev, dt) {
  const plane = game.plane;
  const target = game.target;
  game.dropMarker = null;
  if (!target) return;

  if (target.kind === 'ring') {
    const result = checkRing(target, prev, plane);
    if (result >= 0) {
      game.combo++;
      const points = ringScore(game.mission.pointsEach, result, game.combo - 1);
      game.score += points;
      game.stats.rings++;
      target.done = true;
      toast(result > 0.82 ? `◎ DEAD CENTRE! +${points}` : `◎ RING! +${points}`,
            result > 0.82 ? '#5ce88a' : '#ffc832', 2);
      audio.ring(game.combo);
      if (!game.target) completeMission();
    } else if (result === -2) {
      game.combo = 0;
      toast('MISSED THE RING — CIRCLE BACK', '#ffb02e', 2);
      audio.miss();
    }
  } else if (target.kind === 'drop') {
    // Show where the sack would land right now; green when on target.
    if (!game.sack && !plane.grounded) {
      const ground = groundHeight(game.world, target.x, target.z);
      const marker = predictDrop(plane, ground);
      marker.onTarget =
        Math.hypot(marker.x - target.x, marker.z - target.z) < target.radius;
      game.dropMarker = marker;
    }
    if (input.take('drop') && !game.sack && !plane.grounded) {
      game.sack = {
        x: plane.x, y: plane.y - 3, z: plane.z,
        vx: Math.sin(plane.heading) * plane.speed * 0.82,
        vz: Math.cos(plane.heading) * plane.speed * 0.82,
        vy: 0,
      };
      toast('MAIL AWAY! ✉', '#ffc832', 1.6);
      audio.drop();
    }
  } else if (target.kind === 'land') {
    // Credit is given by the touchdown handler; nothing per-frame here.
    void dt;
  }
}

function updateSack(dt) {
  const sack = game.sack;
  if (!sack) return;
  sack.vy = Math.max(sack.vy - 9.8 * dt, -13); // parachute terminal speed
  sack.x += sack.vx * dt;
  sack.z += sack.vz * dt;
  sack.y += sack.vy * dt;
  sack.vx *= (1 - dt * 0.55);
  sack.vz *= (1 - dt * 0.55);
  const ground = groundHeight(game.world, sack.x, sack.z);
  if (sack.y <= ground + 1) {
    const target = game.target;
    game.sack = null;
    if (target && target.kind === 'drop') {
      const dist = Math.hypot(sack.x - target.x, sack.z - target.z);
      if (dist < target.radius) {
        const accuracy = 1 - dist / target.radius;
        const points = game.mission.pointsEach + Math.round(accuracy * 500);
        game.score += points;
        game.stats.delivered = true;
        target.done = true;
        toast(`✉ DELIVERED! +${points}`, '#5ce88a', 2.8);
        audio.delivered();
        completeMission();
      } else if (ground < 0.8) {
        toast('SPLASH — MAIL IN THE SEA! TRY AGAIN (X)', '#57c8ff', 2.8);
        audio.splash();
      } else {
        toast('OFF TARGET — CIRCLE AND DROP AGAIN (X)', '#ffb02e', 2.8);
        audio.miss();
      }
    }
  }
}

function updatePickups() {
  const plane = game.plane;
  for (const f of game.world.fuelPickups) {
    if (f.taken || plane.grounded) continue;
    const bobY = f.y + Math.sin(game.time * 1.5 + f.phase) * 3;
    if (Math.hypot(f.x - plane.x, bobY - plane.y, f.z - plane.z) < 30) {
      f.taken = true;
      plane.fuel = clamp(plane.fuel + 45, 0, 100);
      game.score += 100;
      toast('⛽ +45 FUEL', '#57c8ff', 2);
      audio.fuel();
    }
  }
}

function updateTrails(dt) {
  const plane = game.plane;
  const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
  const pulling = Math.abs(plane.roll) > 0.55 || plane.boosting;
  for (const [trail, side] of [[game.trailL, -1], [game.trailR, 1]]) {
    if (pulling && !plane.grounded) {
      trail.push({
        x: plane.x + rx * side * 15, y: plane.y - 0.4, z: plane.z + rz * side * 15,
      });
      if (trail.length > 26) trail.shift();
    } else if (trail.length) {
      trail.shift();
      if (trail.length) trail.shift();
    }
  }
  void dt;
}

// --- rendering -------------------------------------------------------------
function render() {
  updateCamera(game.camera, game.plane, 1 / 60);
  const project = makeProjector(game.camera);
  drawWorld(ctx, game.world, game.camera, project, {
    time: game.time,
    dayT: game.dayT,
    target: game.state === 'title' ? null : game.target,
    sack: game.sack,
    dropMarker: game.dropMarker,
  });
  drawPlaneShadow(ctx, game.world, game.plane, project);
  drawTrails(ctx, game.plane, game.trailL, game.trailR, project);
  if (game.camera.mode === 'cockpit' && game.state !== 'title') {
    drawCockpit(ctx, game.plane, game.time);
  } else {
    drawChasePlane(ctx, game.plane, game.time);
  }
  drawHud(ctx, game, project);
  const status = document.getElementById('status');
  if (status && game.state === 'playing') {
    status.textContent =
      `Score ${game.score}. ${game.mission ? game.mission.brief : ''} ` +
      `Fuel ${Math.round(game.plane.fuel)} percent, hull ${Math.round(game.plane.hull)} percent.`;
  }
}

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) update(dt);
  render();
  requestAnimationFrame(frame);
}

// --- screenshot staging ----------------------------------------------------
// ?shot=cover|mission|landing|end poses the real game mid-action so the
// entry screenshots are honest renders: same world, same HUD, same plane.
function stageShot(name) {
  game.state = 'playing';
  const plane = game.plane;
  const place = (x, y, z, heading, pitch, roll, speed, throttle) => {
    Object.assign(plane, {
      x, y, z, heading, pitch, roll, speed, throttle,
      grounded: false, stalled: false, boosting: false, flaps: false,
      windX: 4.6, windZ: -2.1,
    });
    game.camera.heading = heading;
    game.camera.pitch = pitch * 0.62 - 0.045;
    game.camera.roll = roll * 0.52;
  };
  if (name === 'cover') {
    // Banking over Palm Home bay toward the first golden ring, town and
    // lighthouse ahead-right, combo alive, full HUD.
    game.missionIndex = 0;
    place(-30, 132, 290, 0.42, 0.05, -0.3, 58, 0.72);
    Object.assign(plane, { fuel: 72, hull: 88 });
    game.score = 1240; game.combo = 2; game.timeLeft = 284; game.time = 76;
    toast('◎ RING! +640', '#ffc832', 9);
  } else if (name === 'mission') {
    // Mail-drop run into Karang Town at deeper golden hour, drop marker
    // showing, hull dented, fuel spent — the working pilot's view.
    game.missionIndex = 1;
    game.missions[0].targets.forEach((t) => { t.done = true; });
    place(470, 152, 400, 0.96, 0.02, 0.22, 54, 0.64);
    Object.assign(plane, { fuel: 54, hull: 76 });
    game.score = 3980; game.combo = 0; game.timeLeft = 228; game.time = 132;
    game.stats.rings = 5;
    const target = game.target;
    const marker = predictDrop(plane, groundHeight(game.world, target.x, target.z));
    marker.onTarget = false;
    game.dropMarker = marker;
    toast('MAIL SACK READY — X TO DROP', '#ffc832', 9);
  } else if (name === 'landing') {
    // Cockpit on final approach: runway ahead, flaps down, lamps lit.
    game.missionIndex = 2;
    game.missions[0].targets.forEach((t) => { t.done = true; });
    game.missions[1].targets.forEach((t) => { t.done = true; });
    game.camera.mode = 'cockpit';
    const rw = game.world.runway;
    const fx = Math.sin(rw.heading), fz = Math.cos(rw.heading);
    place(rw.x - fx * 410, rw.elevation + 42, rw.z - fz * 410,
          rw.heading, -0.055, 0.05, 38, 0.34);
    Object.assign(plane, { fuel: 61, hull: 84, flaps: true });
    game.score = 5120; game.combo = 0; game.timeLeft = 196; game.time = 164;
    game.stats.rings = 5; game.stats.delivered = true;
    toast('FINAL APPROACH — FLAPS DOWN', '#5ce88a', 9);
  } else if (name === 'end') {
    // Sunset results after a completed run.
    game.missionIndex = 4;
    for (const m of game.missions) m.targets.forEach((t) => { t.done = true; });
    place(240, 150, 520, 0.5, 0.04, -0.18, 52, 0.6);
    Object.assign(plane, { fuel: 38, hull: 82 });
    game.score = 6840; game.timeLeft = 96; game.time = 264;
    game.stats = { rings: 9, delivered: true, landings: 2 };
    game.state = 'win';
    game.endReason = 'Every letter delivered before dark. The islands thank you!';
    game.grade = gradeFor(game.score, plane.hull, game.timeLeft);
  }
  // Warm the camera to its staged pose so the first frame is final.
  for (let i = 0; i < 40; i++) updateCamera(game.camera, game.plane, 1 / 60);
}

if (shot) stageShot(shot);
requestAnimationFrame(frame);
