// main.js: starts the game, runs the shot engine (aim, address, swing, flight) shared by the
// driving range and the course, and runs the driving range. The course round is in course/play.js.
import * as PR from './profiles.js';
import * as ACH from './achievements.js';
import * as CM from './render/clubModels.js';
import { openLocker, lockerRender } from './lockerRoom.js';
import { resolveLook } from './cosmetics.js';
import { setFavicon } from './render/logo.js';
import { DrunkFx } from './render/drunkFx.js';
import * as THREE from 'three';
import { settings, setSetting, onSettingsChange } from './settings.js';
import { carryAt, lieFactor, simulateShot, samplePath, mulberry32, SURF, PUTT_MAX, clubById, CUP_R, altitudeCarry } from './physics.js';
import { getBag } from './bag.js';
import { fmtDist, fmtShort, toUnits } from './units.js';
import { buildRangeWorld, bayX, MY_BAY, TARGETS, BOARD_YARDS, BOARD_METRES } from './range.js';
import { createWorld, applyQuality, updateWorld, buildHorizon, autoQuality, setSceneTheme } from './render/scene.js';
import { buildTerrain } from './render/terrainMesh.js';
import { GrassField } from './render/grass.js';
import { buildVegetation } from './render/vegetation.js';
import { buildRangeProps } from './render/rangeProps.js';
import { Ball, Tracer, Effects } from './render/ball.js';
import { AimOverlay } from './render/aim.js';
import { Golfer } from './golfer.js';
import { SwingInput } from './swing.js';
import { CameraRig } from './camera.js';
import * as UI from './ui.js';
import * as SFX from './audio.js';
import { M_TO_YD } from './units.js';
import { createCourse } from './course/play.js';
import { clubColor } from './clubColors.js';
import { createLobby } from './net/lobby.js';
import { createShortGame } from './shortGame.js';
import { swingTimeline } from './replay.js';
import { createTutorial } from './tutorialUI.js';
import * as TUT from './tutorial.js';

const $ = UI.$;
const MAT_TOP = 0.095;
const MAT_BALL = { x: bayX(MY_BAY) + 0.42, z: -0.35 }; // where the ball sits on your mat

// ---------- build the world ----------
const W = createWorld($('game'), settings.quality);
CM.setEnvironment(W.renderer, W.sky); // reflections for the shiny clubs, made once from the sky
setFavicon();
const { scene, camera, renderer } = W;
const rangeWorld = buildRangeWorld();
let world = rangeWorld;   // the world being played: the range, or the current hole
// the hitting mats sit on a deck: stand and tee up on top of it
const groundAt = (x, z) => (world.surf(x, z) === 'mat' ? MAT_TOP : world.height(x, z));
// the ground as drawn: never below the visible terrain mesh (see terrainMesh.js meshHeight)
const visualGround = (x, z) => Math.max(groundAt(x, z), world.meshHeight ? world.meshHeight(x, z) : -1e9);
const visualLift = (x, z) => Math.max(0, visualGround(x, z) - groundAt(x, z));
const groundWorld = { height: visualGround };

// everything that belongs to the range lives under one group, hidden while a round is played
const rangeRoot = new THREE.Group(); scene.add(rangeRoot);
buildHorizon(rangeRoot, { x: 0, z: -150 });
{ const t = buildTerrain(rangeWorld, { step: settings.quality === 'low' ? 1.5 : 1.0 }); rangeRoot.add(t); rangeWorld.meshHeight = t.userData.meshHeight; }
buildVegetation(rangeRoot, rangeWorld.scenery, rangeWorld);
const props = buildRangeProps(rangeRoot, rangeWorld, settings.units);
const grass = new GrassField(rangeRoot, rangeWorld, W.quality);
const rangeGolfer = new Golfer({ look: resolveLook({ color: settings.color, look: settings.look }) });
rangeGolfer.setHanded(settings.handed);
scene.add(rangeGolfer.root);
const rangeBall = new Ball(scene);
// the golfer and ball being played: on the course these switch with each player's turn
let golfer = rangeGolfer, ball = rangeBall;
const effects = new Effects(scene);
const aim = new AimOverlay(scene);
const rig = new CameraRig(camera);
// A ring round the ball at address: faint while you practise, solid red when the swing is live
const ballRing = (() => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.062, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
  m.renderOrder = 9; m.visible = false; scene.add(m);
  return {
    update(p, live, click) {
      m.visible = !click || live; m.position.set(p.x, p.y + 0.004, p.z);
      m.material.color.set(live ? 0xe8412c : 0xffffff); m.material.opacity = live ? 0.95 : 0.35;
      const k = live ? 1 + 0.08 * Math.sin(performance.now() / 90) : 1; m.scale.set(k, 1, k);
    },
    hide() { m.visible = false; },
  };
})();
const tracers = [];

// balls from earlier shots stay where they stopped
const oldBalls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }), 40);
oldBalls.count = 0; oldBalls.frustumCulled = false; rangeRoot.add(oldBalls);
let oldBallIdx = 0;
function addOldBall(p, clubId) {
  const m = new THREE.Matrix4().makeTranslation(p.x, p.y + 0.03, p.z);
  oldBalls.setColorAt(oldBallIdx % 40, new THREE.Color(clubColor(clubId))); oldBalls.instanceColor.needsUpdate = true;
  oldBalls.setMatrixAt(oldBallIdx % 40, m); oldBallIdx++;
  oldBalls.count = Math.min(40, oldBallIdx); oldBalls.instanceMatrix.needsUpdate = true;
}

// ---------- game state ----------
const game = {
  state: 'menu', // menu | aim (behind view) | address (at the ball, swinging) | flight | rest
  bag: getBag(), clubIdx: 0, yaw: 0, lie: 'mat',
  pos: new THREE.Vector3(), teed: false,
  wind: { x: 0, z: 0 },
  res: null, t: 0, fast: false, evIdx: 0, landed: false, restT: 0, followT: 0, followA: 0, topA: 0,
  shots: [], last: null, overview: false,
  mode: 'range', handed: settings.handed, color: settings.color,
  spin: 0, // -1 topspin .. +1 backspin, set with Q / E at the ball (Q more backspin, E more topspin)
};
window.__game = game; // handy for debugging in the browser console
window.__dbg = { golfer: null, rig: null };

function club() { return game.bag[Math.min(game.clubIdx, game.bag.length - 1)]; }
function isPutt() { return !!club().putter; }

function newWind() {
  if (!settings.wind) { game.wind = { x: 0, z: 0 }; }
  else { const s = Math.random() * 4.5, a = Math.random() * Math.PI * 2; game.wind = { x: Math.sin(a) * s, z: -Math.cos(a) * s }; }
  setWind(game.wind);
}
// a wind of its own (the tutorial's headwind): the grass and the sound follow it
function setWind(w) {
  game.wind = { x: w.x, z: w.z };
  grass.setWind(game.wind.x, game.wind.z);
  SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z));
}

// The point being played to: the cup on the course, the nearest target flag on the range
function targetPoint() {
  if (game.mode === 'course') return { x: world.cupX, z: world.cupZ, dist: Math.hypot(world.cupX - game.pos.x, world.cupZ - game.pos.z) };
  if (game.short) { const h = sg.holeTarget(); return { x: h.x, z: h.z, dist: Math.hypot(h.x - game.pos.x, h.z - game.pos.z) }; }
  const t = nearestTarget(); return t ? { x: t.t.flagX, z: t.t.flagZ, dist: t.dist } : { x: game.pos.x, z: game.pos.z - 100, dist: 100 };
}

function pickClub(dist, lie) {
  const bag = game.bag, pi = bag.findIndex(c => c.putter);
  if (lie === 'green' || (dist < 14 && ['fairway', 'fringe', 'tee', 'mat'].includes(lie))) return pi;
  for (let i = bag.length - 2; i >= 0; i--) { const c = bag[i]; if (carryAt(c, 1) * lieFactor(lie, c) >= dist * 0.97) return i; }
  return 0;
}

// The target flag nearest the aim line, for the info panel
function aimTarget() {
  const near = nearestTarget();
  if (near && near.dist < 40) return near;
  const fx = Math.sin(game.yaw), fz = -Math.cos(game.yaw);
  let best = null, bs = 1e9;
  for (const t of TARGETS) {
    const dx = t.flagX - game.pos.x, dz = t.flagZ - game.pos.z, along = dx * fx + dz * fz;
    if (along < 5) continue;
    const side = Math.abs(dx * fz - dz * fx), score = side / along;
    if (score < bs) { bs = score; best = { t, dist: Math.hypot(dx, dz) }; }
  }
  return bs < 0.25 ? best : null;
}

// ---------- ball placement ----------
function placeBall(x, z, lie, opts = {}) {
  game.lie = lie;
  const gy = lie === 'mat' ? MAT_TOP : world.height(x, z);
  game.pos.set(x, gy, z);
  game.teed = isTeed();
  { const vy = gy + visualLift(x, z); ball.set(x, vy, z, vy); } ball.teed = game.teed; ball.setVisible(true);
  golfer.root.visible = true;
  game.state = 'aim'; game.overview = false;
  rig.setMode('address'); rig.zoomTarget = 0; if (opts.snap) rig.snap = true;
  aim.clearClubTracer();
  placeGolfer();
  pathKey = '';
  refreshHUD();
}
// F after a shot: a new ball on your mat, and straight back to the ball (every range shot is hit from the mat)
function nextBall(gesture) {
  if (game.res && (game.state === 'flight' || game.state === 'rest')) finishShotIfNeeded();
  if (game.short) return; // the short-game area: walk to a ball (see shortGame.js)
  if (club().putter) game.clubIdx = Math.max(0, game.bag.findIndex(c => c.id === (game.lastFull || '7i')));
  placeBall(MAT_BALL.x, MAT_BALL.z, 'mat', { snap: false });
  UI.hideCarryCard();
  enterAddress(gesture);
}
// ---------- the short-game area (range only, see shortGame.js): G walks you over, G again walks you back to the mats ----------
function toShortGame(quiet) {
  if (game.mode !== 'range' || game.state === 'menu' || swing.swinging || game.short) return;
  if (game.res && (game.state === 'flight' || game.state === 'rest')) finishShotIfNeeded();
  UI.hideCarryCard();
  sg.enter(quiet);
}
function toMats(quiet) {
  if (!game.short || swing.swinging) return;
  if (game.res && game.state === 'flight') finishShotIfNeeded();
  sg.leave(() => {
    game.clubIdx = Math.max(0, game.bag.findIndex(c => c.id === (game.lastFull || '7i')));
    game.yaw = 0; placeBall(MAT_BALL.x, MAT_BALL.z, 'mat', { snap: true });
    UI.hideCarryCard();
    if (quiet !== true) UI.toast('Back on the mats: full swings only.', 2200);
  });
}
// woods are teed up on the mat; on a tee box every club but the putter is
function isTeed() { return (game.lie === 'mat' && club().kind === 'wood') || (game.lie === 'tee' && !club().putter); }
function nearestTarget() {
  let best = null;
  for (const t of TARGETS) { const d = Math.hypot(t.flagX - game.pos.x, t.flagZ - game.pos.z); if (!best || d < best.dist) best = { t, dist: d }; }
  return best;
}
function placeGolfer() {
  golfer.setClub(club());
  golfer.setHanded(game.handed);
  golfer.place(game.pos, game.yaw, game.lie === 'mat' ? MAT_TOP : visualGround(game.pos.x, game.pos.z));
  golfer.pose(0);
}

// ---------- club and aim ----------
function setClub(i) {
  if (!(game.state === 'aim' || game.state === 'address') || swing.swinging) return;
  i = Math.max(0, Math.min(game.bag.length - 1, i));
  if (game.mode === 'range') {
    if (game.short) { // the short-game area: only the clubs allowed here (on the green, just the putter)
      const dir = i >= game.clubIdx ? 1 : -1;
      while (i >= 0 && i < game.bag.length && !sg.allowed(game.bag[i])) i += dir;
      if (i < 0 || i >= game.bag.length) return;
    } else if (game.bag[i].putter) i = i > game.clubIdx ? game.clubIdx : Math.max(0, i - 1); // never the putter on the mats
  }
  game.clubIdx = i;
  game.teed = isTeed(); ball.teed = game.teed;
  placeGolfer(); pathKey = '';
  refreshHUD(); SFX.playClick();
}

// ---------- the swing ----------
const swing = new SwingInput(renderer.domElement, {
  mode: () => settings.swingInput,
  sens: () => settings.swingSens,
  isPutt: () => isPutt(),
  style: () => settings.swingStyle,
  handed: () => game.handed,
  onUpdate: s => swingUpdate(s),
  onStrike: r => strike(r),
  onPractice: r => practice(r),
  onCancel: () => { if (game.state === 'address') UI.toast('Button released: no shot', 900); },
  onLockChange: () => refreshHints(),
  onLockLost: () => { if (game.state === 'address') exitAddress(); },  // Esc frees the mouse and steps back
  onLockError: () => {
    if (!game.lockWarned) UI.toast('This browser would not lock the mouse, so swing by <b>holding the button and dragging</b>.', 4200);
    game.lockWarned = true; refreshHints();
  },
});
let lastPhase = 'idle';
function swingUpdate(s) {
  if (game.state !== 'address') return;
  if (s.phase === 'back' && lastPhase !== 'back' && lastPhase !== 'down') { aim.clearClubTracer(); UI.hidePractice(); }
  lastPhase = s.phase;
  const swinging = s.phase === 'back' || s.phase === 'down';
  UI.updateSwingPanel(swinging ? s : null, swinging ? swingEstimate(s) : swingIdleText(), { live: swing.live, mode: inputMode() });
}
// which way the mouse is working right now: live (pointer locked), waiting for a click to lock, or click-and-drag
function inputMode() { return swing.clickMode ? 'click' : swing.locked ? 'live' : 'waiting'; }

// ---------- stepping up to the ball ----------
function enterAddress(gesture) {
  if (game.state !== 'aim' || UI.ovOpen()) return;
  game.state = 'address'; game.overview = false;
  rig.setMode('address'); rig.zoomTarget = 1;
  aim.clearClubTracer(); UI.hidePractice(); lastPhase = 'idle';
  swing.enable(gesture);
  if (!game.addressHelped && settings.swingInput === 'live') {
    game.addressHelped = true;
    UI.toast('Move the mouse to move the club: a <b>practice swing</b>. <b>Hold the left button</b> and swing to hit it for real.', 5200);
  }
  refreshHUD();
}
function exitAddress() {
  if (game.state !== 'address') return;
  swing.disable();
  game.state = 'aim'; rig.zoomTarget = 0;
  golfer.pose(0); smoothAlpha = 0; ballRing.hide();
  aim.clearClubTracer(); UI.hidePractice();
  refreshHUD();
}

// A practice swing: show what it would have done, without hitting the ball
function practice(r) {
  const c = club();
  const start = { x: game.pos.x, y: game.pos.y + (game.teed ? 0.025 : 0), z: game.pos.z };
  r.spin = c.putter ? 0 : game.spin;
  const res = simulateShot(world, start, c, r, game.yaw, game.lie, { x: 0, z: 0 }, mulberry32(7));
  const fx = Math.sin(game.yaw), fz = -Math.cos(game.yaw);
  const L = res.land || res.end, side = (L.x - start.x) * -fz + (L.z - start.z) * fx;
  const face = Math.abs(r.acc) < 0.1 ? 'square face' : r.acc < 0 ? (r.acc < -0.5 ? 'face very closed (hook)' : 'face closed (draw)') : (r.acc > 0.5 ? 'face very open (slice)' : 'face open (fade)');
  const tempo = r.tempo > 6 ? 'rushed' : r.tempo >= 1.2 && r.tempo <= 4 ? 'smooth' : r.tempo < 1.2 ? 'slow down' : 'a bit quick';
  const dist = c.putter ? `would have rolled about <b>${fmtDist(res.total, { round: true })}</b>`
    : `would have carried about <b>${fmtDist(res.carry, { round: true })}</b>${Math.abs(side) >= 2 ? `, ${fmtDist(Math.abs(side), { round: true })} ${side < 0 ? 'left' : 'right'}` : ''}`;
  tut.onPractice(r.raw);
  UI.showPractice(`<b>Practice swing</b> &middot; ${Math.round(r.raw * 100)}%${r.over ? ' (overswing)' : ''} &middot; tempo ${r.tempo.toFixed(1)}:1, ${tempo} &middot; ${face}<br>${dist}`);
  SFX.playWhoosh(r.power);
}
function swingEstimate(s) {
  if (!s) return '';
  const c = club(), p = Math.min(1, s.raw || 0);
  return c.putter ? `rolls ${fmtDist(p * PUTT_MAX)} on the flat` : `carry about ${fmtDist(carryAt(c, p) * lieFactor(game.lie, c), { round: true })}`;
}

function strike(r) {
  if (game.state !== 'address') return;
  swing.suspend();
  ballRing.hide(); UI.hidePractice();
  const c = club();
  const start = { x: game.pos.x, y: game.pos.y + (game.teed ? 0.025 : 0), z: game.pos.z };
  const seed = (Math.random() * 2 ** 31) | 0;
  r.spin = c.putter ? 0 : game.spin;
  if (game.mode === 'course' && course.charged()) r.charged = true; // VOLT (physics decides whether this shot is one it applies to)
  game.res = simulateShot(world, start, c, r, game.yaw, game.lie, game.wind, mulberry32(seed));
  if (game.res.charged) SFX.playZap();
  game.res.seed = seed; game.res.swing = r;
  game.res.swingTL = swingTimeline(game.swingPts, performance.now() / 1000); game.swingPts = []; // for replays (sent with the shot)
  game.res.spin = r.spin;
  if (game.mode === 'course') course.onStrike(game.res);
  startFlight(game.res);
}
// Plays a shot that has already been worked out: one just hit here, or one sent by another player online
function startFlight(res) {
  const r = res.swing, ci = game.bag.findIndex(x => x.id === res.club);
  if (ci >= 0) game.clubIdx = ci;
  const c = ci >= 0 ? game.bag[ci] : clubById(res.club);
  game.res = res; game.pos.set(res.start.x, res.start.y, res.start.z); game.cupDrop = null;
  if (game.state === 'address') { swing.suspend(); ballRing.hide(); UI.hidePractice(); }
  game.t = 0; game.fast = false; game.evIdx = 0; game.landed = false; game.restT = 0;
  game.followT = 0; game.followA = c.putter ? -Math.max(0.2, smoothAlpha * 1.05) : -(1.6 + 1.0 * Math.min(1, r.power + 0.1));
  game.state = 'flight';
  if (!c.putter) game.lastFull = c.id;
  SFX.playStrike(c.kind, r.power);
  // tracer for this shot, in the player's colour
  const tc = game.trail || game.color, tr = new Tracer(scene, tc === '#ffffff' ? '#ffe066' : tc, { glow: game.mode === 'course' && !!game.tvGlow && !c.putter }); // the trail: the player's colour, or one picked in the Locker room
  tracers.push(tr); while (tracers.length > 3) tracers.shift().dispose();
  game.tracer = tr;
  aim.hide();
  // if zoomed in, watch the ball leave from the close-up for a moment before following it
  game.camDelay = rig.zoom > 0.3 ? 0.6 : 0;
  if (!game.camDelay) { rig.setMode(settings.followBall ? 'flight' : 'address'); rig.zoomTarget = 0; }
  rig.landCam = null;
  UI.updateSwingPanel(null, '', { live: false, mode: 'flight' });
  UI.showCarryCard({ carry: null, apex: null, total: null, side: null, sub: `${c.name}${r.over ? ' · overswing' : ''}${tempoNote(r)}${r.spin > 0 ? ' · backspin' : r.spin < 0 ? ' · topspin' : ''}`, putt: c.putter });
  setSpin(0);
  refreshHints();
}
function tempoNote(r) {
  if (club().putter) return '';
  if (r.tempo > 6) return ' · rushed tempo';
  if (r.tempo >= 1.2 && r.tempo <= 4) return ' · smooth tempo';
  return '';
}

function sideOf(p) { // signed distance right of the aim line from where the shot was played
  const r = game.res, fx = Math.sin(r.yaw), fz = -Math.cos(r.yaw);
  const dx = p.x - r.start.x, dz = p.z - r.start.z;
  return { along: dx * fx + dz * fz, side: dx * -fz + dz * fx };
}

function updateFlight(dt) {
  const r = game.res;
  game.t = Math.min(r.duration, game.t + dt * (game.fast ? 5 : 1));
  const p = samplePath(r, game.t);
  { const lift = visualLift(p[0], p[2]), g = groundAt(p[0], p[2]); ball.set(p[0], p[1] + lift * Math.max(0, 1 - (p[1] - g) / 0.3), p[2], g + lift); }
  if ((world.cupX !== undefined || world.cups) && p[1] - groundAt(p[0], p[2]) < 0.02) { // rolling over a hole: it dips into the edge
    const c = nearestCup(p[0], p[2]), d = Math.hypot(p[0] - c.x, p[2] - c.z);
    if (d < CUP_R) ball.sink = 0.018 * (1 - d / CUP_R);
  }
  if (ball.teed) ball.teed = false;
  game.tracer.push(p[0], p[1], p[2]);
  // events up to now: landings, trees, splash
  while (game.evIdx < r.events.length && r.events[game.evIdx][0] <= game.t) {
    const [, name, surf, speed] = r.events[game.evIdx++];
    const q = samplePath(r, r.events[game.evIdx - 1][0]);
    if (name === 'land') { if (speed > 3) effects.puff(q[0], q[1], q[2], surf, Math.min(1.5, speed / 15)); SFX.playLand(surf, speed); }
    if (name === 'splash') { effects.puff(q[0], q[1], q[2], 'water', 1); SFX.playSplash(); }
    if (name === 'tree') SFX.playTree();
    if (name === 'person') { SFX.playOuch(); if (game.mode === 'course') course.personHit(); } // Tour: a ball hit a spectator
    if (name === 'holed') game.cupDrop = makeCupDrop(game.res); // the ball drops in (see below); the sound plays when it hits the bottom
    if (!game.landed && (name === 'land' || name === 'splash')) {
      game.landed = true;
      UI.updateCarryCard({ carry: r.carry, apex: r.apex, total: null, side: r.land ? sideOf(r.land).side : null, sub: $('ccSub').textContent, putt: !!club().putter });
    }
  }
  if (game.t >= r.duration) endShot();
}

// ---------- the ball dropping into the cup ----------
// The physics just says "holed"; this shows it: the ball keeps its direction, tips over the edge,
// falls to the bottom with gravity and rattles once or twice. A fast ball hits the far side of the
// liner first; one holed from the air drops straight in.
const CUP_DEPTH = 0.1;
// the hole nearest a point: the course has one, the range's short-game green five
function nearestCup(x, z) {
  if (!world.cups) return { x: world.cupX, z: world.cupZ };
  let best = world.cups[0]; for (const c of world.cups) if (Math.hypot(c.x - x, c.z - z) < Math.hypot(best.x - x, best.z - z)) best = c;
  return best;
}
function makeCupDrop(res) {
  const cup = nearestCup(res.end.x, res.end.z), cx = cup.x, cz = cup.z, S = res.samples;
  let i = S.length - 1;
  while (i > 0 && Math.hypot(S[i][1] - cx, S[i][3] - cz) < CUP_R * 0.6) i--;      // where it came in from
  const a = S[i], b = S[Math.max(0, i - 3)];
  const dt = Math.max(1e-3, a[0] - b[0]);
  let dx = a[1] - b[1], dz = a[3] - b[3]; const sp = Math.hypot(dx, dz) / dt; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const air = a[2] - groundAt(a[1], a[3]) > 0.05;
  const fast = !air && sp > 0.8;
  const ground = visualGround(cx, cz);
  const rest = { x: cx + dx * 0.012 + (Math.random() - 0.5) * 0.01, z: cz + dz * 0.012 + (Math.random() - 0.5) * 0.01 };
  return { cx, cz, ground, from: { x: a[1], y: a[2], z: a[3] }, dx, dz, fast, air, rest, sounded: false };
}
function cupDropFrame(c, t) {
  const R = CUP_R - 0.0214, T1 = c.fast ? 0.12 : 0, T2 = T1 + 0.25;
  let x, z, sink, y = c.ground;
  if (t < T1) { // a fast ball runs across and hits the far side of the liner
    const k = t / T1; x = c.cx + c.dx * R * (2 * k - 1); z = c.cz + c.dz * R * (2 * k - 1); sink = 0.015 * k;
  } else if (t < T2) { // falls to the bottom with gravity
    const k = (t - T1) / 0.25, s = k * k;
    const sx = c.fast ? c.cx + c.dx * R : c.from.x, sz = c.fast ? c.cz + c.dz * R : c.from.z;
    x = sx + (c.rest.x - sx) * k; z = sz + (c.rest.z - sz) * k;
    if (c.air) { y = c.from.y + (c.ground - c.from.y) * Math.min(1, s * 1.4); sink = CUP_DEPTH * Math.max(0, (s - 0.3) / 0.7); } else sink = CUP_DEPTH * s;
  } else { // a rattle or two on the bottom
    const u = t - T2, hop = u < 0.09 ? Math.sin(u / 0.09 * Math.PI) * 0.012 : u < 0.15 ? Math.sin((u - 0.09) / 0.06 * Math.PI) * 0.004 : 0;
    x = c.rest.x; z = c.rest.z; sink = CUP_DEPTH - hop;
    if (!c.sounded) { c.sounded = true; SFX.playCup(); }
  }
  ball.set(x, y, z, c.ground); ball.sink = Math.max(0, sink - 0.002);
}

function endShot() {
  const r = game.res, c = club();
  game.state = 'rest'; game.restT = 0;
  game.tracer.finish();
  const fin = sideOf(r.end), land = r.land ? sideOf(r.land) : fin;
  const surfName = r.water ? 'Water' : SURF[r.surf] ? SURF[r.surf].name : r.surf;
  const tree = r.treeHits ? ' · hit a tree!' : '';
  UI.updateCarryCard({
    carry: c.putter ? r.total : r.carry, apex: c.putter ? null : r.apex, total: r.total, side: c.putter ? fin.side : land.side,
    sub: `${c.name} · finished on ${surfName}${tree}${r.holed ? ' · IN THE HOLE!' : ''}${spinNote(r, land, fin)}`, putt: !!c.putter,
  });
  if (game.mode === 'course') { course.onShotEnd(r); refreshHints(); return; }
  if (game.short) { const h = sg.holeTarget(); tut.onShot({ carry: r.carry, land: r.land || r.end, putter: !!c.putter, spin: r.spin, holed: !!r.holed, toHole: Math.hypot(r.end.x - h.x, r.end.z - h.z) }); sg.onShotEnd(r); return; }
  tut.onShot({ carry: r.carry, land: r.land || r.end, putter: !!c.putter, spin: r.spin, holed: !!r.holed, toHole: Infinity });
  if (!tut.active) { const p = PR.ensureProfile(settings.name, { color: settings.color }); if (p) for (const id of ACH.rangeBall(p.id)) UI.achievementBanner(ACH.byId(id)); } // Range Rat counts real range balls (not the tutorial's)
  if (!c.putter) {
    game.shots.push({ carry: Math.max(0, land.along), side: land.side, total: Math.max(0, fin.along), tside: fin.side, color: clubColor(c.id), club: c.id });
    if (game.shots.length > 10) game.shots.shift();
    drawDispersion();
  }
  game.last = { x: r.end.x, z: r.end.z };
  if (!r.water) addOldBall(r.end, c.id);
  refreshHints();
}
// What the spin did after landing, for the carry card: "Backspin: pulled back 3 m"
function spinNote(r, land, fin) {
  if (!r.land || r.water || r.holed || clubById(r.club).putter) return '';
  const after = fin.along - land.along;
  if (r.spin > 0 && after < -0.4) return ` · Backspin: pulled back ${fmtDist(-after, { round: true })}`;
  if (r.spin > 0 && after < 1.5) return ' · Backspin: checked up';
  if (r.spin < 0) return ` · Topspin: ran on ${fmtDist(Math.max(0, after), { round: true })}`;
  return '';
}
function finishShotIfNeeded() {
  if (game.state === 'flight') { game.t = game.res.duration; updateFlight(0); }
}

// ---------- HUD ----------
function lieMul(c) { return lieFactor(game.lie, c) * altitudeCarry(c, world.altitude || 0); } // (and the thin air on a mountain course)
function refreshHUD() {
  const c = club();
  UI.renderClub(c, game.lie, lieMul(c));
  UI.renderBag(game.bag, c.id, lieMul, id => { const i = game.bag.findIndex(x => x.id === id); if (i >= 0) setClub(i); }, game.short ? x => sg.allowed(x) : null);
  if (game.mode === 'course') { course.refreshInfo(); }
  else if (game.short) sg.refreshInfo(true);
  else {
  const t = aimTarget();
  $('info').innerHTML = `<div class="t">Driving range &middot; Bay ${MY_BAY + 1}</div>
    <span class="dot" style="background:${settings.color}"></span> <b>${UI.esc(settings.name)}</b> &middot; ${game.shots.length ? game.shots.length + ' shot' + (game.shots.length > 1 ? 's' : '') + ' on the map' : 'unlimited balls'}<br>
    ${t ? `Aiming at the <b>${t.t.name.toLowerCase()} flag</b>: <b>${fmtDist(t.dist, { round: true })}</b>` : 'Aim with <b>&larr;</b> <b>&rarr;</b>'}`;
  }
  $('lieInfo').innerHTML = `Lie: <b>${SURF[game.lie] ? SURF[game.lie].name : game.lie}</b>${lieFactor(game.lie, c) < 1 && !c.putter ? ` (&minus;${Math.round((1 - lieFactor(game.lie, c)) * 100)}% distance)` : ''}${game.teed ? ' &middot; teed up' : ''}`;
  UI.setupSwingPanel(game.handed, settings.swingStyle === 'vertical');
  if (game.state === 'aim' || (game.state === 'address' && !swing.swinging)) UI.updateSwingPanel(null, swingIdleText(), { live: false, mode: game.state === 'aim' ? 'behind' : inputMode() });
  $('btnUnits').textContent = settings.units === 'metres' ? 'm' : 'yd';
  refreshHints();
}
function swingIdleText() {
  const L = game.handed === 'left', V = settings.swingStyle === 'vertical';
  const back = V ? 'DOWN' : L ? 'LEFT' : 'RIGHT', thru = V ? 'UP' : L ? 'RIGHT' : 'LEFT';
  if (game.state === 'aim') return 'Press F or click the ball to step up to it';
  const m = inputMode();
  if (m === 'waiting') return 'Click to take hold of the club';
  if (m === 'click') return `Hold the button: drag ${back}, then back ${thru}`;
  return `Mouse ${back} then ${thru}: practice swing &middot; hold the button to hit`;
}
function refreshHints() {
  if (game.mode === 'course' && course.hints()) return;
  if (game.mode === 'range' && sg.hints()) return;
  const st = game.state, follow = ['T', settings.followBall ? 'Stop following' : 'Follow the ball'];
  if (st === 'aim') UI.setHints([['F', 'Step up to the ball'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['G', 'Short-game area'], ['V', game.overview ? 'Back' : 'Overview'], ['O', 'Options']]);
  else if (st === 'address') {
    const m = inputMode();
    if (swing.swinging) UI.setHints(m === 'click' ? [['Release', ' Cancel']] : [['Hold', ' button: hit it'], ['Release', ' Cancel the shot']]);
    else if (m === 'waiting') UI.setHints([['Click', 'Take hold of the club'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['F', 'Step back']]);
    else if (m === 'click') UI.setHints([['Drag', ' Swing'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['F', 'Step back']]);
    else {
      const green = game.lie === 'green' && (game.short || (game.mode === 'course' && settings.greenRead !== 'off'));
      UI.setHints([['Mouse', ' Practice swing'], ['Hold', ' button and swing: hit it'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['Q E', ' Spin'], ...(game.short ? [['Tab', 'Next hole'], ...(game.lie === 'green' ? [['G', sg.readOn ? 'Hide slopes' : 'Show slopes']] : [])] : []), ['F Esc', ' Step back']],
        [['Mouse', ' Swing'], ['Hold click', ' Hit'], ['Esc', 'Back'], ...(green ? [['G', 'Green read']] : []), ...(game.short ? [['Tab', 'Next hole']] : [])]);
    }
  }
  else if (st === 'flight') UI.setHints([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], follow, ['F', 'Next ball']], [['Space', game.fast ? 'Normal speed' : 'Skip'], ['F', 'Next ball']]);
  else if (st === 'rest') UI.setHints([['F', 'Next ball'], ['G', 'Short-game area'], follow]);
  else UI.setHints([]);
}
function drawDispersion() { UI.drawDispersion(game.shots, settings.units === 'metres' ? BOARD_METRES : BOARD_YARDS.map(y => y / M_TO_YD)); }

// ---------- planned club path (address view) ----------
let pathKey = '', pathPts = [];
function updatePlannedPath() {
  const key = `${club().id}|${game.yaw.toFixed(3)}|${game.pos.x.toFixed(2)}|${game.pos.z.toFixed(2)}|${game.handed}`;
  if (key !== pathKey) {
    pathKey = key; pathPts = [];
    const v = new THREE.Vector3();
    for (let a = 1.0; a >= -0.7; a -= 0.025) {
      golfer.pose(a); golfer.root.updateMatrixWorld(true); golfer.clubHeadWorld(v);
      if (v.y < game.pos.y + 0.5) pathPts.push([v.x, Math.max(v.y, visualGround(v.x, v.z)) + 0.004, v.z]);
    }
    golfer.pose(0);
  }
  aim.drawPath(pathPts, camera);
}

// ---------- input ----------
const keys = {};
let smoothAlpha = 0;
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  SFX.unlockAudio();
  const k = e.key.toLowerCase();
  keys[keyName(e)] = true; keys.shift = e.shiftKey;
  if (k === 'escape') {
    e.preventDefault();
    // the browser uses Esc to give the mouse back: that press only steps back, it doesn't open the menu
    if ((swing.locked && game.state !== 'address') || performance.now() - swing.lostAt < 400) return;
    if (game.state !== 'menu' && UI.helpOpen()) { UI.closeOv(); return; }
    if (game.mode === 'course' && course.escape()) return;
    if (UI.ovOpen() && game.state !== 'menu') UI.closeOv();
    else if (game.state === 'address') exitAddress();
    else if (game.state !== 'menu') showMenu();
    return;
  }
  if (k === 'f8') { e.preventDefault(); perfEl.classList.toggle('on'); return; }
  if (k === 'h' && game.state !== 'menu' && UI.helpOpen()) { UI.closeOv(); return; } // H again closes the controls list
  if (UI.ovOpen()) return;
  if (game.state === 'menu') return;
  if (tut.active && !e.repeat && tut.key(k)) { e.preventDefault(); return; } // the coach's buttons, for when the swing has the mouse
  if (k === 'h' && !e.repeat) { if (game.state === 'address' && !swing.swinging) exitAddress(); UI.showHelp(() => UI.closeOv()); return; }
  if (game.mode === 'course' && course.keydown(e, k)) return;
  if (game.mode === 'range' && sg.keydown(e, k)) return;
  if (k === 'm') toggleMute();
  if (k === 'u') toggleUnits();
  if (k === 'o') { openOptions(); return; }
  if (k === 'f') {
    if (game.state === 'aim') enterAddress(true);
    else if (game.state === 'address') { if (!swing.swinging) exitAddress(); }
    else if (game.mode === 'range') nextBall(true);
    return;
  }
  if (k === 'g' && game.mode === 'range') { toShortGame(); return; }
  if (k === 'r' && game.mode === 'range') { UI.toast('You can drop balls in the short-game area. Press <b>G</b> to go there.', 2400); return; }
  if (k === 't') { setSetting('followBall', !settings.followBall); if (game.state === 'flight') rig.setMode(settings.followBall ? 'flight' : 'address'); refreshHints(); UI.toast(settings.followBall ? 'Camera follows the ball' : 'Camera stays with the golfer', 1200); }
  if (e.key === ' ') { e.preventDefault(); if (game.state === 'flight') { game.fast = !game.fast; refreshHints(); } }
  if (game.state === 'aim' || game.state === 'address') {
    if (e.key === 'ArrowUp' || k === 'w') { e.preventDefault(); setClub(game.clubIdx - 1); }
    if (e.key === 'ArrowDown' || k === 's') { e.preventDefault(); setClub(game.clubIdx + 1); }
  }
  if ((game.state === 'aim' || game.state === 'address') && (k === 'q' || k === 'e') && !swing.swinging) { setSpin(game.spin + (k === 'q' ? 0.5 : -0.5)); if (game.spin) tut.onSpin(); }
  if (game.state === 'aim' && k === 'v') { game.overview = !game.overview; rig.setMode(game.overview ? 'overview' : 'address'); refreshHints(); }
});
// Letters are stored lower-case: with Shift held a key comes up as 'W', and it must still release 'w'
function keyName(e) { return e.key.length === 1 ? e.key.toLowerCase() : e.key; }
window.addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; });
window.addEventListener('keyup', e => { keys[keyName(e)] = false; keys.shift = e.shiftKey; if (game.mode === 'course') course.keyup(e, e.key.toLowerCase()); });
window.addEventListener('mousedown', () => SFX.unlockAudio());
// In the behind view, clicking on (or near) the ball steps up to it. Clicking anywhere else does nothing.
renderer.domElement.addEventListener('mousedown', e => {
  if (game.mode === 'course' && course.mousedown(e)) return;
  if (e.button !== 0 || game.state !== 'aim' || UI.ovOpen()) return;
  const p = game.pos.clone(); p.y += 0.03; p.project(camera);
  const r = renderer.domElement.getBoundingClientRect();
  const sx = (p.x + 1) / 2 * r.width + r.left, sy = (1 - p.y) / 2 * r.height + r.top;
  if (Math.hypot(e.clientX - sx, e.clientY - sy) < 90 || game.overview) enterAddress(true);
  else UI.toast('Click the ball, or press <b>F</b>, to step up to it', 1400);
});
renderer.domElement.addEventListener('wheel', e => {
  if (game.state !== 'aim' && game.state !== 'address') return;
  e.preventDefault();
  if (e.shiftKey) { setClub(game.clubIdx + (e.deltaY > 0 ? 1 : -1)); return; }
  if (e.deltaY < 0 && game.state === 'aim') enterAddress(false);         // wheel forward: step up to the ball
  else if (e.deltaY > 0 && game.state === 'address' && !swing.swinging) exitAddress(); // wheel back: step back
}, { passive: false });
$('bagPanel').addEventListener('wheel', e => { e.preventDefault(); setClub(game.clubIdx + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
$('clubPrev').onclick = () => setClub(game.clubIdx - 1);
$('clubNext').onclick = () => setClub(game.clubIdx + 1);
$('btnMute').onclick = toggleMute;
$('btnOptions').onclick = openOptions;
$('btnMenu').onclick = showMenu;
$('btnHelp').onclick = () => { if (UI.helpOpen()) { UI.closeOv(); return; } exitAddress(); UI.showHelp(() => UI.closeOv()); };
$('btnUnits').onclick = toggleUnits;
// Spin for the next shot: shown as a dot on a ball (up = backspin, down = topspin)
function setSpin(v) {
  game.spin = Math.max(-1, Math.min(1, v));
  $('spinDot').style.transform = `translateY(${-game.spin * 11}px)`;
  $('spinTxt').textContent = game.spin === 0 ? 'Q / E spin' : game.spin > 0 ? (game.spin > 0.5 ? 'max back' : 'backspin') : (game.spin < -0.5 ? 'max top' : 'topspin');
  if (club().putter && game.spin) UI.toast('No spin on a putt', 900);
}
function toggleMute() { setSetting('sound', !settings.sound); }
function toggleUnits() { setSetting('units', settings.units === 'metres' ? 'yards' : 'metres'); UI.toast(`Distances in <b>${settings.units}</b>`, 1100); }
function openOptions() { exitAddress(); UI.showOptions(() => { UI.closeOv(); }); }

// ---------- settings changes ----------
function applySoundSetting() { SFX.setMuted(!settings.sound); SFX.setVolumes((settings.crowdVolume ?? 100) / 100, (settings.ambienceVolume ?? 100) / 100); $('btnMute').innerHTML = settings.sound ? '&#x1F50A;' : '&#x1F507;'; }
onSettingsChange((k) => {
  if (k === 'controlHints') refreshHints();
  if (k === 'units') { props.setUnits(settings.units); drawDispersion(); UI.refreshCarryCard(); }
  if (k === 'swingInput' && game.state === 'address') { exitAddress(); }
  if (k === 'crowd' && course.active) course.setCrowd();
  if (k === 'quality') { applyQuality(W, settings.quality); grass.setQuality(W.quality); if (course.active) course.setQuality(W.quality); }
  if (k === 'handed') { rangeGolfer.setHanded(settings.handed); if (game.mode === 'range') { game.handed = settings.handed; placeGolfer(); pathKey = ''; } }
  if (k === 'color') { rangeGolfer.setColors(settings.color); if (game.mode === 'range') game.color = settings.color; }
  if (k === 'bag') { const cur = club().id; game.bag = getBag(); const i = game.bag.findIndex(c => c.id === cur); game.clubIdx = i >= 0 ? i : 0; placeGolfer(); }
  if (k === 'sound' || k === 'crowdVolume' || k === 'ambienceVolume') applySoundSetting();
  if (k === 'wind') newWind();
  if (k === 'showFps') $('fps').classList.toggle('hidden', !settings.showFps);
  if (game.state !== 'menu') refreshHUD();
});

// ---------- the Locker room ----------
// Your look: saved in the browser, shown on the range golfer, and (in a round) sent to the others
function openMyLocker(back) {
  openLocker({ name: settings.name, color: settings.color, handed: settings.handed, look: settings.look }, look => {
    setSetting('look', look);
    rangeGolfer.setLook(resolveLook({ color: settings.color, look }));
    if (course.active) { course.changeMyLook(look); UI.closeOv(); } else back();
  }, back);
}

// ---------- menus ----------
function showMenu() {
  exitAddress();
  const hs = course.savedHost(); // an online game this computer was hosting when it closed
  UI.showTitle({ range: () => { tut.stop(); startRange(); }, tutorial: () => tut.start(), offerTutorial: !tut.active && TUT.offerTutorial(settingsSaved()), skipTutorial: () => TUT.saveTutorial('skipped'), course: () => course.showSetup(showMenu), online: () => lobby.showMenu(), resume: course.savedRound() ? () => course.resume() : null, resumeText: course.savedRound(),
    hostResume: hs ? () => lobby.resumeHost(hs) : null, hostResumeText: hs ? hs.text : '', locker: () => openMyLocker(showMenu) });
  if (game.mode === 'course' && course.active) {
    const b = document.createElement('button'); b.className = 'primary'; b.innerHTML = 'Back to the round <span>&#x25B6;</span>';
    b.onclick = () => UI.closeOv();
    const m = document.querySelector('#ovBox .menu'); m.insertBefore(b, m.firstChild);
    $('mRange').classList.replace('primary', 'secondary');
    if (course.online) { // online: a way out, and nothing else that would silently leave the game
      const l = document.createElement('button'); l.className = 'secondary'; l.innerHTML = 'Leave game';
      l.onclick = () => course.leaveOnline(); m.insertBefore(l, b.nextSibling);
      if (course.hosting) { const f = document.createElement('button'); f.className = 'secondary'; f.innerHTML = 'Fix game'; f.title = 'Sends the game to everyone again'; f.onclick = () => course.fixGame(); m.insertBefore(f, l.nextSibling); }
      for (const id of ['mRange', 'mCourse', 'mOnline', 'mResume']) if ($(id)) $(id).style.display = 'none';
    }
    if (!course.online) { // one computer: a way to finish the round early
      const e = document.createElement('button'); e.className = 'secondary'; e.innerHTML = 'End round';
      e.onclick = () => course.endRound(); m.insertBefore(e, b.nextSibling);
    }
    // Tour Match Play: give up the hole you're playing
    if (course.canConcedeHole && course.canConcedeHole()) {
      const c = document.createElement('button'); c.className = 'secondary'; c.innerHTML = 'Concede this hole';
      c.onclick = () => course.concedeHoleAsk(); m.insertBefore(c, b.nextSibling);
    }
    // the Locker room during a round: not while it's your turn to hit
    if ($('mLocker') && !course.lockerAllowed()) { $('mLocker').disabled = true; $('mLocker').title = 'After your shot'; }
    {
    }
  } else if (game.started) {
    const b = document.createElement('button'); b.className = 'primary'; b.innerHTML = 'Back to the range <span>&#x25B6;</span>';
    b.onclick = () => UI.closeOv();
    const m = document.querySelector('#ovBox .menu'); m.insertBefore(b, m.firstChild);
    $('mRange').classList.replace('primary', 'secondary'); $('mRange').innerHTML = 'Restart the range <span>&#x21BB;</span>';
    if (game.mode === 'range') {
      const pg = document.createElement('button'); pg.className = 'secondary';
      pg.innerHTML = game.short ? 'Back to the mats <span>&#x1F3CC;</span>' : 'Short-game area <span>&#x26F3;</span>';
      pg.onclick = () => { UI.closeOv(); if (game.short) toMats(); else toShortGame(); };
      m.insertBefore(pg, b.nextSibling);
    }
  }
}
// Switch the engine to another world (the range, or a hole), and to the golfer and ball being played
function setWorld(w) { world = w; setSceneTheme(W, w && w.theme === 'coastal' && w.golden ? 'coastalGold' : w && w.theme); } // (the alpine course has its own light)
function setActor(g, b, handed, color, trail) { golfer = g; ball = b; game.handed = handed; game.color = color; game.trail = trail || color; pathKey = ''; }
function showRange(on) { if (!on) sg.reset(); rangeRoot.visible = on; grass.setEnabled(on); rangeGolfer.root.visible = on; rangeBall.setVisible(on); $('dispersion').classList.toggle('hidden', !on); }

function startRange() {
  UI.closeOv(); SFX.unlockAudio();
  if (course.active) course.quit();
  game.mode = 'range'; setWorld(rangeWorld); showRange(true);
  setActor(rangeGolfer, rangeBall, settings.handed, settings.color);
  game.started = true;
  game.bag = getBag();
  game.clubIdx = game.bag.findIndex(c => c.id === '7i'); if (game.clubIdx < 0) game.clubIdx = 0;
  sg.reset();
  game.shots = []; game.last = null; drawDispersion();
  golfer.setColors(settings.color);
  newWind();
  $('hud').classList.remove('hidden');
  game.yaw = 0;
  placeBall(MAT_BALL.x, MAT_BALL.z, 'mat', { snap: true });
  UI.hideCarryCard();
  UI.toast('Welcome to the range! Aim with <b>&larr; &rarr;</b>, then press <b>F</b> or click the ball to step up to it.', 4000);
}

// ---------- main loop ----------
let lastT = performance.now();
let time = 0, fpsAcc = 0, fpsN = 0;
const camFwd = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(); let dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (game.slowT > 0) { game.slowT -= dt; dt *= 0.5; } // a moment of slow motion (knocked over by a cart)
  time += dt;
  // a hidden tab draws nothing at all (the game's rules carry on with timers, see course/play.js)
  if (document.hidden) return;
  const tStart = performance.now(); perf.net = 0;
  if (autoQuality(W, (now - (perf.lastNow || now)) / 1000)) { grass.setQuality(W.quality); if (course.active) course.setQuality(W.quality); }
  perf.lastNow = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }

  if ((game.state === 'aim' || (game.state === 'address' && !swing.swinging)) && !UI.ovOpen()) {
    const sp = (keys.Shift || keys.shift ? 0.08 : 0.5) * dt;
    let ch = 0;
    const ad = game.mode === 'range'; // on the course A and D walk away from the ball instead
    if (keys.ArrowLeft || (ad && keys.a)) ch -= sp;
    if (keys.ArrowRight || (ad && keys.d)) ch += sp;
    if (ch) { game.yaw += ch; placeGolfer(); refreshHUD(); }
  }
  if (game.state === 'address') {
    // the club follows the mouse (smoothed a little, pointer-lock movement arrives in bursts)
    const want = swing.alpha(isPutt());
    smoothAlpha += (want - smoothAlpha) * Math.min(1, dt * 28);
    golfer.pose(smoothAlpha + (game.drunk ? Math.sin(time * 1.1) * Math.sin(time * 0.43 + 1) * 0.07 * game.drunk.sway : 0)); // the club drifts a little after a few beers
    // the swing, kept for the replay (the club angle over the last few seconds)
    if (swing.s.phase !== 'idle') { const sp = game.swingPts || (game.swingPts = []); sp.push([now / 1000, +smoothAlpha.toFixed(3)]); if (sp.length > 400) sp.splice(0, sp.length - 300); }
    else if (game.swingPts && game.swingPts.length) game.swingPts = [];
    ballRing.update(game.pos, swing.live, swing.clickMode);
    $('swingPanel').classList.toggle('isLive', swing.live);
  }
  if (game.state === 'flight' || game.state === 'rest') {
    if (game.camDelay > 0) { game.camDelay -= dt; if (game.camDelay <= 0) { rig.zoomTarget = 0; rig.setMode(settings.followBall ? 'flight' : 'address'); } }
    const tp = performance.now();
    if (game.state === 'flight') updateFlight(dt);
    else {
      game.restT += dt;
      // a holed ball drops into the cup and stays at the bottom until the turn is over
      if (game.res.holed) { if (!game.cupDrop) game.cupDrop = makeCupDrop(game.res); cupDropFrame(game.cupDrop, game.restT); }
      perf.phys = ema(perf.phys, performance.now() - tp);
      if (game.restT > 4.5 && settings.followBall && rig.mode === 'flight') { /* hold on the ball */ }
    }
    // follow-through
    game.followT += dt;
    const k = Math.min(1, game.followT / (isPutt() ? 0.45 : 0.55)), e = 1 - Math.pow(1 - k, 3);
    golfer.pose(game.followA * e);
  }
  if ((game.state === 'address' && swing.s.phase !== 'idle') || (game.state === 'flight' && game.followT < 0.6)) {
    golfer.root.updateMatrixWorld(true);
    aim.addClubPoint(golfer.clubHeadWorld(new THREE.Vector3()));
  }

  // overlays on the ground while aiming
  if (game.state === 'aim' || game.state === 'address') {
    const c = club();
    const len = c.putter ? Math.max(1, Math.min(PUTT_MAX, targetPoint().dist)) : carryAt(c, 1) * lieFactor(game.lie, c);
    if (rig.zoom > 0.5) aim.drawAim(groundWorld, game.pos, game.yaw, Math.min(len, 12), camera, { ring: false });
    else aim.drawAim(groundWorld, game.pos, game.yaw, len, camera, { ring: !c.putter });
    if (rig.zoom > 0.15) updatePlannedPath(); else aim.hide(['path']);
    if (c.putter && game.state === 'address' && swing.swinging) aim.drawPutt(groundWorld, game.pos, game.yaw, Math.min(1, swing.s.raw) * PUTT_MAX, camera);
    else aim.hide(['putt']);
  }
  if (game.state === 'address' || game.state === 'flight' || game.state === 'rest') aim.drawClubTracer(camera, game.state === 'rest' ? Math.max(0, 1 - game.restT) : 1);

  // camera
  const putt = isPutt();
  const vel = game.res && game.state === 'flight' ? (() => { const a = samplePath(game.res, game.t), b = samplePath(game.res, game.t + 0.05); return new THREE.Vector3(b[0] - a[0], 0, b[2] - a[2]); })() : null;
  const camBall = (game.state === 'flight' || game.state === 'rest') && rig.mode === 'flight' ? ball.pos : game.pos;
  window.__dbg.strike = (power, acc = 0) => strike({ power, raw: power, over: false, acc, tempo: 3, backMs: 900, downMs: 300 }); // tests: a swing without the mouse
  window.__dbg.sfx = SFX; // tests: the crowd sounds and a level meter
  window.__dbg.golfer = golfer; window.__dbg.rig = rig; window.__dbg.renderer = renderer; window.__dbg.cart = props.cart; window.__dbg.swingFull = swing.fullPx;
  if (game.mode === 'course') course.frame(dt, time);
  else sg.frame(dt, time);
  tut.frame(dt); // (it stops itself if a round starts)
  const tdist = targetPoint().dist;
  if (window.__camOverride) { const o = window.__camOverride; camera.position.set(...o.pos); camera.up.set(0, 1, 0); camera.lookAt(...o.look); }
  else if (!(game.mode === 'course' && course.camera(dt, time)) && !(game.mode === 'range' && sg.camera(dt))) rig.update(dt, {
    world: { height: groundAt }, ball: camBall, yaw: game.yaw, handed: game.handed, putt,
    targetDist: tdist, shot: game.res, flightT: game.t, ballVel: vel, landCamOn: true,
    overviewDist: putt ? Math.min(40, tdist * 1.6) : Math.max(120, Math.min(carryAt(club(), 1), tdist * 1.1)), time,
  });
  camera.getWorldDirection(camFwd);
  UI.updateWind(game.wind, Math.atan2(camFwd.x, -camFwd.z));

  // world updates
  for (let i = tracers.length - 1; i >= 0; i--) tracers[i].update(dt, camera);
  effects.update(dt, camera);
  ball.update(camera);
  if (game.mode === 'range') { props.update(dt, time, game.wind); grass.update(camera, time); }
  SFX.tickAmbience(dt);
  const focus = (game.mode === 'course' && course.focus()) || (game.state === 'walk' ? golfer.root.position : game.state === 'flight' || game.state === 'rest' ? ball.pos : game.pos);
  updateWorld(W, game.state === 'menu' ? new THREE.Vector3(0, 0, -30) : focus, time);
  // a few beers too many: the drunk screen pass (render/drunkFx.js), only while it's needed
  const tDraw = performance.now();
  const dk = game.drunk;
  if (lockerRender(renderer)) { /* the Locker room's preview, instead of the course */ }
  else if (dk && dk.level > 0) {
    if (!drunkFx) drunkFx = new DrunkFx(renderer);
    const roll = Math.sin(time * 0.6) * 0.022 * dk.level * dk.wobble, yaw = Math.sin(time * 0.37) * 0.012 * dk.level * dk.wobble;
    camera.rotateZ(roll); camera.rotateY(yaw); // the camera sways a little
    drunkFx.render(scene, camera, time, dk.level, dk.wobble, dk.dbl);
    camera.rotateY(-yaw); camera.rotateZ(-roll);
  } else {
    if (drunkFx && drunkFx.target) drunkFx.dispose();
    renderer.render(scene, camera);
  }
  const tEnd = performance.now();
  perf.draw = ema(perf.draw, tEnd - tDraw); perf.upd = ema(perf.upd, tDraw - tStart - perf.net); perf.netS = ema(perf.netS, perf.net); perf.frame = ema(perf.frame, tEnd - tStart);
}
// ---------- performance panel (F8) ----------
const perf = { phys: 0, net: 0, netS: 0, upd: 0, draw: 0, frame: 0, lastNow: 0, casters: 0, castT: 0 };
const ema = (a, v) => a + (v - a) * 0.1;
window.__perf = perf; // course/play.js adds its network time here
const perfEl = document.createElement('pre'); perfEl.id = 'perfPanel'; document.body.appendChild(perfEl);
setInterval(() => {
  if (!perfEl.classList.contains('on')) return;
  const i = renderer.info, now = performance.now();
  if (now - perf.castT > 1000) { perf.castT = now; let n = 0; scene.traverseVisible(o => { if (o.isMesh && o.castShadow) n++; }); perf.casters = n; }
  perfEl.textContent = [
    `${$('fps').textContent || '-'}   frame ${perf.frame.toFixed(1)} ms`,
    `draw calls ${i.render.calls}   triangles ${(i.render.triangles / 1000).toFixed(0)}k`,
    `shadow casters ${W.sun.castShadow ? perf.casters : 'off'}   quality ${settings.quality}${settings.quality === 'auto' ? ' (level ' + W.autoLevel + ')' : ''}`,
    `physics ${perf.phys.toFixed(2)}  network ${perf.netS.toFixed(2)}  updates ${perf.upd.toFixed(2)}  drawing ${perf.draw.toFixed(2)} ms`,
  ].join('\n');
}, 250);
let drunkFx = null;

// ---------- the course ----------
// What the course round (course/play.js) can use from the engine
const course = createCourse({
  scene, camera, renderer, W, rig, swing, aim, effects, tracers, game, keys, ballRing,
  get world() { return world; }, setWorld, setActor, showRange, groundAt, visualGround,
  placeBall, placeGolfer, enterAddress, exitAddress, startFlight, refreshHUD, refreshHints, pickClub, club, setClub, isPutt,
  finishShotIfNeeded, showMenu, clearTracers() { while (tracers.length) tracers.shift().dispose(); },
});
window.__course = course;
// the short-game area beside the range
const sg = createShortGame({
  scene, camera, renderer, rig, game, keys, swing, aim, ballRing, visualGround, placeBall, placeGolfer, enterAddress, exitAddress, refreshHUD, refreshHints,
  pickClub, club, finishShotIfNeeded, toMats,
  get world() { return world; }, get golfer() { return golfer; }, get ball() { return ball; },
  ballStyle: () => resolveLook({ color: settings.color, look: settings.look }).ball,
});
window.__sg = sg;
const lobby = createLobby(course, () => showMenu());
// the tutorial for first-time players (tutorialUI.js, steps in tutorial.js)
const tut = createTutorial({
  scene, game, get sg() { return sg; }, club, visualGround, startRange, showMenu, setWind, newWind,
  toShortGame: q => toShortGame(q), toMats: q => toMats(q),
  aimAt(x, z) { game.yaw = Math.atan2(x - game.pos.x, -(z - game.pos.z)); setClub(game.clubIdx); }, // (setClub refreshes the info panel)
  setClubId(id) { const i = game.bag.findIndex(c => c.id === id); if (i >= 0) setClub(i); },
  playShortNine() { course.presetCourse('sn'); course.showSetup(showMenu); },
});
window.__tut = tut;
// has this browser saved anything yet? (the first start offers the tutorial)
function settingsSaved() { try { return !!localStorage.getItem('fairway-friends-settings-v2'); } catch (e) { return false; } }

// ---------- start ----------
applySoundSetting();
setSpin(0);
$('fps').classList.toggle('hidden', !settings.showFps);
golfer.setClub(game.bag[0]);
placeBall(MAT_BALL.x, MAT_BALL.z, 'mat', { snap: true });
game.state = 'menu'; rig.setMode('orbit'); rig.snap = true;
drawDispersion();
// opened from a friend's link (#join=CODE): go straight to joining their game
if (!lobby.openFromLink()) showMenu();
frame();
