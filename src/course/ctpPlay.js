// course/ctpPlay.js: closest to the pin, on screen. The side contest in a normal round (a sign on the
// green at the closest tee shot) and the challenge (every ball marked, the result in metres or yards,
// a leaderboard after each hole with a picture of the green, the final standings, the records kept in
// this browser), and the hole-in-one celebration. The rules are in roundState.js and ctp.js; this part
// only shows them. Installed like the other parts of play.js (see play.js).
import { fmtCtp } from '../units.js';
import * as RS from './roundState.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import { courseOf } from './courses.js';
import { holeBoard, standings, bestBall, recordBall, courseRecord, NO_SCORE } from './ctp.js';
import { createCtpMarkers } from '../render/ctpMarkers.js';
import { createConfetti } from '../render/trophy.js';
import { $ } from './playShared.js';

export const ctpDist = fmtCtp;

export function installCtp(X) {
  const { C, E, game, isHost, commit, send, hostTick, myPlayer, nextHole, playAgain, leaveOnline, holeNumAt, clearSave, clearHostSave, updateHoleEndWait } = X;
  // (parts installed after this one: called through X)
  const quit = (...a) => X.quit(...a);
  const start = (...a) => X.start(...a);
  const crowdReact = (...a) => X.crowdReact(...a);
  const esc = UI.esc;
  const ctpOn = () => !!C.R && RS.isCtp(C.R);
  const courseId = () => courseOf(C.R.setup).id;
  const entriesOf = (R, n, hsList) => R.players.map((rp, i) => ({ pid: i, name: rp.name, balls: hsList ? (hsList[i] && hsList[i].balls) || [] : (rp.ctp && rp.ctp[n]) || [] }));

  // ---------- on the green ----------
  function ctpHoleStart() {
    ctpTeardown();
    if (!C.world) return;
    C.ctpMk = createCtpMarkers(E.scene, E.visualGround);
  }
  function ctpTeardown() {
    if (C.ctpMk) { C.ctpMk.dispose(); C.ctpMk = null; }
    if (C.confetti) { C.confetti.c.dispose(); C.confetti = null; }
  }
  // the markers, from the state as this screen shows it (present() calls this when something changed)
  function ctpUpdate() {
    const mk = C.ctpMk, R = C.R, W = C.world; if (!mk || !R || !W || !C.H) return;
    const tee = W.tees[R.setup.tee], face = { faceX: tee.x, faceZ: tee.z };
    if (RS.isCtp(R)) {
      const hs = C.P.map(p => p.hs || {}), list = [];
      hs.forEach((h, i) => { for (const b of h.balls || []) if (b.d != null && b.kind !== 'ace') list.push({ x: b.x, z: b.z, color: R.players[i].color }); });
      mk.setBalls(list);
      const top = holeBoard(entriesOf(R, W.n, hs))[0], b = top && top.best;
      mk.setSign(b && b.d != null && b.on && b.kind !== 'ace' ? Object.assign({ x: b.x, z: b.z, name: R.players[top.pid].name, color: R.players[top.pid].color, text: ctpDist(b.d) }, face) : null);
    } else if (RS.sideCtpOn(R, W)) {
      const cw = R.ctpWin && R.ctpWin[W.n], rp = cw && R.players[cw.pid];
      mk.setSign(rp && cw.d > 0 ? Object.assign({ x: cw.x, z: cw.z, name: rp.name, color: rp.color, text: ctpDist(cw.d) }, face) : null);
    } else { mk.setSign(null); mk.setBalls([]); }
  }
  // the "Hole 2" banner's line on a closest-to-the-pin hole
  function ctpBannerLine() {
    const R = C.R, W = C.world; if (!R || !W) return '';
    if (RS.isCtp(R)) {
      const rec = courseRecord(courseId(), W.n);
      return `${RS.ctpBalls(R) > 1 ? `${RS.ctpBalls(R)} balls each` : 'One ball each'} &middot; ${rec ? `Course record: <b>${rec.d === 0 ? 'an ace' : ctpDist(rec.d)}</b>, ${esc(rec.name)}` : 'No course record yet'}`;
    }
    return RS.sideCtpOn(R, W) ? 'Closest to the pin on this hole' : '';
  }

  // ---------- a shot's result ----------
  // the toast for a ball in the challenge ('@ctp:<metres>:<on the green>')
  function ctpMsg(H) {
    const [d, on] = H.msg.slice(5).split(':'), p = H.shot ? C.R.players[H.shot.pid] : null;
    return `${p ? `<b>${esc(p.name)}</b>: ` : ''}<b>${ctpDist(+d)}</b> from the hole${on === '1' ? '' : ' <span class="small">(off the green)</span>'}`;
  }
  // the big moment: a hole in one
  function celebrateAce(p) {
    const W = C.world; if (!W) return;
    const say = document.createElement('div'); say.className = 'aceSplash'; say.innerHTML = 'ACE!<small>Hole in one</small>';
    document.body.appendChild(say); setTimeout(() => say.remove(), 3200);
    if (C.confetti) C.confetti.c.dispose();
    C.confetti = { c: createConfetti(E.scene, W.cupX, W.height(W.cupX, W.cupZ), W.cupZ, 360), t: 7 };
    SFX.playCup(); setTimeout(() => SFX.playCheer(1), 250); setTimeout(() => SFX.playCheer(0.8), 900);
    if (C.crowd) crowdReact('roar', p);
    C.aceReplay = { pid: p.id, hole: W.n, at: performance.now() }; // (the shot replays: Part D)
  }
  function ctpFrame(dt) {
    if (C.confetti) { C.confetti.c.update(dt); C.confetti.t -= dt; if (C.confetti.t <= 0) { C.confetti.c.dispose(); C.confetti = null; } }
  }

  // ---------- the players panel and the info panel ----------
  // the total of best distances (or holes won) so far, and this hole's best ball, for one player
  function ctpStanding(R, pid) {
    const done = playedHoles(R), rows = standings(R.players.map((rp, i) => ({ pid: i, name: rp.name })), done, R.setup.ctpWin);
    return rows.find(r => r.pid === pid);
  }
  function playedHoles(R) {
    const ns = [...new Set(R.players.flatMap(rp => Object.keys(rp.ctp || {}).map(Number)))].sort((a, b) => a - b);
    return ns.map(n => ({ n, entries: entriesOf(R, n) }));
  }
  function ctpBadge(R, pid) {
    const r = ctpStanding(R, pid), played = playedHoles(R).length;
    if (!played || !r) return { badge: '-', sub: '' };
    return R.setup.ctpWin === 'wins' ? { badge: `${r.wins} won`, sub: `${ctpDist(r.total)} total` } : { badge: ctpDist(r.total), sub: `after ${played}` };
  }
  // "Ball 2 of 3 · best 4.21 m"
  function ctpShotLine(R, hs) {
    const N = RS.ctpBalls(R), k = (hs.balls || []).length, best = bestBall(hs.balls);
    const ball = hs.done ? 'Done' : `Ball ${Math.min(N, k + 1)} of ${N}`;
    return `${ball}${best ? ` &middot; best ${best.kind === 'ace' ? 'ACE!' : best.d == null ? 'no score' : ctpDist(best.d)}${best.d != null && !best.on ? ' (off the green)' : ''}` : ''}`;
  }

  // ---------- the end of a hole: the leaderboard ----------
  // a small picture of the green: tee at the bottom, every scored ball in its player's colour
  function greenPicture(R, W, rows, allBalls) {
    const tee = W.tees[R.setup.tee], a = Math.atan2(W.cupX - tee.x, W.cupZ - tee.z); // u: across, v: towards the green
    const ca = Math.cos(a), sa = Math.sin(a);
    const toW = (u, v) => ({ x: W.cupX + u * ca + v * sa, z: W.cupZ - u * sa + v * ca });
    const toUV = (x, z) => { const dx = x - W.cupX, dz = z - W.cupZ; return { u: dx * ca - dz * sa, v: dx * sa + dz * ca }; };
    let ext = 16; for (const b of allBalls) if (b.d != null) ext = Math.max(ext, Math.min(34, b.d + 3));
    const S = 180, k = S / (2 * ext), N = 90, col = { green: [95, 174, 90], fringe: [124, 191, 94], sand: [231, 215, 163], water: [79, 143, 192], fairway: [140, 196, 111] };
    // the ground, sampled on a 90 x 90 grid into a small canvas (drawn smooth at twice the size)
    const cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), img = g.createImageData(N, N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const u = -ext + (c + 0.5) * 2 * ext / N, v = ext - (r + 0.5) * 2 * ext / N, w = toW(u, v), rgb = col[W.surf(w.x, w.z)] || [78, 138, 70], o = (r * N + c) * 4;
      img.data[o] = rgb[0]; img.data[o + 1] = rgb[1]; img.data[o + 2] = rgb[2]; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const cells = `<image href="${cv.toDataURL()}" x="0" y="0" width="${S}" height="${S}"/>`;
    const px = (x, z) => { const q = toUV(x, z); return [(q.u + ext) * k, (ext - q.v) * k]; };
    const [fx, fy] = [ext * k, ext * k];
    let dots = '';
    for (const b of allBalls) {
      if (b.d == null || b.kind === 'ace') continue;
      const [x, y] = px(b.x, b.z); if (x < 0 || y < 0 || x > S || y > S) continue;
      dots += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${b.best ? 4.2 : 3}" fill="${b.color}" stroke="#fff" stroke-width="${b.best ? 1.6 : 1}"/>`;
    }
    return `<svg class="ctpPic" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="#4e8a46"/>${cells}
      <circle cx="${fx}" cy="${fy}" r="2.4" fill="#111"/><line x1="${fx}" y1="${fy}" x2="${fx}" y2="${fy - 16}" stroke="#fff" stroke-width="1.4"/><path d="M${fx} ${fy - 16} l9 3 l-9 3z" fill="#e94f37"/>${dots}
      <text x="5" y="${S - 5}" font-size="9" fill="#fff" opacity=".85">&#x25BC; tee</text></svg>`;
  }
  function boardHTML(R, W, n) {
    const ents = entriesOf(R, n), rows = holeBoard(ents);
    const all = []; ents.forEach(e => { const best = bestBall(e.balls); for (const b of e.balls) all.push(Object.assign({}, b, { color: R.players[e.pid].color, best: b === best })); });
    const tr = rows.map(r => {
      const rp = R.players[r.pid], b = r.best, balls = (rp.ctp && rp.ctp[n]) || [];
      const what = !b || b.d == null ? 'no score' : b.kind === 'ace' ? '<b>ACE!</b>' : `${ctpDist(b.d)}${b.on ? '' : ' <span class="small">(off the green)</span>'}`;
      const others = balls.length > 1 ? `<span class="small">${balls.map(x => (x.d == null ? (x.kind === 'water' ? 'water' : 'OB') : x.kind === 'ace' ? 'ace' : ctpDist(x.d))).join(' · ')}</span>` : '';
      return `<tr><td class="pos">${r.pos}</td><td><span class="dot" style="background:${rp.color}"></span>${esc(rp.name)}</td><td>${what}</td><td>${others}</td></tr>`;
    }).join('');
    return `<div class="ctpHole">${greenPicture(R, W, rows, all)}<table class="ctpTable"><tr><th></th><th>Player</th><th>Best ball</th><th></th></tr>${tr}</table></div>`;
  }
  function standingsHTML(R, final) {
    const holes = playedHoles(R), how = R.setup.ctpWin, rows = standings(R.players.map((rp, i) => ({ pid: i, name: rp.name })), holes, how);
    const tr = rows.map(r => {
      const rp = R.players[r.pid];
      return `<tr><td class="pos">${r.pos}</td><td><span class="dot" style="background:${rp.color}"></span>${esc(rp.name)}</td>${how === 'wins' ? `<td><b>${r.wins}</b> won</td>` : ''}<td>${how === 'wins' ? '' : '<b>'}${ctpDist(r.total)}${how === 'wins' ? '' : '</b>'}</td></tr>`;
    }).join('');
    const label = how === 'wins' ? 'Most holes won (a tie goes to the smaller total)' : 'Smallest total of best distances';
    let head = '';
    if (final) {
      const top = rows.filter(r => r.pos === 1).map(r => esc(R.players[r.pid].name));
      head = `<p class="winner">${top.length > 1 ? `A tie between <b>${top.join('</b> and <b>')}</b>!` : `<b>${top[0]}</b> wins the closest to the pin challenge!`}</p>`;
      const aceLines = []; holes.forEach(h => h.entries.forEach(e => e.balls.forEach(b => { if (b.kind === 'ace') aceLines.push(`<b>${esc(e.name)}</b> made an ace on hole ${h.n}${b.club ? ` (${esc(b.club)})` : ''}!`); })));
      if (aceLines.length) head += `<p class="ctpAces">&#x2605; ${aceLines.join('<br>&#x2605; ')}</p>`;
    }
    return `${head}<h3>${final ? 'Final standings' : 'Standings'}</h3><p class="small">${label}. A hole with no ball scored counts ${ctpDist(NO_SCORE)}.</p><table class="ctpTable"><tr><th></th><th>Player</th>${how === 'wins' ? '<th>Holes</th>' : ''}<th>Total</th></tr>${tr}</table>`;
  }
  // the records, on this computer: every player's best ball on this hole (once a hole)
  function keepRecords(R, W, n) {
    const key = `${R.id || 'local'}:${R.holeIdx}:${n}`;
    try { if (sessionStorage.getItem('ff-ctp-rec') === key) return []; sessionStorage.setItem('ff-ctp-rec', key); } catch (e) { /* ignore */ }
    const done = [];
    entriesOf(R, n).forEach(e => {
      const b = bestBall(e.balls); if (!b || b.d == null) return;
      const r = recordBall(courseId(), n, e.name, b);
      for (const x of e.balls) if (x.kind === 'ace' && x !== b) recordBall(courseId(), n, e.name, x); // (a second ace on one hole: rare, but it's in the list)
      if (r.personal) done.push({ e, b, course: r.course });
    });
    // only the record that stands at the end is a course record; the others are personal bests
    const rec = courseRecord(courseId(), n), news = [];
    for (const { e, b, course } of done.sort((a, c) => a.b.d - c.b.d)) {
      const what = b.kind === 'ace' ? 'a hole in one' : ctpDist(b.d);
      if (course && rec && rec.name === e.name.trim() && rec.d === b.d) news.push(`<b>${esc(e.name)}</b> sets the course record on hole ${n}: <b>${what}</b>!`);
      else news.push(`A personal best for <b>${esc(e.name)}</b> on hole ${n}: ${what}.`);
    }
    return news;
  }
  function showCtpHoleEnd(last) {
    const R = C.R, W = C.world, n = holeNumAt(R.holeIdx), H = C.H, host = isHost(), me = myPlayer();
    E.exitAddress(); game.state = 'between'; E.refreshHints();
    if (last && host) { if (!C.net) clearSave(); else clearHostSave(); }
    const news = W ? keepRecords(R, W, n) : [];
    const leave = { label: 'Leave game', onClick: leaveOnline };
    let btns;
    if (!C.net) btns = last ? [{ label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }, { label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }]
      : [{ label: `Hole ${holeNumAt(R.holeIdx + 1)} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); nextHole(); } }, { label: 'Menu', onClick: () => E.showMenu() }];
    else btns = last ? (host ? [{ label: 'Play again with the same players', onClick: playAgain }, leave] : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, leave])
      : [{ label: `Next hole <span>&#x25B6;</span>`, onClick: () => { if (!me) return; if (host) { if (RS.markReady(H, me.id)) commit(); hostTick(); } else send('req', { a: 'ready', pid: me.id }); C.shown.ready = true; updateHoleEndWait(); } },
        ...(host ? [{ label: 'Start next hole now', onClick: () => { UI.closeOv(); nextHole(); } }] : []), leave];
    const total = RS.holeCount(R), idx = R.holeIdx + 1;
    UI.ov(`<h2>${last ? 'Closest to the pin: the results' : `Hole ${n}: closest to the pin`}</h2>
      <p class="small">Hole ${idx} of ${total} &middot; ${esc(W ? W.def.name : '')}</p>
      ${W ? boardHTML(R, W, n) : ''}
      ${news.length ? `<p class="ctpNews">${news.join('<br>')}</p>` : ''}
      ${standingsHTML(R, last)}
      <p style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">${btns.map((b, i) => `<button class="${i ? 'secondary' : 'primary'}" id="scB${i}">${b.label}</button>`).join('')}</p>`);
    $('ovBox').classList.add('wide');
    btns.forEach((b, i) => { $('scB' + i).onclick = b.onClick; });
    if (last && C.net && !host) $('scB0').disabled = true;
    if (!last && C.net) { const w = document.createElement('p'); w.className = 'small'; w.id = 'heWait'; $('ovBox').appendChild(w); C.shown.ready = false; updateHoleEndWait(); }
    if (last) SFX.playCup();
  }
  // the end of a normal round with the side contest: who won each closest-to-the-pin hole
  function sideWinnersHTML(R) {
    if (!R.setup.ctpSide) return '';
    const ns = (R.setup.ctpHoles || []).filter(n => RS.holeSeq(R).includes(n)); if (!ns.length) return '';
    const lines = ns.map(n => {
      const cw = R.ctpWin && R.ctpWin[n], rp = cw && R.players[cw.pid];
      return `<li>Hole ${n}: ${rp ? `<span class="dot" style="background:${rp.color}"></span><b>${esc(rp.name)}</b>, ${cw.d === 0 ? 'an ace!' : ctpDist(cw.d)}` : '<span class="small">nobody hit the green</span>'}</li>`;
    }).join('');
    return `<div class="ctpSide"><b>Closest to the pin</b><ul>${lines}</ul></div>`;
  }

  Object.assign(X, { ctpOn, ctpHoleStart, ctpTeardown, ctpUpdate, ctpBannerLine, ctpMsg, celebrateAce, ctpFrame, ctpBadge, ctpShotLine, showCtpHoleEnd, sideWinnersHTML });
}
