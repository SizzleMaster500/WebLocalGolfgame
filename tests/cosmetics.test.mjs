// Tests for looks (cosmetics.js): checking looks sent by other players, and that looks never touch the physics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeLook, randomLook, resolveLook, cleanPlate, DEFAULT_LOOK, COSMETICS } from '../src/cosmetics.js';

test('a look from someone else: unknown or broken values become the defaults', () => {
  const bad = { putter: 'real-brand-x', driver: 42, cap: '<script>', ball: 'panda', __proto__: { x: 1 }, plate: '<img src=x>' };
  const s = sanitizeLook(bad);
  assert.equal(s.putter, DEFAULT_LOOK.putter); assert.equal(s.driver, DEFAULT_LOOK.driver); assert.equal(s.cap, DEFAULT_LOOK.cap);
  assert.equal(s.ball, 'panda');
  assert.match(s.plate, /^[A-Z0-9 \-]{0,8}$/); assert.ok(!s.plate.includes('<'));
  assert.deepEqual(sanitizeLook(null), sanitizeLook({}));
  assert.equal(sanitizeLook({ cap: 'toString' }).cap, DEFAULT_LOOK.cap, 'no inherited names');
});

test('number plates: up to 8 letters, numbers, spaces or dashes, as text', () => {
  assert.equal(cleanPlate('fore! 4ever and ever'), 'FORE 4EV');
  assert.equal(cleanPlate('<b>hi</b>'), 'BHIB');
  assert.equal(cleanPlate(null), '');
});

test('every random look is valid and resolves to colours and models', () => {
  for (let i = 0; i < 50; i++) {
    const L = randomLook(); assert.deepEqual(sanitizeLook(L), L);
    const r = resolveLook({ color: '#2a7bff', look: L }, i);
    assert.ok(COSMETICS.putters[r.clubs.putter] && COSMETICS.drivers[r.clubs.driver] && COSMETICS.irons[r.clubs.iron]);
    assert.equal(typeof r.cap, 'number'); assert.equal(typeof r.ball.color, 'number');
  }
});

test('5 putters, 3 drivers and 3 irons to choose from, with our own names only', () => {
  assert.equal(Object.keys(COSMETICS.putters).length, 5); assert.equal(Object.keys(COSMETICS.drivers).length, 3); assert.equal(Object.keys(COSMETICS.irons).length, 3);
});

test('looks are looks only: the physics never reads them', () => {
  const physics = readFileSync(new URL('../src/physics.js', import.meta.url), 'utf8');
  assert.ok(!/cosmetics|clubModels|look/i.test(physics.replace(/\/\/.*$/gm, '')));
});
