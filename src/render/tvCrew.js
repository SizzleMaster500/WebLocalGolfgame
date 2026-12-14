// render/tvCrew.js: the TV crew of Tour Match Play (Phase 15 E2). The people are crowd figures (staff in
// render/crowd.js, holds 5 to 7: the arms are posed in its shader); what they hold is drawn here, one
// small instanced mesh per kind, moved with them:
//  - two camera operators with shoulder cameras: one follows the player at 10-15 m, one waits ahead
//    (beside the landing area or the green). At address they point at the player, then follow the ball;
//  - a sound operator with a boom, near the camera that follows the player;
//  - an on-course reporter by the green, who lifts the microphone when the commentary has a line;
//  - the tower operators turn their cameras to follow the ball.
// Where they stand is worked out in course/gallery.js (crewSpots, reporterSpot, tested there). They move
// only between shots, and stand still while anyone is at address. The cables and the TV compound
// (trucks with satellite dishes by the clubhouse) are static, in the merged props (tvCables, tvCompound).
import * as THREE from 'three';
import { PropBuilder } from './tourProps.js';
import { crewSpots, reporterSpot } from '../course/gallery.js';

export const CREW_SHIRT = 0x26324d, CREW_PANTS = 0x2b2e36;
const WALK = 1.6, NEAR = 60; // m/s; animated only this close to the camera
const DARK = 0x1c1c20, BLACK = 0x0e0e10, GREY = 0xa3a197, WHITE = 0xf1f1ee;

// the staff entries for createCrowd: two cameras, the sound operator and the reporter (placed later)
export function crewStaff(start) {
  return [5, 5, 6, 7].map(hold => ({ x: start.x, z: start.z, yaw: 0, shirt: CREW_SHIRT, pants: CREW_PANTS, hold }));
}

// ---------- the things they hold (in the figure's own space: it faces +z, the right hand is at -x) ----------
const cyl = (r0, r1, h, seg = 8) => new THREE.CylinderGeometry(r0, r1, h, seg);
function shoulderCamGeo() {
  const B = new PropBuilder(); B.at(0, 0, 0, 0);
  B.box(0.15, 0.19, 0.42, -0.21, 1.6, 0.1, DARK);
  B.add(cyl(0.055, 0.065, 0.13, 10).rotateX(Math.PI / 2).translate(-0.21, 1.6, 0.37), BLACK);
  B.box(0.05, 0.05, 0.1, -0.11, 1.64, 0.25, 0x2a2a2e);            // the viewfinder, by the eye
  B.box(0.03, 0.05, 0.22, -0.21, 1.72, 0.1, BLACK);                // the handle on top
  B.box(0.02, 0.02, 0.02, -0.21, 1.73, 0.23, 0xd0302a);           // the red light
  return B.build();
}
function towerCamGeo() { // round the top of the tower's pole
  const B = new PropBuilder(); B.at(0, 0, 0, 0);
  B.box(0.32, 0.34, 0.66, 0, 0.2, 0.05, 0x1b1b1b);
  B.add(cyl(0.09, 0.1, 0.18, 12).rotateX(Math.PI / 2).translate(0, 0.2, 0.47), BLACK);
  B.box(0.2, 0.15, 0.05, -0.22, 0.27, -0.2, 0x2a2a2e);
  B.box(0.05, 0.05, 0.05, 0, 0.4, -0.2, 0xd0302a);
  return B.build();
}
function boomGeo() {
  const B = new PropBuilder(); B.at(0, 0, 0, 0);
  const a = new THREE.Vector3(0, 1.72, -0.4), b = new THREE.Vector3(0, 2.6, 3.0), d = b.clone().sub(a), L = d.length(), th = Math.atan2(d.z, d.y);
  B.add(cyl(0.016, 0.016, L, 6).rotateX(th).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), 0x3a3a3a);
  B.add(new THREE.SphereGeometry(0.09, 8, 6).scale(1, 2.8, 1).rotateX(th).translate(b.x, b.y + 0.08, b.z + 0.25), GREY); // the fluffy windshield
  return B.build();
}
function micGeo() { // along the hanging arm: the hand is at y 0.85; the head points back up the arm (to the mouth when raised)
  const B = new PropBuilder(); B.at(0, 0, 0, 0);
  B.cyl(0.017, 0.014, 0.18, -0.26, 0.9, 0.06, BLACK, 6);
  B.box(0.07, 0.06, 0.07, -0.26, 0.99, 0.06, 0x14284d);            // the FF TV cube
  B.add(new THREE.SphereGeometry(0.042, 8, 6).translate(-0.26, 1.05, 0.06), 0x55554f);
  return B.build();
}

// ---------- the crew ----------
// crowd: the crowd (render/crowd.js); first: the index of the first crew figure; towers: [{ i, x, z, yaw,
// px, py, pz (the camera's pivot) }]; material: the props material; free(x, z): not among the spectators
export function createTvCrew(scene, W, { crowd, first, towers, ground, tee, material, free }) {
  const parts = [], group = new THREE.Group(); group.name = 'crowd'; scene.add(group); // (hidden with the gallery: a replay of another hole)
  const inst = (geo, n) => { const m = new THREE.InstancedMesh(geo, material, Math.max(1, n)); m.count = n; m.frustumCulled = false; m.castShadow = false; group.add(m); parts.push(m); return m; };
  const camM = inst(shoulderCamGeo(), 2), boomM = inst(boomGeo(), 1), micM = inst(micGeo(), 1), towM = inst(towerCamGeo(), towers.length);
  const crew = [0, 1, 2, 3].map(k => ({ i: first + k, x: 0, z: 0, yaw: 0, t: null, fx: null, fz: null, phase: 0, placed: false }));
  const [follow, ahead, sound, reporter] = crew;
  const rep = reporterSpot(W, { tee, free });
  if (rep) reporter.t = rep;
  for (const t of towers) t.a = t.yaw;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const arm = new THREE.Matrix4(), rx = new THREE.Matrix4(), rz = new THREE.Matrix4(), pv = new THREE.Matrix4(), pvi = new THREE.Matrix4();
  pv.makeTranslation(-0.26, 1.42, 0); pvi.makeTranslation(0.26, -1.42, 0); // the right shoulder (crowd.js)
  const blocked = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4); for (let i = 1; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; if (W.waterAt(x, z) || W.greenDist(x, z) < 0) return true; } return false; };
  const turnTo = (o, yaw, k) => { const d = Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw)); o.yaw += k >= 1 ? d : d * k; };
  let lastTurn = null, talk = 0, yAt = [];

  function move(o, dt, quiet, lookX, lookZ, near) {
    let bob = 0;
    if (o.t) {
      const dx = o.t.x - o.x, dz = o.t.z - o.z, d = Math.hypot(dx, dz);
      if (!o.placed || d > 90 || (o.jump && d > 0.6 && !quiet)) { o.x = o.t.x; o.z = o.t.z; o.placed = true; o.jump = false; }
      else if (d > 0.6 && !quiet) {
        const s = Math.min(d, WALK * dt); o.x += dx / d * s; o.z += dz / d * s; turnTo(o, Math.atan2(dx, dz), near ? Math.min(1, dt * 6) : 1);
        if (near) { o.phase += dt * 9; bob = 0.03 * Math.abs(Math.sin(o.phase)); }
        return crowd.place(o.i, o.x, o.z, o.yaw, bob);
      }
    }
    if (lookX != null) turnTo(o, Math.atan2(lookX - o.x, lookZ - o.z), near ? Math.min(1, dt * 2.5) : 1);
    return crowd.place(o.i, o.x, o.z, o.yaw, 0);
  }
  const setM = (mesh, k, x, y, z, yaw) => { q.setFromAxisAngle(up, yaw); v.set(x, y, z); m4.compose(v, q, one); mesh.setMatrixAt(k, m4); };

  return {
    // info: { ball: {x, z} of the player about to play (or null), lie, turn, quiet (someone at address),
    // flight: {x, y, z} of a ball in the air (or null), talk: a commentary line is showing, cam: {x, z},
    // walker: {x, z} (the walking scoreboard, whose side the cameras keep off) }
    update(dt, { ball, lie, turn, quiet, flight, talk: talking, cam, walker }) {
      if (ball && turn !== lastTurn) {
        lastTurn = turn;
        const cx = W.cupX - ball.x, cz = W.cupZ - ball.z, side = walker && ((walker.x - ball.x) * -cz + (walker.z - ball.z) * cx) > 0 ? -1 : 1;
        const s = crewSpots(W, { ball, lie, tee, side, free, avoid: [walker, reporter.t].filter(Boolean) });
        for (const [o, t] of [[follow, s.follow], [sound, s.sound], [ahead, s.ahead]]) if (t) { o.jump = o.placed && blocked(o, t); o.t = t; }
        if (!follow.placed && !follow.t) for (const o of [follow, sound, ahead]) o.t = o.t || { x: ball.x + 25, z: ball.z, fx: ball.x, fz: ball.z };
      }
      const isNear = o => !cam || Math.hypot(o.x - cam.x, o.z - cam.z) < NEAR;
      const hit = ball || null;
      // the cameras: at the player, then after the ball
      for (const o of [follow, ahead]) { const L = flight || (o.t && { x: o.t.fx, z: o.t.fz }) || hit; yAt[o.i] = move(o, dt, quiet, L && L.x, L && L.z, isNear(o)); }
      { const L = (sound.t && { x: sound.t.fx, z: sound.t.fz }) || hit; yAt[sound.i] = move(sound, dt, quiet, L && L.x, L && L.z, isNear(sound)); }
      // the reporter: turns to the camera to speak, else watches play
      talk += ((talking ? 1 : 0) - talk) * Math.min(1, dt * 3);
      crowd.setTalk(talk);
      { const L = talking && cam ? cam : flight || hit || (reporter.t && { x: reporter.t.fx, z: reporter.t.fz }); yAt[reporter.i] = reporter.t ? move(reporter, dt, quiet, L && L.x, L && L.z, isNear(reporter)) : null; }
      // what they hold
      setM(camM, 0, follow.x, yAt[follow.i] || 0, follow.z, follow.yaw); setM(camM, 1, ahead.x, yAt[ahead.i] || 0, ahead.z, ahead.yaw);
      setM(boomM, 0, sound.x, yAt[sound.i] || 0, sound.z, sound.yaw);
      camM.visible = !!follow.t; boomM.visible = !!sound.t;
      if (reporter.t) {
        const aR = 0.9 + talk, bR = 0.05 - 0.4 * talk; // as the shader (crowd.js, hold 7)
        rx.makeRotationX(-aR); rz.makeRotationZ(-bR); arm.copy(pv).multiply(rx).multiply(rz).multiply(pvi); // T(p) R T(-p), p = the shoulder
        q.setFromAxisAngle(up, reporter.yaw); v.set(reporter.x, yAt[reporter.i] || 0, reporter.z); m4.compose(v, q, one).multiply(arm); micM.setMatrixAt(0, m4);
      }
      micM.visible = !!reporter.t;
      camM.instanceMatrix.needsUpdate = boomM.instanceMatrix.needsUpdate = micM.instanceMatrix.needsUpdate = true;
      // the towers: the camera follows the ball (or watches the player); the operator stands behind it
      const L = flight || hit;
      towers.forEach((t, k) => {
        const near = !cam || Math.hypot(t.x - cam.x, t.z - cam.z) < NEAR * 2;
        if (L) turnTo(t, Math.atan2(L.x - t.px, L.z - t.pz), near ? Math.min(1, dt * 2) : 1);
        setM(towM, k, t.px, t.py, t.pz, t.a);
        crowd.place(t.i, t.px - Math.sin(t.a) * 0.75 - Math.cos(t.a) * 0.15, t.pz - Math.cos(t.a) * 0.75 + Math.sin(t.a) * 0.15, t.a, 0);
      });
      towM.instanceMatrix.needsUpdate = true;
    },
    spots: () => crew.map(o => ({ x: o.x, z: o.z, yaw: o.yaw, placed: o.placed })),
    drawCalls: 4,
    dispose() { scene.remove(group); for (const m of parts) { m.geometry.dispose(); m.dispose(); } },
  };
}

// ---------- static scenery, in the merged props ----------
// Dark cables on the ground from each tower towards the green (only over rough and paths)
export function tvCables(B, W, ground, towers) {
  const g = W.green;
  towers.forEach((t, k) => {
    for (const off of [-0.25, 0.3]) {
      const dx = g.x - t.x, dz = g.z - t.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, rx = -uz, rz = ux;
      let px = t.x + rx * off, pz = t.z + rz * off;
      for (let s = 2; s < Math.min(L - 12, 80); s += 2.5) {
        const w = Math.sin(s * 0.11 + k * 2 + off * 9) * 1.2;
        const nx = t.x + ux * s + rx * (off + w), nz = t.z + uz * s + rz * (off + w);
        const surf = W.surf(nx, nz);
        if ((surf !== 'rough' && surf !== 'path') || W.waterAt(nx, nz) || W.greenDist(nx, nz) < 8) break;
        const mx = (px + nx) / 2, mz = (pz + nz) / 2, len = Math.hypot(nx - px, nz - pz);
        B.at(mx, ground(mx, mz) + 0.015, mz, Math.atan2(nx - px, nz - pz)).box(0.035, 0.022, len + 0.05, 0, 0, 0, 0x16161a);
        px = nx; pz = nz;
      }
    }
  });
}
// A few white trucks with satellite dishes near the clubhouse (on holes that have one)
export function tvCompound(B, W, ground) {
  const ch = W.clubhouse; if (!ch) return null;
  const okAt = (x, z) => { const s = W.surf(x, z); return (s === 'rough' || s === 'path' || s === 'ob') && !W.waterAt(x, z) && W.greenDist(x, z) > 25 && !W.trees.some(q => Math.hypot(q.x - x, q.z - z) < 3.5) };
  const tee = W.tees.championship || W.tees.back;
  for (const r of [34, 40, 46, 52]) for (let k = 0; k < 18; k++) {
    const a = k / 18 * Math.PI * 2, bx = ch.x + Math.sin(a) * r, bz = ch.z + Math.cos(a) * r;
    if (tee && Math.hypot(bx - tee.x, bz - tee.z) < 30) continue;
    const yaw = a + Math.PI / 2, ux = Math.sin(yaw), uz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);
    const trucks = [-4.2, 0, 4.2].map(o => ({ x: bx + sx * o, z: bz + sz * o }));
    const corners = trucks.flatMap(t => [[0, 0], [1.4, 4.2], [-1.4, 4.2], [1.4, -4.2], [-1.4, -4.2]].map(([u, w]) => ({ x: t.x + sx * u + ux * w, z: t.z + sz * u + uz * w })));
    if (!corners.every(c => okAt(c.x, c.z))) continue;
    const hs = corners.map(c => ground(c.x, c.z)); if (Math.max(...hs) - Math.min(...hs) > 1.2) continue;
    trucks.forEach((t, i) => truck(B, t.x, Math.min(...hs.slice(i * 5, i * 5 + 5)), t.z, yaw, i === 1));
    // a dish on its own stand beside them
    const dx = bx + sx * 8, dz = bz + sz * 8;
    if (okAt(dx, dz)) { B.at(dx, ground(dx, dz), dz, yaw + 0.6).box(0.2, 1.6, 0.2, 0, 0.8, 0, GREY); B.add(cyl(1.2, 0.8, 0.18, 16).rotateX(-0.95).translate(0, 2.0, 0.1), WHITE); B.add(cyl(0.03, 0.03, 1.1, 5).rotateX(-0.95 + Math.PI / 2).translate(0, 2.25, 0.55), GREY); }
    return { x: bx, z: bz, yaw };
  }
  return null;
}
function truck(B, x, y, z, yaw, dish) {
  B.at(x, y, z, yaw);
  B.box(2.5, 2.9, 6.6, 0, 0.55 + 1.45, -0.6, WHITE);              // the box
  B.box(2.4, 2.1, 1.8, 0, 0.55 + 1.05, 3.6, WHITE);               // the cab
  B.box(2.2, 0.8, 0.05, 0, 2.15, 4.51, 0x23303a);                 // the windscreen
  B.box(2.45, 0.25, 8.4, 0, 0.5, 0.3, 0x3a3d42);                  // the chassis
  for (const [u, w] of [[1.15, 3.4], [-1.15, 3.4], [1.15, -2.6], [-1.15, -2.6], [1.15, -1.5], [-1.15, -1.5]]) B.add(cyl(0.48, 0.48, 0.32, 10).rotateZ(Math.PI / 2).translate(u, 0.48, w), BLACK);
  if (dish) { B.box(0.25, 0.5, 0.25, 0, 3.7, -2.2, GREY); B.add(cyl(1.0, 0.65, 0.15, 16).rotateX(-0.9).translate(0, 4.25, -2.1), WHITE); }
  else B.box(0.12, 1.4, 0.12, 0.8, 4.1, -3.2, GREY);             // a mast
  // FF TV on both sides
  B.at(x, y, z, yaw + Math.PI / 2).print(2.2, 1.1, 0.6, 2.3, 1.27, 'fftv').print(2.2, 1.1, -0.6, 2.3, -1.27, 'fftv', true);
}
