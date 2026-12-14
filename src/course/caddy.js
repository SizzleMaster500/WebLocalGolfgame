// caddy.js: what your caddy says (Tour Match Play). Pure: no three.js, so it can be tested.
// Every piece of advice comes from playing the shot first with the real physics (simulateShot), with a
// perfect strike and no random error, so it is right for this lie, this wind and these slopes:
//  - full shots: every club in the bag at 100%, and the 9 iron and wedges from 95% down to 40% as well;
//    each is aimed so it finishes on the line to the target (allowing for a crosswind), and the one that
//    finishes nearest the target without finding water, out of bounds, a bunker or the trees wins (a full
//    swing beats a part swing when they're within about 3 m of each other);
//  - the target: the pin, or the middle of the green when the pin is tucked near water, sand or the
//    edge, or a lay-up spot a full wedge out on a par 5 that can't be reached safely;
//  - off the tee: the driver, unless it finds trouble, then the longest club that stays in the fairway;
//  - putts: aim points and speeds tried on the real green until it drops, finishing 0.3-0.5 m past;
//    the break is said in cups (1 cup = 10.8 cm) at the hole, the pace as "plays like" and the meter %.
// It is a generator (caddyThink) so the game can spread the sums over a few frames; caddyAdvice runs it
// to the end in one go (the tests).
import { simulateShot, carryAt, lieFactor, mulberry32, flatWorld, PUTT_MAX, CUP_R } from '../physics.js';

export const CUP = 0.108;                       // m: one cup, for the break
const PERFECT = () => 0.5;                      // no random error (finalAccuracy's random parts are all zero)
const swingAt = p => ({ power: p, raw: p, acc: 0, tempo: 2 });
const PARTS = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4];
const PUTT_PAST = 0.4;                          // m past the hole a putt should finish
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawTo = (a, b) => Math.atan2(b.x - a.x, -(b.z - a.z));   // the game's aim angle from a towards b
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const pct = p => `${Math.round(p * 100)}%`;
const BAD_WORD = { water: 'the water', ob: 'out of bounds', sand: 'a bunker', trees: 'the trees' };

// A lighter copy of the world for the caddy's sums: only the trees near the shot, no spectators.
function corridor(W, from, to, extra = 60) {
  const dx = to.x - from.x, dz = to.z - from.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  const P = Object.create(W);
  P.trees = (W.trees || []).filter(t => {
    const px = t.x - from.x, pz = t.z - from.z, a = px * ux + pz * uz, b = Math.abs(px * uz - pz * ux);
    return a > -15 && a < L + extra && b < 30 + Math.max(0, a) * 0.2;
  });
  P.people = null;
  return P;
}
function play(P, ball, club, p, yaw, wind) {
  const y = P.height(ball.x, ball.z) + (ball.lie === 'tee' && !club.putter ? 0.025 : 0);
  return simulateShot(P, { x: ball.x, y, z: ball.z }, club, swingAt(p), yaw, ball.lie, wind, PERFECT);
}
// what's wrong with where a shot finishes: water, out of bounds, sand, trees (it hit one), or null
function troubleOf(r) {
  if (r.water || r.surf === 'water') return 'water';
  if (r.surf === 'ob') return 'ob';
  if (r.surf === 'sand') return 'sand';
  if (r.treeHits) return 'trees';
  return null;
}
const surfAt = (W, x, z) => (W.waterAt && W.waterAt(x, z) ? 'water' : W.surf(x, z));
// water, out of bounds or sand within r m of a point (the worst one), or null
function hazardNear(W, p, r = 10) {
  let worst = null;
  for (const d of [r * 0.4, r * 0.7, r]) for (let k = 0; k < 8; k++) {
    const a = k * Math.PI / 4, s = surfAt(W, p.x + Math.sin(a) * d, p.z + Math.cos(a) * d);
    if (s === 'water') return 'water';
    if (s === 'ob') worst = 'ob'; else if (s === 'sand' && !worst) worst = 'sand';
  }
  return worst;
}
// a tree in the way between where the ball finishes and the target (a canopy over the line in the first 50 m)
function behindTrees(W, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z, L = Math.hypot(dx, dz);
  if (L < 8 || !W.trees) return false;
  const ux = dx / L, uz = dz / L;
  for (const t of W.trees) {
    const px = t.x - from.x, pz = t.z - from.z, a = px * ux + pz * uz;
    if (a < 2 || a > Math.min(50, L - 5)) continue;
    if (Math.abs(px * uz - pz * ux) < (t.cr || 2) * 0.6) return true;
  }
  return false;
}

// Aims a club so the ball finishes on the line to T (the wind and slopes taken into account); a few sims.
function* aimed(P, ball, club, p, T, wind, tries = 2, yaw0) {
  const want = yawTo(ball, T);
  let yaw = yaw0 ?? want, r = play(P, ball, club, p, yaw, wind); yield 1;
  for (let k = 0; k < tries; k++) {
    if (Math.hypot(r.end.x - ball.x, r.end.z - ball.z) < 1) break;
    const d = wrap(want - yawTo(ball, r.end));
    if (Math.abs(d) < 0.001) break;
    yaw = wrap(yaw + d); r = play(P, ball, club, p, yaw, wind); yield 1;
  }
  return { club, p, yaw, r, miss: Math.hypot(r.end.x - T.x, r.end.z - T.z) };
}

// ---------- the target ----------
// is the pin tucked: water or sand within 5 m of it, or the edge of the green within 5 m with trouble
// just beyond it (the trouble side)? which ('water', 'sand', 'ob'), or null
function pinTucked(W, cup) {
  let worst = null;
  for (const d of [2.5, 5]) for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6, x = cup.x + Math.sin(a) * d, z = cup.z + Math.cos(a) * d, s = surfAt(W, x, z);
    if (s === 'water') return 'water';
    if (s === 'sand') worst = 'sand';
    else if (s !== 'green' && s !== 'fringe') {
      const h = hazardNear(W, { x: x + Math.sin(a) * 4, z: z + Math.cos(a) * 4 }, 4); // just over the edge
      if (h === 'water') return 'water';
      if (h && !worst) worst = h;
    }
  }
  return worst;
}
// a par 5 lay-up spot: on the fairway, away from hazards, a full wedge (about 100 m) from the pin if it can
// be reached, or else the safe fairway spot furthest along that can (reach: how far the longest club goes)
function layUpSpot(W, ball, cup, reach) {
  if (!W.info || !W.pointOn) return null;
  const sb = W.info(ball.x, ball.z).s, sc = W.info(cup.x, cup.z).s, L = W.L || sc;
  let best = null, bs = Infinity;
  for (let s = Math.max(sb + 30, 0); s <= Math.min(sc - 60, L); s += 5) {
    const q = W.pointOn(s), d = Math.hypot(q.x - ball.x, q.z - ball.z);
    if (d > reach || surfAt(W, q.x, q.z) !== 'fairway' || hazardNear(W, q, 10)) continue;
    const toPin = Math.hypot(cup.x - q.x, cup.z - q.z);
    const score = toPin >= 80 && toPin <= 120 ? Math.abs(toPin - 100) : 100 + toPin; // a full wedge in, or as close as we can
    if (score < bs) { bs = score; best = { x: q.x, z: q.z, toPin }; }
  }
  return best;
}

// ---------- full shots ----------
// Every club (and the part swings) at a target T; returns the plays sorted best first.
function* shotsTo(W, P, ball, T, wind, bag, opts = {}) {
  const dist = Math.hypot(T.x - ball.x, T.z - ball.z), clubs = bag.filter(c => !c.putter);
  const plays = [];
  for (const c of clubs) {
    const flat = carryAt(c, 1) * lieFactor(ball.lie, c);
    if (flat > dist * 1.35 + 30 || (flat < dist * 0.45 - 25 && c !== clubs[0])) continue; // nowhere near
    const a = yield* aimed(P, ball, c, 1, T, wind, 1);
    plays.push(a);
    // the 9 iron and the wedges: part swings too (only the ones that could come near)
    if (c.kind === 'wedge' || c.id === '9i') {
      const along = a.r.total || 1;
      for (const p of PARTS) {
        const est = along * carryAt(c, p) / carryAt(c, 1);
        if (Math.abs(est - dist) > Math.max(12, dist * 0.2)) continue;
        plays.push(yield* aimed(P, ball, c, p, T, wind, 1));
      }
    }
  }
  for (const a of plays) {
    a.bad = troubleOf(a.r);
    a.blocked = !a.bad && !opts.noTrees && a.r.surf !== 'green' && behindTrees(W, a.r.end, opts.cup || T);
  }
  const ok = plays.filter(a => !a.bad && !a.blocked).sort((x, y) => x.miss - y.miss);
  // a full swing beats a part swing when it finishes within about 3 m as close
  if (ok.length && ok[0].p < 1) { const full = ok.find(a => a.p === 1 && a.miss <= ok[0].miss + 3); if (full) { ok.splice(ok.indexOf(full), 1); ok.unshift(full); } }
  const rest = plays.filter(a => a.bad || a.blocked).sort((x, y) => (x.bad === 'water' || x.bad === 'ob') - (y.bad === 'water' || y.bad === 'ob') || x.miss - y.miss);
  return ok.concat(rest);
}
// one more aiming pass on the chosen shot, so the aim is spot on
function* finish(P, ball, a, T, wind) {
  const b = yield* aimed(P, ball, a.club, a.p, T, wind, 2, a.yaw);
  b.bad = troubleOf(b.r); b.blocked = a.blocked;
  return b.miss <= a.miss + 0.5 || b.bad === a.bad ? b : a;
}
// the power for a given club to finish at T (for "with the 7 iron, about 85%")
function* powerFor(P, ball, club, T, wind, yaw) {
  const dist = Math.hypot(T.x - ball.x, T.z - ball.z);
  let lo = 0.2, hi = 1, r = null;
  for (let k = 0; k < 7; k++) {
    const m = (lo + hi) / 2; r = play(P, ball, club, m, yaw, wind); yield 1;
    const along = (r.end.x - ball.x) * (T.x - ball.x) / dist + (r.end.z - ball.z) * (T.z - ball.z) / dist;
    if (along < dist) lo = m; else hi = m;
  }
  return Math.round((lo + hi) / 2 * 100) / 100;
}

// ---------- putts ----------
// Where a putt crosses the line through the hole (square to the putt), and how far past it stops.
function measurePutt(r, ball, cup) {
  const dx = cup.x - ball.x, dz = cup.z - ball.z, L = Math.hypot(dx, dz) || 1, fx = dx / L, fz = dz / L, rx = -fz, rz = fx;
  const s = r.samples;
  let lat = null, prevA = 0, prevL = 0, maxL = 0, minL = 0;
  for (let i = 0; i < s.length; i++) {
    const px = s[i][1] - ball.x, pz = s[i][3] - ball.z, a = px * fx + pz * fz, l = px * rx + pz * rz;
    if (lat == null && a >= L) lat = i ? prevL + (l - prevL) * (L - prevA) / ((a - prevA) || 1) : l;
    prevA = a; prevL = l;
  }
  const ex = r.end.x - ball.x, ez = r.end.z - ball.z, endA = ex * fx + ez * fz, endL = ex * rx + ez * rz;
  if (lat == null) lat = endL; // it never got there: how far left or right it stopped
  return { lat, past: endA - L, endL, maxL, minL };
}
// Does the putt's path go left of its start-to-finish line and then right (or the other way)? A double break.
function doubleBreak(r) {
  const s = r.samples, a = s[0], b = s[s.length - 1], dx = b[1] - a[1], dz = b[3] - a[3], L = Math.hypot(dx, dz);
  if (L < 4) return null;
  const n = Math.floor(s.length / 2); let first = 0, second = 0;
  for (let i = 1; i < s.length - 1; i++) {
    const off = ((s[i][1] - a[1]) * dz - (s[i][3] - a[3]) * dx) / L; // + = left of the chord
    if (i < n) { if (Math.abs(off) > Math.abs(first)) first = off; } else if (Math.abs(off) > Math.abs(second)) second = off;
  }
  if (Math.abs(first) > 0.04 && Math.abs(second) > 0.04 && Math.sign(first) !== Math.sign(second)) return first > 0 ? ['right', 'left'] : ['left', 'right'];
  return null;
}
// Works out a putt: { o (aim: m right of the hole's centre, at the hole), p (power 0..1), r (the putt
// with the cup in), holed, end }.
export function* puttThink(W, ball, cup, putter) {
  const P = Object.create(W); P.trees = []; P.people = null;
  const N = Object.create(P); N.cupX = null; N.cups = null; // no cup: see where it would go on past
  const dx = cup.x - ball.x, dz = cup.z - ball.z, L = Math.hypot(dx, dz) || 0.01, rx = -dz / L, rz = dx / L;
  const maxO = L > 15 ? 4 : 2, calm = { x: 0, z: 0 };
  const go = (o, p) => play(N, { x: ball.x, z: ball.z, lie: ball.lie }, putter, p, yawTo(ball, { x: cup.x + rx * o, z: cup.z + rz * o }), calm);
  // a secant search on each (the aim moves where it crosses the hole about in step; the pace goes with
  // the power squared), a few rounds of aim then pace; usually about 20 putts in all
  function* solve(f, x0, x1, lo, hi, tol, n) {
    let f0 = yield* f(x0), f1 = yield* f(x1);
    for (let k = 0; k < n && Math.abs(f1) > tol; k++) {
      let x2 = Math.abs(f1 - f0) < 1e-9 ? x1 + (x1 - x0) : x1 - f1 * (x1 - x0) / (f1 - f0);
      x2 = Math.min(hi, Math.max(lo, x2));
      x0 = x1; f0 = f1; x1 = x2; f1 = yield* f(x1);
    }
    return Math.abs(f1) <= Math.abs(f0) ? x1 : x0;
  }
  let o = 0, p = Math.min(1, (L + PUTT_PAST) / PUTT_MAX);
  for (let round = 0; round < 3; round++) {
    const o0 = o;
    o = yield* solve(function* (m) { const q = measurePutt(go(m, p), ball, cup); yield 1; return q.lat; }, o, o + (round ? 0.05 : 0.2), -maxO, maxO, 0.004, 6);
    const p0 = p;
    const e = yield* solve(function* (m) { const q = measurePutt(go(o, Math.sqrt(m)), ball, cup); yield 1; return q.past - PUTT_PAST; }, p * p, p * p * 1.1, 1e-5, 1, 0.03, 6);
    p = Math.sqrt(e);
    if (round && Math.abs(o - o0) < 0.01 && Math.abs(p - p0) < 0.003) break;
  }
  o = Math.round(o / 0.02) * 0.02; // aim points 2 cm apart
  p = Math.round(p * 1000) / 1000;
  const r = play(P, ball, putter, p, yawTo(ball, { x: cup.x + rx * o, z: cup.z + rz * o }), calm); yield 1;
  return { o, p, r, yaw: yawTo(ball, { x: cup.x + rx * o, z: cup.z + rz * o }), holed: r.holed, end: r.end, path: go(o, p), L };
}
// the break said in cups at the hole: o is where to aim, m right of the centre of the hole
export function cupsText(o) {
  const a = Math.abs(o), side = o > 0 ? 'right' : 'left';
  if (a < 0.02) return 'straight';
  if (a < CUP_R) return `inside the ${side} edge`;
  if (a < CUP_R + 0.05) return `just outside the ${side} edge`;
  const n = Math.max(1, Math.round((a - CUP_R) / CUP * 2) / 2);
  return `${n} cup${n === 1 ? '' : 's'} outside the ${side} edge`;
}
const metres = (m, fmt) => (m < 0.75 ? 'a little' : m < 1.25 ? 'about a metre' : `about ${fmt(m)}`);
function puttText(o, t, W, ball, cup, fmt, basic) {
  const L = t.L, rise = W.height(cup.x, cup.z) - W.height(ball.x, ball.z);
  const breaks = Math.abs(t.o) < 0.02 ? null : t.o > 0 ? 'left' : 'right'; // aiming right: it breaks left
  const plays = t.p * PUTT_MAX - PUTT_PAST, ud = rise > 0.03 ? "it's uphill" : rise < -0.03 ? "it's downhill" : '';
  const pace = Math.abs(plays - L) >= Math.max(0.5, L * 0.1) && fmt(plays) !== fmt(L) ? `Plays like ${fmt(plays)}${ud ? ': ' + ud : ''}.` : ud ? `A touch ${ud.slice(5)}.` : '';
  const meter = `Putter about ${pct(t.p)}.`, dbl = doubleBreak(t.path);
  if (basic) return `${fmt(L)}. ${breaks ? `Breaks ${breaks}` : 'Pretty straight'}${ud ? `, ${ud.slice(5)}` : ''}. ${meter}`;
  if (L > 15) { // long: the pace first, and a simple read
    const move = breaks ? `It moves ${metres(Math.abs(t.o), fmt)} ${breaks}.` : 'Fairly straight.';
    return `${fmt(L)}: get it close. ${pace || 'Normal pace.'} ${meter} ${move}${dbl ? ` Double break: ${dbl[0]} first, then ${dbl[1]}.` : ''}`;
  }
  const read = breaks ? `Breaks ${breaks}: aim ${cupsText(t.o)}.` : 'Straight: hit it at the middle of the hole.';
  return `${fmt(L)}. ${read}${dbl ? ` Double break: ${dbl[0]} first, then ${dbl[1]}.` : ''} ${pace ? pace + ' ' : ''}${meter}`;
}

// ---------- the words ----------
function windWords(wind, u) {
  const along = wind.x * u.x + wind.z * u.z;
  return along < -1 ? 'into the wind' : along > 1 ? 'downwind' : '';
}
function slopeWords(rise) {
  return rise > 3 ? 'uphill' : rise > 1.2 ? 'a little uphill' : rise < -3 ? 'downhill' : rise < -1.2 ? 'a little downhill' : '';
}
const clubCall = a => `${a.club.name}, ${a.p >= 1 ? 'full' : `${pct(a.p)} swing`}.`;
function shapeWords(a, fmt) {
  const r = a.r, roll = r.total - r.carry, ss = [];
  if (roll > 5) ss.push(`It'll release about ${fmt(roll)} after it lands.`);
  else if (roll < -0.5) ss.push(`It'll check and spin back about ${fmt(-roll)}.`);
  else if (a.club.kind === 'wedge' && roll < 2 && r.carry > 25) ss.push("It'll check up quickly.");
  return ss.join(' ');
}
function aimWords(a, ball, T, wind, what, fmt) {
  const dist = Math.hypot(T.x - ball.x, T.z - ball.z), off = dist * Math.sin(wrap(a.yaw - yawTo(ball, T))); // + = right
  if (Math.abs(off) < 2) return '';
  const u = { x: (T.x - ball.x) / dist, z: (T.z - ball.z) / dist }, cross = wind.x * -u.z + wind.z * u.x; // + = blowing right
  const why = Math.abs(cross) > 1 && Math.sign(cross) === -Math.sign(off) ? 'the wind will bring it back' : "it'll come back";
  return `Aim about ${fmt(Math.abs(off))} ${off < 0 ? 'left' : 'right'} of ${what}, ${why}.`;
}
// the flat, calm carry of a swing (the number the club is known by, from this lie)
function flatCarry(a, lie, altitude = 0) { // (at this course's height: the thin air is not "playing longer", the clubs just go further up here)
  return simulateShot(flatWorld('fairway', { altitude }), { x: 0, y: lie === 'tee' ? 0.025 : 0, z: 0 }, a.club, swingAt(a.p), 0, lie, { x: 0, z: 0 }, PERFECT).carry;
}
// "149 to the pin, playing about 160: into the wind and a little uphill."
function distWords(a, ball, T, wind, W, fmt, toWhat) {
  const dist = Math.hypot(T.x - ball.x, T.z - ball.z), u = { x: (T.x - ball.x) / dist, z: (T.z - ball.z) / dist };
  const flat = flatCarry(a, ball.lie, W.altitude || 0), plays = a.r.carry > 1 ? dist * flat / a.r.carry : dist;
  const why = [windWords(wind, u), slopeWords(W.height(T.x, T.z) - W.height(ball.x, ball.z))].filter(Boolean).join(' and ');
  if (Math.abs(plays - dist) >= 3) return `${fmt(dist)} ${toWhat}, playing about ${fmt(plays)}${why ? ': ' + why : ''}.`;
  return `${fmt(dist)} ${toWhat}${why ? ', ' + why : ''}.`;
}

const JOKES = [
  "I'd tell you a golf joke, but the timing's all wrong.",
  "The ball doesn't know the score. Neither do I, officially.",
  "Nice and smooth. Pretend the crowd isn't there.",
  "Fun fact: the hole is always bigger than it looks. Mostly.",
  "If in doubt, take one more club. I'll carry it.",
];
const CHEER_UP = [
  'Shake it off. New hole, clean slate.',
  "That one's gone. Let's win the next.",
  'Deep breath. We get a few back from here.',
];

// The caddy thinking it through. o: { W, ball: { x, z, lie }, cup: { x, z }, wind: { x, z }, bag (clubs),
// fmt (m -> "149 m"), par, holeN, shotNo, teeShot, badHole (true once, after a bad hole), seed,
// level ('pro' or 'basic'), club (the club in hand: when it isn't the one suggested, says how hard to hit
// it too) }. Yields now and then; returns { text, club (id), power, yaw, target: { x, z }, aimOff (m, +
// right of the target), why, shot (the simulated shot) }.
export function* caddyThink(o) {
  const { W, ball, cup, bag, fmt } = o, wind = o.wind || { x: 0, z: 0 }, basic = o.level === 'basic';
  const rnd = mulberry32(o.seed ?? (o.holeN * 97 + (o.shotNo || 0)));
  const pre = o.badHole ? CHEER_UP[Math.floor(rnd() * CHEER_UP.length)] + ' ' : '';
  const dist = Math.hypot(cup.x - ball.x, cup.z - ball.z);
  const putter = bag.find(c => c.putter);
  // ----- on the green (or the fringe, close): a putt
  if (putter && (ball.lie === 'green' || (ball.lie === 'fringe' && dist < 20))) {
    const t = yield* puttThink(W, ball, cup, putter);
    return { text: pre + puttText(o, t, W, ball, cup, fmt, basic), club: putter.id, power: t.p, yaw: t.yaw, target: cup, aimOff: t.o, shot: t.r, putt: t };
  }
  const full = bag.filter(c => !c.putter);
  // ----- off the tee of a par 4 or 5: the driver, unless it finds trouble
  if (o.teeShot && o.par > 3 && W.info && W.pointOn) {
    const s0 = W.info(ball.x, ball.z).s, along = s => W.pointOn(Math.max(0, Math.min(W.L, s)));
    const P = corridor(W, ball, along(s0 + 300), 40);
    const tries = full.slice().sort((a, b) => carryAt(b, 1) - carryAt(a, 1)).slice(0, 6);
    let first = null, pick = null;
    for (const c of tries) {
      const est = along(s0 + carryAt(c, 1) + 15);
      const a0 = yield* aimed(P, ball, c, 1, est, wind, 1);
      const T = along(W.info(a0.r.end.x, a0.r.end.z).s), a = yield* aimed(P, ball, c, 1, T, wind, 2, a0.yaw); // down the middle at its own length
      a.T = T; a.bad = troubleOf(a.r) || hazardNear(W, a.r.end, 10) && 'near:' + hazardNear(W, a.r.end, 10);
      if (!a.bad && a.r.surf !== 'fairway') a.bad = 'rough';
      if (!first) first = a;
      if (!a.bad) { pick = a; break; }
    }
    if (!pick) pick = first;
    const ln = [];
    if (pick === first) ln.push(`${pick.club.name} here.`);
    else {
      const b = first.bad, w = b.startsWith('near:') ? `it finishes close to ${BAD_WORD[b.slice(5)]}` : b === 'rough' ? "it runs through the fairway" : `it finds ${BAD_WORD[b]}`;
      ln.push(`Not the ${first.club.name.toLowerCase()}: ${w}. ${pick.club.name}, it stays in the fairway.`);
    }
    if (!basic) {
      const ww = windWords(wind, { x: Math.sin(pick.yaw), z: -Math.cos(pick.yaw) });
      if (ww) ln.push(ww === 'into the wind' ? "Into the wind, so it won't go as far." : "Downwind: it'll go a long way.");
      const aw = aimWords(pick, ball, pick.T, wind, 'the middle of the fairway', fmt); if (aw) ln.push(aw);
      const sw = shapeWords(pick, fmt); if (sw && pick.r.total - pick.r.carry > 5) ln.push(`It'll run about ${fmt(pick.r.total - pick.r.carry)}.`);
    }
    return { text: pre + ln.join(' '), club: pick.club.id, power: 1, yaw: pick.yaw, target: pick.T, aimOff: 0, shot: pick.r, why: pick === first ? null : first.bad };
  }
  // ----- full shots: the target first
  let T = { x: cup.x, z: cup.z }, toWhat = 'to the pin', what = 'the flag', note = '';
  const P = corridor(W, ball, T);
  let plays = null;
  if (o.par === 5 && dist > 230 && !o.teeShot) {
    // can it be reached safely? If not, lay up a full wedge out
    plays = yield* shotsTo(W, P, ball, T, wind, full, { cup });
    const best = plays[0], onGreen = best && !best.bad && !best.blocked && (best.r.surf === 'green' || best.r.surf === 'fringe') && !hazardNear(W, best.r.end, 6);
    if (!onGreen) {
      const reach = Math.max(...plays.filter(a => !a.bad).map(a => Math.hypot(a.r.end.x - ball.x, a.r.end.z - ball.z)), 0);
      const L = layUpSpot(W, ball, cup, reach + 5);
      if (L) { T = { x: L.x, z: L.z }; toWhat = 'to the lay-up spot'; what = 'the lay-up spot'; note = `Lay up: about ${fmt(L.toPin)} out in the fairway${L.toPin >= 80 && L.toPin <= 120 ? ', a full wedge in' : ''}.`; plays = null; }
    } else note = 'You can get there from here.';
  } else if (dist > 60 && W.green) {
    const tuck = pinTucked(W, cup);
    if (tuck) { T = { x: W.green.x, z: W.green.z }; toWhat = 'to the middle of the green'; what = 'the middle of the green'; note = `The pin's tucked ${tuck === 'water' ? 'by the water' : tuck === 'sand' ? 'by a bunker' : 'by the edge, with out of bounds over it'}: play to the middle of the green.`; }
  }
  if (!plays) plays = yield* shotsTo(W, T === cup ? P : corridor(W, ball, T), ball, T, wind, full, { cup });
  if (!plays.length) return { text: pre + `${fmt(dist)} to the pin.`, club: null, power: 1, yaw: yawTo(ball, cup), target: cup, aimOff: 0, shot: null };
  let a = yield* finish(T === cup ? P : corridor(W, ball, T), ball, plays[0], T, wind);
  const ln = [];
  if (note && !basic) ln.push(note);
  ln.push(distWords(a, ball, T, wind, W, fmt, toWhat === 'to the lay-up spot' ? 'to the lay-up spot' : toWhat));
  if (toWhat !== 'to the pin' && basic) ln[ln.length - 1] = `${fmt(dist)} to the pin. ${note.split(':')[0]}.`;
  ln.push(clubCall(a));
  if (!basic) {
    const aw = aimWords(a, ball, T, wind, what, fmt); if (aw) ln.push(aw);
    const sw = shapeWords(a, fmt); if (sw) ln.push(sw);
    if (a.bad || a.blocked) ln.push(a.blocked ? "There's no clean way through the trees: that's the best of it." : `Careful, even that one finds ${BAD_WORD[a.bad]}.`);
  }
  // the club in hand isn't the one suggested: how hard to hit it anyway
  const inHand = o.club && full.find(c => c.id === o.club);
  if (inHand && inHand !== a.club && !basic) {
    const p = yield* powerFor(T === cup ? P : corridor(W, ball, T), ball, inHand, T, wind, a.yaw);
    ln.push(p >= 0.99 ? `With the ${inHand.name.toLowerCase()} it's a full one.` : `With the ${inHand.name.toLowerCase()}, about ${pct(p)}.`);
  }
  if (!pre && rnd() < 0.08) ln.push(JOKES[Math.floor(rnd() * JOKES.length)]);
  const offT = Math.hypot(T.x - ball.x, T.z - ball.z) * Math.sin(wrap(a.yaw - yawTo(ball, T)));
  return { text: pre + ln.join(' '), club: a.club.id, power: a.p, yaw: a.yaw, target: T, aimOff: offT, shot: a.r };
}

// The whole thing in one go (the tests; the game spreads caddyThink over frames).
export function caddyAdvice(o) {
  const g = caddyThink(o);
  for (;;) { const n = g.next(); if (n.done) return n.value; }
}
