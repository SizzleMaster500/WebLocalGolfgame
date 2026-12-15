// hole.js: turns a hole from holes.js into a "world" the physics, the renderer and the rules use:
// height(x, z), surf(x, z), trees, water, tees, green, pins, cart path and clubhouse.
// No rendering code in here, so the rules tests can load holes in Node.
import { mulberry32, smooth, lerp, clamp } from '../physics.js';

const DEFAULT_ROUGH = 14;   // width of the rough between the fairway and the trees
export const PATH_HW = 1.3; // half the width of the cart path

// ---------- shape helpers ----------
// Signed distance to an ellipse {x, z, rx, rz, rot} or circle {x, z, r} (approximate outside, fine for terrain)
export function ellipseDist(e, x, z) {
  if (e.r !== undefined && e.rx === undefined) return Math.hypot(x - e.x, z - e.z) - e.r;
  const c = Math.cos(-(e.rot || 0)), s = Math.sin(-(e.rot || 0));
  const dx = x - e.x, dz = z - e.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  const k = Math.hypot(lx / e.rx, lz / e.rz);
  return (k - 1) * Math.min(e.rx, e.rz);
}
// Distance from a point to a polyline, the distance along it, and which side (-1 left, 1 right)
function polyInfo(pts, cum, x, z) {
  let best = 1e9, bs = 0, side = 1, seg = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], bx = pts[i + 1][0], bz = pts[i + 1][1];
    // quick reject: this segment's box is further away than the best so far
    if ((x < Math.min(ax, bx) - best || x > Math.max(ax, bx) + best || z < Math.min(az, bz) - best || z > Math.max(az, bz) + best) && best < 1e8 && i !== 0 && i !== pts.length - 2) continue;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / L2;
    const tc = t < 0 ? 0 : t > 1 ? 1 : t;
    const d = Math.hypot(x - ax - tc * dx, z - az - tc * dz);
    if (d < best) {
      best = d; seg = i;
      // beyond the ends the distance along keeps counting (negative behind the tee)
      const tt = (i === 0 && t < 0) || (i === pts.length - 2 && t > 1) ? t : tc;
      bs = cum[i] + tt * (cum[i + 1] - cum[i]);
      side = (dx * (z - az) - dz * (x - ax)) < 0 ? -1 : 1;
    }
  }
  return { d: best, s: bs, side, seg };
}
function cumulative(pts) { const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return c; }
function pointOn(pts, cum, s) {
  const n = pts.length;
  let i = 0; while (i < n - 2 && s > cum[i + 1]) i++;
  const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, L = Math.hypot(dx, dz) || 1, t = (s - cum[i]) / L;
  return { x: ax + dx * t, z: az + dz * t, dx: dx / L, dz: dz / L };
}
// Smoothly joined height profile [[s, h], ...]
function profile(points, s) {
  if (!points || !points.length) return 0;
  if (s <= points[0][0]) return points[0][1];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    if (s <= b[0]) return lerp(a[1], b[1], smooth(a[0], b[0], s));
  }
  return points[points.length - 1][1];
}

// Rounds off the corners of a centre line (Chaikin's method), keeping the tee and green ends,
// so doglegs are smooth curves rather than sharp corners.
export function roundCorners(path, iterations = 2) {
  let p = path;
  for (let k = 0; k < iterations; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i < p.length - 2) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

// The alpine course's rise and fall: straight lines between the [s, h] points (so a slope is the grade
// written down, never 1.5 times it as with the smooth curve above), with the corners rounded off over
// about 30 m. Returns h(s).
function gradeProfile(points, s0, s1) {
  const lin = s => {
    if (s <= points[0][0]) return points[0][1];
    for (let i = 0; i < points.length - 1; i++) { const a = points[i], b = points[i + 1]; if (s <= b[0]) return a[1] + (b[1] - a[1]) * (s - a[0]) / (b[0] - a[0]); }
    return points[points.length - 1][1];
  };
  const n = Math.ceil(s1 - s0) + 1, R = 8;
  let t = Float64Array.from({ length: n }, (_, i) => lin(s0 + i));
  for (let pass = 0; pass < 2; pass++) { // two box blurs (about 30 m wide in all)
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = -R; k <= R; k++) { const j = Math.min(n - 1, Math.max(0, i + k)); a += t[j]; c++; } out[i] = a / c; }
    t = out;
  }
  return s => { const f = Math.min(n - 1, Math.max(0, s - s0)), i = Math.min(n - 2, Math.floor(f)); return lerp(t[i], t[i + 1], f - i); };
}

export function buildHoleWorld(def, opts = {}) {
  const pts = roundCorners(def.path, def.round || 2), cum = cumulative(pts), L = cum[cum.length - 1];
  const rnd = mulberry32(1000 + (def.n + (def.seed || 0)) * 7919); // seed: another course's hole 1 gets its own trees
  const p = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
  const fw = def.fw, rough = def.rough ?? DEFAULT_ROUGH;
  const info = (x, z) => polyInfo(pts, cum, x, z);
  // the coast (Kumsal Pines, kumsal.js) is built like the plateau (level fairways, the fairway's width
  // along the hole, tree lines), on a flat plain: isAlp is both; alpineOnly the mountains' own extras
  const isCoast = def.theme === 'coastal', alpineOnly = def.theme === 'alpine';
  const isAlp = alpineOnly || isCoast;
  // the alpine course sets its fairway's width along the hole ([s, width] points: narrower in the landing area)
  const fwHalf = isAlp && def.fwProfile ? s => profile(def.fwProfile, s) / 2 * (1 + 0.025 * Math.sin(s * 0.043 + p[0]))
    : s => fw / 2 * (1 + 0.09 * Math.sin(s * 0.031 + p[0]) + 0.05 * Math.sin(s * 0.077 + p[1]));

  // ---- the alpine course's extras (plateau.js): which side the valley falls away to, the chapel's
  // knoll behind the green, the cows' field (kept clear of trees). Nothing here on the other courses.
  const valley = isAlp ? (def.valley ?? (def.hill ? -Math.sign(def.hill) : (def.n % 2 ? 1 : -1))) : 0; // +1: to the right
  const side2 = (q, o, S) => ({ x: q.x - q.dz * o * S, z: q.z + q.dx * o * S });
  let chapelSpot = null, cowField = null;
  if (isAlp && def.chapel) { const q = pointOn(pts, cum, L); const nearClub = def.club === 'green', c = side2(q, nearClub ? 82 : 30, -valley), b = nearClub ? 28 : 60; chapelSpot = { x: c.x + q.dx * b, z: c.z + q.dz * b, r: 34, h: 3 }; } // (clear of a clubhouse behind the green)
  if (isAlp && def.cows) { const S = def.cows === 'left' ? -1 : 1, d0 = fw / 2 + (def.rough ?? DEFAULT_ROUGH) + (def.ob ? 9 : 24); cowField = { side: S, d0, d1: d0 + 44, s0: 18, s1: L - 12 }; }

  // ---- the coast: dunes on the sea side (2-6 m of sand and marram grass), then the beach (out of bounds) ----
  // def.coast: { side: -1 left / 1 right, from, to (s along the hole), band (the dunes' width, 24) }
  const coast = isCoast && def.coast ? Object.assign({ from: -400, to: 1e4, band: 24 }, def.coast) : null;
  const duneIn = I => (coast ? fwHalf(Math.max(0, I.s)) + rough + 2 : 0); // where the dunes start, from the centre line
  function duneH(x, z, I, dd) {
    if (I.side !== coast.side || I.s < coast.from || I.s > coast.to) return 0;
    const u = dd - duneIn(I), k = smooth(coast.from, coast.from + 40, I.s) * (1 - smooth(coast.to - 40, coast.to, I.s)); // (the dunes rise and fall away within their own stretch)
    if (u <= 0) return 0;
    const top = 3.6 + 1.6 * Math.sin(I.s * 0.045 + p[2]) + 0.8 * Math.sin(I.s * 0.11 + p[1]); // 2-6 m
    if (u < coast.band) return k * top * (1 - Math.cos(2 * Math.PI * u / coast.band)) / 2 * (0.85 + 0.15 * Math.sin(x * 0.2 + z * 0.17)); // (a smooth mound: no cliff at its foot)
    return k * -1.2 * smooth(coast.band, coast.band + 25, u); // the beach, a little below the course
  }

  // gentle rolling ground, the hole's own rise and fall, and banks rising either side of it
  const rollK = isAlp ? 0.35 : 1; // the plateau: only a gentle roll
  const elevAt = isAlp ? gradeProfile(def.elev || [[0, 0]], -def.tees.back - 200, L + 250) : s => profile(def.elev, s);
  const hRoll0 = (x, z) => 1.4 * Math.sin(x * 0.019 + p[0]) * Math.cos(z * 0.015 + p[1]) + 0.6 * Math.sin((x * 0.7 + z) * 0.03 + p[2]) + 0.3 * Math.sin(x * 0.05 + p[1]) * Math.sin(z * 0.045 + p[3]);
  const hRoll = rollK === 1 ? hRoll0 : (x, z) => rollK * hRoll0(x, z);
  // (alpine) how far across from the centre line, carried straight on past the tee and the green (info's d
  // is the distance to the line's end there, which would ring the tee with banks)
  const e0 = pts[0], e1 = pts[pts.length - 1], dEnd = (() => { const a = pts[pts.length - 2], l = Math.hypot(e1[0] - a[0], e1[1] - a[1]) || 1; return { x: (e1[0] - a[0]) / l, z: (e1[1] - a[1]) / l }; })();
  const dStart = { x: (pts[1][0] - e0[0]) / cum[1], z: (pts[1][1] - e0[1]) / cum[1] };
  const across = (x, z, I) => I.s < 0 ? Math.abs((x - e0[0]) * dStart.z - (z - e0[1]) * dStart.x) : I.s > L ? Math.abs((x - e1[0]) * dEnd.z - (z - e1[1]) * dEnd.x) : I.d;
  function base(x, z, I = info(x, z)) {
    let h = hRoll(x, z) + elevAt(I.s);
    const dd = isAlp ? across(x, z, I) : I.d;
    h += 5 * smooth(fw / 2 + rough + 15, fw / 2 + rough + 110, dd) * (0.7 + 0.3 * Math.sin(I.s * 0.02 + p[3]));
    // a hole along a hillside (alpine): the ground rises to one side, gently across the fairway's edges
    // and more steeply further out (hill: the rise per metre; + to the right of the hole, - to the left)
    if (chapelSpot) h += chapelSpot.h * (1 - smooth(0, chapelSpot.r, Math.hypot(x - chapelSpot.x, z - chapelSpot.z)));
    if (def.hill && !isAlp) { const out = Math.max(0, I.d - fw * 0.3); h += def.hill * I.side * (Math.min(out, 60) + 0.6 * Math.max(0, Math.min(out, 260) - 60)); }
    // the plateau: the fairway itself stays level across; the rough leans at most 4% (hill, capped), and the
    // ground only steepens towards the mountains or the valley well out behind the trees (over 60 m out)
    if (isAlp) {
      const hill = clamp(def.hill || 0, -0.04, 0.04), u = dd - fwHalf(I.s), sgn = I.side * (hill ? Math.sign(hill) : valley > 0 ? -1 : 1);
      if (hill && u > 0) h += hill * I.side * (u < 8 ? u * u / 16 : u - 4);
      const w = dd - 62; if (w > 0 && alpineOnly) h += 0.14 * sgn * (w < 25 ? w * w / 50 : w - 12.5);
    }
    if (coast) h += duneH(x, z, I, dd);
    return h;
  }

  // ---- tees ----
  const d0 = { x: (pts[1][0] - pts[0][0]) / cum[1], z: (pts[1][1] - pts[0][1]) / cum[1] };
  const teeYaw = Math.atan2(d0.x, -d0.z);
  const tees = {};
  // championship tees (black): 15-25 m behind the back tee (10-15 m on par 3s); a hole can set its own
  const champ = def.tees.champ != null ? def.tees.champ : def.tees.back + (def.par === 3 ? 12 : 20);
  for (const [name, s] of [['championship', -champ], ['back', -def.tees.back], ['middle', 0], ['forward', def.tees.forward]]) {
    const q = s <= 0 ? { x: d0.x * s, z: d0.z * s, dx: d0.x, dz: d0.z } : pointOn(pts, cum, s);
    const yaw = Math.atan2(q.dx, -q.dz);
    tees[name] = { name, x: q.x, z: q.z, yaw, s, y: 0, hw: 4.5, hl: 6.5 };
  }
  for (const t of Object.values(tees)) t.y = base(t.x, t.z) + 0.35;
  const teeLocal = (t, x, z) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = x - t.x, dz = z - t.z; return [dx * c + dz * s, dx * -s + dz * c]; }; // [across, along(-forward)]
  const teeDist = (t, x, z) => { const [a, b] = teeLocal(t, x, z); const ex = Math.abs(a) - t.hw, ez = Math.abs(b) - t.hl; return ex > 0 || ez > 0 ? Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) : Math.max(ex, ez); };
  const teeList = Object.values(tees);
  // The championship tee was added later: it joins the surface map only after the trees, bushes and
  // rocks are laid out (anything on it is then cleared), so the scenery is the same as before it existed.
  const surfTees = teeList.filter(t => t.name !== 'championship');

  // ---- green ----
  const gp = pts[pts.length - 1], G = def.green;
  const green = { x: gp[0], z: gp[1], r: G.r, rx: G.r * (G.sx || 1), rz: G.r * (G.sz || 1), rot: G.rot || 0 };
  const lob = [rnd() * 6.28, rnd() * 6.28];
  const greenDist = (x, z) => {
    const a = Math.atan2(z - green.z, x - green.x);
    return ellipseDist(green, x, z) - G.r * (0.05 * Math.sin(3 * a + lob[0]) + 0.035 * Math.sin(5 * a + lob[1]));
  };
  green.y = base(green.x, green.z) + (G.raise ?? 0.45);
  // the approach direction (towards the back of the green), for a false front
  const apD = (() => { const a = pointOn(pts, cum, Math.max(0, L - 30)), dx = green.x - a.x, dz = green.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; })();
  const gSlope = G.slope || [0, 0];
  function greenH(x, z) {
    let h = green.y + gSlope[0] * (x - green.x) + gSlope[1] * (z - green.z) + (isAlp ? 0.03 : 0.05) * Math.sin(x * 0.33 + p[1]) * Math.cos(z * 0.29 + p[2]);
    // a gentle step between two tiers, a little behind the middle so no pin sits on the slope
    if (G.tier) { const t = G.tier, k = (x - green.x) * t.dir[0] + (z - green.z) * t.dir[1] - green.rz * 0.22; h += t.h * smooth(-4.5, 4.5, k); }
    // a false front: the front of the green falls back towards the fairway (a ball a little short rolls off)
    if (G.falseFront) { const a = (x - green.x) * apD.x + (z - green.z) * apD.z + green.r * 0.3; if (a < 0) h += 0.016 * a; }
    return h;
  }
  // on a tier's ramp (the step between two levels of the green), for the course tests
  const greenRamp = (x, z) => { if (!G.tier) return false; const t = G.tier, k = (x - green.x) * t.dir[0] + (z - green.z) * t.dir[1] - green.rz * 0.22; return Math.abs(k) < 4.5; };
  // three hole positions: front left, back right and middle (turned and stretched with the green)
  const pinsLocal = def.pins || [[-0.42, 0.38], [0.4, -0.4], [0.06, -0.02]]; // (a hole can set its own, e.g. all on the top tier)
  const pins = pinsLocal.map(([u, v]) => {
    const lx = u * green.rx, lz = v * green.rz;
    // face the pin positions to the hole's approach: "front" is towards the tee
    const ap = pointOn(pts, cum, Math.max(0, L - 30)), ax = green.x - ap.x, az = green.z - ap.z, al = Math.hypot(ax, az) || 1;
    const fx = ax / al, fz = az / al; // approach direction
    let x = green.x + (-fz * lx + fx * -lz) * 0.9, z = green.z + (fx * lx + fz * -lz) * 0.9;
    for (let k = 0; k < 20 && greenDist(x, z) > -3; k++) { x = lerp(x, green.x, 0.15); z = lerp(z, green.z, 0.15); }
    return { x, z };
  });

  // ---- bunkers and water ----
  const bunkers = (def.bunkers || []).map(b => Object.assign({}, b));
  const ponds = [], creeks = [];
  for (const w of def.water || []) {
    if (w.creek) {
      // (alpine: a point every 5 m, so the water follows the ground all the way and its banks stay low)
      const cp = !isAlp ? w.creek : w.creek.flatMap((a, i) => { if (i === 0) return [a]; const b0 = w.creek[i - 1], n = Math.max(1, Math.ceil(Math.hypot(a[0] - b0[0], a[1] - b0[1]) / 5)); return Array.from({ length: n }, (_, k) => [lerp(b0[0], a[0], (k + 1) / n), lerp(b0[1], a[1], (k + 1) / n)]); });
      const cc = cumulative(cp);
      creeks.push({ pts: cp, cum: cc, w: w.w, levels: cp.map(([x, z]) => base(x, z) - (w.river ? 1.0 : 0.9)), river: !!w.river, reeds: w.reeds, reedW: w.reedW });
    } else if (isAlp) {
      let lo = Infinity; const c = Math.cos(w.rot || 0), sn = Math.sin(w.rot || 0), rx = w.rx ?? w.r, rz = w.rz ?? w.r;
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, lx = Math.cos(a) * rx, lz = Math.sin(a) * rz; lo = Math.min(lo, base(w.x + lx * c - lz * sn, w.z + lx * sn + lz * c)); }
      ponds.push(Object.assign({}, w, { level: lo - 0.45 }));
    } else ponds.push(Object.assign({}, w, { level: base(w.x, w.z) - 0.55 }));
  }
  if (def.island) ponds.push({ x: green.x, z: green.z, r: def.island.r, level: green.y - 1.05, island: true });
  const creekInfo = (c, x, z) => { const I = polyInfo(c.pts, c.cum, x, z); const seg = I.seg, t = clamp((I.s - c.cum[seg]) / ((c.cum[seg + 1] - c.cum[seg]) || 1), 0, 1); return { d: I.d, level: lerp(c.levels[seg], c.levels[seg + 1], t) }; };
  const islandLand = (x, z) => greenDist(x, z) < 5.5;
  function waterAt(x, z) { // { depth info } of the water body covering x, z, or null
    for (const w of ponds) {
      const d = ellipseDist(w, x, z);
      if (d < 0 && !(w.island && islandLand(x, z))) return { pond: w, d, level: w.level };
    }
    for (const c of creeks) { const ci = creekInfo(c, x, z); if (ci.d < c.w / 2) return { creek: c, d: ci.d - c.w / 2, level: ci.level }; }
    return null;
  }

  // the coast: reeds 1-2 m wide round the ponds and along the river (part of the penalty area), except
  // where a pond says not (reeds: false) and never on a tee, a green or its banks
  function reedsAt(x, z) {
    for (const w of ponds) { if (w.reeds === false || w.island) continue; const d = ellipseDist(w, x, z); if (d >= 0 && d < (w.reedW ?? 1.6)) return true; }
    for (const c of creeks) { if (c.reeds === false) continue; const e = creekInfo(c, x, z).d - c.w / 2; if (e >= 0 && e < (c.reedW ?? 1.8)) return true; }
    return false;
  }
  // sandy waste areas: ellipses { x, z, rx, rz, rot } and strips { strip: [[x, z], ...], w }
  const wastes = (def.waste || []).map(w => (w.strip ? Object.assign({}, w, { cum: cumulative(w.strip) }) : w));
  const wasteAt = (x, z) => wastes.some(w => (w.strip ? polyInfo(w.strip, w.cum, x, z).d < w.w / 2 : ellipseDist(w, x, z) < 0));

  // ---- clubhouse and putting green ----
  let clubhouse = null, puttingGreen = null;
  if (def.club === 'tee') {
    const side = -(def.cart || 1);
    clubhouse = { x: side * 46, z: 42, yaw: Math.PI + side * 0.3 };
    puttingGreen = { x: side * 22, z: 30, rx: 11, rz: 8, rot: 0.3, flags: [[-4, 2], [5, -2], [0, 4]] };
  } else if (def.club === 'green') {
    const ap = pointOn(pts, cum, L - 1), side = def.cart || 1;
    clubhouse = { x: green.x + ap.dx * 62 + side * 22, z: green.z + ap.dz * 62, yaw: Math.atan2(ap.dx, ap.dz) };
    puttingGreen = { x: green.x + ap.dx * 36 - side * 26, z: green.z + ap.dz * 36, rx: 11, rz: 8, rot: -0.4, flags: [[-4, 2], [5, -2], [0, 4]] };
  }
  if (puttingGreen) puttingGreen.y = base(puttingGreen.x, puttingGreen.z) + 0.3;
  if (clubhouse) clubhouse.y = base(clubhouse.x, clubhouse.z);
  const clubPad = clubhouse ? { x: clubhouse.x, z: clubhouse.z, r: 20 } : null;

  // ---- height ----
  function height(x, z) {
    const I = info(x, z);
    let h = base(x, z, I);
    if (!isAlp) { for (const t of teeList) { const d = teeDist(t, x, z); if (d < 5) h = lerp(h, t.y, smooth(5, 0.3, d)); } }
    else { let bt = null, bd = 5; for (const t of teeList) { const d = teeDist(t, x, z); if (d < bd) { bd = d; bt = t; } } if (bt) h = lerp(h, bt.y, smooth(5, 0.3, bd)); } // (each pad level: the nearest tee only)
    if (clubPad) { const d = Math.hypot(x - clubPad.x, z - clubPad.z) - clubPad.r; if (d < 10) h = lerp(h, clubhouse.y, smooth(10, 0, d)); }
    if (puttingGreen) { const d = ellipseDist(puttingGreen, x, z); if (d < 6) h = lerp(h, puttingGreen.y + 0.02 * (x - puttingGreen.x), smooth(6, -0.5, d)); }
    const gd = greenDist(x, z), gb = isAlp ? 11.5 : 9; // (alpine: a longer bank up to the raised green)
    if (gd < gb) h = lerp(h, greenH(x, z), smooth(gb, -0.4, gd));
    // hazards shape the ground around the green, never the putting surface itself
    const keep = smooth(0, 1.2, gd), hGreen = h;
    for (const b of bunkers) {
      const d = ellipseDist(b, x, z);
      if (d < 2.5) {
        const depth = b.waste ? 0.25 : (b.depth ?? 0.65); // a pot bunker is deeper
        h += ((b.waste ? 0.05 : 0.22) * smooth(2.5, 0.6, d) * smooth(-0.3, 0.6, d) - depth * smooth(0.5, -1.6, d)) * keep;
      }
    }
    for (const w of ponds) {
      const d = ellipseDist(w, x, z);
      if (w.island) {
        // the island stands up out of the water; the lake bed dips around it
        const gd2 = greenDist(x, z);
        if (d < 0) { const k = smooth(5.5, 9, gd2); h = lerp(h, w.level - 0.8, k); }
        else if (d < 10) h = Math.max(h, w.level + 0.3 * smooth(0, 3, d));
        continue;
      }
      if (d < 0) h = Math.min(h, lerp(w.level + 0.15, w.level - 0.8, smooth(0, -3, d)));
      else if (d < 10) {
        const up = Math.max(h, w.level + 0.25 * smooth(0, 2, d) + 0.05);
        h = isAlp ? lerp(h, up, smooth(10, 3, d)) : up; // (alpine: the bank fades out, no step at 10 m)
      }
    }
    for (const c of creeks) {
      const ci = creekInfo(c, x, z), e = ci.d - c.w / 2;
      if (e < 4) h = Math.min(h, lerp(ci.level - 0.5, ci.level + 0.9, smooth(-c.w / 2, 4, e)));
      if (e >= 0 && e < 6) h = Math.max(h, ci.level + 0.35 * smooth(0, 1.5, e));
    }
    return gd < 1.2 ? lerp(hGreen, h, keep) : h;
  }

  // ---- surface ----
  const obSide = def.ob === 'left' ? -1 : def.ob === 'right' ? 1 : 0;
  const obOffset = fw / 2 + rough + 4;
  const bounds = (() => {
    const m = fw / 2 + rough + 95;
    const xs = pts.map(q => q[0]), zs = pts.map(q => q[1]);
    const b = { minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minZ: Math.min(...zs) - 80, maxZ: Math.max(...zs) + def.tees.back + 55 };
    if (clubhouse) { b.minX = Math.min(b.minX, clubhouse.x - 50); b.maxX = Math.max(b.maxX, clubhouse.x + 50); b.minZ = Math.min(b.minZ, clubhouse.z - 50); b.maxZ = Math.max(b.maxZ, clubhouse.z + 50); }
    return b;
  })();
  let pathDist = null;        // set once the cart path is laid out (below)
  function surf(x, z) {
    const gd = greenDist(x, z);
    if (gd < 0) return 'green';
    if (puttingGreen && ellipseDist(puttingGreen, x, z) < 0) return 'green';
    if (waterAt(x, z)) return 'water';
    if (gd < 1.2) return 'fringe'; // the collar: a band about 1.2 m wide
    if (isCoast && gd > 2.5 && reedsAt(x, z)) return 'reeds';
    for (const b of bunkers) if (ellipseDist(b, x, z) < 0) return 'sand';
    for (const t of surfTees) if (teeDist(t, x, z) < 0) return 'tee';
    if (pathDist && pathDist(x, z) < PATH_HW) return 'path';
    if (x < bounds.minX + 6 || x > bounds.maxX - 6 || z < bounds.minZ + 6 || z > bounds.maxZ - 6) return 'ob';
    const I = info(x, z);
    if (obSide && I.side === obSide && I.d > obOffset && I.s > 0 && I.s < L + 10) return 'ob';
    if (coast && I.side === coast.side && I.s > coast.from && I.s < coast.to) { const dd = across(x, z, I), u = dd - duneIn(I); if (u > coast.band) return 'ob'; if (u > 0) return 'dune'; } // the dunes, then the beach
    if (wastes.length && wasteAt(x, z)) return 'waste';
    if (I.d < fwHalf(I.s) && I.s >= def.fwStart && I.s <= L - G.r * 0.4) return 'fairway';
    return 'rough';
  }
  // mowing stripes run along the hole
  function stripeAngle(x, z) {
    const I = info(x, z), a = pts[I.seg], b = pts[I.seg + 1];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  const grad = (x, z) => { const e = 0.05; return [(height(x + e, z) - height(x - e, z)) / (2 * e), (height(x, z + e) - height(x, z - e)) / (2 * e)]; };
  const normal = (x, z) => { const q = grad(x, z), l = Math.hypot(q[0], 1, q[1]); return [-q[0] / l, 1 / l, -q[1] / l]; };

  // ---- cart path: along one side of the hole, then round behind the green ----
  const cs = def.cart || 1, cartOff = isAlp ? null : fw / 2 + rough * 0.6 + 5; // (alpine: just outside the rough, before the trees)
  const cartPath = [];
  for (let s = -def.tees.back - 12; s <= L + 6; s += 8) {
    const q = s <= 0 ? { x: d0.x * s, z: d0.z * s, dx: d0.x, dz: d0.z } : pointOn(pts, cum, s);
    // the path starts beside the tees (so the carts are parked close by), then moves out along the rough
    let off = lerp(10, cartOff ?? fwHalf(Math.max(s, 0)) + rough + 3, smooth(5, 70, s)) + 2 * Math.sin(s * 0.02 + p[2]);
    // swing wide around the green, the tees and any bunker near the path
    off = Math.max(off, s > L - G.r * 2 ? G.r * 1.6 + 6 : 0);
    let x = q.x - q.dz * off * cs, z = q.z + q.dx * off * cs;
    for (let k = 0; k < 8 && bunkers.some(b => ellipseDist(b, x, z) < 3); k++) { x -= q.dz * 3 * cs; z += q.dx * 3 * cs; }
    cartPath.push({ x, z });
  }
  { // carry on past the green towards the next tee
    const q = pointOn(pts, cum, L), last = cartPath[cartPath.length - 1];
    for (let k = 1; k <= 6; k++) cartPath.push({ x: last.x + q.dx * 9 * k - q.dz * 2 * k * cs, z: last.z + q.dz * 9 * k + q.dx * 2 * k * cs });
  }
  for (const c of cartPath) { const w = waterAt(c.x, c.z); c.bridge = !!w; c.y = w ? w.level + 0.6 : height(c.x, c.z); }
  // the path itself: a smooth curve through those points, sampled every 1.5 m, and a grid to look it up fast
  const cartLine = [];
  for (let i = 0; i < cartPath.length - 1; i++) {
    const a = cartPath[Math.max(0, i - 1)], b = cartPath[i], c = cartPath[i + 1], d = cartPath[Math.min(cartPath.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / 1.5));
    for (let k = 0; k < n; k++) { // Catmull-Rom
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      const x = f(a.x, b.x, c.x, d.x), z = f(a.z, b.z, c.z, d.z);
      cartLine.push({ x, z, bridge: !!waterAt(x, z) });
    }
  }
  { const e = cartPath[cartPath.length - 1]; cartLine.push({ x: e.x, z: e.z, bridge: !!waterAt(e.x, e.z) }); }
  const CELL = 16, cells = new Map(), ck = (i, j) => i * 100003 + j;
  for (let i = 0; i < cartLine.length - 1; i++) {
    const a = cartLine[i], b = cartLine[i + 1];
    const i0 = Math.floor((Math.min(a.x, b.x) - PATH_HW) / CELL), i1 = Math.floor((Math.max(a.x, b.x) + PATH_HW) / CELL);
    const j0 = Math.floor((Math.min(a.z, b.z) - PATH_HW) / CELL), j1 = Math.floor((Math.max(a.z, b.z) + PATH_HW) / CELL);
    for (let ci = i0; ci <= i1; ci++) for (let cj = j0; cj <= j1; cj++) { const key = ck(ci, cj); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(i); }
  }
  pathDist = (x, z) => {
    const list = cells.get(ck(Math.floor(x / CELL), Math.floor(z / CELL))); if (!list) return 1e9;
    let best = 1e9;
    for (const i of list) {
      const a = cartLine[i], b = cartLine[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      best = Math.min(best, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
    }
    return best;
  };

  // ---- trees, bushes, rocks ----
  const trees = [], bushes = [], rocks = [], alpine = def.theme === 'alpine';
  const nearCartPath = (x, z) => cartPath.some(c => Math.abs(c.x - x) < 5 && Math.abs(c.z - z) < 5);
  function addTree(x, z, force, forceType = null) {
    if (x < bounds.minX + 2 || x > bounds.maxX - 2 || z < bounds.minZ + 2 || z > bounds.maxZ - 2) return;
    const sf = surf(x, z);
    if (sf === 'water' || sf === 'sand' || sf === 'green' || sf === 'fairway' || sf === 'tee' || sf === 'fringe') return;
    if (greenDist(x, z) < 10 || nearCartPath(x, z)) return;
    if (isCoast && (sf === 'dune' || sf === 'ob' || sf === 'waste' || sf === 'reeds')) return; // (the coast: no trees on the dunes, the beach or the waste)
    if (clubPad && Math.hypot(x - clubPad.x, z - clubPad.z) < clubPad.r + 4) return;
    if (puttingGreen && ellipseDist(puttingGreen, x, z) < 6) return;
    const I = info(x, z);
    if (cowField && I.side === cowField.side && I.d > cowField.d0 - 5 && I.d < cowField.d1 + 5 && I.s > cowField.s0 - 5 && I.s < cowField.s1 + 5) return;
    if (chapelSpot && Math.hypot(x - chapelSpot.x, z - chapelSpot.z) < 16) return;
    if (!force && I.d < (isAlp ? fwHalf(Math.max(0, I.s)) + rough : fw / 2 + rough * 0.7) && I.s > -10 && I.s < L + 10) return; // keep the rough playable
    if (!force && I.s < 25 && I.s > -def.tees.back - 15 && I.d < fw / 2 + rough + 6) return; // clear around the tees
    const r = rnd(), sc = 0.8 + rnd() * 0.6;
    // the mountains: larches (some turning gold), dark spruces and squat mountain pines; else parkland
    // the coast: umbrella (stone) pines above all, a few Italian cypresses
    const type = forceType || (alpine ? (r < 0.45 ? 'larch' : r < 0.8 ? 'spruce' : 'pine') : isCoast ? (r < 0.88 ? 'umbrella' : 'cypress') : r < 0.42 ? 'pine' : r < 0.82 ? 'oak' : 'birch');
    const t = { x, z, y: height(x, z), type, s: sc, autumn: !isCoast && rnd() < (alpine ? 0.22 : 0.14), shade: rnd() };
    if (type === 'pine') { t.cy = 5.5 * sc; t.cr = 2.6 * sc; } else if (type === 'oak') { t.cy = 5.2 * sc; t.cr = 3.4 * sc; }
    else if (type === 'larch') { t.cy = 6.2 * sc; t.cr = 2.3 * sc; } else if (type === 'spruce') { t.cy = 7.0 * sc; t.cr = 2.2 * sc; }
    // an umbrella pine: a bare trunk 5-12 m, a flat canopy 6-12 m across only about 2.4 m thick (ch: half of it)
    else if (type === 'umbrella') { t.s = 0.75 + rnd() * 0.5; t.cy = 7.6 * t.s + 1; t.cr = 4.6 * t.s; t.ch = 1.2 * t.s; t.lean = (rnd() - 0.5) * 0.12; t.v = Math.floor(rnd() * 4); }
    else if (type === 'palm') { t.cy = 7.4 * sc; t.cr = 2.2 * sc; } else if (type === 'cypress') { t.cy = 5.0 * sc; t.cr = 1.1 * sc; }
    else { t.cy = 5.8 * sc; t.cr = 2.0 * sc; }
    trees.push(t);
  }
  const dens = def.treeDensity || 1;
  if (isAlp) {
    // tree lines: 2-4 rows deep (def.treeRows, 3) just outside the rough, larches, spruces and pines, a few
    // metres apart with few gaps (on the cart path's side they start beyond the path), so a ball 20 m off
    // line is in the trees; and a gap now and then on the path's side for the carts
    const rows = def.treeRows || 3;
    for (const side of [-1, 1]) {
      if (coast && side === coast.side) continue; // the sea side has dunes, not trees
      const extra = side === cs ? 8 : 0;
      for (let r = 0; r < rows; r++) for (let s = -def.tees.back - 20 + r * 2.6; s < L + 25; s += 4.6 + rnd() * 2.2) {
        if (rnd() < 0.05) continue;
        if (side === cs && ((s + 400) % 70) < 9) continue; // a way through for the carts
        const sc = Math.max(0, Math.min(L, s)), q = pointOn(pts, cum, sc), ex = s > L ? s - L : s < 0 ? s : 0;
        const o = fwHalf(Math.max(0, sc)) + rough + 1.8 + extra + r * 4 + (rnd() - 0.5) * 1.6;
        addTree(q.x + q.dx * ex - q.dz * o * side, q.z + q.dz * ex + q.dx * o * side);
      }
    }
  }
  for (let s = -def.tees.back - 30; s < L + 60; s += (7 + rnd() * 8) / dens) {
    const q = s <= 0 ? { x: d0.x * s, z: d0.z * s, dx: d0.x, dz: d0.z } : pointOn(pts, cum, Math.min(L, s));
    const ex = s > L ? s - L : 0, qx = q.x + q.dx * ex, qz = q.z + q.dz * ex;
    for (const side of [-1, 1]) {
      if (rnd() < 0.25 / dens) continue;
      const o1 = fw / 2 + rough + 2 + rnd() * 14;
      if (!isAlp) addTree(qx - q.dz * o1 * side, qz + q.dx * o1 * side); // (alpine: the tree lines above)
      for (let k = 0; k < 2; k++) if (rnd() < 0.7) { const o2 = fw / 2 + rough + 16 + rnd() * 55; addTree(qx - q.dz * o2 * side, qz + q.dx * o2 * side); }
    }
  }
  for (let k = 0; k < 40; k++) { // a wood behind the green
    const q = pointOn(pts, cum, L), o = (rnd() - 0.5) * 120, b = 40 + rnd() * 40;
    addTree(green.x + q.dx * b - q.dz * o, green.z + q.dz * b + q.dx * o);
  }
  for (const [cx, cz, r, n] of def.trees || []) for (let k = 0; k < n; k++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r; addTree(cx + Math.cos(a) * d, cz + Math.sin(a) * d, true); }
  // single big oaks a hole is designed round: [x, z, size] (1 is an ordinary oak)
  for (const [x, z, s] of def.bigTrees || []) { const n0 = trees.length; addTree(x, z, true); const t = trees[n0]; if (t) Object.assign(t, { type: 'oak', s, cy: 5.2 * s, cr: 3.4 * s, autumn: false }); }
  for (let i = 0; i < 160; i++) {
    const s = -20 + rnd() * (L + 40), q = pointOn(pts, cum, Math.max(0, Math.min(L, s))), side = rnd() < 0.5 ? -1 : 1, o = fw / 2 + rough + 1 + rnd() * 30;
    const x = q.x - q.dz * o * side, z = q.z + q.dx * o * side;
    const sf = surf(x, z); if (sf !== 'rough' || nearCartPath(x, z)) continue;
    if (isCoast) { bushes.push({ x, z, y: height(x, z), s: 0.6 + rnd() * 0.7, r: rnd() * 6.28, flower: rnd() < 0.55 ? Math.floor(rnd() * 3) + 1 : 0 }); continue; } // oleander and bougainvillea (pink, white, magenta)
    (rnd() < (alpine ? 0.4 : 0.72) ? bushes : rocks).push({ x, z, y: height(x, z), s: (alpine ? 0.6 : 0.5) + rnd() * (alpine ? 1.5 : 0.9), r: rnd() * 6.28, autumn: rnd() < 0.1 });
  }

  // the coast: palms by the tees and the clubhouse, rows of cypresses where a hole asks (def.cypress:
  // [[s, off, n]]), and tufts of scrub and marram grass in the waste areas and on the dunes (looks only)
  const tufts = [];
  if (isCoast) {
    for (const [s0, off, n] of def.cypress || []) for (let k = 0; k < n; k++) { const q = pointOn(pts, cum, Math.min(L, Math.max(0, s0 + k * 6))); addTree(q.x - q.dz * off, q.z + q.dx * off, true, 'cypress'); }
    const t0 = tees.back; for (const sd of [-1, 1]) if (rnd() < 0.8) addTree(t0.x - Math.cos(t0.yaw) * 9 * sd, t0.z - Math.sin(t0.yaw) * 9 * sd, true, 'palm');
    if (clubhouse) for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28, d = 26 + rnd() * 8; addTree(clubhouse.x + Math.cos(a) * d, clubhouse.z + Math.sin(a) * d, true, 'palm'); }
    // reed clumps along the reed bands (looks only: the band itself is the surface 'reeds')
    const reedSpot = (x, z) => { if (surf(x, z) === 'reeds') tufts.push({ x, z, y: height(x, z), s: 0.8 + rnd() * 0.6, r: rnd() * 6.28, reed: true }); };
    for (const w of ponds) { if (w.island || w.reeds === false) continue; const rx = w.rx ?? w.r, rz = w.rz ?? w.r, n = Math.ceil(2 * Math.PI * Math.max(rx, rz) / 1.1), c = Math.cos(w.rot || 0), sn = Math.sin(w.rot || 0);
      for (let i = 0; i < n; i++) { const a = i / n * 6.28, k = 1 + (0.3 + rnd() * 1.1) / Math.min(rx, rz), lx = Math.cos(a) * rx * k, lz = Math.sin(a) * rz * k; reedSpot(w.x + lx * c - lz * sn, w.z + lx * sn + lz * c); } }
    for (const c of creeks) { if (c.reeds === false) continue; for (let i = 0; i < c.pts.length - 1; i++) { const a = c.pts[i], b = c.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      for (let t = 0; t < l; t += 1.2) for (const sd of [-1, 1]) { const o = c.w / 2 + 0.3 + rnd() * 1.2; reedSpot(a[0] + (b[0] - a[0]) * t / l + nx * o * sd, a[1] + (b[1] - a[1]) * t / l + nz * o * sd); } } }
    for (let k = 0; k < 900; k++) {
      const x = bounds.minX + rnd() * (bounds.maxX - bounds.minX), z = bounds.minZ + rnd() * (bounds.maxZ - bounds.minZ), sf = surf(x, z);
      if (sf === 'waste' || sf === 'dune') tufts.push({ x, z, y: height(x, z), s: 0.5 + rnd() * 0.7, r: rnd() * 6.28, dune: sf === 'dune' });
    }
  }

  { // now the championship tee: clear the scenery off it and add it to the surface map
    const ct = tees.championship, off = o => teeDist(ct, o.x, o.z) < 2.5;
    for (const arr of [trees, bushes, rocks]) for (let i = arr.length - 1; i >= 0; i--) if (off(arr[i])) arr.splice(i, 1);
    surfTees.push(ct);
  }

  // ---- out of bounds stakes ----
  const obStakes = [];
  if (obSide) for (let s = 0; s < L + 10; s += 22) { const q = pointOn(pts, cum, Math.min(L, s)); obStakes.push({ x: q.x - q.dz * obOffset * obSide, z: q.z + q.dx * obOffset * obSide }); }
  for (const st of obStakes) st.y = height(st.x, st.z);

  // ---- hazards, for the hole map's reach / carry numbers ----
  const hazards = [];
  const ring = (e, n = 28) => { const out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), rx = e.rx ?? e.r, rz = e.rz ?? e.r, lx = Math.cos(a) * rx, lz = Math.sin(a) * rz; out.push([e.x + lx * c - lz * s, e.z + lx * s + lz * c]); } return out; };
  for (const b of bunkers) hazards.push({ kind: b.waste ? 'Waste area' : 'Bunker', pts: ring(b) });
  for (const w of wastes) hazards.push({ kind: 'Waste area', pts: w.strip ? w.strip.map(q => q.slice()) : ring(w) });
  for (const w of ponds) if (!w.island) hazards.push({ kind: 'Water', pts: ring(w, 40) }); else hazards.push({ kind: 'Water', pts: ring(w, 40), island: true });
  for (const c of creeks) { const out = []; for (let i = 0; i < c.pts.length - 1; i++) for (let k = 0; k < 6; k++) { const a = c.pts[i], b = c.pts[i + 1], t = k / 6; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); } hazards.push({ kind: 'Creek', pts: out }); }

  const world = {
    kind: 'hole', theme: def.theme || 'parkland', def, n: def.n, name: def.name, par: def.par, si: def.si, L, altitude: opts.altitude ?? def.altitude ?? 0, // (metres above the sea: thinner air, physics.js)
    valley, chapelSpot, cowField,
    height, surf, grad, normal, stripeAngle, greenDist, waterAt, info, fwHalf, greenRamp, rough,
    trees, scenery: { trees, bushes, rocks, tufts }, bounds, coast, wastes, beachAt: (x, z) => !!coast && (() => { const I = info(x, z); return I.side === coast.side && I.s > coast.from && I.s < coast.to && across(x, z, I) - duneIn(I) > coast.band; })(), greenMu: def.greenMu || null, // (greenMu: faster greens, physics.js)
    tees, green, pins, ponds, creeks, bunkers, cartPath, cartLine, pathDist: (x, z) => pathDist(x, z), clubhouse, puttingGreen, obStakes, hazards,
    cupX: pins[0].x, cupZ: pins[0].z, pinIdx: 0,
    pointOn: s => pointOn(pts, cum, s),
    setPin(i) { const q = pins[((i % pins.length) + pins.length) % pins.length]; this.pinIdx = i; this.cupX = q.x; this.cupZ = q.z; },
    // playing length from a tee to the middle of the green, along the hole
    length(teeName = 'middle') { return L - tees[teeName].s; },
  };
  world.setPin(opts.pin || 0);
  return world;
}
