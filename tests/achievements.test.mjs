// Tests for the achievements (achievements.js): each one unlocks from a fake round, shot list or match that
// meets it, not from one that nearly does, and unlocks are saved once. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/achievements.js';

const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
// a round from scores on par 4s (strokes per hole); more: anything else on the record
const round = (scores, more = {}) => Object.assign({ complete: true, holes: scores.length >= 18 ? 18 : 9, played: scores.length, format: 'individual', course: 'ff',
  holeList: scores.map((s, i) => ({ hi: i, n: i + 1, par: 4, strokes: s, picked: false })), score: scores.reduce((a, b) => a + b, 0), par: 4 * scores.length }, more);
const has = (list, id) => list.includes(id);

test('the list: about 35, unique ids, every one with a name, a description and an icon', () => {
  assert.ok(A.ACHIEVEMENTS.length >= 33 && A.ACHIEVEMENTS.length <= 40);
  assert.equal(new Set(A.ACHIEVEMENTS.map(a => a.id)).size, A.ACHIEVEMENTS.length);
  for (const a of A.ACHIEVEMENTS) { assert.ok(a.name && a.desc && A.ICONS[a.icon], a.id); }
  assert.ok(A.ACHIEVEMENTS.filter(a => a.secret).length >= 3);
});

test('scoring: birdie, eagle, albatross, hole-in-one, break 90/80/70, bogey-free, three birdies in a row', () => {
  assert.ok(has(A.fromRound(round([4, 3, 4, 4, 4, 4, 4, 4, 4])), 'firstBirdie'));
  assert.ok(!has(A.fromRound(round(Array(9).fill(4))), 'firstBirdie'));
  assert.ok(has(A.fromRound(round([2, 4, 4])), 'eagle'));
  assert.ok(!has(A.fromRound(round([3, 4, 4])), 'eagle'));
  const ace = A.fromRound(round([1, 4, 4]));
  assert.ok(has(ace, 'holeInOne') && !has(ace, 'albatross'), 'an ace on a par 4 is a hole-in-one');
  const five = round([2]); five.holeList[0].par = 5;
  assert.ok(has(A.fromRound(five), 'albatross'));
  assert.ok(has(A.fromRound(round([...Array(17).fill(5), 4])), 'break90')); // 89
  assert.ok(!has(A.fromRound(round(Array(18).fill(5))), 'break90'));         // 90
  assert.ok(has(A.fromRound(round([...Array(17).fill(4), 3])), 'break80') && !has(A.fromRound(round(Array(18).fill(4))), 'break70'));
  assert.ok(has(A.fromRound(round(Array(9).fill(4))), 'bogeyFree'));
  assert.ok(!has(A.fromRound(round([...Array(8).fill(4), 5])), 'bogeyFree'));
  assert.ok(!has(A.fromRound(round(Array(9).fill(4), { complete: false })), 'bogeyFree'), 'only a finished round');
  assert.ok(has(A.fromRound(round([4, 3, 3, 3, 4])), 'threeBirdies'));
  assert.ok(!has(A.fromRound(round([3, 3, 4, 3, 3])), 'threeBirdies'));
  assert.ok(!has(A.fromRound(round([1, 4], { format: 'scramble' })), 'holeInOne'), 'not in a team format');
});

test('skill shots', () => {
  const s = (o) => A.fromRound(round([4]), [Object.assign({ lie: 'fairway', after: 'fairway', from: 100, fin: 10, club: '7i', total: 150 }, o)]);
  assert.ok(has(s({ lie: 'tee', club: 'D', total: 281 }), 'longBall')); assert.ok(!has(s({ lie: 'tee', club: 'D', total: 279 }), 'longBall'));
  assert.ok(has(s({ from: 150, fin: 0.9, after: 'green' }), 'dartThrower')); assert.ok(!has(s({ from: 135, fin: 0.5, after: 'green' }), 'dartThrower'));
  assert.ok(has(s({ back: 4.2 }), 'spinDoctor')); assert.ok(!has(s({ back: 3.9 }), 'spinDoctor'));
  assert.ok(has(s({ lie: 'rough', from: 20, after: 'holed' }), 'chipIn')); assert.ok(!has(s({ lie: 'green', club: 'P', from: 20, after: 'holed' }), 'chipIn'));
  assert.ok(has(s({ lie: 'green', club: 'P', from: 15.5, after: 'holed' }), 'longPutt')); assert.ok(!has(s({ lie: 'green', club: 'P', from: 14, after: 'holed' }), 'longPutt'));
  assert.ok(has(s({ trees: true, after: 'green' }), 'luckyBounce')); assert.ok(!has(s({ trees: true, after: 'rough' }), 'luckyBounce'));
  const r = round(Array(9).fill(4), { fairways: { hit: 7, of: 7 } }); assert.ok(has(A.fromRound(r), 'fairwayFinder'));
  r.fairways = { hit: 6, of: 7 }; assert.ok(!has(A.fromRound(r), 'fairwayFinder'));
  const sandy = round([4]); sandy.holeList[0].sand = true; assert.ok(has(A.fromRound(sandy), 'sandy'));
});

test('courses, friends and fun', () => {
  const lp = round([4, 4, 4, 4, 4, 4, 4, 3, 5, 6], { course: 'lp' });
  assert.ok(has(A.fromRound(lp), 'tamedPlateau'));
  assert.ok(!has(A.fromRound(round([4, 4, 4, 4, 4, 4, 4, 4, 5], { course: 'lp' })), 'tamedPlateau'));
  assert.ok(has(A.fromRound(round([1, 3], { course: 'sn' })), 'shortNineAce'));
  assert.deepEqual(A.fromCtp(0.28), ['closestEver']); assert.deepEqual(A.fromCtp(0.31), []);
  assert.ok(has(A.fromRound(round([4]), [], { skins: 5 }), 'skinsKing')); assert.ok(!has(A.fromRound(round([4]), [], { skins: 4 }), 'skinsKing'));
  assert.ok(has(A.fromRound(round(Array(9).fill(4), { format: 'scramble' }), [], { teamWon: true }), 'scrambleWin'));
  assert.ok(has(A.fromRound(round([4]), [], { ranOver: 1 }), 'bowling'));
  assert.ok(has(A.fromRound(round([4]), [], { gallery: 1 }), 'fore'));
  assert.ok(has(A.fromRound(round([4]), [], { chargedShots: 5 }), 'charged')); assert.ok(!has(A.fromRound(round([4]), [], { chargedShots: 4 }), 'charged'));
  assert.ok(has(A.fromRound(round(Array(9).fill(4), { beers: 3 })), 'partyGolfer'));
  assert.ok(!has(A.fromRound(round(Array(9).fill(5), { beers: 3 })), 'partyGolfer'), 'a bogey a hole is not better than bogey');
  const rounds = [round([4], { course: 'ff' }), round([4], { course: 'sn' })];
  assert.ok(!has(A.fromCareer(rounds, [], 'E', ['ff', 'sn', 'lp']), 'everyCourse'));
  rounds.push(round([4], { course: 'lp' })); assert.ok(has(A.fromCareer(rounds, [], 'E', ['ff', 'sn', 'lp']), 'everyCourse'));
  const ten = Array.from({ length: 10 }, () => round([4], { opp: [{ name: 'Reed', score: 5 }] }));
  assert.ok(has(A.fromCareer(ten, [], 'E'), 'rivalry')); assert.ok(!has(A.fromCareer(ten.slice(1), [], 'E'), 'rivalry'));
  const m = (w, ws, extra = {}) => Object.assign({ names: ['E', 'R'], w, total: 18, lead: 1, left: 0, res: ws.map((x, k) => ({ n: k + 1, w: x })) }, extra);
  assert.ok(has(A.fromCareer([], [m(0, [1, 1, 1, 0, 0, 0, 0])], 'E'), 'comebackKid'));
  assert.ok(!has(A.fromCareer([], [m(0, [1, 1, 0, 0, 0])], 'E'), 'comebackKid'));
  assert.ok(has(A.fromCareer([], [m(0, [0])], 'E'), 'tourChampion'));
  assert.ok(has(A.fromCareer([], [m(0, [0]), m(0, [0]), m(0, [0])], 'E'), 'hatTrick'));
});

test('unlocks are saved once; range balls; Locker room items', () => {
  A.useStorage(mem());
  assert.deepEqual(A.unlock('p1', ['eagle', 'nope']), ['eagle']);
  assert.deepEqual(A.unlock('p1', ['eagle']), [], 'only once');
  assert.ok(A.load('p1').got.eagle);
  for (let i = 0; i < 99; i++) assert.deepEqual(A.rangeBall('p1'), []);
  assert.deepEqual(A.rangeBall('p1'), ['rangeRat']);
  assert.equal(A.itemUnlocked('p1', 'trails:gold'), true, 'Eagle unlocks the gold trail');
  assert.equal(A.itemUnlocked('p1', 'balls:gold'), false);
  assert.equal(A.itemUnlocked('p2', 'balls:white'), true, 'items nobody has to earn are always there');
});
