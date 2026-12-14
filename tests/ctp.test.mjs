// Closest to the pin: best ball, the hole leaderboard, totals and hole wins, ties, water and out of
// bounds, the side contest, and the records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ballOf, bestBall, holeBoard, holeWinner, standings, sideLeader, recordBall, courseRecord, personalBest, aces, NO_SCORE } from '../src/course/ctp.js';

const W = { cupX: 0, cupZ: -100 };
const shot = (x, z, surf = 'green', o = {}) => Object.assign({ end: { x, z }, surf }, o);
const on = d => ({ d, on: true, kind: 'ok' }), off = d => ({ d, on: false, kind: 'ok' }), wet = () => ({ d: null, on: false, kind: 'water' });
const mem = () => ({ d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } });

test('a ball from a shot: distance, on the green, water, out of bounds, an ace', () => {
  assert.deepEqual(ballOf(shot(3, -104), W), { d: 5, on: true, kind: 'ok', x: 3, z: -104, club: null });
  assert.equal(ballOf(shot(0, -80, 'rough'), W).on, false);
  assert.equal(ballOf(shot(0, -50, 'water', { water: true }), W).d, null);
  assert.equal(ballOf(shot(40, -90, 'ob'), W).kind, 'ob');
  const ace = ballOf(shot(0, -100, 'green', { holed: true }), W, '9i');
  assert.equal(ace.kind, 'ace'); assert.equal(ace.d, 0); assert.equal(ace.club, '9i');
});

test('best ball: on the green beats any ball off it; no score comes last', () => {
  assert.equal(bestBall([off(1), on(6), on(4)]).d, 4);
  assert.equal(bestBall([wet(), off(9)]).d, 9);
  assert.equal(bestBall([wet()]).kind, 'water');
  assert.equal(bestBall([]), null);
});

test('hole leaderboard: balls off the green after every ball on it, ties share a place', () => {
  const b = holeBoard([
    { pid: 0, name: 'Ann', balls: [off(0.5)] }, { pid: 1, name: 'Ben', balls: [on(3.2)] },
    { pid: 2, name: 'Cat', balls: [on(3.2), wet()] }, { pid: 3, name: 'Dan', balls: [wet()] }, { pid: 4, name: 'Eve', balls: [on(1.1)] },
  ]);
  assert.deepEqual(b.map(r => r.name), ['Eve', 'Ben', 'Cat', 'Ann', 'Dan']);
  assert.deepEqual(b.map(r => r.pos), [1, 2, 2, 4, 5]);
  assert.equal(holeWinner([{ pid: 0, balls: [on(2)] }, { pid: 1, balls: [on(2)] }]), -1, 'a tie wins nobody the hole');
  assert.equal(holeWinner([{ pid: 0, balls: [wet()] }, { pid: 1, balls: [wet()] }]), -1, 'nobody scored');
  assert.equal(holeWinner([{ pid: 0, balls: [off(2)] }, { pid: 1, balls: [on(9)] }]), 1);
});

test('standings: by total of best distances (no score adds NO_SCORE), or by holes won', () => {
  const players = [{ pid: 0, name: 'Ann' }, { pid: 1, name: 'Ben' }, { pid: 2, name: 'Cat' }];
  const holes = [
    { n: 2, entries: [{ pid: 0, balls: [on(1)] }, { pid: 1, balls: [on(2)] }, { pid: 2, balls: [on(8)] }] },
    { n: 5, entries: [{ pid: 0, balls: [wet()] }, { pid: 1, balls: [on(3)] }, { pid: 2, balls: [on(2.5)] }] },
    { n: 8, entries: [{ pid: 0, balls: [on(0.5)] }, { pid: 1, balls: [off(4), on(6)] }, { pid: 2, balls: [on(2)] }] },
  ];
  const t = standings(players, holes, 'total');
  assert.deepEqual(t.map(r => [r.name, r.total, r.wins]), [['Ben', 11, 0], ['Cat', 12.5, 1], ['Ann', 1 + NO_SCORE + 0.5, 2]]);
  const w = standings(players, holes, 'wins');
  assert.deepEqual(w.map(r => r.name), ['Ann', 'Cat', 'Ben']);
  const tie = standings(players.slice(0, 2), [{ n: 1, entries: [{ pid: 0, balls: [on(2)] }, { pid: 1, balls: [on(2)] }] }], 'total');
  assert.deepEqual(tie.map(r => r.pos), [1, 1]);
});

test('the side contest: only tee shots that finish on the green, and only a closer one takes it', () => {
  let L = null;
  L = sideLeader(L, 0, Object.assign(off(0.4), { x: 0, z: 0 })); assert.equal(L, null, 'off the green does not count');
  L = sideLeader(L, 0, Object.assign(on(4), { x: 1, z: 2 })); assert.deepEqual(L, { pid: 0, d: 4, x: 1, z: 2 });
  L = sideLeader(L, 1, Object.assign(on(5), { x: 0, z: 0 })); assert.equal(L.pid, 0);
  L = sideLeader(L, 1, Object.assign(on(3.5), { x: 0, z: 0 })); assert.equal(L.pid, 1);
  L = sideLeader(L, 2, wet()); assert.equal(L.pid, 1);
});

test('records: a personal best per hole and course, the course record, and aces', () => {
  const s = mem();
  assert.equal(courseRecord('sn', 2, s), null);
  assert.deepEqual(recordBall('sn', 2, 'Ann', on(3), 1, s), { personal: true, course: true });
  assert.deepEqual(recordBall('sn', 2, 'Ben', on(4), 2, s), { personal: true, course: false });
  assert.deepEqual(recordBall('sn', 2, 'Ann', on(3.5), 3, s), { personal: false, course: false });
  assert.deepEqual(recordBall('sn', 2, 'Ben', on(0.42), 4, s), { personal: true, course: true });
  assert.deepEqual(courseRecord('sn', 2, s), { d: 0.42, name: 'Ben' });
  assert.equal(personalBest('sn', 2, 'Ann', s).d, 3);
  assert.equal(courseRecord('ff', 2, s), null, 'each course keeps its own');
  recordBall('sn', 6, 'Cat', { d: 0, on: true, kind: 'ace', club: 'PW' }, 5, s);
  assert.deepEqual(aces(s), [{ date: 5, course: 'sn', n: 6, name: 'Cat', club: 'PW' }]);
  assert.deepEqual(recordBall('sn', 6, 'Dan', wet(), 6, s), { personal: false, course: false }, 'no score: no record');
  assert.deepEqual(recordBall('sn', 6, 'Dan', { d: 2, on: false, kind: 'ok' }, 7, s), { personal: false, course: false }, 'off the green: no record');
});

// ---------- the rules of a round (roundState.js) ----------
import { buildHoleWorld } from '../src/course/hole.js';
import { SHORT_NINE } from '../src/course/shortNine.js';
import * as RS from '../src/course/roundState.js';
const W2 = buildHoleWorld(SHORT_NINE[1]); // hole 2: over a pond
const round = (n, setup) => ({ setup: Object.assign({ holes: 'full', tee: 'middle', gimmes: true, maxDouble: true, mulligans: 'off', course: 'sn' }, setup),
  holeIdx: 0, order: Array.from({ length: n }, (_, i) => i), lastScores: null, players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, card: {}, picked: {} })) });
const from = (H, pid) => ({ x: H.hs[pid].bx, z: H.hs[pid].bz });
const hit = (H, pid, to, more = {}) => Object.assign({ start: from(H, pid), end: to, surf: W2.surf(to.x, to.z), events: [], samples: [], duration: 3, holed: false, water: false }, more);
const nearCup = d => ({ x: W2.cupX + d, z: W2.cupZ });

test('the challenge: turns by fewest balls hit, every ball from the tee, no putting, the hole ends after the last ball', () => {
  const R = round(2, { mode: 'ctp', ctpBalls: 3, holeNums: [2] }), H = RS.newHole(R, W2, { now: 0 });
  const order = [];
  for (let k = 0; k < 6; k++) {
    const pid = H.cur; order.push(pid);
    assert.equal(H.hs[pid].lie, 'tee'); assert.equal(H.hs[pid].bx, W2.tees.middle.x);
    const to = k === 2 ? { x: W2.cupX, z: W2.cupZ + 40 } : nearCup(1 + k); // the third ball in the pond
    assert.ok(RS.applyShot(H, R, W2, pid, hit(H, pid, to, k === 2 ? { water: true, surf: 'water' } : {}), k * 10000));
    RS.tick(H, R, W2, H.until);
  }
  assert.deepEqual(order, [0, 1, 0, 1, 0, 1]);
  assert.equal(H.phase, 'roundEnd');
  assert.deepEqual(R.players[0].ctp[2].map(b => b.d), [1, null, 5]);
  assert.equal(R.players[0].ctp[2][1].kind, 'water');
  assert.deepEqual(R.players[1].ctp[2].map(b => b.d), [2, 4, 6]);
});

test('an ace in the challenge, and a hole-in-one in any round, are flagged for the celebration', () => {
  const R = round(1, { mode: 'ctp', ctpBalls: 1, holeNums: [2] }), H = RS.newHole(R, W2, { now: 0 });
  RS.applyShot(H, R, W2, 0, hit(H, 0, { x: W2.cupX, z: W2.cupZ }, { holed: true }), 0);
  assert.ok(H.shot.ace); assert.equal(H.shot.ball.kind, 'ace');
  const R2 = round(1, {}), H2 = RS.newHole(R2, W2, { now: 0 });
  RS.applyShot(H2, R2, W2, 0, hit(H2, 0, { x: W2.cupX, z: W2.cupZ }, { holed: true }), 0);
  assert.ok(H2.shot.ace);
});

test('the side contest: the closest tee shot on the green on a contest hole; a mulligan takes it back', () => {
  const R = round(3, { ctpSide: true, ctpHoles: [2, 5, 8], mulligans: 'any' }), H = RS.newHole(R, W2, { now: 0 });
  const tee = (pid, to, more) => { assert.ok(RS.applyShot(H, R, W2, pid, hit(H, pid, to, more), 0)); RS.tick(H, R, W2, H.until); };
  tee(0, nearCup(4));
  assert.equal(R.ctpWin[2].pid, 0); assert.equal(R.ctpWin[2].d, 4);
  tee(1, nearCup(2.5)); assert.equal(R.ctpWin[2].pid, 1);
  assert.ok(RS.applyMulligan(H, R, W2, 1, 0)); assert.equal(R.ctpWin[2].pid, 0, 'back to the one it beat');
  tee(1, nearCup(5)); assert.equal(R.ctpWin[2].pid, 0);
  const R2 = round(1, { ctpSide: false, ctpHoles: [2] }), H2 = RS.newHole(R2, W2, { now: 0 });
  RS.applyShot(H2, R2, W2, 0, hit(H2, 0, nearCup(1)), 0); assert.equal(R2.ctpWin, undefined, 'off: no contest');
});
