// ball.js: the golf ball and its shadow, shot tracers with fading tails, and landing puffs/splashes.
import * as THREE from 'three';
import { ballTexture, blobTexture } from './textures.js';

export const BALL_R = 0.0214;
let ballMap = null, shadowMap = null;

const BALL_GEO = new THREE.SphereGeometry(BALL_R, 20, 14);
// a ball's own texture: the dimples, plus black half-panels (panda) or a coloured line round the middle
const styled = new Map();
function styledBallTexture(st) {
  const key = `${st.panda}:${st.line}`; if (styled.has(key)) return styled.get(key);
  const base = ballMap.image, c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
  const g = c.getContext('2d'); g.drawImage(base, 0, 0); const w = c.width, h = c.height;
  if (st.panda) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#222'; g.fillRect(0, 0, w / 4, h); g.fillRect(w / 2, 0, w / 4, h); g.globalCompositeOperation = 'source-over'; }
  if (st.line != null) { g.fillStyle = '#' + st.line.toString(16).padStart(6, '0'); g.fillRect(0, h / 2 - h * 0.035, w, h * 0.07); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = ballMap.colorSpace; styled.set(key, t); return t;
}
export class Ball {
  // style: a colour (number), or a ball from the Locker room: { color, matte, panda, line } (cosmetics.js).
  // Every ball keeps its dimples; the marker over it and the map dot stay in the player's colour.
  constructor(scene, style = 0xffffff) {
    ballMap = ballMap || ballTexture();
    shadowMap = shadowMap || blobTexture('rgba(0,0,0,0.6)', 'rgba(0,0,0,0)');
    const st = typeof style === 'number' ? { color: style } : style || {};
    const map = st.panda || st.line != null ? styledBallTexture(st) : ballMap;
    this.mesh = new THREE.Mesh(BALL_GEO, new THREE.MeshLambertMaterial({ color: st.panda ? 0xffffff : st.color ?? 0xffffff, map, emissive: st.matte ? 0x000000 : 0x222222 }));
    this.mesh.castShadow = true; this.sizeK = st.size || 1; // a bigger ball is only a look: the shot is always played with a regulation ball
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.shadow.renderOrder = 2;
    this.tee = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.002, 0.05, 6), new THREE.MeshLambertMaterial({ color: 0xff9f1c }));
    scene.add(this.mesh, this.shadow, this.tee);
    this.pos = new THREE.Vector3(); this.teed = false; this.ground = 0;
    this.sink = 0; // metres below the surface: a holed ball drops down into the cup
  }
  // change the ball's look (the Locker room, mid-round)
  setStyle(style) {
    const st = typeof style === 'number' ? { color: style } : style || {}, m = this.mesh.material;
    m.map = st.panda || st.line != null ? styledBallTexture(st) : ballMap; m.color.set(st.panda ? 0xffffff : st.color ?? 0xffffff); m.emissive.set(st.matte ? 0x000000 : 0x222222); m.needsUpdate = true; this.sizeK = st.size || 1;
  }
  set(x, y, z, groundY) { this.pos.set(x, y, z); this.ground = groundY; this.sink = 0; }
  update(camera) {
    const d = camera.position.distanceTo(this.pos);
    const k = Math.max(this.sizeK, d / 14);         // grow far away so it stays visible
    this.mesh.scale.setScalar(k);
    const lift = this.teed ? 0.025 : 0;
    this.mesh.position.set(this.pos.x, Math.max(this.pos.y, this.ground) + BALL_R * k + lift - this.sink, this.pos.z);
    const h = Math.max(0, this.pos.y - this.ground);
    this.shadow.position.set(this.pos.x, this.ground + 0.01, this.pos.z);
    const ss = (0.06 + h * 0.02) * k;
    this.shadow.scale.set(ss, 1, ss);
    this.shadow.material.opacity = this.sink > 0 ? 0 : Math.max(0.15, 1 - h / 30);
    this.tee.visible = this.teed;
    this.tee.position.set(this.pos.x, this.ground + 0.012, this.pos.z);
  }
  setVisible(v) { this.mesh.visible = v; this.shadow.visible = v; if (!v) this.tee.visible = false; }
  dispose() { for (const o of [this.mesh, this.shadow, this.tee]) if (o.parent) o.parent.remove(o); this.mesh.material.dispose(); this.shadow.geometry.dispose(); this.shadow.material.dispose(); this.tee.geometry.dispose(); this.tee.material.dispose(); }
}

// A camera-facing ribbon through a list of points, with a per-point alpha.
export class Ribbon {
  constructor(scene, color, max = 1200, opts = {}) {
    this.max = max;
    this.pos = new Float32Array(max * 2 * 3);
    this.col = new Float32Array(max * 2 * 4);
    const idx = [];
    for (let i = 0; i < max - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(max * 2 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: !!opts.fog, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = opts.renderOrder || 5;
    this.color = new THREE.Color(color);
    this.width = opts.width || 0.06; this.widthPerM = opts.widthPerM ?? 0.0035;
    scene.add(this.mesh);
  }
  setColor(c) { this.color.set(c); }
  // pts: array of THREE.Vector3 or [x,y,z]; alphaFn(i, n) gives each point's alpha
  draw(pts, camera, alphaFn, flatUp) {
    const n = Math.min(pts.length, this.max);
    if (n < 2) { this.geo.setDrawRange(0, 0); return; }
    const P = i => { const p = pts[i]; return p.isVector3 ? p : tmpA.set(p[0], p[1], p[2]); };
    const c = this.color;
    for (let i = 0; i < n; i++) {
      const p = P(i).clone();
      const q = P(Math.min(n - 1, i + 1)).clone(), r = P(Math.max(0, i - 1)).clone();
      const dir = q.sub(r).normalize();
      let side;
      if (flatUp) side = tmpB.set(-dir.z, 0, dir.x).normalize();
      else { const toCam = tmpC.subVectors(camera.position, p).normalize(); side = tmpB.crossVectors(dir, toCam).normalize(); }
      const w = (this.width + camera.position.distanceTo(p) * this.widthPerM) * 0.5;
      const k = i * 6;
      this.pos[k] = p.x + side.x * w; this.pos[k + 1] = p.y + side.y * w; this.pos[k + 2] = p.z + side.z * w;
      this.pos[k + 3] = p.x - side.x * w; this.pos[k + 4] = p.y - side.y * w; this.pos[k + 5] = p.z - side.z * w;
      const a = alphaFn ? alphaFn(i, n) : 1, ci = i * 8;
      this.col[ci] = this.col[ci + 4] = c.r; this.col[ci + 1] = this.col[ci + 5] = c.g; this.col[ci + 2] = this.col[ci + 6] = c.b;
      this.col[ci + 3] = this.col[ci + 7] = a;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
    this.geo.setDrawRange(0, (n - 1) * 6);
  }
  clear() { this.geo.setDrawRange(0, 0); }
  dispose(scene) { scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();

// Shot tracer: draws the flight path as it happens, then lingers and fades.
export class Tracer {
  // opts.glow: a soft wider glow round the line (Tour Match Play's TV tracer)
  constructor(scene, color, opts = {}) {
    this.scene = scene;
    this.ribbon = new Ribbon(scene, color, 1400, { width: 0.025, widthPerM: 0.0024 });
    this.glow = opts.glow ? new Ribbon(scene, color, 1400, { width: 0.09, widthPerM: 0.009, additive: true, renderOrder: 4 }) : null;
    this.pts = []; this.fade = 1; this.done = false; this.age = 0;
  }
  setColor(c) { this.ribbon.setColor(c); if (this.glow) this.glow.setColor(c); }
  reset() { this.pts = []; this.fade = 1; this.done = false; this.age = 0; this.ribbon.clear(); if (this.glow) this.glow.clear(); }
  push(x, y, z) { const l = this.pts[this.pts.length - 1]; if (!l || Math.hypot(l.x - x, l.y - y, l.z - z) > 0.4) this.pts.push(new THREE.Vector3(x, y + 0.03, z)); }
  finish() { this.done = true; this.age = 0; }
  update(dt, camera) {
    if (this.done) { this.age += dt; this.fade = Math.max(0, 1 - Math.max(0, this.age - 5) / 2); }
    if (!this.pts.length || this.fade <= 0) { this.ribbon.clear(); if (this.glow) this.glow.clear(); return this.fade > 0; }
    const f = this.fade;
    // the tail (where the ball started) fades out; the head is solid
    this.ribbon.draw(this.pts, camera, (i, n) => f * (0.15 + 0.85 * Math.min(1, (i / n) * 2.2)) * 0.9);
    if (this.glow) this.glow.draw(this.pts, camera, (i, n) => f * (0.1 + 0.9 * Math.min(1, (i / n) * 2.2)) * 0.35);
    return true;
  }
  dispose() { this.ribbon.dispose(this.scene); if (this.glow) this.glow.dispose(this.scene); }
}

const PUFF_COL = { fairway: 0xb9a77a, rough: 0x8a7a55, green: 0xd2c9a0, fringe: 0xc4b48c, sand: 0xf2e3b8, tee: 0xb9a77a, mat: 0xcfcfc4, ob: 0x8a7a55, water: 0xffffff };

// Dust or sand puffs on landing, a splash in water
export class Effects {
  constructor(scene) {
    this.scene = scene; this.list = [];
    this.tex = blobTexture('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
  }
  puff(x, y, z, surf, strength = 1) {
    const water = surf === 'water', n = water ? 14 : (surf === 'sand' ? 12 : 7);
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, color: PUFF_COL[surf] || 0xb9a77a, transparent: true, depthWrite: false, opacity: 0.85 }));
      const a = Math.random() * 6.28, sp = (water ? 2.2 : 1.2) * (0.5 + Math.random()) * strength;
      s.position.set(x, y + 0.05, z);
      s.userData = { vx: Math.cos(a) * sp, vy: (water ? 3.5 : 1.4) * (0.5 + Math.random()) * strength, vz: Math.sin(a) * sp, life: 0, max: water ? 1.1 : 0.9, size: water ? 0.35 : 0.5 };
      s.scale.setScalar(0.2);
      this.scene.add(s); this.list.push(s);
    }
    if (water) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
      ring.position.set(x, y + 0.03, z); ring.userData = { ring: true, life: 0, max: 1.4 };
      this.scene.add(ring); this.list.push(ring);
    }
  }
  update(dt, camera) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], u = s.userData; u.life += dt;
      const t = u.life / u.max;
      if (t >= 1) { this.scene.remove(s); s.material.dispose(); if (s.geometry && u.ring) s.geometry.dispose(); this.list.splice(i, 1); continue; }
      if (u.ring) { s.scale.setScalar(1 + t * 4); s.material.opacity = 1 - t; continue; }
      u.vy -= 6 * dt; s.position.x += u.vx * dt; s.position.y += u.vy * dt; s.position.z += u.vz * dt;
      const k = Math.max(1, camera.position.distanceTo(s.position) / 25);
      s.scale.setScalar((u.size * (0.4 + t * 1.6)) * k);
      s.material.opacity = 0.8 * (1 - t);
    }
  }
}
