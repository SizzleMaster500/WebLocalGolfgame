// Tests for shared carts (course/carts.js): seats and bags. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartCount, newSeats, seatOf, claimSeat, leaveSeat, slideOver, bagCart } from '../src/course/carts.js';

test('one cart per two players, rounded up, at least 2', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(cartCount), [2, 2, 2, 2, 3, 3]);
  const s = newSeats(5);
  assert.equal(s.length, 3); assert.deepEqual(s.map(c => c.bags), [[0, 1], [2, 3], [4]]);
  assert.ok(s.every(c => c.driver == null && c.passenger == null));
});

test('both seats free: you drive; driver taken: you ride; full: nothing changes', () => {
  const s = newSeats(4);
  assert.equal(claimSeat(s, 0, 2), 'driver');
  assert.equal(claimSeat(s, 0, 3), 'passenger');
  assert.equal(claimSeat(s, 0, 1), null, 'cart full');
  assert.equal(seatOf(s, 1), null);
  assert.deepEqual(seatOf(s, 2), { cid: 0, seat: 'driver' });
  // asking to be a passenger when the driver's seat is free
  assert.equal(claimSeat(s, 1, 1, 'passenger'), 'passenger');
});

test('two claims for the same driver seat at once: the host takes them in turn, the second rides', () => {
  const s = newSeats(2);
  const a = claimSeat(s, 1, 0, 'driver'), b = claimSeat(s, 1, 1, 'driver');
  assert.equal(a, 'driver'); assert.equal(b, 'passenger');
});

test('getting out, sliding over, and changing carts', () => {
  const s = newSeats(4);
  claimSeat(s, 0, 0); claimSeat(s, 0, 1);
  assert.equal(slideOver(s, 1), false, 'the driver is still there');
  assert.ok(leaveSeat(s, 0)); assert.equal(seatOf(s, 0), null);
  assert.ok(slideOver(s, 1)); assert.deepEqual(seatOf(s, 1), { cid: 0, seat: 'driver' });
  // getting into another cart leaves the old seat
  assert.equal(claimSeat(s, 1, 1), 'driver'); assert.equal(s[0].driver, null);
});

test("bags go with their owner onto the cart they get into, and stay when they walk off", () => {
  const s = newSeats(4); // cart 0: bags 0,1; cart 1: bags 2,3
  claimSeat(s, 1, 0);    // player 1 drives cart 1: their bag moves there, a bag of someone not in it moves over
  assert.equal(bagCart(s, 0), 1);
  assert.ok(s.every(c => c.bags.length <= 2)); assert.equal(s.reduce((n, c) => n + c.bags.length, 0), 4);
  leaveSeat(s, 0); assert.equal(bagCart(s, 0), 1, 'the bag stays on the cart');
  claimSeat(s, 1, 2, 'passenger'); assert.equal(bagCart(s, 2), 1);
  assert.ok(s[1].bags.includes(0) && s[1].bags.includes(2), 'both people in cart 1 have their bags on it');
});
