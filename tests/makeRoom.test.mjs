// Phase 13: the gallery makes room (makeRoom.js), spectators hit by a ball (physics.js) and free drops
// from the grandstand, tent, towers and booth (rules.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ringPlan, marshalSpots, marshalPlan, needsRoom, asideStep, inGallery, comingDown, structures, structureAt, toLocal, toWorld, ROOM } from '../src/course/makeRoom.js';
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
      if (d < 5) assert.fail(`someone ${d.toFixed(2)} m from the ball`);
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

test('a ball is "in the gallery" within 5 m of a spectator or 4 m of a rope', () => {
  assert.ok(inGallery([{ x: 4.5, z: 0 }], [], 0, 0));
  assert.ok(!inGallery([{ x: 5.5, z: 0 }], [], 0, 0));
});

// Phase 14: the cases from the brief. A rope along z = 0 from x = -30 to 30, the gallery behind it (z > 0)
// in rows from 1.5 m back; the hole well away on the other side of the rope (z < 0) unless said otherwise.
const rope = [[-30, 0, 30, 0]];
const gallery = () => { const out = []; for (let row = 0; row < 4; row++) for (let x = -30; x <= 30; x += 0.85) out.push({ x, z: 1.5 + row * 1.15 }); return out; };
test('phase 14: a ball 1 m inside the rope with spectators 3.5 m away makes a ring', () => {
  const people = gallery().map(p => ({ x: p.x, z: p.z + 1 })), ball = { x: 0, z: -1 }; // front row 3.5 m from the ball
  assert.ok(needsRoom(people, rope, ball, { x: 0, z: -150 }));
  assert.ok(needsRoom(people, [], ball, { x: 0, z: -150 }), 'even without the rope: a spectator within 5 m');
  assert.ok(ringPlan(people, ball, { x: 0, z: -150 }).size > 0);
});
test('phase 14: a ball 2 m outside the rope with spectators in the line to the hole clears the lane', () => {
  const people = gallery(), ball = { x: 0, z: -2 }, cup = { x: 0, z: 120 }; // playing across the gallery
  assert.ok(needsRoom(people, rope, ball, cup));
  assert.ok(needsRoom(people, [], ball, cup), 'by the lane alone (no rope)');
  const plan = ringPlan(people, ball, cup), where = people.map((p, i) => plan.get(i) || p);
  for (const p of where) { const d = Math.hypot(p.x - ball.x, p.z - ball.z); if (d < 25) assert.ok(angle(ball, p, cup) > 25 * Math.PI / 180, 'someone left in the lane'); }
});
test('phase 14: a ball 20 m from any spectator or rope does nothing', () => {
  assert.ok(!needsRoom(gallery(), rope, { x: 0, z: -20 }, { x: 0, z: -150 }));
  assert.ok(!needsRoom(gallery(), rope, { x: 0, z: -20 }, { x: 0, z: 150 }), 'not even playing towards them from 20 m');
});
test('phase 14: the lane is held: the nearest marshals within 60 m, or two of the ring', () => {
  const people = gallery(), ball = { x: 0, z: -1 }, cup = { x: 0, z: -150 };
  const plan = ringPlan(people, ball, cup), n0 = plan.size;
  const held = marshalPlan([{ i: 900, x: 40, z: -10 }, { i: 901, x: -20, z: -5 }, { i: 902, x: 100, z: 0 }], plan, ball, cup);
  assert.deepEqual(held.map(h => h.i).sort(), [900, 901]);
  for (const h of held) { const a = angle(ball, h, cup) * 180 / Math.PI; assert.ok(a > 25 && a < 35, `at ${a.toFixed(1)} degrees`); }
  assert.equal(plan.size, n0, 'the ring keeps its people');
  const plan2 = ringPlan(people, ball, cup), held2 = marshalPlan([{ i: 902, x: 100, z: 0 }], plan2, ball, cup);
  assert.equal(held2.length, 2); assert.ok(held2.every(h => !h.marshal && h.i < people.length), 'two of the ring stand in');
  assert.equal(plan2.size, n0 - 2);
  const spots = held2.map(h => `${h.x.toFixed(2)},${h.z.toFixed(2)}`);
  for (const p of plan2.values()) for (const h of held2) assert.ok(Math.hypot(p.x - h.x, p.z - h.z) > 0.6, 'nobody on top of the lane holders');
  assert.equal(new Set(spots).size, 2);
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
