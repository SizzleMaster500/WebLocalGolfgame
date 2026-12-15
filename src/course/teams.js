// course/teams.js: team formats and skins, as plain functions (no drawing), so they can be tested in Node.
//
// Formats (R.setup.format): 'individual' (as before), 'scramble', 'bestball' (four-ball) and 'alternate'
// (alternate shot, foursomes). Teams (R.setup.teams) are lists of player indexes with a name and a colour.
// A team format is scored as stroke play (lowest team total) or match play (team against team):
// R.setup.teamScoring. Skins (R.setup.scoring === 'skins') is for individual rounds.
import { holeWinner, tourMatch, isGimme } from './rules.js';
import { strokesByHole, teamAllowance, offLowest, playingHandicap } from '../handicap.js';

export const FORMATS = {
  scramble: { name: 'Scramble', text: 'Everyone tees off, the team picks the best ball, and everyone plays the next shot from there. One team score.' },
  bestball: { name: 'Best ball', text: 'Everyone plays their own ball. The best score on the team counts on each hole.' },
  alternate: { name: 'Alternate shot', text: 'One ball per team. Players take turns: one tees off on the odd holes, the other on the even holes. One team score.' },
};
export const TEAM_COLORS = [
  { name: 'Blue', color: '#2f6fd6' },
  { name: 'Red', color: '#d6402f' },
  { name: 'Gold', color: '#e0a820' },
];
export const isTeamFormat = setup => !!(setup && FORMATS[setup.format]);
export const isSkins = setup => !!(setup && !isTeamFormat(setup) && setup.scoring === 'skins');
// one ball per team (scramble, alternate shot): the team has one score on each hole
export const oneScore = setup => !!(setup && (setup.format === 'scramble' || setup.format === 'alternate'));

// ---------- teams ----------
// Team sizes that work: 4 players make two teams of 2; 6 make two teams of 3 or three teams of 2.
export function teamShapes(n) {
  if (n === 4) return [{ teams: 2, size: 2, label: '2 v 2' }];
  if (n === 6) return [{ teams: 2, size: 3, label: '3 v 3' }, { teams: 3, size: 2, label: '3 teams of 2' }];
  return [];
}
// The teams from a list of team numbers, one per player (assign[i] = team of player i)
export function makeTeams(assign, nTeams) {
  const teams = [];
  for (let t = 0; t < nTeams; t++) teams.push({ name: `Team ${TEAM_COLORS[t].name}`, color: TEAM_COLORS[t].color, members: [] });
  assign.forEach((t, i) => { if (teams[t]) teams[t].members.push(i); });
  return teams;
}
// Are the teams usable? Every team the same size, at least 2 players each, everyone on a team.
export function teamsValid(teams, n) {
  if (!teams || teams.length < 2) return false;
  const size = teams[0].members.length, all = teams.flatMap(t => t.members);
  return size >= 2 && teams.every(t => t.members.length === size) && all.length === n && new Set(all).size === n;
}
// Random teams of the given size (rnd: a random number source, for the tests)
export function randomAssign(n, nTeams, rnd = Math.random) {
  const ids = Array.from({ length: n }, (_, i) => i);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const assign = new Array(n);
  ids.forEach((id, k) => { assign[id] = k % nTeams; });
  return assign;
}
// The team assignment kept with a setup, made usable for n players (the default: alternate 0, 1, 0, 1...)
export function defaultAssign(n, nTeams) { return Array.from({ length: n }, (_, i) => i % nTeams); }
export const teamOf = (teams, pid) => (teams || []).findIndex(t => t.members.includes(pid));

// ---------- scramble ----------
// How good a lie is to play from: fairway over rough over sand. Never water or out of bounds.
const LIE_ORDER = { green: 0, fringe: 1, fairway: 1, tee: 1, rough: 3, waste: 3, sand: 5, dune: 6 };
const lieCost = lie => LIE_ORDER[lie] ?? 4;
// The ball the team should pick. opts: [{ pid, x, z, lie, kind ('ok', 'water', 'ob', 'holed'), strokes }]
// A holed ball wins. Otherwise the closest to the hole, counting a worse lie as a few metres further
// (rough +8 %, sand +20 %, with 2 m at least for each step), never a ball that went in the water or out of
// bounds unless every ball did. need: player ids whose drive must be used now (minimum drives).
export function suggestPick(opts, cup, need = []) {
  if (!opts.length) return null;
  const holed = opts.find(o => o.kind === 'holed'); if (holed) return holed.pid;
  const pool0 = opts.filter(o => o.kind !== 'water' && o.kind !== 'ob');
  let pool = pool0.length ? pool0 : opts;
  const forced = pool.filter(o => need.includes(o.pid)); if (forced.length) pool = forced;
  const score = o => { const d = Math.hypot(o.x - cup.x, o.z - cup.z), c = lieCost(o.lie); return (o.strokes || 0) * 1000 + d * (1 + c * 0.04) + c * 2; };
  return pool.reduce((b, o) => (score(o) < score(b) ? o : b)).pid;
}
// Where each team member's next ball goes: the first exactly on the chosen spot, the others within one club
// length (about 1 m) of it, no closer to the hole, on the same kind of lie; on the green, all on the spot.
// W: the hole world (surf), spot { x, z, lie }, cup { x, z }. Returns n spots [{ x, z, lie }].
export function placeAround(W, spot, cup, n) {
  const out = [{ x: spot.x, z: spot.z, lie: spot.lie }];
  if (spot.lie === 'green') { for (let i = 1; i < n; i++) out.push({ x: spot.x, z: spot.z, lie: 'green' }); return out; }
  const d0 = Math.hypot(spot.x - cup.x, spot.z - cup.z), away = Math.atan2(spot.x - cup.x, spot.z - cup.z);
  const cand = [];
  for (const r of [0.6, 0.9, 1.0, 0.45]) for (let k = 0; k < 12; k++) {
    const a = away + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6) + (r === 0.9 ? Math.PI / 12 : 0);
    const x = spot.x + Math.sin(a) * r, z = spot.z + Math.cos(a) * r;
    if (Math.hypot(x - cup.x, z - cup.z) < d0 - 1e-6) continue;           // no closer to the hole
    const lie = W.surf(x, z); if (lie !== spot.lie) continue;            // the same lie
    cand.push({ x, z, lie });
  }
  for (let i = 1; i < n; i++) {
    const c = cand.find(q => out.every(o => Math.hypot(o.x - q.x, o.z - q.z) > 0.35));
    out.push(c || { x: spot.x, z: spot.z, lie: spot.lie });
  }
  return out;
}
// Minimum drives per player: setup.minDrives (0 = off) on 18 holes, half on 9 (rounded up)
export function minDrives(setup, holes) { const m = +setup.minDrives || 0; return m ? (holes >= 18 ? m : Math.ceil(m / 2)) : 0; }
// Whose drive must be used on this tee: the players who still need more drives than there are team tee
// shots left after this one. used: { pid: drives used }, holesLeft: holes left including this one.
export function drivesNeeded(members, used, min, holesLeft) {
  if (!min) return [];
  return members.filter(pid => {
    const still = Math.max(0, min - (used[pid] || 0));
    const others = members.reduce((a, q) => a + (q === pid ? 0 : Math.max(0, min - (used[q] || 0))), 0);
    return still > 0 && still + others >= holesLeft;
  });
}
// Is a pick allowed? Not if it makes the minimum drives impossible (on a tee shot).
export function pickAllowed(pid, members, used, min, holesLeft) {
  const need = drivesNeeded(members, used, min, holesLeft);
  return !need.length || need.includes(pid);
}

// ---------- alternate shot ----------
// Who tees off on a hole: the first player on odd holes (by position in the round), the next on even
// holes; with 3 players, in turn.
export const altTeer = (members, holeIdx) => members[holeIdx % members.length];
// After a shot, the next player in the team (penalty strokes don't change it)
export const altNext = (members, pid) => members[(members.indexOf(pid) + 1) % members.length];

// ---------- team scores ----------
// The team's score on a hole. scores: each member's strokes (null if not played); picked: picked up.
// Best ball: the lowest of the members who didn't pick up (if they all did, the lowest anyway).
export function bestOf(scores, picked = []) {
  const ok = scores.map((s, i) => (s != null && !picked[i] ? s : null)).filter(s => s != null);
  const any = scores.filter(s => s != null);
  return ok.length ? Math.min(...ok) : any.length ? Math.min(...any) : null;
}
// Team cards for a round: R.teams[t].card from the players' cards (best ball) or the team score (one ball).
// net: { pid: { n: strokes received } } for net scores (handicaps); teamNet: { t: { n: strokes } }
export function teamHoleScore(R, t, n, net) {
  const T = R.setup.teams[t], tc = R.teamCards && R.teamCards[t];
  if (oneScore(R.setup)) { const s = tc && tc[n]; return s == null ? null : s - ((net && net.team && net.team[t] && net.team[t][n]) || 0); }
  const scores = T.members.map(pid => { const s = R.players[pid].card[n]; return s == null ? null : s - ((net && net.player && net.player[pid] && net.player[pid][n]) || 0); });
  return bestOf(scores, T.members.map(pid => !!R.players[pid].picked[n]));
}
// Team totals over the holes played
export function teamTotals(R, holes, net) {
  return R.setup.teams.map((T, t) => {
    let total = 0, par = 0, played = 0;
    for (const h of holes) { const s = teamHoleScore(R, t, h.n, net); if (s == null) continue; total += s; par += h.par; played++; }
    return { t, total, toPar: total - par, played };
  });
}
// Match play between the teams: each hole to the outright best team score; the status as in Tour Match Play
export function teamMatch(R, holes, net) {
  const res = [];
  for (const h of holes) {
    const s = R.setup.teams.map((T, t) => teamHoleScore(R, t, h.n, net));
    if (s.some(v => v == null)) continue;
    res.push({ n: h.n, w: holeWinner(s.map(v => ({ strokes: v }))) });
  }
  const m = tourMatch(res, holes.length, R.setup.teams.map(T => T.name));
  if (!m.decided && m.lead === 0 && res.length >= holes.length) { m.text = 'Match halved'; m.short = 'HALVED'; } // no sudden death in a team match
  return Object.assign(m, { res });
}

// ---------- skins ----------
// Each hole is worth one skin plus any carried over; the lowest score on its own wins them, a tie carries
// them on. scores: [{ n, s: [strokes per player] }] in the order played. Returns { holes: [{ n, worth, w }],
// won: [skins per player], carry (skins not won at the end) }.
export function skins(scores, nPlayers) {
  const won = new Array(nPlayers).fill(0), holes = [];
  let carry = 0;
  for (const h of scores) {
    const worth = carry + 1;
    if (h.s.some(v => v == null)) { holes.push({ n: h.n, worth, w: null }); continue; }
    const w = holeWinner(h.s.map(v => ({ strokes: v })));
    holes.push({ n: h.n, worth, w });
    if (w >= 0) { won[w] += worth; carry = 0; } else carry = worth;
  }
  return { holes, won, carry };
}
// What the next hole is worth (for the info panel)
export const skinsWorth = sk => sk.carry + 1;

// ---------- in a hole (used by roundState.js) ----------
// The order teams tee off in: the order of their first member in the tee order
export function teamOrder(teams, order) {
  return teams.map((T, t) => ({ t, k: Math.min(...T.members.map(pid => { const i = order.indexOf(pid); return i < 0 ? 99 : i; })) })).sort((a, b) => a.k - b.k).map(o => o.t);
}
// A scramble pick option from a member's hole state after their shot
export function optionOf(pid, hs, kind) {
  return { pid, x: hs.bx, z: hs.bz, lie: hs.lie, kind: hs.holed ? 'holed' : kind || 'ok', strokes: hs.strokes, done: !!hs.done, picked: !!hs.picked };
}
export { isGimme };

// ---------- handicap strokes for a round ----------
// Everyone's strokes on each hole, worked out once at the start (setup.handicaps on). players: [{ index }]
// (the handicap index, null for none yet); holes: [{ n, par, si }] played; rate: { rating, slope, par } for
// those holes (for nine holes, the nine's own). Individual rounds and skins: the full playing handicap
// (match play: off the lowest). Teams: the allowances (best ball 85 %, scramble 35/15 or 20/15/10, alternate
// shot 50 % of the total); team match play: off the lowest side.
// Returns { play: [playing handicap per player], player: { pid: { n: strokes } }, team: { t: { n } }, teamPlay: [] }
export function roundStrokes(setup, players, holes, rate) {
  const nine = holes.length < 18;
  const ph = players.map(p => playingHandicap(p.index == null ? null : nine ? p.index / 2 : p.index, rate.rating, rate.slope, rate.par));
  const out = { play: ph, player: {}, team: {}, teamPlay: [] };
  const match = isTeamFormat(setup) ? setup.teamScoring === 'match' : setup.scoring === 'match';
  if (!isTeamFormat(setup)) {
    const use = match ? offLowest(ph) : ph;
    use.forEach((h, pid) => { out.player[pid] = strokesByHole(h, holes); });
    return out;
  }
  if (setup.format === 'bestball') {
    const each = ph.slice();
    setup.teams.forEach(T => { const a = teamAllowance('bestball', T.members.map(pid => ph[pid])).players; T.members.forEach((pid, i) => { each[pid] = a[i]; }); });
    const use = match ? offLowest(each) : each;
    use.forEach((h, pid) => { out.player[pid] = strokesByHole(h, holes); });
    return out;
  }
  const side = setup.teams.map(T => teamAllowance(setup.format, T.members.map(pid => ph[pid])).team);
  const use = match ? offLowest(side) : side;
  out.teamPlay = use;
  use.forEach((h, t) => { out.team[t] = strokesByHole(h, holes); });
  return out;
}
