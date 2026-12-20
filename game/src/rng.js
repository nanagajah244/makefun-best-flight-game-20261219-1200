// rng.js — deterministic seeded random numbers and small math helpers.
// The whole archipelago (islands, palms, houses, clouds, wave glitter) is
// generated from one seed, so every pilot flies the same islands and the
// screenshot staging (?seed=1) renders the identical world every time.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    // xorshift32: tiny, fast, and good enough for scenery placement.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function hash2(x, z, seed) {
  // Stable 0..1 hash of an integer grid cell — used for sea glitter so the
  // sparkles stay glued to the water instead of swimming with the camera.
  let h = (x * 374761393 + z * 668265263 + seed * 974634211) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

// Shortest signed difference between two headings, in (-PI, PI].
export function angleDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function wrapAngle(a) {
  a %= TAU;
  return a < 0 ? a + TAU : a;
}

// Colour helpers: mix two [r,g,b] triples and format for canvas fills.
export function mix(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}
export const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
export function shade(c, f) {
  return [
    clamp(Math.round(c[0] * f), 0, 255),
    clamp(Math.round(c[1] * f), 0, 255),
    clamp(Math.round(c[2] * f), 0, 255),
  ];
}
