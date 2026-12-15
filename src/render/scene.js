// scene.js: renderer, sky, sun, fog, distant hills and the quality setting.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mulberry32 } from '../physics.js';
import { blobTexture } from './textures.js';

// One directional light; its shadow area follows the camera and covers about 120 m (shadowRange is
// half of that). shadowSize 0 = no shadows.
export const QUALITY = {
  low:    { pixelRatio: 1,   shadowSize: 0,    shadowRadius: 1.5, shadowRange: 60, grassDensity: 0.35, grassDist: 45, antialias: false },
  medium: { pixelRatio: 1.5, shadowSize: 1024, shadowRadius: 2,   shadowRange: 60, grassDensity: 0.65, grassDist: 65, antialias: true },
  high:   { pixelRatio: 2,   shadowSize: 2048, shadowRadius: 3,   shadowRange: 60, grassDensity: 1.0,  grassDist: 85, antialias: true },
};
// "Auto" (the default) starts in the middle of these and steps down when the frame rate stays
// under 50 for 3 s, and back up when it stays over 58: pixel ratio, grass, then shadows.
export const AUTO_LEVELS = [
  { pixelRatio: 2,    shadowSize: 2048, shadowRadius: 3,   shadowRange: 60, grassDensity: 1.0,  grassDist: 85, antialias: true },
  { pixelRatio: 1.5,  shadowSize: 2048, shadowRadius: 2.5, shadowRange: 60, grassDensity: 0.8,  grassDist: 75, antialias: true },
  { pixelRatio: 1.5,  shadowSize: 1024, shadowRadius: 2,   shadowRange: 60, grassDensity: 0.65, grassDist: 65, antialias: true },
  { pixelRatio: 1.25, shadowSize: 1024, shadowRadius: 2,   shadowRange: 60, grassDensity: 0.5,  grassDist: 55, antialias: true },
  { pixelRatio: 1,    shadowSize: 1024, shadowRadius: 1.5, shadowRange: 60, grassDensity: 0.4,  grassDist: 48, antialias: true },
  { pixelRatio: 1,    shadowSize: 512,  shadowRadius: 1.5, shadowRange: 60, grassDensity: 0.3,  grassDist: 40, antialias: true },
  { pixelRatio: 0.85, shadowSize: 0,    shadowRadius: 1.5, shadowRange: 60, grassDensity: 0.25, grassDist: 35, antialias: true },
];
const qualityOf = (world, name) => (name === 'auto' ? AUTO_LEVELS[world.autoLevel] : QUALITY[name] || QUALITY.medium);

// Sun direction: low-ish and ahead-left of the range, so tree shadows are long.
const SUN_ELEV = 30 * Math.PI / 180, SUN_AZ = -32 * Math.PI / 180; // azimuth 0 = straight down the range (-z)
export const SUN_DIR = new THREE.Vector3(Math.sin(SUN_AZ) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), -Math.cos(SUN_AZ) * Math.cos(SUN_ELEV)).normalize();
export const FOG_COLOR = new THREE.Color(0xc4d8e6);

export function createWorld(container, qualityName) {
  const q = qualityName === 'auto' ? AUTO_LEVELS[2] : QUALITY[qualityName] || QUALITY.medium;
  const renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.62;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCF with a radius gives soft edges (PCFSoftShadowMap was removed in r18x)
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG_COLOR, 180, 1500);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 6000);

  // Sky with the analytic sun and its built-in soft clouds
  const sky = new Sky();
  sky.scale.setScalar(5000);
  const u = sky.material.uniforms;
  u.turbidity.value = 3.2; u.rayleigh.value = 1.25; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(SUN_DIR).multiplyScalar(1000);
  if (u.cloudCoverage) { u.cloudCoverage.value = 0.38; u.cloudDensity.value = 0.55; u.cloudElevation.value = 0.55; u.cloudScale.value = 0.00018; }
  scene.add(sky);

  // Sun "bloom": a soft additive glow sprite placed in the sun's direction
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTexture('rgba(255,244,214,0.95)', 'rgba(255,230,180,0)'), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  glow.scale.setScalar(900); glow.renderOrder = -1;
  scene.add(glow);
  const glow2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTexture('rgba(255,250,235,0.9)', 'rgba(255,250,235,0)'), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  glow2.scale.setScalar(260); scene.add(glow2);

  // Lights
  const hemi = new THREE.HemisphereLight(0xd6ebff, 0x5c7a3c, 1.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.9);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);

  const world = { renderer, scene, camera, sky, sun, hemi, glow, glow2, quality: q, qualityName, shadowFocus: new THREE.Vector3(), autoLevel: 2, auto: { low: 0, high: 0, cool: 0 } };
  applyQuality(world, qualityName);

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize); resize();
  return world;
}

// The light of a course: the alpine course (1,500 m up) has a stronger sun, a deeper blue sky, sharper
// shadows and clearer air close by. Everything else keeps the parkland light it had.
const THEMES = {
  parkland: { turbidity: 3.2, rayleigh: 1.25, mie: 0.004, clouds: 0.38, sun: 2.9, hemi: 1.75, fogNear: 180, fogFar: 1500, fog: 0xc4d8e6, shadow: 1, exposure: 0.62 },
  alpine: { turbidity: 1.6, rayleigh: 0.62, mie: 0.0025, clouds: 0.22, sun: 3.5, hemi: 1.45, fogNear: 600, fogFar: 4200, fog: 0xb9d0e8, shadow: 0.55, exposure: 0.6 },
  // the coast: bright, warm, slightly hazy Mediterranean sun, soft shadows, a hazy horizon (the mountains far off)
  coastal: { turbidity: 4.2, rayleigh: 1.4, mie: 0.006, clouds: 0.2, sun: 3.2, hemi: 1.6, fogNear: 500, fogFar: 5200, fog: 0xc9d9e2, shadow: 0.8, exposure: 0.64, sunColor: 0xfff2dc },
  // ... and the golden evening: a low, warm sun and long pine shadows (lighting only, no weather)
  coastalGold: { turbidity: 6, rayleigh: 2.2, mie: 0.009, clouds: 0.25, sun: 2.6, hemi: 1.15, fogNear: 450, fogFar: 4800, fog: 0xe4cfae, shadow: 0.9, exposure: 0.66, sunColor: 0xffc27a, elev: 11, az: -70 },
};
const BASE_SUN = SUN_DIR.clone();
export function setSceneTheme(world, theme) {
  const T = THEMES[theme] || THEMES.parkland;
  if (world.theme === (THEMES[theme] ? theme : 'parkland')) return;
  world.theme = THEMES[theme] ? theme : 'parkland';
  const u = world.sky.material.uniforms;
  u.turbidity.value = T.turbidity; u.rayleigh.value = T.rayleigh; u.mieCoefficient.value = T.mie;
  if (u.cloudCoverage) u.cloudCoverage.value = T.clouds;
  world.sun.intensity = T.sun; world.hemi.intensity = T.hemi;
  world.sun.color.setHex(T.sunColor || 0xffffff);
  if (T.elev != null) { const e = T.elev * Math.PI / 180, a = T.az * Math.PI / 180; SUN_DIR.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize(); } else SUN_DIR.copy(BASE_SUN);
  if (u.sunPosition) u.sunPosition.value.copy(SUN_DIR).multiplyScalar(1000);
  world.scene.fog.near = T.fogNear; world.scene.fog.far = T.fogFar; world.scene.fog.color.setHex(T.fog);
  world.renderer.toneMappingExposure = T.exposure;
  world.shadowSharp = T.shadow;
  applyQuality(world, world.qualityName);
}

export function applyQuality(world, name) {
  const q = qualityOf(world, name);
  world.quality = q; world.qualityName = name;
  world.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
  const s = world.sun.shadow;
  world.sun.castShadow = q.shadowSize > 0;
  if (q.shadowSize > 0 && s.mapSize.x !== q.shadowSize) {
    s.mapSize.set(q.shadowSize, q.shadowSize);
    if (s.map) { s.map.dispose(); s.map = null; }
  }
  s.radius = q.shadowRadius * (world.shadowSharp || 1);
  const c = s.camera, r = q.shadowRange;
  c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 1; c.far = 600; c.updateProjectionMatrix();
}

// Called every frame: keep the shadow box centred on the action, the sky dome on the camera.
// Auto quality: call once a frame with the frame time. Returns true when it changed the level.
export function autoQuality(world, dt) {
  if (world.qualityName !== 'auto' || dt <= 0) return false;
  const a = world.auto, fps = 1 / dt;
  a.cool = Math.max(0, a.cool - dt);
  a.low = fps < 50 ? a.low + dt : 0;
  a.high = fps > 58 ? a.high + dt : 0;
  let lv = world.autoLevel;
  if (a.low > 3 && lv < AUTO_LEVELS.length - 1 && !a.cool) lv++;
  else if (a.high > 3 && lv > 0 && !a.cool) lv--;
  if (lv === world.autoLevel) return false;
  world.autoLevel = lv; a.low = a.high = 0; a.cool = 2;
  applyQuality(world, 'auto');
  return true;
}

export function updateWorld(world, focus, time) {
  const { sun, camera, sky, glow, glow2 } = world;
  // snap the shadow centre to whole shadow-map texels so shadows don't shimmer as it moves
  const r = world.quality.shadowRange, texel = 2 * r / (world.quality.shadowSize || 1024);
  const f = world.shadowFocus.copy(focus);
  // project focus into light space axes to snap
  const lx = new THREE.Vector3().crossVectors(SUN_DIR, new THREE.Vector3(0, 1, 0)).normalize();
  const ly = new THREE.Vector3().crossVectors(lx, SUN_DIR).normalize();
  const a = Math.round(f.dot(lx) / texel) * texel - f.dot(lx), b = Math.round(f.dot(ly) / texel) * texel - f.dot(ly);
  f.addScaledVector(lx, a).addScaledVector(ly, b);
  sun.target.position.copy(f);
  sun.position.copy(f).addScaledVector(SUN_DIR, 300);
  sky.position.copy(camera.position);
  glow.position.copy(camera.position).addScaledVector(SUN_DIR, 3000);
  glow2.position.copy(camera.position).addScaledVector(SUN_DIR, 2900);
  if (sky.material.uniforms.time) sky.material.uniforms.time.value = time;
}

// Layered hills and mountains around the horizon, coloured towards the haze with distance.
export function buildHorizon(scene, center = { x: 0, z: -150 }, seed = 7) {
  const g = new THREE.Group();
  const rnd = mulberry32(seed);
  const layers = [
    { r: 2300, base: -40, h: 380, rough: 0.55, col: 0x9db2c6, top: 0xb9c9d8, n: 160 }, // far mountains, blue-grey
    { r: 1800, base: -30, h: 230, rough: 0.5, col: 0x7f9bb0, top: 0x9fb6c8, n: 150 },
    { r: 1350, base: -20, h: 120, rough: 0.35, col: 0x5d7f78, top: 0x7c9a92, n: 140 },  // nearer hills, green-grey
    { r: 1000, base: -15, h: 70, rough: 0.25, col: 0x4c6f4f, top: 0x678a64, n: 130 },
  ];
  for (const L of layers) {
    const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];
    const pos = [], col = [], idx = [];
    const cBase = new THREE.Color(L.col), cTop = new THREE.Color(L.top), cFog = FOG_COLOR.clone();
    for (let i = 0; i <= L.n; i++) {
      const a = i / L.n * Math.PI * 2;
      let h = 0.5 + 0.3 * Math.sin(a * 3 + ph[0]) + 0.2 * Math.sin(a * 7 + ph[1]) + L.rough * 0.25 * Math.sin(a * 17 + ph[2]) + L.rough * 0.18 * Math.sin(a * 31 + ph[3]);
      // jagged peaks: a sharp random offset on every vertex (low-poly facets)
      h += (rnd() - 0.5) * L.rough * 0.35;
      h = Math.max(0.08, h) * L.h;
      const x = center.x + Math.sin(a) * L.r, z = center.z - Math.cos(a) * L.r;
      pos.push(x, L.base, z, x, L.base + h, z);
      const cb = cBase.clone().lerp(cFog, 0.55), ct = cTop.clone().lerp(cFog, 0.2);
      col.push(cb.r, cb.g, cb.b, ct.r, ct.g, ct.b);
      if (i < L.n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.renderOrder = -0.5;
    g.add(m);
  }
  scene.add(g);
  return g;
}
