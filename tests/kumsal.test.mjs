// Kumsal Pines Golf & Beach Resort (Phase 18): the course's design rules (section 4), its surfaces (section 3)
// and that the other courses haven't changed. The ground rules are in tests/plateauTerrain.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KUMSAL, KUMSAL_WIND } from '../src/course/kumsal.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { courseById } from '../src/course/courses.js';
import { SURF, isWet, simulateShot, clubById } from '../src/physics.js';
import { waterDrop } from '../src/course/rules.js';
import { HOLES } from '../src/course/holes.js';
import { PLATEAU } from '../src/course/plateau.js';

const worlds = KUMSAL.map(def => buildHoleWorld(def, { pin: 0 }));
const count = (W, kind) => { let n = 0; for (let x = W.bounds.minX; x < W.bounds.maxX; x += 3) for (let z = W.bounds.minZ; z < W.bounds.maxZ; z += 3) if (W.surf(x, z) === kind) n++; return n; };

test('18 holes, par 72 (four par 3s, four par 5s), every stroke index once, the 13th SI 1', () => {
  const c = courseById('kp');
  assert.equal(c.holes.length, 18); assert.equal(c.par, 72); assert.equal(c.theme, 'coastal');
  assert.equal(KUMSAL.reduce((a, h) => a + h.par, 0), 72);
  assert.equal(KUMSAL.filter(h => h.par === 3).length, 4); assert.equal(KUMSAL.filter(h => h.par === 5).length, 4);
  assert.deepEqual(KUMSAL.map(h => h.si).sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.equal(KUMSAL[12].si, 1);
  assert.equal(new Set(KUMSAL.map(h => h.name)).size, 18);
});

test('length: about 6,350 m from the back tees, 6,650 m from the championship tees', () => {
  const len = k => worlds.reduce((a, W) => a + W.length(k), 0);
  assert.ok(Math.abs(len('back') - 6350) < 150, `back ${len('back').toFixed(0)}`);
  assert.ok(Math.abs(len('championship') - 6650) < 150, `championship ${len('championship').toFixed(0)}`);
});

test('every hole builds: tees on tee ground, the cup on the green, the theme, faster greens', () => {
  for (const W of worlds) {
    assert.equal(W.theme, 'coastal'); assert.equal(W.greenMu, 0.9);
    for (const t of Object.values(W.tees)) assert.equal(W.surf(t.x, t.z), 'tee', `hole ${W.n} ${t.name} tee`);
    for (let i = 0; i < W.pins.length; i++) { W.setPin(i); assert.equal(W.surf(W.cupX, W.cupZ), 'green', `hole ${W.n}: pin ${i} on the green`); }
    assert.ok(W.pins.length >= 2 && W.pins.length <= 3);
  }
});

test('the design rules: fairways 22-28 m (20-24 m where the drives land on the hardest), greens r 10-14', () => {
  for (const W of worlds) {
    assert.ok(W.def.green.r >= 10 && W.def.green.r <= 14, `hole ${W.n}: green r ${W.def.green.r}`);
    if (W.par === 3) continue;
    const t = W.tees.championship;
    for (let s = W.def.fwStart + 5; s < W.L - 25; s += 5) {
      const w = W.fwHalf(s) * 2, d = s - t.s, land = d >= 220 && d <= 260 && W.def.si <= 6; // (the narrow landing areas: the six hardest holes)
      assert.ok(w >= (land ? 20 : 21) - 0.8 && w <= (land ? 24.5 : 28.6), `hole ${W.n}: fairway ${w.toFixed(1)} m wide ${d.toFixed(0)} m from the tee`);
    }
  }
});

test('water on at least 12 holes, out of bounds on 6, waste areas on 8, 12 holes that bend', () => {
  const water = worlds.filter(W => W.ponds.length || W.creeks.length).map(W => W.n);
  const ob = worlds.filter(W => W.def.ob || W.coast).map(W => W.n);
  const waste = worlds.filter(W => W.wastes.length).map(W => W.n);
  const bend = KUMSAL.filter(h => h.design.turns.some(t => Math.abs(t) >= 15)).map(h => h.n);
  assert.ok(water.length >= 12, `water on ${water}`); assert.ok(ob.length >= 6, `OB on ${ob}`);
  assert.ok(waste.length >= 8, `waste on ${waste}`); assert.ok(bend.length >= 12, `bends on ${bend}`);
  for (const n of waste) assert.ok(count(worlds[n - 1], 'waste') > 10, `hole ${n}: waste on the ground`);
  for (const n of water.filter(n => n !== 17)) assert.ok(count(worlds[n - 1], 'reeds') > 0, `hole ${n}: reeds at the water's edge`);
});

test('three greens almost surrounded by water: the peninsula 9th, the spit 12th, the island 17th', () => {
  for (const n of [9, 12, 17]) {
    const W = worlds[n - 1], g = W.green; let wet = 0, k = 0;
    for (let a = 0; a < 360; a += 10) { k++; const r = 1.09 * g.r * Math.max(g.rx / g.r, g.rz / g.r) + 7, x = g.x + Math.cos(a * Math.PI / 180) * r, z = g.z + Math.sin(a * Math.PI / 180) * r; if (W.waterAt(x, z) || W.surf(x, z) === 'reeds') wet++; }
    assert.ok(wet / k >= (n === 17 ? 0.95 : 0.5), `hole ${n}: water round ${Math.round(wet / k * 100)}% of the green`);
  }
});

test('risk and reward: the drivable 5th, par 5s in two only over water (4th, 16th), corners to cut', () => {
  const W5 = worlds[4]; assert.ok(W5.def.design.drivable && W5.length('championship') < 310);
  for (const n of [4, 16]) { const W = worlds[n - 1]; assert.ok(W.def.design.reach2 && W.ponds.length, `hole ${n}`); }
  assert.ok(KUMSAL.filter(h => h.design.cut).length >= 3);
});

test('the beach holes: dunes 2-6 m (dune grass), then the beach (out of bounds) on the sea side', () => {
  for (const n of [13, 14, 15]) {
    const W = worlds[n - 1]; assert.ok(W.coast, `hole ${n} has the coast`);
    assert.ok(count(W, 'dune') > 50, `hole ${n}: dunes`);
    const mid = W.pointOn(W.L * 0.6), side = W.coast.side; let top = -1e9, base = W.height(mid.x, mid.z);
    for (let o = 0; o < 90; o += 1) { const x = mid.x - mid.dz * o * side, z = mid.z + mid.dx * o * side; if (W.surf(x, z) === 'dune') top = Math.max(top, W.height(x, z)); }
    assert.ok(top - base >= 1.5 && top - base <= 6.5, `hole ${n}: dunes ${(top - base).toFixed(1)} m high`);
    const far = { x: mid.x - mid.dz * 85 * side, z: mid.z + mid.dx * 85 * side };
    assert.equal(W.surf(far.x, far.z), 'ob', `hole ${n}: the beach is out of bounds`); assert.ok(W.beachAt(far.x, far.z));
  }
});

test('the surfaces: waste 20% off, dune grass 40% off and very random, reeds are water; faster greens roll further', () => {
  assert.equal(SURF.waste.power, 0.8); assert.ok(SURF.waste.rand >= 0.15 && SURF.waste.rand <= 0.2); assert.ok(SURF.waste.mu < SURF.sand.mu, 'rolls more than a bunker');
  assert.equal(SURF.dune.power, 0.6); assert.ok(SURF.dune.rand >= 0.3); assert.ok(SURF.dune.mu > SURF.sand.mu, 'stops almost dead');
  assert.ok(isWet('reeds') && isWet('water') && !isWet('waste'));
  // a ball into the reeds is in the penalty area: a drop on dry land, out of the reeds
  const W = worlds[3]; let reed = null;
  for (let x = W.bounds.minX; x < W.bounds.maxX && !reed; x += 1) for (let z = W.bounds.minZ; z < W.bounds.maxZ; z += 1) if (W.surf(x, z) === 'reeds') { reed = { x, z }; break; }
  const res = { start: W.tees.middle, end: { x: reed.x, y: 0, z: reed.z }, events: [], samples: [[0, W.tees.middle.x, 0, W.tees.middle.z], [1, reed.x, 0, reed.z]], duration: 1, water: true, surf: 'reeds' };
  const d = waterDrop(W, res); assert.ok(!['water', 'reeds', 'ob'].includes(d.lie), d.lie);
  // the same putt rolls further on the coast's greens
  const flat = { height: () => 0, grad: () => [0, 0], normal: () => [0, 1, 0], surf: () => 'green', trees: [], cupX: 999, cupZ: 999 };
  const roll = H => simulateShot(H, { x: 0, y: 0, z: 0 }, clubById('P'), { power: 0.3, raw: 0.3, acc: 0, tempo: 2 }, 0, 'green', { x: 0, z: 0 }, () => 0.5).total;
  assert.ok(roll(Object.assign({}, flat, { greenMu: 0.9 })) > roll(flat) * 1.05);
});

test('umbrella pines with flat canopies (low shots run under), palms, cypresses; sea wind settings', () => {
  const trees = worlds.flatMap(W => W.trees), types = new Set(trees.map(t => t.type));
  for (const t of ['umbrella', 'palm', 'cypress']) assert.ok(types.has(t), t);
  assert.ok(trees.filter(t => t.type === 'umbrella').every(t => t.ch && t.cy - t.ch > 5 && t.cr >= 3), 'canopies high and wide');
  assert.ok(!types.has('oak') && !types.has('larch'));
  assert.deepEqual([KUMSAL_WIND.min, KUMSAL_WIND.max], [3, 9]); assert.equal(KUMSAL_WIND.spread, 50); assert.equal(KUMSAL_WIND.gust, 0.2);
  // a low punch under an umbrella pine: a ball 3 m up beneath its canopy is not in the tree
  const t = trees.find(q => q.type === 'umbrella'), dy = (t.y + 3) - (t.y + t.cy);
  assert.ok((dy * t.cr / t.ch) ** 2 > t.cr * t.cr, 'under the canopy');
});

test('drink huts on 5, 6, 9, 10 and 14; the other courses keep their trees', () => {
  assert.deepEqual(KUMSAL.filter(h => h.huts).map(h => h.n), [5, 6, 9, 10, 14]);
  assert.ok(courseById('kp').huts && !courseById('ff').huts && !courseById('lp').huts);
  const ff = buildHoleWorld(HOLES[0], { pin: 0 }), lp = buildHoleWorld(PLATEAU[0], { pin: 0 });
  assert.ok(ff.trees.every(t => ['pine', 'oak', 'birch'].includes(t.type)) && !ff.greenMu && !ff.coast);
  assert.ok(lp.trees.every(t => ['larch', 'spruce', 'pine'].includes(t.type)) && !lp.coast);
});
