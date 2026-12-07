// ragdoll.js: a simple Verlet ragdoll for a golfer knocked over by a cart. No physics library:
// 14 points (head, chest, shoulders, elbows, hands, hips, knees, feet) joined by sticks of fixed length,
// with extra stiff sticks across the chest and hips so the body doesn't fold up.
// Each step: gravity, then a few rounds of the stick constraints, then the ground (with friction).
import * as THREE from 'three';

export const POINTS = ['head', 'chest', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'knL', 'knR', 'ftL', 'ftR'];
const IDX = Object.fromEntries(POINTS.map((n, i) => [n, i]));
const STICKS = [
  ['head', 'chest'], ['head', 'shL'], ['head', 'shR'],
  ['chest', 'shL'], ['chest', 'shR'], ['shL', 'shR'],
  ['chest', 'hipL'], ['chest', 'hipR'], ['hipL', 'hipR'],
  ['shL', 'hipL'], ['shR', 'hipR'], ['shL', 'hipR'], ['shR', 'hipL'], // stiff: the torso keeps its shape
  ['shL', 'elL'], ['elL', 'haL'], ['shR', 'elR'], ['elR', 'haR'],
  ['hipL', 'knL'], ['knL', 'ftL'], ['hipR', 'knR'], ['knR', 'ftR'],
  ['shL', 'haL', 'max'], ['shR', 'haR', 'max'], ['hipL', 'ftL', 'max'], ['hipR', 'ftR', 'max'], // limbs can bend, but not past straight
];
const STEP = 1 / 60, ITER = 5, GRAV = 9.81, RAD = 0.07;

export class Ragdoll {
  // pts: world positions (THREE.Vector3) in POINTS order. vel: push {x, y, z} in m/s. spin: rad/s about the vertical.
  // ground(x, z): ground height. onThud(speed): called when the body first hits the ground.
  constructor(pts, vel, spin, ground, onThud) {
    this.p = pts.map(v => v.clone());
    this.o = pts.map(v => v.clone());
    this.ground = ground; this.onThud = onThud; this.thudded = false;
    const c = this.center(), low = Math.min(...this.p.map(v => v.y));
    // the old positions carry the starting velocity: the push plus a spin about the body's middle.
    // A cart hits low, so the legs get more of the push than the head: the legs are swept out and the body tips over.
    this.p.forEach((v, i) => {
      const rx = v.x - c.x, rz = v.z - c.z, k = 1.35 - 0.85 * Math.min(1, (v.y - low) / 1.7);
      const vx = vel.x * k - spin * rz, vz = vel.z * k + spin * rx, vy = vel.y * (0.7 + 0.5 * (1.35 - k));
      this.o[i].set(v.x - vx * STEP, v.y - vy * STEP, v.z - vz * STEP);
    });
    this.len = STICKS.map(([a, b]) => this.p[IDX[a]].distanceTo(this.p[IDX[b]]));
    this.acc = 0; this.t = 0; this.still = 0;
  }
  center() { const c = new THREE.Vector3(); this.p.forEach(v => c.add(v)); return c.multiplyScalar(1 / this.p.length); }
  point(name) { return this.p[IDX[name]]; }
  // how fast the body is moving (m/s, the fastest point)
  speed() { let m = 0; for (let i = 0; i < this.p.length; i++) m = Math.max(m, this.p[i].distanceTo(this.o[i]) / STEP); return m; }
  update(dt) {
    this.t += dt; this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
    this.still = this.speed() < 0.6 && this.onGround ? this.still + dt : 0;
  }
  step() {
    const P = this.p, O = this.o;
    for (let i = 0; i < P.length; i++) {
      const v = P[i], o = O[i];
      const vx = (v.x - o.x) * 0.995, vy = (v.y - o.y) * 0.995, vz = (v.z - o.z) * 0.995;
      o.copy(v);
      v.x += vx; v.y += vy - GRAV * STEP * STEP; v.z += vz;
    }
    for (let k = 0; k < ITER; k++) {
      for (let s = 0; s < STICKS.length; s++) {
        const [an, bn, kind] = STICKS[s], a = P[IDX[an]], b = P[IDX[bn]];
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1e-6, L = this.len[s];
        if (kind === 'max' && d <= L) continue;
        const f = (d - L) / d * 0.5;
        a.x += dx * f; a.y += dy * f; a.z += dz * f;
        b.x -= dx * f; b.y -= dy * f; b.z -= dz * f;
      }
      this.collide();
    }
  }
  collide() {
    const P = this.p, O = this.o;
    let ground = false, hitV = 0;
    for (let i = 0; i < P.length; i++) {
      const v = P[i], g = this.ground(v.x, v.z) + RAD;
      if (v.y < g) {
        hitV = Math.max(hitV, (O[i].y - v.y) / STEP);
        v.y = g; ground = true;
        // friction: slide less along the ground
        O[i].x = v.x - (v.x - O[i].x) * 0.55; O[i].z = v.z - (v.z - O[i].z) * 0.55;
        if (O[i].y < v.y - 0.02) O[i].y = v.y - (v.y - O[i].y) * 0.3; // a small bounce, not a trampoline
      }
    }
    // the first hit of the chest or hips is the thud
    const torsoDown = [IDX.chest, IDX.hipL, IDX.hipR].some(i => P[i].y <= this.ground(P[i].x, P[i].z) + RAD + 0.01);
    if (torsoDown && !this.thudded) { this.thudded = true; if (this.onThud) this.onThud(hitV); }
    this.onGround = ground;
  }
}
