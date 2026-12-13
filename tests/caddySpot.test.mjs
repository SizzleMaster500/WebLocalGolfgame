// Where a caddy stands: at the player's address (right- and left-handed), beside a bunker, next to water,
// on a green with another ball on it, and out of the way of someone else's shot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addressSpot, greenSpot, clearOfShot, walkStep, onPuttLine, inFront, behindLine } from '../src/course/caddySpot.js';

// a flat world: fairway everywhere, unless surf says otherwise
const world = (surf = () => 'fairway', extra = {}) => Object.assign({ surf, trees: [], height: () => 0 }, extra);
// the ball at the origin, aiming down -z (yaw 0): right is +x
const ball = { x: 0, z: 0 }, yaw = 0;
const check = (W, p, o = {}) => {
  const d = Math.hypot(p.x - ball.x, p.z - ball.z), s = W.surf(p.x, p.z);
  assert.ok(d >= 3 && d <= 4.2, `3-4 m from the ball: ${d.toFixed(2)}`);
  assert.ok(p.z > 0, 'a little back (behind the ball)');
  assert.ok(!behindLine(ball, yaw, p.x, p.z), 'not on the line behind the ball');
  assert.ok(!inFront(ball, yaw, p.x, p.z), 'not in front');
  assert.ok(s !== 'water' && s !== 'sand' && s !== 'ob', `on ${s}`);
  if (o.side) assert.ok(Math.sign(p.x) === o.side, `on the side the player faces (${o.side > 0 ? 'right' : 'left'}): x ${p.x.toFixed(2)}`);
  // facing the ball / player
  const fx = Math.sin(p.face), fz = -Math.cos(p.face), tx = ball.x - p.x, tz = ball.z - p.z, l = Math.hypot(tx, tz);
  assert.ok((fx * tx + fz * tz) / l > 0.95, 'faces the player');
};

test('on the fairway: across from a right-hander (on the right), across from a left-hander (on the left)', () => {
  const W = world();
  check(W, addressSpot({ W, ball, yaw, lefty: false }), { side: 1 });
  check(W, addressSpot({ W, ball, yaw, lefty: true }), { side: -1 });
  // whatever the aim: still beside and a little behind, never in line
  for (const y of [0.7, 2.2, -2.9]) {
    const p = addressSpot({ W, ball, yaw: y, lefty: false });
    assert.ok(!behindLine(ball, y, p.x, p.z) && !inFront(ball, y, p.x, p.z));
  }
});

test('beside a bunker and next to water: somewhere dry and firm instead', () => {
  const sandRight = world((x, z) => (x > 1.5 && x < 6 && z > -3 && z < 5 ? 'sand' : 'fairway'));
  const p = addressSpot({ W: sandRight, ball, yaw, lefty: false });
  assert.notEqual(sandRight.surf(p.x, p.z), 'sand'); assert.ok(!inFront(ball, yaw, p.x, p.z) && !behindLine(ball, yaw, p.x, p.z));
  const wetRight = world((x) => (x > 2 ? 'water' : 'fairway'), { waterAt: x => x > 2 });
  const q = addressSpot({ W: wetRight, ball, yaw, lefty: false });
  assert.ok(q.x <= 2, `kept out of the lake: x ${q.x.toFixed(2)}`); assert.ok(!inFront(ball, yaw, q.x, q.z) && !behindLine(ball, yaw, q.x, q.z));
  // with a left-hander the lake is behind their back: the usual spot on the left is fine
  check(wetRight, addressSpot({ W: wetRight, ball, yaw, lefty: true }), { side: -1 });
  // a tree right where it would stand, and another golfer
  const tree = world(() => 'fairway', { trees: [{ x: 3.3, z: 1.2, cr: 2 }] });
  const t = addressSpot({ W: tree, ball, yaw, lefty: false, others: [{ x: 3.2, z: 2.2 }] });
  assert.ok(Math.hypot(t.x - 3.3, t.z - 1.2) >= 1.7 && Math.hypot(t.x - 3.2, t.z - 2.2) >= 1);
});

test('on the tee: beside the tee box, outside the markers', () => {
  const W = world(), tee = { x: 0, z: 2, yaw: 0, hw: 5, hl: 8 };
  const p = addressSpot({ W, ball, yaw, lefty: false, tee });
  assert.ok(Math.abs(p.x - tee.x) >= tee.hw + 1, `outside the markers: ${p.x.toFixed(2)}`);
  assert.ok(!behindLine(ball, yaw, p.x, p.z) && !inFront(ball, yaw, p.x, p.z));
});

test('on the green with another ball: off the green, off both putting lines', () => {
  const g = { x: 0, z: -5, r: 10 };
  const W = world((x, z) => (Math.hypot(x - g.x, z - g.z) < 10 ? 'green' : Math.hypot(x - g.x, z - g.z) < 11 ? 'fringe' : 'fairway'), { green: g });
  const cup = { x: 0, z: -8 }, mine = { x: -2, z: 0 }, other = { x: 5, z: -10 };
  for (const lefty of [false, true]) {
    const p = greenSpot({ W, ball: mine, cup, lefty, balls: [other] });
    assert.ok(Math.hypot(p.x - g.x, p.z - g.z) >= 11, 'off the green and the fringe');
    assert.ok(!onPuttLine(p.x, p.z, mine, cup) && !onPuttLine(p.x, p.z, other, cup));
  }
  // its line through the hole and on past: never stand there, even off the green
  assert.ok(onPuttLine(0, -8.9, { x: 0, z: 0 }, { x: 0, z: -8 }));
  assert.ok(!onPuttLine(0.7, -4, { x: 0, z: 0 }, { x: 0, z: -8 }));
});

test('someone else is hitting: 3 m away and out of the 120 degrees in front', () => {
  const W = world(), hitter = { x: 0, z: 0, yaw: 0 };
  for (const want of [{ x: 0.5, z: -20 }, { x: 1, z: 1 }, { x: -8, z: -10 }, { x: 10, z: 5 }]) {
    const p = clearOfShot(W, want, hitter);
    assert.ok(Math.hypot(p.x, p.z) >= 3 && !inFront(hitter, 0, p.x, p.z), JSON.stringify(p));
  }
  const fine = clearOfShot(W, { x: 10, z: 5 }, hitter); assert.equal(fine.moved, false);
  // walking: goes round the green, never through the front of the player at address
  const G = world((x, z) => (Math.hypot(x, z + 30) < 8 ? 'green' : 'fairway'));
  let c = { x: 0.5, z: -20 }; for (let i = 0; i < 80; i++) { const s = walkStep(G, c.x, c.z, 0, -45, 0.5, null); if (!s) break; c = s; assert.notEqual(G.surf(c.x, c.z), 'green'); }
  assert.ok(c.z < -38, `got round the green: ${c.z.toFixed(1)}`);
  assert.equal(walkStep(W, 6, 2, 6, -20, 0.5, hitter) === null || !inFront(hitter, 0, 6, 1.5), true);
});
