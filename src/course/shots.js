// course/shots.js: shots and results: showing a result, striking, the end of a hole (and of a match), concessions, mulligans and unplayable.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import { fmtDist } from '../units.js';
import * as RS from './roundState.js';
import { unplayableDrop } from './rules.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import * as V from './volt.js';
import * as H2H from './h2h.js';
import { courseOf } from './courses.js';
import * as SHOW from './showState.js';
import { $ } from './playShared.js';
import { settings } from '../settings.js';
import * as TUT from '../tutorial.js';

export function installShots(X) {
  const { C, E, clearHostSave, clearSave, commit, confirmBox, curP, game, holeNumAt, hostTick, isHost, leaveCart, leaveOnline, mine, myPlayer,
    nextHole, playAgain, present, send, showEmote, standGolfer, tourOn, useCharge } = X;
  // (parts installed after this one: called through X)
  const concedeComment = (...a) => X.concedeComment(...a);
  const crowdReact = (...a) => X.crowdReact(...a);
  const holeEndComment = (...a) => X.holeEndComment(...a);
  const quit = (...a) => X.quit(...a);
  const shotComment = (...a) => X.shotComment(...a);
  const start = (...a) => X.start(...a);
  const startCeremony = (...a) => X.startCeremony(...a);
  const stepAside = (...a) => X.stepAside(...a);
  const ctpMsg = (...a) => X.ctpMsg(...a);
  const celebrateAce = (...a) => X.celebrateAce(...a);
  const showCtpHoleEnd = (...a) => X.showCtpHoleEnd(...a);
  const sideWinnersHTML = (...a) => X.sideWinnersHTML(...a);
  function showResult(H) {
    const p = H.shot ? C.P[H.shot.pid] : null;
    let msg = H.msg.startsWith('@dist:') ? `${fmtDist(+H.msg.slice(6), { round: true })} to the pin` : H.msg.startsWith('@ctp:') ? ctpMsg(H) : H.msg;
    if (H.shot && H.shot.ctp && H.msgNo === H.shotNo && p) msg += ` &middot; <b>${UI.esc(p.name)}</b> is closest to the pin!`;
    if (p && H.mull && H.mull.pid === p.id && mine(p) && RS.mulligansLeft(C.R, C.world, p.id) > 0 && H.phase === 'shotInFlight') {
      const n = RS.mulligansLeft(C.R, C.world, p.id); msg += ` <span class="small">&middot; <b>R</b> for a mulligan (${n === Infinity ? 'unlimited' : n + ' left'})</span>`;
    }
    UI.toast(msg, 3200);
    if (tourOn() && H.msgNo !== H.shotNo) concedeComment(H);
    if (p && H.msgNo === H.shotNo && H.shot) {
      crowdReact(H.shot.react, p);
      if (tourOn()) shotComment(H, p);
      if (H.shot.ace) celebrateAce(p);
      X.shotShown(H, p); // a great shot replays by itself (replays.js)
      X.statsShotShown(H, p); // your stats (statsRec.js)
      if (H.shot.kind === 'birdie') { SFX.playCup(); showEmote(p.id, 5); }
      if (H.shot.kind === 'water' || H.shot.kind === 'ob') showEmote(p.id, 6);
      if (mine(p)) beginnerTip(TUT.tipKind(H.shot.kind, H.hs[p.id] && H.hs[p.id].lie));
    }
  }
  // a beginner tip, the first time it happens in your first rounds (tutorial.js), after the shot's own message
  function beginnerTip(kind) {
    const t = kind && TUT.tipFor(kind, settings.tips !== false);
    if (t) setTimeout(() => UI.toast(`&#x1F4A1; ${t}`, 5600), 3400);
  }
  X.beginnerTip = beginnerTip;
  // Every ball comes from the state: drawn where it lies unless that player has holed out or
  // picked up, or hasn't teed off yet. The one in the air on this screen is drawn by the replay.
  function renderBalls() {
    if (!C.H || !C.world) return;
    C.P.forEach((p, i) => {
      if (C.replay && C.replay.pid === i && game.state === 'flight') return;
      if (C.cur === i && mine(p) && (game.state === 'aim' || game.state === 'address')) return; // the ball I'm about to hit
      const h = p.hs || C.H.hs[i];
      let show = h.teedOff && !h.done; // the shown copy: a held ball stays where it was
      if (C.R.setup.format === 'alternate' && C.R.setup.teams) { // one ball per team: drawn once, by whoever plays it next
        const T = C.R.setup.teams.find(t => t.members.includes(i)), st = C.H.teams && C.H.teams[C.R.setup.teams.indexOf(T)];
        const holder = T.members.includes(C.H.cur) ? C.H.cur : st && T.members.includes(st.next) ? st.next : T.members[0];
        if (i !== holder || (C.replay && T.members.includes(C.replay.pid) && game.state === 'flight')) show = false;
      }
      p.ball.setVisible(show);
      if (show) { const y = E.visualGround(h.bx, h.bz); p.ball.set(h.bx, y, h.bz, y); }
    });
  }
  // the replay of the last shot on this screen is over: tidy up the golfer who hit it
  function endReplay() {
    const r = C.replay; if (!r) return;
    C.replay = null; C.lastReplay = null;
    const p = C.P[r.pid]; if (!p) return;
    if (game.state === 'flight') E.finishShotIfNeeded();
    p.golfer.pose(0);
    if (mine(p)) stepAside(p); // out of the way of whoever plays next (their presence tells the others)
    standGolfer(p);
    renderBalls();
  }
  // show a new turn on this screen (present() calls it once per turn)
  function onStrike(res) {
    const p = curP(); C.hush = false;
    noteStrike(p, res);
    // its id comes from the host: here at once, or (a guest) with the host's state
    C.replay = { pid: p.id, no: null, t0: performance.now(), dur: res.duration || 6 };
    if (isHost()) {
      // on one computer, the replay on this screen ends the pause; online it's the host's clock
      const used = res.charged && useCharge(p.id, res), applied = RS.applyShot(C.H, C.R, C.world, p.id, res, Date.now(), { local: !C.net });
      if (applied) { C.replay.no = C.H.shotNo; SHOW.firstSight(C.seenShots || (C.seenShots = new Set()), C.shown.holeIdx, C.H.shotNo); }
      if (applied || used) commit();
      if (applied && C.net) send('shot', { pid: p.id, res, id: C.H.shotNo });
    } else { useCharge(p.id, res); send('shot', { pid: p.id, res }); } // to the host, who passes it on with its id (the host's count is the real one)
    setTimeout(() => { if (C.active) E.refreshHUD(); }, 0); // the panel: "ball in the air", once the flight has started
  }
  function noteStrike(p, res) {
    C.shots.push({ player: p.name, hole: C.world.n, club: res.club, res });
    X.recordShot(p, res); // kept for replays (replays.js)
    if (C.shots.length > 40) C.shots.shift();
    if (p.hs) p.hs.prev = { x: res.start.x, z: res.start.z, lie: game.lie };
    if (C.slope) C.slope.visible = false;
  }
  // The replay of a shot finished on this screen. Nothing about the game depends on this, except on
  // a single computer, where the pause after the shot starts now (there's nobody else to wait for).
  function onShotEnd(res) {
    const r = C.replay, p = r ? C.P[r.pid] : curP();
    C.lastReplay = r; if (r) r.done = true; // the ball has stopped: the result (gimme, holed, distance) may show now
    if (p && mine(p)) { p.x = p.golfer.root.position.x; p.z = p.golfer.root.position.z; p.heading = res.yaw; }
    const H = C.H;
    C.restUntil = performance.now() + (H && H.shot ? Math.min(H.shot.pause, 2600) : 1500);
    if (!C.net && H && H.phase === 'shotInFlight') C.localResolveAt = performance.now() + (H.shot ? H.shot.pause : 2200);
    present();
    // best shots of the round, for a replay later
    if (p) {
      const best = C.best[p.id] || (C.best[p.id] = {});
      if (res.club === 'D' && (!best.drive || res.total > best.drive.res.total)) best.drive = { hole: C.world.n, res };
      if (res.holed && (!best.putt || res.total > best.putt.res.total)) best.putt = { hole: C.world.n, res };
    }
  }

  // The scorecard at the end of a hole. Online, "Next hole" says you're ready; the host moves
  // everyone on when all are ready, or after 20 s. On one computer, the button just goes on.
  // fun stats for the end of the round
  function funStats(R) {
    const hit = R.players.filter(p => p.ranOver).map(p => `${UI.esc(p.name)} ${p.ranOver}`);
    const used = R.players.filter(p => p.volts).map(p => `${UI.esc(p.name)} ${p.volts}`);
    return (hit.length ? `<br><small>Pedestrians hit: ${hit.join(', ')}</small>` : '')
      + `<br><small>VOLT: ${V.voltLabel(R.setup)}${used.length ? ` (taken: ${used.join(', ')})` : ''}</small>`; // the setting used, so everyone can see
  }
  function showHoleEnd(last) {
    const R = C.R, n = holeNumAt(R.holeIdx), H = C.H;
    E.exitAddress(); game.state = 'between'; E.refreshHints();
    X.statsTourHole(); X.statsHoleEnded(last); // the hole (and the round) for your stats (statsRec.js)
    if (tourOn()) { showMatchHoleEnd(last); return; }
    if (RS.isCtp(R)) { showCtpHoleEnd(last); return; }
    if (last && isHost()) { if (!C.net) clearSave(); else clearHostSave(); }
    if (!C.net) {
      if (last) CU.showScorecard(R, null, null, 'Round complete', [{ label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }, { label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }, statsBtn(() => showHoleEnd(true))]);
      else CU.showScorecard(R, n, null, `After hole ${n}`, [{ label: `Hole ${holeNumAt(R.holeIdx + 1)} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); nextHole(); } }, { label: 'Menu', onClick: () => E.showMenu() }]);
    } else {
      const host = isHost(), leave = { label: 'Leave game', onClick: leaveOnline };
      const me = myPlayer();
      const btns = last ? (host ? [{ label: 'Play again with the same players', onClick: playAgain }, leave, statsBtn(() => showHoleEnd(true))] : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, leave, statsBtn(() => showHoleEnd(true))])
        : [{ label: `Next hole <span>&#x25B6;</span>`, onClick: () => { if (!me) return; if (host) { if (RS.markReady(H, me.id)) commit(); hostTick(); } else send('req', { a: 'ready', pid: me.id }); C.shown.ready = true; updateHoleEndWait(); } },
          ...(host ? [{ label: 'Start next hole now', onClick: () => { UI.closeOv(); nextHole(); } }] : []), leave];
      CU.showScorecard(R, last ? null : n, null, last ? 'Round complete' : `After hole ${n}`, btns);
      if (last && !host) { $('scB0').disabled = true; $('scB0').title = 'Only the host can start the next round'; }
      if (!last) { const w = document.createElement('p'); w.className = 'small'; w.id = 'heWait'; $('ovBox').appendChild(w); C.shown.ready = false; updateHoleEndWait(); }
    }
    if (last) { const w = document.createElement('p'); w.className = 'winner'; w.innerHTML = CU.winnerText(R) + funStats(R); $('ovBox').insertBefore(w, $('ovBox').children[1]); SFX.playCup();
      const side = sideWinnersHTML(R); if (side) w.insertAdjacentHTML('afterend', side); } // the closest-to-the-pin winners, beside the card
    replayButtonsHere(last, () => showHoleEnd(last));
  }
  // the end of a round: your stats (statsUI.js), then back to the card
  const statsBtn = again => ({ label: 'Stats &#x1F4CA;', onClick: () => import('../statsUI.js').then(m => m.showStats(again, { profile: myPlayer() ? C.R.players[myPlayer().id].name : null })) });
  // Replay buttons under the card (replays.js); after the replay, the card comes back if the hole hasn't moved on
  function replayButtonsHere(last, again) {
    const idx = C.R.holeIdx, n = holeNumAt(idx);
    X.replayButtons($('ovBox'), last ? null : n, () => { if (C.active && C.R && C.R.holeIdx === idx && C.H && (C.H.phase === 'holeEnd' || C.H.phase === 'roundEnd')) again(); }, last); // (roundEnd: the last card)
  }
  // ---------- Tour Match Play: the end of a hole and of the match ----------
  function showMatchHoleEnd(last) {
    const R = C.R, H = C.H, M = R.match || RS.newMatch(), m = RS.matchNow(R), host = isHost(), me = myPlayer();
    const n = holeNumAt(R.holeIdx), res = H.result || {}, esc = UI.esc;
    // the match is won: the trophy ceremony first (about 8 s, any key skips it), then this card
    if (last && M.over && !M.fun && C.shown.cer !== R.holeIdx && !C.cer) { C.shown.cer = R.holeIdx; startCeremony(M.over, () => showMatchHoleEnd(last)); return; }
    // a bad hole (lost it, double bogey or worse, or picked up): the caddy has a word next time (once a round)
    if (C.shown.badKey !== R.holeIdx) { C.shown.badKey = R.holeIdx; C.caddyBad = C.caddyBad || {};
      H.hs.forEach((h, i) => { if (res.w >= 0 && res.w !== i && (h.picked || h.strokes >= C.world.par + 2)) C.caddyBad[i] = true; }); }
    const holeTxt = res.w == null ? '' : res.w < 0 ? `Hole ${n} is <b>halved</b>.` : `<b>${esc(R.players[res.w].name)}</b> wins hole ${n}.`;
    const over = M.over, leave = C.net ? [{ label: 'Leave game', onClick: leaveOnline }] : [];
    let title, btns, line;
    if (last) {
      if (host && !C.net) clearSave(); else if (host) clearHostSave();
      title = over ? 'Match over' : 'Round complete';
      line = `${holeTxt} ${over ? `<b>${esc(over.text)}</b>!` : esc(m.text)}`;
      const rematch = () => { const s = R.setup; if (C.net) playAgain(); else { quit(); start(s); } };
      if (M.canPlayOn) {
        const left = RS.baseHoleCount(R) - R.holeIdx - 1;
        btns = host ? [{ label: `Play the last ${left} hole${left > 1 ? 's' : ''} for fun`, onClick: () => { if (RS.playOn(H, R, Date.now())) { UI.closeOv(); nextHole(); } } },
          { label: 'Rematch', onClick: rematch }, { label: 'Back to the menu', onClick: () => { if (C.net) leaveOnline(); else { quit(); E.showMenu(); } } }]
          : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, ...leave];
        line += ` <span class="small">${host ? `The match is decided. Play the last ${left} for fun (they don't count), or finish here.` : 'The host decides whether to play the last holes for fun.'}</span>`;
      } else btns = host ? [{ label: 'Rematch', onClick: rematch }, { label: 'Back to the menu', onClick: () => { if (C.net) leaveOnline(); else { quit(); E.showMenu(); } } }]
        : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, ...leave];
    } else {
      title = RS.isSuddenDeath(R, R.holeIdx + 1) && !RS.isSuddenDeath(R) ? 'All square: sudden death!' : `After hole ${n}`;
      line = `${holeTxt} ${esc(over ? `${over.text} (playing on for fun)` : m.text)}`;
      const nextN = holeNumAt(R.holeIdx + 1), label = `${RS.isSuddenDeath(R, R.holeIdx + 1) ? 'Sudden death: hole' : 'Hole'} ${nextN} <span>&#x25B6;</span>`;
      btns = !C.net ? [{ label, onClick: () => { UI.closeOv(); nextHole(); } }, { label: 'Menu', onClick: () => E.showMenu() }]
        : [{ label: `Next hole <span>&#x25B6;</span>`, onClick: () => { if (!me) return; if (host) { if (RS.markReady(H, me.id)) commit(); hostTick(); } else send('req', { a: 'ready', pid: me.id }); C.shown.ready = true; updateHoleEndWait(); } },
          ...(host ? [{ label: 'Start next hole now', onClick: () => { UI.closeOv(); nextHole(); } }] : []), ...leave];
    }
    if (C.shown.tvEnd !== R.holeIdx) { C.shown.tvEnd = R.holeIdx; holeEndComment(over, res, m, !last && RS.isSuddenDeath(R, R.holeIdx + 1) && !RS.isSuddenDeath(R)); }
    CU.showScorecard(R, last ? null : n, null, title, btns);
    $('ovBox').classList.add('tvCardOv'); // the TV look (style.css)
    { const h = $('ovBox').querySelector('h1,h2'); if (h && !h.querySelector('.tvLogo')) h.insertAdjacentHTML('afterbegin', '<span class="tvLogo">FF TV</span> '); }
    if (last && !host) { $('scB0').disabled = true; $('scB0').title = 'Only the host can start the next round'; }
    // the head-to-head record (kept on this computer), counted once when the match is decided
    let rec = '';
    if (over) {
      const w = R.players[over.w].name, others = R.players.filter((p, i) => i !== over.w).map(p => p.name);
      if (!C.shown.h2h && !M.fun) { for (const l of others) H2H.addResult(w, l, R.id || '', undefined, courseOf(R.setup).id); X.statsTourMatchOver(R); C.shown.h2h = true; }
      // one against one: their record; with more players, the winner's record against each of the others
      rec = R.players.length === 2 ? H2H.recordText(R.players[0].name, R.players[1].name) : 'Head-to-head: ' + others.map(l => { const r = H2H.record(w, l); return `${w} ${r.a}-${r.b} ${l}`; }).join(' · ');
    }
    const el = document.createElement('p'); el.className = 'winner' + (over && last ? ' matchWon' : '');
    el.innerHTML = line + (rec ? `<br><small>${esc(rec)}.</small>` : '');
    $('ovBox').insertBefore(el, $('ovBox').children[1]);
    if (!last && C.net) { const w = document.createElement('p'); w.className = 'small'; w.id = 'heWait'; $('ovBox').appendChild(w); C.shown.ready = false; updateHoleEndWait(); }
    if (last && over && !C.shown.cupOver) { C.shown.cupOver = true; SFX.playCup(); }
    if (over && !M.fun && !C.shown.roar) { C.shown.roar = true; crowdReact('roar'); }
    replayButtonsHere(last, () => showMatchHoleEnd(last));
  }
  // C: concede the other player's putt (their ball on the green, their turn)
  function concederId() { if (!C.H) return -1; if (C.net) { const me = myPlayer(); return me ? me.id : -1; } return C.H.hs.length === 2 && C.H.cur >= 0 ? 1 - C.H.cur : -1; }
  function canConcede() {
    const H = C.H; if (!tourOn() || !H || (H.phase !== 'playing' && H.phase !== 'teeing') || H.cur < 0) return false;
    const by = concederId(), hs = H.hs[H.cur];
    return H.hs.length === 2 && by >= 0 && by !== H.cur && hs && !hs.done && hs.lie === 'green' && !(game.state === 'address' && E.swing.swinging) && game.state !== 'flight';
  }
  function concedeKey() {
    if (!canConcede()) { if (C.H && C.H.hs.length > 2) { UI.toast('Conceding a putt is for one-against-one matches: use the menu to concede the hole', 2400); return; } UI.toast("You can concede your opponent's putt when their ball is on the green and it's their turn", 2000); return; }
    const by = concederId();
    if (!isHost()) { send('req', { a: 'concede', pid: by }); return; }
    if (game.state === 'address' || game.state === 'aim') E.exitAddress();
    if (RS.concedePutt(C.H, C.R, C.world, by, Date.now())) commit();
  }
  // the menu's "Concede this hole" (your own hole; on one computer, the player whose turn it is)
  function canConcedeHole() { const H = C.H; if (!tourOn() || !H || (H.phase !== 'playing' && H.phase !== 'teeing')) return false; const pid = C.net ? (myPlayer() ? myPlayer().id : -1) : H.cur; return pid >= 0 && !!H.hs[pid] && !H.hs[pid].done; }
  function concedeHoleAsk() {
    if (!canConcedeHole()) return;
    const pid = C.net ? myPlayer().id : C.H.cur, name = C.R.players[pid].name, two = C.R.players.length === 2, other = two ? C.R.players[1 - pid].name : '';
    confirmBox('Concede this hole?', two ? `${UI.esc(name)} gives the hole to ${UI.esc(other)}.` : `${UI.esc(name)} picks up and can't win this hole; the others play on.`, 'Concede the hole', () => {
      UI.closeOv();
      if (!isHost()) { send('req', { a: 'concedeHole', pid }); return; }
      E.exitAddress();
      if (RS.concedeHole(C.H, C.R, C.world, pid, Date.now())) commit();
    });
  }

  // "Next hole in 14 s · waiting for Ann, Ben"
  function updateHoleEndWait() {
    const el = $('heWait'), H = C.H; if (!el || !H || H.phase !== 'holeEnd') return;
    // nobody is rushed: just who we're waiting for (seconds only if the host turned on auto next hole)
    const now = Date.now(), waiting = RS.waitingFor(H, C.R, now).map(i => C.R.players[i].name);
    const away = C.R.players.filter(rp => !rp.left && !RS.isActive(rp, now)).map(rp => rp.name);
    const auto = RS.AUTO_NEXT[C.R.setup.autoNext] || 0, left = Math.max(0, Math.ceil((auto - (now - H.holeEndAt)) / 1000));
    el.innerHTML = (waiting.length ? `Waiting for ${UI.esc(waiting.join(', '))}` : 'Everyone is ready: next hole&hellip;')
      + (auto && waiting.length ? ` &middot; next hole in ${left} s` : '') + (away.length ? ` <span class="small">&middot; away: ${UI.esc(away.join(', '))}</span>` : '');
    if (!waiting.length && !C.shown.goBanner) { C.shown.goBanner = true; CU.showBanner('<div class="bt">Next hole&hellip;</div>', 2600); }
    const b = $('scB0'); if (b && C.shown.ready) { b.disabled = true; b.innerHTML = 'Ready &#x2714;'; }
  }
  setInterval(() => { if (C.active && C.net && C.H && C.H.phase === 'holeEnd') updateHoleEndWait(); }, 500);

  // ---------- mulligans and unplayable: asked of the host (on one computer, done straight away) ----------
  function mulligansLeft(p) { return C.world ? RS.mulligansLeft(C.R, C.world, p.id) : 0; }
  const mullFor = p => !!(C.H && C.H.mull && C.H.mull.pid === p.id);
  function mulligan() {
    const p = myPlayer(); if (!p || !mullFor(p)) return false;
    if (mulligansLeft(p) <= 0) { UI.toast('No mulligans left on this nine', 1500); return true; }
    if (game.state === 'flight' || game.state === 'address') return true;
    if (!isHost()) { send('req', { a: 'mulligan', pid: p.id }); return true; }
    if (RS.applyMulligan(C.H, C.R, C.world, p.id, Date.now())) {
      E.finishShotIfNeeded(); UI.hideCarryCard(); if (p.inCart) leaveCart(p);
      commit();
    }
    return true;
  }
  function unplayable() {
    const p = curP(), W = C.world; if (!p || !mine(p) || p.hs.done || !(game.state === 'aim' || game.state === 'address')) return;
    if (p.hs.lie === 'tee' && !p.hs.teedOff) { UI.toast('You are on the tee: just hit it!', 1500); return; }
    const d = unplayableDrop(W, { x: p.hs.bx, z: p.hs.bz }, { x: W.cupX, z: W.cupZ }, p.hs.lie === 'sand' ? 'sand' : null);
    if (!d) { UI.toast('Nowhere to drop within two club lengths. Play it, or take stroke and distance.', 2500); return; }
    E.exitAddress();
    if (!isHost()) { send('req', { a: 'unplayable', pid: p.id }); return; }
    if (RS.applyUnplayable(C.H, C.R, C.world, p.id, Date.now())) commit();
  }


  Object.assign(X, { showResult, renderBalls, endReplay, onStrike, noteStrike, onShotEnd, funStats, showHoleEnd, showMatchHoleEnd, concederId,
    canConcede, concedeKey, canConcedeHole, concedeHoleAsk, updateHoleEndWait, replayButtonsHere, mulligansLeft, mullFor, mulligan, unplayable });
}
