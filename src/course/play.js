// course/play.js: playing a round on the course with 1-4 players, on one computer or online.
//
// It drives the shared shot engine in main.js (aim, address, swing, flight) and adds what the
// course needs: loading each hole, the flyover, whose turn it is, walking, golf carts and fast
// travel, the rules (penalties, gimmes, picking up), the scorecard, the hole map, the
// rangefinder, the slope grid on the greens, and saving the round so a refresh resumes it.
//
// Online (see net/): every computer runs the round, but each player only controls their own golfer.
// The host's computer decides whose turn it is and applies the rules after each shot, and tells
// everyone ("turn", "sync", "holeEnd"); the player who swings sends the finished shot ("shot");
// while it's your turn your position and swing are sent ten times a second ("presence").
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist, unitLabel, toUnits } from '../units.js';
import { carryAt, mulberry32, clubById } from '../physics.js';
import { HOLES, TEE_NAMES } from './holes.js';
import { buildHoleWorld } from './hole.js';
import { scoreName, teeOrder, nextToPlay, isGimme, strokeLimit, waterDrop, isOutOfBounds, unplayableDrop, cartPathRelief, toParText, totals } from './rules.js';
import { buildHoleView } from '../render/holeView.js';
import { GolfCart } from '../render/golfCart.js';
import { Ragdoll } from '../render/ragdoll.js';
import { fitFontSize } from '../render/signFit.js';
import { Golfer, buildCan } from '../golfer.js';
import { Ball } from '../render/ball.js';
import { resolveLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import { dotTexture } from '../render/textures.js';
import { resolveWalker, cartHits, freeSpot, GOLFER_R, TRUNK_R, cartBox, NEAR } from './collide.js';

const SAVE_KEY = 'fairway-friends-round-v1';
const WALK = 2.4, RUN = 5.2;             // m/s (the cart is much quicker: 13 m/s, 18 with boost)
const NEAR_BALL = 4, NEAR_CART = 3.5;
// Emotes: [emoji, bubble text, name, seconds]. Each is a gesture the golfer performs (golfer.js applyEmote).
export const EMOTES = [
  ['\u{1F44B}', 'Hi!', 'Wave', 1.8], ['\u{1F44D}', 'Nice!', 'Thumbs up', 1.6], ['\u{1F44F}', 'Nice shot!', 'Clap', 1.95], ['\u{1F595}', '', 'Middle finger', 1.6],
  ['\u{1F602}', 'Haha', 'Laugh', 1.9], ['\u{1F64C}', 'Yes!', 'Celebrate', 1.8], ['\u{1F926}', 'Oh no', 'Facepalm', 1.9], ['\u{1F37A}', 'Cheers!', 'Cheers', 1.7],
];
const FINGER = 3;
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const $ = UI.$;

export function createCourse(E) {
  const C = {
    active: false, R: null, P: [], cur: -1, order: [], world: null, view: null, map: null,
    camYaw: 0, camPitch: 0.32, fly: null, wait: 0, slope: null, slopeOn: false, rf: null, lastLook: 0,
    shots: [], best: {},  // kept for replays: the last shots and the best ones of the round
    net: null, pendingSync: null, pendingTurn: null, presT: 0,
  };
  const game = E.game;
  let mapT = 0;

  // ---------- save / resume ----------
  function save() {
    if (!C.R || C.R.online) return; // online rounds aren't resumed from this browser
    C.R.hole = C.world ? {
      wind: game.wind, order: C.order,
      players: C.P.map(p => Object.assign({}, p.hs, { x: p.x, z: p.z, heading: p.heading, inCart: p.inCart, cart: { x: p.cart.x, z: p.cart.z, yaw: p.cart.yaw } })),
    } : null;
    C.P.forEach(p => { const rp = C.R.players[p.id]; if (rp) { rp.buzz = +(p.buzz || 0).toFixed(3); rp.beers = p.beers || 0; } }); // beer, saved with the round
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(C.R)); } catch (e) { /* ignore */ }
  }
  function loadSaved() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }

  // ---------- players ----------
  function buildPlayers() {
    C.P = C.R.players.map((rp, i) => {
      const look = resolveLook(rp, i);
      const golfer = new Golfer({ look }); golfer.setHanded(rp.handed); E.scene.add(golfer.root);
      const ball = new Ball(E.scene); ball.setVisible(false);
      const cart = new GolfCart(look); E.scene.add(cart.group);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: rp.color, transparent: true, opacity: 0.45, depthWrite: false }));
      beacon.renderOrder = 8; beacon.visible = false; E.scene.add(beacon);
      const tag = document.createElement('div'); tag.className = 'ntag'; tag.innerHTML = `<span class="nb"></span><span class="nn" style="border-color:${rp.color}">${UI.esc(rp.name)}<span class="nbr"></span></span>`;
      $('tags').appendChild(tag);
      return { id: i, name: rp.name, color: rp.color, handed: rp.handed, look, golfer, ball, cart, beacon, tag, x: 0, z: 0, heading: 0, walkPhase: 0, inCart: false, ride: null, hs: null, buzz: rp.buzz || 0, beers: rp.beers || 0 };
    });
  }
  function disposePlayers() {
    for (const p of C.P) {
      p.cart.setDriver(null, E.scene); p.cart.setPassenger(null, E.scene);
      E.scene.remove(p.golfer.root, p.cart.group, p.beacon, p.ball.mesh, p.ball.shadow, p.ball.tee);
      p.tag.remove();
    }
    C.P = [];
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
      if (!(forCart && q === me) && !(q === me && me.inCart)) boxes.push(Object.assign(cartBox(q.cart.x, q.cart.z, q.cart.yaw), { name: q.inCart && q !== me ? q.name : null }));
    }
    const bc = C.beerCart && C.beerCart.cart; if (bc) boxes.push(Object.assign(cartBox(bc.x, bc.z, bc.yaw), { name: 'the beer cart' }));
    return { circles, boxes };
  }
  const holeNums = () => CU.HOLE_SETS[C.R.setup.holes];
  const holeDef = () => HOLES[holeNums()[C.R.holeIdx] - 1];

  // stand a golfer (not playing right now) on the ground, facing heading
  function standGolfer(p, t = 0) {
    if (p.inCart || p.ride != null || p.rag) return;
    const g = p.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
    g.root.position.set(p.x, E.visualGround(p.x, p.z), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    g.poseStand(t);
  }

  // ---------- starting a round and a hole ----------
  function start(setup) {
    UI.closeOv();
    const rnd = Math.random;
    C.R = { v: 1, setup, holeIdx: 0, pins: CU.HOLE_SETS[setup.holes].map(() => Math.floor(rnd() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false, knock: settings.cartKnock !== false, knock: settings.cartKnock !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, card: {}, picked: {} })), hole: null };
    begin();
    startHole(false);
  }
  // ---------- online ----------
  // Host: start the round for everyone in the lobby (players carry their computer's id as owner)
  function startOnline(setup, net) {
    attachNet(net);
    if (setup.scoring === 'match' && setup.players.length !== 2) setup.scoring = 'stroke';
    UI.closeOv();
    C.R = { v: 1, online: true, setup, holeIdx: 0, pins: CU.HOLE_SETS[setup.holes].map(() => Math.floor(Math.random() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, owner: p.owner, card: {}, picked: {} })), hole: null };
    send('start', { R: C.R });
    begin(); startHole(false);
  }
  // Guest: listen for the host starting the round
  function joinOnline(net, onExit) { attachNet(net); C.onExit = onExit; }
  function attachNet(net) {
    if (C.net === net) return;
    C.net = net;
    net.on('start', m => { if (net.isHost) return; C.R = m.R; UI.closeOv(); begin(); });
    net.on('hole', m => { if (net.isHost || !C.R) return; C.R = m.R || C.R; C.R.holeIdx = m.holeIdx; UI.closeOv(); startHole(false, { wind: m.wind }); });
    net.on('turn', m => {
      if (net.isHost || !C.world) return;
      if (game.state === 'flight' || C.fly || C.wait > 0) { C.pendingTurn = m; if (C.wait > 0) C.wait = Math.min(C.wait, 0.4); return; } // after the shot / flyover finishes
      applyTurn(m);
    });
    net.on('presence', m => applyPresence(m));
    net.on('shot', m => remoteShot(m));
    net.on('sync', m => { if (net.isHost) return; if (game.state === 'flight') C.pendingSync = m; else applySync(m); });
    net.on('holeEnd', m => { if (net.isHost) return; C.R = m.R; showHoleEnd(!!m.last); });
    net.on('action', (m, from) => {
      if (!net.isHost) return;
      const p = C.P[m.pid]; if (!p || C.R.players[p.id].owner !== from) return;
      if (m.a === 'unplayable') unplayable(p);
      if (m.a === 'mulligan') mulligan();
    });
    net.on('emote', m => showEmote(m.pid, m.e));
    net.on('cfg', m => { if (!net.isHost && C.R) { C.R.cheeky = m.cheeky; C.R.knock = m.knock; } });
    net.on('knockdown', m => knockdown(m.pid, m.by, m.imp, false));
    net.on('left', m => { if (!net.isHost) markLeft(m.pid); });
    net.on('peer-left', (m, from) => { if (!net.isHost || !C.R) return; C.R.players.forEach((rp, i) => { if (rp.owner === from && !rp.left) { markLeft(i); send('left', { pid: i }); } }); });
    const hostGone = why => {
      if (!C.active && !C.R) return;
      const exit = C.onExit; quit();
      UI.ov(`<h2>${why}</h2><p>The round is over. You can host or join another game from <b>Play online</b>.</p><p><button class="primary" id="hlBack">Back to the menu</button></p>`);
      $('hlBack').onclick = () => { if (exit) exit(); else E.showMenu(); };
    };
    net.on('ended', () => hostGone('The host ended the game'));
    net.on('host-left', () => hostGone('The host left the game'));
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
    if (C.net.isHost) confirmBox('End the game for everyone?', 'You are the host: leaving ends the round for all players.', 'End the game', () => { send('ended', {}); setTimeout(done, 150); });
    else confirmBox('Leave the game?', 'The others carry on without you (you pick up on the remaining holes).', 'Leave game', done);
  }
  // The host starts the same players on a new round (they're still connected)
  function playAgain() {
    if (!C.net || !C.net.isHost || !C.R) return;
    const setup = Object.assign({}, C.R.setup, { players: C.R.players.filter(rp => !rp.left).map(rp => ({ name: rp.name, color: rp.color, handed: rp.handed, owner: rp.owner })) });
    const net = C.net; C.mull = null; startOnline(setup, net);
  }

  function applyTurn(m) {
    C.pendingTurn = null;
    if (C.fly) { C.fly = null; CU.hideBanner(); }
    m.hs.forEach((h, i) => { if (C.P[i]) C.P[i].hs = h; });
    C.order = m.order; if (m.players) m.players.forEach((rp, i) => Object.assign(C.R.players[i], rp));
    beginTurn(m.pid, true);
  }
  function applySync(m) {
    C.pendingSync = null;
    m.hs.forEach((h, i) => { if (C.P[i]) C.P[i].hs = h; });
    if (m.players) m.players.forEach((rp, i) => Object.assign(C.R.players[i], rp));
    C.mull = m.mull ? { pid: m.mull, hole: C.world.n } : null;
    const p = C.P[m.mull];
    UI.toast(m.msg + (p && mine(p) && mulligansLeft(p) > 0 ? ' <span class="small">&middot; <b>R</b> for a mulligan</span>' : ''), 3200); C.wait = m.wait || 2.2;
    renderPlayers(); E.refreshHUD();
  }
  // a player has left the online game: they pick up on every hole from now on
  function markLeft(pid) {
    const rp = C.R.players[pid], q = C.P[pid]; if (!rp || rp.left) return;
    rp.left = true; UI.toast(`<b>${UI.esc(rp.name)}</b> left the game`, 2600);
    if (q && q.hs && !q.hs.done) { q.hs.done = true; q.hs.picked = true; q.hs.strokes = strokeLimit(C.world.def.par, true); q.ball.setVisible(false); }
    if (q) { q.golfer.root.visible = false; q.tag.style.display = 'none'; }
    renderPlayers();
    if (isHost() && C.cur === pid && game.state !== 'flight') nextTurn();
  }
  // a shot hit on another computer: play it back here
  function remoteShot(m) {
    const p = C.P[m.pid]; if (!p || mine(p) || !C.world) return;
    if (C.cur !== m.pid) { C.cur = m.pid; E.setActor(p.golfer, p.ball, p.handed, p.color); }
    noteStrike(p, m.res);
    if (C.rf) closeRangefinder();
    game.lie = p.hs.lie; game.yaw = m.res.yaw;
    p.golfer.setClub(clubById(m.res.club) || E.club());
    E.startFlight(m.res);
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
  // ---------- beer (a joke for the owner and friends: funny, harmless, never unplayable) ----------
  const BUZZ_PER_BEER = 0.25, SOBER_RATE = 0.25 / 180, SIP_T = 3; // a can takes 3 s of holding K; one beer wears off in about 3 minutes
  const beerOn = () => !(C.R && C.R.setup && C.R.setup.beer === false);
  const buzzOf = p => (mine(p) ? p.buzz || 0 : (p.net && p.net.bz) || 0);
  const drunkLevel = p => (p ? Math.max(0, Math.min(1, (buzzOf(p) - 0.5) / 0.5)) : 0); // nothing up to 2 beers, full at 4
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function beerKey(p, st) {
    if (!beerOn()) { UI.toast('No beer on the course in this game', 1400); return; }
    if (st === 'aim' || st === 'address') { UI.toast('Not while you are at the ball', 1200); return; }
    if (!p.can) {
      const nearCart = p.inCart || p.ride != null || Math.hypot(p.cart.x - p.x, p.cart.z - p.z) < NEAR_CART;
      const bc = C.beerCart, nearBeerCart = bc && Math.hypot(bc.cart.x - p.x, bc.cart.z - p.z) < 4.5;
      if (nearCart || nearBeerCart) {
        p.can = { left: 1, opened: false }; SFX.playClick();
        UI.toast(`A cold one from the ${nearCart ? 'cooler' : 'beer cart'}. <b>Hold K</b> to drink.`, 1600);
      } else UI.toast("Press <b>K</b> next to your cart's cooler or the beer cart to grab a beer", 1800);
      return;
    }
    if (p.can.left <= 0) { tossCan(p); return; }
    p.drinking = true;
  }
  // throw the empty can: it bounces on the grass and is gone after a few seconds
  function tossCan(p) {
    const g = p.golfer, m = buildCan(), h = g.arms[1].hand.getWorldPosition(new THREE.Vector3());
    m.position.copy(h); E.scene.add(m);
    const f = { x: Math.sin(p.heading), z: -Math.cos(p.heading) };
    (C.cans || (C.cans = [])).push({ m, v: new THREE.Vector3(f.x * 3 + (Math.random() - 0.5), 2.6, f.z * 3 + (Math.random() - 0.5)), t: 0, spin: 6 + Math.random() * 6 });
    p.can = null; p.drinking = false;
  }
  function clearCans() { for (const c of C.cans || []) E.scene.remove(c.m); C.cans = []; }
  function beerFrame(dt) {
    const now = performance.now() / 1000;
    for (const q of C.P) {
      const g = q.golfer, own = mine(q);
      if (own && q.buzz > 0) q.buzz = Math.max(0, q.buzz - SOBER_RATE * dt); // sobering up
      const atBall = own ? (C.cur === q.id && (game.state === 'aim' || game.state === 'address')) : !!(q.net && (q.net.st === 'aim' || q.net.st === 'address'));
      const hasCan = own ? !!q.can : !!(q.net && q.net.can);
      const drinking = !atBall && (own ? !!(q.drinking && q.can && q.can.left > 0) : !!(q.net && q.net.can === 2));
      g.holdCan = hasCan && !atBall && !q.rag; // the can goes away at the ball and comes back afterwards
      if (own && drinking) {
        if (!q.can.opened) { q.can.opened = true; SFX.playCanOpen(); }
        const sip = Math.min(q.can.left, dt / SIP_T); q.can.left -= sip; q.buzz = Math.min(1.25, (q.buzz || 0) + sip * BUZZ_PER_BEER);
        q.gulpT = (q.gulpT || 0) - dt; if (q.gulpT <= 0) { q.gulpT = 0.5; SFX.playGulp(); }
        if (q.can.left <= 0) { q.beers = (q.beers || 0) + 1; q.drinking = false; UI.toast(`Empty! Beer number ${q.beers}. Press <b>K</b> to toss the can.`, 1800); }
      }
      if (own && q.buzz > 0.05 && q.buzz < 0.6) { q.hicT = (q.hicT == null ? 20 : q.hicT) - dt; if (q.hicT <= 0) { q.hicT = 25 + Math.random() * 30; SFX.playHiccup(0.8); } } // a happy hiccup
      q.drinkW = Math.max(0, Math.min(1, (q.drinkW || 0) + (drinking ? dt : -dt) * 4));
      // the name tag shows the beer count
      const br = own ? q.beers || 0 : (q.net && q.net.br) || 0, nbr = q.tag.querySelector('.nbr'), txt = br ? ` \u{1F37A}${br}` : '';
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
      const c = C.cans[i]; c.t += dt; c.v.y -= 9.81 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.spin * dt; c.m.rotation.z += c.spin * 0.6 * dt;
      const gy = E.visualGround(c.m.position.x, c.m.position.z) + 0.05;
      if (c.m.position.y < gy) { c.m.position.y = gy; c.v.y = Math.abs(c.v.y) * 0.4; c.v.x *= 0.7; c.v.z *= 0.7; c.spin *= 0.6; if (Math.abs(c.v.y) > 0.6) SFX.playClick(); }
      if (c.t > 4) { E.scene.remove(c.m); C.cans.splice(i, 1); }
    }
    // my own screen: the drunk effects (render/drunkFx.js), and the swing sway
    const me = ctlP(), lv = drunkLevel(me);
    const wob = settings.drunkFx === 'off' || reducedMotion ? 0 : settings.drunkFx === 'subtle' ? 0.4 : 1;
    game.drunk = lv > 0 ? { level: lv, wobble: wob, dbl: Math.max(0, Math.min(1, (buzzOf(me) - 0.9) / 0.3)), sway: lv * (wob > 0 ? 1 : 0.5) } : null;
    E.swing.drunk = lv;
    updateBeerHud(me);
  }
  // HUD: a beer icon with the count, and a Buzz meter that empties over time
  const beerHud = document.createElement('div'); beerHud.id = 'beerHud';
  beerHud.innerHTML = '<span class="bi">\u{1F37A}</span><b></b><span class="bm" title="Buzz"><i></i></span><span class="bl">Buzz</span>';
  document.body.appendChild(beerHud);
  function updateBeerHud(p) {
    const show = C.active && p && (p.beers > 0 || p.buzz > 0.01 || p.can);
    beerHud.classList.toggle('on', !!show); if (!show) return;
    beerHud.querySelector('b').textContent = p.beers || 0;
    beerHud.classList.toggle('can', !!(p.can && p.can.left > 0)); // an open can in hand
    beerHud.querySelector('i').style.width = `${Math.round(Math.min(1, (p.buzz || 0)) * 100)}%`;
    beerHud.classList.toggle('drunk', (p.buzz || 0) >= 0.6);
  }
  // the beer cart: a staff driver pottering up and down the cart path. Walk up and press K.
  function setupBeerCart(world) {
    if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
    if (!beerOn() || !world.cartPath || world.cartPath.length < 4) return;
    const look = resolveLook({ color: '#f2c230', look: { cart: 'green', cap: 'white', trousers: 'stone' } }, 2);
    const cart = new GolfCart(look); cart.maxSpeed = 4;
    // a sign on the roof
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 40; const x = cv.getContext('2d');
    x.fillStyle = '#f2c230'; x.fillRect(0, 0, 128, 40); x.fillStyle = '#1f3d26'; x.textAlign = 'center'; x.font = `bold ${fitFontSize(26, 128 * 0.86, px => { x.font = `bold ${px}px sans-serif`; return x.measureText('\u{1F37A} BEER').width; })}px sans-serif`; x.fillText('\u{1F37A} BEER', 64, 30);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 1.2), [new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ map: tex }), ...Array(4).fill(new THREE.MeshLambertMaterial({ color: 0xf2c230 }))]);
    sign.position.set(0, 2.33, -0.05); cart.chassis.add(sign);
    E.scene.add(cart.group);
    const cp = world.cartPath, i = Math.floor(cp.length * 0.4), a = cp[i], b = cp[i + 1];
    cart.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)));
    const driver = new Golfer({ look }); cart.setDriver(driver, E.scene);
    C.beerCart = { cart, driver, i, dir: 1, pause: 3 };
  }
  function beerCartFrame(dt) {
    const b = C.beerCart; if (!b || !C.world) return;
    if (!b.cart.auto) {
      b.pause -= dt; b.cart.update(dt, { throttle: 0, steer: 0 });
      if (b.pause <= 0) { // off to the other end of the path, then a rest there
        const cp = C.world.cartPath, pts = b.dir > 0 ? cp.slice(b.i) : cp.slice(0, b.i + 1).reverse();
        b.cart.driveTo(pts, () => { b.i = b.dir > 0 ? cp.length - 1 : 0; b.dir = -b.dir; b.pause = 8 + Math.random() * 8; });
      }
    } else b.cart.update(dt, {});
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
  function updateTags() {
    const show = C.P.length > 1 || C.net, cam = E.camera, w = innerWidth, h = innerHeight;
    for (const p of C.P) {
      if (!show || !p.golfer.root.visible || (C.R.players[p.id] && C.R.players[p.id].left)) { p.tag.style.display = 'none'; continue; }
      p.golfer.head.getWorldPosition(headV); headV.y += 0.5;
      const d = cam.position.distanceTo(headV); headV.project(cam);
      if (headV.z > 1 || d > 260 || Math.abs(headV.x) > 1.1 || Math.abs(headV.y) > 1.1) { p.tag.style.display = 'none'; continue; }
      const k = Math.max(0.6, Math.min(1, 14 / d));
      p.tag.style.display = '';
      p.tag.style.transform = `translate(${(headV.x + 1) / 2 * w}px, ${(1 - headV.y) / 2 * h}px) translate(-50%, -100%) scale(${k})`;
      p.tag.classList.toggle('turn', p.id === C.cur);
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
    C.map = C.map || new CU.HoleMap();
  }
  function teardownHole() {
    E.exitAddress();
    if (C.view) { C.view.dispose(); C.view = null; }
    if (C.slope) { E.scene.remove(C.slope.obj); C.slope.geos.forEach(g => g.dispose()); C.slope = null; }
    E.clearTracers();
    clearCans(); if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
  }
  function quit() {
    SFX.setCartSound(0, false);
    teardownHole(); disposePlayers();
    if (C.net) { C.net.close(); C.net = null; }   // destroys the PeerJS peer and every connection
    C.pendingSync = C.pendingTurn = null; C.watch = false; C.myMode = null; C.onExit = null;
    if ((location.hash || '').startsWith('#join')) history.replaceState(null, '', location.pathname + location.search);
    C.active = false; C.world = null; C.R = null; game.mode = 'range'; game.drunk = null; E.swing.drunk = 0; updateBeerHud(null);
    $('coursePanels').classList.add('hidden'); CU.hideBanner(); $('rangefinder').classList.add('hidden'); $('info').classList.remove('course');
  }

  function startHole(restore, opts = {}) {
    teardownHole();
    UI.closeOv();
    const def = holeDef();
    const world = buildHoleWorld(def, { pin: C.R.pins[C.R.holeIdx] });
    C.world = world; E.setWorld(world);
    C.view = buildHoleView(E.scene, world, E.W.quality, settings.quality);
    clearCans(); setupBeerCart(world);
    C.map.setHole(world);
    const H = restore ? C.R.hole : null;
    // wind for this hole; the hardest hole plays into a stiff breeze
    if (H) game.wind = H.wind;
    else if (opts.wind) game.wind = opts.wind; // online: the host decides the wind
    else if (!C.R.setup.wind) game.wind = { x: 0, z: 0 };
    else if (def.wind === 'into') { const t = world.tees.middle, g = world.green, d = Math.hypot(g.x - t.x, g.z - t.z), s = 4 + Math.random() * 2; game.wind = { x: -(g.x - t.x) / d * s, z: -(g.z - t.z) / d * s }; }
    else { const s = Math.random() * 5, a = Math.random() * Math.PI * 2; game.wind = { x: Math.sin(a) * s, z: -Math.cos(a) * s }; }
    C.view.grass.setWind(game.wind.x, game.wind.z); SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z));
    const tee = world.tees[C.R.setup.tee];
    C.order = H ? H.order : teeOrder(C.R.order, C.R.lastScores);
    // carts parked by the cart path near the tee, golfers waiting beside the tee box
    const cp = world.cartPath, ci = nearestIdx(cp, tee.x, tee.z);
    C.P.forEach((p, i) => {
      const hs = H ? H.players[i] : null;
      p.hs = hs ? { strokes: hs.strokes, bx: hs.bx, bz: hs.bz, lie: hs.lie, teedOff: hs.teedOff, done: hs.done, picked: hs.picked, prev: hs.prev } : { strokes: 0, bx: tee.x, bz: tee.z, lie: 'tee', teedOff: false, done: false, picked: false };
      if (C.R.players[i].left) Object.assign(p.hs, { done: true, picked: true, teedOff: true, strokes: def.par * 2 });
      p.cart.setDriver(null, E.scene); p.cart.setPassenger(null, E.scene); p.inCart = false; p.ride = null; p.net = null;
      p.golfer.root.visible = !C.R.players[i].left;
      const a = cp[Math.min(cp.length - 1, ci + i)], b = cp[Math.min(cp.length - 1, ci + i + 1)];
      if (hs) p.cart.place(world, hs.cart.x, hs.cart.z, hs.cart.yaw); else p.cart.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)) || tee.yaw);
      // everyone starts the hole in a group beside and behind the tee box, never on the hitting spot
      const e = teeWaitSpot(i);
      p.x = hs ? hs.x : e.x; p.z = hs ? hs.z : e.z;
      p.heading = hs ? hs.heading : tee.yaw;
      p.ball.setVisible(!!(hs && hs.teedOff && !hs.done));
      if (p.ball.mesh.visible) { const y = E.visualGround(hs.bx, hs.bz); p.ball.set(hs.bx, y, hs.bz, y); }
      if (hs && hs.inCart) { p.inCart = true; p.cart.setDriver(p.golfer, E.scene); } else standGolfer(p);
    });
    C.slopeOn = false; C.cur = -1;
    E.refreshHUD();
    const n = C.R.holeIdx + 1, total = holeNums().length;
    const banner = `<div class="bn">Hole ${def.n}<small>${n} of ${total}</small></div><div class="bt">${def.name}</div><div class="bs">Par ${def.par} &middot; ${fmtDist(world.length(C.R.setup.tee), { round: true })} &middot; Stroke index ${def.si}</div>`;
    if (C.net && C.net.isHost) send('hole', { holeIdx: C.R.holeIdx, wind: game.wind, R: C.R });
    if (H) { CU.showBanner(banner, 2500); nextTurn(); }
    else { CU.showBanner(banner + '<div class="bk">Click or press any key to skip the flyover</div>'); startFlyover(); }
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
    C.fly = null; CU.hideBanner();
    setTimeout(() => CU.showBanner($('holeBanner').innerHTML.replace(/<div class="bk">.*<\/div>/, ''), 1), 0);
    nextTurn();
  }
  function flyCamera() {
    const W = C.world, f = C.fly, k = f.t / f.dur, e = k * k * (3 - 2 * k), s = e * W.L;
    const q = W.pointOn(Math.max(0, Math.min(W.L, s))), la = W.pointOn(Math.min(W.L, s + 110));
    const h = 34 - 14 * e, back = 60 - 30 * e;
    const pos = new THREE.Vector3(q.x - q.dx * back, 0, q.z - q.dz * back); pos.y = Math.max(W.height(pos.x, pos.z), W.height(q.x, q.z)) + h;
    const look = new THREE.Vector3(la.x, W.height(la.x, la.z), la.z);
    if (k > 0.85) look.lerp(new THREE.Vector3(W.cupX, W.height(W.cupX, W.cupZ), W.cupZ), (k - 0.85) / 0.15);
    return { pos, look, k: 3, snap: f.t === 0 };
  }

  // ---------- turns ----------
  function hsList() { return C.P.map(p => ({ id: p.id, done: p.hs.done, teedOff: p.hs.teedOff, x: p.hs.bx, z: p.hs.bz })); }
  function nextTurn() {
    if (!isHost()) { if (C.pendingTurn) applyTurn(C.pendingTurn); return; } // online guests wait for the host's call
    const id = nextToPlay(hsList(), C.order, { x: C.world.cupX, z: C.world.cupZ });
    if (id == null) { holeComplete(); return; }
    beginTurn(id);
  }
  function beginTurn(id, fromHost) {
    if (C.net && C.net.isHost && !fromHost) send('turn', { pid: id, hs: allHs(), order: C.order, players: C.R.players.map(rp => ({ mulligans: rp.mulligans, left: rp.left })) });
    const prev = C.cur; C.cur = id;
    const p = curP(), W = C.world;
    // the others stand (or sit in their carts) where they are; online, my own golfer carries on as it was
    const me = ctlP();
    for (const q of C.P) if (q !== p && !(C.net && q === me) && (mine(q) || !q.net)) standGolfer(q);
    for (const q of C.P) q.beacon.visible = false;
    E.setActor(p.golfer, p.ball, p.handed, p.color);
    UI.hideCarryCard(); E.aim.clearClubTracer(); E.aim.hide();
    if (!mine(p)) { // someone else's turn (online): I keep moving my own golfer; I just can't hit yet
      game.lie = p.hs.lie;
      if (game.state === 'aim' || game.state === 'address') E.exitAddress();
      const mode = game.state === 'rangefinder' ? 'rangefinder' : me && me.inCart ? 'cart' : me && me.ride != null ? 'ride' : 'walk';
      if (mode !== 'rangefinder') setMyMode(mode);
      p.ball.setVisible(!p.hs.done && p.hs.teedOff); if (p.hs.teedOff && !p.hs.done) { const y = E.visualGround(p.hs.bx, p.hs.bz); p.ball.set(p.hs.bx, y, p.hs.bz, y); }
      UI.toast(`<b>${UI.esc(p.name)}</b> to play &middot; ${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin. <b>Y</b> to watch.`, 2600);
      E.refreshHUD(); renderPlayers();
      return;
    }
    C.watch = false;
    if (game.state === 'rangefinder') closeRangefinder();
    if (C.net && prev !== id) { // online: make it obvious that it's your turn now
      CU.showBanner(`<div class="bt">Your turn</div><div class="bs">${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin</div>`, 2400);
      SFX.playTurn();
    }
    if (p.ride != null && p.hs.teedOff && Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) > NEAR_BALL && !C.R.setup.autoTravel) {
      setMyMode('ride');
      UI.toast(`Your turn: you're riding with <b>${UI.esc(C.P[p.ride].name)}</b>. <b>E</b> to get out, <b>T</b> to go to your ball.`, 3600);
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
      UI.toast(`${who}${cap('your ball is')} <b>${fmtDist(Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz), { round: true })}</b> away. Walk (W A S D), drive your cart (<b>E</b>), or press <b>T</b> to go there.`, 4200);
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
    if (hs.lie === 'sand' && dist < 45 && !C.sandTip) { C.sandTip = true; UI.toast('Bunker shot: the sand takes the pace off, so <b>swing about twice as hard</b> as the distance looks.', 4200); }
    // Green reading (Options): off, with G (default), or automatic on the green
    if (settings.greenRead === 'off') C.slopeOn = false;
    else if (hs.lie === 'green' && settings.greenRead === 'auto' && C.slopeAuto !== false) C.slopeOn = true;
    C.slopeOn = C.slopeOn && hs.lie === 'green';
    updateSlope();
    E.refreshHUD();
  }

  function onStrike(res) {
    const p = curP();
    noteStrike(p, res);
    send('shot', { pid: p.id, res }, true);
  }
  function noteStrike(p, res) {
    // a tee shot can be taken again (a mulligan): remember how things were before it
    C.mull = !p.hs.teedOff ? { pid: p.id, hs: Object.assign({}, p.hs), hole: C.world.n } : (C.mull && C.mull.pid === p.id ? null : C.mull);
    C.shots.push({ player: p.name, hole: C.world.n, club: res.club, res });
    if (C.shots.length > 40) C.shots.shift();
    p.hs.prev = { x: res.start.x, z: res.start.z, lie: game.lie }; // for stroke and distance
    if (C.slope) C.slope.obj.visible = false;
  }

  function onShotEnd(res) {
    const p = curP();
    if (!isHost()) { // online guest: the host applies the rules and sends the result
      p.x = p.golfer.root.position.x; p.z = p.golfer.root.position.z; p.heading = res.yaw;
      if (C.pendingSync) applySync(C.pendingSync);
      return;
    }
    const hs = p.hs, W = C.world, def = W.def;
    hs.strokes += 1; hs.teedOff = true;
    let msg = '', pen = 0;
    // where the golfer stands now: where they played from, facing the shot
    p.x = p.golfer.root.position.x; p.z = p.golfer.root.position.z;
    p.heading = res.yaw;
    if (res.holed) {
      hs.done = true; hs.bx = W.cupX; hs.bz = W.cupZ;
      msg = `<b>${scoreName(hs.strokes, def.par)}</b> ${UI.esc(p.name)} holes out in ${hs.strokes}.`;
      if (hs.strokes <= def.par - 1) { SFX.playCup(); emoteFor(p, 5); } // birdie or better: celebrate
    } else if (res.water) {
      pen = 1; const d = waterDrop(W, res); hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie;
      msg = 'Splash! <b>One-stroke penalty</b>: drop where it went in.'; emoteFor(p, 6);
    } else if (isOutOfBounds(res)) {
      pen = 1; hs.bx = hs.prev.x; hs.bz = hs.prev.z; hs.lie = hs.prev.lie;
      msg = '<b>Out of bounds</b>: stroke and distance. Play again from where you were.'; emoteFor(p, 6);
    } else {
      hs.bx = res.end.x; hs.bz = res.end.z; hs.lie = res.surf;
      if (hs.lie === 'path') { // free relief from the cart path
        const d = cartPathRelief(W, { x: hs.bx, z: hs.bz }, { x: W.cupX, z: W.cupZ });
        if (d) { hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie; msg = '<b>Free relief</b> from the cart path: dropped beside it, no nearer the hole.'; }
      }
    }
    hs.strokes += pen;
    const cupD = Math.hypot(hs.bx - W.cupX, hs.bz - W.cupZ);
    if (!hs.done && hs.lie === 'green' && isGimme(cupD, C.R.setup.gimmes)) { hs.strokes += 1; hs.done = true; msg = `Gimme! <b>${UI.esc(p.name)}</b> is in for ${hs.strokes} (${scoreName(hs.strokes, def.par).toLowerCase()}).`; }
    const lim = strokeLimit(def.par, C.R.setup.maxDouble);
    if (!hs.done && hs.strokes >= lim) { hs.strokes = lim; hs.done = true; hs.picked = true; msg = `${UI.esc(p.name)} picks up at double par (${lim}).`; }
    if (!hs.done && !msg) msg = `${fmtDist(cupD, { round: true })} to the pin`;
    // the best shots of the round, for a replay later
    const best = C.best[p.id] || (C.best[p.id] = {});
    if (res.club === 'D' && (!best.drive || res.total > best.drive.res.total)) best.drive = { hole: W.n, res };
    if (res.holed && (!best.putt || res.total > best.putt.res.total)) best.putt = { hole: W.n, res };
    const baseMsg = msg;
    if (mine(p) && C.mull && C.mull.pid === p.id && mulligansLeft(p) > 0) msg += ` <span class="small">&middot; <b>R</b> for a mulligan (${mulligansLeft(p) === Infinity ? 'unlimited' : mulligansLeft(p) + ' left'})</span>`;
    UI.toast(msg, 3200);
    C.wait = hs.done ? 2.8 : C.mull && C.mull.pid === p.id && mulligansLeft(p) > 0 ? 3.2 : 2.2;
    send('sync', { hs: allHs(), msg: baseMsg, wait: C.wait, mull: C.mull ? C.mull.pid : null, players: C.R.players.map(rp => ({ mulligans: rp.mulligans, left: rp.left })) });
    save(); renderPlayers(); E.refreshHUD();
  }

  function holeComplete() {
    const W = C.world, def = W.def, R = C.R;
    R.lastScores = {};
    for (const p of C.P) { R.players[p.id].card[def.n] = p.hs.strokes; if (p.hs.picked) R.players[p.id].picked[def.n] = true; R.lastScores[p.id] = p.hs.strokes; }
    R.order = C.order; R.holeIdx++; R.hole = null;
    const last = R.holeIdx >= holeNums().length;
    E.exitAddress(); game.state = 'between'; E.refreshHints();
    send('holeEnd', { R, last });
    if (C.net) { showHoleEnd(last); return; }
    if (last) {
      clearSave();
      CU.showScorecard(R, null, null, 'Round complete', [{ label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }, { label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }]);
      const w = document.createElement('p'); w.className = 'winner'; w.innerHTML = CU.winnerText(R) + funStats(R); $('ovBox').insertBefore(w, $('ovBox').children[1]);
      SFX.playCup();
    } else {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(R)); } catch (e) { /* ignore */ }
      CU.showScorecard(R, def.n, null, `After hole ${def.n}`, [{ label: `Hole ${holeNums()[R.holeIdx]} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); startHole(false); } }, { label: 'Menu', onClick: () => E.showMenu() }]);
    }
  }

  // The scorecard between holes in an online round (the host moves everyone on)
  // fun stats for the end of the round
  function funStats(R) {
    const hit = R.players.filter(p => p.ranOver).map(p => `${UI.esc(p.name)} ${p.ranOver}`);
    return hit.length ? `<br><small>Pedestrians hit: ${hit.join(', ')}</small>` : '';
  }
  function showHoleEnd(last) {
    const R = C.R, n = holeNums()[R.holeIdx - 1];
    E.exitAddress(); game.state = 'between'; E.refreshHints();
    const host = isHost();
    const leave = { label: 'Leave game', onClick: leaveOnline };
    const btns = last ? (host ? [{ label: 'Play again with the same players', onClick: playAgain }, leave] : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, leave])
      : host ? [{ label: `Hole ${holeNums()[R.holeIdx]} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); startHole(false); } }, leave]
        : [{ label: 'Waiting for the host&hellip;', onClick: () => {} }, leave];
    CU.showScorecard(R, last ? null : n, null, last ? 'Round complete' : `After hole ${n}`, btns);
    if (!host) $('scB0').disabled = true;
    if (last) { const w = document.createElement('p'); w.className = 'winner'; w.innerHTML = CU.winnerText(R) + funStats(R); $('ovBox').insertBefore(w, $('ovBox').children[1]); SFX.playCup(); }
  }

  // ---------- riding in someone else's cart ----------
  function enterRide(p, q) {
    p.ride = q.id; q.cart.setPassenger(p.golfer, E.scene);
    if (mine(p) && p === ctlP()) { setMyMode('ride'); UI.toast(`Riding with <b>${UI.esc(q.name)}</b>. <b>E</b> to get out.`, 2200); }
  }
  function leaveRide(p) {
    const q = C.P[p.ride]; if (!q) { p.ride = null; return; }
    const e = q.cart.passengerExit(); q.cart.setPassenger(null, E.scene); p.ride = null;
    p.x = e.x; p.z = e.z; p.heading = q.cart.yaw; standGolfer(p);
    if (p === ctlP() && moveState() === 'ride') setMyMode('walk');
  }

  // ---------- carts ----------
  function enterCart(p) {
    p.inCart = true; p.cart.setDriver(p.golfer, E.scene);
    C.camYaw = p.cart.yaw; setMyMode('cart');
  }
  function leaveCart(p) {
    if (!p.inCart) return;
    const e = p.cart.exitPoint();
    p.cart.setDriver(null, E.scene); p.inCart = false; p.cart.speed = 0;
    p.x = e.x; p.z = e.z; p.heading = p.cart.yaw;
    standGolfer(p);
    if (p === ctlP() && moveState() === 'cart') setMyMode('walk');
    E.refreshHints();
  }
  // park the cart somewhere it's allowed, a few metres from the ball
  function moveCartNear(p) {
    const W = C.world, hs = p.hs, toCup = Math.atan2(W.cupX - hs.bx, -(W.cupZ - hs.bz));
    for (let r = 6; r < 40; r += 3) for (let i = 0; i < 12; i++) {
      const a = toCup + Math.PI / 2 + i * Math.PI / 6, x = hs.bx + Math.sin(a) * r, z = hs.bz - Math.cos(a) * r;
      const s = W.surf(x, z);
      if (s !== 'green' && s !== 'tee' && s !== 'sand' && s !== 'water' && s !== 'ob' && !W.trees.some(t => Math.hypot(t.x - x, t.z - z) < 2.5)) { p.cart.place(W, x, z, toCup); return; }
    }
  }
  function callCart(p) {
    const W = C.world, cp = W.cartPath;
    const target = nearestIdx(cp, p.x, p.z), from = nearestIdx(cp, p.cart.x, p.cart.z);
    const pts = [];
    if (from <= target) for (let i = from; i <= target; i++) pts.push(cp[i]); else for (let i = from; i >= target; i--) pts.push(cp[i]);
    p.cart.driveTo(pts, () => UI.toast('Your cart is waiting on the cart path', 1800));
    UI.toast('Your cart is on its way to the cart path near you', 1800);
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
  function teeWaitSpot(i) {
    const W = C.world, t = W.tees[C.R.setup.tee], f = { x: Math.sin(t.yaw), z: -Math.cos(t.yaw) }, r = { x: -f.z, z: f.x };
    const side = W.def.cart || 1, back = t.hl * 0.4 + 1.5 + Math.floor(i / 2) * 2, out = t.hw + 2 + (i % 2) * 2;
    return { x: t.x - f.x * back + r.x * out * side, z: t.z - f.z * back + r.z * out * side };
  }

  // ---------- mulligans ----------
  function mulligansLeft(p) {
    const m = C.R.setup.mulligans || 'off'; if (m === 'off') return 0; if (m === 'any') return Infinity;
    const used = C.R.players[p.id].mulligans || {}, nine = C.world.n <= 9 ? 'out' : 'in';
    return used[nine] ? 0 : 1;
  }
  function mulligan() {
    const M = C.mull; if (!M || M.hole !== C.world.n) return false;
    const p = C.P[M.pid];
    if (!isHost()) { if (mine(p)) send('action', { a: 'mulligan', pid: p.id }); return true; }
    if (mulligansLeft(p) <= 0) { UI.toast('No mulligans left on this nine', 1500); return true; }
    if (game.state === 'flight' || game.state === 'address') return true;
    const rp = C.R.players[p.id], nine = C.world.n <= 9 ? 'out' : 'in';
    rp.mulligans = rp.mulligans || {}; rp.mulligans[nine] = (rp.mulligans[nine] || 0) + 1;
    p.hs = Object.assign({}, M.hs); C.mull = null; C.wait = 0;
    if (p.inCart) leaveCart(p);
    E.finishShotIfNeeded(); p.ball.setVisible(false); UI.hideCarryCard();
    C.cur = -1; beginTurn(p.id);
    UI.toast(`<b>Mulligan!</b> ${UI.esc(p.name)} hits again from the tee, no penalty.`, 2400);
    save(); renderPlayers();
    return true;
  }

  // ---------- unplayable ----------
  // target: a player the host is acting for (online); otherwise whoever is playing here
  function unplayable(target) {
    const p = target || curP(), W = C.world; if (!p || p.hs.done) return;
    if (!target && !(game.state === 'aim' || game.state === 'address')) return;
    if (!isHost()) { E.exitAddress(); send('action', { a: 'unplayable', pid: p.id }); return; }
    if (p.hs.lie === 'tee' && !p.hs.teedOff) { UI.toast('You are on the tee: just hit it!', 1500); return; }
    const d = unplayableDrop(W, { x: p.hs.bx, z: p.hs.bz }, { x: W.cupX, z: W.cupZ }, p.hs.lie === 'sand' ? 'sand' : null);
    if (!d) { UI.toast('Nowhere to drop within two club lengths. Play it, or take stroke and distance.', 2500); return; }
    E.exitAddress();
    p.hs.strokes += 1; p.hs.bx = d.x; p.hs.bz = d.z; p.hs.lie = d.lie;
    if (C.net) { C.cur = -1; beginTurn(p.id); } else goToBall(p);
    UI.toast(`Unplayable: <b>one-stroke penalty</b>. Dropped within two club lengths (${UI.esc(d.lie)}).`, 2600);
    save(); renderPlayers();
  }

  // ---------- reading the green: little balls rolling downhill ----------
  // About 320 tiny white balls spread evenly (a jittered grid) over the green and its collar. Each
  // fades in, rolls a metre or two downhill and fades out, then starts again in its own patch.
  // On flat parts they hardly move; on steep parts they run. A faint tint shows steepness
  // (white -> yellow -> orange). Only shown with G (or automatically, in Options), and hidden
  // while you swing and while the ball rolls.
  function buildSlope() {
    const W = C.world, g = W.green, R = Math.max(g.rx, g.rz) + 3;
    const cells = [];
    for (let x = g.x - R; x <= g.x + R; x += 1) for (let z = g.z - R; z <= g.z + R; z += 1) if (W.greenDist(x + 0.5, z + 0.5) < 1.0) cells.push([x, z]);
    const N = Math.min(400, Math.max(250, cells.length)), step = cells.length / N;
    const geo = new THREE.SphereGeometry(0.013, 8, 6), mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
    const balls = new THREE.InstancedMesh(geo, mat, N); balls.renderOrder = 8; balls.frustumCulled = false;
    const sgeo = new THREE.CircleGeometry(0.012, 10).rotateX(-Math.PI / 2), smat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
    const shadows = new THREE.InstancedMesh(sgeo, smat, N); shadows.renderOrder = 7; shadows.frustumCulled = false;
    const rnd = mulberry32(W.n * 31 + 7), dots = [];
    const spawn = d => {
      for (let k = 0; k < 12; k++) { const c = cells[Math.floor(d.cell + rnd() * step) % cells.length]; const x = c[0] + rnd(), z = c[1] + rnd(); if (W.greenDist(x, z) < 1.0) { d.x = x; d.z = z; break; } }
      d.age = 0; d.dist = 0; d.reach = 1 + rnd(); d.life = 2.5 + rnd() * 1.5;
    };
    for (let i = 0; i < N; i++) { const d = { cell: i * step }; spawn(d); d.age = rnd() * d.life; dots.push(d); }
    const obj = new THREE.Group(); obj.add(shadows, balls); E.scene.add(obj);
    C.slope = { obj, dots, balls, shadows, spawn, geos: [geo, sgeo] };
  }
  const slopeM = new THREE.Matrix4(), slopeC = new THREE.Color();
  function updateSlope(dt = 0) {
    if (!C.slope) buildSlope();
    const S = C.slope;
    const at = game.state === 'aim' || (game.state === 'address' && !E.swing.swinging);
    const on = C.slopeOn && at && myTurn() && game.lie === 'green';
    S.obj.visible = on; if (!on || !dt) return;
    const W = C.world;
    S.dots.forEach((d, i) => {
      d.age += dt;
      const gr = W.grad(d.x, d.z), s = Math.hypot(gr[0], gr[1]);
      const v = 0.02 + s * 30; // m/s: creeping on the flat, running on steep slopes
      if (s > 1e-5) { d.x -= gr[0] / s * v * dt; d.z -= gr[1] / s * v * dt; d.dist += v * dt; }
      if (d.age > d.life || d.dist > d.reach || W.greenDist(d.x, d.z) > 1.2) S.spawn(d);
      const fade = Math.max(0, Math.min(1, d.age * 2.5, (d.life - d.age) * 2.5, (d.reach - d.dist) * 3));
      const y = E.visualGround(d.x, d.z);
      slopeM.makeScale(fade, fade, fade).setPosition(d.x, y + 0.01 * fade, d.z); S.balls.setMatrixAt(i, slopeM);
      slopeM.makeScale(fade, 1, fade).setPosition(d.x + 0.004, y + 0.002, d.z + 0.004); S.shadows.setMatrixAt(i, slopeM);
      const k = Math.min(1, s / 0.03); slopeC.setRGB(1, 1 - 0.25 * k, 1 - 0.75 * k); S.balls.setColorAt(i, slopeC);
    });
    S.balls.instanceMatrix.needsUpdate = true; S.shadows.instanceMatrix.needsUpdate = true; if (S.balls.instanceColor) S.balls.instanceColor.needsUpdate = true;
  }

  // ---------- rangefinder ----------
  function openRangefinder() {
    const p = ctlP(); if (!p) return;
    if (['flight', 'rest'].includes(game.state)) { UI.toast('After the shot', 900); return; } // a ball is in the air
    const from = rfOrigin();
    C.rf = { back: game.state, yaw: Math.atan2(C.world.cupX - from.x, -(C.world.cupZ - from.z)), pitch: -0.02, cx: 0, cy: 0 };
    if (game.state === 'address') E.exitAddress();
    game.state = 'rangefinder'; E.rig.setMode('follow');
    $('rangefinder').classList.remove('hidden');
    E.refreshHints();
  }
  function closeRangefinder() {
    if (!C.rf) return;
    const back = C.rf.back; C.rf = null; $('rangefinder').classList.add('hidden');
    game.state = back === 'address' ? 'aim' : back;
    E.rig.setMode(game.state === 'aim' ? 'address' : 'follow');
    E.refreshHints();
  }
  function rfOrigin() {
    const p = ctlP();
    if (myTurn() && (game.state === 'aim' || game.state === 'address' || (C.rf && (C.rf.back === 'aim' || C.rf.back === 'address')))) return { x: game.pos.x, z: game.pos.z };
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
    $('rfSurf').textContent = lock ? 'locked on the flag' : hit ? (W.surf(hit.x, hit.z)) : 'sky';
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
    return { pid: p.id, st: mv, x: +p.x.toFixed(2), z: +p.z.toFixed(2), h: +p.heading.toFixed(3), ph: +p.walkPhase.toFixed(2), mv: mv === 'walk' && p.moving ? (p.running ? 2 : 1) : 0, jp: p.jumps || 0, can: p.can ? (p.drinking && p.can.left > 0 ? 2 : 1) : 0, bz: +(p.buzz || 0).toFixed(2), br: p.beers || 0,
      inCart: p.inCart, ride: p.ride, cart: [+p.cart.x.toFixed(2), +p.cart.z.toFixed(2), +p.cart.yaw.toFixed(3), +p.cart.speed.toFixed(2), +p.cart.steer.toFixed(3)],
      yaw: atBall ? +game.yaw.toFixed(4) : null, a: atBall ? +(p.golfer.lastAlpha || 0).toFixed(3) : 0, club: atBall ? E.club().id : null };
  }
  function netFrame(dt) {
    const me = myPlayer();
    // the host's Cheeky emotes option counts for everyone in the game
    if (isHost() && C.R && (C.R.cheeky !== (settings.cheekyEmotes !== false) || C.R.knock !== (settings.cartKnock !== false))) { C.R.cheeky = settings.cheekyEmotes !== false; C.R.knock = settings.cartKnock !== false; send('cfg', { cheeky: C.R.cheeky, knock: C.R.knock }); }
    C.presT -= dt;
    if (me && C.presT <= 0) {
      C.presT = game.state === 'address' && C.cur === me.id ? 0.05 : 0.1; // faster while swinging
      const m = presence(me), key = JSON.stringify(m);
      if (key !== C.lastPres || (C.presIdle = (C.presIdle || 0) + 1) > 10) { C.lastPres = key; C.presIdle = 0; send('presence', m, true); }
    }
    // smooth the other players towards what they last sent
    for (const q of C.P) {
      const n = q.net; if (!n || mine(q) || q.rag) continue;
      const k = Math.min(1, dt * 12);
      if (n.inCart) {
        q.cart.x += (n.cart[0] - q.cart.x) * k; q.cart.z += (n.cart[1] - q.cart.z) * k;
        let dy = n.cart[2] - q.cart.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); q.cart.yaw += dy * k;
        q.cart.speed = n.cart[3]; q.cart.steer = n.cart[4]; q.cart.sync(dt);
        q.x = q.cart.x; q.z = q.cart.z;
      } else if (n.ride != null) { const c = C.P[n.ride]; if (c) { q.x = c.cart.x; q.z = c.cart.z; } }
      else if (n.st === 'aim' || n.st === 'address') {
        if (n.club) q.golfer.setClub(clubById(n.club));
        q.golfer.place({ x: q.hs.bx, z: q.hs.bz }, n.yaw, E.visualGround(q.hs.bx, q.hs.bz));
        // their swing angle arrives 10-20 times a second: ease towards it so the swing looks smooth
        q.alphaSm = q.alphaSm == null ? n.a : q.alphaSm + (n.a - q.alphaSm) * Math.min(1, dt * 18);
        q.golfer.pose(q.alphaSm);
        if (C.watch && C.cur === q.id && !myTurn() && game.state !== 'flight' && game.state !== 'rest') { game.yaw = n.yaw; game.pos.set(q.hs.bx, E.visualGround(q.hs.bx, q.hs.bz), q.hs.bz); } // watch mode: only the camera goes there
      } else if (n.st !== 'flight' && n.st !== 'rest') {
        q.x += (n.x - q.x) * k; q.z += (n.z - q.z) * k; q.heading = n.h;
        const g = q.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
        // their jumps arrive as a counter: play the same jump here so it looks smooth (quieter further away)
        if (q.lastJp !== undefined && n.jp !== q.lastJp) startJump(q);
        q.lastJp = n.jp;
        const me = myPlayer(), jp = jumpStep(q, dt, me ? Math.max(0, 1 - Math.hypot(me.x - q.x, me.z - q.z) / 40) : 1);
        g.root.position.set(q.x, E.visualGround(q.x, q.z) + (q.jump ? q.jump.y : 0), q.z); g.root.rotation.set(0, Math.PI / 2 - q.heading, 0);
        if (jp) g.poseJump(jp.crouch, jp.tuck, jp.arms);
        else if (n.mv) g.poseWalk(n.ph, n.mv === 2 ? 1 : 0.45); else g.poseStand(0);
      }
    }
  }
  function applyPresence(m) {
    const q = C.P[m.pid]; if (!q || mine(q) || !C.world) return;
    // getting into or out of carts
    if (m.inCart && !q.inCart) { if (q.ride != null) leaveRideVisual(q); q.inCart = true; q.cart.setDriver(q.golfer, E.scene); }
    if (!m.inCart && q.inCart) { q.cart.setDriver(null, E.scene); q.inCart = false; }
    if (m.ride != null && q.ride !== m.ride && C.P[m.ride]) { q.ride = m.ride; C.P[m.ride].cart.setPassenger(q.golfer, E.scene); }
    if (m.ride == null && q.ride != null) leaveRideVisual(q);
    if (m.inCart && !q.net) { q.cart.x = m.cart[0]; q.cart.z = m.cart[1]; q.cart.yaw = m.cart[2]; }
    q.net = m;
  }
  function leaveRideVisual(q) { const c = C.P[q.ride]; if (c) c.cart.setPassenger(null, E.scene); q.ride = null; }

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
    for (const q of C.P) if (q.cart.auto) { q.cart.update(dt, {}); }
    beerCartFrame(dt);
    if (mv !== 'cart') SFX.setCartSound(me && me.cart.auto ? me.cart.speed * 0.6 : 0, !!(me && me.cart.auto));
    // the beacon over your own ball while you're away from it
    if (me) {
      const away = (mv === 'walk' || mv === 'cart' || mv === 'ride') && me.hs && me.hs.teedOff && !me.hs.done;
      me.beacon.visible = away; if (away) me.beacon.position.set(me.hs.bx, W.height(me.hs.bx, me.hs.bz) + 3.5, me.hs.bz);
    }
    // after a shot: wait a moment, then whoever is next
    if (game.state === 'rest' && C.wait > 0) {
      C.wait -= dt;
      if (C.wait <= 0) {
        if (p) {
          p.golfer.pose(0); p.ball.setVisible(!p.hs.done); if (!p.hs.done) { const y = E.visualGround(p.hs.bx, p.hs.bz); p.ball.set(p.hs.bx, y, p.hs.bz, y); }
          if (mine(p)) stepAside(p); // out of the way of whoever plays next (their presence tells the others)
          standGolfer(p);
        }
        if (C.pendingTurn) applyTurn(C.pendingTurn); else nextTurn();
      }
    }
    for (const q of C.P) if (q !== p) q.ball.update(E.camera);
    if (C.net) { netFrame(dt); }
    if (me && me.ride != null) { const q = C.P[me.ride]; if (q) { me.x = q.cart.x; me.z = q.cart.z; } }
    ragFrame(dt);
    emoteFrame(dt);
    beerFrame(dt);
    updateTags();
    if (C.slope || C.slopeOn) updateSlope(dt);
    mapT -= dt; if (mapT <= 0) { mapT = 0.25; drawMap(); }
  }
  function camera(dt, time) {
    const p = curP(), W = C.world;
    if (!C.active || !W) return false;
    const me = ctlP(), mv = moveState(), other = C.net && !myTurn();
    let follow = null;
    if (game.state === 'flyover' && C.fly) follow = flyCamera();
    else if (game.state === 'rangefinder' && C.rf) follow = rangefinderFrame();
    else if (game.state === 'between' && p) follow = followCamera({ x: W.cupX, y: W.height(W.cupX, W.cupZ), z: W.cupZ }, 14, 4, 1.5);
    else if (other && (C.watch || (settings.watchShots && (game.state === 'flight' || (game.state === 'rest' && game.restT < 1.6))))) {
      // watching the player who is hitting: their shot in the air, or them at their ball
      if (game.state === 'flight' || game.state === 'rest') return false;
      const n = p.net;
      if (n && (n.st === 'aim' || n.st === 'address')) { if (E.rig.mode !== 'address') { E.rig.setMode('address'); E.rig.zoomTarget = 0; } return false; }
      const tx = p.inCart ? p.cart.x : p.x, tz = p.inCart ? p.cart.z : p.z, want = p.inCart ? p.cart.yaw : p.heading;
      let d = want - C.watchYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.watchYaw += d * Math.min(1, dt * 1.5);
      const keep = C.camYaw; C.camYaw = C.watchYaw;
      follow = followCamera({ x: tx, y: W.height(tx, tz), z: tz }, p.inCart ? 7.5 : 5, p.inCart ? 1.8 : 1.3, 4);
      C.camYaw = keep;
    }
    else if (me && mv === 'walk' && (other || game.state === 'walk')) follow = followCamera({ x: me.x, y: W.height(me.x, me.z), z: me.z }, 4.6, 1.2, 7);
    else if (me && mv === 'cart' && (other || game.state === 'cart')) follow = followCamera({ x: me.cart.x, y: W.height(me.cart.x, me.cart.z), z: me.cart.z }, 7.5, 1.8, 5);
    else if (me && mv === 'ride' && C.P[me.ride] && (other || game.state === 'ride')) { const c = C.P[me.ride].cart; follow = followCamera({ x: c.x, y: W.height(c.x, c.z), z: c.z }, 7.5, 1.8, 5); }
    if (!follow) return false;
    if (E.rig.mode !== 'follow') E.rig.setMode('follow');
    E.rig.update(dt, { world: { height: W.height }, follow, time });
    return true;
  }
  // Y (or clicking their name): watch the player who is hitting, then Y again to come back
  function toggleWatch() {
    if (!C.net || myTurn()) return;
    C.watch = !C.watch; C.watchYaw = curP().heading;
    UI.toast(C.watch ? `Watching <b>${UI.esc(curP().name)}</b>. <b>Y</b> to come back.` : 'Back to your own golfer', 1600);
    E.refreshHints();
  }
  function focus() {
    const p = curP();
    if (!C.active || !p) return null;
    const me = ctlP() || p, mv = moveState();
    if (C.watch && C.net && !myTurn()) return new THREE.Vector3(p.inCart ? p.cart.x : p.x, 0, p.inCart ? p.cart.z : p.z);
    if (['flight', 'rest'].includes(game.state) && (!C.net || myTurn() || settings.watchShots)) return null; // the ball
    if (mv === 'walk' || mv === 'ride') return new THREE.Vector3(me.x, 0, me.z);
    if (mv === 'cart') return new THREE.Vector3(me.cart.x, 0, me.cart.z);
    if (game.state === 'flyover' && C.fly) { const q = C.world.pointOn(C.fly.t / C.fly.dur * C.world.L); return new THREE.Vector3(q.x, 0, q.z); }
    return null;
  }

  // ---------- HUD ----------
  function refreshInfo() {
    if (!C.active || !C.world) return;
    const W = C.world, def = W.def, R = C.R;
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
      const shot = p.hs.done ? (p.hs.picked ? 'Picked up' : `Holed: ${scoreName(p.hs.strokes, def.par)}`) : `Shot ${p.hs.strokes + 1}`;
      const lie = !p.hs.done && (myTurn() && (game.state === 'aim' || game.state === 'address') ? game.lie : p.hs.teedOff ? p.hs.lie : 'tee');
      body = `<div class="ip">
        <div class="ipName" style="color:${p.color}"><span class="dot" style="background:${p.color}"></span>${UI.esc(p.name)}${other ? ' <span class="ipTo">to play</span>' : ''}</div>
        <div class="ipBadge"><span class="badge ${cls}">${badge}</span>${sub ? `<small>${sub}</small>` : ''}</div>
      </div>
      <div class="ipShot"><b>${shot}</b>${p.hs.done ? '' : ` &middot; ${fmtDist(pin, { round: true })} to the pin`}</div>
      ${lie ? `<div class="ipLie">Lie: ${UI.esc(SURF_NAMES[lie] || lie)}</div>` : ''}`;
    }
    $('info').innerHTML = `<div class="t">Hole ${def.n} &middot; ${def.name}</div><div class="ih">Par ${def.par} &middot; ${fmtDist(W.length(R.setup.tee), { round: true })} &middot; SI ${def.si}</div>${body}`;
    $('info').classList.add('course');
    renderPlayers();
  }
  const SURF_NAMES = { tee: 'tee', fairway: 'fairway', fringe: 'fringe', green: 'green', rough: 'rough', sand: 'bunker', path: 'cart path', ob: 'out of bounds', water: 'water' };
  function renderPlayers() { if (C.active && C.P.length && C.P[0].hs) CU.renderPlayers(C.R, C.P, C.cur, C.order); }
  function drawMap() {
    const p = curP(); if (!C.map || !C.world) return;
    const atBall = p && (game.state === 'aim' || game.state === 'address');
    const ball = p && !p.hs.done ? { x: p.hs.bx, z: p.hs.bz } : null;
    const yaw = atBall ? game.yaw : ball ? Math.atan2(C.world.cupX - ball.x, -(C.world.cupZ - ball.z)) : 0;
    C.map.draw({ ball, yaw, club: atBall ? E.club() : null, lie: game.lie, color: p ? p.color : '#fff',
      me: p && (game.state === 'walk' || game.state === 'cart') ? { x: p.x, z: p.z } : null,
      others: C.P.filter(q => q !== p && q.hs && q.hs.teedOff && !q.hs.done).map(q => ({ x: q.hs.bx, z: q.hs.bz, color: q.color })) });
    $('mapRead').innerHTML = C.map.readout(ball, yaw);
  }
  function hints() {
    if (!C.active) return false;
    const st = game.state, p = curP();
    const H = UI.setHints;
    const other = C.net && !myTurn(), mv = moveState();
    if (other && st !== 'flyover' && st !== 'between' && st !== 'rangefinder') {
      const nm = UI.esc(curP().name), watch = ['Y', C.watch ? 'Stop watching' : `Watch ${nm}`];
      if (mv === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']]);
      else if (mv === 'ride') H([['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']]);
      else H([['W A S D', ' Walk'], ['Shift', 'Run'], ['E', 'Cart'], ['T', 'To my ball'], ['V', 'Rangefinder'], watch, ['B', 'Emotes'], ['Tab', 'Card']]);
      return true;
    }
    if (st === 'flyover') H([['Click', 'Skip the flyover']]);
    else if (st === 'walk') H([['W A S D', ' Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ...(beerOn() ? [['K', 'Beer']] : []), ['F', 'Play'], ['E', 'Cart'], ['C', 'Call cart'], ['T', 'To my ball'], ['V', 'Rangefinder'], ['B', 'Emotes'], ['Tab', 'Card']]);
    else if (st === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['Shift', 'Boost'], ['E', 'Get out'], ['F', 'At the ball: play'], ['T', 'Go to my ball'], ['V', 'Rangefinder'], ['Tab', 'Scorecard']]);
    else if (st === 'spectate') H([['Tab', 'Scorecard'], ['B', 'Emotes'], ['Mouse', ' Look (drag)']]);
    else if (st === 'ride') H([['E', 'Get out'], ['T', 'Go to my ball'], ['B', 'Emotes'], ['Tab', 'Scorecard']]);
    else if (st === 'rangefinder') H([['Mouse', ' Aim'], ['&#x2190; &#x2192; &#x2191; &#x2193;', ' Look around'], ['V Esc', ' Close']]);
    else if (st === 'aim') H([['F', 'Step up to the ball'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['V', 'Rangefinder'], ...(game.lie === 'green' ? [['G', C.slopeOn ? 'Hide slopes' : 'Show slopes']] : []), ['U', 'Unplayable'], ['W A S D', ' Walk away'], ['Tab', 'Scorecard']]);
    else if (st === 'rest') H([['Space', 'Next player'], ...(C.mull && C.mull.pid === C.cur && mine(curP()) && mulligansLeft(curP()) > 0 ? [['R', 'Mulligan']] : []), ['Tab', 'Scorecard']]);
    else if (st === 'between') H([['Tab', 'Scorecard']]);
    else if (st === 'flight') H([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], ['Tab', 'Scorecard']]);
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
    if (p && p.rag && k !== 'tab') return true; // knocked over: wait to get up
    if (k === 'tab') { e.preventDefault(); toggleCard(); return true; }
    if (/^[1-8]$/.test(k) && st !== 'address') { emote(+k - 1); return true; }
    if (k === 'b' && st !== 'address' && st !== 'rangefinder') { if (!e.repeat) openWheel(); return true; }
    if (k === 'y' && other) { toggleWatch(); return true; }
    if (other && k === ' ' && game.state === 'flight') return false; // fast-forward their ball on my screen
    if (st === 'ride') {
      if (k === 'e') { leaveRide(p); return true; }
      if (k === 't') { if (other) travelNearBall(p); else fastTravel(); return true; }
      return true;
    }
    if (k === 'r' && C.mull && C.P[C.mull.pid] && mine(C.P[C.mull.pid]) && st !== 'address' && st !== 'flight' && st !== 'between') { if (mulligan()) return true; }
    if (st === 'flyover') { endFlyover(); return true; }
    if (st === 'rangefinder') {
      if (k === 'v') { closeRangefinder(); return true; }
      return true; // arrows are read every frame
    }
    if (st === 'rest' && (k === ' ' || k === 'enter' || k === 'f')) { e.preventDefault(); if (C.wait > 0) C.wait = 0.01; return true; }
    if (!p) return false;
    if (k === 'k') { if (!e.repeat) beerKey(p, st); return true; }
    if (st === 'walk' && k === ' ') { e.preventDefault(); if (!e.repeat) startJump(p); return true; }
    if (st === 'walk' && p.jump && ['e', 'f', 't', 'v', 'c'].includes(k)) return true; // land first
    if (k === 't' && (st === 'walk' || st === 'cart' || st === 'aim')) { if (other) travelNearBall(p); else fastTravel(); return true; }
    if (k === 'v' && (st === 'walk' || st === 'cart' || st === 'aim')) { openRangefinder(); return true; }
    if (k === 'g' && (st === 'aim' || st === 'address')) { if (settings.greenRead === 'off') UI.toast('Green reading is off in Options', 1400); else if (game.lie === 'green') { C.slopeOn = !C.slopeOn; C.slopeAuto = C.slopeOn; updateSlope(); E.refreshHints(); } else UI.toast('Green reading is for the green', 1200); return true; }
    if (k === 'u' && (st === 'aim' || st === 'address')) { unplayable(); return true; }
    if (st === 'walk') {
      if (k === 'e') {
        if (Math.hypot(p.cart.x - p.x, p.cart.z - p.z) < NEAR_CART) enterCart(p);
        else {
          // or hop into someone else's cart, if the passenger seat is free
          const q = C.P.find(o => o !== p && !o.cart.passenger && Math.hypot(o.cart.x - p.x, o.cart.z - p.z) < NEAR_CART);
          if (q) enterRide(p, q); else UI.toast(`Your cart is ${fmtDist(Math.hypot(p.cart.x - p.x, p.cart.z - p.z), { round: true })} away. Press <b>C</b> to call it.`, 1800);
        }
        return true;
      }
      if (k === 'c') { callCart(p); return true; }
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
      p.heading = game.yaw; C.camYaw = game.yaw; setMyMode('walk'); C.slopeOn = false; updateSlope();
      return true;
    }
    return false;
  }
  function keyup(e, k) { if (k === 'b') closeWheel(true); if (k === 'k') { const p = ctlP(); if (p) p.drinking = false; } }
  function escape() {
    if (!C.active) return false;
    if (game.state === 'rangefinder') { closeRangefinder(); return true; }
    if (game.state === 'flyover') { endFlyover(); return true; }
    if (UI.ovOpen() && $('ovBox').classList.contains('wide') && game.state !== 'between') { UI.closeOv(); $('ovBox').classList.remove('wide'); return true; }
    return false;
  }
  function toggleCard() {
    if (UI.ovOpen()) { if ($('ovBox').classList.contains('wide') && game.state !== 'between') { UI.closeOv(); $('ovBox').classList.remove('wide'); } return; }
    const live = {}; for (const p of C.P) if (p.hs && p.hs.strokes) live[p.name] = p.hs.strokes;
    CU.showScorecard(C.R, C.world.n, live, 'Scorecard', [{ label: 'Close (Tab)', onClick: () => { UI.closeOv(); $('ovBox').classList.remove('wide'); } }].concat(C.net ? [{ label: 'Leave game', onClick: leaveOnline }] : []));
  }
  function mousedown(e) {
    if (!C.active) return false;
    if (game.state === 'flyover') { endFlyover(); return true; }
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
    if (game.state === 'rangefinder' && C.rf) {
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
      const n = CU.HOLE_SETS[R.setup.holes][Math.min(R.holeIdx, CU.HOLE_SETS[R.setup.holes].length - 1)];
      return `Hole ${n}, ${R.players.map(p => p.name).join(' & ')}`;
    },
    setQuality(q) { if (C.view) C.view.grass.setQuality(q); },
    startOnline, joinOnline, leaveOnline, get online() { return !!C.net; },
    start, resume, quit, frame, camera, focus, onStrike, onShotEnd, refreshInfo, hints, keydown, keyup, escape, mousedown,
    // for later: replays of the last shot and the best shots of the round
    get lastShot() { return C.shots[C.shots.length - 1] || null; }, get bestShots() { return C.best; },
    debug: () => C,
  };
}
