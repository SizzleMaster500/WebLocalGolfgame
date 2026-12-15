// alpineProps.js: the scenery of the alpine course (Le Plateau, plateau.js). Snow-capped peaks all
// round with one sharp peak and a glacier, the valley falling away on one side with a lake far below,
// the mountainside rising on the other with a cable car, chalets with dark roofs and flower boxes, a
// chapel on its knoll, cows grazing in a fenced field (with the odd cowbell), dry-stone walls along
// out of bounds, wildflowers in the rough and boulders. All of it is to look at: none of it touches
// the ball. Built for the hole in holeView.js; most of it is merged into a few meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../physics.js';
import { FOG_COLOR } from './scene.js';
import { playCowbell } from '../audio.js';

const sm = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// The land beyond the hole: the ground drops away to the valley on one side (steeply at first, so you
// can see down into it) and rises towards the mountains on the other. An offset added to the ground's
// height outside the hole's bounds (terrainMesh.js draws the outer ground with it).
export function alpineLand(world) {
  const b = world.bounds, v = world.valley || 1;
  const off = (x, z) => {
    const ur = x - b.maxX, ul = b.minX - x, u = v > 0 ? ur : ul, w = v > 0 ? ul : ur; // u: valley side, w: mountain side
    let h = 0;
    if (u > 0) h -= 330 * (1 - Math.exp(-u / 280)) * sm(u / 50);
    if (w > 0) h += 260 * Math.pow(sm(w / 950), 1.15);
    return h;
  };
  return { valley: v, off, ground: (x, z) => world.height(x, z) + off(x, z) };
}

// ---------- a builder that merges coloured pieces into one mesh ----------
export class Parts {
  constructor() { this.list = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); }
  add(geo, color, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    this.e.set(rx, ry, rz, 'YXZ'); this.q.setFromEuler(this.e);
    g.applyMatrix4(this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz)));
    const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.list.push(g);
    return this;
  }
  // a piece placed in a local frame (x across, z forward) turned by yaw about (ox, oy, oz)
  local(geo, color, ox, oy, oz, yaw, lx, ly, lz, ry = 0, sx, sy, sz, rx, rz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return this.add(geo, color, ox + lx * c + lz * s, oy + ly, oz - lx * s + lz * c, yaw + ry, sx, sy, sz, rx, rz);
  }
  mesh(shadows) {
    if (!this.list.length) return null;
    const m = new THREE.Mesh(mergeGeometries(this.list), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.castShadow = !!shadows; m.receiveShadow = !!shadows;
    for (const g of this.list) g.dispose();
    this.list = [];
    return m;
  }
}
const BOX = new THREE.BoxGeometry(1, 1, 1);
const PRISM = (() => { // a gable: a triangle 2 wide and 1 high (base at y 0), 1 deep, its ridge along z
  const sh = new THREE.Shape([new THREE.Vector2(-1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(0, 1)]);
  return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
})();
const ROCK = new THREE.DodecahedronGeometry(1, 0);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 6);
const CONE4 = new THREE.ConeGeometry(1, 1, 4);

// ---------- buildings ----------
const PLASTER = 0xe6dfcf, LARCH_WOOD = 0x6e4224, OLD_WOOD = 0x4f2f1a, ROOF = 0x37383c, WIN = 0x26282e, SHUTTER = 0x3d6a3f;
const FLOWERS = [0xd8323c, 0xe85a8a, 0xd8323c, 0xf08a2a];
function chalet(P, x, y, z, yaw, rnd, size = 1) {
  const w = 8 * size, d = 7 * size, hb = 2.4 * size, hu = 3 * size, L = (lx, ly, lz) => [lx, ly, lz];
  const put = (geo, col, [lx, ly, lz], sx, sy, sz, ry = 0, rx = 0, rz = 0) => P.local(geo, col, x, y, z, yaw, lx, ly, lz, ry, sx, sy, sz, rx, rz);
  put(BOX, PLASTER, L(0, hb / 2 - 1.5, 0), w, hb + 3, d);                    // stone ground floor (and its footing on a slope)
  put(BOX, rnd() < 0.5 ? LARCH_WOOD : OLD_WOOD, L(0, hb + hu / 2, 0), w, hu, d); // dark larch timber above
  const top = hb + hu, ov = 0.8 * size, half = w / 2 + ov, pitch = 0.42, rise = half * Math.tan(pitch);
  put(PRISM, LARCH_WOOD, L(0, top, 0), w / 2, rise, d, 0);                    // the gable
  const slab = Math.hypot(half, rise);
  for (const sgn of [-1, 1]) put(BOX, ROOF, L(sgn * half / 2, top + rise / 2 + 0.15, 0), slab, 0.3, d + 2 * ov, 0, 0, -sgn * pitch); // dark roof, deep eaves
  // balcony with its row of geraniums across the front, windows with green shutters
  put(BOX, 0x8a5a32, L(0, hb + 0.1, d / 2 + 0.6), w + 0.6, 0.2, 1.3);
  put(BOX, 0x8a5a32, L(0, hb + 0.65, d / 2 + 1.2), w + 0.6, 0.9, 0.12);
  for (let i = 0; i < 6; i++) put(BOX, FLOWERS[(i + Math.floor(rnd() * 4)) % 4], L(-w / 2 + 0.4 + i * (w - 0.8) / 5, hb + 1.2, d / 2 + 1.25), (w - 1) / 6, 0.32, 0.4);
  for (const wx of [-w / 4, w / 4]) {
    put(BOX, WIN, L(wx, 1.4, d / 2 + 0.02), 1.0, 1.1, 0.1);
    put(BOX, WIN, L(wx, hb + 1.8, d / 2 + 0.02), 1.0, 1.1, 0.1);
    for (const sx of [-0.75, 0.75]) put(BOX, SHUTTER, L(wx + sx, hb + 1.8, d / 2 + 0.04), 0.45, 1.15, 0.08);
    put(BOX, FLOWERS[0], L(wx, 0.75, d / 2 + 0.25), 1.2, 0.25, 0.35);
  }
  put(BOX, 0x9a958a, L(w / 4, top + rise * 0.7, -d / 4), 0.8, 2.2, 0.8);   // chimney
  put(BOX, 0x7b5636, L(0, 2, -d / 2 - 1.2), w * 0.8, 2.2, 1.8);             // a woodpile under the back eaves
}
function chapel(P, x, y, z, yaw) {
  const put = (geo, col, lx, ly, lz, sx, sy, sz, ry = 0, rx = 0, rz = 0) => P.local(geo, col, x, y, z, yaw, lx, ly, lz, ry, sx, sy, sz, rx, rz);
  put(BOX, 0xf1ede2, 0, 2.5, 0, 6, 8, 10);                      // white nave (with a footing)
  const pitch = 0.75, half = 3.6, rise = half * Math.tan(pitch), slab = Math.hypot(half, rise);
  put(PRISM, 0xf1ede2, 0, 6.5, 0, 3, rise * 0.9, 10);
  for (const s of [-1, 1]) put(BOX, 0x3a3533, s * half / 2, 6.5 + rise / 2 + 0.1, 0, slab, 0.28, 10.8, 0, 0, -s * pitch);
  put(BOX, 0xf1ede2, 0, 5, 6, 2.8, 13, 2.8);                     // the bell tower at the front
  put(BOX, 0x2c2c30, 0, 9.6, 7.42, 1, 1.4, 0.05);                // its open belfry
  put(CONE4, 0x3a3533, 0, 13.2, 6, 2.3, 3.6, 2.3, Math.PI / 4);  // spire
  put(BOX, 0xd8b040, 0, 15.3, 6, 0.12, 1, 0.12);                 // a small cross
  put(BOX, 0xd8b040, 0, 15.5, 6, 0.6, 0.12, 0.12);
  put(BOX, 0x5a3a22, 0, 1.2, 7.43, 1.2, 2.2, 0.05);              // door
  for (const s of [-1, 1]) put(BOX, 0x3a4660, s * 3.02, 3, -1, 0.05, 1.6, 0.9);
}
function station(P, x, y, z, yaw) {
  P.local(BOX, 0x8e8a82, x, y, z, yaw, 0, 1, 0, 0, 12, 6, 9);
  P.local(BOX, 0x4a5058, x, y, z, yaw, 0, 4.6, 0, 0, 13, 0.6, 10);
  P.local(BOX, 0xc23a2e, x, y, z, yaw, 0, 3.4, 4.6, 0, 6, 1.2, 0.2);
}

// ---------- the mountains ----------
// Rings of jagged peaks far out, snow above a ragged snow line, one sharp peak straight ahead, a glacier
// tongue down a valley on the mountain side, all hazed into the sky with distance. Unlit (fog: false).
function buildPeaks(group, cx, cz, valley, seed) {
  const rnd = mulberry32(seed);
  const HAZE = new THREE.Color(0xbfd3e6);
  const layers = [
    { r: 3600, base: -420, h: 1500, haze: 0.38, n: 220, snow: 0.33 },
    { r: 2900, base: -420, h: 1150, haze: 0.2, n: 200, snow: 0.4 },
  ];
  const glacierA = -valley * (0.95 + rnd() * 0.4), peakA = (rnd() - 0.5) * 0.25; // a: 0 straight ahead (-z), + to the right
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const [li, L] of layers.entries()) {
    const ph = Array.from({ length: 6 }, () => rnd() * 6.28);
    const tops = [];
    for (let i = 0; i <= L.n; i++) {
      const a = i / L.n * Math.PI * 2;
      let h = 0.45 + 0.22 * Math.sin(a * 4 + ph[0]) + 0.16 * Math.sin(a * 9 + ph[1]) + 0.1 * Math.sin(a * 19 + ph[2]) + (rnd() - 0.5) * 0.22;
      h = Math.max(0.1, Math.abs(h) ** 1.2);
      // the valley side is lower and further off (the far side of the valley)
      const towardsValley = Math.max(0, Math.sin(a) * valley);
      h *= 1 - 0.35 * towardsValley;
      if (li === 1) { const k = Math.max(0, 1 - angDist(a, peakA) / 0.2); h += 0.6 * k ** 2.2; } // the sharp peak
      tops.push(h * L.h);
    }
    const pos = [], col = [], idx = [];
    const rock0 = new THREE.Color(0x3b4150), rock1 = new THREE.Color(0x5d6470), snow = new THREE.Color(0xf4f7fb), ice = new THREE.Color(0xcfe2ef);
    const push = (x, y, z, c, sh) => { pos.push(x, y, z); const k = c.clone().multiplyScalar(sh).lerp(HAZE, L.haze); col.push(k.r, k.g, k.b); };
    for (let i = 0; i <= L.n; i++) {
      const a = i / L.n * Math.PI * 2, x = cx + Math.sin(a) * L.r, z = cz - Math.cos(a) * L.r, top = tops[i];
      const slope = (tops[Math.min(L.n, i + 1)] - tops[Math.max(0, i - 1)]) / L.h;
      const sh = Math.max(0.62, Math.min(1.18, 0.92 + slope * 1.6)); // one flank in the sun, the other in shade
      let snowY = L.base + L.h * (L.snow + 0.12 * Math.sin(a * 23 + ph[3]) + (rnd() - 0.5) * 0.08);
      const g = Math.max(0, 1 - angDist(a, glacierA) / 0.07);
      if (li === 1 && g > 0) snowY -= g * g * L.h * 0.42; // the glacier's tongue
      const yTop = L.base + top, ySnow = Math.min(yTop, snowY), yRock = Math.min(yTop, snowY - 6);
      push(x, L.base, z, rock0, sh * 0.8);
      push(x, yRock, z, rock1, sh);
      push(x, ySnow, z, g > 0.2 && li === 1 ? ice : snow, sh);
      push(x, yTop, z, snow, sh * 1.04);
      if (i < L.n) for (let r = 0; r < 3; r++) { const k = i * 4 + r; idx.push(k, k + 4, k + 1, k + 1, k + 4, k + 5); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.renderOrder = -0.5; m.frustumCulled = false;
    group.add(m);
  }
}

// ---------- cows ----------
function cowGeometries() {
  const P = new Parts();
  const BROWN = 0xa8693f, CREAM = 0xe9dcc6, DARK = 0x2c2420, PINK = 0xd89a90;
  P.add(BOX, BROWN, 0, 1.05, 0, 0, 0.82, 0.78, 1.75);
  P.add(BOX, BROWN, 0, 1.2, 0.55, 0, 0.84, 0.7, 0.7);       // shoulders
  for (const [x, z] of [[-0.28, 0.65], [0.28, 0.65], [-0.28, -0.65], [0.28, -0.65]]) {
    P.add(CYL, BROWN, x, 0.42, z, 0, 0.1, 0.84, 0.1);
    P.add(CYL, DARK, x, 0.05, z, 0, 0.11, 0.1, 0.11);       // hooves
  }
  P.add(BOX, PINK, 0, 0.62, -0.45, 0, 0.36, 0.18, 0.36);    // udder
  P.add(CYL, BROWN, 0, 0.8, -0.9, 0, 0.04, 0.8, 0.04, 0.25); // tail
  P.add(BOX, DARK, 0, 0.42, -1.02, 0, 0.1, 0.18, 0.1);
  const body = P.mesh(true).geometry;
  // the head, from its pivot at the neck (the cow faces +z)
  P.add(BOX, BROWN, 0, -0.05, 0.3, 0, 0.42, 0.42, 0.55, -0.3);
  P.add(BOX, CREAM, 0, -0.22, 0.6, 0, 0.36, 0.3, 0.26, -0.3); // pale muzzle
  for (const s of [-1, 1]) {
    P.add(BOX, BROWN, s * 0.3, 0.1, 0.2, 0, 0.22, 0.08, 0.14);  // ears
    P.add(CONE4, CREAM, s * 0.2, 0.24, 0.24, 0, 0.04, 0.22, 0.04, 0, -s * 0.6); // horns
  }
  P.add(CYL, 0xc9a23a, 0, -0.4, 0.12, 0, 0.11, 0.2, 0.11);   // the bell
  P.add(BOX, 0x3a2a1c, 0, -0.27, 0.12, 0, 0.46, 0.06, 0.08); // its strap
  const head = P.mesh(true).geometry;
  return { body, head };
}

// ---------- everything ----------
export function buildAlpineScenery(root, world) {
  const group = new THREE.Group(); group.name = 'alpine';
  root.add(group);
  const land = alpineLand(world), b = world.bounds, v = land.valley;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, rnd = mulberry32(4100 + world.n * 131);
  const near = new Parts(), far = new Parts();
  const G = land.ground;
  const edgeV = v > 0 ? b.maxX : b.minX, edgeM = v > 0 ? b.minX : b.maxX; // the valley's edge and the mountain side's edge
  const out = (edge, sign, u) => edge + sign * u; // x at distance u beyond an edge

  buildPeaks(group, cx, cz, v, 900 + world.n * 17);

  // the lake far below in the valley, with a hamlet round it
  const lakeX = out(edgeV, v, 950), lakeZ = cz - 150 + (rnd() - 0.5) * 300;
  const lakeY = G(lakeX, lakeZ) + 4;
  const lakeGeo = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(260, 1, 620);
  const lake = new THREE.Mesh(lakeGeo, new THREE.MeshPhongMaterial({ color: 0x2f6f8f, specular: 0x9fd0ff, shininess: 60 }));
  lake.position.set(lakeX, lakeY, lakeZ); group.add(lake);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.28, x = lakeX + Math.cos(a) * (300 + rnd() * 200), z = lakeZ + Math.sin(a) * (640 + rnd() * 200);
    chalet(far, x, G(x, z), z, rnd() * 6.28, rnd, 1.4);
  }

  // forest on the slopes beyond the hole: little dark cones by the hundred (one draw call)
  {
    const pts = [];
    for (let i = 0; i < 1400 && pts.length < 900; i++) {
      const side = rnd() < 0.5 ? v : -v, u = 20 + rnd() * (side === v ? 700 : 900), x = out(side === v ? edgeV : edgeM, side, u);
      const z = b.minZ - 300 + rnd() * (b.maxZ - b.minZ + 600);
      if (Math.hypot((x - lakeX) / 300, (z - lakeZ) / 680) < 1) continue;
      if (side === -v && u > 260 && Math.abs(z - cz) < 30) continue; // the cable car's line
      pts.push([x, G(x, z), z, 0.8 + rnd() * 0.7, rnd()]);
    }
    const geo = new THREE.ConeGeometry(2.4, 9, 6).translate(0, 4.5, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), pts.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    pts.forEach(([x, y, z, s, k], i) => {
      im.setMatrixAt(i, m.makeScale(s, s * (0.9 + k * 0.5), s).setPosition(x, y - 0.5, z));
      im.setColorAt(i, k < 0.25 ? c.setHex(0x8fae4a) : k < 0.32 ? c.setHex(0xc99a34) : c.setHex(0x2c5236)); // a few larches among the spruces
    });
    group.add(im);
  }

  // the cable car up the mountainside: stations, towers, two cables and cabins going up and down
  const lift = { cabins: null, n: 10 };
  {
    const z0 = cz + (rnd() - 0.5) * 80, x0 = out(edgeM, -v, 60), x1 = out(edgeM, -v, 1100);
    const y0 = G(x0, z0) + 9, y1 = G(x1, z0) + 9;
    station(near, x0, G(x0, z0), z0, Math.PI / 2);
    station(far, x1, G(x1, z0), z0, Math.PI / 2);
    const lineY = x => y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
    for (let k = 1; k < 9; k++) {
      const x = x0 + (x1 - x0) * k / 9, g = G(x, z0), top = lineY(x) - 1.5 + 6;
      (k < 3 ? near : far).add(BOX, 0x7d8188, x, (g + top) / 2, z0, 0, 1.1, top - g, 1.1).add(BOX, 0x7d8188, x, top, z0, 0, 1, 0.5, 8);
    }
    const cable = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y0 + 4.5, z0 - 3.5), new THREE.Vector3(x1, y1 + 4.5, z0 - 3.5),
      new THREE.Vector3(x0, y0 + 4.5, z0 + 3.5), new THREE.Vector3(x1, y1 + 4.5, z0 + 3.5)]);
    group.add(new THREE.LineSegments(cable, new THREE.LineBasicMaterial({ color: 0x2a2a2a })));
    const P = new Parts();
    P.add(BOX, 0xc8322a, 0, 0, 0, 0, 2.4, 2.2, 2.2).add(BOX, 0x9fc4dc, 0, 0.3, 0, 0, 2.45, 0.9, 1.6).add(BOX, 0x3a3a3a, 0, 2.2, 0, 0, 0.12, 2.2, 0.12);
    const cab = new THREE.InstancedMesh(P.mesh(false).geometry, new THREE.MeshLambertMaterial({ vertexColors: true }), lift.n);
    cab.frustumCulled = false; group.add(cab);
    Object.assign(lift, { cabins: cab, x0, x1, y0, y1, z0 });
  }

  // chalets on the slopes just beyond the hole, and one on its edge
  for (let i = 0; i < 5; i++) {
    const side = i < 3 ? -v : v, u = side === -v ? 40 + rnd() * 220 : 30 + rnd() * 60;
    const x = out(side === -v ? edgeM : edgeV, side, u), z = b.minZ + 60 + rnd() * (b.maxZ - b.minZ - 120);
    chalet(near, x, G(x, z), z, (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (rnd() - 0.5) * 0.6, rnd);
  }

  // the chapel on its knoll
  if (world.chapelSpot) {
    const c = world.chapelSpot, q = world.pointOn(world.L);
    chapel(near, c.x, world.height(c.x, c.z), c.z, Math.atan2(-q.dx, -q.dz));
  }

  // dry-stone walls along out of bounds, just beyond the stakes
  if (world.obStakes.length > 1) {
    const S = world.obStakes, side = world.def.ob === 'left' ? -1 : 1;
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i], c = S[i + 1], dx = c.x - a.x, dz = c.z - a.z, len = Math.hypot(dx, dz) || 1, nx = -dz / len * side, nz = dx / len * side, yaw = Math.atan2(dx, dz);
      // (nx, nz) points away from the hole; the wall runs 1.5 m outside the stakes
      for (let t = 0; t < len; t += 1.3) {
        const x = a.x + dx * t / len + nx * 1.5, z = a.z + dz * t / len + nz * 1.5;
        const h = 0.7 + rnd() * 0.25, k = 0.85 + rnd() * 0.3;
        near.add(BOX, new THREE.Color(0x8e8c84).multiplyScalar(k), x, world.height(x, z) + h / 2 - 0.1, z, yaw + (rnd() - 0.5) * 0.15, 0.7, h, 1.4);
        if (rnd() < 0.6) near.add(ROCK, new THREE.Color(0x9a978d).multiplyScalar(k), x, world.height(x, z) + h + 0.05, z, rnd() * 6, 0.35, 0.22, 0.45);
      }
    }
  }

  // boulders: big ones round a rocky tee (hole 7), scattered ones on the slopes
  const boulder = (P, x, z, s) => P.add(ROCK, new THREE.Color(0x8a8880).multiplyScalar(0.8 + rnd() * 0.35), x, world.height(x, z) + s * 0.25, z, rnd() * 6, s * (1 + rnd() * 0.5), s * (0.6 + rnd() * 0.4), s, rnd() * 0.4);
  if (world.def.rocks) {
    const t = world.tees.championship, q = world.pointOn(0);
    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1, along = -30 + rnd() * 90, lat = 12 + rnd() * 18;
      const x = t.x + q.dx * along - q.dz * lat * side, z = t.z + q.dz * along + q.dx * lat * side;
      if (world.surf(x, z) !== 'rough') continue;
      boulder(near, x, z, 2 + rnd() * 3.5);
    }
  }
  for (let i = 0; i < 18; i++) {
    const side = rnd() < 0.5 ? v : -v, u = 10 + rnd() * 160, x = out(side === v ? edgeV : edgeM, side, u), z = b.minZ + rnd() * (b.maxZ - b.minZ);
    far.add(ROCK, 0x8a8880, x, G(x, z) + 1, z, rnd() * 6, 3 + rnd() * 5, 2 + rnd() * 3, 3 + rnd() * 5);
  }

  // the cows and their fence
  const herd = [];
  let cowMeshes = null;
  const cf = world.cowField;
  if (cf) {
    const at = (s, d) => { const q = world.pointOn(Math.max(0, Math.min(world.L, s))); return { x: q.x - q.dz * d * cf.side, z: q.z + q.dx * d * cf.side, q }; };
    const post = (p) => near.add(BOX, 0x6b4a2c, p.x, world.height(p.x, p.z) + 0.6, p.z, 0, 0.14, 1.3, 0.14);
    const rail = (p, r) => { const dx = r.x - p.x, dz = r.z - p.z, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), mx = (p.x + r.x) / 2, mz = (p.z + r.z) / 2, y = world.height(mx, mz);
      for (const h of [0.55, 1.05]) near.add(BOX, 0x7d5a38, mx, y + h, mz, yaw, 0.06, 0.1, len); };
    const ring = [];
    for (let s = cf.s0; s < cf.s1; s += 5) ring.push(at(s, cf.d0));
    for (let d = cf.d0; d < cf.d1; d += 5) ring.push(at(cf.s1, d));
    for (let s = cf.s1; s > cf.s0; s -= 5) ring.push(at(s, cf.d1));
    for (let d = cf.d1; d > cf.d0; d -= 5) ring.push(at(cf.s0, d));
    ring.forEach((p, i) => { post(p); rail(p, ring[(i + 1) % ring.length]); });
    near.add(BOX, 0x6b6f70, at(cf.s0 + 10, cf.d0 + 6).x, world.height(at(cf.s0 + 10, cf.d0 + 6).x, at(cf.s0 + 10, cf.d0 + 6).z) + 0.3, at(cf.s0 + 10, cf.d0 + 6).z, 0, 1.6, 0.6, 0.7); // a water trough
    const n = 6 + Math.floor(rnd() * 3), tints = [[1, 1, 1], [0.78, 0.74, 0.72], [1.12, 1.05, 0.95], [0.6, 0.55, 0.55]];
    for (let i = 0; i < n; i++) {
      const p = at(cf.s0 + 6 + rnd() * (cf.s1 - cf.s0 - 12), cf.d0 + 5 + rnd() * (cf.d1 - cf.d0 - 10));
      herd.push({ x: p.x, z: p.z, y: world.height(p.x, p.z), yaw: rnd() * 6.28, tint: tints[i % 4], ph: rnd() * 100, mode: 0, t: rnd() * 6, bell: 3 + rnd() * 10, swing: 0, look: 0 });
    }
    const { body, head } = cowGeometries();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const bodyIm = new THREE.InstancedMesh(body, mat, n), headIm = new THREE.InstancedMesh(head, mat, n);
    for (const im of [bodyIm, headIm]) { im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; group.add(im); }
    const c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    herd.forEach((cw, i) => {
      c.setRGB(...cw.tint); bodyIm.setColorAt(i, c); headIm.setColorAt(i, c);
      bodyIm.setMatrixAt(i, m.compose(new THREE.Vector3(cw.x, cw.y, cw.z), q.setFromEuler(e.set(0, cw.yaw, 0)), new THREE.Vector3(1, 1, 1)));
    });
    cowMeshes = { bodyIm, headIm };
  }

  // wildflowers in the rough: blue, yellow and white clumps (three draw calls)
  {
    const lists = [[], [], []];
    for (let i = 0; i < 4200; i++) {
      const x = b.minX + rnd() * (b.maxX - b.minX), z = b.minZ + rnd() * (b.maxZ - b.minZ), k = rnd(), s = 0.7 + rnd() * 0.7, r = rnd() * 6.28;
      const sf = world.surf(x, z);
      if (sf !== 'rough' && sf !== 'ob') continue;
      if (world.info(x, z).d < world.def.fw / 2 + 5) continue;
      lists[k < 0.4 ? 0 : k < 0.72 ? 1 : 2].push([x, world.height(x, z), z, s, r]);
    }
    const P = new Parts(), oct = new THREE.OctahedronGeometry(0.07, 0);
    for (let j = 0; j < 4; j++) { const a = j * 1.57, d = 0.08 + (j % 3) * 0.1; P.add(oct, 0xffffff, Math.cos(a) * d, 0.16 + (j % 2) * 0.1, Math.sin(a) * d); }
    const geo = P.mesh(false).geometry;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    [0x4a66d6, 0xf0c92a, 0xf5f3ea].forEach((col, j) => {
      const L = lists[j]; if (!L.length) return;
      const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.12 }), L.length);
      L.forEach(([x, y, z, s, r], i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(x, y - 0.03, z), q.setFromEuler(e.set(0, r, 0)), new THREE.Vector3(s, s, s))));
      group.add(im);
    });
  }

  const nm = near.mesh(true); if (nm) group.add(nm);
  const fm = far.mesh(false); if (fm) group.add(fm);

  // ---------- moving things ----------
  const m4 = new THREE.Matrix4(), mHead = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), V1 = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
  return {
    group, land,
    update(dt, time, camera) {
      if (lift.cabins) { // cabins go up one cable and come down the other, slowly
        for (let i = 0; i < lift.n; i++) {
          const f = ((time * 0.012 + i / lift.n) % 1), up = f < 0.5, t = up ? f * 2 : 2 - f * 2;
          const x = lift.x0 + (lift.x1 - lift.x0) * t, y = lift.y0 + (lift.y1 - lift.y0) * t + 1.5, z = lift.z0 + (up ? -3.5 : 3.5);
          lift.cabins.setMatrixAt(i, m4.makeTranslation(x, y, z));
        }
        lift.cabins.instanceMatrix.needsUpdate = true;
      }
      if (cowMeshes) {
        for (let i = 0; i < herd.length; i++) {
          const c = herd[i];
          c.t -= dt;
          if (c.t <= 0) { // graze for a while, then lift the head and look round
            c.mode = c.mode ? 0 : 1; c.t = c.mode ? 2 + Math.random() * 4 : 5 + Math.random() * 10;
            if (!c.mode && Math.random() < 0.35) c.yaw += (Math.random() - 0.5) * 0.8;
          }
          const pitchT = c.mode ? -0.05 : 0.95, yawT = c.mode ? Math.sin(time * 0.5 + c.ph) * 0.5 : Math.sin(time * 1.3 + c.ph) * 0.18;
          c.look += (pitchT - c.look) * Math.min(1, dt * 1.6);
          c.swing += (yawT - c.swing) * Math.min(1, dt * 2.5);
          // a flick of the head now and then; with the bell
          c.bell -= dt;
          let flick = 0;
          if (c.bell < 0.6 && c.bell > 0) flick = Math.sin((0.6 - c.bell) / 0.6 * Math.PI * 2) * 0.35;
          if (c.bell <= 0) {
            c.bell = 6 + Math.random() * 12;
            if (camera) { const d = Math.hypot(camera.position.x - c.x, camera.position.z - c.z); playCowbell(Math.max(0, 1 - d / 160) ** 1.5); }
          }
          const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
          pv.set(c.x + sy * 1.05, c.y + 1.3, c.z + cy * 1.05);
          qq.setFromEuler(ee.set(c.look, c.yaw + c.swing + flick, 0, 'YXZ'));
          cowMeshes.headIm.setMatrixAt(i, mHead.compose(pv, qq, V1));
          if (!c.mode) { // grazing cows shuffle round a little
            cowMeshes.bodyIm.setMatrixAt(i, m4.compose(pv.set(c.x, c.y, c.z), qq.setFromEuler(ee.set(0, c.yaw, 0)), V1));
          }
        }
        cowMeshes.headIm.instanceMatrix.needsUpdate = true; cowMeshes.bodyIm.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
