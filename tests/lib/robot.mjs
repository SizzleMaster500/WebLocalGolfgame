// A robot golfer for the course tests: it asks the caddy (course/caddy.js: every shot worked out with the
// real physics) what to play, then hits it with a golfer's mistakes, and keeps the score by the rules
// (water: a penalty and a drop where it went in; out of bounds: stroke and distance).
// Mistakes (normal spread, seeded so a run is repeatable):
//   full shots: aim off by a normal spread of 4° (two in three shots within ±4°) and the distance off by
//               6% the same way (the brief's example); chips and pitches a little less
//   putts:      finishing about 0.3 m off for every 5 m of putt along the line, and a little off line
import { simulateShot, CLUBS, mulberry32 } from '../../src/physics.js';
import { caddyAdvice } from '../../src/course/caddy.js';
import { waterDrop, GIMME_M } from '../../src/course/rules.js';

export const BAG = CLUBS.filter(c => c.id !== '3i');
const fmt = m => `${Math.round(m)} m`;
const AIM_SD = 4 * Math.PI / 180, DIST_SD = 0.06;

// a normal random number (Box-Muller) from a seeded generator
function gauss(rnd) { const u = Math.max(1e-9, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// One hole. Returns { strokes, shots: [{ surf, trees, water, ob }] }.
export function playHole(W, tee, rnd, opts = {}) {
  const cup = { x: W.cupX, z: W.cupZ }, t = W.tees[tee] || W.tees.back, max = opts.max ?? W.par + 5;
  // the golfer's spread of mistakes (the default: the normal golfer above); skill { aim (radians), dist, putt (x the putting error) }
  const sk = opts.skill || {}, aimSd = sk.aim ?? AIM_SD, distSd = sk.dist ?? DIST_SD, puttK = sk.putt ?? 1;
  let ball = { x: t.x, z: t.z, lie: 'tee' }, strokes = 0, teeShot = true;
  const shots = [];
  while (strokes < max) {
    const d = Math.hypot(cup.x - ball.x, cup.z - ball.z);
    if ((ball.lie === 'green') && d <= GIMME_M) { strokes++; break; } // a tap-in
    const wind = opts.wind || { x: 0, z: 0 };
    const a = caddyAdvice({ W, ball, cup, wind, bag: BAG, fmt, par: W.par, holeN: W.n, shotNo: strokes, teeShot, level: 'pro', seed: Math.floor(rnd() * 1e6) });
    const club = BAG.find(c => c.id === a.club) || BAG.find(c => c.putter);
    let yaw = a.yaw, power = a.power;
    if (club.putter) {
      yaw += gauss(rnd) * Math.atan2((0.08 + 0.015 * d) * puttK, Math.max(1, d));
      power *= 1 + gauss(rnd) * (0.3 / 5) * puttK; // about 0.3 m for every 5 m
    } else {
      const k = power < 0.8 ? 0.6 : 1; // part swings: a little less
      yaw += gauss(rnd) * aimSd * k;
      power = Math.min(1, Math.max(0.15, power * (1 + gauss(rnd) * distSd * k)));
    }
    const y = W.height(ball.x, ball.z) + (ball.lie === 'tee' && !club.putter ? 0.025 : 0);
    const r = simulateShot(W, { x: ball.x, y, z: ball.z }, club, { power, raw: power, acc: 0, tempo: 2 }, yaw, ball.lie, wind, rnd);
    strokes++; teeShot = false;
    const s = { surf: r.water ? 'water' : r.surf, trees: r.treeHits > 0, putt: !!club.putter, x: +r.end.x.toFixed(1), z: +r.end.z.toFixed(1) };
    shots.push(s);
    if (r.holed) break;
    if (r.water || r.surf === 'water') { strokes++; const dr = waterDrop(W, r); ball = { x: dr.x, z: dr.z, lie: dr.lie === 'green' ? 'fringe' : dr.lie }; continue; }
    if (r.surf === 'ob') { strokes++; ball = { x: r.start.x, z: r.start.z, lie: ball.lie }; teeShot = ball.lie === 'tee'; continue; }
    ball = { x: r.end.x, z: r.end.z, lie: r.surf === 'path' ? 'rough' : r.surf };
  }
  return { strokes: Math.min(strokes, max), shots };
}

// Rounds on a course (its built hole worlds), how many, a seed, the tee, and the number of the first round
// (it picks the pin: the rounds go through each hole's pins in turn). Returns per hole the strokes and the
// shots (not putts) that hit trees or finished in sand, water or out of bounds, and where the shots finished.
// The course's wind on a hole (the coast: 3-9 m/s from the sea, as turns.js has it), from the robot's random numbers
export function courseWind(W, cw, rnd) {
  if (!cw) return null;
  const t = W.tees.middle, a = t.yaw + ((W.def.sea || 0) + (rnd() * 2 - 1) * cw.spread) * Math.PI / 180, sp = cw.min + rnd() * (cw.max - cw.min);
  return { x: -Math.sin(a) * sp, z: Math.cos(a) * sp };
}
export function playRounds(worlds, rounds, seed, tee = 'championship', first = 0, skill = null, cw = null) {
  const rnd = mulberry32(seed);
  const per = worlds.map(W => ({ n: W.n, par: W.par, total: 0, shots: 0, trees: 0, sand: 0, water: 0, ob: 0, ends: [] }));
  const totals = [];
  for (let k = 0; k < rounds; k++) {
    let sum = 0;
    worlds.forEach((W, i) => {
      W.setPin((first + k) % W.pins.length);
      const wind = courseWind(W, cw, rnd), h = playHole(W, tee, rnd, Object.assign(skill ? { skill, max: W.par + 6 } : {}, wind ? { wind } : {})), p = per[i];
      sum += h.strokes; p.total += h.strokes;
      for (const s of h.shots) { if (s.putt) continue; p.shots++; p.ends.push([s.x, s.z]); if (s.trees) p.trees++; if (s.surf === 'sand') p.sand++; if (s.surf === 'water') p.water++; if (s.surf === 'ob') p.ob++; }
    });
    totals.push(sum);
  }
  for (const p of per) p.avg = p.total / rounds;
  return { per, totals, avg: totals.reduce((a, b) => a + b, 0) / rounds };
}
