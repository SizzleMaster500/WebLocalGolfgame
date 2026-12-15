// The tutorial (Phase 17 Part A): the step list runs in order, each check passes with a fake game state
// that does what it asks (and not with one that doesn't), steps give up kindly after their tries,
// skipping works, and the "tutorial done" flag, the quick basics and the beginner tips are saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/tutorial.js';

const memory = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
const base = { state: 'aim', yaw: 0, club: 'PW', clickMode: false, atMarker: false };
const shot = o => Object.assign({ carry: 0, land: { x: 0, z: 0 }, putter: false, spin: 0, holed: false, toHole: 99 }, o);

// what doing each step looks like: [game state, events]
const DO = {
  look: [{ atMarker: true }, []],
  address: [{ state: 'address' }, []],
  aimClub: [{ yaw: 0.1, club: '7i' }, []],
  practice: [{}, [{ type: 'practice', raw: 0.62 }]],
  swing: [{}, [{ type: 'shot', shot: shot({ carry: 112 }) }]],
  straight: [{}, [{ type: 'shot', shot: shot({ carry: 120, land: { x: 3, z: -4 } }) }]],
  wind: [{}, [{ type: 'shot', shot: shot({ carry: 90 }) }]],
  spin: [{}, [{ type: 'spin' }, { type: 'shot', shot: shot({ carry: 95, spin: 0.5 }) }]],
  chip: [{}, [{ type: 'shot', shot: shot({ carry: 12, toHole: 3.2 }) }]],
  putt: [{}, [{ type: 'shot', shot: shot({ putter: true, holed: true }) }]],
  course: [{}, [{ type: 'next' }, { type: 'next' }, { type: 'next' }, { type: 'next' }]],
};

test('eleven steps in order, every one with a text, keys or pages, and a check', () => {
  assert.deepEqual(T.STEPS.map(s => s.id), ['look', 'address', 'aimClub', 'practice', 'swing', 'straight', 'wind', 'spin', 'chip', 'putt', 'course']);
  for (const s of T.STEPS) { assert.equal(typeof s.check, 'function', s.id); assert.ok(s.text || s.pages, s.id); assert.ok(Array.isArray(s.keys), s.id); }
});

test('doing each step passes it, in order, to the end', () => {
  const run = T.newRun(base);
  for (const s of T.STEPS) {
    assert.equal(T.currentStep(run).id, s.id);
    assert.equal(T.evaluate(run, base), null, `${s.id} isn't done before you do it`);
    if (s.id === 'straight') run.d.ring = { x: 0, z: 0 };
    const [st, evs] = DO[s.id];
    for (const e of evs) T.record(run, e);
    assert.equal(T.evaluate(run, Object.assign({}, base, st)), 'passed', s.id);
    T.advance(run, 'passed', base);
  }
  assert.ok(run.done);
  assert.equal(run.results.length, 11);
  assert.equal(T.progress(run).n, 11);
});

test('nearly is not enough', () => {
  const at = id => { const run = T.newRun(base); while (T.currentStep(run).id !== id) T.advance(run, 'skipped', base); return run; };
  let r = at('aimClub'); assert.equal(T.evaluate(r, Object.assign({}, base, { club: '7i' })), null, 'the club, but no aim');
  assert.equal(T.evaluate(r, Object.assign({}, base, { yaw: 0.2, club: '8i' })), null, 'the aim, but the 8 iron');
  r = at('practice'); T.record(r, { type: 'practice', raw: 0.45 }); assert.equal(T.evaluate(r, base), null, 'a 45% practice swing');
  assert.equal(T.evaluate(r, Object.assign({}, base, { clickMode: true })), 'passed', 'no practice swings with "Click to swing"');
  r = at('swing'); T.record(r, { type: 'shot', shot: shot({ carry: 98 }) }); assert.equal(T.evaluate(r, base), null, '98 m');
  r = at('straight'); r.d.ring = { x: 0, z: 0 }; T.record(r, { type: 'shot', shot: shot({ carry: 130, land: { x: 15.5, z: 0 } }) }); assert.equal(T.evaluate(r, base), null, 'just outside the ring');
  r = at('chip'); T.record(r, { type: 'shot', shot: shot({ toHole: 5.4 }) }); assert.equal(T.evaluate(r, base), null, '5.4 m away');
  r = at('putt'); T.record(r, { type: 'shot', shot: shot({ putter: true, toHole: 0.1 }) }); assert.equal(T.evaluate(r, base), null, 'a lip-out');
  r = at('spin'); T.record(r, { type: 'spin' }); assert.equal(T.evaluate(r, base), null, 'spin set but no shot (or press Next)');
});

test('the tries: you get there anyway', () => {
  const run = T.newRun(base);
  while (T.currentStep(run).id !== 'swing') T.advance(run, 'passed', base);
  for (let i = 0; i < 4; i++) { T.record(run, { type: 'shot', shot: shot({ carry: 60 }) }); assert.equal(T.evaluate(run, base), null); }
  T.record(run, { type: 'shot', shot: shot({ carry: 70 }) });
  assert.equal(T.evaluate(run, base), 'gaveUp', 'five tries, then move on');
  assert.match(T.currentStep(run).giveUp, /You'll get there/);
  T.advance(run, 'gaveUp', base);
  // putting: chips don't use up the putting tries; four putts do ("Close enough!")
  while (T.currentStep(run).id !== 'putt') T.advance(run, 'passed', base);
  T.record(run, { type: 'shot', shot: shot({ putter: false }) });
  for (let i = 0; i < 3; i++) T.record(run, { type: 'shot', shot: shot({ putter: true }) });
  assert.equal(T.evaluate(run, base), null);
  T.record(run, { type: 'shot', shot: shot({ putter: true }) });
  assert.equal(T.evaluate(run, base), 'gaveUp');
  assert.match(T.currentStep(run).giveUp, /Close enough/);
});

test('skipping every step ends the tutorial; events after it are ignored', () => {
  const run = T.newRun(base);
  for (let i = 0; i < T.STEPS.length; i++) T.advance(run, 'skipped', base);
  assert.ok(run.done); assert.ok(run.results.every(r => r.how === 'skipped'));
  T.record(run, { type: 'shot', shot: shot({ carry: 200 }) });
  assert.equal(T.evaluate(run, base), null);
});

test('saved: the first start offers it once; done or skipped is remembered; the online basics too', () => {
  T.useStorage(memory());
  assert.ok(T.offerTutorial(false), 'nothing saved: offer it');
  assert.ok(!T.offerTutorial(true), 'a player who has saved settings is not new');
  T.saveTutorial('skipped'); assert.ok(!T.offerTutorial(false)); assert.ok(T.tutorialState().skipped);
  assert.ok(!T.basicsSeen());
  T.saveTutorial('done'); assert.ok(T.tutorialState().done);
  assert.ok(T.basicsSeen(), 'the tutorial covers the basics');
  T.useStorage(memory());
  T.saveBasicsSeen(); assert.ok(T.basicsSeen());
  assert.equal(T.BASICS.length, 5);
});

test('beginner tips: once each, in the first 3 rounds, and not when turned off', () => {
  T.useStorage(memory());
  assert.equal(T.tipKind('water', 'rough'), 'water'); assert.equal(T.tipKind('ob', 'rough'), 'ob');
  assert.equal(T.tipKind('normal', 'sand'), 'bunker'); assert.equal(T.tipKind('normal', 'green'), 'green'); assert.equal(T.tipKind('normal', 'fairway'), null);
  T.tipsRoundStarted();
  assert.equal(T.tipFor('bunker', false), null, 'tips off');
  assert.match(T.tipFor('bunker'), /30%/);
  assert.equal(T.tipFor('bunker'), null, 'only the first time');
  assert.ok(T.tipFor('cart'));
  T.tipsRoundStarted(); T.tipsRoundStarted(); T.tipsRoundStarted();
  assert.equal(T.tipFor('green'), null, 'the 4th round: no more tips');
});
