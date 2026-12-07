// rangeProps.js: practice bays, target greens with waving flags, distance boards, nets,
// a small shed, practice balls scattered on the grass and the ball-picker cart.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';
import { matTexture, woodTexture, signTexture, netTexture } from './textures.js';
import { BAY_COUNT, BAY_SPACING, bayX, TARGETS, RANGE, BOARD_YARDS, BOARD_METRES, fieldHalfWidth, height } from '../range.js';
import { M_TO_YD } from '../units.js';

const lam = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
function box(w, h, d, m, x, y, z, cast = true) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; }

// A flag on a pole whose cloth waves in the wind (vertices updated each frame).
export class Flag {
  constructor(color, poleH = 2.3) {
    this.group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, poleH, 6), lam(0xf4f4f0));
    pole.position.y = poleH / 2; pole.castShadow = true; this.group.add(pole);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 6), lam(0xe8412c)); stripe.position.y = poleH * 0.55; this.group.add(stripe);
    this.geo = new THREE.PlaneGeometry(0.75, 0.48, 10, 4);
    this.base = this.geo.attributes.position.array.slice();
    this.cloth = new THREE.Mesh(this.geo, lam(color, { side: THREE.DoubleSide }));
    this.cloth.castShadow = true;
    this.clothPivot = new THREE.Group(); this.clothPivot.position.y = poleH - 0.26;
    this.clothPivot.add(this.cloth); this.group.add(this.clothPivot);
    this.phase = Math.random() * 10;
  }
  update(time, wind) {
    const s = Math.hypot(wind.x, wind.z);
    // flag points downwind (world yaw); the group may be rotated, so undo that
    const yawW = Math.atan2(wind.x, wind.z);
    this.clothPivot.rotation.y = (s < 0.2 ? 0.6 : yawW - Math.PI / 2) - this.group.rotation.y;
    const p = this.geo.attributes.position.array, b = this.base;
    const amp = 0.03 + Math.min(0.09, s * 0.012), droop = Math.max(0, 0.6 - s * 0.1);
    for (let i = 0; i < p.length; i += 3) {
      const u = (b[i] + 0.375) / 0.75; // 0 at the pole, 1 at the free end
      p[i] = b[i] + 0.375 - u * droop * 0.25;
      p[i + 1] = b[i + 1] - u * u * droop * 0.35;
      p[i + 2] = Math.sin(time * (3 + s * 0.6) - u * 5 + this.phase) * amp * u * 3;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

function buildBays(group) {
  const matTex = matTexture();
  const matMat = lam(0xffffff, { map: matTex });
  const wood = woodTexture('#9a6a3c'); wood.repeat.set(1, 1);
  const woodMat = lam(0xffffff, { map: wood });
  const deckMat = lam(0x8b8f86);
  const totalW = BAY_COUNT * BAY_SPACING + 2;
  // concrete deck the mats sit on, and a rubber kerb in front
  group.add(box(totalW, 0.12, 5.2, deckMat, 0, 0.0, 0.8, false));
  group.add(box(totalW, 0.08, 0.25, lam(0x3a3f3a), 0, 0.02, -1.95, false));
  for (let i = 0; i < BAY_COUNT; i++) {
    const x = bayX(i);
    const mat = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.05, 2.2), [lam(0x2f6e2c), lam(0x2f6e2c), matMat, lam(0x2f6e2c), lam(0x2f6e2c), lam(0x2f6e2c)]);
    mat.position.set(x, 0.07, 0); mat.receiveShadow = true; group.add(mat);
    // ball tray
    group.add(box(0.38, 0.12, 0.38, lam(0x2d3a4a), x - 1.25, 0.12, 0.9));
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.021, 6, 5), lam(0xffffff), 14);
    const m = new THREE.Matrix4(), r = mulberry32(i + 1);
    for (let k = 0; k < 14; k++) { m.makeTranslation(x - 1.25 + (r() - 0.5) * 0.28, 0.2 + r() * 0.02, 0.9 + (r() - 0.5) * 0.28); balls.setMatrixAt(k, m); }
    group.add(balls);
  }
  // wooden dividers between bays
  for (let i = 0; i <= BAY_COUNT; i++) {
    const x = bayX(0) - BAY_SPACING / 2 + i * BAY_SPACING;
    group.add(box(0.1, 1.05, 2.6, woodMat, x, 0.58, 0.5));
    group.add(box(0.14, 0.08, 2.7, lam(0x6e4a28), x, 1.12, 0.5));
    // bay number sign on a post at the back corner of each bay (out of the camera's way)
    if (i < BAY_COUNT) {
      const sx = bayX(i) - 1.75, sz = 3.0;
      group.add(box(0.07, 1.7, 0.07, lam(0x5a3d24), sx, 0.85, sz));
      const tex = signTexture([String(i + 1)], { w: 128, h: 96, bg: '#1d5a35', fg: '#ffffff', borderColor: '#f4f7f2' });
      const signMat = new THREE.MeshBasicMaterial({ map: tex });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.38), signMat);
      front.position.set(sx, 1.62, sz + 0.045); group.add(front);
      const back = front.clone(); back.rotation.y = Math.PI; back.position.z = sz - 0.045; group.add(back);
      group.add(box(0.56, 0.42, 0.08, lam(0xf4f7f2), sx, 1.62, sz));
    }
  }
  // a small shed behind
  const shed = new THREE.Group();
  shed.add(box(7, 3, 5, lam(0xe9e1cf), 0, 1.5, 0));
  const r1 = box(7.6, 0.14, 3.2, lam(0x8e3b2e), 0, 3.4, 1.2); r1.rotation.x = 0.5; shed.add(r1);
  const r2 = box(7.6, 0.14, 3.2, lam(0x8e3b2e), 0, 3.4, -1.2); r2.rotation.x = -0.5; shed.add(r2);
  shed.add(box(1.2, 2.1, 0.1, lam(0x5a3d24), 0, 1.05, -2.52));
  shed.position.set(-24, 0, 14); shed.rotation.y = 0.2; group.add(shed);
}

function buildTargets(group, flags) {
  for (const t of TARGETS) {
    const f = new Flag(t.color, 2.6);
    f.group.position.set(t.flagX, height(t.flagX, t.flagZ), t.flagZ);
    group.add(f.group); flags.push(f);
    // white cup ring under the flag
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.054, 0.075, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ring.position.set(t.flagX, height(t.flagX, t.flagZ) + 0.012, t.flagZ); group.add(ring);
    const cup = new THREE.Mesh(new THREE.CircleGeometry(0.054, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c140e }));
    cup.position.set(t.flagX, height(t.flagX, t.flagZ) + 0.01, t.flagZ); group.add(cup);
  }
}

// Distance boards: rebuilt when the units change
export function buildBoards(units) {
  const g = new THREE.Group();
  const list = units === 'metres' ? BOARD_METRES.map(v => ({ v, m: v })) : BOARD_YARDS.map(v => ({ v, m: v / M_TO_YD }));
  const label = units === 'metres' ? 'M' : 'YDS';
  const colors = ['#e8412c', '#ffd23f', '#2a7bff', '#ffffff', '#ff8a1f', '#7a4dd8'];
  list.forEach((b, i) => {
    const z = -b.m;
    for (const side of [-1, 1]) {
      const x = side * (fieldHalfWidth(z) - 3);
      const y = height(x, z);
      const sg = new THREE.Group();
      sg.position.set(x, y, z);
      sg.rotation.y = -side * 0.25; // turned slightly towards the middle
      const post = lam(0xf4f4f0);
      sg.add(box(0.14, 2.2, 0.14, post, -1.3, 1.1, 0)); sg.add(box(0.14, 2.2, 0.14, post, 1.3, 1.1, 0));
      const tex = signTexture([String(b.v), label], { w: 256, h: 160, bg: colors[i % colors.length], fg: i % colors.length === 3 ? '#1d3b2a' : (i % colors.length === 1 ? '#1d3b2a' : '#ffffff'), borderColor: '#ffffff' });
      const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 0.1), [post, post, post, post, lam(0xffffff, { map: tex }), lam(0x3b3b36)]);
      board.position.y = 2.6; board.castShadow = true; board.rotation.y = 0;
      // face the bays (+z)
      sg.add(board);
      g.add(sg);
    }
  });
  return g;
}

function buildNets(group) {
  const poleMat = lam(0x3d4440);
  const net = netTexture();
  const z0 = 8, z1 = RANGE.endZ, H = 22;
  for (const side of [-1, 1]) {
    const x = side * RANGE.netX;
    for (let z = z0; z >= z1; z -= 25) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, H, 6), poleMat);
      pole.position.set(x, height(x, z) + H / 2, z); pole.castShadow = true; group.add(pole);
    }
    const len = z0 - z1;
    const t = net.clone(); t.repeat.set(len / 1.2, H / 1.2); t.needsUpdate = true;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(len, H - 1), new THREE.MeshLambertMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.02 }));
    plane.rotation.y = Math.PI / 2; plane.position.set(x, H / 2 + 0.5 + height(x, (z0 + z1) / 2) * 0.5, (z0 + z1) / 2);
    group.add(plane);
  }
}

// Practice balls lying on the range (they make it look used)
function buildRangeBalls(group, world) {
  const rnd = mulberry32(404), list = [];
  for (let i = 0; i < 900; i++) {
    const z = -(25 + Math.pow(rnd(), 0.8) * 230), x = (rnd() - 0.5) * 2 * fieldHalfWidth(z) * 0.9;
    const s = world.surf(x, z); if (s !== 'fairway' && s !== 'fringe' && s !== 'green') continue;
    list.push([x, world.height(x, z) + 0.02, z]);
  }
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), lam(0xf6f6f0, { emissive: 0x333333 }), list.length);
  const m = new THREE.Matrix4();
  list.forEach((p, i) => { m.makeTranslation(p[0], p[1], p[2]); mesh.setMatrixAt(i, m); });
  group.add(mesh);
}

// Ball-picker cart: a little tractor with a cage cab towing a picker gang, driving loops.
export class PickerCart {
  constructor(scene, world) {
    this.world = world;
    const g = new THREE.Group();
    const body = lam(0xf2c230), dark = lam(0x2b2f33), cage = lam(0x3d4440);
    g.add(box(1.3, 0.55, 2.0, body, 0, 0.6, 0));
    g.add(box(1.1, 0.35, 0.8, body, 0, 0.6, -1.2));
    g.add(box(1.2, 0.08, 1.4, cage, 0, 2.0, 0.15));
    for (const sx of [-0.55, 0.55]) for (const sz of [-0.5, 0.8]) g.add(box(0.06, 1.1, 0.06, cage, sx, 1.45, sz));
    const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.22, 12).rotateZ(Math.PI / 2);
    this.wheels = [];
    for (const sx of [-0.72, 0.72]) for (const sz of [-0.9, 0.75]) { const w = new THREE.Mesh(wheelGeo, dark); w.position.set(sx, 0.33, sz); w.castShadow = true; g.add(w); this.wheels.push(w); }
    // picker gang behind
    const gang = new THREE.Group(); gang.position.z = 2.2;
    gang.add(box(2.6, 0.1, 0.1, cage, 0, 0.45, -0.4));
    for (let i = 0; i < 4; i++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.55, 10).rotateZ(Math.PI / 2), lam(0x6d7570)); d.position.set(-0.9 + i * 0.6, 0.22, 0); d.castShadow = true; gang.add(d); }
    g.add(gang);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
    this.group = g;
    // route: a loop down the left, across, up the right
    this.route = [[-40, -40], [-48, -120], [-35, -200], [0, -235], [35, -200], [50, -120], [38, -45], [0, -70]];
    this.s = 0; this.speed = 3.2;
    let L = 0; this.cum = [0];
    for (let i = 0; i < this.route.length; i++) { const a = this.route[i], b = this.route[(i + 1) % this.route.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); this.cum.push(L); }
    this.len = L;
  }
  pointAt(s) {
    s = ((s % this.len) + this.len) % this.len;
    for (let i = 0; i < this.route.length; i++) if (s <= this.cum[i + 1]) {
      const a = this.route[i], b = this.route[(i + 1) % this.route.length], t = (s - this.cum[i]) / (this.cum[i + 1] - this.cum[i]);
      // smooth corners with a quadratic blend towards the next segment
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    return this.route[0];
  }
  update(dt) {
    this.s += this.speed * dt;
    const p = this.pointAt(this.s), q = this.pointAt(this.s + 4);
    const y = this.world.height(p[0], p[1]);
    this.group.position.set(p[0], y, p[1]);
    const want = Math.atan2(q[0] - p[0], q[1] - p[1]) + Math.PI;
    let d = want - this.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.group.rotation.y += d * Math.min(1, dt * 2);
    for (const w of this.wheels) w.rotation.x -= this.speed * dt / 0.33;
  }
}

export function buildRangeProps(scene, world, units) {
  const group = new THREE.Group();
  const flags = [];
  buildBays(group);
  buildTargets(group, flags);
  buildNets(group);
  buildRangeBalls(group, world);
  group.traverse(o => { if (o.isMesh && o.castShadow === undefined) o.castShadow = true; });
  scene.add(group);
  let boards = buildBoards(units); scene.add(boards);
  const cart = new PickerCart(scene, world);
  return {
    group, flags, cart,
    setUnits(u) { scene.remove(boards); boards.traverse(o => { if (o.geometry) o.geometry.dispose(); }); boards = buildBoards(u); scene.add(boards); },
    update(dt, time, wind) { for (const f of flags) f.update(time, wind); cart.update(dt); },
  };
}
