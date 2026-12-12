// greenRead.js: reading a green with small dots that roll downhill (the course, and the range's practice green).
// About 150 dots on an even, jittered grid (one per 1.5 x 1.5 m or so). Each one rolls downhill for 3 to 5 seconds at a
// steady speed set by the steepness, fades out in its last 0.3 s and starts again at its own grid spot. The start
// times are staggered so they never all reset together. A fixed size in the world (2 cm radius), so far-away dots look
// small, the way real balls would. Mostly white; light yellow to orange where it gets steep (from about 3%).
// Cost: one THREE.Points (one draw call). The dots move at most 30 times a second, only while shown, and dots more
// than 35 m from the camera are skipped.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';

const RADIUS = 0.02;        // m
const VMAX = 0.5;           // m/s on the steepest parts
const STEP = 1 / 30;        // move the dots at most 30 times a second
const FAR = 35;             // m: dots further from the camera than this are not moved or drawn
const FADE = 0.3;           // s: fading out at the end of a roll
// white up to 2%, light yellow at 3%, orange from 5% (slope as a fraction: 0.01 = 1%)
const STOPS = [[0.02, [1, 1, 1]], [0.03, [1, 0.95, 0.62]], [0.05, [1, 0.66, 0.25]]];
export function slopeColor(s, out) {
  if (s <= STOPS[0][0]) return out.setRGB(...STOPS[0][1]);
  for (let i = 1; i < STOPS.length; i++) if (s <= STOPS[i][0]) {
    const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], k = (s - a) / (b - a);
    return out.setRGB(ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k);
  }
  return out.setRGB(...STOPS[STOPS.length - 1][1]);
}
// a steady speed for a slope: slow on gentle parts, faster on steep ones
export const rollSpeed = s => (s < 0.002 ? 0 : Math.min(VMAX, 0.04 + s * 10));

// a round dot with a soft edge, a thin dark rim and a little shading, sized in metres (it shrinks with distance like a real ball)
const VERT = `
attribute vec4 rgba;
uniform float uSize, uScale;
varying vec4 vC;
void main() {
  vC = rgba;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = rgba.a > 0.0 ? max(3.0, uSize * uScale / -mv.z) : 0.0; // never smaller than 3 pixels, so far dots stay specks
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec4 vC;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0) discard;
  float edge = 1.0 - smoothstep(0.82, 1.0, r);                 // a crisp but smooth edge
  float shade = 1.0 - 0.22 * smoothstep(0.0, 1.0, length(p - vec2(-0.35, -0.35)));
  float rim = smoothstep(0.5, 0.85, r);                         // a thin darker rim, so white reads on light grass
  gl_FragColor = vec4(mix(vC.rgb * shade, vC.rgb * 0.3, rim * 0.75), vC.a * edge);
}`;

export class GreenReader {
  // green: { x, z, r (rough radius), dist(x, z) (negative on the green) }; world: grad(x, z); ground(x, z): the drawn ground height
  constructor(scene, green, world, ground, seed = 1) {
    this.green = green; this.world = world; this.ground = ground;
    const rnd = this.rnd = mulberry32(seed * 31 + 7), R = green.r + 2;
    // how big the green is (in 0.5 m cells), then a spacing that gives 100 to 180 dots
    let area = 0;
    for (let x = green.x - R; x <= green.x + R; x += 0.5) for (let z = green.z - R; z <= green.z + R; z += 0.5) if (green.dist(x, z) < -0.3) area += 0.25;
    const want = Math.max(100, Math.min(180, area / 2.25)), sp = Math.sqrt(Math.max(1, area) / want);
    let homes = [];
    for (let k = 0, s = sp; k < 4; k++) { // the jitter can let a few too many in: widen the spacing a touch and try again
      homes = [];
      for (let x = green.x - R; x <= green.x + R; x += s) for (let z = green.z - R; z <= green.z + R; z += s) {
        const hx = x + (rnd() - 0.5) * s * 0.7, hz = z + (rnd() - 0.5) * s * 0.7;
        if (green.dist(hx, hz) < -0.3) homes.push([hx, hz]);
      }
      if (homes.length <= 180) break; s *= Math.sqrt(homes.length / 175);
    }
    // the slope, the drawn height and the green's edge, looked up once on a 0.5 m grid (the dots then read the nearest cell)
    const G = this.G = { x0: green.x - R - 1, z0: green.z - R - 1, n: Math.ceil((2 * R + 2) / 0.5) + 1 }, n2 = G.n * G.n;
    G.gx = new Float32Array(n2); G.gz = new Float32Array(n2); G.h = new Float32Array(n2); G.d = new Float32Array(n2);
    for (let i = 0; i < G.n; i++) for (let j = 0; j < G.n; j++) {
      const x = G.x0 + i * 0.5, z = G.z0 + j * 0.5, q = world.grad(x, z), c = i * G.n + j;
      G.gx[c] = q[0]; G.gz[c] = q[1]; G.h[c] = ground(x, z); G.d[c] = green.dist(x, z);
    }
    const N = this.N = homes.length;
    this.dots = homes.map(([hx, hz], i) => { const d = { i, hx, hz }; this.restart(d); d.age = rnd() * d.life; return d; });
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr); geo.setAttribute('rgba', this.colAttr);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { uSize: { value: RADIUS * 2 }, uScale: { value: 400 } } });
    this.obj = new THREE.Points(geo, this.mat); this.obj.frustumCulled = false; this.obj.renderOrder = 8; this.obj.visible = false;
    // the dot size in pixels: half the drawing height over tan(half the field of view) pixels per metre, 1 m away
    const vp = new THREE.Vector4();
    this.obj.onBeforeRender = (renderer, sc, cam) => { renderer.getCurrentViewport(vp); this.mat.uniforms.uScale.value = vp.w * 0.5 / Math.tan((cam.fov || 50) * Math.PI / 360); };
    scene.add(this.obj);
    this.acc = STEP; this.C = new THREE.Color();
  }
  cell(x, z) { const G = this.G, i = Math.max(0, Math.min(G.n - 1, Math.round((x - G.x0) * 2))), j = Math.max(0, Math.min(G.n - 1, Math.round((z - G.z0) * 2))); return i * G.n + j; }
  hAt(x, z) { // the drawn height, blended between the four grid points round it
    const G = this.G, fx = Math.max(0, Math.min(G.n - 1.001, (x - G.x0) * 2)), fz = Math.max(0, Math.min(G.n - 1.001, (z - G.z0) * 2));
    const i = fx | 0, j = fz | 0, u = fx - i, w = fz - j, c = i * G.n + j, H = G.h;
    return (H[c] * (1 - w) + H[c + 1] * w) * (1 - u) + (H[c + G.n] * (1 - w) + H[c + G.n + 1] * w) * u;
  }
  // back to its grid spot, with a new roll time
  restart(d) { d.x = d.hx; d.z = d.hz; d.age = 0; d.life = 3 + this.rnd() * 2; }
  setLine() {} // (phase 8 put extra dots along the putt line; not any more)
  set visible(v) { this.obj.visible = v; if (v) this.acc = STEP; }
  get visible() { return this.obj.visible; }
  update(dt, camera) {
    if (!this.obj.visible || !dt) return;
    this.acc += dt; if (this.acc < STEP) return;
    const step = Math.min(this.acc, 0.25); this.acc = 0;
    const G = this.G, C = this.C, P = this.pos, K = this.col, cx = camera.position.x, cz = camera.position.z, far2 = FAR * FAR;
    for (const d of this.dots) {
      const o = d.i * 3, c = d.i * 4;
      d.age += step;
      if (d.age >= d.life) this.restart(d);
      if ((d.x - cx) ** 2 + (d.z - cz) ** 2 > far2) { K[c + 3] = 0; continue; } // too far away to matter: skip it
      let q = this.cell(d.x, d.z);
      const gx = G.gx[q], gz = G.gz[q], s = Math.hypot(gx, gz), v = rollSpeed(s);
      if (v > 0) { d.x -= gx / s * v * step; d.z -= gz / s * v * step; q = this.cell(d.x, d.z); }
      if (G.d[q] > 0.2) d.age = Math.max(d.age, d.life - FADE); // rolled off the green: fade out now
      P[o] = d.x; P[o + 1] = this.hAt(d.x, d.z) + RADIUS; P[o + 2] = d.z;
      slopeColor(s, C); K[c] = C.r; K[c + 1] = C.g; K[c + 2] = C.b;
      K[c + 3] = 0.95 * Math.min(1, d.age / 0.15, (d.life - d.age) / FADE);
    }
    this.posAttr.needsUpdate = true; this.colAttr.needsUpdate = true;
  }
  // where the dots are right now (for the zoomed map)
  points() { return this.dots.map(d => [d.x, d.z]); }
  dispose() {
    this.obj.parent && this.obj.parent.remove(this.obj);
    this.obj.geometry.dispose(); this.mat.dispose();
  }
}
