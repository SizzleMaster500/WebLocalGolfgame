// roundState.js: the rules of a round, kept apart from drawing.
//
// One object, the hole state H, says everything about the game in progress: the hole, whose turn
// it is, the phase, every player's ball, lie and strokes, and a sequence number (seq) that goes up
// on every change. Together with the round R (setup, scorecards, players) it's the whole game.
//
// Online, only the host changes it, with the functions below, and sends all of it to everyone
// after each change ("state"). Guests never change it: they show the newest state they have.
// Nothing here waits for animations or the render loop: the host moves the game on with timers
// ("has enough time passed since the shot?"), so it keeps going even when its tab is hidden.
//
// Times (now, H.until) are milliseconds from Date.now(), passed in so the tests can control them.
import { newSeats } from './carts.js';
import { ballOf, sideLeader } from './ctp.js';
import { teeOrder, nextToPlay, isGimme, strokeLimit, waterDrop, isOutOfBounds, cartPathRelief, structureRelief, unplayableDrop, scoreName, tourMatch, holeWinner, crowdReaction, puttTracking } from './rules.js';
import * as TM from './teams.js';

export const PHASES = ['teeing', 'playing', 'shotInFlight', 'pick', 'holeEnd', 'roundEnd']; // pick: a scramble team picks its ball
export const PICK_MS = 30000;      // a scramble team has 30 s to pick a different ball (then the suggestion is used)
export const RESULT_PAUSE = 1500;   // ms after the ball stops, to read the result
// Nobody is rushed: there's never a time limit on a shot, and the next hole waits until everyone
// who's actually there has pressed "Next hole". Only the host can turn on an auto-advance.
export const READY_PAUSE = 3000;   // ms after everyone is ready, with a short "Next hole..." banner
export const IDLE_AFTER = 60000;   // ms with the game's tab hidden before a player stops holding the group up
export const AUTO_NEXT = { off: 0, '60': 60000, '120': 120000 }; // the host's "Auto next hole" setting

const copyHs = h => Object.assign({}, h, h.prev ? { prev: Object.assign({}, h.prev) } : {});
const bump = H => { H.seq++; return H; };

// A fresh hole. R: the round ({ setup, holeIdx, order, lastScores, players }), W: the hole world.
export function newHole(R, W, { seq = 0, wind = { x: 0, z: 0 }, now = 0 } = {}) {
  const tee = W.tees[R.setup.tee];
  const H = {
    seq, holeIdx: R.holeIdx, n: W.n, phase: 'teeing', cur: -1, turnNo: 0, shotNo: 0,
    order: teeOrder(R.order, R.lastScores), wind,
    hs: R.players.map(rp => (rp.left
      ? { strokes: strokeLimit(W.par, true), bx: tee.x, bz: tee.z, lie: 'tee', teedOff: true, done: true, picked: true }
      : sdOut(R, rp) ? { strokes: 0, bx: tee.x, bz: tee.z, lie: 'tee', teedOff: true, done: true, picked: true, conceded: true, out: true }
      : Object.assign({ strokes: 0, bx: tee.x, bz: tee.z, lie: 'tee', teedOff: false, done: false, picked: false }, isCtp(R) ? { balls: [] } : {}))),
    shot: null, until: 0, msg: '', msgNo: 0, mull: null, ready: {}, holeEndAt: 0, emote: null,
    carts: newSeats(R.players.length), parked: {}, // who sits in which cart, and where carts nobody drives were left (carts.js)
  };
  if (TM.isTeamFormat(R.setup)) H.teams = R.setup.teams.map(T => ({ strokes: 0, done: false, inRound: false, hit: {}, res: {}, spot: null, from: null,
    next: TM.altTeer(T.members.filter(pid => !R.players[pid].left).length ? T.members.filter(pid => !R.players[pid].left) : T.members, R.holeIdx) }));
  H.pick = null;
  nextTurn(H, R, W, now);
  return bump(H);
}

// Tour Match Play with more than two players: in sudden death only the players tied for the lead play on
const sdOut = (R, rp) => isSuddenDeath(R) && R.match && R.match.sdPlayers && !R.match.sdPlayers.includes(R.players.indexOf(rp));

// Is this player away (disconnected)? Their turn is skipped until they're back.
const away = (R, pid) => !!(R.players[pid] && R.players[pid].away);

// Whose turn: everyone tees off in order, then furthest from the hole. Players who are away are
// skipped while anyone else can play; when nobody else can, the hole waits for them (holeEnd()
// gives them the stroke limit if the hole has to end without them).
export function nextTurn(H, R, W, now = 0) {
  if (isCtp(R)) return ctpNextTurn(H, R, W, now);
  if (R.setup.format === 'scramble' && H.teams) return scrambleNextTurn(H, R, W, now);
  if (R.setup.format === 'alternate' && H.teams) return altNextTurn(H, R, W, now);
  const all = H.hs.map((h, id) => ({ id, done: h.done, teedOff: h.teedOff, x: h.bx, z: h.bz }));
  const here = all.filter(p => !away(R, p.id));
  const id = nextToPlay(here, H.order, { x: W.cupX, z: W.cupZ });
  if (id == null) {
    if (all.some(p => !p.done)) { H.cur = -1; H.phase = 'playing'; return H; } // only absent players left: wait for them
    return endHole(H, R, W, now);
  }
  H.cur = id; H.turnNo++; H.phase = H.hs[id].teedOff ? 'playing' : 'teeing'; H.shot = null;
  return H;
}

// A shot. res is the finished simulation (physics.js simulateShot): where it ended, water, out of
// bounds, holed. The rules are applied straight away from it; the turn moves on at H.until.
// Returns false (and changes nothing) if it isn't that player's turn.
export function applyShot(H, R, W, pid, res, now = 0, { local = false } = {}) {
  if (pid !== H.cur || (H.phase !== 'playing' && H.phase !== 'teeing')) return false;
  if (isCtp(R)) return ctpShot(H, R, W, pid, res, now, local);
  const hs = H.hs[pid], def = W.def || { par: W.par };
  const teeShot = !hs.teedOff;
  // a tee shot can be taken again (a mulligan): remember how things were before it
  H.mull = !hs.teedOff ? { pid, hs: copyHs(hs) } : (H.mull && H.mull.pid === pid ? null : H.mull);
  hs.prev = { x: res.start.x, z: res.start.z, lie: hs.lie }; // for stroke and distance
  hs.strokes += 1; hs.teedOff = true;
  const name = R.players[pid].name;
  let msg = '', pen = 0, kind = 'ok';
  if (res.holed) {
    hs.done = true; hs.holed = true; hs.bx = W.cupX; hs.bz = W.cupZ; hs.lie = 'green';
    msg = `<b>${scoreName(hs.strokes, def.par)}</b> ${name} holes out in ${hs.strokes}.`; kind = hs.strokes <= def.par - 1 ? 'birdie' : 'holed';
  } else if (res.water) {
    pen = 1; const d = waterDrop(W, res); hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie;
    msg = 'Splash! <b>One-stroke penalty</b>: drop where it went in.'; kind = 'water';
  } else if (isOutOfBounds(res)) {
    pen = 1; hs.bx = hs.prev.x; hs.bz = hs.prev.z; hs.lie = hs.prev.lie;
    msg = '<b>Out of bounds</b>: stroke and distance. Play again from where you were.'; kind = 'ob';
  } else {
    hs.bx = res.end.x; hs.bz = res.end.z; hs.lie = res.surf;
    if (hs.lie === 'path') { // free relief from the cart path
      const d = cartPathRelief(W, { x: hs.bx, z: hs.bz }, { x: W.cupX, z: W.cupZ });
      if (d) { hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie; msg = '<b>Free relief</b> from the cart path: dropped beside it, no nearer the hole.'; }
    }
    if (W.structures) { // Tour Match Play: under or against a grandstand, the tent, a TV tower or the booth
      const d = structureRelief(W, { x: hs.bx, z: hs.bz }, { x: W.cupX, z: W.cupZ }, W.structures);
      if (d) { hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie; msg = `<b>Free drop: ${d.name}</b>. Dropped a club length outside it, no nearer the hole.`; }
    }
  }
  hs.strokes += pen;
  // the side contest (closest to the pin on the chosen par 3s): a tee shot that finishes on the green
  let ctpNew = false;
  if (teeShot && sideCtpOn(R, W)) {
    const all = R.ctpWin || (R.ctpWin = {}), cur = all[W.n] || null, lead = sideLeader(cur, pid, ballOf(res, W));
    if (lead !== cur) { all[W.n] = Object.assign(lead, { shot: H.shotNo + 1, prev: cur }); ctpNew = true; }
  }
  const cupD = Math.hypot(hs.bx - W.cupX, hs.bz - W.cupZ);
  if (!hs.done && hs.lie === 'green' && isGimme(cupD, R.setup.gimmes)) { hs.strokes += 1; hs.done = true; msg = `Gimme! <b>${name}</b> is in for ${hs.strokes} (${scoreName(hs.strokes, def.par).toLowerCase()}).`; }
  const lim = strokeLimit(def.par, R.setup.maxDouble);
  if (!hs.done && hs.strokes >= lim) { hs.strokes = lim; hs.done = true; hs.picked = true; msg = `${name} picks up at double par (${lim}).`; }
  if (isTour(R)) { const m = settleMatchHole(H, R); if (m) msg = msg ? msg + ' ' + m : m; }
  if (H.teams) teamAfterShot(H, R, W, pid, kind);
  if (!hs.done && !msg) msg = `@dist:${cupD.toFixed(1)}`; // the screen writes the distance in the player's units
  // the pause: the flight, then a moment to read the result (longer when a mulligan is on offer).
  // On one computer (local) the shooter's own replay ends the pause instead (see resolveShot).
  const mullOffer = H.mull && H.mull.pid === pid && mulligansLeft(R, W, pid) > 0;
  const pause = RESULT_PAUSE + (hs.done ? 1300 : 0) + (mullOffer ? 1700 : 0);
  H.phase = 'shotInFlight';
  H.shotNo++; H.shot = { pid, no: H.shotNo, kind, pause, res: flight(res) }; // (with the flight, so a screen can replay it from the state alone)
  if (teeShot && res.holed) H.shot.ace = true; // a hole-in-one: the big celebration
  if (ctpNew) H.shot.ctp = true;              // the new leader of the closest-to-the-pin contest
  if (H.mull && H.mull.pid === pid) H.mull.no = H.shotNo;
  if (isTour(R)) { // the gallery's reaction, worked out once by the host so every screen hears the same
    const p0 = hs.prev, startCup = Math.hypot(p0.x - W.cupX, p0.z - W.cupZ);
    H.shot.react = crowdReaction({ holed: !!res.holed, water: kind === 'water', ob: kind === 'ob', strokes: hs.strokes, par: def.par,
      startLie: p0.lie, startCup, endCup: Math.hypot(res.end.x - W.cupX, res.end.z - W.cupZ), endSurf: res.surf, total: res.total || 0,
      teeShot: p0.lie === 'tee', lip: (res.events || []).some(e => e[1] === 'lip'), greenDist: W.greenDist ? W.greenDist(res.end.x, res.end.z) : null,
      landCup: res.land ? Math.hypot(res.land.x - W.cupX, res.land.z - W.cupZ) : null, landSurf: res.land ? res.land.surf : null,
      clearsWater: clearsWater(W, res), tracked: p0.lie === 'green' && !!res.samples && puttTracking(res.samples, W.cupX, W.cupZ) >= 0 });
    H.shot.big = { carry: Math.round(res.total || 0), endCup: +Math.hypot(hs.bx - W.cupX, hs.bz - W.cupZ).toFixed(1), startCup: +startCup.toFixed(1), lie: p0.lie, surf: res.surf };
  }
  H.until = local ? Infinity : now + Math.round((res.duration || 0) * 1000) + pause;
  H.msg = msg; H.msgNo = H.shotNo;
  return bump(H);
}

// What a replay needs of a shot (the path and the events), for the state
const flight = res => (res && res.samples ? Object.assign({}, res) : null);
// A shot that only just carried water: water within the last 12 m before where it first landed
function clearsWater(W, res) {
  if (!res.land || !W.waterAt || res.water) return false;
  const dx = res.land.x - res.start.x, dz = res.land.z - res.start.z, l = Math.hypot(dx, dz) || 1;
  for (let k = 1; k <= 12; k++) if (W.waterAt(res.land.x - dx / l * k, res.land.z - dz / l * k)) return true;
  return false;
}

// The pause after a shot is over: next player (or the end of the hole).
export function resolveShot(H, R, W, now = 0) {
  if (H.phase !== 'shotInFlight') return false;
  if (H.shot) delete H.shot.res; // the flight's been seen by now: no need to keep sending it
  H.until = 0; nextTurn(H, R, W, now);
  return bump(H);
}

// Mulligans: one per nine, unlimited, or none (R.setup.mulligans)
export function mulligansLeft(R, W, pid) {
  const m = R.setup.mulligans || 'off'; if (m === 'off' || R.setup.format === 'scramble') return 0; if (m === 'any') return Infinity;
  const used = R.players[pid].mulligans || {}, nine = W.n <= 9 ? 'out' : 'in';
  return used[nine] ? 0 : 1;
}
// Take the tee shot again, no penalty. Allowed until that player hits again.
export function applyMulligan(H, R, W, pid, now = 0) {
  const M = H.mull; if (!M || M.pid !== pid || H.phase === 'holeEnd' || H.phase === 'roundEnd') return false;
  if (mulligansLeft(R, W, pid) <= 0) return false;
  const rp = R.players[pid], nine = W.n <= 9 ? 'out' : 'in';
  rp.mulligans = rp.mulligans || {}; rp.mulligans[nine] = (rp.mulligans[nine] || 0) + 1;
  const cw = R.ctpWin && R.ctpWin[W.n]; if (cw && cw.pid === pid && cw.shot === M.no) R.ctpWin[W.n] = cw.prev || undefined; // the shot taken again doesn't count
  H.hs[pid] = copyHs(M.hs); H.mull = null;
  if (H.teams && R.setup.format === 'alternate') { const t = TM.teamOf(R.setup.teams, pid); mirror(H, R, t, pid); H.teams[t].next = pid; }
  H.cur = pid; H.turnNo++; H.phase = 'teeing'; H.shot = null; H.until = 0;
  H.msg = `<b>Mulligan!</b> ${rp.name} hits again from the tee, no penalty.`; H.msgNo = H.shotNo + 0.5;
  return bump(H);
}
// Unplayable: one-stroke penalty, drop within two club lengths. Only on your turn, before you hit.
export function applyUnplayable(H, R, W, pid, now = 0) {
  if (pid !== H.cur || (H.phase !== 'playing' && H.phase !== 'teeing')) return false;
  const hs = H.hs[pid]; if (hs.done || (hs.lie === 'tee' && !hs.teedOff)) return false;
  const d = unplayableDrop(W, { x: hs.bx, z: hs.bz }, { x: W.cupX, z: W.cupZ }, hs.lie === 'sand' ? 'sand' : null);
  if (!d) return false;
  hs.strokes += 1; hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie;
  if (H.teams && R.setup.format === 'alternate') mirror(H, R, TM.teamOf(R.setup.teams, pid), pid);
  H.turnNo++; // the same player plays again, from the drop
  H.msg = `Unplayable: <b>one-stroke penalty</b>. Dropped within two club lengths (${d.lie}).`; H.msgNo = H.shotNo + 0.25;
  return bump(H);
}

// The hole is over: scores onto the cards. Anyone who hasn't finished (left, or away) gets the stroke limit.
export function endHole(H, R, W, now = 0) {
  if (isTour(R) && H.hs.length >= 2) return endMatchHole(H, R, W, now);
  if (isCtp(R)) return ctpEndHole(H, R, W, now);
  const n = W.n;
  if (H.teams) teamEndHole(H, R, W);
  R.lastScores = {};
  H.hs.forEach((h, id) => {
    if (!h.done) { h.done = true; h.picked = true; h.strokes = Math.max(h.strokes, strokeLimit(W.par, true)); }
    R.players[id].card[n] = h.strokes; if (h.picked) R.players[id].picked[n] = true; R.lastScores[id] = h.strokes;
  });
  if (H.teams) { // the team's score on the hole (one ball: the team score; best ball: the best of the team)
    const tc = R.teamCards || (R.teamCards = R.setup.teams.map(() => ({})));
    R.setup.teams.forEach((T, t) => { tc[t][n] = TM.oneScore(R.setup) ? H.hs[T.members[0]].strokes : TM.bestOf(T.members.map(pid => H.hs[pid].strokes), T.members.map(pid => !!H.hs[pid].picked)); });
  }
  R.order = H.order.slice();
  H.cur = -1; H.shot = null; H.until = 0; H.mull = null; H.ready = {}; H.holeEndAt = now; H.readyAt = 0; H.pick = null;
  H.phase = R.holeIdx + 1 >= holeCount(R) ? 'roundEnd' : 'holeEnd';
  return H;
}
export const baseHoleCount = R => (R.setup.holeNums ? R.setup.holeNums.length : { full: 18, front: 9, back: 9 }[R.setup.holes] || 18);
// with Tour Match Play's sudden-death holes added on
export const holeCount = R => baseHoleCount(R) + ((R.match && R.match.sd) || 0);

// ---------- Tour Match Play (two to five players; with more than two, the outright best score wins a hole) ----------
export const isTour = R => !!(R && R.setup && R.setup.mode === 'tour');
const HOLE_SEQ = { full: Array.from({ length: 18 }, (_, i) => i + 1), front: Array.from({ length: 9 }, (_, i) => i + 1), back: Array.from({ length: 9 }, (_, i) => i + 10) };
export const holeSeq = R => R.setup.holeNums || HOLE_SEQ[R.setup.holes] || HOLE_SEQ.full;
// The hole number played at position idx: after the regulation holes, sudden death starts again at the first
export const holeNumAt = (R, idx) => { const s = holeSeq(R); return s[idx % s.length]; };
export const pinAt = (R, idx) => R.pins[idx % R.pins.length];
export const isSuddenDeath = (R, idx = R.holeIdx) => isTour(R) && idx >= baseHoleCount(R);
export const newMatch = () => ({ res: [], sd: 0, sdPlayers: null, over: null, fun: false, canPlayOn: false });
export const matchNow = R => tourMatch((R.match && R.match.res) || [], baseHoleCount(R), R.players.map(p => p.name));

// A player has holed out and someone still playing can no longer halve (or beat) that score: they
// pick up. When that leaves the hole decided, it's over. Returns a message.
function settleMatchHole(H, R) {
  const holed = H.hs.map((h, i) => ({ h, i })).filter(x => x.h.done && !x.h.picked && !x.h.conceded);
  if (!holed.length) return '';
  const best = holed.reduce((m, x) => (x.h.strokes < m.h.strokes ? x : m));
  const out = [];
  H.hs.forEach((b, y) => { if (!b.done && b.strokes >= best.h.strokes) { b.done = true; b.picked = true; out.push(y); } });
  if (!out.length) return '';
  const x = best.i;
  if (H.hs.length === 2) return `${R.players[out[0]].name} can't halve it: the hole goes to <b>${R.players[x].name}</b>.`;
  const names = out.map(y => R.players[y].name);
  return `${names.join(' and ')} can't beat <b>${R.players[x].name}</b>'s ${best.h.strokes}: picked up.`;
}
// The other player's ball is on the green and it's their turn: "That's good", their next putt counts as holed.
export function concedePutt(H, R, W, byPid, now = 0) {
  if (!isTour(R) || (H.phase !== 'playing' && H.phase !== 'teeing')) return false;
  if (H.hs.length !== 2) return false; // one against one only
  const pid = H.cur; if (pid < 0 || pid === byPid || !H.hs[pid] || !H.hs[byPid]) return false;
  const hs = H.hs[pid]; if (hs.done || hs.lie !== 'green') return false;
  hs.strokes += 1; hs.done = true; hs.holed = true; hs.bx = W.cupX; hs.bz = W.cupZ;
  const m = settleMatchHole(H, R);
  H.msg = `<b>${R.players[byPid].name}</b> concedes the putt: ${R.players[pid].name} is in for ${hs.strokes}.${m ? ' ' + m : ''}`; H.msgNo = H.shotNo + 0.75;
  nextTurn(H, R, W, now);
  return bump(H);
}
// Give up the hole. With two players the other one wins it; with more, the rest play on (and if only
// one of them is left, it's theirs).
export function concedeHole(H, R, W, pid, now = 0) {
  if (!isTour(R) || (H.phase !== 'playing' && H.phase !== 'teeing') || !H.hs[pid] || H.hs.length < 2 || H.hs[pid].conceded) return false;
  H.hs[pid].conceded = true; H.hs[pid].done = true; H.hs[pid].picked = true;
  const rest = H.hs.map((h, i) => i).filter(i => !H.hs[i].conceded);
  if (rest.length === 1) H.hs[rest[0]].done = true;
  H.msg = H.hs.length === 2 ? `<b>${R.players[pid].name}</b> concedes the hole to ${R.players[rest[0]].name}.` : `<b>${R.players[pid].name}</b> concedes the hole${rest.length === 1 ? ` to ${R.players[rest[0]].name}` : ''}.`;
  H.msgNo = H.shotNo + 0.8;
  nextTurn(H, R, W, now);
  return bump(H);
}
function endMatchHole(H, R, W, now) {
  const n = W.n, idx = R.holeIdx, base = baseHoleCount(R), sd = idx >= base;
  const M = R.match || (R.match = newMatch());
  H.hs.forEach((h, id) => {
    if (!h.done) { h.done = true; h.picked = true; h.strokes = Math.max(h.strokes, strokeLimit(W.par, true)); }
    // a hole a player didn't finish (picked up, conceded, or won before holing out) shows as "-"
    if (!sd) { R.players[id].card[n] = h.strokes; if (h.picked || !h.holed) R.players[id].picked[n] = true; }
  });
  const w = holeWinner(H.hs, sd && M.sdPlayers ? M.sdPlayers : null);
  if (!M.over) M.res.push({ n, w, s: H.hs.map(h => h.strokes), sd });
  // the winner of the hole has the honour on the next tee; a halved hole keeps the order
  if (H.hs.length === 2) R.lastScores = w < 0 ? { 0: 0, 1: 0 } : { [w]: 0, [1 - w]: 1 };
  else { R.lastScores = {}; H.hs.forEach((h, i) => { R.lastScores[i] = i === w ? -1 : (h.conceded ? 2e6 : h.picked ? 1e6 : 0) + h.strokes; }); }
  R.order = H.order.slice();
  H.cur = -1; H.shot = null; H.until = 0; H.mull = null; H.ready = {}; H.holeEndAt = now; H.readyAt = 0;
  H.result = { w, n };
  const m = tourMatch(M.res, base, R.players.map(p => p.name));
  if (m.decided && !M.over) M.over = { w: m.winner, text: m.text, short: m.short, at: idx, left: m.left };
  if (M.over) {
    if (M.fun) H.phase = idx + 1 >= base ? 'roundEnd' : 'holeEnd';
    else { H.phase = 'roundEnd'; M.canPlayOn = M.over.at === idx && idx + 1 < base; }
  } else if (idx + 1 >= base + M.sd) { M.sd++; M.sdPlayers = m.top; H.phase = 'holeEnd'; } // level after the last hole: sudden death
  else H.phase = 'holeEnd';
  return H;
}
// The match is decided with holes left: the host chose to play them for fun (they don't count)
export function playOn(H, R, now = 0) {
  const M = R.match; if (!M || !M.canPlayOn || H.phase !== 'roundEnd') return false;
  M.fun = true; M.canPlayOn = false;
  H.phase = 'holeEnd'; H.ready = {}; H.holeEndAt = now; H.readyAt = 0;
  return bump(H);
}

// "Next hole" pressed by a player at the end of a hole
export function markReady(H, pid) { if (H.phase !== 'holeEnd' || H.ready[pid]) return false; H.ready[pid] = true; return bump(H); }
// Is this player actually here? Not left, not disconnected, and their game not hidden for over a minute.
export const isActive = (rp, now) => !rp.left && !rp.away && !(rp.hiddenSince && now - rp.hiddenSince > IDLE_AFTER);
// A player's game window was hidden (true) or is showing again (false). Returns true if it changed.
export function setHidden(R, pid, hidden, now) {
  const rp = R.players[pid]; if (!rp || !!rp.hiddenSince === !!hidden) return false;
  rp.hiddenSince = hidden ? now : 0; return true;
}
// Who the next hole is waiting for: active players who haven't pressed "Next hole"
export const waitingFor = (H, R, now) => R.players.map((rp, i) => i).filter(i => isActive(R.players[i], now) && !H.ready[i]);
// Should the host move everyone on? Everyone active is ready (then a 3 s pause), or the host's
// auto-advance is on and its time is up. Players who are away never hold the group up.
export function readyForNextHole(H, R, now) {
  if (H.phase !== 'holeEnd') return false;
  const auto = AUTO_NEXT[R.setup.autoNext] || 0;
  if (auto && now - H.holeEndAt >= auto) return true;
  if (waitingFor(H, R, now).length) { H.readyAt = 0; return false; }
  if (!H.readyAt) H.readyAt = now; // everyone's ready: a short pause, then go
  return now - H.readyAt >= READY_PAUSE;
}

// A player's connection: away (disconnected) or back. Returns true if anything changed.
export function setAway(H, R, W, pid, isAway, now = 0) {
  const rp = R.players[pid]; if (!rp || !!rp.away === !!isAway) return false;
  rp.away = !!isAway; rp.awaySince = isAway ? now : 0;
  // if it was their turn, the next player goes; if only they were left, the hole waits for them
  if (H && (H.phase === 'playing' || H.phase === 'teeing') && (H.cur === pid || H.cur === -1)) nextTurn(H, R, W, now);
  if (H) bump(H);
  return true;
}
// A player who has left for good: they pick up on this hole and every hole after.
export function setLeft(H, R, W, pid, now = 0) {
  const rp = R.players[pid]; if (!rp || rp.left) return false;
  rp.left = true; rp.away = false;
  if (H && H.hs[pid] && !H.hs[pid].done) Object.assign(H.hs[pid], { done: true, picked: true, strokes: strokeLimit(W.par, true) });
  if (H && (H.phase === 'playing' || H.phase === 'teeing') && (H.cur === pid || H.cur === -1)) nextTurn(H, R, W, now);
  if (H) bump(H);
  return true;
}

// The host's clock: move the game on when it's time. Returns what happened, or null.
export function tick(H, R, W, now) {
  if (H.phase === 'shotInFlight' && now >= H.until) { resolveShot(H, R, W, now); return 'turn'; }
  if (H.phase === 'pick' && H.pick && now >= H.pick.until) { applyPick(H, R, W, now); return 'turn'; }
  if (H.phase === 'holeEnd' && readyForNextHole(H, R, now)) return 'nextHole';
  return null;
}

// A guest keeps only the newest state: returns true if this one should replace what it has.
export const isNewer = (incoming, current) => !current || incoming.seq > current.seq || (incoming.holeIdx > current.holeIdx);

// ---------- closest to the pin ----------
// The side contest in a normal round: on the course's closest-to-the-pin holes when the setup has it on
export const sideCtpOn = (R, W) => !!(R.setup.ctpSide && !isCtp(R) && (R.setup.ctpHoles || []).includes(W.n));
// The challenge (setup.mode 'ctp'): every player hits setup.ctpBalls tee shots a hole, in turns (whoever has
// hit the fewest balls, in the order of play), and nobody putts. Each ball is measured where it stops.
export const isCtp = R => !!(R && R.setup && R.setup.mode === 'ctp');
export const ctpBalls = R => Math.max(1, +R.setup.ctpBalls || 1);
function ctpNextTurn(H, R, W, now) {
  const left = H.hs.map((h, id) => ({ id, h })).filter(o => !o.h.done && !away(R, o.id));
  if (!left.length) {
    if (H.hs.some(h => !h.done)) { H.cur = -1; H.phase = 'playing'; return H; } // only absent players left: wait for them
    return ctpEndHole(H, R, W, now);
  }
  left.sort((a, b) => a.h.balls.length - b.h.balls.length || H.order.indexOf(a.id) - H.order.indexOf(b.id));
  const id = left[0].id, hs = H.hs[id], tee = W.tees[R.setup.tee];
  hs.bx = tee.x; hs.bz = tee.z; hs.lie = 'tee'; hs.teedOff = false; // the next ball, from the tee
  H.cur = id; H.turnNo++; H.phase = 'teeing'; H.shot = null;
  return H;
}
function ctpShot(H, R, W, pid, res, now, local) {
  const hs = H.hs[pid], name = R.players[pid].name, ball = ballOf(res, W, res.club || null);
  hs.prev = { x: res.start.x, z: res.start.z, lie: 'tee' };
  hs.balls.push(ball); hs.strokes = hs.balls.length; hs.teedOff = true;
  hs.bx = ball.x; hs.bz = ball.z; hs.lie = ball.kind === 'ok' ? res.surf : ball.kind === 'ace' ? 'green' : 'tee';
  if (hs.balls.length >= ctpBalls(R)) hs.done = true;
  const msg = ball.kind === 'ace' ? `<b>ACE!</b> ${name} holes it!` : ball.kind === 'water' ? 'Splash! <b>No score</b> for that ball.'
    : ball.kind === 'ob' ? '<b>Out of bounds</b>: no score for that ball.' : `@ctp:${ball.d}:${ball.on ? 1 : 0}`;
  H.phase = 'shotInFlight'; H.mull = null;
  H.shotNo++; H.shot = { pid, no: H.shotNo, kind: ball.kind === 'ace' ? 'birdie' : ball.kind === 'ok' ? 'ok' : ball.kind, pause: RESULT_PAUSE + 600, res: flight(res), ball };
  if (ball.kind === 'ace') H.shot.ace = true;
  H.until = local ? Infinity : now + Math.round((res.duration || 0) * 1000) + H.shot.pause;
  H.msg = msg; H.msgNo = H.shotNo;
  return bump(H);
}
function ctpEndHole(H, R, W, now) {
  const n = W.n;
  H.hs.forEach((h, id) => {
    h.done = true; h.teedOff = true;
    const rp = R.players[id]; rp.ctp = rp.ctp || {}; rp.ctp[n] = (h.balls || []).slice();
    rp.card[n] = (h.balls || []).length;
  });
  R.lastScores = null; R.order = H.order.slice();
  H.cur = -1; H.shot = null; H.until = 0; H.mull = null; H.ready = {}; H.holeEndAt = now; H.readyAt = 0;
  H.phase = R.holeIdx + 1 >= holeCount(R) ? 'roundEnd' : 'holeEnd';
  return H;
}

// ---------- team formats (teams.js has the rules; this moves the hole on) ----------
const here = (R, pid) => !R.players[pid].left && !away(R, pid);
const holesLeft = R => holeCount(R) - R.holeIdx;
// alternate shot: every member's state is the team ball's (the hitter's, after their shot)
function mirror(H, R, t, from) {
  const src = H.hs[from];
  for (const pid of R.setup.teams[t].members) if (pid !== from) H.hs[pid] = Object.assign(copyHs(src), H.hs[pid].balls ? { balls: H.hs[pid].balls } : {});
}
// the team's ball (alternate shot): any member's state, the first one still playing
const teamBall = (H, R, t) => { const m = R.setup.teams[t].members; return H.hs[m.find(pid => !R.players[pid].left) ?? m[0]]; };
// a whole team is finished on the hole (one ball): every member gets the team's score
function finishTeam(H, R, t, strokes, picked, holed) {
  const T = H.teams[t]; T.done = true; T.strokes = strokes; T.inRound = false;
  for (const pid of R.setup.teams[t].members) Object.assign(H.hs[pid], { done: true, strokes, picked: !!picked, holed: !!holed });
}
function teamAfterShot(H, R, W, pid, kind) {
  const t = TM.teamOf(R.setup.teams, pid); if (t < 0) return;
  const T = H.teams[t], hs = H.hs[pid];
  if (R.setup.format === 'alternate') {
    mirror(H, R, t, pid);
    T.next = TM.altNext(R.setup.teams[t].members, pid); // the partner plays next (penalties don't change it)
    T.done = hs.done;
  } else if (R.setup.format === 'scramble') {
    T.hit[pid] = true; T.res[pid] = TM.optionOf(pid, hs, kind);
    if (hs.done) finishTeam(H, R, t, hs.strokes, hs.picked, hs.holed); // holed (or a gimme, or the stroke limit): the hole is over for the team
  }
}
// scramble: whose turn. A team in the middle of its set of shots goes on; a team that has all hit picks its
// ball; otherwise the team furthest from the hole (on the tee: in the order of play) starts its next set.
function scrambleNextTurn(H, R, W, now) {
  const teams = R.setup.teams, cup = { x: W.cupX, z: W.cupZ };
  if (H.pick) { H.cur = -1; H.phase = 'pick'; return H; }
  const toHit = t => teams[t].members.filter(pid => !H.teams[t].hit[pid] && !H.hs[pid].done && !R.players[pid].left);
  // a team whose set is finished (everyone here has hit): pick a ball
  for (let t = 0; t < teams.length; t++) {
    const T = H.teams[t]; if (T.done || !T.inRound) continue;
    const left = toHit(t);
    if (!left.length || left.every(pid => away(R, pid))) { if (Object.keys(T.hit).length) { makePick(H, R, W, t, now); return H; } }
  }
  let t = teams.findIndex((x, i) => !H.teams[i].done && H.teams[i].inRound);
  if (t < 0) {
    const live = teams.map((x, i) => i).filter(i => !H.teams[i].done);
    if (!live.length) return endHole(H, R, W, now);
    const can = live.filter(i => toHit(i).some(pid => here(R, pid)));
    if (!can.length) { H.cur = -1; H.phase = 'playing'; return H; } // only absent players left: wait for them
    const notTeed = TM.teamOrder(teams, H.order).filter(i => can.includes(i) && H.teams[i].strokes === 0 && !H.teams[i].spot);
    if (notTeed.length) t = notTeed[0];
    else {
      const tee = W.tees[R.setup.tee], dist = i => { const s = H.teams[i].spot || tee; return Math.hypot(s.x - cup.x, s.z - cup.z); };
      t = can.reduce((b, i) => (dist(i) > dist(b) + 1e-6 ? i : b));
    }
    H.teams[t].inRound = true; H.teams[t].hit = {}; H.teams[t].res = {};
  }
  const pid = toHit(t).find(q => here(R, q));
  if (pid == null) { H.cur = -1; H.phase = 'playing'; return H; }
  H.cur = pid; H.turnNo++; H.phase = H.hs[pid].teedOff ? 'playing' : 'teeing'; H.shot = null;
  return H;
}
// After everyone on the team has hit: the balls to choose from and the suggested one
function makePick(H, R, W, t, now) {
  const T = H.teams[t], members = R.setup.teams[t].members, cup = { x: W.cupX, z: W.cupZ };
  const opts = members.filter(pid => T.res[pid]).map(pid => T.res[pid]);
  const tee = !T.spot, used = (R.teamDrives && R.teamDrives[t]) || {};
  const need = tee ? TM.drivesNeeded(members, used, TM.minDrives(R.setup, baseHoleCount(R)), holesLeft(R)) : [];
  const suggest = TM.suggestPick(opts, cup, need);
  H.pick = { t, opts, suggest, choice: suggest, need, tee, until: now + PICK_MS, ok: {} };
  H.cur = -1; H.phase = 'pick'; H.shot = null;
  if (opts.length <= 1) { H.pick.until = now; } // only one ball: nothing to pick
  return H;
}
// A team member chooses a different ball (online: a request the host checks). Returns false if not allowed.
export function choosePick(H, R, pid, choice) {
  const P = H.pick; if (H.phase !== 'pick' || !P) return false;
  const members = R.setup.teams[P.t].members; if (!members.includes(pid) || !P.opts.some(o => o.pid === choice)) return false;
  if (P.tee && P.need.length && !P.need.includes(choice)) return false; // that would make the minimum drives impossible
  P.choice = choice; P.ok = {}; // a new choice: everyone confirms again
  return bump(H);
}
// "Use this ball": when everyone on the team (who's here) has confirmed, the pick is made
export function confirmPick(H, R, W, pid, now = 0) {
  const P = H.pick; if (H.phase !== 'pick' || !P) return false;
  const members = R.setup.teams[P.t].members; if (!members.includes(pid)) return false;
  P.ok[pid] = true;
  if (members.filter(q => here(R, q)).every(q => P.ok[q])) return applyPick(H, R, W, now);
  return bump(H);
}
// The pick is made (everyone confirmed, or the time's up): every member's next ball is placed by it
export function applyPick(H, R, W, now = 0) {
  const P = H.pick; if (!P) return false;
  const t = P.t, T = H.teams[t], members = R.setup.teams[t].members, cup = { x: W.cupX, z: W.cupZ };
  const o = P.opts.find(x => x.pid === P.choice) || P.opts[0];
  H.pick = null; H.mull = null;
  if (!o) { T.inRound = false; nextTurn(H, R, W, now); return bump(H); }
  if (P.tee) { const d = R.teamDrives || (R.teamDrives = R.setup.teams.map(() => ({}))); d[t][o.pid] = (d[t][o.pid] || 0) + 1; }
  T.strokes = o.strokes; T.from = o.pid; T.spot = { x: o.x, z: o.z, lie: o.lie }; T.inRound = false; T.hit = {}; T.res = {};
  if (o.done) finishTeam(H, R, t, o.strokes, o.picked, o.kind === 'holed');
  else {
    const spots = TM.placeAround(W, T.spot, cup, members.length);
    members.forEach((pid, i) => { const s = spots[i]; Object.assign(H.hs[pid], { bx: s.x, bz: s.z, lie: s.lie, strokes: T.strokes, teedOff: true, done: !!R.players[pid].left, holed: false, picked: !!R.players[pid].left }); delete H.hs[pid].prev; });
  }
  H.msg = `<b>${R.setup.teams[t].name}</b> plays from <b>${R.players[o.pid].name}</b>'s ball.`; H.msgNo = H.shotNo + 0.6;
  nextTurn(H, R, W, now);
  return bump(H);
}
// alternate shot: the team whose ball is furthest from the hole (on the tee: in the order of play); the
// player whose turn it is in that team
function altNextTurn(H, R, W, now) {
  const teams = R.setup.teams, cup = { x: W.cupX, z: W.cupZ };
  const live = teams.map((x, t) => t).filter(t => !teamBall(H, R, t).done);
  if (!live.length) return endHole(H, R, W, now);
  const hitter = t => { const T = H.teams[t], m = teams[t].members; if (here(R, T.next)) return T.next; return m.find(pid => here(R, pid)) ?? null; };
  const can = live.filter(t => hitter(t) != null);
  if (!can.length) { H.cur = -1; H.phase = 'playing'; return H; }
  const notTeed = TM.teamOrder(teams, H.order).filter(t => can.includes(t) && !teamBall(H, R, t).teedOff);
  let t;
  if (notTeed.length) t = notTeed[0];
  else { const dist = i => { const b = teamBall(H, R, i); return Math.hypot(b.bx - cup.x, b.bz - cup.z); }; t = can.reduce((b, i) => (dist(i) > dist(b) + 1e-6 ? i : b)); }
  const pid = hitter(t);
  H.cur = pid; H.turnNo++; H.phase = H.hs[pid].teedOff ? 'playing' : 'teeing'; H.shot = null;
  return H;
}
// Best ball: pick up when a partner has already holed out (their score counts for the team)
export function canPickUpForPartner(H, R, pid) {
  if (R.setup.format !== 'bestball' || !H.teams || (H.phase !== 'playing' && H.phase !== 'teeing')) return false;
  const t = TM.teamOf(R.setup.teams, pid), hs = H.hs[pid]; if (t < 0 || !hs || hs.done) return false;
  return R.setup.teams[t].members.some(q => q !== pid && H.hs[q].done && H.hs[q].holed && !H.hs[q].picked);
}
export function pickUpForPartner(H, R, W, pid, now = 0) {
  if (!canPickUpForPartner(H, R, pid)) return false;
  Object.assign(H.hs[pid], { done: true, picked: true });
  H.msg = `<b>${R.players[pid].name}</b> picks up: the partner has it.`; H.msgNo = H.shotNo + 0.7;
  if (H.cur === pid || H.cur < 0) nextTurn(H, R, W, now);
  return bump(H);
}
// the end of the hole for teams: a one-ball team that didn't finish gets the stroke limit
function teamEndHole(H, R, W) {
  if (!TM.oneScore(R.setup)) return;
  R.setup.teams.forEach((T, t) => {
    const b = R.setup.format === 'alternate' ? teamBall(H, R, t) : null;
    const done = R.setup.format === 'alternate' ? b.done : H.teams[t].done;
    const s = done ? (b ? b.strokes : H.teams[t].strokes) : Math.max(b ? b.strokes : H.teams[t].strokes, strokeLimit(W.par, true));
    const picked = done ? !!(b ? b.picked : H.hs[T.members[0]].picked) : true;
    for (const pid of T.members) Object.assign(H.hs[pid], { done: true, strokes: s, picked });
  });
}
