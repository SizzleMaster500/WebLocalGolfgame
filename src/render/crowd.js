// crowd.js: the gallery for Tour Match Play. Spectators round the tee, in the drive landing zone
// (220-280 m from the championship tee) and round the green (never in front of it), behind ropes,
// plus a grandstand by the greens of holes 9, 17 and 18. Only the hole being played has a crowd.
//
// Cost: one InstancedMesh of low-poly figures (about 180 triangles each), one of soft blob shadows,
// one of rope stakes and rope segments and one merged grandstand: four draw calls. Everything that
// moves is done in the vertex shader from a few uniforms (the mood and its start time, "quiet"),
// so there is no per-person JavaScript. Figures far from the camera (beyond FAR) or off screen
// are folded away in the shader too. Nobody casts a real shadow.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';

import { crowdSpots, CROWD_LEVELS } from '../course/gallery.js';
import { ringPlan, marshalPlan, needsRoom, asideStep, inGallery, ROOM } from '../course/makeRoom.js';
import { uvOf } from './tourAtlas.js';
export { CROWD_LEVELS };
const FAR = 160;              // m: figures beyond this aren't drawn
// shirts, trousers and skin tones to pick from
const SUMMER_SHIRTS = [0xffffff, 0xf4f1e8, 0x90cdf4, 0xfbb6ce, 0xfaf089, 0x9ae6b4, 0xf6ad55, 0x63b3ed, 0xfed7e2];
const SUMMER_PANTS = [0xe8dcc2, 0xf4f1e8, 0xc9b99a, 0x90a4ae, 0x2b6cb0];
const SHIRTS = [0xe8412c, 0x2b6cb0, 0xf2f2f2, 0x2f855a, 0xf6ad55, 0x805ad5, 0x1a202c, 0xd53f8c, 0x38b2ac, 0xecc94b, 0x9ae6b4, 0x90cdf4, 0xfbb6ce, 0x744210];
const PANTS = [0x2d3748, 0x4a5568, 0xd6c7a1, 0x1a365d, 0x718096, 0xf7fafc, 0x553c2a];
export const MOODS = { idle: 0, polite: 1, big: 2, roar: 3, ooh: 4, aww: 5 };
const MOOD_LEN = [0, 2.6, 4.2, 5.0, 1.6, 2.4]; // s

// ---------- the figure ----------
// Each vertex carries `ff`: part * 8 + colour. Parts: 0 body, 1 head, 2 left arm, 3 right arm,
// 4 phone (right hand), 5 marshal's paddle (left hand), 6 rake (right hand), 7 sunglasses (on the coast).
// Colours: 0 shirt, 1 trousers, 2 skin, 3 hair or cap, 4 dark, 5 shoes, 6 printed (the atlas), 7 wood.
function figureGeometry() {
  const pos = [], nor = [], ff = [], uv = [];
  const W0 = uvOf('white'), wu = (W0[0] + W0[2]) / 2, wv = (W0[1] + W0[3]) / 2;
  const box = (w, h, d, cx, cy, cz, part, col) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(cx, cy, cz);
    const p = g.attributes.position, n = g.attributes.normal, idx = g.index.array;
    for (const i of idx) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); ff.push(part * 8 + col); uv.push(wu, wv); }
    g.dispose();
  };
  const ico = (rad, cx, cy, cz, part, col, sy = 1) => {
    const g = new THREE.IcosahedronGeometry(rad, 0); g.scale(1, sy, 1); g.translate(cx, cy, cz);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); ff.push(part * 8 + col); uv.push(wu, wv); }
    g.dispose();
  };
  // a printed face, nz = +1 or -1; flip: drawn upside down (it reads right once the arm is raised)
  const face = (x0, x1, y0, y1, z, nz, rect, part) => {
    const [u0, v0, u1, v1] = uvOf(rect);
    const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]];
    const tri = nz > 0 ? P : [P[0], P[2], P[1], P[3], P[5], P[4]];
    for (const [x, y] of tri) {
      let fu = (x - x0) / (x1 - x0), fv = (y - y0) / (y1 - y0);
      if (nz < 0) fu = 1 - fu;           // seen from behind
      fu = 1 - fu; fv = 1 - fv;          // upside down
      pos.push(x, y, z); nor.push(0, 0, nz); ff.push(part * 8 + 6); uv.push(u0 + (u1 - u0) * fu, v0 + (v1 - v0) * fv);
    }
  };
  box(0.12, 0.08, 0.26, 0.1, 0.04, 0.04, 0, 5); box(0.12, 0.08, 0.26, -0.1, 0.04, 0.04, 0, 5); // shoes
  box(0.14, 0.8, 0.16, 0.1, 0.48, 0, 0, 1); box(0.14, 0.8, 0.16, -0.1, 0.48, 0, 0, 1);       // legs
  box(0.4, 0.58, 0.22, 0, 1.15, 0, 0, 0);                                                  // torso
  box(0.1, 0.08, 0.1, 0, 1.47, 0, 0, 2);                                                   // neck
  ico(0.13, 0, 1.62, 0, 1, 2, 1.12);                                                       // head
  box(0.27, 0.08, 0.27, 0, 1.73, -0.01, 1, 3); box(0.2, 0.025, 0.12, 0, 1.70, 0.17, 1, 3); // hair / cap and brim
  box(0.21, 0.045, 0.03, 0, 1.645, 0.122, 7, 4);                                           // sunglasses (the coast only)
  for (const [side, part] of [[1, 2], [-1, 3]]) {
    box(0.11, 0.3, 0.12, side * 0.26, 1.27, 0, part, 0);   // sleeve
    box(0.09, 0.3, 0.1, side * 0.26, 0.98, 0, part, 2);    // forearm and hand
  }
  box(0.07, 0.13, 0.015, -0.26, 0.86, 0.07, 4, 4);         // a phone in the right hand
  // the paddle: a short pole from the left hand, a board on the end (printed on both sides)
  box(0.025, 0.5, 0.025, 0.26, 0.62, 0.0, 5, 4);
  box(0.52, 0.27, 0.018, 0.26, 0.26, 0.0, 5, 4);
  face(0.0, 0.52, 0.135, 0.385, 0.011, 1, 'quiet', 5); face(0.0, 0.52, 0.135, 0.385, -0.011, -1, 'quiet', 5);
  // the rake: a long handle in the right hand, down to a head on the ground
  box(0.03, 1.15, 0.03, -0.26, 0.4, 0.0, 6, 7); box(0.5, 0.04, 0.07, -0.26, -0.17, 0.0, 6, 4);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('ff', new THREE.Float32BufferAttribute(ff, 1));
  return geo;
}

// The animation, in the figure's own space before the instance matrix. One shared mood for the
// crowd; each person starts it a little later (seed) and some don't bother.
const VERT_HEAD = /* glsl */`
attribute float ff;
attribute vec3 aShirt;
attribute vec3 aPants;
attribute vec4 aInfo; // seed, what they hold (0 nothing, 1 phone, 2 marshal's paddle, 3 rake, 4 a sign pole, 5 a shoulder camera, 6 a boom, 7 a reporter's mic), skin, lift
attribute vec4 aOff;  // making room (makeRoom.js): where they've moved to (x, y, z, in metres) and how far they duck (w, 0..1)
uniform float uTime, uMood, uMoodT, uQuiet, uFar, uTalk, uShades;
varying vec3 vFF;
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
vec3 skinCol(float k) {
  vec3 a = vec3(1.0, 0.86, 0.67), b = vec3(0.88, 0.67, 0.41), c = vec3(0.55, 0.33, 0.14), d = vec3(0.36, 0.23, 0.13);
  return k < 0.33 ? mix(a, b, k * 3.0) : k < 0.66 ? mix(b, c, (k - 0.33) * 3.0) : mix(c, d, (k - 0.66) * 3.0);
}
`;
const VERT_POSE = /* glsl */`
  float seed = aInfo.x, partF = floor(ff / 8.0 + 0.01), colF = ff - partF * 8.0;
  float t = uMoodT - seed * 0.45;
  float lazy = step(0.86, fract(seed * 7.13)); // a few people never clap along
  float len = uMood < 0.5 ? 0.0 : uMood < 1.5 ? 2.6 : uMood < 2.5 ? 4.2 : uMood < 3.5 ? 5.0 : uMood < 4.5 ? 1.6 : 2.4;
  float k = uMood < 0.5 ? 0.0 : smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(len - 0.7, len, t));
  if (uMood < 1.5) k *= 1.0 - lazy;
  float still = uQuiet, hold = aInfo.y;
  float marshal = step(1.5, hold) * step(hold, 2.5), staff = step(2.5, hold);
  k *= 1.0 - staff; // greenkeepers and the scoreboard carrier keep working
  // idle: arms hang, a slow sway; phone holders hold it up (not while it's quiet)
  float sway = (1.0 - still) * 0.06 * sin(uTime * 0.9 + seed * 30.0);
  float phone = step(0.5, hold) * step(hold, 1.5) * (1.0 - still);
  float aL = 0.06 + sway, bL = 0.1, aR = mix(0.06 - sway, 1.75, phone), bR = mix(0.1, -0.2, phone), hop = 0.0;
  float clap = sin(uTime * 17.0 + seed * 9.0);
  aL = mix(aL, 2.8, marshal * still); bL = mix(bL, 0.12, marshal * still);   // QUIET PLEASE: the paddle goes up
  if (hold > 2.5) { aR = hold > 3.5 ? 1.15 : 0.3; bR = 0.06; }               // the rake; the sign pole
  // the TV crew (the things they hold are drawn by the caller, tourScene.js): a camera on the right shoulder,
  // a boom held up with both hands, a microphone that comes up to the mouth when the reporter speaks
  if (hold > 4.5 && hold < 5.5) { aR = 1.85; bR = -0.15; aL = 1.45; bL = -0.4; }
  else if (hold > 5.5 && hold < 6.5) { aR = 2.35; bR = -0.08; aL = 2.35; bL = -0.08; }
  else if (hold > 6.5) { aR = mix(0.9, 1.9, uTalk); bR = mix(0.05, -0.35, uTalk); }
  if (uMood > 0.5 && uMood < 2.5) { // applause
    float ca = 1.2 + (uMood > 1.5 ? 0.35 * step(0.7, fract(seed * 3.7)) : 0.0);
    aL = mix(aL, ca, k); aR = mix(aR, ca, k); bL = mix(bL, -0.28 + 0.14 * clap, k); bR = mix(bR, -0.28 + 0.14 * clap, k);
  } else if (uMood > 2.5 && uMood < 3.5) { // a roar: arms up, a hop
    aL = mix(aL, 2.85, k); aR = mix(aR, 2.85, k); bL = mix(bL, 0.35 + 0.1 * clap, k); bR = mix(bR, 0.35 - 0.1 * clap, k);
    hop = k * 0.13 * max(0.0, sin(uTime * 9.0 + seed * 20.0));
  } else if (uMood > 3.5 && uMood < 4.5) { // ooh: hands to the face
    aL = mix(aL, 2.05, k); aR = mix(aR, 2.05, k); bL = mix(bL, -0.45, k); bR = mix(bR, -0.45, k);
  } else if (uMood > 4.5) { // aww: hands on the head
    aL = mix(aL, 2.45, k); aR = mix(aR, 2.45, k); bL = mix(bL, -0.52, k); bR = mix(bR, -0.52, k);
  }
  float duck = max(aOff.w, 0.0) * (1.0 - staff); // "Fore!": crouch with the hands over the head
  aL = mix(aL, 2.5, duck); aR = mix(aR, 2.5, duck); bL = mix(bL, -0.55, duck); bR = mix(bR, -0.55, duck);
  float armsOut = max(-aOff.w, 0.0) * (1.0 - still); // holding the lane: arms a little out to the sides
  aL = mix(aL, 0.25, armsOut); aR = mix(aR, 0.25, armsOut); bL = mix(bL, 0.75, armsOut); bR = mix(bR, 0.75, armsOut);
  float head = (1.0 - still) * 0.7 * pow(sin(uTime * 0.21 + seed * 40.0), 3.0) * (1.0 - duck) + 0.5 * duck;
  mat3 R = mat3(1.0);
  vec3 pivot = vec3(0.0);
  if ((partF > 0.5 && partF < 1.5) || partF > 6.5) { R = duck > 0.0 ? rotX(head) : rotY(head); pivot = vec3(0.0, 1.5, 0.0); }
  else if ((partF > 1.5 && partF < 2.5) || (partF > 4.5 && partF < 5.5)) { R = rotX(-aL) * rotZ(bL); pivot = vec3(0.26, 1.42, 0.0); }
  else if (partF > 2.5) { R = rotX(-aR) * rotZ(-bR); pivot = vec3(-0.26, 1.42, 0.0); }
`;
const VERT_COLOUR = /* glsl */`
  vec3 c = colF < 0.5 ? aShirt : colF < 1.5 ? aPants : colF < 2.5 ? skinCol(aInfo.z) : colF < 3.5 ? (fract(seed * 5.3) < 0.5 || hold > 1.5 ? aShirt * 0.6 + 0.25 : vec3(0.16, 0.11, 0.07) + fract(seed * 11.0) * 0.25) : colF < 4.5 ? vec3(0.08) : colF < 5.5 ? vec3(0.92) : colF < 6.5 ? vec3(1.0) : vec3(0.55, 0.4, 0.25);
  vFF = c;
`;

function crowdMaterial(map) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: map || null });
  m.userData.uniforms = { uTime: { value: 0 }, uMood: { value: 0 }, uMoodT: { value: 99 }, uQuiet: { value: 0 }, uFar: { value: FAR }, uTalk: { value: 0 }, uShades: { value: 0 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = VERT_HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `${VERT_POSE}\n  vec3 objectNormal = R * vec3(normal);\n  #ifdef USE_TANGENT\n  vec3 objectTangent = vec3(tangent.xyz);\n  #endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = pivot + R * (position - pivot);
  transformed.y = transformed.y * (1.0 - 0.3 * duck) + hop + aInfo.w;
  if ((partF > 3.5 && partF < 4.5 && abs(hold - 1.0) > 0.5) || (partF > 4.5 && partF < 5.5 && abs(hold - 2.0) > 0.5) || (partF > 5.5 && partF < 6.5 && abs(hold - 3.0) > 0.5)
    || (partF > 6.5 && (uShades < 0.5 || hold > 1.5 || fract(seed * 13.7) > 0.45))) transformed = vec3(0.0); // only holders have the thing (and about half the summer crowd sunglasses)
  ${VERT_COLOUR}
  { vec4 o = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); o.xyz += aOff.xyz;
    vec4 cp = projectionMatrix * viewMatrix * o;
    bool off = cp.w > 0.0 && (abs(cp.x) > cp.w * 1.15 + 2.0 || abs(cp.y) > cp.w * 1.2 + 2.0);
    if (distance(o.xyz, cameraPosition) > uFar || cp.w < -2.0 || off) transformed = vec3(0.0); }`);
    sh.vertexShader = moved(sh.vertexShader);
    sh.fragmentShader = 'varying vec3 vFF;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vFF;');
  };
  m.customProgramCacheKey = () => 'ff-crowd-6' + (map ? 'm' : '');
  return m;
}

// the instance's offset (aOff.xyz) added after its matrix, in the world
// (onBeforeCompile gets the shader with "#include <project_vertex>" still in it, not the chunk's text, so the
// chunks are written out here with the offset added; phase 13 replaced text that wasn't there yet, and the
// offsets never showed)
function moved(vs) {
  const P = THREE.ShaderChunk.project_vertex, Wp = THREE.ShaderChunk.worldpos_vertex;
  const p = P.replace('mvPosition = instanceMatrix * mvPosition;', 'mvPosition = instanceMatrix * mvPosition;\n\tmvPosition.xyz += aOff.xyz;');
  const w = Wp.replace('worldPosition = instanceMatrix * worldPosition;', 'worldPosition = instanceMatrix * worldPosition;\n\t\tworldPosition.xyz += aOff.xyz;');
  if (p === P || w === Wp) throw new Error('crowd.js: three.js chunks changed, the offsets would not show');
  return vs.replace('#include <project_vertex>', p).replace('#include <worldpos_vertex>', w);
}

// a soft round shadow under each person
let blobTex = null;
function blobTexture() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,0.5)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  blobTex = new THREE.CanvasTexture(c); return blobTex;
}

function grandstandGeometry(st) {
  const geos = [], col = new THREE.Color(), add = (w, h, d, x, y, z, c) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
    const n = g.attributes.position.count, a = new Float32Array(n * 3); col.set(c);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); geos.push(g);
  };
  for (let tier = 0; tier < st.tiers; tier++) {
    const v = -0.5 - tier * 1.0, y = 0.5 + tier * 0.6;
    add(st.w, 0.12, 1.0, 0, y, v, 0x8a8f96);                       // the step
    add(st.w, y, 0.06, 0, y / 2, v + 0.5, 0x4a5568);               // its riser
  }
  const back = -0.5 - (st.tiers - 1) * 1.0 - 0.55, top = 0.5 + st.tiers * 0.6;
  add(st.w, top + 1.2, 0.1, 0, (top + 1.2) / 2, back, 0x1f4e3d);     // the back wall, in the club's green
  for (const u of [-st.w / 2, st.w / 2]) add(0.1, top + 1.2, -back + 0.5, u, (top + 1.2) / 2, back / 2 + 0.25, 0x1f4e3d);
  add(st.w + 0.2, 0.5, 0.05, 0, 0.3, 0.03, 0xf2f2f2);                 // a white front skirt
  const m = new THREE.BufferGeometry(), total = geos.reduce((a, g) => a + g.attributes.position.count, 0);
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), Cc = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); Cc.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; g.dispose(); }
  m.setAttribute('position', new THREE.BufferAttribute(P, 3)); m.setAttribute('normal', new THREE.BufferAttribute(N, 3)); m.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  return m;
}

// ---------- the crowd for one hole ----------
// opts: { ground(x, z), tee, level ('off', 'low', 'medium', 'high' or 'auto'), atlas (render/tourAtlas.js),
// gallery (from crowdSpots, if already worked out), staff: [{ x, z, yaw, shirt, pants, hold }] }. The
// staff come first in the instance list and always show; the level sets how many spectators follow.
export function createCrowd(scene, W, opts = {}) {
  const ground = opts.ground || ((x, z) => W.height(x, z));
  const gal = opts.gallery || crowdSpots(W, opts.tee || 'championship'), { ropes, stands } = gal;
  const staff = (opts.staff || []).map(s => Object.assign({ zone: 'staff', row: 0 }, s));
  const spots = staff.concat(gal.spots), E = staff.length;
  const group = new THREE.Group(); group.name = 'crowd'; scene.add(group);
  const n = spots.length, rnd = mulberry32(99 + W.n);
  // the figures
  const geo = figureGeometry();
  const shirt = new Float32Array(n * 3), pants = new Float32Array(n * 3), info = new Float32Array(n * 4), c = new THREE.Color();
  const mat = crowdMaterial(opts.atlas && opts.atlas.texture);
  mat.userData.uniforms.uShades.value = W.theme === 'coastal' ? 1 : 0;
  const figs = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  blobMat.onBeforeCompile = sh => { sh.vertexShader = 'attribute vec4 aOff;\n' + moved(sh.vertexShader); };
  blobMat.customProgramCacheKey = () => 'ff-crowd-blob-2';
  const blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 10).rotateX(-Math.PI / 2).translate(0, 0.04, 0), blobMat, Math.max(1, n));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const standGround = stands.map(st => ground(st.x, st.z));
  spots.forEach((s, i) => {
    const st = s.zone === 'stand' ? standGround[0] : null;
    s.y = st != null ? st : ground(s.x, s.z);
    const h = s.zone === 'staff' ? 1 : 0.9 + rnd() * 0.18;
    q.setFromAxisAngle(up, s.yaw + (s.zone === 'staff' ? 0 : (rnd() - 0.5) * 0.4)); v.set(s.x, s.y, s.z); sc.set(h, h, h);
    m4.compose(v, q, sc); figs.setMatrixAt(i, m4);
    const SH = W.theme === 'coastal' ? SUMMER_SHIRTS : SHIRTS, PA = W.theme === 'coastal' ? SUMMER_PANTS : PANTS; // (the coast: summer clothes, light colours)
    c.setHex(s.shirt ?? SH[Math.floor(rnd() * SH.length)]); shirt.set([c.r, c.g, c.b], i * 3);
    c.setHex(s.pants ?? PA[Math.floor(rnd() * PA.length)]); pants.set([c.r, c.g, c.b], i * 3);
    const hold = s.hold ?? (rnd() < 0.12 ? 1 : 0);
    info.set([rnd(), hold, rnd(), (s.lift || 0) / h], i * 4);
  });
  geo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3));
  geo.setAttribute('aPants', new THREE.InstancedBufferAttribute(pants, 3));
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  // making room: each person's offset and duck (all 0 until someone has to move; see room below)
  const off = new Float32Array(Math.max(1, n) * 4), offAttr = new THREE.InstancedBufferAttribute(off, 4);
  offAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aOff', offAttr); blobs.geometry.setAttribute('aOff', offAttr);
  figs.instanceMatrix.needsUpdate = true;
  // the blobs share the figures' matrices (a stand's people stand on its steps: no blob, they're lifted)
  blobs.instanceMatrix = figs.instanceMatrix;
  figs.castShadow = false; figs.receiveShadow = false; blobs.castShadow = false; blobs.receiveShadow = false;
  figs.computeBoundingSphere(); blobs.boundingSphere = figs.boundingSphere;
  figs.frustumCulled = blobs.frustumCulled = false; // the shader folds away people off screen instead
  group.add(blobs, figs);

  // ropes: a white stake every few metres, and a thin yellow rope between them
  const segs = [];
  for (const [x0, z0, x1, z1] of ropes) {
    const l = Math.hypot(x1 - x0, z1 - z0), y0 = ground(x0, z0), y1 = ground(x1, z1);
    segs.push({ k: 'stake', x: x0, z: z0, y: y0 }, { k: 'stake', x: x1, z: z1, y: y1 });
    segs.push({ k: 'rope', x: (x0 + x1) / 2, z: (z0 + z1) / 2, y: (y0 + y1) / 2 + 0.82, l, yaw: Math.atan2(x1 - x0, z1 - z0), pitch: Math.atan2(y1 - y0, l) });
  }
  const ropeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), Math.max(1, segs.length));
  segs.forEach((s, i) => {
    if (s.k === 'stake') { q.identity(); v.set(s.x, s.y + 0.45, s.z); sc.set(0.05, 0.9, 0.05); c.setHex(0xf4f4f0); }
    else { q.setFromEuler(new THREE.Euler(-s.pitch, s.yaw, 0, 'YXZ')); v.set(s.x, s.y, s.z); sc.set(0.025, 0.025, s.l); c.setHex(0xf2c230); }
    m4.compose(v, q, sc); ropeMesh.setMatrixAt(i, m4); ropeMesh.setColorAt(i, c);
  });
  ropeMesh.count = segs.length; ropeMesh.castShadow = false;
  if (segs.length) group.add(ropeMesh);

  // the grandstand
  const standMeshes = stands.map((st, i) => {
    const m = new THREE.Mesh(grandstandGeometry(st), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.position.set(st.x, standGround[i] - 0.05, st.z); m.rotation.y = st.yaw; m.receiveShadow = true;
    group.add(m); return m;
  });

  // zone middles, for how loud the crowd is from where the camera is
  const zoneMid = {};
  for (const s of gal.spots) { const z = zoneMid[s.zone] || (zoneMid[s.zone] = { x: 0, z: 0, n: 0 }); z.x += s.x; z.z += s.z; z.n++; }
  const mids = Object.values(zoneMid).map(z => ({ x: z.x / z.n, z: z.z / z.n }));

  const U = mat.userData.uniforms;
  let count = 0, quietK = 0;
  // turning someone (the people holding the lane): the same matrix with a new yaw
  const base = new Map(), tq = new THREE.Quaternion(), tp = new THREE.Vector3(), ts = new THREE.Vector3();
  const turn = (i, yaw) => {
    let b = base.get(i); if (!b) { figs.getMatrixAt(i, m4); m4.decompose(tp, tq, ts); b = { p: tp.clone(), s: ts.clone(), yaw: Math.atan2(2 * (tq.w * tq.y + tq.x * tq.z), 1 - 2 * (tq.y * tq.y + tq.z * tq.z)) }; base.set(i, b); }
    q.setFromAxisAngle(up, yaw == null ? b.yaw : yaw); m4.compose(b.p, q, b.s); figs.setMatrixAt(i, m4); figs.instanceMatrix.needsUpdate = true;
  };
  const room = makeRoom(spots, E, () => E + count, off, offAttr, ground, ropes, turn);
  const api = {
    group, spots, stands, drawCalls: 2 + (segs.length ? 1 : 0) + standMeshes.length,
    get count() { return count; },
    setCount(k) { count = Math.max(0, Math.min(n - E, k | 0)); room.reset(); figs.count = blobs.count = E + count; group.visible = E + count > 0; ropeMesh.visible = count > 0; for (const m of standMeshes) m.visible = count > 0; },
    // move a staff member (the walking scoreboard)
    place(i, x, z, yaw, bob = 0) { const y = ground(x, z) + bob; q.setFromAxisAngle(up, yaw); v.set(x, y, z); sc.set(1, 1, 1); m4.compose(v, q, sc); figs.setMatrixAt(i, m4); figs.instanceMatrix.needsUpdate = true; spots[i].x = x; spots[i].z = z; return y; },
    // the shared mood: 'polite', 'big', 'roar', 'ooh', 'aww'
    // the reporter's microphone: 0 (held at the chest) to 1 (up to the mouth)
    setTalk(v) { U.uTalk.value = v; },
    react(kind) { const m = MOODS[kind]; if (!m) return; U.uMood.value = m; U.uMoodT.value = 0; },
    mood() { return U.uMoodT.value < MOOD_LEN[U.uMood.value] ? U.uMood.value : 0; },
    // quiet: 0 (chatting) to 1 (still, at address); it fades over about a second
    update(dt, time, quiet) {
      room.update(dt);
      U.uTime.value = time; U.uMoodT.value = Math.min(99, U.uMoodT.value + dt);
      quietK += ((quiet ? 1 : 0) - quietK) * Math.min(1, dt * 3); U.uQuiet.value = quietK;
    },
    // metres from (x, z) to the nearest part of the crowd that is showing
    distance(x, z) { if (!count) return Infinity; let d = Infinity; for (const m of mids) d = Math.min(d, Math.hypot(m.x - x, m.z - z)); return Math.max(0, d - 20); },
    // making room (course/makeRoom.js): balls at rest ([{ x, z }]) and the cup, for the rings; golfers on
    // foot ([{ id, x, z }]), who people step aside for; "Fore!" (duck near x, z, or stop ducking)
    setBalls: (balls, cup, ok) => room.setBalls(balls, cup, ok),
    setWalkers: list => room.setWalkers(list),
    duck: (x, z) => room.duck(x, z),
    inGallery: (x, z) => count > 0 && inGallery(room.shown(), ropes, x, z),
    // within r m of a rope (caddies never stand on one)
    nearRope: (x, z, r) => ropes.some(([x0, z0, x1, z1]) => { const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2)); return Math.hypot(x - x0 - dx * t, z - z0 - dz * t) < r; }),
    nearSpectators: (x, z, r) => count > 0 && room.shown().some(p => Math.hypot(p.x - x, p.z - z) < r),
    // for the physics: the people standing within about 2 m of (x, z) ({ x, z, y }: y where their feet are), or null
    people: (x, z) => room.people(x, z),
    roomDebug: () => room.debug(),
    offsetOf: i => [off[i * 4], off[i * 4 + 1], off[i * 4 + 2], off[i * 4 + 3]],
    // spectators near (x, z), as circles golfers can't walk through (not used now: they step aside)
    obstacles(x, z, near, out) {
      for (let i = 0; i < E + count; i++) { const s = spots[i]; if (s.zone !== 'stand' && Math.abs(s.x - x) < near && Math.abs(s.z - z) < near) out.push({ x: s.x, z: s.z, r: 0.3, name: 'a spectator' }); }
      return out;
    },
    dispose() {
      scene.remove(group);
      geo.dispose(); mat.dispose(); blobs.geometry.dispose(); blobMat.dispose();
      ropeMesh.geometry.dispose(); ropeMesh.material.dispose();
      for (const m of standMeshes) { m.geometry.dispose(); m.material.dispose(); }
    },
  };
  api.setCount(Math.round((CROWD_LEVELS[opts.level] ?? CROWD_LEVELS.medium) * (opts.scale ?? 1))); // scale: a smaller course has a smaller crowd
  return api;
}

// ---------- making room ----------
// Only the few people who have to move are touched: each has a little record while they're away from
// their spot, and only their part of the offset buffer is sent to the GPU, only while someone moves.
const RING_T = 1.8, ASIDE_T = 0.3, HOME_T = 3.0, MARSHAL_SPEED = 2.5; // s, s, s, m/s
// a long walk: speed up over half a second, walk steadily, slow down over the last half second (k: 0..1 of T s)
function walkEase(k, T) {
  const a = 0.5 / T, v = 1 / (1 - a); // the ramps take a each end; v is the steady speed (in k per k)
  if (k < a) return v * k * k / (2 * a);
  if (k > 1 - a) return 1 - v * (1 - k) * (1 - k) / (2 * a);
  return v * (k - a / 2);
}
function makeRoom(spots, E, shownN, off, attr, ground, ropes, turn) {
  const mv = new Map();          // i -> { fx, fz, fy, tx, tz, ty, t, T, duck }
  let ring = new Map(), ringKey = '', aside = new Map(), ducking = new Set(), rings = 0, holders = 0;
  let grid = null;               // cells of 3 m: the people who can move (not the stands, not most staff)
  const CELL = 3, cellKey = (cx, cz) => cx * 73856 + cz;
  const movable = i => { const s = spots[i]; return s.zone !== 'stand' && (s.zone !== 'staff' || s.hold === 2) && !s.lift; };
  const isMarshal = i => spots[i].zone === 'staff' && spots[i].hold === 2;
  function buildGrid() {
    grid = new Map();
    for (let i = 0, N = shownN(); i < N; i++) {
      const s = spots[i], k = cellKey(Math.floor(s.x / CELL), Math.floor(s.z / CELL));
      let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(i);
    }
  }
  function around(x, z, r, fn) {
    if (!grid) buildGrid();
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) { const c = grid.get(cellKey(cx, cz)); if (c) for (const i of c) fn(i); }
  }
  const pos = i => { const m = mv.get(i), s = spots[i]; return m ? { x: s.x + m.cx, z: s.z + m.cz } : { x: s.x, z: s.z }; };
  const prev = new Map();        // walker id -> { x, z, hx, hz }
  return {
    reset() { grid = null; ringKey = ''; }, // (a new crowd size: the next setBalls works the rings out again)
    // where the shown spectators stand (who can move), for "is this ball in the gallery"
    shown() { const out = []; for (let i = E, N = shownN(); i < N; i++) if (movable(i)) out.push(spots[i]); return out; },
    setBalls(balls, cup, ok = () => true) {
      const key = balls.map(b => `${b.x.toFixed(2)},${b.z.toFixed(2)}`).join(';') + `|${shownN()}`;
      if (key === ringKey) return; ringKey = key;
      const next = new Map(); rings = 0; holders = 0;
      for (const b of balls) {
        const list = [], idx = [];
        around(b.x, b.z, ROOM.laneLen, i => { if (i >= E && i < shownN() && movable(i)) { list.push(spots[i]); idx.push(i); } });
        if (!needsRoom(list, ropes, b, cup)) continue;
        rings++;
        const plan = new Map(); for (const [k, t] of ringPlan(list, b, cup, ok)) if (!next.has(idx[k])) plan.set(idx[k], t);
        // the two nearest marshals (within 60 m) hold the lane, or two of the ring if there's nobody near
        const ms = []; for (let i = 0; i < E; i++) if (isMarshal(i) && !next.has(i)) ms.push({ i, x: spots[i].x, z: spots[i].z });
        for (const h of marshalPlan(ms, plan, b, cup, ok)) { next.set(h.i, { x: h.x, z: h.z, yaw: h.yaw, hold: true }); holders++; }
        for (const [i, t] of plan) next.set(i, t);
      }
      ring = next;
    },
    setWalkers(list) {
      const was = aside; aside = new Map();
      for (const g of list) {
        const p = prev.get(g.id) || { x: g.x, z: g.z, hx: 0, hz: 0 };
        const dx = g.x - p.x, dz = g.z - p.z, moving = Math.hypot(dx, dz) > 0.004;
        p.hx = moving ? p.hx * 0.7 + dx * 0.3 : p.hx * 0.9; p.hz = moving ? p.hz * 0.7 + dz * 0.3 : p.hz * 0.9; p.x = g.x; p.z = g.z; prev.set(g.id, p);
        const w = { x: g.x, z: g.z, hx: p.hx, hz: p.hz };
        const look = i => {
          if (aside.has(i) || !movable(i) || i >= shownN()) return;
          const s = spots[i], r = ring.get(i), base = r || s, st = asideStep(base, w, was.has(i));
          if (st) aside.set(i, st);
        };
        around(g.x, g.z, 2.6, look);
        for (const i of ring.keys()) if (Math.abs(ring.get(i).x - g.x) < 2.6 && Math.abs(ring.get(i).z - g.z) < 2.6) look(i);
      }
    },
    duck(x, z) {
      ducking = new Set();
      if (x == null) return;
      around(x, z, ROOM.duck, i => { if (i >= E && movable(i) && Math.hypot(spots[i].x - x, spots[i].z - z) < ROOM.duck) ducking.add(i); });
    },
    people(x, z) {
      let out = null;
      const add = (i, px, pz) => { if (Math.abs(px - x) < 2 && Math.abs(pz - z) < 2) (out || (out = [])).push({ x: px, z: pz, y: spots[i].y + (spots[i].lift || 0) }); };
      around(x, z, 2, i => { if (i >= E && !mv.has(i)) add(i, spots[i].x, spots[i].z); });
      for (const i of mv.keys()) if (i >= E) { const p = pos(i); add(i, p.x, p.z); }
      return out;
    },
    update(dt) {
      for (const i of ring.keys()) if (!mv.has(i)) mv.set(i, { cx: 0, cz: 0, cy: 0, fx: 0, fz: 0, fy: 0, tx: 0, tz: 0, ty: 0, t: 1, T: 1, duck: 0 });
      for (const i of aside.keys()) if (!mv.has(i)) mv.set(i, { cx: 0, cz: 0, cy: 0, fx: 0, fz: 0, fy: 0, tx: 0, tz: 0, ty: 0, t: 1, T: 1, duck: 0 });
      for (const i of ducking) if (!mv.has(i)) mv.set(i, { cx: 0, cz: 0, cy: 0, fx: 0, fz: 0, fy: 0, tx: 0, tz: 0, ty: 0, t: 1, T: 1, duck: 0 });
      if (!mv.size) return;
      let lo = Infinity, hi = -1;
      for (const [i, m] of mv) {
        const s = spots[i], r = ring.get(i), a = aside.get(i);
        let wx = r ? r.x - s.x : 0, wz = r ? r.z - s.z : 0;
        if (a) { wx += a.dx; wz += a.dz; }
        if (i >= shownN()) wx = wz = 0;
        if (Math.abs(wx - m.tx) > 0.01 || Math.abs(wz - m.tz) > 0.01) { // a new place to be: walk there from here
          const d = Math.hypot(wx - m.cx, wz - m.cz);
          m.fx = m.cx; m.fz = m.cz; m.fy = m.cy; m.tx = wx; m.tz = wz; m.ty = wx || wz ? ground(s.x + wx, s.z + wz) - s.y : 0; m.t = 0;
          m.T = a && !r ? ASIDE_T : r ? Math.max(RING_T, d / MARSHAL_SPEED) : (a === undefined && m.wasAside ? ASIDE_T : Math.max(HOME_T, d / MARSHAL_SPEED));
          m.wasAside = !!a && !r;
          if (r && r.hold || m.turned) { m.turned = true; m.face = r && r.hold ? r.yaw : null; turn(i, Math.atan2(m.tx - m.fx, m.tz - m.fz)); } // walking: face the way they go
        }
        m.t = Math.min(m.T, m.t + dt);
        // short moves ease in and out; long walks (marshals coming over) go at a steady walking pace
        const k = m.t / m.T, e = m.T > 3 ? walkEase(k, m.T) : k * k * (3 - 2 * k), walking = m.t < m.T && m.T > 0.5;
        if (m.turned && m.t >= m.T && !m.faced) { m.faced = true; turn(i, m.face); if (m.face == null) { m.turned = false; } }
        if (m.t < m.T) m.faced = false;
        m.cx = m.fx + (m.tx - m.fx) * e; m.cz = m.fz + (m.tz - m.fz) * e; m.cy = m.fy + (m.ty - m.fy) * e;
        m.duck += ((ducking.has(i) ? 1 : 0) - m.duck) * Math.min(1, dt * 6); if (!ducking.has(i) && m.duck < 0.01) m.duck = 0;
        const holding = r && r.hold && !walking ? -1 : 0; // arrived at the lane's edge: arms out (negative w)
        const o = i * 4; off[o] = m.cx; off[o + 1] = m.cy + (walking ? 0.035 * Math.abs(Math.sin(m.t * 9)) : 0); off[o + 2] = m.cz; off[o + 3] = m.duck || holding;
        if (i < lo) lo = i; if (i > hi) hi = i;
        if (m.t >= m.T && !m.tx && !m.tz && !m.duck && !r && !a && !ducking.has(i) && !m.turned) { off[o] = off[o + 1] = off[o + 2] = off[o + 3] = 0; mv.delete(i); }
      }
      if (hi >= 0) { attr.clearUpdateRanges(); attr.addUpdateRange(lo * 4, (hi - lo + 1) * 4); attr.needsUpdate = true; }
    },
    debug: () => ({ rings, ring: ring.size, holders, moving: mv.size, aside: aside.size, ducking: ducking.size }),
  };
}
