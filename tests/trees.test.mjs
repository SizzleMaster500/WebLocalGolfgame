// Phase 13: a ball against a tree never spams tree hits, and comes to rest outside the trunk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepBall, flatWorld } from '../src/physics.js';

const DT = 1 / 240;
const run = (b, W, secs, shot = { dirX: -1, dirZ: 0, cl: 0, curve: 0 }) => {
  let hits = 0;
  for (let i = 0; i < secs / DT && b.mode !== 'rest'; i++) { stepBall(b, DT, W, shot, { x: 0, z: 0 }, () => 0.5); if (b.ev === 'tree') hits++; }
  return hits;
};

test('a ball rolling slowly into a trunk on a slope stops outside it, with at most 3 tree hits', () => {
  for (const [grad, v] of [[0.08, 0.3], [0.2, 0.1], [0.35, 1.2], [0.5, 0.02]]) {
    const W = flatWorld('rough', { trees: [{ x: 0, z: 0, y: 0, cy: 5, cr: 2.5 }], grad: () => [grad, 0] }); // downhill towards the trunk (-x)
    const b = { x: 0.9, y: 0, z: 0.05, vx: -v, vy: 0, vz: 0, mode: 'roll', t: 0, spin: 0 };
    const hits = run(b, W, 2);
    assert.equal(b.mode, 'rest', `slope ${grad}: still moving after 2 s`);
    assert.ok(Math.hypot(b.x, b.z) >= 0.35, `slope ${grad}: inside the trunk (${Math.hypot(b.x, b.z).toFixed(3)} m)`);
    assert.ok(hits <= 3, `slope ${grad}: ${hits} tree hits`);
  }
});

test('a ball dropping onto the edge of a canopy hits it at most once', () => {
  for (const x of [2.3, 2.45, 2.5, 2.55]) {
    const W = flatWorld('rough', { trees: [{ x: 0, z: 0, y: 0, cy: 5, cr: 2.5 }] });
    const b = { x, y: 9, z: 0, vx: 0.4, vy: -6, vz: 0, mode: 'air', t: 0, spin: 0 };
    let hits = 0; for (let i = 0; i < 4 / DT && b.mode === 'air'; i++) { stepBall(b, DT, W, { dirX: 1, dirZ: 0, cl: 0, curve: 0 }, { x: 0, z: 0 }, () => 0.5); if (b.ev === 'tree') hits++; }
    assert.ok(hits <= 1, `x ${x}: ${hits} canopy hits`);
  }
});
