// tourScene.js: everything round a Tour Match Play hole that isn't the course itself: the crowd
// (render/crowd.js), the staff (marshals, greenkeepers, the walking scoreboard), the boards, the
// tent and the mower (render/tourProps.js), sharing one texture (render/tourAtlas.js).
// Draw calls: figures, blob shadows, ropes, a grandstand on some holes, the props, the sign: 5-6.
// All of it is local: worked out from the hole and the round, the same on every screen.
import * as THREE from 'three';
import { crowdSpots, staffPlan } from '../course/gallery.js';
import { createCrowd, CROWD_LEVELS } from './crowd.js';
import { createAtlas } from './tourAtlas.js';
import { PropBuilder, sponsorBoard, leaderboard, tent, mower, walkerSign, propsMaterial, booth, cameraTower, BOOTH_FLOOR, TOWER_FLOOR } from './tourProps.js';

const HIVIS = 0xd7ff1f, KEEPER = 0x2f6f3e, CLUB = 0x1f4e3d;
const WALK = 1.5; // m/s

export function createTourScene(scene, W, opts = {}) {
  const ground = opts.ground || ((x, z) => W.height(x, z)), tee = opts.tee || 'championship';
  const atlas = createAtlas();
  const gallery = crowdSpots(W, tee), plan = staffPlan(W, gallery, tee);
  const staff = [
    ...plan.marshals.map(m => ({ ...m, shirt: HIVIS, pants: 0x2d3748, hold: 2 })),
    ...plan.keepers.map(k => ({ ...k, shirt: KEEPER, pants: 0xc8b68a, hold: 3 })),
  ];
  // the two commentators in the booth, in blazers; a camera operator on each tower
  const lift = (o, fwd, side, floor) => ({ x: o.x + Math.sin(o.yaw) * fwd + Math.cos(o.yaw) * side, z: o.z + Math.cos(o.yaw) * fwd - Math.sin(o.yaw) * side, yaw: o.yaw, lift: ground(o.x, o.z) - ground(o.x + Math.sin(o.yaw) * fwd + Math.cos(o.yaw) * side, o.z + Math.cos(o.yaw) * fwd - Math.sin(o.yaw) * side) + floor + 0.06, hold: 0 });
  if (plan.booth) staff.push({ ...lift(plan.booth, 0.4, -0.6, BOOTH_FLOOR), shirt: 0x1d2b53, pants: 0x4a5568 }, { ...lift(plan.booth, 0.4, 0.6, BOOTH_FLOOR), shirt: 0x7a1f2b, pants: 0x4a5568 });
  for (const t of plan.towers) staff.push({ ...lift(t, -0.2, -0.3, TOWER_FLOOR), shirt: 0x2d3748, pants: 0x2d3748 });
  const walkerIdx = staff.length;
  staff.push({ x: plan.walkerStart.x, z: plan.walkerStart.z, yaw: 0, shirt: CLUB, pants: 0x2d3748, hold: 4 });
  const crowd = createCrowd(scene, W, { ground, tee, level: opts.level, atlas, gallery, staff });

  // the props: one merged mesh
  const B = new PropBuilder();
  for (const s of plan.sponsors) sponsorBoard(B, s.x, ground(s.x, s.z), s.z, s.yaw, s.i);
  for (const b of plan.boards) leaderboard(B, b.x, ground(b.x, b.z), b.z, b.yaw, b.big);
  if (plan.tent) tent(B, plan.tent.x, ground(plan.tent.x, plan.tent.z) - 0.05, plan.tent.z, plan.tent.yaw);
  if (plan.booth) booth(B, plan.booth.x, ground(plan.booth.x, plan.booth.z), plan.booth.z, plan.booth.yaw);
  for (const t of plan.towers) cameraTower(B, t.x, ground(t.x, t.z), t.z, t.yaw);
  if (plan.mower) mower(B, plan.mower.x, ground(plan.mower.x, plan.mower.z), plan.mower.z, plan.mower.yaw);
  if (opts.extraProps) opts.extraProps(B, ground, plan);
  const pmat = propsMaterial(atlas);
  const props = new THREE.Mesh(B.build(), pmat); props.name = 'tourProps'; props.receiveShadow = true;
  scene.add(props);
  const sign = walkerSign(pmat); scene.add(sign);

  const walker = { x: plan.walkerStart.x, z: plan.walkerStart.z, yaw: 0, phase: 0 };
  const okSpot = (x, z) => W.surf(x, z) !== 'water' && !W.waterAt(x, z) && W.greenDist(x, z) > 3 && W.surf(x, z) !== 'ob';
  // where the scoreboard walks to: beside the ball being played, out of the line to the hole
  function walkerTarget(bx, bz) {
    const dx = W.cupX - bx, dz = W.cupZ - bz, l = Math.hypot(dx, dz) || 1, sx = -dz / l, sz = dx / l;
    for (const [side, back] of [[1, 4], [-1, 4], [1, 10], [-1, 10]]) {
      const x = bx + sx * 9 * side - dx / l * back, z = bz + sz * 9 * side - dz / l * back;
      if (okSpot(x, z)) return { x, z, fx: W.cupX, fz: W.cupZ };
    }
    return null;
  }
  let target = null;
  return {
    crowd, atlas, plan, gallery, props, sign,
    get drawCalls() { return crowd.drawCalls + 2; },
    react: k => crowd.react(k),
    setLevel(level) { crowd.setCount(CROWD_LEVELS[level] ?? 0); },
    // ball: { x, z } being played, or null; board: boardText(); quiet: someone is at address
    update(dt, time, { quiet, ball, board }) {
      crowd.update(dt, time, quiet);
      if (board) { atlas.setBoard(board.title, board.line, board.sub); atlas.setSign(board.sign); }
      if (ball) target = walkerTarget(ball.x, ball.z) || target;
      let bob = 0;
      if (target) {
        const dx = target.x - walker.x, dz = target.z - walker.z, d = Math.hypot(dx, dz);
        if (d > 90) { walker.x = target.x; walker.z = target.z; } // fast travel: they come along
        else if (d > 0.6 && !quiet) {
          const s = Math.min(d, WALK * dt); walker.x += dx / d * s; walker.z += dz / d * s; walker.yaw = Math.atan2(dx, dz);
          walker.phase += dt * 9; bob = 0.03 * Math.abs(Math.sin(walker.phase));
        } else { const a = Math.atan2(target.fx - walker.x, target.fz - walker.z) - walker.yaw; walker.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 2); } // face the hole
      }
      const y = crowd.place(walkerIdx, walker.x, walker.z, walker.yaw, bob);
      // the sign in the right hand, held up
      const c = Math.cos(walker.yaw), s = Math.sin(walker.yaw);
      sign.position.set(walker.x - 0.3 * c + 0.35 * s, y + 0.15, walker.z + 0.3 * s + 0.35 * c); sign.rotation.y = walker.yaw;
    },
    distance: (x, z) => crowd.distance(x, z),
    obstacles: (x, z, near, out) => crowd.obstacles(x, z, near, out),
    get count() { return crowd.count; },
    dispose() {
      crowd.dispose(); scene.remove(props); scene.remove(sign);
      props.geometry.dispose(); sign.geometry.dispose(); pmat.dispose(); atlas.dispose();
    },
  };
}
