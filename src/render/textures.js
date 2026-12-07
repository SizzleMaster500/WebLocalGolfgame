// textures.js: every texture in the game is generated here in code, so no image files are needed.
import * as THREE from 'three';
import { mulberry32 } from '../physics.js';
import { fitFontSize } from './signFit.js';

// Tileable value noise. Returns a Float32Array of size*size values in 0..1.
function tileNoise(size, period, octaves, seed) {
  const rnd = mulberry32(seed), out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const p = period << o, lat = new Float32Array(p * p);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * p, fy = y / size * p, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = lat[(iy % p) * p + ix % p], b = lat[(iy % p) * p + (ix + 1) % p];
      const c = lat[((iy + 1) % p) * p + ix % p], d = lat[((iy + 1) % p) * p + (ix + 1) % p];
      out[y * size + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty);
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

let noiseTex = null;
// R: fine grass grain, G: medium blotches, B: large patches, A: speckle
export function getNoiseTexture() {
  if (noiseTex) return noiseTex;
  const S = 256, r = tileNoise(S, 32, 3, 11), g = tileNoise(S, 8, 4, 23), b = tileNoise(S, 4, 3, 37);
  const rnd = mulberry32(99), data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255; data[i * 4 + 2] = b[i] * 255; data[i * 4 + 3] = rnd() * 255;
  }
  noiseTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.anisotropy = 4; noiseTex.needsUpdate = true;
  return noiseTex;
}

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

// Artificial turf mat with white tee markings.
export function matTexture() {
  return canvasTex(256, 352, (g, w, h) => {
    g.fillStyle = '#3f8f3a'; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(5);
    for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(20,70,25,0.35)' : 'rgba(140,210,120,0.25)'; g.fillRect(rnd() * w, rnd() * h, 1.5, 3); }
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 5;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.77, 40); g.lineTo(w * 0.77, h - 40); g.stroke(); // target line
  });
}

// Artificial turf for the hitting deck around the mats (tiles seamlessly)
export function turfTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#3c6d36'; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(12);
    for (let i = 0; i < 5000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(18,55,20,0.35)' : 'rgba(120,180,100,0.22)'; g.fillRect(rnd() * w, rnd() * h, 1.2, 2.5); }
  }, { repeat: true });
}

export function woodTexture(base = '#9a6a3c') {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(8);
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, w, 2);
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,35,15' : '200,150,100'},0.18)`; g.fillRect(rnd() * w, y + 2 + rnd() * 13, 20 + rnd() * 40, 1); }
    }
  }, { repeat: true });
}

// A sign board with big text (bay numbers and distance boards)
const signFont = px => `800 ${px}px system-ui, "Segoe UI", Arial, sans-serif`;
export function signTexture(lines, opts = {}) {
  const w = opts.w || 256, h = opts.h || 128;
  return canvasTex(w, h, (g) => {
    g.fillStyle = opts.bg || '#ffffff'; g.fillRect(0, 0, w, h);
    if (opts.border !== false) { g.strokeStyle = opts.borderColor || '#1d3b2a'; g.lineWidth = Math.max(6, w / 32); g.strokeRect(0, 0, w, h); }
    g.fillStyle = opts.fg || '#1d3b2a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((ln, i) => {
      const want = (i === 0 ? (opts.size || h * 0.62 / n * (n > 1 ? 1.25 : 1)) : h * 0.22);
      // shrink the font until the line fits across the board (long text used to be cut off at both ends)
      const size = fitFontSize(want, w * 0.86, px => { g.font = signFont(px); return g.measureText(ln).width; });
      g.font = signFont(size);
      const y = n === 1 ? h * 0.54 : (i === 0 ? h * 0.42 : h * 0.8);
      g.fillText(ln, w / 2, y);
    });
  });
}

// A golf ball: white with a pattern of soft dimple dots.
export function ballTexture() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 3; y < h; y += 6) for (let x = (y / 6 % 2) * 3; x < w; x += 6) {
      const gr = g.createRadialGradient(x, y, 0, x, y, 2.6);
      gr.addColorStop(0, 'rgba(150,160,170,0.55)'); gr.addColorStop(1, 'rgba(150,160,170,0)');
      g.fillStyle = gr; g.fillRect(x - 3, y - 3, 6, 6);
    }
  });
}

// Soft round blob, used for the ball shadow, dust puffs and the sun glow.
export function blobTexture(inner = 'rgba(0,0,0,0.55)', outer = 'rgba(0,0,0,0)') {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

// Net texture for the range's side netting (alpha mesh).
export function netTexture() {
  const t = canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(30,35,30,0.55)'; g.lineWidth = 2;
    for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
  }, { repeat: true });
  return t;
}

// Small soft dot used for green-reading arrows and particles
export function dotTexture() { return blobTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'); }
