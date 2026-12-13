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

// ---------- ambience: gusting wind and birdsong ----------
let windFilter = null, windBase = 0.004, windTarget = 0.004, gustT = 0, windSpeed = 0;
function startAmbience() {
  if (ambOn || !ctx) return; ambOn = true;
  const n = noise(); n.loop = true;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 380; windFilter.Q.value = 0.6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  n.connect(windFilter); windFilter.connect(lp); lp.connect(windGain); windGain.connect(master); n.start();
}
// The wind is quiet most of the time and comes in gusts; stronger wind, stronger and more frequent gusts
export function setWindLevel(speed) { windSpeed = speed; windBase = 0.002 + Math.min(1, speed / 9) * 0.012; }

function tickWind(dt) {
  if (!windGain) return;
  gustT -= dt;
  if (gustT <= 0) {
    const k = Math.min(1, windSpeed / 9);
    gustT = 2.5 + Math.random() * (7 - 4 * k);
    windTarget = windBase * (Math.random() < 0.45 + 0.4 * k ? 2.2 + Math.random() * 2.5 * (0.4 + k) : 1);
    windFilter.frequency.setTargetAtTime(300 + Math.random() * 300 + k * 250, ctx.currentTime, 1.2);
  }
  windGain.gain.setTargetAtTime(Math.min(0.09, windTarget), ctx.currentTime, 0.9);
  if (Math.random() < dt * 0.4) windTarget = windBase; // gusts die away again
}

// One bird phrase. Three kinds: a quick descending "tsee-tsee", a fast trill, and a two-note whistle.
// Notes glide and warble a little, and everything goes through a soft filter so they sound further off.
function birdPhrase() {
  const t0 = ctx.currentTime + 0.02, kind = Math.random();
  const out = ctx.createGain(); out.gain.value = 0.018 + Math.random() * 0.022;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  out.connect(lp); if (pan) { pan.pan.value = Math.random() * 1.8 - 0.9; lp.connect(pan); pan.connect(master); } else lp.connect(master);
  const note = (at, f0, f1, len, vib = 0) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 30 + Math.random() * 25; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(at); l.stop(at + len + 0.02); }
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(1, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + len + 0.02);
  };
  if (kind < 0.4) { // descending chirps
    const f = 3800 + Math.random() * 1500, n = 2 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) note(t0 + i * 0.16, f * (1 - i * 0.04), f * 0.72, 0.09, 60);
  } else if (kind < 0.7) { // trill
    const f = 4200 + Math.random() * 1200, n = 6 + (Math.random() * 8 | 0);
    for (let i = 0; i < n; i++) note(t0 + i * 0.055, f, f * 0.93, 0.04);
  } else { // "tea-cher" two-note whistle, repeated
    const hi = 3200 + Math.random() * 800, lo = hi * 0.78, r = 2 + (Math.random() * 2 | 0);
    for (let i = 0; i < r; i++) { note(t0 + i * 0.34, hi, hi * 1.02, 0.12, 25); note(t0 + i * 0.34 + 0.14, lo, lo * 0.97, 0.14, 25); }
  }
}

export function tickAmbience(dt) {
  if (!ctx || muted || !ambOn) return;
  tickWind(dt);
  birdTimer -= dt;
  if (birdTimer > 0) return;
  birdTimer = 3 + Math.random() * 9;
  birdPhrase();
  if (Math.random() < 0.3) setTimeout(() => { if (!muted) birdPhrase(); }, 600 + Math.random() * 1500); // another bird answers
}

// ---------- golf cart: an electric hum that rises with speed, and tyre rumble ----------
let cart = null;
export function setCartSound(speed, on) {
  if (!ensure() || !ambOn) return;
  if (!cart) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0;
    const rn = noise(); rn.loop = true; const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 220; const rg = ctx.createGain(); rg.gain.value = 0;
    o.connect(f); o2.connect(f); f.connect(g); g.connect(master); rn.connect(rf); rf.connect(rg); rg.connect(master);
    o.start(); o2.start(); rn.start();
    cart = { o, o2, f, g, rg };
  }
  const v = Math.min(1, Math.abs(speed) / 18), t = ctx.currentTime;
  cart.o.frequency.setTargetAtTime(70 + v * 150, t, 0.15); cart.o2.frequency.setTargetAtTime(140 + v * 300, t, 0.15);
  cart.f.frequency.setTargetAtTime(300 + v * 900, t, 0.2);
  cart.g.gain.setTargetAtTime(on && !muted ? 0.012 + v * 0.035 : 0, t, 0.2);
  cart.rg.gain.setTargetAtTime(on && !muted ? v * 0.08 : 0, t, 0.2);
}

// A soft bump (the cart hitting something)
export function playBump() {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 110, 60, t, 0.003, 0.35, 0.12); burst('lowpass', 500, 0.7, t, 0.002, 0.25, 0.08);
}
// "Your turn": a short, friendly two-note chime
export function playTurn() {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.01;
  tone('sine', 660, 660, t, 0.005, 0.18, 0.18); tone('sine', 990, 990, t + 0.14, 0.005, 0.18, 0.28);
}

// ---------- footsteps ----------
export function playStep(surf = 'rough', run = false) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + 0.003, v = run ? 0.09 : 0.06;
  if (surf === 'path') { burst('bandpass', 1800, 1.5, t, 0.002, v * 0.9, 0.05); tone('sine', 140, 90, t, 0.002, v * 0.5, 0.04); return; }
  if (surf === 'sand') { burst('bandpass', 1200, 0.7, t, 0.01, v * 1.2, 0.14); return; }
  // grass: a soft brush and a dull thud
  burst('bandpass', 2400 + Math.random() * 1200, 0.9, t, 0.004, v * (surf === 'rough' ? 1 : 0.7), 0.07 + (surf === 'rough' ? 0.04 : 0));
  tone('sine', 90, 60, t, 0.002, v * 0.6, 0.05);
}

// Jumping: a soft whoosh on take-off, a thud (and a brush of grass or sand) on landing
export function playJump(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  burst('bandpass', 900, 0.8, t, 0.05, 0.05 * gain, 0.18);
  tone('sine', 120, 70, t, 0.004, 0.04 * gain, 0.06);
}
export function playJumpLand(surf = 'rough', gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 110, 45, t, 0.002, 0.16 * gain, 0.12);
  if (surf === 'path') burst('bandpass', 1600, 1.4, t, 0.002, 0.08 * gain, 0.06);
  else burst('bandpass', surf === 'sand' ? 1100 : 2200, 0.8, t, 0.004, 0.09 * gain, surf === 'sand' ? 0.18 : 0.1);
}

// Emotes. gain 0..1 makes golfers further away quieter.
// A clap: two short bursts of filtered noise (the palms) with a little body
export function playClap(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003, f = 1100 + Math.random() * 500;
  burst('bandpass', f, 1.1, t, 0.001, 0.32 * gain, 0.045);
  burst('highpass', 2600, 0.7, t + 0.004, 0.001, 0.12 * gain, 0.03);
  tone('sine', 220, 150, t, 0.001, 0.04 * gain, 0.03);
}
// A laugh: five "ha"s, a buzzy voice through two vowel filters, falling in pitch
export function playLaugh(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t0 = ctx.currentTime + 0.01, base = 190 + Math.random() * 60;
  for (let i = 0; i < 5; i++) {
    const t = t0 + i * 0.17, f0 = base * (1.12 - i * 0.05);
    const o = ctx.createOscillator(), g = ctx.createGain(), out = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 1.06, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + 0.13);
    env(g, t, 0.015, 1, 0.11); o.connect(g);
    for (const [fq, q, v] of [[800, 5, 0.09], [1250, 6, 0.06]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; const vg = ctx.createGain(); vg.gain.value = v * gain; g.connect(bp); bp.connect(vg); vg.connect(out); }
    out.connect(master); o.start(t); o.stop(t + 0.2);
    burst('bandpass', 1800, 0.8, t, 0.005, 0.03 * gain, 0.05); // the breathy "h"
  }
}
// Celebrate: a quick rising whistle
export function playCheer(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.01;
  tone('sine', 900, 1800, t, 0.03, 0.06 * gain, 0.28); tone('sine', 1800, 1500, t + 0.33, 0.02, 0.05 * gain, 0.2);
}
// Opening a can: "pssht"
export function playCanOpen(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  tone('square', 1800, 900, t, 0.001, 0.03 * gain, 0.015);
  burst('highpass', 4500, 0.6, t + 0.01, 0.01, 0.12 * gain, 0.35);
}

// A dropped beer: a soft splat and a short fizz of foam
export function playSpill(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  burst('bandpass', 900, 0.8, t, 0.004, 0.22 * gain, 0.12);
  burst('highpass', 3800, 0.5, t + 0.05, 0.05, 0.07 * gain, 0.7);
  tone('sine', 300, 140, t, 0.003, 0.06 * gain, 0.08);
}

// The beer cart's horn: a cheerful "beep beep"
export function playHorn(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  for (const s of [0, 0.22]) { tone('square', 415, 410, t + s, 0.01, 0.05 * gain, 0.13); tone('square', 520, 515, t + s, 0.01, 0.04 * gain, 0.13); }
}

// VOLT kicks in: two heartbeats and an electric hum
export function playCharge(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  for (const s of [0, 0.32]) { tone('sine', 70, 48, t + s, 0.01, 0.3 * gain, 0.13); tone('sine', 62, 44, t + s + 0.14, 0.01, 0.2 * gain, 0.12); }
  tone('sawtooth', 110, 220, t + 0.6, 0.05, 0.035 * gain, 0.5);
  burst('bandpass', 2400, 4, t + 0.6, 0.02, 0.05 * gain, 0.4);
}
// A charged strike: a short electric zap
export function playZap(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.01;
  tone('sawtooth', 1800, 300, t, 0.002, 0.06 * gain, 0.16);
  burst('highpass', 5000, 1, t, 0.002, 0.12 * gain, 0.12);
}

// Knocked over by a cart: a vocal "oof", then a thud when the body hits the ground
export function playOof(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.005, f0 = 150 + Math.random() * 40;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * 1.3, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + 0.28);
  env(g, t, 0.02, 1, 0.26); o.connect(g);
  for (const [fq, q, v] of [[520, 5, 0.12], [900, 6, 0.05]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; const vg = ctx.createGain(); vg.gain.value = v * gain; g.connect(bp); bp.connect(vg); vg.connect(master); }
  o.start(t); o.stop(t + 0.35);
}
export function playBodyThud(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 85, 40, t, 0.003, 0.3 * gain, 0.2); burst('lowpass', 380, 0.7, t, 0.003, 0.22 * gain, 0.12);
}

// Beer: a gulp (a low bubbly "glk") and a happy hiccup
export function playGulp(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 240, 120, t, 0.01, 0.13 * gain, 0.09);
  tone('sine', 420, 300, t + 0.05, 0.005, 0.05 * gain, 0.05);
}
export function playHiccup(gain = 1) {
  if (!ensure() || muted || gain < 0.02) return;
  const t = ctx.currentTime + 0.003;
  tone('triangle', 520, 900, t, 0.005, 0.09 * gain, 0.07);
  burst('bandpass', 1500, 2, t, 0.003, 0.04 * gain, 0.05);
}

// ---------- the gallery (Tour Match Play) ----------
// A murmur that loops while the crowd chats (it fades out at address), and reactions after a shot:
// applause (a buffer of many people clapping, made once), a roar, an "ooh" and an "aww" (a few
// buzzy voices gliding through vowel filters). gain 0..1 is how near the crowd is.
let murmur = null, applauseBuf = null;
function applauseBuffer() {
  if (applauseBuf) return applauseBuf;
  const sr = ctx.sampleRate, len = Math.floor(sr * 4.5), b = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let p = 0; p < 70; p++) { // 70 people clapping, each at their own pace and brightness
      const rate = 3.6 + Math.random() * 2.6, bright = 0.3 + Math.random() * 0.7, amp = 0.05 + Math.random() * 0.06;
      let t = Math.random() * 0.35, lp = 0;
      while (t < 4.4) {
        const i0 = Math.floor(t * sr), n = Math.floor(sr * (0.012 + Math.random() * 0.01));
        for (let i = 0; i < n && i0 + i < len; i++) { const x = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.3)); lp += (x - lp) * bright; d[i0 + i] += lp * amp; }
        t += 1 / rate * (0.85 + Math.random() * 0.3);
      }
    }
  }
  applauseBuf = b; return b;
}
function playApplause(t, peak, dur) {
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = applauseBuffer();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.25);
  g.gain.setValueAtTime(peak, t + dur * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(g); g.connect(master); s.start(t, Math.random() * 0.2); s.stop(t + dur + 0.05);
}
// a few voices together, gliding from f0 to f1 (times the voice's own pitch) through vowel formants
function voices(t, n, f0, f1, len, formants, peak) {
  const out = ctx.createGain(); out.gain.value = 1; out.connect(master);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + len * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  for (const [fq, q, v] of formants) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; const vg = ctx.createGain(); vg.gain.value = v; g.connect(bp); bp.connect(vg); vg.connect(out); }
  for (let i = 0; i < n; i++) {
    const o = ctx.createOscillator(), p = 110 + Math.random() * 190, at = t + Math.random() * 0.12; o.type = 'sawtooth';
    o.frequency.setValueAtTime(p * f0, at); o.frequency.exponentialRampToValueAtTime(p * f1, at + len * 0.85);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 4 + Math.random() * 3; vg.gain.value = p * 0.02; vib.connect(vg); vg.connect(o.frequency);
    o.connect(g); o.start(at); o.stop(t + len + 0.05); vib.start(at); vib.stop(t + len + 0.05);
  }
}
// level 0..1 (0 = silent); it moves there over about a second
export function setCrowdMurmur(level) {
  if (!ensure() || !ambOn) return;
  if (!murmur) {
    if (level <= 0) return;
    const n = noise(); n.loop = true; const g = ctx.createGain(); g.gain.value = 0;
    const out = ctx.createGain(); out.gain.value = 1;
    for (const [fq, q, v] of [[320, 1.2, 0.5], [750, 1.6, 0.35], [1500, 2, 0.15]]) { // babble: a few talking-ish bands that come and go
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q;
      const vg = ctx.createGain(); vg.gain.value = v; const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.6 + Math.random(); lg.gain.value = v * 0.6; lfo.connect(lg); lg.connect(vg.gain); lfo.start();
      n.connect(bp); bp.connect(vg); vg.connect(out);
    }
    out.connect(g); g.connect(master); n.start(); murmur = { g };
  }
  murmur.g.gain.setTargetAtTime(muted ? 0 : Math.max(0, Math.min(1, level)) * 0.05, ctx.currentTime, 0.33);
}
// kind: 'polite', 'big', 'roar', 'ooh', 'aww'
export function playCrowd(kind, gain = 1) {
  if (!ensure() || muted || gain < 0.03) return;
  const t = ctx.currentTime + 0.02;
  if (kind === 'polite') playApplause(t, 0.5 * gain, 2.6);
  else if (kind === 'big') { playApplause(t, 0.85 * gain, 4.2); for (let i = 0; i < 2; i++) tone('sine', 1700, 2300, t + 0.4 + i * 0.9 + Math.random() * 0.3, 0.05, 0.03 * gain, 0.35); }
  else if (kind === 'roar') {
    voices(t, 10, 1, 1.35, 2.6, [[700, 2, 0.5], [1150, 3, 0.35]], 0.22 * gain);
    burst('bandpass', 1000, 0.6, t, 0.2, 0.25 * gain, 2.4);
    playApplause(t + 0.3, 1.0 * gain, 4.6);
    for (let i = 0; i < 3; i++) tone('sine', 1600, 2600, t + 0.5 + i * 0.7 + Math.random() * 0.3, 0.05, 0.04 * gain, 0.4);
  } else if (kind === 'ooh') voices(t, 9, 1, 1.25, 1.3, [[330, 3, 0.7], [800, 4, 0.2]], 0.2 * gain);
  else if (kind === 'aww') voices(t, 9, 1.3, 0.85, 1.4, [[680, 3, 0.55], [1050, 4, 0.3]], 0.2 * gain);
}
