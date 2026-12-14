// Shot replays: the cameras for each kind of shot, the timing taken from the path, the swing timeline,
// the great shots, and the rules for automatic replays (never on your turn).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateShot, flatWorld, clubById, mulberry32 } from '../src/physics.js';
import { planReplay, at, times, shotKind, cameraAt, greatShot, autoReplayOK, autoMode, askReplayOK, makeRecord, keep, swingTimeline, swingAt,
  madeUpSwing, bestShots, KEEP, SWING_SLOW, frameOf } from '../src/replay.js';

// a straight shot down -z (yaw 0) with a flight, a landing and a roll
const res = (o = {}) => Object.assign({
  club: '7i', yaw: 0, start: { x: 0, y: 0, z: 0 }, end: { x: 0, y: 0, z: -150 }, land: { x: 0, z: -140 }, total: 150, carry: 140,
  samples: [[0, 0, 0, 0], [2, 0, 25, -80], [4.2, 0, 0, -140], [6, 0, 0, -150]], events: [[4.2, 'land', 'fairway', 20]], duration: 6, swing: { power: 0.8 },
}, o);
const rec = (r, o = {}) => Object.assign(makeRecord({ res: r, pid: 0, name: 'Ann', hole: 3, par: 4, cup: { x: 0, z: -300 }, lie: 'tee', stroke: 1 }), o);

test('the times come from the path: impact, first landing, the end, holed', () => {
  assert.deepEqual(times(res()), { impact: 0, land: 4.2, end: 6, holed: null });
  assert.equal(times(res({ events: [[3, 'splash', 'water', 9]] })).land, 3);
  assert.equal(times(res({ events: [[5.5, 'holed', 'green', 1]] })).holed, 5.5);
  assert.equal(times(res({ events: [] })).land, 6); // a putt never lands: its end
});

test('the kind of shot: putt, approach (within 110 m), full', () => {
  assert.equal(shotKind(rec(res())), 'full');
  assert.equal(shotKind(rec(res(), { cup: { x: 0, z: -100 } })), 'approach');
  assert.equal(shotKind(rec(res({ club: 'P' }))), 'putt');
});

test('the cameras for each kind, in order', () => {
  const cams = p => p.segs.map(s => s.cam);
  assert.deepEqual(cams(planReplay(rec(res()))), ['swing', 'behind', 'landing', 'roll', 'hold']);
  assert.deepEqual(cams(planReplay(rec(res(), { cup: { x: 0, z: -100 }, lie: 'fairway', stroke: 2 }))), ['swing', 'behind', 'green', 'hold']);
  const putt = res({ club: 'P', end: { x: 0, y: 0, z: -6 }, land: null, samples: [[0, 0, 0, 0], [3, 0, 0, -6]], events: [], duration: 3, total: 6 });
  assert.deepEqual(cams(planReplay(rec(putt, { lie: 'green', cup: { x: 0, z: -6.5 } }))), ['swing', 'line', 'hole', 'hold']);
  // a chip-in: slow motion as it drops
  const chip = res({ club: 'SW', holed: true, end: { x: 0, y: 0, z: -20 }, samples: [[0, 0, 0, 0], [1.5, 0, 0, -15], [3, 0, 0, -20]], events: [[1.5, 'land', 'green', 5], [3, 'holed', 'green', 1]], duration: 3, total: 20 });
  const p = planReplay(rec(chip, { cup: { x: 0, z: -20 }, lie: 'rough', stroke: 3 }));
  assert.equal(p.drop, true); assert.ok(cams(p).includes('drop')); assert.equal(p.segs.find(s => s.cam === 'drop').rate, 0.4);
});

test('the swing at a quarter speed through impact, then the film fits 5-8 s', () => {
  for (const r of [rec(res()), rec(res({ duration: 9, samples: [[0, 0, 0, 0], [3, 0, 40, -150], [7, 0, 0, -260], [9, 0, 0, -280]], events: [[7, 'land', 'fairway', 30]] }))]) {
    const p = planReplay(r), sw = p.segs[0];
    assert.equal(sw.cam, 'swing'); assert.equal(sw.rate, SWING_SLOW); assert.ok(sw.s0 < 0 && sw.s1 > 0, 'through impact');
    assert.ok(p.total >= 5 && p.total <= 8.5, `total ${p.total.toFixed(2)}`);
    // the landing camera is on when the ball comes down
    const land = p.segs.find(s => s.cam === 'landing'); assert.ok(land.s0 < p.times.land && land.s1 > p.times.land);
  }
});

test('at(): the shot time runs on through the segments and ends at the end', () => {
  const p = planReplay(rec(res()));
  assert.ok(at(p, 0).shotT < 0);                    // the backswing
  let last = -Infinity; for (let t = 0; t <= p.total; t += 0.05) { const a = at(p, t); assert.ok(a.shotT >= last - 1e-9); last = a.shotT; }
  assert.equal(at(p, p.total + 1).done, true); assert.equal(at(p, p.total + 1).shotT, 6);
});

test('the face-on camera is across the ball from the golfer (right- and left-handed)', () => {
  const r = rec(res()), F = frameOf(r.res);
  const right = cameraAt('swing', r, -0.2), left = cameraAt('swing', r, -0.2, () => 0, 'left');
  assert.ok(right.pos[0] * F.rx > 2, 'a right-hander stands on the left: the camera is on the right');
  assert.ok(left.pos[0] * F.rx < -2);
  // never under the ground
  const c = cameraAt('roll', r, 5, () => 10); assert.ok(c.pos[1] >= 10.25);
  // the landing camera looks at where it lands until the ball comes near, then at the ball
  const early = cameraAt('landing', r, 0.5), late = cameraAt('landing', r, 4.2);
  assert.ok(Math.abs(early.look[2] - -140) < 1); assert.ok(Math.abs(late.look[2] - -140) < 1);
});

test('a real drive from the physics replays in 5-8.5 s with the landing camera on at the landing', () => {
  const c = clubById('D'), r = simulateShot(flatWorld(), { x: 0, y: 0.025, z: 0 }, c, { power: 1, acc: 0, raw: 1, tempo: 3 }, 0, 'tee', { x: 0, z: 0 }, mulberry32(7));
  r.swing = { power: 1 };
  const p = planReplay(rec(r, { cup: { x: 0, z: -400 } }));
  assert.equal(p.kind, 'full'); assert.ok(p.total >= 5 && p.total <= 8.5, `total ${p.total}`);
  assert.ok(Math.abs(p.times.land - r.events.find(e => e[1] === 'land')[0]) < 1e-9);
});

test('the swing timeline: at most 30 points from the last 2 s, times before impact', () => {
  const pts = []; for (let t = 0; t <= 3; t += 1 / 60) pts.push([t, Math.sin(t)]);
  const tl = swingTimeline(pts, 3);
  assert.ok(tl.length <= 30 && tl.length > 20); assert.ok(tl[0][0] >= -2 && tl[tl.length - 1][0] === 0);
  assert.ok(Math.abs(swingAt(tl, -1) - Math.sin(2)) < 0.02);
  assert.equal(swingTimeline([], 1), null);
  const made = madeUpSwing({ swing: { power: 1 } }, false); assert.ok(made[made.length - 1][0] === 0 && Math.max(...made.map(p => p[1])) > 2);
});

test('great shots: ace, chip-in, eagle, a long putt, an approach to 1 m', () => {
  const holed = (o, r = {}) => rec(res(Object.assign({ holed: true }, r)), o);
  assert.equal(greatShot(holed({ lie: 'tee', stroke: 1, par: 3 })), 'ace');
  assert.equal(greatShot(holed({ lie: 'rough', stroke: 3 }, { club: 'SW' })), 'chip-in');
  assert.equal(greatShot(holed({ lie: 'green', stroke: 3, par: 5 }, { club: 'P', total: 3 }), { strokes: 3 }), 'eagle');
  assert.equal(greatShot(holed({ lie: 'green', stroke: 3 }, { club: 'P', total: 9 })), 'long putt');
  assert.equal(greatShot(holed({ lie: 'green', stroke: 3 }, { club: 'P', total: 5 }), { strokes: 4 }), null);
  assert.equal(greatShot(rec(res(), { cup: { x: 0.5, z: -150.6 } })), 'stiff');
  assert.equal(greatShot(rec(res(), { cup: { x: 0, z: -153 } })), null);
  // the best three of the round: the ace first
  const list = [rec(res()), holed({ lie: 'tee', stroke: 1 }), rec(res(), { cup: { x: 0, z: -150.5 } }), rec(res({ total: 40 }))];
  assert.equal(greatShot(bestShots(list)[0]), 'ace'); assert.equal(bestShots(list).length, 3);
});

test('automatic replays: Great shots in Tour, never on your turn, at address or with a ball moving', () => {
  assert.equal(autoMode('auto', true), 'great'); assert.equal(autoMode('auto', false), 'off'); assert.equal(autoMode('great', false), 'great'); assert.equal(autoMode('off', true), 'off');
  const ok = o => autoReplayOK(Object.assign({ mode: 'great', myTurn: false, atAddress: false, ballMoving: false, replaying: false }, o));
  assert.equal(ok({}), true);
  assert.equal(ok({ myTurn: true }), false);
  assert.equal(ok({ atAddress: true }), false);
  assert.equal(ok({ ballMoving: true }), false);
  assert.equal(ok({ mode: 'off' }), false);
  assert.equal(ok({ replaying: true }), false);
  assert.equal(askReplayOK({ myTurnToSwing: true, have: true }) !== '', true);
  assert.equal(askReplayOK({ have: true }), '');
});

test('the last 20 shots are kept, each once', () => {
  const list = [];
  for (let i = 0; i < 25; i++) keep(list, rec(res(), { no: i }));
  assert.equal(list.length, KEEP); assert.equal(list[0].no, 5);
  keep(list, rec(res(), { no: 10 })); assert.equal(list.length, KEEP); assert.equal(list.filter(r => r.no === 10).length, 1);
});
