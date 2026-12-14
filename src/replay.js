// replay.js: shot replays, the part with no pictures (Phase 15 Part D). What gets kept of a shot, which
// cameras film it, when each one cuts in, and when a replay may play by itself. course/replays.js
// plays them; this file only works things out, so the tests can check it (tests/replay.test.mjs).
//
// A replay is a short film (about 5-8 s). Its time runs in two clocks: the film's own (real seconds,
// from 0 to plan.total) and the shot's (seconds since impact, as in res.samples; negative during the
// swing). Each segment of the film is one camera and a stretch of the shot played at a rate
// (0.25 = a quarter of real speed, 3 = three times as fast).
import { samplePath } from './physics.js';

export const KEEP = 20;          // shots kept for replays
export const SWING_SAMPLES = 30; // points of the swing timeline sent with a shot
export const SWING_SLOW = 0.25;  // the swing through impact at a quarter speed
const PRE = 0.3, POST = 0.1;     // the slow swing: from 0.3 s before impact to just after

// ---------- what's kept ----------
// The swing as [seconds before impact (negative), club angle], at most n points, from the last 2 s
export function swingTimeline(points, impactT, n = SWING_SAMPLES) {
  const pts = (points || []).filter(p => p[0] <= impactT && p[0] >= impactT - 2);
  if (!pts.length) return null;
  const out = [], step = Math.max(1, pts.length / n);
  for (let i = 0; i < pts.length && out.length < n; i += step) { const p = pts[Math.floor(i)]; out.push([+(p[0] - impactT).toFixed(3), +p[1].toFixed(3)]); }
  const last = pts[pts.length - 1];
  if (out[out.length - 1][0] !== +(last[0] - impactT).toFixed(3)) { if (out.length >= n) out.pop(); out.push([+(last[0] - impactT).toFixed(3), +last[1].toFixed(3)]); }
  return out;
}
// The club angle at time t (seconds, <= 0) of a timeline; past its ends, its first or last angle
export function swingAt(tl, t) {
  if (!tl || !tl.length) return 0;
  if (t <= tl[0][0]) return tl[0][1];
  for (let i = 1; i < tl.length; i++) if (t <= tl[i][0]) { const a = tl[i - 1], b = tl[i], k = (t - a[0]) / ((b[0] - a[0]) || 1); return a[1] + (b[1] - a[1]) * k; }
  return tl[tl.length - 1][1];
}
// A swing made up from the shot itself, for a shot that came without a timeline: back, a pause, through
export function madeUpSwing(res, putt) {
  const sw = res.swing || {}, power = Math.max(0.1, Math.min(1.1, sw.power ?? res.power ?? 0.7));
  const top = putt ? Math.max(0.15, power * 0.6) : Math.min(2.6, 0.9 + power * 1.6);
  const back = Math.min(1.4, Math.max(0.5, (sw.backMs || 900) / 1000)), down = Math.min(0.5, Math.max(0.18, (sw.downMs || (putt ? 350 : 280)) / 1000));
  const tl = [], N = 12;
  for (let i = 0; i <= N; i++) { const k = i / N; tl.push([+(-down - back * (1 - k)).toFixed(3), +(top * (1 - Math.cos(k * Math.PI)) / 2).toFixed(3)]); }
  for (let i = 1; i <= 8; i++) { const k = i / 8; tl.push([+(-down * (1 - k)).toFixed(3), +(top * (1 - k * k)).toFixed(3)]); }
  return tl;
}
// a kept swing worth showing (a real backswing in it), or not (then madeUpSwing)
export const usableSwing = (tl, putt) => !!(tl && tl.length > 4 && Math.max(...tl.map(p => Math.abs(p[1]))) > (putt ? 0.1 : 0.6));
// The club angle the follow-through ends at (as main.js poses the golfer after a shot)
export function followAngle(res, putt) {
  const p = Math.max(0, Math.min(1.1, (res.swing && res.swing.power) ?? res.power ?? 0.7));
  return putt ? -Math.max(0.2, 0.6 * p * 1.05) : -(1.6 + Math.min(1, p + 0.1));
}

// A shot as kept for replays: everything a replay needs, nothing that changes later
export function makeRecord({ res, pid, name, color, hole, par, cup, lie, stroke, no }) {
  return {
    pid, name, color, hole, par, no: no ?? null, lie: lie || res.lie || 'fairway', stroke: stroke || 0,
    club: res.club, res, cup: cup ? { x: cup.x, z: cup.z } : null, at: Date.now(), great: null,
  };
}
// keep the last KEEP shots; the same shot (by hole and number) once
export function keep(list, rec, n = KEEP) {
  const i = rec.no != null ? list.findIndex(r => r.hole === rec.hole && r.no === rec.no && r.pid === rec.pid) : -1;
  if (i >= 0) list.splice(i, 1);
  list.push(rec); while (list.length > n) list.shift();
  return list;
}

// ---------- the shot's times, from its path ----------
export function times(res) {
  const ev = res.events || [], dur = res.duration || (res.samples && res.samples.length ? res.samples[res.samples.length - 1][0] : 0);
  const first = names => { const e = ev.find(e => names.includes(e[1])); return e ? e[0] : null; };
  let land = first(['land', 'splash', 'holed']);
  if (land == null) land = res.landT || dur;
  return { impact: 0, land: Math.min(land, dur), end: dur, holed: first(['holed']) };
}

// ---------- the kind of shot, and the cameras for it ----------
const isPutt = rec => rec.club === 'P' || rec.res.club === 'P';
const cupDist = (rec, p) => (rec.cup ? Math.hypot(p.x - rec.cup.x, p.z - rec.cup.z) : Infinity);
export function shotKind(rec) {
  const res = rec.res;
  if (isPutt(rec)) return 'putt';
  const fromCup = cupDist(rec, res.start);
  return fromCup <= 110 ? 'approach' : 'full'; // within 110 m of the hole it's an approach (a short par 3 too)
}
export const isAce = rec => !!(rec.res.holed && (rec.ace || (rec.stroke === 1 && rec.lie === 'tee')));
export const isChipIn = rec => !!(rec.res.holed && !isPutt(rec) && !isAce(rec));

// The film: a list of segments { cam, s0, s1 (shot time), rate, d (real seconds) }, and the total
export function planReplay(rec) {
  const res = rec.res, kind = shotKind(rec), T = times(res), segs = [];
  const seg = (cam, s0, s1, rate) => { if (s1 > s0 + 1e-3) segs.push({ cam, s0, s1, rate, d: (s1 - s0) / rate }); };
  const fit = (span, maxD, min = 1) => Math.max(min, span / maxD); // a rate that fits a stretch into at most maxD s
  const holed = T.holed != null, drop = holed && (isChipIn(rec) || isAce(rec));
  const dropAt = drop ? Math.max(0, T.holed - 0.6) : T.end; // extra slow motion as it drops in
  if (kind === 'putt') {
    seg('swing', -PRE, POST, SWING_SLOW * 2); // a putt's stroke is short: half speed
    const mid = Math.min(T.end, Math.max(POST + 0.4, T.end * 0.45));
    seg('line', POST, mid, fit(mid - POST, 2.2));
    seg('hole', mid, T.end, fit(T.end - mid, 3));
  } else if (kind === 'approach') {
    seg('swing', -PRE, POST, SWING_SLOW);
    const a = Math.max(POST, T.land - 0.9);
    seg('behind', POST, a, fit(a - POST, 1.6));
    seg('green', a, dropAt, fit(dropAt - a, 3.2));
  } else {
    seg('swing', -PRE, POST, SWING_SLOW);
    const a = Math.max(POST, T.land - 0.9), b = Math.min(dropAt, T.land + 1.1);
    seg('behind', POST, a, fit(a - POST, 1.8));
    seg('landing', a, b, fit(b - a, 2));
    if (dropAt - b > 0.25) seg('roll', b, dropAt, fit(dropAt - b, 1.2));
  }
  if (drop) seg('drop', dropAt, T.end, 0.4);
  segs.push({ cam: 'hold', s0: T.end, s1: T.end, rate: 1, d: 1.2 }); // the distances, as on TV
  let t = 0; for (const s of segs) { s.t0 = t; t += s.d; s.t1 = t; }
  return { kind, segs, total: t, times: T, drop };
}
// Where the film is at real time t: the segment and the shot's time
export function at(plan, t) {
  const segs = plan.segs;
  let s = segs.find(s => t < s.t1) || segs[segs.length - 1];
  const k = Math.max(0, Math.min(s.d, t - s.t0));
  return { seg: s, cam: s.cam, shotT: Math.min(s.s1, s.s0 + k * s.rate), done: t >= plan.total };
}

// ---------- the cameras ----------
// Each camera is a position and a point to look at, for the shot's time s. ground(x, z) is the height.
// The aim line: forward (where the shot was aimed) and right of it (a right-hander stands on its left).
export function frameOf(res) { const fx = Math.sin(res.yaw || 0), fz = -Math.cos(res.yaw || 0); return { fx, fz, rx: -fz, rz: fx }; }
const v = (x, y, z) => [x, y, z];
export function cameraAt(cam, rec, s, ground = () => 0, handed = 'right') {
  const res = rec.res, F = frameOf(res), st = res.start, en = res.end;
  const b = samplePath(res, Math.max(0, s)), ball = { x: b[0], y: b[1], z: b[2] };
  const side = handed === 'left' ? -1 : 1; // the camera faces the golfer from across the ball
  const up = (x, z, h) => Math.max(ground(x, z) + 0.25, ground(x, z) + h);
  const cup = rec.cup || { x: en.x, z: en.z };
  const lookBall = (anchor, near) => { // look at the anchor until the ball comes near it, then at the ball
    const d = Math.hypot(ball.x - anchor.x, ball.z - anchor.z), w = Math.max(0, Math.min(1, 1 - (d - near * 0.3) / near));
    return v(anchor.x + (ball.x - anchor.x) * w, anchor.y + (ball.y - anchor.y) * w, anchor.z + (ball.z - anchor.z) * w);
  };
  let pos, look;
  switch (cam) {
    case 'swing': { // face-on, from across the ball, the golfer and the ball in the frame
      const x = st.x + F.rx * side * 3.3 - F.fx * 0.5, z = st.z + F.rz * side * 3.3 - F.fz * 0.5;
      pos = v(x, up(x, z, 1.05), z); look = v(st.x - F.rx * side * 0.45, ground(st.x, st.z) + 0.8, st.z - F.rz * side * 0.45); break;
    }
    case 'behind': { // behind the golfer, down the line, following the ball up and away
      const x = st.x - F.fx * 6.5 + F.rx * side * 0.9, z = st.z - F.fz * 6.5 + F.rz * side * 0.9;
      pos = v(x, up(x, z, 2.1), z); look = v(ball.x, ball.y + 0.3, ball.z); break;
    }
    case 'landing': { // waiting ahead of where it comes down, off to one side
      const L = res.land || en, ly = ground(L.x, L.z), x = L.x + F.fx * 14 + F.rx * 10, z = L.z + F.fz * 14 + F.rz * 10;
      pos = v(x, up(x, z, 3), z); look = lookBall({ x: L.x, y: ly, z: L.z }, 45); break;
    }
    case 'roll': { // low, beside where it stops
      const x = en.x + F.fx * 5 + F.rx * 2.2, z = en.z + F.fz * 5 + F.rz * 2.2;
      pos = v(x, up(x, z, 0.55), z); look = v(ball.x, ball.y + 0.05, ball.z); break;
    }
    case 'green': { // behind the green, looking back down the shot
      const cy = ground(cup.x, cup.z), x = cup.x + F.fx * 13 + F.rx * 3, z = cup.z + F.fz * 13 + F.rz * 3;
      pos = v(x, up(x, z, 3.2), z); look = lookBall({ x: cup.x, y: cy, z: cup.z }, 35); break;
    }
    case 'line': { // low behind the ball, along the line of the putt
      const x = st.x - F.fx * 3.2 + F.rx * side * 0.35, z = st.z - F.fz * 3.2 + F.rz * side * 0.35;
      pos = v(x, up(x, z, 0.75), z); look = v(ball.x + F.fx * 2.5, ground(ball.x, ball.z) + 0.05, ball.z + F.fz * 2.5); break;
    }
    case 'hole': { // behind the hole, facing the ball as it comes
      const dx = cup.x - st.x, dz = cup.z - st.z, l = Math.hypot(dx, dz) || 1, x = cup.x + dx / l * 1.8, z = cup.z + dz / l * 1.8;
      pos = v(x, up(x, z, 0.4), z); look = v(ball.x, ground(ball.x, ball.z) + 0.03, ball.z); break;
    }
    case 'drop': { // close to the cup, low
      const x = cup.x + F.rx * 1.3 - F.fx * 0.5, z = cup.z + F.rz * 1.3 - F.fz * 0.5;
      pos = v(x, up(x, z, 0.35), z); look = v(cup.x, ground(cup.x, cup.z), cup.z); break;
    }
    default: { // hold: where it finished, from above and behind
      const x = en.x - F.fx * 7 + F.rx * 3, z = en.z - F.fz * 7 + F.rz * 3;
      pos = v(x, up(x, z, 3.5), z); look = v(en.x, ground(en.x, en.z), en.z);
    }
  }
  return { pos, look };
}

// ---------- great shots and automatic replays ----------
// Why a shot is a great one (or null): an ace, a chip-in, a holed putt over 8 m, an approach to within
// 1 m, or an eagle (or better)
export function greatShot(rec, after = {}) {
  const res = rec.res;
  if (res.holed) {
    if (isAce(rec)) return 'ace';
    if (isChipIn(rec)) return 'chip-in';
    if (rec.par && after.strokes && after.strokes <= rec.par - 2) return 'eagle';
    if (isPutt(rec) && (res.total || 0) > 8) return 'long putt';
    return null;
  }
  if (!isPutt(rec) && !res.water && rec.cup && cupDist(rec, res.end) <= 1) return 'stiff';
  return null;
}
// How good, to choose the shots of the round (bigger is better)
export function shotScore(rec) {
  const g = rec.great || greatShot(rec);
  const base = { ace: 100, 'chip-in': 80, eagle: 70, 'long putt': 50, stiff: 40 }[g] || 0, res = rec.res;
  const near = rec.cup && !res.holed && !res.water ? Math.max(0, 10 - cupDist(rec, res.end)) : 0;
  return base + near + Math.min(15, (res.total || 0) / 20) + (res.holed ? 10 : 0);
}
export const greatLabel = g => ({ ace: 'hole in one', 'chip-in': 'chip-in', eagle: 'eagle', 'long putt': 'long putt', stiff: 'stiff approach' }[g] || g);
export function bestShots(list, n = 3) { return list.slice().sort((a, b) => shotScore(b) - shotScore(a)).slice(0, n); }
// The setting: 'auto' is Great shots in Tour Match Play, Off in other rounds
export const autoMode = (setting, tour) => (setting === 'great' ? 'great' : setting === 'off' ? 'off' : tour ? 'great' : 'off');
// May an automatic replay play now? Never on your turn, never while anyone is at address or a ball is moving
export function autoReplayOK({ mode, myTurn, atAddress, ballMoving, replaying, overlay }) {
  if (mode !== 'great') return false;
  return !myTurn && !atAddress && !ballMoving && !replaying && !overlay;
}
// May a replay you asked for play now? Not while it's your turn to swing, nor with a ball in the air
export function askReplayOK({ myTurnToSwing, ballMoving, have }) {
  if (!have) return 'No shots to replay yet';
  if (myTurnToSwing) return "It's your shot: replays wait until after it";
  if (ballMoving) return 'Wait for the ball to stop';
  return '';
}
