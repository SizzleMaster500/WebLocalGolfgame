// The course list: ids, par, the holes a setup plays, old saves without a course, the small map,
// and the head-to-head kept per course.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, courseById, courseOf, holeSets, holeNums, setupHoles, courseMapSVG, DEFAULT_COURSE } from '../src/course/courses.js';
import { HOLES } from '../src/course/holes.js';
import { record, addResult } from '../src/course/h2h.js';

test('every course has a unique id, its holes numbered in order, and the par it says', () => {
  const ids = new Set();
  for (const c of COURSES) {
    assert.ok(!ids.has(c.id), `${c.id}: unique`); ids.add(c.id);
    assert.ok(c.name && c.theme && c.teeNames && c.teeNames.middle, `${c.id}: name, theme, tee names`);
    assert.equal(typeof c.altitude, 'number');
    c.holes.forEach((h, i) => assert.equal(h.n, i + 1, `${c.id}: hole ${i + 1} numbered`));
    assert.equal(c.holes.reduce((a, h) => a + h.par, 0), c.par, `${c.id}: par`);
  }
  assert.equal(courseById('ff').holes, HOLES);
  assert.equal(courseById('ff').par, 72);
});

test('an unknown or missing course id plays the home course (old saved rounds still load)', () => {
  assert.equal(courseById('nope').id, DEFAULT_COURSE);
  assert.equal(courseOf({ holes: 'front' }).id, DEFAULT_COURSE);
  assert.equal(courseOf(null).id, DEFAULT_COURSE);
});

test('the holes a setup plays', () => {
  assert.deepEqual(holeNums({ course: 'ff', holes: 'back' }), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  assert.deepEqual(holeNums({ holes: 'front' }), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(holeNums({ course: 'ff', holes: 'full' }).length, 18);
  assert.deepEqual(holeNums({ holes: 'full', holeNums: [3, 4] }), [3, 4], 'a started round keeps its own list');
  assert.deepEqual(setupHoles({ holes: 'back' }).map(h => h.n), [10, 11, 12, 13, 14, 15, 16, 17, 18]);
  const nine = { holes: HOLES.slice(0, 9) };
  assert.deepEqual(Object.keys(holeSets(nine)), ['full'], 'a nine-hole course has no front or back nine');
});

test('the small course map draws every hole', () => {
  for (const c of COURSES) {
    const svg = courseMapSVG(c);
    assert.equal((svg.match(/<polyline/g) || []).length, c.holes.length);
    assert.ok(!/NaN|Infinity/.test(svg), 'no broken numbers');
  }
});

test('the head-to-head keeps a tally per course beside the overall one', () => {
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  addResult('Reed', 'Ethan', 'm1', mem, 'ff'); addResult('Ethan', 'Reed', 'm2', mem, 'other'); addResult('Reed', 'Ethan', 'm3', mem);
  assert.deepEqual(record('Ethan', 'Reed', mem), { played: 3, a: 1, b: 2 });
  assert.deepEqual(record('Ethan', 'Reed', mem, 'ff'), { played: 1, a: 0, b: 1 });
  assert.deepEqual(record('Ethan', 'Reed', mem, 'other'), { played: 1, a: 1, b: 0 });
  assert.deepEqual(record('Ethan', 'Reed', mem, 'none'), { played: 0, a: 0, b: 0 });
});
