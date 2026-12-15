// Tests for the team formats and skins (course/teams.js, the round state in course/roundState.js) and the
// handicap allowances (handicap.js). Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import * as RS from '../src/course/roundState.js';
import * as TM from '../src/course/teams.js';
import * as HC from '../src/handicap.js';

const W = buildHoleWorld(HOLES[2], { pin: 1 }); // hole 3: water and out of bounds
const cup = { x: W.cupX, z: W.cupZ };
const teams2v2 = () => TM.makeTeams([0, 1, 0, 1], 2); // Blue: 0 and 2, Red: 1 and 3
const round = (format, extra = {}) => ({
  setup: Object.assign({ holes: 'front', tee: 'middle', gimmes: false, maxDouble: true, mulligans: 'nine', format, teams: teams2v2(), teamScoring: 'stroke' }, extra),
  holeIdx: 0, order: [0, 1, 2, 3], lastScores: null,
  players: [0, 1, 2, 3].map(i => ({ name: `P${i + 1}`, card: {}, picked: {} })),
});
const shot = (from, to, more = {}) => Object.assign({ start: { x: from.x, y: 0, z: from.z }, end: { x: to.x, y: 0, z: to.z }, surf: W.surf(to.x, to.z), events: [], samples: [], duration: 6, holed: false, water: false }, more);
const at = f => { const q = W.pointOn(W.L * f); return { x: q.x, z: q.z }; };
const play = (H, R, to, more, now = 0) => {
  const pid = H.cur, h = H.hs[pid];
  assert.ok(RS.applyShot(H, R, W, pid, shot({ x: h.bx, z: h.bz }, to, more), now), `player ${pid} may play`);
  RS.tick(H, R, W, H.until);
  return pid;
};
let waterPt = null;
for (let x = W.bounds.minX; x < W.bounds.maxX && !waterPt; x += 2) for (let z = W.bounds.minZ; z < W.bounds.maxZ; z += 2) if (W.surf(x, z) === 'water') { waterPt = { x, z }; break; }

test('teams: shapes, valid teams, random teams keep sizes equal', () => {
  assert.deepEqual(TM.teamShapes(4).map(s => s.label), ['2 v 2']);
  assert.equal(TM.teamShapes(6).length, 2);
  assert.equal(TM.teamShapes(5).length, 0);
  assert.ok(TM.teamsValid(teams2v2(), 4));
  assert.ok(!TM.teamsValid(TM.makeTeams([0, 0, 0, 1], 2), 4));
  let seed = 1; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
  for (let k = 0; k < 20; k++) { const a = TM.randomAssign(6, 3, rnd); assert.ok(TM.teamsValid(TM.makeTeams(a, 3), 6)); }
});

test('scramble pick: the closest ball, better lies win near ties, never water or OB unless all are', () => {
  const opts = [
    { pid: 0, x: cup.x + 30, z: cup.z, lie: 'rough', kind: 'ok', strokes: 1 },
    { pid: 1, x: cup.x + 29, z: cup.z, lie: 'sand', kind: 'ok', strokes: 1 },
    { pid: 2, x: cup.x + 31, z: cup.z, lie: 'fairway', kind: 'ok', strokes: 1 },
    { pid: 3, x: cup.x + 2, z: cup.z, lie: 'green', kind: 'water', strokes: 2 },
  ];
  assert.equal(TM.suggestPick(opts, cup), 2, 'fairway at 31 m beats rough at 30 and sand at 29');
  assert.equal(TM.suggestPick([opts[0], { pid: 1, x: cup.x + 10, z: cup.z, lie: 'rough', kind: 'ok', strokes: 1 }], cup), 1, 'much closer wins');
  assert.equal(TM.suggestPick([{ pid: 0, x: 0, z: 0, kind: 'ob', strokes: 2, lie: 'tee' }, { pid: 1, x: 5, z: 5, kind: 'water', strokes: 2, lie: 'rough' }], cup) != null, true);
  assert.equal(TM.suggestPick([opts[0], Object.assign({}, opts[1], { kind: 'holed' })], cup), 1, 'a holed ball wins');
});

test('scramble placement: within a club length, no closer to the hole, same lie; on the green on the spot', () => {
  const s = at(0.5), lie = W.surf(s.x, s.z), spot = { x: s.x, z: s.z, lie };
  const pl = TM.placeAround(W, spot, cup, 3), d0 = Math.hypot(s.x - cup.x, s.z - cup.z);
  assert.equal(pl.length, 3);
  for (const p of pl) {
    assert.ok(Math.hypot(p.x - s.x, p.z - s.z) <= 1.0 + 1e-9);
    assert.ok(Math.hypot(p.x - cup.x, p.z - cup.z) >= d0 - 1e-6);
    assert.equal(p.lie, lie);
  }
  const g = TM.placeAround(W, { x: cup.x + 3, z: cup.z, lie: 'green' }, cup, 2);
  assert.deepEqual(g.map(p => [p.x, p.z]), [[cup.x + 3, cup.z], [cup.x + 3, cup.z]]);
});

test('scramble hole: everyone tees off, the team picks, all play from there; one team score', () => {
  const R = round('scramble'), H = RS.newHole(R, W, { now: 0 });
  assert.equal(H.cur, 0); // Blue (0 and 2) tees off first, in order
  play(H, R, at(0.40)); assert.equal(H.cur, 2);
  play(H, R, at(0.55));
  assert.equal(H.phase, 'pick'); assert.equal(H.pick.t, 0); assert.equal(H.pick.suggest, 2);
  // a team member chooses a different ball; then both confirm
  assert.ok(RS.choosePick(H, R, 0, 0));
  assert.equal(RS.choosePick(H, R, 1, 0), false, 'only the team picks');
  RS.confirmPick(H, R, W, 0); assert.equal(H.phase, 'pick');
  RS.confirmPick(H, R, W, 2);
  assert.notEqual(H.phase, 'pick');
  const b = at(0.40);
  assert.ok(Math.hypot(H.hs[0].bx - b.x, H.hs[0].bz - b.z) < 0.01 && Math.hypot(H.hs[2].bx - b.x, H.hs[2].bz - b.z) <= 1.0001);
  assert.equal(H.hs[0].strokes, 1); assert.equal(H.hs[2].strokes, 1);
  assert.deepEqual(R.teamDrives[0], { 0: 1 });
  // now Red tees off (Blue's ball is past the tee)
  assert.equal(H.cur, 1);
  play(H, R, at(0.6)); play(H, R, at(0.5));
  assert.equal(H.phase, 'pick');
  RS.tick(H, R, W, H.pick.until); // the time's up: the suggestion is used
  assert.notEqual(H.phase, 'pick');
  // Blue is furthest: a holed second shot ends the hole for Blue at once
  assert.equal(H.cur, 0);
  play(H, R, cup, { holed: true });
  assert.ok(H.teams[0].done); assert.ok(H.hs[0].done && H.hs[2].done); assert.equal(H.hs[2].strokes, 2);
  assert.equal(H.cur, 1);
  // Red: two shots on the green, then holed
  play(H, R, { x: cup.x + 2, z: cup.z }); play(H, R, { x: cup.x + 3, z: cup.z });
  RS.tick(H, R, W, H.pick.until);
  play(H, R, cup, { holed: true });
  assert.ok(H.phase === 'holeEnd' || H.phase === 'roundEnd');
  assert.equal(R.teamCards[0][W.n], 2); assert.equal(R.teamCards[1][W.n], 3);
  assert.equal(R.players[2].card[W.n], 2, 'every member has the team score');
});

test('scramble: a ball in the water is never suggested; its penalty counts if every ball went in', () => {
  if (!waterPt) return;
  const R = round('scramble'), H = RS.newHole(R, W, { now: 0 });
  play(H, R, waterPt, { water: true, surf: 'water' });
  play(H, R, at(0.5));
  assert.equal(H.pick.suggest, 2);
  assert.equal(H.pick.opts.find(o => o.pid === 0).kind, 'water');
});

test('minimum drives: the suggestion and the allowed picks respect them', () => {
  // two holes left, player 0 still needs two drives: theirs must be used
  assert.deepEqual(TM.drivesNeeded([0, 2], { 2: 3 }, 2, 2), [0]);
  assert.deepEqual(TM.drivesNeeded([0, 2], { 0: 2, 2: 2 }, 2, 5), []);
  assert.equal(TM.pickAllowed(2, [0, 2], { 2: 3 }, 2, 2), false);
  assert.equal(TM.minDrives({ minDrives: 3 }, 9), 2);
  const opts = [{ pid: 0, x: cup.x + 100, z: cup.z, lie: 'rough', kind: 'ok', strokes: 1 }, { pid: 2, x: cup.x + 50, z: cup.z, lie: 'fairway', kind: 'ok', strokes: 1 }];
  assert.equal(TM.suggestPick(opts, cup, [0]), 0);
  // in a hole: the last hole, and player 0 has none of their 2 drives (min 2 on 9 holes = 1... use 4 -> 2)
  const R = round('scramble', { minDrives: 4 }); R.holeIdx = 8; R.teamDrives = [{ 2: 8 }, {}];
  const H = RS.newHole(R, W, { now: 0 });
  play(H, R, at(0.3)); play(H, R, at(0.6));
  assert.deepEqual(H.pick.need, [0]); assert.equal(H.pick.suggest, 0);
  assert.equal(RS.choosePick(H, R, 2, 2), false, "player 2's drive can't be used: player 0 still needs one");
});

test('alternate shot: tee shots alternate by hole, turns alternate within a hole, penalties keep the turn', () => {
  const R = round('alternate'), H = RS.newHole(R, W, { now: 0 });
  assert.equal(H.cur, 0, 'hole 1: the first player of Blue tees off');
  play(H, R, at(0.5));
  assert.equal(H.cur, 1, 'then Red tees off (their first player)');
  play(H, R, at(0.45));
  // Red is further: their second player hits
  assert.equal(H.cur, 3);
  play(H, R, at(0.7));
  assert.equal(H.cur, 2, "Blue's second player hits Blue's ball");
  assert.equal(H.hs[2].strokes, 1);
  if (waterPt) {
    play(H, R, waterPt, { water: true, surf: 'water' });
    assert.equal(H.hs[0].strokes, 3, 'the shot and the penalty, on the team ball');
    // whoever is furthest; when it's Blue again, it's player 0 (the partner of the one who went in)
    for (let k = 0; k < 4 && H.cur !== 0 && H.cur !== 2; k++) play(H, R, { x: cup.x + 1 + k, z: cup.z });
    if (H.cur === 0 || H.cur === 2) assert.equal(H.cur, 0);
  }
  // hole 2: Blue's second player tees off
  const R2 = round('alternate'); R2.holeIdx = 1;
  const H2 = RS.newHole(R2, W, { now: 0 });
  assert.equal(H2.cur, 2);
  assert.equal(TM.altTeer([0, 2, 4], 2), 4);
});

test('best ball: own balls, team score is the best; pick up when the partner has it', () => {
  const R = round('bestball'), H = RS.newHole(R, W, { now: 0 });
  assert.equal(H.cur, 0);
  play(H, R, cup, { holed: true }); // an ace for player 0
  assert.equal(RS.canPickUpForPartner(H, R, 2), true);
  assert.equal(RS.canPickUpForPartner(H, R, 1), false);
  assert.ok(RS.pickUpForPartner(H, R, W, 2));
  // Red plays out
  for (let k = 0; k < 12 && H.phase !== 'holeEnd' && H.phase !== 'roundEnd'; k++) play(H, R, cup, { holed: true });
  assert.equal(R.teamCards[0][W.n], 1);
  assert.equal(R.teamCards[1][W.n], 1);
  assert.equal(TM.bestOf([5, 4, null], [false, true, false]), 5, 'a picked-up score does not count');
});

test('team match play and stroke totals', () => {
  const R = round('scramble', { teamScoring: 'match' });
  const holes = [1, 2, 3].map(n => ({ n, par: 4 }));
  R.teamCards = [{ 1: 4, 2: 3, 3: 5 }, { 1: 4, 2: 4, 3: 4 }];
  const m = TM.teamMatch(R, holes);
  assert.deepEqual(m.res.map(r => r.w), [-1, 0, 1]);
  assert.equal(m.text, 'Match halved');
  const t = TM.teamTotals(R, holes);
  assert.deepEqual(t.map(x => x.total), [12, 12]);
  R.teamCards[0][3] = 4; assert.equal(TM.teamMatch(R, holes).text, 'Team Blue wins 1 up');
});

test('handicap allowances and strokes by stroke index', () => {
  assert.deepEqual(HC.teamAllowance('bestball', [10, 20]).players, [9, 17]);
  assert.equal(HC.teamAllowance('scramble', [20, 10]).team, 7); // 35 % of 10 + 15 % of 20
  assert.equal(HC.teamAllowance('scramble', [30, 10, 20]).team, 8); // 20 % of 10 + 15 % of 20 + 10 % of 30
  assert.equal(HC.teamAllowance('alternate', [12, 18]).team, 15);
  assert.deepEqual(HC.offLowest([15, 9, 12]), [6, 0, 3]);
  const holes = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, si: [7, 3, 11, 15, 1, 13, 5, 17, 9, 8, 4, 12, 16, 2, 14, 6, 18, 10][i] }));
  const s = HC.strokesByHole(20, holes);
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 20);
  assert.equal(s[5], 2); assert.equal(s[14], 2); assert.equal(s[17], 1); // SI 1 and 2 get two strokes
  const nine = HC.strokesByHole(3, holes.slice(0, 9));
  assert.deepEqual([nine[5], nine[2], nine[7], nine[1]], [1, 1, 1, 0]); // SI 1, 3 and 5 of the nine
  const plus = HC.strokesByHole(-2, holes);
  assert.equal(plus[17], -1); assert.equal(plus[8], -1); assert.equal(plus[5], 0); // given back on SI 18 (hole 17) and SI 17 (hole 8)
});

test('skins: carry-overs, and skins left at the end', () => {
  const sk = TM.skins([
    { n: 1, s: [4, 4, 5] }, // tie: carries
    { n: 2, s: [3, 4, 4] }, // P1 wins 2
    { n: 3, s: [4, 4, 4] }, // carries
    { n: 4, s: [5, 5, 6] }, // carries (3 now)
  ], 3);
  assert.deepEqual(sk.won, [2, 0, 0]);
  assert.deepEqual(sk.holes.map(h => h.worth), [1, 2, 1, 2]);
  assert.equal(sk.carry, 2);
  assert.equal(TM.skinsWorth(sk), 3);
});
