// audio.js: all sounds are synthesised with WebAudio (no sound files needed).
let ctx = null, master = null, windGain = null, ambOn = false, muted = false, birdTimer = 0;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  return ctx;
}
// Browsers only allow sound after a click or key press
export function unlockAudio() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); startAmbience(); }
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }
export const isMuted = () => muted;

let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(type, f0, f1, t, a, peak, d, dest = master) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function burst(filterType, freq, q, t, a, peak, d, dest = master) {
  const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  env(g, t, a, peak, d); n.connect(f); f.connect(g); g.connect(dest);
  n.start(t, Math.random()); n.stop(t + a + d + 0.05);
}

// The strike: a driver "thwack", an iron "click", a putter "tock".
export function playStrike(kind, power = 1) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005, p = 0.4 + 0.6 * power;
  if (kind === 'putter') { tone('sine', 900, 600, t, 0.002, 0.35 * p, 0.09); burst('bandpass', 2500, 2, t, 0.001, 0.12 * p, 0.03); return; }
  if (kind === 'wood') {
    tone('sine', 160, 70, t, 0.002, 0.9 * p, 0.12);
    burst('bandpass', 1800, 0.9, t, 0.001, 0.9 * p, 0.09);
    tone('triangle', 2400, 2100, t, 0.001, 0.12 * p, 0.25);
    return;
  }
  burst('highpass', 3000, 0.7, t, 0.001, 0.7 * p, 0.035);
  burst('bandpass', 1200, 1.5, t, 0.001, 0.5 * p, 0.06);
  tone('sine', 220, 120, t, 0.002, 0.45 * p, 0.07);
  if (kind === 'wedge') burst('lowpass', 600, 0.8, t + 0.01, 0.005, 0.25 * p, 0.12); // a bit of turf
}

// A practice swing: just the swish of the club through the air
export function playWhoosh(power = 1) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005, p = 0.3 + 0.7 * Math.min(1, power);
  burst('bandpass', 700 + 900 * p, 1.4, t, 0.06, 0.22 * p, 0.18);
}

export function playLand(surf, speed = 10) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005, v = Math.min(1, speed / 30) * 0.8 + 0.1;
  if (surf === 'water') { playSplash(); return; }
  if (surf === 'sand') { burst('bandpass', 900, 0.6, t, 0.005, 0.35 * v, 0.25); return; }
  if (surf === 'mat') { tone('sine', 300, 200, t, 0.002, 0.2 * v, 0.06); return; }
  burst('lowpass', surf === 'green' ? 900 : 500, 0.8, t, 0.002, 0.45 * v, 0.1);
  tone('sine', surf === 'green' ? 180 : 120, 80, t, 0.002, 0.3 * v, 0.08);
}
export function playSplash() {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005;
  burst('lowpass', 1400, 0.6, t, 0.01, 0.7, 0.45);
  burst('bandpass', 3500, 1.2, t + 0.05, 0.02, 0.2, 0.5);
}
export function playTree() {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005;
  tone('square', 420, 300, t, 0.001, 0.12, 0.05);
  burst('highpass', 4000, 0.5, t + 0.01, 0.04, 0.25, 0.4); // leaves
}
export function playCup() {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.005;
  tone('sine', 1300, 1100, t, 0.001, 0.3, 0.08); tone('sine', 900, 800, t + 0.09, 0.001, 0.25, 0.1); tone('sine', 700, 650, t + 0.16, 0.001, 0.2, 0.12);
}
export function playClick() { if (!ensure() || muted) return; tone('sine', 1500, 1500, ctx.currentTime, 0.001, 0.05, 0.03); }

// Birdsong and wind that gets louder as the wind gets stronger
function startAmbience() {
  if (ambOn || !ctx) return; ambOn = true;
  const n = noise(); n.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
  windGain = ctx.createGain(); windGain.gain.value = 0.02;
  n.connect(f); f.connect(windGain); windGain.connect(master); n.start();
}
export function setWindLevel(speed) {
  if (!windGain) return;
  windGain.gain.setTargetAtTime(0.012 + Math.min(1, speed / 9) * 0.09, ctx.currentTime, 0.5);
}
export function tickAmbience(dt) {
  if (!ctx || muted || !ambOn) return;
  birdTimer -= dt;
  if (birdTimer > 0) return;
  birdTimer = 1.5 + Math.random() * 5;
  const t = ctx.currentTime + 0.02, base = 2600 + Math.random() * 2200, n = 2 + Math.floor(Math.random() * 4);
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, g = ctx.createGain();
  g.gain.value = 0.05 + Math.random() * 0.05;
  if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); pan.connect(master); } else g.connect(master);
  for (let i = 0; i < n; i++) {
    const s = t + i * (0.09 + Math.random() * 0.06);
    tone('sine', base * (1 + Math.random() * 0.2), base * (0.75 + Math.random() * 0.5), s, 0.005, 0.5, 0.06 + Math.random() * 0.05, g);
  }
}
