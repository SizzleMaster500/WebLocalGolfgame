// caddySpot.js: where a caddy stands (Tour Match Play). Pure: no three.js, so it can be tested.
//  - at their player's address: on the side the player faces (across the ball from them), a little back,
//    3-4 m from the ball, facing the player; never within 15 degrees of the line of play extended behind
//    the ball, never in front; mirrored for a left-hander. On the tee: beside the tee box, outside the markers;
//  - on the green: off the green, on the far side from where the player stands over the putt, and never
//    on a putting line (ball to hole, 0.5 m either side, and 1 m on past the hole);
//  - never in water, a bunker, out of bounds, by a tree's trunk or under its branches, in the crowd or on a
//    rope, or within 1 m of another golfer or caddy: the spots are tried in order of preference, then
//    further back;
//  - while someone else plays: at least 3 m from their ball and out of the 120 degrees in front of it.
// Angles are the game's aim angle (yaw): forward is (sin yaw, -cos yaw), right is (cos yaw, sin yaw).

const fwd = yaw => ({ x: Math.sin(yaw), z: -Math.cos(yaw) });
export const faceTo = (from, to) => Math.atan2(to.x - from.x, -(to.z - from.z)); // the yaw that looks from -> to
const surfAt = (W, x, z) => (W.waterAt && W.waterAt(x, z) ? 'water' : W.surf(x, z));

// can a caddy stand here? (dry, not sand or out of bounds, clear of trees, the crowd and other people)
export function standable(W, x, z, o = {}) {
  const s = surfAt(W, x, z);
  if (s === 'water' || s === 'sand' || s === 'ob') return false;
  if (W.trees) for (const t of W.trees) {
    const dx = x - t.x, dz = z - t.z;
    if (Math.abs(dx) < 6 && Math.abs(dz) < 6 && Math.hypot(dx, dz) < Math.max(1, (t.cr || 2) * 0.85)) return false; // trunk or canopy
  }
  if (o.blocked && o.blocked(x, z)) return false;              // the gallery, the ropes
  if (o.others) for (const q of o.others) if (Math.hypot(x - q.x, z - q.z) < 1) return false;
  return true;
}
// the angle (0..pi) between where a point is from the ball and the line of play
function angleFromLine(ball, yaw, x, z) {
  const f = fwd(yaw), dx = x - ball.x, dz = z - ball.z, d = Math.hypot(dx, dz) || 1e-9;
  return Math.acos(Math.max(-1, Math.min(1, (dx * f.x + dz * f.z) / d)));
}
// in front of a player at address: within 60 degrees either side of the line of play
export const inFront = (ball, yaw, x, z) => angleFromLine(ball, yaw, x, z) < Math.PI / 3;
// on the line of play extended behind the ball (within 15 degrees)
export const behindLine = (ball, yaw, x, z) => angleFromLine(ball, yaw, x, z) > Math.PI - (15 * Math.PI / 180);

// At their own player's address. o: { W, ball: { x, z }, yaw, lefty, tee ({ x, z, yaw, hw, hl }, on the
// tee), others, blocked }. Returns { x, z, face }.
export function addressSpot(o) {
  const { W, ball, yaw } = o, f = fwd(yaw), r = { x: -f.z, z: f.x }, s = o.lefty ? -1 : 1;
  // [across from the player, back along the line]: on the side the player faces first, then further back,
  // then behind the player's own side as a last resort
  const prefs = [[3.4, 1.2], [3.2, 2], [3.7, 0.6], [3, 2.8], [3.8, 1.8], [4.4, 2.6], [4.8, 3.6], [5.5, 4.5], [-3.6, 3.2], [-4.5, 4.2], [6.5, 6], [-6, 6]];
  const tee = o.tee, tf = tee && fwd(tee.yaw), tr = tf && { x: -tf.z, z: tf.x };
  let fallback = null;
  for (const k of [1, 1.5, 2]) for (const [a, b] of prefs) {
    let x = ball.x + r.x * s * a * k - f.x * b * k, z = ball.z + r.z * s * a * k - f.z * b * k;
    if (tee) { // outside the markers: push out to the side of the tee box
      const lat = (x - tee.x) * tr.x + (z - tee.z) * tr.z, need = tee.hw + 1.2;
      if (Math.abs(lat) < need) { const add = (need - Math.abs(lat)) * (lat < 0 ? -1 : 1) || need; x += tr.x * add; z += tr.z * add; }
    }
    if (behindLine(ball, yaw, x, z) || inFront(ball, yaw, x, z)) continue;
    if (!fallback && surfAt(W, x, z) !== 'water') fallback = { x, z };
    if (standable(W, x, z, o)) return { x, z, face: faceTo({ x, z }, o.player || ball) };
  }
  const p = fallback || { x: ball.x + r.x * s * 3.5 - f.x, z: ball.z + r.z * s * 3.5 - f.z };
  return { x: p.x, z: p.z, face: faceTo(p, o.player || ball) };
}

// distance from a point to the segment a-b
function segDist(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / l2));
  return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t);
}
// on a putting line: the ball to the hole, 0.5 m either side, and on 1 m past the hole
export function onPuttLine(x, z, ball, cup) {
  const dx = cup.x - ball.x, dz = cup.z - ball.z, l = Math.hypot(dx, dz) || 1e-9;
  const past = { x: cup.x + dx / l, z: cup.z + dz / l };
  return segDist(x, z, ball, past) < 0.5;
}
// On the green, while their player putts. o: { W, ball, cup, yaw (the putt's aim), lefty, balls (the
// other balls on the green: their lines count too), others, blocked }. Off the green, on the side the
// player faces, as near the line of the putt as it can be. Returns { x, z, face }.
export function greenSpot(o) {
  const { W, ball, cup } = o, g = W.green || { x: cup.x, z: cup.z }, yaw = o.yaw ?? faceTo(ball, cup);
  const f = fwd(yaw), r = { x: -f.z, z: f.x }, s = o.lefty ? -1 : 1;
  const lines = [[ball, cup]].concat((o.balls || []).map(b => [b, cup]));
  const offLines = (x, z) => lines.every(([a]) => !onPuttLine(x, z, a, cup)) && segDist(x, z, ball, cup) > 1.5;
  const out = [];
  // directions out from the middle of the green, starting square to the putt on the side the player faces
  for (let k = 0; k < 16; k++) {
    const a = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (Math.PI / 8);
    const dx = (r.x * s) * Math.cos(a) + f.x * Math.sin(a), dz = (r.z * s) * Math.cos(a) + f.z * Math.sin(a);
    // walk out until off the green (and the fringe), then a step more
    let d = 0, x = g.x, z = g.z;
    while (d < 60) { d += 0.5; x = g.x + dx * d; z = g.z + dz * d; const sf = surfAt(W, x, z); if (sf !== 'green' && sf !== 'fringe') break; }
    for (const extra of [1.2, 2.2, 3.5]) {
      const px = g.x + dx * (d + extra), pz = g.z + dz * (d + extra);
      if (surfAt(W, px, pz) === 'green' || !offLines(px, pz) || !standable(W, px, pz, o)) continue;
      out.push({ x: px, z: pz, k, near: Math.hypot(px - ball.x, pz - ball.z) });
      break;
    }
    if (out.length >= 3) break;
  }
  const best = out.sort((p, q) => p.k - q.k || p.near - q.near)[0] || { x: g.x + r.x * s * 20, z: g.z + r.z * s * 20 };
  return { x: best.x, z: best.z, face: faceTo(best, ball) };
}

// While someone else plays (hitter: { x, z, yaw }): a spot near where a caddy (or a golfer) wants to be
// that is at least 3 m from the hitter's ball and out of the 120 degrees in front. Returns the same point
// when it's already fine.
export function clearOfShot(W, want, hitter, o = {}) {
  const ok = (x, z) => Math.hypot(x - hitter.x, z - hitter.z) >= 3 && !inFront(hitter, hitter.yaw, x, z) && standable(W, x, z, o);
  if (ok(want.x, want.z)) return { x: want.x, z: want.z, moved: false };
  // out to the side of the line (whichever side it's on), a bit back
  const f = fwd(hitter.yaw), r = { x: -f.z, z: f.x };
  const side = ((want.x - hitter.x) * r.x + (want.z - hitter.z) * r.z) >= 0 ? 1 : -1;
  const along = (want.x - hitter.x) * f.x + (want.z - hitter.z) * f.z;
  for (const sd of [side, -side]) for (const d of [4, 6, 8, 11, 15]) for (const back of [Math.min(along, 0), -2, -4]) {
    const x = hitter.x + r.x * sd * d + f.x * back, z = hitter.z + r.z * sd * d + f.z * back;
    if (ok(x, z)) return { x, z, moved: true };
  }
  return { x: hitter.x + r.x * side * 5 - f.x * 3, z: hitter.z + r.z * side * 5 - f.z * 3, moved: true };
}

// Walking: is this step somewhere a caddy shouldn't walk (a green, a bunker, water, or in front of a
// player at address)? hitter: { x, z, yaw } or null.
export function walkBlocked(W, x, z, hitter, onGreenOk = false) {
  const s = surfAt(W, x, z);
  if (s === 'water' || s === 'sand' || (s === 'green' && !onGreenOk)) return true;
  if (hitter && Math.hypot(x - hitter.x, z - hitter.z) < 120 && inFront(hitter, hitter.yaw, x, z)) return true;
  return false;
}
// A walking step from (x, z) towards (tx, tz), of length step: straight if it can, else turned up to 100
// degrees either way to go round; null when every way is blocked (stand still). Starting inside blocked
// ground (a caddy already on the green, say) is allowed to walk out.
export function walkStep(W, x, z, tx, tz, step, hitter) {
  const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1e-9, ux = dx / d, uz = dz / d;
  const here = walkBlocked(W, x, z, hitter);
  for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.75, -1.75]) {
    const c = Math.cos(a), s = Math.sin(a), vx = ux * c - uz * s, vz = ux * s + uz * c;
    const nx = x + vx * step, nz = z + vz * step;
    // look a couple of metres ahead too, so it turns before the edge
    if (!walkBlocked(W, nx, nz, hitter) && (here || !walkBlocked(W, x + vx * 2, z + vz * 2, hitter) || Math.hypot(tx - nx, tz - nz) < 2)) return { x: nx, z: nz, heading: Math.atan2(vx, -vz) };
    if (here && a === 0) return { x: nx, z: nz, heading: Math.atan2(vx, -vz) }; // walking out of it: straight on
  }
  return null;
}
