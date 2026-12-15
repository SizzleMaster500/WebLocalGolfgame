// Tests for career statistics (stats.js) and the saved profiles (profiles.js). Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ST from '../src/stats.js';
import * as PR from '../src/profiles.js';

const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
// a par 4: drive in the fairway, approach on the green, two putts
const par4 = [
  { lie: 'tee', after: 'fairway', from: 380, side: 3, club: 'D', total: 250, carry: 230, full: true, par: 4 },
  { lie: 'fairway', after: 'green', from: 130, club: '9i', total: 122, carry: 118, full: true, par: 4 },
  { lie: 'green', after: 'green', from: 9, par: 4 },
  { lie: 'green', after: 'holed', from: 0.8, par: 4 },
];

test('a hole: fairway, green in regulation, putts, makes', () => {
  const h = ST.holeStats(par4, 4, 4);
  assert.equal(h.fairway, 'hit'); assert.equal(h.gir, true); assert.equal(h.putts, 2); assert.equal(h.upDown, null);
  assert.deepEqual(h.puttList, [{ d: 9, made: false }, { d: 0.8, made: true }]);
});

test('a hole: missed left, up and down from the bunker (a sand save), penalties count towards regulation', () => {
  const shots = [
    { lie: 'tee', after: 'rough', from: 380, side: -12 },
    { lie: 'rough', after: 'sand', from: 160 },
    { lie: 'sand', after: 'green', from: 18 },
    { lie: 'green', after: 'holed', from: 2 },
  ];
  const h = ST.holeStats(shots, 4, 4);
  assert.equal(h.fairway, 'left'); assert.equal(h.gir, false); assert.equal(h.upDown, true); assert.equal(h.sand, true);
  const w = ST.holeStats([{ lie: 'tee', after: 'water', from: 380, pen: 1, side: 5 }, { lie: 'rough', after: 'green', from: 150 }, { lie: 'green', after: 'holed', from: 3 }], 4, 4);
  assert.equal(w.gir, false, 'on in 3 with the penalty'); assert.equal(w.pen, 1); assert.equal(w.fairway, 'right');
});

test('a round: summary, putts, fairways, GIR; career stats from rounds and shots', () => {
  const holeList = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => Object.assign({ n, par: 4, si: n, strokes: n === 3 ? 3 : 4, picked: false }, ST.holeStats(par4, 4, 4)));
  holeList[2].putts = 1;
  const r = ST.roundSummary({ id: 'a', date: 1, course: 'ff', tee: 'middle', holes: 9, format: 'individual', mode: 'casual', complete: true, holeList, rating: 36, slope: 113 });
  assert.equal(r.score, 35); assert.equal(r.toPar, -1); assert.equal(r.putts, 17); assert.equal(r.birdies, 1);
  assert.deepEqual(r.fairways, { hit: 9, of: 9, left: 0, right: 0 }); assert.deepEqual(r.gir, { hit: 9, of: 9 });
  const c = ST.career([r], { a: par4 });
  assert.equal(c.rounds, 1); assert.equal(c.scoringAvg, 70); assert.equal(c.fairwayPct, 100); assert.equal(c.girPct, 100);
  assert.equal(c.driveAvg, 250); assert.equal(c.clubCarry['9i'].avg, 118);
  assert.equal(c.results.birdie, 1); assert.equal(c.results.par, 8);
  assert.equal(c.makeBands[0].made, 9); assert.equal(c.makeBands[4].of, 9, 'the 9 m putts');
});

test('the round list keeps shots for the last 20 rounds only', () => {
  const rounds = Array.from({ length: 25 }, (_, i) => ({ id: 'r' + i })), shots = {};
  rounds.forEach(r => { shots[r.id] = [{}]; });
  ST.trimShots(rounds, shots);
  assert.equal(Object.keys(shots).length, 20); assert.ok(!shots.r0 && shots.r24);
});

test('profiles: made on first use, renamed, deleted; rounds saved; export and import', () => {
  PR.useStorage(mem());
  const p = PR.ensureProfile('Ethan', { color: '#123456' });
  assert.equal(PR.ensureProfile('ethan').id, p.id, 'the same name (any case) is the same profile');
  PR.putRound(p.id, { id: 'x1', date: 5, complete: true, holes: 18 }, [{ club: 'D' }]);
  PR.addTourMatch({ id: 'm1', names: ['Ethan', 'Reed'], w: 0, res: [] });
  const text = PR.exportProfile(p.id);
  assert.ok(PR.renameProfile(p.id, 'Ethan S'));
  assert.equal(PR.renameProfile(PR.ensureProfile('Reed').id, 'ethan s'), false, 'names stay different');
  PR.useStorage(mem()); // another computer
  const q = PR.importProfile(text);
  assert.equal(q.name, 'Ethan'); assert.equal(PR.statsOf(q.id).rounds.length, 1); assert.equal(PR.statsOf(q.id).shots.x1.length, 1);
  assert.equal(PR.tourMatches().length, 1);
  PR.importProfile(text); assert.equal(PR.statsOf(q.id).rounds.length, 1, 'importing twice adds nothing');
  assert.throws(() => PR.importProfile('nonsense'));
  PR.deleteProfile(q.id); assert.equal(PR.profiles().length, 0);
});

test('head-to-head in every format', () => {
  const rounds = [
    { complete: true, mode: 'casual', scoring: 'stroke', score: 80, opp: [{ name: 'Reed', score: 82 }] },
    { complete: true, mode: 'tour', won: false, score: 75, opp: [{ name: 'Reed', score: 74 }] },
    { complete: true, mode: 'casual', scoring: 'stroke', score: 80, opp: [{ name: 'reed', score: 80 }] },
  ];
  assert.deepEqual(ST.headToHead(rounds, 'Reed'), { played: 3, won: 1, lost: 1, halved: 1 });
});
