// Tests for golfer / cart / tree collisions. Run: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { circleCircle, boxCircle, boxBox, resolveWalker, cartHits, freeSpot, cartBox, GOLFER_R, CART_HW, CART_HL } from '../src/course/collide.js';

test('two golfers: overlapping circles push apart, apart circles do not', () => {
  const h = circleCircle(0.5, 0, GOLFER_R, 0, 0, GOLFER_R);
  assert.ok(h && Math.abs(h.nx - 1) < 1e-9 && Math.abs(h.depth - 0.2) < 1e-9);
  assert.equal(circleCircle(1, 0, GOLFER_R, 0, 0, GOLFER_R), null);
});

test('golfer against a cart: blocked at the side and the end, also when the cart is turned', () => {
  const b = cartBox(0, 0, 0); // facing -z: 1.3 m wide (x), 2.4 m long (z)
  assert.ok(boxCircle(b, CART_HW + 0.2, 0, GOLFER_R), 'touching the side');
  assert.equal(boxCircle(b, CART_HW + 0.5, 0, GOLFER_R), null, 'clear of the side');
  assert.ok(boxCircle(b, 0, CART_HL + 0.2, GOLFER_R), 'touching the end');
  const turned = cartBox(0, 0, Math.PI / 2); // now long along x
  assert.ok(boxCircle(turned, CART_HL + 0.2, 0, GOLFER_R));
  assert.equal(boxCircle(turned, 0, CART_HW + 0.5, GOLFER_R), null);
  const inside = boxCircle(b, 0.1, 0, GOLFER_R);
  assert.ok(inside && inside.nx > 0.99, 'inside: pushed out through the nearest side');
});

test('walking into a cart slides along it instead of passing through', () => {
  const obstacles = { boxes: [cartBox(0, 0, 0)] };
  let x = -2, z = 0.3;
  for (let i = 0; i < 40; i++) { x += 0.1; z -= 0.02; ({ x, z } = resolveWalker(x, z, obstacles)); } // walking towards +x, drifting -z
  assert.ok(x <= -(CART_HW + GOLFER_R) + 1e-3, 'never gets inside the cart');
  assert.ok(z < 0.3 - 0.5, 'slides along the side');
});

test('golfers cannot walk through tree trunks or each other', () => {
  const obstacles = { circles: [{ x: 0, z: 0, r: 0.3 }, { x: 3, z: 0, r: GOLFER_R }] };
  const p = resolveWalker(0.1, 0, obstacles);
  assert.ok(Math.hypot(p.x, p.z) >= 0.3 + GOLFER_R - 1e-3);
  const q = resolveWalker(2.8, 0, obstacles);
  assert.ok(Math.hypot(q.x - 3, q.z) >= 2 * GOLFER_R - 1e-3);
});

test('carts: hitting another cart (any angle) and golfers; clear when apart', () => {
  assert.ok(boxBox(cartBox(0, 0, 0), cartBox(1.2, 0, 0)), 'side by side, overlapping');
  assert.equal(boxBox(cartBox(0, 0, 0), cartBox(1.5, 0, 0)), null, 'side by side, apart');
  assert.ok(boxBox(cartBox(0, 0, 0), cartBox(0, 1.6, Math.PI / 2)), 'T-bone');
  assert.equal(boxBox(cartBox(0, 0, 0), cartBox(0, 2.0, Math.PI / 2)), null);
  const who = cartHits(cartBox(0, 0, 0), { circles: [{ x: 0, z: -1.4, r: GOLFER_R, name: 'Ethan' }] });
  assert.equal(who.name, 'Ethan');
  assert.equal(cartHits(cartBox(0, 0, 0), { circles: [{ x: 0, z: -2, r: GOLFER_R }] }), null);
});

test('fast travel finds a free spot: not in a cart, not on a golfer, not on another ball', () => {
  const obstacles = { boxes: [cartBox(2, 0, 0)], circles: [{ x: -2, z: 0, r: GOLFER_R }] };
  const spot = freeSpot(0, 0, obstacles, { minR: 2, avoid: [{ x: 0, z: -2 }] });
  assert.equal(resolveWalker(spot.x, spot.z, obstacles).x, spot.x);
  assert.ok(Math.hypot(spot.x, spot.z + 2) >= 2, 'away from the other ball');
});
