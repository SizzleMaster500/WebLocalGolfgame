// Tests for the round state (course/roundState.js): a hole played from state changes only,
// with no drawing at all. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { strokeLimit } from '../src/course/rules.js';
import * as RS from '../src/course/roundState.js';

const W = buildHoleWorld(HOLES[2], { pin: 1 }); // hole 3 has water and out of bounds
const round = (n = 3, extra = {}) => ({
  setup: Object.assign({ holes: 'front', tee: 'middle', gimmes: true, maxDouble: true, mulligans: 'nine' }, extra),
  holeIdx: 0, order: Array.from({ length: n }, (_, i) => i), lastScores: null,
  players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, card: {}, picked: {} })),
});
// a finished shot, as physics.js would give it: from (x0, z0) to (x1, z1)
const shot = (from, to, more = {}) => Object.assign({ start: { x: from.x, y: 0, z: from.z }, end: { x: to.x, y: 0, z: to.z }, surf: W.surf(to.x, to.z), events: [], samples: [], duration: 6, holed: false, water: false }, more);
const cup = { x: W.cupX, z: W.cupZ };
const toward = (h, k) => ({ x: h.bx + (W.cupX - h.bx) * k, z: h.bz + (W.cupZ - h.bz) * k });
// a fairway (dry) point about f of the way down the hole
const fairwayAt = f => { const q = W.pointOn(W.L * f); return { x: q.x, z: q.z }; };

test('a new hole: everyone on the tee, first in the order is up, seq goes up', () => {
  const R = round(), H = RS.newHole(R, W, { now: 0 });
  assert.equal(H.cur, 0); assert.equal(H.phase, 'teeing'); assert.ok(H.seq > 0);
  assert.ok(H.hs.every(h => h.lie === 'tee' && !h.teedOff && h.strokes === 0));
});

test('turn order: tee shots in order, then furthest from the hole; seq goes up on every change', () => {
  const R = round(), H = RS.newHole(R, W, { now: 0 });
  let seq = H.seq;
  const play = (pid, to, now, more) => {
    assert.ok(RS.applyShot(H, R, W, pid, shot({ x: H.hs[pid].bx, z: H.hs[pid].bz }, to, more), now));
    assert.ok(H.seq > seq); seq = H.seq;
    assert.equal(H.phase, 'shotInFlight');
    assert.equal(RS.tick(H, R, W, now + 1000), null, 'still in the air');
    assert.equal(RS.tick(H, R, W, H.until), 'turn');
    assert.ok(H.seq > seq); seq = H.seq;
  };
  play(0, fairwayAt(0.55), 0);
  assert.equal(H.cur, 1);
  play(1, fairwayAt(0.65), 20000);
  assert.equal(H.cur, 2);
  play(2, fairwayAt(0.45), 40000);
  // everyone has teed off: the furthest from the hole (player 3, at 45%) plays first
  assert.equal(H.cur, 2); assert.equal(H.phase, 'playing');
  assert.equal(H.hs[2].strokes, 1);
});

test('the wrong player cannot play, and a shot only counts on your turn', () => {
  const R = round(), H = RS.newHole(R, W, { now: 0 }), seq = H.seq;
  assert.equal(RS.applyShot(H, R, W, 1, shot({ x: 0, z: 0 }, fairwayAt(0.5)), 0), false);
  assert.equal(H.seq, seq); assert.equal(H.hs[1].strokes, 0);
});

test('water, out of bounds, holed, gimme and picking up', () => {
  const R = round(3, { maxDouble: true }), H = RS.newHole(R, W, { now: 0 });
  // find a water point and an out-of-bounds point on this hole, if it has them
  let water = null, ob = null;
  for (let x = W.bounds.minX; x < W.bounds.maxX && (!water || !ob); x += 3) for (let z = W.bounds.minZ; z < W.bounds.maxZ; z += 3) {
    const s = W.surf(x, z); if (!water && s === 'water') water = { x, z }; if (!ob && s === 'ob') ob = { x, z };
  }
  assert.ok(water && ob, 'hole 3 has water and out of bounds to test with');
  // player 1: out of bounds = stroke and distance (back on the tee, 2 strokes)
  if (ob) {
    const t = { x: H.hs[0].bx, z: H.hs[0].bz };
    RS.applyShot(H, R, W, 0, shot(t, ob, { surf: 'ob' }), 0);
    assert.equal(H.hs[0].strokes, 2); assert.equal(H.hs[0].bx, t.x); assert.equal(H.shot.kind, 'ob');
    RS.resolveShot(H, R, W, 9e4);
  } else RS.applyShot(H, R, W, 0, shot({ x: H.hs[0].bx, z: H.hs[0].bz }, fairwayAt(0.5)), 0), RS.resolveShot(H, R, W, 9e4);
  // player 2: water = one-stroke penalty, a dry drop
  if (water) {
    const pid = H.cur, t = { x: H.hs[pid].bx, z: H.hs[pid].bz };
    RS.applyShot(H, R, W, pid, shot(t, water, { water: true, surf: 'water' }), 1e5);
    assert.equal(H.hs[pid].strokes, 2); assert.notEqual(W.surf(H.hs[pid].bx, H.hs[pid].bz), 'water'); assert.equal(H.shot.kind, 'water');
    RS.resolveShot(H, R, W, 2e5);
  }
  // somebody holes out: done, and not drawn any more
  const pid = H.cur; RS.applyShot(H, R, W, pid, shot({ x: H.hs[pid].bx, z: H.hs[pid].bz }, cup, { holed: true, surf: 'green' }), 3e5);
  assert.ok(H.hs[pid].done); assert.ok(!H.hs[pid].picked);
  RS.resolveShot(H, R, W, 4e5);
  // a gimme: on the green within 4 feet
  const g = H.cur, near = { x: W.cupX + 0.6, z: W.cupZ };
  if (W.surf(near.x, near.z) === 'green') {
    const before = H.hs[g].strokes;
    RS.applyShot(H, R, W, g, shot({ x: H.hs[g].bx, z: H.hs[g].bz }, near, { surf: 'green' }), 5e5);
    assert.ok(H.hs[g].done); assert.equal(H.hs[g].strokes, before + 2);
    RS.resolveShot(H, R, W, 6e5);
  }
  // pick up at double par
  const last = H.cur;
  if (last >= 0) {
    H.hs[last].strokes = strokeLimit(W.par, true) - 1;
    RS.applyShot(H, R, W, last, shot({ x: H.hs[last].bx, z: H.hs[last].bz }, toward(H.hs[last], 0.5)), 7e5);
    assert.ok(H.hs[last].done && H.hs[last].picked);
    RS.resolveShot(H, R, W, 8e5);
  }
});

test('end of the hole: nobody is rushed; next hole only when every active player is ready (then 3 s)', () => {
  const R = round(2), H = RS.newHole(R, W, { now: 0 });
  for (let i = 0; i < 2; i++) { const pid = H.cur; RS.applyShot(H, R, W, pid, shot({ x: H.hs[pid].bx, z: H.hs[pid].bz }, cup, { holed: true, surf: 'green' }), i * 1e4); RS.resolveShot(H, R, W, i * 1e4 + 9000); }
  assert.equal(H.phase, 'holeEnd'); assert.equal(R.players[0].card[W.n], 1); assert.equal(R.players[1].card[W.n], 1);
  const t0 = H.holeEndAt;
  // no time limit: an hour later it still waits for both
  assert.equal(RS.tick(H, R, W, t0 + 3600e3), null);
  RS.markReady(H, 0); assert.equal(RS.tick(H, R, W, t0 + 3601e3), null);
  assert.deepEqual(RS.waitingFor(H, R, t0 + 3601e3), [1]);
  RS.markReady(H, 1);
  assert.equal(RS.tick(H, R, W, t0 + 3602e3), null, 'a 3 s pause first');
  assert.equal(RS.tick(H, R, W, t0 + 3602e3 + RS.READY_PAUSE), 'nextHole');
});

test('away players never hold the group up: disconnected, or game hidden for over a minute', () => {
  const R = round(3), H = RS.newHole(R, W, { now: 0 });
  H.phase = 'holeEnd'; H.holeEndAt = 0; H.ready = {};
  RS.markReady(H, 0);
  RS.setAway(H, R, W, 1, true, 0);          // disconnected
  RS.setHidden(R, 2, true, 1000);           // tab hidden...
  assert.equal(RS.tick(H, R, W, 30000), null, '...but only for 29 s: still waited for');
  assert.deepEqual(RS.waitingFor(H, R, 30000), [2]);
  assert.equal(RS.tick(H, R, W, 62000), null, 'over a minute: no longer waited for, the 3 s pause starts');
  assert.equal(RS.tick(H, R, W, 65000), 'nextHole');
  // only away players left: it moves on
  const R2 = round(2), H2 = RS.newHole(R2, W, { now: 0 }); H2.phase = 'holeEnd'; H2.ready = {};
  RS.setAway(H2, R2, W, 0, true, 0); RS.setAway(H2, R2, W, 1, true, 0);
  RS.tick(H2, R2, W, 100); assert.equal(RS.tick(H2, R2, W, 100 + RS.READY_PAUSE), 'nextHole');
});

test('the host can turn on auto next hole (60 or 120 s); off by default', () => {
  const R = round(2, { autoNext: '60' }), H = RS.newHole(R, W, { now: 0 }); H.phase = 'holeEnd'; H.holeEndAt = 0; H.ready = {};
  assert.equal(RS.tick(H, R, W, 59999), null);
  assert.equal(RS.tick(H, R, W, 60000), 'nextHole');
  const R2 = round(2, { autoNext: '120' }), H2 = RS.newHole(R2, W, { now: 0 }); H2.phase = 'holeEnd'; H2.holeEndAt = 0; H2.ready = {};
  assert.equal(RS.tick(H2, R2, W, 119999), null); assert.equal(RS.tick(H2, R2, W, 120000), 'nextHole');
  const R3 = round(2), H3 = RS.newHole(R3, W, { now: 0 }); H3.phase = 'holeEnd'; H3.holeEndAt = 0; H3.ready = {};
  assert.equal(RS.tick(H3, R3, W, 1e9), null);
});

test('a disconnected player is skipped, never holds the group up, and gets the limit if still away', () => {
  const R = round(3), H = RS.newHole(R, W, { now: 0 });
  RS.setAway(H, R, W, 0, true, 0);          // player 1 drops out while up
  assert.equal(H.cur, 1);
  RS.applyShot(H, R, W, 1, shot({ x: H.hs[1].bx, z: H.hs[1].bz }, cup, { holed: true, surf: 'green' }), 0); RS.resolveShot(H, R, W, 9000);
  RS.applyShot(H, R, W, 2, shot({ x: H.hs[2].bx, z: H.hs[2].bz }, cup, { holed: true, surf: 'green' }), 1e4); RS.resolveShot(H, R, W, 2e4);
  // only the absent player is left: the hole waits for them...
  assert.equal(H.cur, -1); assert.equal(H.phase, 'playing');
  // ...and when they're back, it's their turn
  RS.setAway(H, R, W, 0, false, 3e4); assert.equal(H.cur, 0);
  // nobody waits at the end of a hole for a player who is away
  RS.setAway(H, R, W, 0, true, 4e4);
  RS.endHole(H, R, W, 5e4);
  assert.equal(R.players[0].card[W.n], strokeLimit(W.par, true)); assert.ok(R.players[0].picked[W.n]);
  RS.markReady(H, 1); RS.markReady(H, 2);
  RS.tick(H, R, W, 5e4 + 10); assert.equal(RS.tick(H, R, W, 5e4 + 10 + RS.READY_PAUSE), 'nextHole');
});

test('mulligan: the tee shot again, no penalty; unplayable: one stroke and a drop', () => {
  const R = round(2), H = RS.newHole(R, W, { now: 0 });
  const tee = { x: H.hs[0].bx, z: H.hs[0].bz };
  RS.applyShot(H, R, W, 0, shot(tee, fairwayAt(0.3)), 0);
  assert.ok(RS.applyMulligan(H, R, W, 0, 100));
  assert.equal(H.hs[0].strokes, 0); assert.equal(H.hs[0].teedOff, false); assert.equal(H.cur, 0);
  assert.equal(RS.applyMulligan(H, R, W, 0, 200), false, 'only one per nine');
  RS.applyShot(H, R, W, 0, shot(tee, fairwayAt(0.5)), 300); RS.resolveShot(H, R, W, 9e3);
  RS.applyShot(H, R, W, 1, shot(tee, fairwayAt(0.6)), 1e4); RS.resolveShot(H, R, W, 2e4);
  const pid = H.cur, s = H.hs[pid].strokes, turn = H.turnNo;
  if (RS.applyUnplayable(H, R, W, pid, 3e4)) { assert.equal(H.hs[pid].strokes, s + 1); assert.equal(H.cur, pid); assert.ok(H.turnNo > turn); }
});

test('a guest keeps only the newest state, whatever order they arrive in', () => {
  const R = round(2), H = RS.newHole(R, W, { now: 0 });
  const states = [];
  states.push(JSON.parse(JSON.stringify(H)));
  RS.applyShot(H, R, W, 0, shot({ x: H.hs[0].bx, z: H.hs[0].bz }, fairwayAt(0.5)), 0); states.push(JSON.parse(JSON.stringify(H)));
  RS.resolveShot(H, R, W, 9000); states.push(JSON.parse(JSON.stringify(H)));
  // arrive shuffled: 3rd, 1st, 2nd
  let shown = null;
  for (const s of [states[2], states[0], states[1]]) if (RS.isNewer(s, shown)) shown = s;
  assert.equal(shown.seq, states[2].seq); assert.equal(shown.cur, 1);
});
