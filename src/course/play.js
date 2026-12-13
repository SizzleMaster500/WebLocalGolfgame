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
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist, unitLabel, toUnits } from '../units.js';
import { carryAt, mulberry32, clubById, samplePath } from '../physics.js';
import { HOLES, TEE_NAMES } from './holes.js';
import * as RS from './roundState.js';
import * as CT from './carts.js';
import { buildHoleWorld } from './hole.js';
import { scoreName, teeOrder, nextToPlay, isGimme, strokeLimit, waterDrop, isOutOfBounds, unplayableDrop, cartPathRelief, toParText, totals, puttTracking } from './rules.js';
import { buildHoleView } from '../render/holeView.js';
import { GolfCart } from '../render/golfCart.js';
import { Ragdoll } from '../render/ragdoll.js';
import { fitFontSize } from '../render/signFit.js';
import { Golfer, buildCan, buildVolt, buildBag } from '../golfer.js';
import { mergeStatic } from '../render/merge.js';
import { Ball } from '../render/ball.js';
import { resolveLook, sanitizeLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import { dotTexture } from '../render/textures.js';
import { GreenReader } from '../render/greenRead.js';
import { BeerCart, BEER } from './beerCart.js';
import * as V from './volt.js';
import * as H2H from './h2h.js';
import { createTourScene } from '../render/tourScene.js';
import { boardText } from './gallery.js';
import { comingDown, ROOM } from './makeRoom.js';
import { buildCaddy, carryBag, caddyHands } from '../render/caddyLook.js';
import { caddyThink } from './caddy.js';
import { addressSpot, greenSpot, clearOfShot, walkBlocked, walkStep } from './caddySpot.js';
import { pickLine, openingLines, shotLine, PRIORITY, SPEAKERS, EVENT } from './commentary.js';
import { createTV } from './tv.js';
import * as SHOW from './showState.js';
import { buildCup, createConfetti } from '../render/trophy.js';
import { getBag } from '../bag.js';
import { resolveWalker, cartHits, freeSpot, GOLFER_R, TRUNK_R, cartBox, NEAR } from './collide.js';

const SAVE_KEY = 'fairway-friends-round-v1';
const HOST_KEY = 'fairway-friends-hosting-v1'; // the host's online round, to resume hosting after a refresh
const AWAY_LIMIT = 5 * 60000; // a player who stays disconnected this long counts as left
const WALK = 2.4, RUN = 5.2;             // m/s (the cart is much quicker: 13 m/s, 18 with boost)
const NEAR_BALL = 4, NEAR_CART = 3.5;
// Emotes: [emoji, bubble text, name, seconds]. Each is a gesture the golfer performs (golfer.js applyEmote).
export const EMOTES = [
  ['\u{1F44B}', 'Hi!', 'Wave', 1.8], ['\u{1F44D}', 'Nice!', 'Thumbs up', 1.6], ['\u{1F44F}', 'Nice shot!', 'Clap', 1.95], ['\u{1F595}', '', 'Middle finger', 1.6],
  ['\u{1F602}', 'Haha', 'Laugh', 1.9], ['\u{1F64C}', 'Yes!', 'Celebrate', 1.8], ['\u{1F926}', 'Oh no', 'Facepalm', 1.9], ['\u{1F37A}', 'Cheers!', 'Cheers', 1.7],
];
const FINGER = 3;
const TOUR_EMOTES = [0, 1, 2, 5]; // Tour Match Play keeps it polite: wave, thumbs up, clap, celebrate
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const $ = UI.$;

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

  // ---------- players ----------
  function buildPlayers() {
    C.P = C.R.players.map((rp, i) => {
      const look = resolveLook(rp, i);
      const golfer = new Golfer({ look }); golfer.setHanded(rp.handed); E.scene.add(golfer.root);
      const ball = new Ball(E.scene, look.ball); ball.setVisible(false); // their own ball (the marker over it stays in their colour)
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: rp.color, transparent: true, opacity: 0.45, depthWrite: false }));
      beacon.renderOrder = 8; beacon.visible = false; E.scene.add(beacon);
      const tag = document.createElement('div'); tag.className = 'ntag'; tag.innerHTML = `<span class="nb"></span><span class="nn" style="border-color:${rp.color}">${UI.esc(rp.name)}<span class="nbr"></span></span>`;
      $('tags').appendChild(tag);
      // their bag: put on whichever cart they get into (carts.js), built once and moved between carts
      const bag = buildBag(look); mergeStatic(bag, [], { colors: true }); bag.rotation.x = -0.25;
      return { id: i, name: rp.name, color: rp.color, handed: rp.handed, look, golfer, ball, cart: null, cid: null, bag, beacon, tag, x: 0, z: 0, heading: 0, walkPhase: 0, inCart: false, ride: null, hs: null, buzz: rp.buzz || 0, beers: rp.beers || 0 };
    });
    // Shared carts: one for every two players (at least 2), not tied to anyone. Anyone can drive any
    // free one (carts.js). Each starts in the colours of the first player whose bag is on it.
    C.carts = Array.from({ length: CT.cartCount(C.P.length) }, (_, i) => { const o = C.P[Math.min(C.P.length - 1, i * 2)]; const k = new GolfCart(o.look, { bag: false, plate: o.look.cart.plate || o.name }); k.id = i; E.scene.add(k.group); return k; });
    C.P.forEach((p, i) => { p.cart = C.carts[Math.floor(i / 2) % C.carts.length]; });
    // Tour Match Play: everyone has a caddy carrying their bag
    if (tourOn()) C.P.forEach(p => { p.caddy = buildCaddy(p, C.R.players[p.id]); E.scene.add(p.caddy.golfer.root); });
  }
  function disposePlayers() {
    for (const p of C.P) {
      E.scene.remove(p.golfer.root, p.beacon, p.ball.mesh, p.ball.shadow, p.ball.tee);
      if (p.bag.parent) p.bag.parent.remove(p.bag);
      if (p.caddy) { E.scene.remove(p.caddy.golfer.root); p.caddy = null; }
      p.tag.remove();
    }
    for (const k of C.carts || []) { k.setDriver(null, E.scene); k.setPassenger(null, E.scene); E.scene.remove(k.group); }
    C.P = []; C.carts = [];
  }
  const curP = () => C.P[C.cur];
  // online helpers: is this golfer controlled on this computer? is this computer the host?
  const isHost = () => !C.net || C.net.isHost;
  const mine = p => !C.net || (C.R.players[p.id] && C.R.players[p.id].owner === C.net.id);
  const myPlayer = () => (C.net ? C.P.find(mine) : curP());
  const send = (t, m, relay) => { if (C.net) C.net.send(t, m, relay); };
  const allHs = () => C.P.map(p => p.hs);
  // Online, everyone always controls their own golfer; only hitting is turn-based. ctlP() is the
  // golfer this computer moves (yours online; whoever's turn it is on one computer). myTurn() says
  // whether that golfer is the one hitting. moveState() is what your own golfer is doing: while
  // someone else's ball is in the air the game is in 'flight', but you can keep walking or driving.
  const ctlP = () => (C.net ? myPlayer() : curP());
  const myTurn = () => !C.net || !curP() || mine(curP()); // before the first turn of a hole, nobody else is hitting
  const moveState = () => (C.net && !myTurn() && ['flight', 'rest', 'between'].includes(game.state) ? (C.myMode || 'walk') : game.state);
  function setMyMode(m) {
    C.myMode = m;
    if (!(C.net && !myTurn() && ['flight', 'rest'].includes(game.state))) game.state = m;
    if (['walk', 'cart', 'ride'].includes(m)) E.rig.setMode('follow');
    E.refreshHints();
  }
  // Everything my golfer or cart can bump into: tree trunks, other golfers (not ones sitting in a
  // cart or standing at their ball to hit), and the carts. Other players are fixed obstacles.
  function obstacles(me, forCart) {
    const circles = [], boxes = [], W = C.world, mx = forCart ? me.cart.x : me.x, mz = forCart ? me.cart.z : me.z;
    if (!forCart) for (const t of W.trees) if (Math.abs(t.x - mx) < NEAR && Math.abs(t.z - mz) < NEAR) circles.push({ x: t.x, z: t.z, r: TRUNK_R });
    for (const q of C.P) {
      if (C.R.players[q.id] && C.R.players[q.id].left) continue;
      if (q !== me && !q.inCart && q.ride == null) {
        const atBall = mine(q) ? (C.cur === q.id && myTurn() && (game.state === 'aim' || game.state === 'address')) : (q.net && (q.net.st === 'aim' || q.net.st === 'address'));
        const gp = q.golfer.root.position;
        if (q.rag) { /* lying on the ground: drive round them */ }
        else if (!atBall) circles.push({ x: gp.x, z: gp.z, r: GOLFER_R, name: q.name, pid: q.id });
        else if (forCart) circles.push({ x: gp.x, z: gp.z, r: GOLFER_R, name: q.name, pid: q.id, noKnock: true }); // at the ball: a bump, never a knockdown
      }
    }
    if (!tourOn()) C.carts.forEach((k, cid) => {
      if (me.inCart && k === me.cart) return; // the one I'm driving
      const d = C.H && C.H.carts[cid] && C.H.carts[cid].driver, dn = d != null && C.P[d] ? C.P[d].name : null;
      boxes.push(Object.assign(cartBox(k.x, k.z, k.yaw), { name: dn }));
    });
    const bc = C.beerCart && C.beerCart.cart; if (bc) boxes.push(Object.assign(cartBox(bc.x, bc.z, bc.yaw), { name: 'the beer cart' }));
    // (the gallery isn't in the way any more: spectators step aside for golfers on foot, see crowdFrame)
    for (const q of C.P) if (q.caddy && q.caddy.golfer.root.visible) circles.push({ x: q.caddy.x, z: q.caddy.z, r: GOLFER_R, name: `${q.name}'s caddy`, noKnock: true });
    return { circles, boxes };
  }
  const holeNumAt = idx => RS.holeNumAt(C.R, idx);   // sudden death (Tour Match Play) starts again at the first hole
  const holeDef = () => HOLES[holeNumAt(C.R.holeIdx) - 1];
  const tourOn = () => RS.isTour(C.R);                 // Tour Match Play: no carts, no drinks, concede putts with C

  // stand a golfer (not playing right now) on the ground, facing heading
  function standGolfer(p, t = 0) {
    if (p.inCart || p.ride != null || p.rag) return;
    const g = p.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
    g.root.position.set(p.x, E.visualGround(p.x, p.z), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    g.poseStand(t);
  }

  // ---------- starting a round and a hole ----------
  // Tour Match Play needs exactly two players; its rules are fixed (ui.js tourSetup)
  function prepSetup(setup) {
    if (setup.mode === 'tour' && (setup.players.length < 2 || setup.players.length > 5)) setup.mode = 'casual';
    return CU.tourSetup(setup);
  }
  function start(setup) {
    UI.closeOv(); prepSetup(setup);
    const rnd = Math.random;
    C.R = { v: 1, setup, holeIdx: 0, pins: CU.HOLE_SETS[setup.holes].map(() => Math.floor(rnd() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false, knock: settings.cartKnock !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, look: sanitizeLook(p.look), card: {}, picked: {} })), hole: null };
    if (setup.mode === 'tour') { C.R.match = RS.newMatch(); C.R.id = String(Date.now()) + Math.floor(Math.random() * 1e6); }
    C.H = null; C.shown = {};
    begin();
    startHole(false);
  }
  // ---------- online ----------
  // Host: start the round for everyone in the lobby (players carry their computer's id as owner)
  function startOnline(setup, net) {
    attachNet(net);
    if (setup.scoring === 'match' && setup.players.length !== 2) setup.scoring = 'stroke';
    prepSetup(setup);
    UI.closeOv();
    C.R = { v: 1, online: true, setup, holeIdx: 0, pins: CU.HOLE_SETS[setup.holes].map(() => Math.floor(Math.random() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false, knock: settings.cartKnock !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, owner: p.owner, token: p.token || null, look: sanitizeLook(p.look), card: {}, picked: {} })), hole: null };
    if (setup.mode === 'tour') { C.R.match = RS.newMatch(); C.R.id = String(Date.now()) + Math.floor(Math.random() * 1e6); }
    C.H = null; C.shown = {};
    send('start', { R: pubR() });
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
      C.R = m.R; C.H = null; C.shown = {}; C.lastStateAt = Date.now(); UI.closeOv(); begin();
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
      if (m.a === 'hidden') { if (RS.setHidden(C.R, m.pid, !!m.hidden, now)) { C.H.seq++; commit(); } return; }
      if ((m.a === 'ready' && RS.markReady(C.H, m.pid)) || (m.a === 'mulligan' && RS.applyMulligan(C.H, C.R, C.world, m.pid, now)) || (m.a === 'unplayable' && RS.applyUnplayable(C.H, C.R, C.world, m.pid, now))) commit();
      hostTick();
    });
    net.on('hostAway', m => { C.hostAway = !!m.away; updateNetNote(); });
    net.on('rebuild', () => rebuild());
    net.on('ping', (m, from) => { if (net.isHost) net.sendTo(from, 'pong', { ts: m.ts }); });
    net.on('pong', m => { C.ping = Date.now() - m.ts; });
    net.on('emote', m => showEmote(m.pid, m.e));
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
  // ---------- emotes and name tags ----------
  // the middle finger can be switched off; online the host's choice counts for everyone
  const cheeky = () => (C.net && !isHost() ? !(C.R && C.R.cheeky === false) : settings.cheekyEmotes !== false);
  function showEmote(pid, i) {
    const p = C.P[pid], e = EMOTES[i]; if (!p || !e || (i === FINGER && !cheeky())) return;
    const b = p.tag.querySelector('.nb'); b.textContent = e[1] ? `${e[0]} ${e[1]}` : e[0]; b.classList.add('on');
    clearTimeout(p.emoteT); p.emoteT = setTimeout(() => b.classList.remove('on'), 2600);
    p.emo = { i, t: 0, claps: 0 };
    const g = emoteGain(p);
    if (i === 4) SFX.playLaugh(g);
    if (i === 5) SFX.playCheer(g);
  }
  // sounds are quieter for golfers further from the camera
  function emoteGain(p) { const c = E.camera.position, r = p.golfer.root.position; return Math.max(0.12, 1 - Math.hypot(c.x - r.x, c.z - r.z) / 60); }
  function swingingNow(p) { return C.cur === p.id && game.state === 'address' && (mine(p) || !C.net) || (p.net && p.net.st === 'address' && !mine(p)); }
  function emote(i) {
    const p = myPlayer(); if (!p) return;
    if (tourOn() && !TOUR_EMOTES.includes(i)) { UI.toast('On tour: wave, thumbs up, clap and celebrate only', 1400); return; }
    if (i === FINGER && !cheeky()) { UI.toast('Cheeky emotes are off in this game', 1200); return; }
    if (swingingNow(p)) return;
    showEmote(p.id, i); send('emote', { pid: p.id, e: i }, true);
  }
  // an emote for any player (the host uses it for the automatic celebrate and facepalm)
  function emoteFor(p, i) { showEmote(p.id, i); send('emote', { pid: p.id, e: i }, true); }
  function emoteFrame(dt) {
    for (const q of C.P) {
      const m = q.emo; if (!m || q.rag) continue;
      const dur = EMOTES[m.i][3];
      if (swingingNow(q)) { q.emo = null; continue; }
      m.t += dt;
      const w = Math.min(1, m.t / 0.25, Math.max(0, (dur - m.t) / 0.3));
      q.golfer.applyEmote(m.i, m.t, w);
      if (m.i === 2) { const n = Math.floor((m.t - 0.2) / 0.32); if (n > m.claps && n <= 5) { m.claps = n; SFX.playClap(emoteGain(q)); } }
      // celebrate: a little hop (not in a cart, and not on top of a real jump)
      if (m.i === 5 && !q.inCart && q.ride == null && !q.jump && game.state !== 'address') {
        const r = q.golfer.root.position, u = (m.t - 0.3) / 0.45;
        r.y = E.visualGround(r.x, r.z) + (u > 0 && u < 1 ? Math.sin(Math.PI * u) * 0.22 : 0);
      }
      if (m.t >= dur) { q.emo = null; q.golfer.applyEmote(m.i, m.t, 0); }
    }
  }
  // golfers using a rangefinder hold it up to their eye (mine, and others' from their presence); fades in and out
  function rfPoseFrame(dt) {
    for (const q of C.P) {
      const on = !q.rag && (mine(q) ? q === ctlP() && rfOn() : !!(q.net && q.net.rf));
      q.rfW = Math.max(0, Math.min(1, (q.rfW || 0) + (on ? dt : -dt) * 3));
      // The rangefinder camera is first person, at my golfer's eye: hide my own golfer so the raised arms and the
      // device never sit in front of the lens (others still see me holding it up).
      const firstPerson = q === ctlP() && mine(q) && rfOn();
      if (firstPerson) { q.golfer.root.visible = false; q.rfHidden = true; }
      else if (q.rfHidden) { q.rfHidden = false; q.golfer.root.visible = !(C.R.players[q.id] && C.R.players[q.id].left); }
      if (q.rfW > 0 && !q.emo && !(q.drinkW > 0) && !q.rag) { q.rfT = (q.rfT || 0) + dt; q.golfer.applyEmote(9, q.rfT, q.rfW); }
      else if (q.rfW === 0 && q.golfer.rfDev.visible) q.golfer.applyEmote(-1, 0, 0);
    }
  }
  // ---------- beer (a joke for the owner and friends: funny, harmless, never unplayable) ----------
  const BUZZ_PER_BEER = 0.25, SOBER_RATE = 0.25 / 180, SIP_T = 3; // a can takes 3 s of holding K; one beer wears off in about 3 minutes
  const beerOn = () => !(C.R && C.R.setup && C.R.setup.beer === false);
  // ---------- VOLT, the energy drink (rules in course/volt.js): each finished can charges your next 3 full shots ----------
  const SIP_V = 2;
  const powerOn = () => !!(C.R && V.voltAllowance(C.R.setup) > 0); // the host's "VOLT energy drinks" setting isn't Off
  const rpOf = p => (p && C.R && C.R.players[p.id]) || {};
  const chargeOf = p => (powerOn() ? rpOf(p).charge || 0 : 0);
  const holdsVolt = p => !!(p && p.can && p.can.kind === 'volt');
  const voltLeft = p => (C.R ? V.voltLeftFor(rpOf(p), C.R.setup) : 0);
  const voltLeftTxt = p => (C.R && V.voltAllowance(C.R.setup) === Infinity ? '\u221E' : String(voltLeft(p)));
  // at the ball means my own turn, aiming or at address; walking, waiting or in a cart I can always drink
  const ownAtBall = p => !!p && C.cur === p.id && myTurn() && (game.state === 'aim' || game.state === 'address');
  const nearCooler = p => {
    const nearCart = p.inCart || p.ride != null || !!nearestCart(p, NEAR_CART);
    const bc = C.beerCart, nearBeerCart = !!bc && Math.hypot(bc.cart.x - p.x, bc.cart.z - p.z) < BEER.GRAB;
    return nearCart ? 'cooler' : nearBeerCart ? 'beer cart' : null;
  };
  const oneCan = p => UI.toast(`You've already got a can: drink it (hold <b>${holdsVolt(p) ? 'I' : 'K'}</b>) or drop it (<b>L</b>)`, 1800);
  // a can in the hand; still holding the key that grabbed it after 0.4 s starts drinking (see beerFrame)
  function giveCan(p, kind, from) {
    p.can = { left: 1, opened: false, kind, grabT: performance.now() }; SFX.playClick(); E.refreshHints();
    UI.toast(kind === 'volt' ? `A VOLT from the ${from}. <b>Hold I</b> to drink.` : `A cold one from the ${from}. <b>Hold K</b> to drink.`, 1600);
  }
  // a charged shot was played: one less to go, and a bolt on the scorecard for this hole
  function useCharge(pid, res) {
    if (!res || !res.charged) return true;
    return V.useCharge(C.R && C.R.players[pid], C.world ? C.world.n : C.R.holeIdx + 1);
  }
  function voltKey(p) {
    if (!powerOn()) { UI.toast('No VOLT energy drinks in this game', 1400); return; }
    if (ownAtBall(p)) { UI.toast('Not while you are at the ball', 1200); return; }
    if (p.can && !holdsVolt(p)) { oneCan(p); return; }
    if (!p.can) {
      const from = nearCooler(p);
      if (!from) { UI.toast("Press <b>I</b> next to your cart's cooler or the beer cart for a VOLT", 1800); return; }
      if (voltLeft(p) <= 0) { UI.toast(`No VOLT left: ${V.voltLabel(C.R.setup)}`, 1600); return; }
      // counted when it's taken: the host checks the allowance first, and only then is it in your hand
      if (isHost()) { if (V.grabVolt(rpOf(p), C.R.setup)) { if (C.H) C.H.seq++; commit(); giveCan(p, 'volt', from); } else UI.toast('No VOLT left', 1400); }
      else if (!C.voltAsk || performance.now() - C.voltAsk > 3000) { C.voltAsk = performance.now(); C.voltFrom = from; send('req', { a: 'voltGrab', pid: p.id }); }
      return;
    }
    if (p.can.left <= 0) { tossCan(p); return; }
    p.drinking = true;
  }
  // the host's answer to a guest's grab
  function voltGrabbed(m) {
    const p = ctlP(); C.voltAsk = 0; if (!p || p.id !== m.pid) return;
    if (m.ok) { const rp = rpOf(p); if ((rp.volts || 0) < m.volts) rp.volts = m.volts; if (!p.can) giveCan(p, 'volt', C.voltFrom || 'cooler'); }
    else UI.toast('No VOLT left', 1400);
  }
  // the can is empty: charged (3 shots; another one while charged only fills it back up to 3)
  function finishVolt(q) {
    q.drinking = false; SFX.playCharge();
    UI.toast(`\u26A1 <b>Charged!</b> Your next ${V.VOLT_SHOTS} full shots (driver to 9 iron) fly about 7% further, with shakier hands. <b>I</b> to toss the can.`, 3200);
    if (isHost()) { if (V.finishVolt(rpOf(q), C.R.setup)) { if (C.H) C.H.seq++; commit(); } }
    else { send('req', { a: 'voltDone', pid: q.id }); V.finishVolt(rpOf(q), C.R.setup); } // the host checks; this is only so it shows straight away
  }
  // the blue sparks round a charged golfer's hands (everyone sees them: the charge is in the round state)
  const SPARK = { tex: null, mat: null };
  function sparkFrame(q, on) {
    if (!on || !q.golfer.root.parent) { if (q.spark) q.spark.visible = false; return; }
    if (!q.spark) {
      if (!SPARK.mat) {
        const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(140,210,255,0.9)'); gr.addColorStop(1, 'rgba(60,140,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
        SPARK.tex = new THREE.CanvasTexture(c);
        SPARK.mat = new THREE.PointsMaterial({ size: 0.07, map: SPARK.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x9fd8ff });
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3));
      q.spark = new THREE.Points(geo, SPARK.mat); q.spark.frustumCulled = false; q.spark.t = 0; E.scene.add(q.spark);
    }
    q.spark.visible = true;
    q.spark.t -= 1 / 60; if (q.spark.t > 0) return; q.spark.t = 0.07; // flicker about 14 times a second
    const a = q.spark.geometry.attributes.position, h0 = q.golfer.arms[0].hand.getWorldPosition(sparkV), h1 = q.golfer.arms[1].hand.getWorldPosition(sparkW);
    for (let i = 0; i < 10; i++) { const h = i % 2 ? h0 : h1, r = 0.09 + Math.random() * 0.09, u = Math.random() * 6.283, v = Math.random() * 3.14; a.setXYZ(i, h.x + r * Math.sin(v) * Math.cos(u), h.y + r * Math.cos(v), h.z + r * Math.sin(v) * Math.sin(u)); }
    a.needsUpdate = true;
  }
  const sparkV = new THREE.Vector3(), sparkW = new THREE.Vector3();
  const buzzOf = p => (mine(p) ? p.buzz || 0 : (p.net && p.net.bz) || 0);
  const drunkLevel = p => (p ? Math.max(0, Math.min(1, (buzzOf(p) - 0.5) / 0.5)) : 0); // nothing up to 2 beers, full at 4
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function beerKey(p) {
    if (!beerOn()) { UI.toast('No beer on the course in this game', 1400); return; }
    if (ownAtBall(p)) { UI.toast('Not while you are at the ball', 1200); return; }
    if (!p.can) {
      const from = nearCooler(p);
      if (from) giveCan(p, 'beer', from); else UI.toast("Press <b>K</b> next to your cart's cooler or the beer cart to grab a beer", 1800);
      return;
    }
    if (holdsVolt(p)) { oneCan(p); return; }
    if (p.can.left <= 0) { tossCan(p); return; }
    p.drinking = true;
  }
  // throw the empty can: it bounces on the grass and is gone after a few seconds
  function tossCan(p) {
    const volt = holdsVolt(p); canFall(p, 0, true, volt);
    p.dropN = (p.dropN || 0) + 1; p.dropLeft = volt ? -2 : -1; // the others see the throw too (-1: thrown, -2: a thrown VOLT)
    p.can = null; p.drinking = false; E.refreshHints();
  }
  // L: put down the can in hand, full, half-full or empty. The buzz already counts what was drunk (per sip).
  function dropKey(p) {
    if (!p.can) { UI.toast('Nothing in your hand', 1000); return; }
    const left = Math.max(0, p.can.left);
    const volt = holdsVolt(p);
    p.dropN = (p.dropN || 0) + 1; p.dropLeft = +left.toFixed(2) + (volt ? 3 : 0); // sent to the others, who play the same drop (3 and up: a VOLT)
    canFall(p, left, false, volt);
    p.can = null; p.drinking = false; E.refreshHints();
    UI.toast(left > 0.05 ? `Dropped it. <b>${volt ? 'I' : 'K'}</b> by a cooler for a fresh one.` : 'Can dropped', 1300);
  }
  // a can leaving the hand: thrown forward (an empty) or let go (a drop); one that still has beer in it spills on landing
  function canFall(p, left, thrown, volt = false) {
    const g = p.golfer, m = volt ? buildVolt() : buildCan(), h = g.arms[1].hand.getWorldPosition(new THREE.Vector3());
    m.position.copy(h); E.scene.add(m);
    const f = { x: Math.sin(p.heading), z: -Math.cos(p.heading) }, r = () => Math.random() - 0.5;
    const v = thrown ? new THREE.Vector3(f.x * 3 + r(), 2.6, f.z * 3 + r()) : new THREE.Vector3(f.x * 0.5 + r() * 0.3, 0.3, f.z * 0.5 + r() * 0.3);
    (C.cans || (C.cans = [])).push({ m, v, t: 0, spin: thrown ? 6 + Math.random() * 6 : 2 + Math.random() * 2, left, landed: false, life: thrown ? 4 : 5 });
  }
  // foam: a few small white blobs that pop out of the can, and a pale puddle that soaks in
  const FOAM = { geo: null, mat: null };
  function spill(pos, left, gain) {
    if (!FOAM.geo) { FOAM.geo = new THREE.SphereGeometry(1, 6, 4); FOAM.mat = new THREE.MeshLambertMaterial({ color: 0xfffbe8, transparent: true, opacity: 0.9, depthWrite: false }); }
    const n = 6 + Math.round(left * 8), bits = [];
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(FOAM.geo, FOAM.mat); const s = 0.012 + Math.random() * 0.014; b.scale.setScalar(s); b.position.copy(pos);
      const a = Math.random() * Math.PI * 2, sp = 0.4 + Math.random() * 0.9 * (0.5 + left);
      bits.push({ b, s, v: new THREE.Vector3(Math.cos(a) * sp, 0.8 + Math.random() * 1.2, Math.sin(a) * sp) }); E.scene.add(b);
    }
    const pm = new THREE.Mesh(new THREE.CircleGeometry(0.08 + left * 0.14, 14), new THREE.MeshLambertMaterial({ color: 0xf3e7b5, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    pm.rotation.x = -Math.PI / 2; pm.position.set(pos.x, E.visualGround(pos.x, pos.z) + 0.01, pos.z); E.scene.add(pm);
    (C.foam || (C.foam = [])).push({ bits, pm, t: 0 });
    SFX.playSpill(gain * (0.5 + left * 0.5));
  }
  function clearCans() {
    for (const c of C.cans || []) E.scene.remove(c.m); C.cans = [];
    for (const f of C.foam || []) { f.bits.forEach(x => E.scene.remove(x.b)); E.scene.remove(f.pm); f.pm.geometry.dispose(); f.pm.material.dispose(); } C.foam = [];
  }
  // the beer count in halves: 2.5 -> 2½
  const fmtBeers = n => { const h = Math.round((n || 0) * 2) / 2, w = Math.floor(h); return (w || h % 1 === 0 ? String(w) : '') + (h % 1 ? '\u00bd' : ''); };
  function beerFrame(dt) {
    const now = performance.now() / 1000;
    for (const q of C.P) {
      const g = q.golfer, own = mine(q);
      if (own && q.buzz > 0) q.buzz = Math.max(0, q.buzz - SOBER_RATE * dt); // sobering up
      const atBall = own ? ownAtBall(q) : !!(q.net && (q.net.st === 'aim' || q.net.st === 'address'));
      const hasCan = own ? !!q.can : !!(q.net && q.net.can);
      const drinking = !atBall && (own ? !!(q.drinking && q.can && q.can.left > 0) : !!(q.net && q.net.can === 2));
      g.holdCan = hasCan && !atBall && !q.rag; // the can goes away at the ball and comes back afterwards
      g.holdVolt = own ? holdsVolt(q) : !!(q.net && q.net.ck);
      // still holding the key that grabbed the can: start drinking after 0.4 s (one press-and-hold does it all)
      if (own && q === ctlP() && q.can && !q.drinking && q.can.left > 0 && q.can.grabT && E.keys[holdsVolt(q) ? 'i' : 'k'] && performance.now() - q.can.grabT > 400) { q.drinking = true; q.can.grabT = 0; }
      sparkFrame(q, chargeOf(q) > 0 && !q.inCart && q.ride == null);
      if (own && drinking && holdsVolt(q)) { // a VOLT: about 2 s for the can, no buzz; it only counts once it's finished
        if (!q.can.opened) { q.can.opened = true; SFX.playCanOpen(); }
        q.can.left -= Math.min(q.can.left, dt / SIP_V);
        q.gulpT = (q.gulpT || 0) - dt; if (q.gulpT <= 0) { q.gulpT = 0.4; SFX.playGulp(); }
        if (q.can.left <= 0) finishVolt(q);
      } else if (own && drinking) {
        if (!q.can.opened) { q.can.opened = true; SFX.playCanOpen(); }
        const sip = Math.min(q.can.left, dt / SIP_T); q.can.left -= sip; q.buzz = Math.min(1.25, (q.buzz || 0) + sip * BUZZ_PER_BEER);
        q.beers = (q.beers || 0) + sip; // what was actually drunk, so a dropped half can counts as half
        q.gulpT = (q.gulpT || 0) - dt; if (q.gulpT <= 0) { q.gulpT = 0.5; SFX.playGulp(); }
        if (q.can.left <= 0) { q.beers = Math.round(q.beers * 100) / 100; q.drinking = false; UI.toast(`Empty! Beer number ${fmtBeers(q.beers)}. Press <b>K</b> to toss the can.`, 1800); }
      }
      if (own && q.buzz > 0.05 && q.buzz < 0.6) { q.hicT = (q.hicT == null ? 20 : q.hicT) - dt; if (q.hicT <= 0) { q.hicT = 25 + Math.random() * 30; SFX.playHiccup(0.8); } } // a happy hiccup
      q.drinkW = Math.max(0, Math.min(1, (q.drinkW || 0) + (drinking ? dt : -dt) * 4));
      // the name tag shows the beer count
      const br = own ? q.beers || 0 : (q.net && q.net.br) || 0, nbr = q.tag.querySelector('.nbr'), txt = br >= 0.25 ? ` \u{1F37A}${fmtBeers(br)}` : '';
      if (nbr.textContent !== txt) nbr.textContent = txt;
      if (q.rag || q.emo) continue;
      if (q.drinkW > 0) { q.drinkT = (q.drinkT || 0) + dt; g.applyEmote(8, q.drinkT, q.drinkW); }
      else if (g.holdCan || g.can.visible) g.applyEmote(-1, 0, 0); // just carry the can
      // other players wobble a little when they walk with a few beers in them
      const lv = drunkLevel(q);
      if (!own && lv > 0 && q.net && q.net.mv && !q.inCart && q.ride == null) g.root.rotation.z = Math.sin(now * 2.1 + q.id) * 0.06 * lv;
    }
    // thrown cans
    for (let i = (C.cans || []).length - 1; i >= 0; i--) {
      const c = C.cans[i]; c.t += dt; c.v.y -= 9.81 * dt; c.m.position.addScaledVector(c.v, dt);
      if (!c.landed) { c.m.rotation.x += c.spin * dt; c.m.rotation.z += c.spin * 0.6 * dt; }
      const gy = E.visualGround(c.m.position.x, c.m.position.z) + 0.035;
      if (c.m.position.y < gy) {
        if (!c.landed) { // first touch: a can with beer left in it spills
          c.landed = true; const me = myPlayer(), gain = me ? Math.max(0.15, 1 - Math.hypot(me.x - c.m.position.x, me.z - c.m.position.z) / 40) : 1;
          if (c.left > 0.02) spill(c.m.position, c.left, gain);
          c.m.rotation.set(Math.PI / 2, Math.atan2(c.v.x, c.v.z) + Math.PI / 2, 0, 'YXZ'); // tips over onto its side, across the way it is moving
        }
        c.m.position.y = gy; c.v.y = Math.abs(c.v.y) * (c.left > 0.3 ? 0.15 : 0.35); if (Math.abs(c.v.y) > 0.6) SFX.playClick();
        c.v.x *= Math.pow(0.35, dt); c.v.z *= Math.pow(0.35, dt); // rolls a little, then stops
        c.m.rotateY(Math.hypot(c.v.x, c.v.z) * dt / 0.033); // rolling about its own axis
      }
      if (c.t > c.life - 0.6) c.m.scale.setScalar(Math.max(0.01, (c.life - c.t) / 0.6)); // shrinks away at the end
      if (c.t > c.life) { E.scene.remove(c.m); C.cans.splice(i, 1); }
    }
    for (let i = (C.foam || []).length - 1; i >= 0; i--) {
      const f = C.foam[i]; f.t += dt;
      for (const x of f.bits) {
        x.v.y -= 9.81 * dt; x.b.position.addScaledVector(x.v, dt);
        const gy = E.visualGround(x.b.position.x, x.b.position.z) + 0.006; if (x.b.position.y < gy) { x.b.position.y = gy; x.v.set(0, 0, 0); }
        x.b.scale.setScalar(x.s * Math.max(0.01, 1 - f.t / 1.6));
      }
      f.pm.material.opacity = 0.75 * Math.max(0, 1 - f.t / 5); f.pm.scale.setScalar(Math.min(1, 0.3 + f.t * 2));
      if (f.t > 5) { f.bits.forEach(x => E.scene.remove(x.b)); E.scene.remove(f.pm); f.pm.geometry.dispose(); f.pm.material.dispose(); C.foam.splice(i, 1); }
    }
    // my own screen: the drunk effects (render/drunkFx.js), and the swing sway
    const me = ctlP(), lv = drunkLevel(me);
    const wob = settings.drunkFx === 'off' || reducedMotion ? 0 : settings.drunkFx === 'subtle' ? 0.4 : 1;
    const calm = chargeOf(me) > 0 ? 0.5 : 1; // a VOLT wakes you up: half the wobble and sway while charged (the buzz stays)
    game.drunk = lv > 0 ? { level: lv, wobble: wob * calm, dbl: Math.max(0, Math.min(1, (buzzOf(me) - 0.9) / 0.3)), sway: lv * (wob > 0 ? 1 : 0.5) * calm } : null;
    E.swing.drunk = lv * calm;
    const ck = E.club && E.club(); E.swing.jitter = chargeOf(me) > 0 && ck && (ck.kind === 'wood' || ck.kind === 'iron') ? 1 : 0; // jittery hands
    updateBeerHud(me);
  }
  // HUD: a beer icon with the count, and a Buzz meter that empties over time
  const beerHud = document.createElement('div'); beerHud.id = 'beerHud';
  beerHud.innerHTML = '<span class="bb"><span class="bi">\u{1F37A}</span><b></b></span><span class="bm" title="Buzz"><i></i></span><span class="bl">Buzz</span><span class="vl" title="VOLT energy drinks left this round"></span><span class="ch"></span><button class="bc" type="button"></button>';
  document.body.appendChild(beerHud);
  beerHud.querySelector('.bc').addEventListener('click', e => { e.stopPropagation(); callBeerCart(ctlP()); });
  const setTxt = (sel, t) => { const el = beerHud.querySelector(sel); if (el.textContent !== t) el.textContent = t; };
  function updateBeerHud(p) {
    const show = C.active && p && (beerOn() || powerOn());
    beerHud.classList.toggle('on', !!show); if (!show) return;
    beerHud.classList.toggle('nobeer', !beerOn()); beerHud.classList.toggle('sober', !((p.buzz || 0) > 0.01) && !(p.can && !holdsVolt(p)));
    beerHud.querySelector('b').textContent = fmtBeers(p.beers);
    // VOLT: how many are left, and the charged shots
    setTxt('.vl', powerOn() ? `\u26A1 ${voltLeftTxt(p)}` : '');
    const ch = chargeOf(p); setTxt('.ch', ch > 0 ? `\u26A1 ${ch} charged shot${ch > 1 ? 's' : ''}` : '');
    // the beer cart: on its way to me, or a button to call it
    const eta = C.beerCart ? C.beerCart.etaFor(p.id) : null, waiting = C.beerAsked && performance.now() - C.beerAsked < 2500;
    setTxt('.bc', !beerOn() || !C.beerCart ? '' : eta != null || waiting ? `\u{1F37A} Beer cart on its way${eta != null ? ` (about ${Math.max(5, Math.round(eta / 5) * 5)} s)` : ''}` : C.beerCart.stopped() && Math.hypot(C.beerCart.cart.x - p.x, C.beerCart.cart.z - p.z) < 18 ? '\u{1F37A} The beer cart is here' : '\u{1F37A} Call the beer cart (J)');
    beerHud.classList.toggle('can', !!(p.can && p.can.left > 0)); // an open can in hand
    beerHud.querySelector('i').style.width = `${Math.round(Math.min(1, (p.buzz || 0)) * 100)}%`;
    beerHud.classList.toggle('drunk', (p.buzz || 0) >= 0.6);
  }
  // the beer cart: a staff driver pottering up and down the cart path. Walk up and press K.
  function setupBeerCart(world) {
    if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
    if (!beerOn() || !world.cartPath || world.cartPath.length < 4) return;
    const look = resolveLook({ color: '#f2c230', look: { cartBody: 'green', cartRoof: 'white', cap: 'white', trousers: 'stone' } }, 2);
    const cart = new GolfCart(look, { beverage: true }); cart.maxSpeed = 4;
    // a sign on the roof
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 40; const x = cv.getContext('2d');
    x.fillStyle = '#f2c230'; x.fillRect(0, 0, 128, 40); x.fillStyle = '#1f3d26'; x.textAlign = 'center'; x.font = `bold ${fitFontSize(26, 128 * 0.86, px => { x.font = `bold ${px}px sans-serif`; return x.measureText('\u{1F37A} DRINKS').width; })}px sans-serif`; x.fillText('\u{1F37A} DRINKS', 64, 30);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 1.2), [new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ map: tex }), ...Array(4).fill(new THREE.MeshLambertMaterial({ color: 0xf2c230 }))]);
    sign.position.set(0, 2.33, -0.32); cart.chassis.add(sign);
    E.scene.add(cart.group);
    const cp = world.cartPath, i = Math.floor(cp.length * 0.4), a = cp[i], b = cp[i + 1];
    cart.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)));
    const driver = new Golfer({ look }); cart.setDriver(driver, E.scene);
    C.beerCart = new BeerCart(cart, driver, world, {
      players: beerPlayers,
      horn: () => { const me = myPlayer(), d = me ? Math.hypot(me.x - cart.x, me.z - cart.z) : 0; SFX.playHorn(Math.max(0.1, 1 - d / 60)); },
      avoid: () => autoAvoid(cart),
      reset: () => { const me = myPlayer(); if (me && Math.hypot(me.x - cart.x, me.z - cart.z) < 80) UI.toast('The beer cart found another way', 1800); },
      notice: (pid, d) => {
        const text = `The beer cart is waiting on the path, ${fmtDist(d, { round: true })} away`;
        if (C.P[pid] && mine(C.P[pid])) UI.toast(text, 2600);
        else if (C.net && C.R.players[pid]) C.net.sendTo(C.R.players[pid].owner, 'beerNotice', { pid, d });
      },
    });
  }
  // the golfers the beer cart can serve: everyone online (the host runs it), the current player in a local game
  function beerPlayers() {
    const list = C.net ? C.P.filter(q => mine(q) || q.net) : [ctlP()].filter(Boolean);
    return list.map(q => {
      const own = mine(q), st = own ? (C.cur === q.id ? game.state : moveState()) : q.net.st, rides = q.inCart || q.ride != null;
      const atBall = (st === 'aim' || st === 'address') && q.hs && !q.hs.done;
      return { pid: q.id, x: rides && q.cart ? q.cart.x : q.x, z: rides && q.cart ? q.cart.z : q.z, hasDrink: own ? !!q.can : !!(q.net && q.net.can),
        addressing: atBall ? { bx: q.hs.bx, bz: q.hs.bz, yaw: own ? game.yaw : (q.net && q.net.yaw) || 0 } : null };
    });
  }
  // J: call the beer cart to me
  function callBeerCart(p) {
    if (!beerOn() || !C.beerCart) { UI.toast('No beer cart in this game', 1300); return; }
    if (!p) return;
    if (Math.hypot(C.beerCart.cart.x - p.x, C.beerCart.cart.z - p.z) < 10) { UI.toast("The beer cart's right here", 1300); return; }
    if (C.net && !isHost()) { send('req', { a: 'beerCall', pid: p.id }); UI.toast('\u{1F37A} Beer cart called', 1400); C.beerAsked = performance.now(); return; }
    const r = C.beerCart.call(p.id);
    UI.toast(r === 'ok' ? '\u{1F37A} Beer cart called' : 'The beer cart is already on its way', 1400);
  }
  function beerCartFrame(dt) {
    const b = C.beerCart; if (!b || !C.world) return;
    if (C.net && !isHost()) b.guestFrame(dt); else b.frame(dt);
    beerMenu();
  }
  // above the stopped beer cart: what you can get
  const bcMenu = document.createElement('div'); bcMenu.id = 'bcMenu'; document.body.appendChild(bcMenu);
  const bcV = new THREE.Vector3();
  function beerMenu() {
    const b = C.beerCart, me = ctlP();
    const show = b && me && b.stopped() && Math.hypot(b.cart.x - me.x, b.cart.z - me.z) < 18;
    bcMenu.classList.toggle('on', !!show); if (!show) return;
    bcV.set(b.cart.x, b.cart.group.position.y + 2.9, b.cart.z).project(E.camera);
    if (bcV.z > 1) { bcMenu.classList.remove('on'); return; }
    const html = `<b>K</b> Beer${powerOn() ? ' \u00b7 <b>I</b> Energy drink' : ''}`;
    if (bcMenu.innerHTML !== html) bcMenu.innerHTML = html;
    bcMenu.style.transform = `translate(${(bcV.x * 0.5 + 0.5) * innerWidth}px, ${(-bcV.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
  }
  // ---------- cart knockdowns (render/ragdoll.js) ----------
  const KNOCK_SPEED = 3.3, MAX_RAGDOLLS = 4; // m/s (about 12 km/h): slower than that is just a bump
  const knockOK = () => (C.net && !isHost() ? !(C.R && C.R.knock === false) : settings.cartKnock !== false) && C.P.filter(q => q.rag).length < MAX_RAGDOLLS;
  // pid is knocked over by by's cart; imp is the cart's velocity. The driver's computer detects it and tells everyone.
  function knockdown(pid, by, imp, local) {
    const q = C.P[pid], d = C.P[by]; if (!q || q.rag || q.inCart || q.ride != null || !C.world) return;
    if (C.P.filter(o => o.rag).length >= MAX_RAGDOLLS) return;
    if (local) send('knockdown', { pid, by, imp }, true);
    const g = q.golfer, gain = emoteGain(q);
    if (q.emo) { q.emo = null; } q.jump = null;
    if (g.root.parent !== E.scene) E.scene.add(g.root);
    const sp = Math.hypot(imp.vx, imp.vz);
    const vel = { x: imp.vx * 0.85, y: 3 + Math.min(1, sp / 12), z: imp.vz * 0.85 };
    const doll = new Ragdoll(g.ragdollPoints(), vel, (Math.random() - 0.5) * 5, (x, z) => E.visualGround(x, z), () => SFX.playBodyThud(gain));
    q.rag = { doll, t: 0, phase: 'fly' };
    SFX.playOof(gain);
    const b = q.tag.querySelector('.nb'); b.textContent = '\u{1F915}'; b.classList.add('on');
    clearTimeout(q.emoteT); q.emoteT = setTimeout(() => b.classList.remove('on'), 2200);
    if (mine(q)) game.slowT = 0.5; // a moment of slow motion on the knocked-over player's screen
    UI.toast(`<b>${UI.esc(d ? d.name : 'A cart')}</b> ran over <b>${UI.esc(q.name)}</b>!`, 2200);
    if (d && (!C.net || isHost())) { const rp = C.R.players[by]; rp.ranOver = (rp.ranOver || 0) + 1; }
  }
  function ragFrame(dt) {
    for (const q of C.P) {
      const r = q.rag; if (!r) continue;
      const g = q.golfer;
      // never in the way of a shot: if it's their turn at the ball, they're straight back up
      if ((mine(q) && C.cur === q.id && ['aim', 'address'].includes(game.state)) || (!mine(q) && q.net && ['aim', 'address'].includes(q.net.st))) { q.rag = null; continue; }
      r.t += dt;
      if (r.phase === 'fly') {
        r.doll.update(dt); g.poseFromPoints(r.doll.p);
        if ((r.doll.still > 1.2 && r.t > 2.0) || r.t > 4) {
          // get up where the body lies (on my own computer: a free, dry spot; the others hear it in my presence)
          const hl = r.doll.point('hipL'), hr = r.doll.point('hipR');
          let x = (hl.x + hr.x) / 2, z = (hl.z + hr.z) / 2;
          if (mine(q)) { const s = freeSpot(x, z, obstacles(q, false), { minR: 0, maxR: 6, ok: (a, b) => C.world.surf(a, b) !== 'water' }); if (s) { x = s.x; z = s.z; } }
          const from = r.doll.p.map(v => v.clone());
          q.x = x; q.z = z;
          g.root.position.set(x, E.visualGround(x, z), z); g.root.rotation.set(0, Math.PI / 2 - q.heading, 0);
          g.poseStand(0); const to = g.ragdollPoints();
          Object.assign(r, { phase: 'up', u: 0, from, to });
          g.poseFromPoints(from);
        }
      } else {
        r.u += dt / 0.6;
        const k = Math.min(1, r.u), e = k * k * (3 - 2 * k);
        g.poseFromPoints(r.from.map((v, i) => v.clone().lerp(r.to[i], e)));
        if (k >= 1) { q.rag = null; g.poseStand(0); }
      }
    }
  }
  // the emote wheel: hold B, point with the mouse, let go
  const wheel = document.createElement('div'); wheel.id = 'emoteWheel';
  wheel.innerHTML = EMOTES.map((e, i) => `<div class="ew" data-i="${i}" style="--a:${i * 45}deg"><b>${e[0]}</b><span>${i + 1} ${e[2]}</span></div>`).join('') + '<div class="ewMid">Emotes</div>';
  document.body.appendChild(wheel);
  function openWheel() {
    if (C.wheel) return;
    C.wheel = { x: 0, y: 0, sel: -1 };
    wheel.querySelectorAll('.ew').forEach(el => el.classList.toggle('off', +el.dataset.i === FINGER && !cheeky()));
    wheel.classList.add('on'); wheelSel();
  }
  function wheelSel() {
    const w = C.wheel, d = Math.hypot(w.x, w.y);
    w.sel = d < 28 ? -1 : ((Math.round(Math.atan2(w.x, -w.y) / (Math.PI / 4)) % 8) + 8) % 8;
    if (w.sel === FINGER && !cheeky()) w.sel = -1;
    wheel.querySelectorAll('.ew').forEach(el => el.classList.toggle('sel', +el.dataset.i === w.sel));
  }
  function closeWheel(play) {
    if (!C.wheel) return;
    const sel = C.wheel.sel; C.wheel = null; wheel.classList.remove('on');
    if (play && sel >= 0) emote(sel);
  }
  const headV = new THREE.Vector3();
  // Name tags: at most 20 times a second, and the page is only touched when a tag moves by a pixel
  // or more (changing the page is what costs time, not the maths).
  let tagT = 0;
  function updateTags() {
    const now = performance.now(); if (now - tagT < 50) return; tagT = now;
    const show = C.P.length > 1 || C.net, cam = E.camera, w = innerWidth, h = innerHeight;
    const hide = p => { if (p.tagShown !== false) { p.tag.style.display = 'none'; p.tagShown = false; } };
    for (const p of C.P) {
      if (!show || !p.golfer.root.visible || (C.R.players[p.id] && C.R.players[p.id].left)) { hide(p); continue; }
      p.golfer.head.getWorldPosition(headV); headV.y += 0.5;
      const d = cam.position.distanceTo(headV); headV.project(cam);
      if (headV.z > 1 || d > 260 || Math.abs(headV.x) > 1.1 || Math.abs(headV.y) > 1.1) { hide(p); continue; }
      const k = Math.max(0.6, Math.min(1, 14 / d)), x = Math.round((headV.x + 1) / 2 * w), y = Math.round((1 - headV.y) / 2 * h), kk = Math.round(k * 50);
      if (p.tagShown !== true) { p.tag.style.display = ''; p.tagShown = true; }
      if (x !== p.tagX || y !== p.tagY || kk !== p.tagK) { p.tagX = x; p.tagY = y; p.tagK = kk; p.tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${kk / 50})`; }
      const turn = p.id === C.cur; if (turn !== p.tagTurn) { p.tagTurn = turn; p.tag.classList.toggle('turn', turn); }
    }
  }

  function resume() {
    const R = loadSaved(); if (!R) return;
    UI.closeOv(); C.R = R; begin(); startHole(!!R.hole);
  }
  function begin() {
    if (C.active) teardownHole();
    disposePlayers();
    C.active = true; game.mode = 'course';
    E.showRange(false); $('hud').classList.remove('hidden'); $('coursePanels').classList.remove('hidden');
    game.started = true;
    buildPlayers();
    if (!C.map) {
      C.map = new CU.HoleMap($('mapCanvas'), mapOpts);
      const btns = document.createElement('div'); btns.className = 'mapBtns';
      btns.innerHTML = '<button title="Zoom in">+</button><button title="Zoom out">&minus;</button><button title="The whole hole">Reset</button><button title="Big map (N)">N</button>';
      const [bi, bo, br, bn] = btns.querySelectorAll('button');
      bi.onclick = () => C.map.zoomAt(1.5); bo.onclick = () => C.map.zoomAt(1 / 1.5); br.onclick = () => C.map.reset() || drawMap(); bn.onclick = () => toggleBigMap();
      $('holeMapPanel').insertBefore(btns, $('mapRead'));
    }
  }
  function teardownHole() {
    E.exitAddress();
    if (C.view) { C.view.dispose(); C.view = null; }
    if (C.slope) { C.slope.dispose(); C.slope = null; }
    E.clearTracers();
    clearCans(); if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
    for (const q of C.P) if (q.spark) { E.scene.remove(q.spark); q.spark.geometry.dispose(); q.spark = null; }
    if (C.crowd) { C.crowd.dispose(); C.crowd = null; SFX.setCrowdMurmur(0); }
  }
  function quit() {
    SFX.setCartSound(0, false);
    if (C.cer) { const c = C.cer; c.done = () => {}; endCeremony(); }
    TV.clear();
    teardownHole(); disposePlayers();
    if (C.net) { C.net.close(); C.net = null; }   // destroys the PeerJS peer and every connection
    C.reconnecting = false; C.H = null; C.shown = {}; C.replay = null; C.watch = false; C.myMode = null; C.onExit = null; C.hostAway = false; C.watchdog = 0; updateNetNote();
    if ((location.hash || '').startsWith('#join')) history.replaceState(null, '', location.pathname + location.search);
    C.active = false; C.world = null; C.R = null; game.mode = 'range'; game.drunk = null; E.swing.drunk = 0; updateBeerHud(null);
    $('coursePanels').classList.add('hidden'); CU.hideBanner(); $('rangefinder').classList.add('hidden'); $('info').classList.remove('course');
  }

  // Load a hole and set the scene. The host (or a single computer) also starts the hole state;
  // a guest passes the state it was sent (opts.H) and just shows it.
  function startHole(restore, opts = {}) {
    teardownHole();
    UI.closeOv();
    const def = holeDef();
    const world = buildHoleWorld(def, { pin: RS.pinAt(C.R, C.R.holeIdx) });
    C.world = world; E.setWorld(world);
    C.view = buildHoleView(E.scene, world, E.W.quality, settings.quality);
    clearCans(); setupBeerCart(world);
    if (tourOn()) C.crowd = createTourScene(E.scene, world, { ground: E.visualGround, tee: C.R.setup.tee, level: crowdLevel(),
      teeClock: C.R.holeIdx === 0, greenClock: C.R.holeIdx === RS.baseHoleCount(C.R) - 1 }); // the clocks: first tee, final green
    if (C.crowd) { // free drops from the stands, tent, towers and booth (the rules); balls hitting spectators (the physics)
      world.structures = C.crowd.structures;
      const crowd = C.crowd; world.people = (x, z) => crowd.people(x, z);
    }
    C.fore = null;
    C.hush = false;
    C.map.setHole(world); if (C.bigMap) C.bigMap.setHole(world);
    const H = restore && C.R.hole && C.R.hole.H ? C.R.hole : null;
    // wind for this hole; the hardest hole plays into a stiff breeze
    if (H) game.wind = H.wind;
    else if (opts.H) game.wind = opts.H.wind; // online: the host decides the wind
    else if (!C.R.setup.wind) game.wind = { x: 0, z: 0 };
    else if (def.wind === 'into') { const t = world.tees.middle, g = world.green, d = Math.hypot(g.x - t.x, g.z - t.z), s = 4 + Math.random() * 2; game.wind = { x: -(g.x - t.x) / d * s, z: -(g.z - t.z) / d * s }; }
    else { const s = Math.random() * 5, a = Math.random() * Math.PI * 2; game.wind = { x: Math.sin(a) * s, z: -Math.cos(a) * s }; }
    C.view.grass.setWind(game.wind.x, game.wind.z); SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z));
    const tee = world.tees[C.R.setup.tee];
    // the hole state: from the save, from the host, or new (host)
    if (opts.H) C.H = opts.H;
    else if (H) C.H = H.H;
    else C.H = RS.newHole(C.R, world, { seq: C.H ? C.H.seq : 0, wind: game.wind, now: Date.now() });
    C.shown = { holeIdx: C.R.holeIdx };
    C.order = C.H.order;
    // carts parked by the cart path near the tee, golfers waiting beside the tee box
    const cp = world.cartPath, ci = nearestIdx(cp, tee.x, tee.z);
    C.carts.forEach((k, i) => {
      k.setDriver(null, E.scene); k.setPassenger(null, E.scene); k.parkKey = null; k.auto = null;
      const a = cp[Math.min(cp.length - 1, ci + i * 2)], b = cp[Math.min(cp.length - 1, ci + i * 2 + 1)], sv = H && H.carts && H.carts[i];
      if (sv) k.place(world, sv.x, sv.z, sv.yaw); else k.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)) || tee.yaw);
      k.group.visible = !tourOn();
      if (tourOn()) k.place(world, 5000 + i * 10, 5000, 0); // on tour everyone walks: the carts are kept well out of the way
    });
    C.P.forEach((p, i) => {
      const hs = H ? Object.assign({}, C.H.hs[i], H.players[i]) : null;
      p.hs = Object.assign({}, C.H.hs[i]);
      p.inCart = false; p.ride = null; p.cid = null; p.net = null;
      p.golfer.root.visible = !C.R.players[i].left;
      // everyone starts the hole in a group beside and behind the tee box, never on the hitting spot
      const e = teeWaitSpot(i);
      p.x = hs ? hs.x : e.x; p.z = hs ? hs.z : e.z;
      p.heading = hs ? hs.heading : tee.yaw;
      standGolfer(p);
      if (p.caddy) { const c = p.caddy; c.x = p.x - Math.sin(tee.yaw) * 2.2 + Math.cos(tee.yaw) * 1.2; c.z = p.z + Math.cos(tee.yaw) * 2.2 + Math.sin(tee.yaw) * 1.2; c.heading = tee.yaw; c.lodT = 0; c.moving = null; placeCaddy(c, 0, 0); }
    });
    C.caddyLine = null; C.caddyJob = null; hideCaddyBubble();
    applySeats();
    C.slopeOn = false; C.cur = -1; C.replay = null;
    renderBalls();
    E.refreshHUD();
    const n = C.R.holeIdx + 1, total = RS.holeCount(C.R), sd = RS.isSuddenDeath(C.R);
    const banner = `<div class="bn">Hole ${def.n}<small>${sd ? 'Sudden death' : `${n} of ${total}`}</small></div>${tourOn() ? `<div class="bs tourSt">${UI.esc(RS.matchNow(C.R).text)}</div>` : ''}<div class="bt">${def.name}</div><div class="bs">Par ${def.par} &middot; ${fmtDist(world.length(C.R.setup.tee), { round: true })} &middot; Stroke index ${def.si}</div>`;
    if (H) CU.showBanner(banner, 2500);
    else if (tourOn() && C.R.holeIdx === 0 && C.tvOpenedFor !== (C.R.id || 'x')) { C.tvOpenedFor = C.R.id || 'x'; startOpening(banner); } // the TV opening, once a match on each screen
    else { CU.showBanner(banner + '<div class="bk">Click or press any key to skip the flyover</div>'); startFlyover(); }
    if (isHost() && !opts.H) commit(); // everyone gets the new hole (the turn shows here after the flyover)
    else present();
    save();
  }
  function nearestIdx(pts, x, z) { let bi = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; bi = i; } }); return bi; }

  // ---------- flyover ----------
  function startFlyover() {
    const W = C.world;
    C.fly = { t: 0, dur: Math.min(9, 4.5 + W.L / 110) };
    game.state = 'flyover'; E.rig.setMode('follow');
    E.refreshHints();
  }
  function endFlyover() {
    if (!C.fly) return;
    const open = C.fly.open, html = open ? open.banner : $('holeBanner').innerHTML.replace(/<div class="bk">.*<\/div>/, '');
    C.fly = null; CU.hideBanner();
    if (open) { TV.clear(); C.tvLast = performance.now(); C.tvNext = C.tvLast + 15000; }
    setTimeout(() => CU.showBanner(html, open ? 2600 : 1), 0);
    if (!open) setTimeout(teeComment, 1200);
    present();
  }
  // The TV opening on the first tee of a Tour match (about 11 s, any key skips it): high over the
  // hole, then the commentators in their booth, then the players on the tee, with captions.
  function startOpening(banner) {
    const R = C.R, names = R.players.map(p => p.name), W = C.world, ws = Math.hypot(game.wind.x, game.wind.z);
    const wind = settings.units === 'metres' ? `${ws.toFixed(1)} m/s` : `${Math.round(ws * 2.237)} mph`;
    const weather = ws < 1.5 ? 'Sunny and calm' : ws < 4 ? `Sunny, light breeze, ${wind}` : ws < 7 ? `Sunny and breezy, ${wind}` : `Windy, ${wind}`;
    const lines = openingLines(R.id || names.join('|'), { a: names.slice(0, -1).join(', '), b: names[names.length - 1] });
    const cues = [
      [0.3, () => TV.caption('Live', EVENT, 3800)],
      [1.0, () => TV.say(lines[0], 4200)],
      [4.6, () => TV.caption('In the commentary box', SPEAKERS.join(' & '), 3200)],
      [5.4, () => TV.say(lines[1], 4200)],
      [8.0, () => TV.caption(`${RS.baseHoleCount(R)} holes · Match Play`, names.join(' vs '), 2200)],
      [10.0, () => TV.caption('Weather', weather, 2000)],
    ];
    if (lines[2]) cues.push([9.6, () => TV.say(lines[2], 2600)]);
    CU.showBanner('<div class="bk">Click or press any key to skip</div>');
    C.fly = { t: 0, dur: 12, open: { banner, cues, booth: C.crowd && C.crowd.plan && C.crowd.plan.booth,
      clock: C.crowd && C.crowd.clocks && C.crowd.clocks.find(c => c.at === 'tee'), shot: -1 } };
    game.state = 'flyover'; E.rig.setMode('follow');
    E.refreshHints();
  }
  function openingCamera() {
    const W = C.world, f = C.fly, o = f.open, t = f.t;
    for (const c of o.cues) if (!c.done && t >= c[0]) { c.done = true; c[1](); }
    // with the club's clock on the tee: booth 4.5-7.2 s, a short look at the clock to 8.6 s, then the players
    const cut = o.clock ? 7.2 : 8, pl = o.clock ? 8.6 : 8;
    const shot = t < 4.5 ? 0 : t < cut ? 1 : t < pl ? 3 : 2, snap = shot !== o.shot; o.shot = shot;
    const tee = W.tees[C.R.setup.tee], fw = { x: Math.sin(tee.yaw), z: -Math.cos(tee.yaw) };
    if (shot === 0 || (shot === 1 && !o.booth)) { // high over the hole, drifting towards the green
      const k = Math.min(1, t / 4.5), q = W.pointOn(Math.min(W.L, k * W.L * 0.55)), la = W.pointOn(Math.min(W.L, k * W.L * 0.55 + 160));
      const pos = new THREE.Vector3(q.x - q.dx * 70, W.height(q.x, q.z) + 75 - 15 * k, q.z - q.dz * 70);
      return { pos, look: new THREE.Vector3(la.x, W.height(la.x, la.z), la.z), k: 3, snap };
    }
    if (shot === 1) { // the booth: in front of it, a slow push in on the two commentators
      const b = o.booth, bf = { x: Math.sin(b.yaw), z: Math.cos(b.yaw) }, k = (t - 4.5) / (cut - 4.5), d = 11 - 3 * k, gy = W.height(b.x, b.z);
      const pos = new THREE.Vector3(b.x + bf.x * d + bf.z * 1.5, gy + 4.6, b.z + bf.z * d - bf.x * 1.5);
      return { pos, look: new THREE.Vector3(b.x, gy + 4.4, b.z), k: 3, snap };
    }
    if (shot === 3) { // the clock by the tee: its face, close up, the minute hand on the real time
      const c = o.clock, n = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) }, k = (t - cut) / (pl - cut), d = 3.6 - 0.8 * k, cy = c.y + 3.43;
      const pos = new THREE.Vector3(c.x + n.x * d + n.z * 0.9, cy - 0.35, c.z + n.z * d - n.x * 0.9);
      return { pos, look: new THREE.Vector3(c.x, cy - 0.45, c.z), k: 3, snap }; // the dial above the captions
    }
    // the players waiting on the tee, from in front and to the side
    let cx = 0, cz = 0, n = 0; for (const p of C.P) if (p.golfer.root.visible) { cx += p.x; cz += p.z; n++; }
    cx /= n || 1; cz /= n || 1;
    const k = (t - pl) / (12 - pl), side = { x: -fw.z, z: fw.x }, gy = W.height(cx, cz);
    const pos = new THREE.Vector3(cx + fw.x * (9 - k) + side.x * 4, gy + 2.2, cz + fw.z * (9 - k) + side.z * 4);
    return { pos, look: new THREE.Vector3(cx, gy + 1.2, cz), k: 3, snap };
  }
  function flyCamera() {
    if (C.fly.open) return openingCamera();
    const W = C.world, f = C.fly, k = f.t / f.dur, e = k * k * (3 - 2 * k), s = e * W.L;
    const q = W.pointOn(Math.max(0, Math.min(W.L, s))), la = W.pointOn(Math.min(W.L, s + 110));
    const h = 34 - 14 * e, back = 60 - 30 * e;
    const pos = new THREE.Vector3(q.x - q.dx * back, 0, q.z - q.dz * back); pos.y = Math.max(W.height(pos.x, pos.z), W.height(q.x, q.z)) + h;
    const look = new THREE.Vector3(la.x, W.height(la.x, la.z), la.z);
    if (k > 0.85) look.lerp(new THREE.Vector3(W.cupX, W.height(W.cupX, W.cupZ), W.cupZ), (k - 0.85) / 0.15);
    return { pos, look, k: 3, snap: f.t === 0 };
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
    const held = SHOW.holding(C.replay, H, performance.now(), holdSlack()) ? C.replay.pid : -1, wasHeld = C.heldPid != null && C.heldPid >= 0;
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
    let did = fresh;
    // the result of the last shot (or a mulligan, an unplayable): once this screen's replay is over
    // a replay holds the next turn back for at most its real flight time (a slow screen mustn't hold anyone up)
    // On one computer the result must wait for the ball to finish rolling: main.js sets the 'flight' state only
    // AFTER onStrike() has applied the shot, so checking game.state here let "Gimme!" appear at the moment of the strike.
    const replaying = !!C.replay && !C.replay.done && (game.state === 'flight' || !C.net || performance.now() - C.replay.t0 < 400) && performance.now() - C.replay.t0 < C.replay.dur * 1000 + holdSlack();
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
  function showResult(H) {
    const p = H.shot ? C.P[H.shot.pid] : null;
    let msg = H.msg.startsWith('@dist:') ? `${fmtDist(+H.msg.slice(6), { round: true })} to the pin` : H.msg;
    if (p && H.mull && H.mull.pid === p.id && mine(p) && RS.mulligansLeft(C.R, C.world, p.id) > 0 && H.phase === 'shotInFlight') {
      const n = RS.mulligansLeft(C.R, C.world, p.id); msg += ` <span class="small">&middot; <b>R</b> for a mulligan (${n === Infinity ? 'unlimited' : n + ' left'})</span>`;
    }
    UI.toast(msg, 3200);
    if (tourOn() && H.msgNo !== H.shotNo) concedeComment(H);
    if (p && H.msgNo === H.shotNo && H.shot) {
      crowdReact(H.shot.react, p);
      if (tourOn()) shotComment(H, p);
      if (H.shot.kind === 'birdie') { SFX.playCup(); showEmote(p.id, 5); }
      if (H.shot.kind === 'water' || H.shot.kind === 'ob') showEmote(p.id, 6);
    }
  }
  // Every ball comes from the state: drawn where it lies unless that player has holed out or
  // picked up, or hasn't teed off yet. The one in the air on this screen is drawn by the replay.
  function renderBalls() {
    if (!C.H || !C.world) return;
    C.P.forEach((p, i) => {
      if (C.replay && C.replay.pid === i && game.state === 'flight') return;
      if (C.cur === i && mine(p) && (game.state === 'aim' || game.state === 'address')) return; // the ball I'm about to hit
      const h = p.hs || C.H.hs[i], show = h.teedOff && !h.done; // the shown copy: a held ball stays where it was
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
  function beginTurn(id) {
    const prev = C.prevTurn; C.cur = id; C.prevTurn = id;
    if (tourOn()) hideCaddyBubble(); // the caddy speaks when you step up to the ball (goToBall), not when the turn starts
    const p = curP(), W = C.world;
    // the others stand (or sit in their carts) where they are; online, my own golfer carries on as it was
    const me = ctlP();
    for (const q of C.P) if (q !== p && !(C.net && q === me) && (mine(q) || !q.net)) standGolfer(q);
    for (const q of C.P) q.beacon.visible = false;
    E.setActor(p.golfer, p.ball, p.handed, p.color, p.look.trail);
    UI.hideCarryCard(); E.aim.clearClubTracer(); E.aim.hide();
    if (!mine(p)) { // someone else's turn (online): I keep moving my own golfer; I just can't hit yet
      game.lie = p.hs.lie;
      if (game.state === 'aim' || game.state === 'address') E.exitAddress();
      const mode = rfOn() ? 'rangefinder' : me && me.inCart ? 'cart' : me && me.ride != null ? 'ride' : 'walk';
      if (mode !== 'rangefinder') setMyMode(mode);
      p.ball.setVisible(!p.hs.done && p.hs.teedOff); if (p.hs.teedOff && !p.hs.done) { const y = E.visualGround(p.hs.bx, p.hs.bz); p.ball.set(p.hs.bx, y, p.hs.bz, y); }
      UI.toast(`<b>${UI.esc(p.name)}</b> to play &middot; ${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin. <b>Y</b> to watch.`, 2600);
      E.refreshHUD(); renderPlayers();
      return;
    }
    C.watch = false;
    if (rfOn()) closeRangefinder();
    if (C.net && prev !== id) { // online: make it obvious that it's your turn now
      CU.showBanner(`<div class="bt">Your turn</div><div class="bs">${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin</div>`, 2400);
      SFX.playTurn();
    }
    if (p.ride != null && p.hs.teedOff && Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) > NEAR_BALL && !C.R.setup.autoTravel) {
      setMyMode('ride');
      UI.toast(`Your turn: you're riding in a cart. <b>E</b> to get out, <b>T</b> to go to your ball.`, 3600);
      E.refreshHUD(); renderPlayers(); return;
    }
    const pin = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
    const who = C.P.length > 1 && !C.net ? `<b>${UI.esc(p.name)}</b> to play &middot; ` : ''; // online you get the "Your turn" banner instead
    const cap = t => (who ? t : t.charAt(0).toUpperCase() + t.slice(1));
    if (!p.hs.teedOff) {
      if (p.inCart) leaveCart(p);
      goToBall(p, true);
      UI.toast(`${who}${cap('tee shot')} &middot; ${fmtDist(pin, { round: true })} to the pin`, 2600);
    } else if (C.R.setup.autoTravel || Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) < NEAR_BALL) {
      if (p.inCart) moveCartNear(p);
      goToBall(p);
      UI.toast(`${who}${ORD[Math.min(11, p.hs.strokes)]} shot &middot; ${fmtDist(pin, { round: true })} to the pin`, 2400);
    } else {
      setMyMode(p.inCart ? 'cart' : 'walk');
      C.camYaw = Math.atan2(p.hs.bx - p.x, -(p.hs.bz - p.z));
      UI.toast(`${who}${cap('your ball is')} <b>${fmtDist(Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz), { round: true })}</b> away. Walk (W A S D)${tourOn() ? '' : ', drive your cart (<b>E</b>),'} or press <b>T</b> to go there.`, 4200);
    }
    if (prev !== id) save();
    E.refreshHUD(); renderPlayers();
  }

  // step up behind the ball (the behind view, ready to aim)
  function goToBall(p, isTee) {
    const W = C.world, hs = p.hs;
    if (p.inCart) leaveCart(p);
    if (p.ride != null) leaveRide(p);
    if (p.golfer.root.parent !== E.scene) E.scene.add(p.golfer.root);
    p.golfer.root.rotation.set(0, 0, 0);
    const dist = Math.hypot(W.cupX - hs.bx, W.cupZ - hs.bz);
    // aim at the flag; off the tee of a long hole, aim along the fairway instead
    let tx = W.cupX, tz = W.cupZ;
    if (isTee && W.par > 3) { const q = W.pointOn(Math.min(W.L - 20, Math.max(150, W.tees[C.R.setup.tee].s + 225))); tx = q.x; tz = q.z; }
    game.yaw = Math.atan2(tx - hs.bx, -(tz - hs.bz));
    game.lie = hs.lie;
    game.clubIdx = E.pickClub(dist, hs.lie);
    if (isTee && W.par > 3) game.clubIdx = 0;
    E.placeBall(hs.bx, hs.bz, hs.lie, { snap: true });
    p.x = hs.bx; p.z = hs.bz; // the player is at the ball now (saved, so a reload resumes here)
    save();
    C.view.props.hole.setPulled(hs.lie === 'green');
    p.beacon.visible = false;
    // Tour: your caddy's advice, now that you're at the ball (on the tee, that's as soon as your turn starts)
    if (tourOn() && mine(p) && myTurn()) { const id = p.id, key = `${C.H.holeIdx}:${C.H.turnNo}`; clearTimeout(C.caddyAskT); C.caddyAskT = setTimeout(() => { if (C.active && C.cur === id && C.H && `${C.H.holeIdx}:${C.H.turnNo}` === key && !E.swing.swinging && game.state !== 'flight') askCaddy(false); }, 700); }
    if (hs.lie === 'sand' && dist < 45 && !C.sandTip) { C.sandTip = true; UI.toast('Bunker shot: the sand takes the pace off, so <b>swing about twice as hard</b> as the distance looks.', 4200); }
    // Green reading (Options): off, with G (default), or automatic on the green
    if (settings.greenRead === 'off') C.slopeOn = false;
    updateSlope();
    E.refreshHUD();
  }

  // I hit the ball. The host applies the rules straight away; a guest sends the shot to the host
  // (and to everyone, who replay it). It counts once the host's state says so.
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
    if (tourOn()) { showMatchHoleEnd(last); return; }
    if (last && isHost()) { if (!C.net) clearSave(); else clearHostSave(); }
    if (!C.net) {
      if (last) CU.showScorecard(R, null, null, 'Round complete', [{ label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }, { label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }]);
      else CU.showScorecard(R, n, null, `After hole ${n}`, [{ label: `Hole ${holeNumAt(R.holeIdx + 1)} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); nextHole(); } }, { label: 'Menu', onClick: () => E.showMenu() }]);
    } else {
      const host = isHost(), leave = { label: 'Leave game', onClick: leaveOnline };
      const me = myPlayer();
      const btns = last ? (host ? [{ label: 'Play again with the same players', onClick: playAgain }, leave] : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, leave])
        : [{ label: `Next hole <span>&#x25B6;</span>`, onClick: () => { if (!me) return; if (host) { if (RS.markReady(H, me.id)) commit(); hostTick(); } else send('req', { a: 'ready', pid: me.id }); C.shown.ready = true; updateHoleEndWait(); } },
          ...(host ? [{ label: 'Start next hole now', onClick: () => { UI.closeOv(); nextHole(); } }] : []), leave];
      CU.showScorecard(R, last ? null : n, null, last ? 'Round complete' : `After hole ${n}`, btns);
      if (last && !host) $('scB0').disabled = true;
      if (!last) { const w = document.createElement('p'); w.className = 'small'; w.id = 'heWait'; $('ovBox').appendChild(w); C.shown.ready = false; updateHoleEndWait(); }
    }
    if (last) { const w = document.createElement('p'); w.className = 'winner'; w.innerHTML = CU.winnerText(R) + funStats(R); $('ovBox').insertBefore(w, $('ovBox').children[1]); SFX.playCup(); }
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
    if (last && !host) $('scB0').disabled = true;
    // the head-to-head record (kept on this computer), counted once when the match is decided
    let rec = '';
    if (over) {
      const w = R.players[over.w].name, others = R.players.filter((p, i) => i !== over.w).map(p => p.name);
      if (!C.shown.h2h && !M.fun) { for (const l of others) H2H.addResult(w, l, R.id || ''); C.shown.h2h = true; }
      // one against one: their record; with more players, the winner's record against each of the others
      rec = R.players.length === 2 ? H2H.recordText(R.players[0].name, R.players[1].name) : 'Head-to-head: ' + others.map(l => { const r = H2H.record(w, l); return `${w} ${r.a}-${r.b} ${l}`; }).join(' · ');
    }
    const el = document.createElement('p'); el.className = 'winner' + (over && last ? ' matchWon' : '');
    el.innerHTML = line + (rec ? `<br><small>${esc(rec)}.</small>` : '');
    $('ovBox').insertBefore(el, $('ovBox').children[1]);
    if (!last && C.net) { const w = document.createElement('p'); w.className = 'small'; w.id = 'heWait'; $('ovBox').appendChild(w); C.shown.ready = false; updateHoleEndWait(); }
    if (last && over) SFX.playCup();
    if (over && !M.fun && !C.shown.roar) { C.shown.roar = true; crowdReact('roar'); }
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

  // ---------- looks (the Locker room) ----------
  // a player's look changed (theirs from the host's state, or mine): golfer, clubs, ball and bag again
  function refreshLook(p) {
    const rp = C.R.players[p.id], key = JSON.stringify(rp.look || null);
    if (p.lookKey === undefined) { p.lookKey = key; return; }
    if (p.lookKey === key) return;
    p.lookKey = key;
    p.look = resolveLook(rp, p.id);
    p.golfer.setLook(p.look); p.ball.setStyle(p.look.ball);
    const parent = p.bag.parent, pos = p.bag.position.clone();
    if (parent) parent.remove(p.bag);
    p.bag = buildBag(p.look); mergeStatic(p.bag, [], { colors: true }); p.bag.rotation.x = -0.25;
    if (parent) { parent.add(p.bag); p.bag.position.copy(pos); }
    if (C.cur === p.id) E.setActor(p.golfer, p.ball, p.handed, p.color, p.look.trail);
  }
  // Save in the Locker room during a round: online the host checks it and tells everyone
  function changeMyLook(look) {
    const p = myPlayer(); if (!p) return;
    if (C.net && !isHost()) { send('req', { a: 'look', pid: p.id, look: sanitizeLook(look) }); return; }
    C.R.players[p.id].look = sanitizeLook(look);
    if (C.H) { C.H.seq++; commit(); } else refreshLook(p);
  }
  // not while it's your turn to hit
  const lockerAllowed = () => !(C.active && myPlayer() && C.cur === myPlayer().id && myTurn() && ['aim', 'address', 'flight'].includes(game.state));

  // ---------- shared carts: seats and bags (carts.js); the host decides who sits where ----------
  // what a self-driving cart steers round: golfers on foot and the other carts close to it
  function autoAvoid(k) {
    const out = [], near = (x, z) => Math.abs(x - k.x) < 12 && Math.abs(z - k.z) < 12;
    for (const q of C.P) {
      if ((C.R.players[q.id] && C.R.players[q.id].left) || q.inCart || q.ride != null || !q.golfer) continue;
      const gp = q.golfer.root.position; if (near(gp.x, gp.z)) out.push({ x: gp.x, z: gp.z, r: GOLFER_R });
    }
    for (const o of C.carts) if (o !== k && near(o.x, o.z)) out.push({ x: o.x, z: o.z, r: 1.3 });
    if (C.beerCart && C.beerCart.cart !== k && near(C.beerCart.cart.x, C.beerCart.cart.z)) out.push({ x: C.beerCart.cart.x, z: C.beerCart.cart.z, r: 1.3 });
    return out;
  }
  // the nearest cart within r metres of a player (on foot)
  function nearestCart(p, r) { if (tourOn()) return null; let best = null, bd = r; C.carts.forEach(k => { const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < bd) { bd = d; best = k; } }); return best; }
  // Ask for a seat change. The host (or a single computer) does it straight away and tells everyone;
  // a guest asks the host. Getting out and parking can't clash with anyone, so a guest does those at
  // once too (the host's state then says the same).
  function seatOp(a, p, extra = {}) {
    const op = Object.assign({ a, pid: p.id }, extra);
    if (isHost()) { if (applySeatOp(op)) { C.H.seq++; commit(); applySeats(); return true; } return false; }
    if (a === 'leave' || a === 'park') { applySeatOp(op); applySeats(); }
    send('req', Object.assign(op, { a: 'cart', op: a }));
    return true;
  }
  function applySeatOp(op) {
    const S = C.H && C.H.carts; if (!S) return false;
    const a = op.op || op.a;
    if (a === 'claim') return CT.claimSeat(S, op.cid, op.pid, op.seat || 'driver') != null;
    if (a === 'leave') { const was = CT.seatOf(S, op.pid), ok = CT.leaveSeat(S, op.pid); if (ok && was && was.seat === 'driver' && op.pos) park(was.cid, op.pos); return ok; }
    if (a === 'slide') return CT.slideOver(S, op.pid);
    if (a === 'park') { if (S[op.cid] && S[op.cid].driver == null && op.pos) { park(op.cid, op.pos); return true; } return false; }
    return false;
  }
  // where a cart nobody's driving was left: sent once in the state, so every screen puts it there
  function park(cid, pos) { const P = C.H.parked || (C.H.parked = {}), old = P[cid]; P[cid] = { x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), yaw: +pos.yaw.toFixed(3), n: (old ? old.n : 0) + 1 }; }
  // Show the seats from the state: who drives and who rides each cart, the bags on the back, and
  // carts nobody drives where they were parked. My own golfer's mode follows (walking, driving, riding).
  function applySeats() {
    const S = C.H && C.H.carts; if (!S || !C.carts.length || !C.world) return;
    S.forEach((c, cid) => {
      const k = C.carts[cid]; if (!k) return;
      const d = c.driver != null ? C.P[c.driver] : null, pa = c.passenger != null ? C.P[c.passenger] : null;
      if (k.driver !== (d ? d.golfer : null)) k.setDriver(d ? d.golfer : null, E.scene);
      if (k.passenger !== (pa ? pa.golfer : null)) k.setPassenger(pa ? pa.golfer : null, E.scene);
      // the bags on the back: two places, side by side
      c.bags.forEach((pid, slot) => { const b = C.P[pid] && C.P[pid].bag; if (!b) return; if (b.parent !== k.chassis) k.chassis.add(b); b.position.set(c.bags.length > 1 ? (slot ? 0.3 : -0.3) : 0, 0.6, -1.12); });
      const pk = C.H.parked && C.H.parked[cid];
      if (!d && pk && !k.auto && k.parkKey !== pk.n) { k.place(C.world, pk.x, pk.z, pk.yaw); k.parkKey = pk.n; }
    });
    const me = ctlP();
    for (const p of C.P) {
      const st = CT.seatOf(S, p.id), was = p.inCart ? 'driver' : p.ride != null ? 'passenger' : null;
      p.inCart = !!st && st.seat === 'driver'; p.ride = st && st.seat === 'passenger' ? st.cid : null; p.cid = st ? st.cid : null;
      if (st) { p.cart = C.carts[st.cid]; p.x = p.cart.x; p.z = p.cart.z; }
      if (p === me) {
        const mv = moveState(), want = st ? (st.seat === 'driver' ? 'cart' : 'ride') : null;
        if (want && mv !== want && mv !== 'rangefinder' && !['aim', 'address'].includes(mv)) {
          setMyMode(want); if (want === 'cart') C.camYaw = p.cart.yaw;
          if (!was) UI.toast(want === 'cart' ? 'You\'re driving. <b>E</b> to get out.' : `Riding along. <b>E</b> to get out, <b>hold E</b> to take the wheel if it's free.`, 2200);
        }
        if (!want && (mv === 'cart' || mv === 'ride')) setMyMode('walk');
      }
      if (was && !st && !mine(p)) standGolfer(p);
    }
    E.refreshHints();
  }
  // E near a cart: drive it if the driver's seat is free, otherwise ride, otherwise "Cart full"
  function getIn(p) {
    if (tourOn()) { UI.toast('On tour everyone walks (the caddy carries the bag). <b>T</b> takes you to your ball.', 2000); return; }
    const k = nearestCart(p, NEAR_CART);
    if (!k) { const own = C.carts[CT.bagCart(C.H.carts, p.id)] || p.cart; UI.toast(`The nearest cart is ${fmtDist(Math.min(...C.carts.map(c => Math.hypot(c.x - p.x, c.z - p.z))), { round: true })} away. <b>C</b> calls the one with your bag${own ? '' : ''}.`, 1800); return; }
    const c = C.H.carts[k.id];
    if (c.driver != null && c.passenger != null) { UI.toast('Cart full', 1200); return; }
    seatOp('claim', p, { cid: k.id, seat: 'driver' });
  }
  // get out of whichever seat: drivers leave the cart parked where it is
  function getOut(p) {
    if (!p.inCart && p.ride == null) return;
    const k = p.cart, e = p.inCart ? k.exitPoint() : k.passengerExit();
    if (p.inCart) k.speed = 0;
    p.x = e.x; p.z = e.z; p.heading = k.yaw;
    seatOp('leave', p, { pos: { x: k.x, z: k.z, yaw: k.yaw } });
    standGolfer(p);
    if (p === ctlP() && ['cart', 'ride'].includes(moveState())) setMyMode('walk');
    E.refreshHints();
  }
  const leaveCart = getOut, leaveRide = getOut;

  // park the cart somewhere it's allowed, a few metres from the ball
  function moveCartNear(p) {
    const W = C.world, hs = p.hs, toCup = Math.atan2(W.cupX - hs.bx, -(W.cupZ - hs.bz));
    for (let r = 6; r < 40; r += 3) for (let i = 0; i < 12; i++) {
      const a = toCup + Math.PI / 2 + i * Math.PI / 6, x = hs.bx + Math.sin(a) * r, z = hs.bz - Math.cos(a) * r;
      const s = W.surf(x, z);
      if (s !== 'green' && s !== 'tee' && s !== 'sand' && s !== 'water' && s !== 'ob' && !W.trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.5)) { p.cart.place(W, x, z, toCup); p.x = x; p.z = z; return; }
    }
  }
  // C: the cart with your bag on it drives itself to the cart path near you (if nobody's driving it)
  function callCart(p) {
    const W = C.world, cp = W.cartPath, cid = Math.max(0, CT.bagCart(C.H.carts, p.id)), k = C.carts[cid], c = C.H.carts[cid];
    if (c.driver != null) { UI.toast(`<b>${UI.esc(C.P[c.driver].name)}</b> is driving the cart with your bag`, 1800); return; }
    const target = nearestIdx(cp, p.x, p.z), from = nearestIdx(cp, k.x, k.z);
    const pts = [];
    if (from <= target) for (let i = from; i <= target; i++) pts.push(cp[i]); else for (let i = from; i >= target; i--) pts.push(cp[i]);
    k.driveTo(pts, () => { UI.toast('The cart is waiting on the cart path', 1800); seatOp('park', p, { cid, pos: { x: k.x, z: k.z, yaw: k.yaw } }); },
      { onReset: () => UI.toast('Your cart found another way', 1600) });
    UI.toast('The cart with your bag is on its way to the cart path near you', 1800);
  }

  // ---------- fast travel ----------
  function fastTravel() {
    const p = curP(); if (!p || p.hs.done) return;
    const f = $('fade'); f.classList.add('on');
    setTimeout(() => {
      if (p.inCart) { moveCartNear(p); }
      goToBall(p);
      f.classList.remove('on');
    }, 320);
  }

  // T while someone else is hitting: go and wait at a free spot near your ball (you can't hit yet).
  // Never onto anyone's ball or golfer, and never inside a cart.
  function travelNearBall(p) {
    if (!p || !p.hs || p.hs.done) return;
    const W = C.world, hs = p.hs, h = curP(), f = $('fade');
    const at = hs.teedOff ? { x: hs.bx, z: hs.bz } : teeWaitSpot(p.id);
    f.classList.add('on');
    setTimeout(() => {
      if (p.ride != null) leaveRide(p);
      const toCup = Math.atan2(W.cupX - at.x, -(W.cupZ - at.z));
      if (p.inCart) moveCartNear(p);
      else {
        const avoid = C.P.filter(q => q.hs && !q.hs.done).map(q => ({ x: q.hs.bx, z: q.hs.bz }));
        if (h) avoid.push({ x: h.golfer.root.position.x, z: h.golfer.root.position.z });
        const spot = hs.teedOff ? freeSpot(at.x, at.z, obstacles(p, false), { minR: 2.5, avoid, avoidR: 2, prefer: toCup + Math.PI * 0.75, ok: (x, z) => W.surf(x, z) !== 'water' })
          : at;
        p.x = spot.x; p.z = spot.z; p.heading = toCup; standGolfer(p); setMyMode('walk');
      }
      f.classList.remove('on');
      UI.toast(`Waiting by your ball for <b>${UI.esc(h ? h.name : '')}</b> to play`, 1800);
    }, 300);
  }
  // After hitting: off the tee, back to your waiting spot beside it; elsewhere, a step away from any
  // ball someone still has to play, so nobody stands on another player's spot.
  function stepAside(p) {
    const W = C.world, last = C.shots[C.shots.length - 1];
    if (last && last.res && last.res.lie === 'tee' && C.P.some(q => q !== p && q.hs && !q.hs.teedOff)) { const s2 = teeWaitSpot(p.id); p.x = s2.x; p.z = s2.z; return; }
    const balls = C.P.filter(q => q !== p && q.hs && !q.hs.done && q.hs.teedOff).map(q => ({ x: q.hs.bx, z: q.hs.bz }));
    if (balls.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 2)) {
      const s2 = freeSpot(p.x, p.z, obstacles(p, false), { minR: 1.5, maxR: 6, avoid: balls, avoidR: 2.2, ok: (x, z) => W.surf(x, z) !== 'water' });
      p.x = s2.x; p.z = s2.z;
    }
  }
  // where a player waits at the start of a hole: in a group beside and behind the tee box
  // ---------- the gallery (Tour Match Play) ----------
  // How many spectators: the Crowd option; Auto starts at Medium, and drops (before the graphics do) when the game is slow
  function crowdLevel() { const c = settings.crowd || 'auto'; return c === 'auto' ? (C.crowdAuto || 'medium') : c; }
  function setCrowdLevel() { if (C.crowd) C.crowd.setLevel(crowdLevel()); }
  // someone is standing over the ball (here or online): the crowd goes quiet until the strike
  function addressNow() {
    const p = curP(); if (!p || !C.H || (C.H.phase !== 'playing' && C.H.phase !== 'teeing')) return false;
    return mine(p) && myTurn() ? (game.state === 'address' || game.state === 'aim') : !!(p.net && (p.net.st === 'address' || p.net.st === 'aim'));
  }
  const crowdGain = () => (C.crowd ? Math.max(0.08, Math.min(1, 1 - C.crowd.distance(E.camera.position.x, E.camera.position.z) / 220)) : 0);
  // ---------- Tour Match Play: the trophy ceremony on the last green ----------
  // The TV graphic and a roar; the winner lifts the cup under the confetti while the others clap; then
  // they turn and shake hands, and the commentators sign off. Every screen plays it for itself.
  function startCeremony(over, done) {
    const W = C.world, R = C.R, win = C.P[over.w]; if (!win || !W) { done(); return; }
    const others = C.P.filter(q => q !== win && q.golfer.root.visible);
    const g = { x: W.cupX, z: W.cupZ }, tee = W.tees[R.setup.tee];
    let fx = tee.x - g.x, fz = tee.z - g.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl; // towards the camera (back down the hole)
    const sx = -fz, sz = fx, base = { x: g.x + fx * 2.2, z: g.z + fz * 2.2 };
    // the winner in the middle, the others in a line beside them, all facing the camera
    const spots = [base, ...others.map((q, i) => { const k = (i % 2 ? -1 : 1) * (1.7 + Math.floor(i / 2) * 1.2); return { x: base.x + sx * k - fx * 0.3, z: base.z + sz * k - fz * 0.3 }; })];
    const toCam = Math.atan2(fx, -fz);
    [win, ...others].forEach((q, i) => { if (q.inCart || q.ride != null) return; q.emo = null; q.x = spots[i].x; q.z = spots[i].z; q.heading = toCam; q.cer = { x0: q.x, z0: q.z, h0: toCam }; standGolfer(q); });
    for (const q of C.P) if (q.caddy) q.caddy.golfer.root.visible = false; // the caddies step away for the pictures
    const cup = buildCup(); cup.visible = false; E.scene.add(cup);
    const conf = createConfetti(E.scene, base.x, W.height(base.x, base.z), base.z);
    C.cer = { t: 0, dur: 8.5, done, over, win, others, cup, conf, f: { x: fx, z: fz }, s: { x: sx, z: sz }, base, said: false };
    hideCaddyBubble(); TV.clear(); $('tags').classList.add('cer');
    TV.graphic(over.text, EVENT);
    C.shown.roar = true; crowdReact('roar'); SFX.playCup();
    sayLine(pickLine('matchOver', tvSeed('over'), { name: R.players[over.w].name, status: over.text }));
    CU.hideBanner(); E.refreshHints();
  }
  function ceremonyFrame(dt) {
    const c = C.cer; if (!c) return;
    c.t += dt; const t = c.t, W = C.world, win = c.win;
    c.conf.update(dt);
    // 0.6-4.4 s: the cup goes up and stays up; the others clap
    const lift = Math.max(0, Math.min(1, (t - 0.6) / 0.8, (4.6 - t) / 0.4));
    if (lift > 0) win.golfer.applyEmote(11, t, lift);
    c.cup.visible = lift > 0.05;
    if (c.cup.visible) {
      win.golfer.root.updateMatrixWorld(true);
      const a = win.golfer.arms[0].hand.getWorldPosition(new THREE.Vector3()), b = win.golfer.arms[1].hand.getWorldPosition(new THREE.Vector3());
      c.cup.position.copy(a).add(b).multiplyScalar(0.5); c.cup.position.y -= 0.33; c.cup.rotation.y = Math.PI - win.heading; // the handles in the hands
    }
    if (t < 4.4) for (const q of c.others) { const k = (t % 1.95); q.golfer.applyEmote(2, k, Math.min(1, t / 0.3, (4.4 - t) / 0.3)); }
    // 4.4 s on: they turn to face each other, the runner-up steps in and they shake hands
    if (t >= 4.4) {
      const k = Math.min(1, (t - 4.4) / 0.8), r = c.others[0];
      if (r) {
        const mx = (win.cer.x0 + r.cer.x0) / 2, mz = (win.cer.z0 + r.cer.z0) / 2;
        let dx = r.cer.x0 - win.cer.x0, dz = r.cer.z0 - win.cer.z0; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        const tw = { x: mx - dx * 0.43, z: mz - dz * 0.43 }, tr = { x: mx + dx * 0.43, z: mz + dz * 0.43 };
        const hw = Math.atan2(dx, -dz), hr = Math.atan2(-dx, dz), lerpA = (a0, a1) => a0 + Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)) * k;
        win.x = win.cer.x0 + (tw.x - win.cer.x0) * k; win.z = win.cer.z0 + (tw.z - win.cer.z0) * k; win.heading = lerpA(win.cer.h0, hw);
        r.x = r.cer.x0 + (tr.x - r.cer.x0) * k; r.z = r.cer.z0 + (tr.z - r.cer.z0) * k; r.heading = lerpA(r.cer.h0, hr);
        standGolfer(win); standGolfer(r);
        const w = Math.max(0, Math.min(1, (t - 5.0) / 0.4));
        if (w > 0) { win.golfer.applyEmote(10, t, w); r.golfer.applyEmote(10, t, w); }
        // anyone else turns to the winner and claps
        for (const q of c.others.slice(1)) { q.heading = lerpA(q.cer.h0, Math.atan2(win.x - q.x, -(win.z - q.z))); standGolfer(q); q.golfer.applyEmote(2, (t - 4.4) % 1.95, Math.min(1, (t - 4.4) / 0.3)); }
      } else { standGolfer(win); }
      if (!c.said) { c.said = true; sayLine(pickLine('closing', tvSeed('closing'), { name: C.R.players[c.over.w].name })); }
    }
    if (t >= c.dur) endCeremony();
  }
  function ceremonyCamera() {
    const c = C.cer, W = C.world, b = c.base, k = Math.min(1, c.t / c.dur);
    const ang = 0.35 - 0.7 * k, dist = 7.2 - 1.6 * k; // a slow arc round the front
    const dx = c.f.x * Math.cos(ang) + c.s.x * Math.sin(ang), dz = c.f.z * Math.cos(ang) + c.s.z * Math.sin(ang);
    const gy = W.height(b.x, b.z);
    const snap = !c.cut; c.cut = true;
    return { pos: new THREE.Vector3(b.x + dx * dist, gy + 2.1, b.z + dz * dist), look: new THREE.Vector3(b.x, gy + 1.35, b.z), k: 4, snap };
  }
  function endCeremony() {
    const c = C.cer; if (!c) return;
    C.cer = null;
    E.scene.remove(c.cup); c.cup.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    c.conf.dispose();
    for (const q of C.P) { q.cer = null; q.emo = null; if (q.golfer.root.visible || q === c.win) { q.golfer.applyEmote(-1, 0, 0); standGolfer(q); } if (q.caddy) q.caddy.golfer.root.visible = true; }
    TV.hideGraphic(); $('tags').classList.remove('cer');
    E.refreshHints();
    c.done();
  }

  // ---------- Tour Match Play: the commentary (at most one line every 20-30 s, never at address;
  // the big moments always). The line is chosen from the hole and shot, so every screen shows the same.
  const TV = createTV();
  const ordinal = n => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
  const tvSeed = k => `${C.R.id || ''}:${C.R.holeIdx}:${k}`;
  function sayLine(line, gap = 20000 + Math.random() * 10000) {
    if (!line) return null;
    TV.say(line); C.tvLast = performance.now(); C.tvNext = C.tvLast + gap; return line;
  }
  function comment(kind, seed, vars = {}, force = false) {
    if (!tourOn() || !C.active || !C.R) return null;
    const now = performance.now(), big = PRIORITY.has(kind) || force;
    if (!big && (now < (C.tvNext || 0) || game.state === 'address')) return null;
    return sayLine(pickLine(kind, tvSeed(seed), vars));
  }
  function holeVars() {
    const W = C.world, n = W.n;
    return { status: RS.matchNow(shownR()).text, ord: ordinal(n), hole: n, holeName: holeDef().name, len: fmtDist(W.length(C.R.setup.tee), { round: true }) };
  }
  function teeComment() { // the tee line and a word about the hole, as one line
    if (!tourOn() || performance.now() - (C.tvLast || -1e9) < 8000) return;
    const v = holeVars(), a = pickLine('tee', tvSeed('tee'), v), b = pickLine('par' + C.world.par, tvSeed('par'), v);
    if (a) sayLine({ speaker: a.speaker, text: b ? `${a.text} ${b.text}` : a.text });
  }
  function shotComment(H, p) {
    const kind = shotLine(H.shot, H.hs[p.id]); if (!kind) return;
    comment(kind, 's' + H.shotNo, { name: p.name, dist: fmtDist((H.shot.big && H.shot.big.carry) || 0, { round: true }) });
  }
  function concedeComment(H) {
    const m = /<b>([^<]*)<\/b> concedes the (putt|hole)/.exec(H.msg || ''); if (!m) return;
    comment(m[2] === 'putt' ? 'concedePutt' : 'concedeHole', 'c' + H.msgNo, { name: m[1] }, true);
  }
  function holeEndComment(over, res, m, sdNext) {
    const R = C.R, v = Object.assign(holeVars(), { status: m.text });
    if (over && !R.match.fun) return; // the match is won: the trophy ceremony has its own lines
    if (sdNext) comment('suddenDeath', 'sd', v, true);
    else if (m.dormie && m.leader != null && R.players.length === 2) comment('dormie', 'end', Object.assign(v, { name: R.players[m.leader].name, other: R.players[1 - m.leader].name }), true);
    else if (res.w >= 0) comment('holeWon', 'end', Object.assign(v, { name: R.players[res.w].name }), true);
    else if (res.w != null) comment('halved', 'end', v, true);
  }
  // the caddy's advice goes in the box too (only on your own screen), after any line the commentators are on
  C.onCaddy = (p, text) => {
    clearTimeout(C.caddyBoxT);
    const wait = Math.max(0, (C.tvLast || 0) + 5000 - performance.now());
    C.caddyBoxT = setTimeout(() => { if (C.caddyLine && C.caddyLine.text === text && game.state !== 'address') TV.say({ speaker: 'Your caddy', text }, 8000); }, wait);
  };
  function tvFrame() {
    const addr = game.state === 'address'; if (addr && !C.tvAddr) TV.hideBox(); C.tvAddr = addr; // quiet please: nothing said at address
  }
  function crowdReact(kind, p) {
    if (!C.crowd || !kind || !C.crowd.count) return;
    const last = kind.split('+').pop(); // an admiring "aah", then the applause the figures show
    C.crowd.react(last); SFX.playCrowd(kind, crowdGain());
    if (p && (last === 'big' || last === 'roar')) setTimeout(() => { if (C.active && C.P[p.id] === p) showEmote(p.id, last === 'roar' ? 5 : 0); }, 700); // a wave (cap tip) or celebrate
  }
  const W0tee = () => { const t = C.world.tees[C.R.setup.tee]; return { x: t.x, z: t.z }; };
  function crowdFrame(dt, time) {
    if (!C.crowd) return;
    const addr = addressNow();
    if (addr) C.hush = true; // quiet from address until the strike
    const quiet = addr || C.hush;
    const H = C.H, b = H && H.cur >= 0 && H.hs[H.cur] ? H.hs[H.cur] : null, M = C.R.match || {};
    const sh = H && H.cur >= 0 && C.P[H.cur] ? C.P[H.cur].hs : null; // the shown ball: never one still in the air
    C.crowd.update(dt, time, { quiet, ball: sh ? (sh.teedOff ? { x: sh.bx, z: sh.bz } : W0tee()) : null, lie: sh ? (sh.teedOff ? sh.lie : 'tee') : null,
      turn: H ? `${H.holeIdx}:${H.turnNo}` : '', tee: C.R.setup.tee, cam: E.camera.position, speaker: TV.speaker(),
      board: boardText(C.R.players.map(q => q.name), RS.matchNow(shownR()), ((shownR().match || {}).res || []).length, (shownR().match || {}).over) });
    roomFrame(H);
    // the murmur: silent from address to the strike, fading out with the distance to the nearest spectators
    // (nothing past 60 m), a little lower while a ball is in the air
    const near = C.crowd.count ? Math.max(0, 1 - C.crowd.distance(E.camera.position.x, E.camera.position.z) / 60) : 0;
    SFX.setCrowdMurmur(C.crowd.count && !UI.ovOpen() && !quiet ? (0.25 + C.crowd.count / 1000) * near * (game.state === 'flight' ? 0.6 : 1) : 0);
    // a long putt tracking towards the hole: the crowd's "oohhh" rises as it gets closer
    const r = game.state === 'flight' && game.res, W = C.world;
    if (r && r.lie === 'green' && C.crowd.count && r.samples) {
      if (r.track === undefined) r.track = Math.hypot(r.start.x - W.cupX, r.start.z - W.cupZ) > 4 ? puttTracking(r.samples, W.cupX, W.cupZ) : -1;
      const b = samplePath(r, game.t), d = Math.hypot(b[0] - W.cupX, b[2] - W.cupZ);
      SFX.crowdBuild(r.track >= 0 && game.t >= r.track && game.t < r.duration ? Math.max(0.1, 1 - d / 1.5) : 0, crowdGain());
    } else if (C.building !== false) SFX.crowdBuild(0);
    C.building = !!(r && r.track >= 0);
    // Auto: the crowd is the first thing to go when the game runs slowly, and comes back when it's smooth
    if ((settings.crowd || 'auto') !== 'auto' || dt <= 0) return;
    const A = C.crowdA || (C.crowdA = { low: 0, high: 0 }), fps = 1 / dt, lv = crowdLevel(), order = ['low', 'medium', 'high'];
    A.low = fps < 50 ? A.low + dt : 0; A.high = fps > 58 ? A.high + dt : 0;
    if (lv !== 'low' && E.W && E.W.auto) E.W.auto.low = 0; // hold the graphics level while the crowd can still shrink
    if (A.low > 2 && lv !== 'low') { C.crowdAuto = order[order.indexOf(lv) - 1]; A.low = 0; setCrowdLevel(); }
    else if (A.high > 10 && lv !== 'high' && E.W && E.W.autoLevel <= 1) { C.crowdAuto = order[order.indexOf(lv) + 1]; A.high = 0; setCrowdLevel(); }
  }
  // The gallery makes room (makeRoom.js): a ring round any ball at rest in the gallery, with a lane to the
  // hole; spectators stepping aside for golfers and caddies on foot; "Fore!" with the people near where
  // the ball comes down ducking until it lands. All worked out here from what this screen shows.
  function roomFrame(H) {
    const W = C.world, cr = C.crowd, balls = [];
    if (H) for (const q of C.P) { const hs = q.hs; if (hs && hs.teedOff && !hs.done && !(C.R.players[q.id] && C.R.players[q.id].left)) balls.push({ x: hs.bx, z: hs.bz }); }
    cr.setBalls(balls, { x: W.cupX, z: W.cupZ }, (x, z) => !W.waterAt(x, z) && W.surf(x, z) !== 'green' && W.surf(x, z) !== 'water');
    const walkers = [];
    for (const q of C.P) {
      if ((C.R.players[q.id] && C.R.players[q.id].left) || !q.golfer || !q.golfer.root.visible || q.inCart || q.ride != null) continue;
      const g = q.golfer.root.position; walkers.push({ id: q.id, x: g.x, z: g.z });
      if (q.caddy && q.caddy.golfer.root.visible) walkers.push({ id: 'c' + q.id, x: q.caddy.x, z: q.caddy.z });
    }
    cr.setWalkers(walkers);
    // "Fore!": as soon as it's clear the ball is coming down within 10 m of spectators
    const r = game.state === 'flight' ? game.res : null;
    if (r && C.foreRes !== r) {
      C.foreRes = r; if (C.fore) cr.duck(null); C.fore = null;
      const c = comingDown(r);
      if (c && c.t > 0.8 && cr.count && cr.nearSpectators(c.x, c.z, ROOM.fore)) C.fore = { r, at: Math.max(0.5, c.t * 0.35), until: c.t + 0.8, x: c.x, z: c.z, said: false };
    }
    const f = C.fore;
    if (f) {
      if (game.res !== f.r || game.state !== 'flight' || game.t >= f.until) { cr.duck(null); C.fore = null; }
      else if (!f.said && game.t >= f.at) {
        f.said = true; cr.duck(f.x, f.z);
        SFX.playFore(Math.max(0.35, crowdGain()));
        const pid = C.replay && C.replay.pid != null && !C.replay.done ? C.replay.pid : C.cur, p = C.P[pid];
        TV.say({ speaker: p ? p.name : 'The gallery', text: 'FORE!' }, 2500);
      }
    }
  }
  // a ball in the air hit a spectator: an "ooh" from the gallery (the "ouch" is main.js's)
  function personHit() { if (C.crowd && C.crowd.count) { C.crowd.react('ooh'); SFX.playCrowd('ooh', crowdGain()); } }
  // ---------- caddies (Tour Match Play) ----------
  const caddyLevel = () => (settings.caddyAdvice === false || settings.caddyAdvice === 'off' ? 'off' : settings.caddyAdvice === 'basic' ? 'basic' : 'pro');
  const caddyOn = () => tourOn() && caddyLevel() !== 'off';
  const WALK_CADDY = 1.7, RUN_CADDY = 4;
  function placeCaddy(c, dt, time) {
    const g = c.golfer;
    g.root.position.set(c.x, E.visualGround(c.x, c.z), c.z); g.root.rotation.set(0, Math.PI / 2 - c.heading, 0);
    // close up every frame, further away now and then, far away only when it starts or stops walking
    const d = E.camera.position.distanceTo(g.root.position), moving = c.speed > 0.05;
    // the bag: on the back while walking; set down on its stand after a moment standing still
    c.stillT = moving ? 0 : c.stillT + dt;
    const carry = moving || c.stillT < 0.6, changed = carry !== c.carried;
    if (changed) carryBag(c, carry);
    c.lodT -= dt;
    if (d < 30 || (d < 80 && c.lodT <= 0) || moving !== c.moving || changed) {
      c.lodT = d < 80 ? 0.1 : 1e9; c.moving = moving;
      if (moving) g.poseWalk(c.phase, Math.min(1, c.speed / 3)); else g.poseStand(time);
      if (d < 80 || changed) caddyHands(c); // a hand on the strap, or resting on the bag
    }
  }
  // where a player is about to hit from and the real line they're aiming along (game.yaw here, the
  // presence's yaw for someone online), or null
  function atBall(p) {
    if (C.H && C.H.cur === p.id && (mine(p) && myTurn() ? ['aim', 'address', 'flight', 'rest'].includes(game.state) : !!(p.net && ['aim', 'address', 'flight'].includes(p.net.st)))) {
      // the ball as shown here (the rules state already has where the shot will finish while it's in the air)
      const hs = p.hs || C.H.hs[p.id], W = C.world, t = W.tees[C.R.setup.tee];
      const bx = hs.teedOff ? hs.bx : t.x, bz = hs.teedOff ? hs.bz : t.z;
      let yaw = mine(p) && myTurn() ? game.yaw : p.net && p.net.yaw;
      if (yaw == null || !isFinite(yaw)) yaw = hs.teedOff ? Math.atan2(W.cupX - bx, -(W.cupZ - bz)) : t.yaw;
      const st = mine(p) && myTurn() ? game.state : p.net && p.net.st, played = st === 'flight' || st === 'rest'; // the shot's gone: stay put
      return { x: p.golfer.root.position.x, z: p.golfer.root.position.z, bx, bz, yaw, tee: !hs.teedOff, green: hs.teedOff && hs.lie === 'green', played };
    }
    return null;
  }
  // the gallery and its ropes: no caddy stands there
  function caddyBlocked(x, z) {
    const cr = C.crowd; if (!cr || !cr.count) return false;
    if (cr.nearRope && cr.nearRope(x, z, 0.8)) return true;
    const ppl = cr.people(x, z); return !!(ppl && ppl.some(q => Math.hypot(q.x - x, q.z - z) < 0.9));
  }
  // where a caddy stands (caddySpot.js), worked out again only when the ball, the aim or the player moves
  function caddyStandSpot(p, c, ab) {
    const key = `${ab.bx.toFixed(1)},${ab.bz.toFixed(1)},${ab.yaw.toFixed(2)},${ab.x.toFixed(1)},${ab.z.toFixed(1)}`;
    if (c.spotKey === key) return c.spot;
    const W = C.world, others = [];
    for (const q of C.P) { if (q !== p) others.push({ x: q.golfer.root.position.x, z: q.golfer.root.position.z }); if (q.caddy && q !== p) others.push({ x: q.caddy.x, z: q.caddy.z }); }
    others.push({ x: ab.x, z: ab.z }); // the player themself
    const lefty = p.handed === 'left', ball = { x: ab.bx, z: ab.bz };
    let sp;
    if (ab.green) {
      const balls = C.P.filter(q => q !== p && q.hs && q.hs.teedOff && !q.hs.done && W.surf(q.hs.bx, q.hs.bz) === 'green').map(q => ({ x: q.hs.bx, z: q.hs.bz }));
      sp = greenSpot({ W, ball, cup: { x: W.cupX, z: W.cupZ }, yaw: ab.yaw, lefty, balls, others, blocked: caddyBlocked });
    } else sp = addressSpot({ W, ball, yaw: ab.yaw, lefty, tee: ab.tee ? W.tees[C.R.setup.tee] : null, others, blocked: caddyBlocked, player: { x: ab.x, z: ab.z } });
    c.spotKey = key; c.spot = sp; c.spotTurn = `${C.H.holeIdx}:${C.H.turnNo}`;
    return sp;
  }
  function caddyFrame(dt, time) {
    caddyWork();
    const W = C.world, cp = curP(), hab = cp && atBall(cp), hitter = hab && !hab.played ? { x: hab.bx, z: hab.bz, yaw: hab.yaw } : null;
    // the players waiting (the ones this screen moves) stand out of the line too: once a turn, as the
    // hitter gets over the ball, anyone within 3 m of it or in the 120 degrees in front steps out to the side
    if (hitter && C.H) {
      const key = `${C.H.holeIdx}:${C.H.turnNo}`;
      if (C.clearKey !== key) {
        C.clearKey = key;
        for (const q of C.P) {
          if (q === cp || q.inCart || q.ride != null || q.rag || !mine(q) || (C.R.players[q.id] && C.R.players[q.id].left)) continue;
          const s2 = clearOfShot(W, { x: q.x, z: q.z }, hitter, { blocked: caddyBlocked });
          if (s2.moved && Math.hypot(s2.x - q.x, s2.z - q.z) < 60) { q.x = s2.x; q.z = s2.z; }
        }
      }
    }
    for (const p of C.P) {
      const c = p.caddy; if (!c) continue;
      const left = C.R.players[p.id] && C.R.players[p.id].left; c.golfer.root.visible = !left && !C.cer; if (left || C.cer) continue; // the caddies step away for the trophy ceremony
      const pp = p.golfer.root.position, ab = atBall(p);
      let tx, tz, face = null, stop = 0.4;
      if (ab) { // their player is over the ball: across from them, a little back, still and quiet
        const sp = ab.played ? (c.spot && c.spotTurn === `${C.H.holeIdx}:${C.H.turnNo}` ? c.spot : { x: c.x, z: c.z, face: c.heading }) : caddyStandSpot(p, c, ab); tx = sp.x; tz = sp.z; face = sp.face;
      } else { // following at 2-3 m
        const dx = pp.x - c.x, dz = pp.z - c.z, d = Math.hypot(dx, dz) || 1;
        if (d < 3.2 && !c.speed) { tx = c.x; tz = c.z; } else { tx = pp.x - dx / d * 2.4; tz = pp.z - dz / d * 2.4; }
        face = Math.atan2(dx, -dz); stop = 0.3;
        // not on a green, a bunker or in water: wait at the edge instead
        if (walkBlocked(W, tx, tz, null)) { const ok = !walkBlocked(W, c.x, c.z, null) && Math.hypot(pp.x - c.x, pp.z - c.z) < 25; if (ok) { tx = c.x; tz = c.z; } else { const g = greenSpot({ W, ball: { x: pp.x, z: pp.z }, cup: { x: W.cupX, z: W.cupZ }, lefty: p.handed === 'left', blocked: caddyBlocked }); tx = g.x; tz = g.z; } }
        // someone else is over their ball: well out of the way (3 m, and never in front)
        if (hitter && cp !== p) { const q = clearOfShot(W, { x: tx, z: tz }, hitter, { blocked: caddyBlocked }); tx = q.x; tz = q.z; }
      }
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
      if (d > 40) { c.x = tx; c.z = tz; c.speed = 0; } // fast travel: the caddy comes along
      else if (d > stop) {
        const v = d > 10 ? RUN_CADDY : WALK_CADDY;
        // round greens, bunkers and water, and never across the front of a player at address
        const st = walkStep(W, c.x, c.z, tx, tz, Math.min(d, v * dt), hitter && cp !== p ? hitter : null);
        if (st) { c.x = st.x; c.z = st.z; c.speed = v; c.heading = st.heading; c.phase += dt * v * 3.2; } else c.speed = 0;
      } else { c.speed = 0; if (face != null) { const a = face - c.heading; c.heading += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 3); } }
      placeCaddy(c, dt, time);
    }
    updateCaddyBubble();
  }
  // the caddy's advice: in a speech bubble over your caddy (and in the commentary box), only on your own screen
  function askCaddy(asked) {
    if (!caddyOn()) { if (asked) UI.toast('Caddy advice is off (Options)', 1600); return; }
    const p = myPlayer(); if (!p || !C.H || C.cur !== p.id || !myTurn()) { if (asked) UI.toast('Your caddy helps when it\'s your shot', 1600); return; }
    const hs = p.hs || C.H.hs[p.id], W = C.world; // the ball as shown here (never one still rolling)
    const bad = C.caddyBad && C.caddyBad[p.id] && !C.caddyCheered; if (bad) { C.caddyCheered = true; C.caddyBad[p.id] = false; }
    const lie = hs.teedOff ? hs.lie : 'tee', ball = hs.teedOff ? { x: hs.bx, z: hs.bz, lie } : { x: W.tees[C.R.setup.tee].x, z: W.tees[C.R.setup.tee].z, lie };
    // the caddy plays the shot through first (caddy.js): a few milliseconds a frame, in caddyWork
    const key = caddyKey(ball);
    if (asked && C.caddyLast && C.caddyLast.key === key) { C.caddyLine = { text: C.caddyLast.text, until: performance.now() + 12000, p }; if (C.onCaddy) C.onCaddy(p, C.caddyLast.text); return; } // nothing's changed: say it again
    if (C.caddyJob && C.caddyJob.key === key) return; // still thinking about it
    const moved = !C.caddyLast || C.caddyLast.ball !== key.split('|').slice(0, 3).join('|');
    const gen = caddyThink({ W, ball, cup: { x: W.cupX, z: W.cupZ }, wind: game.wind, bag: getBag(), fmt: m => fmtDist(m, { round: true }), par: W.par, holeN: W.n, shotNo: C.H.shotNo, teeShot: !hs.teedOff, badHole: bad, level: caddyLevel(), club: asked && !moved ? E.club().id : null });
    C.caddyJob = { key, gen, p, pick: !asked || moved };
  }
  // what the advice depends on: the ball, the wind, the club in hand and the level
  function caddyKey(ball) { return [ball.x.toFixed(2), ball.z.toFixed(2), ball.lie, game.wind.x.toFixed(2), game.wind.z.toFixed(2), E.club().id, caddyLevel(), C.H ? C.H.holeIdx : -1].join('|'); }
  function caddyWork() {
    const J = C.caddyJob; if (!J) return;
    if (!C.active || !C.H || C.cur !== J.p.id || game.state === 'flight' || (game.state === 'address' && E.swing.swinging)) { C.caddyJob = null; return; } // too late: the shot's being played
    const t0 = performance.now(); let n;
    do n = J.gen.next(); while (!n.done && performance.now() - t0 < 3);
    if (!n.done) return;
    C.caddyJob = null;
    const a = n.value;
    // the suggested club goes in your hand (the aim stays where you put it): when you get to the ball, or
    // when you ask about a new spot
    if (a.club && J.pick && game.state === 'aim') { const i = game.bag.findIndex(c => c.id === a.club); if (i >= 0 && i !== game.clubIdx) E.setClub(i); }
    const parts = J.key.split('|'); parts[5] = E.club().id;
    C.caddyLast = { key: parts.join('|'), ball: parts.slice(0, 3).join('|'), text: a.text };
    C.caddyLine = { text: a.text, until: performance.now() + 12000, p: J.p }; // about 12 s, or until the swing starts
    if (C.onCaddy) C.onCaddy(J.p, a.text);
  }
  const bubble = (() => { const b = document.createElement('div'); b.className = 'caddyBubble hidden'; $('tags').appendChild(b); return b; })();
  function hideCaddyBubble() { if (C.caddyLine) C.caddyLine.until = 0; bubble.classList.add('hidden'); }
  function updateCaddyBubble() {
    const L = C.caddyLine;
    if (L && L.until && (game.state === 'flight' || (game.state === 'address' && E.swing.swinging))) L.until = 0; // the swing has started: the advice is done
    if (!L || performance.now() > L.until || !L.p.caddy || UI.ovOpen()) { if (!bubble.classList.contains('hidden')) bubble.classList.add('hidden'); return; }
    const v = headV; L.p.caddy.golfer.head.getWorldPosition(v); v.y += 0.6; v.project(E.camera);
    if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) { // off screen: show it at the bottom instead
      bubble.style.transform = `translate(${innerWidth / 2}px, ${innerHeight - 150}px) translate(-50%, -100%)`;
    } else bubble.style.transform = `translate(${Math.round((v.x + 1) / 2 * innerWidth)}px, ${Math.round((1 - v.y) / 2 * innerHeight)}px) translate(-50%, -100%)`;
    if (bubble.dataset.t !== L.text) { bubble.dataset.t = L.text; bubble.innerHTML = `<b>Caddy:</b> ${UI.esc(L.text)}`; }
    bubble.classList.remove('hidden');
  }
  function teeWaitSpot(i) {
    const W = C.world, t = W.tees[C.R.setup.tee], f = { x: Math.sin(t.yaw), z: -Math.cos(t.yaw) }, r = { x: -f.z, z: f.x };
    // up to 6 golfers on an arc behind and to the side of the tee box, a couple of metres apart
    const side = W.def.cart || 1, R = Math.max(t.hw, t.hl * 0.5) + 2.8;
    const a = 0.55 + (i % 6) * 0.33 + Math.floor(i / 6) * 0.16; // from beside the tee round towards the back
    const rr = R + Math.floor(i / 6) * 1.6;
    return { x: t.x + r.x * side * Math.cos(a) * rr - f.x * Math.sin(a) * rr * 0.9, z: t.z + r.z * side * Math.cos(a) * rr - f.z * Math.sin(a) * rr * 0.9 };
  }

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

  // ---------- reading the green: little balls rolling downhill (render/greenRead.js) ----------
  // G shows or hides them any time you're on or next to the green: walking up, waiting while someone
  // else putts, or at your ball. They hide during your own stroke and while your ball rolls, then come back.
  function buildSlope() {
    const W = C.world, g = W.green;
    C.slope = new GreenReader(E.scene, { x: g.x, z: g.z, r: Math.max(g.rx, g.rz), dist: W.greenDist }, W, E.visualGround, W.n);
  }
  // am I on or next to the green (me, or my ball when I'm at it)?
  function nearGreen() {
    const W = C.world, p = ctlP(); if (!W || !p || !W.greenDist) return false;
    const st = moveState();
    if ((st === 'aim' || st === 'address') && myTurn()) return game.lie === 'green' || W.greenDist(game.pos.x, game.pos.z) < 4;
    if (st === 'walk' || st === 'spectate' || st === 'rangefinder') return W.greenDist(p.x, p.z) < 5;
    return false;
  }
  function slopeVisible() {
    if (!C.slopeOn || settings.greenRead === 'off') return false;
    if (game.state === 'address' && E.swing.swinging) return false;        // my stroke
    if (game.state === 'flight' && myTurn()) return false;                 // my ball rolling
    if (game.state === 'between' || game.state === 'flyover') return false;
    return nearGreen();
  }
  function updateSlope(dt = 0) {
    if (!C.world || !C.world.green) return;
    if (!C.slope) buildSlope();
    const S = C.slope, me = myPlayer(), W = C.world, ng = nearGreen();
    if (ng !== C.lastNear) { C.lastNear = ng; E.refreshHints(); } // the G hint comes and goes at the green
    const cp = ctlP(), nc = cp ? `${nearCooler(cp)}${!!nearestCart(cp, NEAR_CART)}` : '';
    if (nc !== C.lastNearCart) { C.lastNearCart = nc; E.refreshHints(); } // and the cart keys at a cart
    // auto (Options): on by itself whenever you come to the green, unless you've hidden it with G
    if (settings.greenRead === 'auto' && C.slopeAuto !== false && ng) C.slopeOn = true;
    S.visible = slopeVisible();
    if (!S.visible) return;
    // the line of my putt: from my ball (if it's on or by the green) to the hole
    const bx = me && me.hs ? me.hs.bx : null, bz = me && me.hs ? me.hs.bz : null;
    if (bx != null && !me.hs.done && W.greenDist(bx, bz) < 1.5) S.setLine(bx, bz, W.cupX, W.cupZ); else S.setLine(null);
    S.update(dt, E.camera);
  }
  function toggleSlope() {
    if (settings.greenRead === 'off') { UI.toast('Green reading is off in Options', 1400); return; }
    if (!nearGreen()) { UI.toast('Green reading works on or next to the green', 1300); return; }
    C.slopeOn = !C.slopeOn; C.slopeAuto = C.slopeOn; updateSlope(); E.refreshHints();
  }

  // ---------- rangefinder ----------
  // V: the rangefinder, any time except while swinging, while your own ball is in the air, or
  // lying on the ground after a cart. It's a mode of your own golfer (like walking), so it also works
  // while someone else's ball is in the air. Others see you holding it up (presence: rf).
  const rfOn = () => moveState() === 'rangefinder' && !!C.rf;
  function openRangefinder() {
    const p = ctlP(); if (!p || p.rag) return;
    const st = moveState();
    if (st === 'address' && E.swing.swinging) return;
    if (['flight', 'rest'].includes(st)) { UI.toast('After the shot', 900); return; } // your own ball is in the air
    if (p.inCart) p.cart.speed = 0; // it stops the cart
    const from = rfOrigin();
    C.rf = { back: st, yaw: Math.atan2(C.world.cupX - from.x, -(C.world.cupZ - from.z)), pitch: -0.02, cx: 0, cy: 0 };
    if (st === 'address') E.exitAddress();
    if (C.net && !myTurn() && ['flight', 'rest', 'between'].includes(game.state)) C.myMode = 'rangefinder'; else game.state = 'rangefinder';
    C.myMode = C.myMode === 'rangefinder' || game.state === 'rangefinder' ? 'rangefinder' : C.myMode;
    E.rig.setMode('follow');
    $('rangefinder').classList.remove('hidden');
    E.refreshHints();
  }
  function closeRangefinder() {
    if (!C.rf) return;
    const back = C.rf.back === 'address' ? 'aim' : C.rf.back; C.rf = null; $('rangefinder').classList.add('hidden');
    if (back === 'aim') { game.state = 'aim'; C.myMode = null; E.rig.setMode('address'); }
    else setMyMode(['walk', 'cart', 'ride'].includes(back) ? back : (ctlP() && ctlP().inCart ? 'cart' : 'walk'));
    E.refreshHints();
  }
  function rfOrigin() {
    const p = ctlP();
    if (myTurn() && C.cur >= 0 && (game.state === 'aim' || game.state === 'address' || (C.rf && (C.rf.back === 'aim' || C.rf.back === 'address')))) return { x: game.pos.x, z: game.pos.z };
    if (p.inCart) return { x: p.cart.x, z: p.cart.z };
    return { x: p.x, z: p.z };
  }
  function rangefinderFrame() {
    const W = C.world, rf = C.rf, o = rfOrigin(), y = W.height(o.x, o.z) + 1.65;
    const cam = E.camera;
    // the reticle follows the mouse; reading: ray-march the ground under it
    const ndc = new THREE.Vector2(rf.cx / (innerWidth / 2), -rf.cy / (innerHeight / 2));
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, cam);
    let hit = null; const p0 = ray.ray.origin, d = ray.ray.direction;
    for (let t = 1; t < 700; t += t < 60 ? 0.25 : 0.75) { const x = p0.x + d.x * t, yy = p0.y + d.y * t, z = p0.z + d.z * t; if (yy <= W.height(x, z)) { hit = { x, z }; break; } }
    // lock onto the flag when the reticle is near it
    const flag = new THREE.Vector3(W.cupX, W.height(W.cupX, W.cupZ) + 1.2, W.cupZ).project(cam);
    const fx = flag.x * innerWidth / 2, fy = -flag.y * innerHeight / 2, lock = flag.z < 1 && Math.hypot(fx - rf.cx, fy - rf.cy) < 26;
    const dist = lock ? Math.hypot(W.cupX - o.x, W.cupZ - o.z) : hit ? Math.hypot(hit.x - o.x, hit.z - o.z) : null;
    const el = $('rfReticle'); el.style.transform = `translate(${lock ? fx : rf.cx}px, ${lock ? fy : rf.cy}px)`; el.classList.toggle('lock', lock);
    $('rfRead').innerHTML = dist == null ? '- - -' : `${lock ? '<span>FLAG</span> ' : ''}${Math.round(toUnits(dist))} <small>${unitLabel()}</small>`;
    // and how far up or down it is from where you stand
    const tgt = lock ? { x: W.cupX, z: W.cupZ } : hit, dy = tgt ? W.height(tgt.x, tgt.z) - W.height(o.x, o.z) : 0;
    const hTxt = !tgt || Math.abs(dy) < 0.5 ? '' : ` \u00b7 ${dy > 0 ? '+' : '\u2212'}${settings.units === 'yards' ? Math.round(Math.abs(dy) * 3.281) + ' ft' : Math.round(Math.abs(dy)) + ' m'} ${dy > 0 ? 'uphill' : 'downhill'}`;
    $('rfSurf').textContent = (lock ? 'locked on the flag' : hit ? W.surf(hit.x, hit.z) : 'sky') + hTxt;
    const pos = new THREE.Vector3(o.x, y, o.z), look = pos.clone().add(new THREE.Vector3(Math.sin(rf.yaw) * Math.cos(rf.pitch), Math.sin(rf.pitch), -Math.cos(rf.yaw) * Math.cos(rf.pitch)));
    return { pos, look, k: 30, fov: 9, fovSnap: true };
  }

  // ---------- jumping ----------
  // A small hop: crouch, take off at the speed that reaches 0.5 m under real gravity, land with a little crouch.
  const GRAV = 9.81, JUMP_V = Math.sqrt(2 * GRAV * 0.5), CROUCH_T = 0.1, LAND_T = 0.16;
  function startJump(p) { if (p.jump) return; p.jump = { ph: 'crouch', t: 0, y: 0, vy: 0 }; p.jumps = (p.jumps || 0) + 1; }
  // advance a jump by dt; returns the pose for it, or null when the golfer isn't jumping
  function jumpStep(p, dt, gain = 1) {
    const j = p.jump; if (!j) return null;
    j.t += dt;
    if (j.ph === 'crouch') {
      if (j.t < CROUCH_T) return { crouch: 0.55 * j.t / CROUCH_T, tuck: 0, arms: 0 };
      j.ph = 'air'; j.t = 0; j.vy = JUMP_V; SFX.playJump(gain);
    }
    if (j.ph === 'air') {
      j.vy -= GRAV * dt; j.y += j.vy * dt;
      if (j.y > 0) { const u = j.vy / JUMP_V; return { crouch: 0, tuck: 1 - Math.abs(u), arms: 0.9 - 0.35 * Math.max(0, -u) }; }
      j.y = 0; j.ph = 'land'; j.t = 0; SFX.playJumpLand(C.world ? C.world.surf(p.x, p.z) : 'rough', gain);
    }
    if (j.t < LAND_T) { const u = j.t / LAND_T; return { crouch: 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.4)) * (1 - u * 0.3), tuck: 0, arms: 0.4 * (1 - u) }; }
    p.jump = null; return null;
  }
  const airborne = p => !!(p.jump && p.jump.ph === 'air');

  // ---------- walking ----------
  function walkFrame(dt, p) {
    const K = E.keys, W = C.world;
    let fx = 0, fz = 0;
    const f = { x: Math.sin(C.camYaw), z: -Math.cos(C.camYaw) }, r = { x: -f.z, z: f.x };
    if (K.w) { fx += f.x; fz += f.z; } if (K.s) { fx -= f.x; fz -= f.z; }
    if (K.d) { fx += r.x; fz += r.z; } if (K.a) { fx -= r.x; fz -= r.z; }
    const lv = drunkLevel(p);
    if (lv > 0 && (fx || fz)) { const a = lv * 0.35 * Math.sin(performance.now() / 1000 * 0.8) + lv * 0.12, c = Math.cos(a), s = Math.sin(a); [fx, fz] = [fx * c - fz * s, fx * s + fz * c]; } // the walk wanders
    const l = Math.hypot(fx, fz), run = K.Shift || K.shift;
    const jp = jumpStep(p, dt), air = airborne(p);
    // on the ground you go where the keys say; in the air you keep your speed and can only steer a little
    const want = l > 0 ? { x: fx / l * (run ? RUN : WALK), z: fz / l * (run ? RUN : WALK) } : { x: 0, z: 0 };
    if (!p.jv) p.jv = { x: 0, z: 0 };
    if (air) { const k = Math.min(1, dt * 2.5); if (l > 0) { p.jv.x += (want.x - p.jv.x) * k; p.jv.z += (want.z - p.jv.z) * k; } }
    else { p.jv.x = want.x; p.jv.z = want.z; }
    const vl = Math.hypot(p.jv.x, p.jv.z);
    p.moving = vl > 0.01; p.running = !!run;
    if (vl > 0.01) {
      const sp = vl * dt, nx = p.x + p.jv.x * dt, nz = p.z + p.jv.z * dt, b = W.bounds;
      if (W.surf(nx, nz) !== 'water' && nx > b.minX + 3 && nx < b.maxX - 3 && nz > b.minZ + 3 && nz < b.maxZ - 3) {
        // can't walk (or jump) through carts, other golfers or tree trunks: slide along them instead
        const q = resolveWalker(nx, nz, obstacles(p, false));
        if (W.surf(q.x, q.z) !== 'water') {
          if (air && Math.hypot(q.x - nx, q.z - nz) > sp * 0.3) { p.jv.x = 0; p.jv.z = 0; } // bumped something mid-air: just come down
          p.x = q.x; p.z = q.z;
        }
      }
      else {
        if (air) { p.jv.x = 0; p.jv.z = 0; }
        if (!C.waterToast || performance.now() - C.waterToast > 2500) { C.waterToast = performance.now(); UI.toast(W.surf(nx, nz) === 'water' ? "You can't walk on water" : 'That is the edge of the course', 1200); }
      }
      if (l > 0) { const wantH = Math.atan2(fx, -fz); let dh = wantH - p.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.heading += dh * Math.min(1, dt * (air ? 3 : 10)); }
      if (!p.jump) {
        const before = Math.floor(p.walkPhase / Math.PI);
        p.walkPhase += sp * (run ? 2.0 : 3.4);
        if (Math.floor(p.walkPhase / Math.PI) !== before) SFX.playStep(W.surf(p.x, p.z), run); // a footstep each stride
      }
    }
    const g = p.golfer;
    g.root.position.set(p.x, E.visualGround(p.x, p.z) + (p.jump ? p.jump.y : 0), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    if (jp) g.poseJump(jp.crouch, jp.tuck, jp.arms);
    else if (p.moving) g.poseWalk(p.walkPhase, run ? 1 : 0.45); else g.poseStand(0);
  }
  function followCamera(target, dist, height, k) {
    const W = C.world, f = { x: Math.sin(C.camYaw), z: -Math.cos(C.camYaw) };
    const pos = new THREE.Vector3(target.x - f.x * dist * Math.cos(C.camPitch), 0, target.z - f.z * dist * Math.cos(C.camPitch));
    pos.y = Math.max(target.y + height + Math.sin(C.camPitch) * dist, W.height(pos.x, pos.z) + 0.8);
    return { pos, look: new THREE.Vector3(target.x + f.x * 3, target.y + 1.1, target.z + f.z * 3), k };
  }

  // ---------- online: sending my golfer, showing the others ----------
  function presence(p) {
    const atBall = C.cur === p.id && (game.state === 'aim' || game.state === 'address');
    const mv = C.cur === p.id && myTurn() ? game.state : moveState();
    return { pid: p.id, st: mv, x: +p.x.toFixed(2), z: +p.z.toFixed(2), h: +p.heading.toFixed(3), ph: +p.walkPhase.toFixed(2), mv: mv === 'walk' && p.moving ? (p.running ? 2 : 1) : 0, jp: p.jumps || 0, rf: p === ctlP() && rfOn(), can: p.can ? (p.drinking && p.can.left > 0 ? 2 : 1) : 0, bz: +(p.buzz || 0).toFixed(2), br: +(p.beers || 0).toFixed(2), dc: p.dropN || 0, dl: p.dropLeft || 0, ck: holdsVolt(p) ? 1 : 0,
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
  function frame(dt, time) {
    if (!C.active || !C.world) return;
    const p = curP(), W = C.world;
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
    beerCartFrame(dt);
    crowdFrame(dt, time); if (tourOn()) tvFrame();
    caddyFrame(dt, time);
    if (mv !== 'cart') SFX.setCartSound(me && me.cart.auto ? me.cart.speed * 0.6 : 0, !!(me && me.cart.auto));
    // the beacon over your own ball while you're away from it
    if (me) {
      const away = (mv === 'walk' || mv === 'cart' || mv === 'ride') && me.hs && me.hs.teedOff && !me.hs.done;
      me.beacon.visible = away; if (away) me.beacon.position.set(me.hs.bx, W.height(me.hs.bx, me.hs.bz) + 3.5, me.hs.bz);
    }
    // after a shot: on one computer the pause starts when the replay ends; then show what's next
    if (!C.net && C.H && C.H.phase === 'shotInFlight' && C.localResolveAt && performance.now() >= C.localResolveAt) {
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
    if (C.heldPid >= 0 && !SHOW.holding(C.replay, C.H, performance.now(), holdSlack())) present(); // a held result whose replay ended or ran out of time
    beerFrame(dt);
    rfPoseFrame(dt);
    updateTags();
    updateSlope(dt);
    mapT -= dt; if (mapT <= 0) { mapT = 0.25; drawMap(); }
  }
  function camera(dt, time) {
    const p = curP(), W = C.world;
    if (!C.active || !W) return false;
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
  // ---------- the watch camera (Y) ----------
  // Takes its target straight from the player being watched every frame (never from the shared
  // aim position or camera mode), so it can't get stuck on old values.
  const watched = () => (C.H && C.H.cur >= 0 ? C.P[C.H.cur] : curP());
  // is this screen showing their shot right now (in the air, or for 1.5 s after it stops)?
  function watchingShot() {
    const r = C.replay || C.lastReplay;
    return !!r && ((game.state === 'flight' && C.replay) || (game.state === 'rest' && game.restT < 1.5));
  }
  function watchCamera(dt) {
    const p = watched(), W = C.world; if (!p) return null;
    if (watchingShot()) { if (E.rig.mode !== 'flight') E.rig.setMode('flight'); return 'flight'; }
    const n = p.net;
    if (n && (n.st === 'aim' || n.st === 'address') && p.hs) {
      // at their ball: behind them and a little to the side, looking down their aim line
      const yaw = n.yaw || 0, f = { x: Math.sin(yaw), z: -Math.cos(yaw) }, r = { x: -f.z, z: f.x }, side = p.handed === 'left' ? -1 : 1;
      const bx = p.hs.bx, bz = p.hs.bz, by = W.height(bx, bz);
      const pos = new THREE.Vector3(bx - f.x * 3.4 - r.x * 1.3 * side, 0, bz - f.z * 3.4 - r.z * 1.3 * side);
      pos.y = Math.max(W.height(pos.x, pos.z) + 1.2, by + 1.7);
      const look = new THREE.Vector3(bx + f.x * 18, by + 0.6, bz + f.z * 18);
      return { pos, look, k: 3 };
    }
    // walking or driving: follow from behind
    const tx = p.inCart ? p.cart.x : p.x, tz = p.inCart ? p.cart.z : p.z, want = p.inCart ? p.cart.yaw : p.heading;
    if (C.watchYaw == null) C.watchYaw = want;
    let d = want - C.watchYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.watchYaw += d * Math.min(1, dt * 1.5);
    const keep = C.camYaw; C.camYaw = C.watchYaw;
    const fc = followCamera({ x: tx, y: W.height(tx, tz), z: tz }, p.inCart ? 7.5 : 5, p.inCart ? 1.8 : 1.3, 4);
    C.camYaw = keep;
    return fc;
  }
  // Y (or clicking their name): watch the player who is hitting, then Y again to come back
  function toggleWatch() {
    if (!C.net || myTurn()) return;
    const p = watched(); if (!p) return;
    C.watch = !C.watch; C.watchYaw = p.heading;
    UI.toast(C.watch ? `Watching <b>${UI.esc(p.name)}</b>. <b>Y</b> to come back.` : 'Back to your own golfer', 1600);
    E.refreshHints();
  }
  function focus() {
    const p = curP();
    if (!C.active || !p) return null;
    const me = ctlP() || p, mv = moveState();
    if (C.watch && C.net && !myTurn()) { const w = watched() || p; if (w.net && (w.net.st === 'aim' || w.net.st === 'address') && w.hs) return new THREE.Vector3(w.hs.bx, 0, w.hs.bz); return new THREE.Vector3(w.inCart ? w.cart.x : w.x, 0, w.inCart ? w.cart.z : w.z); }
    if (['flight', 'rest'].includes(game.state) && (!C.net || myTurn() || settings.watchShots)) return null; // the ball
    if (mv === 'walk' || mv === 'ride') return new THREE.Vector3(me.x, 0, me.z);
    if (mv === 'cart') return new THREE.Vector3(me.cart.x, 0, me.cart.z);
    if (game.state === 'flyover' && C.fly) { const q = C.world.pointOn(C.fly.t / C.fly.dur * C.world.L); return new THREE.Vector3(q.x, 0, q.z); }
    return null;
  }

  // ---------- HUD ----------
  function refreshInfo() {
    if (!C.active || !C.world) return;
    const W = C.world, def = W.def, R = shownR();
    const holes = CU.HOLE_SETS[R.setup.holes].map(n => HOLES[n - 1]);
    const p = curP();
    let body = '';
    if (p && p.hs) {
      const t = totals(R.players[p.id].card, holes, R.players[p.id].picked);
      // the score badge: like the scorecard, red under par, neutral for level, blue over
      let badge, cls, sub;
      if (R.setup.scoring === 'stableford') { badge = `${t.points} pts`; cls = 'even'; sub = t.played ? `thru ${t.played}` : ''; }
      else { badge = t.played ? toParText(t.toPar) : 'E'; cls = !t.played || t.toPar === 0 ? 'even' : t.toPar < 0 ? 'under' : 'over'; sub = t.played ? `thru ${t.played}` : ''; }
      const other = C.net && !mine(p);
      const pin = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
      const moving = C.replay && C.replay.pid === p.id && !C.replay.done && game.state === 'flight'; // the ball is still going: no distance yet
      const shot = p.hs.done ? (p.hs.picked ? 'Picked up' : `Holed: ${scoreName(p.hs.strokes, def.par)}`) : `Shot ${p.hs.strokes + 1}`;
      const lie = !p.hs.done && (myTurn() && (game.state === 'aim' || game.state === 'address') ? game.lie : p.hs.teedOff ? p.hs.lie : 'tee');
      body = `<div class="ip">
        <div class="ipName" style="color:${p.color}"><span class="dot" style="background:${p.color}"></span>${UI.esc(p.name)}${other ? ' <span class="ipTo">to play</span>' : ''}</div>
        <div class="ipBadge"><span class="badge ${cls}">${badge}</span>${sub ? `<small>${sub}</small>` : ''}</div>
      </div>
      <div class="ipShot"><b>${shot}</b>${p.hs.done ? '' : moving ? ` &middot; ${game.lie === 'green' ? 'rolling' : 'ball in the air'}&hellip;` : ` &middot; ${fmtDist(pin, { round: true })} to the pin`}</div>
      ${lie ? `<div class="ipLie">Lie: ${UI.esc(SURF_NAMES[lie] || lie)}</div>` : ''}`;
    }
    $('info').innerHTML = `<div class="t">Hole ${def.n} &middot; ${def.name}</div><div class="ih">Par ${def.par} &middot; ${fmtDist(W.length(R.setup.tee), { round: true })} &middot; SI ${def.si}</div>${body}`;
    $('info').classList.add('course');
    renderPlayers();
  }
  const SURF_NAMES = { tee: 'tee', fairway: 'fairway', fringe: 'fringe', green: 'green', rough: 'rough', sand: 'bunker', path: 'cart path', ob: 'out of bounds', water: 'water' };
  const holdSlack = () => window.__holdSlack || 1000; // (a test on a very slow screen can make the limit longer)
  // the round as this screen shows it (scores and match held back while a shot's result is held)
  const shownR = () => SHOW.shownRound(C.R, C.shownSnap, C.heldPid != null && C.heldPid >= 0);
  function renderPlayers() { if (C.active && C.P.length && C.P[0].hs) CU.renderPlayers(shownR(), C.P, C.H && C.H.cur >= 0 ? C.H.cur : C.cur, C.order); } // who's up: straight from the state
  // the hole map: a click aims there (when you're at your ball); hover distances are from your ball
  const mapOpts = {
    onAim(x, z) {
      const p = curP(); if (!p || !mine(p) || !myTurn() || game.state !== 'aim') return;
      game.yaw = Math.atan2(x - p.hs.bx, -(z - p.hs.bz)); E.placeGolfer(); E.refreshHUD(); drawMap();
    },
  };
  // N: a big map in the middle of the screen, with the same zoom, pan and hover
  function toggleBigMap(show) {
    let el = $('bigMap');
    if (!el) {
      el = document.createElement('div'); el.id = 'bigMap'; el.className = 'hidden';
      el.innerHTML = '<canvas id="bigMapCanvas"></canvas><div class="mapBtns"><button>+</button><button>&minus;</button><button>Reset</button><button>Close</button></div><p>Scroll to zoom, drag to move, click to aim &middot; <b>N</b> or <b>Esc</b> to close</p>';
      document.body.appendChild(el);
      C.bigMap = new CU.HoleMap($('bigMapCanvas'), mapOpts);
      const [bi, bo, br, bc] = el.querySelectorAll('button');
      bi.onclick = () => C.bigMap.zoomAt(1.5); bo.onclick = () => C.bigMap.zoomAt(1 / 1.5); br.onclick = () => { C.bigMap.reset(); drawMap(); }; bc.onclick = () => toggleBigMap(false);
    }
    const on = show == null ? el.classList.contains('hidden') : show;
    el.classList.toggle('hidden', !on);
    if (on && C.world) { C.bigMap.setHole(C.world); drawMap(); }
    return true;
  }
  const bigMapOpen = () => { const el = $('bigMap'); return !!el && !el.classList.contains('hidden'); };
  function drawMap() {
    const p = curP(); if (!C.map || !C.world) return;
    const me = ctlP();
    const atBall = p && (game.state === 'aim' || game.state === 'address');
    const ball = p && !p.hs.done ? { x: p.hs.bx, z: p.hs.bz } : null;
    const yaw = atBall ? game.yaw : ball ? Math.atan2(C.world.cupX - ball.x, -(C.world.cupZ - ball.z)) : 0;
    const st = { ball, yaw, club: atBall ? E.club() : null, lie: game.lie, color: p ? p.color : '#fff',
      me: p && (game.state === 'walk' || game.state === 'cart') ? { x: p.x, z: p.z } : null,
      others: C.P.filter(q => q !== p && q.hs && q.hs.teedOff && !q.hs.done).map(q => ({ x: q.hs.bx, z: q.hs.bz, color: q.color })),
      mine: me && me.hs && !me.hs.done ? { x: me.hs.bx, z: me.hs.bz } : null,
      carts: C.H && C.H.carts && !tourOn() ? C.carts.map((k, i) => ({ x: k.x, z: k.z, yaw: k.yaw, colors: C.H.carts[i].bags.map(pid => C.P[pid] && C.P[pid].color).filter(Boolean) })) : [], slope: C.slope && C.slope.visible ? slopePoints() : null,
      beer: C.beerCart ? { x: C.beerCart.cart.x, z: C.beerCart.cart.z, yaw: C.beerCart.cart.yaw, coming: me && C.beerCart.etaFor(me.id) != null } : null };
    C.map.draw(st);
    if (bigMapOpen()) C.bigMap.draw(st);
    $('mapRead').innerHTML = C.map.readout(ball, yaw);
  }
  const slopePoints = () => C.slope.points();
  const beerHint = p => (p && p.can ? [[holdsVolt(p) ? 'I' : 'K', 'Drink'], ['L', 'Drop']]
    : [...(beerOn() ? [['K', 'Beer'], ['J', 'Beer cart']] : []), ...(powerOn() && p && voltLeft(p) > 0 ? [['I', 'VOLT']] : [])]);
  // Compact bar (Phase 10): at most 5 hints, the last one always "H All controls".
  // pick: the hints for this moment, most important first. Near a cart (or the beer cart) its keys
  // come in after the first one; a can in the hand takes the place of the two least important.
  const HELP = ['H', 'All controls'];
  function compact(pick, p, keep = 1) {
    let a = pick.filter(Boolean);
    if (p && p.can) a = [...a.slice(0, 2), [holdsVolt(p) ? 'I' : 'K', 'Drink'], ['L', 'Drop'], ...a.slice(2)];
    else if (p && !p.inCart && p.ride == null && nearCooler(p)) {
      const near = [...(nearestCart(p, NEAR_CART) ? [['E', 'Cart']] : []), ...(beerOn() ? [['K', 'Beer']] : []), ...(powerOn() && voltLeft(p) > 0 ? [['I', 'VOLT']] : [])];
      a = [...a.slice(0, keep), ...near, ...a.slice(keep)];
    }
    const seen = new Set();
    a = a.filter(h => !seen.has(h[0]) && seen.add(h[0]));
    return [...a.slice(0, 4), HELP];
  }
  function hints() {
    if (!C.active) return false;
    const st = game.state, p = curP();
    // Tour Match Play: no cart or drink keys; C concedes the other player's putt when it can
    const tourKeys = l => l && (tourOn() ? [...(canConcede() ? [['C', 'Concede putt']] : []), ...(caddyOn() && !C.cer && myPlayer() && C.cur === myPlayer().id && myTurn() ? [['?', 'Ask your caddy']] : []), ...l.filter(h => !/^(E|C|K|I|J|Hold E)$/.test(h[0]) || /Get out/.test(h[1]))] : l);
    const H = (l, c) => { let k = c && tourKeys(c); if (k && k.length > 5) k = [...k.filter(h => h !== HELP).slice(0, 4), HELP]; UI.setHints(tourKeys(l), k); };
    const other = C.net && !myTurn(), mv = moveState();
    const gr = settings.greenRead !== 'off' && nearGreen() ? [['G', C.slopeOn ? 'Hide slopes' : 'Show slopes']] : [];
    if (other && st !== 'flyover' && st !== 'between' && st !== 'rangefinder') {
      const nm = UI.esc(curP().name), watch = ['Y', C.watch ? 'Stop watching' : `Watch ${nm}`];
      const me = ctlP();
      if (mv === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([['W/S', 'Drive'], ['A/D', 'Steer'], ['E', 'Get out'], ['T', 'To my ball']], me, 2));
      else if (mv === 'ride') H([['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([['E', 'Get out'], watch, ['T', 'To my ball'], ['B', 'Emotes']], me));
      else H([['W A S D', ' Walk'], ['Shift', 'Run'], ['E', 'Cart'], ...beerHint(me), ['T', 'To my ball'], ['V', 'Rangefinder'], ...gr, watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([watch, ['T', 'To my ball'], ['V', 'Rangefinder'], ['B', 'Emotes']], me));
      return true;
    }
    if (C.cer) H([['Click', 'Skip']]);
    else if (st === 'flyover') H([['Click', 'Skip the flyover']]);
    else if (st === 'walk') H([['W A S D', ' Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ...beerHint(p), ['F', 'Play'], ['E', 'Cart'], ['C', 'Call cart'], ['T', 'To my ball'], ['V', 'Rangefinder'], ...gr, ['B', 'Emotes'], ['Tab', 'Card']], compact([['F', 'Play'], ['T', 'To my ball'], ...gr, ['V', 'Rangefinder']], p));
    else if (st === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['Shift', 'Boost'], ['E', 'Get out'], ['F', 'At the ball: play'], ['T', 'Go to my ball'], ['V', 'Rangefinder'], ['Tab', 'Scorecard']], compact([['W/S', 'Drive'], ['A/D', 'Steer'], ['E', 'Get out'], ['T', 'To my ball']], p, 2));
    else if (st === 'spectate') H([['Tab', 'Scorecard'], ...gr, ['B', 'Emotes'], ['Mouse', ' Look (drag)']], compact([...gr, ['B', 'Emotes'], ['Tab', 'Scorecard']], null));
    else if (st === 'ride') H([['E', 'Get out'], ['Hold E', ' Drive (if free)'], ['T', 'Go to my ball'], ['B', 'Emotes'], ['Tab', 'Scorecard']], compact([['E', 'Get out'], ['Hold E', ' Drive'], ['T', 'To my ball'], ['B', 'Emotes']], p));
    else if (st === 'rangefinder') H([['Mouse', ' Aim'], ['&#x2190; &#x2192; &#x2191; &#x2193;', ' Look around'], ['V Esc', ' Close']]);
    else if (st === 'aim') H([['F', 'Step up to the ball'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['V', 'Rangefinder'], ...gr, ['U', 'Unplayable'], ['W A S D', ' Walk away'], ['Tab', 'Scorecard']], compact([['F', 'Step up'], ['&#x2190;&#x2192;', 'Aim'], ['&#x2191;&#x2193;', 'Club'], ...gr, ['V', 'Rangefinder']], ctlP()));
    else if (st === 'rest') { const mu = myPlayer() && mullFor(myPlayer()) && mulligansLeft(myPlayer()) > 0 ? [['R', 'Mulligan']] : []; H([['Space', 'Next player'], ...mu, ['Tab', 'Scorecard']], [['Space', 'Next player'], ...mu, ['Tab', 'Scorecard'], HELP]); }
    else if (st === 'between') H([['Tab', 'Scorecard']]);
    else if (st === 'flight') H([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], ['Tab', 'Scorecard']], [['Space', game.fast ? 'Normal speed' : 'Skip'], ...(other ? [['Y', 'Watch']] : [])]);
    else return false; // address and flight use the engine's hints
    void p;
    return true;
  }

  // ---------- input ----------
  function keydown(e, k) {
    if (!C.active) return false;
    const other = C.net && !myTurn();          // online, and someone else is hitting
    const st = other && ['flight', 'rest'].includes(game.state) ? moveState() : game.state;
    const p = ctlP();                          // the golfer these keys move: always your own online
    if (C.cer) { endCeremony(); return true; } // any key skips the trophy ceremony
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
      if (k === 'c') { if (tourOn()) concedeKey(); else callCart(p); return true; }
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

  return {
    get active() { return C.active; },
    get state() { return C; },
    showSetup(back) { CU.showCourseSetup(s => start(s), back); },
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
    // for automated tests: the player whose turn it is on this screen holes out (a short putt), through the normal shot path
    testHoleOut() {
      const p = curP(); if (!p || !mine(p) || !(game.state === 'aim' || game.state === 'address')) return false;
      const W = C.world, y0 = W.height(p.hs.bx, p.hs.bz), y1 = W.height(W.cupX, W.cupZ);
      const res = { club: 'P', power: 0.3, acc: 0, swing: { power: 0.3, acc: 0 }, yaw: game.yaw, lie: p.hs.lie, holed: true, water: false, surf: 'green', total: Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz),
        samples: [[0, p.hs.bx, y0, p.hs.bz], [1.5, W.cupX, y1, W.cupZ]], events: [[1.5, 'holed', 'green', 1]], duration: 1.5, start: { x: p.hs.bx, y: y0, z: p.hs.bz }, end: { x: W.cupX, y: y1 - 0.08, z: W.cupZ }, carry: 0, landT: 0, land: null, apex: 0 };
      E.exitAddress(); onStrike(res); E.startFlight(res); return true;
    },
  };
}
