// camera.js — chase and cockpit cameras plus the 3D→2D projection every
// renderer shares. The chase camera floats behind and above the plane,
// eases after turns (so the world sweeps instead of snapping), and rolls
// partly with the bank so a turn *feels* like a turn. Cockpit view sits
// at the pilot's eyes for landing approaches.

import { clamp, angleDiff, wrapAngle } from './rng.js';

export const VIEW = { w: 1280, h: 720, focal: 780 };

export function createCamera() {
  return {
    mode: 'chase', // 'chase' | 'cockpit'
    x: 0, y: 60, z: -80,
    heading: 0, pitch: 0, roll: 0,
    shake: 0,
  };
}

// Position the camera for this frame from the plane's state.
export function updateCamera(cam, plane, dt) {
  cam.shake = Math.max(0, cam.shake - dt * 2.4);
  if (cam.mode === 'cockpit') {
    cam.x = plane.x; cam.y = plane.y + 1.6; cam.z = plane.z;
    cam.heading = plane.heading;
    cam.pitch = plane.pitch * 0.92;
    cam.roll = plane.roll * 0.92;
    return;
  }
  // Chase: ease heading toward the plane's so turns lag a beat behind.
  const dh = angleDiff(plane.heading, cam.heading);
  cam.heading = wrapAngle(cam.heading + dh * Math.min(1, dt * 3.4));
  cam.pitch += ((plane.pitch * 0.62 - 0.045) - cam.pitch) * Math.min(1, dt * 3);
  cam.roll += ((plane.roll * 0.52) - cam.roll) * Math.min(1, dt * 3.2);
  const back = 30, up = 10.5;
  const fx = Math.sin(cam.heading), fz = Math.cos(cam.heading);
  cam.x = plane.x - fx * back;
  cam.z = plane.z - fz * back;
  cam.y = Math.max(plane.y + up - plane.pitch * 14, 6);
}

// Build the camera basis once per frame; project() then maps any world
// point to screen space (or null when behind the camera).
export function makeProjector(cam) {
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const fwd = { x: Math.sin(cam.heading) * cp, y: sp, z: Math.cos(cam.heading) * cp };
  // Right = fwd × world-up, normalised; up = right × fwd.
  let right = { x: fwd.z, y: 0, z: -fwd.x };
  const rl = Math.hypot(right.x, right.z) || 1;
  right = { x: right.x / rl, y: 0, z: right.z / rl };
  let up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  // Roll the whole frame around the view axis.
  const cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const r2 = {
    x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr,
  };
  const u2 = {
    x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr,
  };
  right = r2; up = u2;

  const shakeX = cam.shake ? (Math.random() - 0.5) * cam.shake * 14 : 0;
  const shakeY = cam.shake ? (Math.random() - 0.5) * cam.shake * 11 : 0;

  function project(x, y, z) {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * fwd.x + dy * fwd.y + dz * fwd.z;
    if (cz < 1.2) return null;
    const cx = dx * right.x + dy * right.y + dz * right.z;
    const cy = dx * up.x + dy * up.y + dz * up.z;
    const s = VIEW.focal / cz;
    return {
      x: VIEW.w / 2 + cx * s + shakeX,
      y: VIEW.h / 2 - cy * s + shakeY,
      z: cz, s,
    };
  }
  // Like project(), but clamps depth instead of returning null — for big
  // ground polygons that straddle the near plane (the island under you).
  project.clamped = (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = Math.max(dx * fwd.x + dy * fwd.y + dz * fwd.z, 2.5);
    const cx = dx * right.x + dy * right.y + dz * right.z;
    const cy = dx * up.x + dy * up.y + dz * up.z;
    const s = VIEW.focal / cz;
    return { x: VIEW.w / 2 + cx * s + shakeX, y: VIEW.h / 2 - cy * s + shakeY, z: cz, s };
  };
  project.cam = cam;
  project.fwd = fwd;
  return project;
}

// Distance from camera to a world point (for painter sorting and fading).
export function camDistance(cam, x, y, z) {
  return Math.hypot(x - cam.x, y - cam.y, z - cam.z);
}

export function toggleCamera(cam) {
  cam.mode = cam.mode === 'chase' ? 'cockpit' : 'chase';
  return cam.mode;
}

export { clamp };
