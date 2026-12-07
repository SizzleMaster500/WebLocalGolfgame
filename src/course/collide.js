// collide.js: simple collisions on the ground (x and z only) between golfers, golf carts and tree
// trunks. A golfer is a circle; a cart is a box turned with the cart. No rendering code, so it is
// tested in Node (tests/collide.test.mjs).
//
// Each computer only moves its own golfer and cart; everything else (other players, their carts,
// trees) is a fixed obstacle that you slide along or bump into.

export const GOLFER_R = 0.35;          // a golfer's radius
export const CART_HW = 0.65, CART_HL = 1.2; // half the width and half the length of a cart
export const TRUNK_R = 0.3;
export const NEAR = 10;                // only things within this many metres are checked

// A cart as a box: centre, heading (yaw 0 = towards -z) and half sizes
export const cartBox = (x, z, yaw, hw = CART_HW, hl = CART_HL) => ({ x, z, yaw, hw, hl });
const axes = b => { const f = { x: Math.sin(b.yaw), z: -Math.cos(b.yaw) }; return { f, r: { x: -f.z, z: f.x } }; };

// Circle against circle. Returns how far to push circle A out, along the normal (from B to A), or null.
export function circleCircle(ax, az, ar, bx, bz, br) {
  const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz), pen = ar + br - d;
  if (pen <= 0) return null;
  if (d < 1e-6) return { nx: 1, nz: 0, depth: pen };
  return { nx: dx / d, nz: dz / d, depth: pen };
}

// Box against circle. The normal points from the box towards the circle.
export function boxCircle(b, cx, cz, r) {
  const { f, r: rt } = axes(b), dx = cx - b.x, dz = cz - b.z;
  const u = dx * rt.x + dz * rt.z, v = dx * f.x + dz * f.z;          // circle centre in the box's own axes
  const qu = Math.max(-b.hw, Math.min(b.hw, u)), qv = Math.max(-b.hl, Math.min(b.hl, v));
  const du = u - qu, dv = v - qv, d = Math.hypot(du, dv);
  if (d > 1e-6) {
    if (d >= r) return null;
    const lu = du / d, lv = dv / d;
    return { nx: lu * rt.x + lv * f.x, nz: lu * rt.z + lv * f.z, depth: r - d };
  }
  // the centre is inside the box: push out through the nearest side
  const pu = b.hw - Math.abs(u), pv = b.hl - Math.abs(v);
  if (pu < pv) { const s = u < 0 ? -1 : 1; return { nx: rt.x * s, nz: rt.z * s, depth: pu + r }; }
  const s = v < 0 ? -1 : 1; return { nx: f.x * s, nz: f.z * s, depth: pv + r };
}

// Box against box (separating axes). The normal points from box A towards box B.
export function boxBox(a, b) {
  const A = axes(a), B = axes(b), dx = b.x - a.x, dz = b.z - a.z;
  let best = null;
  for (const ax of [A.r, A.f, B.r, B.f]) {
    const ra = a.hw * Math.abs(A.r.x * ax.x + A.r.z * ax.z) + a.hl * Math.abs(A.f.x * ax.x + A.f.z * ax.z);
    const rb = b.hw * Math.abs(B.r.x * ax.x + B.r.z * ax.z) + b.hl * Math.abs(B.f.x * ax.x + B.f.z * ax.z);
    const dist = dx * ax.x + dz * ax.z, pen = ra + rb - Math.abs(dist);
    if (pen <= 0) return null;
    if (!best || pen < best.depth) { const s = dist < 0 ? -1 : 1; best = { nx: ax.x * s, nz: ax.z * s, depth: pen }; }
  }
  return best;
}

// Moves a walking golfer at (x, z) out of everything it overlaps, so it slides along edges instead
// of sticking. obstacles: { circles: [{x, z, r}], boxes: [box] }. Returns the corrected position.
export function resolveWalker(x, z, obstacles, r = GOLFER_R) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of obstacles.circles || []) {
      if (Math.abs(c.x - x) > NEAR || Math.abs(c.z - z) > NEAR) continue;
      const h = circleCircle(x, z, r, c.x, c.z, c.r);
      if (h) { x += h.nx * (h.depth + 1e-4); z += h.nz * (h.depth + 1e-4); moved = true; }
    }
    for (const b of obstacles.boxes || []) {
      if (Math.abs(b.x - x) > NEAR || Math.abs(b.z - z) > NEAR) continue;
      const h = boxCircle(b, x, z, r);
      if (h) { x += h.nx * (h.depth + 1e-4); z += h.nz * (h.depth + 1e-4); moved = true; }
    }
    if (!moved) break;
  }
  return { x, z };
}

// What a cart at this box would hit: the first obstacle it overlaps (with its label), or null.
export function cartHits(box, obstacles) {
  for (const c of obstacles.circles || []) {
    if (Math.abs(c.x - box.x) > NEAR || Math.abs(c.z - box.z) > NEAR) continue;
    if (boxCircle(box, c.x, c.z, c.r)) return c;
  }
  for (const b of obstacles.boxes || []) {
    if (Math.abs(b.x - box.x) > NEAR || Math.abs(b.z - box.z) > NEAR) continue;
    if (boxBox(box, b)) return b;
  }
  return null;
}

// A free spot for a golfer near (x, z): on a ring around it, away from every obstacle and from the
// points in avoid (other players' balls). ok(x, z) can reject spots (water and so on).
export function freeSpot(x, z, obstacles, { minR = 2, maxR = 8, avoid = [], avoidR = 2, ok = () => true, prefer = 0 } = {}) {
  for (let rad = minR; rad <= maxR; rad += 0.75) {
    for (let i = 0; i < 16; i++) {
      const a = prefer + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 8, px = x + Math.sin(a) * rad, pz = z - Math.cos(a) * rad;
      if (!ok(px, pz)) continue;
      if (avoid.some(p => Math.hypot(p.x - px, p.z - pz) < avoidR)) continue;
      const fixed = resolveWalker(px, pz, obstacles);
      if (Math.hypot(fixed.x - px, fixed.z - pz) < 1e-3) return { x: px, z: pz };
    }
  }
  return { x: x + maxR, z };
}
