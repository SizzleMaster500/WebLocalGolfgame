// clubModels.js: the golf clubs, as good-looking low-poly models. Every model is built once and
// shared: a golfer only holds meshes that point at the cached geometries and materials.
//
// The head's frame (as golfer.js holds it): x runs from the heel (0) to the toe, y is up from the
// sole, and the face looks towards -z (the target). The shaft comes down to the heel at the origin.
//
// Heads are 2D outlines, extruded with rounded bevels (ExtrudeGeometry), then shaped: woods get a
// domed crown, irons are sheared back to their loft so the sole stays flat. Faces carry their
// grooves and score lines as textures. Metal uses MeshStandardMaterial with an environment map made
// once from the sky (setEnvironment), so chrome actually shines.
//
// Models are looks only: every model of a club plays exactly the same (physics.js doesn't know them).
import * as THREE from 'three';

// ---------- materials ----------
let envMap = null;
const mats = new Map();
// Make the reflections once, from the sky (call when the world is ready)
export function setEnvironment(renderer, sky) {
  if (envMap || !renderer || !sky) return;
  const pm = new THREE.PMREMGenerator(renderer), sc = new THREE.Scene(), parent = sky.parent;
  sc.add(sky);
  envMap = pm.fromScene(sc, 0, 0.1, 10000).texture;
  if (parent) parent.add(sky);
  pm.dispose();
  for (const m of mats.values()) if (m.isMeshStandardMaterial) { m.envMap = envMap; m.needsUpdate = true; }
}
const std = (key, o) => {
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial(Object.assign({ envMap, envMapIntensity: 0.55 }, o)));
  return mats.get(key);
};
const lam = (key, o) => { if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial(o)); return mats.get(key); };

// Finishes for the metal (from the player's look, cosmetics.js)
export const FINISHES = {
  chrome: { name: 'Chrome', color: 0xc9ced3, metalness: 1, roughness: 0.16 },
  satin:  { name: 'Satin', color: 0xa9aeb3, metalness: 1, roughness: 0.42 },
  black:  { name: 'Black', color: 0x2b2d31, metalness: 0.85, roughness: 0.32 },
  copper: { name: 'Copper', color: 0xb87344, metalness: 1, roughness: 0.3 },
  gold:   { name: 'Gold', color: 0xd9b24a, metalness: 1, roughness: 0.22 },
  champion: { name: 'Champion gold', color: 0xffcf3a, metalness: 1, roughness: 0.08 }, // (earned: Long Putt)
};
const metal = f => { const F = FINISHES[f] || FINISHES.chrome; return std(`metal:${f}`, { color: F.color, metalness: F.metalness, roughness: F.roughness }); };
const paint = (hex, key = 'paint') => std(`${key}:${hex}`, { color: hex, metalness: 0.05, roughness: 0.4 });

// ---------- small canvas textures (made once) ----------
const texCache = new Map();
function canvasTex(key, w, h, draw, repeat) {
  if (texCache.has(key)) return texCache.get(key);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  texCache.set(key, t); return t;
}
// iron and wedge faces: milled, with 9 grooves (wedges more, and finer)
const grooveTex = (wedge, base) => canvasTex(`grooves:${wedge}:${base}`, 256, 128, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.18; for (let x = 0; x < w; x += 3) { g.fillStyle = x % 6 ? '#ffffff' : '#000000'; g.fillRect(x, 0, 1, h); } // the milling
  g.globalAlpha = 0.8; g.fillStyle = '#1b1d20';
  const n = wedge ? 12 : 9; for (let i = 0; i < n; i++) { const y = h * (0.14 + i * (0.72 / (n - 1))); g.fillRect(w * 0.16, y, w * 0.7, wedge ? 2 : 3); }
});
// The iron and wedge face, drawn onto the head's own front surface (no separate sheet): a colour map (light, so the
// metal's own colour shows; dark grooves; faint milling), a normal map so the grooves look cut in (their walls catch
// the light), and a roughness map (the grooves and milling a little rougher than the face). Raw wedges: on rust.
const GROOVE_Y = (wedge, h) => { const n = wedge ? 12 : 9, out = []; for (let i = 0; i < n; i++) out.push(Math.round(h * (0.14 + i * (0.72 / (n - 1))))); return out; };
function faceMaps(wedge, raw) {
  const W = 256, H = 128, gw = wedge ? 3 : 4, x0 = Math.round(W * 0.16), x1 = Math.round(W * 0.86);
  const map = canvasTex(`face:map:${wedge}:${raw}`, W, H, (g) => {
    if (raw) { g.fillStyle = '#9c8b7a'; g.fillRect(0, 0, W, H); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${150 + (i % 60)},${70 + (i % 30)},${30 + (i % 20)},${0.15 + (i % 5) * 0.05})`; g.beginPath(); g.arc((i * 37) % W, (i * 53) % H, 1 + (i % 6), 0, 7); g.fill(); } }
    else { g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, W, H); }
    g.globalAlpha = 0.08; for (let x = 0; x < W; x += 2) { g.fillStyle = x % 4 ? '#ffffff' : '#000000'; g.fillRect(x, 0, 1, H); } // the milling
    g.globalAlpha = 1; g.fillStyle = raw ? '#3a3026' : '#4a4d52';
    for (const y of GROOVE_Y(wedge, H)) g.fillRect(x0, y, x1 - x0, gw);
  });
  const nrm = canvasTex(`face:normal:${wedge}`, W, H, (g) => {
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 2) { g.fillStyle = x % 4 ? 'rgb(140,128,254)' : 'rgb(116,128,254)'; g.fillRect(x, 0, 1, H); } // milling: tiny ridges
    for (const y of GROOVE_Y(wedge, H)) {
      // the top wall faces down (into the groove), the bottom wall faces up; the floor is flat
      g.fillStyle = 'rgb(128,48,200)'; g.fillRect(x0, y, x1 - x0, 1);
      g.fillStyle = 'rgb(128,128,255)'; g.fillRect(x0, y + 1, x1 - x0, gw - 2);
      g.fillStyle = 'rgb(128,208,200)'; g.fillRect(x0, y + gw - 1, x1 - x0, 1);
    }
  });
  const rough = canvasTex(`face:rough:${wedge}`, W, H, (g) => {
    g.fillStyle = 'rgb(0,200,0)'; g.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 2) { g.fillStyle = x % 4 ? 'rgb(0,214,0)' : 'rgb(0,186,0)'; g.fillRect(x, 0, 1, H); }
    g.fillStyle = 'rgb(0,255,0)'; for (const y of GROOVE_Y(wedge, H)) g.fillRect(x0, y, x1 - x0, gw);
  });
  if (nrm) nrm.colorSpace = THREE.NoColorSpace; if (rough) rough.colorSpace = THREE.NoColorSpace;
  return { map, nrm, rough };
}
// the material for an iron or wedge face, matched to the head's own metal so the two read as one piece
function ironFaceMat(finish, wedge) {
  const raw = finish === 'raw', F = FINISHES[finish] || FINISHES.chrome, T = faceMaps(wedge, raw);
  return std(`iron:face:${finish}:${wedge}`, raw
    ? { map: T.map, normalMap: T.nrm, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: T.rough, metalness: 0.75, roughness: 0.6 }
    : { color: F.color, map: T.map, normalMap: T.nrm, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: T.rough, metalness: F.metalness, roughness: Math.min(1, F.roughness + 0.14) });
}
// Split an extruded face plate's caps: the front cap (facing -z) becomes group 0, with its own UVs running 0..1 over
// the outline; the back cap and the sides become group 1. Done before the loft shear, so the normals worked out
// after the shear are lofted like the rest of the head.
function frontFaceGroups(g0) {
  const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const front = [], rest = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < P.count / 3; t++) {
    a.fromBufferAttribute(P, t * 3); b.fromBufferAttribute(P, t * 3 + 1); c.fromBufferAttribute(P, t * 3 + 2);
    const nz = b.clone().sub(a).cross(c.clone().sub(a)).normalize().z;
    (nz < -0.9 && Math.abs(a.z) < 1e-6 && Math.abs(b.z) < 1e-6 && Math.abs(c.z) < 1e-6 ? front : rest).push(t);
  }
  let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
  for (const t of front) for (let k = 0; k < 3; k++) { const x = P.getX(t * 3 + k), y = P.getY(t * 3 + k); mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mny = Math.min(mny, y); mxy = Math.max(mxy, y); }
  const pos = [], nor = [], uv = [];
  const put = (t, face) => { for (let k = 0; k < 3; k++) { const i = t * 3 + k; pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); if (face) uv.push(1 - (P.getX(i) - mnx) / (mxx - mnx || 1), (P.getY(i) - mny) / (mxy - mny || 1)); else uv.push(U.getX(i), U.getY(i)); } };
  front.forEach(t => put(t, true)); rest.forEach(t => put(t, false));
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.addGroup(0, front.length * 3, 0); out.addGroup(front.length * 3, rest.length * 3, 1);
  return out;
}
// a decal that lies on a surface (a face insert, a number): drawn at exactly the same place, pulled forward in the depth test only
const decal = m => { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1; return m; };
// driver face: fine score lines across the middle
const woodFaceTex = base => canvasTex(`woodface:${base}`, 256, 128, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.22)'; for (let i = 0; i < 8; i++) g.fillRect(w * 0.2, h * (0.25 + i * 0.07), w * 0.6, 1.5);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
});
// carbon weave for the Carbon driver's crown
const carbonTex = () => canvasTex('carbon', 64, 64, (g, w, h) => {
  g.fillStyle = '#16181b'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? '#2a2e34' : '#1e2125'; g.fillRect(x, y, 8, 4); g.fillStyle = ((x + y) / 8) % 2 ? '#1e2125' : '#2a2e34'; g.fillRect(x, y + 4, 8, 4); }
}, true);
// wood grain for the Persimmon driver
const woodTex = () => canvasTex('persimmon', 128, 128, (g, w, h) => {
  g.fillStyle = '#7a3e1e'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { g.strokeStyle = `rgba(${i % 3 ? 50 : 140},${i % 3 ? 22 : 70},10,0.35)`; g.lineWidth = 1 + (i % 4); g.beginPath(); const y = i * 2.8; g.moveTo(0, y); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + i) * 3); g.stroke(); }
}, true);
// the loft number, small, on a wedge's toe
const loftTex = n => canvasTex(`loft:${n}`, 64, 32, (g, w, h) => { g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, w, h); g.fillStyle = '#1b1d20'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.fillText(String(n), w / 2, 24); });
// a raw wedge rusts a little (just a texture)
const rustTex = () => canvasTex('rust', 128, 64, (g, w, h) => {
  g.fillStyle = '#9c8b7a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${150 + (i % 60)},${70 + (i % 30)},${30 + (i % 20)},${0.15 + (i % 5) * 0.05})`; g.beginPath(); g.arc((i * 37) % w, (i * 53) % h, 1 + (i % 6), 0, 7); g.fill(); }
});

// ---------- geometry helpers ----------
const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
// A shape from points (and optional quadratic curves): pts are [x, y] or ['q', cx, cy, x, y]
function shapeOf(pts) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) { if (p[0] === 'q') s.quadraticCurveTo(p[1], p[2], p[3], p[4]); else s.lineTo(p[0], p[1]); }
  s.closePath(); return s;
}
// A top-view outline (x, back) made into a solid of height h, sole at y = 0, face towards -z
function topSolid(shape, h, bevel, opts = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: opts.segs || 4, curveSegments: opts.curve || 20 });
  g.rotateX(Math.PI / 2); g.translate(0, h - bevel, 0); // extrusion becomes the height; the outline's y becomes back (+z)
  g.computeVertexNormals();
  return g;
}
// A face outline (x, up) made into a solid of thickness t going back from the face (z = 0)
function faceSolid(shape, t, bevel, opts = {}) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0005, t - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: opts.segs || 1, curveSegments: opts.curve || 8 });
  g.translate(0, 0, bevel);
  return g;
}
// shear back by the loft: z += y * tan(loft) (the sole stays flat, the face tilts up)
function shearLoft(g, loftDeg) { const k = Math.tan(loftDeg * Math.PI / 180), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getY(i) * k); p.needsUpdate = true; g.computeVertexNormals(); return g; }
// raise the top of a solid into a dome (a wood's crown)
function dome(g, top, cx, cz, rx, rz, hgt) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < top * 0.55) continue; const dx = (p.getX(i) - cx) / rx, dz = (p.getZ(i) - cz) / rz, r = Math.min(1, dx * dx + dz * dz); p.setY(i, y + hgt * (1 - r) * ((y - top * 0.55) / (top * 0.45))); }
  p.needsUpdate = true; g.computeVertexNormals(); return g;
}
// a flat piece (a face, a decal) shaped like an outline, facing -z, with UVs 0..1.
// The outline keeps its x exactly as drawn, so it lines up with the solid it sits on (it used to be mirrored by
// rotating it half a turn, which put the grooves on the wrong end of the plate). Seen from the front +x is on the
// viewer's left, so u runs the other way round: text and grooves read the right way.
function flatPiece(shape, w, h) {
  const g = new THREE.ShapeGeometry(shape, 12); const p = g.attributes.position, uv = g.attributes.uv, nr = g.attributes.normal;
  g.computeBoundingBox(); const b = g.boundingBox, rx = b.max.x - b.min.x || 1, ry = b.max.y - b.min.y || 1;
  for (let i = 0; i < p.count; i++) { uv.setXY(i, 1 - (p.getX(i) - b.min.x) / rx, (p.getY(i) - b.min.y) / ry); nr.setXYZ(i, 0, 0, -1); }
  if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const s = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = s; } g.index.needsUpdate = true; }
  g.boundingBox = null; void w; void h; return g;
}
const rr = (x, y, w, h, r) => [[x + r, y], [x + w - r, y], ['q', x + w, y, x + w, y + r], [x + w, y + h - r], ['q', x + w, y + h, x + w - r, y + h], [x + r, y + h], ['q', x, y + h, x, y + h - r], [x, y + r], ['q', x, y, x + r, y]];
const M = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; return o; };

// ---------- woods ----------
// Driver models (and the fairway woods use the same, smaller): classic, carbon, retro
const WOOD_SIZE = { D: 1, '3W': 0.78, '5W': 0.72, '7W': 0.67 };
function woodHead(id, model, look) {
  const k = WOOD_SIZE[id] || 0.75, g = new THREE.Group();
  const retro = model === 'retro', carbon = model === 'carbon';
  const L = 0.118 * k * (retro ? 0.86 : 1), D = 0.112 * k * (retro ? 0.82 : carbon ? 0.98 : 1), H = (retro ? 0.064 : carbon ? 0.05 : 0.058) * (0.6 + 0.4 * k);
  // A smooth surface shaped from a sphere: a pear from above (more triangular for Carbon), wider at
  // the back and the toe, a flat face across the front, a domed crown and a flatter sole.
  const geo = cached(`wood:${id}:${model}`, () => {
    const tri = carbon ? 0.5 : 0, g0 = new THREE.SphereGeometry(1, 36, 20), p = g0.attributes.position, zf = -0.5 * D * 0.74;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), back = (z + 1) / 2;
      const X = x * 0.5 * L * (0.9 + 0.16 * back - tri * 0.3 * back * back) + (x > 0 ? 0.04 * L * back : 0); // the toe side fuller
      let Z = z * 0.5 * D;
      if (Z < zf) Z = zf;                                         // the face: flat (the insert lies on it)
      const Y = y > 0 ? y * H * (retro ? 0.66 : 0.62) * (1 - 0.18 * back * back) : Math.max(y, -0.72) * H * 0.5; // crown, then a flat sole
      p.setXYZ(i, X + L * 0.5, Y + 0.72 * H * 0.5, Z - zf);
    }
    g0.computeVertexNormals(); return g0;
  });
  const crownMat = retro ? std('wood:persimmon', { map: woodTex(), metalness: 0, roughness: 0.35 })
    : carbon ? std('wood:carbon', { map: carbonTex(), metalness: 0.2, roughness: 0.25 }) : std(`wood:crown:${look.crown || 0x15171a}`, { color: look.crown || 0x15171a, metalness: 0.25, roughness: 0.16 });
  g.add(M(geo, crownMat));
  // the face: a flat insert with score lines, set into the front
  const fw = L * 0.7, fh = H * 0.56; // on the flat part of the front
  const faceG = cached(`woodface:${id}:${model}`, () => flatPiece(shapeOf(rr(L * 0.15, H * 0.16, fw, fh, fh * 0.35)), fw, fh));
  const faceM = decal(retro ? std('wood:insert', { map: woodFaceTex('#c7c3b8'), metalness: 0.1, roughness: 0.4 }) : std(`wood:face:${look.finish}`, { map: woodFaceTex('#9aa0a6'), metalness: 0.9, roughness: 0.35, envMap }));
  const face = M(faceG, faceM, false); g.add(face); // on the flat front, at the same place (see decal)
  // sole plate (a coloured one on the Carbon), and the alignment mark on the crown
  const sole = cached(`woodsole:${id}`, () => { const s = topSolid(shapeOf(rr(L * 0.25, D * 0.2, L * 0.5, D * 0.5, D * 0.12)), 0.003, 0.0012, { segs: 1 }); s.translate(0, -0.0015, 0); return s; });
  g.add(M(sole, carbon ? paint(look.accent || 0xe8412c, 'sole') : metal(look.finish)));
  const mark = cached(`woodmark:${id}:${model}`, () => { const m = new THREE.BoxGeometry(0.0022, 0.0016, D * 0.1); m.translate(L * 0.5, 0, D * 0.16); return m; });
  const markM = M(mark, paint(0xf4f4f0, 'mark'), false);
  // sit the mark on the crown: find the crown height near the front-middle
  markM.position.set(0, H * 0.36 + H * (retro ? 0.66 : 0.62) * 0.93, 0); g.add(markM);
  g.userData.attach = { x: L * 0.16, y: H * 0.5, z: D * 0.3 }; // the hosel: on the heel side of the crown, a third of the way back
  return g;
}

// ---------- irons and wedges ----------
const LOFT = { '4i': 21, '5i': 24, '6i': 27, '7i': 31, '8i': 35, '9i': 40, PW: 46, SW: 56, LW: 60 };
const IRON_N = ['4i', '5i', '6i', '7i', '8i', '9i'];
function ironHead(id, model, look, wedge) {
  const g = new THREE.Group(), loft = LOFT[id] || 34;
  const step = wedge ? 1 : IRON_N.indexOf(id) / 5;               // 4 iron (0) to 9 iron (1)
  const wide = model === 'wide', blade = model === 'blade';
  const WEDGE_H = { PW: 0.045, SW: 0.041, LW: 0.037 }; // a wedge's face is tilted far back, so its height stays small (the shear would make a 60 degree head giant)
  const L = 0.074 + (wide ? 0.004 : 0), hToe = (wedge ? WEDGE_H[id] || 0.041 : 0.044 + step * 0.008) + (wide ? 0.002 : 0), hHeel = hToe * 0.55;
  const top = blade ? 0.005 : wide ? 0.009 : 0.0065;               // top line thickness (the thickness behind the top edge)
  const sole = wedge ? 0.021 : wide ? 0.024 : blade ? 0.015 : 0.019; // sole width front to back (bounce on wedges)
  const key = `${id}:${model}`;
  const outline = [[0, 0], [L * 0.9, 0], ['q', L * 1.04, 0.001, L * 1.03, hToe * 0.45], ['q', L * 1.0, hToe * 1.02, L * 0.8, hToe], [L * 0.12, hHeel], ['q', 0.004, hHeel * 0.9, 0.002, hHeel * 0.55], [0, 0]];
  // the blade: a thin plate the shape of the face
  // its front surface carries the grooves (group 0, the face material); the rest is plain metal
  const plate = cached(`iron:plate:${key}`, () => shearLoft(frontFaceGroups(faceSolid(shapeOf(outline), top, 0.0009)), loft));
  const finish = wedge && look.wedgeFinish === 'raw' ? 'raw' : look.finish;
  const metalM = finish === 'raw' ? std('wedge:raw', { map: rustTex(), metalness: 0.75, roughness: 0.5 }) : metal(finish);
  g.add(M(plate, [ironFaceMat(finish, wedge), metalM]));
  // the back: a sole bar (bounce on wedges), and a muscle, a cavity rim or a deep cavity depending on the model
  const back = cached(`iron:back:${key}`, () => {
    const parts = [];
    const soleBar = faceSolid(shapeOf(rr(0.003, 0, L * 0.94, hToe * (wide ? 0.36 : 0.28), 0.005)), sole, 0.003); parts.push(soleBar);
    if (blade) parts.push(faceSolid(shapeOf(rr(L * 0.1, hToe * 0.26, L * 0.8, hToe * 0.3, 0.008)), 0.01, 0.003)); // the muscle
    else { // a cavity: a rim round the edge of the back
      const rim = new THREE.Shape(); outline.forEach((p, i) => { if (p[0] === 'q') rim.quadraticCurveTo(p[1], p[2], p[3], p[4]); else if (i) rim.lineTo(p[0], p[1]); else rim.moveTo(p[0], p[1]); });
      // the opening follows the sloping top line, leaving an even rim, so it never pokes out above the heel
      const topY = x => hHeel + Math.min(1, Math.max(0, (x - L * 0.12) / (L * 0.68))) * (hToe - hHeel), m = hToe * (wide ? 0.16 : 0.12), y0 = hToe * (wide ? 0.38 : 0.32);
      const hole = new THREE.Path(); hole.moveTo(L * 0.18, y0); hole.lineTo(L * 0.86, y0); hole.lineTo(L * 0.86, topY(L * 0.86) - m); hole.lineTo(L * 0.18, topY(L * 0.18) - m); hole.lineTo(L * 0.18, y0); rim.holes.push(hole);
      parts.push(faceSolid(rim, wide ? 0.012 : 0.008, 0.0015));
    }
    for (const p of parts) p.translate(0, 0, top - 0.0004);
    const merged = mergeList(parts); return shearLoft(merged, loft);
  });
  g.add(M(back, metalM));
  // a badge in the cavity (Cavity Back), and the loft number on a wedge's toe
  if (model === 'cavity' && !wedge) {
    const badge = cached(`iron:badge:${id}`, () => shearLoft(faceSolid(shapeOf(rr(L * 0.3, hToe * 0.42, L * 0.4, hToe * 0.18, 0.004)), 0.0012, 0.0004), loft));
    const b = M(badge, paint(look.accent || 0xe8412c, 'badge'), false); b.position.z = top + 0.0035; g.add(b);
  }
  if (wedge) {
    // on the face near the toe, tilted back with the loft
    // it lies exactly on the lofted face (z = y tan(loft)), drawn as a decal so it never floats or flickers
    const n = loft, num = cached('iron:loftnum', () => { const q = new THREE.PlaneGeometry(0.013, 0.0065); q.rotateY(Math.PI); return q; });
    const y = hToe * 0.72, hold = new THREE.Group(); hold.position.set(L * 0.8, y, y * Math.tan(loft * Math.PI / 180)); hold.rotation.x = loft * Math.PI / 180;
    hold.add(new THREE.Mesh(num, decal(lam(`loft:${n}`, { map: loftTex(n), transparent: true, depthWrite: false })))); g.add(hold);
  }
  // where the shaft joins: the top of the heel, behind the face by the loft (see golfer.js setClub)
  { const ay = hHeel * 0.85; g.userData.attach = { x: 0.016, y: ay, z: top * 0.5 + ay * Math.tan(loft * Math.PI / 180) }; }
  return g;
}
function mergeList(list) {
  // merge extruded parts (same attributes) into one geometry
  const total = list.reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count), 0); void total;
  const out = new THREE.BufferGeometry(), pos = [], nor = [], uv = [];
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

// ---------- putters ----------
// blade, blade-flow, wing, fang, round (see cosmetics.js for names)
function putterHead(model, look) {
  const g = new THREE.Group(), fin = look.putterFinish || look.finish;
  const H = model === 'blade' || model === 'blade-flow' ? 0.022 : 0.024;
  const shapes = {
    blade: [[0.002, 0], [0.108, 0], [0.11, 0.004], [0.11, 0.024], ['q', 0.11, 0.03, 0.1, 0.03], [0.072, 0.03], [0.07, 0.016], [0.04, 0.016], [0.038, 0.03], [0.012, 0.03], ['q', 0.002, 0.03, 0.002, 0.024], [0.002, 0]],
    'blade-flow': [[0.002, 0], [0.104, 0], ['q', 0.112, 0.002, 0.108, 0.016], ['q', 0.098, 0.03, 0.056, 0.031], ['q', 0.014, 0.03, 0.004, 0.016], ['q', 0.0, 0.004, 0.002, 0]],
    wing: [[0.004, 0], [0.104, 0], ['q', 0.112, 0.002, 0.11, 0.012], [0.1, 0.08], ['q', 0.096, 0.088, 0.088, 0.086], [0.07, 0.04], [0.038, 0.04], [0.02, 0.086], ['q', 0.012, 0.088, 0.008, 0.08], [0.0, 0.012], ['q', -0.002, 0.002, 0.004, 0]],
    fang: [[0.004, 0], [0.104, 0], ['q', 0.11, 0.002, 0.108, 0.01], [0.104, 0.082], ['q', 0.1, 0.09, 0.09, 0.088], [0.078, 0.084], [0.074, 0.03], [0.034, 0.03], [0.03, 0.084], [0.018, 0.088], ['q', 0.008, 0.09, 0.006, 0.082], [0.002, 0.01], ['q', 0.0, 0.002, 0.004, 0]],
    round: [[0.006, 0], [0.104, 0], ['q', 0.112, 0.004, 0.108, 0.026], ['q', 0.096, 0.07, 0.055, 0.072], ['q', 0.014, 0.07, 0.002, 0.026], ['q', -0.002, 0.004, 0.006, 0]],
  };
  const pts = shapes[model] || shapes.blade;
  const geo = cached(`putter:${model}`, () => topSolid(shapeOf(pts), H, 0.0025, { segs: 3, curve: 16 }));
  g.add(M(geo, metal(fin)));
  // the face: a milled insert across the front
  const faceG = cached(`putter:face:${model}`, () => flatPiece(shapeOf(rr(0.008, 0.003, 0.094, H - 0.006, 0.003)), 0.094, H - 0.006));
  const face = M(faceG, decal(std(`putter:face:${fin}`, { map: grooveTex(true, fin === 'black' ? '#2e3034' : '#a7acb2'), metalness: 0.8, roughness: 0.45, envMap })), false);
  face.position.z = -0.0025 * 0.9; g.add(face); // on the flat front wall (the bevel pushes the wall out by bevelSize)
  // sight lines on top (white paint): one line, a dot, a long line with wing marks, or two lines
  const white = paint(0xf6f6f2, 'sight'), lines = [];
  if (model === 'blade') lines.push([0.055, 0.015, 0.0016, 0.012]);
  if (model === 'blade-flow') lines.push([0.055, 0.012, 0.004, 0.004]);
  if (model === 'wing') lines.push([0.055, 0.02, 0.0018, 0.038], [0.018, 0.062, 0.0014, 0.02], [0.092, 0.062, 0.0014, 0.02]);
  if (model === 'fang') lines.push([0.046, 0.018, 0.0016, 0.03], [0.064, 0.018, 0.0016, 0.03]);
  if (model === 'round') lines.push([0.055, 0.03, 0.0018, 0.036]);
  for (const [x, z, w, d] of lines) { const lg = cached(`sight:${w}:${d}`, () => new THREE.BoxGeometry(w, 0.0006, d)); const l = M(lg, white, false); l.position.set(x, H + 0.0004, z); g.add(l); }
  // the neck: a plumber's neck (L shape), a short slant, or a centre shaft (straight up from the middle)
  const neckM = metal(fin);
  if (model === 'round') { // centre-shafted look: the neck runs from the shaft to the middle of the head
    const n = M(cached('neck:centre', () => { const a = new THREE.Vector3(0, 0.002, 0.012), b = new THREE.Vector3(0.05, H, 0.02), d = b.clone().sub(a); const c = new THREE.CylinderGeometry(0.0042, 0.0046, d.length(), 10); c.translate(0, d.length() / 2, 0); c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); c.translate(a.x, a.y, a.z); return c; }), neckM); g.add(n);
  } else if (model === 'blade-flow' || model === 'fang') { const n = M(cached('neck:slant', () => { const c = new THREE.CylinderGeometry(0.0045, 0.005, 0.03, 10); c.rotateZ(0.45); c.translate(0.008, H + 0.012, 0.008); return c; }), neckM); g.add(n); }
  else { const n = M(cached('neck:plumber', () => mergeList([(() => { const c = new THREE.CylinderGeometry(0.0045, 0.0045, 0.016, 10); c.translate(0.012, H + 0.008, 0.006); return c; })(), (() => { const c = new THREE.CylinderGeometry(0.004, 0.004, 0.014, 10); c.rotateZ(Math.PI / 2); c.translate(0.006, H + 0.016, 0.006); return c; })()])), neckM); g.add(n); }
  // where the shaft joins: the top of the neck (the middle of the head on the centre-shafted one)
  g.userData.attach = model === 'round' ? { x: 0.05, y: H, z: 0.02 } : model === 'blade-flow' || model === 'fang' ? { x: 0.012, y: H + 0.022, z: 0.01 } : { x: 0.012, y: H + 0.02, z: 0.006 };
  return g;
}

// ---------- shafts and grips ----------
// Built for a club length; the club group's origin is the top of the grip, the shaft runs down -y.
export function shaftAndGrip(len, look, tip = 0) { // tip: how far the shaft's lower end is raised above the head's origin
  const g = new THREE.Group(), graphite = look.shaftKind && look.shaftKind !== 'steel';
  const shaftLen = len - 0.27 - tip;
  const sg = cached(`shaft:${len.toFixed(2)}:${tip.toFixed(3)}`, () => { const c = new THREE.CylinderGeometry(0.0062, 0.0043, shaftLen, 12, 1); c.translate(0, -(0.27 + shaftLen / 2), 0); return c; });
  const shaftM = graphite ? std(`graphite:${look.shaftColor || 0x1b1d20}`, { color: look.shaftColor || 0x1b1d20, metalness: 0.2, roughness: 0.42 }) : std('steel', { color: 0xdfe3e7, metalness: 1, roughness: 0.16 });
  g.add(M(sg, shaftM));
  if (!graphite) { // the steps on a steel shaft
    const ring = cached('shaftstep', () => new THREE.CylinderGeometry(0.0066, 0.0066, 0.004, 12));
    for (const f of [0.3, 0.42, 0.53]) { const r = M(ring, shaftM, false); r.position.y = -(0.27 + shaftLen * f); r.scale.setScalar(1 - f * 0.35); g.add(r); }
  } else { // a coloured band near the grip
    const band = M(cached('shaftband', () => new THREE.CylinderGeometry(0.0064, 0.0064, 0.03, 12)), paint(look.accent || 0xe8412c, 'band'), false); band.position.y = -0.33; g.add(band);
  }
  // the grip: tapering, with an end cap and a coloured band
  const gripG = cached('grip', () => { const c = new THREE.CylinderGeometry(0.0128, 0.0098, 0.27, 14, 1); c.translate(0, -0.135, 0); return c; });
  const gripM = std(`grip:${look.grip}`, { color: look.grip, metalness: 0, roughness: 0.85 });
  g.add(M(gripG, gripM));
  const cap = M(cached('gripcap', () => { const c = new THREE.CylinderGeometry(0.0118, 0.0128, 0.006, 14); c.translate(0, -0.002, 0); return c; }), std('gripcap', { color: 0x1a1b1e, roughness: 0.7 }), false); g.add(cap);
  const band = M(cached('gripband', () => new THREE.CylinderGeometry(0.0124, 0.0124, 0.012, 14)), paint(look.gripBand || 0xffffff, 'gripband'), false); band.position.y = -0.05; g.add(band);
  // the ferrule (black) just above the head; irons and wedges also show a hosel coming out of the heel
  const fer = M(cached('ferrule', () => new THREE.CylinderGeometry(0.0062, 0.0068, 0.018, 12)), std('ferrule', { color: 0x15161a, roughness: 0.4 }), false); fer.position.y = -(len - tip - 0.06); g.add(fer);
  return g;
}
export function hosel(kind, look) {
  const m = new THREE.Mesh(cached(`hosel:${kind}`, () => { const c = new THREE.CylinderGeometry(0.0068, kind === 'wood' ? 0.008 : 0.0075, kind === 'wood' ? 0.045 : 0.058, 12); c.translate(0, kind === 'wood' ? 0.024 : 0.03, 0); return c; }), kind === 'wood' ? std('woodhosel', { color: 0x1a1b1e, metalness: 0.5, roughness: 0.3 }) : metal(look.finish));
  m.castShadow = true; return m;
}

// ---------- the head for a club ----------
// club: { id, kind } (physics.js). look: the resolved look's club part (cosmetics.js resolveLook().clubs).
export function clubHead(club, look0) {
  const fin = club.kind === 'wood' ? look0.finishWoods : club.kind === 'putter' ? look0.finishPutter : look0.finishIrons;
  const look = Object.assign({}, look0, { finish: fin || 'chrome' });
  if (club.kind === 'wood') return woodHead(club.id, look.driver || 'classic', look);
  if (club.kind === 'putter') return putterHead(look.putter || 'blade', look);
  const wedge = club.kind === 'wedge';
  return ironHead(club.id, wedge && look.wedgeModel === 'tour' ? 'blade' : (look.iron || 'cavity'), Object.assign({}, look, wedge && look.wedgeModel === 'tour' ? { wedgeFinish: 'raw' } : {}), wedge);
}
export const envReady = () => !!envMap;
