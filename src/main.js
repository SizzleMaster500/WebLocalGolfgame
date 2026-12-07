// main.js: starts the game and runs the driving range.
import * as THREE from 'three';
import { settings, setSetting, onSettingsChange } from './settings.js';
import { carryAt, lieFactor, simulateShot, samplePath, mulberry32, SURF, PUTT_MAX } from './physics.js';
import { getBag } from './bag.js';
import { fmtDist, fmtShort, toUnits } from './units.js';
import { buildRangeWorld, bayX, MY_BAY, TARGETS, BOARD_YARDS, BOARD_METRES } from './range.js';
import { createWorld, applyQuality, updateWorld, buildHorizon } from './render/scene.js';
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

const $ = UI.$;
const MAT_TOP = 0.095;

// ---------- build the world ----------
const W = createWorld($('game'), settings.quality);
const { scene, camera, renderer } = W;
const world = buildRangeWorld();
// the hitting mats sit on a deck: stand and tee up on top of it
const groundAt = (x, z) => (world.surf(x, z) === 'mat' ? MAT_TOP : world.height(x, z));
const groundWorld = { height: groundAt };

buildHorizon(scene, { x: 0, z: -150 });
scene.add(buildTerrain(world, { step: settings.quality === 'low' ? 1.5 : 1.0 }));
buildVegetation(scene, world.scenery, world);
const props = buildRangeProps(scene, world, settings.units);
const grass = new GrassField(scene, world, W.quality);
const golfer = new Golfer({ shirt: settings.color });
golfer.setHanded(settings.handed);
scene.add(golfer.root);
const ball = new Ball(scene);
const effects = new Effects(scene);
const aim = new AimOverlay(scene);
const rig = new CameraRig(camera);
const tracers = [];

// balls from earlier shots stay where they stopped
const oldBalls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x333333 }), 40);
oldBalls.count = 0; oldBalls.frustumCulled = false; scene.add(oldBalls);
let oldBallIdx = 0;
function addOldBall(p) {
  const m = new THREE.Matrix4().makeTranslation(p.x, p.y + 0.03, p.z);
  oldBalls.setMatrixAt(oldBallIdx % 40, m); oldBallIdx++;
  oldBalls.count = Math.min(40, oldBallIdx); oldBalls.instanceMatrix.needsUpdate = true;
}

// ---------- game state ----------
const game = {
  state: 'menu', // menu | aim | swing | flight | rest
  bag: getBag(), clubIdx: 0, yaw: 0, lie: 'mat',
  pos: new THREE.Vector3(), teed: false,
  wind: { x: 0, z: 0 },
  res: null, t: 0, fast: false, evIdx: 0, landed: false, restT: 0, followT: 0, followA: 0, topA: 0,
  shots: [], last: null, overview: false,
};
window.__game = game; // handy for debugging in the browser console
window.__dbg = { golfer: null, rig: null };

function club() { return game.bag[Math.min(game.clubIdx, game.bag.length - 1)]; }
function isPutt() { return !!club().putter; }

function newWind() {
  if (!settings.wind) { game.wind = { x: 0, z: 0 }; }
  else { const s = Math.random() * 4.5, a = Math.random() * Math.PI * 2; game.wind = { x: Math.sin(a) * s, z: -Math.cos(a) * s }; }
  grass.setWind(game.wind.x, game.wind.z);
  SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z));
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
  game.teed = lie === 'mat' && club().kind === 'wood';
  ball.set(x, gy, z, gy); ball.teed = game.teed; ball.setVisible(true);
  golfer.root.visible = true;
  game.state = 'aim'; game.overview = false;
  rig.setMode('address'); if (opts.snap) rig.snap = true;
  aim.clearClubTracer();
  placeGolfer();
  pathKey = '';
  refreshHUD();
}
function nextBall() {
  if (game.res && game.state !== 'aim') finishShotIfNeeded();
  if (club().putter) game.clubIdx = Math.max(0, game.bag.findIndex(c => c.id === (game.lastFull || '7i')));
  game.yaw = 0;
  placeBall(bayX(MY_BAY) + 0.42, -0.35, 'mat', { snap: false });
  UI.hideCarryCard();
}
function dropBall() {
  if (!game.last) { UI.toast('Hit a shot first: <b>R</b> drops a ball where it finished.'); return; }
  if (game.res && game.state !== 'aim') finishShotIfNeeded();
  const e = game.last;
  let lie = world.surf(e.x, e.z);
  if (lie === 'water') lie = 'rough';
  placeBall(e.x, e.z, lie, { snap: true });
  const t = aimTarget() || nearestTarget();
  if (t) { game.yaw = Math.atan2(t.t.flagX - e.x, -(t.t.flagZ - e.z)); game.clubIdx = pickClub(Math.hypot(t.t.flagX - e.x, t.t.flagZ - e.z), lie); }
  game.teed = false; ball.teed = false;
  placeGolfer(); rig.snap = true;
  UI.hideCarryCard();
  refreshHUD();
  UI.toast(`Ball dropped: <b>${SURF[lie].name}</b>`, 1500);
}
function nearestTarget() {
  let best = null;
  for (const t of TARGETS) { const d = Math.hypot(t.flagX - game.pos.x, t.flagZ - game.pos.z); if (!best || d < best.dist) best = { t, dist: d }; }
  return best;
}
function placeGolfer() {
  golfer.setClub(club());
  golfer.setHanded(settings.handed);
  golfer.place(game.pos, game.yaw, game.lie === 'mat' ? MAT_TOP : world.height(game.pos.x, game.pos.z));
  golfer.pose(0);
}

// ---------- club and aim ----------
function setClub(i) {
  if (game.state !== 'aim') return;
  game.clubIdx = Math.max(0, Math.min(game.bag.length - 1, i));
  game.teed = game.lie === 'mat' && club().kind === 'wood'; ball.teed = game.teed;
  placeGolfer(); pathKey = '';
  refreshHUD(); SFX.playClick();
}

// ---------- the swing ----------
const swing = new SwingInput(renderer.domElement, {
  canStart: () => game.state === 'aim' && !UI.ovOpen() && !game.overview,
  style: () => settings.swingStyle,
  handed: () => settings.handed,
  onStart: () => { game.state = 'swing'; aim.clearClubTracer(); refreshHints(); },
  onUpdate: s => { UI.updateSwingPanel(s, swingEstimate(s)); },
  onCancel: () => { game.state = 'aim'; golfer.pose(0); UI.updateSwingPanel(null); UI.toast('Swing cancelled', 900); refreshHints(); },
  onStrike: r => strike(r),
});
function swingEstimate(s) {
  if (!s) return '';
  const c = club(), p = Math.min(1, s.raw || 0);
  return c.putter ? `rolls ${fmtDist(p * PUTT_MAX)} on the flat` : `carry about ${fmtDist(carryAt(c, p) * lieFactor(game.lie, c), { round: true })}`;
}

function strike(r) {
  const c = club();
  const start = { x: game.pos.x, y: game.pos.y + (game.teed ? 0.025 : 0), z: game.pos.z };
  const seed = (Math.random() * 2 ** 31) | 0;
  game.res = simulateShot(world, start, c, r, game.yaw, game.lie, game.wind, mulberry32(seed));
  game.res.seed = seed; game.res.swing = r;
  game.t = 0; game.fast = false; game.evIdx = 0; game.landed = false; game.restT = 0;
  game.followT = 0; game.followA = c.putter ? -Math.max(0.2, lastAlpha * 1.05) : -(1.6 + 1.0 * Math.min(1, r.power + 0.1));
  game.state = 'flight';
  if (!c.putter) game.lastFull = c.id;
  SFX.playStrike(c.kind, r.power);
  // tracer for this shot, in the player's colour
  const tr = new Tracer(scene, settings.color === '#ffffff' ? '#ffe066' : settings.color);
  tracers.push(tr); while (tracers.length > 3) tracers.shift().dispose();
  game.tracer = tr;
  aim.hide();
  // if zoomed in, watch the ball leave from the close-up for a moment before following it
  game.camDelay = rig.zoom > 0.3 ? 0.6 : 0;
  if (!game.camDelay) { rig.setMode(settings.followBall ? 'flight' : 'address'); rig.zoomTarget = 0; }
  rig.landCam = null;
  UI.updateSwingPanel(null);
  UI.showCarryCard({ carry: null, apex: null, total: null, side: null, sub: `${c.name}${r.over ? ' · overswing' : ''}${tempoNote(r)}`, putt: c.putter });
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
  ball.set(p[0], p[1], p[2], world.height(p[0], p[2]));
  if (ball.teed) ball.teed = false;
  game.tracer.push(p[0], p[1], p[2]);
  // events up to now: landings, trees, splash
  while (game.evIdx < r.events.length && r.events[game.evIdx][0] <= game.t) {
    const [, name, surf, speed] = r.events[game.evIdx++];
    const q = samplePath(r, r.events[game.evIdx - 1][0]);
    if (name === 'land') { if (speed > 3) effects.puff(q[0], q[1], q[2], surf, Math.min(1.5, speed / 15)); SFX.playLand(surf, speed); }
    if (name === 'splash') { effects.puff(q[0], q[1], q[2], 'water', 1); SFX.playSplash(); }
    if (name === 'tree') SFX.playTree();
    if (name === 'holed') SFX.playCup();
    if (!game.landed && (name === 'land' || name === 'splash')) {
      game.landed = true;
      UI.updateCarryCard({ carry: r.carry, apex: r.apex, total: null, side: r.land ? sideOf(r.land).side : null, sub: $('ccSub').textContent, putt: !!club().putter });
    }
  }
  if (game.t >= r.duration) endShot();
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
    sub: `${c.name} · finished on ${surfName}${tree}${r.holed ? ' · IN THE HOLE!' : ''}`, putt: !!c.putter,
  });
  if (!c.putter) {
    game.shots.push({ carry: Math.max(0, land.along), side: land.side, total: Math.max(0, fin.along), tside: fin.side, color: settings.color, club: c.id });
    if (game.shots.length > 10) game.shots.shift();
    drawDispersion();
  }
  game.last = { x: r.end.x, z: r.end.z };
  if (!r.water) addOldBall(r.end);
  refreshHints();
}
function finishShotIfNeeded() {
  if (game.state === 'flight') { game.t = game.res.duration; updateFlight(0); }
}

// ---------- HUD ----------
function lieMul(c) { return lieFactor(game.lie, c); }
function refreshHUD() {
  const c = club();
  UI.renderClub(c, game.lie, lieMul(c));
  UI.renderBag(game.bag, c.id, lieMul, id => { const i = game.bag.findIndex(x => x.id === id); if (i >= 0) setClub(i); });
  const t = aimTarget();
  $('info').innerHTML = `<div class="t">Driving range &middot; Bay ${MY_BAY + 1}</div>
    <span class="dot" style="background:${settings.color}"></span> <b>${UI.esc(settings.name)}</b> &middot; ${game.shots.length ? game.shots.length + ' shot' + (game.shots.length > 1 ? 's' : '') + ' on the map' : 'unlimited balls'}<br>
    ${t ? `Aiming at the <b>${t.t.name.toLowerCase()} flag</b>: <b>${fmtDist(t.dist, { round: true })}</b>` : 'Aim with <b>&larr;</b> <b>&rarr;</b>'}`;
  $('lieInfo').innerHTML = `Lie: <b>${SURF[game.lie] ? SURF[game.lie].name : game.lie}</b>${lieMul(c) < 1 && !c.putter ? ` (&minus;${Math.round((1 - lieMul(c)) * 100)}% distance)` : ''}${game.teed ? ' &middot; teed up' : ''}`;
  UI.setupSwingPanel(settings.handed, settings.swingStyle === 'vertical');
  if (game.state === 'aim') UI.updateSwingPanel(null, swingIdleText());
  refreshHints();
}
function swingIdleText() {
  const L = settings.handed === 'left';
  if (settings.swingStyle === 'vertical') return 'Hold the button: pull DOWN, then push UP';
  return `Hold the button: drag ${L ? 'LEFT' : 'RIGHT'}, then back ${L ? 'RIGHT' : 'LEFT'}`;
}
function refreshHints() {
  const L = settings.handed === 'left', drag = settings.swingStyle === 'vertical' ? '&#x2195;' : (L ? '&#x2190; &#x2192;' : '&#x2192; &#x2190;');
  const st = game.state;
  if (st === 'aim') UI.setHints([['Drag', ' Swing'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['Z', rig.zoomTarget > 0.5 ? 'Zoom out' : 'Zoom to ball'], ['V', game.overview ? 'Back' : 'Overview'], ['F', 'Next ball'], ['R', 'Drop a ball']]);
  else if (st === 'swing') UI.setHints([[drag.replace(/&#x2192; &#x2190;|&#x2190; &#x2192;|&#x2195;/, m => m), ' Swing through the start point'], ['Release', ' Cancel']]);
  else if (st === 'flight') UI.setHints([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], ['T', settings.followBall ? 'Stop following' : 'Follow the ball'], ['F', 'Next ball']]);
  else if (st === 'rest') UI.setHints([['F', 'Next ball'], ['R', 'Drop a ball here'], ['T', settings.followBall ? 'Stop following' : 'Follow the ball']]);
  else UI.setHints([]);
}
function drawDispersion() { UI.drawDispersion(game.shots, settings.units === 'metres' ? BOARD_METRES : BOARD_YARDS.map(y => y / M_TO_YD)); }

// ---------- planned club path (address view) ----------
let pathKey = '', pathPts = [];
function updatePlannedPath() {
  const key = `${club().id}|${game.yaw.toFixed(3)}|${game.pos.x.toFixed(2)}|${game.pos.z.toFixed(2)}|${settings.handed}`;
  if (key !== pathKey) {
    pathKey = key; pathPts = [];
    const v = new THREE.Vector3();
    for (let a = 1.0; a >= -0.7; a -= 0.025) {
      golfer.pose(a); golfer.root.updateMatrixWorld(true); golfer.clubHeadWorld(v);
      if (v.y < game.pos.y + 0.5) pathPts.push([v.x, Math.max(v.y, groundAt(v.x, v.z)) + 0.004, v.z]);
    }
    golfer.pose(0);
  }
  aim.drawPath(pathPts, camera);
}

// ---------- input ----------
const keys = {};
let lastAlpha = 0;
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  SFX.unlockAudio();
  const k = e.key.toLowerCase();
  keys[e.key] = true; keys.shift = e.shiftKey;
  if (k === 'escape') { e.preventDefault(); if (UI.ovOpen() && game.state !== 'menu') { UI.closeOv(); } else if (game.state !== 'menu') showMenu(); return; }
  if (UI.ovOpen()) return;
  if (game.state === 'menu') return;
  if (k === 'm') toggleMute();
  if (k === 'o') { openOptions(); return; }
  if (k === 'h') { UI.showHelp(() => UI.closeOv()); return; }
  if (k === 'f') { nextBall(); return; }
  if (k === 'r') { dropBall(); return; }
  if (k === 't') { setSetting('followBall', !settings.followBall); if (game.state === 'flight') rig.setMode(settings.followBall ? 'flight' : 'address'); refreshHints(); UI.toast(settings.followBall ? 'Camera follows the ball' : 'Camera stays with the golfer', 1200); }
  if (e.key === ' ') { e.preventDefault(); if (game.state === 'flight') { game.fast = !game.fast; refreshHints(); } }
  if (game.state === 'aim') {
    if (e.key === 'ArrowUp' || k === 'w') { e.preventDefault(); setClub(game.clubIdx - 1); }
    if (e.key === 'ArrowDown' || k === 's') { e.preventDefault(); setClub(game.clubIdx + 1); }
    if (k === 'z') { rig.toggleZoom(); refreshHints(); }
    if (k === 'v') { game.overview = !game.overview; rig.setMode(game.overview ? 'overview' : 'address'); refreshHints(); }
  }
});
window.addEventListener('keyup', e => { keys[e.key] = false; keys.shift = e.shiftKey; });
window.addEventListener('mousedown', () => SFX.unlockAudio());
renderer.domElement.addEventListener('wheel', e => {
  if (game.state !== 'aim' && game.state !== 'swing') return;
  e.preventDefault();
  if (e.shiftKey) { if (game.state === 'aim') setClub(game.clubIdx + (e.deltaY > 0 ? 1 : -1)); return; }
  rig.wheel(e.deltaY); refreshHints();
}, { passive: false });
$('bagPanel').addEventListener('wheel', e => { e.preventDefault(); if (game.state === 'aim') setClub(game.clubIdx + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
$('clubPrev').onclick = () => setClub(game.clubIdx - 1);
$('clubNext').onclick = () => setClub(game.clubIdx + 1);
$('btnMute').onclick = toggleMute;
$('btnOptions').onclick = openOptions;
$('btnMenu').onclick = showMenu;
function toggleMute() { setSetting('sound', !settings.sound); }
function openOptions() { UI.showOptions(() => { UI.closeOv(); }); }

// ---------- settings changes ----------
function applySoundSetting() { SFX.setMuted(!settings.sound); $('btnMute').innerHTML = settings.sound ? '&#x1F50A;' : '&#x1F507;'; }
onSettingsChange((k) => {
  if (k === 'units') { props.setUnits(settings.units); drawDispersion(); }
  if (k === 'quality') { applyQuality(W, settings.quality); grass.setQuality(W.quality); }
  if (k === 'handed') { golfer.setHanded(settings.handed); placeGolfer(); pathKey = ''; }
  if (k === 'color') golfer.setColors(settings.color);
  if (k === 'bag') { const cur = club().id; game.bag = getBag(); const i = game.bag.findIndex(c => c.id === cur); game.clubIdx = i >= 0 ? i : 0; placeGolfer(); }
  if (k === 'sound') applySoundSetting();
  if (k === 'wind') newWind();
  if (k === 'showFps') $('fps').classList.toggle('hidden', !settings.showFps);
  if (game.state !== 'menu') refreshHUD();
});

// ---------- menus ----------
function showMenu() {
  if (game.state === 'swing') swing.cancel();
  UI.showTitle({ range: startRange });
  if (game.started) {
    const b = document.createElement('button'); b.className = 'primary'; b.innerHTML = 'Back to the range <span>&#x25B6;</span>';
    b.onclick = () => UI.closeOv();
    const m = document.querySelector('#ovBox .menu'); m.insertBefore(b, m.firstChild);
    $('mRange').classList.replace('primary', 'secondary'); $('mRange').innerHTML = 'Restart the range <span>&#x21BB;</span>';
  }
}
function startRange() {
  UI.closeOv(); SFX.unlockAudio();
  game.started = true;
  game.bag = getBag();
  game.clubIdx = game.bag.findIndex(c => c.id === '7i'); if (game.clubIdx < 0) game.clubIdx = 0;
  game.shots = []; game.last = null; drawDispersion();
  golfer.setColors(settings.color);
  newWind();
  $('hud').classList.remove('hidden');
  game.yaw = 0;
  placeBall(bayX(MY_BAY) + 0.42, -0.35, 'mat', { snap: true });
  rig.zoomTarget = 0;
  UI.hideCarryCard();
  UI.toast('Welcome to the range! Drag the mouse to swing.', 3000);
}

// ---------- main loop ----------
let lastT = performance.now();
let time = 0, fpsAcc = 0, fpsN = 0;
const camFwd = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; time += dt;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { $('fps').textContent = `${Math.round(fpsN / fpsAcc)} fps`; fpsAcc = 0; fpsN = 0; }

  if (game.state === 'aim' && !UI.ovOpen()) {
    const sp = (keys.Shift || keys.shift ? 0.08 : 0.5) * dt;
    let ch = 0;
    if (keys.ArrowLeft || keys.a) ch -= sp;
    if (keys.ArrowRight || keys.d) ch += sp;
    if (ch) { game.yaw += ch; placeGolfer(); refreshHUD(); }
  }
  if (game.state === 'swing') {
    lastAlpha = swing.alpha(isPutt());
    golfer.pose(lastAlpha);
  }
  if (game.state === 'flight' || game.state === 'rest') {
    if (game.camDelay > 0) { game.camDelay -= dt; if (game.camDelay <= 0) { rig.zoomTarget = 0; rig.setMode(settings.followBall ? 'flight' : 'address'); } }
    if (game.state === 'flight') updateFlight(dt);
    else {
      game.restT += dt;
      if (game.restT > 4.5 && settings.followBall && rig.mode === 'flight') { /* hold on the ball */ }
    }
    // follow-through
    game.followT += dt;
    const k = Math.min(1, game.followT / (isPutt() ? 0.45 : 0.55)), e = 1 - Math.pow(1 - k, 3);
    golfer.pose(game.followA * e);
  }
  if (game.state === 'swing' || (game.state === 'flight' && game.followT < 0.6)) {
    golfer.root.updateMatrixWorld(true);
    aim.addClubPoint(golfer.clubHeadWorld(new THREE.Vector3()));
  }

  // overlays on the ground while aiming
  if ((game.state === 'aim' || game.state === 'swing') && game.state !== 'menu') {
    const c = club();
    const len = c.putter ? Math.max(1, Math.min(PUTT_MAX, (nearestTarget() || { dist: 6 }).dist)) : carryAt(c, 1) * lieFactor(game.lie, c);
    if (rig.zoom > 0.5) aim.drawAim(groundWorld, game.pos, game.yaw, Math.min(len, 12), camera, { ring: false });
    else aim.drawAim(groundWorld, game.pos, game.yaw, len, camera, { ring: !c.putter });
    if (rig.zoom > 0.15) updatePlannedPath(); else aim.hide(['path']);
    if (c.putter && game.state === 'swing' && swing.s) aim.drawPutt(groundWorld, game.pos, game.yaw, Math.min(1, swing.s.raw) * PUTT_MAX, camera);
    else aim.hide(['putt']);
  }
  if (game.state === 'swing' || game.state === 'flight' || game.state === 'rest') aim.drawClubTracer(camera, game.state === 'rest' ? Math.max(0, 1 - game.restT) : 1);

  // camera
  const putt = isPutt();
  const vel = game.res && game.state === 'flight' ? (() => { const a = samplePath(game.res, game.t), b = samplePath(game.res, game.t + 0.05); return new THREE.Vector3(b[0] - a[0], 0, b[2] - a[2]); })() : null;
  const camBall = (game.state === 'flight' || game.state === 'rest') && rig.mode === 'flight' ? ball.pos : game.pos;
  window.__dbg.golfer = golfer; window.__dbg.rig = rig; window.__dbg.renderer = renderer;
  if (window.__camOverride) { const o = window.__camOverride; camera.position.set(...o.pos); camera.up.set(0, 1, 0); camera.lookAt(...o.look); } else rig.update(dt, {
    world: { height: groundAt }, ball: camBall, yaw: game.yaw, handed: settings.handed, putt,
    targetDist: (nearestTarget() || { dist: 6 }).dist, shot: game.res, flightT: game.t, ballVel: vel, landCamOn: true,
    overviewDist: putt ? Math.min(40, (nearestTarget() || { dist: 20 }).dist * 1.6) : Math.max(120, carryAt(club(), 1)), time,
  });
  camera.getWorldDirection(camFwd);
  UI.updateWind(game.wind, Math.atan2(camFwd.x, -camFwd.z));

  // world updates
  for (let i = tracers.length - 1; i >= 0; i--) tracers[i].update(dt, camera);
  effects.update(dt, camera);
  ball.update(camera);
  props.update(dt, time, game.wind);
  grass.update(camera, time);
  SFX.tickAmbience(dt);
  const focus = game.state === 'flight' || game.state === 'rest' ? ball.pos : game.pos;
  updateWorld(W, game.state === 'menu' ? new THREE.Vector3(0, 0, -30) : focus, time);
  renderer.render(scene, camera);
}

// ---------- start ----------
applySoundSetting();
$('fps').classList.toggle('hidden', !settings.showFps);
golfer.setClub(game.bag[0]);
placeBall(bayX(MY_BAY) + 0.42, -0.35, 'mat', { snap: true });
game.state = 'menu'; rig.setMode('orbit'); rig.snap = true;
drawDispersion();
showMenu();
frame();
