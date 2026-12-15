// tutorialUI.js: shows the tutorial (the steps are in tutorial.js): the Coach's speech box with a progress
// bar, Skip step and Exit buttons, the keys lit up in the hint bar, the target rings, and each step's
// set-up on the range and in the short-game area. main.js feeds it the shots, practice swings and spin.
import * as PR from './profiles.js';
import * as ACH from './achievements.js';
import * as THREE from 'three';
import * as UI from './ui.js';
import * as SFX from './audio.js';
import { settings } from './settings.js';
import { TARGETS } from './range.js';
import { SHORT_GAME } from './range.js';
import * as T from './tutorial.js';

const $ = UI.$;
const MARKER = { x: -50, z: 0.5 };            // step 1: the yellow ring to walk to (the chipping fairway)
const PUTT_HOLE = 2;                           // the putting step: hole 3, in the middle of the green
const BLUE = TARGETS.find(t => t.name === 'Blue');

export function createTutorial(E) {
  const { scene, game } = E;
  let run = null, pend = null, box = null, page = 0;
  // ---------- the rings on the ground ----------
  const ring = (r, w, color) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    m.renderOrder = 8; m.visible = false; scene.add(m); return m;
  };
  const marker = ring(1.3, 0.25, 0xffd23f), target = ring(T.STRAIGHT_RING_R, 0.6, 0xffd23f);
  // ---------- the Coach's box ----------
  function makeBox() {
    box = document.createElement('div'); box.id = 'coach';
    box.innerHTML = `<div class="cHead"><span class="cName">Coach</span><span class="cStep" id="cStep"></span></div>
      <div class="cBar"><i id="cBar"></i></div><div class="cText" id="cText"></div>
      <div class="cBtns"><button type="button" class="primary small hidden" id="cNext">Next <kbd>Enter</kbd></button><button type="button" class="secondary small" id="cSkip">Skip step <kbd>X</kbd></button><button type="button" class="secondary small" id="cExit">Exit tutorial</button></div><div class="cMouse">Mouse busy with the swing? Press <b>Esc</b> to get it back.</div>`;
    document.body.appendChild(box);
    $('cSkip').onclick = () => { if (run && !pend) finishStep('skipped'); };
    $('cExit').onclick = () => stop(true);
    $('cNext').onclick = () => { if (!run || pend) return; T.record(run, { type: 'next' }); page++; show(); };
  }
  const snap = () => {
    const sg = E.sg.state;
    return { state: game.state, yaw: game.yaw, club: E.club().id, clickMode: settings.swingInput === 'click',
      atMarker: E.sg.on && game.state === 'walk' && Math.hypot(sg.x - MARKER.x, sg.z - MARKER.z) < 1.6 };
  };
  function show(msg) {
    const st = T.currentStep(run); if (!st) return;
    const p = T.progress(run);
    $('cStep').textContent = `${st.title} · Step ${p.n} of ${p.of}`;
    $('cBar').style.width = `${Math.round(p.frac * 100)}%`;
    const text = st.pages ? st.pages[Math.min(page, st.pages.length - 1)] + `<span class="cPage">${Math.min(page + 1, st.pages.length)} / ${st.pages.length}</span>` : (game.handed === 'left' && st.textLeft) || st.text;
    $('cText').innerHTML = msg ? `<b class="cWell">${msg}</b>` : text;
    $('cNext').classList.toggle('hidden', !!msg || !(st.pages || st.optional));
    $('cSkip').classList.toggle('hidden', !!msg || !!st.pages);
    UI.setHintHighlight(msg ? [] : st.keys);
    $('windbox').classList.toggle('tutHL', !msg && st.highlight === 'wind');
  }
  // ---------- each step's set-up ----------
  function setup(st) {
    marker.visible = false; target.visible = false; page = 0;
    const go = () => {
      if (st.setup === 'walk') { const y = E.visualGround(MARKER.x, MARKER.z); marker.position.set(MARKER.x, y + 0.02, MARKER.z); marker.visible = true; }
      if (st.setup === 'wrongClub') E.setClubId('PW');
      if (st.setup === 'straightRing') { const y = E.visualGround(BLUE.flagX, BLUE.flagZ); target.position.set(BLUE.flagX, y + 0.05, BLUE.flagZ); target.visible = true; run.d.ring = { x: BLUE.flagX, z: BLUE.flagZ }; E.aimAt(BLUE.flagX, BLUE.flagZ); E.setWind({ x: 0, z: 0 }); }
      if (st.setup === 'headwind') E.setWind({ x: 0, z: 4 });     // (you hit towards -z: this blows into your face)
      if (st.setup === 'calm') E.setWind({ x: 0, z: 0 });
      if (st.setup === 'short') E.sg.pickHole(PUTT_HOLE, true);
      if (st.setup === 'putt') { const h = SHORT_GAME.holes[PUTT_HOLE]; E.sg.pickHole(PUTT_HOLE, true); E.sg.addBall(h.x, h.z + T.PUTT_LEN); }
      run.d.yaw0 = game.yaw;
      show();
    };
    // where it's played: walking in the short-game area, the mats, the short-game area
    if ((st.where === 'walk' || st.where === 'short') && !E.sg.on) { E.toShortGame(true); setTimeout(go, 450); }
    else if (st.where === 'mats' && E.sg.on) { E.toMats(true); setTimeout(go, 450); }
    else go();
  }
  function finishStep(how) {
    const st = T.currentStep(run); if (!st) return;
    const msg = how === 'passed' ? ['Well done!', 'Nice!', 'Great!', 'That\'s it!'][run.i % 4] : how === 'gaveUp' ? st.giveUp : 'Skipped.';
    if (how === 'passed') SFX.playClick();
    pend = { how, until: performance.now() + (how === 'skipped' ? 500 : 1600) };
    show(msg);
  }
  // ---------- start, stop, every frame ----------
  function start(from) { // (from: tests start at a later step)
    UI.closeOv();
    E.startRange();
    if (!box) makeBox();
    box.classList.remove('hidden');
    run = T.newRun(snap()); pend = null;
    if (from > 0) run.i = Math.min(from, T.STEPS.length - 1);
    setup(T.currentStep(run));
  }
  function stop(byExit) {
    if (!run) return;
    run = null; pend = null; marker.visible = false; target.visible = false;
    if (box) box.classList.add('hidden');
    UI.setHintHighlight([]); $('windbox').classList.remove('tutHL');
    E.newWind();
    if (byExit) UI.toast('Tutorial closed. You can take it any time from the menu: <b>Tutorial</b>.', 3000);
  }
  function complete() {
    stop(false); T.saveTutorial('done');
    { const p = PR.ensureProfile(settings.name, { color: settings.color }); if (p) UI.achievementBanner(ACH.byId(ACH.unlock(p.id, ['rookie'])[0])); } // Rookie (achievements.js)
    UI.ov(`<h2>You're ready! &#x1F3CC;</h2>
      <p>You can swing, aim, pick a club, curve it, play the wind, chip and putt. &#x1F3C6; <b>Rookie</b>: tutorial finished.</p>
      <p class="small">The <b>Short Nine</b> is a good first round: nine short holes, par 27.</p>
      <div class="menu"><button class="primary" id="tPlay">Play a round (the Short Nine) <span>&#x26F3;</span></button><button class="secondary" id="tMenu">Back to the menu</button></div>`);
    $('tPlay').onclick = () => E.playShortNine();
    $('tMenu').onclick = () => E.showMenu();
  }
  function frame(dt) {
    if (!run) return;
    if (game.mode !== 'range' || game.state === 'menu') { if (game.mode !== 'range') stop(false); }
    if (!run) return;
    box.classList.toggle('hidden', UI.ovOpen());
    box.classList.toggle('locked', !!document.pointerLockElement);
    if (pend) { if (performance.now() >= pend.until) { const how = pend.how; pend = null; T.advance(run, how, snap()); if (run.done) complete(); else setup(T.currentStep(run)); } return; }
    const r = T.evaluate(run, snap());
    if (r) finishStep(r);
  }
  // ---------- what the engine tells it ----------
  const onShot = shot => { if (run && !pend) T.record(run, { type: 'shot', shot }); };
  const onPractice = raw => { if (run && !pend) T.record(run, { type: 'practice', raw }); };
  const onSpin = () => { if (run && !pend) T.record(run, { type: 'spin' }); };
  // keys for the coach's buttons (stepped up, the swing holds the mouse): X skips the step, Enter goes on
  const key = k => {
    if (!run || pend) return false;
    if (k === 'x' && !$('cSkip').classList.contains('hidden')) { finishStep('skipped'); return true; }
    if (k === 'enter' && !$('cNext').classList.contains('hidden')) { $('cNext').onclick(); return true; }
    return false;
  };
  return { start, stop, frame, key, onShot, onPractice, onSpin, get active() { return !!run; }, dbg: () => ({ i: run && run.i, pend, snap: run && snap() }) }; // (dbg: tests)
}
