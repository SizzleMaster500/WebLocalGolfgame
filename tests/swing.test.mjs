// Tests for the mouse swing: the club angle follows the mouse smoothly. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis.window || { innerWidth: 1280, innerHeight: 760 };
const { SwingInput, PUTT_TRAVEL } = await import('../src/swing.js');

// A SwingInput without a page: just the parts that work out the club angle
function makeSwing({ putt = false, mode = 'live', sens = 'medium' } = {}) {
  const s = Object.create(SwingInput.prototype);
  s.opts = { mode: () => mode, style: () => 'horizontal', handed: () => 'right', sens: () => sens, isPutt: () => putt };
  s.fallback = false; s.held = false; s.enabled = true;
  s.reset();
  s.emit = () => {}; s.opts.onUpdate = () => {}; s.opts.onStrike = () => {}; s.opts.onPractice = () => {};
  return s;
}

// Move the mouse in small steps from the ball back to a full swing, then through, recording the angle
function sweep(sw, putt, step = 3) {
  const angles = [], full = sw.fullPx;
  const move = dx => { sw.s.b = Math.max(-full * 1.1, Math.min(full * 1.35, sw.s.b + dx)); sw.step(0); angles.push(sw.alpha(putt)); };
  angles.push(sw.alpha(putt));
  for (let b = 0; b < full; b += step) move(step);
  for (let b = full; b > -full * 0.5; b -= step) { if (sw.s.phase === 'through') sw.s.phase = 'idle'; move(-step); }
  return angles;
}

for (const putt of [true, false]) {
  test(`${putt ? 'putter' : 'full swing'}: the club angle changes a little each step, never jumps`, () => {
    const sw = makeSwing({ putt });
    const a = sweep(sw, putt), maxStep = (putt ? 0.6 : 2.35) / sw.fullPx * 3 * 1.01; // what 3 px of mouse should move it
    for (let i = 1; i < a.length; i++) assert.ok(Math.abs(a[i] - a[i - 1]) <= maxStep + 1e-9, `jump of ${(a[i] - a[i - 1]).toFixed(4)} at step ${i}`);
    assert.ok(Math.max(...a) > (putt ? 0.5 : 2.2), 'reaches the top of the swing');
  });
}

test('putter: the angle is the same for the same mouse position, whatever happened before', () => {
  const sw = makeSwing({ putt: true });
  sw.s.b = 40; sw.step(0); const first = sw.alpha(true);
  sw.s.b = 200; sw.step(0); sw.s.b = 40; sw.step(0);          // back further, then return
  assert.ok(Math.abs(sw.alpha(true) - first) < 1e-9);
});

test('putter: more mouse travel per metre than a full swing, so short putts are calm', () => {
  const putter = makeSwing({ putt: true }), iron = makeSwing({ putt: false });
  assert.ok(Math.abs(putter.fullPx / iron.fullPx - PUTT_TRAVEL) < 1e-9);
  // a 1.5 m putt (5% of the 30 m a full putt rolls) takes a sensible amount of mouse movement
  assert.ok(putter.fullPx * 0.05 > 25, `${(putter.fullPx * 0.05).toFixed(0)} px for a 1.5 m putt`);
});
