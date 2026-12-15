// Phase 16 Part D5: is Le Plateau a real test? A robot golfer (tests/lib/robot.mjs: it plays what the caddy
// advises, with a golfer's mistakes) plays 30 rounds of the main course and 30 of Le Plateau from the
// championship tees, with a fixed seed so every run gives the same scores. Le Plateau must cost it at least
// 5 strokes more a round, and no hole may average more than 2.5 over par (hard, not unfair).
// It prints the average on every hole and where the trouble was, and saves a picture of each Le Plateau hole
// from above, with the robot's shots on it, to tests/out/plateau/ (look at them to check the design).
// The rounds are shared out over worker threads (a few minutes on four cores). A slow test: npm run test:slow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { buildHoleWorld } from '../../src/course/hole.js';
import { PLATEAU } from '../../src/course/plateau.js';
import { KUMSAL } from '../../src/course/kumsal.js';
import { encodePNG } from '../lib/png.mjs';

const ROUNDS = 30, SEED = 16016;

// the rounds on one course, in shares of a few rounds each, run side by side
async function rounds(course) {
  const shares = Math.max(1, Math.min(10, availableParallelism())), per = Math.ceil(ROUNDS / shares), jobs = [];
  for (let i = 0, first = 0; first < ROUNDS; i++, first += per) {
    const n = Math.min(per, ROUNDS - first);
    jobs.push(new Promise((ok, fail) => {
      const w = new Worker(new URL('../lib/robotWorker.mjs', import.meta.url), { workerData: { course, rounds: n, seed: SEED + i * 7919, first } });
      w.once('message', ok); w.once('error', fail);
    }));
  }
  const parts = await Promise.all(jobs);
  const per2 = parts[0].per.map((p, i) => {
    const q = { n: p.n, par: p.par, ends: [] };
    for (const k of ['total', 'shots', 'trees', 'sand', 'water', 'ob']) q[k] = parts.reduce((a, r) => a + r.per[i][k], 0);
    for (const r of parts) q.ends.push(...r.per[i].ends);
    q.avg = q.total / ROUNDS;
    return q;
  });
  const totals = parts.flatMap(r => r.totals);
  return { per: per2, totals, avg: totals.reduce((a, b) => a + b, 0) / totals.length };
}

let lpDone = null; // Le Plateau's rounds, kept for the Kumsal Pines test
const pct = (a, b) => (b ? (100 * a / b).toFixed(0) : '0').padStart(3) + '%';
const lines = [], say = t => { lines.push(t); console.log(t); };
function report(name, R) {
  say(`\n${name}: ${R.avg.toFixed(1)} a round over ${ROUNDS} rounds (par ${R.per.reduce((a, p) => a + p.par, 0)}; best ${Math.min(...R.totals)}, worst ${Math.max(...R.totals)})`);
  say(' hole par  average  trees  sand water   OB   (share of the shots, not counting putts)');
  for (const p of R.per) say(`  ${String(p.n).padStart(2)}   ${p.par}   ${p.avg.toFixed(2).padStart(5)}  ${pct(p.trees, p.shots)}  ${pct(p.sand, p.shots)}  ${pct(p.water, p.shots)}  ${pct(p.ob, p.shots)}`);
}

// a hole from above, 1 pixel = 1 m (north up), with where the robot's shots finished
const COL = { fairway: [86, 160, 70], green: [120, 200, 95], fringe: [100, 180, 80], tee: [140, 190, 110], rough: [52, 110, 44], sand: [228, 210, 160], water: [60, 120, 200], path: [170, 170, 165], ob: [150, 70, 70],
  waste: [205, 185, 130], dune: [190, 180, 120], reeds: [90, 120, 70] }; // (the coast: waste, dune grass, reeds)
function picture(W, ends) {
  const b = W.bounds, w = Math.ceil(b.maxX - b.minX), h = Math.ceil(b.maxZ - b.minZ), px = new Uint8Array(w * h * 3);
  const put = (x, z, c) => { const i = Math.floor(x - b.minX), j = Math.floor(z - b.minZ); if (i >= 0 && j >= 0 && i < w && j < h) px.set(c, (j * w + i) * 3); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = b.minX + i + 0.5, z = b.minZ + j + 0.5, sf = W.surf(x, z), c = sf === 'ob' && W.beachAt && W.beachAt(x, z) ? [235, 205, 140] : COL[sf] || [40, 90, 40]; // (the beach: golden sand)
    const shade = 1 + Math.max(-0.25, Math.min(0.25, (W.height(x, z) - W.height(W.green.x, W.green.z)) * 0.015));
    px.set(c.map(v => Math.min(255, v * shade)), (j * w + i) * 3);
  }
  for (const t of W.trees) for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) put(t.x + a, t.z + c, [20, 55, 25]);
  for (const [x, z] of ends) put(x, z, [255, 255, 255]);
  for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) { put(W.cupX + a, W.cupZ + c, [220, 30, 30]); for (const t of Object.values(W.tees)) put(t.x + a, t.z + c, [30, 30, 220]); }
  return encodePNG(w, h, px);
}

test('Le Plateau is a real test: 5 strokes harder than the main course for the robot, no hole unfair', { timeout: 15 * 60 * 1000 }, async () => {
  const [ff, lp] = await Promise.all([rounds('ff'), rounds('lp')]); lpDone = lp;
  report('Main course', ff); report('Le Plateau', lp);
  say(`\nLe Plateau costs the robot ${(lp.avg - ff.avg).toFixed(1)} strokes a round more.`);
  const out = new URL('../out/plateau/', import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('report.txt', out), lines.join('\n') + '\n');
  PLATEAU.forEach((def, i) => writeFileSync(new URL(`hole${String(def.n).padStart(2, '0')}.png`, out), picture(buildHoleWorld(def, { pin: 0 }), lp.per[i].ends)));
  assert.ok(lp.avg - ff.avg >= 5, `Le Plateau only ${(lp.avg - ff.avg).toFixed(1)} strokes harder`);
  for (const p of lp.per) assert.ok(p.avg <= p.par + 2.5, `hole ${p.n} averages ${p.avg.toFixed(2)} (par ${p.par})`);
});

// Phase 18: Kumsal Pines, the hardest course: at least 2 strokes a round more than Le Plateau for the same
// robot, with the course's own sea wind; no hole over par + 2.5, the island 17th not over par + 1.5. A picture
// of every hole (fairways, waste, water, reeds, trees, tees and greens) and of the whole course goes to
// tests/out/kumsal/.
test('Kumsal Pines is the hardest course: 2 strokes harder than Le Plateau, no hole unfair', { timeout: 30 * 60 * 1000 }, async () => {
  const [lp, kp] = await Promise.all([lpDone || rounds('lp'), rounds('kp')]); // (Le Plateau's rounds from the test above)
  lines.length = 0; report('Le Plateau', lp); report('Kumsal Pines (with its sea wind)', kp);
  say(`\nKumsal Pines costs the robot ${(kp.avg - lp.avg).toFixed(1)} strokes a round more than Le Plateau.`);
  const out = new URL('../out/kumsal/', import.meta.url);
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('report.txt', out), lines.join('\n') + '\n');
  const worlds = KUMSAL.map(def => buildHoleWorld(def, { pin: 0 }));
  worlds.forEach((W, i) => writeFileSync(new URL(`hole${String(W.n).padStart(2, '0')}.png`, out), picture(W, kp.per[i].ends)));
  writeFileSync(new URL('course.png', out), coursePicture(worlds));
  assert.ok(kp.avg - lp.avg >= 2, `Kumsal Pines only ${(kp.avg - lp.avg).toFixed(1)} strokes harder than Le Plateau`);
  for (const p of kp.per) assert.ok(p.avg <= p.par + (p.n === 17 ? 1.5 : 2.5), `hole ${p.n} averages ${p.avg.toFixed(2)} (par ${p.par})`);
});
// The whole course on one picture: the holes laid out in a row as the front nine (inland) and the back nine
// (out along the river, back along the beach), each a small top-down map, with the sea along the bottom
function coursePicture(worlds) {
  const cell = 230, w = cell * 9, h = cell * 2 + 60, px = new Uint8Array(w * h * 3).fill(40);
  for (let j = cell * 2; j < h; j++) for (let i = 0; i < w; i++) px.set(j > cell * 2 + 14 ? [40, 150, 190] : [235, 205, 140], (j * w + i) * 3); // the beach and the sea
  worlds.forEach((W, k) => {
    const b = W.bounds, sc = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / (cell - 6), ox = (k % 9) * cell + 3, oy = Math.floor(k / 9) * cell + 3;
    for (let j = 0; j < cell - 6; j++) for (let i = 0; i < cell - 6; i++) {
      const x = b.minX + i * sc, z = b.minZ + j * sc; if (x > b.maxX || z > b.maxZ) continue;
      const sf = W.surf(x, z), c = sf === 'ob' && W.beachAt(x, z) ? [235, 205, 140] : COL[sf] || [40, 90, 40];
      px.set(c, ((oy + j) * w + ox + i) * 3);
    }
    for (const t of W.trees) { const i = Math.floor((t.x - b.minX) / sc), j = Math.floor((t.z - b.minZ) / sc); if (i >= 0 && j >= 0 && i < cell - 6 && j < cell - 6) px.set([20, 55, 25], ((oy + j) * w + ox + i) * 3); }
  });
  return encodePNG(w, h, px);
}
