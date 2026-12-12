// The beer cart's brain (src/course/beerCart.js), with a simple stand-in for the 3D cart.
// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { BeerCart, nearestOnPath, pathBetween, clearRun } from '../src/course/beerCart.js';

// a straight cart path along x (0 to 200 m) at z = 0; a green at (100, 30); water at (150, 12)
const path = Array.from({ length: 41 }, (_, i) => ({ x: i * 5, z: 0 }));
const W = {
  cartPath: path, trees: [{ x: 60, z: 9 }],
  surf: (x, z) => (Math.hypot(x - 100, z - 30) < 8 ? 'green' : Math.hypot(x - 150, z - 12) < 5 ? 'water' : 'fairway'),
};
// drives straight at each point at 4 m/s
function fakeCart(x, z) {
  return {
    x, z, yaw: 0, speed: 0, steer: 0, auto: null,
    driveTo(points, onArrive) { this.auto = { points, i: 0, onArrive }; },
    update(dt) {
      const a = this.auto; if (!a) { this.speed = 0; return; }
      const p = a.points[a.i], dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz), step = 4 * dt;
      this.speed = 4; this.yaw = Math.atan2(dx, -dz);
      if (d <= step) { this.x = p.x; this.z = p.z; a.i++; if (a.i >= a.points.length) { this.auto = null; this.speed = 0; a.onArrive && a.onArrive(); } }
      else { this.x += dx / d * step; this.z += dz / d * step; }
    },
    sync() {},
  };
}
function setup(players, cx = 20, world = W) {
  const cart = fakeCart(cx, 0), horns = [], notices = [], resets = [];
  const bc = new BeerCart(cart, { applyEmote() {} }, world, { players: () => players.map(p => ({ ...p })), horn: () => horns.push(1),
    notice: (pid, d) => notices.push([pid, Math.round(d)]), reset: () => resets.push(1) });
  return { bc, cart, horns, notices, resets };
}
const run = (bc, secs, until) => { for (let t = 0; t < secs; t += 0.05) { bc.frame(0.05); if (until && until()) return t; } return null; };

test('path helpers: nearest point, points between, and a clear run off the path', () => {
  const n = nearestOnPath(path, 52, 7);
  assert.equal(n.i, 10); assert.ok(Math.abs(n.d - 7) < 1e-9); assert.ok(Math.abs(n.x - 52) < 1e-9);
  assert.deepEqual(pathBetween(path, 3, 1).map(p => p.x), [15, 10, 5]);
  assert.ok(clearRun(W, 30, 0, 30, 12));        // fairway
  assert.ok(!clearRun(W, 100, 0, 100, 25));     // onto the green: never
  assert.ok(!clearRun(W, 150, 0, 150, 10));     // into the water: never
  assert.ok(!clearRun(W, 60, 0, 60, 12));       // through a tree: no
});

test('J: it drives along the path to the caller, leaves the path for the last bit, stops, then goes back', () => {
  const me = { pid: 0, x: 120, z: 10, hasDrink: false, addressing: null };
  const { bc, cart, horns } = setup([me]);
  assert.equal(bc.call(0), 'ok');
  assert.equal(bc.call(0), 'queued');
  run(bc, 0.1);
  assert.equal(bc.mode, 'go');
  const eta = bc.etaFor(0); assert.ok(eta > 20 && eta < 40, `eta ${eta}`); // 100 m at 3.6 m/s
  const t = run(bc, 60, () => bc.mode === 'stop');
  assert.ok(t != null, 'it arrived');
  assert.ok(Math.hypot(cart.x - me.x, cart.z - me.z) < 3.5, 'parked next to me, off the path');
  assert.equal(horns.length, 1, 'beep beep');
  assert.equal(bc.etaFor(0), null);
  // I grab a drink: after a few seconds it carries on, back to the path
  me.hasDrink = true;
  run(bc, 6, () => bc.mode !== 'stop');
  assert.equal(bc.mode, 'back');
  run(bc, 10, () => bc.mode !== 'back');
  assert.ok(Math.abs(cart.z) < 0.01, 'back on the path');
});

test('a call waits up to 30 s when nobody comes for a drink', () => {
  const me = { pid: 0, x: 60, z: 0, hasDrink: false, addressing: null };
  const { bc } = setup([me]);
  bc.call(0); run(bc, 30, () => bc.mode === 'stop');
  me.x = 160; // walked off
  const t = run(bc, 40, () => bc.mode !== 'stop');
  assert.ok(t > 29 && t < 31, `waited ${t} s`);
});

test('it stops for a player close by who walks towards it, then waits up to 20 s', () => {
  const me = { pid: 0, x: 33, z: 8, hasDrink: false, addressing: null };
  const { bc, cart } = setup([me], 20);
  bc.frame(0.05);
  // walking towards the cart at 1.5 m/s
  for (let i = 0; i < 40 && bc.mode !== 'go' && bc.mode !== 'stop'; i++) { me.x -= 0.075; bc.frame(0.05); }
  assert.ok(bc.mode === 'go' || bc.mode === 'stop', bc.mode);
  run(bc, 20, () => bc.mode === 'stop');
  assert.equal(bc.mode, 'stop');
  assert.ok(Math.hypot(cart.x - me.x, cart.z - me.z) < 10);
  const t = run(bc, 30, () => bc.mode !== 'stop');
  assert.ok(t > 19 && t < 21, `waited ${t} s`);
  // served: it doesn't stop for the same player again straight away
  run(bc, 1); assert.notEqual(bc.mode, 'stop');
});

test('it waits on the path while someone in front of it is at address', () => {
  const me = { pid: 0, x: 120, z: 5, hasDrink: false, addressing: null };
  const hitter = { pid: 1, x: 10, z: 5, hasDrink: true, addressing: { bx: 10, bz: 5, yaw: Math.PI / 2 } }; // aiming along +x, down the path
  const { bc, cart } = setup([me, hitter]);
  bc.call(0); run(bc, 0.2);
  const x0 = cart.x; run(bc, 5);
  assert.ok(Math.abs(cart.x - x0) < 0.01, 'held');
  hitter.addressing = null; run(bc, 3);
  assert.ok(cart.x > x0 + 5, 'off again once the shot is played');
});

test('callers are served in order, nearest first when they are close together', () => {
  const a = { pid: 0, x: 130, z: 3, hasDrink: false, addressing: null }, b = { pid: 1, x: 150, z: 3, hasDrink: false, addressing: null }, c = { pid: 2, x: 190, z: 3, hasDrink: false, addressing: null };
  const { bc } = setup([a, b, c]);
  bc.call(2); bc.call(0); bc.call(1); // c called first, far from a and b
  run(bc, 0.1); assert.equal(bc.target.pid, 2);
  const etas = bc.etas.map(e => e[0]); assert.deepEqual(etas, [2, 0, 1]);
  run(bc, 80, () => bc.mode === 'stop'); c.hasDrink = true; run(bc, 6, () => bc.mode === 'pause' || bc.mode === 'go');
  run(bc, 1, () => bc.mode === 'go');
  assert.equal(bc.target.pid, 1, 'a called before b, but they are close together: the one nearer the cart (b) first');
});

test('the host sends a short state; a guest draws it in between updates', () => {
  const me = { pid: 0, x: 80, z: 0, hasDrink: false, addressing: null };
  const host = setup([me]); host.bc.call(0); run(host.bc, 2);
  const a = host.bc.netState();
  assert.equal(a.length, 11); assert.equal(a[5], 2); // mode 'go'; [9] restarts, [10] fade
  const guest = setup([], 0); guest.bc.applyNet(a); guest.bc.guestFrame(0.016);
  assert.ok(Math.abs(guest.cart.x - a[0]) < 1e-6 && guest.bc.mode === 'go' && guest.bc.etaFor(0) === host.bc.etaFor(0));
});

test('called, but trees block the way off the path: it waits on the path and says how far away', () => {
  const W2 = { ...W, trees: [{ x: 80, z: 5 }] };
  const me = { pid: 0, x: 80, z: 12, hasDrink: false, addressing: null };
  const { bc, cart, notices } = setup([me], 20, W2);
  bc.call(0);
  run(bc, 40, () => bc.mode === 'stop');
  assert.equal(bc.mode, 'stop');
  assert.ok(Math.abs(cart.z) < 1e-6, 'stays on the path');
  assert.deepEqual(notices, [[0, 12]]);
});

test('a guest hears when the host\'s cart started again somewhere else', () => {
  const host = setup([]), guest = setup([], 0);
  guest.bc.applyNet(host.bc.netState());
  host.cart.onReset(); host.cart.fade = 0.5;
  guest.bc.applyNet(host.bc.netState()); guest.bc.guestFrame(0.016);
  assert.equal(guest.resets.length, 1);
  assert.equal(guest.cart.fade, 0.5);
});
