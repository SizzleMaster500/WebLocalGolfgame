// The course ratings and slopes stored in src/course/courses.js (worked out by npm run ratings): every tee
// has them, they make sense, and a round's rating for its holes. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, courseRate } from '../src/course/courses.js';

test('every course and tee has a rating and a slope from 55 to 155', () => {
  for (const c of COURSES) for (const tee of Object.keys(c.teeNames)) {
    const r = c.ratings && c.ratings[tee];
    assert.ok(r, `${c.id} ${tee}`);
    assert.ok(r.slope >= 55 && r.slope <= 155, `${c.id} ${tee} slope ${r.slope}`);
    assert.ok(Math.abs(r.rating - c.par) < c.par * 0.15, `${c.id} ${tee} rating ${r.rating} near par ${c.par}`);
  }
});
test('they make sense: longer tees rate higher; the main back tees near par; Le Plateau harder', () => {
  for (const c of COURSES) {
    const tees = Object.keys(c.teeNames), rs = tees.map(t => c.ratings[t]);
    for (let i = 1; i < rs.length; i++) { assert.ok(rs[i].rating >= rs[i - 1].rating - 0.5, `${c.id}: ${tees[i]} rating`); assert.ok(rs[i].slope >= rs[i - 1].slope, `${c.id}: ${tees[i]} slope`); }
  }
  const ff = COURSES.find(c => c.id === 'ff'), lp = COURSES.find(c => c.id === 'lp');
  assert.ok(Math.abs(ff.ratings.back.rating - 72) <= 2, 'main course back tees about par');
  assert.ok(lp.ratings.championship.rating > ff.ratings.championship.rating + 1, 'Le Plateau rates higher');
  assert.ok(lp.ratings.championship.slope > ff.ratings.championship.slope, 'and has a higher slope');
  const kp = COURSES.find(c => c.id === 'kp'); // Phase 18: the coast is the hardest, with the highest slope in the game
  assert.ok(kp.ratings.championship.rating > lp.ratings.championship.rating, 'Kumsal Pines rates higher than Le Plateau');
  assert.ok(kp.ratings.championship.slope >= Math.max(...COURSES.flatMap(c => Object.values(c.ratings).map(r => r.slope))), 'and has the highest slope');
});
test("a round's rating: the whole course, a nine of it, the Short Nine", () => {
  const ff = COURSES.find(c => c.id === 'ff');
  assert.deepEqual(courseRate({ course: 'ff', tee: 'back', holes: 'full' }), { rating: ff.ratings.back.rating, slope: ff.ratings.back.slope, par: 72 });
  const front = courseRate({ course: 'ff', tee: 'back', holes: 'front' });
  assert.equal(front.par, 36); assert.ok(Math.abs(front.rating - ff.ratings.back.rating / 2) < 0.2);
  const sn = courseRate({ course: 'sn', tee: 'middle', holes: 'full' });
  assert.equal(sn.par, 27); assert.ok(sn.rating > 20 && sn.rating < 34);
});
