// makeRoom.js: how the Tour Match Play gallery makes room (no three.js, so it can be tested).
// - "Fore!": a shot coming down within 10 m of spectators; the ones near where it comes down duck.
// - The ring: a ball at rest in or near the gallery (within 4 m of a rope or 5 m of a spectator, or with
//   anyone within 6 m in the lane to the hole or the swing space behind the ball: needsRoom). Spectators
//   within 6 m walk out to a loose ring 5-6 m from it, leaving an open lane towards the hole (30 degrees
//   each side, so at least 25 clear) and a gap behind the ball for the swing; anyone standing in the lane
//   further out (up to 25 m, no further than the hole) steps to its edge. Two marshals (from within
//   60 m; if there aren't any, two of the ring) stand at the edges of the lane: marshalPlan.
// - Stepping aside: a spectator within 1.5 m of a golfer walking past steps 1.2 m to the side.
// - Free drops from the grandstand, the hospitality tent, the TV towers and the commentary booth
//   (the structures; rules.js structureRelief does the drop).
// Everything here is worked out from positions alone (the seed for the little bit of randomness is the
// ball's position), so every screen makes the same ring without any messages.
import { mulberry32 } from '../physics.js';

export const ROOM = {
  near: 6,                 // m: spectators this close to the ball move
  ring: 5.2,               // m: the ring's first row (the second is a metre further out)
  row: 1.05,               // m between the ring's rows
  gap: 0.8,                // m between people in the ring
  lane: 30 * Math.PI / 180, // the lane towards the hole, each side (at least 25 degrees stays clear)
  laneLen: 25,             // m: how far out people move out of the lane
  back: 22 * Math.PI / 180, // the gap behind the ball, each side
  rope: 4,                 // m: a ball this close to a rope is "in the gallery"
  gallery: 5,              // m: ... or this close to a spectator
  swing: 3.5,              // m: the swing space behind the ball
  marshals: 60,            // m: marshals this close come over
  fore: 10,                // m: "Fore!" when a shot comes down this close to spectators
  duck: 13,                // m: the spectators who duck
  aside: 1.5,              // m: a golfer this close makes a spectator step aside
  step: 1.2,               // m: how far they step
};

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dirX = a => Math.sin(a), dirZ = a => Math.cos(a); // angles as atan2(dx, dz), the course's convention

// people: [{ x, z }] (where the spectators stand). Is (x, z) in or near the gallery?
export function inGallery(people, ropes, x, z, r = ROOM.gallery) {
  for (const p of people) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r) return true;
  for (const [x0, z0, x1, z1] of ropes || []) if (segDist(x, z, x0, z0, x1, z1) < r) return true;
  return false;
}
function segDist(x, z, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz, k = l2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)) : 0;
  return Math.hypot(x - x0 - dx * k, z - z0 - dz * k);
}

// Does a ball at rest need room made round it? In or by the gallery (4 m from a rope, 5 m from a spectator),
// or someone within 6 m in the lane to the hole or the swing space behind the ball.
export function needsRoom(people, ropes, ball, cup) {
  for (const [x0, z0, x1, z1] of ropes || []) if (segDist(ball.x, ball.z, x0, z0, x1, z1) < ROOM.rope) return true;
  const pin = Math.atan2(cup.x - ball.x, cup.z - ball.z);
  for (const p of people) {
    const dx = p.x - ball.x, dz = p.z - ball.z; if (Math.abs(dx) > ROOM.near || Math.abs(dz) > ROOM.near) continue;
    const d = Math.hypot(dx, dz); if (d < ROOM.gallery) return true;
    if (d < ROOM.near) { const rel = Math.abs(wrap(Math.atan2(dx, dz) - pin)); if (rel < ROOM.lane || (rel > Math.PI - ROOM.back && d < ROOM.swing + 1)) return true; }
  }
  return false;
}

// The ring round a ball. people: [{ x, z }] (index = the spectator's), ball, cup: { x, z }.
// ok(x, z): false where nobody can stand (water). Returns a Map: index -> { x, z } (where they go).
export function ringPlan(people, ball, cup, ok = () => true) {
  const out = new Map(), pin = Math.atan2(cup.x - ball.x, cup.z - ball.z);
  const rnd = mulberry32((Math.round(ball.x * 10) * 73856093) ^ (Math.round(ball.z * 10) * 19349663));
  const ring = [], lane = [], laneLen = Math.min(ROOM.laneLen, Math.hypot(cup.x - ball.x, cup.z - ball.z) + 2);
  people.forEach((p, i) => {
    const dx = p.x - ball.x, dz = p.z - ball.z;
    if (Math.abs(dx) > ROOM.laneLen || Math.abs(dz) > ROOM.laneLen) return;
    const d = Math.hypot(dx, dz), rel = wrap(Math.atan2(dx, dz) - pin);
    if (d < ROOM.near) ring.push({ i, rel, d });
    else if (d < laneLen && Math.abs(rel) < ROOM.lane + 0.03) lane.push({ i, rel, d });
  });
  // the ring: rows of slots from the lane's edge round to the gap behind, each side; each person takes the
  // nearest free slot to where they'd like to be (their own direction from the ball), front row first.
  // People further out in the lane use the same rows (at their own distance), so nobody ends up on
  // top of anybody else.
  const lo = ROOM.lane + 0.18, hi = Math.PI - ROOM.back, used = new Set(); // (the lane edge itself is the marshals')
  const place = (q, row0, rows, want) => {
    const side = q.rel > 0.001 ? 1 : q.rel < -0.001 ? -1 : (rnd() < 0.5 ? -1 : 1);
    for (let row = row0; row < row0 + rows; row++) {
      const r = ROOM.ring + row * ROOM.row, step = ROOM.gap / r, nSlots = Math.floor((hi - lo) / step) + 1, w = Math.round((want - lo) / step);
      for (let k = 0; k < 2 * nSlots; k++) { // outwards from the slot they'd like, on their side first
        const sd = k < nSlots ? side : -side, kk = k % nSlots, slot = w + ((kk + 1) >> 1) * (kk & 1 ? 1 : -1);
        if (slot < 0 || slot >= nSlots || used.has(`${row}:${sd}:${slot}`)) continue;
        const ang = pin + sd * (lo + slot * step), rr = r + (rnd() - 0.5) * 0.2, x = ball.x + dirX(ang) * rr, z = ball.z + dirZ(ang) * rr;
        if (ok(x, z)) { used.add(`${row}:${sd}:${slot}`); out.set(q.i, { x, z }); return; }
      }
    }
  };
  ring.sort((a, b) => a.d - b.d || a.i - b.i);
  for (const q of ring) place(q, 0, 8, Math.max(lo, Math.min(hi, Math.abs(q.rel))));
  lane.sort((a, b) => a.d - b.d || a.i - b.i);
  for (const q of lane) place(q, Math.max(0, Math.round((q.d - ROOM.ring) / ROOM.row)), 4, lo);
  return out;
}
// where the two marshals stand: at the edges of the lane, just inside the ring, side-on to the lane and
// facing out towards the crowd (yaw: the way they face)
export function marshalSpots(ball, cup) {
  const pin = Math.atan2(cup.x - ball.x, cup.z - ball.z), r = ROOM.ring;
  return [1, -1].map(sd => { const a = pin + sd * (ROOM.lane + 0.04); return { x: ball.x + dirX(a) * r, z: ball.z + dirZ(a) * r, yaw: wrap(a + sd * 1.2) }; });
}
// Who holds the lane: the two marshals nearest the ball within 60 m (marshals: [{ i, x, z }]); for any spot
// left over, the person from the ring (plan: ringPlan's Map) standing nearest it. Returns [{ i, x, z, yaw,
// marshal }] and takes those ring people out of plan.
export function marshalPlan(marshals, plan, ball, cup, ok = () => true) {
  const spots = marshalSpots(ball, cup).filter(t => ok(t.x, t.z)), out = [];
  const near = marshals.filter(m => Math.hypot(m.x - ball.x, m.z - ball.z) < ROOM.marshals)
    .sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z) || a.i - b.i);
  spots.forEach((t, k) => {
    if (near[k]) { out.push(Object.assign({ i: near[k].i, marshal: true }, t)); return; }
    let best = null, bd = Infinity;
    for (const [i, p] of plan) { const d = Math.hypot(p.x - t.x, p.z - t.z); if (d < bd) { bd = d; best = i; } }
    if (best != null) { plan.delete(best); out.push(Object.assign({ i: best, marshal: false }, t)); }
  });
  return out;
}

// A golfer near a spectator: the step to the side, { dx, dz }, or null when they're far enough away.
// p: where the spectator stands, g: { x, z, hx, hz } (hx, hz: the way the golfer is heading, or 0, 0
// standing still). Stays stepped aside until the golfer is 2.5 m away (keep: they already stepped).
export function asideStep(p, g, keep = false) {
  const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz);
  if (d > (keep ? 2.5 : ROOM.aside)) return null;
  const hl = Math.hypot(g.hx, g.hz);
  if (hl < 1e-3) return d < 1e-3 ? { dx: ROOM.step, dz: 0 } : { dx: dx / d * ROOM.step, dz: dz / d * ROOM.step }; // straight back
  const hx = g.hx / hl, hz = g.hz / hl, side = dx * hz - dz * hx; // which side of the golfer's line they're on
  const s = side >= 0 ? 1 : -1;
  return { dx: hz * s * ROOM.step, dz: -hx * s * ROOM.step };
}

// "Fore!": where a shot first comes down (land, or a spectator), from its events and samples.
export function comingDown(res) {
  if (!res || !res.events || !res.samples) return null;
  const e = res.events.find(v => v[1] === 'land' || v[1] === 'person' || v[1] === 'splash');
  if (!e) return null;
  const S = res.samples; let s = S[S.length - 1];
  for (const q of S) if (q[0] >= e[0]) { s = q; break; }
  return { t: e[0], x: s[1], z: s[3] };
}
// the indices of the people within r of (x, z)
export function peopleNear(people, x, z, r) {
  const out = [];
  people.forEach((p, i) => { if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && Math.hypot(p.x - x, p.z - z) < r) out.push(i); });
  return out;
}

// ---------- the structures you get a free drop from ----------
// gallery: crowdSpots(), plan: staffPlan(). Each is a rectangle in its own frame: u across, v forward
// (yaw: the way it faces), from u0..u1 and v0..v1.
export function structures(gallery, plan) {
  const out = [];
  for (const s of gallery.stands || []) out.push({ name: 'grandstand', x: s.x, z: s.z, yaw: s.yaw, u0: -s.w / 2 - 0.2, u1: s.w / 2 + 0.2, v0: -0.5 - (s.tiers - 1) - 0.65, v1: 0.15 });
  if (plan.tent) out.push({ name: 'hospitality tent', x: plan.tent.x, z: plan.tent.z, yaw: plan.tent.yaw, u0: -4.1, u1: 4.1, v0: -4.1, v1: 4.1 });
  for (const t of plan.pavilions || []) out.push({ name: 'hospitality pavilion', x: t.x, z: t.z, yaw: t.yaw, u0: -4.1, u1: 4.1, v0: -4.1, v1: 4.1 });
  if (plan.booth) out.push({ name: 'commentary booth', x: plan.booth.x, z: plan.booth.z, yaw: plan.booth.yaw, u0: -1.8, u1: 1.8, v0: -1.5, v1: 1.6 });
  for (const t of plan.towers || []) out.push({ name: 'TV tower', x: t.x, z: t.z, yaw: t.yaw, u0: -1.25, u1: 1.25, v0: -1.25, v1: 1.25 });
  return out;
}
// (x, z) in the structure's own frame
export function toLocal(s, x, z) {
  const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return { u: dx * c - dz * n, v: dx * n + dz * c };
}
export function toWorld(s, u, v) {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return { x: s.x + u * c + v * n, z: s.z - u * n + v * c };
}
// the structure a ball at (x, z) is under or against (within margin m), or null
export function structureAt(list, x, z, margin = 0.3) {
  for (const s of list || []) { const l = toLocal(s, x, z); if (l.u > s.u0 - margin && l.u < s.u1 + margin && l.v > s.v0 - margin && l.v < s.v1 + margin) return s; }
  return null;
}
