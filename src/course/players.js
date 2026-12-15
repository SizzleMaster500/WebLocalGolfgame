// course/players.js: the players: building them and their golfers, who is whose, looks (the Locker room), jumping and walking.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as TM from './teams.js';
import * as THREE from 'three';
import { courseOf } from './courses.js';
import * as RS from './roundState.js';
import * as CT from './carts.js';
import { GolfCart } from '../render/golfCart.js';
import { Golfer, buildBag } from '../golfer.js';
import { getBag } from '../bag.js';
import { Ball } from '../render/ball.js';
import { resolveLook, sanitizeLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import { buildCaddy } from '../render/caddyLook.js';
import { resolveWalker, GOLFER_R, TRUNK_R, cartBox, NEAR } from './collide.js';
import { WALK, RUN, $ } from './playShared.js';

export function installPlayers(X) {
  const { C, E, game } = X;
  // (parts installed after this one: called through X)
  const atBall = (...a) => X.atBall(...a);
  const commit = (...a) => X.commit(...a);
  const drunkLevel = (...a) => X.drunkLevel(...a);
  // ---------- players ----------
  // the clubs in a player's bag: this computer's own player carries the 14 chosen in the bag settings; the others a standard set
  const bagIds = i => ((C.net ? C.R.players[i] && C.R.players[i].owner === C.net.id : i === 0) ? getBag().map(c => c.id) : null);
  function buildPlayers() {
    C.P = C.R.players.map((rp, i) => {
      const look = resolveLook(rp, i);
      const golfer = new Golfer({ look }); golfer.setHanded(rp.handed); E.scene.add(golfer.root);
      const ball = new Ball(E.scene, look.ball); ball.setVisible(false); // their own ball (the marker over it stays in their colour)
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: rp.color, transparent: true, opacity: 0.45, depthWrite: false }));
      beacon.renderOrder = 8; beacon.visible = false; E.scene.add(beacon);
      const tag = document.createElement('div'); tag.className = 'ntag'; tag.innerHTML = `<span class="nb"></span><span class="nn" style="border-color:${rp.color}">${UI.esc(rp.name)}<span class="nbr"></span></span>`;
      $('tags').appendChild(tag);
      // team formats: a band in the team colour on the sleeves, and under the name tag
      const team = TM.isTeamFormat(C.R.setup) ? C.R.setup.teams[TM.teamOf(C.R.setup.teams, i)] : null;
      if (team) { golfer.setTeamBand(team.color); tag.querySelector('.nn').style.boxShadow = `0 3px 0 ${team.color}`; tag.querySelector('.nn').title = team.name; }
      // their bag: put on whichever cart they get into (carts.js), built once and moved between carts
      const bag = buildBag(look, { name: rp.name, cart: true, clubs: bagIds(i) }); bag.rotation.x = -0.25;
      return { id: i, name: rp.name, color: rp.color, handed: rp.handed, look, clubs: bagIds(i), golfer, ball, cart: null, cid: null, bag, beacon, tag, x: 0, z: 0, heading: 0, walkPhase: 0, inCart: false, ride: null, hs: null, buzz: rp.buzz || 0, beers: rp.beers || 0 };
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
    if (!noCarts()) C.carts.forEach((k, cid) => {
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
  const holeDef = () => courseOf(C.R.setup).holes[holeNumAt(C.R.holeIdx) - 1];
  const tourOn = () => RS.isTour(C.R);                 // Tour Match Play: no carts, no drinks, concede putts with C
  const noCarts = () => tourOn() || !!courseOf(C.R.setup).walkOnly; // on tour, or on a walking course (the Short Nine): no carts

  // stand a golfer (not playing right now) on the ground, facing heading
  function standGolfer(p, t = 0) {
    if (p.inCart || p.ride != null || p.rag) return;
    const g = p.golfer; if (g.root.parent !== E.scene) E.scene.add(g.root);
    g.root.position.set(p.x, E.visualGround(p.x, p.z), p.z); g.root.rotation.set(0, Math.PI / 2 - p.heading, 0);
    g.poseStand(t);
  }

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
    p.bag = buildBag(p.look, { name: p.name, cart: true, clubs: p.clubs }); p.bag.rotation.x = -0.25;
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


  Object.assign(X, { buildPlayers, disposePlayers, curP, isHost, mine, myPlayer, send, allHs, ctlP, myTurn, moveState, setMyMode, obstacles, holeNumAt,
    holeDef, tourOn, noCarts, standGolfer, refreshLook, changeMyLook, lockerAllowed, GRAV, JUMP_V, CROUCH_T, LAND_T, startJump, jumpStep, airborne, walkFrame,
    followCamera });
}
