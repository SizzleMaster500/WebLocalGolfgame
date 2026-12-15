// Tests for the Tour Match Play career (course/tourStats.js). Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as TS from '../src/course/tourStats.js';

// a match from a list of hole winners (0, 1, -1 halved)
const match = (id, names, ws, w, lead, left, extra = {}) => Object.assign({ id, date: id, course: 'ff', total: 18, names, w, lead, left, played: ws.length, sd: ws.length > 18,
  res: ws.map((x, k) => ({ n: (k % 18) + 1, w: x, s: [4, 4], sd: k >= 18 })) }, extra);
const E = 'Ethan', R = 'Reed';
const ms = [
  match(1, [E, R], [1, 1, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0], 0, 5, 4),           // 3 down, then won 5 & 4: a comeback, a big win
  match(2, [R, E], Array(18).fill(-1).map((x, k) => (k === 17 ? 0 : k === 0 ? 1 : -1)), 0, 1, 0), // halved till 17, Reed wins the 18th... level? (Ethan won 1st)
  match(3, [E, R], [...Array(18).fill(-1), 0], 0, 1, 0, { sd: true }),               // sudden death, Ethan wins at the 19th
  match(4, [E, R], [0, 0, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1, -1, -1], 1, 2, 1),  // Ethan led 2 up, lost 2 & 1
];

test('a player record: won, lost, streaks, margins, comebacks, sudden death, lost from a lead', () => {
  const r = TS.tourRecord(ms, E);
  assert.equal(r.played, 4); assert.equal(r.won, 2); assert.equal(r.lost, 2); assert.equal(r.halved, 0);
  assert.equal(r.titles, 2); assert.equal(r.biggest, '5 & 4');
  assert.equal(r.comebacks, 1); assert.equal(r.sdWon, 1); assert.equal(r.fromLead, 2);
  assert.equal(r.streak, -1, 'lost the last one');
  assert.equal(r.bestStreak, 1);
  assert.equal(TS.marginText(ms[2]), 'at the 19th');
});

test('head-to-head: wins each, holes won, the last 5, streaks, the rival', () => {
  const h = TS.tourH2H(ms, E, R);
  assert.equal(h.played, 4); assert.equal(h.a, 2); assert.equal(h.b, 2);
  assert.deepEqual(h.last5.map(x => x.r), ['L', 'W', 'L', 'W']);
  assert.equal(h.streak.who, R); assert.equal(h.streak.n, 1);
  assert.equal(TS.rival(ms, E), R);
  assert.equal(TS.meetingsLine(ms, E, R), 'Ethan 2-2 Reed in their Tour meetings');
  const more = ms.concat([match(5, [E, R], [1, 1, 1], 1, 3, 15), match(6, [E, R], [1, 1, 1], 1, 3, 15)]);
  assert.equal(TS.meetingsLine(more, E, R), 'Reed has won the last 3 meetings');
});

test('Order of Merit: win 3, halved 1, +1 for 5 & 4 or more; by points then win %', () => {
  assert.equal(TS.meritPoints(ms[0], 0), 4);
  assert.equal(TS.meritPoints(ms[3], 0), 0);
  const halved = match(9, ['Ann', E], [-1], -1, 0, 0);
  assert.equal(TS.meritPoints(halved, 0), 1);
  const t = TS.orderOfMerit(ms);
  // Ethan: 4 + 3 + 3 + 0 = ... match 2 has Ethan at index 1 winning? w=0 is Reed in [R, E]
  const e = t.find(x => x.name === E), r = t.find(x => x.name === R);
  assert.equal(e.pts, 4 + 0 + 3 + 0); assert.equal(r.pts, 3 + 3);
  assert.equal(t[0].name, E);
  const mv = TS.meritWithMoves(ms);
  assert.ok(mv.every(x => x.move != null));
  assert.equal(TS.tvLine(ms, E), 'Tour record 2-2 · Order of Merit No. 1');
});
