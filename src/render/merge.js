// merge.js: fewer draw calls. Each mesh costs the graphics card one "draw call" a frame (two with
// shadows), so parts that never move relative to each other are combined into one mesh per material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Combine the meshes under parent into one mesh per material (keeping their shadow settings).
// Meshes inside any node in skip (moving parts: a head that turns, a toe that bends) are left alone,
// as are meshes with children, instanced meshes and meshes with several materials.
// With colors: true, plain single-colour materials (no texture, not see-through, not glowing) are
// combined too, their colours baked into the mesh. Only for things whose colours never change.
const plain = m => (m.isMeshLambertMaterial || m.isMeshStandardMaterial) && !m.map && !m.transparent && !m.vertexColors && (!m.emissive || m.emissive.getHex() === 0);
const shared = new Map(); // one vertex-colour material per kind
export function mergeStatic(parent, skip = [], { colors = false } = {}) {
  parent.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert(), skipSet = new Set(skip);
  const buckets = new Map();
  const free = o => { for (let a = o.parent; a && a !== parent; a = a.parent) if (skipSet.has(a)) return false; return true; };
  parent.traverse(o => {
    if (o === parent || skipSet.has(o) || !o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.children.length || !o.geometry.index || !o.visible || !free(o)) return;
    const vc = colors && plain(o.material);
    const key = `${vc ? 'vc:' + o.material.type + (o.material.side) : o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${Object.keys(o.geometry.attributes).sort().join()}`;
    let b = buckets.get(key); if (!b) buckets.set(key, b = { mat: o.material, vc, cast: o.castShadow, recv: o.receiveShadow, list: [] });
    b.list.push(o);
  });
  let saved = 0;
  for (const b of buckets.values()) {
    if (b.list.length < 2) continue;
    const geos = b.list.map(o => {
      const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (b.vc) { const n = g.attributes.position.count, c = new Float32Array(n * 3), col = o.material.color; for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!merged) continue; // the parts didn't match up: leave them as they were
    let mat = b.mat;
    if (b.vc) { const k = b.mat.type + b.mat.side; mat = shared.get(k); if (!mat) { mat = new b.mat.constructor({ vertexColors: true, side: b.mat.side }); shared.set(k, mat); } }
    const m = new THREE.Mesh(merged, mat); m.castShadow = b.cast; m.receiveShadow = b.recv;
    parent.add(m);
    for (const o of b.list) o.parent.remove(o);
    saved += b.list.length - 1;
  }
  return saved;
}
