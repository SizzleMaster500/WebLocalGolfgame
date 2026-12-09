// greenRead.js: reading a green with little balls that roll downhill (the course, and the range's practice green).
// Each ball fades in, rolls a metre or two downhill and fades out, then starts again somewhere else. It leaves a short
// tail of three smaller balls behind it (where it was 0.15, 0.3 and 0.45 s ago), so the direction reads at a glance.
// Colour by steepness: white on the flat (under 1%), yellow at 2%, orange at 3%, red from 4%.
// Half the balls run in a strip 1.5 m each side of the line from your ball to the hole; the rest cover the green.
// Sizes follow the camera, so a ball is always about 6 to 8 pixels across, from the putting camera to 40 m away.
// Three instanced meshes in all (balls, tails, shadows): a few hundred balls cost almost nothing.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';

const HIST = 10, HIST_DT = 0.05;  // where each ball was, every 0.05 s for the last 0.5 s
const TAIL = [[3, 0.72], [6, 0.52], [9, 0.36]]; // tail balls: how far back (in history steps) and their size
const VMAX = 0.6;                 // m/s: even steep parts stay readable
// white, yellow, orange, red by slope (fraction: 0.01 = 1%)
const STOPS = [[0.01, [1, 1, 1]], [0.02, [1, 0.92, 0.25]], [0.03, [1, 0.55, 0.12]], [0.04, [0.95, 0.16, 0.12]]];
export function slopeColor(s, out) {
  if (s <= STOPS[0][0]) return out.setRGB(...STOPS[0][1]);
  for (let i = 1; i < STOPS.length; i++) if (s <= STOPS[i][0]) {
    const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], k = (s - a) / (b - a);
    return out.setRGB(ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k);
  }
  return out.setRGB(...STOPS[STOPS.length - 1][1]);
}
// the size of a reading ball at a distance from the camera (radius in metres)
export const readRadius = d => Math.max(0.035, d * 0.004);

export class GreenReader {
  // green: { x, z, r (rough radius), dist(x, z) (negative on the green) }; world: grad(x, z); ground(x, z): the drawn ground height
  constructor(scene, green, world, ground, seed = 1) {
    this.green = green; this.world = world; this.ground = ground;
    const R = green.r + 3, cells = [];
    for (let x = green.x - R; x <= green.x + R; x += 1) for (let z = green.z - R; z <= green.z + R; z += 1) if (green.dist(x + 0.5, z + 0.5) < 1.0) cells.push([x, z]);
    this.cells = cells;
    const N = this.N = Math.min(400, Math.max(250, cells.length));
    const geo = new THREE.SphereGeometry(1, 10, 7), mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
    this.balls = new THREE.InstancedMesh(geo, mat, N); this.balls.renderOrder = 8; this.balls.frustumCulled = false;
    this.tails = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), N * TAIL.length); this.tails.renderOrder = 8; this.tails.frustumCulled = false;
    const sgeo = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2), smat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false });
    this.shadows = new THREE.InstancedMesh(sgeo, smat, N); this.shadows.renderOrder = 7; this.shadows.frustumCulled = false;
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < N; i++) this.balls.setColorAt(i, c);
    for (let i = 0; i < N * TAIL.length; i++) this.tails.setColorAt(i, c);
    this.rnd = mulberry32(seed * 31 + 7);
    this.line = null; // { ax, az, bx, bz }: from your ball to the hole
    this.dots = [];
    for (let i = 0; i < N; i++) { const d = { i, hx: new Float32Array(HIST), hz: new Float32Array(HIST), ht: 0 }; this.spawn(d); d.age = this.rnd() * d.life; this.dots.push(d); }
    this.obj = new THREE.Group(); this.obj.add(this.shadows, this.tails, this.balls); this.obj.visible = false; scene.add(this.obj);
    this.M = new THREE.Matrix4(); this.C = new THREE.Color(); this.v = new THREE.Vector3();
  }
  // where to start a ball: odd ones anywhere on the green, even ones near the line of the putt
  spawn(d) {
    const g = this.green, rnd = this.rnd, L = this.line;
    let ok = false;
    if (L && d.i % 2 === 0) {
      const lx = L.bx - L.ax, lz = L.bz - L.az, len = Math.hypot(lx, lz) || 1, px = -lz / len, pz = lx / len;
      for (let k = 0; k < 8 && !ok; k++) {
        const t = -0.1 + rnd() * 1.2, o = (rnd() * 2 - 1) * 1.5, x = L.ax + lx * t + px * o, z = L.az + lz * t + pz * o;
        if (g.dist(x, z) < 0.6) { d.x = x; d.z = z; ok = true; }
      }
    }
    for (let k = 0; k < 12 && !ok; k++) {
      const c = this.cells[Math.floor(rnd() * this.cells.length)], x = c[0] + rnd(), z = c[1] + rnd();
      if (g.dist(x, z) < 1.0) { d.x = x; d.z = z; ok = true; }
    }
    if (!ok) { d.x = g.x; d.z = g.z; }
    d.age = 0; d.dist = 0; d.reach = 1 + rnd() * 1.2; d.life = 2.5 + rnd() * 1.5;
    d.hx.fill(d.x); d.hz.fill(d.z); d.ht = 0;
  }
  setLine(ax, az, bx, bz) { this.line = ax == null ? null : { ax, az, bx, bz }; }
  set visible(v) { this.obj.visible = v; }
  get visible() { return this.obj.visible; }
  update(dt, camera) {
    if (!this.obj.visible || !dt) return;
    const W = this.world, g = this.green, M = this.M, C = this.C, cam = camera.position, v = this.v;
    for (const d of this.dots) {
      d.age += dt;
      const gr = W.grad(d.x, d.z), s = Math.hypot(gr[0], gr[1]);
      const sp = Math.min(VMAX, 0.03 + s * 20); // creeping on the flat, running on steep slopes
      if (s > 1e-5) { d.x -= gr[0] / s * sp * dt; d.z -= gr[1] / s * sp * dt; d.dist += sp * dt; }
      d.ht += dt;
      while (d.ht >= HIST_DT) { d.ht -= HIST_DT; d.hx.copyWithin(1, 0); d.hz.copyWithin(1, 0); d.hx[0] = d.x; d.hz[0] = d.z; }
      if (d.age > d.life || d.dist > d.reach || g.dist(d.x, d.z) > 1.2) this.spawn(d);
      const fade = Math.max(0, Math.min(1, d.age * 2.5, (d.life - d.age) * 2.5, (d.reach - d.dist) * 3));
      const y = this.ground(d.x, d.z);
      const r = readRadius(v.set(d.x, y, d.z).distanceTo(cam)) * fade;
      M.makeScale(r, r, r).setPosition(d.x, y + r, d.z); this.balls.setMatrixAt(d.i, M);
      M.makeScale(r * 0.95, 1, r * 0.95).setPosition(d.x + r * 0.3, y + 0.003, d.z + r * 0.3); this.shadows.setMatrixAt(d.i, M);
      slopeColor(s, C); this.balls.setColorAt(d.i, C);
      for (let k = 0; k < TAIL.length; k++) {
        const [h, sz] = TAIL[k], tx = d.hx[h], tz = d.hz[h], tr = r * sz * (Math.hypot(tx - d.x, tz - d.z) > r * 0.5 ? 1 : 0); // no tail until it has moved
        M.makeScale(tr, tr, tr).setPosition(tx, this.ground(tx, tz) + tr, tz); this.tails.setMatrixAt(d.i * TAIL.length + k, M); this.tails.setColorAt(d.i * TAIL.length + k, C);
      }
    }
    this.balls.instanceMatrix.needsUpdate = true; this.shadows.instanceMatrix.needsUpdate = true; this.tails.instanceMatrix.needsUpdate = true;
    this.balls.instanceColor.needsUpdate = true; this.tails.instanceColor.needsUpdate = true;
  }
  // where the balls are right now (for the zoomed map)
  points() {
    const a = this.balls.instanceMatrix.array, out = [];
    for (let i = 0; i < this.N; i++) out.push([a[i * 16 + 12], a[i * 16 + 14]]);
    return out;
  }
  dispose() {
    this.obj.parent && this.obj.parent.remove(this.obj);
    this.balls.geometry.dispose(); this.shadows.geometry.dispose();
    this.balls.dispose(); this.tails.dispose(); this.shadows.dispose();
  }
}
