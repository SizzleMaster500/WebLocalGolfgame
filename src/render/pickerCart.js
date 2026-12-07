// pickerCart.js: the range's ball-picker, a small utility vehicle with a seated driver in a wire
// cage, towing a gang of picker reels. It drives a smooth loop around the target greens, slowing
// down for the bends; the front wheels steer and every wheel and reel turns as it rolls.
import * as THREE from 'three';
import { Golfer } from '../golfer.js';
import { TARGETS } from '../range.js';

const lam = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
function box(w, h, d, m, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }
function bar(a, b, r, m) { // a thin rod between two points
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 5), m);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  o.castShadow = true; return o;
}

const WHEEL_R = 0.3, WHEELBASE = 1.7, REEL_R = 0.2;
// The loop it drives, well clear of every target green and its bunkers (x, z in metres)
const ROUTE = [[-24, -32], [-36, -80], [-44, -150], [-30, -232], [0, -252], [32, -232], [44, -150], [40, -100], [30, -70], [8, -42]];
export const STAFF_GREEN = '#1f7a3a';

function wheelMesh(rubber, hub) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.24, 16).rotateZ(Math.PI / 2), rubber);
  tyre.castShadow = true; g.add(tyre);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.25, 10).rotateZ(Math.PI / 2), hub); g.add(cap);
  // tread blocks so you can see it turning
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const t = box(0.26, 0.05, 0.07, rubber, 0, Math.cos(a) * WHEEL_R, Math.sin(a) * WHEEL_R); t.rotation.x = -a; g.add(t);
  }
  const spoke = box(0.255, 0.27, 0.05, hub, 0, 0, 0); g.add(spoke);
  return g;
}

export class PickerCart {
  constructor(scene, world) {
    this.world = world;
    const yellow = lam(0xf2c230), dark = lam(0x2b2f33), steel = lam(0x8a948f), cageM = lam(0x3d4440), seatM = lam(0x23262a), rubber = lam(0x1c1d20), hubM = lam(0xd8dcd6);
    // the vehicle; local +Z is forward
    const v = new THREE.Group();
    this.vehicle = v;
    const chassis = new THREE.Group(); v.add(chassis); this.chassis = chassis;
    chassis.add(box(1.25, 0.22, 2.5, dark, 0, 0.42, 0.05));                 // frame
    chassis.add(box(1.3, 0.42, 0.95, yellow, 0, 0.72, 0.95));               // bonnet over the front axle
    chassis.add(box(1.32, 0.08, 0.95, yellow, 0, 0.95, 0.95));
    chassis.add(box(0.9, 0.12, 0.05, lam(0x222222), 0, 0.7, 1.43));        // grille
    for (const sx of [-0.45, 0.45]) chassis.add(box(0.16, 0.1, 0.04, lam(0xfff6c8, { emissive: 0x554d20 }), sx, 0.82, 1.44)); // lamps
    chassis.add(box(1.36, 0.06, 0.5, yellow, 0, 0.66, 0.95 + 0.0));         // mudguard line
    chassis.add(box(1.3, 0.3, 0.8, yellow, 0, 0.67, -0.95));                // rear body over the back axle
    chassis.add(box(1.0, 0.05, 1.0, lam(0x4b5048), 0, 0.55, 0.0));          // floor
    // seat
    chassis.add(box(0.6, 0.12, 0.5, seatM, 0, 0.98, -0.28));
    chassis.add(box(0.6, 0.55, 0.1, seatM, 0, 1.28, -0.55));
    chassis.add(box(0.3, 0.42, 0.3, dark, 0, 0.75, -0.28));                 // seat box
    // wire cage around the driver: corner posts, a roof frame and a mesh of thin bars
    const cz0 = -0.68, cz1 = 0.52, cx = 0.62, y0 = 0.55, y1 = 2.05;
    const P = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const x of [-cx, cx]) for (const z of [cz0, cz1]) chassis.add(bar(P(x, y0, z), P(x, y1, z), 0.03, cageM));
    for (const x of [-cx, cx]) chassis.add(bar(P(x, y1, cz0), P(x, y1, cz1), 0.025, cageM));
    for (const z of [cz0, cz1]) chassis.add(bar(P(-cx, y1, z), P(cx, y1, z), 0.025, cageM));
    const wire = 0.008;
    for (let i = 1; i < 7; i++) { // roof mesh
      const x = -cx + i * (2 * cx / 7); chassis.add(bar(P(x, y1, cz0), P(x, y1, cz1), wire, cageM));
    }
    for (let i = 1; i < 6; i++) { const z = cz0 + i * (cz1 - cz0) / 6; chassis.add(bar(P(-cx, y1, z), P(cx, y1, z), wire, cageM)); }
    for (const x of [-cx, cx]) { // side mesh, open where you climb in
      for (let i = 1; i < 6; i++) { const y = 1.15 + i * (y1 - 1.15) / 6; chassis.add(bar(P(x, y, cz0), P(x, y, cz1), wire, cageM)); }
      for (let i = 1; i < 5; i++) { const z = cz0 + i * (cz1 - cz0) / 5; chassis.add(bar(P(x, 1.15, z), P(x, y1, z), wire, cageM)); }
    }
    for (let i = 0; i < 7; i++) { // front and back screens
      const x = -cx + (i + 0.5) * (2 * cx / 7);
      chassis.add(bar(P(x, 1.15, cz1), P(x, y1, cz1), wire, cageM));
      chassis.add(bar(P(x, y0 + 0.4, cz0), P(x, y1, cz0), wire, cageM));
    }
    for (let i = 0; i < 5; i++) { const y = 1.15 + (i + 0.5) * (y1 - 1.15) / 5; chassis.add(bar(P(-cx, y, cz1), P(cx, y, cz1), wire, cageM)); chassis.add(bar(P(-cx, y, cz0), P(cx, y, cz0), wire, cageM)); }
    // wheels: the front pair steer
    this.wheels = []; this.steerPivots = [];
    for (const sx of [-0.68, 0.68]) for (const sz of [-WHEELBASE / 2 + 0.05, WHEELBASE / 2 + 0.05]) {
      const pivot = new THREE.Group(); pivot.position.set(sx, WHEEL_R, sz); v.add(pivot);
      const w = wheelMesh(rubber, hubM); pivot.add(w); this.wheels.push(w);
      if (sz > 0) this.steerPivots.push(pivot);
    }
    // driver: the golfer model in staff green, sitting, hands on the wheel
    this.driver = new Golfer({ shirt: STAFF_GREEN, cap: STAFF_GREEN, trousers: 0x3b3f36 });
    this.driver.root.position.set(0, 0.48, -0.33);
    this.driver.root.rotation.y = -Math.PI / 2; // the golfer faces its +X; the vehicle faces +Z
    chassis.add(this.driver.root);
    this.wheelSpec = { x: 0.5, y: 0.98, tilt: 1.0, r: 0.17 };
    const sw = this.wheelSpec;
    const steerBase = new THREE.Group(); steerBase.position.set(sw.x, sw.y, 0);
    steerBase.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.sin(sw.tilt), Math.cos(sw.tilt), 0));
    this.driver.body.add(steerBase);
    this.steeringWheel = new THREE.Group(); steerBase.add(this.steeringWheel);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(sw.r, 0.017, 6, 20), dark); this.steeringWheel.add(rim);
    this.steeringWheel.add(box(sw.r * 2, 0.025, 0.02, dark, 0, 0, 0));
    const column = bar(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.42), 0.02, dark); steerBase.add(column);
    // the gang of picker reels, towed on a drawbar
    const gang = new THREE.Group(); this.gang = gang;
    gang.add(box(0.06, 0.06, 1.3, steel, 0, 0.42, 0.75));            // drawbar (+Z points at the hitch)
    gang.add(box(3.0, 0.08, 0.1, steel, 0, 0.5, 0.15));               // cross beam
    this.reels = [];
    for (let i = 0; i < 5; i++) {
      const x = -1.2 + i * 0.6;
      const reel = new THREE.Group(); reel.position.set(x, REEL_R + 0.02, 0);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(REEL_R, REEL_R, 0.5, 12, 1, true).rotateZ(Math.PI / 2), lam(0x6d7570, { side: THREE.DoubleSide }));
      drum.castShadow = true; reel.add(drum);
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; const fin = box(0.5, 0.03, 0.12, lam(0x9aa39d), 0, Math.cos(a) * REEL_R, Math.sin(a) * REEL_R); fin.rotation.x = -a; reel.add(fin); }
      gang.add(reel); this.reels.push(reel);
      gang.add(bar(new THREE.Vector3(x, 0.5, 0.15), new THREE.Vector3(x, REEL_R + 0.02, 0), 0.02, steel));
    }
    // a wire basket on top, with the balls it has picked up
    gang.add(box(2.6, 0.04, 0.5, cageM, 0, 0.72, -0.05));
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 6, 4), lam(0xf6f6f0), 60), m = new THREE.Matrix4();
    for (let i = 0; i < 60; i++) { m.makeTranslation(-1.2 + (i % 20) * 0.125, 0.77 + Math.floor(i / 20) * 0.03, -0.2 + (i * 37 % 7) * 0.05); balls.setMatrixAt(i, m); }
    gang.add(balls);
    scene.add(v); scene.add(gang);

    // the route: a smooth closed curve, sampled evenly
    const curve = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
    this.pts = curve.getSpacedPoints(900); this.pts.pop();
    this.len = curve.getLength(); this.step = this.len / this.pts.length;
    this.s = 0; this.speed = 2; this.steer = 0; this.time = 0;
  }

  // position on the loop at distance s, and the heading there
  at(s) {
    const n = this.pts.length, f = (((s / this.step) % n) + n) % n, i = Math.floor(f), k = f - i;
    const a = this.pts[i], b = this.pts[(i + 1) % n];
    return new THREE.Vector3(a.x + (b.x - a.x) * k, 0, a.z + (b.z - a.z) * k);
  }
  heading(s) { const a = this.at(s - 0.5), b = this.at(s + 0.5); return Math.atan2(b.x - a.x, b.z - a.z); }
  curvature(s) { let d = this.heading(s + 1.5) - this.heading(s - 1.5); d = Math.atan2(Math.sin(d), Math.cos(d)); return d / 3; } // radians per metre

  update(dt) {
    this.time += dt;
    // slow down for the bends: look a little ahead for the tightest curve
    let kmax = 0; for (let a = 0; a <= 8; a += 2) kmax = Math.max(kmax, Math.abs(this.curvature(this.s + a)));
    const want = Math.max(1.4, Math.min(4.2, 4.2 - kmax * 70));
    this.speed += (want - this.speed) * Math.min(1, dt * (want < this.speed ? 1.6 : 0.6));
    const ds = this.speed * dt; this.s += ds;
    const W = this.world, v = this.vehicle;
    // vehicle: centre between the axles on the curve, pitched to the slope
    const p = this.at(this.s), yaw = this.heading(this.s);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const yF = W.height(p.x + fx * WHEELBASE / 2, p.z + fz * WHEELBASE / 2), yR = W.height(p.x - fx * WHEELBASE / 2, p.z - fz * WHEELBASE / 2);
    v.position.set(p.x, (yF + yR) / 2, p.z);
    v.rotation.set(0, 0, 0); v.rotateY(yaw); v.rotateX(-Math.atan2(yF - yR, WHEELBASE));
    // steering: the front wheels turn into the bend, the steering wheel turns more
    const k = this.curvature(this.s + 0.6);
    this.steer += (Math.atan(k * WHEELBASE) - this.steer) * Math.min(1, dt * 4);
    for (const pv of this.steerPivots) pv.rotation.y = this.steer;
    for (const w of this.wheels) w.rotation.x += ds / WHEEL_R;
    this.steeringWheel.rotation.z = this.steer * 5;
    // the driver looks into the turn and glances around now and then
    const glance = Math.sin(this.time * 0.37) * Math.sin(this.time * 0.11) * 0.5;
    this.driver.poseSeated(this.wheelSpec, this.steer * 5, this.steer * 2.5 + glance);
    // gang: its hitch follows behind the vehicle, its reels roll
    const hs = this.s - WHEELBASE / 2 - 0.45, gs = hs - 1.45;
    const h = this.at(hs), gp = this.at(gs);
    const gyaw = Math.atan2(h.x - gp.x, h.z - gp.z);
    this.gang.position.set(gp.x, W.height(gp.x, gp.z), gp.z);
    this.gang.rotation.set(0, gyaw, 0);
    for (const r of this.reels) r.rotation.x += ds / REEL_R;
  }
}
