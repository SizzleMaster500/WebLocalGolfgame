// Le Plateau's ground rules (Phase 16 Part D1): the mountains are scenery, the course is on a plateau.
// Every hole is sampled on a 2 m grid out to 60 m from the middle of the hole, and every rule is checked;
// a failure lists the hole, the rule and where (s: metres along the hole from the middle tee, off: metres
// right of the centre line).
//  - fairways: at most 6% along the hole and 4% across (the bank up to a raised green, within 11.5 m of it,
//    belongs to the green and is held to the short-bank rule below)
//  - greens: at most 3% (the step between two tiers may be a short ramp, at most 25% and 1 m high)
//  - within 60 m of the centre line: at most 15%, or 20% on short banks (under 3 m high)
//    (bunker faces and the banks of ponds and streams are hazards, not ground, and are left out)
//  Slopes are measured over a metre (fairways, greens, tees) or over 4 m (everything else).
//  - tees: a level pad, banks round it at most 25% and 1.5 m high; no drop over 1 m within 5 m of a tee,
//    a green or the cart path
//  - elevated tees: at most 15 m above the landing area, and a gentle fall to it (at most 15 m per 150 m)
//  - hole 12: nothing higher than the tee within 150 m in front of it, except a rise of at most 5%
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLATEAU } from '../src/course/plateau.js';
import { KUMSAL } from '../src/course/kumsal.js';
import { buildHoleWorld, ellipseDist } from '../src/course/hole.js';

const STEP = 2;
// the slope at a point, over a metre
const slope = (W, x, z) => { const e = 0.5; return [(W.height(x + e, z) - W.height(x - e, z)) / (2 * e), (W.height(x, z + e) - W.height(x, z - e)) / (2 * e)]; };
const worlds = PLATEAU.map(def => buildHoleWorld(def, { pin: 0 }));
// Kumsal Pines (Phase 18): the same rules on its flat coastal plain; its dunes (a hazard-like strip by the sea,
// 2-6 m of sand) and the beach beyond them are scenery, not ground: they're checked to stay under 6 m instead
const coastWorlds = KUMSAL.map(def => buildHoleWorld(def, { pin: 0 }));

// everything about one hole's ground: a list of failures [rule, s, off, value]
function check(W) {
  const fails = [], add = (rule, x, z, v) => { const I = W.info(x, z); fails.push(`${rule} at s ${Math.round(I.s)}, off ${Math.round(I.d * I.side)} (${v})`); };
  const b = W.bounds, nx = Math.floor((b.maxX - b.minX) / STEP) + 1, nz = Math.floor((b.maxZ - b.minZ) / STEP) + 1;
  const X = i => b.minX + i * STEP, Z = j => b.minZ + j * STEP;
  const H = new Float64Array(nx * nz), inside = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = X(i), z = Z(j), I = W.info(x, z);
    if (I.d <= 62) { inside[i * nz + j] = 1; H[i * nz + j] = W.height(x, z); }
  }
  const h = (i, j) => H[i * nz + j];
  // hazards: bunker faces (3 m round a bunker) and water banks (4 m round water) aren't "ground"
  const hazard = (x, z) => W.bunkers.some(k => ellipseDist(k, x, z) < 3) || W.ponds.some(p => ellipseDist(p, x, z) < 4)
    || W.creeks.some(c => { for (let k = 0; k < c.pts.length - 1; k++) { const [ax, az] = c.pts[k], [bx, bz] = c.pts[k + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); if (Math.hypot(x - ax - t * dx, z - az - t * dz) < c.w / 2 + 6) return true; } return false; });
  const hazardNear6 = (x, z) => { for (let a = 0; a < 8; a++) if (W.waterAt(x + Math.cos(a * 0.785) * 6, z + Math.sin(a * 0.785) * 6)) return true; return !!W.waterAt(x, z); };
  const teeD = (t, x, z) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = x - t.x, dz = z - t.z, a = dx * c + dz * s, l = dx * -s + dz * c, ex = Math.abs(a) - t.hw, ez = Math.abs(l) - t.hl; return ex > 0 || ez > 0 ? Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) : Math.max(ex, ez); };
  const tees = Object.values(W.tees);
  for (let i = 2; i < nx - 2; i++) for (let j = 2; j < nz - 2; j++) {
    if (!inside[i * nz + j] || !inside[(i - 1) * nz + j] || !inside[(i + 1) * nz + j] || !inside[i * nz + j - 1] || !inside[i * nz + j + 1]) continue;
    const x = X(i), z = Z(j), sf = W.surf(x, z);
    if (sf === 'water' || hazard(x, z)) continue;
    if (sf === 'dune' || (sf === 'ob' && W.beachAt && W.beachAt(x, z))) { if (h(i, j) - W.height(W.pointOn(Math.max(0, W.info(x, z).s)).x, W.pointOn(Math.max(0, W.info(x, z).s)).z) > 6.5) add('a dune over 6 m', x, z, h(i, j).toFixed(1) + ' m'); continue; }
    const gx = (h(i + 1, j) - h(i - 1, j)) / (2 * STEP), gz = (h(i, j + 1) - h(i, j - 1)) / (2 * STEP), g = Math.hypot(gx, gz);
    const td = Math.min(...tees.map(t => teeD(t, x, z))), gd = W.greenDist(x, z);
    if (sf === 'fairway' && gd > 11.5) { // (the bank up to a raised green is the green's, under the short-bank rule)
      const [ex, ez] = slope(W, x, z), q = W.pointOn(W.info(x, z).s), along = Math.abs(ex * q.dx + ez * q.dz), across = Math.abs(ex * q.dz - ez * q.dx);
      if (along > 0.06) add('fairway steeper than 6% along', x, z, (along * 100).toFixed(1) + '%');
      if (across > 0.04) add('fairway steeper than 4% across', x, z, (across * 100).toFixed(1) + '%');
    }
    if (gd < -0.5) {
      const [ex, ez] = slope(W, x, z), s = Math.hypot(ex, ez);
      if (s > 0.03 && !(W.greenRamp(x, z) && s <= 0.25)) add('green steeper than 3%', x, z, (s * 100).toFixed(1) + '%');
      continue;
    }
    if (td < -0.6) { const [ex, ez] = slope(W, x, z); if (Math.hypot(ex, ez) > 0.005) add('tee not level', x, z, (Math.hypot(ex, ez) * 100).toFixed(1) + '%'); continue; }
    if (td < 5) {
      if (g > 0.25) add('tee bank steeper than 25%', x, z, (g * 100).toFixed(0) + '%');
      const t = tees.reduce((a, t) => (teeD(t, x, z) < teeD(a, x, z) ? t : a));
      if (Math.abs(h(i, j) - t.y) > 1.5) add('tee bank higher than 1.5 m', x, z, Math.abs(h(i, j) - t.y).toFixed(2) + ' m');
      if (td > 0.5 && Math.abs(h(i, j) - t.y) > 1) add('a drop over 1 m within 5 m of a tee', x, z, Math.abs(h(i, j) - t.y).toFixed(2) + ' m');
      continue;
    }
    if (gd > 0 && gd < 5) {
      // the green's edge nearest this point
      let ex = x, ez = z; for (let k = 0; k < 12 && W.greenDist(ex, ez) > 0.05; k++) { const d = W.greenDist(ex, ez), l = Math.hypot(W.green.x - ex, W.green.z - ez) || 1; ex += (W.green.x - ex) / l * d; ez += (W.green.z - ez) / l * d; }
      const drop = Math.abs(W.height(ex, ez) - h(i, j));
      if (drop > 1) add('a drop over 1 m within 5 m of the green', x, z, drop.toFixed(2) + ' m');
    }
    if (W.pathDist(x, z) < 5 && W.pathDist(x, z) > 1.3) {
      // the path's nearest point: look round for it
      let best = 1e9, py = 0; for (let a = 0; a < 16; a++) for (const r of [1, 2, 3, 4, 5]) { const px = x + Math.cos(a * Math.PI / 8) * r, pz = z + Math.sin(a * Math.PI / 8) * r, d = W.pathDist(px, pz); if (d < best) { best = d; py = W.height(px, pz); } }
      if (best < 1.3 && !hazardNear6(x, z) && Math.abs(py - h(i, j)) > 1) add('a drop over 1 m within 5 m of the cart path', x, z, Math.abs(py - h(i, j)).toFixed(2) + ' m');
    }
    if (g > 0.15) {
      let lo = 1e9, hi = -1e9; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { if (!inside[(i + a) * nz + j + c]) continue; const v = h(i + a, j + c); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (g > 0.2 || hi - lo >= 3) add(g > 0.2 ? 'steeper than 20% within 60 m' : 'steeper than 15% within 60 m (not a short bank)', x, z, (g * 100).toFixed(0) + '%');
    }
  }
  // elevated tees: at most 15 m above where the drives land (the green on a par 3), falling gently to it
  for (const t of tees) {
    const land = W.par === 3 ? { x: W.green.x, z: W.green.z } : W.pointOn(Math.min(W.L - 20, t.s + 240));
    const drop = t.y - W.height(land.x, land.z), dist = Math.hypot(land.x - t.x, land.z - t.z);
    if (drop > 15) add(`${t.name} tee more than 15 m above the landing area`, t.x, t.z, drop.toFixed(1) + ' m');
    if (drop > 3 && drop / dist > 0.1) add(`${t.name} tee: the fall to the landing area is steeper than 15 m per 150 m`, t.x, t.z, `${drop.toFixed(1)} m over ${dist.toFixed(0)} m`);
  }
  // hole 12: nothing in front of the tees higher than them (a rise of 5% at most)
  if (W.n === 12 && W.theme === 'alpine') for (const t of tees) {
    for (let s = t.s + 8; s <= t.s + 150; s += 2) for (let off = -30; off <= 30; off += 3) {
      const q = W.pointOn(Math.max(0, s)), ex = s < 0 ? s : 0, x = q.x + q.dx * ex - q.dz * off, z = q.z + q.dz * ex + q.dx * off;
      if (W.waterAt(x, z) || hazard(x, z)) continue;
      const rise = W.height(x, z) - t.y, d = Math.hypot(x - t.x, z - t.z);
      if (rise > 0.3 && rise > 0.05 * d) { add(`ground in front of the ${t.name} tee higher than it`, x, z, `+${rise.toFixed(1)} m at ${d.toFixed(0)} m`); s = 1e9; break; }
    }
  }
  return fails;
}

for (const [course, list] of [['Le Plateau', worlds], ['Kumsal Pines', coastWorlds]]) for (const W of list) {
  test(`${course} hole ${W.n} (${W.name}): the ground rules`, () => {
    const f = check(W);
    // list each failure once per rule and 10 m square, so a long one is readable
    const seen = new Set(), list = f.filter(m => { const k = m.replace(/at s (-?\d+), off (-?\d+)/, (_, a, b) => `${Math.round(a / 10)},${Math.round(b / 10)}`).replace(/\(.*\)/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
    assert.equal(f.length, 0, `hole ${W.n}: ${f.length} points break the rules:\n  ${list.slice(0, 40).join('\n  ')}`);
  });
}
