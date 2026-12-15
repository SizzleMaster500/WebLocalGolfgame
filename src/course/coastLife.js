// course/coastLife.js: life on the coast course (Kumsal Pines): the drink huts and the grounds staff.
//
// Drink huts (instead of the roaming beer cart on this course): a small wooden kiosk with a striped awning,
// a counter, coolers, a menu board and two staff in white shirts and aprons who wave when you come close.
// Walk or drive up (within 5 m) and a small hut menu shows: K beer, I VOLT (the usual VOLT setting), or
// click Çay (Turkish tea in a little tulip glass: it takes the buzz down a little, -0.1). Beside the 5th
// green and the 6th tee, at the turn (the 9th green, the 10th tee) and by the beach holes (the 14th). In
// Tour Match Play they're scenery and serve nothing. Nothing to send online: the huts are where they are,
// beer and VOLT go through the usual host rules.
//
// Grounds staff: groups of 1-3 in green overalls and caps (raking a bunker, trimming bushes by a path,
// watering the flower beds, blowing leaves off the path), a ride-on mower mowing stripes and sprinklers on a
// far patch nobody is playing. They never stand in the line of play or on fairways and greens: always out in
// the rough, well off the line, never between a tee and its green. When a player within about 150 m is at
// address they stop and stand still, facing the player. At most 10 a hole, animated only within about 80 m.
import * as THREE from 'three';
import { Golfer } from '../golfer.js';
import { resolveLook } from '../cosmetics.js';
import { Parts } from '../render/alpineProps.js';
import * as UI from '../ui.js';
import { mulberry32 } from '../physics.js';
import { courseOf } from './courses.js';
import { $ } from './playShared.js';

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 8);
export const HUT_R = 5; // within this many metres of the counter, the hut menu shows
// where a hole's huts stand (kumsal.js: def.huts ['green' | 'tee' | 'mid']): beside the cart path, 7 m out from it
export function hutSpots(world) {
  const cp = world.cartPath, out = [];
  for (const at of world.def.huts || []) {
    const i = at === 'tee' ? Math.min(cp.length - 2, 3) : at === 'green' ? Math.max(0, cp.length - 5) : Math.floor(cp.length / 2), p = cp[i], q = cp[i + 1];
    const I = world.info(p.x, p.z), c = world.pointOn(Math.max(0, Math.min(world.L, I.s)));
    let dx = p.x - c.x, dz = p.z - c.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; // away from the hole
    const x = p.x + dx * 7, z = p.z + dz * 7;
    out.push({ x, z, y: world.height(x, z), yaw: Math.atan2(-dx, -dz), path: { dx: q.x - p.x, dz: q.z - p.z } }); // (facing the path)
  }
  return out;
}
// Where the grounds staff work on a hole: [{ x, z, job }] out in the rough, never on the line of play
export function staffSpots(world, rnd) {
  const out = [], W = world, ok = (x, z) => { const s = W.surf(x, z); if (s !== 'rough') return false; const I = W.info(x, z); return I.d > W.fwHalf(Math.max(0, I.s)) + 6 && W.greenDist(x, z) > 18 && I.s > 30; };
  // a bunker off the line (the side of the fairway, not round the green): someone raking it
  for (const b of W.bunkers) { const I = W.info(b.x, b.z); if (I.d < W.fwHalf(Math.max(0, I.s)) || W.greenDist(b.x, b.z) < 25) continue; const a = Math.atan2(b.z - W.pointOn(I.s).z, b.x - W.pointOn(I.s).x), x = b.x + Math.cos(a) * 4.5, z = b.z + Math.sin(a) * 4.5; if (ok(x, z)) { out.push({ x, z, job: 'rake', face: { x: b.x, z: b.z } }); break; } }
  // by the cart path: trimming, watering, blowing leaves
  for (const job of ['shears', 'hose', 'blower']) for (let k = 0; k < 20; k++) {
    const p = W.cartPath[Math.floor(rnd() * W.cartPath.length)], a = rnd() * 6.28, x = p.x + Math.cos(a) * 3, z = p.z + Math.sin(a) * 3;
    if (ok(x, z)) { out.push({ x, z, job, face: { x: p.x, z: p.z } }); if (rnd() < 0.5) { const x2 = x + 2.2, z2 = z + 1.1; if (ok(x2, z2)) out.push({ x: x2, z: z2, job, face: { x: p.x, z: p.z } }); } break; }
  }
  return out.slice(0, 8);
}

export function installCoastLife(X) {
  const { C, E, game } = X;
  const coastOn = () => !!(C.R && courseOf(C.R.setup).huts);
  let huts = [], staff = [], mower = null, sprinklers = [], menu = null, near = false;

  // ---------- building ----------
  function menuBoard() {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const g = cv.getContext('2d');
    g.fillStyle = '#1f2a24'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#ffd23f'; g.font = 'bold 16px sans-serif'; g.textAlign = 'center'; g.fillText('BÜFE', 64, 20);
    g.fillStyle = '#f4efe0'; g.font = '12px sans-serif'; ['Çay', 'Fairway Lager', 'VOLT', 'Ayran', 'Simit'].forEach((t, i) => g.fillText(t, 64, 38 + i * 13));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function buildHut(h) {
    const grp = new THREE.Group(), P = new Parts();
    P.add(BOX, 0x9a7650, 0, 1.2, 0, 0, 3.2, 2.4, 2.4); // the kiosk
    P.add(BOX, 0xc9a77a, 0, 1.05, 1.35, 0, 3.4, 0.12, 0.5); // the counter
    for (let i = 0; i < 7; i++) P.add(BOX, i % 2 ? 0xf4f4f0 : 0xe8412c, -1.65 + i * 0.55, 2.75, 1.55, 0, 0.55, 0.06, 1.2, -0.35); // a striped awning
    P.add(BOX, 0x6a4a2c, 0, 2.5, 0, 0, 3.5, 0.15, 2.7); // the roof
    P.add(BOX, 0xf4f4f0, -2.3, 0.45, 0.6, 0, 0.8, 0.9, 0.6); P.add(BOX, 0x2f6fd6, -2.3, 0.45, -0.2, 0, 0.8, 0.9, 0.6); // coolers
    for (const sx of [-0.8, 0.8]) { P.add(CYL, 0x6a4a2c, sx, 0.35, 2.1, 0, 0.05, 0.7, 0.05); P.add(CYL, 0xe8412c, sx, 0.72, 2.1, 0, 0.22, 0.06, 0.22); } // stools
    const m = P.mesh(true); grp.add(m);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.68), new THREE.MeshLambertMaterial({ map: menuBoard() })); board.position.set(1.0, 1.85, 1.22); grp.add(board);
    // two staff behind the counter: white shirts and aprons
    const people = [-0.7, 0.7].map((sx, i) => {
      const g = new Golfer({ look: resolveLook({ color: '#f4f4f0', look: { cap: 'white', trousers: 'black', shirtPattern: 'plain' } }, 0) }); if (g.club) g.club.visible = false;
      g.root.position.set(sx, 0, 0.5); const apron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.02), new THREE.MeshLambertMaterial({ color: i ? 0x2f6fd6 : 0x1f7a3a })); apron.position.set(0.17, 0.95, 0); apron.rotation.y = Math.PI / 2; g.root.add(apron);
      grp.add(g.root); return g;
    });
    grp.position.set(h.x, h.y, h.z); grp.rotation.y = h.yaw;
    E.scene.add(grp);
    return Object.assign({}, h, { grp, people, wave: 0 });
  }
  function tool(job) { // simple tools in green-handled grey
    const P = new Parts();
    if (job === 'rake') { P.add(CYL, 0x8a6e4a, 0, 0.75, 0.5, 0, 0.025, 1.6, 0.025, 0.9); P.add(BOX, 0x6f7479, 0, 0.1, 1.2, 0, 0.5, 0.05, 0.08); }
    else if (job === 'blower') { P.add(BOX, 0xe8412c, 0, 1.25, -0.22, 0, 0.35, 0.45, 0.2); P.add(CYL, 0x3b3f46, 0.15, 0.7, 0.35, 0, 0.04, 0.9, 0.04, 0.9); }
    else if (job === 'hose') { P.add(CYL, 0x2f8a3a, 0.2, 0.5, 0.4, 0, 0.02, 1.2, 0.02, 1.1); }
    else P.add(BOX, 0x6f7479, 0.25, 1.0, 0.45, 0, 0.05, 0.05, 0.5);
    return P.mesh(false);
  }
  function setup() {
    teardown(); if (!coastOn() || !C.world) return;
    const W = C.world, rnd = mulberry32(8800 + W.n * 17);
    huts = hutSpots(W).map(buildHut);
    staff = staffSpots(W, rnd).map(s => {
      const g = new Golfer({ look: resolveLook({ color: '#2f6a3a', look: { cap: 'green', trousers: 'green', shirtPattern: 'plain' } }, 0) }); if (g.club) g.club.visible = false;
      const t = tool(s.job); if (t) g.root.add(t);
      const y = W.height(s.x, s.z); g.root.position.set(s.x, y, s.z);
      const face = s.face ? Math.atan2(s.face.x - s.x, s.face.z - s.z) : 0; g.root.rotation.y = face - Math.PI / 2;
      E.scene.add(g.root); return { g, s, face, t: rnd() * 10, still: false };
    });
    // the mower and sprinklers: on a patch out wide, as if on another hole (only when nobody is near)
    const far = (() => { for (let k = 0; k < 40; k++) { const s = W.L * (0.2 + rnd() * 0.6), off = (W.fwHalf(s) + W.rough + 60) * (rnd() < 0.5 ? -1 : 1), q = W.pointOn(s), x = q.x - q.dz * off, z = q.z + q.dx * off; if (W.surf(x, z) === 'rough') return { x, z, dir: { x: q.dx, z: q.dz } }; } return null; })();
    if (far) {
      const P = new Parts(); P.add(BOX, 0x1f7a3a, 0, 0.6, 0, 0, 1.1, 0.6, 1.8); P.add(BOX, 0x3b3f46, 0, 0.25, 1.0, 0, 1.5, 0.3, 0.4); P.add(BOX, 0x2a2d33, 0, 1.0, -0.3, 0, 0.5, 0.4, 0.5);
      const m = P.mesh(true); E.scene.add(m); mower = { m, far, t: 0 };
      const dropGeo = new THREE.BufferGeometry(), pts = new Float32Array(60 * 3); dropGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      for (let k = 0; k < 2; k++) { const pnt = new THREE.Points(dropGeo.clone(), new THREE.PointsMaterial({ color: 0xdff2ff, size: 0.18, transparent: true, opacity: 0.8 })); const x = far.x + far.dir.z * (k ? 25 : -25), z = far.z - far.dir.x * (k ? 25 : -25); pnt.position.set(x, W.height(x, z), z); E.scene.add(pnt); sprinklers.push(pnt); }
    }
  }
  function teardown() {
    for (const h of huts) E.scene.remove(h.grp);
    for (const s of staff) E.scene.remove(s.g.root);
    if (mower) E.scene.remove(mower.m);
    for (const p of sprinklers) E.scene.remove(p);
    huts = []; staff = []; mower = null; sprinklers = [];
    showMenu(false);
  }

  // ---------- the hut menu ----------
  function showMenu(on, tour) {
    if (!menu) { menu = document.createElement('div'); menu.id = 'hutMenu'; document.body.appendChild(menu); menu.addEventListener('click', e => { if (e.target.id === 'hutTea') drinkTea(); }); }
    if (on === near && !on) { menu.classList.add('hidden'); return; }
    near = on; menu.classList.toggle('hidden', !on);
    if (on) menu.innerHTML = tour ? '<b>Drink hut</b> <span class="small">closed during the match</span>' : `<b>&#x1F964; Drink hut</b> <span><kbd>K</kbd> Beer</span>${X.powerOn() ? '<span><kbd>I</kbd> VOLT</span>' : ''}<button type="button" id="hutTea">&#x1F375; Çay</button>`;
  }
  // a glass of çay: the buzz a little lower, and the small tulip glass in the hand for a few seconds
  function drinkTea() {
    const p = X.ctlP(); if (!p || !near) return;
    if (p.can) { UI.toast('Finish your can first', 1400); return; }
    p.buzz = Math.max(0, (p.buzz || 0) - 0.1); p.teaT = 6; p.golfer.holdTea = true;
    UI.toast('&#x1F375; A glass of çay: <b>a little clearer-headed</b>', 2200);
  }
  // the huts count as somewhere to get a drink (drinks.js asks): the counter within 5 m, not in Tour Match Play
  function nearHut(p) { if (!huts.length || X.tourOn()) return null; return huts.some(h => Math.hypot(h.x - p.x, h.z - p.z) < HUT_R) ? 'drink hut' : null; }

  // ---------- every frame ----------
  function frame(dt, time) {
    if (!huts.length && !staff.length && !mower) return;
    const me = X.ctlP(), cam = E.camera.position;
    if (me) {
      const close = huts.some(h => Math.hypot(h.x - me.x, h.z - me.z) < HUT_R);
      if (close !== near) showMenu(close, X.tourOn());
      if (me.teaT > 0) { me.teaT -= dt; if (me.teaT <= 0) me.golfer.holdTea = false; }
    }
    // the hut staff face whoever is nearest, and wave when someone comes within 12 m
    for (const h of huts) {
      if (cam.distanceTo(h.grp.position) > 80) continue;
      let best = null, bd = 1e9; for (const q of C.P) { const d = Math.hypot(q.x - h.x, q.z - h.z); if (d < bd) { bd = d; best = q; } }
      h.wave = bd < 12 ? Math.min(1, h.wave + dt * 2) : Math.max(0, h.wave - dt * 2);
      for (const g of h.people) { g.poseStand(0); if (h.wave > 0) g.applyEmote(0, (time * 0.6) % 1.8, h.wave); }
    }
    // the grounds staff: stop and stand still while someone within 150 m is at address
    const addr = C.P.find(q => q.net ? q.net.st === 'address' : (C.cur === q.id && game.state === 'address'));
    for (const s of staff) {
      const d = cam.distanceTo(s.g.root.position); if (d > 80) continue;
      const still = !!addr && Math.hypot(addr.x - s.s.x, addr.z - s.s.z) < 150;
      if (still) { s.g.root.rotation.y = Math.atan2(addr.x - s.s.x, addr.z - s.s.z) - Math.PI / 2; s.g.poseStand(0); continue; }
      s.g.root.rotation.y = s.face - Math.PI / 2; s.t += dt;
      s.g.poseWalk(s.s.job === 'rake' ? Math.sin(s.t * 2) * 0.25 : 0, 0); // a little working motion, not walking anywhere
    }
    // the mower and the sprinklers run only when nobody is near (at least 120 m away) and they're in view
    if (mower) {
      const busy = C.P.some(q => Math.hypot(q.x - mower.far.x, q.z - mower.far.z) < 120);
      if (!busy && cam.distanceTo(mower.m.position) < 600) {
        mower.t += dt * 1.2; const k = (mower.t % 80) - 40, lane = Math.floor(mower.t / 80) % 4, f = mower.far, x = f.x + f.dir.x * k + f.dir.z * (lane - 1.5) * 2.2, z = f.z + f.dir.z * k - f.dir.x * (lane - 1.5) * 2.2;
        mower.m.position.set(x, C.world.height(x, z), z); mower.m.rotation.y = Math.atan2(f.dir.x, f.dir.z) + (lane % 2 ? Math.PI : 0);
        for (const sp of sprinklers) { sp.visible = true; const a = sp.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const t = (time * 0.9 + i / a.count) % 1, ang = i * 2.4 + time * 0.8; a.setXYZ(i, Math.cos(ang) * t * 6, 1.2 + t * 2.4 - t * t * 3.6, Math.sin(ang) * t * 6); } a.needsUpdate = true; }
      } else for (const sp of sprinklers) sp.visible = false;
    }
  }
  Object.assign(X, { coastSetup: setup, coastTeardown: teardown, coastFrame: frame, nearHut, drinkTea });
}
