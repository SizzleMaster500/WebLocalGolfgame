// course/drinks.js: beer and VOLT: grabbing, drinking, the buzz, dropping cans, charged shots, the drinks HUD.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { buildCan, buildVolt } from '../golfer.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import { BEER } from './beerCart.js';
import * as V from './volt.js';
import { NEAR_CART } from './playShared.js';

export function installDrinks(X) {
  const { C, E, ctlP, game, isHost, mine, myPlayer, myTurn, send } = X;
  // (parts installed after this one: called through X)
  const atBall = (...a) => X.atBall(...a);
  const callBeerCart = (...a) => X.callBeerCart(...a);
  const commit = (...a) => X.commit(...a);
  const nearestCart = (...a) => X.nearestCart(...a);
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
    return nearCart ? 'cooler' : nearBeerCart ? 'beer cart' : X.nearHut ? X.nearHut(p) : null; // (the coast's drink huts: coastLife.js)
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
      const tea = own ? q.teaT > 0 : !!(q.net && q.net.can === 3); // a glass of çay (coastLife.js)
      g.holdTea = tea && !(own ? q.can : false);
      const hasCan = own ? !!q.can || tea : !!(q.net && q.net.can);
      const drinking = !atBall && (own ? !!(q.drinking && q.can && q.can.left > 0) : !!(q.net && q.net.can === 2)) && !g.holdTea;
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

  Object.assign(X, { BUZZ_PER_BEER, SOBER_RATE, SIP_T, beerOn, SIP_V, powerOn, rpOf, chargeOf, holdsVolt, voltLeft, voltLeftTxt, ownAtBall, nearCooler,
    oneCan, giveCan, useCharge, voltKey, voltGrabbed, finishVolt, SPARK, sparkFrame, sparkV, sparkW, buzzOf, drunkLevel, reducedMotion, beerKey,
    tossCan, dropKey, canFall, FOAM, spill, clearCans, fmtBeers, beerFrame, beerHud, setTxt, updateBeerHud });
}
