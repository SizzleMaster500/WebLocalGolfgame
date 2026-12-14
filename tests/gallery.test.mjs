// The Tour Match Play gallery: where spectators stand, and how they react to a shot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { crowdSpots, CROWD_LEVELS, staffPlan, boardText } from '../src/course/gallery.js';
import { crowdReaction, puttTracking, tourMatch } from '../src/course/rules.js';

test('spectators are never on water, sand, tees, paths, the fairway or near a green', () => {
  for (const def of HOLES) {
    const W = buildHoleWorld(def, { pin: 0 }), { spots } = crowdSpots(W);
    const t = W.tees.championship, fwHalf = def.fw / 2;
    assert.ok(spots.length >= CROWD_LEVELS.low, `hole ${def.n}: ${spots.length} spots`);
    for (const s of spots) {
      if (s.zone === 'stand') { assert.ok(!W.waterAt(s.x, s.z), `hole ${def.n}: stand in water`); continue; }
      assert.equal(W.surf(s.x, s.z), 'rough', `hole ${def.n} ${s.zone}`);
      assert.ok(!W.waterAt(s.x, s.z));
      assert.ok(W.greenDist(s.x, s.z) >= 8, `hole ${def.n}: ${W.greenDist(s.x, s.z).toFixed(1)} m from the green`);
      const I = W.info(s.x, s.z);
      if (s.zone !== 'tee' && I.s > def.fwStart && I.s < W.L) assert.ok(I.d >= fwHalf + 15, `hole ${def.n} ${s.zone}: ${(I.d - fwHalf).toFixed(1)} m from the fairway`);
      assert.ok(!W.trees.some(q => Math.hypot(q.x - s.x, q.z - s.z) < 1.3), `hole ${def.n}: in a tree`);
      if (s.zone === 'tee') assert.ok(Math.hypot(s.x - t.x, s.z - t.z) > 10, 'off the tee box');
    }
  }
});

test('zones: tee, landing zone on par 4s and 5s, green; grandstands on 9 and 18', () => {
  for (const def of HOLES) {
    const W = buildHoleWorld(def, { pin: 0 }), { spots, stands } = crowdSpots(W), zones = new Set(spots.map(s => s.zone));
    assert.ok(zones.has('tee') && zones.has('green'), `hole ${def.n}: ${[...zones]}`);
    if (def.par > 3) assert.ok(zones.has('landing'), `hole ${def.n} has no landing zone crowd`);
    if (def.n === 9 || def.n === 18) assert.equal(stands.length, 1, `hole ${def.n} grandstand`);
    if (![9, 17, 18].includes(def.n)) assert.equal(stands.length, 0);
    // the landing zone is 220-280 m from the championship tee
    for (const s of spots.filter(q => q.zone === 'landing')) { const d = W.info(s.x, s.z).s - W.tees.championship.s; assert.ok(d > 210 && d < 290, `hole ${def.n}: ${d}`); }
    // the first spots (low setting) are front rows, from every zone
    const low = spots.slice(0, CROWD_LEVELS.low);
    const rest = spots.slice(CROWD_LEVELS.low);
    assert.ok(low.reduce((a, s) => a + s.row, 0) / low.length <= (rest.length ? rest.reduce((a, s) => a + s.row, 0) / rest.length : 9), `hole ${def.n}: front rows first`);
  }
});

test('crowd reactions', () => {
  const base = { strokes: 3, par: 4, startLie: 'fairway', startCup: 120, endCup: 20, endSurf: 'green', total: 100, teeShot: false };
  assert.equal(crowdReaction({ ...base, holed: true, strokes: 1, par: 3, startLie: 'tee' }), 'roar', 'hole-in-one');
  assert.equal(crowdReaction({ ...base, holed: true, startLie: 'rough', startCup: 12 }), 'roar', 'chip-in');
  assert.equal(crowdReaction({ ...base, holed: true, startLie: 'green', startCup: 9 }), 'roar', 'long putt');
  assert.equal(crowdReaction({ ...base, holed: true, startLie: 'green', startCup: 1 }), 'polite', 'holing out');
  assert.equal(crowdReaction({ ...base, water: true }), 'aww');
  assert.equal(crowdReaction({ ...base, ob: true }), 'aww');
  assert.equal(crowdReaction({ ...base, startLie: 'green', startCup: 1.5, endCup: 0.6, endSurf: 'green' }), 'aww', 'a short putt missed');
  assert.equal(crowdReaction({ ...base, startLie: 'green', startCup: 4, endCup: 0.3, lip: true }), 'ooh', 'lip-out');
  assert.equal(crowdReaction({ ...base, endCup: 2.5 }), 'big', 'approach within 3 m');
  assert.equal(crowdReaction({ ...base, endCup: 12 }), 'polite', 'on the green');
  assert.equal(crowdReaction({ ...base, endSurf: 'fringe', endCup: 14 }), 'ooh', 'stops on the edge');
  assert.equal(crowdReaction({ ...base, endSurf: 'rough', greenDist: 2 }), 'ooh', 'just misses the green');
  assert.equal(crowdReaction({ ...base, startLie: 'tee', teeShot: true, startCup: 420, endCup: 160, endSurf: 'fairway', total: 262 }), 'aah+big', 'a long drive in the fairway');
  assert.equal(crowdReaction({ ...base, startLie: 'tee', teeShot: true, startCup: 420, endCup: 200, endSurf: 'fairway', total: 225 }), 'polite');
  assert.equal(crowdReaction({ ...base, startLie: 'tee', teeShot: true, startCup: 420, endCup: 160, endSurf: 'rough', total: 262, greenDist: 150 }), '');
});

test('crowd reactions (phase 12): ooh, aah, aww', () => {
  const base = { strokes: 3, par: 4, startLie: 'fairway', startCup: 120, endCup: 20, endSurf: 'green', total: 100, teeShot: false };
  const putt = { ...base, startLie: 'green', startCup: 7, endSurf: 'green' };
  assert.equal(crowdReaction({ ...putt, endCup: 0.12 }), 'ooh', 'a long putt stops on the edge');
  assert.equal(crowdReaction({ ...putt, endCup: 0.6, tracked: true }), 'aww', 'tracking in, then just misses');
  assert.equal(crowdReaction({ ...putt, endCup: 0.8, tracked: false }), 'polite', 'a good lag');
  assert.equal(crowdReaction({ ...base, startLie: 'fringe', startCup: 12, endCup: 9, endSurf: 'sand' }), 'aww', 'into a bunker from the edge');
  assert.equal(crowdReaction({ ...base, startLie: 'rough', startCup: 15, endCup: 0.25 }), 'ooh', 'a chip stopping by the hole');
  assert.equal(crowdReaction({ ...base, landSurf: 'green', endSurf: 'rough', greenDist: 6 }), 'ooh', 'lands on the green and runs off');
  assert.equal(crowdReaction({ ...base, landCup: 1.5, endCup: 2.4 }), 'aah+big', 'an approach landing by the hole');
  assert.equal(crowdReaction({ ...base, landCup: 1.8, endCup: 7 }), 'aah+polite', 'lands by the hole and runs on');
  assert.equal(crowdReaction({ ...base, startLie: 'tee', teeShot: true, par: 3, startCup: 150, endCup: 40, endSurf: 'rough', clearsWater: true, greenDist: 20 }), 'ooh', 'only just over the water');
});

test('a putt tracking towards the hole', () => {
  const line = (x0, z0, x1, z1, n = 60) => Array.from({ length: n + 1 }, (_, i) => [i / 60, x0 + (x1 - x0) * i / n, 0, z0 + (z1 - z0) * i / n]);
  assert.ok(puttTracking(line(0, 8, 0, -0.3), 0, 0) > 0, 'straight at the hole');
  assert.ok(Math.abs(puttTracking(line(0, 8, 0, -0.3), 0, 0) - 0.82) < 0.05, 'starts building 1.5 m out');
  assert.equal(puttTracking(line(0.4, 8, 0.4, -1), 0, 0), -1, '40 cm wide all the way');
  assert.equal(puttTracking(line(0, 8, 0, 2), 0, 0), -1, 'stops 2 m short');
});

test('staff: 2-4 marshals, greenkeepers, boards, never in water or on the green', () => {
  for (const def of HOLES) {
    const W = buildHoleWorld(def, { pin: 0 }), p = staffPlan(W, crowdSpots(W));
    assert.ok(p.marshals.length >= 2 && p.marshals.length <= 4, `hole ${def.n}: ${p.marshals.length} marshals`);
    for (const o of [...p.marshals, ...p.keepers, ...p.sponsors, ...p.boards, ...(p.mower ? [p.mower] : []), ...(p.tent ? [p.tent] : [])]) {
      assert.ok(!W.waterAt(o.x, o.z), `hole ${def.n}: in the water`);
      assert.ok(W.greenDist(o.x, o.z) > 2, `hole ${def.n}: on the green`);
    }
    assert.ok(p.boards.length >= 1, `hole ${def.n}: a leaderboard`);
  }
});

test('leaderboard and scoreboard sign text', () => {
  const two = ['Ethan', 'Reed'], res = ws => ws.map((w, i) => ({ n: i + 1, w }));
  let b = boardText(two, tourMatch(res([0, 0, -1, 0, 1, -1, -1]), 18, two), 7);
  assert.equal(b.line, 'Ethan vs Reed · Ethan 2 UP'); assert.equal(b.sub, 'thru 7'); assert.equal(b.sign, 'ETHAN 2 UP');
  b = boardText(two, tourMatch([], 18, two), 0);
  assert.equal(b.sign, 'ALL SQUARE'); assert.equal(b.sub, '18 holes · Match Play');
  const three = ['Ethan', 'Reed', 'Sam'], m = tourMatch(res([2, 2, 0]), 18, three);
  b = boardText(three, m, 3);
  assert.equal(b.line, 'Sam 2 · Ethan 1 · Reed 0'); assert.equal(b.sign, 'SAM +1');
  const over = { text: 'Reed wins 3 & 2', short: '3 & 2' };
  b = boardText(two, tourMatch([], 18, two), 16, over);
  assert.equal(b.sign, 'REED WINS 3 & 2'); assert.equal(b.line, 'Ethan vs Reed · 3 & 2');
});

test('the walking scoreboard stands off the fairway, green, tee and sand, and never in front of the player', async () => {
  const { walkerSpot, inFront } = await import('../src/course/gallery.js');
  let found = 0;
  for (const def of HOLES) {
    const W = buildHoleWorld(def, { pin: 0 }), cup = { x: W.cupX, z: W.cupZ };
    const cases = [{ lie: 'tee', ball: W.tees.championship }, { lie: 'green', ball: { x: W.green.x + 2, z: W.green.z + 1 } }];
    for (const s of [def.fwStart + 30, W.L * 0.5, W.L * 0.75]) {
      const q = W.pointOn(s);
      cases.push({ lie: 'fairway', ball: { x: q.x, z: q.z } });
      cases.push({ lie: 'rough', ball: { x: q.x + q.dz * (def.fw / 2 + 8), z: q.z - q.dx * (def.fw / 2 + 8) } });
    }
    // a bunker: any sand near the green
    for (let a = 0; a < 6.28; a += 0.2) { const x = W.green.x + Math.sin(a) * 18, z = W.green.z + Math.cos(a) * 18; if (W.surf(x, z) === 'sand') { cases.push({ lie: 'sand', ball: { x, z } }); break; } }
    for (const c of cases) {
      const sp = walkerSpot(W, { ball: c.ball, lie: c.lie, tee: 'championship' });
      if (!sp) continue; // nowhere fits (an island): the walker stays where it was
      found++;
      const surf = W.surf(sp.x, sp.z);
      assert.ok(surf === 'rough' || surf === 'path', `hole ${def.n} ${c.lie}: on ${surf}`);
      assert.ok(!W.waterAt(sp.x, sp.z), `hole ${def.n} ${c.lie}: in water`);
      assert.ok(W.greenDist(sp.x, sp.z) >= 5, `hole ${def.n} ${c.lie}: by the green`);
      const I = W.info(sp.x, sp.z);
      if (I.s > def.fwStart && I.s < W.L) assert.ok(I.d >= def.fw / 2 + 3, `hole ${def.n} ${c.lie}: ${(I.d - def.fw / 2).toFixed(1)} m from the fairway`);
      assert.ok(!inFront(c.ball, cup, sp.x, sp.z), `hole ${def.n} ${c.lie}: in front of the player`);
    }
  }
  assert.ok(found > 120, `${found} spots found`);
});

test('the TV crew stand on rough or paths, out of the line of play, apart from each other', async () => {
  const { crewSpots, reporterSpot, inFront } = await import('../src/course/gallery.js');
  let n = 0, found = 0, aheads = 0;
  for (const def of HOLES) {
    const W = buildHoleWorld(def, { pin: 0 }), t = W.tees.championship, cup = { x: W.cupX, z: W.cupZ };
    const balls = [{ ball: { x: t.x, z: t.z }, lie: 'tee' }];
    const P = def.path, mid = P[Math.floor(P.length / 2)];
    balls.push({ ball: { x: mid[0], z: mid[1] }, lie: 'fairway' });
    balls.push({ ball: { x: W.green.x + 2, z: W.green.z }, lie: 'green' });
    for (const c of balls) {
      const s = crewSpots(W, { ball: c.ball, lie: c.lie, tee: 'championship', side: 1 });
      const list = [s.follow, s.sound, s.ahead].filter(Boolean); aheads += !!s.ahead;
      for (const p of list) {
        n++;
        assert.ok(['rough', 'path'].includes(W.surf(p.x, p.z)), `hole ${def.n} ${c.lie}: on ${W.surf(p.x, p.z)}`);
        if (p !== s.ahead) assert.ok(!inFront(c.ball, cup, p.x, p.z), `hole ${def.n} ${c.lie}: in front of the ball`);
        else { // far ahead: well to the side of the line of play
          const lx = cup.x - c.ball.x, lz = cup.z - c.ball.z, l = Math.hypot(lx, lz), px = p.x - c.ball.x, pz = p.z - c.ball.z;
          if ((px * lx + pz * lz) / l > 0) assert.ok(Math.abs(px * lz - pz * lx) / l >= 10, `hole ${def.n} ${c.lie}: ahead camera in the line of play`);
        }
        assert.ok(W.greenDist(p.x, p.z) >= 5, `hole ${def.n}: too near the green`);
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) assert.ok(Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z) > 1.4, `hole ${def.n}: crew on top of each other`);
      if (s.follow) { found++; const d = Math.hypot(s.follow.x - c.ball.x, s.follow.z - c.ball.z); assert.ok(d >= 7 && d < 45, `hole ${def.n} ${c.lie}: follow camera ${d.toFixed(1)} m away`); }
    }
    const rep = reporterSpot(W);
    if (rep) { assert.equal(W.surf(rep.x, rep.z) === 'rough' || W.surf(rep.x, rep.z) === 'path', true); assert.ok(W.greenDist(rep.x, rep.z) >= 5); }
  }
  assert.ok(found >= HOLES.length * 3 * 0.85, `a follow camera spot on most turns (${found})`);
  assert.ok(aheads >= HOLES.length * 3 * 0.8, `a camera ahead on most turns (${aheads})`);
  assert.ok(n > 100);
});
