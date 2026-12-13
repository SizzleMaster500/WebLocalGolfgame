// The caddy's advice: plays-like distance, the club, where to miss, reading the green.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { CLUBS, carryAt } from '../src/physics.js';
import { playsLike, pickClub, caddyAdvice, greenRead } from '../src/course/caddy.js';

const bag = CLUBS.filter(c => c.id !== '3i'), fmt = m => `${Math.round(m)} m`;

test('plays-like: a headwind adds, a tailwind takes off, uphill adds', () => {
  const dir = { x: 0, z: -1 };
  assert.equal(playsLike(150, { x: 0, z: 0 }, dir, 0), 150);
  assert.ok(playsLike(150, { x: 0, z: 5 }, dir, 0) > 158, 'into a 5 m/s wind');
  assert.ok(playsLike(150, { x: 0, z: -5 }, dir, 0) < 146, 'downwind');
  assert.equal(playsLike(150, { x: 0, z: 0 }, dir, 6), 156, 'six metres up');
  assert.equal(playsLike(150, { x: 5, z: 0 }, dir, 0), 150, 'a crosswind does not change the length');
});

test('the club with the closest carry', () => {
  for (const d of [60, 100, 140, 170, 200]) {
    const c = pickClub(bag, d), err = Math.abs(carryAt(c, 1) - d);
    for (const o of bag) if (!o.putter) assert.ok(err <= Math.abs(carryAt(o, 1) - d) + 1e-9);
  }
  assert.ok(!pickClub(bag, 5).putter);
});

test('advice: approach, tee shot, island green, putt', () => {
  const W = buildHoleWorld(HOLES[0], { pin: 0 }), cup = { x: W.cupX, z: W.cupZ }, p = W.pointOn(W.L - 140);
  const a = caddyAdvice({ W, ball: { x: p.x, z: p.z, lie: 'fairway' }, cup, wind: { x: 0, z: 0 }, bag, fmt, par: 4, holeN: 1, shotNo: 2 });
  assert.match(a.text, /to the pin/); assert.ok(a.club && a.club !== 'P');
  const t = W.tees.championship, b = caddyAdvice({ W, ball: { x: t.x, z: t.z, lie: 'tee' }, cup, wind: { x: 0, z: 0 }, bag, fmt, par: 4, holeN: 1, teeShot: true });
  assert.equal(b.club, 'D');
  const I = buildHoleWorld(HOLES[10], { pin: 0 }), it = I.tees.championship;
  assert.match(caddyAdvice({ W: I, ball: { x: it.x, z: it.z, lie: 'tee' }, cup: { x: I.cupX, z: I.cupZ }, wind: { x: 0, z: 0 }, bag, fmt, par: 3, holeN: 11 }).text, /Water all round/);
  const gx = W.green.x - W.cupX, gz = W.green.z - W.cupZ, l = Math.hypot(gx, gz) || 1;
  const pt = caddyAdvice({ W, ball: { x: W.cupX + gx / l * 4, z: W.cupZ + gz / l * 4, lie: 'green' }, cup, wind: { x: 0, z: 0 }, bag, fmt, par: 4, holeN: 1 });
  assert.equal(pt.club, 'P'); assert.match(pt.text, /^4 m\. /);
  assert.match(caddyAdvice({ W, ball: { x: p.x, z: p.z, lie: 'fairway' }, cup, wind: { x: 0, z: 0 }, bag, fmt, par: 4, holeN: 1, badHole: true }).text, /^(Shake|That one|Deep breath)/);
});

test('green read: a plane tilted to the right breaks right; up and down', () => {
  // a fake green: height falls towards +x (to the right when putting towards -z)
  const W = { grad: () => [-0.02, 0], height: (x, z) => -0.02 * x };
  const r = greenRead(W, { x: 0, z: 0 }, { x: 0, z: -6 });
  assert.ok(r.side > 0); assert.match(r.text, /right/);
  const U = { grad: () => [0, 0.03], height: (x, z) => 0.03 * z };
  assert.match(greenRead(U, { x: 0, z: 0 }, { x: 0, z: -8 }).text, /downhill/);
  assert.match(greenRead(U, { x: 0, z: -8 }, { x: 0, z: 0 }).text, /uphill/);
});
