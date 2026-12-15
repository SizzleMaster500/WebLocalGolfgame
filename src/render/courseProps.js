// courseProps.js: everything on a hole that isn't ground or trees: water, the flag and cup, tee
// markers and the hole sign, the cart path (with bridges), white out-of-bounds stakes, the
// clubhouse with its putting green, and a bench by the tee.
import * as THREE from 'three';
import { logoMaterial } from './logo.js';
import { mulberry32 } from '../physics.js';
import { Flag } from './rangeProps.js';
import { signTexture } from './textures.js';
import { TEE_COLORS } from '../course/holes.js';
import { CUP_R } from '../physics.js';

const lam = (color, o = {}) => new THREE.MeshLambertMaterial(Object.assign({ color }, o));
function box(w, h, d, m, x, y, z) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }

// ---------- water ----------
let waterNormal = null;
function waterNormalMap() { // a tileable ripple normal map made in code
  if (waterNormal) return waterNormal;
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), rnd = mulberry32(31);
  const waves = Array.from({ length: 7 }, () => ({ kx: Math.round((rnd() - 0.5) * 8), ky: Math.round((rnd() - 0.5) * 8) || 1, ph: rnd() * 6.28, a: 0.4 + rnd() * 0.6 }));
  const hgt = (x, y) => waves.reduce((s, w) => s + w.a * Math.sin((w.kx * x + w.ky * y) / S * Math.PI * 2 + w.ph), 0);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = hgt(x + 1, y) - hgt(x - 1, y), dy = hgt(x, y + 1) - hgt(x, y - 1), l = Math.hypot(dx * 0.35, dy * 0.35, 1), i = (y * S + x) * 4;
    img.data[i] = (-dx * 0.35 / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy * 0.35 / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  waterNormal = new THREE.CanvasTexture(c); waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping; waterNormal.repeat.set(1 / 9, 1 / 9);
  waterNormal.userData.keep = true;
  return waterNormal;
}
function waterMaterial() {
  return new THREE.MeshPhongMaterial({ color: 0x2f86a8, specular: 0xbfe6ff, shininess: 70, transparent: true, opacity: 0.88, normalMap: waterNormalMap(), normalScale: new THREE.Vector2(0.5, 0.5), depthWrite: false });
}
// water planes use world x/z as texture coordinates, so the ripples line up and tile
function worldUV(geo) {
  const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
function buildWater(group, world) {
  const mat = waterMaterial();
  for (const w of world.ponds) {
    const rx = (w.rx ?? w.r) + 2, rz = (w.rz ?? w.r) + 2, shape = new THREE.Shape();
    shape.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);
    const geo = new THREE.ShapeGeometry(shape, 48).rotateX(-Math.PI / 2);
    geo.rotateY(-(w.rot || 0)); geo.translate(w.x, w.level, w.z);
    const m = new THREE.Mesh(worldUV(geo), mat); m.receiveShadow = true; m.renderOrder = 2; group.add(m);
  }
  for (const c of world.creeks) { // a ribbon following the creek, stepping down with it
    const pos = [], idx = [];
    const pts = []; for (let i = 0; i < c.pts.length - 1; i++) for (let k = 0; k < 8; k++) { const t = k / 8, a = c.pts[i], b = c.pts[i + 1]; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, c.levels[i] + (c.levels[i + 1] - c.levels[i]) * t]); }
    const e = c.pts[c.pts.length - 1]; pts.push([e[0], e[1], c.levels[c.levels.length - 1]]);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, hw = c.w / 2 + 1.2;
      pos.push(pts[i][0] + nx * hw, pts[i][2], pts[i][1] + nz * hw, pts[i][0] - nx * hw, pts[i][2], pts[i][1] - nz * hw);
      if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(worldUV(geo), mat); m.renderOrder = 2; group.add(m);
  }
  return mat;
}

// ---------- cart path ----------
let pathTex = null;
function pathTexture() { // concrete with a fine grain, darker edging, and an expansion joint every 3 m
  if (pathTex) return pathTex;
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), rnd = mulberry32(17);
  g.fillStyle = '#c9c2b2'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 6000; i++) { const v = 150 + rnd() * 70 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 14},0.35)`; g.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(90,80,60,0.08)'; g.beginPath(); g.arc(rnd() * W, rnd() * H, 4 + rnd() * 14, 0, 7); g.fill(); } // stains
  g.fillStyle = 'rgba(70,64,52,0.55)'; g.fillRect(0, 0, W, 2); g.fillRect(0, H / 2, W, 2); // joints (two per tile)
  const edge = g.createLinearGradient(0, 0, W, 0);
  edge.addColorStop(0, 'rgba(90,84,70,0.9)'); edge.addColorStop(0.07, 'rgba(120,112,96,0.5)'); edge.addColorStop(0.12, 'rgba(0,0,0,0)');
  edge.addColorStop(0.88, 'rgba(0,0,0,0)'); edge.addColorStop(0.93, 'rgba(120,112,96,0.5)'); edge.addColorStop(1, 'rgba(90,84,70,0.9)');
  g.fillStyle = edge; g.fillRect(0, 0, W, H);
  pathTex = new THREE.CanvasTexture(c); pathTex.colorSpace = THREE.SRGBColorSpace; pathTex.wrapS = THREE.ClampToEdgeWrapping; pathTex.wrapT = THREE.RepeatWrapping;
  pathTex.anisotropy = 8; pathTex.userData.keep = true;
  return pathTex;
}
function buildCartPath(group, world) {
  const P = world.cartLine; if (!P || P.length < 2) return;
  const pos = [], uv = [], idx = [], hw = 1.3, across = [-1, -0.5, 0, 0.5, 1], na = across.length;
  const bridges = [];
  let run = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
    const p = P[i], w = world.waterAt(p.x, p.z);
    if (i > 0) run += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
    if (w) bridges.push({ x: p.x, z: p.z, y: w.level + 0.55, nx, nz });
    for (const k of across) {
      const x = p.x + nx * hw * k, z = p.z + nz * hw * k;
      // hug the ground (a few millimetres up, so the ball still sits on top), or run flat over a bridge
      const y = w ? w.level + 0.55 : Math.max(world.height(x, z), world.meshHeight ? world.meshHeight(x, z) : -1e9) + 0.012;
      pos.push(x, y, z); uv.push((k + 1) / 2, run / 3);
    }
    if (i < P.length - 1) for (let k = 0; k < na - 1; k++) { const q = i * na + k; idx.push(q, q + na, q + 1, q + 1, q + na, q + na + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, lam(0xffffff, { map: pathTexture(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.receiveShadow = true; group.add(m);
  // wooden bridges where the path crosses water: deck boards, posts and rails
  const wood = lam(0x8a5d36), deck = lam(0x9b6b40);
  for (let i = 0; i < bridges.length; i++) {
    const b = bridges[i];
    const board = box(2.9, 0.08, 0.32, deck, b.x, b.y - 0.03, b.z); board.rotation.y = Math.atan2(b.nx, b.nz) + Math.PI / 2; group.add(board);
    if (i % 2 === 0) for (const s of [-1, 1]) group.add(box(0.09, 0.95, 0.09, wood, b.x + b.nx * 1.45 * s, b.y + 0.45, b.z + b.nz * 1.45 * s));
  }
  for (const s of [-1, 1]) for (let i = 0; i < bridges.length - 1; i++) {
    const a = bridges[i], b = bridges[i + 1]; if (Math.hypot(a.x - b.x, a.z - b.z) > 3) continue;
    const A = new THREE.Vector3(a.x + a.nx * 1.45 * s, a.y + 0.88, a.z + a.nz * 1.45 * s), B = new THREE.Vector3(b.x + b.nx * 1.45 * s, b.y + 0.88, b.z + b.nz * 1.45 * s);
    const d = B.clone().sub(A), rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, d.length()), wood);
    rail.position.copy(A).addScaledVector(d, 0.5); rail.lookAt(B); group.add(rail);
  }
}

// ---------- clubhouse ----------
function buildClubhouse(group, world) {
  const c = world.clubhouse; if (!c) return;
  const g = new THREE.Group(); g.position.set(c.x, c.y, c.z); g.rotation.y = c.yaw;
  const coast = world.theme === 'coastal'; // the coast: a modern, low clubhouse with dark grey slate roofs, a pool, palms, a car park and covered range bays
  const wall = lam(coast ? 0xf6f3ec : 0xefe6d2), roof = lam(coast ? 0x4a4f56 : 0x7a2e24), trim = lam(0xffffff), glass = lam(0x9ec9e0, { emissive: 0x1d3442 }), wood = lam(0x8a5d36);
  g.add(box(22, 5, 12, wall, 0, 2.5, 0));
  g.add(box(12, 3.8, 9, wall, 12, 1.9, 2));
  // pitched roofs: a triangle pushed out along the length of each wing
  const gable = (w, d, h, x, y, z) => {
    const sh = new THREE.Shape(); sh.moveTo(-d / 2 - 0.4, 0); sh.lineTo(d / 2 + 0.4, 0); sh.lineTo(0, h); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: w + 0.8, bevelEnabled: false }).translate(0, 0, -(w + 0.8) / 2).rotateY(Math.PI / 2);
    const r = new THREE.Mesh(geo, roof); r.position.set(x, y, z); r.castShadow = true; g.add(r);
  };
  if (coast) { gable(22, 12, 1.6, 0, 5, 0); gable(12, 9, 1.2, 12, 3.8, 2); } else { gable(22, 12, 3.2, 0, 5, 0); gable(12, 9, 2.4, 12, 3.8, 2); } // (the coast: low-pitched roofs)
  for (let i = -3; i <= 3; i++) g.add(box(1.6, 1.8, 0.12, glass, i * 3, 2.6, -6.05));
  g.add(box(3, 3.2, 0.15, wood, 0, 1.6, -6.1));
  g.add(box(24, 0.25, 4, trim, 0, 0.12, -8));                 // terrace
  for (let i = -2; i <= 2; i++) { // tables and parasols
    const x = i * 4.2;
    g.add(box(1.2, 0.08, 1.2, trim, x, 0.95, -8.5)); g.add(box(0.1, 0.9, 0.1, trim, x, 0.5, -8.5));
    const para = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.6, 8), lam(i % 2 ? 0x1f7a3a : 0xffffff)); para.position.set(x, 2.6, -8.5); para.castShadow = true; g.add(para);
    g.add(box(0.05, 2.4, 0.05, trim, x, 1.4, -8.5));
  }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ map: signTexture(['FAIRWAY FRIENDS'], { w: 512, h: 96, bg: '#1d5a35', fg: '#ffffff', borderColor: '#f4f7f2' }) }));
  sign.position.set(0, 4.2, -6.12); sign.rotation.y = Math.PI; g.add(sign);
  // our logo either side of the name
  for (const sx of [-3.9, 3.9]) { const lg = new THREE.Mesh(new THREE.CircleGeometry(0.75, 32), logoMaterial(256, 'dark')); lg.position.set(sx, 4.2, -6.13); lg.rotation.y = Math.PI; g.add(lg); }
  if (coast) {
    // the pool beside the terrace, loungers round it
    const pool = new THREE.Mesh(new THREE.BoxGeometry(12, 0.1, 6), new THREE.MeshPhongMaterial({ color: 0x3fc6d8, shininess: 90, specular: 0xbfefff })); pool.position.set(20, 0.06, -9); g.add(pool);
    g.add(box(13, 0.12, 7, trim, 20, 0.02, -9));
    for (let i = 0; i < 4; i++) g.add(box(0.7, 0.25, 1.9, trim, 15 + i * 3.2, 0.2, -13.5));
    // the car park, with a few cars
    g.add(box(30, 0.05, 14, lam(0x9a9a96), -6, 0.03, 16));
    const carCols = [0xf4f4f0, 0x2a2d33, 0xc0c4c8, 0x8a1c1c, 0x1d3557, 0xf4f4f0];
    carCols.forEach((col, i) => { const x = -18 + i * 4.6, m = lam(col); g.add(box(1.9, 0.75, 4.2, m, x, 0.55, 16)); g.add(box(1.7, 0.55, 2.2, m, x, 1.15, 15.8)); });
    // the driving range's covered bays, a long low roof on posts, beside the clubhouse
    g.add(box(40, 0.25, 6, roof, -36, 3.2, -2)); for (let i = 0; i <= 8; i++) g.add(box(0.2, 3.1, 0.2, trim, -56 + i * 5, 1.55, -4.8));
    for (let i = 0; i < 8; i++) g.add(box(1.6, 0.05, 1.6, lam(0x3c8a3a), -53.5 + i * 5, 0.05, -3));
  }
  const pole = box(0.12, 9, 0.12, trim, -13, 4.5, -9); g.add(pole);
  const flag = new Flag(0x1f7a3a, 9); flag.group.position.set(-13, 0, -9); g.add(flag.group);
  group.add(g);
  if (!coast) return flag;
  // on the coast a second pole beside ours: the national flag (red, a white crescent and star)
  g.add(box(0.12, 9, 0.12, trim, -16, 4.5, -9));
  const nat = new Flag(0xffffff, 9, { size: 1.6, map: nationalFlag() }); nat.group.position.set(-16, 0, -9); g.add(nat.group);
  return [flag, nat];
}
let natTex = null;
function nationalFlag() {
  if (natTex) return natTex;
  const c = document.createElement('canvas'); c.width = 150; c.height = 100; const x = c.getContext('2d');
  x.fillStyle = '#e30a17'; x.fillRect(0, 0, 150, 100);
  x.fillStyle = '#ffffff'; x.beginPath(); x.arc(56, 50, 25, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#e30a17'; x.beginPath(); x.arc(62.5, 50, 20, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#ffffff'; x.beginPath();
  for (let i = 0; i < 10; i++) { const a = Math.PI + i * Math.PI / 5, r = i % 2 ? 5 : 12.5; x.lineTo(84 + Math.cos(a) * r, 50 + Math.sin(a) * r); }
  x.fill();
  natTex = new THREE.CanvasTexture(c); natTex.colorSpace = THREE.SRGBColorSpace; return natTex;
}

// ---------- the hole's flag, the cup and the tee area ----------
// The cup, as a real hole: the green has a round opening cut in it (terrainMesh.js), and under it
// sits an open cylinder seen from the inside: a white plastic liner at the top, then soil getting
// darker towards the bottom, a dark bottom disc, and the flagstick standing down in the hole.
export const CUP_DEPTH = 0.1;
let cupTex = null;
function cupWallTexture() {
  if (cupTex) return cupTex;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const g = c.getContext('2d'), grd = g.createLinearGradient(0, 64, 0, 0); // v = 0 bottom, 1 top
  grd.addColorStop(0, '#120c07'); grd.addColorStop(0.55, '#3a2a1b'); grd.addColorStop(0.72, '#4b3622');
  grd.addColorStop(0.74, '#dcdcd4'); grd.addColorStop(0.97, '#f4f4ee'); grd.addColorStop(1, '#ffffff');
  g.fillStyle = grd; g.fillRect(0, 0, 4, 64);
  cupTex = new THREE.CanvasTexture(c); cupTex.colorSpace = THREE.SRGBColorSpace; cupTex.userData.keep = true;
  return cupTex;
}

export class HoleFlag {
  constructor(group) {
    this.flag = new Flag(0xffd23f, 2.3 + CUP_DEPTH); group.add(this.flag.group);
    this.flag.group.traverse(o => { if (o.isMesh) o.castShadow = true; }); // the flagstick's shadow falls on the green
    this.cup = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R, CUP_R, CUP_DEPTH, 28, 1, true), new THREE.MeshBasicMaterial({ map: cupWallTexture(), side: THREE.BackSide }));
    wall.position.y = -CUP_DEPTH / 2; this.cup.add(wall);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(CUP_R, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0805 }));
    bottom.position.y = -CUP_DEPTH; this.cup.add(bottom);
    // the top of the liner, a few millimetres below the grass: the bright rim you see from afar
    const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R * 0.9, CUP_R * 0.995, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    rim.position.y = -0.006; this.cup.add(rim);
    group.add(this.cup);
    this.rim = rim; this.pulled = false;
  }
  place(world) {
    const x = world.cupX, z = world.cupZ, h = (a, b) => Math.max(world.height(a, b), world.meshHeight ? world.meshHeight(a, b) : -1e9);
    const y = h(x, z);
    this.y = y;
    this.flag.group.position.set(x, y - CUP_DEPTH, z); this.cup.position.set(x, y, z);
  }
  // the flag is taken out while putting from close range
  setPulled(on) { this.pulled = on; this.flag.group.visible = !on; }
}

// Tee markers: small blocks (about 25 cm) with a gold FF on each side, standing beside the hitting area and a little
// ahead of the ball, so the camera behind the ball never has one in its face. Any marker within 2 m of the camera
// fades out (see fadeTeeMarkers, called every frame).
const TEE_FG = { championship: '#f2c94c', back: '#f2c94c', middle: '#0b1830', forward: '#ffffff' };
function teeMarkerMats(name) {
  const col = '#' + TEE_COLORS[name].toString(16).padStart(6, '0');
  const tex = signTexture(['FF'], { w: 64, h: 64, bg: col, fg: TEE_FG[name] || '#f2c94c', borderColor: TEE_FG[name] || '#f2c94c', size: 34 });
  const side = new THREE.MeshLambertMaterial({ map: tex, transparent: true });
  const plain = new THREE.MeshLambertMaterial({ color: TEE_COLORS[name], transparent: true });
  return [side, side, plain, plain, side, side]; // +x -x top bottom +z -z
}
function buildTees(group, world) {
  const marker = new THREE.BoxGeometry(0.24, 0.2, 0.24), markers = [];
  for (const t of Object.values(world.tees)) {
    if (t.name === 'championship' && world.def.noChamp) continue; // a course without championship tees
    const mats = teeMarkerMats(t.name), c = Math.cos(t.yaw), s = Math.sin(t.yaw);
    for (const side of [-1, 1]) {
      const x = t.x + c * 3.2 * side + s * 0.8, z = t.z + s * 3.2 * side - c * 0.8;
      const o = new THREE.Mesh(marker, mats); o.position.set(x, world.height(x, z) + 0.1, z); o.rotation.y = -t.yaw;
      o.castShadow = true; group.add(o); markers.push(o);
    }
  }
  // hole sign and a bench beside the middle tee
  const t = world.tees.middle, c = Math.cos(t.yaw), s = Math.sin(t.yaw), side = -(world.def.cart || 1);
  const sx = t.x + c * 7 * side, sz = t.z + s * 7 * side, sy = world.height(sx, sz);
  const def = world.def;
  const tex = signTexture([`HOLE ${def.n}`, `PAR ${def.par}`], { w: 256, h: 256, bg: '#1d5a35', fg: '#ffffff', borderColor: '#f4f7f2' });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex }));
  board.position.set(sx, sy + 1.35, sz); board.rotation.y = -t.yaw + Math.PI * 0; group.add(board);
  const back = board.clone(); back.rotation.y = -t.yaw + Math.PI; back.position.addScaledVector(new THREE.Vector3(Math.sin(t.yaw), 0, -Math.cos(t.yaw)), 0.03); group.add(back);
  group.add(box(0.08, 1.3, 0.08, lam(0x5a3d24), sx, sy + 0.65, sz));
  const bx = sx + Math.sin(t.yaw) * 3, bz = sz - Math.cos(t.yaw) * 3, by = world.height(bx, bz);
  const bench = new THREE.Group(); bench.position.set(bx, by, bz); bench.rotation.y = -t.yaw + Math.PI / 2;
  const wood = lam(0x8a5d36);
  bench.add(box(1.6, 0.07, 0.45, wood, 0, 0.45, 0)); bench.add(box(1.6, 0.35, 0.06, wood, 0, 0.72, 0.2));
  for (const x of [-0.7, 0.7]) bench.add(box(0.07, 0.45, 0.4, lam(0x2b2f33), x, 0.22, 0));
  group.add(bench);
  return markers;
}

// hide a marker the camera is right next to (fully gone within 1 m, fading from 2 m)
function fadeTeeMarkers(markers, camera) {
  if (!camera) return;
  const p = camera.position;
  for (const o of markers) {
    const d = Math.hypot(o.position.x - p.x, o.position.y - p.y, o.position.z - p.z), a = Math.min(1, Math.max(0, d - 1));
    o.visible = a > 0.02;
    for (const m of o.material) m.opacity = a;
  }
}

function buildStakes(group, world) {
  if (!world.obStakes.length) return;
  const geo = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), m = lam(0xffffff);
  for (const s of world.obStakes) { const o = new THREE.Mesh(geo, m); o.position.set(s.x, s.y + 0.5, s.z); o.castShadow = true; group.add(o); }
}

function buildPuttingGreenFlags(group, world, flags) {
  const pg = world.puttingGreen; if (!pg) return;
  for (const [dx, dz] of pg.flags) {
    const f = new Flag(0xe8412c, 1.0); const x = pg.x + dx, z = pg.z + dz;
    f.group.position.set(x, world.height(x, z), z); f.group.scale.setScalar(0.8); group.add(f.group); flags.push(f);
  }
}

export function buildCourseProps(scene, world) {
  const group = new THREE.Group();
  const flags = [];
  const waterMat = buildWater(group, world);
  buildCartPath(group, world);
  const teeMarkers = buildTees(group, world);
  buildStakes(group, world);
  const clubFlag = buildClubhouse(group, world); if (clubFlag) flags.push(...[].concat(clubFlag));
  buildPuttingGreenFlags(group, world, flags);
  const hole = new HoleFlag(group); hole.place(world);
  scene.add(group);
  return {
    group, hole, flags,
    update(dt, time, wind, camera) {
      hole.flag.update(time, wind);
      fadeTeeMarkers(teeMarkers, camera);
      for (const f of flags) f.update(time, wind);
      if (waterMat.normalMap) waterMat.normalMap.offset.set(time * 0.004, time * 0.0025);
    },
  };
}
