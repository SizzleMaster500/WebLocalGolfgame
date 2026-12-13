// Tour Match Play: the match status, conceding, the early finish, sudden death, the championship
// tees and the head-to-head record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES, TEE_COLORS, TEE_NAMES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { tourMatch, holeWinner, ordinal } from '../src/course/rules.js';
import * as RS from '../src/course/roundState.js';
import { record, addResult, recordText } from '../src/course/h2h.js';

const N = ['Ethan', 'Reed'];
const res = ws => ws.map((w, i) => ({ n: i + 1, w }));

test('match status: UP, all square, dormie', () => {
  assert.equal(tourMatch([], 18, N).text, 'All square');
  assert.equal(tourMatch(res([0, 0]), 18, N).text, 'Ethan 2 UP');
  assert.equal(tourMatch(res([0, 1]), 18, N).text, 'All square');
  assert.equal(tourMatch(res([1, -1, 1]), 18, N).text, 'Reed 2 UP');
  // 2 up with 2 to play: dormie
  const d = tourMatch(res([...Array(16).fill(-1).map((_, i) => (i < 2 ? 0 : -1))]), 18, N);
  assert.equal(d.up, 2); assert.equal(d.left, 2); assert.ok(d.dormie); assert.equal(d.text, 'Ethan 2 UP (dormie)');
});

test('the match ends early: "wins 3 & 2"; later holes do not count', () => {
  // Reed wins holes 1-3, the rest halved until 16: 3 up with 2 left
  const ws = [1, 1, 1, ...Array(13).fill(-1)];
  const m = tourMatch(res(ws), 18, N);
  assert.ok(m.decided); assert.equal(m.winner, 1); assert.equal(m.text, 'Reed wins 3 & 2'); assert.equal(m.counted, 16);
  // two more holes for fun, won by Ethan: still 3 & 2
  assert.equal(tourMatch(res([...ws, 0, 0]), 18, N).text, 'Reed wins 3 & 2');
  // decided on the last hole
  assert.equal(tourMatch(res([...Array(17).fill(-1), 0]), 18, N).text, 'Ethan wins 1 up');
  // 9 holes: 5 & 4
  assert.equal(tourMatch(res([0, 0, 0, 0, 0]), 9, N).text, 'Ethan wins 5 & 4');
});

test('sudden death: level after the last hole, the first hole won decides it', () => {
  const ws = Array(18).fill(-1);
  const m = tourMatch(res(ws), 18, N);
  assert.ok(!m.decided); assert.equal(m.text, 'All square: sudden death');
  assert.ok(!tourMatch(res([...ws, -1]), 18, N).decided, 'a halved extra hole goes on');
  const w = tourMatch(res([...ws, -1, 1]), 18, N);
  assert.ok(w.decided); assert.equal(w.text, 'Reed wins at the 20th');
  assert.equal(ordinal(19), '19th'); assert.equal(ordinal(21), '21st'); assert.equal(ordinal(22), '22nd'); assert.equal(ordinal(11), '11th');
});

test('who wins a hole: lower score, halved, picked up, conceded', () => {
  assert.equal(holeWinner({ strokes: 4 }, { strokes: 5 }), 0);
  assert.equal(holeWinner({ strokes: 4 }, { strokes: 4 }), -1);
  assert.equal(holeWinner({ strokes: 4, picked: true }, { strokes: 4 }), 1);
  assert.equal(holeWinner({ strokes: 2, conceded: true }, { strokes: 5 }), 1);
});

// ---------- the rules of a round ----------
const W = buildHoleWorld(HOLES[2], { pin: 1 }); // a par 3
const tourRound = (holes = 'front', names = N) => {
  const R = { setup: { mode: 'tour', holes, tee: 'championship', gimmes: false, maxDouble: true, mulligans: 'off', scoring: 'match' }, holeIdx: 0, order: names.map((_, i) => i), lastScores: null,
    players: names.map(name => ({ name, card: {}, picked: {} })), match: RS.newMatch() };
  return R;
};
const shot = (from, to, more = {}) => Object.assign({ start: { x: from.x, y: 0, z: from.z }, end: { x: to.x, y: 0, z: to.z }, surf: W.surf(to.x, to.z), events: [], samples: [], duration: 3, holed: false, water: false }, more);
// d metres from the hole, towards the middle of the green (so it's on the green)
const onGreen = d => { const gx = W.green.x - W.cupX, gz = W.green.z - W.cupZ, l = Math.hypot(gx, gz) || 1; const p = { x: W.cupX + gx / l * d, z: W.cupZ + gz / l * d }; assert.equal(W.surf(p.x, p.z), 'green'); return p; };
const play = (H, R, pid, to, more) => { assert.ok(RS.applyShot(H, R, W, pid, shot({ x: H.hs[pid].bx, z: H.hs[pid].bz }, to, more), 0), `shot by ${pid}`); RS.tick(H, R, W, H.until); };
const holeOut = (H, R, pid) => play(H, R, pid, { x: W.cupX, z: W.cupZ }, { holed: true, surf: 'green' });

test('the championship tee is used, and nothing is a gimme', () => {
  const R = tourRound(), H = RS.newHole(R, W);
  assert.equal(H.hs[0].bx, W.tees.championship.x);
  play(H, R, 0, onGreen(0.8));
  assert.ok(!H.hs[0].done, 'no gimmes on tour');
});

test('C concedes the other player\'s putt: holed with one more stroke', () => {
  const R = tourRound(), H = RS.newHole(R, W);
  play(H, R, 0, onGreen(6)); play(H, R, 1, onGreen(2));
  assert.equal(H.cur, 0);
  assert.ok(!RS.concedePutt(H, R, W, 0), 'you cannot concede your own putt');
  assert.ok(RS.concedePutt(H, R, W, 1), 'Reed concedes Ethan\'s putt');
  assert.ok(H.hs[0].done); assert.equal(H.hs[0].strokes, 2);
  assert.equal(H.cur, 1);
  // not when the ball is off the green
  const R2 = tourRound(), H2 = RS.newHole(R2, W);
  assert.ok(!RS.concedePutt(H2, R2, W, 1), 'still on the tee');
  // and not in a casual round
  const R3 = tourRound(); R3.setup.mode = 'casual'; const H3 = RS.newHole(R3, W);
  play(H3, R3, 0, onGreen(6)); play(H3, R3, 1, onGreen(2));
  assert.ok(!RS.concedePutt(H3, R3, W, 1));
});

test('once a player cannot halve the hole, it ends; the winner has the honour next', () => {
  const R = tourRound(), H = RS.newHole(R, W);
  play(H, R, 0, onGreen(5)); play(H, R, 1, onGreen(8));
  play(H, R, 1, onGreen(3)); // Reed 2, still out
  holeOut(H, R, 0);          // Ethan in for 2... Reed has 2 already: can't halve
  assert.equal(H.phase, 'holeEnd');
  assert.deepEqual(R.match.res[0], { n: 3, w: 0, s: [2, 2], sd: false });
  assert.equal(RS.matchNow(R).text, 'Ethan 1 UP');
  // honours: Ethan won, so Ethan first (even though they played second order is [0, 1] anyway); try Reed winning
  R.holeIdx++; const H2 = RS.newHole(R, W);
  assert.deepEqual(H2.order, [0, 1]);
  RS.concedeHole(H2, R, W, 0); // Ethan gives Reed the hole
  assert.equal(R.match.res[1].w, 1);
  R.holeIdx++; const H3 = RS.newHole(R, W);
  assert.deepEqual(H3.order, [1, 0], 'Reed won the last hole: Reed tees off first');
});

test('the match decided early: the host can play on for fun (it does not count)', () => {
  const R = tourRound('front'); // 9 holes
  for (let i = 0; i < 5; i++) { R.holeIdx = i; const H = RS.newHole(R, W); RS.concedeHole(H, R, W, 1); if (i < 4) assert.equal(H.phase, 'holeEnd'); else { assert.equal(H.phase, 'roundEnd'); assert.ok(R.match.canPlayOn); assert.equal(R.match.over.text, 'Ethan wins 5 & 4'); assert.ok(RS.playOn(H, R)); assert.equal(H.phase, 'holeEnd'); } }
  for (let i = 5; i < 9; i++) { R.holeIdx = i; const H = RS.newHole(R, W); RS.concedeHole(H, R, W, 0); assert.equal(H.phase, i === 8 ? 'roundEnd' : 'holeEnd'); }
  assert.equal(R.match.over.text, 'Ethan wins 5 & 4');
  assert.equal(R.match.res.length, 5, 'the holes for fun are not in the match');
  assert.ok(R.players[0].card[W.n] != null, 'but they are on the scorecard');
});

test('level after the last hole: sudden death from the first hole again', () => {
  const R2 = tourRound('front');
  for (let i = 0; i < 9; i++) { R2.holeIdx = i; const H = RS.newHole(R2, W); play(H, R2, 0, onGreen(6)); play(H, R2, 1, onGreen(6)); holeOut(H, R2, 0); holeOut(H, R2, 1); assert.equal(H.phase, 'holeEnd'); }
  assert.equal(R2.match.sd, 1); assert.equal(RS.holeCount(R2), 10);
  assert.equal(RS.holeNumAt(R2, 9), 1, 'the 10th hole played is hole 1 again'); assert.ok(RS.isSuddenDeath(R2, 9));
  R2.holeIdx = 9; const H = RS.newHole(R2, W);
  play(H, R2, 0, onGreen(6)); play(H, R2, 1, onGreen(6)); holeOut(H, R2, 0); holeOut(H, R2, 1);
  assert.equal(H.phase, 'holeEnd'); assert.equal(R2.match.sd, 2, 'halved: one more');
  R2.holeIdx = 10; const H2 = RS.newHole(R2, W);
  RS.concedeHole(H2, R2, W, 0);
  assert.equal(H2.phase, 'roundEnd'); assert.equal(R2.match.over.text, 'Reed wins at the 11th');
  assert.ok(!R2.match.canPlayOn);
  assert.equal(R2.players[0].card[W.n], 2, 'sudden-death holes leave the card alone');
});

test('championship tees on every hole: black, 15-25 m behind the back tee (10-15 m on par 3s)', () => {
  assert.equal(TEE_NAMES.championship, 'Championship'); assert.ok(TEE_COLORS.championship < 0x303030);
  for (const d of HOLES) {
    const w = buildHoleWorld(d), extra = w.length('championship') - w.length('back');
    const [lo, hi] = d.par === 3 ? [10, 15] : [15, 25];
    assert.ok(extra >= lo - 0.5 && extra <= hi + 0.5, `hole ${d.n}: ${extra.toFixed(1)} m`);
    const t = w.tees.championship;
    assert.equal(w.surf(t.x, t.z), 'tee', `hole ${d.n}: on a tee box`);
    assert.ok(!w.trees.some(q => Math.hypot(q.x - t.x, q.z - t.z) < 6), `hole ${d.n}: no trees on it`);
  }
});

test('head-to-head record, counted once per match', () => {
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  assert.equal(recordText('Ethan', 'Reed', mem), '');
  addResult('Reed', 'Ethan', 'm1', mem); addResult('Reed', 'Ethan', 'm1', mem); // the same match twice
  addResult('reed', 'ethan', 'm2', mem); addResult('Ethan', 'Reed', 'm3', mem);
  assert.deepEqual(record('Ethan', 'Reed', mem), { played: 3, a: 1, b: 2 });
  assert.equal(recordText('Ethan', 'Reed', mem), 'Reed leads their head-to-head 2-1');
});

// ---------- more than two players ----------
const N3 = ['Ethan', 'Reed', 'Sam'];
test('three players: the outright best score wins a hole, a tie halves it', () => {
  assert.equal(holeWinner([{ strokes: 3 }, { strokes: 4 }, { strokes: 5 }]), 0);
  assert.equal(holeWinner([{ strokes: 3 }, { strokes: 3 }, { strokes: 2 }]), 2);
  assert.equal(holeWinner([{ strokes: 3 }, { strokes: 3 }, { strokes: 5 }]), -1, 'two tie for the best: halved');
  assert.equal(holeWinner([{ strokes: 3, conceded: true }, { strokes: 6, picked: true }, { strokes: 5 }]), 2);
  assert.equal(holeWinner([{ strokes: 3 }, { strokes: 3 }, { strokes: 2 }], [0, 1]), -1, 'sudden death: only the contenders count');
  // two-player calls are unchanged
  assert.equal(holeWinner({ strokes: 3 }, { strokes: 4 }), 0);
});

test('three players: status texts, the lead and an early finish', () => {
  assert.equal(tourMatch([], 18, N3).text, 'All square');
  assert.equal(tourMatch(res([0, 0, 1]), 18, N3).text, 'Ethan leads by 1');
  assert.equal(tourMatch(res([0, 1]), 18, N3).text, 'Ethan and Reed level');
  assert.equal(tourMatch(res([0, 1, 2]), 18, N3).text, 'All square');
  // 9 holes: Sam wins 5, nobody can catch up with 4 left
  const m = tourMatch(res([2, 2, 2, 2, 2]), 9, N3);
  assert.ok(m.decided); assert.equal(m.winner, 2); assert.equal(m.text, 'Sam wins 5 & 4');
  // decided on the last hole
  assert.equal(tourMatch(res([...Array(8).fill(-1), 1]), 9, N3).text, 'Reed wins by 1');
  // level leaders after 9: sudden death between them
  const l = tourMatch(res([0, 1, ...Array(7).fill(-1)]), 9, N3);
  assert.ok(!l.decided); assert.deepEqual(l.top, [0, 1]); assert.equal(l.text, 'Ethan and Reed level: sudden death');
  assert.equal(tourMatch(res([0, 1, ...Array(7).fill(-1), 1]), 9, N3).text, 'Reed wins at the 10th');
});

const playCur = (H, R, to, more) => play(H, R, H.cur, to, more);
test('three players on a hole: holing out makes the others pick up when they can\'t beat it', () => {
  const R = tourRound('front', N3), H = RS.newHole(R, W);
  for (let i = 0; i < 3; i++) playCur(H, R, onGreen(6 + i)); // Sam furthest away, then Reed, then Ethan
  assert.equal(H.cur, 2); holeOut(H, R, 2); // Sam in 2
  assert.equal(H.phase, 'playing', 'the others can still tie with a 2');
  assert.equal(H.cur, 1); playCur(H, R, onGreen(0.6)); // Reed misses: 2 strokes, can't beat Sam
  assert.ok(H.hs[1].done && H.hs[1].picked, 'Reed picks up');
  assert.equal(H.cur, 0); holeOut(H, R, 0); // Ethan in 2: ties Sam
  assert.equal(H.phase, 'holeEnd'); assert.equal(R.match.res[0].w, -1, 'halved');
  // the next hole: Reed concedes; Ethan and Sam play on; Sam concedes too: Ethan wins it
  R.holeIdx = 1; const H2 = RS.newHole(R, W);
  assert.ok(RS.concedeHole(H2, R, W, 1)); assert.notEqual(H2.phase, 'holeEnd');
  assert.ok(RS.concedeHole(H2, R, W, 2)); assert.equal(H2.phase, 'holeEnd'); assert.equal(R.match.res[1].w, 0);
  // conceding putts is one against one only
  R.holeIdx = 2; const H3 = RS.newHole(R, W);
  for (let i = 0; i < 3; i++) playCur(H3, R, onGreen(6 + i));
  assert.ok(!RS.concedePutt(H3, R, W, 0));
});

test('three players: sudden death is only for the players tied for the lead', () => {
  const R = tourRound('front', N3);
  const win = (i, w) => { R.holeIdx = i; const H = RS.newHole(R, W); for (let p = 0; p < 3; p++) if (p !== w) RS.concedeHole(H, R, W, p); return H; };
  const halve = i => { R.holeIdx = i; const H = RS.newHole(R, W); for (let k = 0; k < 3; k++) playCur(H, R, onGreen(6 + k)); while (H.cur >= 0) holeOut(H, R, H.cur); return H; };
  win(0, 0); win(1, 1); for (let i = 2; i < 9; i++) assert.equal(halve(i).phase, 'holeEnd');
  assert.equal(R.match.sd, 1); assert.deepEqual(R.match.sdPlayers, [0, 1]);
  R.holeIdx = 9; const H = RS.newHole(R, W);
  assert.ok(H.hs[2].done && H.hs[2].out, 'Sam sits out the sudden death');
  RS.concedeHole(H, R, W, 0);
  assert.equal(H.phase, 'roundEnd'); assert.equal(R.match.over.text, 'Reed wins at the 10th');
});
