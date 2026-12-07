// course/play.js: playing a round on the course with 1-4 local players.
//
// It drives the shared shot engine in main.js (aim, address, swing, flight) and adds what the
// course needs: loading each hole, the flyover, whose turn it is, walking, golf carts and fast
// travel, the rules (penalties, gimmes, picking up), the scorecard, the hole map, the
// rangefinder, the slope grid on the greens, and saving the round so a refresh resumes it.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist, unitLabel, toUnits } from '../units.js';
import { carryAt, mulberry32 } from '../physics.js';
import { HOLES, TEE_NAMES } from './holes.js';
import { buildHoleWorld } from './hole.js';
import { scoreName, teeOrder, nextToPlay, isGimme, strokeLimit, waterDrop, isOutOfBounds, unplayableDrop, cartPathRelief, toParText, totals } from './rules.js';
import { buildHoleView } from '../render/holeView.js';
import { GolfCart } from '../render/golfCart.js';
import { Golfer } from '../golfer.js';
import { Ball } from '../render/ball.js';
import { resolveLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import { dotTexture } from '../render/textures.js';

const SAVE_KEY = 'fairway-friends-round-v1';
const WALK = 2.4, RUN = 5.2;             // m/s (the cart is much quicker: 13 m/s, 18 with boost)
const NEAR_BALL = 4, NEAR_CART = 3.5;
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const $ = UI.$;

export function createCourse(E) {
  const C = {
    active: false, R: null, P: [], cur: -1, order: [], world: null, view: null, map: null,
    camYaw: 0, camPitch: 0.32, fly: null, wait: 0, slope: null, slopeOn: false, rf: null, lastLook: 0,
    shots: [], best: {},  // kept for replays: the last shots and the best ones of the round
  };
  const game = E.game;
  let mapT = 0;

  // ---------- save / resume ----------
  function save() {
    if (!C.R) return;
    C.R.hole = C.world ? {
      wind: game.wind, order: C.order,
      players: C.P.map(p => Object.assign({}, p.hs, { x: p.x, z: p.z, heading: p.heading, inCart: p.inCart, cart: { x: p.cart.x, z: p.cart.z, yaw: p.cart.yaw } })),
    } : null;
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
      return { id: i, name: rp.name, color: rp.color, handed: rp.handed, look, golfer, ball, cart, beacon, x: 0, z: 0, heading: 0, walkPhase: 0, inCart: false, hs: null };
    });
  }
  function disposePlayers() {
    for (const p of C.P) {
      p.cart.setDriver(null, E.scene);
      E.scene.remove(p.golfer.root, p.cart.group, p.beacon, p.ball.mesh, p.ball.shadow, p.ball.tee);
    }
    C.P = [];
  }
  const curP = () => C.P[C.cur];
  const holeNums = () => CU.HOLE_SETS[C.R.setup.holes];
  const holeDef = () => HOLES[holeNums()[C.R.holeIdx] - 1];

  // stand a golfer (not playing right now) on the ground, facing heading
  function standGolfer(p, t = 0) {
    if (p.inCart) return;
    const g = p.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
    g.root.position.set(p.x, E.visualGround(p.x, p.z), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    g.poseStand(t);
  }

  // ---------- starting a round and a hole ----------
  function start(setup) {
    UI.closeOv();
    const rnd = Math.random;
    C.R = { v: 1, setup, holeIdx: 0, pins: CU.HOLE_SETS[setup.holes].map(() => Math.floor(rnd() * 3)), order: setup.players.map((_, i) => i), lastScores: null,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, card: {}, picked: {} })), hole: null };
    begin();
    startHole(false);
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
  }
  function quit() {
    SFX.setCartSound(0, false);
    teardownHole(); disposePlayers();
    C.active = false; C.world = null; game.mode = 'range';
    $('coursePanels').classList.add('hidden'); CU.hideBanner(); $('rangefinder').classList.add('hidden');
  }

  function startHole(restore) {
    teardownHole();
    const def = holeDef();
    const world = buildHoleWorld(def, { pin: C.R.pins[C.R.holeIdx] });
    C.world = world; E.setWorld(world);
    C.view = buildHoleView(E.scene, world, E.W.quality, settings.quality);
    C.map.setHole(world);
    const H = restore ? C.R.hole : null;
    // wind for this hole; the hardest hole plays into a stiff breeze
    if (H) game.wind = H.wind;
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
      p.cart.setDriver(null, E.scene); p.inCart = false;
      const a = cp[Math.min(cp.length - 1, ci + i)], b = cp[Math.min(cp.length - 1, ci + i + 1)];
      if (hs) p.cart.place(world, hs.cart.x, hs.cart.z, hs.cart.yaw); else p.cart.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)) || tee.yaw);
      // everyone starts the hole standing beside their cart
      const e = p.cart.exitPoint();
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
    const id = nextToPlay(hsList(), C.order, { x: C.world.cupX, z: C.world.cupZ });
    if (id == null) { holeComplete(); return; }
    beginTurn(id);
  }
  function beginTurn(id) {
    const prev = C.cur; C.cur = id;
    const p = curP(), W = C.world;
    // the others stand (or sit in their carts) where they are
    for (const q of C.P) if (q !== p) { standGolfer(q); q.beacon.visible = false; }
    E.setActor(p.golfer, p.ball, p.handed, p.color);
    UI.hideCarryCard(); E.aim.clearClubTracer(); E.aim.hide();
    const pin = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
    const who = C.P.length > 1 ? `<b>${UI.esc(p.name)}</b> to play &middot; ` : '';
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
      game.state = p.inCart ? 'cart' : 'walk';
      E.rig.setMode('follow');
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
    if (hs.lie === 'green' && C.slopeAuto !== false) C.slopeOn = true; // the slope read shows by itself on the green (G hides it)
    C.slopeOn = C.slopeOn && hs.lie === 'green';
    updateSlope();
    E.refreshHUD();
  }

  function onStrike(res) {
    const p = curP();
    // a tee shot can be taken again (a mulligan): remember how things were before it
    C.mull = !p.hs.teedOff ? { pid: p.id, hs: Object.assign({}, p.hs), hole: C.world.n } : (C.mull && C.mull.pid === p.id ? null : C.mull);
    C.shots.push({ player: p.name, hole: C.world.n, club: res.club, res });
    if (C.shots.length > 40) C.shots.shift();
    p.hs.prev = { x: res.start.x, z: res.start.z, lie: game.lie }; // for stroke and distance
    if (C.slope) C.slope.obj.visible = false;
  }

  function onShotEnd(res) {
    const p = curP(), hs = p.hs, W = C.world, def = W.def;
    hs.strokes += 1; hs.teedOff = true;
    let msg = '', pen = 0;
    // where the golfer stands now: where they played from, facing the shot
    p.x = p.golfer.root.position.x; p.z = p.golfer.root.position.z;
    p.heading = res.yaw;
    if (res.holed) {
      hs.done = true; hs.bx = W.cupX; hs.bz = W.cupZ;
      msg = `<b>${scoreName(hs.strokes, def.par)}</b> ${UI.esc(p.name)} holes out in ${hs.strokes}.`;
      if (hs.strokes <= def.par - 1) SFX.playCup();
    } else if (res.water) {
      pen = 1; const d = waterDrop(W, res); hs.bx = d.x; hs.bz = d.z; hs.lie = d.lie;
      msg = 'Splash! <b>One-stroke penalty</b>: drop where it went in.';
    } else if (isOutOfBounds(res)) {
      pen = 1; hs.bx = hs.prev.x; hs.bz = hs.prev.z; hs.lie = hs.prev.lie;
      msg = '<b>Out of bounds</b>: stroke and distance. Play again from where you were.';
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
    if (C.mull && C.mull.pid === p.id && mulligansLeft(p) > 0) msg += ` <span class="small">&middot; <b>R</b> for a mulligan (${mulligansLeft(p) === Infinity ? 'unlimited' : mulligansLeft(p) + ' left'})</span>`;
    UI.toast(msg, 3200);
    C.wait = hs.done ? 2.8 : C.mull && C.mull.pid === p.id && mulligansLeft(p) > 0 ? 3.2 : 2.2;
    save(); renderPlayers(); E.refreshHUD();
  }

  function holeComplete() {
    const W = C.world, def = W.def, R = C.R;
    R.lastScores = {};
    for (const p of C.P) { R.players[p.id].card[def.n] = p.hs.strokes; if (p.hs.picked) R.players[p.id].picked[def.n] = true; R.lastScores[p.id] = p.hs.strokes; }
    R.order = C.order; R.holeIdx++; R.hole = null;
    const last = R.holeIdx >= holeNums().length;
    E.exitAddress(); game.state = 'between'; E.refreshHints();
    if (last) {
      clearSave();
      CU.showScorecard(R, null, null, 'Round complete', [{ label: 'Back to the menu', onClick: () => { quit(); E.showMenu(); } }, { label: 'Play again', onClick: () => { const s = R.setup; quit(); start(s); } }]);
      const w = document.createElement('p'); w.className = 'winner'; w.innerHTML = CU.winnerText(R); $('ovBox').insertBefore(w, $('ovBox').children[1]);
      SFX.playCup();
    } else {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(R)); } catch (e) { /* ignore */ }
      CU.showScorecard(R, def.n, null, `After hole ${def.n}`, [{ label: `Hole ${holeNums()[R.holeIdx]} <span>&#x25B6;</span>`, onClick: () => { UI.closeOv(); startHole(false); } }, { label: 'Menu', onClick: () => E.showMenu() }]);
    }
  }

  // ---------- carts ----------
  function enterCart(p) {
    p.inCart = true; p.cart.setDriver(p.golfer, E.scene);
    game.state = 'cart'; C.camYaw = p.cart.yaw; E.refreshHints();
  }
  function leaveCart(p) {
    if (!p.inCart) return;
    const e = p.cart.exitPoint();
    p.cart.setDriver(null, E.scene); p.inCart = false; p.cart.speed = 0;
    p.x = e.x; p.z = e.z; p.heading = p.cart.yaw;
    standGolfer(p);
    if (game.state === 'cart') game.state = 'walk';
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

  // ---------- mulligans ----------
  function mulligansLeft(p) {
    const m = C.R.setup.mulligans || 'off'; if (m === 'off') return 0; if (m === 'any') return Infinity;
    const used = C.R.players[p.id].mulligans || {}, nine = C.world.n <= 9 ? 'out' : 'in';
    return used[nine] ? 0 : 1;
  }
  function mulligan() {
    const M = C.mull; if (!M || M.hole !== C.world.n) return false;
    const p = C.P[M.pid];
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
  function unplayable() {
    const p = curP(), W = C.world; if (!p || p.hs.done) return;
    if (!(game.state === 'aim' || game.state === 'address')) return;
    if (p.hs.lie === 'tee' && !p.hs.teedOff) { UI.toast('You are on the tee: just hit it!', 1500); return; }
    const d = unplayableDrop(W, { x: p.hs.bx, z: p.hs.bz }, { x: W.cupX, z: W.cupZ }, p.hs.lie === 'sand' ? 'sand' : null);
    if (!d) { UI.toast('Nowhere to drop within two club lengths. Play it, or take stroke and distance.', 2500); return; }
    E.exitAddress();
    p.hs.strokes += 1; p.hs.bx = d.x; p.hs.bz = d.z; p.hs.lie = d.lie;
    goToBall(p);
    UI.toast(`Unplayable: <b>one-stroke penalty</b>. Dropped within two club lengths (${UI.esc(d.lie)}).`, 2600);
    save(); renderPlayers();
  }

  // ---------- reading the green: slope arrows and little balls rolling downhill ----------
  // Colours go from blue (nearly flat) through yellow to red (steep); the dots roll downhill and
  // move faster where it is steeper, so the break is easy to see.
  const slopeCol = (s, c) => c.setHSL(Math.max(0, 0.62 - s * 14), 0.95, 0.58);
  function buildSlope() {
    const W = C.world, g = W.green, R = Math.max(g.rx, g.rz) + 2, cc = new THREE.Color();
    const pos = [], col = [];
    for (let x = g.x - R; x <= g.x + R; x += 1.1) for (let z = g.z - R; z <= g.z + R; z += 1.1) {
      if (W.greenDist(x, z) > -0.4) continue;
      const gr = W.grad(x, z), s = Math.hypot(gr[0], gr[1]); if (s < 2e-4) continue;
      const dx = -gr[0] / s, dz = -gr[1] / s, L = Math.min(0.75, 0.2 + s * 14);
      const y0 = E.visualGround(x, z) + 0.02, x1 = x + dx * L, z1 = z + dz * L, y1 = E.visualGround(x1, z1) + 0.02;
      slopeCol(s, cc);
      const hx = -dz, hz = dx, a = 0.1;
      pos.push(x, y0, z, x1, y1, z1, x1, y1, z1, x1 - dx * a + hx * a * 0.6, y1, z1 - dz * a + hz * a * 0.6, x1, y1, z1, x1 - dx * a - hx * a * 0.6, y1, z1 - dz * a - hz * a * 0.6);
      for (let i = 0; i < 6; i++) col.push(cc.r, cc.g, cc.b);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const arrows = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false }));
    arrows.renderOrder = 7;
    // the rolling dots
    const N = 260, dpos = new Float32Array(N * 3), dcol = new Float32Array(N * 3), dots = [];
    const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3)); dgeo.setAttribute('color', new THREE.BufferAttribute(dcol, 3));
    const pts = new THREE.Points(dgeo, new THREE.PointsMaterial({ size: 0.12, map: dotTexture(), alphaTest: 0.3, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true }));
    pts.renderOrder = 8; pts.frustumCulled = false;
    const rnd = mulberry32(W.n * 31 + 7);
    const spawn = d => { for (let k = 0; k < 30; k++) { const x = g.x + (rnd() - 0.5) * 2 * R, z = g.z + (rnd() - 0.5) * 2 * R; if (W.greenDist(x, z) < -0.5) { d.x = x; d.z = z; d.life = 1 + rnd() * 2.5; d.age = 0; return; } } };
    for (let i = 0; i < N; i++) { const d = {}; spawn(d); d.age = rnd() * d.life; dots.push(d); }
    const obj = new THREE.Group(); obj.add(arrows, pts); E.scene.add(obj);
    C.slope = { obj, dots, dpos, dcol, dgeo, spawn, geos: [geo, dgeo] };
  }
  function updateSlope(dt = 0) {
    if (!C.slope) buildSlope();
    const S = C.slope, on = C.slopeOn && (game.state === 'aim' || game.state === 'address');
    S.obj.visible = on; if (!on || !dt) return;
    const W = C.world, cc = new THREE.Color();
    S.dots.forEach((d, i) => {
      d.age += dt;
      const gr = W.grad(d.x, d.z), s = Math.hypot(gr[0], gr[1]);
      const v = 0.15 + s * 40; if (s > 1e-5) { d.x -= gr[0] / s * v * dt; d.z -= gr[1] / s * v * dt; }
      if (d.age > d.life || W.greenDist(d.x, d.z) > -0.2) S.spawn(d);
      const fade = Math.min(1, d.age * 3, (d.life - d.age) * 3);
      S.dpos[i * 3] = d.x; S.dpos[i * 3 + 1] = E.visualGround(d.x, d.z) + 0.03; S.dpos[i * 3 + 2] = d.z;
      slopeCol(s, cc); S.dcol[i * 3] = cc.r * fade + (1 - fade) * 0.3; S.dcol[i * 3 + 1] = cc.g * fade + (1 - fade) * 0.55; S.dcol[i * 3 + 2] = cc.b * fade + (1 - fade) * 0.25;
    });
    S.dgeo.attributes.position.needsUpdate = true; S.dgeo.attributes.color.needsUpdate = true;
  }

  // ---------- rangefinder ----------
  function openRangefinder() {
    const p = curP(); if (!p) return;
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
    const p = curP();
    if (game.state === 'aim' || game.state === 'address' || (C.rf && (C.rf.back === 'aim' || C.rf.back === 'address'))) return { x: game.pos.x, z: game.pos.z };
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

  // ---------- walking ----------
  function walkFrame(dt, p) {
    const K = E.keys, W = C.world;
    let fx = 0, fz = 0;
    const f = { x: Math.sin(C.camYaw), z: -Math.cos(C.camYaw) }, r = { x: -f.z, z: f.x };
    if (K.w) { fx += f.x; fz += f.z; } if (K.s) { fx -= f.x; fz -= f.z; }
    if (K.d) { fx += r.x; fz += r.z; } if (K.a) { fx -= r.x; fz -= r.z; }
    const l = Math.hypot(fx, fz), run = K.Shift || K.shift;
    if (l > 0) {
      const sp = (run ? RUN : WALK) * dt, nx = p.x + fx / l * sp, nz = p.z + fz / l * sp, b = W.bounds;
      if (W.surf(nx, nz) !== 'water' && nx > b.minX + 3 && nx < b.maxX - 3 && nz > b.minZ + 3 && nz < b.maxZ - 3) { p.x = nx; p.z = nz; }
      else if (!C.waterToast || performance.now() - C.waterToast > 2500) { C.waterToast = performance.now(); UI.toast(W.surf(nx, nz) === 'water' ? "You can't walk on water" : 'That is the edge of the course', 1200); }
      const want = Math.atan2(fx, -fz); let dh = want - p.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.heading += dh * Math.min(1, dt * 10);
      const before = Math.floor(p.walkPhase / Math.PI);
      p.walkPhase += sp * (run ? 2.0 : 3.4);
      if (Math.floor(p.walkPhase / Math.PI) !== before) SFX.playStep(W.surf(p.x, p.z), run); // a footstep each stride
    }
    const g = p.golfer;
    g.root.position.set(p.x, E.visualGround(p.x, p.z), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    if (l > 0) g.poseWalk(p.walkPhase, run ? 1 : 0.45); else g.poseStand(0);
  }
  function followCamera(target, dist, height, k) {
    const W = C.world, f = { x: Math.sin(C.camYaw), z: -Math.cos(C.camYaw) };
    const pos = new THREE.Vector3(target.x - f.x * dist * Math.cos(C.camPitch), 0, target.z - f.z * dist * Math.cos(C.camPitch));
    pos.y = Math.max(target.y + height + Math.sin(C.camPitch) * dist, W.height(pos.x, pos.z) + 0.8);
    return { pos, look: new THREE.Vector3(target.x + f.x * 3, target.y + 1.1, target.z + f.z * 3), k };
  }

  // ---------- per-frame ----------
  function frame(dt, time) {
    if (!C.active || !C.world) return;
    const p = curP(), W = C.world;
    C.view.update(dt, time, game.wind, E.camera);
    if (C.fly) { C.fly.t += dt; if (C.fly.t >= C.fly.dur) endFlyover(); }
    if (p && game.state === 'walk') walkFrame(dt, p);
    if (p && game.state === 'cart') {
      const K = E.keys;
      const msg = p.cart.update(dt, { throttle: (K.w ? 1 : 0) - (K.s ? 1 : 0), steer: (K.d ? 1 : 0) - (K.a ? 1 : 0), boost: K.Shift || K.shift },
        { onPath: (x, z) => W.cartPath.some(c => c.bridge && Math.hypot(c.x - x, c.z - z) < 4) });
      if (msg && (!C.cartToast || performance.now() - C.cartToast > 2000)) { C.cartToast = performance.now(); UI.toast(msg, 1400); }
      p.x = p.cart.x; p.z = p.cart.z;
      SFX.setCartSound(p.cart.speed, true);
      if (performance.now() - C.lastLook > 1500) { let d = p.cart.yaw - C.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.camYaw += d * Math.min(1, dt * 2.5); }
    }
    for (const q of C.P) if (q.cart.auto) { q.cart.update(dt, {}); }
    if (game.state !== 'cart') SFX.setCartSound(p && p.cart.auto ? p.cart.speed * 0.6 : 0, !!(p && p.cart.auto));
    // idle golfers sway a little; the beacon over your ball while you're away from it
    if (p) {
      const away = (game.state === 'walk' || game.state === 'cart') && !p.hs.done;
      p.beacon.visible = away; if (away) p.beacon.position.set(p.hs.bx, W.height(p.hs.bx, p.hs.bz) + 3.5, p.hs.bz);
    }
    // after a shot: wait a moment, then whoever is next
    if (game.state === 'rest' && C.wait > 0) {
      C.wait -= dt;
      if (C.wait <= 0) {
        if (p) { p.golfer.pose(0); p.ball.setVisible(!p.hs.done); if (!p.hs.done) { const y = E.visualGround(p.hs.bx, p.hs.bz); p.ball.set(p.hs.bx, y, p.hs.bz, y); } standGolfer(p); }
        nextTurn();
      }
    }
    for (const q of C.P) if (q !== p) q.ball.update(E.camera);
    if (C.slope || C.slopeOn) updateSlope(dt);
    mapT -= dt; if (mapT <= 0) { mapT = 0.25; drawMap(); }
  }
  function camera(dt, time) {
    const p = curP(), W = C.world;
    if (!C.active || !W) return false;
    let follow = null;
    if (game.state === 'flyover' && C.fly) follow = flyCamera();
    else if (game.state === 'rangefinder' && C.rf) follow = rangefinderFrame();
    else if (game.state === 'walk' && p) follow = followCamera({ x: p.x, y: W.height(p.x, p.z), z: p.z }, 4.6, 1.2, 7);
    else if (game.state === 'cart' && p) follow = followCamera({ x: p.cart.x, y: W.height(p.cart.x, p.cart.z), z: p.cart.z }, 7.5, 1.8, 5);
    else if (game.state === 'between' && p) follow = followCamera({ x: W.cupX, y: W.height(W.cupX, W.cupZ), z: W.cupZ }, 14, 4, 1.5);
    if (!follow) return false;
    if (E.rig.mode !== 'follow') E.rig.setMode('follow');
    E.rig.update(dt, { world: { height: W.height }, follow, time });
    return true;
  }
  function focus() {
    const p = curP();
    if (!C.active || !p) return null;
    if (game.state === 'walk') return new THREE.Vector3(p.x, 0, p.z);
    if (game.state === 'cart') return new THREE.Vector3(p.cart.x, 0, p.cart.z);
    if (game.state === 'flyover' && C.fly) { const q = C.world.pointOn(C.fly.t / C.fly.dur * C.world.L); return new THREE.Vector3(q.x, 0, q.z); }
    return null;
  }

  // ---------- HUD ----------
  function refreshInfo() {
    if (!C.active || !C.world) return;
    const W = C.world, def = W.def, p = curP(), R = C.R;
    const holes = CU.HOLE_SETS[R.setup.holes].map(n => HOLES[n - 1]);
    let line2 = '';
    if (p) {
      const t = totals(R.players[p.id].card, holes, R.players[p.id].picked);
      const sc = R.setup.scoring === 'stableford' ? `${t.points} pts` : t.played ? `${toParText(t.toPar)} thru ${t.played}` : 'E';
      line2 = `<span class="dot" style="background:${p.color}"></span> <b>${UI.esc(p.name)}</b> &middot; ${sc} &middot; ${p.hs.done ? 'holed' : `shot ${p.hs.strokes + 1}`}`;
      if (!p.hs.done) line2 += `<br>${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin${(game.state === 'aim' || game.state === 'address') && game.lie ? ` &middot; lie: ${game.lie}` : ''}`;
    }
    $('info').innerHTML = `<div class="t">Hole ${def.n} &middot; ${def.name}</div>Par ${def.par} &middot; ${fmtDist(W.length(R.setup.tee), { round: true })} &middot; SI ${def.si}<br>${line2}`;
    renderPlayers();
  }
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
    if (st === 'flyover') H([['Click', 'Skip the flyover']]);
    else if (st === 'walk') H([['W A S D', ' Walk'], ['Shift', 'Run'], ['Mouse', ' Look (click first)'], ['F', 'At the ball: play'], ['E', 'Cart'], ['C', 'Call cart'], ['T', 'Go to my ball'], ['V', 'Rangefinder'], ['Tab', 'Scorecard']]);
    else if (st === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['Shift', 'Boost'], ['E', 'Get out'], ['F', 'At the ball: play'], ['T', 'Go to my ball'], ['V', 'Rangefinder'], ['Tab', 'Scorecard']]);
    else if (st === 'rangefinder') H([['Mouse', ' Aim'], ['&#x2190; &#x2192; &#x2191; &#x2193;', ' Look around'], ['V Esc', ' Close']]);
    else if (st === 'aim') H([['F', 'Step up to the ball'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['V', 'Rangefinder'], ...(game.lie === 'green' ? [['G', C.slopeOn ? 'Hide slopes' : 'Show slopes']] : []), ['U', 'Unplayable'], ['W A S D', ' Walk away'], ['Tab', 'Scorecard']]);
    else if (st === 'rest') H([['Space', 'Next player'], ...(C.mull && C.mull.pid === C.cur && mulligansLeft(curP()) > 0 ? [['R', 'Mulligan']] : []), ['Tab', 'Scorecard']]);
    else if (st === 'between') H([['Tab', 'Scorecard']]);
    else return false; // address and flight use the engine's hints
    void p;
    return true;
  }

  // ---------- input ----------
  function keydown(e, k) {
    if (!C.active) return false;
    const st = game.state, p = curP();
    if (k === 'tab') { e.preventDefault(); toggleCard(); return true; }
    if (k === 'r' && C.mull && st !== 'address' && st !== 'flight' && st !== 'between') { if (mulligan()) return true; }
    if (st === 'flyover') { endFlyover(); return true; }
    if (st === 'rangefinder') {
      if (k === 'v') { closeRangefinder(); return true; }
      return true; // arrows are read every frame
    }
    if (st === 'rest' && (k === ' ' || k === 'enter' || k === 'f')) { e.preventDefault(); if (C.wait > 0) C.wait = 0.01; return true; }
    if (!p) return false;
    if (k === 't' && (st === 'walk' || st === 'cart' || st === 'aim')) { fastTravel(); return true; }
    if (k === 'v' && (st === 'walk' || st === 'cart' || st === 'aim')) { openRangefinder(); return true; }
    if (k === 'g' && (st === 'aim' || st === 'address')) { if (game.lie === 'green') { C.slopeOn = !C.slopeOn; C.slopeAuto = C.slopeOn; updateSlope(); E.refreshHints(); } else UI.toast('The slope grid is for the green', 1200); return true; }
    if (k === 'u' && (st === 'aim' || st === 'address')) { unplayable(); return true; }
    if (st === 'walk') {
      if (k === 'e') { if (Math.hypot(p.cart.x - p.x, p.cart.z - p.z) < NEAR_CART) enterCart(p); else UI.toast(`Your cart is ${fmtDist(Math.hypot(p.cart.x - p.x, p.cart.z - p.z), { round: true })} away. Press <b>C</b> to call it.`, 1800); return true; }
      if (k === 'c') { callCart(p); return true; }
      if (k === 'f') { const d = Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz); if (d < NEAR_BALL) goToBall(p); else UI.toast(`Walk to your ball first (${fmtDist(d, { round: true })}), or press <b>T</b>`, 1800); return true; }
      return ['w', 'a', 's', 'd'].includes(k);
    }
    if (st === 'cart') {
      if (k === 'e') { if (Math.abs(p.cart.speed) < 2) leaveCart(p); else UI.toast('Slow down first', 900); return true; }
      if (k === 'f') { const d = Math.hypot(p.cart.x - p.hs.bx, p.cart.z - p.hs.bz); if (d < 9) goToBall(p); else UI.toast(`Drive to your ball first (${fmtDist(d, { round: true })}), or press <b>T</b>`, 1800); return true; }
      return ['w', 'a', 's', 'd', 'c'].includes(k);
    }
    if (st === 'aim' && ['w', 'a', 's', 'd'].includes(k)) {
      // walk away from the ball
      p.x = game.pos.x - Math.cos(game.yaw) * (p.handed === 'left' ? -1.2 : 1.2); p.z = game.pos.z - Math.sin(game.yaw) * (p.handed === 'left' ? -1.2 : 1.2);
      E.aim.clearClubTracer(); E.aim.hide();
      p.heading = game.yaw; C.camYaw = game.yaw; game.state = 'walk'; E.rig.setMode('follow'); C.slopeOn = false; updateSlope(); E.refreshHints();
      return true;
    }
    return false;
  }
  function keyup() {}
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
    CU.showScorecard(C.R, C.world.n, live, 'Scorecard', [{ label: 'Close (Tab)', onClick: () => { UI.closeOv(); $('ovBox').classList.remove('wide'); } }]);
  }
  function mousedown(e) {
    if (!C.active) return false;
    if (game.state === 'flyover') { endFlyover(); return true; }
    if (game.state === 'walk' || game.state === 'cart' || game.state === 'rangefinder') {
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
  window.addEventListener('mousemove', e => {
    if (!C.active) return;
    const locked = document.pointerLockElement === E.renderer.domElement;
    if (game.state === 'rangefinder' && C.rf) {
      if (locked) { C.rf.cx = Math.max(-innerWidth / 2, Math.min(innerWidth / 2, C.rf.cx + e.movementX)); C.rf.cy = Math.max(-innerHeight / 2, Math.min(innerHeight / 2, C.rf.cy + e.movementY)); }
      else { const r = E.renderer.domElement.getBoundingClientRect(); C.rf.cx = e.clientX - r.left - r.width / 2; C.rf.cy = e.clientY - r.top - r.height / 2; }
      return;
    }
    if (game.state !== 'walk' && game.state !== 'cart') return;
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
      const R = loadSaved(); if (!R || !R.setup) return null;
      const n = CU.HOLE_SETS[R.setup.holes][Math.min(R.holeIdx, CU.HOLE_SETS[R.setup.holes].length - 1)];
      return `Hole ${n}, ${R.players.map(p => p.name).join(' & ')}`;
    },
    setQuality(q) { if (C.view) C.view.grass.setQuality(q); },
    start, resume, quit, frame, camera, focus, onStrike, onShotEnd, refreshInfo, hints, keydown, keyup, escape, mousedown,
    // for later: replays of the last shot and the best shots of the round
    get lastShot() { return C.shots[C.shots.length - 1] || null; }, get bestShots() { return C.best; },
    debug: () => C,
  };
}
