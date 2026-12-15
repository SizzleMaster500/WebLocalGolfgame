// course/tourFrame.js: Tour Match Play: the gallery, the trophy ceremony, the commentary, making room, the caddies and their advice.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import { flightNumbers } from './tvStats.js';
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist } from '../units.js';
import { samplePath } from '../physics.js';
import * as RS from './roundState.js';
import { puttTracking } from './rules.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import { boardText } from './gallery.js';
import { comingDown, ROOM } from './makeRoom.js';
import { carryBag, caddyHands } from '../render/caddyLook.js';
import { caddyThink } from './caddy.js';
import { addressSpot, greenSpot, clearOfShot, walkBlocked, walkStep } from './caddySpot.js';
import { pickLine, shotLine, PRIORITY, eventNow, COAST_LINES } from './commentary.js';
import { courseOf } from './courses.js';
import { createTV } from './tv.js';
import { buildCup, createConfetti } from '../render/trophy.js';
import { getBag } from '../bag.js';
import { $ } from './playShared.js';

export function installTourFrame(X) {
  const { C, E, curP, game, headV, holeDef, mine, myPlayer, myTurn, showEmote, standGolfer, tourOn } = X;
  // (parts installed after this one: called through X)
  const shownR = (...a) => X.shownR(...a);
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
    TV.graphic(over.text, eventNow());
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
    // the caddy is talking: the line waits until the bubble has gone (tvFrame), so the two never overlap
    if (!bubble.classList.contains('hidden')) { C.tvPend = { line, gap, at: performance.now() }; C.tvNext = performance.now() + gap; return line; }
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
    const coast = courseOf(C.R.setup).theme === 'coastal' && COAST_LINES[C.world.n]; // (a word about this hole on the coast)
    if (a) sayLine({ speaker: a.speaker, text: coast ? `${a.text} ${coast}` : b ? `${a.text} ${b.text}` : a.text });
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
  function tvFrame() {
    const addr = game.state === 'address'; if (addr && !C.tvAddr) TV.hideBox(); C.tvAddr = addr; // quiet please: nothing said at address
    const bub = !bubble.classList.contains('hidden');
    if (bub && TV.boxShowing()) TV.fadeBox(); // the caddy has started talking: the commentary makes way
    const pend = C.tvPend;
    if (pend && (performance.now() - pend.at > 15000 || !C.active)) C.tvPend = null; // too late to say it now
    else if (pend && !bub && !addr && !C.rv) { C.tvPend = null; TV.say(pend.line); C.tvLast = performance.now(); C.tvNext = C.tvLast + pend.gap; }
    // the box sits centred just above the control hints (they can wrap onto two lines)
    if (TV.boxShowing()) {
      const h = $('hints'), r = h && h.offsetParent ? h.getBoundingClientRect() : null;
      const bottom = r && r.height ? Math.round(innerHeight - r.top + 10) : 66;
      if (TV.boxEl.dataset.b !== String(bottom)) { TV.boxEl.dataset.b = bottom; TV.boxEl.style.bottom = bottom + 'px'; }
    }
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
      flight: game.state === 'flight' && game.res && !C.rv ? flightNumbers(game.res, game.t) : null, talk: TV.reporterTalking(),
      board: boardText(C.R.players.map(q => q.name), RS.matchNow(shownR()), ((shownR().match || {}).res || []).length, (shownR().match || {}).over, eventNow()) });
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
      } else { // following a few metres back: stays put 2.6-5 m away, steps back if the player comes closer
        const dx = pp.x - c.x, dz = pp.z - c.z, d = Math.hypot(dx, dz) || 1;
        if (d >= 2.6 && d < 5 && !c.speed) { tx = c.x; tz = c.z; } else { tx = pp.x - dx / d * 3.6; tz = pp.z - dz / d * 3.6; }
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
  // the caddy's advice: in a speech bubble over your caddy (only there, not in the TV box), only on your own screen
  function askCaddy(asked) {
    if (!caddyOn()) { if (asked) UI.toast('Caddy advice is off (Options)', 1600); return; }
    const p = myPlayer(); if (!p || !C.H || C.cur !== p.id || !myTurn()) { if (asked) UI.toast('Your caddy helps when it\'s your shot', 1600); return; }
    const hs = p.hs || C.H.hs[p.id], W = C.world; // the ball as shown here (never one still rolling)
    const bad = C.caddyBad && C.caddyBad[p.id] && !C.caddyCheered; if (bad) { C.caddyCheered = true; C.caddyBad[p.id] = false; }
    const lie = hs.teedOff ? hs.lie : 'tee', ball = hs.teedOff ? { x: hs.bx, z: hs.bz, lie } : { x: W.tees[C.R.setup.tee].x, z: W.tees[C.R.setup.tee].z, lie };
    // the caddy plays the shot through first (caddy.js): a few milliseconds a frame, in caddyWork
    const key = caddyKey(ball);
    if (asked && C.caddyLast && C.caddyLast.key === key) { C.caddyLine = { text: C.caddyLast.text, until: performance.now() + 12000, p }; return; } // nothing's changed: say it again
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


  Object.assign(X, { crowdLevel, setCrowdLevel, addressNow, crowdGain, startCeremony, ceremonyFrame, ceremonyCamera, endCeremony, TV, ordinal, tvSeed,
    sayLine, comment, holeVars, teeComment, shotComment, concedeComment, holeEndComment, tvFrame, crowdReact, W0tee, crowdFrame, roomFrame, personHit,
    caddyLevel, caddyOn, WALK_CADDY, RUN_CADDY, placeCaddy, atBall, caddyBlocked, caddyStandSpot, caddyFrame, askCaddy, caddyKey, caddyWork, bubble,
    hideCaddyBubble, updateCaddyBubble, teeWaitSpot });
}
