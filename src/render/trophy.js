// trophy.js: the Fairway Friends cup (our own design: a silver cup with two handles on a wooden base)
// and the confetti for the end of a Tour match. The cup is two draw calls, the confetti one.
import * as THREE from 'three';

export function buildCup() {
  const g = new THREE.Group();
  const silver = new THREE.MeshPhongMaterial({ color: 0xdfe4ea, specular: 0xffffff, shininess: 110, emissive: 0x202428, side: THREE.DoubleSide });
  const wood = new THREE.MeshLambertMaterial({ color: 0x6b4226 });
  // the base: two stacked blocks of wood with a small silver plate
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.09, 16), wood); base.position.y = 0.045; g.add(base);
  // the cup: a lathe from the foot up to a flared bowl
  const prof = [[0, 0.09], [0.07, 0.09], [0.07, 0.11], [0.025, 0.13], [0.02, 0.2], [0.04, 0.23], [0.1, 0.27], [0.125, 0.33], [0.13, 0.4], [0.14, 0.42], [0.125, 0.42], [0.11, 0.33], [0.0, 0.3]];
  const parts = [new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20)];
  for (const s of [-1, 1]) { // the handles
    const h = new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI * 1.2); h.rotateZ(s > 0 ? -Math.PI * 0.6 : Math.PI * 0.4); h.translate(s * 0.13, 0.34, 0); parts.push(h);
  }
  const merged = mergeGeoms(parts);
  const cup = new THREE.Mesh(merged, silver); g.add(cup);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function mergeGeoms(list) {
  const pos = [], nor = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

// confetti over (x, z), falling from about 9 m and drifting; update(dt) moves it, dispose() removes it
export function createConfetti(scene, x, y, z, n = 420) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
  const colors = [0xf2c94c, 0xe94f37, 0x2d9cdb, 0x27ae60, 0xffffff, 0x9b51e0].map(c => new THREE.Color(c));
  const spawn = (i, high) => {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 6;
    pos[i * 3] = x + Math.cos(a) * r; pos[i * 3 + 1] = y + (high ? 6 + Math.random() * 5 : 9 + Math.random() * 2); pos[i * 3 + 2] = z + Math.sin(a) * r;
    vel[i * 3] = (Math.random() - 0.5) * 0.8; vel[i * 3 + 1] = -(0.9 + Math.random() * 0.9); vel[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
  };
  for (let i = 0; i < n; i++) { spawn(i, true); const c = colors[i % colors.length]; col.set([c.r, c.g, c.b], i * 3); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, sizeAttenuation: true }));
  pts.frustumCulled = false; scene.add(pts);
  let t = 0;
  return {
    update(dt) {
      t += dt;
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        pos[k] += (vel[k] + Math.sin(t * 2 + i) * 0.5) * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += (vel[k + 2] + Math.cos(t * 1.7 + i) * 0.5) * dt;
        if (pos[k + 1] < y) spawn(i, false);
      }
      geo.attributes.position.needsUpdate = true;
    },
    dispose() { scene.remove(pts); geo.dispose(); pts.material.dispose(); },
  };
}
