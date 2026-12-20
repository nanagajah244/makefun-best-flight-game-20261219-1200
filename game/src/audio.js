// audio.js — every sound is synthesised with WebAudio: the puttering
// radial engine (pitch follows throttle), ring chimes that climb with
// your combo, a mail-drop whistle, touchdown thumps and the stall horn.
// No audio files, nothing loaded. Starts on the first key or click,
// as browsers require a gesture before sound.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    // Engine: two detuned saws through a low-pass, gain by throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator();
    sub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter); sub.connect(filter);
    filter.connect(engineGain); engineGain.connect(ctx.destination);
    engineOsc.start(); sub.start();
    engineOsc._sub = sub; engineOsc._filter = filter;
    // Wind: filtered noise, gain by airspeed.
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.buffer = buf; noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 700;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(windFilter); windFilter.connect(windGain);
    windGain.connect(ctx.destination);
    noise.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    // Called every frame while flying.
    engine(throttle, speed, boosting) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const rpm = 52 + throttle * 95 + (boosting ? 26 : 0);
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
      engineOsc._sub.frequency.setTargetAtTime(rpm * 0.5 + 2, t, 0.08);
      engineOsc._filter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
      engineGain.gain.setTargetAtTime(muted ? 0 : 0.015 + throttle * 0.05, t, 0.1);
      windGain.gain.setTargetAtTime(muted ? 0 : Math.min(0.05, speed * 0.00055), t, 0.15);
    },
    silence() {
      if (!ctx) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      windGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    ring(combo) {
      const base = 660 * Math.pow(1.122, Math.min(combo, 6));
      tone(base, 0.28, 'sine', 0.18);
      tone(base * 1.5, 0.34, 'sine', 0.13, null, 0.07);
    },
    miss() { tone(220, 0.25, 'triangle', 0.12, 165); },
    drop() { tone(1150, 0.7, 'sine', 0.09, 340); },
    delivered() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.16, null, i * 0.09)); },
    thump(hard) { tone(hard ? 62 : 88, 0.32, 'sine', hard ? 0.34 : 0.2, 40); },
    splash() { tone(300, 0.5, 'triangle', 0.16, 90); },
    stallHorn() { tone(440, 0.16, 'square', 0.05); },
    fuel() { tone(880, 0.18, 'sine', 0.14); tone(1320, 0.24, 'sine', 0.12, null, 0.09); },
    fanfare() { [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, 'triangle', 0.17, null, i * 0.13)); },
    gameOver() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.16, null, i * 0.17)); },
  };
}
