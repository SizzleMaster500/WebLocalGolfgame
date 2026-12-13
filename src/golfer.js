// golfer.js: a chunky low-poly golfer built from simple shapes, with a club that changes with
// the selection and a swing pose driven by a single "swing angle".
//
// Golfer space (before placing in the world): the golfer faces +X (towards the ball),
// the target is towards -Z, up is +Y. A left-handed golfer is the same model mirrored in X.
import * as THREE from 'three';
import { mergeStatic } from './render/merge.js';
import * as CM from './render/clubModels.js';
import { smooth } from './physics.js';
import { resolveLook } from './cosmetics.js';
import { logoMaterial } from './render/logo.js';

const SKIN = 0xf1c09a;
const ARM_L = 0.62;                 // hub (between the shoulders) to hands
const UP_ARM = 0.31, FORE_ARM = 0.31;

export const CLUB_LEN = { D: 1.13, '3W': 1.07, '5W': 1.05, '7W': 1.03, '3i': 0.99, '4i': 0.98, '5i': 0.965, '6i': 0.95, '7i': 0.935, '8i': 0.92, '9i': 0.91, PW: 0.9, SW: 0.89, LW: 0.89, P: 0.86 };

function mat(color, opts = {}) { return new THREE.MeshLambertMaterial(Object.assign({ color }, opts)); }
function mesh(geo, m, cast = true) { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = false; return o; }

// A golf shoe. Its origin is the ball of the foot, on the bottom of the sole; the toe points +X.
// The front part sits on its own pivot (userData.toe) so the toe can bend when the heel lifts.
const SHOE_GEO = (() => {
  const box = (w, h, d, x, y) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, 0); return g; };
  const toeBox = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  toeBox.scale(0.105, 0.075, 0.064); toeBox.translate(0.0, 0.022, 0);
  const collar = new THREE.CylinderGeometry(0.06, 0.064, 0.05, 12); collar.scale(1.25, 1, 1); collar.translate(-0.125, 0.115, 0);
  return {
    sole: box(0.205, 0.024, 0.138, -0.1, 0.012), heel: box(0.075, 0.016, 0.13, -0.162, 0.012),
    upper: box(0.215, 0.08, 0.124, -0.0925, 0.064), collar,
    stripe: box(0.12, 0.016, 0.127, -0.085, 0.06), laces: box(0.085, 0.012, 0.06, -0.035, 0.104),
    toeSole: box(0.105, 0.022, 0.134, 0.052, 0.011), toeBox,
  };
})();
function buildShoe(M) {
  const G = SHOE_GEO, f = new THREE.Group(), toe = new THREE.Group();
  f.rotation.order = 'YXZ'; // yaw, then roll, then pitch about the shoe's own width
  const heel = mesh(G.heel, M.sole); heel.position.y = -0.008; // a raised heel: the rear sole sits a little higher
  f.add(mesh(G.sole, M.sole), heel, mesh(G.upper, M.shoe), mesh(G.collar, M.shoe), mesh(G.stripe, M.shoeTrim), mesh(G.laces, M.shoeTrim), toe);
  toe.add(mesh(G.toeSole, M.sole), mesh(G.toeBox, M.shoe));
  f.userData.toe = toe;
  return f;
}
const THUMB_GEO = (() => { const g = new THREE.BoxGeometry(0.03, 0.07, 0.03); g.translate(0, 0.075, 0); return g; })();
const FINGER_GEO = (() => { const g = new THREE.BoxGeometry(0.024, 0.085, 0.024); g.translate(0, 0.085, 0); return g; })();
// A beer can with our own label: "Fairway Lager", gold with a green band
let canMats = null;
export function buildCan() {
  if (!canMats) {
    let map = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
      x.fillStyle = '#e3b23c'; x.fillRect(0, 0, 128, 64);
      x.fillStyle = '#1f6b3a'; x.fillRect(0, 22, 128, 22);
      x.fillStyle = '#fff6d8'; x.font = 'bold 13px sans-serif'; x.textAlign = 'center'; x.fillText('FAIRWAY', 64, 38);
      x.fillStyle = '#7a4a12'; x.font = 'bold 9px sans-serif'; x.fillText('LAGER', 64, 56); x.fillText('LAGER', 0, 56); x.fillText('LAGER', 128, 56);
      map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    }
    const metal = mat(0xc8ccd2);
    canMats = [mat(0xffffff, map ? { map } : { color: 0xe3b23c }), metal, metal];
  }
  const can = mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.122, 14), canMats);
  can.scale.setScalar(1.45); can.position.set(0.02, 0.07, 0); // the golfers' hands are big: a bigger can reads better
  return can;
}
// VOLT: our own energy drink. A slim can, taller and thinner than the beer, silver and blue with a lightning bolt.
let voltMats = null;
export function buildVolt() {
  if (!voltMats) {
    let map = null;
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas'); c.width = 128; c.height = 96; const x = c.getContext('2d');
      const gr = x.createLinearGradient(0, 0, 0, 96); gr.addColorStop(0, '#e9eef3'); gr.addColorStop(0.5, '#aeb8c4'); gr.addColorStop(1, '#e2e7ee');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 96);
      x.fillStyle = '#1d5fd6'; x.fillRect(0, 30, 128, 36);
      for (const ox of [0, 64, 128]) { // the bolt, round the can
        x.fillStyle = '#ffe14a'; x.beginPath(); x.moveTo(ox + 4, 8); x.lineTo(ox - 9, 50); x.lineTo(ox + 1, 50); x.lineTo(ox - 6, 88); x.lineTo(ox + 12, 40); x.lineTo(ox + 2, 40); x.lineTo(ox + 10, 8); x.closePath(); x.fill();
      }
      x.fillStyle = '#fff'; x.font = 'bold 20px sans-serif'; x.textAlign = 'center'; x.fillText('VOLT', 32, 55); x.fillText('VOLT', 96, 55);
      map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    }
    const metal = mat(0xd4d9df);
    voltMats = [mat(0xffffff, map ? { map } : { color: 0x1d5fd6 }), metal, metal];
  }
  const can = mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.168, 14), voltMats);
  can.scale.setScalar(1.45); can.position.set(0.02, 0.09, 0);
  return can;
}
const ANKLE = new THREE.Vector3(-0.125, 0.11, 0); // where the shin meets the shoe, in shoe space
// Place a shoe: ball of the foot at (x, y, z) in body space. pitch > 0 lifts the toe (rocking on the heel),
// pitch < 0 lifts the heel (rocking on the ball); bend flexes the toe back towards flat. Returns the ankle point.
function placeShoe(f, x, y, z, yaw, pitch, bend = 0, roll = 0, out = new THREE.Vector3()) {
  if (pitch > 0) { x -= 0.2 * (1 - Math.cos(pitch)); y += 0.2 * Math.sin(pitch); } // pivot on the heel, not the ball
  f.position.set(x, y, z); f.rotation.set(roll, yaw, pitch);
  f.userData.toe.rotation.z = bend;
  f.updateMatrix();
  return out.copy(ANKLE).applyMatrix4(f.matrix);
}

const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 8);

// ---------- clothes: built once, shared by every golfer ----------
function canvasTex(w, h, draw, repeat) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
const CLOTH = {};
function cloth() {
  if (CLOTH.done) return CLOTH;
  CLOTH.done = true;
  // a light piqué knit: tiny raised dots (white, tinted by the shirt colour)
  CLOTH.pique = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; for (let y = 0; y < h; y += 4) for (let x = (y / 4 % 2) * 2; x < w; x += 4) g.fillRect(x, y, 2, 2); g.fillStyle = 'rgba(0,0,0,0.06)'; for (let y = 2; y < h; y += 4) g.fillRect(0, y, w, 1); }, 10);
  // the cap's six panels: seams, and small stitched air holes near the top of each panel
  CLOTH.capSeams = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { const x = (i / 6) * w; g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x - 1, 0, 2, h); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x - 3, 0, 1, h); g.fillRect(x + 2, 0, 1, h); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x + w / 12, h * 0.7, 1.6, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, 0, w, 3); // the band at the bottom edge
  });
  // the torso: a smooth lathe, narrower at the waist, tucked in at the belt (torso space, y up)
  const prof = [[0.0, -0.07], [0.168, -0.065], [0.172, -0.02], [0.162, 0.06], [0.172, 0.18], [0.192, 0.3], [0.2, 0.4], [0.197, 0.47], [0.175, 0.53], [0.13, 0.575], [0.085, 0.598], [0.0, 0.6]].map(([r, y]) => new THREE.Vector2(r, y));
  CLOTH.torso = new THREE.LatheGeometry(prof, 20); CLOTH.torso.scale(0.78, 1, 1.12); CLOTH.torso.computeVertexNormals();
  // a small fold where the shirt tucks into the belt
  CLOTH.tuck = new THREE.TorusGeometry(0.168, 0.008, 5, 20); CLOTH.tuck.rotateX(Math.PI / 2); CLOTH.tuck.scale(0.78, 1, 1.12); CLOTH.tuck.translate(0, -0.035, 0);
  // the polo collar: a band round the neck and two flaps folded down at the front; a placket with buttons
  CLOTH.collarBand = new THREE.CylinderGeometry(0.084, 0.09, 0.04, 16, 1, true); CLOTH.collarBand.translate(0, 0.6, 0);
  const flap = new THREE.BoxGeometry(0.085, 0.006, 0.058); flap.translate(0.04, 0, 0);
  CLOTH.flaps = [-1, 1].map(sd => { const f = flap.clone(); f.rotateY(-sd * 0.42); f.rotateZ(-0.9); f.translate(0.07, 0.598, sd * 0.03); return f; });
  CLOTH.placket = new THREE.BoxGeometry(0.006, 0.11, 0.032); CLOTH.placket.rotateZ(0.35); CLOTH.placket.translate(0.135, 0.505, 0);
  CLOTH.button = new THREE.SphereGeometry(0.0065, 6, 4);
  // short sleeves, in the upper arm's unit space (the arm runs from the shoulder at y -0.5 to the elbow at +0.5):
  // the sleeve covers the top half and widens a little to a hem
  CLOTH.sleeve = new THREE.CylinderGeometry(1.22, 1.42, 0.52, 12, 1, true); CLOTH.sleeve.translate(0, -0.5 + 0.26, 0);
  CLOTH.hem = new THREE.CylinderGeometry(1.48, 1.48, 0.07, 12, 1, true); CLOTH.hem.translate(0, -0.5 + 0.52, 0);
  // the cap: a six-panel crown (lathe), a curved brim, a button and the strap at the back (cap space: x forward)
  const cp = [[0.166, 0.0], [0.165, 0.035], [0.155, 0.08], [0.13, 0.12], [0.09, 0.148], [0.04, 0.162], [0.0, 0.166]].map(([r, y]) => new THREE.Vector2(r, y));
  CLOTH.crown = new THREE.LatheGeometry(cp, 24);
  { const p = CLOTH.crown.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) p.setY(i, p.getY(i) * (1 + 0.08 * p.getX(i) / 0.166)); CLOTH.crown.computeVertexNormals(); } // a slightly taller front
  CLOTH.button2 = new THREE.SphereGeometry(0.014, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2); CLOTH.button2.scale(1, 0.5, 1); CLOTH.button2.translate(0, 0.164, 0);
  // the brim: a crescent in front of the crown, bent down at the sides and a little at the front
  const outer = [], inner = [], N = 16;
  for (let i = 0; i <= N; i++) { const t = -Math.PI / 2 + Math.PI * i / N; outer.push([0.05 + 0.2 * Math.cos(t), 0.152 * Math.sin(t)]); }
  for (let i = N; i >= 0; i--) { const t = -1.15 + 2.3 * i / N; inner.push([0.158 * Math.cos(t), 0.158 * Math.sin(t)]); } // the inner edge sits just inside the crown wall, so there is no gap
  const bshape = new THREE.Shape(); [...outer, ...inner].forEach(([x, z], i) => (i ? bshape.lineTo(x, -z) : bshape.moveTo(x, -z)));
  // The brim droops more the further it is from the crown, and not at all at its inner edge. (It used to droop by the sideways
  // distance alone, so the inner edge dropped 3.5 cm at the sides, below the crown: the brim hung away from the cap.)
  const bend = g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.max(0, Math.hypot(x, z) - 0.166); p.setY(i, p.getY(i) - 3.4 * d * d - 0.35 * d * Math.min(1, Math.abs(z) / 0.1)); } g.computeVertexNormals(); return g; };
  const top = new THREE.ShapeGeometry(bshape, 4); top.rotateX(-Math.PI / 2); // face up
  { const p = top.attributes.position, uv = top.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.17) / 0.42, (p.getZ(i) + 0.17) / 0.34); }
  CLOTH.brimTop = bend(top);
  const under = new THREE.ShapeGeometry(bshape, 4); under.rotateX(Math.PI / 2); under.translate(0, -0.004, 0); // face down, a touch lower
  { const p = under.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -p.getZ(i)); } // (keep the same outline after flipping)
  CLOTH.brimUnder = bend(under);
  CLOTH.brimEdge = (() => { const pts = outer.map(([x, z]) => new THREE.Vector3(x, 0, z)); const c = new THREE.CatmullRomCurve3(pts); const t = new THREE.TubeGeometry(c, 24, 0.0028, 4, false); return bend(t); })();
  // stitching on the brim, a line following the outer edge just inside it
  CLOTH.stitch = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,0.3)'; g.setLineDash([3, 3]); g.lineWidth = 1.5; g.beginPath();
    outer.forEach(([x, z], i) => { const X = 0.05 + (x - 0.05) * 0.86, Z = z * 0.86, u = (X + 0.17) / 0.42 * w, v = (1 - (Z + 0.17) / 0.34) * h; i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.stroke();
  });
  CLOTH.strap = new THREE.BoxGeometry(0.012, 0.016, 0.085); CLOTH.strap.translate(-0.163, 0.012, 0);
  CLOTH.gap = new THREE.CircleGeometry(0.03, 10, 0, Math.PI); CLOTH.gap.rotateY(-Math.PI / 2); CLOTH.gap.translate(-0.166, 0.022, 0);
  CLOTH.logoCap = new THREE.CircleGeometry(0.036, 20); CLOTH.logoChest = new THREE.CircleGeometry(0.03, 20);
  CLOTH.buckle = new THREE.BoxGeometry(0.008, 0.032, 0.045);
  return CLOTH;
}
// shirt patterns: plain piqué, thin stripes, or plain with the shoulders in a second colour (Mx.shoulder)
const shirtTexes = {};
function shirtTex(pattern) {
  const C = cloth(); if (pattern !== 'stripes') return C.pique;
  return shirtTexes.stripes || (shirtTexes.stripes = canvasTex(32, 32, (g, w, h) => { g.drawImage(C.pique.image, 0, 0); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, 12, w, 4); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 28, w, 2); }, 6));
}
const isDark = hex => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.45; };
const Y = new THREE.Vector3(0, 1, 0);
// Stretch a unit cylinder between two points
function setLimb(o, a, b, r) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(Y, d.multiplyScalar(1 / (L || 1)));
  o.scale.set(r, L, r);
}
// Two-bone IK: elbow position for shoulder S, hand H, bending towards pole
function elbow(S, H, pole) {
  const d = new THREE.Vector3().subVectors(H, S); let L = d.length();
  const max = (UP_ARM + FORE_ARM) * 0.999; d.normalize();
  if (L > max) L = max;
  const a = (UP_ARM * UP_ARM - FORE_ARM * FORE_ARM + L * L) / (2 * L), h = Math.sqrt(Math.max(0, UP_ARM * UP_ARM - a * a));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return S.clone().addScaledVector(d, a).addScaledVector(p, h);
}

// the simple club's shared pieces (far away golfers)
const SIMPLE = { shafts: new Map(), shaft(len) { const k = len.toFixed(2); if (!this.shafts.has(k)) this.shafts.set(k, new THREE.CylinderGeometry(0.0055, 0.0075, len - 0.25, 6)); return this.shafts.get(k); }, grip: new THREE.CylinderGeometry(0.0125, 0.011, 0.27, 8) };
const kind2off = k => (k === 'wood' ? 0.06 : k === 'putter' ? 0.055 : 0.04); // heel to the middle of the face

function buildClubHead(kind, id, L) {
  const g = new THREE.Group();
  if (kind === 'wood') {
    const big = id === 'D' ? 1 : id === '3W' ? 0.8 : id === '5W' ? 0.74 : 0.7;
    const head = mesh(new THREE.SphereGeometry(1, 14, 10), mat(id === 'D' ? L.wood : L.fairwayWood));
    head.scale.set(0.065 * big, 0.032 * big, 0.052 * big); head.position.set(0.06 * big, 0.03 * big, 0.012);
    const face = mesh(new THREE.BoxGeometry(0.1 * big, 0.045 * big, 0.004), mat(L.face));
    face.position.set(0.06 * big, 0.028 * big, -0.038 * big);
    const crown = mesh(new THREE.SphereGeometry(0.008, 6, 4), mat(L.accent)); crown.position.set(0.06 * big, 0.06 * big, 0.0); // alignment dot
    g.add(head, face, crown);
  } else if (kind === 'putter') {
    const blade = mesh(new THREE.BoxGeometry(0.11, 0.028, 0.03), mat(L.putter)); blade.position.set(0.055, 0.016, 0);
    const back = mesh(new THREE.BoxGeometry(0.06, 0.018, 0.035), mat(L.putterBack)); back.position.set(0.055, 0.012, 0.03);
    const line = mesh(new THREE.BoxGeometry(0.003, 0.003, 0.05), mat(0xffffff), false); line.position.set(0.055, 0.031, 0.02);
    g.add(blade, back, line);
  } else {
    const wedge = kind === 'wedge';
    const blade = mesh(new THREE.BoxGeometry(0.078, wedge ? 0.058 : 0.046, 0.016), mat(L.iron));
    blade.position.set(0.045, wedge ? 0.03 : 0.024, 0.004);
    blade.rotation.x = -(wedge ? 0.6 : 0.3); // loft
    const cavity = mesh(new THREE.BoxGeometry(0.06, 0.026, 0.006), mat(L.cavity)); cavity.position.set(0.045, 0.022, 0.014); cavity.rotation.x = blade.rotation.x;
    g.add(blade, cavity);
  }
  return g;
}

// A commentator's suit, laid on the torso (torso space: x forward, z to the right): the shirt showing in
// the jacket's V, a tie, the two lapels and the jacket buttons. Each piece follows the chest's curve.
const TORSO_PROF = [[0.172, -0.02], [0.162, 0.06], [0.172, 0.18], [0.192, 0.3], [0.2, 0.4], [0.197, 0.47], [0.175, 0.53], [0.13, 0.575], [0.085, 0.598]];
function chestX(y, z) { // the front of the torso lathe at height y, z to the side
  let r = TORSO_PROF[0][0];
  for (let i = 1; i < TORSO_PROF.length; i++) { const [r0, y0] = TORSO_PROF[i - 1], [r1, y1] = TORSO_PROF[i]; if (y <= y1) { r = r0 + (r1 - r0) * Math.max(0, (y - y0) / (y1 - y0)); break; } r = r1; }
  const a = 0.78 * r, b = 1.12 * r; return a * Math.sqrt(Math.max(0, 1 - (z / b) ** 2));
}
// a strip down the chest: rows of [y, zLeft, zRight], lifted off the cloth by off
function chestStrip(rows, off) {
  const pos = [], idx = [];
  rows.forEach(([y, z0, z1], i) => { for (const z of [z0, z1]) pos.push(chestX(y, z) + off, y, z); if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function suitGeometry() {
  const n = 7, V = (k) => { const t = k / (n - 1); return [0.565 - t * 0.25, 0.062 * (1 - t)]; }; // the V: from the collar to the top button
  const rows = (w0, w1, off) => Array.from({ length: n }, (_, k) => { const [y, h] = V(k); return [y, w0(h, k), w1(h, k)]; });
  return {
    shirt: chestStrip(rows(h => -h - 0.004, h => h + 0.004), 0.004),
    tie: chestStrip(Array.from({ length: n }, (_, k) => { const t = k / (n - 1), y = 0.555 - t * 0.25, w = k === 0 ? 0.012 : 0.011 + t * 0.012; return [y, -w, w]; }), 0.008),
    lapels: [-1, 1].map(sd => chestStrip(rows((h, k) => sd < 0 ? -h - 0.04 + k * 0.002 : h, (h, k) => sd < 0 ? -h : h + 0.04 - k * 0.002), 0.009)),
    knot: (() => { const g = new THREE.BoxGeometry(0.02, 0.026, 0.03); g.translate(chestX(0.56, 0) + 0.01, 0.556, 0); return g; })(),
    buttons: [0.29, 0.22].map(y => { const g = new THREE.SphereGeometry(0.011, 6, 4); g.translate(chestX(y, 0) + 0.005, y, 0); return g; }),
  };
}
// the commentator's headset, in head space: a band over the top, an ear cup each side, a microphone arm
function headsetGeometry() {
  const band = new THREE.TorusGeometry(0.172, 0.009, 5, 18, Math.PI); band.rotateY(Math.PI / 2); band.translate(0.0, 0.15, 0); // half a ring, over the top from ear to ear
  const cups = [-1, 1].map(sd => { const c = new THREE.CylinderGeometry(0.045, 0.045, 0.028, 12); c.rotateX(Math.PI / 2); c.translate(0.0, 0.14, sd * 0.172); return c; });
  const arm = new THREE.CylinderGeometry(0.006, 0.006, 0.17, 5); arm.rotateX(Math.PI / 2); arm.rotateY(0.85); arm.translate(0.075, 0.1, 0.145);
  const mic = new THREE.SphereGeometry(0.016, 8, 6); mic.translate(0.142, 0.085, 0.085);
  return [band, ...cups, arm, mic];
}

export class Golfer {
  constructor(opts = {}) {
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // everything except the placement transform
    this.root.add(this.body);
    // colours come from the player's look (cosmetics.js); shirt / trousers / cap can be overridden
    this.look = opts.look || resolveLook({ color: opts.shirt });
    this.noCap = !!opts.noCap; // bare-headed (the commentators), with hair on top
    const suit = opts.suit || null; // { shirt, tie }: a suit jacket (the look's shirt colour), shirt and tie
    this.mats = {
      shirt: mat(opts.shirt || this.look.shirt), trousers: mat(opts.trousers || this.look.trousers), skin: mat(SKIN),
      shoe: mat(this.look.shoe || 0xf7f7f2), shoeTrim: mat(this.look.shoeTrim || 0x2a2f3a), sole: mat(0xc9ccd0), cap: mat(opts.cap || this.look.cap), glove: mat(0xffffff), hair: mat(0x4a3322),
      dark: mat(0x1d1f23), shaft: mat(this.look.shaft), grip: mat(this.look.grip),
      buckle: new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.9, roughness: 0.3 }),
    };
    const CL = cloth(), Mx = this.mats;
    Mx.shirt.map = shirtTex(this.look.shirtPattern); Mx.shoulder = mat(this.look.shirtPattern === 'twotone' ? (this.look.collar || this.look.shirt) : (opts.shirt || this.look.shirt), { map: CL.pique }); Mx.collar = mat(this.look.collar || opts.shirt || this.look.shirt, { map: CL.pique });
    Mx.capCrown = mat(opts.cap || this.look.cap, { map: CL.capSeams }); Mx.brim = mat(this.look.brim || opts.cap || this.look.cap, { map: CL.stitch });
    Mx.brimUnder = mat(new THREE.Color(this.look.brim || opts.cap || this.look.cap).multiplyScalar(0.55)); Mx.button = mat(0xf4f4f0);
    const M = this.mats, CLT = cloth();
    // feet
    this.feet = [buildShoe(M), buildShoe(M)];
    this.feet.forEach(f => this.body.add(f));
    // legs: thigh and shin on each side, with a knee ball
    this.legs = [0, 1].map(() => ({ thigh: mesh(UNIT_CYL, M.trousers), shin: mesh(UNIT_CYL, M.trousers), knee: mesh(new THREE.SphereGeometry(0.085, 8, 6), M.trousers) }));
    this.legs.forEach(l => this.body.add(l.thigh, l.shin, l.knee));
    // pelvis
    this.pelvis = new THREE.Group(); this.pelvis.position.set(-0.04, 0.93, 0); this.body.add(this.pelvis);
    const hips = mesh(new THREE.SphereGeometry(1, 12, 8), M.trousers); hips.scale.set(0.15, 0.13, 0.21); this.pelvis.add(hips);
    const belt = mesh(new THREE.CylinderGeometry(1, 1, 0.04, 12), M.dark); belt.scale.set(0.15, 1, 0.205); belt.position.y = 0.07; this.pelvis.add(belt);
    const buckle = mesh(CLT.buckle, M.buckle, false); buckle.position.set(0.152, 0.07, 0); this.pelvis.add(buckle);
    // torso (child of the pelvis): tilts forward, then turns about the spine
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.05, 0); this.pelvis.add(this.torso);
    // the polo: a smooth body tucked in at the belt, a collar band with two flaps, a placket with buttons, our logo on the left chest
    this.torso.add(mesh(CLT.torso, M.shirt), mesh(CLT.tuck, M.shirt, false), mesh(CLT.collarBand, M.collar));
    CLT.flaps.forEach(f => this.torso.add(mesh(f, M.collar, false)));
    if (suit) { // the jacket's V with the shirt and tie, the lapels, two buttons
      const SG = suitGeometry(), lapel = mat(new THREE.Color(this.look.shirt).multiplyScalar(0.8)), tie = mat(suit.tie);
      this.torso.add(mesh(SG.shirt, M.collar, false), mesh(SG.tie, tie, false), mesh(SG.knot, tie, false));
      SG.lapels.forEach(g => this.torso.add(mesh(g, lapel, false))); SG.buttons.forEach(g => this.torso.add(mesh(g, M.dark, false)));
    } else {
      this.torso.add(mesh(CLT.placket, M.collar, false));
      for (const by of [0.535, 0.495]) { const b = mesh(CLT.button, M.button, false); b.position.set(0.15 - (0.535 - by) * 0.35, by, 0); this.torso.add(b); }
      const chestLogo = new THREE.Mesh(CLT.logoChest, logoMaterial(64, isDark(this.look.shirt) ? 'light' : 'dark'));
      chestLogo.position.set(0.152, 0.42, -0.085); chestLogo.rotation.set(0, Math.PI / 2, -0.1); this.torso.add(chestLogo); this.chestLogo = chestLogo;
    }
    this.shoulderAnchors = [new THREE.Object3D(), new THREE.Object3D()]; // 0 = lead (target side, -Z), 1 = trail
    this.shoulderAnchors[0].position.set(0.0, 0.5, -0.22); this.shoulderAnchors[1].position.set(0.0, 0.5, 0.22);
    this.shoulderAnchors.forEach(a => this.torso.add(a));
    const shoulderBalls = this.shoulderAnchors.map(a => { const s = mesh(new THREE.SphereGeometry(0.085, 10, 8), M.shoulder); a.add(s); return s; }); // (inside the sleeve tops)
    this.hubAnchor = new THREE.Object3D(); this.hubAnchor.position.set(0, 0.48, 0); this.torso.add(this.hubAnchor);
    // head with cap
    this.head = new THREE.Group(); this.head.position.set(0.03, 0.66, 0); this.torso.add(this.head);
    const neck = mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 8), M.skin); neck.position.y = 0.0; this.head.add(neck);
    const skull = mesh(new THREE.SphereGeometry(0.155, 14, 12), M.skin); skull.position.set(0.02, 0.15, 0); this.head.add(skull);
    const hair = mesh(new THREE.SphereGeometry(0.158, 12, 10, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.35), M.hair); hair.position.set(0.0, 0.15, 0); hair.rotation.z = 0.5; this.head.add(hair);
    M.hairD = mat(0x4a3322, { side: THREE.DoubleSide }); // hair that hangs as a curtain (seen from both sides)
    this.buildHair(); this.buildBottoms();
    // the cap: six panels with seams, a button on top, a curved brim with stitching (darker underneath),
    // the strap at the back, and our logo on the front. It sits down a little at the front.
    if (this.noCap) for (const g of headsetGeometry()) this.head.add(mesh(g, M.dark, false)); // (bare-headed: the commentators, with headsets)
    else {
    const cap = new THREE.Group(); cap.position.set(0.02, 0.17, 0); cap.rotation.z = -0.1; this.head.add(cap);
    cap.add(mesh(CLT.crown, M.capCrown), mesh(CLT.button2, M.capCrown, false), mesh(CLT.brimTop, M.brim), mesh(CLT.brimUnder, M.brimUnder, false), mesh(CLT.brimEdge, M.brim, false), mesh(CLT.strap, M.dark, false), mesh(CLT.gap, M.hair, false));
    const capLogo = new THREE.Group(); capLogo.position.set(0.168, 0.058, 0); capLogo.rotation.z = 0.34;
    const cl = new THREE.Mesh(CLT.logoCap, logoMaterial(128, this.look.capLogo || (isDark(opts.cap || this.look.cap) ? 'light' : 'dark'))); cl.rotation.y = Math.PI / 2; capLogo.add(cl); cap.add(capLogo); this.capLogo = cl;
    }
    const nose = mesh(new THREE.SphereGeometry(0.03, 6, 5), M.skin); nose.position.set(0.17, 0.13, 0); this.head.add(nose);
    [-1, 1].forEach(s => { const ear = mesh(new THREE.SphereGeometry(0.035, 6, 5), M.skin); ear.position.set(0.0, 0.14, s * 0.155); this.head.add(ear); });
    // arms (positioned every frame by IK, in body space)
    this.arms = [0, 1].map(i => ({
      upper: mesh(UNIT_CYL, M.skin), fore: mesh(UNIT_CYL, M.skin), elbow: mesh(new THREE.SphereGeometry(0.052, 8, 6), M.skin),
      hand: mesh(new THREE.SphereGeometry(0.058, 8, 6), i === 0 ? M.glove : M.skin),
    }));
    this.arms.forEach(a => { this.body.add(a.upper, a.fore, a.elbow, a.hand); a.upper.add(mesh(CLT.sleeve, M.shoulder), mesh(CLT.hem, M.shoulder, false)); }); // short sleeves ride on the upper arm
    if (suit) this.arms.forEach(a => { a.upper.material = a.fore.material = a.elbow.material = M.shoulder; a.hand.material = M.skin; }); // long sleeves, no glove
    // little shapes for gestures, on the right hand (hidden until an emote needs them): a thumb, a raised finger, a beer can
    this.handBits = new THREE.Group(); this.body.add(this.handBits);
    this.thumb = mesh(THUMB_GEO, M.skin); this.finger = mesh(FINGER_GEO, M.skin);
    this.can = buildCan(); this.volt = buildVolt(); this.handBits.add(this.thumb, this.finger, this.can, this.volt);
    this.thumb.visible = this.finger.visible = this.can.visible = this.volt.visible = false;
    this.holdCan = false; // set by the beer code (B3): the can stays in the hand
    this.holdVolt = false; // ...and it's a VOLT, not a beer
    // club
    this.club = new THREE.Group(); this.body.add(this.club);
    this.clubHeadAnchor = new THREE.Object3D();
    this.v = { hub: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3(0, 0, 1), n: new THREE.Vector3() };
    this.handed = 'right';
    this.setClub({ id: '7i', kind: 'iron' });
    // fewer draw calls: the parts that never move relative to each other become one mesh per material
    // (the head and its cap, the chest and shoulders, the hips, each shoe except its bending toe)
    mergeStatic(this.head); mergeStatic(this.torso, [this.head]); mergeStatic(this.pelvis, [this.torso]);
    this.feet.forEach(f => mergeStatic(f, [f.userData.toe]));
    // a small rangefinder, held up to the eye (applyEmote 9): a dark box with a lens, in front of the face
    this.rfDev = new THREE.Group(); this.rfDev.visible = false; this.rfDev.position.set(0.25, 0.15, 0); this.head.add(this.rfDev);
    const rfBody = mesh(new THREE.BoxGeometry(0.07, 0.06, 0.11), M.dark); this.rfDev.add(rfBody);
    const lens = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.02, 10), mat(0x6f8fa8)); lens.rotation.z = Math.PI / 2; lens.position.set(0.045, 0.005, 0.025); this.rfDev.add(lens);
    // remember the last base pose, so a gesture can be laid over it even when nothing re-posed the golfer this frame
    for (const n of ['pose', 'poseWalk', 'poseJump', 'poseSeated']) {
      const f = this[n];
      this[n] = (...a) => { this._last = [n, a]; this._fresh = true; return f.apply(this, a); };
    }
    this.pose(0);
  }

  // Apply a resolved look (see cosmetics.js): clothes, shaft, grip and club heads
  setLook(look) {
    this.look = look; this.buildHair(); this.buildBottoms();
    this.mats.shirt.color.set(look.shirt); this.mats.trousers.color.set(look.trousers); this.mats.cap.color.set(look.cap);
    this.mats.capCrown.color.set(look.cap); this.mats.brim.color.set(look.brim || look.cap); this.mats.brimUnder.color.set(new THREE.Color(look.brim || look.cap).multiplyScalar(0.55)); this.mats.collar.color.set(look.collar || look.shirt);
    // the shirt pattern, the shoulders (two-tone), and the logos light or dark to show up on the cloth
    this.mats.shirt.map = shirtTex(look.shirtPattern); this.mats.shirt.needsUpdate = true;
    this.mats.shoulder.color.set(look.shirtPattern === 'twotone' ? (look.collar || look.shirt) : look.shirt);
    if (this.chestLogo) this.chestLogo.material = logoMaterial(64, isDark(look.shirt) ? 'light' : 'dark');
    if (this.capLogo) this.capLogo.material = logoMaterial(128, look.capLogo || (isDark(look.cap) ? 'light' : 'dark'));
    this.mats.shaft.color.set(look.shaft); this.mats.grip.color.set(look.grip);
    if (this.mats.skirt) this.mats.skirt.color.set(look.trousers);
    const id = this.clubId; this.clubId = null; if (id) this.setClub({ id, kind: this.clubKind });
  }

  // Hair: short (just the cap line), or long and loose, a ponytail, a long braid, or a bun (looks only)
  buildHair() {
    const M = this.mats, st = this.look.hairStyle || 'short', col = this.look.hairColor ?? 0x4a3322;
    M.hair.color.set(col); M.hairD.color.set(col);
    if (this.hairGroup) { this.head.remove(this.hairGroup); this.hairGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    const g = new THREE.Group(); this.hairGroup = g; this.head.add(g);
    const back = (sx, sy, sz, x, y) => { const m = mesh(new THREE.SphereGeometry(1, 12, 10), M.hair, false); m.scale.set(sx, sy, sz); m.position.set(x, y, 0); g.add(m); return m; };
    if (this.noCap) { // no cap: hair over the top of the head, a little back from the forehead
      const top = mesh(new THREE.SphereGeometry(0.163, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), M.hair, false); top.position.set(0.005, 0.155, 0); top.rotation.z = 0.32; g.add(top);
    }
    if (st === 'long') {
      back(0.1, 0.17, 0.158, -0.06, 0.13);
      const cur = mesh(new THREE.CylinderGeometry(0.17, 0.115, 0.44, 14, 1, true, -Math.PI / 2 - 1.5, 3.0), M.hairD, false); cur.position.set(-0.005, 0.01, 0); g.add(cur);
      const fall = mesh(new THREE.SphereGeometry(1, 10, 8), M.hair, false); fall.scale.set(0.045, 0.12, 0.15); fall.position.set(-0.115, -0.2, 0); g.add(fall);
      for (const s of [-1, 1]) { const lock = mesh(new THREE.SphereGeometry(1, 8, 6), M.hair, false); lock.scale.set(0.05, 0.13, 0.03); lock.position.set(0.0, 0.0, s * 0.163); g.add(lock); } // strands beside the face
    } else if (st === 'ponytail') {
      back(0.095, 0.15, 0.15, -0.06, 0.15);
      const tail = mesh(new THREE.CylinderGeometry(0.05, 0.016, 0.38, 8), M.hair, false); tail.position.set(-0.22, 0.0, 0); tail.rotation.z = -0.3; g.add(tail);
      const tie = mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.03, 8), M.shirt, false); tie.position.set(-0.165, 0.14, 0); tie.rotation.z = -0.6; g.add(tie);
    } else if (st === 'braid') {
      back(0.1, 0.16, 0.152, -0.06, 0.14);
      [[-0.16, 0.09, 0.046], [-0.18, 0.015, 0.044], [-0.185, -0.06, 0.04], [-0.18, -0.13, 0.036], [-0.17, -0.2, 0.03]].forEach(([x, y, r]) => { const b = mesh(new THREE.SphereGeometry(r, 8, 6), M.hair, false); b.position.set(x, y, 0); b.scale.y = 1.4; g.add(b); });
    } else if (st === 'bun') {
      back(0.09, 0.13, 0.15, -0.055, 0.17);
      const bun = mesh(new THREE.SphereGeometry(0.075, 10, 8), M.hair, false); bun.position.set(-0.17, 0.25, 0); g.add(bun);
    }
  }
  // Trousers, or a short skirt over them (a skort)
  buildBottoms() {
    if (this.skirt) { this.pelvis.remove(this.skirt); this.skirt.geometry.dispose(); this.skirt = null; }
    if ((this.look.bottoms || 'trousers') !== 'skort') return;
    const sk = mesh(new THREE.CylinderGeometry(0.2, 0.31, 0.3, 18, 1, true), this.mats.skirt || (this.mats.skirt = mat(this.look.trousers, { side: THREE.DoubleSide })), false);
    sk.scale.set(0.78, 1, 1); sk.position.set(0, -0.1, 0); this.pelvis.add(sk); this.skirt = sk;
  }

  setColors(shirt, trousers, cap) {
    if (shirt !== undefined) this.mats.shirt.color.set(shirt);
    if (trousers !== undefined) this.mats.trousers.color.set(trousers);
    if (cap !== undefined) this.mats.cap.color.set(cap);
  }

  setHanded(h) { this.handed = h; this.body.scale.x = h === 'left' ? -1 : 1; }

  // Rebuild the club and work out the stance (how far from the ball) for it.
  // Far away golfers (and the preview of a bag) use the simple club; up close, the detailed one
  // (render/clubModels.js, shared geometry). Switching is cheap: nothing new is built.
  setClubDetail(full) {
    if (this.clubDetail === full) return;
    this.clubDetail = full;
    if (this.clubId) { const id = this.clubId; this.clubId = null; this.setClub({ id, kind: this.clubKind }); }
  }
  setClub(club) {
    if (this.clubId === club.id) return;
    this.clubId = club.id; this.clubKind = club.kind;
    const putt = club.kind === 'putter';
    const len = CLUB_LEN[club.id] || 0.95;
    while (this.club.children.length) this.club.remove(this.club.children[0]);
    const full = this.clubDetail !== false && this.look.clubs;
    if (full) {
      // the detailed shaft, grip and hosel are added below, once the shaft's angle is known: the head is shifted so the
      // shaft really enters it (it used to end at the sole's corner, beside the head, with the head floating next to it)
    } else {
      const shaft = mesh(SIMPLE.shaft(len), this.mats.shaft); shaft.position.y = -(0.25 + (len - 0.25) / 2); this.club.add(shaft);
      const grip = mesh(SIMPLE.grip, this.mats.grip); grip.position.y = -0.12; this.club.add(grip);
    }
    // posture for this club: more bend for short clubs, putter most upright arms
    this.tilt = putt ? 0.62 : club.kind === 'wood' ? 0.4 : club.kind === 'wedge' ? 0.52 : 0.46;
    this.stanceW = putt ? 0.16 : club.kind === 'wood' ? 0.29 : club.kind === 'wedge' ? 0.19 : 0.24;
    this.armL = putt ? 0.56 : ARM_L;
    // hub position at address (body space)
    this.torso.rotation.set(0, 0, 0); this.pelvis.rotation.set(0, 0, 0);
    this.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -this.tilt);
    this.body.updateMatrixWorld(true);
    const hub = this.hubWorldLocal(new THREE.Vector3());
    const reach = this.armL + len;
    const dx = Math.sqrt(Math.max(0.01, reach * reach - (hub.y - 0.01) * (hub.y - 0.01)));
    this.heelX = hub.x + dx;                // where the club's heel touches the ground
    this.ballX = this.heelX + kind2off(club.kind);
    // the ball sits just in front of the club face (towards the target, -Z)
    this.ballZ = club.kind === 'wood' ? (club.id === 'D' ? 0.075 : 0.06) : club.kind === 'putter' ? 0.042 : 0.032;
    this.v.hub.copy(hub);
    this.v.u.set(this.heelX - hub.x, 0.01 - hub.y, 0).normalize();
    this.v.n.crossVectors(this.v.u, this.v.v).normalize();
    this.clubLen = len;
    // the head, turned so its sole sits flat at address
    const head = full ? CM.clubHead(club, this.look.clubs) : buildClubHead(club.kind, club.id, this.look.clubHeads);
    const phi = Math.atan2(this.v.u.x, -this.v.u.y); // shaft angle from vertical at address
    // The shaft's axis leans back from the head by phi. The head says where the shaft should enter it (userData.attach, in
    // the head's own frame: x heel to toe, y up, z back from the face). Shift the head so the axis passes through that point.
    const at = head.userData.attach, cosP = Math.cos(phi);
    const xs = at ? at.x + at.y * Math.tan(phi) : 0, zs = at ? at.z : 0;
    const inner = new THREE.Group(); inner.add(head); inner.position.set(-xs, 0, -zs);
    const outer = new THREE.Group(); outer.add(inner); outer.position.y = -len; outer.rotation.z = -phi;
    this.club.add(outer);
    inner.add(this.clubHeadAnchor);
    this.clubHeadAnchor.position.set(kind2off(club.kind), 0.025, 0);
    // the ball stays the same distance from the face, which moved by (-xs, -zs)
    this.ballX = this.heelX + kind2off(club.kind) - xs; this.ballZ += zs;
    if (full) {
      const base = at ? at.y * 0.55 / cosP : 0; // the hosel starts inside the heel, a little above the sole
      const tip = at ? (putt ? Math.max(0, at.y / cosP - 0.004) : base + 0.02) : 0; // the shaft stops inside the hosel (the neck on a putter)
      this.club.add(CM.shaftAndGrip(len, this.look.clubs, tip));
      if (!putt) {
        const h = CM.hosel(club.kind, Object.assign({ finish: club.kind === 'wood' ? this.look.clubs.finishWoods : this.look.clubs.finishIrons }, this.look.clubs));
        h.position.y = -len + base; this.club.add(h);
      }
    }
    this.pose(this.lastAlpha || 0);
  }

  hubWorldLocal(out) { // hub position in body space
    this.hubAnchor.getWorldPosition(out);
    return this.body.worldToLocal(out);
  }

  // Place the golfer so the club head is at the ball, aimed along yaw.
  place(ballPos, yaw, groundY) {
    const s = this.handed === 'left' ? -1 : 1;
    this.root.rotation.set(0, -yaw, 0);
    const off = new THREE.Vector3(this.ballX * s, 0, -this.ballZ).applyAxisAngle(Y, -yaw);
    this.root.position.set(ballPos.x - off.x, groundY, ballPos.z - off.z);
  }

  // alpha: swing angle in radians. 0 = address, positive = backswing (about 2.4 at the top),
  // negative = through and follow-through (about -2.6 at the finish).
  pose(alpha, opts = {}) {
    this.lastAlpha = alpha;
    this.pelvis.position.set(-0.04, 0.93, 0); this.club.visible = true;
    const putt = this.clubKind === 'putter';
    const back = Math.max(0, alpha), thru = Math.max(0, -alpha);
    // body turn
    const turn = putt ? -alpha * 0.25 : -(back * 0.42) + thru * 0.62;
    const hip = putt ? 0 : -(back * 0.2) + thru * 0.45;
    const tiltNow = this.tilt - (putt ? 0 : smooth(0.8, 2.6, thru) * 0.35);
    this.pelvis.rotation.set(0, Math.min(1.1, hip), 0);
    const qt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tiltNow);
    const qy = new THREE.Quaternion().setFromAxisAngle(Y, Math.max(-1.3, Math.min(1.6, turn - Math.min(1.1, hip))));
    this.torso.quaternion.copy(qt).multiply(qy);
    // head: keep looking at the ball, then turn to watch the shot
    const look = smooth(0.6, 1.8, thru);
    this.head.rotation.set(0, -(turn - hip) * (1 - look) * 0.85 + look * 0.5, -0.55 + this.tilt * 0.3 + look * 0.5);
    this.body.updateMatrixWorld(true);

    // hands and club in the swing plane
    const { hub, u, v, n } = this.v;
    const hinge = putt ? 0 : (back > 0 ? 1.45 * smooth(0.35, 1.9, back) : -1.25 * smooth(0.5, 2.0, thru));
    const armA = putt ? alpha : alpha;
    const handDir = u.clone().applyAxisAngle(n, armA);
    // arms fold in the follow-through: shorten the reach a little
    const reach = this.armL * (1 - 0.18 * smooth(1.2, 2.4, thru) - 0.1 * smooth(1.6, 2.6, back));
    const hands = hub.clone().addScaledVector(handDir, reach);
    hands.addScaledVector(n, putt ? 0 : -0.06 * smooth(1.0, 2.4, back + thru)); // a little out of plane at the top
    this.club.position.copy(hands);
    const q0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), u);
    const q1 = new THREE.Quaternion().setFromAxisAngle(n, armA + hinge);
    this.club.quaternion.copy(q1).multiply(q0);
    this.club.updateMatrixWorld(true);
    // grip points: lead hand at the top of the grip, trail hand below it
    const leadH = new THREE.Vector3(0, -0.04, 0).applyMatrix4(this.club.matrix);
    const trailH = new THREE.Vector3(0, -0.12, 0).applyMatrix4(this.club.matrix);
    const handsPos = [leadH, trailH];
    for (let i = 0; i < 2; i++) {
      const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      const H = handsPos[i];
      const pole = new THREE.Vector3(-0.6, -0.8, i === 0 ? -0.5 : 0.5);
      if (back > 1.2 && i === 1) pole.set(-0.4, -1, 0.8); // trail elbow points down at the top
      const E = elbow(S, H, pole);
      const a = this.arms[i];
      // short sleeve: shirt on the upper arm, skin below
      setLimb(a.upper, S, E, 0.062);
      setLimb(a.fore, E, H, 0.048);
      a.elbow.position.copy(E); a.hand.position.copy(H);
    }
    // legs: knees flexed, feet apart
    const sw = this.stanceW;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hipP = new THREE.Vector3(0, -0.04, side * 0.11).applyMatrix4(this.pelvis.matrix);
      // in the finish the trail knee drives towards the target and its heel lifts
      const drive = i === 1 ? smooth(0.6, 2.2, thru) : 0;
      // both feet flat at address; the lead toe flares towards the target, the trail foot pivots up onto its toe
      const foot = placeShoe(this.feet[i], 0.14 - drive * 0.03, 0, side * sw, -side * 0.14 + drive * 0.75, -drive * 0.7, drive * 0.62);
      const knee = new THREE.Vector3(0.11 + drive * 0.05, 0.5, side * (sw * 0.75 + 0.03) - drive * 0.18);
      const L = this.legs[i];
      setLimb(L.thigh, hipP, knee, 0.083); setLimb(L.shin, knee, foot, 0.07); L.knee.position.copy(knee);
    }
  }

  clubHeadWorld(out) { return this.clubHeadAnchor.getWorldPosition(out); }

  // Walking (or running). phase advances with distance walked; speed 0..1 (1 = running).
  // The golfer faces its +X; the club is put away in the bag.
  poseWalk(phase, speed = 0.5) {
    this.club.visible = false;
    const k = Math.min(1, speed), sw = Math.sin(phase), bob = Math.abs(Math.cos(phase)) * 0.03 * k;
    this.pelvis.position.set(0, 0.92 + bob, 0);
    this.pelvis.rotation.set(0, sw * 0.12 * k, 0);
    this.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.05 - 0.12 * k * k).multiply(new THREE.Quaternion().setFromAxisAngle(Y, -sw * 0.2 * k));
    this.head.rotation.set(0, sw * 0.1 * k, 0.02);
    this.body.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const still = speed <= 0 ? 0 : 1; // standing: both feet flat on the ground
      const side = i === 0 ? -1 : 1, a = Math.sin(phase + (i ? Math.PI : 0)) * (0.25 + 0.4 * k) * still;
      const hipP = new THREE.Vector3(0, -0.04, side * 0.11).applyMatrix4(this.pelvis.matrix);
      const lift = Math.max(0, Math.cos(phase + (i ? Math.PI : 0))) * 0.12 * (0.4 + k) * still;
      // heel strike (toe up) just before the foot lands, roll through, then toe-off (heel up, toe bent) as it leaves
      const c = phase + (i ? Math.PI : 0), toeUp = Math.max(0, Math.sin(c + 0.25)) ** 4, heelUp = Math.max(0, -Math.sin(c - 0.3)) ** 3;
      const kk = (0.6 + 0.5 * k) * still, pitch = kk * (0.32 * toeUp - 0.75 * heelUp);
      const foot = placeShoe(this.feet[i], hipP.x + Math.sin(a) * 0.78 + 0.13, lift, side * 0.12, 0, pitch, kk * 0.7 * heelUp);
      const knee = new THREE.Vector3((hipP.x + foot.x) / 2 + 0.05 + lift * 0.6, (hipP.y + foot.y) / 2 + 0.01, side * 0.12);
      const L = this.legs[i];
      setLimb(L.thigh, hipP, knee, 0.083); setLimb(L.shin, knee, foot, 0.07); L.knee.position.copy(knee);
      // arms swing opposite to the legs
      const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      const H = new THREE.Vector3(S.x - Math.sin(a) * 0.32 + 0.03, S.y - 0.56, S.z + side * 0.05);
      const E = elbow(S, H, new THREE.Vector3(-1, -0.2, side * 0.3));
      const A = this.arms[i];
      setLimb(A.upper, S, E, 0.062); setLimb(A.fore, E, H, 0.048); A.elbow.position.copy(E); A.hand.position.copy(H);
    }
  }

  // Standing still, arms by the sides (waiting for a turn, or next to the cart)
  poseStand(t = 0) { this.poseWalk(t * 0.6, 0); }

  // Jumping. crouch 0..1 bends the knees (before take-off and on landing), tuck 0..1 pulls the feet up in the air,
  // arms 0..1 swings the arms up. The caller raises the whole golfer for the height of the jump.
  // Gestures (emotes) on the upper body, laid over the current pose: legs keep walking, standing or sitting.
  // id: which emote (see EMOTES in course/play.js), t: seconds since it started, w: 0..1 blend in and out.
  applyEmote(id, t, w) {
    if (!this._fresh && this._last) this[this._last[0]](...this._last[1]);
    this._fresh = false;
    this.thumb.visible = this.finger.visible = false; this.can.visible = this.holdCan && !this.holdVolt; this.volt.visible = this.holdCan && !!this.holdVolt; this.handBits.rotation.set(0, 0, 0); this.rfDev.visible = false;
    if (w <= 0) { this.placeHandBits(); return; }
    if (w > 0.3) this.club.visible = false;
    const qz = a => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a);
    // body: lean (+ back, - forward), head nod (+ up, - down), shoulders shaking
    let lean = 0, nod = 0, shake = 0;
    if (id === 4) { lean = 0.28; nod = 0.35; shake = 0.07 * Math.sin(t * 32); }
    if (id === 5) { lean = 0.08; nod = 0.25; }
    if (id === 6) { lean = -0.18; nod = -0.4; }
    if (id === 7) nod = 0.12;
    if (id === 8) nod = 0.45; // drinking: head back
    if (id === 9) nod = 0.1;  // looking through the rangefinder: chin up a touch
    this.torso.quaternion.premultiply(qz(lean * w)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, shake * w));
    this.head.rotation.z += nod * w;
    this.body.updateMatrixWorld(true);
    const S = [0, 1].map(i => { const v = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(v); return this.body.worldToLocal(v); });
    const T = [null, null], R = S[1];
    if (id === 0) T[1] = new THREE.Vector3(R.x + 0.12, R.y + 0.5, R.z + 0.16 + 0.1 * Math.sin(t * 11));
    if (id === 1 || id === 3) T[1] = new THREE.Vector3(R.x + 0.5, R.y - 0.06, R.z - 0.02);
    if (id === 2) { // clap: hands meet in front of the chest every 0.32 s
      const g = t < 0.2 ? 1 : Math.abs(Math.sin(Math.PI * (t - 0.2) / 0.32));
      for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; T[i] = new THREE.Vector3(S[i].x + 0.4, S[i].y - 0.27, sd * (0.04 + 0.11 * g)); }
    }
    if (id === 4) for (let i = 0; i < 2; i++) T[i] = new THREE.Vector3(S[i].x + 0.24, S[i].y - 0.48, (i ? 1 : -1) * 0.1);
    if (id === 5) for (let i = 0; i < 2; i++) T[i] = new THREE.Vector3(S[i].x + 0.06, S[i].y + 0.58 + 0.03 * Math.sin(t * 14 + i), S[i].z + (i ? 1 : -1) * 0.2);
    if (id === 6) { const f = this.body.worldToLocal(this.head.localToWorld(new THREE.Vector3(0.2, 0.15, 0.03))); T[1] = f; }
    if (id === 7) T[1] = new THREE.Vector3(R.x + 0.3, R.y + 0.42, R.z - 0.04);
    if (id === 11) for (let i = 0; i < 2; i++) T[i] = new THREE.Vector3(S[i].x + 0.08, S[i].y + 0.66 + 0.03 * Math.sin(t * 5), (i ? 1 : -1) * 0.19); // the cup held up by its handles
    if (id === 10) T[1] = new THREE.Vector3(R.x + 0.42, R.y - 0.36 + 0.035 * Math.sin(t * 12), 0.02); // a handshake (the end of a Tour match)
    if (id === 8) T[1] = this.body.worldToLocal(this.head.localToWorld(new THREE.Vector3(0.23, 0.02, 0.05))); // the can to the mouth
    if (id === 9) { // both hands on the rangefinder, the lead hand underneath
      this.head.updateMatrixWorld(true);
      T[0] = this.body.worldToLocal(this.head.localToWorld(new THREE.Vector3(0.25, 0.1, -0.05)));
      T[1] = this.body.worldToLocal(this.head.localToWorld(new THREE.Vector3(0.25, 0.12, 0.06)));
    }
    for (let i = 0; i < 2; i++) {
      const A = this.arms[i], H = A.hand.position.clone();
      if (T[i]) H.lerp(T[i], w);
      const sd = i ? 1 : -1, E = elbow(S[i], H, new THREE.Vector3(id === 6 ? 0.2 : -0.2, -1, sd * 0.8));
      setLimb(A.upper, S[i], E, 0.062); setLimb(A.fore, E, H, 0.048); A.elbow.position.copy(E); A.hand.position.copy(H);
    }
    this.thumb.visible = id === 1 && w > 0.5; this.finger.visible = id === 3 && w > 0.5;
    if (id === 7 && w > 0.3 && !this.volt.visible) this.can.visible = true;
    if (id === 8) this.handBits.rotation.z = 1.8 * w; // tip the can up
    if (id === 9 && w > 0.4) { this.rfDev.visible = true; this.can.visible = this.volt.visible = false; }
    this.placeHandBits();
  }
  // Put one hand (0 left, 1 right) at a point given in world space, the elbow bent naturally; w blends
  // from the current pose. Used for the caddy's hand on the bag strap or resting on the bag.
  reachHand(i, world, w = 1) {
    this.body.updateMatrixWorld(true);
    const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
    const A = this.arms[i], T = this.body.worldToLocal(world.clone()), H = A.hand.position.clone().lerp(T, w), sd = i ? 1 : -1;
    const E = elbow(S, H, new THREE.Vector3(-0.2, -1, sd * 0.8));
    setLimb(A.upper, S, E, 0.062); setLimb(A.fore, E, H, 0.048); A.elbow.position.copy(E); A.hand.position.copy(H);
    this.placeHandBits();
  }
  // The 14 ragdoll points (render/ragdoll.js POINTS order), in world space, from the current pose
  ragdollPoints() {
    this.root.updateMatrixWorld(true);
    const w = (o, x, y, z) => o.localToWorld(new THREE.Vector3(x, y, z));
    const sh = this.shoulderAnchors.map(a => w(a, 0, 0, 0));
    const el = this.arms.map(a => a.elbow.getWorldPosition(new THREE.Vector3()));
    const ha = this.arms.map(a => a.hand.getWorldPosition(new THREE.Vector3()));
    const hip = [-1, 1].map(sd => w(this.pelvis, 0, -0.04, sd * 0.11));
    const kn = this.legs.map(L => L.knee.getWorldPosition(new THREE.Vector3()));
    const ft = this.feet.map(f => f.localToWorld(ANKLE.clone()));
    return [w(this.head, 0.02, 0.15, 0), w(this.torso, 0, 0.32, 0), sh[0], sh[1], el[0], el[1], ha[0], ha[1], hip[0], hip[1], kn[0], kn[1], ft[0], ft[1]];
  }
  // Pose the body to follow ragdoll points (world space, POINTS order). The root stays where it is.
  poseFromPoints(P) {
    this.club.visible = false;
    this.root.updateMatrixWorld(true);
    const L = P.map(v => this.body.worldToLocal(v.clone()));
    const [head, chest, , , elL, elR, haL, haR, hipL, hipR, knL, knR, ftL, ftR] = L;
    // pelvis and torso: one stiff block from the hips to the chest
    const mid = hipL.clone().add(hipR).multiplyScalar(0.5);
    const up = chest.clone().sub(mid).normalize(), side = hipR.clone().sub(hipL);
    side.addScaledVector(up, -side.dot(up)).normalize();
    const fwd = new THREE.Vector3().crossVectors(up, side).normalize();
    const m = new THREE.Matrix4().makeBasis(fwd, up, side);
    this.pelvis.position.copy(mid).addScaledVector(up, 0.04);
    this.pelvis.quaternion.setFromRotationMatrix(m);
    this.torso.quaternion.identity();
    // the head leans towards where the head point is
    const hd = head.clone().sub(chest); this.head.rotation.set(0, 0, Math.max(-0.6, Math.min(0.6, hd.dot(fwd) * 2)));
    this.body.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      const E = i ? elR : elL, H = i ? haR : haL, A = this.arms[i];
      setLimb(A.upper, S, E, 0.062); setLimb(A.fore, E, H, 0.048); A.elbow.position.copy(E); A.hand.position.copy(H);
      const hipP = new THREE.Vector3(0, -0.04, (i ? 1 : -1) * 0.11).applyMatrix4(this.pelvis.matrix);
      const K = i ? knR : knL, F = i ? ftR : ftL, G = this.legs[i];
      setLimb(G.thigh, hipP, K, 0.083); setLimb(G.shin, K, F, 0.07); G.knee.position.copy(K);
      // the shoe hangs off the end of the shin
      const f = this.feet[i], dir = F.clone().sub(K).normalize();
      f.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir); f.userData.toe.rotation.z = 0;
      f.position.copy(F).sub(ANKLE.clone().applyQuaternion(f.quaternion));
    }
    this.placeHandBits();
  }
  // shadows on or off (far away golfers don't cast any); remembers what it was set to
  setShadows(on) {
    if (this.shadowOn === on) return; this.shadowOn = on;
    this.root.traverse(o => { if (o.isMesh) { if (o.userData.cs0 === undefined) o.userData.cs0 = o.castShadow; o.castShadow = on && o.userData.cs0; } });
  }
  // fade the golfer out (a player who lost their connection), 1 = solid
  setFade(a) {
    if (this.fade === a) return; this.fade = a;
    this.root.traverse(o => { if (o.isMesh && !Array.isArray(o.material)) { o.material.transparent = a < 1; o.material.opacity = a; o.material.depthWrite = a >= 1; } });
  }
  placeHandBits() { this.handBits.position.copy(this.arms[1].hand.position); }

  poseJump(crouch = 0, tuck = 0, arms = 0) {
    this.club.visible = false;
    const hipY = 0.92 - crouch * 0.2;
    this.pelvis.position.set(-0.02 * crouch, hipY, 0); this.pelvis.rotation.set(0, 0, 0);
    this.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.05 - crouch * 0.3 + arms * 0.06);
    this.head.rotation.set(0, 0, 0.02 + crouch * 0.2);
    this.body.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hipP = new THREE.Vector3(0, -0.04, side * 0.11).applyMatrix4(this.pelvis.matrix);
      // in the air the toes point down a little and the feet come up under the body
      const foot = placeShoe(this.feet[i], 0.12 - tuck * 0.06, tuck * 0.16, side * 0.13, -side * 0.08, -tuck * 0.35, tuck * 0.1);
      const d = hipP.distanceTo(foot), fwd = Math.sqrt(Math.max(0, 0.43 * 0.43 - (d / 2) * (d / 2)));
      const knee = new THREE.Vector3((hipP.x + foot.x) / 2 + fwd, (hipP.y + foot.y) / 2, side * 0.13);
      const L = this.legs[i];
      setLimb(L.thigh, hipP, knee, 0.083); setLimb(L.shin, knee, foot, 0.07); L.knee.position.copy(knee);
      const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      // arms back in the crouch, swinging forward and up as the golfer leaves the ground
      const up = arms - crouch * 0.4, H = new THREE.Vector3(S.x + 0.05 + up * 0.45, S.y - 0.56 + Math.max(0, up) * 0.5, S.z + side * 0.05);
      const E = elbow(S, H, new THREE.Vector3(-1, -0.2, side * 0.4));
      const A = this.arms[i];
      setLimb(A.upper, S, E, 0.062); setLimb(A.fore, E, H, 0.048); A.elbow.position.copy(E); A.hand.position.copy(H);
    }
  }

  // Sitting in a vehicle with both hands on the steering wheel. Body space: y = 0 is the floor
  // of the vehicle, the seat is about 0.45 m up, the golfer faces +X.
  // wheel: { x, y (hub, body space), tilt (axis angle back from straight up), r }, steer: wheel turn (radians), headYaw: radians
  poseSeated(wheel, steer = 0, headYaw = 0) {
    this.club.visible = false;
    this.pelvis.rotation.set(0, 0, 0);
    this.pelvis.position.set(-0.05, 0.55, 0);
    this.pelvis.rotation.set(0, 0, 0);
    this.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.1); // leaning back a little
    this.head.rotation.set(0, headYaw, -0.08);
    this.body.updateMatrixWorld(true);
    // hands on the rim of the wheel, at ten to two, turning with it
    const axis = new THREE.Vector3(-Math.sin(wheel.tilt), Math.cos(wheel.tilt), 0); // wheel axis (towards the driver, up)
    const c = new THREE.Vector3(wheel.x, wheel.y, 0);
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const rim = new THREE.Vector3(0, 0, side * wheel.r); // left/right of the hub
      const up2 = new THREE.Vector3(Math.cos(wheel.tilt), Math.sin(wheel.tilt), 0); // towards the top of the wheel
      rim.addScaledVector(up2, wheel.r * 0.35);
      rim.applyAxisAngle(axis, steer);
      const H = c.clone().add(rim);
      const S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      const E = elbow(S, H, new THREE.Vector3(-0.3, -1, side * 0.7));
      const a = this.arms[i];
      setLimb(a.upper, S, E, 0.062); setLimb(a.fore, E, H, 0.048);
      a.elbow.position.copy(E); a.hand.position.copy(H);
    }
    // legs: thighs along the seat, shins down to the pedals
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const hipP = new THREE.Vector3(0, -0.04, side * 0.11).applyMatrix4(this.pelvis.matrix);
      const knee = new THREE.Vector3(0.38, 0.56, side * 0.15);
      const foot = placeShoe(this.feet[i], 0.62, -0.01, side * 0.16, 0, 0.25);
      const L = this.legs[i];
      setLimb(L.thigh, hipP, knee, 0.083); setLimb(L.shin, knee, foot, 0.07); L.knee.position.copy(knee);
    }
  }
  // Sitting at a desk (the commentators). Body space: y = 0 is the floor, the chair seat about 0.5 m up,
  // the desk top at deskY and its front edge deskX ahead. o: lean (forward, radians), headYaw, headPitch
  // (down is negative), hands: [left, right] targets in body space (on the desk, the notes, or gesturing).
  poseDesk(o = {}) {
    this.club.visible = false;
    this.pelvis.position.set(-0.05, 0.55, 0); this.pelvis.rotation.set(0, 0, 0);
    this.torso.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(o.lean || 0)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, o.twist || 0));
    this.head.rotation.set(0, o.headYaw || 0, o.headPitch || 0);
    this.body.updateMatrixWorld(true);
    const hands = o.hands || [new THREE.Vector3(0.42, 0.99, -0.18), new THREE.Vector3(0.42, 0.99, 0.18)];
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1, S = new THREE.Vector3(); this.shoulderAnchors[i].getWorldPosition(S); this.body.worldToLocal(S);
      const H = hands[i], E = elbow(S, H, new THREE.Vector3(-0.3, -1, side * 0.9)), a = this.arms[i];
      setLimb(a.upper, S, E, 0.062); setLimb(a.fore, E, H, 0.048); a.elbow.position.copy(E); a.hand.position.copy(H);
      // legs: thighs along the chair, shins down to the floor under the desk
      const hipP = new THREE.Vector3(0, -0.04, side * 0.11).applyMatrix4(this.pelvis.matrix);
      const knee = new THREE.Vector3(0.38, 0.53, side * 0.15), foot = placeShoe(this.feet[i], 0.46, 0, side * 0.16, 0, 0);
      const L = this.legs[i]; setLimb(L.thigh, hipP, knee, 0.083); setLimb(L.shin, knee, foot, 0.07); L.knee.position.copy(knee);
    }
    this.placeHandBits();
  }
}

// A golf bag with the player's colours (cosmetics.js), standing upright: about 0.95 m tall
// A golf bag in the player's colours (cosmetics.js), standing upright, about 0.95 m tall.
// Three types: a slim stand bag with two legs (folded out when it's set down: legsOut), a rounder cart
// bag with more pockets, and a big shiny tour staff bag with a large logo panel. Patterns: plain, a
// band, stripes or two-tone. Our logo on the side. The clubs poking out use the simple heads.
export function buildBag(look, opts = {}) {
  const B = look.bag, g = new THREE.Group(), type = B.type || 'cart';
  const body = type === 'staff' ? new THREE.MeshStandardMaterial({ color: B.body, metalness: 0.15, roughness: 0.28 }) : mat(B.body);
  const trim = type === 'staff' ? new THREE.MeshStandardMaterial({ color: B.trim, metalness: 0.15, roughness: 0.3 }) : mat(B.trim);
  const rTop = type === 'staff' ? 0.19 : type === 'stand' ? 0.12 : 0.15, rBot = type === 'staff' ? 0.17 : type === 'stand' ? 0.1 : 0.14, h = type === 'staff' ? 0.92 : 0.85;
  const tube = mesh(new THREE.CylinderGeometry(rTop, rBot, h, 16), body); tube.position.y = 0.05 + h / 2; g.add(tube);
  const ring = (y, hh, rr = rTop + 0.004) => { const r = mesh(new THREE.CylinderGeometry(rr, rr, hh, 16), trim); r.position.y = y; g.add(r); };
  if (B.pattern === 'band') ring(0.05 + h * 0.86, 0.1);
  else if (B.pattern === 'stripes') for (let i = 0; i < 3; i++) ring(0.3 + i * 0.12, 0.035, rTop - 0.006 + 0.01);
  else if (B.pattern === 'twotone') { const half = mesh(new THREE.CylinderGeometry(rTop + 0.003, (rTop + rBot) / 2 + 0.003, h / 2, 16), trim); half.position.y = 0.05 + h * 0.75; g.add(half); }
  const top = mesh(new THREE.TorusGeometry(rTop, 0.022, 6, 18), trim); top.rotation.x = Math.PI / 2; top.position.y = 0.05 + h; g.add(top);
  const base = mesh(new THREE.CylinderGeometry(rBot + 0.006, rBot + 0.006, 0.06, 16), trim); base.position.y = 0.06; g.add(base);
  // pockets: one on a stand bag, three on a cart bag, a big one on the staff bag
  const pk = type === 'stand' ? [[0.4, 0.3]] : type === 'cart' ? [[0.32, 0.26], [0.58, 0.16], [0.44, 0.22]] : [[0.4, 0.38]];
  pk.forEach(([y, hh], k) => { const a = k === 2 ? Math.PI : k === 1 ? -0.5 : 0, p = mesh(new THREE.BoxGeometry(0.07, hh, rTop * 1.2), body); p.position.set(Math.cos(a) * rTop, y, Math.sin(a) * rTop); p.rotation.y = -a; g.add(p); });
  // the stand bag's legs: folded flat against the back, or out when it's set down
  if (type === 'stand') for (const sd of [-1, 1]) { const leg = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.78, 6), mat(0x2b2f33)); leg.position.set(-rTop * 0.9 - (opts.legsOut ? 0.12 : 0), 0.45, sd * 0.06); leg.rotation.z = opts.legsOut ? -0.35 : -0.03; g.add(leg); }
  // our logo on the side (a big panel on the staff bag)
  const lr = type === 'staff' ? 0.11 : 0.07, logo = new THREE.Mesh(new THREE.CircleGeometry(lr, 20), logoMaterial(type === 'staff' ? 256 : 128, isDark(B.body) ? 'light' : 'dark'));
  logo.position.set(0, 0.05 + h * 0.55, rTop + 0.004); g.add(logo);
  // the clubs poking out, with head covers on the woods
  const H = look.clubHeads || { iron: 0xd7dde3 };
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, r = rTop * 0.55;
    const shaft = mesh(BAGBITS.shaft, mat(look.shaft)); shaft.position.set(Math.cos(a) * r, 0.05 + h + 0.12, Math.sin(a) * r); g.add(shaft);
    const head = i < 3 ? mesh(BAGBITS.cover, i === 0 ? trim : body) : mesh(BAGBITS.iron, mat(H.iron));
    head.position.set(Math.cos(a) * r, 0.05 + h + 0.25, Math.sin(a) * r); g.add(head);
  }
  return g;
}
const BAGBITS = { shaft: new THREE.CylinderGeometry(0.006, 0.006, 0.25, 4), cover: new THREE.SphereGeometry(0.045, 8, 6), iron: new THREE.BoxGeometry(0.05, 0.03, 0.02) };
