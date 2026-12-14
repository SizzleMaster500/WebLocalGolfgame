// plateau.js: "Le Plateau Golf Club", an 18-hole alpine course (par 71) on a sunny high plateau,
// 1,500 m above the sea, in the same form as holes.js. Our own course, in the spirit of the mountain
// courses of the Alps. Redesigned in Phase 16 as a real test of golf on a plateau:
//  - the ground: rolling but never steep where you play (the mountains are scenery, beyond the trees):
//    fairways at most 6% along and 4% across, greens at most 3%, nothing over 15% within 60 m of the
//    middle of the hole (short banks 20%), level tees, elevated tees at most 12 m above the landing area
//    on a long gentle slope (checked by tests/plateauTerrain.test.mjs);
//  - the holes: narrow fairways (24-30 m, 22-26 m where the drives land), a short rough (8-12 m), then
//    tree lines three rows deep (larches, spruces and pines); thirteen doglegs, an S-shaped par 5 and a
//    double dogleg; a hazard in every landing area and at least two round every green; water on all but
//    one hole (ponds, the bisse, a stream, the lake by the 18th) and out of bounds on seven; small raised
//    greens with tiers and false fronts; a drivable par 4, par 5s reachable in two over water, corners
//    to cut (checked by tests/plateau.test.mjs; tests/courseDifficulty.test.mjs plays it).
// Each hole is written in its own terms: s is metres along the hole from the middle tee (negative behind
// it), off is metres to the right of the centre line (negative: left); bunkers and ponds round the green
// are placed by the angle from the approach (0: short, 90: right, 180: over the back, -90: left) and the
// gap from the green's edge. build() turns that into world positions (as holes.js has them).
// Extra fields used here (see hole.js): theme 'alpine', altitude (thinner air: physics.js), fwProfile
// (the fairway's width along the hole), rough, green.raise / tier / falseFront, hill (the rough leans,
// at most 4%), seed (so its holes get their own trees).
import { roundCorners } from './hole.js';

export const PLATEAU_NAME = 'Le Plateau Golf Club';
export const PLATEAU_ALTITUDE = 1500;
export const PLATEAU_TEES = { forward: 'Forward', middle: 'Middle', back: 'Back', championship: 'Championship' };

const A = { theme: 'alpine', altitude: PLATEAU_ALTITUDE, seed: 300, greenPattern: 'plain', round: 4 }; // (round: corners rounded off more)
const D2R = Math.PI / 180;

// the centre line: segment lengths and the turn (degrees, + to the right) before each one
function bend(lengths, turns) {
  let x = 0, z = 0, a = 0; const out = [[0, 0]];
  lengths.forEach((len, i) => { a += (turns[i] || 0) * D2R; x += Math.sin(a) * len; z -= Math.cos(a) * len; out.push([+x.toFixed(2), +z.toFixed(2)]); });
  return out;
}
// the same rounded centre line hole.js uses, to place things along it
function frame(path) {
  const pts = roundCorners(path, A.round), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = s => {
    let i = 0; while (i < pts.length - 2 && s > cum[i + 1]) i++;
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l = Math.hypot(dx, dz) || 1, t = (s - cum[i]) / l;
    return { x: ax + dx * t, z: az + dz * t, dx: dx / l, dz: dz / l };
  };
  // a point s along the hole, off to the right of it
  const put = (s, off) => { const q = at(Math.max(0, Math.min(L, s))), ex = s > L ? s - L : s < 0 ? s : 0; return { x: q.x + q.dx * ex - q.dz * off, z: q.z + q.dz * ex + q.dx * off, dir: Math.atan2(q.dz, q.dx) }; };
  return { L, at, put };
}
const r2 = v => Math.round(v * 10) / 10;

// h: the hole in its own terms -> a hole definition for hole.js
function build(h) {
  const path = bend(h.segs, h.turns), F = frame(path), L = F.L;
  const ap = F.at(Math.max(0, L - 30)), gEnd = path[path.length - 1];
  const appr = Math.atan2(gEnd[1] - ap.z, gEnd[0] - ap.x); // the approach direction (world angle, x to z)
  const g = h.green, grot = appr + (g.turn || 0) * D2R, rx = g.r * (g.along || 1), rz = g.r * (g.across || 1);
  // the distance from the green's centre to its edge in a direction (radians, world)
  const edge = ang => { const c = Math.cos(ang - grot), s = Math.sin(ang - grot); return 1 / Math.sqrt((c / rx) ** 2 + (s / rz) ** 2); };
  // round the green: o.g degrees from the approach (+ to the right), o.gap metres clear of its edge
  const nearGreen = (o, size) => { const ang = appr + Math.PI - o.g * D2R, d = edge(ang) * 1.09 + o.gap + size; return { x: gEnd[0] + Math.cos(ang) * d, z: gEnd[1] + Math.sin(ang) * d, ang }; };
  const shape = (o, at) => o.r != null && o.rx == null ? { r: o.r } : { rx: o.rx, rz: o.rz, rot: +(at.dir + (o.rot || 0) * D2R).toFixed(3) };
  const bunkers = (h.bunkers || []).map(o => {
    if (o.g != null) { const p = nearGreen(o, o.r ?? Math.min(o.rx, o.rz)); return Object.assign({ x: r2(p.x), z: r2(p.z) }, o.r != null && o.rx == null ? { r: o.r } : { rx: o.rx, rz: o.rz, rot: +(p.ang + Math.PI / 2 + (o.rot || 0) * D2R).toFixed(3) }, o.depth ? { depth: o.depth } : {}); }
    const p = F.put(o.s, o.off); return Object.assign({ x: r2(p.x), z: r2(p.z) }, shape(o, p), o.depth ? { depth: o.depth } : {});
  });
  const water = (h.water || []).map(o => {
    if (o.creek) return { creek: o.creek.map(([s, off]) => { const p = F.put(s, off); return [r2(p.x), r2(p.z)]; }), w: o.w, ...(o.bisse ? { bisse: true } : {}) };
    if (o.g != null) { const p = nearGreen(o, Math.min(o.rx, o.rz)); return { x: r2(p.x), z: r2(p.z), rx: o.rx, rz: o.rz, rot: +(p.ang + Math.PI / 2).toFixed(3) }; }
    const p = F.put(o.s, o.off); return { x: r2(p.x), z: r2(p.z), rx: o.rx, rz: o.rz, rot: +p.dir.toFixed(3) };
  });
  const trees = (h.clumps || []).map(([s, off, r, n]) => { const p = F.put(s, off); return [r2(p.x), r2(p.z), r, n]; });
  const back = [Math.cos(appr), Math.sin(appr)];
  const def = {
    n: h.n, name: h.name, par: h.par, si: h.si, path, fw: h.fw, fwStart: h.fwStart, rough: h.rough,
    fwProfile: h.fwProfile, tees: h.tees, elev: h.elev, cart: h.cart,
    green: { r: g.r, sx: g.along || 1, sz: g.across || 1, rot: +grot.toFixed(3), slope: g.slope || [0, 0], raise: g.raise,
      ...(g.tier ? { tier: { dir: back.map(v => +v.toFixed(3)), h: g.tier } } : {}), ...(g.falseFront ? { falseFront: true } : {}) },
    bunkers, ...(water.length ? { water } : {}), ...(trees.length ? { trees } : {}),
    // what the hole is meant to be (the tests check it against the built hole)
    design: { turns: h.turns.slice(1), landing: h.landing || [], drivable: !!h.drivable, cut: !!h.cut },
  };
  for (const k of ['ob', 'cows', 'chapel', 'club', 'rocks', 'hill', 'pins']) if (h[k] != null) def[k] = h[k];
  return def;
}

// a fairway that narrows where the drives land (220-260 m from the championship tee; s from the middle tee)
const fwp = (L, champ, wide, land, end) => {
  const a = 220 - champ, b = 260 - champ;
  return [[0, wide], [a - 25, wide], [a, land], [b, land], [b + 25, wide], [L, end]];
};

const HOLES = [
  // 1: slight dogleg right; fairway bunkers right where the drives land, out of bounds left (the road)
  { n: 1, name: 'Le Départ', par: 4, si: 13, segs: [195, 112], turns: [0, 20], fw: 28, rough: 10, fwStart: 70,
    tees: { back: 20, forward: 38 }, elev: [[-80, 3], [0, 3], [310, 0]], cart: 1, club: 'tee', ob: 'left',
    green: { r: 12, along: 1.05, raise: 0.9, slope: [0.006, -0.005] },
    water: [{ s: 250, off: 19, rx: 18, rz: 6 }],
    bunkers: [{ s: 196, off: 16, rx: 8, rz: 4 }, { s: 222, off: 15.5, rx: 6, rz: 3.5 }, { s: 240, off: -15, rx: 7, rz: 3.5 }, { g: -80, gap: 2, r: 4.5 }, { g: 85, gap: 2, rx: 6, rz: 3.5 }],
    landing: ['bunkers right', 'out of bounds left'] },
  // 2: a 40° dogleg left round a stand of larches; cut it only with a high carry
  { n: 2, name: 'Le Mélèze', par: 4, si: 5, segs: [205, 130], turns: [0, -40], fw: 26, rough: 9, fwStart: 75,
    tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [200, 2], [335, 4.5]], cart: -1,
    green: { r: 12.5, across: 1.1, raise: 1.0, falseFront: true, slope: [-0.003, 0.003] },
    water: [{ s: 250, off: 18, rx: 18, rz: 6 }],
    bunkers: [{ s: 214, off: 15.5, rx: 8, rz: 4.5 }, { g: -110, gap: 2, r: 4.5 }, { g: 120, gap: 2.5, rx: 6, rz: 3.5 }],
    clumps: [[200, -32, 16, 30]], landing: ['bunker on the outside of the corner', 'larches on the inside'], cut: true },
  // 3: an S-shaped par 5; out of bounds right all the way; the bisse crosses where you'd lay up and runs on
  // beside the green, short left
  { n: 3, name: 'La Bisse', par: 5, si: 9, segs: [190, 135, 130], turns: [0, 25, -45], fw: 28, rough: 10, fwStart: 80,
    tees: { back: 25, forward: 45 }, elev: [[-80, 0], [0, 0], [250, -3], [460, -6]], cart: -1, ob: 'right', hill: -0.03,
    green: { r: 13, along: 1.1, raise: 0.8, slope: [0.005, -0.004] },
    water: [{ creek: [[262, 70], [262, 22], [260, 0], [266, -16], [300, -25], [360, -27], [415, -24], [445, -28], [470, -60]], w: 2.6, bisse: true }],
    bunkers: [{ s: 185, off: -15, rx: 7, rz: 3.5 }, { s: 205, off: 15, rx: 7, rz: 3.5 }, { s: 338, off: -14, rx: 7, rz: 3.5 }, { g: 30, gap: 1.5, r: 4, depth: 1.0 }, { g: 100, gap: 2, r: 4.5 }, { g: 170, gap: 2.5, rx: 6, rz: 3 }],
    landing: ['out of bounds right'] },
  // 4: over a pond to a green angled from front left to back right; a gentle drop (8 m)
  { n: 4, name: 'Le Lac', par: 3, si: 15, segs: [134], turns: [0], fw: 26, rough: 10, fwStart: 400,
    tees: { back: 14, forward: 24 }, elev: [[-60, 8], [34, 8], [95, 0.6], [140, 0]], cart: -1,
    green: { r: 12, along: 1.25, across: 0.8, turn: -45, raise: 0.6, slope: [0.004, -0.004] },
    water: [{ s: 106, off: -3, rx: 9, rz: 20 }],
    bunkers: [{ g: 150, gap: 2, r: 4.5 }, { g: 95, gap: 2, rx: 5, rz: 3 }] },
  // 5: the drivable par 4, a little uphill; four bunkers ring the green and the trees squeeze in where the
  // long hitters land; the safe play is an iron and a wedge
  { n: 5, name: 'La Corniche', par: 4, si: 11, segs: [150, 102], turns: [0, 20], fw: 26, rough: 9, fwStart: 70,
    tees: { back: 18, forward: 34 }, elev: [[-80, 0], [0, 0], [255, 6]], cart: 1,
    green: { r: 11, across: 1.1, raise: 1.0, slope: [0.004, 0.005] },
    bunkers: [{ g: -40, gap: 1.5, r: 4 }, { g: 40, gap: 1.5, r: 4 }, { g: 140, gap: 1.5, r: 4 }, { g: -140, gap: 1.5, r: 4 }],
    clumps: [[195, -23, 6, 7], [205, 23, 6, 7]], fwProfile: 'pinch', landing: ['trees pinching in at 220-260'], drivable: true },
  // 6: dogleg right with out of bounds right (the cows' fence) all the way; a fairway bunker left at 240;
  // a long approach to a two-level green
  { n: 6, name: 'Les Mayens', par: 4, si: 3, segs: [215, 145], turns: [0, 25], fw: 26, rough: 10, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[-80, 3], [0, 3], [360, 0]], cart: -1, ob: 'right', cows: 'right', hill: 0.03,
    green: { r: 13.5, along: 1.05, raise: 0.8, tier: 0.5, slope: [0.004, 0.004] },
    water: [{ s: 245, off: -19, rx: 18, rz: 6 }],
    bunkers: [{ s: 218, off: -15, rx: 8, rz: 4 }, { g: -100, gap: 2, r: 4.5 }, { g: -30, gap: 2.5, rx: 5, rz: 3 }],
    landing: ['bunker left', 'out of bounds right'] },
  // 7: the signature hole: the tee 12 m up, the peaks ahead, a carry of about 150 m over a grassy hollow
  // of rocks and heather to a narrow fairway between the pines; a deep bunker left of the green, a run-off right
  { n: 7, name: 'Le Belvédère', par: 4, si: 7, segs: [200, 118], turns: [0, -20], fw: 24, rough: 9, fwStart: 150,
    tees: { back: 20, forward: 30 }, elev: [[-90, 12.5], [38, 12.5], [128, 1.6], [142, 0.8], [160, 1.4], [320, 2.6]], cart: 1, rocks: true,
    green: { r: 12, along: 1.1, raise: 1.2, falseFront: true, slope: [0.003, -0.003] },
    water: [{ s: 252, off: -18, rx: 18, rz: 6 }, { g: 40, gap: 3, rx: 9, rz: 6 }],
    bunkers: [{ s: 205, off: 14.5, rx: 7, rz: 3.5 }, { s: 232, off: -14, rx: 7, rz: 3.5 }, { g: -90, gap: 1.5, rx: 5, rz: 3.5, depth: 1.0 }, { g: -35, gap: 2, r: 3.5 }],
    fwProfile: 'narrow', landing: ['bunker right', 'pines both sides'] },
  // 8: a long, narrow green; out of bounds right (the cows), two bunkers left
  { n: 8, name: 'Les Vaches', par: 3, si: 17, segs: [154], turns: [0], fw: 26, rough: 10, fwStart: 400,
    tees: { back: 14, forward: 26 }, elev: [[-60, 3], [0, 3], [160, 0]], cart: -1, ob: 'right', cows: 'right',
    green: { r: 12, along: 1.35, across: 0.75, raise: 0.7, slope: [0.005, -0.004] },
    water: [{ g: 10, gap: 3, rx: 11, rz: 6 }],
    bunkers: [{ g: -70, gap: 2, r: 4 }, { g: -125, gap: 2, rx: 5, rz: 3 }] },
  // 9: dogleg left, an uphill approach (6-7 m over the last 150 m) to a two-tier green below the chapel,
  // trees tight on both sides; out of bounds right
  { n: 9, name: 'La Chapelle', par: 4, si: 4, segs: [205, 142], turns: [0, -25], fw: 26, rough: 8, fwStart: 75,
    tees: { back: 20, forward: 38 }, elev: [[-80, 0], [0, 0], [140, 0.5], [342, 7], [400, 7.3]], cart: -1, ob: 'right', chapel: true, club: 'green',
    green: { r: 13, raise: 0.8, tier: 0.6, slope: [0.003, 0.004] },
    water: [{ s: 240, off: -24, rx: 16, rz: 6 }],
    bunkers: [{ s: 206, off: 15, rx: 8, rz: 4 }, { g: -60, gap: 2, r: 4.5 }, { g: 70, gap: 2, rx: 5, rz: 3 }],
    landing: ['bunker on the outside of the corner', 'out of bounds right'] },
  // 10: the longest hole and the widest landing area (still only 30 m); a pond in front and right of the
  // green, a risk to go for in two; bunkers where you lay up
  { n: 10, name: 'Le Grand Pré', par: 5, si: 12, segs: [200, 150, 128], turns: [0, -15, 25], fw: 30, rough: 12, fwStart: 80,
    tees: { back: 25, forward: 45 }, elev: [[-80, 4], [0, 4], [480, 0]], cart: -1, hill: 0.03,
    green: { r: 13, across: 1.1, raise: 0.8, tier: 0.5, slope: [-0.004, -0.004] },
    water: [{ g: 40, gap: 3, rx: 15, rz: 9 }],
    bunkers: [{ s: 186, off: 17, rx: 7, rz: 4 }, { s: 215, off: -17, rx: 8, rz: 4 }, { s: 345, off: -15, rx: 8, rz: 4 }, { s: 362, off: 15, rx: 7, rz: 4 }, { g: -100, gap: 2, r: 4.5 }, { g: 170, gap: 2, rx: 5, rz: 3 }],
    fwProfile: 'wide', landing: ['bunkers both sides'] },
  // 11: a stream crosses diagonally from 210 m (left) to 260 m (right): pick how much to carry; the green
  // beyond it is tucked behind trees on the right
  { n: 11, name: 'Le Torrent', par: 4, si: 6, segs: [200, 130], turns: [0, 20], fw: 26, rough: 10, fwStart: 75,
    tees: { back: 22, forward: 40 }, elev: [[-80, 1], [0, 1], [330, 0]], cart: -1,
    green: { r: 12.5, raise: 0.8, slope: [0.005, 0.003] },
    water: [{ creek: [[140, -90], [168, -14], [190, 0], [212, 14], [240, 90]], w: 4 }],
    bunkers: [{ g: -80, gap: 2, r: 4.5 }, { g: 150, gap: 2, rx: 5, rz: 3 }],
    clumps: [[270, 21, 8, 12]], landing: ['the stream'], cut: true },
  // 12: dogleg right round stone pines: cut the corner over them, or play out left; nothing rises in
  // front of the tee; bunkers front left of the green
  { n: 12, name: "L'Arolle", par: 4, si: 8, segs: [210, 142], turns: [0, 35], fw: 26, rough: 10, fwStart: 75,
    tees: { back: 20, forward: 38 }, elev: [[-80, 1], [0, 1], [355, -2]], cart: -1,
    green: { r: 12, along: 1.1, raise: 0.9, falseFront: true, slope: [0.003, -0.003] },
    water: [{ s: 248, off: -19, rx: 18, rz: 6 }],
    bunkers: [{ s: 212, off: -15.5, rx: 8, rz: 4 }, { g: -30, gap: 1.5, rx: 6, rz: 3.5 }, { g: -75, gap: 2, r: 4 }],
    clumps: [[205, 31, 14, 24]], landing: ['bunker on the outside of the corner', 'stone pines on the inside'], cut: true },
  // 13: the longest par 3, gently downhill (about 10 m); a pond right of the green, bunkers left
  { n: 13, name: 'Le Glacier', par: 3, si: 16, segs: [168], turns: [0], fw: 26, rough: 10, fwStart: 400,
    tees: { back: 15, forward: 28 }, elev: [[-60, 9.5], [38, 9.5], [150, 0.3], [175, 0]], cart: -1,
    green: { r: 13, raise: 0.6, slope: [-0.004, 0.004] },
    water: [{ g: 60, gap: 2.5, rx: 11, rz: 14 }],
    bunkers: [{ g: -80, gap: 2, r: 4 }, { g: -140, gap: 2, rx: 5, rz: 3 }, { g: -20, gap: 1.5, r: 3.5 }] },
  // 14: stroke index 1: dogleg right, out of bounds left (the chalets' gardens), a narrow fairway and the
  // bisse short of the green, a pond left of it
  { n: 14, name: 'Le Chalet', par: 4, si: 1, segs: [220, 150], turns: [0, 30], fw: 24, rough: 9, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[-80, 0], [0, 0], [370, 3]], cart: 1, ob: 'left', hill: 0.03,
    green: { r: 12.5, along: 1.1, raise: 0.9, tier: 0.6, slope: [0.004, 0.003] },
    water: [{ s: 242, off: 18, rx: 18, rz: 6 }, { creek: [[330, -70], [326, -20], [332, 0], [328, 20], [334, 70]], w: 2.4, bisse: true }, { g: -75, gap: 3, rx: 10, rz: 6 }],
    bunkers: [{ s: 214, off: 14.5, rx: 7, rz: 4 }, { g: 110, gap: 2, r: 4.5 }, { g: -120, gap: 2, rx: 5, rz: 3 }],
    fwProfile: 'narrow', landing: ['bunker right', 'out of bounds left'] },
  // 15: short but tight: trees close on both sides, a small green with pot bunkers and a pond short right;
  // accuracy over power
  { n: 15, name: 'Les Marmottes', par: 4, si: 14, segs: [160, 115], turns: [0, -12], fw: 24, rough: 8, fwStart: 70,
    tees: { back: 18, forward: 35 }, elev: [[-80, 0], [0, 0], [275, 5]], cart: 1,
    green: { r: 11, raise: 0.9, falseFront: true, slope: [0.003, 0.003] },
    water: [{ s: 218, off: -17, rx: 18, rz: 6 }, { g: 45, gap: 3, rx: 10, rz: 6 }],
    bunkers: [{ g: -50, gap: 1.2, r: 3, depth: 1.0 }, { g: 50, gap: 1.2, r: 3, depth: 1.0 }, { g: 165, gap: 1.5, r: 3, depth: 1.0 }],
    clumps: [[200, -20, 5, 6], [210, 20, 5, 6]], fwProfile: 'narrow', landing: ['trees pinching in'] },
  // 16: a double dogleg (right, then left) down the combe; the bisse crosses before the green: risk it in
  // two or lay up; out of bounds left
  { n: 16, name: 'La Combe', par: 5, si: 10, segs: [200, 132, 112], turns: [0, 28, -32], fw: 28, rough: 10, fwStart: 85,
    tees: { back: 25, forward: 45 }, elev: [[-80, 9], [55, 9], [200, 4], [445, 0]], cart: 1, ob: 'left', hill: -0.03,
    green: { r: 13, across: 1.1, raise: 0.8, slope: [-0.004, -0.004] },
    water: [{ creek: [[410, -80], [406, -20], [412, 0], [408, 20], [414, 80]], w: 2.6, bisse: true }],
    bunkers: [{ s: 200, off: -15, rx: 8, rz: 4 }, { s: 228, off: 15, rx: 7, rz: 3.5 }, { g: -90, gap: 2, r: 4.5 }, { g: 100, gap: 2, rx: 5, rz: 3 }],
    landing: ['bunker on the outside of the corner', 'out of bounds left'] },
  // 17: short, to a green ringed by bunkers, a pond behind and another short left; under the bell tower
  { n: 17, name: 'Le Clocher', par: 3, si: 18, segs: [113], turns: [0], fw: 26, rough: 10, fwStart: 400,
    tees: { back: 15, forward: 22 }, elev: [[-60, 0], [0, 0], [120, 4]], cart: 1, chapel: true,
    green: { r: 11, across: 1.1, raise: 0.7, slope: [0.004, 0.004] },
    water: [{ g: 180, gap: 3, rx: 14, rz: 7 }, { g: -25, gap: 3, rx: 9, rz: 5 }],
    bunkers: [{ g: -60, gap: 1.2, r: 3.5 }, { g: 60, gap: 1.2, r: 3.5 }, { g: 120, gap: 1.2, r: 3 }, { g: -120, gap: 1.2, r: 3 }] },
  // 18: dogleg left home towards the clubhouse; the lake along the left of the second shot and the green,
  // and a stream across in front of the big green
  { n: 18, name: 'Le Retour', par: 4, si: 2, segs: [215, 150], turns: [0, -30], fw: 26, rough: 10, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[-80, 6], [0, 6], [365, 0]], cart: 1, club: 'green',
    green: { r: 14, along: 1.05, raise: 0.8, tier: 0.6, slope: [0.004, 0.004] },
    water: [{ s: 290, off: -40, rx: 60, rz: 15 }, { creek: [[328, -80], [332, -20], [328, 0], [334, 20], [330, 70]], w: 3.5 }],
    bunkers: [{ s: 214, off: 15, rx: 8, rz: 4 }, { g: 110, gap: 2, r: 4.5 }, { g: 165, gap: 2, rx: 5, rz: 3 }],
    landing: ['bunker on the outside of the corner'] },
];

// the fairway's width along each hole (see fwp): 24-30 m, narrowing to 22-26 m where the drives land
export const PLATEAU = HOLES.map(h => {
  if (h.par === 3) h.tees.champ = h.tees.back + 16; // (clear of the back tee's pad)
  const champ = h.tees.back + (h.par === 3 ? 16 : 20), L = frame(bend(h.segs, h.turns)).L;
  const prof = h.fwProfile === 'narrow' ? fwp(L, champ, 25, 23, 25) : h.fwProfile === 'wide' ? fwp(L, champ, 30, 29, 28)
    : h.fwProfile === 'pinch' ? fwp(L, champ, 27, 22.5, 26) : fwp(L, champ, h.fw, 24, h.fw - 2);
  return Object.assign({}, A, build(Object.assign({}, h, { fwProfile: prof })));
});
