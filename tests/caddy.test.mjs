// The caddy's advice comes from simulated shots: each test plays the advised shot with the real physics
// (no random error) and checks where it finishes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLES } from '../src/course/holes.js';
import { buildHoleWorld } from '../src/course/hole.js';
import { CLUBS, simulateShot, CUP_R } from '../src/physics.js';
import { caddyAdvice, cupsText } from '../src/course/caddy.js';

const bag = CLUBS.filter(c => c.id !== '3i'), fmt = m => `${Math.round(m)} m`;
// play the advice exactly: the club, the power and the aim it worked out
function playAdvice(W, a, ball, wind = { x: 0, z: 0 }) {
  const c = CLUBS.find(x => x.id === a.club), y = W.height(ball.x, ball.z) + (ball.lie === 'tee' && !c.putter ? 0.025 : 0);
  return simulateShot(W, { x: ball.x, y, z: ball.z }, c, { power: a.power, raw: a.power, acc: 0, tempo: 2 }, a.yaw, ball.lie, wind, () => 0.5);
}
const advise = (W, ball, wind, extra = {}) => caddyAdvice({ W, ball, cup: { x: W.cupX, z: W.cupZ }, wind, bag, fmt, par: W.par, holeN: W.n || 1, shotNo: 2, level: 'pro', seed: 3, ...extra });
// a spot on hole 1's centre line d m from the pin, and the unit vectors towards the pin and to its right
function spot(W, d) {
  for (let s = W.L; s > 0; s -= 0.5) {
    const q = W.pointOn(s), l = Math.hypot(W.cupX - q.x, W.cupZ - q.z);
    if (l >= d) { const f = { x: (W.cupX - q.x) / l, z: (W.cupZ - q.z) / l }; return { x: q.x, z: q.z, f, r: { x: -f.z, z: f.x } }; }
  }
}
const H1 = buildHoleWorld(HOLES[0], { pin: 0 });
const fromPin = (W, r) => Math.hypot(r.end.x - W.cupX, r.end.z - W.cupZ);

test('a 150 m approach in calm air finishes within 5 m', () => {
  const p = spot(H1, 150), ball = { x: p.x, z: p.z, lie: 'fairway' }, a = advise(H1, ball, { x: 0, z: 0 });
  const r = playAdvice(H1, a, ball);
  assert.ok(fromPin(H1, r) < 5, `${a.club} ${a.power}: ${fromPin(H1, r).toFixed(1)} m (${a.text})`);
  assert.match(a.text, /^150 m to the pin/);
  assert.match(a.text, new RegExp(CLUBS.find(c => c.id === a.club).name));
});

test('6 m/s into the wind and 6 m/s across: within 6 m, aiming into the crosswind', () => {
  const p = spot(H1, 150), ball = { x: p.x, z: p.z, lie: 'fairway' };
  for (const side of [1, -1]) { // the wind blowing to the right, then to the left
    const wind = { x: -p.f.x * 6 + p.r.x * 6 * side, z: -p.f.z * 6 + p.r.z * 6 * side };
    const a = advise(H1, ball, wind), r = playAdvice(H1, a, ball, wind);
    assert.ok(fromPin(H1, r) < 6, `${a.club} ${a.power}: ${fromPin(H1, r).toFixed(1)} m (${a.text})`);
    assert.ok(a.aimOff * side < -2, `aims ${side > 0 ? 'left' : 'right'}: ${a.aimOff.toFixed(1)} m`);
    assert.match(a.text, side > 0 ? /left of the flag/ : /right of the flag/);
    assert.match(a.text, /playing about \d+ m: into the wind/);
  }
});

test('40 m from the rough: a part-swing wedge within 4 m', () => {
  const p = spot(H1, 40), ball = { x: p.x, z: p.z, lie: 'rough' }, a = advise(H1, ball, { x: 0, z: 0 });
  const c = CLUBS.find(x => x.id === a.club), r = playAdvice(H1, a, ball);
  assert.equal(c.kind, 'wedge'); assert.ok(a.power < 1, `power ${a.power}`);
  assert.match(a.text, new RegExp(`${Math.round(a.power * 100)}% swing`));
  assert.ok(fromPin(H1, r) < 4, `${a.club} ${a.power}: ${fromPin(H1, r).toFixed(1)} m`);
});

// a straight par 4 down -z: a 30 m fairway, rough either side, a creek across it 245-275 m out
function creekHole() {
  const wet = (x, z) => z < -245 && z > -275;
  return {
    n: 7, par: 4, L: 400, def: { fw: 30 }, trees: [], cupX: 0, cupZ: -390, green: { x: 0, z: -390, r: 14, rx: 14, rz: 14, rot: 0 },
    height: () => 0, grad: () => [0, 0], normal: () => [0, 1, 0],
    waterAt: wet, surf: (x, z) => (wet(x, z) ? 'water' : Math.hypot(x, z + 390) < 14 ? 'green' : z > -5 && Math.abs(x) < 4 ? 'tee' : Math.abs(x) < 15 ? 'fairway' : 'rough'),
    info: (x, z) => ({ s: -z, d: Math.abs(x), side: Math.sign(x) }), pointOn: s => ({ x: 0, z: -s, dx: 0, dz: -1 }),
    tees: { championship: { x: 0, z: 0, yaw: 0, s: 0 } },
  };
}
test('off the tee: the driver finds the creek, so a shorter club that stays dry and in the fairway', () => {
  const W = creekHole(), ball = { x: 0, z: 0, lie: 'tee' };
  const d = playAdvice(W, { club: 'D', power: 1, yaw: 0 }, ball);
  assert.equal(d.surf, 'water', 'the driver would find the creek');
  const a = advise(W, ball, { x: 0, z: 0 }, { teeShot: true }), r = playAdvice(W, a, ball);
  assert.notEqual(a.club, 'D'); assert.equal(r.surf, 'fairway'); assert.ok(!r.water);
  assert.match(a.text, /Not the driver: it (finds|finishes close to) the water/);
  // no creek: the driver
  const dry = Object.assign(creekHole(), { waterAt: () => false, surf: (x, z) => (Math.abs(x) < 15 ? 'fairway' : 'rough') });
  assert.equal(advise(dry, ball, { x: 0, z: 0 }, { teeShot: true }).club, 'D');
});

// a green tilted both ways: it falls along the putt (downhill towards -z) and to one side (sx: + falls to +x)
function slopeGreen(sx, sz = 0.012) {
  return {
    n: 3, par: 4, trees: [], cupX: 0, cupZ: 0,
    height: (x, z) => -sx * x + sz * z, grad: () => [-sx, sz], normal: () => { const l = Math.hypot(sx, 1, sz); return [sx / l, 1 / l, -sz / l]; },
    surf: () => 'green',
  };
}
test('putts on a slope: 2 m and 6 m go in, 12 m finishes within 0.6 m', () => {
  for (const sx of [0.015, -0.02]) {
    const W = slopeGreen(sx);
    for (const d of [2, 6, 12]) {
      const ball = { x: 1.2, z: d, lie: 'green' }, a = advise(W, ball, { x: 0, z: 0 }), r = playAdvice(W, a, ball);
      assert.equal(a.club, 'P');
      if (d < 10) assert.ok(r.holed, `${d} m (slope ${sx}): ${fromPin(W, r).toFixed(2)} m away. ${a.text}`);
      else assert.ok(r.holed || fromPin(W, r) < 0.6, `${d} m: ${fromPin(W, r).toFixed(2)} m away`);
      assert.match(a.text, /Putter about \d+%/);
    }
  }
});

test('the read: a straight putt says straight, a putt falling right says right', () => {
  const flat = slopeGreen(0, 0.02), a = advise(flat, { x: 0, z: 6, lie: 'green' }, { x: 0, z: 0 });
  assert.match(a.text, /Straight/); assert.ok(Math.abs(a.aimOff) < 0.02);
  assert.match(a.text, /Plays like \d+ m: it's downhill/); // the ball sits 12 cm above the hole
  // putting towards -z on a green that falls to +x (the player's right): it breaks right, so aim left
  const R = slopeGreen(0.02, 0), b = advise(R, { x: 0, z: 6, lie: 'green' }, { x: 0, z: 0 });
  assert.match(b.text, /Breaks right: aim .*left edge/); assert.ok(b.aimOff < 0);
  const L = slopeGreen(-0.02, 0), c = advise(L, { x: 0, z: 6, lie: 'green' }, { x: 0, z: 0 });
  assert.match(c.text, /Breaks left: aim .*right edge/); assert.ok(c.aimOff > 0);
  // a long one: the pace first, and a simpler read
  const long = advise(R, { x: 0, z: 20, lie: 'green' }, { x: 0, z: 0 });
  assert.match(long.text, /^20 m: get it close\./); assert.match(long.text, /moves .* right/);
});

test('cups at the hole', () => {
  assert.equal(cupsText(0.01), 'straight');
  assert.equal(cupsText(-0.04), 'inside the left edge');
  assert.equal(cupsText(0.08), 'just outside the right edge');
  assert.equal(cupsText(CUP_R + 0.216), '2 cups outside the right edge');
  assert.equal(cupsText(-(CUP_R + 0.108)), '1 cup outside the left edge');
});

test('basic advice: the distance, the club and the swing, without the aim', () => {
  const p = spot(H1, 150), wind = { x: p.r.x * 6, z: p.r.z * 6 }, ball = { x: p.x, z: p.z, lie: 'fairway' };
  const a = advise(H1, ball, wind, { level: 'basic' });
  assert.match(a.text, /^150 m to the pin/); assert.doesNotMatch(a.text, /Aim about/);
  assert.match(advise(H1, ball, wind, { badHole: true }).text, /^(Shake|That one|Deep breath)/);
});

test('a pin tucked by the water: play to the middle of the green, and say so', () => {
  const W = Object.assign(creekHole(), { cupZ: -400, waterAt: (x, z) => z < -402.5 });
  W.surf = (x, z) => (z < -402.5 ? 'water' : Math.hypot(x, z + 390) < 14 ? 'green' : Math.abs(x) < 15 ? 'fairway' : 'rough');
  const ball = { x: 0, z: -250, lie: 'fairway' }, a = advise(W, ball, { x: 0, z: 0 }), r = playAdvice(W, a, ball);
  assert.match(a.text, /tucked by the water: play to the middle of the green/);
  assert.deepEqual([a.target.x, a.target.z], [0, -390]);
  assert.equal(r.surf, 'green'); assert.ok(!r.water);
});
