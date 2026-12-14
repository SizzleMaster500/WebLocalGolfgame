import test from 'node:test';
import assert from 'node:assert/strict';
import { newStats, addShot, statLine, flightNumbers, landTime } from '../src/course/tvStats.js';

test('fairways hit count tee shots on par 4s and 5s only', () => {
  const st = newStats();
  addShot(st, 0, { hole: 0, par: 4, no: 1, from: 'tee', to: 'fairway', total: 240 });
  addShot(st, 0, { hole: 1, par: 3, no: 1, from: 'tee', to: 'green', total: 150 });
  addShot(st, 0, { hole: 2, par: 5, no: 1, from: 'tee', to: 'rough', total: 260 });
  addShot(st, 0, { hole: 3, par: 4, no: 1, from: 'tee', to: 'fairway', water: true, total: 0 });
  assert.equal(statLine(st, 0, { hole: 4, lie: 'tee' }), 'Fairways hit 1/3');
});

test('putts count the putter and shots from the green, once each', () => {
  const st = newStats();
  addShot(st, 1, { hole: 0, par: 4, no: 3, from: 'green', to: 'green', total: 5 });
  addShot(st, 1, { hole: 0, par: 4, no: 4, from: 'green', to: 'green', holed: true, total: 1 });
  addShot(st, 1, { hole: 0, par: 4, no: 4, from: 'green', to: 'green', holed: true, total: 1 }); // shown again
  addShot(st, 1, { hole: 1, par: 4, no: 3, from: 'fringe', to: 'green', putt: true, holed: true, total: 4 });
  assert.equal(statLine(st, 1, { hole: 2, lie: 'green' }), 'Putts today 3');
});

test('greens in regulation and the longest drive', () => {
  const st = newStats(), f = m => m + ' m';
  addShot(st, 0, { hole: 0, par: 4, no: 1, from: 'tee', to: 'fairway', total: 251.4 });
  addShot(st, 0, { hole: 0, par: 4, no: 2, from: 'fairway', to: 'green', total: 140 });
  addShot(st, 0, { hole: 1, par: 4, no: 1, from: 'tee', to: 'rough', total: 230 });
  addShot(st, 0, { hole: 1, par: 4, no: 2, from: 'rough', to: 'sand', total: 120 });
  addShot(st, 0, { hole: 1, par: 4, no: 3, from: 'sand', to: 'green', total: 20 });
  assert.equal(statLine(st, 0, { hole: 2, lie: 'fairway' }, f), 'Greens in regulation 1/2');
  assert.equal(st[0].longest, 251.4);
  assert.equal(statLine(st, 5, { hole: 0, lie: 'tee' }), '', 'nothing for a player with no shots');
});

test('flight numbers follow the path', () => {
  const res = { start: { x: 0, y: 10, z: 0 }, samples: [[0, 0, 10, 0], [1, 30, 30, 0], [2, 60, 10, 0], [3, 62, 10, 0]], events: [[0.5, 'tree'], [2, 'land', 'fairway', 20]] };
  const a = flightNumbers(res, 0.5);
  assert.ok(Math.abs(a.speed - Math.hypot(30, 20)) < 1e-6);
  assert.ok(Math.abs(a.height - 10) < 1e-6);
  assert.ok(Math.abs(a.dist - 15) < 1e-6);
  assert.equal(landTime(res), 2);
  assert.equal(landTime({ events: [] }), null);
});
