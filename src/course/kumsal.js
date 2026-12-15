// kumsal.js: "Kumsal Pines Golf & Beach Resort" ("kumsal": sandy beach), an 18-hole championship course
// (par 72) on a Mediterranean coast: a flat coastal plain between a sandy beach, a river mouth and an umbrella-pine
// forest. Our own course: inspired by the mood and colours of a Turkish resort coast, not a copy of any real
// course, resort or event. In the same form as plateau.js (the same ground rules: fairways at most 6% along
// and 4% across, greens at most 3%, level tees; checked by tests/kumsalTerrain.test.mjs):
//  - the front nine inland among umbrella pines and ponds; the back nine out along the river and back along
//    the beach (dunes and out of bounds), finishing by the lakes in front of the clubhouse;
//  - narrow fairways (22-28 m, 20-24 m where the drives land on the hardest holes), lined by umbrella pines
//    inland or sandy waste and dunes by the sea; water on 12 holes (ponds, the river, reeds), out of bounds on
//    7 (the beach, the hotels, the road), waste areas on 8, 12 holes that bend; small firm greens (r 10-14), many
//    with two tiers, three almost surrounded by water (the peninsula 9th, the spit 12th, the island 17th);
//  - the sea wind (courses.js: 3-9 m/s, from the sea): each hole says where the sea is (sea: degrees from
//    its line, 0 ahead, 90 right, -90 left).
// Each hole is written in its own terms (s: metres along the hole from the middle tee; off: metres to the
// right of the centre line, negative left); build() turns that into world positions. Extra fields here (see
// hole.js): theme 'coastal', coast (the dunes and the beach on one side), waste (sandy waste areas), river (a
// wide creek with reeds), island (the 17th), cypress (rows of cypresses), greenMu (faster greens).
import { roundCorners } from './hole.js';

export const KUMSAL_NAME = 'Kumsal Pines Golf & Beach Resort';
export const KUMSAL_SHORT = 'Kumsal Pines';
export const KUMSAL_TEES = { forward: 'Forward', middle: 'Middle', back: 'Back', championship: 'Championship' };

const A = { theme: 'coastal', seed: 600, greenPattern: 'plain', round: 4, greenMu: 0.9 }; // (greenMu: greens about 10% faster)
const D2R = Math.PI / 180;
function bend(lengths, turns) {
  let x = 0, z = 0, a = 0; const out = [[0, 0]];
  lengths.forEach((len, i) => { a += (turns[i] || 0) * D2R; x += Math.sin(a) * len; z -= Math.cos(a) * len; out.push([+x.toFixed(2), +z.toFixed(2)]); });
  return out;
}
function frame(path) {
  const pts = roundCorners(path, A.round), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = s => {
    let i = 0; while (i < pts.length - 2 && s > cum[i + 1]) i++;
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l = Math.hypot(dx, dz) || 1, t = (s - cum[i]) / l;
    return { x: ax + dx * t, z: az + dz * t, dx: dx / l, dz: dz / l };
  };
  const put = (s, off) => { const q = at(Math.max(0, Math.min(L, s))), ex = s > L ? s - L : s < 0 ? s : 0; return { x: q.x + q.dx * ex - q.dz * off, z: q.z + q.dz * ex + q.dx * off, dir: Math.atan2(q.dz, q.dx) }; };
  return { L, at, put };
}
const r2 = v => Math.round(v * 10) / 10;

function build(h) {
  const path = bend(h.segs, h.turns), F = frame(path), L = F.L;
  const ap = F.at(Math.max(0, L - 30)), gEnd = path[path.length - 1];
  const appr = Math.atan2(gEnd[1] - ap.z, gEnd[0] - ap.x);
  const g = h.green, grot = appr + (g.turn || 0) * D2R, rx = g.r * (g.along || 1), rz = g.r * (g.across || 1);
  const edge = ang => { const c = Math.cos(ang - grot), s = Math.sin(ang - grot); return 1 / Math.sqrt((c / rx) ** 2 + (s / rz) ** 2); };
  const nearGreen = (o, size) => { const ang = appr + Math.PI - o.g * D2R, d = edge(ang) * 1.09 + o.gap + size; return { x: gEnd[0] + Math.cos(ang) * d, z: gEnd[1] + Math.sin(ang) * d, ang }; };
  const shape = (o, at) => (o.r != null && o.rx == null ? { r: o.r } : { rx: o.rx, rz: o.rz, rot: +(at.dir + (o.rot || 0) * D2R).toFixed(3) });
  const bunkers = (h.bunkers || []).map(o => {
    if (o.g != null) { const p = nearGreen(o, o.r ?? Math.min(o.rx, o.rz)); return Object.assign({ x: r2(p.x), z: r2(p.z) }, o.r != null && o.rx == null ? { r: o.r } : { rx: o.rx, rz: o.rz, rot: +(p.ang + Math.PI / 2 + (o.rot || 0) * D2R).toFixed(3) }, o.depth ? { depth: o.depth } : {}); }
    const p = F.put(o.s, o.off); return Object.assign({ x: r2(p.x), z: r2(p.z) }, shape(o, p), o.depth ? { depth: o.depth } : {});
  });
  const water = (h.water || []).map(o => {
    if (o.creek) return Object.assign({ creek: o.creek.map(([s, off]) => { const p = F.put(s, off); return [r2(p.x), r2(p.z)]; }), w: o.w }, o.river ? { river: true } : {}, o.reeds === false ? { reeds: false } : {});
    if (o.g != null) { const p = nearGreen(o, Math.min(o.rx, o.rz)); return { x: r2(p.x), z: r2(p.z), rx: o.rx, rz: o.rz, rot: +(p.ang + Math.PI / 2).toFixed(3), ...(o.reeds === false ? { reeds: false } : {}), ...(o.lily ? { lily: true } : {}) }; }
    const p = F.put(o.s, o.off); return { x: r2(p.x), z: r2(p.z), rx: o.rx, rz: o.rz, rot: +(p.dir + (o.rot || 0) * D2R).toFixed(3), ...(o.reeds === false ? { reeds: false } : {}), ...(o.lily ? { lily: true } : {}) };
  });
  const waste = (h.waste || []).map(o => {
    if (o.strip) return { strip: o.strip.map(([s, off]) => { const p = F.put(s, off); return [r2(p.x), r2(p.z)]; }), w: o.w };
    const p = F.put(o.s, o.off); return { x: r2(p.x), z: r2(p.z), rx: o.rx, rz: o.rz, rot: +(p.dir + (o.rot || 0) * D2R).toFixed(3) };
  });
  const trees = (h.clumps || []).map(([s, off, r, n]) => { const p = F.put(s, off); return [r2(p.x), r2(p.z), r, n]; });
  const back = [Math.cos(appr), Math.sin(appr)];
  const def = {
    n: h.n, name: h.name, par: h.par, si: h.si, path, fw: h.fw, fwStart: h.fwStart, rough: h.rough,
    fwProfile: h.fwProfile, tees: h.tees, elev: h.elev, cart: h.cart,
    green: { r: g.r, sx: g.along || 1, sz: g.across || 1, rot: +grot.toFixed(3), slope: g.slope || [0, 0], raise: g.raise,
      ...(g.tier ? { tier: { dir: back.map(v => +v.toFixed(3)), h: g.tier } } : {}), ...(g.falseFront ? { falseFront: true } : {}) },
    bunkers, ...(water.length ? { water } : {}), ...(waste.length ? { waste } : {}), ...(trees.length ? { trees } : {}),
    ...(h.coast ? { coast: { side: h.coast.side === 'left' ? -1 : 1, from: h.coast.from ?? -60, to: h.coast.to ?? L + 60, band: h.coast.band ?? 24 } } : {}),
    sea: h.sea ?? 0,
    design: { turns: h.turns.slice(1), landing: h.landing || [], drivable: !!h.drivable, cut: !!h.cut, wrap: h.wrap || 0, reach2: !!h.reach2 },
  };
  for (const k of ['ob', 'club', 'island', 'cypress', 'pins', 'hill', 'huts']) if (h[k] != null) def[k] = h[k];
  return def;
}
// a fairway that narrows where the drives land (220-260 m from the championship tee; s from the middle tee)
const fwp = (L, champ, wide, land, end) => { const a = 220 - champ, b = 260 - champ; return [[0, wide], [a - 25, wide], [a, land], [b, land], [b + 25, wide], [L, end]]; };

// The holes. Lengths in the brief are from the championship tees: the middle tee is (back + 20) m in front
// of them on a par 4 or 5 (back + 16 on a par 3).
const HOLES = [
  // 1: dogleg right round a pond that eats into the corner; umbrella pines left; a deep bunker front left
  { n: 1, name: 'Hoş Geldin', par: 4, si: 9, segs: [200, 128], turns: [0, 30], fw: 27, rough: 9, fwStart: 70,
    tees: { back: 22, forward: 40 }, elev: [[-80, 1], [0, 1], [330, 0]], cart: -1, club: 'tee', ob: 'right', sea: 120,
    green: { r: 11, along: 1.05, raise: 0.8, slope: [0.004, -0.004] },
    water: [{ s: 212, off: 24, rx: 26, rz: 11, lily: true }],
    bunkers: [{ s: 232, off: -16, rx: 7, rz: 4 }, { g: -30, gap: 1.5, r: 4, depth: 1.1 }, { g: 110, gap: 2, rx: 5, rz: 3 }],
    clumps: [[180, -30, 12, 18]], landing: ['the pond in the corner', 'pines left'], cut: true },
  // 2: narrow and straight, through a tunnel of umbrella pines that catch high draws and fades; waste right
  { n: 2, name: 'Çam Yolu', par: 4, si: 3, segs: [353], turns: [0], fw: 25, rough: 8, fwStart: 75,
    tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [355, 1]], cart: -1, sea: 100,
    green: { r: 11, along: 1.1, raise: 0.7, tier: 0.5, slope: [-0.003, 0.004] },
    waste: [{ strip: [[120, 22], [200, 24], [290, 21], [330, 26]], w: 12 }],
    bunkers: [{ s: 236, off: -15, rx: 7, rz: 3.5 }, { g: -60, gap: 1.5, r: 4 }, { g: 70, gap: 2, rx: 5, rz: 3 }],
    clumps: [[140, -17, 5, 7], [225, 17, 5, 6], [300, -17, 5, 7], [180, 16, 4, 4]], fwProfile: 'narrow', landing: ['pines both sides', 'waste right'] },
  // 3: over a pond with lily pads to a green with water in front and to the right, reeds at the edge
  { n: 3, name: 'Nilüfer', par: 3, si: 15, segs: [129], turns: [0], fw: 26, rough: 9, fwStart: 400,
    tees: { back: 15, forward: 26 }, elev: [[-60, 1], [30, 1], [135, 0.3]], cart: -1, sea: 60,
    green: { r: 11, across: 1.15, raise: 0.6, slope: [0.004, -0.003] },
    water: [{ g: 0, gap: 2.5, rx: 13, rz: 9, lily: true }, { g: 80, gap: 2.5, rx: 7, rz: 13 }],
    bunkers: [{ g: -80, gap: 2, r: 4 }, { g: 170, gap: 2, rx: 5, rz: 3 }] },
  // 4: a long lake all down the left; the fairway narrows at the lay-up; in two only over the end of the lake
  { n: 4, name: 'Uzun Göl', par: 5, si: 7, segs: [235, 240], turns: [0, -15], fw: 27, rough: 9, fwStart: 85,
    tees: { back: 25, forward: 45 }, elev: [[-80, 0], [0, 0], [480, 0.5]], cart: 1, sea: 90,
    green: { r: 13, along: 1.1, raise: 0.8, tier: 0.5, slope: [0.004, 0.003] },
    water: [{ s: 230, off: -40, rx: 170, rz: 14 }, { g: -35, gap: 2.5, rx: 18, rz: 10 }],
    bunkers: [{ s: 236, off: 15, rx: 8, rz: 4 }, { s: 380, off: 14, rx: 7, rz: 3.5 }, { g: 90, gap: 2, r: 4.5 }],
    clumps: [[200, 34, 12, 14]], fwProfile: 'layup', landing: ['the lake left', 'bunker right'], reach2: true },
  // 5: drivable, but a huge white bunker complex and a waste area guard the green; a wedge-and-iron route is safe
  { n: 5, name: 'Kumul', par: 4, si: 13, segs: [180, 82], turns: [0, 15], fw: 26, rough: 8, fwStart: 70,
    huts: ['green'], tees: { back: 18, forward: 34 }, elev: [[-80, 0], [0, 0], [265, 1.5]], cart: -1, sea: 30,
    green: { r: 11, across: 1.1, raise: 0.9, slope: [0.003, 0.004] },
    waste: [{ s: 200, off: -26, rx: 30, rz: 10 }],
    bunkers: [{ s: 215, off: 14, rx: 9, rz: 5 }, { g: -50, gap: 1.2, rx: 7, rz: 3.5 }, { g: 30, gap: 1.2, rx: 7, rz: 3.5 }, { g: 0, gap: 3, rx: 9, rz: 3, depth: 1.0 }, { g: 150, gap: 1.5, r: 3.5 }],
    fwProfile: 'pinch', landing: ['the bunker complex at 220-260', 'waste left'], drivable: true },
  // 6: a pond each side of the landing area, 25 m apart; then over a third pond to a shallow green
  { n: 6, name: 'İki Göl', par: 4, si: 5, segs: [240, 128], turns: [0, 15], fw: 25, rough: 8, fwStart: 75,
    huts: ['tee'], tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [370, 1]], cart: 1, ob: 'left', sea: 160,
    green: { r: 11, along: 0.8, across: 1.3, raise: 0.8, slope: [0.004, -0.004] },
    water: [{ s: 225, off: -21, rx: 22, rz: 8 }, { s: 225, off: 21, rx: 22, rz: 8 }, { g: 0, gap: 3, rx: 8, rz: 15 }],
    bunkers: [{ g: 120, gap: 2, rx: 5, rz: 3 }, { g: -130, gap: 2, rx: 5, rz: 3 }],
    fwProfile: 'narrow', landing: ['a pond each side', 'out of bounds left'] },
  // 7: long, through a gap between pines, to a green with deep bunkers; a low shot can run under the pines
  { n: 7, name: 'Gölge', par: 3, si: 11, segs: [164], turns: [0], fw: 26, rough: 9, fwStart: 400,
    tees: { back: 15, forward: 30 }, elev: [[-60, 0], [0, 0], [170, 1]], cart: 1, sea: 200,
    green: { r: 11, raise: 0.7, slope: [-0.003, 0.004] },
    bunkers: [{ g: -55, gap: 1.2, r: 4, depth: 1.1 }, { g: 55, gap: 1.2, r: 4, depth: 1.1 }, { g: 160, gap: 1.5, rx: 5, rz: 3 }],
    clumps: [[85, -17, 5, 6], [90, 17, 5, 6]] },
  // 8: an S between pines (left, then right); waste areas on the insides of both bends; a pond short right of the green
  { n: 8, name: 'Kıvrım', par: 5, si: 2, segs: [200, 150, 145], turns: [0, -25, 35], fw: 26, rough: 8, fwStart: 85,
    tees: { back: 25, forward: 45 }, elev: [[-80, 0], [0, 0], [500, 2]], cart: 1, sea: -90,
    green: { r: 12.5, along: 1.1, raise: 0.9, tier: 0.5, slope: [0.004, 0.003] },
    water: [{ g: 35, gap: 3, rx: 10, rz: 7 }],
    waste: [{ s: 205, off: -28, rx: 24, rz: 9 }, { s: 350, off: 27, rx: 24, rz: 9 }],
    bunkers: [{ s: 232, off: 15, rx: 8, rz: 4 }, { g: -70, gap: 2, r: 4 }, { g: 160, gap: 2, rx: 5, rz: 3 }],
    clumps: [[260, 32, 12, 14], [400, -31, 12, 12]], landing: ['waste on the inside of the corner'] },
  // 9: back to the clubhouse; a lake on the right from the landing area to the green, a peninsula green below the terrace
  { n: 9, name: 'Kulüp', par: 4, si: 4, segs: [220, 158], turns: [0, 20], fw: 25, rough: 8, fwStart: 80,
    huts: ['green'], tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [380, 0.5]], cart: -1, club: 'green', ob: 'left', sea: 140,
    green: { r: 11, along: 1.1, raise: 0.7, slope: [0.003, -0.003] },
    water: [{ s: 290, off: 36, rx: 90, rz: 14 }, { g: 90, gap: 2.5, rx: 16, rz: 9 }, { g: 175, gap: 2.5, rx: 18, rz: 8 }, { g: -115, gap: 2.5, rx: 11, rz: 6 }],
    bunkers: [{ s: 236, off: -15, rx: 8, rz: 4 }, { g: -55, gap: 1.5, r: 3.5 }],
    landing: ['the lake right', 'bunker left', 'out of bounds left'] },
  // 10: out to the river: dogleg left, the river and its reeds all down the left, waste right
  { n: 10, name: 'Nehir Ağzı', par: 4, si: 6, segs: [210, 153], turns: [0, -30], fw: 25, rough: 8, fwStart: 75,
    huts: ['tee'], tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [365, 0]], cart: 1, sea: -40,
    green: { r: 11, along: 1.05, raise: 0.8, slope: [0.004, 0.004] },
    water: [{ creek: [[-80, -40], [60, -40], [180, -41], [260, -42], [340, -40], [420, -42]], w: 22, river: true }],
    waste: [{ strip: [[150, 24], [230, 25], [300, 23]], w: 12 }],
    bunkers: [{ s: 214, off: 15, rx: 8, rz: 4 }, { g: 80, gap: 2, r: 4.5 }, { g: 160, gap: 2, rx: 5, rz: 3 }],
    fwProfile: 'narrow', landing: ['the river left', 'waste right'], cut: true },
  // 11: the longest: the river down the left; reeds and a pond across at 300 m (lay up or carry); a small raised green
  { n: 11, name: 'Sazlık', par: 5, si: 10, segs: [230, 150, 130], turns: [0, -15, 20], fw: 27, rough: 9, fwStart: 85,
    tees: { back: 25, forward: 45 }, elev: [[-80, 0], [0, 0], [510, 1.5]], cart: 1, sea: -60,
    green: { r: 10.5, raise: 1.2, falseFront: true, slope: [0.003, 0.003] },
    water: [{ creek: [[-80, -46], [150, -46], [300, -48], [450, -47], [560, -50]], w: 22, river: true }, { s: 300, off: 2, rx: 9, rz: 26 }],
    bunkers: [{ s: 236, off: 16, rx: 8, rz: 4 }, { g: -40, gap: 1.5, r: 3.5 }, { g: 40, gap: 1.5, r: 3.5 }, { g: 180, gap: 2, rx: 5, rz: 3 }],
    landing: ['the river left', 'the reed pond across at 300'] },
  // 12: across the river from a tee on the near bank to a green on a spit: water on three sides
  { n: 12, name: 'Köprü', par: 3, si: 14, segs: [144], turns: [0], fw: 26, rough: 9, fwStart: 400,
    tees: { back: 15, forward: 28 }, elev: [[-60, 0.5], [30, 0.5], [150, 0]], cart: -1, sea: 70,
    green: { r: 10.5, along: 1.1, raise: 0.6, slope: [0.004, -0.003] },
    water: [{ creek: [[62, -140], [64, 0], [62, 140]], w: 34, river: true }, { g: 90, gap: 2, rx: 14, rz: 9 }, { g: 180, gap: 2, rx: 16, rz: 8 }, { g: -90, gap: 2, rx: 14, rz: 9 }],
    bunkers: [{ g: -150, gap: 1.5, r: 3 }] },
  // 13: the first beach hole: the dunes and the beach (out of bounds) all down the right, straight into the sea wind. SI 1
  { n: 13, name: 'Rüzgâr', par: 4, si: 1, segs: [388], turns: [0], fw: 24, rough: 6, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[-80, 0.5], [0, 0.5], [390, 1]], cart: -1, sea: 50,
    coast: { side: 'right' }, green: { r: 11, along: 1.1, raise: 0.9, tier: 0.5, slope: [0.004, 0.003] },
    waste: [{ strip: [[140, -22], [240, -23], [330, -21]], w: 11 }],
    bunkers: [{ s: 238, off: -14, rx: 7, rz: 4 }, { s: 262, off: 13.5, rx: 6, rz: 3.5 }, { g: 70, gap: 2, rx: 6, rz: 3.5 }, { g: -75, gap: 2, r: 4 }, { g: 10, gap: 2.5, rx: 7, rz: 3, depth: 1.0 }],
    fwProfile: 'hard', landing: ['dunes and the beach right', 'waste left'] },
  // 14: along the beach the other way: dunes and out of bounds left, waste right; a green on a dune shelf, the sea and pier behind
  { n: 14, name: 'Sahil', par: 4, si: 8, segs: [200, 148], turns: [0, 18], fw: 25, rough: 6, fwStart: 75,
    huts: ['mid'], tees: { back: 22, forward: 40 }, elev: [[-80, 0.5], [0, 0.5], [350, 2.5]], cart: 1, sea: -120,
    coast: { side: 'left' }, green: { r: 11, across: 1.1, raise: 1.4, slope: [-0.003, 0.004] },
    waste: [{ strip: [[120, 23], [200, 25], [270, 23]], w: 12 }],
    bunkers: [{ s: 226, off: 15, rx: 7, rz: 4 }, { g: 60, gap: 2, r: 4 }, { g: -40, gap: 2, rx: 5, rz: 3 }, { g: 0, gap: 2.5, rx: 7, rz: 3, depth: 1.0 }],
    fwProfile: 'narrow', landing: ['dunes and the beach left', 'waste right'] },
  // 15: dogleg right round a big waste area (cut the corner over the sand); a green by the dunes, the pier behind
  { n: 15, name: 'İskele', par: 4, si: 12, segs: [150, 153], turns: [0, 45], fw: 25, rough: 7, fwStart: 70,
    tees: { back: 22, forward: 38 }, elev: [[-80, 0.5], [0, 0.5], [305, 1.5]], cart: 1, sea: 20,
    coast: { side: 'left', from: 120 }, green: { r: 11.5, along: 1.1, raise: 1.0, slope: [0.004, -0.003] },
    waste: [{ s: 160, off: 38, rx: 46, rz: 26 }],
    bunkers: [{ s: 172, off: -15, rx: 7, rz: 3.5 }, { g: 80, gap: 1.5, r: 4 }, { g: -60, gap: 1.5, rx: 5, rz: 3 }, { g: 10, gap: 2, rx: 6, rz: 3, depth: 1.1 }, { g: 165, gap: 2, r: 3.5 }],
    fwProfile: 'narrow', landing: ['the waste area inside the corner', 'dunes left'], cut: true },
  // 16: back inland; in two over a pond in front of the green; waste and pines on the lay-up side
  { n: 16, name: 'Martı', par: 5, si: 16, segs: [230, 235], turns: [0, -25], fw: 27, rough: 9, fwStart: 85,
    tees: { back: 25, forward: 45 }, elev: [[-80, 1], [0, 1], [470, 0]], cart: -1, ob: 'right', sea: 160,
    green: { r: 12.5, across: 1.1, raise: 0.8, tier: 0.5, slope: [0.003, 0.004] },
    water: [{ g: 0, gap: 3, rx: 11, rz: 19 }],
    waste: [{ strip: [[280, 24], [350, 26], [410, 24]], w: 13 }],
    bunkers: [{ s: 236, off: -15, rx: 8, rz: 4 }, { g: 70, gap: 2, r: 4 }, { g: 150, gap: 2, rx: 5, rz: 3 }],
    clumps: [[330, 36, 12, 14]], landing: ['bunker left', 'out of bounds right'], reach2: true },
  // 17: the island green: water all around, a narrow way across, a grandstand round the back on Tour. The signature hole
  { n: 17, name: 'Ada', par: 3, si: 18, segs: [114], turns: [0], fw: 26, rough: 9, fwStart: 400,
    tees: { back: 15, forward: 22 }, elev: [[-60, 0.5], [0, 0.5], [120, 0]], cart: 1, island: { r: 32 }, sea: 100,
    green: { r: 11, along: 1.05, raise: 0.6, slope: [0.003, 0.003] },
    bunkers: [{ g: 150, gap: 1.2, r: 3 }] },
  // 18: home to the clubhouse: lakes left of the drive and the green, pines right; a big two-tier green below the terrace
  { n: 18, name: 'Final', par: 4, si: 17, segs: [230, 163], turns: [0, -25], fw: 25, rough: 8, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[-80, 0.5], [0, 0.5], [395, 0]], cart: 1, club: 'green', sea: -150,
    green: { r: 14, along: 1.05, raise: 0.8, tier: 0.6, slope: [0.004, 0.004] },
    water: [{ s: 210, off: -38, rx: 60, rz: 14 }, { g: -75, gap: 2.5, rx: 22, rz: 12 }],
    bunkers: [{ s: 232, off: 15, rx: 8, rz: 4 }, { g: 90, gap: 2, r: 4.5 }, { g: 165, gap: 2, rx: 5, rz: 3 }],
    clumps: [[220, 39, 12, 14]], landing: ['the lake left', 'bunker right'] },
];

// the fairway's width along each hole: 24-28 m, narrowing to 20-24 m where the drives land
export const KUMSAL = HOLES.map(h => {
  if (h.par === 3) h.tees.champ = h.tees.back + 16;
  const champ = h.tees.back + (h.par === 3 ? 16 : 20), L = frame(bend(h.segs, h.turns)).L;
  const prof = h.fwProfile === 'narrow' ? fwp(L, champ, 25, 22, 24) : h.fwProfile === 'hard' ? fwp(L, champ, 24, 21, 23)
    : h.fwProfile === 'pinch' ? fwp(L, champ, 26, 21, 25) : h.fwProfile === 'layup' ? [[0, 27], [190, 27], [215, 23], [300, 21], [330, 26], [L, 25]]
    : fwp(L, champ, h.fw, 23, h.fw - 2);
  return Object.assign({}, A, build(Object.assign({}, h, { fwProfile: prof })));
});
// Le Plateau-style landing lists and sea directions are on each hole's def; the course's wind (courses.js)
export const KUMSAL_WIND = { min: 3, max: 9, spread: 50, gust: 0.2 };
