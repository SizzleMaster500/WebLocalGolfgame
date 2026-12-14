// course/replays.js: shot replays (Phase 15 Part D). The last 20 shots are kept (with the swing); P plays
// the last one back as a short film with TV cameras, great shots replay by themselves, and the end of a
// hole and of the round have Replay buttons. A replay is only a picture on this screen: it never pauses
// the game for anyone, and it stops at once if it becomes your turn. The cameras and timings are worked
// out in ../replay.js (and tested there); this file films them.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist } from '../units.js';
import { samplePath, clubById } from '../physics.js';
import { Golfer } from '../golfer.js';
import { Ball, Tracer } from '../render/ball.js';
import { buildHoleView } from '../render/holeView.js';
import { buildHoleWorld } from './hole.js';
import { courseOf } from './courses.js';
import * as RS from './roundState.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import * as RP from '../replay.js';
import { $ } from './playShared.js';

export function installReplays(X) {
  const { C, E, game, mine, myPlayer, myTurn, tourOn } = X;
  const crowdReact = (...a) => X.crowdReact(...a);
  C.replays = [];
  const doubles = new Map(); // a stand-in golfer per player (built the first time they're replayed)

  // ---------- keeping shots ----------
  function recordShot(p, res) {
    if (!C.world || !res || !res.samples) return;
    const W = C.world;
    const rec = RP.makeRecord({ res, pid: p.id, name: p.name, color: p.color, hole: W.n, par: W.par, cup: { x: W.cupX, z: W.cupZ }, lie: p.hs && p.hs.lie, stroke: 0 });
    rec.holeIdx = C.R ? C.R.holeIdx : 0; rec.pin = C.R ? RS.pinAt(C.R, C.R.holeIdx) : null;
    RP.keep(C.replays, rec);
  }
  // the result of a shot has shown on this screen: is it a great one? (then it replays by itself)
  function shotShown(H, p) {
    const rec = [...C.replays].reverse().find(r => r.pid === p.id && r.hole === (C.world && C.world.n));
    if (!rec || rec.shown) return;
    rec.shown = true; rec.ace = !!H.shot.ace; rec.no = H.shot.no;
    const hs = H.hs[p.id];
    X.tvShotShown(H, p, rec); // the TV stats (tvGraphics.js)
    rec.great = RP.greatShot(rec, { strokes: hs && hs.done && hs.holed ? hs.strokes : 0 });
    if (rec.great && RP.autoMode(settings.autoReplays, tourOn()) === 'great') C.autoQ = { rec, at: performance.now() + 1600, until: performance.now() + 25000 };
  }

  // ---------- asking for a replay ----------
  const ballMoving = () => game.state === 'flight' || !!(C.replay && !C.replay.done);
  const myTurnToSwing = () => { const me = myPlayer(); return !!(me && C.H && C.H.cur === me.id && myTurn() && ['playing', 'teeing'].includes(C.H.phase) && ['aim', 'address'].includes(game.state)); };
  const someoneAtAddress = () => game.state === 'address' || C.P.some(q => !mine(q) && q.net && q.net.st === 'address');
  function replayKey() {
    const last = C.replays[C.replays.length - 1];
    // online, not while the others wait for your shot; on one computer, any time before addressing the ball
    const why = RP.askReplayOK({ myTurnToSwing: (C.net && myTurnToSwing()) || game.state === 'address', ballMoving: ballMoving(), have: !!last });
    if (why) { UI.toast(why, 1600); return; }
    playReplay([last]);
  }

  // ---------- playing one (or a few, back to back) ----------
  // list: records; opts: { caption(rec, i), onEnd }
  function playReplay(list, opts = {}) {
    if (C.rv) stopReplay(true);
    list = list.filter(r => r && r.res && r.res.samples);
    if (!list.length) return false;
    C.rv = { list, i: -1, opts, t: 0, hid: new Set(), startMine: myTurnToSwing() };
    $('replayTag').classList.remove('hidden'); X.tvWipe(); // (on TV: a wipe in)
    E.clearTracers(); // the live trails would mix with the replay's
    UI.hideCarryCard(); // (the replay shows its own distances at the end)
    nextInList();
    return true;
  }
  function nextInList() {
    const rv = C.rv; if (!rv) return;
    clearShot();
    rv.i++;
    if (rv.i >= rv.list.length) { stopReplay(); return; }
    const rec = rv.list[rv.i];
    // a shot from another hole (the shots of the round): that hole is built for it, the one here hidden
    if (!C.world || rec.hole !== C.world.n) { if (!showOtherHole(rec)) { nextInList(); return; } }
    else hideOtherHole();
    const p = C.P[rec.pid], look = p ? p.look : null, W = rv.W || C.world, res = rec.res;
    const putt = res.club === 'P';
    // the stand-in golfer, the ball and the trail
    let g = p && doubles.get(p.id);
    if (p && (!g || g.look !== look)) { if (g) { E.scene.remove(g.golfer.root); } g = { golfer: new Golfer({ look }), look }; doubles.set(p.id, g); }
    const golfer = g ? g.golfer : null;
    if (golfer) {
      golfer.setHanded(p.handed); golfer.setClub(clubById(res.club));
      golfer.place({ x: res.start.x, z: res.start.z }, res.yaw, E.visualGround(res.start.x, res.start.z) || W.height(res.start.x, res.start.z));
      golfer.pose(0); golfer.root.visible = true; E.scene.add(golfer.root);
    }
    const ball = new Ball(E.scene, look ? look.ball : 0xffffff), tc = (look && look.trail) || rec.color || '#ffe066';
    const tracer = new Tracer(E.scene, tc === '#ffffff' ? '#ffe066' : tc);
    const plan = RP.planReplay(rec);
    Object.assign(rv, { rec, plan, golfer, ball, tracer, t: 0, lastS: -Infinity, ev: 0, tl: RP.usableSwing(res.swingTL, putt) ? res.swingTL : RP.madeUpSwing(res, putt), follow: RP.followAngle(res, putt), putt, handed: p ? p.handed : 'right', sank: false, roared: false });
    const extra = rv.opts.caption ? rv.opts.caption(rec, rv.i) : '';
    $('replayCap').innerHTML = `<b>${UI.esc(rec.name)}</b> &middot; hole ${rec.hole} &middot; ${UI.esc(clubById(res.club).name)}${extra ? ` &middot; ${UI.esc(extra)}` : ''}`;
    $('replayDist').classList.add('hidden');
  }
  function clearShot() {
    const rv = C.rv; if (!rv) return;
    if (rv.ball) { rv.ball.dispose(); rv.ball = null; }
    if (rv.tracer) { rv.tracer.dispose(); rv.tracer = null; }
    if (rv.golfer) { E.scene.remove(rv.golfer.root); rv.golfer = null; }
  }
  function stopReplay(quiet) {
    const rv = C.rv; if (!rv) return;
    clearShot(); hideOtherHole();
    C.rv = null;
    $('replayTag').classList.add('hidden'); if (!quiet) X.tvWipe();
    for (const q of rv.hid) q.golfer.root.visible = true; // only the ones the replay hid
    X.renderBalls();
    if (!quiet && rv.opts.onEnd) rv.opts.onEnd();
  }

  // ---------- another hole, for the shots of the round ----------
  function showOtherHole(rec) {
    const rv = C.rv;
    if (rv.other && rv.other.hole === rec.hole) return true;
    hideOtherHole();
    try {
      const def = courseOf(C.R.setup).holes[rec.hole - 1]; if (!def) return false;
      const W = buildHoleWorld(def, { pin: rec.pin });
      showHere(false);
      E.setWorld(W);
      rv.other = { hole: rec.hole, view: buildHoleView(E.scene, W, E.W.quality, settings.quality) }; rv.W = W;
      return true;
    } catch (e) { console.warn('replay: could not build hole', rec.hole, e); return false; }
  }
  function hideOtherHole() {
    const rv = C.rv; if (!rv || !rv.other) return;
    rv.other.view.dispose(); rv.other = null; rv.W = null;
    if (C.world) E.setWorld(C.world);
    showHere(true);
  }
  // this hole's ground, trees, stands and gallery (hidden while another hole is shown), and its carts
  function showHere(on) {
    if (C.view) C.view.root.visible = on;
    const T = C.crowd; if (T) for (const o of [T.props, T.sign]) if (o && o.isObject3D) o.visible = on;
    for (const o of E.scene.children) if (o.name === 'crowd') o.visible = on; // the gallery
    for (const k of C.carts || []) k.group.visible = on && !X.noCarts();
  }

  // ---------- each frame ----------
  function replayFrame(dt) {
    // an automatic replay waiting for its moment
    const q = C.autoQ, now = performance.now();
    if (q && now >= q.at) {
      if (myTurnToSwing() || now > q.until || (C.world && q.rec.hole !== C.world.n)) C.autoQ = null; // never on your turn: dropped
      else if (RP.autoReplayOK({ mode: 'great', myTurn: myTurnToSwing(), atAddress: someoneAtAddress(), ballMoving: ballMoving(), replaying: !!C.rv || !!C.cer, overlay: UI.ovOpen() })) {
        C.autoQ = null; playReplay([q.rec], { caption: r => RP.greatShot(r) === 'ace' ? 'HOLE IN ONE' : '' });
      }
    }
    const rv = C.rv; if (!rv || !rv.plan) return;
    // it's your turn now (online, or the next player on this computer): the replay stops straight away
    const mineNow = myTurnToSwing(); if (!mineNow) rv.startMine = false;
    if ((mineNow && !rv.startMine) || game.state === 'address' || UI.ovOpen()) { stopReplay(true); return; }
    if (!rv.other && C.world && rv.rec.hole !== C.world.n) { stopReplay(true); return; }
    rv.t += dt;
    const a = RP.at(rv.plan, rv.t), s = a.shotT, res = rv.rec.res, W = rv.W || C.world;
    // the ball
    const b = samplePath(res, Math.max(0, s));
    if (rv.ball) {
      const g = W.height(b[0], b[2]);
      rv.ball.set(b[0], b[1], b[2], g); rv.ball.teed = s <= 0 && rv.rec.lie === 'tee';
      const T = rv.plan.times; if (T.holed != null && s >= T.holed) rv.ball.sink = Math.min(0.1, (s - T.holed) * 0.4 + 0.02);
      rv.ball.update(E.camera);
    }
    if (s > 0 && rv.tracer && !rv.putt) rv.tracer.push(b[0], b[1], b[2]);
    if (rv.tracer) rv.tracer.update(dt, E.camera);
    // the sounds and puffs of the shot, as they happen
    if (rv.lastS < 0 && s >= 0) SFX.playStrike(clubById(res.club).kind, (res.swing && res.swing.power) || 0.7);
    const evs = res.events || [];
    while (rv.ev < evs.length && evs[rv.ev][0] <= s) {
      const [t, name, surf, speed] = evs[rv.ev++], pp = samplePath(res, t);
      if (name === 'land') { if (speed > 3) E.effects.puff(pp[0], pp[1], pp[2], surf, Math.min(1.5, speed / 15)); SFX.playLand(surf, speed); }
      if (name === 'splash') { E.effects.puff(pp[0], pp[1], pp[2], 'water', 1); SFX.playSplash(); }
      if (name === 'tree') SFX.playTree();
      if (name === 'holed') { SFX.playCup(); if (rv.plan.drop && C.crowd && !rv.roared) { rv.roared = true; crowdReact('roar'); } }
    }
    rv.lastS = s;
    // the golfer: the swing from its timeline, then the follow-through
    if (rv.golfer) {
      if (s <= 0) rv.golfer.pose(RP.swingAt(rv.tl, s));
      else { const k = Math.min(1, s / (rv.putt ? 0.45 : 0.55)), e = 1 - Math.pow(1 - k, 3); rv.golfer.pose(rv.follow * e); }
    }
    // the players as they are now are hidden while the stand-in plays the shot as it was (the shooter has
    // walked on, the next player may stand on the same tee), and their balls
    for (const q2 of C.P) { if (q2.golfer.root.visible) { q2.golfer.root.visible = false; rv.hid.add(q2); } q2.ball.setVisible(false); }
    E.aim.hide(); // (the aim line of whoever is next)
    // the distances, as on TV, at the end
    if (a.cam === 'hold' && $('replayDist').classList.contains('hidden')) {
      const putt = rv.putt, tot = fmtDist(res.total || 0, { round: true });
      $('replayDist').innerHTML = putt ? `Putt <b>${tot}</b>${res.holed ? ' &middot; <b>IN!</b>' : ''}` : `Carry <b>${fmtDist(res.carry || 0, { round: true })}</b> &middot; Total <b>${tot}</b>${res.holed ? ' &middot; <b>IN!</b>' : ''}`;
      $('replayDist').classList.remove('hidden');
    }
    if (a.done) nextInList();
  }
  // the camera: true while a replay is on (play.js camera() then leaves it alone)
  function replayCamera() {
    const rv = C.rv; if (!rv || !rv.plan) return false;
    const a = RP.at(rv.plan, rv.t), W = rv.W || C.world;
    const c = RP.cameraAt(a.cam, rv.rec, a.shotT, (x, z) => W.height(x, z), rv.handed);
    const cam = E.camera;
    if (rv.cam !== a.cam) { rv.cam = a.cam; cam.position.set(...c.pos); rv.look = new THREE.Vector3(...c.look); } // a cut
    else { cam.position.set(...c.pos); rv.look.lerp(new THREE.Vector3(...c.look), 0.35); }
    cam.up.set(0, 1, 0); cam.lookAt(rv.look);
    return true;
  }
  // Space, Esc or a click skips it
  const replayKeydown = k => { if (!C.rv) return false; if (k === ' ' || k === 'escape' || k === 'p' || k === 'enter') stopReplay(); return true; };
  const replaySkip = () => { if (!C.rv) return false; stopReplay(); return true; };

  // ---------- the buttons: the end of a hole, the end of the round ----------
  // a "Replay" button for each notable shot of this hole (or the round), and Shots of the round at the end
  function replayButtons(box, hole, again, last) {
    if (!box || !C.replays.length) return;
    const shots = C.replays.filter(r => (hole == null || r.hole === hole) && (r.great || r.res.holed)).slice(-4);
    const wrap = document.createElement('div'); wrap.className = 'replayBtns';
    const go = (list, caption) => { UI.closeOv(); playReplay(list, { caption, onEnd: again }); };
    for (const r of shots) {
      const b = document.createElement('button'); b.className = 'small';
      b.innerHTML = `&#x25B6; Replay: ${UI.esc(r.name)}${r.great ? `, ${RP.greatLabel(r.great)}` : `, holed (hole ${r.hole})`}`;
      b.onclick = () => go([r]); wrap.appendChild(b);
    }
    if (last && C.replays.length >= 1) {
      const best = RP.bestShots(C.replays, 3);
      const b = document.createElement('button'); b.className = 'small'; b.innerHTML = '&#x1F3AC; Shots of the round';
      b.onclick = () => go(best, (r, i) => `shot ${i + 1} of ${best.length}`); wrap.appendChild(b);
    }
    if (wrap.children.length) box.appendChild(wrap);
  }

  Object.assign(X, { recordShot, shotShown, replayKey, playReplay, stopReplay, replayFrame, replayCamera, replayKeydown, replaySkip, replayButtons });
}
