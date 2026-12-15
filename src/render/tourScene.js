// tourScene.js: everything round a Tour Match Play hole that isn't the course itself: the crowd
// (render/crowd.js), the staff (marshals, greenkeepers, the walking scoreboard), the boards, the
// tent and the mower (render/tourProps.js), sharing one texture (render/tourAtlas.js).
// Draw calls: figures, blob shadows, ropes, a grandstand on some holes, the props, the sign: 5-6.
// All of it is local: worked out from the hole and the round, the same on every screen.
import * as THREE from 'three';
import { crowdSpots, staffPlan, walkerSpot } from '../course/gallery.js';
import { structures } from '../course/makeRoom.js';
import { createCrowd, CROWD_LEVELS } from './crowd.js';
import { createAtlas } from './tourAtlas.js';
import { createCommentators } from './commentators.js';
import { createTvCrew, crewStaff, tvCables, tvCompound } from './tvCrew.js';
import { PropBuilder, sponsorBoard, leaderboard, tent, mower, walkerSign, propsMaterial, booth, cameraTower, TOWER_FLOOR, clockPost, clockHands } from './tourProps.js';

const HIVIS = 0xd7ff1f, KEEPER = 0x2f6f3e, CLUB = 0x1f4e3d;
const WALK = 1.5; // m/s

export function createTourScene(scene, W, opts = {}) {
  const ground = opts.ground || ((x, z) => W.height(x, z)), tee = opts.tee || 'championship';
  const atlas = createAtlas(W.theme);
  const gallery = crowdSpots(W, tee), plan = staffPlan(W, gallery, tee, { teeClock: opts.teeClock, greenClock: opts.greenClock });
  const staff = [
    ...plan.marshals.map(m => ({ ...m, shirt: HIVIS, pants: 0x2d3748, hold: 2 })),
    ...plan.keepers.map(k => ({ ...k, shirt: KEEPER, pants: 0xc8b68a, hold: 3 })),
  ];
  // a camera operator on each tower (the commentators are golfer models now: commentators.js)
  const lift = (o, fwd, side, floor) => ({ x: o.x + Math.sin(o.yaw) * fwd + Math.cos(o.yaw) * side, z: o.z + Math.cos(o.yaw) * fwd - Math.sin(o.yaw) * side, yaw: o.yaw, lift: ground(o.x, o.z) - ground(o.x + Math.sin(o.yaw) * fwd + Math.cos(o.yaw) * side, o.z + Math.cos(o.yaw) * fwd - Math.sin(o.yaw) * side) + floor + 0.06, hold: 0 });
  const towerIdx = staff.length;
  for (const t of plan.towers) staff.push({ ...lift(t, -0.2, -0.3, TOWER_FLOOR), shirt: 0x2d3748, pants: 0x2d3748 });
  const walkerIdx = staff.length;
  staff.push({ x: plan.walkerStart.x, z: plan.walkerStart.z, yaw: 0, shirt: CLUB, pants: 0x2d3748, hold: 4 });
  const crewIdx = staff.length; // the TV crew (render/tvCrew.js): two cameras, sound, the reporter
  staff.push(...crewStaff(plan.walkerStart));
  const crowd = createCrowd(scene, W, { ground, tee, level: opts.level, scale: opts.scale, atlas, gallery, staff });

  // the props: one merged mesh
  const B = new PropBuilder();
  for (const s of plan.sponsors) sponsorBoard(B, s.x, ground(s.x, s.z), s.z, s.yaw, s.i);
  for (const b of plan.boards) leaderboard(B, b.x, ground(b.x, b.z), b.z, b.yaw, b.big);
  if (plan.tent) tent(B, plan.tent.x, ground(plan.tent.x, plan.tent.z) - 0.05, plan.tent.z, plan.tent.yaw);
  for (const t of plan.pavilions || []) tent(B, t.x, ground(t.x, t.z) - 0.05, t.z, t.yaw); // (the coast's 18th: hospitality pavilions)
  if (plan.booth) booth(B, plan.booth.x, ground(plan.booth.x, plan.booth.z), plan.booth.z, plan.booth.yaw);
  for (const t of plan.towers) cameraTower(B, t.x, ground(t.x, t.z), t.z, t.yaw, false);
  tvCables(B, W, ground, plan.towers);
  const compound = tvCompound(B, W, ground);
  if (plan.mower) mower(B, plan.mower.x, ground(plan.mower.x, plan.mower.z), plan.mower.z, plan.mower.yaw);
  const clocks = plan.clocks.map(c => ({ ...c, y: ground(c.x, c.z) }));
  for (const c of clocks) clockPost(B, c.x, c.y, c.z, c.yaw);
  const hands = clocks.length ? clockHands(scene, clocks) : null; let clockSec = -1, clockNear = null;
  if (opts.extraProps) opts.extraProps(B, ground, plan);
  const pmat = propsMaterial(atlas);
  const props = new THREE.Mesh(B.build(), pmat); props.name = 'tourProps'; props.receiveShadow = true;
  scene.add(props);
  const sign = walkerSign(pmat); scene.add(sign);
  // the tower cameras turn: their pivot on top of the pole (cameraTower: x 0.3, z 0.4, 1.25 m above the floor)
  const towers = plan.towers.map((t, k) => ({ i: towerIdx + k, x: t.x, z: t.z, yaw: t.yaw, px: t.x + Math.cos(t.yaw) * 0.3 + Math.sin(t.yaw) * 0.4, pz: t.z - Math.sin(t.yaw) * 0.3 + Math.cos(t.yaw) * 0.4, py: ground(t.x, t.z) + TOWER_FLOOR + 1.25 }));
  const crew = createTvCrew(scene, W, { crowd, first: crewIdx, towers, ground, tee, material: pmat, free: (x, z) => !crowd.inGallery(x, z) && !gallery.stands.some(g => Math.hypot(g.x - x, g.z - z) < 14) });
  const desk = plan.booth ? createCommentators(scene, plan.booth, ground) : null;

  const walker = { x: plan.walkerStart.x, z: plan.walkerStart.z, yaw: 0, phase: 0 };
  let target = null, lastTurn = null, blocked = false;
  // water or a green between here and there: no wading across, just appear at the new spot
  const pathBlocked = (a, b) => { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 4); for (let i = 1; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; if (W.waterAt(x, z) || W.greenDist(x, z) < 0) return true; } return false; };
  return {
    crowd, atlas, plan, gallery, props, sign,
    get drawCalls() { return crowd.drawCalls + 2 + (hands ? 1 : 0) + crew.drawCalls; },
    clocks, walker, desk, crew, compound,
    react: k => crowd.react(k),
    setLevel(level) { crowd.setCount(Math.round((CROWD_LEVELS[level] ?? 0) * (opts.scale ?? 1))); },
    // ball: { x, z } of the player about to play (or null), lie: its lie, turn: a key that changes with
    // every turn; board: boardText(); quiet: someone is at address
    update(dt, time, { quiet, ball, lie, turn, board, tee, cam, speaker, flight, talk }) {
      crowd.update(dt, time, quiet);
      if (desk) desk.update(dt, time, cam, speaker);
      // the clocks: the real local time; the hands move once a second, the second hand only up close
      if (hands) {
        const now = new Date(), sec = now.getSeconds(), near = !!cam && clocks.some(c => Math.hypot(c.x - cam.x, c.z - cam.z) < 40);
        if (sec !== clockSec || near !== clockNear) { clockSec = sec; clockNear = near; hands.update(now, near); }
      }
      if (board) { atlas.setBoard(board.title, board.line, board.sub); atlas.setSign(board.sign); }
      // a new spot only between shots: when a new turn starts. Never chasing a ball in the air.
      if (ball && turn !== lastTurn) { lastTurn = turn; target = walkerSpot(W, { ball, lie, tee, near: walker }) || target; blocked = target ? pathBlocked(walker, target) : false; }
      let bob = 0;
      if (target) {
        const dx = target.x - walker.x, dz = target.z - walker.z, d = Math.hypot(dx, dz);
        if (d > 90 || (blocked && d > 0.6 && !quiet)) { walker.x = target.x; walker.z = target.z; blocked = false; } // fast travel (or water in the way): they come along
        else if (d > 0.6 && !quiet) {
          const s = Math.min(d, WALK * dt); walker.x += dx / d * s; walker.z += dz / d * s; walker.yaw = Math.atan2(dx, dz);
          walker.phase += dt * 9; bob = 0.03 * Math.abs(Math.sin(walker.phase));
        } else { const a = Math.atan2(target.fx - walker.x, target.fz - walker.z) - walker.yaw; walker.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 2); } // face the player
      }
      const y = crowd.place(walkerIdx, walker.x, walker.z, walker.yaw, bob);
      crew.update(dt, { ball, lie, turn, quiet, flight, talk, cam, walker: target || walker });
      // the sign in the right hand, held up
      const c = Math.cos(walker.yaw), s = Math.sin(walker.yaw);
      sign.position.set(walker.x - 0.3 * c + 0.35 * s, y + 0.15, walker.z + 0.3 * s + 0.35 * c); sign.rotation.y = walker.yaw;
    },
    distance: (x, z) => crowd.distance(x, z),
    // making room (course/makeRoom.js): see crowd.js
    setBalls: (balls, cup, ok) => crowd.setBalls(balls, cup, ok), setWalkers: list => crowd.setWalkers(list), duck: (x, z) => crowd.duck(x, z),
    inGallery: (x, z) => crowd.inGallery(x, z), nearSpectators: (x, z, r) => crowd.nearSpectators(x, z, r), people: (x, z) => crowd.people(x, z), nearRope: (x, z, r) => crowd.nearRope(x, z, r),
    // what you get a free drop from: the grandstand, the tent, the TV towers, the booth
    structures: structures(gallery, plan),
    obstacles: (x, z, near, out) => crowd.obstacles(x, z, near, out),
    get count() { return crowd.count; },
    dispose() {
      crowd.dispose(); crew.dispose(); scene.remove(props); scene.remove(sign); if (hands) hands.dispose(); if (desk) desk.dispose();
      props.geometry.dispose(); sign.geometry.dispose(); pmat.dispose(); atlas.dispose();
    },
  };
}
