// stats.js: career statistics from recorded rounds and shots. Plain functions (no drawing, no saving), so
// they can be tested in Node. What's recorded (course/statsRec.js) and what's worked out here:
//
//   a shot  { n (hole), par, club, total, carry, lie (before), after (lie after, or 'water' / 'ob' / 'holed'),
//             from (m to the pin before), fin (m after), pen (penalty strokes), side (+ right / - left of the
//             line to the pin, m), full (a full swing) }
//   a hole  { n, par, si, strokes, picked, putts, fairway ('hit' / 'left' / 'right' / null), gir, upDown
//             (null: no chance), sand (null: no chance), pen, putt list }
//   a round { id, date, course, tee, holes (9 or 18), format, mode, scoring, volt, complete, holeList, score,
//             toPar, adjusted, rating, slope, putts, fairways {hit, of, left, right}, gir {hit, of}, pen,
//             birdies, eagles, aces, beers, volts, opp (opponents' names), won (match result) }
import { handicapIndex, differentials, adjustedGross, strokesByHole, roundCounts } from './handicap.js';

export const KEEP_SHOT_ROUNDS = 20; // shots are kept for the last 20 rounds only
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (k, n) => (n ? Math.round(k / n * 1000) / 10 : null);

// Left or right of the line from the start to the pin (+ right, - left), looking towards the pin
export function sideOf(start, end, cup) {
  const fx = cup.x - start.x, fz = cup.z - start.z, L = Math.hypot(fx, fz) || 1;
  const rx = -fz / L, rz = fx / L; // the golfer's right (the game's yaw convention: forward (sin, -cos))
  return (end.x - start.x) * rx + (end.z - start.z) * rz;
}

// One hole's statistics from its shots (in the order hit) and the score
export function holeStats(shots, par, strokes, picked = false) {
  const putts = shots.filter(s => s.lie === 'green');
  // greens in regulation: on the green (or holed) in par - 2 strokes or fewer, penalties included
  let count = 0, reach = null;
  for (const s of shots) { count += 1 + (s.pen || 0); if (reach == null && (s.after === 'green' || s.after === 'holed')) reach = count; }
  const gir = reach != null && reach <= par - 2;
  // the drive on a par 4 or 5: the fairway, or a miss left or right
  let fairway = null;
  const tee = shots[0];
  if (par >= 4 && tee && tee.lie === 'tee') fairway = tee.after === 'fairway' ? 'hit' : (tee.side || 0) < 0 ? 'left' : 'right';
  const holed = !picked && shots.length && shots[shots.length - 1].after === 'holed';
  const done = !picked && strokes != null; // finished (holed, a gimme or a conceded putt)
  // up and down: missed the green in regulation, then par or better anyway
  const upDown = !gir && done ? strokes <= par : null;
  // sand save: a bunker shot near the green (within 50 m), then in the hole in two from there
  const bi = shots.findIndex(s => s.lie === 'sand' && s.from <= 50);
  const sand = bi < 0 || !done ? null : (shots.length - bi) <= 2;
  return {
    putts: putts.length, fairway, gir, upDown, sand, holed,
    pen: shots.reduce((a, s) => a + (s.pen || 0), 0),
    puttList: putts.map(s => ({ d: s.from, made: s.after === 'holed' })),
  };
}

// The round's summary from its holes (holeList: [{ n, par, si, strokes, picked, putts, fairway, gir, ... }])
export function roundSummary(r, index = null) {
  const hs = r.holeList || [];
  const played = hs.filter(h => h.strokes != null);
  const score = played.reduce((a, h) => a + h.strokes, 0), par = played.reduce((a, h) => a + h.par, 0);
  const drives = played.filter(h => h.fairway);
  const strokes = index == null ? null : strokesByHole(Math.round(r.holes < 18 ? index / 2 : index), played.map(h => ({ n: h.n, si: h.si })));
  const card = {}; for (const h of played) card[h.n] = h.strokes;
  return Object.assign(r, {
    score, toPar: score - par, par, played: played.length,
    adjusted: adjustedGross(card, played, strokes),
    putts: played.reduce((a, h) => a + (h.putts || 0), 0),
    fairways: { hit: drives.filter(h => h.fairway === 'hit').length, of: drives.length, left: drives.filter(h => h.fairway === 'left').length, right: drives.filter(h => h.fairway === 'right').length },
    gir: { hit: played.filter(h => h.gir).length, of: played.length },
    pen: played.reduce((a, h) => a + (h.pen || 0), 0),
    birdies: played.filter(h => h.strokes === h.par - 1).length,
    eagles: played.filter(h => h.strokes <= h.par - 2 && h.strokes > 1).length,
    aces: played.filter(h => h.strokes === 1).length,
  });
}

// The handicap index from a profile's rounds (oldest first), and its history (for the trend line)
export function indexOf(rounds) { return handicapIndex(differentials(rounds).map(d => d.diff)); }
export function indexTrend(rounds) {
  const d = differentials(rounds), out = [];
  for (let i = 3; i <= d.length; i++) out.push({ date: d[i - 1].date, index: handicapIndex(d.slice(0, i).map(x => x.diff)) });
  return out;
}

// Career statistics from a profile's rounds and shots. filter(r): which rounds (e.g. only Tour rounds).
export function career(rounds, shotsByRound = {}, filter = () => true) {
  const rs = rounds.filter(filter);
  const solo = rs.filter(r => !r.format || r.format === 'individual'); // scoring from your own ball only
  const holes = solo.flatMap(r => r.holeList || []).filter(h => h.strokes != null);
  const full = solo.filter(r => r.complete);
  // scoring average: per course (18 holes), and per 18 holes overall (nine-hole rounds doubled)
  const per18 = full.map(r => r.score * (18 / Math.max(1, r.played)));
  const byCourse = {};
  for (const r of full) { const k = `${r.course}|${r.tee}`; (byCourse[k] || (byCourse[k] = [])).push(r); }
  const best = Object.entries(byCourse).map(([k, list]) => { const [course, tee] = k.split('|'); const b = list.reduce((m, r) => (r.toPar < m.toPar ? r : m)); return { course, tee, score: b.score, toPar: b.toPar, holes: b.played, date: b.date, avg: avg(list.map(r => r.score)) }; });
  // shots: every round's (team rounds too: your swing is your swing)
  const shots = rs.flatMap(r => shotsByRound[r.id] || []);
  const drives = shots.filter(s => s.lie === 'tee' && s.par >= 4 && s.club === 'D' && s.after !== 'water' && s.after !== 'ob');
  const clubs = {};
  for (const s of shots) if (s.full && s.carry > 0 && s.lie !== 'green') (clubs[s.club] || (clubs[s.club] = [])).push(s.carry);
  const drv = holes.filter(h => h.fairway);
  const putts = holes.flatMap(h => h.puttList || []);
  const bands = [[0, 1], [1, 2], [2, 4], [4, 8], [8, Infinity]].map(([a, b]) => { const p = putts.filter(x => x.d >= a && x.d < b); return { a, b, made: p.filter(x => x.made).length, of: p.length, pct: pct(p.filter(x => x.made).length, p.length) }; });
  const ud = holes.filter(h => h.upDown != null), ss = holes.filter(h => h.sand != null), gir = holes.filter(h => h.gir);
  const parAvg = p => avg(holes.filter(h => h.par === p).map(h => h.strokes));
  const res = { eagle: 0, birdie: 0, par: 0, bogey: 0, double: 0 };
  for (const h of holes) { const d = h.strokes - h.par; res[d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double']++; }
  return {
    rounds: rs.length, complete: full.length,
    scoringAvg: avg(per18), best, byCourse: Object.fromEntries(Object.entries(byCourse).map(([k, l]) => [k, avg(l.map(r => r.score))])),
    birdies: holes.filter(h => h.strokes === h.par - 1).length, eagles: holes.filter(h => h.strokes <= h.par - 2 && h.strokes > 1).length, aces: holes.filter(h => h.strokes === 1).length,
    driveAvg: avg(drives.map(s => s.total)), driveLong: drives.length ? Math.max(...drives.map(s => s.total)) : null,
    fairwayPct: pct(drv.filter(h => h.fairway === 'hit').length, drv.length), missLeft: drv.filter(h => h.fairway === 'left').length, missRight: drv.filter(h => h.fairway === 'right').length, drives: drv.length,
    girPct: pct(gir.length, holes.length),
    clubCarry: Object.fromEntries(Object.entries(clubs).map(([c, l]) => [c, { avg: avg(l), n: l.length }])),
    puttsPerRound: avg(full.map(r => r.putts * (18 / Math.max(1, r.played)))), puttsPerGir: avg(gir.map(h => h.putts)),
    onePutt: pct(holes.filter(h => h.putts === 1).length, holes.length), threePutt: pct(holes.filter(h => h.putts >= 3).length, holes.length),
    makeBands: bands, upDownPct: pct(ud.filter(h => h.upDown).length, ud.length), sandPct: pct(ss.filter(h => h.sand).length, ss.length),
    par3: parAvg(3), par4: parAvg(4), par5: parAvg(5), results: res, holes: holes.length,
    index: indexOf(rounds), trend: indexTrend(rounds),
  };
}

// Head-to-head in every format: rounds where both played (on this computer, from this profile's side).
// opp: the other player's name. A round's opp list and won flag (match) or scores (stroke) say who won.
export function headToHead(rounds, opp) {
  const norm = s => String(s || '').trim().toLowerCase();
  const mine = rounds.filter(r => r.complete && (r.opp || []).some(o => norm(o.name) === norm(opp)));
  let w = 0, l = 0, h = 0;
  for (const r of mine) {
    const o = r.opp.find(x => norm(x.name) === norm(opp));
    const res = r.mode === 'tour' || r.scoring === 'match' ? (r.won === true ? 1 : r.won === false ? -1 : 0) : Math.sign((o.score ?? Infinity) - r.score);
    if (res > 0) w++; else if (res < 0) l++; else h++;
  }
  return { played: mine.length, won: w, lost: l, halved: h };
}

// Keep only the last 20 rounds' shots (the oldest go first)
export function trimShots(rounds, shotsByRound) {
  const keep = new Set(rounds.slice(-KEEP_SHOT_ROUNDS).map(r => r.id));
  for (const id of Object.keys(shotsByRound)) if (!keep.has(id)) delete shotsByRound[id];
  return shotsByRound;
}
export { roundCounts };
