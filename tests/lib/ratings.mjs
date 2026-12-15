// Course rating and slope for every course and tee, from the robot golfer (npm run ratings, a few minutes).
// A "good" robot (small mistakes: about a scratch golfer) and an "average" robot (bigger ones: about a bogey
// golfer) each play rounds from every tee. As in the World Handicap System:
//   course rating = the good robot's average score
//   slope         = 5.381 x (average robot's score - course rating) on 18 holes (113 is an average course),
//                   from 55 to 155
// It prints the table to paste into src/course/courses.js (each course's `ratings`), so the game never
// needs to run this.
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { COURSES } from '../../src/course/courses.js';

const ROUNDS = +(process.env.ROUNDS || 12), SEED = 17017;
export const SKILL = {
  good: { aim: 3 * Math.PI / 180, dist: 0.045, putt: 0.9 },     // about level par from the main course's back tees
  average: { aim: 8 * Math.PI / 180, dist: 0.12, putt: 1.8 },     // about 20 more: a bogey golfer
};
const run = (course, tee, skill, rounds, seed, first) => new Promise((ok, fail) => {
  const w = new Worker(new URL('./robotWorker.mjs', import.meta.url), { workerData: { course, rounds, seed, first, tee, skill } });
  w.once('message', ok); w.once('error', fail);
});
async function average(course, tee, skill) {
  const shares = Math.max(1, Math.min(4, availableParallelism())), per = Math.ceil(ROUNDS / shares), jobs = [];
  for (let i = 0, first = 0; first < ROUNDS; i++, first += per) jobs.push(run(course, tee, skill, Math.min(per, ROUNDS - first), SEED + i * 101, first));
  const t = (await Promise.all(jobs)).flatMap(r => r.totals);
  return t.reduce((a, b) => a + b, 0) / t.length;
}
const out = {};
for (const c of COURSES.filter(c => !process.env.COURSE || c.id === process.env.COURSE)) { // (COURSE=lp: just one)
  out[c.id] = {};
  const nine = c.holes.length < 18, k = nine ? 2 : 1; // a nine-hole course: its own (nine-hole) rating; the slope on the 18-hole scale
  const tees = Object.keys(c.teeNames), raw = [], goods = [];
  for (const tee of tees) {
    const good = await average(c.id, tee, SKILL.good), avg = await average(c.id, tee, SKILL.average);
    raw.push(5.381 * (avg - good) * k);
    goods.push(good); out[c.id][tee] = {};
    console.log(`${c.id} ${tee.padEnd(13)} par ${c.par}  good ${good.toFixed(1)}  average ${avg.toFixed(1)}  slope (raw) ${(5.381 * (avg - good) * k).toFixed(0)}`);
  }
  // the robot is a little noisy: longer tees never play easier than shorter ones, so the ratings and the
  // slopes are made to rise with the tees (pooling neighbours that don't); the slopes are then clamped 55-155
  const rising = vals => {
    const pooled = vals.map(v => [v, 1]);
    for (let i = 1; i < pooled.length; i++) { let j = i; while (j > 0 && pooled[j - 1][0] / pooled[j - 1][1] > pooled[j][0] / pooled[j][1]) { pooled[j - 1] = [pooled[j - 1][0] + pooled[j][0], pooled[j - 1][1] + pooled[j][1]]; pooled.splice(j, 1); j--; i--; } }
    return pooled.flatMap(([sum, n]) => Array(n).fill(sum / n));
  };
  const smooth = rising(raw), rate = rising(goods);
  tees.forEach((tee, i) => { out[c.id][tee] = { rating: +rate[i].toFixed(1), slope: Math.max(55, Math.min(155, Math.round(smooth[i]))) }; });
  console.log(`${c.id} slopes`, tees.map(t => `${t} ${out[c.id][t].rating} / ${out[c.id][t].slope}`).join(', '));
}
console.log(JSON.stringify(out));
