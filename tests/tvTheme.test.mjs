// The FF TV colours: every text colour reads clearly on its background (Phase 16 Part B).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TV_COLORS, TV_PAIRS, contrast, weakPairs } from '../src/course/tvTheme.js';

test('contrast: black on white is 21, a colour on itself is 1', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.equal(contrast('#f2c94c', '#f2c94c'), 1);
  assert.ok(contrast('#ffffff', '#fff3cd') < 2, 'white on pale yellow (the old result banner) is unreadable');
});

test('every TV text colour on its background is at least 4.5 to 1', () => {
  const weak = weakPairs();
  assert.deepEqual(weak, [], weak.map(([t, b, r, w]) => `${t} on ${b} (${w}): ${r.toFixed(2)}`).join('; '));
  assert.ok(TV_PAIRS.length >= 12);
});

test('the page uses the same TV colours (the --tv-* variables in style.css)', () => {
  const css = fs.readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  for (const [k, v] of Object.entries(TV_COLORS)) {
    const m = css.match(new RegExp(`--tv-${k}:\\s*(#[0-9a-fA-F]{6})`));
    assert.ok(m, `--tv-${k} in style.css`); assert.equal(m[1].toLowerCase(), v, `--tv-${k}`);
  }
});
