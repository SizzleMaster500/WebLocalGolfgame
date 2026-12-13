// gallery.js: where the Tour Match Play crowd stands on a hole (no three.js, so it can be tested).
// Round the tee (behind ropes either side and behind), in the drive landing zone 220-280 m from
// the championship tee (at least 15 m from the fairway), and round the green except in front of
// it (at least 8 m from the green), plus a grandstand behind the greens of holes 9, 17 and 18.
// Never on water, sand, paths, tees, the fairway or a green, and not inside a tree.
import { mulberry32 } from '../physics.js';

export const CROWD_LEVELS = { off: 0, low: 150, medium: 400, high: 800 };
const ROW = 1.15;             // m between rows
const GAP = 0.85;             // m between people in a row
const GRANDSTAND_HOLES = [9, 17, 18];

// ---------- where people stand ----------
// Every possible spot for this hole, best first (front rows before back rows, the zones mixed), so
// any number of them can be shown by taking the first N. Pure: W is the hole world.
export function crowdSpots(W, teeName = 'championship', max = CROWD_LEVELS.high) {
  const rnd = mulberry32(4242 + W.n * 131), out = [];
  const t = W.tees[teeName] || W.tees.championship, f = { x: Math.sin(t.yaw), z: -Math.cos(t.yaw) }, r = { x: -f.z, z: f.x };
  const fwHalf = W.def.fw / 2 * 1.15, others = Object.values(W.tees);
  const nearTree = (x, z) => W.trees.some(q => Math.abs(q.x - x) < 1.6 && Math.abs(q.z - z) < 1.6 && Math.hypot(q.x - x, q.z - z) < 1.4);
  const ok = (x, z, opts = {}) => {
    const s = W.surf(x, z);
    if (s !== 'rough') return false;
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) if (W.waterAt(x + dx, z + dz)) return false;
    if (W.greenDist(x, z) < 8) return false;
    if (W.pathDist(x, z) < 2.2) return false;
    if (!opts.tee && others.some(q => Math.hypot(q.x - x, q.z - z) < 9)) return false;
    const I = W.info(x, z);
    if (!opts.tee && I.s > W.def.fwStart - 5 && I.s < W.L && I.d < fwHalf + 15) return false; // 15 m from the fairway
    return !nearTree(x, z);
  };
  const add = (x, z, fx, fz, zone, row, extra) => {
    out.push(Object.assign({ x, z, yaw: Math.atan2(fx - x, fz - z), zone, row, key: row + rnd() * 0.98 }, extra));
  };
  const ropes = []; // [x0, z0, x1, z1]
  const rope = (pts) => { for (let i = 0; i + 1 < pts.length; i++) if (pts[i] && pts[i + 1]) ropes.push([pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z]); };

  // the tee: both sides of the tee box, and behind it
  for (const side of [-1, 1]) {
    const line = [];
    for (let a = -12; a <= 16; a += 2) { const x = t.x + r.x * side * 10 + f.x * a, z = t.z + r.z * side * 10 + f.z * a; line.push(ok(x, z, { tee: true }) ? { x, z } : null); }
    rope(line);
    for (let row = 0; row < 4; row++) for (let a = -11; a <= 15; a += GAP) {
      const j = (rnd() - 0.5) * 0.3, d = 11 + row * ROW + (rnd() - 0.5) * 0.25;
      const x = t.x + r.x * side * d + f.x * (a + j), z = t.z + r.z * side * d + f.z * (a + j);
      if (ok(x, z, { tee: true })) add(x, z, t.x + f.x * 4, t.z + f.z * 4, 'tee', row);
    }
  }
  { const line = []; for (let a = -9; a <= 9; a += 2) { const x = t.x + r.x * a - f.x * 13.5, z = t.z + r.z * a - f.z * 13.5; line.push(ok(x, z, { tee: true }) ? { x, z } : null); } rope(line); }
  for (let row = 0; row < 3; row++) for (let a = -8.5; a <= 8.5; a += GAP) {
    const d = 14.6 + row * ROW, x = t.x + r.x * a - f.x * d, z = t.z + r.z * a - f.z * d;
    if (ok(x, z, { tee: true })) add(x, z, t.x, t.z, 'tee', row);
  }

  // the landing zone for drives (par 4 and 5)
  if (W.par > 3) {
    const s0 = t.s + 220, s1 = Math.min(t.s + 280, W.L - 60);
    for (const side of [-1, 1]) {
      const line = [];
      for (let s = s0 - 4; s <= s1 + 4; s += 3) { const q = W.pointOn(s), o = fwHalf + 14; const x = q.x - q.dz * o * side, z = q.z + q.dx * o * side; line.push(ok(x, z) ? { x, z } : null); }
      rope(line);
      for (let row = 0; row < 3; row++) for (let s = s0; s <= s1; s += GAP) {
        const q = W.pointOn(s), o = fwHalf + 15.2 + row * ROW + (rnd() - 0.5) * 0.3;
        const x = q.x - q.dz * o * side, z = q.z + q.dx * o * side;
        if (ok(x, z)) add(x, z, q.x, q.z, 'landing', row);
      }
    }
  }

  // round the green, except in front of it
  const g = W.green, ap = W.pointOn(Math.max(0, W.L - 40)), front = Math.atan2(ap.x - g.x, ap.z - g.z);
  const edge = a => { // distance from the green's middle to its edge in direction a (an ellipse)
    const c = Math.cos(-g.rot), s = Math.sin(-g.rot), dx = Math.sin(a), dz = Math.cos(a), lx = dx * c - dz * s, lz = dx * s + dz * c;
    return 1 / Math.sqrt((lx / g.rx) ** 2 + (lz / g.rz) ** 2);
  };
  const angOff = a => Math.abs(Math.atan2(Math.sin(a - front), Math.cos(a - front)));
  { const line = []; for (let k = 0; k <= 60; k++) { const a = front + 0.95 + k / 60 * (Math.PI * 2 - 1.9), d = edge(a) + 8.6; const x = g.x + Math.sin(a) * d, z = g.z + Math.cos(a) * d; line.push(ok(x, z) ? { x, z } : null); } rope(line); }
  // four rows; a green with water round it gets its rows further out, across the water
  let greenN = 0;
  for (let row = 0, rows = 0; row < 32 && (rows < 4 || greenN < 150) && rows < 8; row++) {
    const base = 9.6 + row * ROW; let got = 0;
    for (let k = 0, n = Math.round(2 * Math.PI * (g.r + base) / GAP); k < n; k++) {
      const a = k / n * Math.PI * 2 + (rnd() - 0.5) * 0.02;
      if (angOff(a) < 1.0) continue;
      const d = edge(a) + base + (rnd() - 0.5) * 0.25, x = g.x + Math.sin(a) * d, z = g.z + Math.cos(a) * d;
      if (ok(x, z)) { add(x, z, g.x, g.z, 'green', rows); got++; }
    }
    if (got) { rows++; greenN += got; }
  }

  // a grandstand behind the green (holes 9, 17, 18): try straight behind, then either side
  const stands = [];
  if (GRANDSTAND_HOLES.includes(W.n)) {
    for (const far of [16, 24, 32, 40, 48]) for (const da of [Math.PI, Math.PI - 0.6, Math.PI + 0.6, Math.PI - 1.1, Math.PI + 1.1, Math.PI - 1.6, Math.PI + 1.6]) {
      if (stands.length) break;
      const a = front + da, d = edge(a) + far, cx = g.x + Math.sin(a) * d, cz = g.z + Math.cos(a) * d;
      const yaw = Math.atan2(g.x - cx, g.z - cz), ax = Math.cos(yaw), az = -Math.sin(yaw); // along the stand
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const corners = [[-9, 0], [9, 0], [-9, -5], [9, -5], [0, -2.5]].map(([u, v]) => [cx + ax * u + fx * v, cz + az * u + fz * v]);
      if (!corners.every(([x, z]) => W.surf(x, z) !== 'water' && !W.waterAt(x, z) && W.greenDist(x, z) > 7 && W.pathDist(x, z) > 1.5)) continue;
      // no tree on the stand's footprint (with a metre or two to spare)
      if (W.trees.some(q => { const dx = q.x - cx, dz = q.z - cz, u = dx * ax + dz * az, v = dx * fx + dz * fz; return Math.abs(u) < 11 && v > -7.5 && v < 2.5; })) continue;
      const st = { x: cx, z: cz, yaw, w: 18, tiers: 4 };
      stands.push(st);
      for (let tier = 0; tier < st.tiers; tier++) for (let u = -8.4; u <= 8.4; u += 0.7) {
        const v = -0.5 - tier * 1.0, x = cx + ax * u + fx * v, z = cz + az * u + fz * v;
        add(x, z, g.x, g.z, 'stand', tier * 0.7, { lift: 0.55 + tier * 0.6 });
      }
    }
  }
  out.sort((a, b) => a.key - b.key);
  // how far out (from the green's edge) the green crowd's back row is, for the boards behind it
  const gs = out.filter(q => q.zone === 'green'), greenRows = gs.length ? Math.max(...gs.map(q => W.greenDist(q.x, q.z))) : 15;
  return { spots: out.slice(0, max), ropes, stands, greenRows };
}


// ---------- staff and things round the hole ----------
// Marshals (2-4 a hole) just inside the ropes, two greenkeepers behind the green with rakes, a
// parked greens mower by the cart path, a hospitality tent, sponsor boards behind the tee and the
// green, and two leaderboards. Positions only; the scene builds them (render/tourProps.js).
export function staffPlan(W, gallery, teeName = 'championship') {
  const rnd = mulberry32(777 + W.n * 17), t = W.tees[teeName] || W.tees.championship;
  const f = { x: Math.sin(t.yaw), z: -Math.cos(t.yaw) }, r = { x: -f.z, z: f.x }, fwHalf = W.def.fw / 2 * 1.15;
  const g = W.green, ap = W.pointOn(Math.max(0, W.L - 40)), front = Math.atan2(ap.x - g.x, ap.z - g.z);
  const dry = (x, z, m = 1.5) => !W.waterAt(x, z) && [[m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => !W.waterAt(x + a, z + b));
  const land = (x, z, o = {}) => dry(x, z, o.m || 1.5) && W.surf(x, z) === 'rough' && W.greenDist(x, z) > (o.green ?? 5) && W.pathDist(x, z) > (o.path ?? 1.5)
    && !W.trees.some(q => Math.hypot(q.x - x, q.z - z) < (o.tree ?? 1.5));
  const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
  const plan = { marshals: [], keepers: [], mower: null, tent: null, sponsors: [], boards: [], walkerStart: null };
  // marshals: either side of the tee, one in the landing zone, one by the green
  for (const side of [-1, 1]) {
    const x = t.x + r.x * side * 8.6 + f.x * 5, z = t.z + r.z * side * 8.6 + f.z * 5;
    if (dry(x, z)) plan.marshals.push({ x, z, yaw: face(x, z, t.x + r.x * side * 20, t.z + r.z * side * 20) }); // facing the crowd
  }
  const land1 = gallery.spots.find(s => s.zone === 'landing' && s.row === 0);
  if (land1) { const q = W.pointOn(W.info(land1.x, land1.z).s), side = W.info(land1.x, land1.z).side || 1;
    for (const o of [13, 12, 11]) { const x = q.x - q.dz * o * side, z = q.z + q.dx * o * side; if (land(x, z, { green: 8 })) { plan.marshals.push({ x, z, yaw: face(x, z, land1.x, land1.z) }); break; } }
  }
  for (const da of [1.2, -1.2, 1.6, -1.6]) {
    const a = front + da, x = g.x + Math.sin(a) * (g.r + 7.2), z = g.z + Math.cos(a) * (g.r + 7.2);
    if (dry(x, z) && W.greenDist(x, z) > 6) { plan.marshals.push({ x, z, yaw: face(x, z, g.x + Math.sin(a) * (g.r + 20), g.z + Math.cos(a) * (g.r + 20)) }); break; }
  }
  // greenkeepers: behind the green, a few metres apart
  for (const da of [Math.PI - 0.35, Math.PI + 0.35, Math.PI - 0.8, Math.PI + 0.8, Math.PI]) {
    if (plan.keepers.length >= 2) break;
    const a = front + da, x = g.x + Math.sin(a) * (g.r + 6), z = g.z + Math.cos(a) * (g.r + 6);
    if (dry(x, z) && W.greenDist(x, z) > 4 && !plan.keepers.some(k => Math.hypot(k.x - x, k.z - z) < 3)) plan.keepers.push({ x, z, yaw: face(x, z, g.x, g.z) + (rnd() - 0.5) });
  }
  // the greens mower, parked beside the cart path nearest the green
  { let best = null, bd = 1e9; for (const p of W.cartPath) { const d = Math.hypot(p.x - g.x, p.z - g.z); if (d < bd) { bd = d; best = p; } }
    if (best) { const i = W.cartPath.indexOf(best), nb = W.cartPath[Math.min(W.cartPath.length - 1, i + 1)], dx = nb.x - best.x, dz = nb.z - best.z, l = Math.hypot(dx, dz) || 1;
      for (const o of [3.2, -3.2, 4.5, -4.5]) { const x = best.x - dz / l * o, z = best.z + dx / l * o; if (land(x, z, { green: 3, path: 1.8, tree: 2 })) { plan.mower = { x, z, yaw: Math.atan2(dx, dz) }; break; } } }
  }
  // the hospitality tent: well back from the green, to one side
  for (const [da, d] of [[2.2, 45], [-2.2, 45], [2.6, 55], [-2.6, 55], [1.8, 50], [-1.8, 50], [Math.PI, 60]]) {
    const a = front + da, x = g.x + Math.sin(a) * (g.r + d), z = g.z + Math.cos(a) * (g.r + d);
    const ok = [[0, 0], [5, 5], [-5, 5], [5, -5], [-5, -5]].every(([u, v]) => land(x + u, z + v, { green: 20, path: 3, tree: 4 }) || W.surf(x + u, z + v) === 'ob');
    if (ok && !gallery.stands.some(s => Math.hypot(s.x - x, s.z - z) < 20)) { plan.tent = { x, z, yaw: face(x, z, g.x, g.z) }; break; }
  }
  // sponsor boards: behind the tee crowd, and behind the green crowd
  { let k = 0;
    for (const a of [-5, 0, 5]) { const x = t.x + r.x * a - f.x * 19, z = t.z + r.z * a - f.z * 19; if (dry(x, z) && W.pathDist(x, z) > 1.5) plan.sponsors.push({ x, z, yaw: face(x, z, t.x, t.z), i: (W.n + k++) % 6 }); }
    for (const da of [Math.PI - 0.55, Math.PI, Math.PI + 0.55, Math.PI - 1.1, Math.PI + 1.1]) {
      const a = front + da, d = gallery.greenRows ? gallery.greenRows + 2.5 : 17, x = g.x + Math.sin(a) * (g.r + d), z = g.z + Math.cos(a) * (g.r + d);
      if (land(x, z, { green: 8, tree: 2.5 }) && !gallery.stands.some(s => Math.hypot(s.x - x, s.z - z) < 14)) plan.sponsors.push({ x, z, yaw: face(x, z, g.x, g.z), i: (W.n + k++) % 6 });
    }
  }
  // leaderboards: beside the tee (facing it) and behind the green
  for (const side of [W.def.cart || 1, -(W.def.cart || 1)]) {
    const x = t.x + r.x * side * 16 + f.x * 2, z = t.z + r.z * side * 16 + f.z * 2;
    if (dry(x, z, 2) && W.pathDist(x, z) > 2) { plan.boards.push({ x, z, yaw: face(x, z, t.x, t.z), big: false }); break; }
  }
  for (const da of [Math.PI + 0.3, Math.PI - 0.3, Math.PI + 0.9, Math.PI - 0.9]) {
    const a = front + da, d = (gallery.greenRows || 15) + 6, x = g.x + Math.sin(a) * (g.r + d), z = g.z + Math.cos(a) * (g.r + d);
    if (land(x, z, { green: 10, tree: 3, m: 2.5 }) && !gallery.stands.some(s => Math.hypot(s.x - x, s.z - z) < 14)) { plan.boards.push({ x, z, yaw: face(x, z, g.x, g.z), big: true }); break; }
  }
  // the commentary booth on scaffolding at the 1st and 10th tees, and TV camera towers by the first
  // fairway and behind the 18th green
  plan.booth = null; plan.towers = [];
  if (W.n === 1 || W.n === 10) {
    const side = -(W.def.cart || 1);
    for (const [o, a] of [[24, 2], [26, -6], [22, 8], [30, 0]]) {
      const x = t.x + r.x * side * o + f.x * a, z = t.z + r.z * side * o + f.z * a;
      if ([[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]].every(([u, v]) => land(x + u, z + v, { tree: 2.5, path: 2 }))) { plan.booth = { x, z, yaw: face(x, z, t.x + f.x * 10, t.z + f.z * 10) }; break; }
    }
  }
  if (W.n === 1) for (const side of [-(W.def.cart || 1), W.def.cart || 1]) {
    const q = W.pointOn(Math.max(0, t.s + 150)), o = fwHalf + 18, x = q.x - q.dz * o * side, z = q.z + q.dx * o * side;
    if (land(x, z, { tree: 2.5 })) { plan.towers.push({ x, z, yaw: face(x, z, q.x + q.dx * 60, q.z + q.dz * 60) }); break; }
  }
  if (W.n === 18) for (const da of [1.3, -1.3, 1.8, -1.8]) {
    const a = front + da, x = g.x + Math.sin(a) * (g.r + 24), z = g.z + Math.cos(a) * (g.r + 24);
    if (land(x, z, { tree: 2.5, green: 10 }) && !gallery.stands.some(s => Math.hypot(s.x - x, s.z - z) < 14)) { plan.towers.push({ x, z, yaw: face(x, z, g.x, g.z) }); break; }
  }
  plan.walkerStart = { x: t.x + r.x * (W.def.cart || 1) * 7 + f.x * 8, z: t.z + r.z * (W.def.cart || 1) * 7 + f.z * 8 };
  return plan;
}

// What the leaderboards and the walking scoreboard's sign say. names: the players' names, m: the
// match status (rules.js tourMatch), thru: holes played.
export function boardText(names, m, thru, over) {
  const up = s => s.toUpperCase();
  const sign = over ? up(over.text.replace(/ wins /, ' WINS ')) : m.lead === 0 ? (names.length === 2 || m.top.length === names.length ? 'ALL SQUARE' : 'LEVEL')
    : names.length === 2 ? `${up(names[m.leader])} ${m.lead} UP` : `${up(names[m.leader])} +${m.lead}`;
  const line = names.length === 2 ? `${names[0]} vs ${names[1]} · ${over ? over.short : m.lead === 0 ? 'ALL SQUARE' : `${names[m.leader]} ${m.lead} UP`}`
    : names.map((n, i) => ({ n, w: m.wins[i] })).sort((a, b) => b.w - a.w).map(x => `${x.n} ${x.w}`).join(' · ');
  const sub = over ? over.text : thru ? `thru ${thru}${names.length > 2 ? ' · ' + m.text : ''}` : '18 holes · Match Play';
  return { title: 'FAIRWAY FRIENDS MATCH PLAY CHAMPIONSHIP', line, sub, sign };
}
