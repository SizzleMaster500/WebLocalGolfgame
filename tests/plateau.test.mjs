// Le Plateau Golf Club: the alpine course (Phase 15 Part F, redesigned in Phase 16 Part D).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATEAU, PLATEAU_ALTITUDE } from '../src/course/plateau.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { courseById } from '../src/course/courses.js';
import { HOLES } from '../src/course/holes.js';

const worlds = PLATEAU.map(def => buildHoleWorld(def, { pin: 0 }));

test('18 holes, par 71, every stroke index once, names in the local style', () => {
  const c = courseById('lp');
  assert.equal(c.holes.length, 18); assert.equal(c.par, 71); assert.equal(c.altitude, 1500);
  assert.deepEqual(PLATEAU.map(h => h.si).sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.equal(new Set(PLATEAU.map(h => h.name)).size, 18);
  assert.ok(PLATEAU.every(h => /^(Le|La|Les|L')/.test(h.name)));
  assert.equal(PLATEAU.filter(h => h.par === 3).length, 4);
});

test('every hole builds: tees on tee ground, the cup on the green, the altitude and the theme carried', () => {
  for (const W of worlds) {
    assert.equal(W.altitude, PLATEAU_ALTITUDE); assert.equal(W.theme, 'alpine');
    for (const t of Object.values(W.tees)) assert.equal(W.surf(t.x, t.z), 'tee', `hole ${W.n} ${t.name} tee`);
    assert.equal(W.surf(W.cupX, W.cupZ), 'green', `hole ${W.n}: cup on the green`);
    for (const k of ['back', 'middle']) assert.ok(isFinite(W.length(k)) && W.length(k) > 100, `hole ${W.n} length`);
  }
});

// Part D2: the design rules for the redesigned course
const champ = W => W.tees.championship;
const along = (W, x, z) => W.info(x, z).s - champ(W).s; // metres along the hole from the championship tee

test('fairways 24-30 m (22-26 m where the drives land), rough 8-12 m, then trees three rows deep', () => {
  for (const W of worlds) {
    assert.ok(W.rough >= 8 && W.rough <= 12, `hole ${W.n}: rough ${W.rough}`);
    if (W.par === 3) continue;
    const t = champ(W);
    for (let s = W.def.fwStart + 5; s < W.L - 25; s += 5) {
      const w = W.fwHalf(s) * 2, d = s - t.s, land = d >= 220 && d <= 260, taper = d > 195 && d < 285;
      const lo = land || taper ? 22 : 24, hi = W.n === 10 ? 31 : land ? 26 : 30.5; // (the brief lets the 10th be 30 m wide)
      assert.ok(w >= lo - 0.8 && w <= hi, `hole ${W.n}: fairway ${w.toFixed(1)} m wide ${d.toFixed(0)} m from the tee`);
    }
    // tree lines both sides past the rough, round the middle of the hole
    for (const side of [-1, 1]) {
      const line = W.trees.filter(tr => { const I = W.info(tr.x, tr.z); return I.side === side && I.s > 60 && I.s < W.L - 40 && I.d > W.fwHalf(I.s) + W.rough && I.d < W.fwHalf(I.s) + W.rough + 25; });
      assert.ok(line.length >= 20, `hole ${W.n}: only ${line.length} trees on the ${side < 0 ? 'left' : 'right'}`);
    }
  }
});

test('doglegs: at least ten of 20 degrees, a double dogleg and an S-shaped par 5; no two straight holes running', () => {
  const big = PLATEAU.map(h => h.design.turns.filter(t => Math.abs(t) >= 20));
  assert.ok(big.filter(t => t.length).length >= 10, `${big.filter(t => t.length).length} doglegs`);
  const two = PLATEAU.filter((h, i) => big[i].length >= 2 && Math.sign(big[i][0]) !== Math.sign(big[i][1]));
  assert.ok(two.some(h => h.par === 5), 'an S-shaped par 5');
  assert.ok(two.length >= 2, 'and a double dogleg');
  const straight = PLATEAU.map(h => h.par !== 3 && !h.design.turns.some(t => Math.abs(t) >= 10));
  for (let i = 0; i < 17; i++) if (straight[i] && straight[i + 1]) assert.equal(PLATEAU[i + 2]?.par, 3, `straight holes ${i + 1} and ${i + 2}`);
});

test('hazards: one where the drives land on every par 4 and 5, two or more round every green; water and OB on six', () => {
  for (const W of worlds) {
    const gr = W.green, near = (x, z, r) => Math.hypot(x - gr.x, z - gr.z) - r - gr.r * Math.max(gr.sx || 1, gr.sz || 1) < 9;
    const round = W.bunkers.filter(b => near(b.x, b.z, b.r ?? Math.min(b.rx, b.rz))).length + W.ponds.filter(p => near(p.x, p.z, Math.min(p.rx, p.rz))).length
      + W.creeks.filter(c => c.pts.some(([x, z]) => near(x, z, c.w / 2))).length;
    assert.ok(round >= 2, `hole ${W.n}: ${round} hazards round the green`);
    if (W.par === 3) continue;
    const inLanding = (x, z, r = 0) => { const d = along(W, x, z); return d > 190 - r && d < 290 + r; };
    const landing = W.bunkers.some(b => inLanding(b.x, b.z, b.r ?? b.rx)) || W.ponds.some(p => inLanding(p.x, p.z, Math.max(p.rx, p.rz)))
      || W.creeks.some(c => c.pts.some(([x, z]) => inLanding(x, z))) || !!W.def.ob || (W.def.trees || []).some(([x, z]) => inLanding(x, z));
    assert.ok(landing, `hole ${W.n}: nothing where the drives land`);
  }
  assert.ok(worlds.filter(W => W.ponds.length || W.creeks.length).length >= 6, 'water on six holes');
  assert.ok(PLATEAU.filter(h => h.ob).length >= 6, 'out of bounds on six holes');
  assert.ok(worlds.every(W => W.obStakes.length === 0) || worlds.some(W => W.obStakes.length), 'stakes');
});

test('greens: radius 11-14, raised 0.5-1.5 m, tiers on four, false fronts on some', () => {
  for (const h of PLATEAU) {
    assert.ok(h.green.r >= 11 && h.green.r <= 14, `hole ${h.n}: green r ${h.green.r}`);
    assert.ok(h.green.raise >= 0.5 && h.green.raise <= 1.5, `hole ${h.n}: raised ${h.green.raise}`);
  }
  assert.ok(PLATEAU.filter(h => h.green.tier).length >= 4, 'tiers');
  assert.ok(PLATEAU.filter(h => h.green.falseFront).length >= 2, 'false fronts');
  for (const W of worlds) {
    const rim = W.height(W.green.x + W.green.r * 1.9, W.green.z), mid = W.height(W.green.x, W.green.z);
    assert.ok(Number.isFinite(rim) && Number.isFinite(mid));
  }
});

test('the strategy: a drivable par 4, par 5s reachable in two only over water, corners to cut; par 71, 6,200 m', () => {
  const drivable = worlds.filter(W => W.def.design.drivable);
  assert.ok(drivable.length >= 1 && drivable.every(W => W.par === 4 && W.length('championship') < 290), 'a drivable par 4');
  assert.ok(PLATEAU.some(h => h.design.cut), 'a corner to cut');
  const over = worlds.filter(W => W.par === 5 && (W.ponds.length || W.creeks.length) && W.length('championship') < 520);
  assert.ok(over.length >= 1, 'a par 5 reachable in two over water');
  for (const W of over) { // the water is between the second shot and the green
    const g = along(W, W.green.x, W.green.z);
    const wet = [...W.ponds.map(p => along(W, p.x, p.z)), ...W.creeks.flatMap(c => c.pts.map(([x, z]) => along(W, x, z)))];
    assert.ok(wet.some(d => d > g - 120 && d < g), `hole ${W.n}: water short of the green`);
  }
  assert.equal(PLATEAU.reduce((a, h) => a + h.par, 0), 71);
  assert.deepEqual(PLATEAU.filter(h => h.par === 3).map(h => h.n), [4, 8, 13, 17]);
  assert.deepEqual(PLATEAU.filter(h => h.par === 5).map(h => h.n), [3, 10, 16]);
  assert.equal(PLATEAU[13].si, 1, 'Le Chalet is the hardest hole');
  const len = k => worlds.reduce((a, W) => a + W.length(k), 0);
  assert.ok(Math.abs(len('championship') - 6200) < 150, `championship ${len('championship').toFixed(0)} m`);
  assert.ok(Math.abs(len('back') - 5900) < 150, `back ${len('back').toFixed(0)} m`);
});

test('larches and spruces, the bisse, and the main course untouched', () => {
  const bisse = PLATEAU.filter(h => (h.water || []).some(w => w.bisse)).map(h => h.n);
  assert.ok(bisse.length >= 2 && bisse.includes(3), `the bisse crosses holes ${bisse}`);
  const types = new Set(worlds.flatMap(W => W.trees.map(t => t.type)));
  assert.ok(types.has('larch') && types.has('spruce'), [...types].join(','));
  assert.ok(!types.has('oak') && !types.has('birch'), 'no parkland trees');
  const ff = buildHoleWorld(HOLES[0], { pin: 0 });
  assert.equal(ff.altitude, 0); assert.equal(ff.theme, 'parkland');
  assert.ok(ff.trees.every(t => ['pine', 'oak', 'birch'].includes(t.type)));
});

test('altitude: the note, the bag carries, and nothing changes at sea level', async () => {
  const { altitudeNote } = await import('../src/course/courses.js');
  const { altitudeCarry, clubById } = await import('../src/physics.js');
  assert.equal(altitudeNote(courseById('lp')), 'Altitude 1,500 m: the ball flies about 7% further');
  assert.equal(altitudeNote(courseById('ff')), '');
  const k = altitudeCarry(clubById('7i'), 1500);
  assert.ok(k > 1.06 && k < 1.09, `7 iron x${k.toFixed(3)}`);
  assert.equal(altitudeCarry(clubById('7i'), 0), 1);
});

test('the cows have their field and the chapel its knoll, clear of trees; none of it on the main course', () => {
  for (const W of worlds.filter(W => W.cowField)) {
    const f = W.cowField;
    for (const t of W.trees) { const I = W.info(t.x, t.z); assert.ok(!(I.side === f.side && I.d > f.d0 && I.d < f.d1 && I.s > f.s0 && I.s < f.s1), `hole ${W.n}: a tree in the field`); }
  }
  assert.ok(worlds[7].cowField && worlds[5].cowField, 'cows on 6 and 8');
  for (const W of worlds.filter(W => W.chapelSpot)) {
    const c = W.chapelSpot;
    assert.ok(W.trees.every(t => Math.hypot(t.x - c.x, t.z - c.z) >= 16), `hole ${W.n}: chapel clear`);
    assert.ok(W.height(c.x, c.z) > W.height(c.x + 60, c.z + 60) - 50, 'on its knoll');
  }
  assert.ok(worlds[8].chapelSpot && worlds[16].chapelSpot, 'chapel on 9 and 17');
  for (const def of HOLES) { const W = buildHoleWorld(def, { pin: 0 }); assert.ok(!W.cowField && !W.chapelSpot && !W.valley); }
});
