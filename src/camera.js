// camera.js: camera modes.
//  address  - zoom 0: behind the golfer looking down the target line (look around and aim).
//             zoom 1: the close-up at the ball where you swing (target on the left for a right-hander).
//  flight   - follows the ball, then cuts to a camera near where the ball will land.
//  overview - high above, looking at the area between the ball and the target.
//  orbit    - slow circle for the title screen.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
// the orientation of a camera at eye looking at target, with this up
const qLook = (eye, target, up) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, target, up));

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.pos = camera.position.clone();
    this.look = new THREE.Vector3(0, 0, -50);
    this.up = new THREE.Vector3(0, 1, 0);
    this.zoom = 0; this.zoomTarget = 0;
    this.mode = 'orbit'; this.snap = true;
    this.landCam = null;
    this.fov = 50;
  }
  setMode(m) { if (m !== this.mode) { this.mode = m; if (m === 'flight') this.landCam = null; } }
  get zoomed() { return this.zoomTarget > 0.01 || this.zoom > 0.02; }

  update(dt, ctx) {
    const cam = this.camera, W = ctx.world;
    if (this.mode === 'follow' && !ctx.follow) this.mode = 'address'; // nothing to follow: back behind the ball
    let pos = new THREE.Vector3(), look = new THREE.Vector3(), up = UP.clone(), k = 5, fov = 50;
    const b = ctx.ball;
    const f = new THREE.Vector3(Math.sin(ctx.yaw), 0, -Math.cos(ctx.yaw));
    const right = new THREE.Vector3(Math.cos(ctx.yaw), 0, Math.sin(ctx.yaw));
    const s = ctx.handed === 'left' ? -1 : 1;
    if (this.mode === 'address') {
      this.zoom = this.snap ? this.zoomTarget : this.zoom + (this.zoomTarget - this.zoom) * damp(6, dt);
      const putt = ctx.putt;
      // behind the golfer
      const bp = new THREE.Vector3(b.x, b.y, b.z)
        .addScaledVector(f, putt ? -3.3 : -4.2).addScaledVector(right, s * (putt ? 0.45 : 0.35));
      bp.y = Math.max(b.y + (putt ? 1.55 : 1.85), W.height(bp.x, bp.z) + 1.0);
      const lookDist = putt ? Math.max(3, Math.min(9, ctx.targetDist || 6)) : 26;
      const bl = new THREE.Vector3(b.x, 0, b.z).addScaledVector(f, lookDist).addScaledVector(right, s * (putt ? 0.1 : 0.3));
      bl.y = W.height(bl.x, bl.z) + (putt ? 0 : 0.5); // tilted down a little so the ball sits clear of the HUD
      // address close-up: above the ball and club head, a little behind the ball, looking a little
      // along the target line. Screen-up points away from the golfer, so the target is on the left
      // for a right-hander and the backswing goes to the right, like the mouse.
      // straight above the ball and club head, from the golfer's side (the phase 2 view)
      const center = new THREE.Vector3(b.x, b.y, b.z).addScaledVector(right, -s * 0.12).addScaledVector(f, 0.12);
      const tp = center.clone(); tp.y += putt ? 1.5 : 2.6; tp.addScaledVector(right, -s * 0.05); // full swings: high enough that the club never swings past the lens (putts stay low: higher puts the lens in the cap)
      const tl = center.clone();
      const tu = right.clone().multiplyScalar(s);
      // ease in and out; the camera rises a little mid-way so it never dips into the bay walls
      const z = this.zoom * this.zoom * (3 - 2 * this.zoom);
      pos.lerpVectors(bp, tp, z); pos.y += Math.sin(z * Math.PI) * 0.6;
      look.lerpVectors(bl, tl, z);
      up.lerpVectors(UP, tu, Math.min(1, z * 1.3)).normalize();
      fov = 50 - z * 13; // a narrower lens at the ball: the club fills the view without the view lurching about
      k = 7;
      this.addr = { bl, tl, tu, z }; // the close-up is steered by orientation (below), not by an interpolated 'up' vector
    } else if (this.mode === 'flight') {
      const t = ctx.flightT, res = ctx.shot;
      const vel = ctx.ballVel || f;
      const h = new THREE.Vector3(vel.x, 0, vel.z); if (h.lengthSq() < 0.01) h.copy(f); h.normalize();
      const long = res && res.landT > 1.6 && res.carry > 35 && !ctx.putt;
      if (long && t > res.landT * 0.52 && ctx.landCamOn) {
        if (!this.landCam) {
          const L = new THREE.Vector3(res.land.x, 0, res.land.z);
          const dir = new THREE.Vector3(res.land.x - res.start.x, 0, res.land.z - res.start.z).normalize();
          const side = new THREE.Vector3(-dir.z, 0, dir.x);
          const p = L.clone().addScaledVector(dir, -10).addScaledVector(side, (Math.random() < 0.5 ? -1 : 1) * 16);
          // high enough to look down on the ball as it comes in, never up at it
          p.y = W.height(p.x, p.z) + Math.max(6, (res.apex || 10) * 0.55);
          this.landCam = p;
        }
        pos.copy(this.landCam); look.set(b.x, b.y, b.z); k = 2.5; fov = 42;
      } else {
        const D = ctx.putt ? 2.6 : 9, H = ctx.putt ? 1.2 : 3.2;
        pos.set(b.x, 0, b.z).addScaledVector(h, -D);
        pos.y = Math.max(b.y + H, W.height(pos.x, pos.z) + 1.2);
        look.set(b.x, b.y, b.z).addScaledVector(h, ctx.putt ? 1 : 6);
        k = ctx.putt ? 4 : 2.2;
      }
    } else if (this.mode === 'overview') {
      const d = Math.max(25, ctx.overviewDist || 150);
      const mid = new THREE.Vector3(b.x, 0, b.z).addScaledVector(f, d * 0.5);
      pos.copy(mid).addScaledVector(f, -d * 0.75); pos.y = W.height(mid.x, mid.z) + d * 0.6;
      look.copy(mid); look.y = W.height(mid.x, mid.z);
      k = 3;
    } else if (this.mode === 'follow') { // walking, driving, the hole flyover and the rangefinder: the course says where
      const F = ctx.follow; pos.copy(F.pos); look.copy(F.look); k = F.k || 6; fov = F.fov || 50;
      if (F.snap) this.snap = true;
    } else { // orbit
      const a = ctx.time * 0.05;
      pos.set(Math.sin(a) * 60, 22, 40 + Math.cos(a) * 25);
      look.set(0, 2, -110); k = 2;
    }
    if (this.snap) { this.pos.copy(pos); this.look.copy(look); this.up.copy(up); this.snap = false; this.zoom = this.zoomTarget; }
    else {
      const a = damp(k, dt);
      this.pos.lerp(pos, a);
      // following the ball: rise with it quickly, so the camera stays above and behind and never under it
      if (this.mode === 'flight' && !this.landCam && this.pos.y < pos.y) this.pos.y += (pos.y - this.pos.y) * damp(12, dt); this.look.lerp(look, this.mode === 'flight' && !this.landCam ? damp(10, dt) : a);
      this.up.lerp(up, this.mode === 'address' ? a : damp(9, dt)).normalize();
    }
    // keep the camera above the ground
    const gy = W.height(this.pos.x, this.pos.z) + (this.mode === 'follow' ? 0.6 : 0.35);
    if (this.pos.y < gy) this.pos.y = gy;
    cam.position.copy(this.pos);
    cam.up.copy(this.up);
    if (this.mode === 'address' && this.addr && this.addr.z > 0.001) {
      // Between the view behind the golfer and the one above the ball, blend the camera's orientation (a slerp). Blending the
      // 'up' vector instead turned the camera in odd directions when it looked almost straight down, so the club view lurched.
      const A = this.addr;
      cam.quaternion.copy(qLook(this.pos, A.bl, UP)).slerp(qLook(this.pos, A.tl, A.tu), A.z);
    } else cam.lookAt(this.look);
    this.fov += (fov - this.fov) * (ctx.follow && ctx.follow.fovSnap ? 1 : damp(4, dt));
    if (Math.abs(cam.fov - this.fov) > 0.01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
