// shortGame.js: the short-game area beside the range (G walks you over from the mats).
// Walk around freely (W A S D, Shift to run, drag the mouse to look), drop up to five balls anywhere in the area (R),
// step up to the nearest one (F), pick which of the five holes to play to (Tab, or click a flag), chip or putt,
// and collect your balls again (C). On the green the putter is chosen for you; elsewhere in the area the wedges,
// the 8 and 9 irons and the putter can be used. The main range is unchanged: full shots only, from your mat.
// The range is played on one computer, so this is all local: nothing here is sent online.
import * as THREE from 'three';
import { SHORT_GAME, sgDist, inShortGame } from './range.js';
import { Ball } from './render/ball.js';
import { GreenReader } from './render/greenRead.js';
import { fmtDist } from './units.js';
import { settings } from './settings.js';
import * as UI from './ui.js';
import * as SFX from './audio.js';

const WALK = 2.4, RUN = 5.2, MAX_BALLS = 5, REACH = 2.0;
const $ = UI.$;

export function createShortGame(E) {
  const { scene, camera, renderer, game } = E;
  const S = {
    on: false, x: 0, z: 0, heading: 0, walkPhase: 0, moving: false,
    camYaw: 0, camPitch: 0.32, drag: null,
    balls: [], hole: 2, active: -1, backT: 0, readOn: false, infoT: 0,
  };
  const world = () => E.world;
  // ---------- the chosen hole: a ring round the cup in the flag's colour, and a marker over the flag that bobs ----------
  const hl = new THREE.Group(); hl.visible = false; scene.add(hl);
  const hlRing = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
  hlRing.renderOrder = 9; hl.add(hlRing);
  const hlMark = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 12).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff })); hl.add(hlMark);
  const holeOf = () => SHORT_GAME.holes[S.hole];
  function showHole() {
    const h = holeOf(), y = E.visualGround(h.x, h.z);
    hl.position.set(h.x, y, h.z); hlRing.position.y = 0.014; hlRing.material.color.set(h.color); hlMark.material.color.set(h.color);
  }
  function pickHole(i, quiet) {
    S.hole = (i + SHORT_GAME.holes.length) % SHORT_GAME.holes.length; showHole();
    if (game.state === 'address' || game.state === 'aim') { aimAtHole(); E.placeGolfer(); E.refreshHUD(); }
    if (!quiet) { SFX.playClick(); UI.toast(`Hole <b>${holeOf().n}</b>`, 800); }
    refreshInfo(true);
  }
  function aimAtHole() { const h = holeOf(); game.yaw = Math.atan2(h.x - game.pos.x, -(h.z - game.pos.z)); }
  // ---------- green reading on the practice green (G, when you're on or next to it) ----------
  let reader = null;
  function nearGreen() {
    if (game.state === 'address' || game.state === 'aim') return game.lie === 'green' || sgDist(game.pos.x, game.pos.z) < 4;
    return sgDist(S.x, S.z) < 4;
  }
  function updateReader(dt) {
    const show = S.on && S.readOn && settings.greenRead !== 'off' && nearGreen() && !(game.state === 'address' && E.swing.swinging) && game.state !== 'flight';
    if (!show) { if (reader) reader.visible = false; return; }
    if (!reader) reader = new GreenReader(scene, { x: SHORT_GAME.x, z: SHORT_GAME.z, r: Math.max(SHORT_GAME.rx, SHORT_GAME.rz), dist: sgDist }, world(), E.visualGround, 99);
    reader.visible = true;
    // the line of the putt: from the ball you're at (or your nearest ball on the green) to the chosen hole
    const h = holeOf();
    let b = null;
    if (game.state === 'address' || game.state === 'aim') b = { x: game.pos.x, z: game.pos.z };
    else { const n = nearestBall(6); if (n >= 0 && sgDist(S.balls[n].x, S.balls[n].z) < 1) b = S.balls[n]; }
    reader.setLine(b ? b.x : null, b ? b.z : null, h.x, h.z);
    reader.update(dt, camera);
  }
  function toggleReading() {
    if (settings.greenRead === 'off') { UI.toast('Green reading is off in Options', 1400); return; }
    S.readOn = !S.readOn; E.refreshHints();
  }
  // ---------- going over and coming back ----------
  function fade(then) { const f = $('fade'); f.classList.add('on'); setTimeout(() => { then(); f.classList.remove('on'); }, 320); }
  function enter(quiet) { // (quiet: no welcome toast, the tutorial's coach explains)
    fade(() => {
      E.exitAddress();
      S.on = true; game.short = true;
      S.x = SHORT_GAME.start.x; S.z = SHORT_GAME.start.z;
      const h = holeOf(); S.heading = Math.atan2(h.x - S.x, -(h.z - S.z)); S.camYaw = S.heading; S.camPitch = 0.32;
      toWalk(true);
      showHole(); hl.visible = true; for (const b of S.balls) b.mesh.setVisible(!b.holed);
      if (!quiet) UI.toast('The short-game area: <b>R</b> drops a ball, <b>F</b> steps up to it, <b>Tab</b> picks the hole. <b>G</b> takes you back to the mats.', 5200);
    });
  }
  function leave(then) {
    fade(() => {
      S.on = false; game.short = false; S.active = -1; hl.visible = false;
      if (reader) reader.visible = false;
      for (const b of S.balls) b.mesh.setVisible(false);
      E.ball.setVisible(true); E.golfer.root.visible = true;
      then();
    });
  }
  // walking: the engine's ball is hidden (your dropped balls are drawn on their own) and the camera follows you
  function toWalk(snap) {
    if (game.state === 'address') E.exitAddress();
    S.active = -1; game.state = 'walk'; game.overview = false;
    E.ball.setVisible(false); E.aim.hide(); E.aim.clearClubTracer(); E.ballRing.hide(); UI.hideCarryCard(); UI.hidePractice();
    for (const b of S.balls) b.mesh.setVisible(!b.holed);
    E.rig.setMode('follow'); if (snap) E.rig.snap = true;
    UI.updateSwingPanel(null, 'Walk to a ball and press F, or press R to drop one', { live: false, mode: 'behind' });
    E.refreshHints(); refreshInfo(true);
  }
  // after a shot, or F / Esc at the ball: back to walking, standing where you addressed it
  function backToWalk() {
    const g = E.golfer.root.position;
    S.x = g.x; S.z = g.z; S.heading = game.yaw; S.camYaw = game.yaw;
    toWalk(false);
  }
  // ---------- balls ----------
  function nearestBall(within) {
    let best = -1, bd = within;
    S.balls.forEach((b, i) => { if (b.holed) return; const d = Math.hypot(b.x - S.x, b.z - S.z); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function removeBall(i) { const b = S.balls[i]; b.mesh.setVisible(false); b.mesh.dispose && b.mesh.dispose(); S.balls.splice(i, 1); }
  function drop() {
    const fx = Math.sin(S.heading), fz = -Math.cos(S.heading), x = S.x + fx * 0.6, z = S.z + fz * 0.6;
    if (!inShortGame(x, z)) { UI.toast('Drop your balls inside the short-game area', 1400); return; }
    addBall(x, z);
  }
  // a ball at a spot (R drops one in front of you; the tutorial puts one on the green)
  function addBall(x, z) {
    const lie = world().surf(x, z);
    if (S.balls.length >= MAX_BALLS) { removeBall(0); UI.toast('Five balls at most: the oldest one is picked up', 1400); }
    const mesh = new Ball(scene, E.ballStyle());
    const y = E.visualGround(x, z); mesh.set(x, y, z, y); mesh.setVisible(true);
    S.balls.push({ x, z, lie, mesh, holed: false });
    SFX.playLand(lie, 2);
    E.refreshHints(); refreshInfo(true);
  }
  function collect() {
    if (!S.balls.length) { UI.toast('No balls to pick up', 900); return; }
    while (S.balls.length) removeBall(0);
    UI.toast('Balls picked up', 900); E.refreshHints();
  }
  // which clubs can be used here: on the green the putter; elsewhere the wedges, the 8 and 9 irons and the putter
  function allowed(c, lie = game.lie) {
    if (!S.on) return true;
    if (lie === 'green') return !!c.putter;
    return c.putter || c.kind === 'wedge' || c.id === '8i' || c.id === '9i';
  }
  function stepUp() {
    const i = nearestBall(REACH);
    if (i < 0) { UI.toast(S.balls.length ? 'Walk up to one of your balls first' : 'Press <b>R</b> to drop a ball first', 1500); return; }
    const b = S.balls[i]; S.active = i; b.mesh.setVisible(false);
    const h = holeOf(), dist = Math.hypot(h.x - b.x, h.z - b.z);
    // the club: the putter on the green; otherwise the one the engine would pick for the distance, if it's allowed here
    let ci = E.pickClub(dist, b.lie);
    if (!allowed(game.bag[ci], b.lie)) ci = game.bag.findIndex(c => c.id === (dist > 45 ? 'PW' : dist > 22 ? 'SW' : 'LW'));
    if (ci < 0 || !allowed(game.bag[ci], b.lie)) ci = game.bag.findIndex(c => allowed(c, b.lie));
    game.clubIdx = ci;
    game.yaw = Math.atan2(h.x - b.x, -(h.z - b.z));
    E.placeBall(b.x, b.z, b.lie, { snap: false });
    E.enterAddress(true);
  }
  // the engine says the shot has finished rolling
  function onShotEnd(res) {
    const b = S.balls[S.active];
    if (b) {
      b.x = res.end.x; b.z = res.end.z; b.lie = world().surf(b.x, b.z);
      const y = E.visualGround(b.x, b.z); b.mesh.set(b.x, y, b.z, y);
      if (res.holed) {
        b.holed = true;
        const c = E.club(), chip = !c.putter;
        const n = SHORT_GAME.holes.reduce((a, h) => (Math.hypot(h.x - b.x, h.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z) ? h : a)).n;
        if (chip) SFX.playCheer(0.8);
        UI.toast(chip ? `<b>Chip-in!</b> Into hole ${n}.` : `In the hole! (hole ${n})`, 1800);
      }
    }
    S.backT = res.holed ? 2.4 : 1.6;
    E.refreshHints();
  }
  // ---------- each frame ----------
  function walkFrame(dt) {
    const K = E.keys;
    let fx = 0, fz = 0;
    const f = { x: Math.sin(S.camYaw), z: -Math.cos(S.camYaw) }, r = { x: -f.z, z: f.x };
    if (K.w || K.ArrowUp) { fx += f.x; fz += f.z; } if (K.s || K.ArrowDown) { fx -= f.x; fz -= f.z; }
    if (K.d || K.ArrowRight) { fx += r.x; fz += r.z; } if (K.a || K.ArrowLeft) { fx -= r.x; fz -= r.z; }
    const l = Math.hypot(fx, fz), run = K.Shift || K.shift;
    S.moving = l > 0;
    if (l > 0) {
      const sp = (run ? RUN : WALK) * dt, nx = S.x + fx / l * sp, nz = S.z + fz / l * sp, A = SHORT_GAME.area;
      if (nx > A.x1 - 4 && nx < A.x2 + 4 && nz > A.z1 - 4 && nz < A.z2 + 4) { S.x = nx; S.z = nz; }
      else if (!S.edgeT || performance.now() - S.edgeT > 2500) { S.edgeT = performance.now(); UI.toast('That is the edge of the short-game area. <b>G</b> takes you back to the mats.', 1600); }
      const want = Math.atan2(fx, -fz); let dh = want - S.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); S.heading += dh * Math.min(1, dt * 10);
      const before = Math.floor(S.walkPhase / Math.PI);
      S.walkPhase += sp * (run ? 2.0 : 3.4);
      if (Math.floor(S.walkPhase / Math.PI) !== before) SFX.playStep(world().surf(S.x, S.z), run);
    }
    const g = E.golfer;
    g.root.visible = true;
    g.root.position.set(S.x, E.visualGround(S.x, S.z), S.z); g.root.rotation.set(0, Math.PI / 2 - S.heading, 0);
    if (S.moving) g.poseWalk(S.walkPhase, run ? 1 : 0.45); else g.poseStand(0);
    // the hint for F comes and goes as you reach a ball
    const near = nearestBall(REACH) >= 0, ng = nearGreen();
    if (near !== S.wasNear || ng !== S.wasNearGreen) { S.wasNear = near; S.wasNearGreen = ng; E.refreshHints(); }
  }
  function frame(dt, time) {
    if (!S.on) return;
    for (const b of S.balls) if (!b.holed || b === S.balls[S.active]) b.mesh.update(camera);
    hlMark.position.set(0, 1.42 + Math.sin(time * 3) * 0.06, 0); hlRing.material.opacity = 0.6 + 0.3 * Math.sin(time * 4);
    if (game.state === 'walk') walkFrame(dt);
    if (game.state === 'aim') backToWalk(); // stepping back from the ball (F, Esc, wheel) takes you straight back to walking
    if (game.state === 'rest' && S.backT > 0) {
      S.backT -= dt;
      if (S.backT <= 0) {
        // a holed ball is taken out of the cup: it's gone
        if (S.balls[S.active] && S.balls[S.active].holed) removeBall(S.active);
        backToWalk();
      }
    }
    updateReader(dt);
    S.infoT -= dt; if (S.infoT <= 0) refreshInfo();
  }
  // walking: the camera follows from behind (drag the mouse to look around)
  function cameraFrame(dt) {
    if (!S.on || game.state !== 'walk') return false;
    const f = { x: Math.sin(S.camYaw), z: -Math.cos(S.camYaw) }, dist = 4.6, ty = E.visualGround(S.x, S.z);
    const pos = new THREE.Vector3(S.x - f.x * dist * Math.cos(S.camPitch), 0, S.z - f.z * dist * Math.cos(S.camPitch));
    pos.y = Math.max(ty + 1.2 + Math.sin(S.camPitch) * dist, E.visualGround(pos.x, pos.z) + 0.8);
    const look = new THREE.Vector3(S.x + f.x * 3, ty + 1.1, S.z + f.z * 3);
    if (E.rig.mode !== 'follow') E.rig.setMode('follow');
    E.rig.update(dt, { world: { height: E.visualGround }, follow: { pos, look, k: 7 }, time: 0 });
    return true;
  }
  // ---------- HUD ----------
  function refreshInfo(now) {
    if (!S.on) return;
    S.infoT = 0.2;
    const h = holeOf(), at = game.state === 'address' || game.state === 'aim' || game.state === 'flight' || game.state === 'rest';
    const p = at ? (game.state === 'flight' || game.state === 'rest' ? E.ball.pos : game.pos) : { x: S.x, z: S.z };
    const d = Math.hypot(h.x - p.x, h.z - p.z);
    const balls = S.balls.filter(b => !b.holed).length;
    const html = `<div class="t">Short-game area &middot; Hole ${h.n} &middot; ${fmtDist(d)}</div>
      <span class="dot" style="background:#${h.color.toString(16).padStart(6, '0')}"></span> <b>${UI.esc(settings.name)}</b> &middot; ${balls} ball${balls === 1 ? '' : 's'} down (5 at most)<br>
      ${at ? 'From your ball' : 'From where you stand'} to hole ${h.n}`;
    if (html !== S.lastInfo || now) { S.lastInfo = html; $('info').innerHTML = html; }
  }
  function hints() {
    if (!S.on) return false;
    const st = game.state, gKey = nearGreen() && settings.greenRead !== 'off' ? ['G', S.readOn ? 'Hide slopes' : 'Show slopes'] : ['G', 'Back to the mats'];
    if (st === 'walk') {
      UI.setHints([['W A S D', ' Walk'], ['Shift', 'Run'], ['R', 'Drop a ball'], ...(nearestBall(REACH) >= 0 ? [['F', 'Step up to the ball']] : []), ['Tab', 'Next hole'], ['C', 'Collect balls'], gKey, ['Drag', ' Look']]);
      return true;
    }
    if (st === 'rest') { UI.setHints([['F', 'Back to walking'], gKey]); return true; }
    if (st === 'flight') { UI.setHints([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], ['F', 'Back to walking']]); return true; }
    return false; // at the ball: the engine's hints (plus Tab and G, handled below)
  }
  // ---------- input ----------
  function keydown(e, k) {
    if (!S.on) return false;
    const st = game.state;
    if (k === 'tab') { e.preventDefault(); if (!(st === 'address' && E.swing.swinging)) pickHole(S.hole + 1); return true; }
    if (k === 'g') { if (nearGreen() && settings.greenRead !== 'off') toggleReading(); else E.toMats(); return true; }
    if (st === 'walk') {
      if (k === 'r') { drop(); return true; }
      if (k === 'f') { stepUp(); return true; }
      if (k === 'c') { collect(); return true; }
      return ['w', 'a', 's', 'd', 'q', 'e', 'v', ' '].includes(k);
    }
    if ((st === 'rest' || st === 'flight') && k === 'f') { if (st === 'flight') E.finishShotIfNeeded(); S.backT = 0.0001; if (st === 'flight') S.backT = 0.0001; return true; }
    if (k === 'r' || k === 'c') return true;
    return false;
  }
  // drag to look around while walking; a click (no drag) on a flag picks that hole
  renderer.domElement.addEventListener('mousedown', e => { if (S.on && game.state === 'walk' && e.button === 0 && !UI.ovOpen()) S.drag = { x: e.clientX, y: e.clientY, moved: 0 }; });
  window.addEventListener('mousemove', e => {
    if (!S.drag) return;
    S.drag.moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    S.camYaw += (e.movementX || 0) * 0.0045; S.camPitch = Math.max(-0.1, Math.min(1.1, S.camPitch + (e.movementY || 0) * 0.003));
  });
  window.addEventListener('mouseup', e => {
    const d = S.drag; S.drag = null;
    if (!d || d.moved > 6 || !S.on) return;
    clickFlag(e.clientX, e.clientY);
  });
  // a click on (or near) a flag, or the cup under it, picks that hole: works while walking and at the ball
  function clickFlag(cx, cy) {
    const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3();
    let best = -1, bd = 46;
    SHORT_GAME.holes.forEach((h, i) => {
      const y = E.visualGround(h.x, h.z);
      for (const up of [0.2, 0.7, 1.15]) {
        v.set(h.x, y + up, h.z).project(camera); if (v.z > 1) continue;
        const sx = (v.x + 1) / 2 * r.width + r.left, sy = (1 - v.y) / 2 * r.height + r.top, d = Math.hypot(cx - sx, cy - sy);
        if (d < bd) { bd = d; best = i; }
      }
    });
    if (best >= 0) { pickHole(best); return true; }
    return false;
  }
  function mousedownAtBall(e) { // in the behind view a click on a flag picks the hole (the engine handles clicks on the ball)
    return S.on && e.button === 0 && clickFlag(e.clientX, e.clientY);
  }

  // straight off (a new range session, or a round starting): no fade, balls picked up
  function reset() {
    S.on = false; game.short = false; S.active = -1; hl.visible = false; S.readOn = false;
    if (reader) reader.visible = false;
    while (S.balls.length) removeBall(0);
  }

  return {
    reset,
    get on() { return S.on; }, get state() { return S },
    enter, leave, frame, camera: cameraFrame, hints, keydown, allowed, onShotEnd, mousedownAtBall, refreshInfo,
    holeTarget() { const h = holeOf(); return { x: h.x, z: h.z }; },
    pickHole, addBall,
    get readOn() { return S.readOn; },
  };
}
