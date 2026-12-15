// handicap.js: a simplified handicap, in the spirit of the World Handicap System. Plain functions, no
// drawing and no saving, so they can be tested in Node.
//
//   score differential  = (adjusted gross - course rating) x 113 / slope
//   adjusted gross      = each hole capped at net double bogey (par + 2 + strokes received there);
//                         par + 5 before a player has a handicap
//   handicap index      = the average of the best 8 of the last 20 differentials (fewer: the table below)
//   playing handicap    = index x slope / 113 + (course rating - par), rounded
//
// Strokes are given on the holes with the lowest stroke index (SI) first.

export const MAX_INDEX = 54;
// With fewer than 20 differentials: how many of the lowest count, and the adjustment
const TABLE = [ // [rounds from, rounds to, lowest n, adjustment]
  [3, 3, 1, -2], [4, 4, 1, -1], [5, 5, 1, 0], [6, 6, 2, -1], [7, 8, 2, 0], [9, 11, 3, 0], [12, 14, 4, 0],
  [15, 16, 5, 0], [17, 18, 6, 0], [19, 19, 7, 0], [20, Infinity, 8, 0],
];
const round1 = v => Math.round(v * 10) / 10;

// The handicap index from a list of differentials (oldest first; the last 20 count). null below 3.
export function handicapIndex(diffs) {
  const last = (diffs || []).filter(d => Number.isFinite(d)).slice(-20), n = last.length;
  if (n < 3) return null;
  const [, , k, adj] = TABLE.find(r => n >= r[0] && n <= r[1]);
  const best = last.slice().sort((a, b) => a - b).slice(0, k);
  return Math.min(MAX_INDEX, round1(best.reduce((a, b) => a + b, 0) / k + adj));
}
export const indexText = ix => (ix == null ? '—' : ix < 0 ? `+${(-ix).toFixed(1)}` : ix.toFixed(1));

// Playing handicap for a round: index x slope / 113 + (rating - par), rounded. For nine holes, half the
// index on the nine's own rating and slope. null index: no strokes.
export function playingHandicap(index, rating, slope, par) {
  if (index == null) return 0;
  return Math.round(index * slope / 113 + (rating - par));
}
// Strokes received on each hole: the handicap spread over the holes played, lowest SI first (more than one
// a hole when it's bigger than the number of holes). A negative (plus) handicap gives strokes back on the
// highest SI holes. holes: [{ n, si }]. Returns { n: strokes }.
export function strokesByHole(hcp, holes) {
  const out = {}, N = holes.length; for (const h of holes) out[h.n] = 0;
  if (!N || !hcp) return out;
  const order = holes.slice().sort((a, b) => a.si - b.si);
  if (hcp > 0) { const all = Math.floor(hcp / N), extra = hcp % N; order.forEach((h, i) => { out[h.n] = all + (i < extra ? 1 : 0); }); }
  else { const back = -hcp; order.slice().reverse().forEach((h, i) => { out[h.n] = -(Math.floor(back / N) + (i < back % N ? 1 : 0)) || 0; }); }
  return out;
}

// ---------- team allowances ----------
// The strokes a side plays off, from its players' playing handicaps:
//   best ball: 85 % of each player's; scramble of 2: 35 % of the lower + 15 % of the higher;
//   scramble of 3: 20 % / 15 % / 10 % (lowest first); alternate shot: 50 % of the team's total.
// Returns { team } for one-ball formats, or { players: [...] } for best ball (in the order given).
export function teamAllowance(format, hcps) {
  const h = hcps.map(v => v || 0);
  if (format === 'bestball') return { players: h.map(v => Math.round(v * 0.85)) };
  if (format === 'alternate') return { team: Math.round(h.reduce((a, b) => a + b, 0) * 0.5) };
  if (format === 'scramble') {
    const s = h.slice().sort((a, b) => a - b), w = s.length >= 3 ? [0.2, 0.15, 0.1] : [0.35, 0.15];
    return { team: Math.round(s.reduce((a, v, i) => a + v * (w[i] || 0), 0)) };
  }
  return { players: h };
}
// Match play: the stronger side gives strokes, so everyone plays off the difference to the lowest
export const offLowest = list => { const m = Math.min(...list); return list.map(v => v - m); };

// ---------- differentials ----------
// The adjusted gross score: each hole capped at net double bogey (or par + 5 without a handicap)
export function adjustedGross(card, holes, strokes = null) {
  let total = 0;
  for (const h of holes) {
    const s = card[h.n]; if (s == null) continue;
    const cap = strokes ? h.par + 2 + (strokes[h.n] || 0) : h.par + 5;
    total += Math.min(s, cap);
  }
  return total;
}
export const differential = (adjusted, rating, slope) => round1((adjusted - rating) * 113 / slope);
// Two nine-hole rounds make one 18-hole differential: their scores and ratings add up, the slope is averaged
export function combineNines(a, b) {
  return differential(a.adjusted + b.adjusted, a.rating + b.rating, (a.slope + b.slope) / 2);
}
// Which rounds count: individual stroke play, Stableford or match play (Tour too), 9 or 18 holes, finished,
// and no power-ups (a VOLT drunk: it changes distances; VOLT just being allowed doesn't matter). Team formats and
// closest to the pin don't count; skins is individual stroke play, so it does.
export function roundCounts(r) {
  if (!r || !r.complete) return { ok: false, why: 'not finished' };
  if (r.format && r.format !== 'individual') return { ok: false, why: 'team format' };
  if (r.mode === 'ctp') return { ok: false, why: 'closest to the pin' };
  if (r.holes !== 9 && r.holes !== 18) return { ok: false, why: 'not 9 or 18 holes' };
  if (r.volts > 0) return { ok: false, why: 'not counted (power-ups)' };
  return { ok: true };
}
// All a player's differentials from their rounds (oldest first), pairing nine-hole rounds in order.
// rounds: [{ complete, holes, adjusted, rating, slope, ... }]. Returns [{ diff, date }].
export function differentials(rounds) {
  const out = []; let nine = null;
  for (const r of rounds) {
    if (!roundCounts(r).ok || r.rating == null) continue;
    if (r.holes === 18) out.push({ diff: differential(r.adjusted, r.rating, r.slope), date: r.date });
    else if (nine) { out.push({ diff: combineNines(nine, r), date: r.date }); nine = null; }
    else nine = r;
  }
  return out;
}
