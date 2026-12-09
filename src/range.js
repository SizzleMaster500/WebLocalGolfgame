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

// The short-game area beside the first bays (G walks you over): a practice green of about 25 x 18 m with
// five holes, a tier and a swale so putts break both ways, a fringe and rough round it, a practice bunker,
// and a strip of fairway in front for chips and pitches up to about 30 m. You hit towards -z, like the bays.
export const SHORT_GAME = {
  x: -44, z: -18, rx: 12.5, rz: 9,                 // the green
  lobes: [0.04, 0.9, 0.03, 3.6, 0.02, 1.7],
  area: { x1: -62, z1: -33, x2: -24, z2: 20 },     // everything that counts as the short-game area
  chip: { x1: -54, z1: -6, x2: -34, z2: 16 },      // the chipping fairway in front of the green
  bunker: { x: -27.6, z: -18.5, r: 3 },            // the practice bunker
  start: { x: -44, z: 8 },                         // where you arrive
  // the holes: numbered 1 to 5, each with its own flag colour
  holes: [
    { n: 1, x: -50, z: -13, color: 0xe8412c },
    { n: 2, x: -38, z: -12.5, color: 0xffd23f },
    { n: 3, x: -44.5, z: -15.6, color: 0x2a7bff },
    { n: 4, x: -49, z: -23.5, color: 0xff8a1f },
    { n: 5, x: -37.5, z: -24, color: 0xb455e0 },
  ],
};
// signed distance to the practice green's edge (negative on the green)
export function sgDist(x, z) {
  const t = SHORT_GAME, dx = x - t.x, dz = z - t.z, a = Math.atan2(dz, dx), L = t.lobes;
  const R = 1 / Math.hypot(Math.cos(a) / t.rx, Math.sin(a) / t.rz);
  return Math.hypot(dx, dz) - R * (1 + L[0] * Math.sin(2 * a + L[1]) + L[2] * Math.sin(3 * a + L[3]) + L[4] * Math.sin(5 * a + L[5]));
}
export const inShortGame = (x, z) => shapeDist(SHORT_GAME.area, x, z) < 0;
// the practice green's contours, as a height above its base: a gentle fall to the front and right,
// an upper tier at the back (an 11 cm step over about 5 m) and a shallow swale across the front
function sgContour(x, z) {
  const dx = x - SHORT_GAME.x, dz = z - SHORT_GAME.z;
  const tierLine = -1.5 + 0.12 * dx;                        // the tier runs a little across the green
  return -0.012 * dz + 0.007 * dx
    + 0.11 * smooth(-2.5, 2.5, tierLine - dz)
    - 0.035 * Math.exp(-((dx - 1.5) ** 2) / 8) * smooth(0, 4, dz);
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

const SG_BASE = baseHeight(SHORT_GAME.x, SHORT_GAME.z) + 0.15;
export function height(x, z) {
  let h = baseHeight(x, z);
  { // the short-game area: a level pad, the chipping fairway rising gently away from the green, the contoured green
    const S = SHORT_GAME, ad = shapeDist(S.area, x, z);
    if (ad < 6) {
      let a = SG_BASE + 0.012 * Math.max(0, z - S.chip.z1) - 0.004 * Math.max(0, S.chip.z1 - z - 12);
      const d = sgDist(x, z);
      if (d < 4) a = lerp(a, SG_BASE + sgContour(x, z), smooth(4, -0.5, d));
      const b = shapeDist(S.bunker, x, z);
      if (b < 2.5) a += 0.25 * smooth(2.5, 0.8, b) - 0.7 * smooth(0.4, -1.3, b); // the bunker's lip, then the dip
      h = lerp(h, a, smooth(6, -3, ad));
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
  if (inShortGame(x, z)) {
    const S = SHORT_GAME;
    if (shapeDist(S.bunker, x, z) < 0) return 'sand';
    const d = sgDist(x, z); if (d < 0) return 'green'; if (d < 1.6) return 'fringe';
    if (shapeDist(S.chip, x, z) < 0) return 'fairway';
    return 'rough';
  }
  if (z > -2.2) return (Math.abs(x) < BAY_COUNT * BAY_SPACING / 2 + 1 && z < 2.2) ? 'mat' : 'rough';
  for (const b of BUNKERS) if (shapeDist(b, x, z) < 0) return 'sand';
  for (const t of TARGETS) { const d = blobDist(t, x, z); if (d < 0) return 'green'; if (d < 1.6) return 'fringe'; }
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
    if (shapeDist(SHORT_GAME.area, x, z) < 5) return;        // and the short-game area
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
    // the short-game area's five holes (the physics holes out in any of them)
    cups: SHORT_GAME.holes.map(h => ({ x: h.x, z: h.z })),
    greenDist: sgDist,
    height, surf, grad, normal,
    // only trees near the field can be hit; physics ignores the far wood
    trees: scenery.trees.filter(t => Math.abs(t.x) < 130 && t.z > -380),
    scenery,
    bounds: { minX: RANGE.minX, maxX: RANGE.maxX, minZ: RANGE.minZ, maxZ: RANGE.maxZ },
    stripeAngle: () => 0,
  };
}
