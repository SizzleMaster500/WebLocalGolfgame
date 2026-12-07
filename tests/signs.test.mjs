// Sign text must fit on its board (it used to lose its first and last letters: "OLE 1").
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitFontSize, SIGN_SPECS, wantSize } from '../src/render/signFit.js';

// node has no canvas: measure as a wide bold capital font would, about 0.74 of the size per character
const measure = text => px => text.length * px * 0.74;

test('fitFontSize keeps short text at the size asked for', () => {
  assert.equal(fitFontSize(40, 200, measure('7')), 40);
});

test('fitFontSize shrinks long text until it fits', () => {
  const s = fitFontSize(99, 256 * 0.86, measure('HOLE 18'));
  assert.ok(s < 99 && measure('HOLE 18')(s) <= 256 * 0.86 && measure('HOLE 18')(s + 2) > 256 * 0.86);
});

test('every sign in the game fits its board', () => {
  for (const sp of SIGN_SPECS) sp.lines.forEach((ln, i) => {
    const px = fitFontSize(wantSize(sp.lines, i, sp.h), sp.w * 0.86, measure(ln));
    assert.ok(measure(ln)(px) <= sp.w * 0.86, `${ln} on ${sp.w}px`);
    assert.ok(px >= 10, `${ln} is still readable (${px}px)`);
  });
});
