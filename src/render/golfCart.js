// golfCart.js: a player's golf cart. The model takes its colours from the player's look
// (cosmetics.js) and carries their bag on the back. It drives with W/S (go / brake and reverse),
// A/D (steer) and Shift (boost), can't go onto greens, tees, bunkers or into water, is slower in
// the rough, and can drive itself along the cart path when called (C).
import * as THREE from 'three';
import { cleanPlate } from '../cosmetics.js';
import { logoMaterial } from './logo.js';
const LOGO_DISC = new THREE.CircleGeometry(0.13, 24);
import { mergeStatic } from './merge.js';
import { buildBag } from '../golfer.js';
import { moveCart, driveTo, WHEELBASE } from '../course/cartDrive.js';

const lam = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
function box(w, h, d, m, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }

// The beverage cart (after the real ones: a green canopy, a white insulated box bed and a glass display case of cold drinks at the back)
function buildBeverageBody(chassis, body, trim, roofM) {
  const white = lam(0xf3f4f0), steel = new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.8, roughness: 0.35 });
  const glass = lam(0xbfe3f2, { transparent: true, opacity: 0.3 });
  // long canopy over the seat and the display case, with a scalloped valance
  chassis.add(box(1.42, 0.07, 2.55, roofM, 0, 2.08, -0.32));
  chassis.add(box(1.42, 0.14, 0.05, body, 0, 1.97, 0.95)); chassis.add(box(1.42, 0.14, 0.05, body, 0, 1.97, -1.6));
  for (const sx of [-0.71, 0.71]) chassis.add(box(0.05, 0.14, 2.55, body, sx, 1.97, -0.32));
  // the box bed: an insulated white cabinet with a stainless counter
  chassis.add(box(1.24, 0.62, 1.0, white, 0, 0.7, -0.78));
  chassis.add(box(1.28, 0.04, 1.05, steel, 0, 1.03, -0.78));
  for (const sx of [-0.4, 0, 0.4]) chassis.add(box(0.36, 0.5, 0.02, steel, sx, 0.68, -1.29)); // flush door panels at the back
  // glass display case on top: frame, glass, two shelves of cans and bottles
  const fz = -0.78;
  for (const sx of [-0.57, 0.57]) for (const sz of [-0.26, 0.26]) chassis.add(box(0.04, 0.9, 0.04, steel, sx, 1.5, fz + sz));
  chassis.add(box(1.2, 0.03, 0.56, steel, 0, 1.96, fz));
  chassis.add(box(1.16, 0.64, 0.02, glass, 0, 1.52, fz + 0.27)); chassis.add(box(1.16, 0.64, 0.02, glass, 0, 1.52, fz - 0.27));
  chassis.add(box(0.02, 0.64, 0.5, glass, -0.57, 1.52, fz)); chassis.add(box(0.02, 0.64, 0.5, glass, 0.57, 1.52, fz));
  const drinks = [0xe8412c, 0x2a7bff, 0xffd23f, 0x2fa84f, 0xf4f4f0, 0xff8a1f];
  for (const [sy, off] of [[1.07, 0], [1.46, 1]]) {
    chassis.add(box(1.14, 0.025, 0.5, steel, 0, sy, fz));
    for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) {
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, off ? 0.16 : 0.13, 8), lam(drinks[(i * 2 + j + off) % drinks.length]));
      can.position.set(-0.47 + i * 0.118, sy + (off ? 0.092 : 0.08), fz - 0.12 + j * 0.24); chassis.add(can);
    }
  }
  // a little serving shelf out the side, and an ice-cooler lid on the other
  chassis.add(box(0.05, 0.03, 0.5, steel, 0.67, 1.03, -0.78));
  chassis.add(box(0.3, 0.22, 0.4, lam(0x2a7bff), -0.8, 0.92, -0.65));
}

const WHEEL_R = 0.24;

// The bag rack. Cart coordinates: +z forward, the driver sits on +x (on the left seen from behind).
const RACK = { y: 0.28, z: -1.5, half: 0.22, lean: 0.21 }; // tray top, bag foot centre, each bag's x, lean (12°)
function buildRack(chassis, trim) {
  const black = lam(0x1b1c1f), pad = lam(0x2a2c30);
  chassis.add(box(1.0, 0.04, 0.44, black, 0, RACK.y - 0.02, RACK.z));                     // the tray
  chassis.add(box(1.0, 0.07, 0.03, black, 0, RACK.y + 0.03, RACK.z - 0.215));             // its lip: at the back
  for (const sx of [-0.485, 0.485]) chassis.add(box(0.03, 0.07, 0.44, black, sx, RACK.y + 0.03, RACK.z)); // and the sides
  chassis.add(box(0.06, 0.03, 0.06, black, 0, RACK.y + 0.015, RACK.z - 0.0));             // a divider stud between the feet
  for (const sx of [-0.4, 0.4]) chassis.add(box(0.05, 0.05, 0.36, trim, sx, RACK.y - 0.05, RACK.z + 0.36)); // arms back from the floor pan
  // the padded rest: on a frame above the rear body, leaning with the bags
  const rest = new THREE.Group(); rest.position.set(0, 1.0, -1.24); rest.rotation.x = RACK.lean;
  rest.add(box(0.95, 0.26, 0.07, pad, 0, 0, 0));
  rest.add(box(0.97, 0.03, 0.08, black, 0, 0.13, 0)); rest.add(box(0.97, 0.03, 0.08, black, 0, -0.13, 0));
  for (const sx of [-0.2, 0.2]) rest.add(box(0.05, 0.27, 0.01, black, sx + (sx > 0 ? 0.02 : -0.02), 0, -0.04)); // the bag straps' buckles
  chassis.add(rest);
  for (const sx of [-0.45, 0.45]) chassis.add(box(0.035, 0.3, 0.035, trim, sx, 0.88, -1.2)); // its posts
}
// put a bag on the rack: slot +1 the driver's side, -1 the passenger's, 0 the middle (one bag alone).
// Upright on the tray, leaning 12° forward against the rest, pockets and logo facing back; its strap (the dark
// band halfway up, buildBag's opts.cart) round it
export function rackBag(bag, slot) {
  if (bag.userData.setDown) bag.userData.setDown(false);
  bag.position.set(slot * RACK.half, RACK.y, RACK.z);
  bag.rotation.set(RACK.lean, Math.PI / 2, 0); // turn first (its front, +x, to the back, -z), then lean
}

export class GolfCart {
  // opts.bag: false for a shared cart (the players' bags are put on it as they get in)
  constructor(look, opts = {}) {
    const C = look.cart;
    const body = lam(C.body), roofM = lam(C.roof), seat = lam(C.seat), trim = lam(C.trim), rubber = lam(0x1c1d20);
    const hub = C.wheels === 'chrome' ? new THREE.MeshStandardMaterial({ color: 0xdfe3e7, metalness: 1, roughness: 0.15 }) : lam(0xd8dcd6);
    const g = new THREE.Group(); this.group = g;           // local +Z is forward
    const chassis = new THREE.Group(); g.add(chassis); this.chassis = chassis;
    chassis.add(box(1.2, 0.22, 2.4, trim, 0, 0.36, 0));                   // floor pan
    chassis.add(box(1.24, 0.5, 0.7, body, 0, 0.62, 0.95));                 // front cowl
    // our logo on the front (light or dark, whichever shows up on the body colour)
    const bc = new THREE.Color(C.body), dark = bc.r * 0.3 + bc.g * 0.59 + bc.b * 0.11 < 0.45;
    const logo = new THREE.Mesh(LOGO_DISC, logoMaterial(128, dark ? 'light' : 'dark')); logo.position.set(0, 0.68, 1.302); chassis.add(logo);
    // a small number plate below it: the owner's text (or name), drawn as plain text on a canvas
    const plateText = cleanPlate(C.plate || opts.plate || '');
    if (plateText && typeof document !== 'undefined') {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 40; const x = cv.getContext('2d');
      x.fillStyle = '#f7f4e8'; x.fillRect(0, 0, 128, 40); x.strokeStyle = '#1d1f23'; x.lineWidth = 3; x.strokeRect(2, 2, 124, 36);
      x.fillStyle = '#1d1f23'; x.textAlign = 'center'; x.font = 'bold 24px monospace'; x.fillText(plateText, 64, 29, 116);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.088), new THREE.MeshLambertMaterial({ map: t })); plate.position.set(0, 0.47, 1.302); chassis.add(plate);
    }
    chassis.add(box(1.0, 0.25, 0.08, body, 0, 0.95, 0.62));                // dashboard
    if (!opts.beverage) chassis.add(box(1.24, 0.4, 0.9, body, 0, 0.58, -0.75)); // rear body
    chassis.add(box(1.1, 0.14, 0.55, seat, 0, 0.78, -0.2));               // bench seat
    chassis.add(box(1.1, 0.5, 0.12, seat, 0, 1.08, -0.5));                 // seat back
    for (const sx of [-0.5, 0.5]) chassis.add(box(0.15, 0.08, 0.06, lam(0xfff6c8, { emissive: 0x554d20 }), sx, 0.72, 1.31)); // lamps
    // roof on four posts
    for (const sx of [-0.55, 0.55]) { chassis.add(box(0.05, 1.25, 0.05, trim, sx, 1.45, 0.62)); chassis.add(box(0.05, 1.35, 0.05, trim, sx, 1.4, -0.62)); }
    if (opts.beverage) buildBeverageBody(chassis, body, trim, roofM);
    else chassis.add(box(1.35, 0.07, 1.9, roofM, 0, 2.08, -0.05));
    chassis.add(box(0.03, 0.55, 1.0, lam(0xbfe3f2, { transparent: true, opacity: 0.35 }), 0, 1.55, 0.66).rotateY(Math.PI / 2)); // windscreen
    // the bag rack on the back (part of the cart's one merged mesh): a black tray behind the rear wheels with a
    // raised lip, two arms to hold it, and a padded rest the bags lean against
    if (!opts.beverage) buildRack(chassis, trim);
    // the player's bag strapped on the back
    if (opts.bag !== false && !opts.beverage) { const bag = buildBag(look, { cart: true, name: opts.plate || '' }); rackBag(bag, 0); chassis.add(bag); }
    // wheels (front pair steer)
    const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.2, 14).rotateZ(Math.PI / 2), capG = new THREE.CylinderGeometry(0.12, 0.12, 0.21, 10).rotateZ(Math.PI / 2);
    this.wheels = []; this.steerPivots = [];
    for (const sx of [-0.62, 0.62]) for (const sz of [-WHEELBASE / 2, WHEELBASE / 2]) {
      const pivot = new THREE.Group(); pivot.position.set(sx, WHEEL_R, sz); g.add(pivot);
      const w = new THREE.Group(); const t = new THREE.Mesh(tyre, rubber); t.castShadow = true; w.add(t); w.add(new THREE.Mesh(capG, hub));
      w.add(box(0.205, 0.2, 0.04, hub, 0, 0, 0)); pivot.add(w); this.wheels.push(w);
      if (sz > 0) this.steerPivots.push(pivot);
    }
    // steering wheel, in the left seat
    this.seatX = 0.27;
    this.wheelSpec = { x: 0.5, y: 0.96, tilt: 1.05, r: 0.16 };
    this.x = 0; this.z = 0; this.yaw = 0; this.speed = 0; this.steer = 0;
    this.driver = null; this.auto = null; this.blockedT = 0;
    this.wheels.forEach(w => mergeStatic(w, [], { colors: true })); // each wheel turns as one piece
    mergeStatic(chassis, [], { colors: true }); // the body, roof and bag never move relative to each other: a few meshes
  }

  // world yaw convention: 0 = towards -z
  place(world, x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.speed = 0; this.world = world; this.sync(0); }
  forward() { return { x: Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }

  // Seat a golfer (a Golfer) at the wheel, or take them out (null).
  setDriver(golfer, scene) {
    if (this.driver && this.driver !== golfer) { scene.add(this.driver.root); this.driver.root.position.set(0, 0, 0); }
    this.driver = golfer;
    if (golfer) {
      this.chassis.add(golfer.root);
      golfer.root.position.set(this.seatX, 0.36, -0.12); golfer.root.rotation.set(0, -Math.PI / 2, 0);
      if (!this.steeringWheel) {
        const sw = this.wheelSpec, base = new THREE.Group(); base.position.set(sw.x, sw.y, 0);
        base.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-Math.sin(sw.tilt), Math.cos(sw.tilt), 0));
        this.steeringWheel = new THREE.Group(); base.add(this.steeringWheel);
        this.steeringWheel.add(new THREE.Mesh(new THREE.TorusGeometry(sw.r, 0.016, 6, 18), lam(0x1d1f23)));
        this.steeringWheel.add(box(sw.r * 2, 0.022, 0.02, lam(0x1d1f23), 0, 0, 0));
        this.steerBase = base;
      }
      golfer.body.add(this.steerBase);
    } else if (this.steerBase && this.steerBase.parent) this.steerBase.parent.remove(this.steerBase);
    if (golfer && this.world) this.sync(0);
  }

  // A passenger (a Golfer) in the other seat, hands resting on their knees; null to get out
  setPassenger(golfer, scene) {
    if (this.passenger && this.passenger !== golfer) scene.add(this.passenger.root);
    this.passenger = golfer;
    if (golfer) { this.chassis.add(golfer.root); golfer.root.position.set(-this.seatX, 0.36, -0.12); golfer.root.rotation.set(0, -Math.PI / 2, 0); }
    if (this.world) this.sync(0); // sit them down straight away, even in a parked cart
  }
  passengerExit() { const f = this.forward(), r = { x: -f.z, z: f.x }; return { x: this.x + r.x * 1.3, z: this.z + r.z * 1.3 }; }

  // Where the driver steps out (beside the cart, on the driver's side)
  exitPoint() { const f = this.forward(), r = { x: -f.z, z: f.x }; return { x: this.x - r.x * 1.3, z: this.z - r.z * 1.3 }; }

  // input: { throttle -1..1, steer -1..1, boost } ; returns a message when the cart is blocked.
  // The driving itself (and the self-driving) is in course/cartDrive.js.
  update(dt, input, opts = {}) {
    const msg = moveCart(this, dt, input, this.world, opts);
    this.sync(dt);
    return msg;
  }

  // Self-driving along a list of points (a called cart, the beer cart). extra: { path, onReset }
  driveTo(points, onArrive, extra = {}) { driveTo(this, points, onArrive, Object.assign({ path: this.world && this.world.cartPath, onReset: this.onReset }, extra)); }

  // fade the whole cart (and whoever is in it) to k (0..1): when a stuck self-driving cart starts again
  applyFade(k) {
    if (!this._mats) {
      const set = new Map();
      this.group.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (!set.has(m)) set.set(m, { o: m.opacity, t: m.transparent }); });
      this._mats = set;
    }
    for (const [m, b] of this._mats) {
      const tr = b.t || k < 1; if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
      m.opacity = b.o * k;
    }
    this.group.visible = k > 0.02; this._fadeShown = k;
    if (k >= 1) this._mats = null; // the cart can change (a new driver): look again next time
  }

  // move the model to the cart's position, pitched and rolled with the ground
  sync(dt) {
    const W = this.world, f = this.forward(), r = { x: -f.z, z: f.x };
    const hF = W.height(this.x + f.x * WHEELBASE / 2, this.z + f.z * WHEELBASE / 2), hB = W.height(this.x - f.x * WHEELBASE / 2, this.z - f.z * WHEELBASE / 2);
    const hL = W.height(this.x - r.x * 0.6, this.z - r.z * 0.6), hR = W.height(this.x + r.x * 0.6, this.z + r.z * 0.6);
    const g = this.group;
    g.position.set(this.x, Math.max(hF, hB, hL, hR) - 0.02, this.z);
    g.rotation.set(0, 0, 0); g.rotateY(-this.yaw + Math.PI); g.rotateX(-Math.atan2(hF - hB, WHEELBASE)); g.rotateZ(Math.atan2(hR - hL, 1.2) * -1);
    const fk = this.fade == null ? 1 : this.fade;
    if (fk !== (this._fadeShown == null ? 1 : this._fadeShown)) this.applyFade(fk);
    for (const p of this.steerPivots) p.rotation.y = -this.steer;
    for (const w of this.wheels) w.rotation.x += this.speed * dt / WHEEL_R;
    if (this.steeringWheel) this.steeringWheel.rotation.z = -this.steer * 4;
    if (this.driver) this.driver.poseSeated(this.wheelSpec, -this.steer * 4, -this.steer * 1.5);
    if (this.passenger) this.passenger.poseSeated({ x: 0.32, y: 0.62, tilt: 0.2, r: 0.12 }, 0, 0.3 + Math.sin(performance.now() / 2200) * 0.3);
  }
}
