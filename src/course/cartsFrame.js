// course/cartsFrame.js: carts: the beer cart, knockdowns, shared carts (seats, bags, parking) and calling a cart.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist } from '../units.js';
import * as CT from './carts.js';
import { GolfCart, rackBag } from '../render/golfCart.js';
import { Ragdoll } from '../render/ragdoll.js';
import { fitFontSize } from '../render/signFit.js';
import { Golfer } from '../golfer.js';
import { resolveLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import { BeerCart } from './beerCart.js';
import { freeSpot, GOLFER_R } from './collide.js';
import { NEAR_CART } from './playShared.js';
import { courseOf } from './courses.js';

export function installCartsFrame(X) {
  const { C, E, beerOn, ctlP, game, isHost, mine, moveState, myPlayer, obstacles, powerOn, send, setMyMode, standGolfer, tourOn, noCarts } = X;
  // (parts installed after this one: called through X)
  const atBall = (...a) => X.atBall(...a);
  const commit = (...a) => X.commit(...a);
  const emoteGain = (...a) => X.emoteGain(...a);
  const nearestIdx = (...a) => X.nearestIdx(...a);
  function setupBeerCart(world) {
    if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
    if (!beerOn() || !world.cartPath || world.cartPath.length < 4) return;
    if (courseOf(C.R.setup).huts) return; // the coast: drink huts instead of the beer cart (coastLife.js)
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
  function nearestCart(p, r) { if (noCarts()) return null; let best = null, bd = r; C.carts.forEach(k => { const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < bd) { bd = d; best = k; } }); return best; }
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
      // the driver's bag on the driver's side (on the left seen from behind), the passenger's on the other
      const two = c.bags.length > 1, first = !two ? 0 : c.bags[0] === c.passenger || c.bags[1] === c.driver ? -1 : 1;
      c.bags.forEach((pid, i) => { const b = C.P[pid] && C.P[pid].bag; if (!b) return; const sl = i ? -first : first; if (b.parent !== k.chassis) { k.chassis.add(b); b.userData.rack = null; } if (b.userData.rack !== sl) { rackBag(b, sl); b.userData.rack = sl; } });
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
    if (noCarts()) { UI.toast(tourOn() ? 'On tour everyone walks (the caddy carries the bag). <b>T</b> takes you to your ball.' : 'Everyone walks on this course. <b>T</b> takes you to your ball.', 2000); return; }
    const k = nearestCart(p, NEAR_CART);
    if (!k) { const own = C.carts[CT.bagCart(C.H.carts, p.id)] || p.cart; UI.toast(`The nearest cart is ${fmtDist(Math.min(...C.carts.map(c => Math.hypot(c.x - p.x, c.z - p.z))), { round: true })} away. <b>C</b> calls the one with your bag${own ? '' : ''}.`, 1800); return; }
    const c = C.H.carts[k.id];
    if (c.driver != null && c.passenger != null) { UI.toast('Cart full', 1200); return; }
    seatOp('claim', p, { cid: k.id, seat: 'driver' });
    if (X.beginnerTip) X.beginnerTip('cart');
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


  Object.assign(X, { setupBeerCart, beerPlayers, callBeerCart, beerCartFrame, bcMenu, bcV, beerMenu, KNOCK_SPEED, MAX_RAGDOLLS, knockOK, knockdown,
    ragFrame, autoAvoid, nearestCart, seatOp, applySeatOp, park, applySeats, getIn, getOut, leaveCart, leaveRide, moveCartNear, callCart });
}
