// Run with:  node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLUBS, PUTT_MAX, carryAt, flatFlight, simulateShot, flatWorld, mulberry32, samplePath, clubById } from '../src/physics.js';

const noWind = { x: 0, z: 0 };
const straight = power => ({ power, acc: 0, over: false });
const zeroRng = () => 0.5; // makes every random error exactly zero

test('every club is calibrated so a full shot carries its target distance', () => {
  for (const c of CLUBS) {
    if (c.putter) continue;
    const r = flatFlight(c.v0, c);
    assert.ok(Math.abs(r.carry - c.carry) < 0.5, `${c.name}: carry ${r.carry.toFixed(1)} vs ${c.carry}`);
    assert.ok(Math.abs(carryAt(c, 1) - c.carry) < 0.5, `${c.name}: carryAt(1)`);
  }
});

test('carries get shorter down the bag (woods, then irons, then wedges)', () => {
  const order = ['D', '3W', '5W', '7W', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'SW', 'LW'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(clubById(order[i - 1]).carry > clubById(order[i]).carry, `${order[i - 1]} > ${order[i]}`);
  }
});

test('full shots in the simulated world carry within 2% of the target and peak at a sensible height', () => {
  const W = flatWorld('fairway');
  for (const c of CLUBS) {
    if (c.putter) continue;
    const r = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'fairway', noWind, zeroRng);
    assert.ok(Math.abs(r.carry - c.carry) / c.carry < 0.02, `${c.name}: carry ${r.carry.toFixed(1)} vs ${c.carry}`);
    assert.ok(r.apex > 8 && r.apex < 45, `${c.name}: apex ${r.apex.toFixed(1)} m`);
    assert.ok(Math.abs(r.end.x) < 0.5, `${c.name}: straight shot stays on line (x=${r.end.x.toFixed(2)})`);
  }
});

test('the ball rolls out after landing on flat fairway, then stops', () => {
  const W = flatWorld('fairway');
  for (const id of ['D', '7i', 'PW']) {
    const c = clubById(id);
    const r = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'fairway', noWind, zeroRng);
    const roll = r.total - r.carry;
    assert.ok(roll > 0.5, `${c.name}: some roll (${roll.toFixed(1)} m)`);
    assert.ok(roll < c.carry * 0.25, `${c.name}: roll not silly (${roll.toFixed(1)} m)`);
    assert.ok(r.duration < 40, 'ball comes to rest');
  }
  // longer clubs launch lower and run out more than wedges
  const d = simulateShot(W, { x: 0, y: 0, z: 0 }, clubById('D'), straight(1), 0, 'fairway', noWind, zeroRng);
  const lw = simulateShot(W, { x: 0, y: 0, z: 0 }, clubById('LW'), straight(1), 0, 'fairway', noWind, zeroRng);
  assert.ok(d.total - d.carry > lw.total - lw.carry);
});

test('rough and sand cost distance', () => {
  const c = clubById('7i');
  const fw = simulateShot(flatWorld('fairway'), { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'fairway', noWind, zeroRng);
  const ro = simulateShot(flatWorld('fairway'), { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'rough', noWind, zeroRng);
  const sa = simulateShot(flatWorld('fairway'), { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'sand', noWind, zeroRng);
  assert.ok(ro.carry < fw.carry * 0.95 && sa.carry < ro.carry);
});

test('a slice curves right, a hook curves left', () => {
  const W = flatWorld('fairway'), c = clubById('D');
  const sl = simulateShot(W, { x: 0, y: 0, z: 0 }, c, { power: 1, acc: 0.6 }, 0, 'fairway', noWind, zeroRng);
  const hk = simulateShot(W, { x: 0, y: 0, z: 0 }, c, { power: 1, acc: -0.6 }, 0, 'fairway', noWind, zeroRng);
  assert.ok(sl.end.x > 10 && hk.end.x < -10, `slice ${sl.end.x.toFixed(1)}, hook ${hk.end.x.toFixed(1)}`);
});

test('a headwind shortens a drive and a tailwind lengthens it', () => {
  const W = flatWorld('fairway'), c = clubById('D'), s = { x: 0, y: 0, z: 0 };
  const calm = simulateShot(W, s, c, straight(1), 0, 'fairway', noWind, zeroRng).carry;
  const head = simulateShot(W, s, c, straight(1), 0, 'fairway', { x: 0, z: 6 }, zeroRng).carry;
  const tail = simulateShot(W, s, c, straight(1), 0, 'fairway', { x: 0, z: -6 }, zeroRng).carry;
  assert.ok(head < calm - 5 && tail > calm + 5, `head ${head.toFixed(0)}, calm ${calm.toFixed(0)}, tail ${tail.toFixed(0)}`);
});

test('putt distance on a flat green matches power x 30 m', () => {
  const W = flatWorld('green'), c = clubById('P');
  for (const p of [0.1, 0.25, 0.5, 1]) {
    const r = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(p), 0, 'green', noWind, zeroRng);
    const want = p * PUTT_MAX;
    assert.ok(Math.abs(r.total - want) < Math.max(0.15, want * 0.03), `power ${p}: ${r.total.toFixed(2)} m, want ${want}`);
  }
});

test('a firm straight putt at the hole drops; a putt that misses the line does not', () => {
  const W = flatWorld('green', { cupX: 0, cupZ: -5 });
  const c = clubById('P');
  // 7 m of roll aimed at a cup 5 m away: arrives at a speed the cup can catch
  const made = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(7 / PUTT_MAX), 0, 'green', noWind, zeroRng);
  assert.equal(made.holed, true);
  assert.deepEqual([made.end.x, made.end.z], [0, -5]);
  // too soft: stops short
  const short = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(3 / PUTT_MAX), 0, 'green', noWind, zeroRng);
  assert.equal(short.holed, false);
  assert.ok(short.end.z > -5);
  // aimed 3 degrees off: misses
  const miss = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(7 / PUTT_MAX), 3 * Math.PI / 180, 'green', noWind, zeroRng);
  assert.equal(miss.holed, false);
  // a rocket putt straight at the hole lips out instead of dropping
  const rocket = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'green', noWind, mulberry32(3));
  assert.equal(rocket.holed, false);
});

test('a sloping green breaks the putt downhill', () => {
  // ground rises towards +x (falls towards -x), so the ball drifts left
  const slope = 0.02;
  const W = flatWorld('green', { height: x => x * slope, grad: () => [slope, 0], normal: () => { const l = Math.hypot(slope, 1); return [-slope / l, 1 / l, 0]; } });
  const r = simulateShot(W, { x: 0, y: 0, z: 0 }, clubById('P'), straight(0.3), 0, 'green', noWind, zeroRng);
  assert.ok(r.end.x < -0.3, `breaks left: x=${r.end.x.toFixed(2)}`);
});

test('water stops the ball and reports it', () => {
  const W = flatWorld('fairway', { surf: (x, z) => (z < -100 && z > -200 ? 'water' : 'fairway') });
  const r = simulateShot(W, { x: 0, y: 0, z: 0 }, clubById('7i'), straight(1), 0, 'fairway', noWind, zeroRng);
  assert.equal(r.water, true);
  assert.ok(r.events.some(e => e[1] === 'splash'));
});

test('a tree in the way knocks the ball down', () => {
  const tree = { x: 0, z: -60, y: 0, cr: 3, cy: 6 };
  const W = flatWorld('fairway', { trees: [tree] });
  const r = simulateShot(W, { x: 0, y: 0, z: 0 }, clubById('LW'), straight(1), 0, 'fairway', noWind, mulberry32(1));
  assert.ok(r.treeHits > 0);
  assert.ok(r.total < 60);
});

test('the same random seed gives the same shot (needed for online replays)', () => {
  const W = flatWorld('rough'), c = clubById('5i'), s = { x: 0, y: 0, z: 0 };
  const a = simulateShot(W, s, c, { power: 0.9, acc: 0.2, over: true }, 0.1, 'rough', { x: 2, z: 1 }, mulberry32(42));
  const b = simulateShot(W, s, c, { power: 0.9, acc: 0.2, over: true }, 0.1, 'rough', { x: 2, z: 1 }, mulberry32(42));
  assert.deepEqual(a.end, b.end);
  const mid = samplePath(a, a.duration / 2);
  assert.equal(mid.length, 3);
});

// Backspin: how far a ball moves after landing, on a flat, firm green, no wind. Distances are
// from where the ball first lands to where it stops (negative = it came back).
const afterLanding = (id, power, spin, lie = 'fairway') => {
  const r = simulateShot(flatWorld('green'), { x: 0, y: 0, z: 0 }, clubById(id), { power, acc: 0, tempo: 2, spin }, 0, lie, { x: 0, z: 0 }, mulberry32(5));
  return { after: -(r.end.z - r.land.z), carry: r.carry };
};
const SPIN_TABLE = [
  ['full lob wedge, max backspin', 'LW', 1, 1, 'fairway', -6, -3],
  ['full sand wedge, max backspin', 'SW', 1, 1, 'fairway', -5, -2],
  ['full pitching wedge, max backspin', 'PW', 1, 1, 'fairway', -4, -1],
  ['full pitching wedge, normal: it checks', 'PW', 1, 0, 'fairway', -1, 2],
  ['half pitching wedge, max backspin: stops dead', 'PW', 0.5, 1, 'fairway', -1, 1],
  ['full 9 iron, max backspin', '9i', 1, 1, 'fairway', -1, 2],
  ['full 7 iron, normal', '7i', 1, 0, 'fairway', 4, 10],
  ['full 7 iron, max backspin', '7i', 1, 1, 'fairway', 0, 4],
  ['driver, max backspin: never goes backwards', 'D', 1, 1, 'fairway', 0.01, 1000],
  ['sand wedge from the rough, max backspin: rolls on', 'SW', 1, 1, 'rough', 3, 8],
  ['pitching wedge from the rough, max backspin: rolls on', 'PW', 1, 1, 'rough', 3, 8],
  ['lob wedge from the rough, max backspin: rolls on', 'LW', 1, 1, 'rough', 3, 8],
];
for (const [name, id, power, spin, lie, lo, hi] of SPIN_TABLE) {
  test(`backspin: ${name} stops ${lo}..${hi} m from where it lands`, () => {
    const { after } = afterLanding(id, power, spin, lie);
    assert.ok(after >= lo && after <= hi, `${after.toFixed(2)} m`);
  });
}
test('topspin rolls further than normal, and spin changes carry by no more than 5%', () => {
  for (const id of ['LW', 'SW', 'PW', '9i', '7i', '5i', 'D']) {
    const n = afterLanding(id, 1, 0), t = afterLanding(id, 1, -1), b = afterLanding(id, 1, 1);
    assert.ok(t.after > n.after, `${id}: topspin ${t.after.toFixed(1)} vs ${n.after.toFixed(1)}`);
    assert.ok(Math.abs(b.carry / n.carry - 1) <= 0.05 && Math.abs(t.carry / n.carry - 1) <= 0.05, `${id} carry`);
  }
});
test('putts never have spin', () => {
  const a = simulateShot(flatWorld('green'), { x: 0, y: 0, z: 0 }, clubById('P'), { power: 0.3, acc: 0, spin: 1 }, 0, 'green', { x: 0, z: 0 }, mulberry32(1));
  const b = simulateShot(flatWorld('green'), { x: 0, y: 0, z: 0 }, clubById('P'), { power: 0.3, acc: 0, spin: 0 }, 0, 'green', { x: 0, z: 0 }, mulberry32(1));
  assert.ok(Math.abs(a.total - b.total) < 1e-9);
});

// VOLT: charged full swings with the driver to the 9 iron carry about 7% further; nothing else changes
test('a charged full driver and 7 iron carry 6-9% further; wedges, chips and putts are not charged', () => {
  const W = flatWorld('fairway');
  for (const id of ['D', '7i']) {
    const c = clubById(id);
    const base = simulateShot(W, { x: 0, y: 0, z: 0 }, c, straight(1), 0, 'fairway', noWind, zeroRng);
    const ch = simulateShot(W, { x: 0, y: 0, z: 0 }, c, { ...straight(1), charged: true }, 0, 'fairway', noWind, zeroRng);
    const k = ch.carry / base.carry;
    assert.ok(k >= 1.06 && k <= 1.09, `${id}: charged carry x${k.toFixed(3)} (${base.carry.toFixed(1)} -> ${ch.carry.toFixed(1)})`);
    assert.equal(ch.charged, true);
  }
  for (const [id, power] of [['PW', 1], ['SW', 1], ['7i', 0.4], ['P', 0.5]]) {
    const c = clubById(id), sw = { ...straight(power) };
    const a = simulateShot(W, { x: 0, y: 0, z: 0 }, c, sw, 0, 'fairway', noWind, mulberry32(7));
    const b = simulateShot(W, { x: 0, y: 0, z: 0 }, c, { ...sw, charged: true }, 0, 'fairway', noWind, mulberry32(7));
    assert.deepEqual(b.samples, a.samples, `${id} at ${power}: not charged`);
    assert.equal(b.charged, undefined);
  }
});
test('without the power-up every shot is exactly as before (same seed, same path)', () => {
  const W = flatWorld('fairway');
  for (const c of CLUBS) for (const seed of [1, 2, 3]) {
    const sw = { power: 0.9, acc: 0.2, tempo: 2, over: false };
    const a = simulateShot(W, { x: 0, y: 0, z: 0 }, c, sw, 0.1, 'fairway', noWind, mulberry32(seed));
    const b = simulateShot(W, { x: 0, y: 0, z: 0 }, c, { ...sw, charged: false }, 0.1, 'fairway', noWind, mulberry32(seed));
    assert.deepEqual(b, a, c.id);
  }
});

test('altitude: a full 7 iron carries 6-9% further at 1,500 m; sea level is unchanged', async () => {
  const { simulateShot, flatWorld, clubById, airAt } = await import('../src/physics.js');
  const perfect = () => 0.5, sw = { power: 1, raw: 1, acc: 0, tempo: 2 };
  const c7 = clubById('7i');
  const sea = simulateShot(flatWorld('fairway'), { x: 0, y: 0, z: 0 }, c7, sw, 0, 'fairway', { x: 0, z: 0 }, perfect).carry;
  const sea0 = simulateShot(flatWorld('fairway', { altitude: 0 }), { x: 0, y: 0, z: 0 }, c7, sw, 0, 'fairway', { x: 0, z: 0 }, perfect).carry;
  const high = simulateShot(flatWorld('fairway', { altitude: 1500 }), { x: 0, y: 0, z: 0 }, c7, sw, 0, 'fairway', { x: 0, z: 0 }, perfect).carry;
  assert.equal(sea, sea0);
  const gain = high / sea - 1;
  assert.ok(gain > 0.06 && gain < 0.09, `+${(gain * 100).toFixed(1)}%`);
  assert.ok(Math.abs(airAt(1500) * 1.225 - 1.03) < 0.02);
});
