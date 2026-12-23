// course/play.js: playing a round on the course with 1-4 players, on one computer or online.
//
// It drives the shared shot engine in main.js (aim, address, swing, flight) and adds what the
// course needs: loading each hole, the flyover, whose turn it is, walking, golf carts and fast
// travel, the rules (penalties, gimmes, picking up), the scorecard, the hole map, the
// rangefinder, the slope grid on the greens, and saving the round so a refresh resumes it.
//
// The rules of the round live in one place, roundState.js: the hole state C.H (whose turn, every
// ball, the phase, a sequence number). Only the host changes it, on timers, never waiting for an
// animation, so the game keeps going even when the host's tab is in the background. After every
// change the host sends all of it to everyone ("state"), and again every 2 s as a heartbeat.
// Every computer, the host's too, just shows the newest state it has (present()): whose turn,
// where the balls are, the scores. Animations (a shot's flight) play on top and never hold it back.
// Guests ask ("req": ready, mulligan, unplayable) and send their shots; the host decides.
// Each golfer's position and swing go on a separate, fast channel ("presence").
//
// The work is split into parts, each in its own file (players, drinks, cartsFrame, emotes, courseNet,
// shots, tourFrame, hud, turns, input). Each part is installed into X, which holds the round (C), the engine
// (E), the shot state (game) and every part's functions; this file builds C and wires the parts together.
import { settings } from '../settings.js';
import * as RS from './roundState.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import * as SHOW from './showState.js';
import { courseOf } from './courses.js';
import { SAVE_KEY, HOST_KEY } from './playShared.js';
import { installPlayers } from './players.js';
import { installDrinks } from './drinks.js';
import { installCartsFrame } from './cartsFrame.js';
import { installEmotes } from './emotes.js';
import { installNet } from './courseNet.js';
import { installShots } from './shots.js';
import { installTeamPlay } from './teamPlay.js';
import { installStatsRec } from './statsRec.js';
import { installCoastLife } from './coastLife.js';
import { installCtp } from './ctpPlay.js';
import { installReplays } from './replays.js';
import { installTourFrame } from './tourFrame.js';
import { installTvGraphics } from './tvGraphics.js';
import { installHud } from './hud.js';
import { installTurns } from './turns.js';
import { installInput } from './input.js';
export { EMOTES } from './playShared.js';

export function createCourse(E) {
  const C = {
    active: false, R: null, P: [], cur: -1, order: [], world: null, view: null, map: null,
    camYaw: 0, camPitch: 0.32, fly: null, wait: 0, slope: null, slopeOn: false, rf: null, lastLook: 0,
    shots: [], best: {},  // kept for replays: the last shots and the best ones of the round
    net: null, presT: 0,
    H: null, shown: {}, replay: null, lastStateAt: 0, // the hole state (roundState.js), what this screen has shown of it, the shot being replayed
  };
  const game = E.game;
  let mapT = 0;

  // ---------- save / resume ----------
  function save() {
    if (!C.R) return;
    if (C.R.online && !(C.net && C.net.isHost)) return; // guests don't save: the host has the round
    C.R.hole = C.world && C.H ? {
      H: C.H, wind: game.wind,
      players: C.P.map(p => ({ x: p.x, z: p.z, heading: p.heading })), carts: C.carts.map(k => ({ x: k.x, z: k.z, yaw: k.yaw })),
    } : null;
    C.P.forEach(p => { const rp = C.R.players[p.id]; if (rp) { rp.buzz = +(p.buzz || 0).toFixed(3); rp.beers = p.beers || 0; } }); // beer, saved with the round
    try {
      if (C.R.online) localStorage.setItem(HOST_KEY, JSON.stringify({ code: C.net.code, R: C.R, savedAt: Date.now() }));
      else localStorage.setItem(SAVE_KEY, JSON.stringify(C.R));
    } catch (e) { /* ignore */ }
  }
  function clearHostSave() { try { localStorage.removeItem(HOST_KEY); } catch (e) { /* ignore */ } }
  function loadHostSave() { try { const h = JSON.parse(localStorage.getItem(HOST_KEY) || 'null'); return h && h.R && Date.now() - h.savedAt < 6 * 3600e3 ? h : null; } catch (e) { return null; } }
  // the round as sent to guests: without the players' rejoin tokens (only the host keeps those)
  const pubR = () => JSON.parse(JSON.stringify(C.R, (k, v) => (k === 'token' ? undefined : v)));
  function loadSaved() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  // ---------- the parts (in this order: a part can use the values of the parts before it) ----------
  const X = { E, C, game, save, clearHostSave, loadHostSave, pubR, loadSaved, clearSave, frame, camera };
  installPlayers(X); installDrinks(X); installCartsFrame(X); installEmotes(X); installNet(X); installShots(X); installTeamPlay(X); installStatsRec(X); installCoastLife(X); installReplays(X); installCtp(X); installTourFrame(X); installTvGraphics(X); installHud(X); installTurns(X); installInput(X);
  const { KNOCK_SPEED, autoAvoid, beerCartFrame, beerFrame, caddyFrame, canConcedeHole, ceremonyCamera, ceremonyFrame, changeMyLook, ctpFrame, chargeOf, commit,
    concedeHoleAsk, crowdFrame, ctlP, curP, drawMap, drunkLevel, emoteFrame, endFlyover, endRound, escape, fixGame, flyCamera, focus, followCamera,
    hints, holdSlack, joinOnline, keydown, keyup, knockOK, knockdown, leaveOnline, lockerAllowed, lodShadows, mine, mousedown, moveState, myTurn,
    netFrame, obstacles, onShotEnd, onStrike, pendingPresent, replayFrame, replayCamera, personHit, present, quit, ragFrame, rangefinderFrame, refreshInfo, resume, resumeHosting,
    rfOn, rfPoseFrame, setCrowdLevel, start, startOnline, tourOn, tvFrame, updateSlope, updateTags, walkFrame, watchCamera, watchingShot } = X;

  function frame(dt, time) {
    if (!C.active || !C.world) return;
    const p = curP(), W = C.world;
    // the coast: the sea wind gusts, about 20% either way over 5-10 s (from the clock, so every screen has the same)
    const cw = C.R && courseOf(C.R.setup).wind;
    if (cw && cw.gust && C.windBase && (game.state !== 'flight' || !C.replay)) {
      const t = Date.now() / 1000, k = 1 + cw.gust * (0.6 * Math.sin(t * 2 * Math.PI / 7) + 0.4 * Math.sin(t * 2 * Math.PI / 11.3 + 1.3));
      game.wind = { x: C.windBase.x * k, z: C.windBase.z * k };
      C.gustT = (C.gustT || 0) - dt; if (C.gustT <= 0) { C.gustT = 0.5; C.view.grass.setWind(game.wind.x, game.wind.z); SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z)); }
    }
    C.view.update(dt, time, game.wind, E.camera);
    if (C.fly) { C.fly.t += dt; if (C.fly.t >= C.fly.dur) endFlyover(); }
    const me = ctlP(), mv = moveState();
    if (me && mv === 'walk' && !UI.ovOpen() && !me.rag) walkFrame(dt, me);
    if (me && mv === 'cart') {
      const K = UI.ovOpen() ? {} : E.keys;
      const msg = me.cart.update(dt, { throttle: (K.w ? 1 : 0) - (K.s ? 1 : 0), steer: Math.max(-1, Math.min(1, (K.d ? 1 : 0) - (K.a ? 1 : 0) + drunkLevel(me) * (0.1 + 0.15 * Math.sin(performance.now() / 1000 * 0.35)))), boost: K.Shift || K.shift },
        { onPath: (x, z) => W.cartPath.some(c => c.bridge && Math.hypot(c.x - x, c.z - z) < 4), obstacles: obstacles(me, true) });
      const lh = me.cart.lastHit;
      if (lh && lh.o.pid != null && !lh.o.noKnock && lh.speed > KNOCK_SPEED && knockOK()) { knockdown(lh.o.pid, me.id, { vx: lh.vx, vz: lh.vz }, true); SFX.playBump(); }
      else if (msg && (!C.cartToast || performance.now() - C.cartToast > 2500)) { C.cartToast = performance.now(); UI.toast(msg, 1400); SFX.playBump(); }
      me.x = me.cart.x; me.z = me.cart.z;
      SFX.setCartSound(me.cart.speed, true);
      if (performance.now() - C.lastLook > 1500) { let d = me.cart.yaw - C.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.camYaw += d * Math.min(1, dt * 2.5); }
    }
    for (const k of C.carts) if (k.auto) k.update(dt, { avoid: autoAvoid(k) });
    beerCartFrame(dt); X.coastFrame(dt, time);
    crowdFrame(dt, time); if (tourOn()) tvFrame(); X.tvGraphicsFrame();
    caddyFrame(dt, time);
    if (mv !== 'cart') SFX.setCartSound(me && me.cart.auto ? me.cart.speed * 0.6 : 0, !!(me && me.cart.auto));
    // the beacon over your own ball while you're away from it
    if (me) {
      const away = (mv === 'walk' || mv === 'cart' || mv === 'ride') && me.hs && me.hs.teedOff && !me.hs.done;
      me.beacon.visible = away; if (away) me.beacon.position.set(me.hs.bx, W.height(me.hs.bx, me.hs.bz) + 3.5, me.hs.bz);
    }
    // after a shot: on one computer the pause starts when the replay ends; then show what's next
    // (on one computer, an automatic replay of a great shot plays before the next turn: nobody else is waiting)
    if (!C.net && C.H && C.H.phase === 'shotInFlight' && C.localResolveAt && performance.now() >= C.localResolveAt && !C.rv && !C.autoQ) {
      C.localResolveAt = 0; RS.resolveShot(C.H, C.R, C.world, Date.now()); commit();
    }
    if (C.H && pendingPresent()) present();
    for (const q of C.P) if (q !== p) q.ball.update(E.camera);
    if (C.net) { const tn = performance.now(); netFrame(dt); if (window.__perf) window.__perf.net += performance.now() - tn; }
    lodShadows();
    if (me && me.ride != null && me.cart) { me.x = me.cart.x; me.z = me.cart.z; }
    ragFrame(dt);
    emoteFrame(dt);
    if (C.cer) ceremonyFrame(dt);
    ctpFrame(dt);
    replayFrame(dt); // shot replays (replays.js)
    if (C.heldPid >= 0 && !SHOW.holding(C.replay, C.H, performance.now(), holdSlack(), X.replayFlying())) present(); // a held result whose replay ended or ran out of time
    beerFrame(dt);
    rfPoseFrame(dt);
    updateTags();
    updateSlope(dt);
    mapT -= dt; if (mapT <= 0) { mapT = 0.25; drawMap(); }
  }
  function camera(dt, time) {
    const p = curP(), W = C.world;
    if (!C.active || !W) return false;
    if (C.rv && replayCamera()) return true; // a replay films with its own cameras
    if (C.debugCam) { const d = C.debugCam; E.camera.position.set(d[0], d[1], d[2]); E.camera.lookAt(d[3], d[4], d[5]); return true; } // (tests: a fixed camera)
    const me = ctlP(), mv = moveState(), other = C.net && !myTurn();
    let follow = null;
    if (game.state === 'flyover' && C.fly) follow = flyCamera();
    else if (C.cer) follow = ceremonyCamera();
    else if (rfOn()) follow = rangefinderFrame();
    else if (game.state === 'between' && p) follow = followCamera({ x: W.cupX, y: W.height(W.cupX, W.cupZ), z: W.cupZ }, 14, 4, 1.5);
    else if (other && (C.watch || (settings.watchShots && watchingShot()))) {
      follow = watchCamera(dt);
      if (follow === 'flight') return false; // their ball in the air: the same flight camera as your own shots (main.js)
    }
    else if (me && mv === 'walk' && (other || game.state === 'walk')) follow = followCamera({ x: me.x, y: W.height(me.x, me.z), z: me.z }, 4.6, 1.2, 7);
    else if (me && mv === 'cart' && (other || game.state === 'cart')) follow = followCamera({ x: me.cart.x, y: W.height(me.cart.x, me.cart.z), z: me.cart.z }, 7.5, 1.8, 5);
    else if (me && mv === 'ride' && me.cart && (other || game.state === 'ride')) { const c = me.cart; follow = followCamera({ x: c.x, y: W.height(c.x, c.z), z: c.z }, 7.5, 1.8, 5); }
    if (!follow) return false;
    if (E.rig.mode !== 'follow') E.rig.setMode('follow');
    E.rig.update(dt, { world: { height: W.height }, follow, time });
    return true;
  }
  return {
    get active() { return C.active; },
    get state() { return C; },
    showSetup(back) { CU.showCourseSetup(s => start(s), back); },
    presetCourse(id) { CU.presetCourse(id); }, // (the tutorial suggests the Short Nine)
    savedRound() {
      const R = loadSaved(); if (!R || !R.setup || R.online) return null; // only rounds on this computer can be resumed
      const n = RS.holeNumAt(R, R.holeIdx);
      return `Hole ${n}, ${R.players.map(p => p.name).join(' & ')}`;
    },
    setQuality(q) { if (C.view) C.view.grass.setQuality(q); },
    setCrowd() { C.crowdAuto = null; setCrowdLevel(); }, personHit,
    changeMyLook, lockerAllowed, canConcedeHole, concedeHoleAsk, startOnline, joinOnline, resumeHosting, leaveOnline, fixGame, savedHost: () => { const h = loadHostSave(); return h ? { code: h.code, R: h.R, text: `Resume hosting game ${h.code}` } : null; }, clearHostSave, get online() { return !!C.net; }, get hosting() { return !!(C.net && C.net.isHost); },
    start, resume, quit, endRound, frame, camera, focus, onStrike, onShotEnd, refreshInfo, hints, keydown, keyup, escape, mousedown,
    charged: () => { const p = curP(); return !!(p && mine(p) && chargeOf(p) > 0); }, // VOLT: is the shot about to be hit a charged one
    // for later: replays of the last shot and the best shots of the round
    get lastShot() { return C.shots[C.shots.length - 1] || null; }, get bestShots() { return C.best; },
    debug: () => C, debugPresent: () => present(), camPos: () => E.camera.position,
    debugReplay: list => X.playReplay(list), // tests: play a list of kept shots (any hole)
    debugHoleEnd: last => X.showHoleEnd(!!last), // tests: show the end-of-hole card now
    debugHole: i => { if (C.net) return false; C.R.holeIdx = i; X.startHole(false); return true; }, // tests (one computer): go to a hole
    // for automated tests: the player whose turn it is on this screen holes out (a short putt), through the normal shot path
    testHoleOut() {
      const p = curP(); if (!p || !mine(p) || !(game.state === 'aim' || game.state === 'address')) return false;
      const W = C.world, y0 = W.height(p.hs.bx, p.hs.bz), y1 = W.height(W.cupX, W.cupZ);
      const res = { club: 'P', power: 0.3, acc: 0, swing: { power: 0.3, acc: 0 }, yaw: game.yaw, lie: p.hs.lie, holed: true, water: false, surf: 'green', total: Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz),
        samples: [[0, p.hs.bx, y0, p.hs.bz], [1.5, W.cupX, y1, W.cupZ]], events: [[1.5, 'holed', 'green', 1]], duration: 1.5, start: { x: p.hs.bx, y: y0, z: p.hs.bz }, end: { x: W.cupX, y: y1 - 0.08, z: W.cupZ }, carry: 0, landT: 0, land: null, apex: 0 };
      E.exitAddress(); onStrike(res); E.startFlight(res); return true;
    },
    // for automated tests: the player whose turn it is hits a ball that stops at (x, z) (closest to the pin)
    testShotTo(x, z) {
      const p = curP(); if (!p || !mine(p) || !(game.state === 'aim' || game.state === 'address')) return false;
      const W = C.world, y0 = W.height(p.hs.bx, p.hs.bz), y1 = W.height(x, z), d = Math.hypot(x - p.hs.bx, z - p.hs.bz);
      const res = { club: '9i', power: 0.8, acc: 0, swing: { power: 0.8, acc: 0 }, yaw: game.yaw, lie: p.hs.lie, holed: false, water: false, surf: W.surf(x, z), total: d,
        samples: [[0, p.hs.bx, y0, p.hs.bz], [1.5, x, y1, z]], events: [], duration: 1.5, start: { x: p.hs.bx, y: y0, z: p.hs.bz }, end: { x, y: y1, z }, carry: d, landT: 1.5, land: null, apex: 0 };
      E.exitAddress(); onStrike(res); E.startFlight(res); return true;
    },
  };
}
