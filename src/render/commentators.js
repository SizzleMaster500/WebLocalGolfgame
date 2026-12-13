// Phase 12: the two commentators in the booth, Gordon and Linda (course/commentary.js SPEAKERS).
// The golfer model, bare-headed with their own hair, in suits (jacket, shirt, tie, dark shoes) and
// headsets, sitting at the desk with their notes and a monitor. Up close (within about 60 m) they move a
// little: heads turning, leaning in, the one whose line is showing talks with a hand, the other nods,
// and now and then they look down at their notes. Further away they hold still; far off they're hidden.
//
// To cost almost nothing, each figure is built once as a golfer, seated, and then baked into five rigid
// pieces with the colours in the vertices (one material for both): the legs and hips, the chest with the
// left arm resting on the notes, the head, and the right upper arm and forearm (they gesture). That's ten
// draw calls for the pair, and a few rotations a frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Golfer } from '../golfer.js';
import { resolveLook } from '../cosmetics.js';
import { BOOTH_FLOOR } from './tourProps.js';

const PEOPLE = [
  { jacket: 0x1d2b53, shirt: 0xffffff, tie: 0x8b1e2d, hairStyle: 'short', hairColor: 0x8d8a84 }, // Gordon: navy suit, white shirt, burgundy tie, grey hair
  { jacket: 0x3b3f46, shirt: 0xcfe2f3, tie: 0x1f6f5c, hairStyle: 'long', hairColor: 0x6e3a1f },  // Linda: charcoal suit, light blue shirt, green tie, auburn hair
];
const SEAT_FWD = 0.15, SIDE = 0.6, HAND_Y = 0.96, NOTES = 0.17; // booth space (see tourProps booth: chairs, desk, notes)
const ANIM_NEAR = 60, SHOW_FAR = 160, ARM = 0.31, Y = new THREE.Vector3(0, 1, 0);

// the meshes' geometry in a frame's space, positions, normals and the material's colour per vertex
function bake(meshes, frame) {
  const inv = frame.clone().invert();
  return mergeGeometries(meshes.map(o => {
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position').clone()); g.setAttribute('normal', src.getAttribute('normal').clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3), col = o.material.color;
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
  }), false);
}
// a frame at point a with +Y pointing at b (a limb's start, along the limb)
const limbFrame = (a, b) => new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(Y, b.clone().sub(a).normalize()), new THREE.Vector3(1, 1, 1));
// two-bone arm: the elbow for shoulder S and hand H, bending down and out to the side
function elbowAt(S, H, side) {
  const d = H.clone().sub(S); let L = d.length(); d.normalize(); L = Math.min(L, ARM * 2 * 0.999);
  const a = L / 2, h = Math.sqrt(Math.max(0, ARM * ARM - a * a)), pole = new THREE.Vector3(-0.3, -1, side * 0.9);
  return S.clone().addScaledVector(d, a).addScaledVector(pole.addScaledVector(d, -pole.dot(d)).normalize(), h);
}

function buildFigure(P, material) {
  const look = { ...resolveLook({ color: '#' + P.jacket.toString(16).padStart(6, '0') }), shirt: P.jacket, shirtPattern: 'plain', collar: P.shirt, trousers: P.jacket, shoe: 0x1b1b1d, shoeTrim: 0x0f0f10, hairStyle: P.hairStyle, hairColor: P.hairColor, bottoms: 'trousers' };
  const g = new Golfer({ look, noCap: true, suit: { shirt: P.shirt, tie: P.tie } });
  const handL = new THREE.Vector3(0.55, HAND_Y, -NOTES), handR = new THREE.Vector3(0.5, HAND_Y, 0.16);
  g.poseDesk({ hands: [handL, handR] }); g.root.updateMatrixWorld(true);
  const parts = { lower: [], torso: [], head: [], upper: [], fore: [] };
  const under = (o, a) => { for (let p = o; p; p = p.parent) if (p === a) return true; return false; };
  const [L, R] = g.arms;
  g.root.traverseVisible(o => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    if (under(o, g.head)) parts.head.push(o);
    else if (under(o, g.torso) || under(o, L.upper) || o === L.fore || o === L.elbow || o === L.hand) parts.torso.push(o);
    else if (under(o, R.upper)) parts.upper.push(o);
    else if (o === R.fore || o === R.elbow || o === R.hand) parts.fore.push(o);
    else if (!under(o, g.club) && !under(o, g.handBits)) parts.lower.push(o);
  });
  const S = new THREE.Vector3(), E = R.elbow.position.clone(), H = R.hand.position.clone(); g.shoulderAnchors[1].getWorldPosition(S);
  const torsoPos = g.torso.getWorldPosition(new THREE.Vector3()), headPos = g.head.position.clone(), shoulder = g.shoulderAnchors[1].position.clone();
  const mk = (list, frame) => new THREE.Mesh(bake(list, frame), material);
  const root = new THREE.Group(), lower = mk(parts.lower, new THREE.Matrix4()), torso = new THREE.Group(), head = new THREE.Group();
  torso.position.copy(torsoPos); torso.add(mk(parts.torso, g.torso.matrixWorld));
  head.position.copy(headPos); head.add(mk(parts.head, g.head.matrixWorld)); torso.add(head);
  const upper = mk(parts.upper, limbFrame(S, E)), fore = mk(parts.fore, limbFrame(E, H));
  root.add(lower, torso, upper, fore);
  return { root, torso, head, upper, fore, shoulder };
}

export function createCommentators(scene, booth, ground) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const floor = ground(booth.x, booth.z) + BOOTH_FLOOR + 0.06, fx = Math.sin(booth.yaw), fz = Math.cos(booth.yaw), sx = Math.cos(booth.yaw), sz = -Math.sin(booth.yaw);
  const S = new THREE.Vector3(), E = new THREE.Vector3();
  const people = PEOPLE.map((P, i) => {
    const f = buildFigure(P, material), side = i === 0 ? -SIDE : SIDE;
    f.root.position.set(booth.x + fx * SEAT_FWD + sx * side, floor, booth.z + fz * SEAT_FWD + sz * side);
    f.root.rotation.y = booth.yaw - Math.PI / 2; // facing out of the booth, at the course
    scene.add(f.root);
    // the other one is on Gordon's left and Linda's right (turning the head left is +yaw)
    const p = { f, dir: i === 0 ? 1 : -1, yaw: 0, pitch: -0.05, lean: 0.06, look: 'course', lookT: 1 + i * 2.3, seed: i * 7.1, hand: new THREE.Vector3(0.5, HAND_Y, 0.16) };
    place(p, true); return p;
  });
  // the torso leans, the head turns, and the right arm reaches for the hand's spot (two-bone IK)
  function place(p, first) {
    const f = p.f;
    f.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -p.lean); f.head.rotation.set(0, p.yaw, p.pitch);
    S.copy(f.shoulder).applyQuaternion(f.torso.quaternion).add(f.torso.position);
    E.copy(elbowAt(S, p.hand, 1));
    f.upper.position.copy(S); f.upper.quaternion.setFromUnitVectors(Y, E.clone().sub(S).normalize());
    f.fore.position.copy(E); f.fore.quaternion.setFromUnitVectors(Y, p.hand.clone().sub(E).normalize());
    if (first) f.root.updateMatrixWorld(true);
  }
  let t = 0, far = false;
  return {
    people,
    update(dt, time, cam, speaker = -1) {
      t += dt;
      const d = cam ? Math.hypot(cam.x - booth.x, cam.z - booth.z) : 0;
      const hide = d > SHOW_FAR; if (hide !== far) { far = hide; for (const p of people) p.f.root.visible = !hide; }
      if (d > ANIM_NEAR) return; // a still pose from further away
      people.forEach((p, i) => {
        const talking = speaker === i, listening = speaker >= 0 && !talking;
        p.lookT -= dt;
        if (p.lookT <= 0) { const r = Math.random(); p.look = r < 0.45 ? 'course' : r < 0.75 ? 'other' : 'notes'; p.lookT = 2.5 + Math.random() * 4; }
        // where they look: the course, the other one, or their notes; the one listening nods along now and then
        let ty, tp = -0.05, tl = 0.06;
        if (talking) { ty = 0.15 * Math.sin(t * 0.7 + p.seed); tp = -0.02; tl = 0.14; }
        else if (listening) { ty = p.dir * 0.75; tl = 0.09; if (Math.sin(t * 0.9 + p.seed) > 0.3) tp = -0.06 - 0.07 * Math.max(0, Math.sin(t * 6)); }
        else if (p.look === 'other') ty = p.dir * 0.7;
        else if (p.look === 'notes') { ty = -p.dir * 0.15; tp = -0.5; tl = 0.16; }
        else ty = 0.2 * Math.sin(t * 0.4 + p.seed);
        const k = Math.min(1, dt * 3);
        p.yaw += (ty - p.yaw) * k; p.pitch += (tp - p.pitch) * Math.min(1, dt * 8); p.lean += (tl - p.lean) * Math.min(1, dt * 1.5);
        // the right hand talks; otherwise it rests on the desk
        const gx = talking ? 0.4 + 0.05 * Math.sin(t * 3.1 + p.seed) : 0.5, gy = talking ? HAND_Y + 0.12 + 0.07 * Math.abs(Math.sin(t * 4.3)) : HAND_Y, gz = talking ? 0.2 + 0.05 * Math.sin(t * 2.3) : 0.16;
        p.hand.x += (gx - p.hand.x) * k; p.hand.y += (gy - p.hand.y) * k; p.hand.z += (gz - p.hand.z) * k;
        place(p);
      });
    },
    dispose() { for (const p of people) { scene.remove(p.f.root); p.f.root.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); } material.dispose(); },
  };
}
