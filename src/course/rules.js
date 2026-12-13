// rules.js: the rules of a round, as plain functions (no rendering), so they can be tested in Node.
// Scoring (stroke play, Stableford, match play), order of play, gimmes, the stroke limit and the
// penalty drops (water, out of bounds, unplayable).
import { samplePath } from '../physics.js';

export const GIMME_M = 1.2;     // 4 ft: a ball that stops this close counts as holed with one more putt
export const CLUB_LENGTH = 1.0; // an unplayable drop is within two club lengths (about 2 m)

// ---------- scoring ----------
export function scoreName(strokes, par) {
  if (strokes == null) return '';
  if (strokes === 1) return 'Hole in one!';
  const d = strokes - par;
  return ({ '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', '0': 'Par', '1': 'Bogey', '2': 'Double bogey', '3': 'Triple bogey' })[d] || (d < 0 ? `${-d} under` : `${d} over`);
}
// Stableford: 2 points for a par, one more for each stroke under, one less for each over, never below 0.
// A hole you picked up on scores 0.
export function stablefordPoints(strokes, par, pickedUp = false) {
  if (strokes == null || pickedUp) return 0;
  return Math.max(0, 2 + par - strokes);
}
// holes: [{ n, par }] in the order played; card: { [n]: strokes } ; picked: { [n]: true }
export function totals(card, holes, picked = {}) {
  let out = 0, inn = 0, parPlayed = 0, played = 0, points = 0;
  for (const h of holes) {
    const s = card[h.n]; if (s == null) continue;
    if (h.n <= 9) out += s; else inn += s;
    parPlayed += h.par; played++; points += stablefordPoints(s, h.par, picked[h.n]);
  }
  return { out, in: inn, total: out + inn, toPar: out + inn - parPlayed, played, points };
}
export function toParText(v) { return v === 0 ? 'E' : v > 0 ? `+${v}` : String(v); }

// Match play between two players: each hole goes to the lower score; a tie is halved.
// Returns { a, b, halved, up (a - b), text, decided }
export function matchStatus(cardA, cardB, holes, names = ['A', 'B']) {
  let a = 0, b = 0, halved = 0, played = 0;
  for (const h of holes) {
    const x = cardA[h.n], y = cardB[h.n];
    if (x == null || y == null) continue;
    played++; if (x < y) a++; else if (y < x) b++; else halved++;
  }
  const up = a - b, left = holes.length - played;
  const decided = Math.abs(up) > left;
  let text;
  if (up === 0) text = 'All square';
  else {
    const who = up > 0 ? names[0] : names[1];
    text = decided && left > 0 ? `${who} wins ${Math.abs(up)} & ${left}` : `${who} ${Math.abs(up)} up`;
  }
  return { a, b, halved, up, text, decided, left };
}

// ---------- Tour Match Play ----------
// The match hole by hole. results: [{ n, w }] in the order played, w the winner (0 or 1) or -1 for a
// halved hole. total: holes in the match (9 or 18); after that it's sudden death (the first hole
// won decides it). Holes played after the match is decided (for fun) don't count.
// Returns { up (player 0's lead), played, left, dormie, decided, winner, text, short, counted }.
export function tourMatch(results, total, names = ['A', 'B']) {
  let up = 0, played = 0, decided = false, winner = -1, endLeft = 0, endPlayed = 0;
  for (const r of results) {
    if (decided) break;
    played++;
    if (r.w === 0) up++; else if (r.w === 1) up--;
    const left = Math.max(0, total - played);
    if (played < total ? Math.abs(up) > left : up !== 0) { decided = true; winner = up > 0 ? 0 : 1; endLeft = left; endPlayed = played; }
  }
  const left = Math.max(0, total - played), lead = Math.abs(up), who = up > 0 ? names[0] : names[1];
  const dormie = !decided && lead > 0 && lead === left;
  let text, short;
  if (decided) {
    // "wins 3 & 2" with holes to spare; "wins 1 up" on the last hole; "wins at the 19th" in sudden death
    if (endLeft > 0) { text = `${who} wins ${lead} & ${endLeft}`; short = `${lead} & ${endLeft}`; }
    else if (endPlayed > total) { const th = ordinal(endPlayed); text = `${who} wins at the ${th}`; short = `at the ${th}`; }
    else { text = `${who} wins ${lead} up`; short = `${lead} UP`; }
  } else if (up === 0) { text = played >= total && played > 0 ? 'All square: sudden death' : 'All square'; short = 'AS'; }
  else { text = `${who} ${lead} UP${dormie ? ' (dormie)' : ''}`; short = `${lead} UP`; }
  return { up, played, left, dormie, decided, winner, text, short, counted: played };
}
export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Who won a hole of match play. hs: the two players' hole states ({ strokes, picked, conceded }).
// A player who conceded the hole loses it; one who picked up (couldn't halve, or the stroke limit)
// loses to one who didn't; otherwise the lower score wins, and the same score halves it.
export function holeWinner(a, b) {
  if (a.conceded !== b.conceded) return a.conceded ? 1 : 0;
  if (!!a.picked !== !!b.picked) return a.picked ? 1 : 0;
  return a.strokes < b.strokes ? 0 : b.strokes < a.strokes ? 1 : -1;
}

// ---------- order of play ----------
// Honours on the tee: the lowest score on the previous hole goes first; ties keep the previous order.
export function teeOrder(prevOrder, lastScores) {
  if (!lastScores) return prevOrder.slice();
  return prevOrder.slice().sort((p, q) => {
    const a = lastScores[p] ?? 99, b = lastScores[q] ?? 99;
    return a - b || prevOrder.indexOf(p) - prevOrder.indexOf(q);
  });
}
// Who plays next on a hole. players: [{ id, done, teedOff, x, z }]; order: tee order (ids).
// Everyone tees off in order first; after that, whoever is furthest from the hole.
export function nextToPlay(players, order, cup) {
  const live = players.filter(p => !p.done);
  if (!live.length) return null;
  const notTeed = order.map(id => live.find(p => p.id === id)).filter(p => p && !p.teedOff);
  if (notTeed.length) return notTeed[0].id;
  let best = null, bd = -1;
  for (const id of order) {
    const p = live.find(q => q.id === id); if (!p) continue;
    const d = Math.hypot(p.x - cup.x, p.z - cup.z);
    if (d > bd + 1e-6) { bd = d; best = p.id; }
  }
  return best;
}

export const isGimme = (dist, on) => !!on && dist <= GIMME_M;
export const strokeLimit = (par, on) => (on ? par * 2 : Infinity);

// ---------- penalty drops ----------
const DRY = s => s !== 'water' && s !== 'ob';

// Water (one-stroke penalty): drop near where the ball went in, back on dry land on the line it
// came in on (so the point of entry stays between the ball and the hole).
export function waterDrop(world, res) {
  let entry = null;
  const sp = res.events.find(e => e[1] === 'splash');
  if (sp) { const q = samplePath(res, sp[0]); entry = { x: q[0], z: q[2] }; } else entry = { x: res.end.x, z: res.end.z };
  // walk back along the flight path to where it last crossed dry land
  let lastDry = { x: res.start.x, z: res.start.z };
  for (const s of res.samples) {
    if (s[0] > (sp ? sp[0] : res.duration)) break;
    if (DRY(world.surf(s[1], s[3]))) lastDry = { x: s[1], z: s[3] };
  }
  // from the entry point, march towards that dry spot (and on towards the start) until clear of the water
  const dx = res.start.x - entry.x, dz = res.start.z - entry.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
  for (let d = 0.5; d < L + 5; d += 0.5) {
    const x = entry.x + ux * d, z = entry.z + uz * d;
    if (DRY(world.surf(x, z)) && !nearWater(world, x, z, 1.0)) return { x, z, lie: world.surf(x, z), entry };
  }
  return { x: lastDry.x, z: lastDry.z, lie: world.surf(lastDry.x, lastDry.z), entry };
}
function nearWater(world, x, z, r) {
  for (let a = 0; a < 6.28; a += 1.05) if (world.surf(x + Math.cos(a) * r, z + Math.sin(a) * r) === 'water') return true;
  return false;
}

// Out of bounds: stroke and distance. The ball is played again from where the last shot was hit.
export const isOutOfBounds = res => !res.water && res.surf === 'ob';
export function obReplay(res, lie) { return { x: res.start.x, z: res.start.z, lie }; }

// Unplayable (one-stroke penalty): drop within two club lengths, no nearer the hole.
// Picks the best lie on a ring of spots; returns null if there is nowhere to drop.
const LIE_RANK = { fairway: 0, fringe: 1, tee: 2, rough: 3, sand: 4, green: 5 };
export function unplayableDrop(world, pos, cup, from = null) {
  const d0 = Math.hypot(pos.x - cup.x, pos.z - cup.z);
  let best = null;
  for (let r = CLUB_LENGTH * 2; r >= CLUB_LENGTH * 0.75; r -= CLUB_LENGTH * 0.625) {
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, x = pos.x + Math.cos(a) * r, z = pos.z + Math.sin(a) * r;
      if (Math.hypot(x - cup.x, z - cup.z) < d0 - 1e-6) continue;           // no nearer the hole
      const lie = world.surf(x, z); if (!DRY(lie) || lie === 'green') continue;
      if (from === 'sand' && lie !== 'sand') continue;                        // in a bunker, the drop stays in the bunker
      if (world.trees && world.trees.some(t => Math.hypot(t.x - x, t.z - z) < 0.8)) continue;
      const score = (LIE_RANK[lie] ?? 6) * 10 + Math.abs(Math.hypot(x - cup.x, z - cup.z) - d0);
      if (!best || score < best.score) best = { x, z, lie, score };
    }
    if (best) break;
  }
  return best ? { x: best.x, z: best.z, lie: best.lie } : null;
}

// Cart path (free relief): the nearest spot off the path, no nearer the hole, and not in water,
// out of bounds or a bunker. The ball is then dropped there, half a metre further off the path.
export function cartPathRelief(world, pos, cup) {
  const d0 = Math.hypot(pos.x - cup.x, pos.z - cup.z);
  for (let r = 0.25; r <= 8; r += 0.25) {
    let best = null;
    for (let i = 0; i < 32; i++) {
      const a = i / 32 * Math.PI * 2, x = pos.x + Math.cos(a) * r, z = pos.z + Math.sin(a) * r;
      const lie = world.surf(x, z);
      if (lie === 'path' || lie === 'water' || lie === 'ob' || lie === 'sand') continue;
      const dc = Math.hypot(x - cup.x, z - cup.z); if (dc < d0 - 1e-6) continue;
      if (!best || dc < best.dc) best = { x, z, a, dc };
    }
    if (best) {
      const x = best.x + Math.cos(best.a) * 0.5, z = best.z + Math.sin(best.a) * 0.5;
      const lie = world.surf(x, z);
      return lie === 'path' || lie === 'water' ? { x: best.x, z: best.z, lie: world.surf(best.x, best.z) } : { x, z, lie };
    }
  }
  return null;
}
