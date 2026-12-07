// aim.js: things drawn on the ground while you set up a shot: the dashed aim line, the
// expected landing ring, the planned club path behind the ball, the club-head tracer
// during the swing and the putt preview line.
import * as THREE from 'three';
import { Ribbon } from './ball.js';

export class AimOverlay {
  constructor(scene) {
    this.scene = scene;
    this.aim = new Ribbon(scene, 0xffffff, 900, { width: 0.025, widthPerM: 0.0028, renderOrder: 6 });
    this.path = new Ribbon(scene, 0xffffff, 200, { width: 0.012, widthPerM: 0.0, renderOrder: 7 });
    this.tracer = new Ribbon(scene, 0xffe066, 400, { width: 0.022, widthPerM: 0.0, renderOrder: 8 });
    this.putt = new Ribbon(scene, 0xfff3b0, 400, { width: 0.03, widthPerM: 0.0015, renderOrder: 7 });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
    this.ring.renderOrder = 6; scene.add(this.ring);
    this.clubPts = [];
  }

  // Dashed line from the ball along the aim direction, draped over the ground.
  drawAim(world, ball, yaw, length, camera, opts = {}) {
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), pts = [], alphas = [];
    let s = 0.08, phase = 0;
    while (s < length) {
      const x = ball.x + fx * s, z = ball.z + fz * s;
      pts.push([x, world.height(x, z) + 0.015 + s * 0.0015, z]);
      const dash = 0.12 + s * 0.035;
      alphas.push((phase % 1) < 0.55 ? 1 : 0);
      const ds = s < 4 ? 0.03 : s < 20 ? 0.15 : 0.5;
      phase += ds / dash; s += ds;
    }
    const near = opts.fadeNear ?? 0;
    this.aim.draw(pts, camera, i => alphas[i] * 0.85 * Math.min(1, (i + 1) / 6) * (near ? 1 : 1), true);
    if (opts.ring) {
      const ex = ball.x + fx * length, ez = ball.z + fz * length;
      this.ring.visible = true;
      this.ring.position.set(ex, world.height(ex, ez) + 0.08, ez);
      this.ring.scale.setScalar(Math.max(1, camera.position.distanceTo(this.ring.position) / 30));
    } else this.ring.visible = false;
  }

  // The club head's planned path near the ball (sampled from the golfer's swing pose)
  drawPath(points, camera) { this.path.draw(points, camera, (i, n) => 0.55 * Math.sin(Math.PI * i / (n - 1)), true); }

  addClubPoint(p) { const l = this.clubPts[this.clubPts.length - 1]; if (!l || l.distanceTo(p) > 0.01) this.clubPts.push(p.clone()); if (this.clubPts.length > 400) this.clubPts.shift(); }
  drawClubTracer(camera, fade = 1) { this.tracer.draw(this.clubPts, camera, (i, n) => fade * Math.min(1, (i / n) * 1.5) * 0.95); }
  clearClubTracer() { this.clubPts = []; this.tracer.clear(); }

  drawPutt(world, ball, yaw, length, camera) {
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), pts = [];
    for (let s = 0.05; s <= length; s += 0.1) { const x = ball.x + fx * s, z = ball.z + fz * s; pts.push([x, world.height(x, z) + 0.012, z]); }
    this.putt.draw(pts, camera, (i, n) => 0.85 * (1 - Math.pow(i / n, 3)), true);
  }

  hide(which = ['aim', 'path', 'putt', 'ring']) {
    if (which.includes('aim')) this.aim.clear();
    if (which.includes('path')) this.path.clear();
    if (which.includes('putt')) this.putt.clear();
    if (which.includes('ring')) this.ring.visible = false;
  }
}
