// Le Plateau Golf Club: the alpine course (Phase 15 Part F).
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
    for (const k of ['back', 'middle']) assert.ok(isFinite(W.length(k)) && W.length(k) > 120, `hole ${W.n} length`);
  }
});

test('the mountain holes: big drops, a ledge, the bisse, larches and spruces', () => {
  const drop = W => W.height(W.tees.championship.x, W.tees.championship.z) - W.height(W.green.x, W.green.z);
  assert.ok(drop(worlds[3]) >= 25, `the par 3 from the high tee drops ${drop(worlds[3]).toFixed(1)} m`);
  assert.ok(drop(worlds[4]) <= -15, 'the short par 4 climbs to its ledge');
  assert.ok(drop(worlds[15]) >= 20, 'a big downhill tee shot on 16');
  assert.ok(drop(worlds[6]) >= 15, 'the signature tee is perched high');
  const bisse = PLATEAU.filter(h => (h.water || []).some(w => w.bisse)).map(h => h.n);
  assert.ok(bisse.length >= 3 && bisse.includes(3), `the bisse crosses holes ${bisse}`);
  const types = new Set(worlds.flatMap(W => W.trees.map(t => t.type)));
  assert.ok(types.has('larch') && types.has('spruce'), [...types].join(','));
  assert.ok(!types.has('oak') && !types.has('birch'), 'no parkland trees');
  // the main course is untouched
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
