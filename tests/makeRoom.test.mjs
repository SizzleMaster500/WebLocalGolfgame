// Phase 13: the gallery makes room (makeRoom.js), spectators hit by a ball (physics.js) and free drops
// from the grandstand, tent, towers and booth (rules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ringPlan, marshalSpots, asideStep, inGallery, comingDown, structures, structureAt, toLocal, toWorld, ROOM } from '../src/course/makeRoom.js';
import { structureRelief } from '../src/course/rules.js';
import { stepBall, flatWorld } from '../src/physics.js';

// a block of spectators, 0.85 m apart, round (0, 0)
const block = (n = 14) => { const out = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) out.push({ x: i * 0.85, z: j * 1.15 }); return out; };
const angle = (b, p, cup) => { const pin = Math.atan2(cup.x - b.x, cup.z - b.z), a = Math.atan2(p.x - b.x, p.z - b.z) - pin; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };

test('the ring: everyone within 6 m moves out to 5-6 m (or a row further), with a clear lane to the hole and room behind', () => {
  const people = block(), ball = { x: 0.3, z: 0.2 };
  for (const cup of [{ x: 0, z: 150 }, { x: 120, z: -40 }, { x: -60, z: -60 }]) {
    const plan = ringPlan(people, ball, cup);
    const where = people.map((p, i) => plan.get(i) || p);
    for (let i = 0; i < people.length; i++) {
      const d0 = Math.hypot(people[i].x - ball.x, people[i].z - ball.z);
      if (d0 < ROOM.near) assert.ok(plan.has(i), 'someone within 6 m was left where they were');
    }
    for (const p of where) {
      const d = Math.hypot(p.x - ball.x, p.z - ball.z), a = angle(ball, p, cup);
      if (d < ROOM.ring - 0.3) assert.fail(`someone ${d.toFixed(2)} m from the ball`);
      if (d < ROOM.laneLen) assert.ok(a > 25 * Math.PI / 180, `someone in the lane: ${(a * 180 / Math.PI).toFixed(1)} degrees, ${d.toFixed(1)} m`);
    }
    for (const p of plan.values()) assert.ok(angle(ball, p, cup) < Math.PI - 20 * Math.PI / 180, 'someone moved to right behind the ball');
    // nobody on top of anybody else in the ring
    const ring = [...plan.values()].filter(p => Math.hypot(p.x - ball.x, p.z - ball.z) < 9);
    for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) assert.ok(Math.hypot(ring[i].x - ring[j].x, ring[i].z - ring[j].z) > 0.7);
    // the same on every screen
    assert.deepEqual([...ringPlan(people, ball, cup)], [...plan]);
  }
});

test('the ring keeps out of places nobody can stand, and the marshals stand at the edges of the lane', () => {
  const people = block(), ball = { x: 0, z: 0 }, cup = { x: 0, z: 100 };
  const plan = ringPlan(people, ball, cup, (x) => x > -1); // water to the left
  for (const p of plan.values()) assert.ok(p.x > -1);
  const ms = marshalSpots(ball, cup);
  assert.equal(ms.length, 2);
  for (const m of ms) { const a = angle(ball, m, cup) * 180 / Math.PI; assert.ok(a > 25 && a < 40, `marshal at ${a}`); }
});

test('a ball is "in the gallery" within 3 m of a spectator or a rope', () => {
  assert.ok(inGallery([{ x: 2, z: 2 }], [], 0, 0));
  assert.ok(!inGallery([{ x: 4, z: 0 }], [], 0, 0));
  assert.ok(inGallery([], [[-10, 2.5, 10, 2.5]], 0, 0));
  assert.ok(!inGallery([], [[-10, 3.5, 10, 3.5]], 0, 0));
});

test('stepping aside: to the side of a golfer walking past, back once they are 2.5 m away', () => {
  const g = { x: 0, z: 0, hx: 0, hz: 1 }; // walking towards +z
  const r = asideStep({ x: 0.4, z: 1 }, g), l = asideStep({ x: -0.4, z: 1 }, g);
  assert.ok(r.dx > 1 && Math.abs(r.dz) < 1e-9 && l.dx < -1, 'steps away from the line');
  assert.equal(asideStep({ x: 0, z: 2 }, g), null);
  assert.ok(asideStep({ x: 0, z: 2 }, g, true), 'stays aside until 2.5 m');
  assert.equal(asideStep({ x: 0, z: 2.6 }, g, true), null);
  const still = asideStep({ x: 1, z: 0 }, { x: 0, z: 0, hx: 0, hz: 0 });
  assert.ok(still.dx > 1, 'standing still: they step straight back');
});

test('fore: where a shot first comes down', () => {
  const res = { events: [[3.1, 'land', 'rough', 20]], samples: [[0, 0, 0, 0], [3, 10, 1, 100], [3.2, 11, 0, 104]] };
  assert.deepEqual(comingDown(res), { t: 3.1, x: 11, z: 104 });
  assert.equal(comingDown({ events: [], samples: [[0, 0, 0, 0]] }), null); // a putt
});

test('a ball in the air hitting a spectator drops at their feet, once', () => {
  const people = [{ x: 0, z: 0, y: 0 }];
  const W = flatWorld('rough', { people: (x, z) => people.filter(p => Math.abs(p.x - x) < 2 && Math.abs(p.z - z) < 2) });
  const b = { x: -5, y: 1.2, z: 0, vx: 30, vy: -1, vz: 0, mode: 'air', t: 0, spin: 2000 };
  const shot = { dirX: 1, dirZ: 0, cl: 0, curve: 0 };
  let hits = 0, n = 0;
  while (b.mode !== 'rest' && n++ < 240 * 10) { stepBall(b, 1 / 240, W, shot, { x: 0, z: 0 }, () => 0.5); if (b.ev === 'person') hits++; }
  assert.equal(hits, 1);
  assert.ok(Math.hypot(b.x, b.z) < 1.5, `ended ${Math.hypot(b.x, b.z).toFixed(2)} m from their feet`);
  // over their head: no hit
  const b2 = { x: -5, y: 2.5, z: 0, vx: 30, vy: 0, vz: 0, mode: 'air', t: 0, spin: 0 };
  for (let i = 0; i < 60; i++) { stepBall(b2, 1 / 240, W, shot, { x: 0, z: 0 }, () => 0.5); assert.notEqual(b2.ev, 'person'); }
});

test('free drop: outside the grandstand plus a club length, no nearer the hole', () => {
  const gallery = { stands: [{ x: 0, z: 0, yaw: 0.4, w: 18, tiers: 4 }] }, plan = { tent: { x: 60, z: 0, yaw: 1 }, booth: null, towers: [{ x: -50, z: 10, yaw: 0 }] };
  const list = structures(gallery, plan);
  assert.deepEqual(list.map(s => s.name), ['grandstand', 'hospitality tent', 'TV tower']);
  const W = flatWorld('rough'), cup = { x: 0, z: 40 };
  const spots = [[0, 0, -2], [0, 5, -1], [0, -8.5, -3.5], [0, 9.2, 0], [1, 2, 3], [1, -3.9, 0], [2, 0, 0], [2, 1.2, -1.2]].map(([k, u, v]) => toWorld(list[k], u, v));
  for (const { x, z } of spots) {
    const pos = { x, z }, s = structureAt(list, x, z); assert.ok(s, `(${x}, ${z}) is under something`);
    const d = structureRelief(W, pos, cup, list);
    assert.ok(d, 'a drop'); assert.equal(d.name, s.name);
    assert.equal(structureAt(list, d.x, d.z, 0.9), null, 'clear of it');
    assert.ok(Math.hypot(d.x - cup.x, d.z - cup.z) >= Math.hypot(x - cup.x, z - cup.z) - 1e-6, 'no nearer the hole');
    const l = toLocal(s, d.x, d.z); assert.ok(l.u < s.u0 - 1 || l.u > s.u1 + 1 || l.v < s.v0 - 1 || l.v > s.v1 + 1, 'a club length out');
  }
  assert.equal(structureRelief(W, { x: 30, z: 30 }, cup, list), null, 'nowhere near one: no drop');
});
