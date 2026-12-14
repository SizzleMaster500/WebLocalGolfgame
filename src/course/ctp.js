// ctp.js: closest to the pin, the scoring and the records (pure: no three.js, no DOM; tested in Node).
//
// A ball: { d, on, kind, x, z, club } where d is the distance from the hole in metres when it stopped
// (null for no score: water or out of bounds), on: it stopped on the green, kind: 'ok', 'ace', 'water'
// or 'ob'. A player's best ball on a hole is the closest ball ON the green; balls off the green come
// after every ball on the green (closest first), and no-score balls last.
// The challenge: the smallest total of each player's best distances wins ('total'), or the most holes
// won ('wins': the outright best ball on a hole wins it; a tie wins nobody the hole).

export const NO_SCORE = 50; // m: what a hole with no ball scored adds to a player's total

// one ball from a finished shot (physics.js simulateShot result) on hole world W
export function ballOf(res, W, club = null) {
  if (res.water) return { d: null, on: false, kind: 'water', x: res.end.x, z: res.end.z, club };
  if (res.ob || res.surf === 'ob') return { d: null, on: false, kind: 'ob', x: res.end.x, z: res.end.z, club };
  if (res.holed) return { d: 0, on: true, kind: 'ace', x: W.cupX, z: W.cupZ, club };
  const d = Math.hypot(res.end.x - W.cupX, res.end.z - W.cupZ);
  return { d: +d.toFixed(2), on: res.surf === 'green', kind: 'ok', x: res.end.x, z: res.end.z, club };
}
// [group, distance]: smaller is better (0: on the green, 1: off it, 2: no score)
const key = b => (!b || b.d == null ? [2, Infinity] : [b.on ? 0 : 1, b.d]);
export const better = (a, b) => { const ka = key(a), kb = key(b); return ka[0] !== kb[0] ? ka[0] < kb[0] : ka[1] < kb[1]; };
const same = (a, b) => { const ka = key(a), kb = key(b); return ka[0] === kb[0] && ka[1] === kb[1]; };
// the best of a player's balls on a hole (null if they have none)
export function bestBall(balls) { let best = null; for (const b of balls || []) if (!best || better(b, best)) best = b; return best; }
// what a best ball adds to the total
export const scoreOf = b => (b && b.d != null ? b.d : NO_SCORE);

// The leaderboard for one hole. entries: [{ pid, name, balls }]. Returns the rows best first:
// { pid, name, best, pos } (ties share a position: 1, 2, 2, 4).
export function holeBoard(entries) {
  const rows = entries.map(e => ({ pid: e.pid, name: e.name, best: bestBall(e.balls) }));
  rows.sort((a, b) => (better(a.best, b.best) ? -1 : better(b.best, a.best) ? 1 : a.pid - b.pid));
  rows.forEach((r, i) => { r.pos = i && same(r.best, rows[i - 1].best) ? rows[i - 1].pos : i + 1; });
  return rows;
}
// the winner of a hole: the pid of the outright best ball, or -1 (a tie, or nobody scored)
export function holeWinner(entries) {
  const b = holeBoard(entries); if (!b.length || !b[0].best || b[0].best.d == null) return -1;
  return b.length > 1 && same(b[0].best, b[1].best) ? -1 : b[0].pid;
}
// The challenge standings. holes: [{ n, entries: [{ pid, name, balls }] }], how: 'total' or 'wins'.
// Returns rows best first: { pid, name, total, wins, pos, holes: { [n]: best } }; ties share a position.
// With 'wins', a tie on wins goes to the smaller total.
export function standings(players, holes, how = 'total') {
  const rows = players.map(p => ({ pid: p.pid, name: p.name, total: 0, wins: 0, holes: {} }));
  for (const h of holes) {
    const w = holeWinner(h.entries);
    for (const e of h.entries) { const r = rows.find(x => x.pid === e.pid); if (!r) continue; const b = bestBall(e.balls); r.holes[h.n] = b; r.total += scoreOf(b); if (e.pid === w) r.wins++; }
  }
  for (const r of rows) r.total = +r.total.toFixed(2);
  const cmp = (a, b) => (how === 'wins' && a.wins !== b.wins ? b.wins - a.wins : a.total - b.total);
  rows.sort((a, b) => cmp(a, b) || a.pid - b.pid);
  rows.forEach((r, i) => { r.pos = i && cmp(r, rows[i - 1]) === 0 ? rows[i - 1].pos : i + 1; });
  return rows;
}
// the side contest in a normal round: the closest tee shot that finished on the green (ace included).
// cur: the leader so far ({ pid, d, ... }) or null; returns the new leader (or cur if it isn't beaten)
export function sideLeader(cur, pid, ball) {
  if (!ball || ball.d == null || !ball.on) return cur;
  return !cur || ball.d < cur.d ? { pid, d: ball.d, x: ball.x, z: ball.z } : cur;
}

// ---------- records (in this browser) ----------
// { best: { [course]: { [n]: { [name]: { d, date } } } }, aces: [{ date, course, n, name, club }] }
const KEY = 'fairway-friends-ctp-v1';
const norm = n => String(n || '').trim();
const defStore = () => (typeof localStorage !== 'undefined' ? localStorage : null);
function load(store) { try { const v = JSON.parse(store.getItem(KEY) || 'null'); return v && v.best ? v : { best: {}, aces: [] }; } catch (e) { return { best: {}, aces: [] }; } }
function saveAll(store, all) { try { store.setItem(KEY, JSON.stringify(all)); } catch (e) { /* ignore */ } }

// A ball for the records: a player's best on a hole of a course. Returns { personal, course } (true when
// it's a new personal best or a new course record). Only balls on the green count (an ace too).
export function recordBall(course, n, name, ball, date = Date.now(), store = defStore()) {
  if (!store || !ball || ball.d == null || !ball.on) return { personal: false, course: false };
  const all = load(store), c = all.best[course] || (all.best[course] = {}), h = c[n] || (c[n] = {}), who = norm(name);
  const before = courseRecord(course, n, store);
  const personal = !h[who] || ball.d < h[who].d;
  if (personal) h[who] = { d: ball.d, date };
  if (ball.kind === 'ace') all.aces.push({ date, course, n, name: who, club: ball.club || null });
  saveAll(store, all);
  return { personal, course: personal && (!before || ball.d < before.d) };
}
// the course record on a hole: { d, name } or null
export function courseRecord(course, n, store = defStore()) {
  if (!store) return null;
  const h = (load(store).best[course] || {})[n]; if (!h) return null;
  let rec = null; for (const [name, v] of Object.entries(h)) if (!rec || v.d < rec.d) rec = { d: v.d, name };
  return rec;
}
export const personalBest = (course, n, name, store = defStore()) => { const h = store && (load(store).best[course] || {})[n]; return (h && h[norm(name)]) || null; };
export const aces = (store = defStore()) => (store ? load(store).aces : []);
