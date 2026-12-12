// VOLT counting rules (src/course/volt.js). Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { grabVolt, finishVolt, useCharge, voltLeftFor, voltAllowance, voltSetting, voltLabel } from '../src/course/volt.js';

test('a VOLT is counted when grabbed, and a dropped one stays counted', () => {
  const setup = { volt: '2' }, rp = {};
  assert.equal(voltLeftFor(rp, setup), 2);
  assert.ok(grabVolt(rp, setup));          // grab: counted
  assert.equal(voltLeftFor(rp, setup), 1);
  // dropped (nothing to undo): still counted
  assert.ok(grabVolt(rp, setup));
  assert.equal(voltLeftFor(rp, setup), 0);
  assert.equal(grabVolt(rp, setup), false); // allowance used up: refused
  assert.equal(rp.volts, 2);
});

test('finishing one gives 3 charged shots, and finishing another while charged goes back to 3 (never adds up)', () => {
  const setup = { volt: 'unlimited' }, rp = {};
  assert.equal(finishVolt(rp, setup), false, 'never took one');
  grabVolt(rp, setup); assert.ok(finishVolt(rp, setup)); assert.equal(rp.charge, 3);
  assert.ok(useCharge(rp, 4)); assert.equal(rp.charge, 2); assert.deepEqual(rp.bolts, { 4: 1 });
  grabVolt(rp, setup); assert.ok(finishVolt(rp, setup)); assert.equal(rp.charge, 3, 'refilled, not 5');
  grabVolt(rp, setup); assert.ok(finishVolt(rp, setup)); assert.equal(rp.charge, 3);
  assert.equal(finishVolt(rp, setup), false, 'only cans that were taken');
});

test('unlimited lets you take as many as you like', () => {
  const setup = { volt: 'unlimited' }, rp = {};
  for (let i = 0; i < 20; i++) assert.ok(grabVolt(rp, setup));
  assert.equal(voltLeftFor(rp, setup), Infinity);
});

test('the setting: Off, 1, 2, 3, Unlimited, and older saved games', () => {
  assert.equal(voltAllowance({ volt: 'off' }), 0);
  assert.equal(grabVolt({}, { volt: 'off' }), false);
  assert.equal(voltAllowance({ volt: '1' }), 1);
  assert.equal(voltAllowance({ volt: '3' }), 3);
  assert.equal(voltAllowance({}), 2);                 // the default
  assert.equal(voltSetting({ power: false }), 'off'); // phase 9's "Power-ups: off"
  assert.equal(voltLabel({ volt: 'unlimited' }), 'unlimited');
  assert.equal(voltLabel({ volt: '1' }), '1 per round');
});

test('no charge, no charged shot', () => {
  const rp = { charge: 0 };
  assert.equal(useCharge(rp, 1), false);
  assert.equal(rp.bolts, undefined);
});
