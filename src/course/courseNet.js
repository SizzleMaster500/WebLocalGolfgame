// course/courseNet.js: online: starting, joining and leaving, the round state from the host (present()), reconnecting, the F9 panel, presence in and out.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist } from '../units.js';
import { clubById } from '../physics.js';
import * as RS from './roundState.js';
import { sanitizeLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as V from './volt.js';
import * as SHOW from './showState.js';
import { AWAY_LIMIT, $ } from './playShared.js';
import { tipsRoundStarted } from '../tutorial.js';

export function installNet(X) {
  const { C, E, applySeatOp, applySeats, canFall, clearHostSave, clearSave, ctlP, game, holdsVolt, isHost, jumpStep, knockdown, mine, moveState,
    myPlayer, myTurn, pubR, refreshLook, save, send, showEmote, startJump, useCharge, voltGrabbed } = X;
  // (parts installed after this one: called through X)
  const atBall = (...a) => X.atBall(...a);
  const begin = (...a) => X.begin(...a);
  const beginTurn = (...a) => X.beginTurn(...a);
  const ctpUpdate = (...a) => X.ctpUpdate(...a);
  const endFlyover = (...a) => X.endFlyover(...a);
  const endReplay = (...a) => X.endReplay(...a);
  const holdSlack = (...a) => X.holdSlack(...a);
  const noteStrike = (...a) => X.noteStrike(...a);
  const prepSetup = (...a) => X.prepSetup(...a);
  const quit = (...a) => X.quit(...a);
  const renderBalls = (...a) => X.renderBalls(...a);
  const renderPlayers = (...a) => X.renderPlayers(...a);
  const rfOn = (...a) => X.rfOn(...a);
  const showHoleEnd = (...a) => X.showHoleEnd(...a);
  const showResult = (...a) => X.showResult(...a);
  const start = (...a) => X.start(...a);
  const startHole = (...a) => X.startHole(...a);
  const updateHoleEndWait = (...a) => X.updateHoleEndWait(...a);
  // ---------- online ----------
  // Host: start the round for everyone in the lobby (players carry their computer's id as owner)
  function startOnline(setup, net) {
    attachNet(net);
    if (setup.scoring === 'match' && setup.players.length !== 2 && !setup.teams) setup.scoring = 'stroke';
    prepSetup(setup);
    UI.closeOv();
    C.R = { v: 1, online: true, setup, holeIdx: 0, pins: CU.roundHoleNums({ setup }).map(() => Math.floor(Math.random() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false, knock: settings.cartKnock !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, owner: p.owner, token: p.token || null, look: sanitizeLook(p.look), index: p.index ?? null, tour: p.tour || null, card: {}, picked: {} })), hole: null };
    if (setup.mode === 'tour') { C.R.match = RS.newMatch(); C.R.id = String(Date.now()) + Math.floor(Math.random() * 1e6); }
    X.roundExtras(C.R);
    C.H = null; C.shown = {};
    send('start', { R: pubR() });
    tipsRoundStarted();
    begin(); startHole(false);
  }
  // Guest: listen for the host starting the round
  function joinOnline(net, onExit, sayHello) { attachNet(net); C.onExit = onExit; C.sayHello = sayHello; }
  // Host: a page was closed or refreshed and opened again. Same game code, same round.
  function resumeHosting(saved, net) {
    attachNet(net);
    UI.closeOv();
    C.R = saved.R; C.H = null; C.shown = {};
    begin(); startHole(true);
    // everyone else comes back by themselves (their pages keep trying); until then they're away
    const now = Date.now();
    C.R.players.forEach((rp, i) => { if (rp.owner !== net.id && !rp.left) { RS.setAway(C.H, C.R, C.world, i, true, now); rp.awaySince = now; } });
    commit();
    UI.toast(`Game <b>${net.code}</b> is back. Your friends reconnect by themselves.`, 3600);
  }
  // Host: a guest says hello during the round. With a known token, it's a player coming back.
  function rejoin(m, from) {
    const i = C.R.players.findIndex(rp => m.token && rp.token === m.token && !rp.left);
    if (i < 0) return false;
    const rp = C.R.players[i];
    // their old computer (if it's still listed) no longer controls them
    rp.owner = from;
    C.net.sendTo(from, 'start', { R: pubR(), rejoin: true });
    if (C.H) { RS.setAway(C.H, C.R, C.world, i, false, Date.now()); commit(); }
    UI.toast(`<b>${UI.esc(rp.name)}</b> is back`, 2200);
    return true;
  }
  function attachNet(net) {
    if (C.net === net) return;
    C.net = net;
    net.on('start', m => {
      if (net.isHost) return;
      if (m.rejoin && C.active && C.R) { C.R = m.R; C.lastStateAt = Date.now(); C.watchdog = 0; updateNetNote(); if ($('lhWait') || $('wbMenu')) UI.closeOv(); return; } // back in the same round
      C.R = m.R; C.H = null; C.shown = {}; C.lastStateAt = Date.now(); UI.closeOv(); tipsRoundStarted(); begin();
    });
    net.on('state', m => receiveState(m));
    net.on('stateRequest', (m, from) => { if (net.isHost && C.H) net.sendTo(from, 'state', { H: C.H, R: pubR() }); });
    net.on('presence', m => applyPresence(m.p ? decodePres(m.p) : m));
    net.on('shot', (m, from) => {
      if (net.isHost) { // a guest's shot: the host checks it, applies the rules and gives it its id
        const rp = C.H && C.world && C.R.players[m.pid];
        // a charged shot only counts if they have a charge left (the host keeps the count)
        if (rp && rp.owner === from && useCharge(m.pid, m.res) && RS.applyShot(C.H, C.R, C.world, m.pid, m.res, Date.now())) {
          const id = C.H.shotNo; replayShot(id, m.pid, m.res); // (before the state is shown here, so its result waits)
          commit(); send('shot', { pid: m.pid, res: m.res, id });
        }
        return;
      }
      replayShot(m.id, m.pid, m.res);
    });
    // a guest asks; the host checks it's really theirs, then decides
    net.on('req', (m, from) => {
      if (!net.isHost || !C.H || !C.world) return;
      const rp = C.R.players[m.pid]; if (!rp || rp.owner !== from) return;
      const now = Date.now();
      if (m.a === 'beerCall') { if (C.beerCart) C.beerCart.call(m.pid); return; }
      if (m.a === 'voltGrab') { const ok = V.grabVolt(C.R.players[m.pid], C.R.setup); if (ok) { C.H.seq++; commit(); } net.sendTo(from, 'voltGrab', { pid: m.pid, ok, volts: C.R.players[m.pid].volts || 0 }); return; }
      if (m.a === 'voltDone') { if (V.finishVolt(C.R.players[m.pid], C.R.setup)) { C.H.seq++; commit(); } return; }
      if (m.a === 'look') { C.R.players[m.pid].look = sanitizeLook(m.look); C.H.seq++; commit(); return; }
      if (m.a === 'cart') { if (applySeatOp(m)) { C.H.seq++; commit(); applySeats(); } return; }
      if (m.a === 'concede') { if (RS.concedePutt(C.H, C.R, C.world, m.pid, now)) commit(); return; }
      if (m.a === 'concedeHole') { if (RS.concedeHole(C.H, C.R, C.world, m.pid, now)) commit(); return; }
      if (X.teamReq(m, now)) { hostTick(); return; } // scramble picks, picking up (teamPlay.js)
      if (m.a === 'hidden') { if (RS.setHidden(C.R, m.pid, !!m.hidden, now)) { C.H.seq++; commit(); } return; }
      if ((m.a === 'ready' && RS.markReady(C.H, m.pid)) || (m.a === 'mulligan' && RS.applyMulligan(C.H, C.R, C.world, m.pid, now)) || (m.a === 'unplayable' && RS.applyUnplayable(C.H, C.R, C.world, m.pid, now))) commit();
      hostTick();
    });
    net.on('hostAway', m => { C.hostAway = !!m.away; updateNetNote(); });
    net.on('rebuild', () => rebuild());
    net.on('ping', (m, from) => { if (net.isHost) net.sendTo(from, 'pong', { ts: m.ts }); });
    net.on('pong', m => { C.ping = Date.now() - m.ts; });
    net.on('emote', m => showEmote(m.pid, m.e));
    net.on('ach', m => X.achToast(m)); // a friend unlocked an achievement (statsRec.js)
    net.on('cfg', m => { if (!net.isHost && C.R) { C.R.cheeky = m.cheeky; C.R.knock = m.knock; } });
    net.on('knockdown', m => knockdown(m.pid, m.by, m.imp, false));
    net.on('voltGrab', m => voltGrabbed(m));
    net.on('beerCart', m => { if (!net.isHost && C.beerCart) C.beerCart.applyNet(m.a); });
    net.on('beerNotice', m => { if (!net.isHost && C.P[m.pid] && mine(C.P[m.pid])) UI.toast(`The beer cart is waiting on the path, ${fmtDist(+m.d || 0, { round: true })} away`, 2600); });
    // a guest's connection dropped: they're away (not gone) and can come back for 5 minutes
    net.on('peer-left', (m, from) => {
      if (!net.isHost || !C.R || !C.H) return;
      let ch = false; C.R.players.forEach((rp, i) => { if (rp.owner === from && RS.setAway(C.H, C.R, C.world, i, true, Date.now())) { ch = true; UI.toast(`<b>${UI.esc(rp.name)}</b> lost their connection`, 2200); } });
      if (ch) commit();
    });
    net.on('hello', (m, from) => {
      if (!net.isHost || !C.active || !C.R) return; // before the round, the lobby answers
      if (!rejoin(m, from)) net.sendTo(from, 'full', { why: 'The round has already started.' });
    });
    net.on('host-back', () => { C.reconnecting = false; if (C.sayHello) C.sayHello(); updateNetNote(); });
    const hostGone = why => {
      if (!C.active && !C.R) return;
      const exit = C.onExit; quit();
      UI.ov(`<h2>${why}</h2><p>The round is over. You can host or join another game from <b>Play online</b>.</p><p><button class="primary" id="hlBack">Back to the menu</button></p>`);
      $('hlBack').onclick = () => { if (exit) exit(); else E.showMenu(); };
    };
    net.on('ended', () => hostGone('The host ended the game'));
    // the host's connection dropped: keep trying (after 1, 3, 6 and 10 s, then every 10 s), don't end the game
    net.on('host-left', () => { if (C.active || C.R) reconnectLoop(); else hostGone('The host left the game'); });
  }
  // Leave the online game (from the menu or the scorecard). The host can end it for everyone.
  function confirmBox(title, text, yes, onYes) {
    UI.ov(`<h2>${title}</h2><p>${text}</p><p style="display:flex;gap:10px;margin-top:14px"><button class="primary" id="cfYes">${yes}</button><button class="secondary" id="cfNo">Cancel</button></p>`);
    $('cfYes').onclick = onYes; $('cfNo').onclick = () => UI.closeOv();
  }
  function leaveOnline() {
    if (!C.net) return;
    const exit = C.onExit;
    const done = () => { quit(); if (exit) exit(); else E.showMenu(); };
    if (C.net.isHost) confirmBox('End the game for everyone?', 'You are the host: leaving ends the round for all players.', 'End the game', () => { send('ended', {}); clearHostSave(); setTimeout(done, 150); });
    else confirmBox('Leave the game?', 'The others carry on without you (you pick up on the remaining holes).', 'Leave game', done);
  }
  // End a one-computer round early (the menu and the scorecard): show the card as it stands and clear the saved round.
  function endRound() {
    if (C.net || !C.active || !C.R) return;
    confirmBox('End the round?', 'The scorecard so far is shown, and this round will not be saved to resume later.', 'End round', () => {
      const R = C.R, n = C.world ? C.world.n : null, live = {};
      for (const p of C.P) if (p.hs && p.hs.strokes && !p.hs.done) live[p.name] = p.hs.strokes;
      clearSave();
      E.exitAddress(); game.state = 'between'; E.refreshHints();
      CU.showScorecard(R, n, live, 'Round ended', [{ label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }, { label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }]);
    });
  }
  // The host starts the same players on a new round (they're still connected)
  function playAgain() {
    if (!C.net || !C.net.isHost || !C.R) return;
    const setup = Object.assign({}, C.R.setup, { players: C.R.players.filter(rp => !rp.left).map(rp => ({ name: rp.name, color: rp.color, handed: rp.handed, owner: rp.owner, token: rp.token, look: rp.look })) });
    const net = C.net; startOnline(setup, net);
  }

  // a shot hit on another computer: play it back here
  // (the replay is only a picture: whose turn it is comes from the state, never from here)
  // Phase 13: every shot has one id from the host (its shot number on the hole). The 'shot' message and
  // the state both carry it with the flight, in either order; whichever arrives first starts the replay
  // (once), and the result waits for it (present). Never guessed.
  function replayShot(id, pid, res) {
    const p = C.P[pid]; if (!p || mine(p) || !C.world || !res || !res.samples) return;
    if (!SHOW.firstSight(C.seenShots || (C.seenShots = new Set()), C.shown.holeIdx, id)) return;
    remoteShot({ pid, res, id });
  }
  // the ball of the shot this screen is replaying is still in the air here
  function replayFlying() { return game.state === 'flight' && !!C.replay && !!game.res && game.t < game.res.duration; }
  function remoteShot(m) {
    const p = C.P[m.pid]; if (!p || mine(p) || !C.world) return;
    C.hush = false;
    if (game.state === 'aim' || game.state === 'address') E.exitAddress();
    E.setActor(p.golfer, p.ball, p.handed, p.color, p.look.trail);
    C.replay = { pid: p.id, no: m.id, t0: performance.now(), dur: m.res.duration || 6 };
    noteStrike(p, m.res);
    game.lie = p.hs.lie; game.yaw = m.res.yaw;
    p.golfer.setClub(clubById(m.res.club) || E.club());
    E.startFlight(m.res);
    E.refreshHUD();
  }
  // ---------- the round state: the host changes it, everyone shows it ----------
  // Host: after every change, save it, send all of it to everyone, and show it here too.
  function commit() {
    if (!C.H) return;
    C.lastSent = Date.now();
    save();
    if (C.net && C.net.isHost) send('state', { H: C.H, R: pubR() });
    present();
  }
  // Host: the clock. Moves the game on when the time's up (after a shot, at the end of a hole),
  // and sends the state every 2 s as a heartbeat. Runs on a timer, not the render loop, so it keeps
  // going in a background tab (browsers slow timers there to about once a second, which is fine).
  function hostTick() {
    if (!C.active || !C.H || !C.world || !isHost()) return;
    const now = Date.now();
    C.R.players.forEach((rp, i) => { if (rp.away && rp.awaySince && now - rp.awaySince > AWAY_LIMIT && RS.setLeft(C.H, C.R, C.world, i, now)) { UI.toast(`<b>${UI.esc(rp.name)}</b> didn't come back and has left the game`, 3000); commit(); } });
    const r = RS.tick(C.H, C.R, C.world, now);
    if (r === 'turn') commit();
    else if (r === 'nextHole') nextHole();
    else if (C.net && now - (C.lastSent || 0) > 2000) { C.lastSent = now; send('state', { H: C.H, R: pubR() }); }
  }
  setInterval(hostTick, 250);
  // Host: on to the next hole (everyone ready, or the wait is over)
  function nextHole() {
    const R = C.R; if (!C.H || C.H.phase !== 'holeEnd') return;
    R.holeIdx++; R.hole = null;
    startHole(false);
  }
  // Guest: a state from the host. Keep it only if it's newer than what we have.
  function receiveState(m) {
    if (!C.net || C.net.isHost || !m.H || !m.R) return;
    C.lastStateAt = Date.now();
    if (C.watchdog) { C.watchdog = 0; updateNetNote(); }
    if (!RS.isNewer(m.H, C.H) || !C.active) return;
    const holeChanged = !C.H || m.H.holeIdx !== C.shown.holeIdx || !C.world;
    // keep this computer's own idea of its beer and such; take everything else from the host
    C.R = Object.assign(m.R, { hole: null });
    if (holeChanged) { C.R.holeIdx = m.H.holeIdx; startHole(false, { H: m.H }); return; }
    C.H = m.H;
    // a shot in this state: my own (it's given its id now), or someone else's not seen yet (replay it from here)
    const sh = C.H.shot;
    if (sh && C.H.phase === 'shotInFlight') {
      const r = C.replay, p = C.P[sh.pid];
      if (p && mine(p)) { if (r && r.pid === sh.pid && r.no == null && !r.done) { r.no = sh.no; SHOW.firstSight(C.seenShots || (C.seenShots = new Set()), C.shown.holeIdx, sh.no); } }
      else if (sh.res) replayShot(sh.no, sh.pid, sh.res);
    }
    present();
  }
  // Every computer: show the newest state. Safe to call any time, as often as you like: it only
  // does what's new. A new turn waits while this screen is still replaying a shot or the flyover.
  function present(force) {
    const H = C.H; if (!C.active || !H || !C.world || H.holeIdx !== C.shown.holeIdx) return;
    // a shot this screen is still replaying: its result (the ball, "Holed", the score, the match) waits
    // until the ball has stopped (or flight time + 1 s), then everything shows together
    const held = SHOW.holding(C.replay, H, performance.now(), holdSlack(), replayFlying()) ? C.replay.pid : -1, wasHeld = C.heldPid != null && C.heldPid >= 0;
    C.heldPid = held;
    if (held < 0) C.shownSnap = SHOW.snapshot(C.R);
    const fresh = force || C.shown.seq !== H.seq || (wasHeld && held < 0); C.shown.seq = H.seq;
    // every player's ball, lie and strokes, the scores
    C.order = H.order;
    if (fresh) { const hs = SHOW.shownHoles(C.P.map(p => p.hs), H.hs, held); C.P.forEach((p, i) => { p.hs = hs[i]; }); }
    if (fresh) C.P.forEach((p, i) => {
      const rp = C.R.players[i];
      p.golfer.root.visible = !rp.left;
      if (rp.left) p.tag.style.display = 'none';
      // a player who lost their connection fades out, with "reconnecting..." by their name
      p.golfer.setFade(rp.away ? 0.35 : 1);
      p.tag.classList.toggle('away', !!rp.away);
    });
    if (fresh) { C.P.forEach(p => refreshLook(p)); renderBalls(); applySeats(); }
    if (fresh && held < 0) ctpUpdate(); // closest to the pin: the sign and the balls (once the ball has stopped)
    let did = fresh;
    // the result of the last shot (or a mulligan, an unplayable): once this screen's replay is over
    // a replay holds the next turn back for at most its real flight time (a slow screen mustn't hold anyone up)
    // On one computer the result must wait for the ball to finish rolling: main.js sets the 'flight' state only
    // AFTER onStrike() has applied the shot, so checking game.state here let "Gimme!" appear at the moment of the strike.
    const replaying = !!C.replay && !C.replay.done && (game.state === 'flight' || !C.net || performance.now() - C.replay.t0 < 400) && SHOW.stillReplaying(C.replay, performance.now(), holdSlack(), replayFlying());
    if (H.msgNo && H.msgNo !== C.shown.msgNo && !(replaying && C.replay.no === H.msgNo)) {
      C.shown.msgNo = H.msgNo; showResult(H); did = true;
    }
    // whose turn: shown once per turn (turnNo), when this screen is free to show it
    const busy = C.fly || replaying || (game.state === 'rest' && performance.now() < (C.restUntil || 0));
    if ((H.phase === 'playing' || H.phase === 'teeing') && H.cur >= 0) {
      const key = `${H.holeIdx}:${H.turnNo}`;
      if (key !== C.shown.turnKey && (!busy || force)) { C.shown.turnKey = key; endReplay(); C.cur = -1; beginTurn(H.cur); did = true; }
    } else if (H.phase === 'playing' && H.cur < 0 && C.shown.waitKey !== H.seq && !busy) {
      C.shown.waitKey = H.seq;
      const who = C.R.players.filter((rp, i) => rp.away && !H.hs[i].done).map(rp => rp.name);
      if (who.length) UI.toast(`Waiting for <b>${UI.esc(who.join(', '))}</b> to reconnect&hellip;`, 3000);
    }
    if ((H.phase === 'holeEnd' || H.phase === 'roundEnd') && C.shown.endKey !== H.holeIdx && !busy) {
      C.shown.endKey = H.holeIdx; endReplay(); showHoleEnd(H.phase === 'roundEnd'); did = true;
    }
    if (H.phase === 'holeEnd' && C.shown.endKey === H.holeIdx && fresh) updateHoleEndWait();
    if (fresh || C.shown.pickPhase !== H.phase) { C.shown.pickPhase = H.phase; X.showPick(); } // the scramble pick panel (teamPlay.js)
    if (did) { renderPlayers(); E.refreshHUD(); }
  }
  // is there something new in the state this screen hasn't shown yet?
  function pendingPresent() {
    const H = C.H; if (!H) return false;
    return H.msgNo !== C.shown.msgNo || ((H.phase === 'playing' || H.phase === 'teeing') && H.cur >= 0 && `${H.holeIdx}:${H.turnNo}` !== C.shown.turnKey)
      || ((H.phase === 'holeEnd' || H.phase === 'roundEnd') && C.shown.endKey !== H.holeIdx);
  }
  // ---------- connection: notes for guests, the watchdog, catching up, the debug panel (F9) ----------
  async function reconnectLoop() {
    if (C.reconnecting || !C.net) return;
    C.reconnecting = true; updateNetNote();
    const net = C.net;
    for (const wait of [1000, 3000, 6000, 10000]) {
      await new Promise(r => setTimeout(r, wait));
      if (C.net !== net || !C.reconnecting) return;
      if (await net.reconnectHost(5000)) return; // host-back says hello again
    }
    if (C.net !== net) return;
    // still nothing: wait for the host, and keep trying quietly every 10 s
    waitForHost();
    while (C.net === net && C.reconnecting) { await new Promise(r => setTimeout(r, 10000)); if (C.net === net && C.reconnecting && await net.reconnectHost(5000)) { if ($('wbMenu')) UI.closeOv(); return; } }
  }
  function waitForHost() {
    UI.ov(`<h2>Waiting for the host to come back&hellip;</h2><p>The host's game closed or lost its connection. When they open it again, you'll be back in the round with your scores.</p>
      <p style="display:flex;gap:10px"><button class="primary" id="wbRejoin">Try again now</button><button class="secondary" id="wbMenu">Back to menu</button></p>`);
    $('wbRejoin').onclick = async () => { $('wbRejoin').disabled = true; if (C.net && await C.net.reconnectHost(6000)) UI.closeOv(); else if ($('wbRejoin')) $('wbRejoin').disabled = false; };
    $('wbMenu').onclick = () => { const exit = C.onExit; C.reconnecting = false; quit(); if (exit) exit(); else E.showMenu(); };
  }
  const netNote = document.createElement('div'); netNote.id = 'netNote'; document.body.appendChild(netNote);
  function updateNetNote() {
    let t = '';
    if (C.net && !C.net.isHost && C.active) {
      if (C.reconnecting) t = 'Reconnecting to the host&hellip;';
      else if (C.watchdog === 2) t = 'Lost touch with the host&hellip;';
      else if (C.watchdog === 1) t = 'Reconnecting&hellip;';
      else if (C.hostAway) t = 'The host is away (their game is in the background). The game carries on.';
    }
    netNote.innerHTML = t; netNote.classList.toggle('on', !!t);
  }
  // Guest: no state for 6 s? Ask for it again. Nothing for 15 s? Offer a way out.
  setInterval(() => {
    if (!C.active || !C.net || C.net.isHost || !C.R || C.reconnecting) return;
    const now = Date.now(), since = now - (C.lastStateAt || now);
    if (since > 15000) { if (C.watchdog !== 2) { C.watchdog = 2; updateNetNote(); lostHost(); } }
    else if (since > 6000 && !C.watchdog) { C.watchdog = 1; updateNetNote(); }
    if (since > 6000 && (!C.lastAsk || now - C.lastAsk > 3000)) { C.lastAsk = now; send('stateRequest', {}); }
  }, 1000);
  function lostHost() {
    if (UI.ovOpen()) return;
    UI.ov(`<h2>Lost touch with the host</h2><p>Nothing has come from the host for a while. You can keep waiting, or go back to the menu.</p>
      <p style="display:flex;gap:10px"><button class="primary" id="lhWait">Keep waiting</button><button class="secondary" id="lhMenu">Back to menu</button></p>`);
    $('lhWait').onclick = () => { UI.closeOv(); C.lastStateAt = Date.now() - 6000; };
    $('lhMenu').onclick = () => { const exit = C.onExit; quit(); if (exit) exit(); else E.showMenu(); };
  }
  // A tab coming back from the background: tell the others, catch up straight away
  document.addEventListener('visibilitychange', () => {
    if (!C.active) return;
    if (C.net && C.net.isHost) send('hostAway', { away: document.hidden });
    // a game hidden for over a minute stops holding up the next hole (roundState.js isActive)
    const me = myPlayer();
    if (C.net && me) {
      if (C.net.isHost) { if (C.H && RS.setHidden(C.R, me.id, document.hidden, Date.now())) { C.H.seq++; commit(); } }
      else send('req', { a: 'hidden', pid: me.id, hidden: document.hidden });
    }
    if (!document.hidden) { hostTick(); catchUp(); }
  });
  // skip whatever this screen was still animating if the game has moved on meanwhile
  function catchUp() {
    const H = C.H; if (!H) return;
    if (C.fly && H.turnNo > 1) endFlyover();
    if (game.state === 'flight' && C.replay && !(H.phase === 'shotInFlight' && H.shotNo === C.replay.no)) { C.restUntil = 0; endReplay(); }
    present();
  }
  // Guest: rebuild everything from the state (the host's "Fix game")
  function rebuild() {
    if (!C.H) return;
    if (C.H.holeIdx !== C.shown.holeIdx || !C.world) { C.R.holeIdx = C.H.holeIdx; startHole(false, { H: C.H }); return; }
    C.shown = { holeIdx: C.shown.holeIdx }; C.replay = null; C.restUntil = 0;
    if (game.state === 'flight') E.finishShotIfNeeded();
    present(true);
  }
  // Host: the safety net in the menu. Sends the state again and has everyone rebuild from it.
  function fixGame() {
    if (!C.net || !C.net.isHost || !C.H) return;
    C.H.seq++; send('state', { H: C.H, R: pubR() }); send('rebuild', {});
    rebuild(); UI.closeOv(); UI.toast('Sent the game to everyone again', 1800);
  }
  // the network debug panel (F9): who I am, the state, ping, the last messages
  const dbgEl = document.createElement('pre'); dbgEl.id = 'netDebug'; document.body.appendChild(dbgEl);
  function toggleDebug() { dbgEl.classList.toggle('on'); }
  setInterval(() => {
    if (!dbgEl.classList.contains('on')) return;
    const H = C.H, n = C.net, now = Date.now();
    if (n && !n.isHost && (!C.pingAt || now - C.pingAt > 2000)) { C.pingAt = now; send('ping', { ts: now }); }
    const who = H && H.cur >= 0 && C.R ? C.R.players[H.cur].name : '-';
    dbgEl.textContent = [
      `me: ${n ? n.id : 'local'} (${!n ? 'one computer' : n.isHost ? 'host' : 'guest'})`,
      `seq ${H ? H.seq : '-'}  hole ${H ? H.n : '-'}  phase ${H ? H.phase : '-'}  turn ${who}  shown ${C.cur >= 0 && C.P[C.cur] ? C.P[C.cur].name : '-'}`,
      n && !n.isHost ? `ping ${C.ping != null ? C.ping + ' ms' : '...'}  last state ${C.lastStateAt ? ((now - C.lastStateAt) / 1000).toFixed(1) + ' s ago' : '-'}` : n ? `guests ${n.conns.size} (fast ${n.fast.size})` : '',
      C.crowd ? `gallery: ${Object.entries(C.crowd.crowd.roomDebug()).map(([k, v]) => `${k} ${v}`).join('  ')}` : '',
      ...(n ? n.log.slice().reverse().map(([t, d, ty]) => `${((now - t) / 1000).toFixed(1).padStart(5)} s  ${d === 'in' ? '<-' : '->'} ${ty}`) : []),
    ].join('\n');
  }, 250);
  // the message after a shot, in this player's units; and the automatic celebrate or facepalm
  // ---------- online: sending my golfer, showing the others ----------
  function presence(p) {
    const atBall = C.cur === p.id && (game.state === 'aim' || game.state === 'address');
    const mv = C.cur === p.id && myTurn() ? game.state : moveState();
    return { pid: p.id, st: mv, x: +p.x.toFixed(2), z: +p.z.toFixed(2), h: +p.heading.toFixed(3), ph: +p.walkPhase.toFixed(2), mv: mv === 'walk' && p.moving ? (p.running ? 2 : 1) : 0, jp: p.jumps || 0, rf: p === ctlP() && rfOn(), can: p.can ? (p.drinking && p.can.left > 0 ? 2 : 1) : p.teaT > 0 ? 3 : 0, bz: +(p.buzz || 0).toFixed(2), br: +(p.beers || 0).toFixed(2), dc: p.dropN || 0, dl: p.dropLeft || 0, ck: holdsVolt(p) ? 1 : 0,
      inCart: p.inCart, ride: p.ride, cid: p.cid, cart: [+p.cart.x.toFixed(2), +p.cart.z.toFixed(2), +p.cart.yaw.toFixed(3), +p.cart.speed.toFixed(2), +p.cart.steer.toFixed(3)],
      yaw: atBall ? +game.yaw.toFixed(4) : null, a: atBall ? +(p.golfer.lastAlpha || 0).toFixed(3) : 0, club: atBall ? E.club().id : null };
  }
  function netFrame(dt) {
    const me = myPlayer();
    // the host's Cheeky emotes option counts for everyone in the game
    if (isHost() && C.R && (C.R.cheeky !== (settings.cheekyEmotes !== false) || C.R.knock !== (settings.cartKnock !== false))) { C.R.cheeky = settings.cheekyEmotes !== false; C.R.knock = settings.cartKnock !== false; send('cfg', { cheeky: C.R.cheeky, knock: C.R.knock }); }
    // the host drives the beer cart for everyone: where it is, ten times a second
    if (isHost() && C.beerCart) { C.bcT = (C.bcT || 0) - dt; if (C.bcT <= 0) { C.bcT = 0.1; C.net.sendFast('beerCart', { a: C.beerCart.netState() }); } }
    C.presT -= dt;
    if (me && C.presT <= 0) {
      C.presT = game.state === 'address' && C.cur === me.id ? 0.05 : 0.1; // faster while swinging
      const m = presence(me), key = JSON.stringify(m);
      if (key !== C.lastPres || (C.presIdle = (C.presIdle || 0) + 1) > 10) { C.lastPres = key; C.presIdle = 0; C.net.sendFast('presence', { p: encodePres(m) }, true); }
    }
    // the other players, drawn about 100 ms behind what they sent, in between their last two updates
    C.frameNo = (C.frameNo || 0) + 1;
    const cam = E.camera; projM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(projM);
    for (const q of C.P) {
      const n = q.net; if (!n || mine(q) || q.rag) continue;
      // their shot is replaying here: they stay where they hit from, in the follow-through, until the
      // ball has stopped and the result is shown (their own position and pose are ignored till then)
      if (C.replay && C.replay.pid === q.id && (!C.replay.done || C.heldPid === q.id)) { q.addrK = null; continue; }
      // a fast travel (a jump of over 30 m): fade in at the new spot, never a sudden pop
      if (q.tpFade != null) { q.tpFade = Math.min(1, q.tpFade + dt / 0.4); q.golfer.setFade(C.R.players[q.id] && C.R.players[q.id].away ? 0.35 : q.tpFade); if (q.tpFade >= 1) q.tpFade = null; }
      const sm = sampleBuf(q.buf, performance.now() - 100);
      q.golfer.setClubDetail(cam.position.distanceTo(q.golfer.root.position) < 16); // far away: the simple club
      if (q.inCart && n.inCart && n.cid === q.cid) { // driving: the cart follows them
        const k = q.cart;
        if (sm) { k.x = sm.c[0]; k.z = sm.c[1]; k.yaw = sm.c[2]; }
        k.speed = n.cart[3]; k.steer = n.cart[4]; k.sync(dt);
        q.x = k.x; q.z = k.z;
      } else if (q.inCart || q.ride != null) { q.x = q.cart.x; q.z = q.cart.z; }
      else if (n.st === 'aim' || n.st === 'address') {
        if (n.club) q.golfer.setClub(clubById(n.club));
        if (q.addrK == null) { q.addrK = 0; q.addrFrom = q.golfer.root.position.clone(); } // stepping up: ease into place over 0.2 s
        q.golfer.place({ x: q.hs.bx, z: q.hs.bz }, n.yaw, E.visualGround(q.hs.bx, q.hs.bz));
        if (q.addrK < 1) { q.addrK = Math.min(1, q.addrK + dt / 0.2); const k = q.addrK * q.addrK * (3 - 2 * q.addrK); q.golfer.root.position.lerpVectors(q.addrFrom, q.golfer.root.position, k); }
        // their swing angle arrives 10-20 times a second: ease towards it so the swing looks smooth
        q.alphaSm = q.alphaSm == null ? n.a : q.alphaSm + (n.a - q.alphaSm) * Math.min(1, dt * 18);
        q.golfer.pose(q.alphaSm);
      } else if (n.st !== 'flight' && n.st !== 'rest') {
        q.addrK = null;
        if (sm) { q.x = sm.x; q.z = sm.z; q.heading = sm.h; } else { q.x = n.x; q.z = n.z; q.heading = n.h; }
        const g = q.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
        // their jumps arrive as a counter: play the same jump here so it looks smooth (quieter further away)
        if (q.lastJp !== undefined && n.jp !== q.lastJp) startJump(q);
        q.lastJp = n.jp;
        const me = myPlayer(), jp = jumpStep(q, dt, me ? Math.max(0, 1 - Math.hypot(me.x - q.x, me.z - q.z) / 40) : 1);
        g.root.position.set(q.x, E.visualGround(q.x, q.z) + (q.jump ? q.jump.y : 0), q.z); g.root.rotation.set(0, Math.PI / 2 - q.heading, 0);
        // far away golfers animate less often: every frame within 30 m, every 3rd within 80 m, and
        // beyond that a fixed pose that only moves. Golfers off the screen aren't posed at all.
        const d = cam.position.distanceTo(g.root.position);
        bsph.center.set(q.x, g.root.position.y + 1, q.z); bsph.radius = 1.4;
        const pose = frustum.intersectsSphere(bsph) && (d < 30 || (d < 80 ? (C.frameNo + q.id) % 3 === 0 : !q.farPosed));
        q.farPosed = d >= 80 && (q.farPosed || pose);
        if (pose) { if (jp) g.poseJump(jp.crouch, jp.tuck, jp.arms); else if (n.mv) g.poseWalk(n.ph, n.mv === 2 ? 1 : 0.45); else g.poseStand(0); }
      }
    }
  }
  const projM = new THREE.Matrix4(), frustum = new THREE.Frustum(), bsph = new THREE.Sphere();
  // where a player was at time t, from the presence messages kept in buf (each with its arrival time)
  function sampleBuf(buf, t) {
    if (!buf || !buf.length) return null;
    if (t <= buf[0].t) return buf[0];
    for (let i = buf.length - 1; i > 0; i--) {
      const a = buf[i - 1], b = buf[i];
      if (t >= a.t) {
        if (t >= b.t) return b;
        const k = (t - a.t) / (b.t - a.t || 1), L = (u, v) => u + (v - u) * k;
        let dh = b.h - a.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        let dy = b.c[2] - a.c[2]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        return { x: L(a.x, b.x), z: L(a.z, b.z), h: a.h + dh * k, c: [L(a.c[0], b.c[0]), L(a.c[1], b.c[1]), a.c[2] + dy * k] };
      }
    }
    return buf[buf.length - 1];
  }
  // shadows only within 40 m: golfers and carts further away don't cast any (checked twice a second)
  let lodT = 0;
  function lodShadows() {
    const now = performance.now(); if (now - lodT < 500) return; lodT = now;
    const c = E.camera.position, carts = new Set();
    for (const q of C.P) q.golfer.setShadows(c.distanceTo(q.golfer.root.getWorldPosition(tmpV)) < 40);
    for (const q of C.P) if (q.caddy) q.caddy.golfer.setShadows(c.distanceTo(q.caddy.golfer.root.position) < 40);
    for (const k of C.carts) carts.add(k);
    if (C.beerCart) carts.add(C.beerCart.cart);
    for (const k of carts) setCartShadows(k, c.distanceTo(k.group.position) < 40);
  }
  const tmpV = new THREE.Vector3();
  function setCartShadows(k, on) { if (k.shadowOn === on) return; k.shadowOn = on; k.group.traverse(o => { if (o.isMesh) { if (o.userData.cs0 === undefined) o.userData.cs0 = o.castShadow; o.castShadow = on && o.userData.cs0; } }); }
  // Presence goes as a short array, not JSON with field names (about a third of the size)
  const PST = ['walk', 'cart', 'ride', 'aim', 'address', 'flight', 'rest', 'between', 'flyover', 'rangefinder', 'spectate', 'teeing', 'menu'];
  function encodePres(m) {
    return [m.pid, Math.max(0, PST.indexOf(m.st)), m.x, m.z, m.h, m.ph, m.mv, m.jp, m.can, m.bz, m.br, m.inCart ? 1 : 0, m.ride == null ? -1 : m.ride, ...m.cart, m.yaw, m.a, m.club || 0, Date.now(), m.rf ? 1 : 0, m.cid == null ? -1 : m.cid, m.dc || 0, m.dl || 0, m.ck || 0];
  }
  function decodePres(a) {
    return { pid: a[0], st: PST[a[1]], x: a[2], z: a[3], h: a[4], ph: a[5], mv: a[6], jp: a[7], can: a[8], bz: a[9], br: a[10], inCart: !!a[11], ride: a[12] < 0 ? null : a[12],
      cart: a.slice(13, 18), yaw: a[18], a: a[19], club: a[20] || null, ts: a[21], rf: !!a[22], cid: a[23] == null || a[23] < 0 ? null : a[23], dc: a[24] || 0, dl: a[25] || 0, ck: a[26] || 0 };
  }
  function applyPresence(m) {
    const q = C.P[m.pid]; if (!q || mine(q) || !C.world) return;
    if (m.ts && q.net && q.net.ts && m.ts <= q.net.ts) return; // arrived late (the fast channel isn't in order): a newer one is already here
    // getting into or out of carts
    // (who sits where comes from the host's state, see applySeats; presence only moves the cart they drive)
    const mk = m.inCart && m.cid != null ? C.carts[m.cid] : null;
    if (mk && !q.net) { mk.x = m.cart[0]; mk.z = m.cart[1]; mk.yaw = m.cart[2]; }
    // they dropped their beer: play the same drop and spill here (a counter, so a lost message only loses the show)
    if (q.lastDc !== undefined && m.dc > q.lastDc && q.golfer.root.parent) canFall(q, m.dl < 0 ? 0 : m.dl >= 2 ? m.dl - 3 : m.dl, m.dl < 0, m.dl >= 2 || m.dl <= -2);
    q.lastDc = m.dc;
    q.net = m;
    // a jump of over 30 m is a fast travel: start again from there (no sliding across) and fade in
    const last = q.buf && q.buf[q.buf.length - 1];
    if (last && !m.inCart && Math.hypot(m.x - last.x, m.z - last.z) > 30) { q.buf = []; q.tpFade = 0; }
    // keep the last few for smooth movement, about 100 ms behind (see netFrame)
    (q.buf || (q.buf = [])).push({ t: performance.now(), x: m.x, z: m.z, h: m.h, c: m.cart });
    if (q.buf.length > 8) q.buf.shift();
  }

  // ---------- per-frame ----------

  Object.assign(X, { startOnline, joinOnline, resumeHosting, rejoin, attachNet, confirmBox, leaveOnline, endRound, playAgain, replayShot, remoteShot, replayFlying,
    commit, hostTick, nextHole, receiveState, present, pendingPresent, reconnectLoop, waitForHost, netNote, updateNetNote, lostHost, catchUp, rebuild,
    fixGame, dbgEl, toggleDebug, presence, netFrame, projM, frustum, bsph, sampleBuf, lodShadows, tmpV, setCartShadows, PST, encodePres, decodePres,
    applyPresence });
}
