// terrainMesh.js: ground mesh with a "splat" shader that blends surfaces (fairway, rough,
// fringe, green, sand, dirt, mats) from a surface map, with mowing stripes and noise detail.
import * as THREE from 'three';
import { getNoiseTexture } from './textures.js';

const DEFAULT_SPLAT_RES = 0.5; // metres per surface-map texel

// Packs surface weights: A = fairway/tee, green, sand, fringe; B = mat, dirt/water bed, stripe angle, out of bounds
function buildSplat(world, b, SPLAT_RES = DEFAULT_SPLAT_RES) {
  const w = Math.ceil((b.maxX - b.minX) / SPLAT_RES), h = Math.ceil((b.maxZ - b.minZ) / SPLAT_RES);
  const A = new Uint8Array(w * h * 4), B = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const z = b.minZ + (j + 0.5) * SPLAT_RES;
    for (let i = 0; i < w; i++) {
      const x = b.minX + (i + 0.5) * SPLAT_RES, k = (j * w + i) * 4, s = world.surf(x, z);
      switch (s) {
        case 'fairway': case 'tee': A[k] = 255; break;
        case 'green': A[k + 1] = 255; break;
        case 'sand': A[k + 2] = 255; break;
        case 'fringe': A[k + 3] = 255; break;
        case 'mat': case 'path': B[k] = 255; break; // the range's mats and the course's cart paths share a channel
        case 'water': B[k + 1] = 255; break;
        case 'ob': if (world.beachAt && world.beachAt(x, z)) A[k + 2] = 255; else B[k + 3] = 255; break; // (the coast: the beach is golden sand)
        case 'waste': A[k + 2] = 150; break; // natural sand and scrub: part sand, part rough (and tufts on top)
        case 'dune': A[k + 2] = 105; break;  // marram grass on sand
        case 'reeds': B[k + 1] = 140; break; // the muddy bank under the reeds
        default: break; // rough
      }
      const ang = world.stripeAngle ? world.stripeAngle(x, z) : 0;
      B[k + 2] = Math.round(((ang % Math.PI) + Math.PI) % Math.PI / Math.PI * 255);
    }
  }
  const mk = d => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
  return { A: mk(A), B: mk(B), origin: new THREE.Vector2(b.minX, b.minZ), size: new THREE.Vector2(w * SPLAT_RES, h * SPLAT_RES) };
}

// the cut-grass photo for the greens (a seamless 1024 px tile made from the picture the owner supplied)
const GREEN_TEX_URL = new URL('../../assets/textures/green-grass.jpg', import.meta.url).href;
const GREEN_MEAN_LUM = 0.1409; // its average brightness (linear), so it only adds detail around the green's own colour
function greenPlaceholder() { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; }
function loadGreenTexture(uniforms) {
  if (typeof document === 'undefined') return;
  new THREE.TextureLoader().load(GREEN_TEX_URL, tex => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    uniforms.uGreenTex.value = tex; uniforms.uGreenMeanLum.value = GREEN_MEAN_LUM;
  }, undefined, () => { /* no photo: the greens keep their plain colour */ });
}

export function createTerrainMaterial(splat, opts = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    uSplatA: { value: splat.A }, uSplatB: { value: splat.B },
    uSplatOrigin: { value: splat.origin }, uSplatSize: { value: splat.size },
    uNoise: { value: getNoiseTexture() },
    uStripeW: { value: opts.stripeWidth || 5.5 },
    uGreenChecker: { value: opts.greenPattern === 'plain' ? 0 : 1 },
    uCup: { value: new THREE.Vector3(0, 0, 0) },
    uMatColor: { value: new THREE.Color().setRGB(...(opts.matColor || [0.22, 0.50, 0.20])) }, // shader colour (linear)
    uGreenTex: { value: greenPlaceholder() }, uGreenMeanLum: { value: 1 },
    uDry: { value: opts.dry || 0 }, // 1 on the alpine course: drier, yellower rough
  };
  loadGreenTexture(uniforms);
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos;
varying vec3 vWNrm;
uniform sampler2D uSplatA, uSplatB, uNoise;
uniform vec2 uSplatOrigin, uSplatSize;
uniform float uStripeW;
uniform vec3 uMatColor;
uniform float uGreenChecker;
uniform sampler2D uGreenTex; // the cut-grass photo (assets/textures/green-grass.jpg)
uniform float uGreenMeanLum;
uniform float uDry;
uniform vec3 uCup; // x, z and radius of the hole cut in the green (radius 0: no hole)
// soft 0/1 bands: a mowing pattern with blurred edges (soft: how wide the blend is, 0..0.5)
float softBand(float v, float w, float soft) {
  float f = v / w, fw = min(max(fwidth(f), 1e-4), 0.5);
  float tri = abs(fract(f * 0.5) * 2.0 - 1.0);
  return smoothstep(0.5 - soft - fw, 0.5 + soft + fw, tri);
}
float bands(float v, float w) {
  // soft-edged 0/1 bands of width w, anti-aliased with screen derivatives
  float f = v / w;
  float fw = min(max(fwidth(f), 1e-4), 0.5);
  float tri = abs(fract(f * 0.5) * 2.0 - 1.0);
  return smoothstep(0.5 - fw, 0.5 + fw, tri);
}`)
      .replace('#include <map_fragment>', `
// the hole: no ground inside the cup, so you can see down into it
float cupD = uCup.z > 0.0 ? distance(vWPos.xz, uCup.xy) : 1e3;
if (cupD < uCup.z) discard;
vec2 suv = (vWPos.xz - uSplatOrigin) / uSplatSize;
float inside = step(0.0, suv.x) * step(suv.x, 1.0) * step(0.0, suv.y) * step(suv.y, 1.0);
vec4 sa = texture2D(uSplatA, suv) * inside;
vec4 sb = texture2D(uSplatB, suv) * inside;
float wFair = sa.r, wGreen = sa.g, wSand = sa.b, wMat = sb.r, wDirt = sb.g, wOb = sb.a;
// the collar fades softly into the green; where it meets the rough (no green close by), its edge is crisp
float wFringe = mix(smoothstep(0.08, 0.75, sa.a), sa.a, step(0.02, sa.g));
float wRough = max(0.0, 1.0 - (wFair + wGreen + wSand + wFringe + wMat + wDirt + wOb));
vec2 xz = vWPos.xz;
vec4 nF = texture2D(uNoise, xz * 0.37);   // fine grain
vec4 nM = texture2D(uNoise, xz * 0.075);  // medium
vec4 nL = texture2D(uNoise, xz * 0.012);  // large patches
float ang = sb.b * 3.14159265;
vec2 sd = vec2(cos(ang), sin(ang)), sp = vec2(-sd.y, sd.x);
float st = bands(dot(xz, sd), uStripeW);
// fairway: mown stripes
vec3 cFair = mix(vec3(0.30, 0.56, 0.16), vec3(0.42, 0.70, 0.22), st);
cFair *= 0.9 + 0.2 * nF.r; cFair *= 0.92 + 0.16 * nL.g;
// green: a cooler, deeper emerald than the fairway, mown in a soft checkerboard of ~3 m squares
// turned 45 degrees to the hole (diamonds from the tee), faded with distance so it doesn't shimmer,
// with a fine low-contrast grain on top. uGreenChecker = 0 gives a plain cut.
vec4 nG = texture2D(uNoise, xz * 2.3);
vec2 dA = (sd + sp) * 0.70710678, dB = (sd - sp) * 0.70710678;
float chk = abs(softBand(dot(xz, dA), 3.0, 0.07) - softBand(dot(xz, dB), 3.0, 0.07));
float far = smoothstep(70.0, 190.0, distance(cameraPosition.xz, xz));
chk = mix(chk, 0.5, far) * uGreenChecker + 0.5 * (1.0 - uGreenChecker);
vec3 cGreen = mix(vec3(0.20, 0.50, 0.17), vec3(0.30, 0.66, 0.24), chk) * (0.97 + 0.05 * nG.r);
// real cut grass: a photo of it, twice (about 1 m per tile for the blades, and a wider tiling over it to hide the repeat).
// It only adds light and dark around the green's own colour. Far away the fine detail fades, so it doesn't shimmer.
vec3 lumW = vec3(0.2126, 0.7152, 0.0722);
float gl1 = dot(texture2D(uGreenTex, xz * 1.1).rgb, lumW) / uGreenMeanLum;
float gl2 = dot(texture2D(uGreenTex, xz * 0.21 + vec2(0.37, 0.61)).rgb, lumW) / uGreenMeanLum;
float nearG = 1.0 - smoothstep(25.0, 90.0, distance(cameraPosition.xz, xz));
float gDetail = clamp(1.0 + (gl1 * gl2 - 1.0) * 1.6 * (0.3 + 0.7 * nearG), 0.5, 1.7);
cGreen *= gDetail;
// fringe / collar: a band of slightly longer grass round the green, darker and a little more yellow
vec3 cFringe = vec3(0.27, 0.47, 0.12) * (0.92 + 0.14 * nF.r) * (1.0 + (gDetail - 1.0) * 0.8);
// rough: deep green with dry tan patches
vec3 cRough = mix(vec3(0.17, 0.38, 0.10), vec3(0.25, 0.47, 0.12), nM.g);
cRough = mix(cRough, vec3(0.55, 0.52, 0.27), smoothstep(0.58, 0.8, nL.b) * 0.55);
cRough = mix(cRough, mix(vec3(0.36, 0.44, 0.15), vec3(0.62, 0.56, 0.28), smoothstep(0.3, 0.75, nL.b)), uDry * 0.85);
cRough *= 0.78 + 0.4 * nF.r;
vec3 cOb = cRough * vec3(0.92, 0.95, 0.85);
// sand
vec3 cSand = mix(vec3(0.97, 0.80, 0.46), vec3(1.0, 0.88, 0.58), nF.a) * (0.93 + 0.1 * nM.r);
float steep = clamp((1.0 - normalize(vWNrm).y) * 6.0, 0.0, 1.0);
cSand *= 1.0 - steep * 0.25;  // the bunker face is a little darker than its floor
// dirt / pond bed
vec3 cDirt = mix(vec3(0.42, 0.33, 0.21), vec3(0.32, 0.26, 0.17), nM.r);
// artificial turf mat
vec3 cMat = uMatColor * (0.9 + 0.15 * nF.a);
vec3 col = cFair * wFair + cGreen * wGreen + cSand * wSand + cFringe * wFringe + cMat * wMat + cDirt * wDirt + cOb * wOb + cRough * wRough;
// a darker grass lip right at the bunker edge
col *= 1.0 - 0.28 * smoothstep(0.0, 0.35, wSand) * smoothstep(0.95, 0.55, wSand);
col *= 1.0 - 0.22 * (1.0 - smoothstep(uCup.z, uCup.z + 0.035, cupD)); // a thin ring of trimmed, darker grass round the hole
diffuseColor.rgb *= col;
`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat-v7';
  return mat;
}

function gridGeometry(world, minX, maxX, minZ, maxZ, step, skip, sink, lift) {
  const nx = Math.ceil((maxX - minX) / step) + 1, nz = Math.ceil((maxZ - minZ) / step) + 1;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = minX + i * step, z = minZ + j * step, k = (j * nx + i) * 3;
    let y = world.height(x, z);
    if (sink && sink(x, z)) y -= 0.6;
    if (lift) y += lift(x, z);
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (skip) {
      const x0 = minX + i * step, z0 = minZ + j * step;
      if (skip(x0, z0, x0 + step, z0 + step)) continue;
    }
    const a = j * nx + i, b = a + nx, c = a + 1, d = b + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(nx * nz > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

// Builds the fine inner terrain (the play area) and a coarse outer skirt out to the hills.
export function buildTerrain(world, opts = {}) {
  const b = world.bounds, step = opts.step || 1.0;
  const splat = buildSplat(world, b, opts.splatRes);
  const mat = createTerrainMaterial(splat, opts);
  const group = new THREE.Group();
  const innerGeo = gridGeometry(world, b.minX, b.maxX, b.minZ, b.maxZ, step);
  const inner = new THREE.Mesh(innerGeo, mat);
  inner.receiveShadow = true;
  group.add(inner);
  const R = opts.outer || 1100, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, os = opts.outerStep || 14;
  const m = 2 * step;
  const inside = (x, z) => x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m;
  const outerGeo = gridGeometry(world, cx - R, cx + R, cz - R, cz + R, os,
    (x0, z0, x1, z1) => x0 > b.minX + m && x1 < b.maxX - m && z0 > b.minZ + m && z1 < b.maxZ - m,
    inside, opts.outerLift); // (outerLift: the alpine course's valley and mountainside, alpineProps.js)
  const outer = new THREE.Mesh(outerGeo, mat);
  outer.receiveShadow = true;
  group.add(outer);
  group.userData.splat = splat;
  // The height of the ground as drawn (flat triangles between grid points). In hollows such as
  // bunkers it can be a few centimetres above the true ground the physics uses, so the ball, the
  // golfer and the aim lines are drawn on this instead, and never sink out of sight.
  const P = innerGeo.attributes.position.array, nx = Math.ceil((b.maxX - b.minX) / step) + 1, nz = Math.ceil((b.maxZ - b.minZ) / step) + 1;
  group.userData.meshHeight = (x, z) => {
    const u = (x - b.minX) / step, v = (z - b.minZ) / step, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return world.height(x, z);
    const fu = u - i, fv = v - j, H = (ii, jj) => P[(jj * nx + ii) * 3 + 1];
    const ha = H(i, j), hb = H(i, j + 1), hc = H(i + 1, j), hd = H(i + 1, j + 1);
    return fu + fv <= 1 ? ha + (hc - ha) * fu + (hb - ha) * fv : hd + (hb - hd) * (1 - fu) + (hc - hd) * (1 - fv);
  };
  group.userData.dispose = () => { splat.A.dispose(); splat.B.dispose(); };
  group.userData.setCup = (x, z, r) => mat.userData.uniforms.uCup.value.set(x, z, r); // cut the hole at the pin
  return group;
}
