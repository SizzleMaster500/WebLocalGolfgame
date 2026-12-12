// The self-driving cart (src/course/cartDrive.js): it gets round trees, turns round, and never sits stuck.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCart, driveTo, AP } from '../src/course/cartDrive.js';

const world = (trees = [], surf = () => 'fairway') => ({ trees, surf });
const cart = (x, z, yaw) => ({ x, z, yaw, speed: 0, steer: 0, maxSpeed: 4 });

// drive for up to `secs`; returns what happened. Fails if the cart sits still for 2.5 s while not fading.
function run(c, W, points, secs = 12, opts = {}) {
  let arrived = false, resets = 0, t = 0, stillFrom = 0, lx = c.x, lz = c.z, worstStill = 0;
  driveTo(c, points, () => { arrived = true; }, { path: opts.path, onReset: () => resets++ });
  const dt = 1 / 30;
  while (t < secs && !arrived) {
    moveCart(c, dt, {}, W, opts);
    t += dt;
    const fading = c.auto && c.auto.mode === 'fade';
    if (Math.hypot(c.x - lx, c.z - lz) > 0.05 || fading) { lx = c.x; lz = c.z; stillFrom = t; }
    worstStill = Math.max(worstStill, t - stillFrom);
    for (const tr of W.trees) assert.ok(Math.hypot(tr.x - c.x, tr.z - c.z) > 0.5, 'drove through a tree');
  }
  return { arrived, resets, t, worstStill };
}

test('a cart facing a tree with the waypoint behind it gets there (or starts again) within 10 s', () => {
  const W = world([{ x: 0, z: -2.6 }]);
  const c = cart(0, 0, 0);                      // facing -z, the tree just in front
  const r = run(c, W, [{ x: 0, z: 14 }], 10);
  assert.ok(r.arrived || r.resets > 0, `still trying after 10 s (at ${c.x.toFixed(1)}, ${c.z.toFixed(1)})`);
  assert.ok(r.worstStill < 2.5, `sat still for ${r.worstStill.toFixed(1)} s`);
});

test('it turns round on a path with trees on both sides', () => {
  const trees = [];
  for (let z = -12; z <= 12; z += 3) trees.push({ x: -3.2, z }, { x: 3.2, z });
  const W = world(trees), c = cart(0, 0, 0);
  const r = run(c, W, [{ x: 0, z: 8 }, { x: 0, z: 20 }], 15);
  assert.ok(r.arrived || r.resets > 0, `stuck at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
  assert.ok(r.worstStill < 2.5, `sat still for ${r.worstStill.toFixed(1)} s`);
});

test('a big turn starts with backing up (a three-point turn)', () => {
  const W = world(), c = cart(0, 0, 0);
  driveTo(c, [{ x: 0.5, z: 15 }], () => {});
  let backed = false;
  for (let i = 0; i < 30; i++) { moveCart(c, 1 / 30, {}, W); if (c.speed < -0.1) backed = true; }
  assert.ok(backed, 'it should reverse first');
});

test('it steers round a tree in the way and keeps going', () => {
  const W = world([{ x: 0, z: -8 }]), c = cart(0, 0, 0);
  const r = run(c, W, [{ x: 0, z: -20 }], 20);
  assert.ok(r.arrived, 'should get past the tree');
  assert.equal(r.resets, 0);
});

test('it steers round a golfer standing on the path', () => {
  const W = world(), c = cart(0, 0, 0), avoid = [{ x: 0, z: -8, r: 0.4 }];
  const r = run(c, W, [{ x: 0, z: -20 }], 20, { avoid });
  assert.ok(r.arrived);
  assert.equal(r.resets, 0);
});

test('boxed in: it fades out and starts again at a free point on its route, facing the right way', () => {
  const trees = [];
  for (let a = 0; a < 12; a++) trees.push({ x: Math.sin(a / 12 * Math.PI * 2) * 2.4, z: Math.cos(a / 12 * Math.PI * 2) * 2.4 });
  const W = world(trees), c = cart(0, 0, 0);
  const pts = [{ x: 0, z: -15 }, { x: 0, z: -30 }];
  let resets = 0;
  driveTo(c, pts, () => {}, { onReset: () => resets++ });
  let t = 0;
  while (t < AP.GIVE_UP + 2 && !resets) { moveCart(c, 1 / 30, {}, W); t += 1 / 30; }
  assert.equal(resets, 1, 'should start again');
  assert.ok(t < AP.GIVE_UP + 1);
  assert.equal(c.x, 0); assert.equal(c.z, -15);
  assert.ok(Math.abs(c.yaw) < 1e-6, 'facing the next point');
  // and fades back in
  for (let i = 0; i < 30; i++) moveCart(c, 1 / 30, {}, W);
  assert.equal(c.fade, 1);
});

test('driving by hand is unchanged: a tree stops it', () => {
  const W = world([{ x: 0, z: -3 }]), c = cart(0, 0, 0);
  let msg = null;
  for (let i = 0; i < 60 && !msg; i++) msg = moveCart(c, 1 / 30, { throttle: 1, steer: 0 }, W);
  assert.equal(msg, 'Bump! A tree.');
});
