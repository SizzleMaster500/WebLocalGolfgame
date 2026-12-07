// physics.js: ball flight, bounce, roll, cup and tree collisions, clubs.
// No rendering code in here, so it can be tested in Node (see tests/physics.test.mjs).
// Units: metres, seconds. The world has +x to the right, +y up, and a hole plays towards -z.
// "yaw" is the aim angle: 0 points down -z, positive turns towards +x.

export const G = 9.81;
export const CUP_R = 0.054;
export const PUTT_MAX = 30;          // a 100% putt rolls about 30 m on a flat green
export const MAX_STROKES = 10;
export const GIMME_D = 1.0;
export const SIM_DT = 1 / 240;
const KD = 0.5 * 1.2 * 0.25 * 0.001432 / 0.0459;   // drag constant (Cd 0.25)
const KLB = 0.5 * 1.2 * 0.001432 / 0.0459;         // lift constant, times Cl
const K_SIDE = 0.0008;                             // sidespin curve strength

// All 15 clubs. A bag holds 14 of them (see bag.js).
// carry: target full-shot carry in metres (the launch speed is calibrated to hit it).
// launch: launch angle in degrees. cl: lift coefficient. curve: how much accuracy error curves the ball.
// accMul: multiplies the accuracy error, so long irons are harder to hit straight.
export const CLUBS = [
  { id: 'D',  name: 'Driver',  short: 'Dr', kind: 'wood',   carry: 230, launch: 13,   cl: 0.15, curve: 1.0,  accMul: 1.0 },
  { id: '3W', name: '3 Wood',  short: '3W', kind: 'wood',   carry: 210, launch: 13.5, cl: 0.16, curve: 0.95, accMul: 1.0 },
  { id: '5W', name: '5 Wood',  short: '5W', kind: 'wood',   carry: 195, launch: 14.5, cl: 0.17, curve: 0.9,  accMul: 0.95 },
  { id: '7W', name: '7 Wood',  short: '7W', kind: 'wood',   carry: 182, launch: 16,   cl: 0.18, curve: 0.88, accMul: 0.9 },
  { id: '3i', name: '3 Iron',  short: '3i', kind: 'iron',   carry: 185, launch: 12.5, cl: 0.17, curve: 0.8,  accMul: 1.35 },
  { id: '4i', name: '4 Iron',  short: '4i', kind: 'iron',   carry: 178, launch: 14,   cl: 0.18, curve: 0.78, accMul: 1.22 },
  { id: '5i', name: '5 Iron',  short: '5i', kind: 'iron',   carry: 170, launch: 16,   cl: 0.18, curve: 0.75, accMul: 1.12 },
  { id: '6i', name: '6 Iron',  short: '6i', kind: 'iron',   carry: 160, launch: 17,   cl: 0.19, curve: 0.7,  accMul: 1.05 },
  { id: '7i', name: '7 Iron',  short: '7i', kind: 'iron',   carry: 148, launch: 19,   cl: 0.2,  curve: 0.65, accMul: 1.0 },
  { id: '8i', name: '8 Iron',  short: '8i', kind: 'iron',   carry: 136, launch: 21,   cl: 0.2,  curve: 0.6,  accMul: 1.0 },
  { id: '9i', name: '9 Iron',  short: '9i', kind: 'iron',   carry: 124, launch: 24,   cl: 0.21, curve: 0.55, accMul: 1.0 },
  { id: 'PW', name: 'P Wedge', short: 'PW', kind: 'wedge',  carry: 110, launch: 27,   cl: 0.22, curve: 0.5,  accMul: 1.0 },
  { id: 'SW', name: 'S Wedge', short: 'SW', kind: 'wedge',  carry: 85,  launch: 32,   cl: 0.22, curve: 0.4,  accMul: 1.0 },
  { id: 'LW', name: 'L Wedge', short: 'LW', kind: 'wedge',  carry: 60,  launch: 38,   cl: 0.22, curve: 0.35, accMul: 1.0 },
  { id: 'P',  name: 'Putter',  short: 'Pt', kind: 'putter', carry: 0,   putter: true,  curve: 0, accMul: 1.0 },
];
export const clubById = id => CLUBS.find(c => c.id === id);

// e: bounce restitution, fi: friction on impact, mu: rolling resistance,
// power: distance multiplier when hitting from this lie, rand: random accuracy error from this lie.
export const SURF = {
  tee:     { name: 'Tee',           e: 0.30, fi: 0.30, mu: 0.20,  power: 1,    rand: 0 },
  fairway: { name: 'Fairway',       e: 0.30, fi: 0.30, mu: 0.20,  power: 1,    rand: 0 },
  fringe:  { name: 'Fringe',        e: 0.26, fi: 0.32, mu: 0.12,  power: 1,    rand: 0 },
  green:   { name: 'Green',         e: 0.22, fi: 0.30, mu: 0.075, power: 1,    rand: 0 }, // slower greens, so a ball stops on gentle slopes
  rough:   { name: 'Rough',         e: 0.16, fi: 0.55, mu: 0.45,  power: 0.85, rand: 0.15 },
  sand:    { name: 'Bunker',        e: 0.04, fi: 0.85, mu: 1.6,   power: 0.7,  rand: 0.2 },
  water:   { name: 'Water',         e: 0,    fi: 1,    mu: 5,     power: 0,    rand: 0 },
  ob:      { name: 'Out of bounds', e: 0.16, fi: 0.55, mu: 0.45,  power: 0.85, rand: 0.15 },
  mat:     { name: 'Practice mat',  e: 0.30, fi: 0.30, mu: 0.20,  power: 1,    rand: 0 },
  path:    { name: 'Cart path',     e: 0.50, fi: 0.12, mu: 0.10,  power: 0.95, rand: 0.05 },
};

// ---------- small maths helpers (shared by terrain code) ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
// Signed distance to a circle {x,z,r} or rectangle {x1,z1,x2,z2}; negative inside.
export function shapeDist(s, x, z) {
  if (s.r !== undefined) return Math.hypot(x - s.x, z - s.z) - s.r;
  const dx = Math.max(s.x1 - x, 0, x - s.x2), dz = Math.max(s.z1 - z, 0, z - s.z2);
  if (dx > 0 || dz > 0) return Math.hypot(dx, dz);
  return -Math.min(x - s.x1, s.x2 - x, z - s.z1, s.z2 - z);
}

// ---------- flight ----------
export function airAccel(vx, vy, vz, t, wind, cl, curve) {
  const rx = vx - wind.x, ry = vy, rz = vz - wind.z, s = Math.hypot(rx, ry, rz);
  let ax = -KD * s * rx, ay = -KD * s * ry - G, az = -KD * s * rz;
  const hm = Math.hypot(rx, rz);
  if (hm > 0.01) {
    const Rx = -rz / hm, Rz = rx / hm, decay = Math.exp(-t / 7), kl = KLB * cl * decay * s;
    ax += kl * (-Rz * ry); ay += kl * (Rz * rx - Rx * rz); az += kl * (Rx * ry);
    const ks = K_SIDE * curve * s * s * decay; ax += ks * Rx; az += ks * Rz;
  }
  return [ax, ay, az];
}
export function flatFlight(v0, club) {
  const la = club.launch * Math.PI / 180, dt = SIM_DT, w = { x: 0, z: 0 };
  let x = 0, y = 0, z = 0, vx = 0, vy = v0 * Math.sin(la), vz = -v0 * Math.cos(la), t = 0, apex = 0;
  while (t < 20) {
    const a = airAccel(vx, vy, vz, t, w, club.cl, 0);
    vx += a[0] * dt; vy += a[1] * dt; vz += a[2] * dt; x += vx * dt; y += vy * dt; z += vz * dt; t += dt;
    if (y > apex) apex = y;
    if (y < 0 && vy < 0) break;
  }
  return { carry: Math.hypot(x, z), apex, t, angle: Math.atan2(-vy, Math.hypot(vx, vz)) * 180 / Math.PI };
}
// Finds each club's launch speed so a full shot on flat ground with no wind carries club.carry.
export function calibrate() {
  for (const c of CLUBS) {
    if (c.putter) continue;
    let lo = 5, hi = 130;
    for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (flatFlight(m, c).carry < c.carry) lo = m; else hi = m; }
    c.v0 = (lo + hi) / 2; c.table = [];
    for (let i = 0; i <= 20; i++) c.table.push(i === 0 ? 0 : flatFlight(c.v0 * i / 20, c).carry);
  }
}
export function carryAt(c, p) {
  if (c.putter) return p * PUTT_MAX;
  p = clamp(p, 0, 1);
  const f = p * 20, i = Math.min(19, Math.floor(f));
  return c.table[i] + (c.table[i + 1] - c.table[i]) * (f - i);
}
export function lieFactor(lie, c) {
  if (c.putter) return 1;
  if (lie === 'sand' && c.kind === 'wedge') return 0.9;
  return (SURF[lie] || SURF.fairway).power;
}

// ---------- collisions ----------
function trunk(b, dx, dz) {
  const hd = Math.hypot(dx, dz);
  if (hd < 0.35 && hd > 1e-6) {
    const nx = dx / hd, nz = dz / hd, vd = b.vx * nx + b.vz * nz;
    if (vd < 0) { b.vx -= 1.5 * vd * nx; b.vz -= 1.5 * vd * nz; b.vx *= 0.6; b.vz *= 0.6; b.treeHits = (b.treeHits || 0) + 1; b.ev = 'tree'; }
  }
}
function treeHit(b, H, rng) {
  for (const t of H.trees) {
    const dx = b.x - t.x, dz = b.z - t.z;
    if (dx > t.cr || dx < -t.cr || dz > t.cr || dz < -t.cr) { if (b.inTree === t) b.inTree = null; continue; }
    const dy = b.y - (t.y + t.cy);
    if (dx * dx + dy * dy + dz * dz < t.cr * t.cr) {
      if (b.inTree !== t) {
        b.inTree = t; b.treeHits = (b.treeHits || 0) + 1; b.ev = 'tree';
        const k = 0.2 + rng() * 0.25, a = (rng() - 0.5) * 2.5, c = Math.cos(a), s = Math.sin(a);
        const vx = b.vx * c - b.vz * s, vz = b.vx * s + b.vz * c; b.vx = vx * k; b.vz = vz * k; b.vy *= k * 0.5;
      }
    } else if (b.inTree === t) b.inTree = null;
    if (b.y < t.y + t.cy) trunk(b, dx, dz);
  }
}
const hasCup = H => H.cupX !== undefined && H.cupX !== null;

function landBall(b, H, shot) {
  const s = H.surf(b.x, b.z);
  if (shot.carry == null) {
    shot.carry = Math.hypot(b.x - shot.sx, b.z - shot.sz); shot.landSurf = s;
    shot.landX = b.x; shot.landZ = b.z; shot.landT = b.t;
  }
  b.ev = 'land'; b.evSurf = s; b.evSpeed = Math.hypot(b.vx, b.vy, b.vz);
  if (s === 'water') { b.mode = 'rest'; b.water = true; b.vx = b.vy = b.vz = 0; b.ev = 'splash'; return; }
  const sf = SURF[s], n = H.normal(b.x, b.z), vn = b.vx * n[0] + b.vy * n[1] + b.vz * n[2];
  if (vn >= 0) { b.y += 0.002; b.ev = null; return; }
  if (hasCup(H) && Math.hypot(b.x - H.cupX, b.z - H.cupZ) < CUP_R * 1.2 && -vn < 9) { b.holed = true; b.mode = 'rest'; b.x = H.cupX; b.z = H.cupZ; b.ev = 'holed'; return; }
  let fi = sf.fi; if (!b.bounces) fi = Math.min(0.92, fi + shot.spin * (s === 'green' ? 1.3 : 1));
  const firm = s === 'green' || s === 'fairway' || s === 'fringe' || s === 'tee';
  // backspin bites: on the first bounce on a firm surface the ball checks up, or even spins back
  const bite = !b.bounces && firm && shot.spinCtl > 0 ? shot.spinCtl * shot.spin * 0.75 : 0;
  const keep = Math.max(-0.1, 1 - fi - bite); // a little spin-back at most, not a boomerang
  const tx = (b.vx - vn * n[0]) * keep, ty = (b.vy - vn * n[1]) * keep, tz = (b.vz - vn * n[2]) * keep, out = -vn * sf.e;
  b.vx = tx + out * n[0]; b.vy = ty + out * n[1]; b.vz = tz + out * n[2];
  // topspin: the ball keeps running after it lands
  if (!b.bounces && shot.spinCtl < 0 && firm) { const k = 1 - shot.spinCtl * 0.35; b.vx *= k; b.vz *= k; }
  b.bounces = (b.bounces || 0) + 1;
  b.y = H.height(b.x, b.z) + 0.002;
  if (out < 1.0 || b.bounces > 8) b.mode = 'roll';
}

// Advances the ball by dt. b.ev is set to an event name ('land','tree','holed','splash','lip') when one happens.
export function stepBall(b, dt, H, shot, wind, rng = Math.random) {
  b.ev = null;
  if (b.mode === 'air') {
    const a = airAccel(b.vx, b.vy, b.vz, b.t, wind, shot.cl, shot.curve);
    b.vx += a[0] * dt; b.vy += a[1] * dt; b.vz += a[2] * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.t += dt;
    if (H.trees && H.trees.length) treeHit(b, H, rng);
    const g = H.height(b.x, b.z); if (b.y <= g) { b.y = g; landBall(b, H, shot); }
  } else if (b.mode === 'roll') {
    const s = H.surf(b.x, b.z);
    if (s === 'water') { b.mode = 'rest'; b.water = true; b.ev = 'splash'; return; }
    const mu = SURF[s].mu, gr = H.grad(b.x, b.z), sp = Math.hypot(b.vx, b.vz), slopeA = G * Math.hypot(gr[0], gr[1]);
    let ax = -G * gr[0], az = -G * gr[1];
    if (sp > 1e-6) { ax -= mu * G * b.vx / sp; az -= mu * G * b.vz / sp; }
    const nvx = b.vx + ax * dt, nvz = b.vz + az * dt;
    if ((sp < 0.02 || nvx * b.vx + nvz * b.vz < 0) && slopeA < mu * G) { b.vx = b.vz = 0; b.mode = 'rest'; b.y = H.height(b.x, b.z); return; }
    b.vx = nvx; b.vz = nvz; b.x += b.vx * dt; b.z += b.vz * dt; b.y = H.height(b.x, b.z); b.t += dt;
    if (H.trees) for (const t of H.trees) { const dx = b.x - t.x, dz = b.z - t.z; if (Math.abs(dx) < 0.4 && Math.abs(dz) < 0.4) trunk(b, dx, dz); }
    if (hasCup(H)) {
      const d = Math.hypot(b.x - H.cupX, b.z - H.cupZ);
      if (d < CUP_R) {
        const v = Math.hypot(b.vx, b.vz);
        if (v < 1.35) { b.holed = true; b.mode = 'rest'; b.x = H.cupX; b.z = H.cupZ; b.ev = 'holed'; return; }
        if (!b.lip) {
          b.lip = true; b.ev = 'lip';
          const a = (rng() - 0.5) * 0.8, c = Math.cos(a), s2 = Math.sin(a), vx = b.vx * c - b.vz * s2, vz = b.vx * s2 + b.vz * c;
          b.vx = vx * 0.75; b.vz = vz * 0.75;
        }
      } else if (d > CUP_R * 1.5) b.lip = false;
    }
  }
  if (b.t > 40 && b.mode !== 'rest') { b.mode = 'rest'; b.vx = b.vy = b.vz = 0; }
}

// Sets the ball moving and returns the shot record. acc is the final accuracy error
// (negative pulls/hooks left, positive pushes/slices right), already including any random error.
// spinCtl: the player's spin choice, -1 (full topspin) .. 0 (normal) .. +1 (full backspin)
export function launchBall(b, club, power, acc, yaw, lie, spinCtl = 0) {
  const sf = SURF[lie] || SURF.fairway;
  const shot = { club: club.id, sx: b.x, sy: b.y, sz: b.z, carry: null, cl: club.cl || 0, curve: 0, spin: 0, spinCtl: 0, power, acc, yaw, lie };
  if (club.putter) {
    const a = SURF.green.mu * G, v = Math.sqrt(2 * a * PUTT_MAX * power), y2 = yaw + acc * 0.05;
    b.vx = v * Math.sin(y2); b.vz = -v * Math.cos(y2); b.vy = 0; b.mode = 'roll';
  } else {
    const pf = lieFactor(lie, club);
    const v0 = club.v0 * power * pf, y2 = yaw + acc * 0.07, la = (club.launch + (lie === 'sand' ? 3 : 0)) * Math.PI / 180;
    shot.curve = acc * club.curve; shot.spin = club.launch / 45 * 0.85 * (lie === 'rough' ? 0.4 : 1);
    if (lie === 'rough') shot.cl *= 0.75;
    // Backspin climbs a little higher and grips on landing (and can zip back); topspin flies lower
    // and runs out. Out of the rough or a bunker you can't put much on it.
    const sc = Math.max(-1, Math.min(1, spinCtl)) * (lie === 'rough' || lie === 'sand' ? 0.35 : 1);
    shot.spinCtl = sc; shot.cl *= 1 + 0.22 * sc; shot.spin *= 1 + 0.45 * sc;
    const vh = v0 * Math.cos(la); b.vx = vh * Math.sin(y2); b.vz = -vh * Math.cos(y2); b.vy = v0 * Math.sin(la); b.mode = 'air';
  }
  b.t = 0; b.bounces = 0; b.water = false; b.holed = false; b.lip = false; b.inTree = null; b.treeHits = 0;
  return shot;
}

// Turns the swing reading into the final accuracy error, adding the random parts:
// overswing, the lie, the club (long irons are harder) and tempo.
// swing = { power, acc, over, tempo } where tempo is backswing time / downswing time.
export function finalAccuracy(swing, club, lie, rng = Math.random) {
  let acc = swing.acc * (club.accMul || 1);
  // Tempo: a smooth downswing (a bit quicker than the backswing) gives a small bonus,
  // a downswing much faster than the backswing ("snatching") adds a little error. Kept subtle.
  const t = swing.tempo;
  if (t !== undefined && !club.putter) {
    if (t >= 1.2 && t <= 4) acc *= 0.85;
    else if (t > 6) acc += (rng() * 2 - 1) * Math.min(0.2, (t - 6) * 0.03);
  }
  if (swing.over) acc += (rng() * 2 - 1) * 0.3;
  acc += (rng() * 2 - 1) * (SURF[lie] || SURF.fairway).rand * (club.putter ? 0.3 : 1);
  return clamp(acc, -1.4, 1.4);
}

// Runs a whole shot to the end and returns the path, so it can be played back (and sent to
// other players online). Samples are [t, x, y, z] every 1/60 s. Events are [t, name, surface, speed].
export function simulateShot(H, start, club, swing, yaw, lie, wind, rng = Math.random) {
  const acc = finalAccuracy(swing, club, lie, rng);
  const b = { x: start.x, y: start.y, z: start.z, mode: 'rest' };
  const shot = launchBall(b, club, swing.power, acc, yaw, lie, swing.spin || 0);
  const samples = [[0, b.x, b.y, b.z]], events = [];
  let apex = b.y, n = 0;
  while (b.mode !== 'rest' && n < 240 * 45) {
    stepBall(b, SIM_DT, H, shot, wind, rng); n++;
    if (b.y > apex && b.mode === 'air') apex = b.y;
    if (b.ev) events.push([+(n * SIM_DT).toFixed(4), b.ev, b.evSurf || null, +(b.evSpeed || 0).toFixed(2)]);
    if (n % 4 === 0 || b.mode === 'rest') samples.push([+(n * SIM_DT).toFixed(4), b.x, b.y, b.z]);
  }
  const surf = b.water ? 'water' : H.surf(b.x, b.z);
  return {
    club: club.id, power: swing.power, acc, yaw, lie,
    samples, events, duration: n * SIM_DT,
    start: { x: start.x, y: start.y, z: start.z },
    end: { x: b.x, y: b.y, z: b.z },
    carry: shot.carry ?? Math.hypot(b.x - start.x, b.z - start.z),
    landT: shot.landT ?? n * SIM_DT, land: shot.landX !== undefined ? { x: shot.landX, z: shot.landZ, surf: shot.landSurf } : null,
    apex: apex - start.y,
    total: Math.hypot(b.x - start.x, b.z - start.z),
    surf, holed: !!b.holed, water: !!b.water, treeHits: b.treeHits || 0,
  };
}

// Position on a recorded path at time t (linear interpolation between samples).
export function samplePath(res, t) {
  const s = res.samples;
  if (t <= 0) return [s[0][1], s[0][2], s[0][3]];
  if (t >= s[s.length - 1][0]) { const e = s[s.length - 1]; return [e[1], e[2], e[3]]; }
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const a = s[lo], b = s[hi], k = (t - a[0]) / (b[0] - a[0] || 1);
  return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
}

// A simple flat test world, used by the tests and by the club calibration readout.
export function flatWorld(surf = 'fairway', extra = {}) {
  return Object.assign({
    trees: [], height: () => 0, surf: () => surf, grad: () => [0, 0], normal: () => [0, 1, 0],
  }, extra);
}

calibrate();
