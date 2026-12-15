// audio.js: all sounds are synthesised with WebAudio (no sound files needed).
let ctx = null, master = null, limiter = null, windGain = null, ambOn = false, muted = false, birdTimer = 0;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
  // a limiter on everything: whatever happens, nothing comes out louder than this
  const lim = limiter = ctx.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 20; lim.knee.value = 0; lim.attack.value = 0.003; lim.release.value = 0.25;
  master.connect(lim); lim.connect(ctx.destination);
  return ctx;
}
// Browsers only allow sound after a click or key press
export function unlockAudio() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); startAmbience(); }
export function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }
export const isMuted = () => muted;

// Two volume groups for the Options sliders: the crowd (murmur, applause, voices) and the ambience (wind, birds)
let crowdOut = null, ambOut = null, crowdVol = 1, ambVol = 1;
const dbgOff = { murmur: false, wind: false, birds: false }; // tests: switch one background sound off to find a noise
export function debugMute(o) { Object.assign(dbgOff, o); }
function groups() {
  if (!crowdOut) { crowdOut = ctx.createGain(); crowdOut.gain.value = crowdVol; crowdOut.connect(master); ambOut = ctx.createGain(); ambOut.gain.value = ambVol; ambOut.connect(master); }
}
// 0..1 each (Options: "Crowd ambience" and "Wind & birds")
export function setVolumes(crowd, amb) {
  crowdVol = Math.max(0, Math.min(1, crowd)); ambVol = Math.max(0, Math.min(1, amb));
  if (crowdOut) { crowdOut.gain.setTargetAtTime(crowdVol, ctx.currentTime, 0.05); ambOut.gain.setTargetAtTime(ambVol, ctx.currentTime, 0.05); }
}
// A long buffer that loops without a seam: the last second is faded into the first
function seamless(sec, fill, ch = 1) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), x = sr, b = ctx.createBuffer(ch, n, sr), tmp = new Float32Array(n + x);
  for (let c = 0; c < ch; c++) {
    fill(tmp, sr, c); const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = tmp[i];
    for (let i = 0; i < x; i++) { const k = i / x; d[i] = tmp[i] * Math.sqrt(k) + tmp[n + i] * Math.sqrt(1 - k); }
  }
  return b;
}
let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
// ---------- keeping it safe: no sound can spam or pile up ----------
// canPlay(kind, dur): the same kind starts at most once every 120 ms (the ones that can come in bursts:
// tree, bounce, cup, cart bump, splash, clap) and at most 4 copies of a kind play at once; extra calls
// are skipped. And at most about 24 sources sound at once: each tone or noise burst is one, and a whole
// group (a round of applause, a crowd's voices, a bird's phrase) counts as one.
const GAP = { tree: 0.12, land: 0.12, cup: 0.12, bump: 0.12, splash: 0.12, clap: 0.12 };
const playing = {};
let sources = 0;
export const MAX_SOURCES = 24;
function canPlay(kind, dur = 0.3) {
  if (!ensure() || muted) return false;
  const now = ctx.currentTime, p = playing[kind] || (playing[kind] = { last: -1, ends: [] });
  if (now - p.last < (GAP[kind] || 0)) return false;
  p.ends = p.ends.filter(e => e > now); if (p.ends.length >= 4) return false;
  p.last = now; p.ends.push(now + dur); return true;
}
// a source slot for dur seconds (false when the cap is reached)
function slot(dur) { if (sources >= MAX_SOURCES) return false; sources++; setTimeout(() => { sources--; }, (dur + 0.1) * 1000); return true; }
export const debugSources = () => sources;
function tone(type, f0, f1, t, a, peak, d, dest = master) {
  if (!slot(t - ctx.currentTime + a + d)) return;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
  env(g, t, a, peak, d); o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + d + 0.05);
}
function burst(filterType, freq, q, t, a, peak, d, dest = master) {
  if (!slot(t - ctx.currentTime + a + d)) return;
  const n = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = filterType; f.frequency.value = freq; f.Q.value = q;
  env(g, t, a, peak, d); n.connect(f); f.connect(g); g.connect(dest);
  n.start(t, Math.random()); n.stop(t + a + d + 0.05);
}

// The strike: a driver "thwack", an iron "click", a putter "tock".
export function playStrike(kind, power = 1) {
  if (!canPlay('strike', 0.3)) return;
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
  if (!canPlay('whoosh', 0.3)) return;
  const t = ctx.currentTime + 0.005, p = 0.3 + 0.7 * Math.min(1, power);
  burst('bandpass', 700 + 900 * p, 1.4, t, 0.06, 0.22 * p, 0.18);
}

export function playLand(surf, speed = 10) {
  if (!canPlay('land', 0.3)) return;
  const t = ctx.currentTime + 0.005, v = Math.min(1, speed / 30) * 0.8 + 0.1;
  if (surf === 'water') { playSplash(); return; }
  if (surf === 'sand') { burst('bandpass', 900, 0.6, t, 0.005, 0.35 * v, 0.25); return; }
  if (surf === 'mat') { tone('sine', 300, 200, t, 0.002, 0.2 * v, 0.06); return; }
  burst('lowpass', surf === 'green' ? 900 : 500, 0.8, t, 0.002, 0.45 * v, 0.1);
  tone('sine', surf === 'green' ? 180 : 120, 80, t, 0.002, 0.3 * v, 0.08);
}
export function playSplash() {
  if (!canPlay('splash', 0.6)) return;
  const t = ctx.currentTime + 0.005;
  burst('lowpass', 1400, 0.6, t, 0.01, 0.7, 0.45);
  burst('bandpass', 3500, 1.2, t + 0.05, 0.02, 0.2, 0.5);
}
export function playTree() {
  if (!canPlay('tree', 0.45)) return;
  const t = ctx.currentTime + 0.005;
  tone('square', 420, 300, t, 0.001, 0.12, 0.05);
  burst('highpass', 4000, 0.5, t + 0.01, 0.04, 0.25, 0.4); // leaves
}
export function playCup() {
  if (!canPlay('cup', 0.3)) return;
  const t = ctx.currentTime + 0.005;
  tone('sine', 1300, 1100, t, 0.001, 0.3, 0.08); tone('sine', 900, 800, t + 0.09, 0.001, 0.25, 0.1); tone('sine', 700, 650, t + 0.16, 0.001, 0.2, 0.12);
}
// a cowbell in the next field (the alpine course): a hollow, slightly out-of-tune clank; gain falls
// off with distance (alpineProps.js), and one or two knocks as the cow swings its head
export function playCowbell(gain = 1) {
  if (gain < 0.02 || !canPlay('cowbell', 0.8)) return;
  const g = Math.min(1, gain) * 0.05, t0 = ctx.currentTime + 0.01, n = Math.random() < 0.5 ? 1 : 2;
  for (let k = 0; k < n; k++) {
    const t = t0 + k * (0.22 + Math.random() * 0.12), f = 560 + Math.random() * 30;
    tone('triangle', f, f * 0.995, t, 0.002, g, 0.55, ambOut || master);
    tone('sine', f * 2.37, f * 2.35, t, 0.002, g * 0.55, 0.35, ambOut || master);
    tone('sine', f * 3.91, f * 3.9, t, 0.001, g * 0.3, 0.18, ambOut || master);
    burst('bandpass', 2400, 1.5, t, 0.001, g * 0.6, 0.04, ambOut || master);
  }
}
export function playClick() { if (!canPlay('click', 0.05)) return; tone('sine', 1500, 1500, ctx.currentTime, 0.001, 0.05, 0.03); }

// ---------- ambience: gusting wind and birdsong ----------
let windFilter = null, windBase = 0.004, windTarget = 0.004, gustT = 0, windSpeed = 0;
function startAmbience() {
  if (ambOn || !ctx) return; ambOn = true; groups();
  // the wind: 12 s of brown noise (deep, no hiss) that loops without a seam, not the short white-noise loop
  const n = ctx.createBufferSource(); n.loop = true;
  n.buffer = seamless(12, (d, sr) => { let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = b * 6.5; } });
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 380; windFilter.Q.value = 0.6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  n.connect(windFilter); windFilter.connect(lp); lp.connect(windGain); windGain.connect(ambOut); n.start();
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
  windGain.gain.setTargetAtTime(dbgOff.wind ? 0 : Math.min(0.09, windTarget), ctx.currentTime, 0.9);
  if (Math.random() < dt * 0.4) windTarget = windBase; // gusts die away again
}

// One bird phrase. Three kinds: a quick descending "tsee-tsee", a fast trill, and a two-note whistle.
// Notes glide and warble a little, and everything goes through a soft filter so they sound further off.
function birdPhrase() {
  if (!slot(1.5)) return;
  const t0 = ctx.currentTime + 0.02, kind = Math.random();
  const out = ctx.createGain(); out.gain.value = 0.018 + Math.random() * 0.022;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  out.connect(lp); if (pan) { pan.pan.value = Math.random() * 1.8 - 0.9; lp.connect(pan); pan.connect(ambOut); } else lp.connect(ambOut);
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

// ---------- the coast (Kumsal Pines): cicadas in the pines, the sea and gulls by the beach ----------
// setCoast({ cicada, sea }): 0..1 each, from where the camera is (0 everywhere else). Soft, never a drone:
// the cicadas sing in bursts of a few seconds, the waves swell and fall, a gull now and then.
let coastLv = { cicada: 0, sea: 0 }, seaNode = null, seaGain = null, cicT = 2, gullT = 6, seaT = 0;
export function setCoast(lv) { coastLv = Object.assign({ cicada: 0, sea: 0 }, lv || {}); }
function cicadaBurst() {
  if (!slot(4)) return;
  const t0 = ctx.currentTime + 0.05, len = 2 + Math.random() * 2.5, src = ctx.createBufferSource();
  src.buffer = seamless(1, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
  src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4600 + Math.random() * 1200; bp.Q.value = 6;
  const am = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 38 + Math.random() * 20; lg.gain.value = 0.5; am.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
  const g = ctx.createGain(), peak = 0.012 * coastLv.cicada;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + 0.6); g.gain.setValueAtTime(Math.max(0.0002, peak), t0 + len - 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  src.connect(bp); bp.connect(am); am.connect(g); g.connect(ambOut); src.start(t0); src.stop(t0 + len + 0.05); lfo.start(t0); lfo.stop(t0 + len + 0.05);
}
function gullCry() {
  if (!slot(1)) return;
  const t0 = ctx.currentTime + 0.02, n = 2 + (Math.random() * 3 | 0), out = ctx.createGain(); out.gain.value = 0.02 * coastLv.sea; out.connect(ambOut);
  for (let i = 0; i < n; i++) { const o = ctx.createOscillator(), g = ctx.createGain(), at = t0 + i * 0.28, f = 1500 + Math.random() * 300; o.type = 'triangle';
    o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(f * 0.62, at + 0.22); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(1, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + 0.26); }
}
function tickCoast(dt) {
  if (!seaGain && coastLv.sea > 0) { // the sea: deep noise through a low filter, its level swelling with the waves
    seaNode = ctx.createBufferSource(); seaNode.loop = true; seaNode.buffer = seamless(10, d => { let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = b * 5; } });
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; seaGain = ctx.createGain(); seaGain.gain.value = 0;
    seaNode.connect(lp); lp.connect(seaGain); seaGain.connect(ambOut); seaNode.start();
  }
  if (seaGain) { seaT += dt; const swell = 0.5 + 0.5 * Math.sin(seaT * 2 * Math.PI / 6.5) ** 2; seaGain.gain.setTargetAtTime(0.05 * coastLv.sea * (0.35 + 0.65 * swell), ctx.currentTime, 0.4); }
  cicT -= dt; if (cicT <= 0) { cicT = 4 + Math.random() * 7; if (coastLv.cicada > 0.05) cicadaBurst(); }
  gullT -= dt; if (gullT <= 0) { gullT = 7 + Math.random() * 12; if (coastLv.sea > 0.1) gullCry(); }
}

export function tickAmbience(dt) {
  if (!ctx || muted || !ambOn) return;
  tickWind(dt);
  tickCoast(dt);
  birdTimer -= dt;
  if (birdTimer > 0) return;
  birdTimer = 3 + Math.random() * 9;
  if (dbgOff.birds) return;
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
  if (!canPlay('bump', 0.15)) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 110, 60, t, 0.003, 0.35, 0.12); burst('lowpass', 500, 0.7, t, 0.002, 0.25, 0.08);
}
// "Your turn": a short, friendly two-note chime
export function playTurn() {
  if (!canPlay('turn', 0.45)) return;
  const t = ctx.currentTime + 0.01;
  tone('sine', 660, 660, t, 0.005, 0.18, 0.18); tone('sine', 990, 990, t + 0.14, 0.005, 0.18, 0.28);
}

// ---------- footsteps ----------
export function playStep(surf = 'rough', run = false) {
  if (!canPlay('step', 0.15)) return;
  const t = ctx.currentTime + 0.003, v = run ? 0.09 : 0.06;
  if (surf === 'path') { burst('bandpass', 1800, 1.5, t, 0.002, v * 0.9, 0.05); tone('sine', 140, 90, t, 0.002, v * 0.5, 0.04); return; }
  if (surf === 'sand') { burst('bandpass', 1200, 0.7, t, 0.01, v * 1.2, 0.14); return; }
  // grass: a soft brush and a dull thud
  burst('bandpass', 2400 + Math.random() * 1200, 0.9, t, 0.004, v * (surf === 'rough' ? 1 : 0.7), 0.07 + (surf === 'rough' ? 0.04 : 0));
  tone('sine', 90, 60, t, 0.002, v * 0.6, 0.05);
}

// Jumping: a soft whoosh on take-off, a thud (and a brush of grass or sand) on landing
export function playJump(gain = 1) {
  if (gain < 0.02 || !canPlay('jump', 0.25)) return;
  const t = ctx.currentTime + 0.003;
  burst('bandpass', 900, 0.8, t, 0.05, 0.05 * gain, 0.18);
  tone('sine', 120, 70, t, 0.004, 0.04 * gain, 0.06);
}
export function playJumpLand(surf = 'rough', gain = 1) {
  if (gain < 0.02 || !canPlay('jumpLand', 0.2)) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 110, 45, t, 0.002, 0.16 * gain, 0.12);
  if (surf === 'path') burst('bandpass', 1600, 1.4, t, 0.002, 0.08 * gain, 0.06);
  else burst('bandpass', surf === 'sand' ? 1100 : 2200, 0.8, t, 0.004, 0.09 * gain, surf === 'sand' ? 0.18 : 0.1);
}

// Emotes. gain 0..1 makes golfers further away quieter.
// A clap: two short bursts of filtered noise (the palms) with a little body
export function playClap(gain = 1) {
  if (gain < 0.02 || !canPlay('clap', 0.3)) return;
  const t = ctx.currentTime + 0.003, f = 1100 + Math.random() * 500;
  burst('bandpass', f, 1.1, t, 0.001, 0.32 * gain, 0.045);
  burst('highpass', 2600, 0.7, t + 0.004, 0.001, 0.12 * gain, 0.03);
  tone('sine', 220, 150, t, 0.001, 0.04 * gain, 0.03);
}
// A laugh: five "ha"s, a buzzy voice through two vowel filters, falling in pitch
export function playLaugh(gain = 1) {
  if (gain < 0.02 || !canPlay('laugh', 1.2)) return;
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
  if (gain < 0.02 || !canPlay('cheer', 1.2)) return;
  const t = ctx.currentTime + 0.01;
  tone('sine', 900, 1800, t, 0.03, 0.06 * gain, 0.28); tone('sine', 1800, 1500, t + 0.33, 0.02, 0.05 * gain, 0.2);
}
// Opening a can: "pssht"
export function playCanOpen(gain = 1) {
  if (gain < 0.02 || !canPlay('can', 0.4)) return;
  const t = ctx.currentTime + 0.003;
  tone('square', 1800, 900, t, 0.001, 0.03 * gain, 0.015);
  burst('highpass', 4500, 0.6, t + 0.01, 0.01, 0.12 * gain, 0.35);
}

// A dropped beer: a soft splat and a short fizz of foam
export function playSpill(gain = 1) {
  if (gain < 0.02 || !canPlay('spill', 0.8)) return;
  const t = ctx.currentTime + 0.003;
  burst('bandpass', 900, 0.8, t, 0.004, 0.22 * gain, 0.12);
  burst('highpass', 3800, 0.5, t + 0.05, 0.05, 0.07 * gain, 0.7);
  tone('sine', 300, 140, t, 0.003, 0.06 * gain, 0.08);
}

// The beer cart's horn: a cheerful "beep beep"
export function playHorn(gain = 1) {
  if (gain < 0.02 || !canPlay('horn', 0.8)) return;
  const t = ctx.currentTime + 0.003;
  for (const s of [0, 0.22]) { tone('square', 415, 410, t + s, 0.01, 0.05 * gain, 0.13); tone('square', 520, 515, t + s, 0.01, 0.04 * gain, 0.13); }
}

// VOLT kicks in: two heartbeats and an electric hum
export function playCharge(gain = 1) {
  if (gain < 0.02 || !canPlay('charge', 0.8)) return;
  const t = ctx.currentTime + 0.003;
  for (const s of [0, 0.32]) { tone('sine', 70, 48, t + s, 0.01, 0.3 * gain, 0.13); tone('sine', 62, 44, t + s + 0.14, 0.01, 0.2 * gain, 0.12); }
  tone('sawtooth', 110, 220, t + 0.6, 0.05, 0.035 * gain, 0.5);
  burst('bandpass', 2400, 4, t + 0.6, 0.02, 0.05 * gain, 0.4);
}
// A charged strike: a short electric zap
export function playZap(gain = 1) {
  if (gain < 0.02 || !canPlay('zap', 0.4)) return;
  const t = ctx.currentTime + 0.01;
  tone('sawtooth', 1800, 300, t, 0.002, 0.06 * gain, 0.16);
  burst('highpass', 5000, 1, t, 0.002, 0.12 * gain, 0.12);
}

// Knocked over by a cart: a vocal "oof", then a thud when the body hits the ground
export function playOof(gain = 1) {
  if (gain < 0.02 || !canPlay('oof', 0.4)) return;
  const t = ctx.currentTime + 0.005, f0 = 150 + Math.random() * 40;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(f0 * 1.3, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.75, t + 0.28);
  env(g, t, 0.02, 1, 0.26); o.connect(g);
  for (const [fq, q, v] of [[520, 5, 0.12], [900, 6, 0.05]]) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; const vg = ctx.createGain(); vg.gain.value = v * gain; g.connect(bp); bp.connect(vg); vg.connect(master); }
  o.start(t); o.stop(t + 0.35);
}
// One voice: a sawtooth through vowel formants, the pitch and vowel moving over its length. parts: [[t (s),
// pitch (Hz), vowel]], f: a breathy consonant before it ('f') or after it ('ch'). Used for "Fore!" and "Ouch".
function shout(parts, len, gain, cons) {
  const t = ctx.currentTime + 0.01, g = ctx.createGain(), o = ctx.createOscillator(), mix = ctx.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(parts[0][1], t);
  for (const [u, p] of parts.slice(1)) o.frequency.linearRampToValueAtTime(p, t + u);
  const vib = ctx.createOscillator(), vd = ctx.createGain(); vib.frequency.value = 5.5; vd.gain.value = parts[0][1] * 0.02; vib.connect(vd); vd.connect(o.frequency);
  const pre = cons.pre ? cons.pre : 0;
  g.gain.setValueAtTime(0.0001, t + pre); g.gain.linearRampToValueAtTime(gain, t + pre + 0.05); g.gain.setValueAtTime(gain, t + len * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + len);
  o.connect(mix);
  for (let j = 0; j < 3; j++) {
    const bp = ctx.createBiquadFilter(), vg = ctx.createGain(); bp.type = 'bandpass'; bp.Q.value = VOWELS[parts[0][2]][j][1] * 1.4;
    bp.frequency.setValueAtTime(VOWELS[parts[0][2]][j][0], t);
    for (const [u, , v] of parts.slice(1)) bp.frequency.linearRampToValueAtTime(VOWELS[v][j][0], t + u);
    vg.gain.value = VOWELS[parts[0][2]][j][2]; mix.connect(bp); bp.connect(vg); vg.connect(g);
  }
  g.connect(master);
  o.start(t + pre); o.stop(t + len + 0.05); vib.start(t + pre); vib.stop(t + len + 0.05);
  if (cons.f) burst('highpass', 1400, 0.7, t, 0.01, 0.05 * gain / 0.3, pre || 0.1);           // "f"
  if (cons.ch) burst('bandpass', 3200, 1.5, t + len - 0.02, 0.005, 0.06 * gain / 0.3, 0.09); // "ch"
}
// "FORE!": a shout from the player, loud and a bit drawn out
export function playFore(gain = 1) {
  if (!ensure() || gain < 0.02 || !canPlay('fore', 1) || !slot(1)) return;
  shout([[0, 210, 'aw'], [0.12, 245, 'aw'], [0.45, 225, 'aw'], [0.7, 175, 'r']], 0.8, 0.3 * gain, { f: true, pre: 0.08 });
}
// "Ouch!": a spectator who got hit, short and sharp
export function playOuch(gain = 1) {
  if (!ensure() || gain < 0.02 || !canPlay('ouch', 0.5) || !slot(0.5)) return;
  shout([[0, 330, 'ah'], [0.1, 300, 'ah'], [0.26, 230, 'oo']], 0.32, 0.22 * gain, { ch: true });
}
export function playBodyThud(gain = 1) {
  if (gain < 0.02 || !canPlay('thud', 0.3)) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 85, 40, t, 0.003, 0.3 * gain, 0.2); burst('lowpass', 380, 0.7, t, 0.003, 0.22 * gain, 0.12);
}

// Beer: a gulp (a low bubbly "glk") and a happy hiccup
export function playGulp(gain = 1) {
  if (gain < 0.02 || !canPlay('gulp', 0.3)) return;
  const t = ctx.currentTime + 0.003;
  tone('sine', 240, 120, t, 0.01, 0.13 * gain, 0.09);
  tone('sine', 420, 300, t + 0.05, 0.005, 0.05 * gain, 0.05);
}
export function playHiccup(gain = 1) {
  if (gain < 0.02 || !canPlay('hiccup', 0.2)) return;
  const t = ctx.currentTime + 0.003;
  tone('triangle', 520, 900, t, 0.005, 0.09 * gain, 0.07);
  burst('bandpass', 1500, 2, t, 0.003, 0.04 * gain, 0.05);
}

// ---------- the gallery (Tour Match Play) ----------
// A murmur that loops while the crowd chats (it fades out at address), and reactions after a shot.
// Everything is generated (no recordings): applause from about 200 people clapping, each clap a short
// burst through the ring of their own palms, with a light open-air reverb; and "ooh", "aah" and "aww"
// from 20-30 voices with a breathy layer, through vowel filters. gain 0..1 is how near the crowd is.
let murmur = null, crowdBus = null, build = null;
const applauseBufs = [];
// the crowd's output: dry, plus about 18% through a soft generated outdoor reverb (about a second)
function bus() {
  if (crowdBus) return crowdBus;
  const sr = ctx.sampleRate, len = Math.floor(sr * 1.1), ir = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.35; d[i] = lp * Math.exp(-i / sr * 6.5) * (i < sr * 0.012 ? i / (sr * 0.012) : 1); } }
  const dry = ctx.createGain(), conv = ctx.createConvolver(), wet = ctx.createGain();
  conv.buffer = ir; wet.gain.value = 0.18 * 3.2; // (the IR is quiet: this makes the wet part about 18% as loud as the dry)
  groups(); dry.connect(crowdOut); dry.connect(conv); conv.connect(wet); wet.connect(crowdOut);
  crowdBus = dry; return dry;
}
// One round of applause, about 5 s: people start within the first third of a second (the swell),
// clap at their own pace (3-6 a second) and loudness, and stop one by one (the tail-off).
// Each clap is a 5-10 ms burst of noise ringing through that person's palm resonance (900-2,500 Hz, Q 2-4).
function makeApplause(people = 200, dur = 5) {
  const sr = ctx.sampleRate, len = Math.floor(sr * dur), b = ctx.createBuffer(2, len, sr), L = b.getChannelData(0), R = b.getChannelData(1);
  const ring = Math.floor(sr * 0.012);
  for (let p = 0; p < people; p++) {
    const f = 900 + Math.random() * 1600, Q = 2 + Math.random() * 2, w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * Q), a0 = 1 + al, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0, b0 = al / a0;
    const rate = 3 + Math.random() * 3, amp = 0.4 + Math.random() * 0.6, pan = Math.random(), gl = Math.cos(pan * Math.PI / 2) * amp, gr = Math.sin(pan * Math.PI / 2) * amp;
    const stop = dur * 0.4 + dur * 0.55 * Math.pow(Math.random(), 0.6);
    for (let t = Math.random() * 0.35; t < stop; t += (1 / rate) * (0.85 + Math.random() * 0.3)) {
      const i0 = Math.floor(t * sr), n = Math.floor(sr * (0.005 + Math.random() * 0.005)), k = (0.7 + Math.random() * 0.6) * (1 - 0.6 * Math.max(0, (t - stop + 0.7) / 0.7));
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < n + ring && i0 + i < len; i++) {
        const x = i < n ? (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.35)) : 0, y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x; y2 = y1; y1 = y; L[i0 + i] += y * gl * k; R[i0 + i] += y * gr * k;
      }
    }
  }
  // the same loudness every time: scale the full part to a set level
  let e = 0; const a = Math.floor(sr * 0.5), z = Math.floor(sr * 2); for (let i = a; i < z; i++) e += L[i] * L[i] + R[i] * R[i];
  const g = 0.16 / Math.sqrt(e / ((z - a) * 2) || 1); for (let i = 0; i < len; i++) { L[i] *= g; R[i] *= g; }
  return b;
}
// three different rounds, made the first time each is needed; one picked at random each time
function applauseBuffer(i = Math.floor(Math.random() * 3)) {
  return applauseBufs[i] || (applauseBufs[i] = makeApplause());
}
function playApplause(t, peak, dur) {
  if (!slot(t - ctx.currentTime + dur)) return;
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = applauseBuffer();
  // the buffer swells and tails off by itself; this shortens it for a polite round (hold, then fade out)
  g.gain.setValueAtTime(peak, t); g.gain.setValueAtTime(peak, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(g); g.connect(bus()); s.start(t); s.stop(t + dur + 0.05);
}
// The voices of the crowd: 20-30 people (men and women) on a vowel, the pitch following a shape, with a
// breathy layer of noise through the same vowel filters.
//   ooh: rises and falls, about 1.2 s ("oo")    aah: opens up and rises, about 1 s ("uh" to "ah")
//   aww: falls away, about 1.4 s ("aw")         build: the "oohhh" while a putt is tracking (held, see crowdBuild)
const VOWELS = { oo: [[310, 2.2, 1], [870, 2.8, 0.35], [2250, 4, 0.08]], uh: [[520, 2.2, 1], [1190, 2.8, 0.4], [2390, 4, 0.1]], ah: [[760, 2.2, 1], [1220, 2.8, 0.5], [2600, 4, 0.12]], aw: [[580, 2.2, 1], [880, 2.8, 0.45], [2550, 4, 0.1]],
  r: [[480, 2.2, 1], [1150, 2.8, 0.4], [1600, 4, 0.15]] }; // (r: the end of "fore", for shout)
const VOICE_KIND = {
  ooh: { len: 1.2, n: 26, lvl: 1, vowel: 'oo', pitch: [[0, 1], [0.45, 1.28], [1, 0.95]], amp: [[0, 0], [0.4, 1], [1, 0]] },
  aah: { len: 1.0, n: 24, lvl: 1.45, vowel: 'uh', to: 'ah', pitch: [[0, 0.95], [1, 1.22]], amp: [[0, 0], [0.55, 1], [1, 0]] },
  aww: { len: 1.4, n: 26, lvl: 1.4, vowel: 'aw', pitch: [[0, 1.3], [0.25, 1.25], [1, 0.82]], amp: [[0, 0], [0.18, 1], [1, 0]] },
};
const VOICE_GAIN = 0.55; // matched by ear and by level to the applause (see the README's Tour notes)
function crowdVoices(t, kind, peak, out = bus()) {
  const K = VOICE_KIND[kind], len = K.len; if (!slot(t - ctx.currentTime + len + 0.2)) return null;
  const g = ctx.createGain(), mix = ctx.createGain(); g.connect(out); // mix -> the vowel filters -> g
  g.gain.setValueAtTime(0.0001, t); for (const [u, v] of K.amp) g.gain.linearRampToValueAtTime(Math.max(0.0001, v * peak * K.lvl * VOICE_GAIN), t + u * len);
  for (let j = 0; j < 3; j++) { // the vowel: three formant bands (the first one moves for "aah", opening up)
    const [fq, q, v] = VOWELS[K.vowel][j], bp = ctx.createBiquadFilter(), vg = ctx.createGain(); bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(fq, t); if (K.to) bp.frequency.linearRampToValueAtTime(VOWELS[K.to][j][0], t + len * 0.6);
    vg.gain.value = v; mix.connect(bp); bp.connect(vg); vg.connect(g);
  }
  for (let i = 0; i < K.n; i++) {
    const man = Math.random() < 0.6, p = man ? 95 + Math.random() * 60 : 175 + Math.random() * 90, at = t + Math.random() * 0.15, o = ctx.createOscillator(), vg = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(p * K.pitch[0][1], at); for (const [u, v] of K.pitch.slice(1)) o.frequency.linearRampToValueAtTime(p * v * (0.97 + Math.random() * 0.06), at + u * len);
    const vib = ctx.createOscillator(), vd = ctx.createGain(); vib.frequency.value = 4.5 + Math.random() * 2.5; vd.gain.value = p * 0.025; vib.connect(vd); vd.connect(o.frequency);
    vg.gain.value = (0.5 + Math.random() * 0.5) / Math.sqrt(K.n); o.connect(vg); vg.connect(mix);
    o.start(at); o.stop(t + len + 0.2); vib.start(at); vib.stop(t + len + 0.2);
  }
  const n = noise(), ng = ctx.createGain(); ng.gain.value = 0.35; n.connect(ng); ng.connect(mix); n.start(t, Math.random()); n.stop(t + len + 0.2); // breath
  return g;
}
// The murmur: distant chatter. 14 s made once from about a dozen "talkers" per ear (soft noise through a
// broad voice band, switched on and off in syllables and phrases), looping without a seam, through wide
// low filters. (It used to be the 2 s white-noise loop through narrow bands with fast wobbles: that
// droned and buzzed.) level 0..1 (0 = silent); it moves there over about a second.
function murmurBuffer() {
  return seamless(14, (d, sr) => {
    for (let k = 0; k < 12; k++) {
      const f = 250 + Math.random() * 650, w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * 0.8), a0 = 1 + al, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0, b0 = al / a0;
      const rate = 3.5 + Math.random() * 2, amp = 0.5 + Math.random() * 0.5;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0, lp = 0, env = 0, target = 0, nextSyl = 0, talking = Math.random() < 0.6, phraseEnd = Math.random() * 3 * sr;
      for (let i = 0; i < d.length; i++) {
        if (i >= phraseEnd) { talking = !talking; phraseEnd = i + (talking ? 1 + Math.random() * 2.5 : 0.4 + Math.random() * 1.6) * sr; }
        if (i >= nextSyl) { target = talking && Math.random() < 0.8 ? 0.4 + Math.random() * 0.6 : 0; nextSyl = i + sr / rate * (0.7 + Math.random() * 0.6); }
        env += (target - env) * 0.0016;
        lp += ((Math.random() * 2 - 1) - lp) * 0.3;
        const y = b0 * lp - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = lp; y2 = y1; y1 = y;
        d[i] += y * env * amp;
      }
    }
    let e = 0; for (let i = 0; i < d.length; i++) e += d[i] * d[i]; const g = 0.25 / Math.sqrt(e / d.length || 1); for (let i = 0; i < d.length; i++) d[i] *= g;
  }, 2);
}
export function setCrowdMurmur(level) {
  if (!ensure() || !ambOn) return;
  if (!murmur) {
    if (level <= 0) return;
    groups();
    const n = ctx.createBufferSource(); n.buffer = murmurBuffer(); n.loop = true; const g = ctx.createGain(); g.gain.value = 0;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 140; hp.Q.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800; lp.Q.value = 0.5;
    n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(crowdOut); n.start(0, Math.random() * 10); murmur = { g };
    [1, 2, 3].forEach(i => setTimeout(applauseBuffer.bind(null, i - 1), 1500 * i)); // make the applause now, a round at a time, not at the first cheer
  }
  murmur.g.gain.setTargetAtTime(muted || dbgOff.murmur ? 0 : Math.max(0, Math.min(1, level)) * MURMUR_GAIN, ctx.currentTime, 0.33);
}
const MURMUR_GAIN = 0.0036; // (about half the old murmur's level, measured)
// kind: 'polite', 'big', 'roar', 'ooh', 'aah', 'aww', or two joined by '+' (an "aah", then applause)
export function playCrowd(kind, gain = 1) {
  if (gain < 0.03 || !kind || !canPlay('crowd:' + kind, 3)) return;
  const parts = String(kind).split('+');
  if (parts.length > 1) { parts.forEach((k, i) => setTimeout(() => playCrowd(k, gain), i * 650)); return; }
  const t = ctx.currentTime + 0.02;
  endBuild(kind === 'roar' || kind === 'big' ? 0.15 : 0.35);
  if (kind === 'polite') playApplause(t, 0.5 * gain, 2.8);
  else if (kind === 'big') { playApplause(t, 0.8 * gain, 4.6); for (let i = 0; i < 2; i++) tone('sine', 1700, 2300, t + 0.4 + i * 0.9 + Math.random() * 0.3, 0.05, 0.03 * gain, 0.35, bus()); }
  else if (kind === 'roar') {
    crowdVoices(t, 'aah', 1.1 * gain); crowdVoices(t + 0.15, 'ooh', 0.7 * gain);
    burst('bandpass', 1000, 0.6, t, 0.2, 0.2 * gain, 2.4, bus());
    playApplause(t + 0.3, 1.0 * gain, 5);
    for (let i = 0; i < 3; i++) tone('sine', 1600, 2600, t + 0.5 + i * 0.7 + Math.random() * 0.3, 0.05, 0.04 * gain, 0.4, bus());
  } else if (VOICE_KIND[kind]) crowdVoices(t, kind, gain);
}
// The "oohhh" while a long putt tracks towards the hole: call it every frame with level 0..1 (louder and
// higher as the ball gets closer), and 0 to let it go. It drops away when the reaction plays.
export function crowdBuild(level, gain = 1) {
  if (!ensure() || muted) return;
  const now = ctx.currentTime;
  if (level <= 0 || gain < 0.03) { if (build) endBuild(0.4); return; }
  if (!build) {
    const out = ctx.createGain(); out.gain.value = 0.0001; out.connect(bus());
    const mix = ctx.createGain();
    for (const [fq, q, v] of VOWELS.oo) { const bp = ctx.createBiquadFilter(), vg = ctx.createGain(); bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = q; vg.gain.value = v; mix.connect(bp); bp.connect(vg); vg.connect(out); }
    const oscs = [];
    for (let i = 0; i < 24; i++) {
      const man = Math.random() < 0.6, p = man ? 95 + Math.random() * 60 : 175 + Math.random() * 90, o = ctx.createOscillator(), vg = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = p; vg.gain.value = (0.5 + Math.random() * 0.5) / Math.sqrt(24); o.connect(vg); vg.connect(mix); o.start(now + Math.random() * 0.2); oscs.push([o, p]);
    }
    const n = noise(); n.loop = true; const ng = ctx.createGain(); ng.gain.value = 0.35; n.connect(ng); ng.connect(mix); n.start(now);
    build = { out, oscs, n };
  }
  const k = Math.max(0, Math.min(1, level));
  build.out.gain.setTargetAtTime(Math.max(0.0001, (0.25 + 0.75 * k) * gain * 2.1 * VOICE_GAIN), now, 0.12);
  for (const [o, p] of build.oscs) o.frequency.setTargetAtTime(p * (1 + 0.3 * k), now, 0.15);
}
function endBuild(fade) {
  if (!build) return; const b = build, now = ctx.currentTime; build = null;
  b.out.gain.cancelScheduledValues(now); b.out.gain.setTargetAtTime(0.0001, now, fade / 3);
  for (const [o] of b.oscs) o.stop(now + fade + 0.3); b.n.stop(now + fade + 0.3);
}
// tests: listen to the output (a level meter for the crowd sounds)
export function debugMeter() { if (!ensure()) return null; const a = ctx.createAnalyser(); a.fftSize = 2048; limiter.connect(a); return a; } // (after the limiter: what you hear)
