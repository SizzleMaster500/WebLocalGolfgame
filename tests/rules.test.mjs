// Tests for the round rules: scoring, order of play and penalty drops. Run: node --test tests/rules.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateShot, mulberry32, clubById, flatWorld } from '../src/physics.js';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import {
  scoreName, stablefordPoints, totals, toParText, matchStatus, teeOrder, nextToPlay,
  isGimme, strokeLimit, waterDrop, isOutOfBounds, obReplay, unplayableDrop, cartPathRelief, GIMME_M,
} from '../src/course/rules.js';

const holes4 = [{ n: 1, par: 4 }, { n: 2, par: 5 }, { n: 3, par: 3 }, { n: 10, par: 4 }];

test('course is par 72 with 36 out and 36 in, and stroke indexes 1 to 18 once each', () => {
  const out = HOLES.filter(h => h.n <= 9).reduce((a, h) => a + h.par, 0), inn = HOLES.filter(h => h.n > 9).reduce((a, h) => a + h.par, 0);
  assert.equal(out, 36); assert.equal(inn, 36);
  assert.deepEqual(HOLES.map(h => h.si).sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.equal(HOLES.find(h => h.si === 1).n, 13); // the hardest hole
});

test('stroke play totals: out, in, total and score to par', () => {
  const t = totals({ 1: 4, 2: 6, 3: 2, 10: 5 }, holes4);
  assert.equal(t.out, 12); assert.equal(t.in, 5); assert.equal(t.total, 17); assert.equal(t.toPar, 1); assert.equal(t.played, 4);
  assert.equal(toParText(0), 'E'); assert.equal(toParText(3), '+3'); assert.equal(toParText(-2), '-2');
  assert.equal(scoreName(3, 4), 'Birdie'); assert.equal(scoreName(1, 3), 'Hole in one!'); assert.equal(scoreName(6, 4), 'Double bogey');
});

test('Stableford points', () => {
  assert.equal(stablefordPoints(4, 4), 2);   // par
  assert.equal(stablefordPoints(3, 4), 3);   // birdie
  assert.equal(stablefordPoints(2, 4), 4);   // eagle
  assert.equal(stablefordPoints(5, 4), 1);   // bogey
  assert.equal(stablefordPoints(6, 4), 0);   // double bogey
  assert.equal(stablefordPoints(9, 4), 0);   // never negative
  assert.equal(stablefordPoints(8, 4, true), 0); // picked up
  assert.equal(totals({ 1: 4, 2: 4, 3: 4, 10: 5 }, holes4).points, 2 + 3 + 1 + 1);
});

test('match play: holes won, halved, and when a match is decided', () => {
  const A = { 1: 4, 2: 5, 3: 3 }, B = { 1: 5, 2: 5, 3: 2 };
  const m = matchStatus(A, B, holes4, ['Ann', 'Bob']);
  assert.equal(m.a, 1); assert.equal(m.b, 1); assert.equal(m.halved, 1); assert.equal(m.text, 'All square');
  const m2 = matchStatus({ 1: 3, 2: 4, 3: 2 }, { 1: 5, 2: 6, 3: 3 }, holes4, ['Ann', 'Bob']);
  assert.equal(m2.up, 3); assert.ok(m2.decided); assert.equal(m2.text, 'Ann wins 3 & 1');
  const m3 = matchStatus({ 1: 5 }, { 1: 4 }, holes4, ['Ann', 'Bob']);
  assert.equal(m3.text, 'Bob 1 up'); assert.ok(!m3.decided);
});

test('honours: lowest score on the last hole tees off first, ties keep the order', () => {
  assert.deepEqual(teeOrder(['a', 'b', 'c'], null), ['a', 'b', 'c']);
  assert.deepEqual(teeOrder(['a', 'b', 'c'], { a: 5, b: 4, c: 5 }), ['b', 'a', 'c']);
  assert.deepEqual(teeOrder(['c', 'a', 'b'], { a: 4, b: 4, c: 4 }), ['c', 'a', 'b']);
});

test('order of play: everyone tees off, then the furthest from the hole plays', () => {
  const cup = { x: 0, z: -300 };
  const players = [{ id: 'a', teedOff: false, x: 0, z: 0 }, { id: 'b', teedOff: false, x: 0, z: 0 }];
  assert.equal(nextToPlay(players, ['b', 'a'], cup), 'b');
  players[1].teedOff = true; players[1].z = -250;
  assert.equal(nextToPlay(players, ['b', 'a'], cup), 'a');
  players[0].teedOff = true; players[0].z = -200;
  assert.equal(nextToPlay(players, ['b', 'a'], cup), 'a');  // a is 100 m away, b 50 m
  players[0].done = true;
  assert.equal(nextToPlay(players, ['b', 'a'], cup), 'b');
  players[1].done = true;
  assert.equal(nextToPlay(players, ['b', 'a'], cup), null);
});

test('gimme inside 4 ft, and the double-par limit', () => {
  assert.ok(isGimme(1.0, true)); assert.ok(isGimme(GIMME_M, true)); assert.ok(!isGimme(1.3, true)); assert.ok(!isGimme(0.5, false));
  assert.equal(strokeLimit(4, true), 8); assert.equal(strokeLimit(5, false), Infinity);
});

test('water: the drop is on dry land, near where the ball went in, on the line it came in on', () => {
  const W = buildHoleWorld(HOLES.find(h => h.n === 3)); // over the pond
  const club = clubById('SW');
  // a weak wedge from the tee dies in the pond in front of the green
  let res = null;
  for (let p = 0.6; p <= 1.0 && !(res && res.water); p += 0.02) {
    res = simulateShot(W, { x: W.tees.middle.x, y: W.tees.middle.y, z: W.tees.middle.z }, club, { power: p, acc: 0, tempo: 2 }, W.tees.middle.yaw, 'tee', { x: 0, z: 0 }, mulberry32(4));
  }
  assert.ok(res.water, 'shot finds the water');
  const d = waterDrop(W, res);
  assert.notEqual(W.surf(d.x, d.z), 'water');
  assert.ok(Math.hypot(d.x - d.entry.x, d.z - d.entry.z) < 25, 'near the entry point');
  // further from the hole than where it went in
  assert.ok(Math.hypot(d.x - W.cupX, d.z - W.cupZ) > Math.hypot(d.entry.x - W.cupX, d.entry.z - W.cupZ));
});

test('out of bounds: stroke and distance from where the shot was played', () => {
  const W = flatWorld('ob');
  const res = simulateShot(W, { x: 3, y: 0, z: -40 }, clubById('7i'), { power: 0.7, acc: 0, tempo: 2 }, 0, 'fairway', { x: 0, z: 0 }, mulberry32(1));
  assert.ok(isOutOfBounds(res));
  assert.deepEqual(obReplay(res, 'fairway'), { x: 3, z: -40, lie: 'fairway' });
  const ok = simulateShot(flatWorld('fairway'), { x: 0, y: 0, z: 0 }, clubById('7i'), { power: 0.7, acc: 0, tempo: 2 }, 0, 'fairway', { x: 0, z: 0 }, mulberry32(1));
  assert.ok(!isOutOfBounds(ok));
});

test('unplayable: within two club lengths, no nearer the hole, best lie, stays in a bunker', () => {
  // rough on the left (x < 0), fairway on the right
  const W = flatWorld('rough', { surf: (x) => (x > 0.5 ? 'fairway' : 'rough') });
  const pos = { x: 0, z: -100 }, cup = { x: 0, z: -300 };
  const d = unplayableDrop(W, pos, cup);
  assert.ok(Math.hypot(d.x - pos.x, d.z - pos.z) <= 2.0001);
  assert.ok(Math.hypot(d.x - cup.x, d.z - cup.z) >= Math.hypot(pos.x - cup.x, pos.z - cup.z) - 1e-6);
  assert.equal(d.lie, 'fairway');
  const S = flatWorld('sand', { surf: (x) => (x > 1 ? 'fairway' : 'sand') });
  assert.equal(unplayableDrop(S, pos, cup, 'sand').lie, 'sand');
  // surrounded by water: nowhere to drop
  assert.equal(unplayableDrop(flatWorld('water'), pos, cup), null);
});

test('every hole: tees, green and the three pins are where they should be', () => {
  for (const def of HOLES) {
    const W = buildHoleWorld(def);
    for (const t of Object.values(W.tees)) assert.equal(W.surf(t.x, t.z), 'tee', `hole ${def.n} ${t.name} tee`);
    for (const p of W.pins) assert.equal(W.surf(p.x, p.z), 'green', `hole ${def.n} pin`);
    assert.ok(W.length('back') > W.length('middle') && W.length('middle') > W.length('forward'));
  }
});

test('cart path: free relief to the nearest spot off the path, no nearer the hole', () => {
  // a 2.6 m wide path along z at x = 0; fairway either side; the hole is up and to the right
  const W = flatWorld('fairway', { surf: (x) => (Math.abs(x) < 1.3 ? 'path' : x < -1.3 ? 'rough' : 'fairway') });
  const pos = { x: 0.3, z: -100 }, cup = { x: 30, z: -300 };
  const d = cartPathRelief(W, pos, cup);
  assert.notEqual(W.surf(d.x, d.z), 'path');
  assert.ok(Math.hypot(d.x - pos.x, d.z - pos.z) < 2.5, 'close by');
  assert.ok(Math.hypot(d.x - cup.x, d.z - cup.z) >= Math.hypot(pos.x - cup.x, pos.z - cup.z) - 1e-6, 'no nearer the hole');
  // every hole's cart path really is 'path' on the course
  for (const def of HOLES) {
    const H = buildHoleWorld(def), c = H.cartLine[Math.floor(H.cartLine.length / 3)];
    if (!c.bridge) assert.equal(H.surf(c.x, c.z), 'path', `hole ${def.n}`);
  }
});

test('every green is playable: a ball can stop anywhere on it, and pins sit on gentle slopes', async () => {
  const { SURF } = await import('../src/physics.js');
  for (const def of HOLES) {
    const W = buildHoleWorld(def), g = W.green;
    for (let x = g.x - 25; x <= g.x + 25; x += 0.5) for (let z = g.z - 25; z <= g.z + 25; z += 0.5) {
      if (W.greenDist(x, z) > 0) continue;
      const q = W.grad(x, z);
      assert.ok(Math.hypot(q[0], q[1]) < SURF.green.mu * 0.95, `hole ${def.n}: too steep at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    for (const p of W.pins) { const q = W.grad(p.x, p.z); assert.ok(Math.hypot(q[0], q[1]) < 0.035, `hole ${def.n} pin slope`); }
  }
});
