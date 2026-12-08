// range.js: the driving range as data, plus the height and surface functions the physics uses.
// The bays are in a row along x at z = 0, and you hit towards -z.
import { mulberry32, smooth, lerp, shapeDist } from './physics.js';
import { M_TO_YD } from './units.js';

export const BAY_COUNT = 9;
export const BAY_SPACING = 4.2;
export const bayX = i => (i - (BAY_COUNT - 1) / 2) * BAY_SPACING;  // bay 0..8, bay 4 is the middle
export const MY_BAY = 4;

const yd = v => v / M_TO_YD;

// Target greens: distance (yards), sideways offset (m), radius, flag colour, blob shape
export const TARGETS = [
  { yards: 60,  x: -9,  r: 8,  color: 0xe8412c, name: 'Red' },
  { yards: 100, x: 14,  r: 10, color: 0xffd23f, name: 'Yellow' },
  { yards: 140, x: -16, r: 12, color: 0x2a7bff, name: 'Blue' },
  { yards: 180, x: 10,  r: 13, color: 0xffffff, name: 'White' },
  { yards: 220, x: -6,  r: 15, color: 0xff8a1f, name: 'Orange' },
].map((t, i) => {
  const z = -yd(t.yards);
  const rnd = mulberry32(100 + i);
  // blob: radius varies with angle (sum of a few sines), so greens are not plain circles
  const lobes = [rnd() * 0.16, rnd() * 6.28, rnd() * 0.1, rnd() * 6.28, rnd() * 0.06, rnd() * 6.28];
  return Object.assign(t, { z, lobes, flagX: t.x + (rnd() - 0.5) * t.r * 0.6, flagZ: z + (rnd() - 0.5) * t.r * 0.5 });
});
export function blobDist(t, x, z) {
  const dx = x - t.x, dz = z - t.z, a = Math.atan2(dz, dx), L = t.lobes;
  const r = t.r * (1 + L[0] * Math.sin(2 * a + L[1]) + L[2] * Math.sin(3 * a + L[3]) + L[4] * Math.sin(5 * a + L[5]));
  return Math.hypot(dx, dz) - r;
}

// The practice putting green beside the first bays: walk over to it (G) to roll putts at the cup.
// It is a real, gently sloping green; the putter is only for here (never on the mats).
export const PUTTING_GREEN = { x: -26, z: -16, r: 8.5, cupX: -24.6, cupZ: -17.4, name: 'Putting green',
  lobes: [0.07, 1.3, 0.05, 4.1, 0.03, 2.2] };
export function pgDist(x, z) {
  const t = PUTTING_GREEN, dx = x - t.x, dz = z - t.z, a = Math.atan2(dz, dx), L = t.lobes;
  return Math.hypot(dx, dz) - t.r * (1 + L[0] * Math.sin(2 * a + L[1]) + L[2] * Math.sin(3 * a + L[3]) + L[4] * Math.sin(5 * a + L[5]));
}

// Bunkers beside some targets
export const BUNKERS = [
  { x: -21, z: -yd(140) + 5, r: 4.5 },
  { x: 25, z: -yd(100) - 3, r: 4 },
  { x: 24, z: -yd(180) + 6, r: 5 },
  { x: -23, z: -yd(220) - 8, r: 6 },
  { x: 6, z: -yd(220) + 10, r: 4.5 },
];

// Distance boards (yards, or metres when the unit setting is metres)
export const BOARD_YARDS = [60, 100, 140, 180, 220, 260];
export const BOARD_METRES = [50, 100, 150, 200, 250];

export const RANGE = {
  minX: -125, maxX: 125, minZ: -360, maxZ: 45,
  netX: 72,          // side nets at x = ±72
  endZ: -300,        // far end of the mown field
  matZ: 0,
};

// Half-width of the mown field at depth z (it widens down the range)
export function fieldHalfWidth(z) { return lerp(34, 62, smooth(-5, -220, z)); }

const rnd0 = mulberry32(2024);
const P = [rnd0() * 6.28, rnd0() * 6.28, rnd0() * 6.28, rnd0() * 6.28];

function baseHeight(x, z) {
  // gentle field, rising slowly to the far end; berms behind the nets; hills outside
  let h = 0.35 * Math.sin(x * 0.045 + P[0]) * Math.cos(z * 0.03 + P[1]) + 0.25 * Math.sin((x + z) * 0.02 + P[2]);
  h += 3.5 * smooth(-60, -320, z);                      // slight rise down the range
  const ax = Math.abs(x);
  h += 4 * smooth(RANGE.netX - 4, RANGE.netX + 26, ax);     // berm outside the nets
  h += 8 * smooth(RANGE.netX + 20, 140, ax) * (0.7 + 0.3 * Math.sin(z * 0.04 + P[3]));
  h += 10 * smooth(RANGE.endZ - 5, RANGE.endZ - 70, z);        // hill at the far end
  // behind the hitting area: flat
  h = lerp(h, 0, smooth(-14, -2, z));
  return h;
}

const PG_BASE = baseHeight(PUTTING_GREEN.x, PUTTING_GREEN.z);
export function height(x, z) {
  let h = baseHeight(x, z);
  { // the putting green: flat-ish with a gentle tilt and a soft swale, so putts break
    const d = pgDist(x, z);
    if (d < 4) {
      const g = PUTTING_GREEN, dx = x - g.x, dz = z - g.z;
      const flat = PG_BASE + 0.035 * dx - 0.02 * dz + 0.07 * Math.sin(dx * 0.35) * Math.cos(dz * 0.3);
      h = lerp(h, flat, smooth(4, -0.5, d));
    }
  }
  for (const t of TARGETS) {
    const d = blobDist(t, x, z);
    if (d < 10) h += 0.5 * smooth(9, -1, d) + 0.1 * smooth(0, -3, d) * Math.sin(x * 0.25 + z * 0.2);
  }
  for (const b of BUNKERS) {
    const d = shapeDist(b, x, z);
    if (d < 2.5) h += 0.3 * smooth(2.5, 0.8, d) - 0.8 * smooth(0.4, -1.5, d); // raised lip, then the dip
  }
  return h;
}

export function surf(x, z) {
  if (z > -2.2) return (Math.abs(x) < BAY_COUNT * BAY_SPACING / 2 + 1 && z < 2.2) ? 'mat' : 'rough';
  for (const b of BUNKERS) if (shapeDist(b, x, z) < 0) return 'sand';
  for (const t of TARGETS) { const d = blobDist(t, x, z); if (d < 0) return 'green'; if (d < 1.6) return 'fringe'; }
  { const d = pgDist(x, z); if (d < 0) return 'green'; if (d < 1.6) return 'fringe'; }
  const hw = fieldHalfWidth(z), ax = Math.abs(x);
  if (z > RANGE.endZ && z < -6 && ax < hw) return 'fairway';
  if (ax < RANGE.netX + 14 && z > RANGE.endZ - 40) return 'rough';
  return 'ob';
}

export function grad(x, z) { const e = 0.05; return [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)]; }
export function normal(x, z) { const q = grad(x, z), l = Math.hypot(q[0], 1, q[1]); return [-q[0] / l, 1 / l, -q[1] / l]; }

// Trees, bushes and rocks outside the field. Each tree: {x,z,y,type,s,cr,cy,autumn}
export function placeScenery() {
  const rnd = mulberry32(77), trees = [], bushes = [], rocks = [];
  const add = (x, z, type) => {
    const s = surf(x, z);
    if (s === 'fairway' || s === 'green' || s === 'sand' || s === 'fringe' || s === 'mat') return;
    if (z > -6 && Math.abs(x) < 48 && z < 30) return;        // keep the hitting area clear
    if (Math.abs(x) < RANGE.netX + 3 && z > RANGE.endZ - 4) return; // nothing inside the nets
    const sc = 0.8 + rnd() * 0.6;
    const t = { x, z, y: height(x, z), type, s: sc, autumn: rnd() < 0.12, shade: rnd() };
    // collision canopy for the physics: centre height cy above ground and radius cr
    if (type === 'pine') { t.cy = 5.5 * sc; t.cr = 2.6 * sc; }
    else if (type === 'oak') { t.cy = 5.2 * sc; t.cr = 3.4 * sc; }
    else { t.cy = 5.8 * sc; t.cr = 2.0 * sc; }
    trees.push(t);
  };
  // dense tree lines outside both nets, and a wood at the far end
  for (let z = 30; z > -420; z -= 5 + rnd() * 5) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const x = side * (RANGE.netX + 8 + k * 11 + rnd() * 9);
        const r = rnd();
        add(x, z + rnd() * 4, r < 0.5 ? 'pine' : r < 0.85 ? 'oak' : 'birch');
      }
    }
  }
  for (let x = -RANGE.netX; x <= RANGE.netX; x += 6 + rnd() * 6) {
    for (let k = 0; k < 4; k++) { const r = rnd(); add(x + rnd() * 4, RANGE.endZ - 18 - k * 12 - rnd() * 8, r < 0.55 ? 'pine' : r < 0.85 ? 'oak' : 'birch'); }
  }
  // a few trees behind the bays
  for (let x = -100; x <= 100; x += 9 + rnd() * 8) { if (Math.abs(x) < 52) continue; add(x, 18 + rnd() * 14, rnd() < 0.5 ? 'oak' : 'birch'); }
  for (let x = -50; x <= 50; x += 10 + rnd() * 6) add(x, 30 + rnd() * 10, rnd() < 0.6 ? 'oak' : 'pine');
  // bushes and rocks along the tree lines
  for (let i = 0; i < 260; i++) {
    const side = rnd() < 0.5 ? -1 : 1, z = 20 - rnd() * 330, x = side * (RANGE.netX + 2 + rnd() * 30);
    if (Math.abs(x) < RANGE.netX + 1) continue;
    (rnd() < 0.7 ? bushes : rocks).push({ x, z, y: height(x, z), s: 0.5 + rnd() * 0.9, r: rnd() * 6.28, autumn: rnd() < 0.1 });
  }
  for (let i = 0; i < 50; i++) {
    const x = (rnd() - 0.5) * 130, z = RANGE.endZ - 6 - rnd() * 20;
    (rnd() < 0.6 ? bushes : rocks).push({ x, z, y: height(x, z), s: 0.6 + rnd() * 0.8, r: rnd() * 6.28, autumn: rnd() < 0.15 });
  }
  return { trees, bushes, rocks };
}

// The world object the physics and renderer use.
export function buildRangeWorld() {
  const scenery = placeScenery();
  return {
    kind: 'range',
    cupX: PUTTING_GREEN.cupX, cupZ: PUTTING_GREEN.cupZ, // the practice putting green's hole (the physics holes out only when a ball gets that close)
    height, surf, grad, normal,
    // only trees near the field can be hit; physics ignores the far wood
    trees: scenery.trees.filter(t => Math.abs(t.x) < 130 && t.z > -380),
    scenery,
    bounds: { minX: RANGE.minX, maxX: RANGE.maxX, minZ: RANGE.minZ, maxZ: RANGE.maxZ },
    stripeAngle: () => 0,
  };
}
