// grass.js: dense instanced grass tufts in the rough, swaying in the wind.
// The ground is split into square chunks; chunks are built when the camera comes near and
// dropped when it goes far away, and far grass shrinks smoothly into the ground (level of detail).
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';

const CHUNK = 16;              // metres
const MAX_DENSITY = 3.2;       // tufts per square metre at "high"

function tuftGeometry() {
  // 5 blades around a centre; each blade is 5 vertices (3 triangles), 1 unit tall, bending outwards
  const pos = [], col = [], nor = [], idx = [];
  const rnd = mulberry32(3);
  for (let b = 0; b < 5; b++) {
    const a = b / 5 * Math.PI * 2 + rnd() * 0.8, r = 0.03 + rnd() * 0.09;
    const ox = Math.cos(a) * r, oz = Math.sin(a) * r, w = 0.022 + rnd() * 0.014;
    const lean = 0.12 + rnd() * 0.22, ha = rnd() * Math.PI, h = 0.7 + rnd() * 0.3;
    const px = -Math.sin(ha), pz = Math.cos(ha);          // blade width direction
    const fx = Math.cos(a) * lean, fz = Math.sin(a) * lean; // lean outwards
    const base = pos.length / 3;
    const pts = [[-1, 0], [1, 0], [-0.6, 0.5], [0.6, 0.5], [0, 1]];
    for (const [s, t] of pts) {
      const bend = t * t;
      pos.push(ox + px * w * s * (1 - t * 0.4) + fx * bend, t * h, oz + pz * w * s * (1 - t * 0.4) + fz * bend);
      const c = 0.42 + 0.58 * t; col.push(c, c, c);
      nor.push(0, 1, 0);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export class GrassField {
  constructor(scene, world, quality) {
    this.scene = scene; this.world = world;
    this.geo = tuftGeometry();
    this.uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(0.05, 0) }, uFadeNear: { value: 40 }, uFadeFar: { value: 65 } };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const U = this.uniforms;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uFadeNear, uFadeFar;\nuniform vec2 uWind;')
        .replace('#include <project_vertex>', `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
vec4 wp4 = modelMatrix * mvPosition;
float dist = distance(root.xz, cameraPosition.xz);
float fade = 1.0 - smoothstep(uFadeNear, uFadeFar, dist);
wp4.y = root.y + (wp4.y - root.y) * fade;
float ph = root.x * 0.21 + root.z * 0.17;
float sway = sin(uTime * 1.6 + ph) * 0.55 + sin(uTime * 3.3 + ph * 1.9) * 0.2 + 0.6;
float k = position.y * position.y;
wp4.xz += uWind * sway * k * fade;
mvPosition = viewMatrix * wp4;
gl_Position = projectionMatrix * mvPosition;
`);
      // blades are lit like the ground from both sides (no dark back faces)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    mat.customProgramCacheKey = () => 'grass-v2';
    this.mat = mat;
    this.chunks = new Map();
    this.setQuality(quality);
  }

  setQuality(q) {
    this.density = q.grassDensity; this.dist = q.grassDist;
    this.uniforms.uFadeFar.value = q.grassDist; this.uniforms.uFadeNear.value = q.grassDist * 0.62;
  }

  setWind(wx, wz) {
    const s = Math.hypot(wx, wz), k = 0.035 + 0.014 * s;
    if (s < 0.01) this.uniforms.uWind.value.set(k * 0.6, 0); else this.uniforms.uWind.value.set(wx / s * k, wz / s * k);
  }

  buildChunk(ci, cj) {
    const w = this.world, rnd = mulberry32((ci * 73856093) ^ (cj * 19349663) ^ 0x5bd1e995);
    const n = Math.round(CHUNK * CHUNK * MAX_DENSITY), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const mats = [], cols = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = (ci + rnd()) * CHUNK, z = (cj + rnd()) * CHUNK;
      const sf = w.surf(x, z);
      const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
      if (sf !== 'rough' && sf !== 'ob') continue;
      const hgt = (sf === 'ob' ? 0.35 : 0.22) + r1 * 0.25;
      e.set((r2 - 0.5) * 0.25, r3 * 6.283, (r4 - 0.5) * 0.25); q.setFromEuler(e);
      s.set(0.8 + r2 * 0.6, hgt, 0.8 + r3 * 0.6);
      p.set(x, w.height(x, z) - 0.02, z);
      m.compose(p, q, s); mats.push(m.clone());
      // mostly greens, some dry tan blades
      if (w.theme === 'alpine') { // alpine meadow: more straw-coloured blades
        if (r4 < 0.42) c.setRGB(0.74 + r1 * 0.12, 0.64 + r2 * 0.1, 0.32 + r3 * 0.08);
        else c.setRGB(0.36 + r1 * 0.12, 0.50 + r2 * 0.14, 0.14 + r3 * 0.06);
      } else if (r4 < 0.16) c.setRGB(0.70 + r1 * 0.12, 0.62 + r2 * 0.1, 0.33 + r3 * 0.08);
      else c.setRGB(0.24 + r1 * 0.12, 0.48 + r2 * 0.16, 0.12 + r3 * 0.06);
      cols.push(c.clone());
    }
    if (!mats.length) return { mesh: null, total: 0 };
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, mats.length);
    mats.forEach((mm, i) => { mesh.setMatrixAt(i, mm); mesh.setColorAt(i, cols[i]); });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.receiveShadow = true; mesh.castShadow = false;
    mesh.frustumCulled = true;
    mesh.computeBoundingSphere();
    this.scene.add(mesh);
    return { mesh, total: mats.length };
  }

  // hide all the grass (when this world is not the one being played)
  setEnabled(on) { this.enabled = on; for (const ch of this.chunks.values()) if (ch.mesh) ch.mesh.visible = on && ch.mesh.visible; }

  update(camera, time) {
    if (this.enabled === false) return;
    this.uniforms.uTime.value = time;
    const cx = camera.position.x, cz = camera.position.z, R = this.dist + CHUNK;
    const b = this.world.bounds;
    const i0 = Math.floor((cx - R) / CHUNK), i1 = Math.floor((cx + R) / CHUNK);
    const j0 = Math.floor((cz - R) / CHUNK), j1 = Math.floor((cz + R) / CHUNK);
    let built = 0;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = (i + 0.5) * CHUNK, z = (j + 0.5) * CHUNK;
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (d > R) continue;
      const key = i + ',' + j;
      if (!this.chunks.has(key)) {
        if (built > 6) continue; // spread chunk building over a few frames
        this.chunks.set(key, this.buildChunk(i, j)); built++;
      }
    }
    for (const [key, ch] of this.chunks) {
      const [i, j] = key.split(',').map(Number), x = (i + 0.5) * CHUNK, z = (j + 0.5) * CHUNK;
      const d = Math.hypot(x - cx, z - cz);
      if (d > R * 2.2) { if (ch.mesh) { this.scene.remove(ch.mesh); ch.mesh.dispose(); } this.chunks.delete(key); continue; }
      if (!ch.mesh) continue;
      ch.mesh.visible = d < R;
      // fewer tufts further away (the instances are in random order, so a prefix is an even thin-out)
      const near = this.dist * 0.45;
      const k = d < near ? 1 : Math.max(0.35, 1 - (d - near) / (this.dist - near) * 0.65);
      ch.mesh.count = Math.max(1, Math.floor(ch.total * this.density * k));
    }
  }

  dispose() {
    for (const ch of this.chunks.values()) if (ch.mesh) { this.scene.remove(ch.mesh); ch.mesh.dispose(); }
    this.chunks.clear();
  }
}
