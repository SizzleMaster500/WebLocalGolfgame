// tourProps.js: the things round a Tour Match Play hole that don't move: sponsor boards, the
// leaderboards, the hospitality tent and the parked greens mower (later also the commentary booth and
// the TV camera towers). All merged into one mesh that uses the shared atlas (render/tourAtlas.js)
// for anything with writing on it: one draw call. Plus the walking scoreboard's sign on its pole,
// which moves (a second draw call).
import * as THREE from 'three';
import { uvOf } from './tourAtlas.js';

// Builds merged geometry: vertex colours, and atlas texture coordinates (a white texel unless printed)
export class PropBuilder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); const w = uvOf('white'); this.white = [(w[0] + w[2]) / 2, (w[1] + w[3]) / 2]; }
  // place the next pieces at (x, y, z) turned by yaw (local +z faces that way)
  at(x, y, z, yaw = 0) { this.m.makeRotationY(yaw).setPosition(x, y, z); this.nm.getNormalMatrix(this.m); return this; }
  _push(g, color, uvs) {
    g.applyMatrix4(this.m);
    const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(color), idx = g.index ? g.index.array : null, cnt = idx ? idx.length : p.count;
    for (let k = 0; k < cnt; k++) {
      const i = idx ? idx[k] : k;
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i)); this.col.push(c.r, c.g, c.b);
      if (uvs) this.uv.push(uvs[i * 2], uvs[i * 2 + 1]); else this.uv.push(this.white[0], this.white[1]);
    }
    g.dispose(); return this;
  }
  box(w, h, d, x, y, z, color) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return this._push(g, color); }
  cyl(r0, r1, h, x, y, z, color, seg = 8) { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return this._push(g, color); }
  cone(r, h, x, y, z, color, seg = 4, rot = Math.PI / 4) { const g = new THREE.ConeGeometry(r, h, seg); g.rotateY(rot); g.translate(x, y, z); return this._push(g, color); }
  // a printed panel facing +z (or -z when back), w x h, centred at (x, y, z), showing atlas rect `name`
  print(w, h, x, y, z, name, back = false) {
    const g = new THREE.PlaneGeometry(w, h); if (back) g.rotateY(Math.PI); g.translate(x, y, z);
    const [u0, v0, u1, v1] = uvOf(name), src = g.attributes.uv, uvs = [];
    for (let i = 0; i < src.count; i++) uvs.push(u0 + (u1 - u0) * src.getX(i), v0 + (v1 - v0) * src.getY(i));
    return this._push(g, 0xffffff, uvs);
  }
  // any geometry, already shaped (in the local frame set by at())
  add(g, color) { return this._push(g, color); }
  // a printed round face of radius r, facing +z (or -z when back), centred at (x, y, z)
  disc(r, x, y, z, name, back = false, seg = 32) {
    const g = new THREE.CircleGeometry(r, seg); if (back) g.rotateY(Math.PI); g.translate(x, y, z);
    const [u0, v0, u1, v1] = uvOf(name), src = g.attributes.uv, uvs = [];
    for (let i = 0; i < src.count; i++) uvs.push(u0 + (u1 - u0) * src.getX(i), v0 + (v1 - v0) * src.getY(i));
    return this._push(g, 0xffffff, uvs);
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.computeBoundingSphere();
    return geo;
  }
}

const GREEN = 0x1f4e3d, POST = 0x3a3f44;

export function sponsorBoard(B, x, y, z, yaw, i) {
  B.at(x, y, z, yaw);
  B.box(0.08, 1.0, 0.08, -1.3, 0.5, -0.05, POST).box(0.08, 1.0, 0.08, 1.3, 0.5, -0.05, POST);
  B.box(3.05, 0.8, 0.06, 0, 0.6, -0.05, 0x22262a);
  B.print(3.0, 0.75, 0, 0.6, -0.015, 'sp' + i);
}
export function leaderboard(B, x, y, z, yaw, big) {
  const w = big ? 6.4 : 3.8, h = w * 160 / 1024, lift = big ? 2.6 : 2.1; // above the heads of the crowd
  B.at(x, y, z, yaw);
  for (const u of [-w / 2 + 0.2, w / 2 - 0.2]) B.box(0.12, lift + h, 0.12, u, (lift + h) / 2, -0.12, POST);
  B.box(w + 0.2, h + 0.2, 0.12, 0, lift + h / 2, -0.08, GREEN);
  B.print(w, h, 0, lift + h / 2, -0.015, 'leader');
}
export function tent(B, x, y, z, yaw) {
  B.at(x, y, z, yaw);
  B.box(8, 2.3, 8, 0, 1.15, 0, 0xf7f7f2);
  B.box(3.2, 2.0, 0.05, 0, 1.0, 4.01, 0xdfe5df);             // the open front
  B.cone(6.0, 2.4, 0, 3.5, 0, 0xffffff);
  for (const [u, v] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) B.box(0.14, 2.4, 0.14, u, 1.2, v, 0xbfc5c9);
  B.box(4.1, 0.62, 0.08, 0, 2.65, 4.05, 0x1f4e3d); B.print(4.0, 0.56, 0, 2.65, 4.1, 'sp5');
  for (const u of [-2.6, 2.6]) { B.cyl(0.5, 0.5, 0.05, u, 0.9, 6.2, 0xffffff, 10); B.cyl(0.05, 0.05, 0.9, u, 0.45, 6.2, POST, 6); } // two high tables
}
export function mower(B, x, y, z, yaw) {
  B.at(x, y, z, yaw);
  B.box(0.9, 0.45, 1.4, 0, 0.55, 0, 0x2f6f3e);              // body
  B.box(0.5, 0.12, 0.45, 0, 0.95, -0.3, 0x1b1b1b).box(0.5, 0.45, 0.08, 0, 1.15, -0.53, 0x1b1b1b); // seat
  B.cyl(0.04, 0.04, 0.6, 0, 1.0, 0.45, POST, 6).box(0.45, 0.05, 0.05, 0, 1.3, 0.45, 0x1b1b1b); // steering
  for (const u of [-0.55, 0, 0.55]) B.box(0.5, 0.22, 0.36, u, 0.18, 0.95, 0x3c8a4f);           // three cutting reels
  for (const [u, v] of [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.35], [0.5, 0.35]]) B.box(0.16, 0.42, 0.42, u, 0.21, v, 0x222222);
}

// scaffolding: four poles and cross braces up to a platform at height h, w x d
function scaffold(B, w, d, h) {
  for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) B.box(0.07, h, 0.07, u, h / 2, v, 0x8d949b);
  for (let y = 1; y < h; y += 1.4) { B.box(w, 0.05, 0.05, 0, y, -d / 2, 0x8d949b).box(w, 0.05, 0.05, 0, y, d / 2, 0x8d949b).box(0.05, 0.05, d, -w / 2, y, 0, 0x8d949b).box(0.05, 0.05, d, w / 2, y, 0, 0x8d949b); }
  B.box(w + 0.3, 0.12, d + 0.3, 0, h, 0, 0x6b5a45);
}
// the commentary booth: on scaffolding, open at the front, a desk, a roof and an "FF TV" sign
export const BOOTH_FLOOR = 3.6;
export function booth(B, x, y, z, yaw) {
  const h = BOOTH_FLOOR; B.at(x, y, z, yaw);
  scaffold(B, 3.2, 2.6, h);
  B.box(3.4, 2.3, 0.08, 0, h + 1.15, -1.35, 0x1f4e3d);                                   // back
  for (const u of [-1.66, 1.66]) B.box(0.08, 2.3, 2.7, u, h + 1.15, 0, 0x1f4e3d);         // sides
  B.box(3.4, 0.9, 0.08, 0, h + 0.45, 1.35, 0x1f4e3d);                                   // the low front wall
  B.box(3.6, 0.12, 3.0, 0, h + 2.36, 0, 0xf4f4f0);                                      // roof
  B.box(2.6, 0.06, 0.6, 0, h + 0.95, 0.9, 0xe8e2d4);                                    // desk
  for (const u of [-0.6, 0.6]) { // the commentators' chairs and notes (commentators.js sits them here)
    B.box(0.44, 0.05, 0.42, u, h + 0.45, 0.08, 0x2b2f36).box(0.44, 0.5, 0.05, u, h + 0.75, -0.15, 0x2b2f36).cyl(0.03, 0.03, 0.36, u, h + 0.24, 0.08, 0x55595f, 6);
    B.box(0.21, 0.008, 0.28, u + 0.17, h + 0.984, 0.72, 0xfafafa).box(0.21, 0.004, 0.28, u + 0.19, h + 0.99, 0.7, 0xf0eee6);
  }
  B.box(0.5, 0.32, 0.05, 0, h + 1.24, 0.95, 0x15181d).box(0.44, 0.26, 0.01, 0, h + 1.24, 0.92, 0x3d6b8f).box(0.05, 0.22, 0.05, 0, h + 1.07, 0.98, 0x15181d); // the monitor, its screen towards them
  B.print(1.6, 0.8, 0, h + 2.85, 0.2, 'fftv').box(1.66, 0.86, 0.05, 0, h + 2.85, 0.15, 0x10151c); // the sign on the roof
  for (let k = 0; k < 6; k++) B.box(0.5, 0.05, 0.12, 1.25, 0.4 + k * 0.6, 1.4, 0x8d949b);  // ladder rungs
}
// a TV camera tower: scaffolding, a railing, a camera on a tripod
export const TOWER_FLOOR = 5;
// cam: false leaves out the camera on top (Tour Match Play draws it turning: render/tvCrew.js)
export function cameraTower(B, x, y, z, yaw, cam = true) {
  const h = TOWER_FLOOR; B.at(x, y, z, yaw);
  scaffold(B, 2.2, 2.2, h);
  for (const [w, d, u, v] of [[2.4, 0.05, 0, -1.15], [2.4, 0.05, 0, 1.15], [0.05, 2.4, -1.15, 0], [0.05, 2.4, 1.15, 0]]) B.box(w, 0.05, d, u, h + 1.0, v, 0xf2c230);
  if (cam) B.box(0.35, 0.35, 0.7, 0.3, h + 1.45, 0.4, 0x1b1b1b).cyl(0.09, 0.09, 0.15, 0.3, h + 1.45, 0.82, 0x333333, 8); // the camera
  B.cyl(0.03, 0.03, 1.2, 0.3, h + 0.65, 0.4, 0x333333, 5);
  B.print(1.0, 0.5, 0, h + 0.75, 1.18, 'fftv');
}

// the walking scoreboard's sign: a pole and a board printed both sides (moved by the caller)
export function walkerSign(material) {
  const B = new PropBuilder(); B.at(0, 0, 0, 0);
  B.box(0.04, 2.2, 0.04, 0, 1.1, 0, POST);
  B.box(1.32, 0.38, 0.04, 0, 2.4, 0, GREEN);
  B.print(1.28, 0.34, 0, 2.4, 0.022, 'sign').print(1.28, 0.34, 0, 2.4, -0.022, 'sign', true);
  const m = new THREE.Mesh(B.build(), material);
  m.castShadow = false; return m;
}

export function propsMaterial(atlas) { return new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas.texture }); }

// ---------- the Alpine Clockworks clock (our made-up sponsor) ----------
// A slim dark green post with gold bands on a small base, and a big round clock on top with a face on
// both sides. The hands are not here: they're one instanced mesh for every clock (clockHands below).
const GOLD = 0xc9a227, CLOCK_GREEN = 0x1f4e3d;
export const CLOCK_H = 3.0, CLOCK_R = 0.45;
export function clockPost(B, x, y, z, yaw) {
  B.at(x, y, z, yaw);
  B.box(0.55, 0.14, 0.55, 0, 0.07, 0, 0x2a2f33);
  B.cyl(0.065, 0.075, CLOCK_H, 0, CLOCK_H / 2, 0, CLOCK_GREEN, 10);
  for (const h of [0.3, CLOCK_H - 0.25]) B.cyl(0.085, 0.085, 0.08, 0, h, 0, GOLD, 10);
  const cy = CLOCK_H + CLOCK_R - 0.02;
  const body = new THREE.CylinderGeometry(CLOCK_R + 0.02, CLOCK_R + 0.02, 0.14, 32); body.rotateX(Math.PI / 2); body.translate(0, cy, 0); B.add(body, CLOCK_GREEN);
  for (const sd of [1, -1]) {
    const rim = new THREE.TorusGeometry(CLOCK_R, 0.03, 6, 32); rim.translate(0, cy, sd * 0.07); B.add(rim, GOLD);
    B.disc(CLOCK_R - 0.015, 0, cy, sd * 0.072, 'dial', sd < 0);
  }
  B.cone(0.06, 0.12, 0, cy + CLOCK_R + 0.07, 0, GOLD, 8, 0); // a little gold finial on top
}
// The hands of every clock on the hole: hour, minute and second, on both faces, as one instanced mesh.
// clocks: [{ x, y, z, yaw }]. update(date, seconds) sets them; call it once a second.
export function clockHands(scene, clocks) {
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0); // a bar from the centre outwards (along +y)
  const n = clocks.length * 6, mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const black = new THREE.Color(0x111111), red = new THREE.Color(0xc62828);
  for (let i = 0; i < n; i++) mesh.setColorAt(i, i % 3 === 2 ? red : black);
  mesh.frustumCulled = false; scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const SIZES = [[0.035, 0.24, 0.012], [0.025, 0.36, 0.012], [0.008, 0.38, 0.008]]; // hour, minute, second: width, length, thickness
  return {
    mesh,
    update(date, seconds) {
      const h = date.getHours() % 12 + date.getMinutes() / 60, mi = date.getMinutes(), se = date.getSeconds();
      const ang = [h / 12, mi / 60, se / 60].map(f => f * Math.PI * 2);
      clocks.forEach((c, k) => {
        const cy = c.y + CLOCK_H + CLOCK_R - 0.02, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
        for (let side = 0; side < 2; side++) for (let j = 0; j < 3; j++) {
          const sd = side ? -1 : 1, off = 0.082 + j * 0.006, i = k * 6 + side * 3 + j;
          // clockwise as seen from each face: the back face turns the other way round its own axis
          e.set(0, c.yaw + (side ? Math.PI : 0), -ang[j], 'YXZ'); q.setFromEuler(e);
          const [w, l, t] = SIZES[j], show = j < 2 || seconds;
          sc.set(show ? w : 0, show ? l : 0, show ? t : 0);
          m.compose(p.set(c.x + fx * sd * off, cy, c.z + fz * sd * off), q, sc); mesh.setMatrixAt(i, m);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); geo.dispose(); mesh.material.dispose(); },
  };
}
