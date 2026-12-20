// input.js — keyboard and mouse, translated into pilot wishes.
// Keys: W/S throttle, arrows or A/D pitch & roll, Space boost, F flaps,
// X drop mail, C camera, P pause, M mute, R restart, Enter start.
// Mouse: move to steer (offset from screen centre banks and pitches),
// hold the button for boost. One-shot actions are queued as events so a
// tap between frames is never lost.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const input = {
    keys, pressed,
    mouseX: 0, mouseY: 0, mouseActive: false, mouseBoost: false,
    // Read once per frame by main.js, then cleared.
    take(action) {
      if (pressed.has(action)) { pressed.delete(action); return true; }
      return false;
    },
    // Continuous flight wishes for flight-model.stepFlight.
    flightWishes() {
      let pitch = 0, roll = 0, throttleDelta = 0;
      if (keys.has('ArrowUp')) pitch -= 1;    // push nose down
      if (keys.has('ArrowDown')) pitch += 1;  // pull nose up (flight-stick style)
      if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
      if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.55;
      if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.7;
      if (this.mouseActive && pitch === 0 && roll === 0) {
        roll = this.mouseX;
        pitch = -this.mouseY;
      }
      return {
        pitch, roll, throttleDelta,
        boost: keys.has('Space') || this.mouseBoost,
        flaps: keys.has('KeyF'),
      };
    },
  };

  const ACTION_KEYS = {
    Enter: 'start', NumpadEnter: 'start',
    KeyC: 'camera', KeyP: 'pause', KeyM: 'mute', KeyR: 'restart',
    KeyX: 'drop', KeyH: 'help',
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      keys.add(e.code);
      const action = ACTION_KEYS[e.code];
      if (action) pressed.add(action);
      pressed.add('any');
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    // A gentle dead-zone so a parked cursor does not bank the plane.
    input.mouseX = Math.abs(nx) < 0.08 ? 0 : Math.sign(nx) * Math.min(1, (Math.abs(nx) - 0.08) * 1.7);
    input.mouseY = Math.abs(ny) < 0.08 ? 0 : Math.sign(ny) * Math.min(1, (Math.abs(ny) - 0.08) * 1.7);
    input.mouseActive = true;
  });
  canvas.addEventListener('pointerdown', () => {
    input.mouseBoost = true;
    pressed.add('start');
    pressed.add('any');
  });
  window.addEventListener('pointerup', () => { input.mouseBoost = false; });
  return input;
}
