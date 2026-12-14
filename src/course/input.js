// course/input.js: input: keys, the mouse and the held-key timers.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import { fmtDist } from '../units.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import { NEAR_BALL, $ } from './playShared.js';

export function installInput(X) {
  const { C, E, askCaddy, beerKey, bigMapOpen, callBeerCart, callCart, closeRangefinder, closeWheel, concedeKey, ctlP, curP, dropKey, emote,
    endCeremony, endFlyover, endRound, fastTravel, game, getIn, getOut, goToBall, leaveCart, leaveOnline, moveState, mullFor, mulligan, myPlayer,
    myTurn, openRangefinder, openWheel, rfOn, seatOp, setMyMode, shownR, startJump, toggleBigMap, toggleDebug, toggleSlope, toggleWatch, tourOn,
    travelNearBall, unplayable, updateSlope, voltKey, wheelSel, noCarts } = X;
  // ---------- input ----------
  function keydown(e, k) {
    if (!C.active) return false;
    const other = C.net && !myTurn();          // online, and someone else is hitting
    const st = other && ['flight', 'rest'].includes(game.state) ? moveState() : game.state;
    const p = ctlP();                          // the golfer these keys move: always your own online
    if (C.cer) { endCeremony(); return true; } // any key skips the trophy ceremony
    if (X.replayKeydown(k)) { if (k === ' ') e.preventDefault(); return true; } // a replay: Space, Esc or P skips it
    if (k === 'p' && st !== 'address' && !e.repeat) { X.replayKey(); return true; } // replay the last shot
    if (p && p.rag && k !== 'tab') return true; // knocked over: wait to get up
    if (k === 'tab') { e.preventDefault(); toggleCard(); return true; }
    if (k === 'f9') { e.preventDefault(); toggleDebug(); return true; }
    if (k === 'n' && st !== 'address') { toggleBigMap(); return true; }
    if (/^[1-8]$/.test(k) && st !== 'address') { emote(+k - 1); return true; }
    if (k === 'b' && st !== 'address' && st !== 'rangefinder') { if (!e.repeat) openWheel(); return true; }
    if (k === 'y' && other) { toggleWatch(); return true; }
    if (other && k === ' ' && game.state === 'flight') return false; // fast-forward their ball on my screen
    if (st === 'ride') {
      // E gets out; holding E slides over into the driver's seat if it's empty (see keyup)
      if (k === 'e') { if (!e.repeat) C.eDown = performance.now(); return true; }
      if (k === 't') { if (other) travelNearBall(p); else fastTravel(); return true; }
      return true;
    }
    if (k === 'r' && myPlayer() && mullFor(myPlayer()) && st !== 'address' && st !== 'flight' && st !== 'between') { if (mulligan()) return true; }
    if (st === 'flyover') { endFlyover(); return true; }
    if (st === 'rangefinder') {
      if (k === 'v') { closeRangefinder(); return true; }
      return true; // arrows are read every frame
    }
    if (st === 'rest' && (k === ' ' || k === 'enter' || k === 'f')) { e.preventDefault(); C.restUntil = 0; if (!C.net && C.localResolveAt) C.localResolveAt = 1; return true; }
    if (!p) return false;
    if (k === 'c' && tourOn()) { if (!e.repeat) concedeKey(); return true; }
    if (k === '?' && tourOn()) { if (!e.repeat) askCaddy(true); return true; }
    if (k === 'k') { if (!e.repeat) beerKey(p); return true; }
    if (k === 'l') { if (!e.repeat) dropKey(p); return true; }
    if (k === 'j') { if (!e.repeat) callBeerCart(p); return true; }
    if (k === 'i') { if (!e.repeat) voltKey(p); return true; }
    if (st === 'walk' && k === ' ') { e.preventDefault(); if (!e.repeat) startJump(p); return true; }
    if (st === 'walk' && p.jump && ['e', 'f', 't', 'v', 'c'].includes(k)) return true; // land first
    if (k === 't' && (st === 'walk' || st === 'cart' || st === 'aim')) { if (other) travelNearBall(p); else fastTravel(); return true; }
    if (k === 'v' && ['walk', 'cart', 'ride', 'aim', 'address', 'spectate'].includes(st)) { openRangefinder(); return true; }
    if (k === 'g' && ['walk', 'aim', 'address', 'spectate'].includes(st)) { if (!(st === 'address' && E.swing.swinging)) toggleSlope(); return true; }
    if (k === 'u' && (st === 'aim' || st === 'address')) { unplayable(); return true; }
    if (st === 'walk') {
      if (k === 'e') {
        if (!e.repeat) getIn(p); // any cart: drive it if you can, else ride, else "Cart full"
        return true;
      }
      if (k === 'c') { if (tourOn()) concedeKey(); else if (!noCarts()) callCart(p); return true; }
      if (k === 'f') {
        if (other) { UI.toast(`Waiting for <b>${UI.esc(curP().name)}</b> to play`, 1600); return true; }
        const d = Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz); if (d < NEAR_BALL) goToBall(p); else UI.toast(`Walk to your ball first (${fmtDist(d, { round: true })}), or press <b>T</b>`, 1800); return true;
      }
      return ['w', 'a', 's', 'd'].includes(k);
    }
    if (st === 'cart') {
      if (k === 'e') { if (Math.abs(p.cart.speed) < 2) leaveCart(p); else UI.toast('Slow down first', 900); return true; }
      if (k === 'f') {
        if (other) { UI.toast(`Waiting for <b>${UI.esc(curP().name)}</b> to play`, 1600); return true; }
        const d = Math.hypot(p.cart.x - p.hs.bx, p.cart.z - p.hs.bz); if (d < 9) goToBall(p); else UI.toast(`Drive to your ball first (${fmtDist(d, { round: true })}), or press <b>T</b>`, 1800); return true;
      }
      return ['w', 'a', 's', 'd', 'c'].includes(k);
    }
    if (st === 'aim' && ['w', 'a', 's', 'd'].includes(k)) {
      // walk away from the ball
      p.x = game.pos.x - Math.cos(game.yaw) * (p.handed === 'left' ? -1.2 : 1.2); p.z = game.pos.z - Math.sin(game.yaw) * (p.handed === 'left' ? -1.2 : 1.2);
      E.aim.clearClubTracer(); E.aim.hide();
      p.heading = game.yaw; C.camYaw = game.yaw; setMyMode('walk'); updateSlope();
      return true;
    }
    return false;
  }
  function keyup(e, k) {
    if (k === 'b') closeWheel(true);
    if (k === 'k' || k === 'i') { const p = ctlP(); if (p) p.drinking = false; }
    // riding: a tap of E gets out, holding it (half a second) takes the wheel if the driver's seat is free
    if (k === 'e' && C.eDown) {
      const p = ctlP(), held = performance.now() - C.eDown; C.eDown = 0;
      if (!p || p.ride == null || moveState() !== 'ride') return;
      if (held < 450) { getOut(p); return; }
      const c = C.H.carts[p.ride];
      if (c && c.driver != null) UI.toast(`<b>${UI.esc(C.P[c.driver].name)}</b> is driving`, 1200); else seatOp('slide', p);
    }
  }
  function escape() {
    if (!C.active) return false;
    if (bigMapOpen()) { toggleBigMap(false); return true; }
    if (rfOn()) { closeRangefinder(); return true; }
    if (X.replaySkip()) return true;
    if (game.state === 'flyover') { endFlyover(); return true; }
    if (C.cer) { endCeremony(); return true; }
    if (UI.ovOpen() && $('ovBox').classList.contains('wide') && game.state !== 'between') { UI.closeOv(); $('ovBox').classList.remove('wide'); return true; }
    return false;
  }
  function toggleCard() {
    if (UI.ovOpen()) { if ($('ovBox').classList.contains('wide') && game.state !== 'between') { UI.closeOv(); $('ovBox').classList.remove('wide'); } return; }
    const live = {}; for (const p of C.P) if (p.hs && p.hs.strokes) live[p.name] = p.hs.strokes;
    CU.showScorecard(shownR(), C.world.n, live, 'Scorecard', [{ label: 'Close (Tab)', onClick: () => { UI.closeOv(); $('ovBox').classList.remove('wide'); } }].concat(C.net ? [{ label: 'Leave game', onClick: leaveOnline }] : [{ label: 'End round', onClick: endRound }]));
  }
  function mousedown(e) {
    if (!C.active) return false;
    if (game.state === 'flyover') { endFlyover(); return true; }
    if (C.cer) { endCeremony(); return true; }
    if (X.replaySkip()) return true;
    if (['walk', 'cart', 'ride', 'rangefinder'].includes(moveState())) {
      // click to let the mouse look around (pointer lock), or drag
      if (document.pointerLockElement !== E.renderer.domElement) {
        try { const pr = E.renderer.domElement.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (err) { /* drag instead */ }
      }
      C.drag = { x: e.clientX, y: e.clientY };
      return true;
    }
    return false;
  }
  window.addEventListener('mouseup', () => { C.drag = null; });
  // clicking the player who is hitting, in the players panel, watches them (online)
  $('playersPanel').addEventListener('click', e => { const el = e.target.closest('.pl'); if (el && C.active && C.net && +el.dataset.id === C.cur) toggleWatch(); });
  window.addEventListener('mousemove', e => {
    if (!C.active) return;
    const locked = document.pointerLockElement === E.renderer.domElement;
    if (rfOn()) {
      if (locked) { C.rf.cx = Math.max(-innerWidth / 2, Math.min(innerWidth / 2, C.rf.cx + e.movementX)); C.rf.cy = Math.max(-innerHeight / 2, Math.min(innerHeight / 2, C.rf.cy + e.movementY)); }
      else { const r = E.renderer.domElement.getBoundingClientRect(); C.rf.cx = e.clientX - r.left - r.width / 2; C.rf.cy = e.clientY - r.top - r.height / 2; }
      return;
    }
    if (C.wheel) {
      if (locked) { C.wheel.x += e.movementX || 0; C.wheel.y += e.movementY || 0; const d = Math.hypot(C.wheel.x, C.wheel.y); if (d > 120) { C.wheel.x *= 120 / d; C.wheel.y *= 120 / d; } }
      else { C.wheel.x = e.clientX - innerWidth / 2; C.wheel.y = e.clientY - innerHeight / 2; }
      wheelSel(); return;
    }
    if (!['walk', 'cart', 'ride'].includes(moveState())) return;
    if (!locked && !C.drag) return;
    C.camYaw += (e.movementX || 0) * 0.0035; C.camPitch = Math.max(-0.1, Math.min(1.1, C.camPitch + (e.movementY || 0) * 0.003));
    C.lastLook = performance.now();
  });
  // rangefinder: arrow keys pan the view
  setInterval(() => {
    if (!C.rf) return; const K = E.keys;
    if (K.ArrowLeft || K.a) C.rf.yaw -= 0.012; if (K.ArrowRight || K.d) C.rf.yaw += 0.012;
    if (K.ArrowUp || K.w) C.rf.pitch = Math.min(0.4, C.rf.pitch + 0.006); if (K.ArrowDown || K.s) C.rf.pitch = Math.max(-0.4, C.rf.pitch - 0.006);
  }, 16);


  Object.assign(X, { keydown, keyup, escape, toggleCard, mousedown });
}
