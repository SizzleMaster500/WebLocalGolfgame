// Tests for the handicap (handicap.js). Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as HC from '../src/handicap.js';

const holes18 = Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: [4, 5, 3, 4, 4, 3, 4, 5, 4][i % 9], si: [7, 3, 11, 15, 1, 13, 5, 17, 9, 8, 4, 12, 16, 2, 14, 6, 18, 10][i] }));

test('differentials: (adjusted - rating) x 113 / slope, one decimal', () => {
  assert.equal(HC.differential(90, 72, 113), 18);
  assert.equal(HC.differential(85, 70.4, 130), 12.7);
});

test('net double bogey caps, and par + 5 before a handicap', () => {
  const card = { 1: 9, 2: 5, 3: 7 }, holes = holes18.slice(0, 3);
  assert.equal(HC.adjustedGross(card, holes), 9 + 5 + 7, 'par + 5: 9, 10, 8 caps');
  const strokes = { 1: 1, 2: 0, 3: 0 };
  assert.equal(HC.adjustedGross(card, holes, strokes), 7 + 5 + 5, 'net double bogey: 4+2+1, 5 (under), 3+2');
});

test('the index: best 8 of 20, the small-number table, max 54, none below 3', () => {
  assert.equal(HC.handicapIndex([10, 12]), null);
  assert.equal(HC.handicapIndex([10, 12, 14]), 8);       // lowest 1 - 2
  assert.equal(HC.handicapIndex([10, 12, 14, 9]), 8);    // lowest 1 - 1
  assert.equal(HC.handicapIndex([10, 12, 14, 9, 11]), 9);
  assert.equal(HC.handicapIndex([10, 12, 14, 9, 11, 8]), 7.5); // avg lowest 2 (8, 9) - 1
  const twenty = Array.from({ length: 20 }, (_, i) => 30 - i); // 30 .. 11
  assert.equal(HC.handicapIndex(twenty), 14.5); // lowest 8: 11..18
  assert.equal(HC.handicapIndex([...Array(5).fill(99), ...twenty]), 14.5, 'only the last 20 count');
  assert.equal(HC.handicapIndex([80, 80, 80, 80, 80]), 54);
  assert.equal(HC.indexText(null), '—'); assert.equal(HC.indexText(-1.2), '+1.2'); assert.equal(HC.indexText(12), '12.0');
});

test('nine-hole rounds combine into one 18-hole differential', () => {
  const a = { complete: true, holes: 9, adjusted: 45, rating: 36, slope: 113, date: 1 }, b = { complete: true, holes: 9, adjusted: 43, rating: 35, slope: 125, date: 2 };
  assert.equal(HC.combineNines(a, b), HC.differential(88, 71, 119));
  const d = HC.differentials([a, { complete: true, holes: 18, adjusted: 90, rating: 72, slope: 113, date: 3 }, b]);
  assert.deepEqual(d.map(x => x.diff), [18, HC.combineNines(a, b)]);
});

test('playing handicap and strokes by stroke index', () => {
  assert.equal(HC.playingHandicap(12.4, 72.5, 125, 72), 14);
  assert.equal(HC.playingHandicap(null, 72, 113, 72), 0);
  const s = HC.strokesByHole(22, holes18);
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 22);
  for (const h of holes18) assert.equal(s[h.n], 1 + (h.si <= 4 ? 1 : 0));
});

test('which rounds count', () => {
  const r = { complete: true, holes: 18, format: 'individual', mode: 'casual', volt: 'off' };
  assert.ok(HC.roundCounts(r).ok);
  assert.ok(HC.roundCounts(Object.assign({}, r, { mode: 'tour' })).ok, 'Tour counts');
  assert.equal(HC.roundCounts(Object.assign({}, r, { format: 'scramble' })).ok, false);
  assert.equal(HC.roundCounts(Object.assign({}, r, { mode: 'ctp' })).ok, false);
  assert.equal(HC.roundCounts(Object.assign({}, r, { volts: 1 })).why, 'not counted (power-ups)');
  assert.ok(HC.roundCounts(Object.assign({}, r, { volt: '2', volts: 0 })).ok, 'VOLT allowed but none drunk: it counts');
  assert.equal(HC.roundCounts(Object.assign({}, r, { complete: false })).ok, false);
  assert.equal(HC.roundCounts(Object.assign({}, r, { holes: 6 })).ok, false);
});
