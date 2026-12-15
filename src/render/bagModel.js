// bagModel.js: the golf bags (Phase 15 Part C). Three types, each built like the clubs: a detailed bag
// close up (about 2,500 triangles with the clubs) and a simple one beyond 15 m (about 300), switched by a
// THREE.LOD. Geometry is shared and cached; each bag only makes its own few materials (its colours and the
// name on it), and its parts are merged into one mesh per material.
//
// Axes (as the old bag, so it sits the same on carts, caddies and in the Locker room): the bag stands on
// y = 0, about 1 m tall; the front (pockets, logo) faces +x and +z, the back (straps, legs) faces -x.
//   stand: slim, a little flattened, a two-strap harness, legs that fold out, a hip pad
//   cart:  rounder and wider, lots of pockets, a side handle, an umbrella loop, a towel over the top
//   staff: big and glossy, a tall logo panel down the front, one wide lettered strap, a hood clipped to the
//          side, a towel over the top, a name plate low on the front side, little metal feet
// All three have the tour-bag shape: a thick padded cuff, a body that tapers down to a dark moulded base.
// The clubs in it are the player's own models in their simple form: tall sock head covers (the wood head's
// shape, a band and a tag) on the woods, a putter cover in the putter's shape, the irons and wedges with
// heads in their finish.
import * as THREE from 'three';
import { mergeStatic } from './merge.js';
import { logoMaterial } from './logo.js';
import { FINISHES } from './clubModels.js';

const LOD_FAR = 15;
const LEN = { D: 1.13, '3W': 1.07, '5W': 1.05, '7W': 1.03, '3i': 0.99, '4i': 0.98, '5i': 0.965, '6i': 0.95, '7i': 0.935, '8i': 0.92, '9i': 0.91, PW: 0.9, SW: 0.89, LW: 0.89, P: 0.86 };
const DEFAULT_CLUBS = ['D', '3W', '5W', '7W', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'SW', 'LW', 'P'];
const SPEC = {
  stand: { rTop: 0.125, rBot: 0.105, h: 0.86, flat: 0.84 },
  cart: { rTop: 0.155, rBot: 0.14, h: 0.88, flat: 1 },
  staff: { rTop: 0.19, rBot: 0.17, h: 0.93, flat: 0.95 },
};
const GRIP_IN = 0.12; // the grips rest this far above the bottom of the bag

// ---------- shared pieces ----------
const geo = new Map();
const cached = (k, f) => { if (!geo.has(k)) geo.set(k, f()); return geo.get(k); };
const lam = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
const M = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; return o; };
const isDark = hex => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.45; };

// canvas textures: woven fabric (keeps the body's own material, so a staff bag stays glossy), and pockets with zips
const texCache = new Map();
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  texCache.set(key, t); return t;
}
const fabricTex = () => canvasTex('fabric', 64, 64, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) { g.fillStyle = y % 4 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.4)'; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 4) { g.fillStyle = 'rgba(0,0,0,0.035)'; g.fillRect(x, 0, 1, h); }
});
// a pocket's face: the stitched edge, a zip along the top (and down one side on the long pocket)
const pocketTex = long => canvasTex(`pocket:${long}`, 64, 128, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,0.28)'; g.setLineDash([3, 3]); g.lineWidth = 1.2; g.strokeRect(4, 4, w - 8, h - 8); g.setLineDash([]);
  g.fillStyle = '#26282c'; g.fillRect(6, 12, w - 12, 4); // the zip
  for (let x = 7; x < w - 7; x += 3) { g.fillStyle = '#8a8e94'; g.fillRect(x, 13, 1, 2); }
  g.fillStyle = '#c9ced3'; g.fillRect(w - 14, 10, 4, 10); // the pull
  if (long) { g.fillStyle = '#26282c'; g.fillRect(w - 12, 16, 4, h - 30); }
});
// the lettering down a staff bag's wide strap (white on the strap's dark), along its length
const strapTex = () => canvasTex('strapText', 64, 512, (g, w, h) => {
  g.fillStyle = '#1d1f22'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([4, 4]); g.strokeRect(5, 5, w - 10, h - 10); g.setLineDash([]);
  g.save(); g.translate(w / 2, h * 0.52); g.rotate(Math.PI / 2);
  g.font = '800 30px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f4f4f0'; g.fillText('FAIRWAY FRIENDS', 0, 0);
  g.restore();
});
// the player's name, stitched (text only, on a clear background so it sits on any pattern), for the side
// or the name plate; drawn after the body without writing depth, so it never flickers into the fabric
function nameMat(name, thread, cloth) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d'); if (cloth != null) { g.fillStyle = '#' + new THREE.Color(cloth).getHexString(); g.fillRect(0, 0, 256, 64); }
  let s = 40; g.font = `italic 700 ${s}px Georgia, serif`;
  while (g.measureText(name).width > 232 && s > 14) { s -= 2; g.font = `italic 700 ${s}px Georgia, serif`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#' + new THREE.Color(thread).getHexString(); g.fillText(name, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
// the logo for a bag: the shared logo, drawn the same way as the name
const bagDecals = new Map();
function bagLogo(size, scheme) {
  const k = `${size}:${scheme}`;
  if (!bagDecals.has(k)) { const m = logoMaterial(size, scheme).clone(); m.depthWrite = false; m.polygonOffsetUnits = -2; bagDecals.set(k, m); }
  return bagDecals.get(k);
}

// The silhouette (as tour bags are): wide at the padded top, tapering down the body, then a moulded base
// that flares out a little at the bottom. rAt(type, y): the radius at height y (before the front-to-back flattening).
const PROFILE = [[0, 0, 0.95], [0.02, 0, 1.07], [0.075, 0, 1.06], [0.16, 0, 0.95], [0.5, 0.45, 1], [0.8, 0.93, 1], [0.93, 1, 1], [1, 1, 1.05]]; // [y / h, rBot→rTop, size]
export function rAt(type, y) {
  const S = SPEC[type], t = Math.max(0, Math.min(1, y / S.h)), r = ([, f, m]) => (S.rBot + (S.rTop - S.rBot) * f) * m;
  for (let i = 1; i < PROFILE.length; i++) if (t <= PROFILE[i][0]) { const p = PROFILE[i - 1], q = PROFILE[i], k = (t - p[0]) / (q[0] - p[0]); return r(p) + (r(q) - r(p)) * k; }
  return r(PROFILE[PROFILE.length - 1]);
}
function bodyGeo(type, segs, detail) {
  return cached(`body:${type}:${segs}:${detail}`, () => {
    const S = SPEC[type], ys = detail ? PROFILE.map(p => p[0]) : [0, 0.02, 0.16, 0.8, 1];
    const prof = [new THREE.Vector2(0.001, 0), ...ys.map(t => new THREE.Vector2(rAt(type, t * S.h), t * S.h))];
    const g = new THREE.LatheGeometry(prof, segs);
    g.scale(S.flat, 1, 1); return g;
  });
}
// a piece of the body's skin from y0 to y1, `out` outside it, following its curves (with the profile's
// corners in it): all the way round (a band) or an arc of `arc` radians (a panel) centred at angle `at`
// round the bag (0 = the front, +x; PI/2 = the +z side; -PI/2 = the -z side). The flattening is applied to
// the patch itself, so it hugs the oval body all the way across (a patch turned with rotation.y would not).
// v runs bottom to top by height, so a texture on it isn't stretched; u runs left to right seen from outside
function shellGeo(type, y0, y1, out, segs, arc = 0, at = 0) {
  return cached(`shell:${type}:${y0.toFixed(3)}:${y1.toFixed(3)}:${out}:${segs}:${arc.toFixed(3)}:${at.toFixed(3)}`, () => {
    const S = SPEC[type], ys = [y0, ...PROFILE.map(p => p[0] * S.h).filter(y => y > y0 + 1e-4 && y < y1 - 1e-4), y1];
    const g = arc ? new THREE.LatheGeometry(ys.map(y => new THREE.Vector2(rAt(type, y) + out, y)), segs, Math.PI / 2 - at - arc / 2, arc)
      : new THREE.LatheGeometry(ys.map(y => new THREE.Vector2(rAt(type, y) + out, y)), segs);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) - y0) / (y1 - y0));
    g.scale(S.flat, 1, 1); return g;
  });
}
// a band round the body (trim, stripes, the base)
const bandGeo = (type, y0, y1, segs = 18) => shellGeo(type, y0, y1, 0.004, segs);
// the top cuff: a moulded rim (a short lathe, a raised lip) and dividers across the opening
function cuffGeo(type, segs) {
  return cached(`cuff:${type}:${segs}`, () => {
    const S = SPEC[type], r = S.rTop * 1.05, h = S.h, k = type === 'stand' ? 0.7 : 1; // a thick padded roll (thinner on a stand bag)
    const prof = [[r * 0.86, h + 0.03 * k], [r * 0.95, h + 0.06 * k], [r * 1.06, h + 0.062 * k], [r * 1.12, h + 0.035 * k], [r * 1.12, h - 0.0], [r * 1.07, h - 0.035 * k], [r * 1.0, h - 0.045 * k]];
    const g = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), segs); g.scale(S.flat, 1, 1); return g;
  });
}
function dividerGeo(type) { // 4 openings on a stand bag, 6 on the cart and staff bags
  return cached(`div:${type}`, () => {
    const S = SPEC[type], r = S.rTop * S.flat, h = S.h + (type === 'stand' ? 0.025 : 0.04), parts = [];
    const bar = (len, x, z, rotY) => { const b = new THREE.BoxGeometry(len, 0.03, 0.012); b.rotateY(rotY); b.translate(x, h, z); parts.push(b.toNonIndexed()); };
    if (type === 'stand') { bar(r * 1.9, 0, 0, 0); bar(S.rTop * 1.9, 0, 0, Math.PI / 2); }
    else { bar(S.rTop * 1.9, -r * 0.3, 0, Math.PI / 2); bar(S.rTop * 1.9, r * 0.3, 0, Math.PI / 2); bar(r * 1.9, 0, 0, 0); }
    return merge(parts);
  });
}
function merge(list) {
  const out = new THREE.BufferGeometry(), pos = [], nor = [], uv = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const idx = []; for (let i = 0; i < pos.length / 3; i++) idx.push(i); out.setIndex(idx); // (merge.js needs an index)
  return out;
}
// a sewn-on pocket: a rounded slab curved to the body, standing a little proud of it
function pocketGeo(w, h, d, bend) {
  return cached(`pocket:${w}:${h}:${d}:${bend}`, () => {
    const g = new THREE.BoxGeometry(d, h, w, 1, 2, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const round = 1 - Math.pow(Math.abs(y) / (h / 2), 6) * 0.35; // softer at the top and bottom
      p.setX(i, (x + d / 2) * round - (z / (w / 2)) ** 2 * bend); // curve back round the bag at the sides
    }
    g.computeVertexNormals(); return g;
  });
}
// a padded strap: a flat band along a curve
function strapGeo(pts, w, thick = 0.012, across = [0, 0, 1]) {
  const key = `strap:${pts.map(p => p.join(',')).join(';')}:${w}:${thick}:${across}`;
  return cached(key, () => {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = 10, pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = curve.getPoint(t), tg = curve.getTangent(t), side = new THREE.Vector3(...across), out = new THREE.Vector3().crossVectors(tg, side).normalize();
      for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(p.x + side.x * a * w / 2 + out.x * b * thick, p.y + side.y * a * w / 2 + out.y * b * thick, p.z + side.z * a * w / 2 + out.z * b * thick); uv.push((a + 1) / 2, 1 - t); }
      if (i < n) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}
// a head cover: tall and upright like a tour cover, the wood head's shape (wide, a rounded top) on a long
// padded sock that hangs down over the shaft; a band in the other colour round it
const coverGeo = big => cached(`cover:${big}`, () => {
  const k = big, prof = [[0.001, 0.17 * k], [0.03 * k, 0.166 * k], [0.047 * k, 0.15 * k], [0.054 * k, 0.12 * k], [0.055 * k, 0.07 * k], [0.05 * k, 0.03 * k], [0.04, 0.0], [0.035, -0.07], [0.037, -0.15]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10); g.scale(1.22, 1, 0.92); return g;
});
const coverBandGeo = big => cached(`coverband:${big}`, () => { const c = new THREE.CylinderGeometry(0.0565 * big, 0.056 * big, 0.022 * big, 10, 1, true); c.translate(0, 0.095 * big, 0); c.scale(1.22, 1, 0.92); return c; });
// the putter cover: a blade sleeve, or a half-moon for a mallet
const putterCoverGeo = mallet => cached(`pcover:${mallet}`, () => {
  if (!mallet) { const g = new THREE.BoxGeometry(0.13, 0.05, 0.035, 2, 1, 1); g.translate(0.04, 0.02, 0); return g; }
  const g = new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12, 1, false, 0, Math.PI); g.rotateX(Math.PI / 2); g.translate(0.035, -0.005, 0); return g;
});
// an iron or wedge head, standing up (the toe up, as they sit in a bag): a thin blade with a little loft
const ironGeo = (wedge, lofty) => cached(`ironhead:${wedge}:${lofty}`, () => {
  const g = new THREE.BoxGeometry(0.012, 0.078, wedge ? 0.052 : 0.044, 1, 2, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setZ(i, p.getZ(i) * (0.85 + 0.25 * (y + 0.039) / 0.078)); } // the toe a little wider
  g.computeVertexNormals(); g.translate(0, 0.032, 0.016); g.rotateZ(lofty); return g;
});
const shaftGeo = len => cached(`shaft:${len.toFixed(2)}`, () => { const g = new THREE.CylinderGeometry(0.0055, 0.0065, len, 5, 1, true); g.translate(0, -len / 2, 0); return g; });

const isWood = id => /^(D|\dW)$/.test(id);
// where each club sits in the top: woods at the back, irons in the middle, wedges and putter at the front
function clubSpots(type, ids) {
  const S = SPEC[type], r = S.rTop * 0.72, rx = r * S.flat;
  const woods = ids.filter(isWood), wedges = ids.filter(i => /^(PW|SW|LW|GW|AW)$/.test(i)), putter = ids.filter(i => i === 'P');
  const irons = ids.filter(i => !woods.includes(i) && !wedges.includes(i) && !putter.includes(i));
  const row = (list, x) => list.map((id, i) => ({ id, x: x + (i % 2 ? 0.012 : -0.012), z: list.length > 1 ? (i / (list.length - 1) - 0.5) * 2 * r * 0.85 : 0 }));
  return [...row(woods, -rx * 0.62), ...row(irons, 0), ...row(wedges.concat(putter), rx * 0.62)];
}

// ---------- one bag ----------
// look: the resolved look (cosmetics.js resolveLook). opts: { name, clubs (ids), legsOut, cart (strapped on a cart) }
export function buildBag(look, opts = {}) {
  const B = look.bag, type = SPEC[B.type] ? B.type : 'cart', S = SPEC[type];
  const fab = fabricTex();
  const glossy = type === 'staff';
  const std = (color, map) => (glossy ? new THREE.MeshStandardMaterial({ color, map, metalness: 0.15, roughness: 0.26 }) : lam(color, { map }));
  const mats = {
    body: std(B.body, fab), trim: std(B.trim, fab),
    pocket: lam(B.body, { map: pocketTex(false) }), pocketLong: lam(B.trim === B.body ? B.body : B.body, { map: pocketTex(true) }),
    cuff: lam(B.trim), dark: lam(0x24272b), metal: lam(0xb9bec4), towel: lam(0xf3f2ec),
    strapText: lam(0xffffff, { map: strapTex() }),
    strap: lam(isDark(B.body) ? 0x1d1f22 : 0x2b2e33), pad: lam(B.trim),
    iron: lam(new THREE.Color((FINISHES[(look.clubs && look.clubs.finishIrons) || 'chrome'] || FINISHES.chrome).color).multiplyScalar(0.95).getHex()),
    shaft: lam((look.clubs && look.clubs.shaftKind && look.clubs.shaftKind !== 'steel') ? (look.clubs.shaftColor || 0x1b1d20) : 0xd6dade),
    coverA: lam(B.body), coverB: lam(B.trim),
  };
  const ids = (opts.clubs && opts.clubs.length ? opts.clubs : DEFAULT_CLUBS).filter(id => LEN[id]);
  const lod = new THREE.LOD(); lod.name = 'bag';
  const pivot = new THREE.Group(); // everything, so a stand bag can lean back on its legs (setDown)
  const near = new THREE.Group(), far = new THREE.Group();
  near.add(buildDetail(type, S, B, look, mats, ids, opts)); far.add(buildSimple(type, S, B, mats, ids));
  const legsNear = standLegs(type, S, mats, true), legsFar = standLegs(type, S, mats, false);
  // merge each level into one mesh per material (the legs move, so they stay apart)
  for (const lv of [near, far]) mergeStatic(lv, [], { colors: true });
  if (legsNear) { near.add(legsNear.group); far.add(legsFar.group); }
  lod.addLevel(near, 0); lod.addLevel(far, LOD_FAR);
  pivot.add(lod);
  const root = new THREE.Group(); root.add(pivot); root.name = 'golfBag';
  // set down: a stand bag leans back on its legs; the others stand upright
  root.userData.setDown = down => {
    const legs = type === 'stand' && down;
    pivot.rotation.z = legs ? 0.3 : 0;
    if (legsNear) { legsNear.set(legs); legsFar.set(legs); }
  };
  root.userData.type = type;
  root.userData.setDown(!!opts.legsOut);
  return root;
}

// the stand bag's legs: folded flat up the back, or out to the ground (the bag tilted 0.3 rad back)
function standLegs(type, S, mats, detail) {
  if (type !== 'stand') return null;
  const group = new THREE.Group(), legs = [];
  const top = new THREE.Vector3(-S.rTop * S.flat - 0.01, S.h * 0.8, 0), th = 0.3;
  const footOut = new THREE.Vector3(-0.42 * Math.cos(th), 0.42 * Math.sin(th), 0), footIn = new THREE.Vector3(-S.rBot * S.flat - 0.012, 0.12, 0);
  for (const sd of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.copy(top).setZ(sd * 0.055);
    // the rod and its foot in one piece (the leg is scaled to length, so the foot stays at its end)
    const rod = M(cached(`leg:${detail}`, () => { const c = new THREE.CylinderGeometry(0.0065, 0.0065, 1, detail ? 6 : 4); c.translate(0, -0.5, 0); const f = new THREE.BoxGeometry(0.03, 0.028, 0.02); f.translate(0, -1, 0); return merge([c, f]); }), mats.dark);
    leg.add(rod); group.add(leg); legs.push({ leg, sd });
  }
  const set = out => {
    for (const { leg, sd } of legs) {
      const f = (out ? footOut : footIn).clone().setZ(sd * (out ? 0.16 : 0.055)), d = f.clone().sub(leg.position), len = d.length();
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize()); leg.scale.set(1, len, 1);
    }
  };
  return { group, set };
}

function buildDetail(type, S, B, look, mats, ids, opts) {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0, ry = 0, cast = true) => { const o = M(geo, m, cast); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
  const fx = S.flat; // x scale of the body
  add(bodyGeo(type, 18, true), mats.body);
  // trim: the base and pattern bands in the trim colour
  add(bandGeo(type, 0.0, S.h * 0.16), mats.dark); // the moulded base, flared at the bottom
  add(bandGeo(type, S.h * 0.16, S.h * 0.175), mats.trim, 0, 0, 0, 0, false); // and its piping
  if (type === 'staff') for (const [fx2, fz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(cached('foot', () => { const c = new THREE.CylinderGeometry(0.016, 0.02, 0.016, 6); c.translate(0, 0.008, 0); return c; }), mats.metal, fx2 * S.rBot * 0.62 * S.flat, -0.012, fz * S.rBot * 0.62);
  if (B.pattern === 'band') add(bandGeo(type, S.h * 0.8, S.h * 0.9), mats.trim);
  else if (B.pattern === 'stripes') for (let i = 0; i < 3; i++) add(bandGeo(type, 0.3 + i * 0.12, 0.33 + i * 0.12), mats.trim);
  else if (B.pattern === 'twotone') add(bandGeo(type, S.h * 0.5, S.h * 0.97), mats.trim);
  else if (B.pattern === 'tour') { add(bandGeo(type, S.h * 0.82, S.h * 0.97), mats.trim); for (let i = 0; i < 2; i++) add(bandGeo(type, S.h * (0.66 + i * 0.07), S.h * (0.69 + i * 0.07)), mats.trim); } // tour stripes (earned: Break 70)
  add(bandGeo(type, S.h * 0.965, S.h * 0.985, 18), mats.dark, 0, 0, 0, 0, false); // piping under the cuff
  add(cuffGeo(type, 18), mats.cuff);
  add(dividerGeo(type), mats.cuff);
  add(cached(`floor:${type}`, () => { const c = new THREE.CircleGeometry(S.rTop * 1.02, 16); c.rotateX(-Math.PI / 2); c.translate(0, S.h - 0.04, 0); c.scale(S.flat, 1, 1); return c; }), mats.dark, 0, 0, 0, 0, false); // dark inside the top
  // pockets: a ball pocket on the front, a long clothing pocket on the side, and more on a cart bag
  const R = y => rAt(type, y);
  const pk = (w, h, y, ang, long) => {
    const r = R(y), x = Math.cos(ang) * r * fx, z = Math.sin(ang) * r;
    add(pocketGeo(w, h, 0.03, 0.02), long ? mats.pocketLong : mats.pocket, x - Math.cos(ang) * 0.012, y, z - Math.sin(ang) * 0.012, -ang);
  };
  pk(0.13, type === 'staff' ? 0.13 : 0.2, type === 'staff' ? 0.26 : 0.3, 0, false); // the ball pocket, at the front
  pk(0.1, type === 'stand' ? 0.42 : 0.5, 0.42, Math.PI / 2, true); // the long clothing pocket, on the side
  if (type === 'cart') { pk(0.11, 0.14, 0.58, 0.78, false); pk(0.1, 0.16, 0.22, -0.55, false); pk(0.12, 0.12, 0.62, -0.8, false); } // clear of the logo at the front
  if (type === 'staff') pk(0.12, 0.16, 0.4, -1.15, false);
  // Our logo and the name. Both are curved patches of the body's skin (shellGeo, flattened with the body), a few mm
  // outside it and outside the pattern bands (4 mm), placed where no pocket, strap, handle or towel reaches:
  //   logo: the front, above the ball pocket and between the upper pockets (7 mm out; on the staff bag on its
  //         tall panel, 5 mm out)
  //   name: the -z side, the middle of the bag (7.5 mm out); on the staff bag a plate low on the front side,
  //         turned away from the ball pocket
  const patch = (w, hgt, y, out, segs, at = 0) => shellGeo(type, y - hgt / 2, y + hgt / 2, out, segs, w / (R(y) + out), at);
  const logoR = type === 'staff' ? 0.075 : 0.055, ly = type === 'staff' ? S.h * 0.62 : type === 'cart' ? S.h * 0.7 : S.h * 0.66;
  if (type === 'staff') add(patch(0.19, 0.44, S.h * 0.6, 0.005, 8), mats.trim, 0, 0, 0, 0, false); // the tall logo panel down the front
  add(patch(logoR * 2, logoR * 2, ly, type === 'staff' ? 0.008 : 0.007, 8), bagLogo(type === 'staff' ? 256 : 128, isDark(type === 'staff' ? B.trim : B.body) ? 'light' : 'dark'), 0, 0, 0, 0, false);
  if (opts.name) {
    const nm = String(opts.name).slice(0, 16);
    if (type !== 'staff') { // the side, text only: dark or light thread for the colour it sits on
      const ny = S.h * (B.pattern === 'twotone' ? 0.42 : 0.5); // below the two-tone line, on the body colour
      add(patch(type === 'stand' ? 0.16 : 0.2, 0.05, ny, 0.0075, 8, -Math.PI / 2), nameMat(nm, isDark(B.body) ? 0xf4f4f0 : 0x1d1f22), 0, 0, 0, 0, false);
    } else { // a name plate low on the front side, as tour bags have
      add(patch(0.18, 0.065, 0.22, 0.005, 8, -0.95), mats.dark, 0, 0, 0, 0, false);
      add(patch(0.16, 0.045, 0.22, 0.0085, 8, -0.95), nameMat(nm, 0xf4f4f0), 0, 0, 0, 0, false);
    }
  }
  // straps and handles
  if (type === 'stand') { // two padded shoulder straps on the back, and a hip pad
    const x = -S.rTop * fx - 0.012;
    for (const z of [-0.05, 0.05]) {
      const s = add(strapGeo([[x, 0.72, 0], [x - 0.09, 0.6, 0], [x - 0.1, 0.45, 0], [x - 0.02, 0.3, 0]], 0.045), mats.strap, 0, 0, z); void s;
    }
    add(cached('hippad', () => new THREE.BoxGeometry(0.03, 0.16, 0.12)), mats.pad, -S.rBot * fx - 0.012, 0.42, 0);
  } else if (type === 'staff') { // one wide padded strap
    const x = -S.rTop * fx - 0.012;
    add(strapGeo([[x, 0.8, 0], [x - 0.13, 0.62, 0], [x - 0.14, 0.42, 0], [x - 0.02, 0.24, 0]], 0.085, 0.016), mats.strapText); // the lettered strap
    add(cached('cuffHandle', () => { const t = new THREE.TorusGeometry(0.05, 0.011, 5, 8, Math.PI); t.rotateY(Math.PI / 2); return t; }), mats.dark, 0, S.h - 0.005, S.rTop * 1.12 + 0.004);
    // the hood, unclipped and hanging on the side from a metal clip
    add(cached('hood', () => { const c = new THREE.SphereGeometry(1, 10, 6); c.scale(0.12, 0.17, 0.05); return c; }), mats.trim, 0, S.h * 0.72, -S.rTop - 0.025);
    add(cached('hoodClip', () => new THREE.BoxGeometry(0.03, 0.07, 0.012)), mats.metal, 0, S.h * 0.9, -S.rTop - 0.008);
  } else { // the cart bag: a handle on the side, a loop for an umbrella, a carry strap
    add(cached('handle', () => { const t = new THREE.TorusGeometry(0.06, 0.012, 5, 8, Math.PI); t.rotateY(Math.PI / 2); t.rotateX(Math.PI / 2); t.rotateZ(Math.PI / 2); return t; }), mats.strap, 0, S.h * 0.66, S.rTop + 0.005);
    add(cached('umbrella', () => { const t = new THREE.TorusGeometry(0.022, 0.006, 4, 8); t.rotateX(Math.PI / 2); return t; }), mats.dark, -S.rTop * fx * 0.9, 0.18, S.rBot * 0.55);
    const x = -S.rTop * fx - 0.01;
    add(strapGeo([[x, 0.72, 0], [x - 0.07, 0.55, 0], [x - 0.02, 0.36, 0]], 0.04), mats.strap);
  }
  // a towel over the top, hanging down the side (staff and cart bags)
  if (type !== 'stand') {
    const sz = type === 'staff' ? 1 : -1, h = S.h, rt = S.rTop;
    add(strapGeo([[0, h - 0.24, sz * (R(h - 0.24) + 0.006)], [0, h - 0.03, sz * (rt * 1.14 + 0.006)], [0, h + 0.06, sz * rt * 1.02], [0, h + 0.035, sz * rt * 0.78], [0, h - 0.03, sz * rt * 0.72]], 0.13, 0.009, [1, 0, 0]), mats.towel, rt * 0.2 * S.flat, 0, 0);
  }
  // strapped on a cart: a strap round the middle
  if (opts.cart) add(bandGeo(type, S.h * 0.56, S.h * 0.6, 14), mats.dark);
  // the clubs: shafts up out of the top, heads at the right heights, covers on the woods and the putter
  const mallet = ['wing', 'fang', 'round'].includes(look.clubs && look.clubs.putter);
  for (const s of clubSpots(type, ids)) {
    const top = GRIP_IN + LEN[s.id], y0 = S.h + 0.03;
    add(shaftGeo(top - y0 + 0.02), mats.shaft, s.x, top, s.z, 0, false);
    if (isWood(s.id)) {
      const big = s.id === 'D' ? 1.1 : s.id === '3W' ? 0.95 : 0.88, i = ['D', '3W', '5W', '7W'].indexOf(s.id);
      add(coverGeo(big), i % 2 ? mats.coverB : mats.coverA, s.x, top - 0.03, s.z, Math.PI);
      add(coverBandGeo(big), i % 2 ? mats.coverA : mats.coverB, s.x, top - 0.03, s.z, Math.PI, false);
      add(cached('coverTag', () => { const b = new THREE.BoxGeometry(0.004, 0.035, 0.025); b.translate(0, 0.045, 0); return b; }), mats.towel, s.x - 0.05 * big * 1.22 - 0.002, top - 0.03, s.z, 0, false); // the tag
    } else if (s.id === 'P') add(putterCoverGeo(mallet), mats.coverB, s.x, top + 0.01, s.z, Math.PI / 2);
    else {
      const wedge = ['PW', 'SW', 'LW', 'GW', 'AW'].includes(s.id), loft = wedge ? 0.55 : 0.25 + (parseInt(s.id, 10) || 7) * 0.02;
      add(ironGeo(wedge, loft), mats.iron, s.x, top - 0.01, s.z, Math.PI / 2 + (s.z > 0 ? 0.3 : -0.3));
    }
  }
  return g;
}

// far away: a plain body, the cuff and a few blocks for the clubs (about 300 triangles)
function buildSimple(type, S, B, mats, ids) {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0) => { const o = M(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(bodyGeo(type, 8, false), mats.body);
  add(cached(`simpleBase:${type}`, () => { const c = new THREE.CylinderGeometry(rAt(type, S.h * 0.16) + 0.004, rAt(type, 0.02) + 0.004, S.h * 0.16, 8, 1, true); c.translate(0, S.h * 0.08, 0); c.scale(S.flat, 1, 1); return c; }), mats.dark);
  add(cached(`simpleCuff:${type}`, () => { const c = new THREE.CylinderGeometry(S.rTop * 1.17, S.rTop * 1.1, 0.08, 8, 1, true); c.translate(0, S.h + 0.01, 0); c.scale(S.flat, 1, 1); return c; }), mats.cuff);
  if (B.pattern === 'band' || B.pattern === 'twotone') add(cached(`simpleBand:${type}:${B.pattern}`, () => { const y0 = B.pattern === 'band' ? S.h * 0.8 : S.h * 0.5; const c = new THREE.CylinderGeometry(S.rTop * 1.02, S.rTop * 1.0, S.h * 0.9 - y0, 8, 1, true); c.translate(0, (y0 + S.h * 0.9) / 2, 0); c.scale(S.flat, 1, 1); return c; }), mats.trim);
  add(cached('simplePocket', () => new THREE.BoxGeometry(0.03, 0.22, 0.13)), mats.body, (S.rBot + 0.01) * S.flat, 0.32, 0);
  if (type !== 'cart') add(cached(`simpleStrap:${type}`, () => new THREE.BoxGeometry(0.03, 0.4, type === 'staff' ? 0.07 : 0.1)), mats.strap, -S.rTop * S.flat - 0.05, 0.52, 0);
  // the woods' covers as three blobs, the irons as one block of shafts and heads
  const spots = clubSpots(type, ids), woods = spots.filter(s => isWood(s.id)).slice(0, 4);
  woods.forEach(s => add(cached(`simpleShaft:${s.id}`, () => { const len = GRIP_IN + LEN[s.id] - S.h; const b = new THREE.BoxGeometry(0.012, len, 0.012); b.translate(0, S.h + len / 2, 0); return b; }), mats.shaft, s.x, 0, s.z));
  woods.forEach((s, i) => add(cached('simpleCover', () => { const c = new THREE.SphereGeometry(0.055, 5, 3); c.scale(1.15, 1.6, 0.95); return c; }), i % 2 ? mats.coverB : mats.coverA, s.x, GRIP_IN + LEN[s.id] + 0.06, s.z));
  add(cached(`simpleIrons:${type}`, () => { const b = new THREE.BoxGeometry(S.rTop * 0.9, 0.09, S.rTop * 1.3); b.translate(S.rTop * 0.15 * S.flat, S.h + 0.06, 0); return b; }), mats.iron);
  return g;
}
