// cartDrive.js: how a golf cart moves, and the self-driving that steers it (a called cart, the beer
// cart). No rendering code, so it is tested in Node (tests/cartDrive.test.mjs); render/golfCart.js
// draws the cart where this puts it.
//
// The self-driving looks a few metres ahead along three lines (straight on and 30 degrees either
// side) for trees, ground carts can't use, golfers and other carts, and steers round them. For a
// turn of more than 120 degrees it backs up first (a three-point turn). If it hardly moves for 1.5 s
// it reverses with the wheels turned away and tries the other side. After 3 tries, or 10 s without
// getting anywhere, it fades out and comes back at the nearest free point on its route.
import { cartHits, cartBox } from './collide.js';

export const WHEELBASE = 1.65;
export const MAX_SPEED = 13, BOOST_SPEED = 18, REVERSE_SPEED = 4;
export const BLOCKED = { green: 'Carts stay off the greens', tee: 'Carts stay off the tees', sand: 'No carts in the bunkers', water: "Carts don't float!", ob: 'That is out of bounds' };
export const AP = {
  LOOK: 5,          // metres looked ahead (4 to 6)
  SIDE: 0.52,       // the side probes: 30 degrees
  TREE_R: 1.25,     // a probe this close to a trunk is blocked
  STUCK_D: 0.5, STUCK_T: 1.5, // under 0.5 m in 1.5 s: stuck
  BACK_T: 1.5,      // reverse for this long when stuck
  TRIES: 3,         // stuck this many times: start again from the path
  GIVE_UP: 10,      // or this many seconds without getting closer
  TURN3: 2.1,       // over 120 degrees: three-point turn
  FADE: 0.4,        // seconds to fade out (and in) when it starts again
};
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Move a cart (an object with x, z, yaw, speed, steer) for dt seconds. input: { throttle -1..1, steer
// -1..1, boost }. With c.auto set the autopilot drives instead. Returns a message when it was blocked.
// opts: onPath(x, z) lets a driver over a bridge; obstacles (collide.js) are golfers and carts;
// avoid [{x, z, r}] are what the autopilot steers round.
export function moveCart(c, dt, input, W, opts = {}) {
  let msg = null;
  if (c.auto) input = pilot(c, dt, W, opts);
  if (c.auto && c.auto.mode === 'fade') { c.speed = 0; c.lastHit = null; return null; }
  const lie = W.surf(c.x, c.z), rough = lie === 'rough' || lie === 'ob';
  const top = Math.min(c.maxSpeed || 1e9, (input.boost ? BOOST_SPEED : MAX_SPEED) * (rough ? 0.7 : 1)); // maxSpeed: the slow beer cart
  if (input.throttle > 0) c.speed += (top - c.speed) * Math.min(1, dt * (c.speed < 0 ? 4 : 1.1));
  else if (input.throttle < 0) c.speed = c.speed > 0.3 ? c.speed - dt * 9 : Math.max(-REVERSE_SPEED, c.speed - dt * 3);
  else c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), dt * (rough ? 3.5 : 2));
  if (c.speed > top) c.speed -= dt * 4;
  const lock = 0.55 / (1 + Math.max(0, Math.abs(c.speed) - 5) * 0.08); // less lock at speed, so it doesn't spin round
  c.steer += ((input.steer || 0) * lock - c.steer) * Math.min(1, dt * 5);
  // move, unless the spot ahead is somewhere carts can't go
  const yawRate = c.speed * Math.tan(c.steer) / WHEELBASE;
  const ny = c.yaw + yawRate * dt, f = { x: Math.sin(ny), z: -Math.cos(ny) };
  const nx = c.x + f.x * c.speed * dt, nz = c.z + f.z * c.speed * dt;
  const probe = (c.speed >= 0 ? 1 : -1) * (1.4 + Math.abs(c.speed) * 0.08), px = nx + f.x * probe, pz = nz + f.z * probe;
  const ahead = W.surf(px, pz);
  const onPath = opts.onPath && opts.onPath(px, pz);
  const tree = W.trees && W.trees.find(t => Math.abs(t.x - px) < 0.9 && Math.abs(t.z - pz) < 0.9);
  // golfers and other carts (opts.obstacles, from collide.js)
  const hit = opts.obstacles && Math.abs(c.speed) > 0.05 ? cartHits(cartBox(nx, nz, ny), opts.obstacles) : null;
  c.lastHit = hit ? { o: hit, speed: Math.abs(c.speed), vx: f.x * c.speed, vz: f.z * c.speed } : null; // for knockdowns (course/play.js)
  if ((!c.auto && !onPath && BLOCKED[ahead]) || tree || hit) {
    msg = tree ? 'Bump! A tree.' : hit ? (hit.name ? `Watch out for ${hit.name}!` : 'Bump!') : BLOCKED[ahead];
    c.speed = -c.speed * 0.25; c.blockedT = 0.3;
  } else { c.x = nx; c.z = nz; c.yaw = ny; }
  return msg;
}

// Start driving itself along points; onArrive() at the last one. path: extra points it may start
// again from when it gets stuck (the cart path); onReset() is told when it does.
export function driveTo(c, points, onArrive, extra = {}) {
  c.auto = { points, i: 0, onArrive, mode: 'drive', t: 0, tries: 0, side: 0, sideT: 0, best: Infinity, progT: 0,
    watch: { x: c.x, z: c.z, t: 0 }, path: extra.path || null, onReset: extra.onReset || null };
}

// How far a cart can go from (x, z) heading yaw, up to look metres, before a tree, ground it can't
// use, or something in avoid. Infinity when the way is clear.
export function freeAhead(W, x, z, yaw, look, near, avoid, blocked) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw);
  for (let d = 1.2; d <= look + 1e-6; d += 0.6) {
    const px = x + fx * d, pz = z + fz * d;
    for (const t of near) if (Math.abs(t.x - px) < AP.TREE_R && Math.abs(t.z - pz) < AP.TREE_R && Math.hypot(t.x - px, t.z - pz) < AP.TREE_R) return d;
    if (blocked && blocked(px, pz)) return d;
    for (const o of avoid) if (Math.hypot(o.x - px, o.z - pz) < (o.r || 0.4) + 0.9) return d;
  }
  return Infinity;
}

const treesNear = (W, x, z, r) => (W.trees || []).filter(t => Math.abs(t.x - x) < r && Math.abs(t.z - z) < r);
// ground a self-driving cart keeps off (greens, tees, bunkers, water) unless it's the cart path
function blockedFor(W, path) {
  return (x, z) => !!BLOCKED[W.surf(x, z)] && W.surf(x, z) !== 'ob' && !(path && path.some(p => Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3));
}

// One frame of self-driving: the input for moveCart
export function pilot(c, dt, W, opts = {}) {
  const a = c.auto, avoid = opts.avoid || [];
  a.t += dt;
  if (a.mode === 'fade') return fadeStep(c, a, dt, W, avoid);
  let p = a.points[a.i];
  if (!p) return finish(c, a);
  let dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
  const last = a.i === a.points.length - 1;
  if (d < (last ? 1.5 : 3)) {
    a.i++; a.best = Infinity; a.progT = 0; a.troubleT = 0;
    if (a.i >= a.points.length) return finish(c, a);
    p = a.points[a.i]; dx = p.x - c.x; dz = p.z - c.z; d = Math.hypot(dx, dz);
  }
  // getting closer? (10 s without: start again from the path)
  if (d < a.best - 1) { a.best = d; a.progT = 0; } else a.progT += dt;
  // stuck? under 0.5 m in 1.5 s, whatever it was trying
  const w = a.watch; w.t += dt;
  if (w.t >= AP.STUCK_T) {
    const moved = Math.hypot(c.x - w.x, c.z - w.z);
    w.x = c.x; w.z = c.z; w.t = 0;
    if (moved < AP.STUCK_D) {
      a.tries++;
      if (a.tries > AP.TRIES) return startFade(c, a);
      // back up with the wheels turned so the nose swings away from what's in the way, then try the other side
      const near = treesNear(W, c.x, c.z, 9), bl = blockedFor(W, a.path);
      const fl = freeAhead(W, c.x, c.z, c.yaw - AP.SIDE, AP.LOOK, near, avoid, bl), fr = freeAhead(W, c.x, c.z, c.yaw + AP.SIDE, AP.LOOK, near, avoid, bl);
      const o = fr < fl ? 1 : fl < fr ? -1 : (a.side ? -a.side : 1); // the side it's blocked on
      a.mode = 'back'; a.modeT = AP.BACK_T; a.backSteer = o;
      a.side = a.lastSide ? -a.lastSide : -o; a.lastSide = a.side; a.sideT = AP.BACK_T + 3;
    }
  }
  if (a.progT > AP.GIVE_UP) return startFade(c, a);
  if (a.sideT > 0) a.sideT -= dt; else a.side = 0;
  const want = Math.atan2(dx, -dz), e = wrap(want - c.yaw);
  if (a.mode !== 'drive' || (a.troubleT && a.progT > 1.5)) a.troubleT = (a.troubleT || 0) + dt; // backing, turning or not getting closer since: counts towards giving up
  if (a.troubleT > AP.GIVE_UP) return startFade(c, a);
  const bl = blockedFor(W, a.path);
  if (a.mode === 'back') {
    // reversing after getting stuck (a tree right behind ends it early)
    a.modeT -= dt;
    const behind = freeAhead(W, c.x, c.z, c.yaw + Math.PI, 2.0, treesNear(W, c.x, c.z, 6), avoid, null);
    if (a.modeT <= 0 || behind < 2.0) a.mode = 'drive';
    else return { throttle: -1, steer: a.backSteer, boost: false };
  }
  if (a.mode === 'turn') {
    // a three-point turn: back up turning one way, then forward on full lock the other, until it faces about right
    a.modeT -= dt;
    const near = treesNear(W, c.x, c.z, 6);
    if (a.phase === 'rev') {
      const behind = freeAhead(W, c.x, c.z, c.yaw + Math.PI, 2.0, near, avoid, null);
      if (a.modeT > 0 && behind >= 2.0) return { throttle: -1, steer: -a.turnDir, boost: false };
      a.phase = 'fwd'; a.modeT = 2.2;
    }
    const ahead = freeAhead(W, c.x, c.z, c.yaw, 2.0, near, avoid, bl);
    if (Math.abs(e) > 0.7 && a.modeT > 0 && ahead >= 2.0) return { throttle: 0.6, steer: a.turnDir, boost: false };
    a.cycles = (a.cycles || 0) + 1;
    if (Math.abs(e) > 1.2 && a.cycles < 4) { a.phase = 'rev'; a.modeT = 1.6; a.turnDir = e >= 0 ? 1 : -1; return { throttle: -1, steer: -a.turnDir, boost: false }; }
    a.mode = 'drive';
  }
  // a turn of more than 120 degrees: back up first, turning, then go
  if (Math.abs(e) > AP.TURN3 && Math.abs(c.speed) < 2.5) {
    if (freeAhead(W, c.x, c.z, c.yaw + Math.PI, 2.0, treesNear(W, c.x, c.z, 6), avoid, null) === Infinity) {
      a.mode = 'turn'; a.phase = 'rev'; a.modeT = 1.6; a.cycles = 0; a.turnDir = e >= 0 ? 1 : -1;
      return { throttle: -1, steer: -a.turnDir, boost: false };
    }
  }
  // look ahead: straight on and 30 degrees either side, no further than where it's going
  const look = last ? Math.min(AP.LOOK, Math.max(1.5, d - 0.5)) : AP.LOOK;
  const near = treesNear(W, c.x, c.z, look + 3);
  const fS = freeAhead(W, c.x, c.z, c.yaw, look, near, avoid, bl);
  let steer = clamp(e * 2.2, -1, 1), throttle = Math.abs(e) > 1.2 ? 0.3 : 1;
  if (fS !== Infinity) {
    const fL = freeAhead(W, c.x, c.z, c.yaw - AP.SIDE, look, near, avoid, bl), fR = freeAhead(W, c.x, c.z, c.yaw + AP.SIDE, look, near, avoid, bl);
    const s = a.side || a.round || (fR > fL ? 1 : fL > fR ? -1 : e >= 0 ? 1 : -1);
    a.round = s; steer = s; // keep going round the same side until the way is clear throttle = fS < 2.4 ? (Math.max(fL, fR) < 2.4 ? 0 : 0.25) : 0.5;
  } else {
    a.round = 0;
    // going round the other way for a moment after backing off
    if (a.side) steer = clamp(steer + a.side * 0.6, -1, 1);
    // don't turn back into something just passed: hold the line until that side is clear
    const sd = Math.sign(steer);
    if (Math.abs(steer) > 0.15 && freeAhead(W, c.x, c.z, c.yaw + sd * AP.SIDE, Math.min(look, 3.5), near, avoid, bl) !== Infinity) steer = 0;
  }
  return { throttle, steer, boost: false };
}

function finish(c, a) {
  const cb = a.onArrive; c.auto = null; c.speed *= 0.3;
  if (cb) cb();
  return { throttle: 0, steer: 0 };
}

// fade out, start again at the nearest free point of the route (or the path), fade back in
function startFade(c, a) { a.mode = 'fade'; a.fadeT = 0; a.moved = false; c.speed = 0; return { throttle: 0, steer: 0 }; }
function fadeStep(c, a, dt, W, avoid) {
  a.fadeT += dt;
  if (!a.moved && a.fadeT >= AP.FADE) { restart(c, a, W, avoid); a.moved = true; if (a.onReset) a.onReset(); }
  c.fade = a.fadeT < AP.FADE ? 1 - a.fadeT / AP.FADE : Math.min(1, (a.fadeT - AP.FADE) / AP.FADE);
  if (a.fadeT >= AP.FADE * 2) {
    c.fade = 1; a.mode = 'drive'; a.troubleT = 0; a.tries = 0; a.progT = 0; a.best = Infinity; a.side = 0; a.sideT = 0;
    a.watch = { x: c.x, z: c.z, t: 0 };
    if (a.i >= a.points.length) return finish(c, a);
  }
  return { throttle: 0, steer: 0 };
}
// is (x, z) a free spot for a cart? no trunk within 2.2 m, nothing in avoid within 3 m, usable ground
export function freeSpot(W, x, z, avoid) {
  if ((W.trees || []).some(t => Math.abs(t.x - x) < 2.2 && Math.abs(t.z - z) < 2.2 && Math.hypot(t.x - x, t.z - z) < 2.2)) return false;
  if (avoid.some(o => Math.hypot(o.x - x, o.z - z) < 3)) return false;
  return true;
}
function restart(c, a, W, avoid) {
  // the route's own points from here on, nearest first; else the nearest free point on the path
  let best = null, bd = Infinity;
  for (let j = a.i; j < a.points.length; j++) {
    const q = a.points[j], d = Math.hypot(q.x - c.x, q.z - c.z);
    if (d > 2 && d < bd && freeSpot(W, q.x, q.z, avoid)) { bd = d; best = { q, j }; }
  }
  if (!best && a.path) for (const q of a.path) {
    const d = Math.hypot(q.x - c.x, q.z - c.z);
    if (d > 2 && d < bd && freeSpot(W, q.x, q.z, avoid)) { bd = d; best = { q, j: a.i - 1 }; }
  }
  if (!best) return;
  const { q, j } = best;
  a.i = j + 1;
  const nxt = a.points[a.i] || a.points[a.points.length - 1];
  c.x = q.x; c.z = q.z; c.speed = 0; c.steer = 0;
  if (nxt && Math.hypot(nxt.x - q.x, nxt.z - q.z) > 0.5) c.yaw = Math.atan2(nxt.x - q.x, -(nxt.z - q.z));
  if (j === a.points.length - 1) a.i = a.points.length; // it's put down where it was going
}
