import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holding, stillReplaying, shownHoles, snapshot, shownRound } from '../src/course/showState.js';

const before = [{ strokes: 1, bx: 0, bz: -200, lie: 'fairway', done: false }, { strokes: 1, bx: 5, bz: -180, lie: 'rough', done: false }];
const after = [{ strokes: 2, bx: 1, bz: -398, lie: 'green', done: true, holed: true }, { strokes: 1, bx: 5, bz: -180, lie: 'rough', done: false }];
const H = { shotNo: 3, shot: { pid: 0, no: 3 }, hs: after };

test('a result that arrives during the replay of that shot is held', () => {
  const replay = { pid: 0, no: 3, t0: 1000, dur: 5, done: false };
  assert.equal(holding(replay, H, 3000), true);
  const shown = shownHoles(before, H.hs, 0);
  assert.equal(shown[0].strokes, 1); assert.equal(shown[0].done, false); assert.equal(shown[0].bz, -200);
  assert.equal(shown[1], shown[1]); assert.deepEqual(shown[1], after[1]);
});
test('when the replay ends the new values show', () => {
  const replay = { pid: 0, no: 3, t0: 1000, dur: 5, done: true };
  assert.equal(holding(replay, H, 3000), false);
  const shown = shownHoles(before, H.hs, -1);
  assert.equal(shown[0].strokes, 2); assert.equal(shown[0].done, true);
});
test('a stuck replay lets go after its flight time plus 1 s', () => {
  const replay = { pid: 0, no: 3, t0: 1000, dur: 5, done: false };
  assert.equal(holding(replay, H, 1000 + 5900), true);
  assert.equal(holding(replay, H, 1000 + 6100), false);
});
test('a state without the replayed shot yet holds nothing', () => {
  assert.equal(holding({ pid: 0, no: 4, t0: 0, dur: 5 }, H, 100), false);
  assert.equal(holding({ pid: 1, no: 3, t0: 0, dur: 5 }, H, 100), false);
  assert.equal(holding(null, H, 100), false);
});
test('the scores and the match status wait too', () => {
  const R = { setup: {}, players: [{ name: 'Ethan', card: {}, picked: {} }, { name: 'Reed', card: {}, picked: {} }], match: { res: [] } };
  const snap = snapshot(R);
  R.players[0].card[1] = 4; R.players[1].card[1] = 5; R.match.res.push({ n: 1, w: 0 });
  const held = shownRound(R, snap, true);
  assert.deepEqual(held.players[0].card, {}); assert.equal(held.match.res.length, 0); assert.equal(held.players[0].name, 'Ethan');
  const now = shownRound(R, snap, false);
  assert.equal(now.players[0].card[1], 4); assert.equal(now.match.res.length, 1);
});

// Phase 13: another player's shot, from the 'shot' message and the state in either order
test('a shot replays once, whichever message comes first, and its result waits for the ball', async () => {
  const { firstSight, holding } = await import('../src/course/showState.js');
  const H = { shotNo: 4, shot: { pid: 1, no: 4 }, hs: [] };
  for (const order of [['state', 'shot'], ['shot', 'state'], ['shot', 'shot', 'state', 'state']]) {
    const seen = new Set(); let starts = 0, replay = null;
    for (const msg of order) {
      if (firstSight(seen, 2, 4)) { starts++; replay = { pid: 1, no: 4, t0: 0, dur: 5, done: false }; }
      assert.equal(holding(replay, H, 100), true, `${order}: the result is held while the ball flies`);
    }
    assert.equal(starts, 1, `${order}: played ${starts} times`);
    assert.equal(holding(replay, H, 4000), true);
    replay.done = true; // the ball stopped
    assert.equal(holding(replay, H, 4100), false, 'shown when the ball stops');
  }
  // the next shot is a new id; the same id on another hole is a different shot
  const seen = new Set(); assert.ok(firstSight(seen, 2, 4)); assert.ok(firstSight(seen, 2, 5)); assert.ok(firstSight(seen, 3, 4)); assert.ok(!firstSight(seen, 2, 5));
  assert.ok(!firstSight(seen, 2, null), 'no id: never started');
});

test('a slow screen: the result waits while the ball is still in the air here, up to 4x the flight', () => {
  const replay = { pid: 0, no: 3, t0: 1000, dur: 5, done: false };
  assert.equal(holding(replay, H, 1000 + 9000, 1000, false), false, 'not flying: lets go after flight + 1 s');
  assert.equal(holding(replay, H, 1000 + 9000, 1000, true), true, 'still flying here: held');
  assert.equal(holding(replay, H, 1000 + 24900, 1000, true), true);
  assert.equal(holding(replay, H, 1000 + 25100, 1000, true), false, 'but never longer than 4x + 5 s');
  assert.equal(stillReplaying(replay, 1000 + 9000, 1000, true), true);
  assert.equal(stillReplaying(replay, 1000 + 9000, 1000, false), false);
});
test('the next turn arriving (no shot in the state, same shot number) still holds the result', () => {
  const replay = { pid: 0, no: 3, t0: 1000, dur: 5, done: false };
  const next = { shotNo: 3, shot: null, phase: 'playing', cur: 1, hs: after };
  assert.equal(holding(replay, next, 3000), true);
  assert.equal(holding(replay, { ...next, shotNo: 4 }, 3000), false, 'a newer shot: not this one');
});
