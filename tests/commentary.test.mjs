// Commentary: enough lines, the same line on every screen, the right line for a shot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LINES, lineCount, pickLine, openingLines, shotLine, SPEAKERS } from '../src/course/commentary.js';

test('at least 80 lines, 15-25 opening lines, 3-5 versions of each situation', () => {
  assert.ok(lineCount() >= 80);
  assert.ok(LINES.opening.length >= 15 && LINES.opening.length <= 25);
  for (const [k, l] of Object.entries(LINES)) if (k !== 'opening') assert.ok(l.length >= 3 && l.length <= 5, k);
});

test('seeded: the same seed gives the same line and speaker', () => {
  const v = { name: 'Reed', status: 'Reed 1 UP', ord: '3rd' };
  assert.deepEqual(pickLine('holeWon', 'h2:5', v), pickLine('holeWon', 'h2:5', v));
  const seen = new Set(); for (let i = 0; i < 30; i++) seen.add(pickLine('holeWon', 'h' + i, v).text);
  assert.ok(seen.size > 2, 'varies with the seed');
  for (let i = 0; i < 40; i++) { const l = pickLine('matchOver', i, { name: 'A', status: 'A wins 2 & 1' }); if (/Gordon/.test(l.text)) assert.equal(l.speaker, SPEAKERS[1]); assert.ok(!/\{/.test(l.text)); }
  const o = openingLines(3, { a: 'Ethan', b: 'Reed' });
  assert.ok(o.length >= 2 && o.length <= 3); assert.equal(new Set(o.map(x => x.text)).size, o.length);
});

test('which line a shot gets', () => {
  assert.equal(shotLine({ kind: 'birdie', big: { lie: 'tee', startCup: 160 } }, { strokes: 1 }), 'holeInOne');
  assert.equal(shotLine({ kind: 'birdie', big: { lie: 'rough', startCup: 12 } }, { strokes: 3 }), 'chipIn');
  assert.equal(shotLine({ kind: 'holed', big: { lie: 'green', startCup: 9 } }, { strokes: 4 }), 'longPutt');
  assert.equal(shotLine({ kind: 'holed', big: { lie: 'green', startCup: 1 } }, { strokes: 4 }), null);
  assert.equal(shotLine({ kind: 'water', big: {} }), 'water');
  assert.equal(shotLine({ kind: 'ok', react: 'ooh', big: { lie: 'green', startCup: 3 } }), 'lipOut');
  assert.equal(shotLine({ kind: 'ok', big: { lie: 'tee', surf: 'fairway', carry: 262, endCup: 150, startCup: 400 } }), 'longDrive');
  assert.equal(shotLine({ kind: 'ok', big: { lie: 'fairway', surf: 'green', carry: 140, endCup: 2, startCup: 140 } }), 'close');
});

test('the on-course reporter says the lines about shots round the green', async () => {
  const { REPORTER, ON_COURSE } = await import('../src/course/commentary.js');
  for (const kind of ON_COURSE) for (let i = 0; i < 20; i++) {
    const l = pickLine(kind, i, { name: 'A' });
    if (!/\b(Linda|Gordon)\b/.test(l.text)) assert.equal(l.speaker, REPORTER, kind);
  }
  for (let i = 0; i < 20; i++) assert.ok(SPEAKERS.includes(pickLine('longDrive', i, { name: 'A' }).speaker), 'the booth has the rest');
});
