// course/statsRec.js: records each player's round for their profile (profiles.js, stats.js): every shot once
// its result shows, every hole as it ends (so a round that's quit still counts for the hole stats), and the
// round when it's finished (with the handicap differential's numbers). On one computer it records everyone;
// online, each computer records only its own player. Tour Match Play matches are also kept (once each, for
// the Tour stats). Nothing here changes the game.
import * as PR from '../profiles.js';
import * as ST from '../stats.js';
import * as RS from './roundState.js';
import { courseOf, courseRate, setupHoles } from './courses.js';
import { roundCounts } from '../handicap.js';
import * as ACH from '../achievements.js';
import * as TM from './teams.js';
import { COURSES } from './courses.js';
import { skinsOf } from './ui.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';

// how far a ball came back towards where it was hit from, after its furthest point (backspin), in m
function spunBack(res) {
  const S = res.samples; if (!S || S.length < 2) return 0;
  const dx = res.end.x - res.start.x, dz = res.end.z - res.start.z, L = Math.hypot(dx, dz) || 1;
  let far = 0; for (const s of S) far = Math.max(far, ((s[1] - res.start.x) * dx + (s[3] - res.start.z) * dz) / L);
  return Math.max(0, far - L);
}

export function installStatsRec(X) {
  const { C, mine, myPlayer } = X;
  const recIds = () => (!C.R ? [] : C.net ? (myPlayer() ? [myPlayer().id] : []) : C.R.players.map((p, i) => i).filter(i => !C.R.players[i].left));
  // the round's record for each player this computer keeps (made, or found again after a reload)
  function rec(pid) {
    const R = C.R; if (!R || R.setup.mode === 'ctp') return null; // the closest-to-the-pin challenge isn't a round
    if (!R.id) R.id = String(Date.now()) + Math.floor(Math.random() * 1e6);
    const all = C.rec || (C.rec = {}), key = `${R.id}:${pid}`;
    if (all[key]) return all[key];
    const rp = R.players[pid], prof = PR.ensureProfile(rp.name, { color: rp.color });
    if (!prof) return null;
    const st = PR.statsOf(prof.id), had = st.rounds.find(r => r.id === R.id);
    const holes = setupHoles(R.setup).length;
    const round = had || { id: R.id, date: Date.now(), course: courseOf(R.setup).id, tee: R.setup.tee, holes, format: R.setup.format || 'individual', mode: R.setup.mode,
      scoring: R.setup.scoring, volt: R.setup.volt || 'off', index: ST.indexOf(st.rounds), complete: false, holeList: [] };
    all[key] = { pid, prof: prof.id, round, shots: (had && st.shots[R.id]) || [] };
    return all[key];
  }
  // a shot's result has shown on this screen (shots.js showResult): record it for its player
  function shotShown(H, p) {
    if (!C.R || !C.world || !H.shot || !mine(p) || (C.net && myPlayer() && p.id !== myPlayer().id)) return;
    const r = rec(p.id); if (!r) return;
    const W = C.world, hs = C.H.hs[p.id], last = [...C.shots].reverse().find(s => s.player === p.name && s.hole === W.n), res = last && last.res;
    if (!res || !hs || !hs.prev) return;
    const cup = { x: W.cupX, z: W.cupZ }, kind = H.shot.kind, prev = hs.prev;
    if (r.shots.some(s => s.no === H.shotNo && s.n === W.n && s.hi === C.R.holeIdx)) return; // (once)
    const after = res.holed ? 'holed' : kind === 'water' ? 'water' : kind === 'ob' ? 'ob' : res.surf === 'path' ? 'rough' : res.surf;
    r.shots.push({ hi: C.R.holeIdx, n: W.n, no: H.shotNo, par: W.par, club: res.club, total: Math.round(res.total || 0), carry: Math.round(res.carry || 0), lie: prev.lie,
      after, from: +Math.hypot(prev.x - cup.x, prev.z - cup.z).toFixed(1), fin: res.holed ? 0 : +Math.hypot(res.end.x - cup.x, res.end.z - cup.z).toFixed(1),
      pen: kind === 'water' || kind === 'ob' ? 1 : 0, side: +ST.sideOf(prev, res.end, cup).toFixed(1), full: res.club !== 'P' && (res.power ?? 1) >= 0.85, charged: !!res.charged,
      trees: (res.treeHits || 0) > 0, person: !!res.personHit, back: +spunBack(res).toFixed(1) });
    PR.putRound(r.prof, r.round, r.shots);
    achieve(r, p.id);
  }
  // a hole has ended (shots.js showHoleEnd): each player's hole, and the round so far
  function holeEnded(last) {
    const R = C.R; if (!R || !C.world) return;
    if (R.setup.mode === 'ctp') { ctpAchieve(last); return; }
    const W = C.world, n = W.n, def = W.def;
    for (const pid of recIds()) {
      const r = rec(pid); if (!r) continue;
      if (r.round.holeList.some(h => h.hi === R.holeIdx)) continue; // (once a hole; replays show the card again)
      const rp = R.players[pid], strokes = rp.card[n], picked = !!rp.picked[n];
      if (strokes == null) continue; // (a Tour hole after the match was decided isn't on the card)
      const shots = r.shots.filter(s => s.hi === R.holeIdx);
      r.round.holeList.push(Object.assign({ hi: R.holeIdx, n, par: def.par, si: def.si, strokes, picked }, ST.holeStats(shots, def.par, strokes, picked)));
      if (last) finish(r);
      ST.roundSummary(r.round, r.round.index);
      PR.putRound(r.prof, r.round, r.shots);
      achieve(r, pid, last);
    }
    ctpAchieve(last);
  }
  // the round is over: finished, with the rating and slope it was played off, who it was against and how it went
  function finish(r) {
    const R = C.R, rate = courseRate(R.setup), base = RS.baseHoleCount(R);
    r.round.complete = r.round.holeList.filter(h => h.hi < base).length >= base;
    r.round.rating = rate.rating; r.round.slope = rate.slope;
    r.round.beers = Math.round(((C.P[r.pid] && C.P[r.pid].beers) || 0) * 2) / 2; r.round.volts = R.players[r.pid].volts || 0;
    r.round.opp = R.players.map((p, i) => ({ name: p.name, score: Object.values(p.card).reduce((a, b) => a + b, 0) })).filter((o, i) => i !== r.pid);
    if (R.match && R.match.over) r.round.won = R.match.over.w === r.pid;
    r.round.counts = roundCounts(Object.assign({}, r.round, { holes: r.round.holes })).ok;
  }
  // Tour Match Play: the match is decided (shots.js, where the head-to-head is counted): keep it for the Tour stats
  function tourMatchOver(R) {
    const M = R.match, over = M && M.over; if (!over) return;
    const res = M.res.filter(x => !x.fun), total = RS.baseHoleCount(R);
    const conceded = R.players.map(() => 0), pressure = R.players.map(() => 0);
    for (const k of Object.keys(C.tourNotes || {})) { const t = C.tourNotes[k]; t.conceded.forEach((v, i) => { conceded[i] += v; }); t.pressure.forEach((v, i) => { pressure[i] += v; }); }
    PR.addTourMatch({ id: R.id || String(Date.now()), date: Date.now(), course: courseOf(R.setup).id, total, names: R.players.map(p => p.name), w: over.w,
      lead: lead(res, over.w, R.players.length), left: over.left || 0, played: res.length, sd: res.some(x => x.sd), res, conceded, pressure });
    for (const pid of recIds()) { const r = rec(pid); if (r) announce(r.prof, pid, ACH.unlock(r.prof, ACH.fromCareer(PR.statsOf(r.prof).rounds, PR.tourMatches(), R.players[pid].name, COURSES.map(c => c.id)))); } // Tour Champion and friends
  }
  // the winner's lead over the next best when it was decided
  function lead(res, w, n) { const wins = new Array(n).fill(0); for (const r of res) if (r.w >= 0) wins[r.w]++; return wins[w] - Math.max(...wins.filter((x, i) => i !== w)); }
  // Tour: after each hole, the putts conceded to each player and the putts holed to win or halve the hole
  function tourHoleNotes() {
    const R = C.R, H = C.H; if (!R || !H || !H.result || R.setup.mode !== 'tour') return;
    const notes = C.tourNotes || (C.tourNotes = {}); if (notes[R.holeIdx]) return;
    const W = C.world, w = H.result.w;
    const lastOf = name => [...C.shots].reverse().find(s => s.player === name && s.hole === W.n);
    notes[R.holeIdx] = { conceded: H.hs.map((h, i) => (h.holed && lastOf(R.players[i].name) && !lastOf(R.players[i].name).res.holed ? 1 : 0)),
      pressure: H.hs.map((h, i) => { const s = lastOf(R.players[i].name); return s && s.res.holed && s.res.club === 'P' && (w === i || w < 0) ? 1 : 0; }) };
  }
  // ---------- achievements (achievements.js): from real play only ----------
  function achieve(r, pid, last) {
    const R = C.R, extra = { ranOver: R.players[pid].ranOver || 0 };
    if (TM.isSkins(R.setup)) extra.skins = skinsOf(R).won[pid] || 0;
    if (last && TM.isTeamFormat(R.setup)) { const holes = setupHoles(R.setup), net = R.hcp ? { player: R.hcp.player, team: R.hcp.team } : null, t = TM.teamOf(R.setup.teams, pid);
      if (R.setup.teamScoring === 'match') { const m = TM.teamMatch(R, holes, net); extra.teamWon = m.decided ? m.winner === t : m.leader === t && m.lead > 0; }
      else { const tt = TM.teamTotals(R, holes, net), best = Math.min(...tt.map(x => x.total)); extra.teamWon = tt[t].total === best && tt.filter(x => x.total === best).length === 1; } }
    let ids = ACH.fromRound(r.round, r.shots, extra);
    if (last) ids = ids.concat(ACH.fromCareer(PR.statsOf(r.prof).rounds, PR.tourMatches(), R.players[pid].name, COURSES.map(c => c.id)));
    announce(r.prof, pid, ACH.unlock(r.prof, ids));
  }
  // closest to the pin within 30 cm: the challenge, or the side contest in a round
  function ctpAchieve() {
    const R = C.R, n = C.world && C.world.n; if (!R || n == null) return;
    for (const pid of recIds()) {
      const rp = R.players[pid], balls = (rp.ctp && rp.ctp[n]) || [], side = R.ctpWin && R.ctpWin[n] && R.ctpWin[n].pid === pid ? R.ctpWin[n].d : null;
      const best = Math.min(...balls.filter(b => b && b.d != null).map(b => b.d), side ?? Infinity);
      const ids = ACH.fromCtp(Number.isFinite(best) ? best : null); if (!ids.length) continue;
      const prof = PR.ensureProfile(rp.name, { color: rp.color }); if (prof) announce(prof.id, pid, ACH.unlock(prof.id, ids));
    }
  }
  // the banner and a sound here; online, the others see a small toast
  function announce(prof, pid, ids) {
    for (const id of ids) {
      const a = ACH.byId(id), name = C.R ? C.R.players[pid].name : '';
      UI.achievementBanner(a, C.net ? '' : name);
      if (C.net && X.send) X.send('ach', { pid, id });
    }
  }
  function achToast(m) { const a = ACH.byId(m.id), rp = C.R && C.R.players[m.pid]; if (a && rp && !(C.P[m.pid] && mine(C.P[m.pid]))) UI.toast(`&#x1F3C6; <b>${UI.esc(rp.name)}</b> unlocked <b>${UI.esc(a.name)}</b>`, 2600); }
  Object.assign(X, { achToast, statsShotShown: shotShown, statsHoleEnded: holeEnded, statsTourMatchOver: tourMatchOver, statsTourHole: tourHoleNotes, statsRec: rec });
}
