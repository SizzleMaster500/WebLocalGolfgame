// rules.js: the rules of a round, as plain functions (no rendering), so they can be tested in Node.
// Scoring (stroke play, Stableford, match play), order of play, gimmes, the stroke limit and the
// penalty drops (water, out of bounds, unplayable).
import { samplePath } from '../physics.js';
import { structureAt, toWorld } from './makeRoom.js';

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
// strokes (optional): handicap strokes on each hole { n: strokes }: Stableford points are then net
export function totals(card, holes, picked = {}, strokes = null) {
  let out = 0, inn = 0, parPlayed = 0, played = 0, points = 0;
  for (const h of holes) {
    const s = card[h.n]; if (s == null) continue;
    if (h.n <= 9) out += s; else inn += s;
    parPlayed += h.par; played++; points += stablefordPoints(s - ((strokes && strokes[h.n]) || 0), h.par, picked[h.n]);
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
  const n = Math.max(2, names.length), two = n === 2;
  const wins = new Array(n).fill(0);
  let played = 0, decided = false, winner = -1, endLeft = 0, endPlayed = 0;
  // the leader and their lead over the next best player
  const lead = () => { let top = -1, best = -Infinity, second = -Infinity;
    wins.forEach((w, i) => { if (w > best) { second = best; best = w; top = i; } else if (w > second) second = w; });
    return { top, lead: best - second }; };
  for (const r of results) {
    if (decided) break;
    played++;
    if (r.w >= 0 && r.w < n) wins[r.w]++;
    const left = Math.max(0, total - played), L = lead();
    if (played < total ? L.lead > left : L.lead > 0) { decided = true; winner = L.top; endLeft = left; endPlayed = played; }
  }
  const up = wins[0] - wins[1]; // two players: + means the first player is up
  const L = lead(), left = Math.max(0, total - played), who = names[L.top];
  const best = Math.max(...wins), top = wins.map((w, i) => (w === best ? i : -1)).filter(i => i >= 0);
  const dormie = !decided && L.lead > 0 && L.lead === left;
  let text, short;
  if (decided) {
    // "wins 3 & 2" with holes to spare; "wins 1 up" on the last hole; "wins at the 19th" in sudden death
    if (endLeft > 0) { text = `${who} wins ${L.lead} & ${endLeft}`; short = `${L.lead} & ${endLeft}`; }
    else if (endPlayed > total) { const th = ordinal(endPlayed); text = `${who} wins at the ${th}`; short = `at the ${th}`; }
    else if (two) { text = `${who} wins ${L.lead} up`; short = `${L.lead} UP`; }
    else { text = `${who} wins by ${L.lead}`; short = `by ${L.lead}`; }
  } else if (L.lead === 0) {
    const sd = played >= total && played > 0;
    if (two || top.length === n) { text = sd ? 'All square: sudden death' : 'All square'; short = 'AS'; }
    else { const nm = top.map(i => names[i]); text = `${nm.slice(0, -1).join(', ')} and ${nm[nm.length - 1]} ${sd ? 'level: sudden death' : 'level'}`; short = 'LEVEL'; }
  } else if (two) { text = `${who} ${L.lead} UP${dormie ? ' (dormie)' : ''}`; short = `${L.lead} UP`; }
  else { text = `${who} leads by ${L.lead}${dormie ? ' (dormie)' : ''}`; short = `+${L.lead}`; }
  return { up, wins, lead: L.lead, leader: L.top, top, played, left, dormie, decided, winner, text, short, counted: played };
}
export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Who won a hole of match play: the index of the outright best player, or -1 if it was halved.
// Called with two hole states (a, b) or with a list of them ({ strokes, picked, conceded }); a
// player who conceded the hole loses it, one who picked up (couldn't halve, or the stroke limit)
// loses to one who didn't, otherwise the lower score wins. Only the players in `only` (a list of
// indexes) take part, for sudden death with more than two players.
export function holeWinner(a, b, only) {
  const list = Array.isArray(a) ? a : [a, b];
  if (Array.isArray(a)) only = b;
  const rank = h => (h.conceded ? 2e6 : h.picked ? 1e6 : 0) + h.strokes;
  let best = Infinity, w = -1, tie = false;
  list.forEach((h, i) => {
    if (only && !only.includes(i)) return;
    const r = rank(h);
    if (r < best) { best = r; w = i; tie = false; } else if (r === best) tie = true;
  });
  return tie ? -1 : w;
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
const DRY = s => s !== 'water' && s !== 'ob' && s !== 'reeds'; // (reeds: part of the penalty area)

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
  for (let a = 0; a < 6.28; a += 1.05) { const s = world.surf(x + Math.cos(a) * r, z + Math.sin(a) * r); if (s === 'water' || s === 'reeds') return true; }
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

// Free drop from a grandstand, the hospitality tent, a TV tower or the commentary booth (Tour Match Play;
// structures from makeRoom.js). The nearest point outside it, then one club length further out the same
// way, no nearer the hole, and not in water, out of bounds, on a path or under another structure.
// Returns { x, z, lie, name } or null (not under one, or nowhere to drop).
export function structureRelief(world, pos, cup, list) {
  const s = structureAt(list, pos.x, pos.z); if (!s) return null;
  const d0 = Math.hypot(pos.x - cup.x, pos.z - cup.z), M = 0.3, CLUB = 1.0, best = { d: Infinity };
  const edges = [[s.u0 - M, null, -1, 0], [s.u1 + M, null, 1, 0], [null, s.v0 - M, 0, -1], [null, s.v1 + M, 0, 1]];
  for (const [eu, ev, nu, nv] of edges) {
    const a = eu == null ? s.u0 - M : s.v0 - M, b = eu == null ? s.u1 + M : s.v1 + M;
    for (let k = a; k <= b + 1e-6; k += 0.25) {
      const u = eu ?? k, v = ev ?? k, p = toWorld(s, u, v), d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d >= best.d) continue;
      const q = toWorld(s, u + nu * CLUB, v + nv * CLUB), lie = world.surf(q.x, q.z);
      if (Math.hypot(q.x - cup.x, q.z - cup.z) < d0 - 1e-6 || Math.hypot(p.x - cup.x, p.z - cup.z) < d0 - 1e-6) continue;
      if (lie === 'water' || lie === 'ob' || lie === 'path' || (world.waterAt && world.waterAt(q.x, q.z)) || structureAt(list, q.x, q.z)) continue;
      Object.assign(best, { d, x: q.x, z: q.z, lie });
    }
  }
  return best.d < Infinity ? { x: best.x, z: best.z, lie: best.lie, name: s.name } : null;
}

// ---------- the gallery (Tour Match Play) ----------
// How the crowd reacts to a shot once the ball stops. o: { holed, water, ob, strokes, par,
// startLie, startCup (m from the cup before), endCup (after), endSurf, total (m the ball went),
// teeShot, lip (it lipped out), greenDist (m from the edge of the green after; < 0 on it),
// landCup (m from the cup where it first landed), landSurf, clearsWater (only just carried water) }.
// Returns 'roar', 'big', 'polite', 'ooh', 'aah', 'aww', '' (just a murmur), or an admiring "aah"
// followed by applause ('aah+big', 'aah+polite').
export function crowdReaction(o) {
  const putt = o.startLie === 'green', chip = !putt && o.startCup < 40;
  if (o.holed) {
    if (o.strokes === 1) return 'roar';                       // a hole-in-one
    if (!putt && o.startCup > 3) return 'roar';               // a chip-in or a holed approach
    if (putt && o.startCup > 4) return 'roar';                // a long putt (the crowd was rising with it)
    return 'polite';                                          // holing out
  }
  if (o.water || o.ob) return 'aww';
  if (o.lip) return 'ooh';
  if ((o.startLie === 'fringe' || o.startLie === 'green') && o.endSurf === 'sand') return 'aww'; // from the edge of the green into a bunker
  if (putt) {
    if (o.startCup > 4 && o.endCup < 0.2) return 'ooh';       // a long putt stopping on the edge
    if (o.startCup > 4 && o.tracked) return 'aww';            // it was tracking in, and just missed
    return o.startCup < 2.5 ? 'aww' : o.endCup < 1 && o.startCup > 5 ? 'polite' : '';
  }
  if (chip && o.endCup < 0.3) return 'ooh';                   // a chip stopping right by the hole
  if (o.teeShot && o.par > 3 && o.endSurf === 'fairway' && o.total >= 260) return 'aah+big';
  if (o.teeShot && o.par > 3 && o.endSurf === 'fairway' && o.total >= 250) return 'big';
  if (o.teeShot && o.clearsWater && o.endSurf !== 'water') return 'ooh'; // only just over the water
  if (o.landSurf === 'green' && o.endSurf !== 'green' && o.endSurf !== 'fringe' && o.startCup > 25) return 'ooh'; // on the green, and it ran off
  if (o.endSurf === 'green' || o.endSurf === 'fringe') {
    if (o.startCup > 25 && o.landCup != null && o.landCup <= 2) return o.endCup <= 3 ? 'aah+big' : 'aah+polite';
    if (o.endCup <= 3 && o.startCup > 25) return 'big';
    if (o.endSurf === 'fringe' && o.startCup > 25) return 'ooh';  // stops on the edge
    return o.startCup > 25 ? 'polite' : '';
  }
  if (o.startCup > 40 && o.greenDist != null && o.greenDist < 4 && o.endSurf !== 'water') return 'ooh'; // just misses the green
  if (o.endSurf === 'fairway' && o.teeShot) return 'polite';
  return '';
}
// When a long putt starts tracking towards the hole: the time of the first sample where the ball is
// within 1.5 m of the cup and still heading within about 15 cm of it (or -1 if it never does).
export function puttTracking(samples, cupX, cupZ) {
  for (let i = 1; i < samples.length; i++) {
    const [, x, , z] = samples[i], [, px, , pz] = samples[i - 1], vx = x - px, vz = z - pz, v = Math.hypot(vx, vz);
    const cx = cupX - x, cz = cupZ - z, d = Math.hypot(cx, cz);
    if (d > 1.5 || v < 1e-6) continue;
    if (d < 0.06) return samples[i][0];
    if (vx * cx + vz * cz > 0 && Math.abs(vx * cz - vz * cx) / v < 0.15) return samples[i][0];
  }
  return -1;
}
