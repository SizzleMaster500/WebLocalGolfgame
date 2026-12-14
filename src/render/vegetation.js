// vegetation.js: instanced low-poly trees (pine, oak, birch), bushes, rocks and fallen leaves.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../physics.js';

const PALETTE = {
  pine: [0x3a7040, 0x467d45, 0x356450, 0x4d8648],
  oak: [0x4c8a37, 0x5b9a3e, 0x3e7832, 0x69a646, 0x4f8f45],
  birch: [0x86b84a, 0x97c65a, 0x7aac42],
  autumn: [0xe0782a, 0xd65a1e, 0xe8a23a, 0xc9452a, 0xf0b440],
  larch: [0x8fbf5a, 0x9ccb66, 0x82b54e, 0xa6cf72],      // soft, light green
  larchGold: [0xe0b23a, 0xd99a2b, 0xeac24e, 0xc98a26], // turning in autumn
  spruce: [0x2b5a3a, 0x325f3c, 0x284f36, 0x366844],    // dark
  bush: [0x3d7a30, 0x4b8a36, 0x356b2c, 0x5a963e],
  rock: [0x8c8f8a, 0x7b7f7c, 0x9a9890, 0x6f746f],
};

function placed(geo, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) {
  const g = geo.clone();
  g.scale(sx, sy, sz); if (ry) g.rotateY(ry); g.translate(x, y, z);
  return g;
}
function clean(g) { // mergeGeometries needs matching attributes: keep position + normal only
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  return n;
}
const merge = list => mergeGeometries(list.map(clean));

function treeGeometries() {
  const cone = r => new THREE.ConeGeometry(r, 1, 7, 1);
  const ico = new THREE.IcosahedronGeometry(1, 0);
  return {
    pine: {
      trunk: placed(new THREE.CylinderGeometry(0.16, 0.28, 2.6, 6), 0, 1.3, 0),
      canopy: merge([
        placed(cone(2.5), 0, 3.4, 0, 1, 3.4, 1),
        placed(cone(1.95), 0, 5.0, 0, 1, 2.9, 1, 0.4),
        placed(cone(1.3), 0, 6.5, 0, 1, 2.5, 1, 0.9),
      ]),
    },
    oak: {
      trunk: merge([placed(new THREE.CylinderGeometry(0.22, 0.34, 3.6, 6), 0, 1.8, 0), placed(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 5), 0.6, 3.4, 0, 1, 1, 1, 0)]),
      canopy: merge([
        placed(ico, 0, 5.0, 0, 2.6, 2.2, 2.6),
        placed(ico, 1.5, 4.4, 0.7, 1.9, 1.6, 1.9, 0.6),
        placed(ico, -1.4, 4.6, -0.6, 1.8, 1.6, 1.8, 1.1),
        placed(ico, 0.2, 6.4, 0.3, 1.6, 1.4, 1.6, 2.0),
        placed(ico, -0.4, 4.2, 1.5, 1.4, 1.2, 1.4, 0.3),
      ]),
    },
    // the mountains (Le Plateau): a slender soft larch, a tall dark spruce in tiers
    larch: {
      trunk: placed(new THREE.CylinderGeometry(0.12, 0.24, 3.2, 6), 0, 1.6, 0),
      canopy: merge([
        placed(new THREE.ConeGeometry(2.1, 1, 8, 1), 0, 3.2, 0, 1, 3.0, 1),
        placed(new THREE.ConeGeometry(1.7, 1, 8, 1), 0, 4.6, 0, 1, 2.8, 1, 0.3),
        placed(new THREE.ConeGeometry(1.15, 1, 8, 1), 0, 6.1, 0, 1, 2.6, 1, 0.7),
        placed(new THREE.ConeGeometry(0.6, 1, 6, 1), 0, 7.4, 0, 1, 1.8, 1, 1.1),
      ]),
    },
    spruce: {
      trunk: placed(new THREE.CylinderGeometry(0.14, 0.26, 2.0, 6), 0, 1.0, 0),
      canopy: merge([0, 1, 2, 3, 4].map(k => placed(cone(2.2 - k * 0.38), 0, 2.2 + k * 1.35, 0, 1, 2.4, 1, k * 0.5))),
    },
    birch: {
      trunk: placed(new THREE.CylinderGeometry(0.1, 0.17, 5.6, 6), 0, 2.8, 0),
      canopy: merge([
        placed(ico, 0, 5.9, 0, 1.5, 2.3, 1.5),
        placed(ico, 0.7, 4.9, 0.3, 1.1, 1.4, 1.1, 0.8),
        placed(ico, -0.6, 5.2, -0.4, 1.0, 1.4, 1.0, 1.7),
      ]),
    },
  };
}

function instanced(geo, mat, items, matrixFor, colorFor, shadows = true) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  mesh.count = items.length;
  const m = new THREE.Matrix4(), c = new THREE.Color();
  items.forEach((it, i) => { matrixFor(it, m); mesh.setMatrixAt(i, m); if (colorFor) { colorFor(it, c); mesh.setColorAt(i, c); } });
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadows; mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildVegetation(scene, scenery, world) {
  const group = new THREE.Group();
  const G = treeGeometries();
  const canopyMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const trunkMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const treeMatrix = (t, m) => {
    e.set((t.shade - 0.5) * 0.06, t.x * 1.7 + t.z, (t.shade - 0.5) * 0.06); q.setFromEuler(e);
    p.set(t.x, t.y - 0.1, t.z); s.set(t.s, t.s * (0.92 + t.shade * 0.2), t.s);
    m.compose(p, q, s);
  };
  for (const type of ['pine', 'oak', 'birch', 'larch', 'spruce']) {
    const list = scenery.trees.filter(t => t.type === type);
    if (!list.length) continue;
    const pal = PALETTE[type];
    group.add(instanced(G[type].trunk, trunkMat, list, treeMatrix, (t, c) => c.setHex(type === 'birch' ? 0xe9e5da : (t.shade < 0.5 ? 0x7d5634 : 0x6a482c))));
    group.add(instanced(G[type].canopy, canopyMat, list, treeMatrix, (t, c) => {
      const usePal = type === 'larch' ? (t.autumn ? PALETTE.larchGold : pal) : type === 'spruce' ? pal : (t.autumn && type !== 'pine') ? PALETTE.autumn : pal;
      c.setHex(usePal[Math.floor(t.shade * 997) % usePal.length]);
      c.multiplyScalar(0.92 + (t.shade * 7 % 1) * 0.16);
    }));
  }
  // bushes: two squashed lumps
  const ico = new THREE.IcosahedronGeometry(1, 0);
  const bushGeo = merge([placed(ico, 0, 0.45, 0, 0.9, 0.65, 0.9), placed(ico, 0.55, 0.35, 0.2, 0.6, 0.5, 0.6, 0.7), placed(ico, -0.45, 0.32, -0.25, 0.55, 0.45, 0.55, 1.3)]);
  const genMatrix = (b, m) => { e.set(0, b.r, 0); q.setFromEuler(e); p.set(b.x, b.y - 0.05, b.z); s.setScalar(b.s); m.compose(p, q, s); };
  group.add(instanced(bushGeo, canopyMat, scenery.bushes, genMatrix, (b, c) => {
    const pal = b.autumn ? PALETTE.autumn : PALETTE.bush; c.setHex(pal[Math.floor(b.r * 100) % pal.length]);
  }));
  const rockGeo = clean(placed(new THREE.DodecahedronGeometry(0.7, 0), 0, 0.2, 0, 1.2, 0.6, 0.9));
  group.add(instanced(rockGeo, trunkMat, scenery.rocks, genMatrix, (b, c) => c.setHex(PALETTE.rock[Math.floor(b.r * 100) % PALETTE.rock.length])));

  // fallen leaves under the broadleaf trees
  const rnd = mulberry32(55), leaves = [];
  for (const t of scenery.trees) {
    if (t.type === 'pine' || t.type === 'spruce' || t.type === 'larch') continue; // (needles: no fallen leaves)
    const n = t.autumn ? 40 : 10;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, r = rnd() * 4.5 * t.s, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
      leaves.push({ x, z, y: world.height(x, z) + 0.02, r: rnd() * 6.28, s: 0.12 + rnd() * 0.1, k: rnd(), autumn: t.autumn });
    }
  }
  const leafGeo = new THREE.PlaneGeometry(1, 0.6).rotateX(-Math.PI / 2);
  const leafMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const leafCols = [0xd9822b, 0xc8a03a, 0xb5532a, 0x9a7b2e, 0xe3b34a];
  group.add(instanced(leafGeo, leafMat, leaves, (l, m) => { e.set((l.k - 0.5) * 0.4, l.r, 0); q.setFromEuler(e); p.set(l.x, l.y, l.z); s.setScalar(l.s); m.compose(p, q, s); },
    (l, c) => c.setHex(leafCols[Math.floor(l.k * 5)]), false));

  scene.add(group);
  return group;
}
