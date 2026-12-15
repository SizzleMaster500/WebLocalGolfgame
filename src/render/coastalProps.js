// coastalProps.js: the scenery of the coast (Kumsal Pines, kumsal.js). The sea (turquoise near the shore,
// deep blue further out) with gentle swell and a white line of surf; the golden beach with rows of umbrellas
// and loungers and a few people, a wooden pier, small boats and gulls; big white and cream resort hotels
// behind the trees with a water slide or two; the hazy blue Taurus mountains far inland; lily pads and
// ducks on the ponds. All of it is to look at: none of it touches the ball. The far scenery is merged into a
// few meshes (one texture for the hotel windows); boats, gulls, ducks and the swell move only when in view.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';
import { Parts } from './alpineProps.js';
import { setCoast } from '../audio.js';

const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 10), CONE = new THREE.ConeGeometry(1, 1, 10), SPH = new THREE.SphereGeometry(1, 8, 6);
let winTex = null;
function windowTexture() { // rows of balconies on a white wall: one small canvas, shared by every hotel
  if (winTex || typeof document === 'undefined') return winTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#f4efe4'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = '#7fa6b8'; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 8); g.fillStyle = '#d8d0c0'; g.fillRect(x * 16 + 1, y * 16 + 12, 14, 2); }
  winTex = new THREE.CanvasTexture(c); winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping; winTex.colorSpace = THREE.SRGBColorSpace; winTex.userData.keep = true;
  return winTex;
}

// Where the sea is for this hole: its direction (unit, from the hole towards the sea) and the distance from
// the hole's middle to the shore. Beach holes: just beyond the beach on the dunes' side; inland: far away.
export function coastLine(world) {
  const b = world.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, t = world.tees.middle;
  let a = t.yaw + (world.def.sea || 0) * Math.PI / 180;
  let dist = 650;
  if (world.coast) { // perpendicular to the hole, on the dunes' side, just past the hole's bounds
    const mid = world.pointOn(world.L / 2); a = Math.atan2(mid.dx, -mid.dz) + world.coast.side * Math.PI / 2;
    const dir = { x: Math.sin(a), z: -Math.cos(a) };
    dist = Math.max(...[[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]].map(([x, z]) => (x - cx) * dir.x + (z - cz) * dir.z)) - 12;
  }
  return { cx, cz, dir: { x: Math.sin(a), z: -Math.cos(a) }, dist };
}

export function buildCoastalScenery(root, world) {
  const group = new THREE.Group(); group.name = 'coastal'; root.add(group);
  const rnd = mulberry32(6100 + world.n * 131), C = coastLine(world), d = C.dir, side = { x: -d.z, z: d.x };
  const at = (u, v) => ({ x: C.cx + d.x * u + side.x * v, z: C.cz + d.z * u + side.z * v }); // u towards the sea, v along the shore
  const yaw = Math.atan2(d.x, -d.z), seaY = world.coast ? world.height(at(C.dist - 8, 0).x, at(C.dist - 8, 0).z) - 0.25 : -1.5;
  const movers = [];

  // ---- the sea: a big plane, turquoise by the shore, deep blue out to the horizon, with a slow swell ----
  const seaGeo = new THREE.PlaneGeometry(9000, 4000, 60, 30).rotateX(-Math.PI / 2);
  const pos = seaGeo.attributes.position, col = new Float32Array(pos.count * 3), near = new THREE.Color(0x3fc6c0), mid = new THREE.Color(0x1f8fb5), far = new THREE.Color(0x14507e), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { const k = (pos.getZ(i) + 2000) / 4000; c.copy(near).lerp(mid, Math.min(1, k * 6)).lerp(far, Math.max(0, (k - 0.15) / 0.85)); col.set([c.r, c.g, c.b], i * 3); }
  seaGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sea = new THREE.Mesh(seaGeo, new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xbfe8ff, shininess: 80 }));
  const s0 = at(C.dist + 2000, 0); sea.position.set(s0.x, seaY, s0.z); sea.rotation.y = -yaw + Math.PI; // (local -z: out to sea)
  group.add(sea);
  // the surf: a white band along the shore and two lines of breaking waves, pulsing in and out
  const surfMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false });
  const surfs = [0, 14, 30].map((u, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, i ? 2.2 : 4).rotateX(-Math.PI / 2), surfMat.clone()); const p = at(C.dist + u, 0); m.position.set(p.x, seaY + 0.03, p.z); m.rotation.y = -yaw; group.add(m); return { m, u, i }; });
  movers.push((t) => { for (const s of surfs) { const k = (t * 0.22 + s.i * 0.33) % 1, p = at(C.dist + s.u + (s.i ? -k * 10 : Math.sin(t * 0.8) * 1.5), 0); s.m.position.x = p.x; s.m.position.z = p.z; s.m.material.opacity = s.i ? 0.55 * Math.sin(k * Math.PI) : 0.6 + 0.15 * Math.sin(t); } });

  const P = new Parts(), F = new Parts();
  // ---- the beach: umbrellas and loungers in rows, a few people, beach huts (only where the beach is seen) ----
  if (world.coast) {
    for (let v = -420; v < 420; v += 9) for (let r = 0; r < 3; r++) {
      if (rnd() < 0.15) continue;
      const p = at(C.dist - 40 + r * 11, v + (r % 2) * 4.5), y = world.height(p.x, p.z), cl = [0xf2f2ea, 0xe8412c, 0x2f6fd6, 0xf2c230][Math.floor(rnd() * 4)];
      P.add(CYL, 0x8a6e4a, p.x, y + 1.2, p.z, 0, 0.04, 2.4, 0.04); P.add(CONE, cl, p.x, y + 2.45, p.z, rnd(), 1.3, 0.45, 1.3);
      for (const o of [-0.8, 0.8]) { const q = { x: p.x + side.x * o, z: p.z + side.z * o }; P.add(BOX, 0xf4f4f0, q.x, y + 0.3, q.z, -yaw, 0.6, 0.12, 1.8); if (rnd() < 0.35) P.add(BOX, [0xd9a27a, 0xa8734f, 0xf0c8a0][Math.floor(rnd() * 3)], q.x, y + 0.45, q.z, -yaw, 0.35, 0.22, 1.4); }
    }
    for (let k = 0; k < 6; k++) { const p = at(C.dist - 58, -300 + k * 120 + rnd() * 30), y = world.height(p.x, p.z); P.add(BOX, 0xe9dcc0, p.x, y + 1.3, p.z, -yaw, 4, 2.6, 3); P.add(BOX, 0x2f6fd6, p.x, y + 2.75, p.z, -yaw, 4.6, 0.3, 3.6); } // beach huts
    // the wooden pier, out into the sea
    const p0 = at(C.dist - 6, 90), plen = 160;
    for (let u = 0; u < plen; u += 4) { const q = { x: p0.x + d.x * u, z: p0.z + d.z * u }; F.add(BOX, 0x9a7650, q.x, seaY + 1.4, q.z, -yaw, 3.2, 0.25, 4.1); for (const o of [-1.4, 1.4]) F.add(CYL, 0x6a4a2c, q.x + side.x * o, seaY + 0.4, q.z + side.z * o, 0, 0.14, 2.2, 0.14); }
    const pe = { x: p0.x + d.x * plen, z: p0.z + d.z * plen }; F.add(BOX, 0xf4efe4, pe.x, seaY + 3, pe.z, -yaw, 8, 3, 6); F.add(BOX, 0x2f6fd6, pe.x, seaY + 4.7, pe.z, -yaw, 9, 0.4, 7);
  }
  // ---- small boats far out, moving slowly; gulls circling over the shore ----
  const boatGeo = (() => { const B = new Parts(); B.add(BOX, 0xf4f4f0, 0, 0.3, 0, 0, 1.6, 0.6, 5); B.add(BOX, 0x2f6fd6, 0, 0.66, 0, 0, 1.62, 0.12, 5.02); B.add(BOX, 0xf4f4f0, 0, 1.1, -0.6, 0, 1.2, 0.8, 1.8); return B.mesh(false); })();
  for (let k = 0; k < 3; k++) { const m = boatGeo.clone(); const u0 = C.dist + 250 + k * 220, v0 = -600 + k * 400, sp = 2 + rnd() * 2; group.add(m); movers.push(t => { const p = at(u0, ((v0 + t * sp + 1200) % 2400) - 1200); m.position.set(p.x, seaY + Math.sin(t * 0.9 + k) * 0.15, p.z); m.rotation.y = -yaw + Math.PI / 2; }); }
  const gullGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.9, 0.2, 0, 0, 0, 0, 0, 0, 0.25, 0, 0, 0, 0.9, 0.2, 0, 0, 0, 0.25], 3));
  const gullMat = new THREE.MeshBasicMaterial({ color: 0xf6f6f0, side: THREE.DoubleSide });
  for (let k = 0; k < (world.coast ? 7 : 3); k++) {
    const g = new THREE.Mesh(gullGeo, gullMat), cu = C.dist - 20 + rnd() * 80, cv = (rnd() - 0.5) * 300, r = 20 + rnd() * 30, h = 18 + rnd() * 15, w = 0.15 + rnd() * 0.15; group.add(g);
    movers.push(t => { const a = t * w + k, p = at(cu + Math.cos(a) * r, cv + Math.sin(a) * r); g.position.set(p.x, seaY + h, p.z); g.rotation.set(0, -a, 0); g.scale.set(1, 1 + 0.6 * Math.sin(t * 6 + k), 1); });
  }
  // ---- the resort hotels: long, curved, white and cream, behind the trees on the land side and along the beach ----
  const hotelMat = new THREE.MeshLambertMaterial({ map: windowTexture(), color: 0xffffff, emissive: 0x5a554c }); // (white and cream in the haze)
  const hotels = [];
  for (let k = 0; k < 4; k++) {
    const u = world.coast ? C.dist - 30 - rnd() * 40 : -(260 + rnd() * 260), v = (k - 1.5) * 380 + (rnd() - 0.5) * 120;
    if (world.coast && Math.abs(v) < 160) continue; // (not behind the hole you're playing)
    const p = at(world.coast ? u - 400 - rnd() * 200 : u, v), w = 70 + rnd() * 60, h = 18 + rnd() * 16, dpt = 16;
    for (let s = 0; s < 5; s++) { // a gentle curve in five blocks
      const a = (s - 2) * 0.14, q = { x: p.x + side.x * (s - 2) * w * 0.2 + d.x * Math.abs(s - 2) * 6, z: p.z + side.z * (s - 2) * w * 0.2 + d.z * Math.abs(s - 2) * 6 };
      const g = BOX.clone(); g.scale(w * 0.21, h - Math.abs(s - 2) * 2, dpt); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 0.21 / 5, uv.getY(i) * h / 4);
      g.rotateY(-yaw + a); g.translate(q.x, -1 + (h - Math.abs(s - 2) * 2) / 2, q.z); hotels.push(g);
    }
    if (rnd() < 0.6) { const q = { x: p.x + d.x * 40, z: p.z + d.z * 40 }; for (let i = 0; i < 6; i++) F.add(CYL, [0xe8412c, 0xf2c230, 0x2f6fd6][i % 3], q.x + side.x * i * 3, 2 + i * 2.2, q.z + side.z * i * 3 + Math.sin(i) * 3, 0, 1.1, 3.2, 1.1, 0.5, 0.9); } // a water slide
  }
  if (hotels.length) { const m = new THREE.Mesh(mergeAll(hotels), hotelMat); group.add(m); }
  // ---- the Taurus mountains: a long hazy blue range far inland ----
  for (let k = 0; k < 16; k++) { const v = (k - 8) * 520 + (rnd() - 0.5) * 200, p = at(-3600 - rnd() * 600, v), h = 500 + rnd() * 600; F.add(CONE, k % 2 ? 0x8ca3bd : 0x7f97b2, p.x, h / 2 - 60, p.z, rnd() * 6, 650 + rnd() * 400, h, 420 + rnd() * 200); }
  // ---- the ponds: lily pads, and a few ducks paddling about ----
  const padGeo = new THREE.CircleGeometry(0.45, 7, 0.4, 5.6).rotateX(-Math.PI / 2);
  for (const w of world.ponds) {
    if (!w.lily) continue;
    for (let k = 0; k < 26; k++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.7, x = w.x + Math.cos(a) * (w.rx ?? w.r) * r, z = w.z + Math.sin(a) * (w.rz ?? w.r) * r; P.add(padGeo, rnd() < 0.15 ? 0xf2a7c8 : 0x4f8a3a, x, w.level + 0.03, z, rnd() * 6, 1 + rnd() * 0.6, 1, 1 + rnd() * 0.6); }
  }
  const duckGeo = (() => { const B = new Parts(); B.add(SPH, 0x7a5a3a, 0, 0.12, 0, 0, 0.22, 0.12, 0.32); B.add(SPH, 0x2f6a3a, 0, 0.28, 0.24, 0, 0.09, 0.09, 0.09); B.add(BOX, 0xe8a23a, 0, 0.27, 0.35, 0, 0.05, 0.03, 0.08); return B.mesh(false); })();
  world.ponds.filter(w => !w.island && Math.min(w.rx ?? w.r, w.rz ?? w.r) > 6).slice(0, 2).forEach((w, i) => {
    for (let k = 0; k < 3; k++) { const m = duckGeo.clone(), r = 0.4 + 0.3 * k / 3, sp = 0.05 + rnd() * 0.05; group.add(m); movers.push(t => { const a = t * sp + k * 2 + i; m.position.set(w.x + Math.cos(a) * (w.rx ?? w.r) * r, w.level + 0.02, w.z + Math.sin(a) * (w.rz ?? w.r) * r); m.rotation.y = -a; }); }
  });
  const pm = P.mesh(true); if (pm) group.add(pm);
  const fm = F.mesh(false); if (fm) group.add(fm);

  let acc = 0;
  return {
    seaY, coast: C,
    update(dt, time, camera) {
      acc += dt; if (acc < 1 / 30) return; acc = 0; for (const f of movers) f(time); // (30 times a second is plenty)
      // the sounds of where the camera is: the sea near the shore, cicadas in the pines inland
      const u = (camera.position.x - C.cx) * d.x + (camera.position.z - C.cz) * d.z, toShore = Math.max(0, C.dist - u);
      const sea = Math.max(0, Math.min(1, 1 - (toShore - 40) / 300)); setCoast({ sea, cicada: (1 - sea) * 0.9 });
    },
  };
}
function mergeAll(list) { // (BufferGeometryUtils, without importing it twice)
  let n = 0; for (const g of list) n += g.index ? g.index.count : g.attributes.position.count;
  const geos = list.map(g => (g.index ? g.toNonIndexed() : g));
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
