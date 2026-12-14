// caddyLook.js: a caddy for Tour Match Play: the shared golfer model in plain clothes, a white bib
// with the player's surname on the back (a canvas texture), and the player's own bag on the shoulder.
import * as THREE from 'three';
import { Golfer, buildBag } from '../golfer.js';
import { resolveLook } from '../cosmetics.js';

// the name printed on the bib: the last word of the player's name, in capitals
export const bibName = name => (String(name || '').trim().split(/\s+/).pop() || 'CADDY').toUpperCase().slice(0, 12);

function bibTexture(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#1f4e3d'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = 64; do { g.font = `900 ${s}px system-ui, sans-serif`; s -= 2; } while (g.measureText(text).width > 236 && s > 14);
  g.fillText(text, 128, 70);
  g.font = '700 16px system-ui, sans-serif'; g.fillText('FAIRWAY FRIENDS', 128, 18);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// The bag the caddy carries: the player's own bag, always with the player's colour on it, so two
// caddies never look the same. Nobody chose a bag (rp.look has no bagColor): the bag itself is in
// the player's colour, as on the normal course. A chosen bag keeps its body; its band is the colour.
export function caddyBagLook(look, color, chosen) {
  const c = parseInt(String(color || '#e8412c').replace('#', ''), 16) || 0xe8412c;
  const light = ((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11 > 170;
  const bag = chosen ? Object.assign({}, look.bag, { trim: c, pattern: look.bag.pattern === 'plain' || !look.bag.pattern ? 'band' : look.bag.pattern })
    : Object.assign({}, look.bag, { body: c, trim: light ? 0x1f2a36 : 0xf4f4f0, pattern: 'band' });
  return Object.assign({}, look, { bag });
}

// the strap: a flat band from the top of the bag, over the right shoulder, across the chest, round the
// left hip and back to the bottom of the bag (torso space: x forward, y up, z right)
const STRAP = [[-0.17, 0.43, 0.2], [-0.07, 0.56, 0.2], [0.09, 0.52, 0.18], [0.21, 0.33, 0.08], [0.22, 0.14, -0.05], [0.18, -0.06, -0.17], [0.02, -0.19, -0.27], [-0.17, -0.24, -0.22]];
export const STRAP_HOLD = new THREE.Vector3(0.235, 0.3, 0.06); // where the hand holds it, at the chest
function strapGeometry() {
  const curve = new THREE.CatmullRomCurve3(STRAP.map(p => new THREE.Vector3(...p)));
  const n = 48, pos = [], idx = [], w = 0.022;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPoint(t), tg = curve.getTangent(t);
    const out = new THREE.Vector3(p.x / 0.19, Math.max(0, p.y - 0.42) * 6, p.z / 0.26).normalize(); // away from the body (up over the shoulder)
    const side = new THREE.Vector3().crossVectors(tg, out).normalize().multiplyScalar(w);
    const q = p.clone().addScaledVector(out, 0.006);
    pos.push(q.x + side.x, q.y + side.y, q.z + side.z, q.x - side.x, q.y - side.y, q.z - side.z);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// player: { name, color, look (resolved) }; rp: the round's player (rp.look: what they chose)
export function buildCaddy(player, rp = {}) {
  const base = resolveLook({ color: '#33415c' });
  const g = new Golfer({ look: Object.assign({}, base, { shirtPattern: 'plain', hair: base.hair }), shirt: 0x33415c, trousers: 0xc8b68a, cap: 0xf4f4f0 });
  g.club.visible = false;
  // the bib: a white shell over the chest and back, open at the sides, and the name on the back
  const prof = [[0.205, 0.1], [0.214, 0.2], [0.226, 0.3], [0.232, 0.4], [0.226, 0.47]].map(([r, y]) => new THREE.Vector2(r, y));
  const shell = new THREE.LatheGeometry(prof, 18); shell.scale(0.8, 1, 1.12);
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const bib = new THREE.Mesh(shell, white); bib.castShadow = true; g.torso.add(bib);
  const name = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshLambertMaterial({ map: bibTexture(bibName(player.name)), transparent: false }));
  name.position.set(-0.19, 0.31, 0); name.rotation.y = -Math.PI / 2; g.torso.add(name);
  // the bag, in the player's colour, slung diagonally across the back on its strap: the top behind the
  // right shoulder (club heads up past it), the bottom by the left hip, about 32 degrees from upright
  const look = caddyBagLook(player.look, player.color, !!(rp.look && rp.look.bagColor));
  const bag = buildBag(look, { name: player.name, clubs: player.clubs });
  bag.scale.setScalar(0.88);
  const sling = new THREE.Group(); sling.position.set(-0.30, -0.27, -0.17); sling.rotation.x = 0.56; g.torso.add(sling);
  bag.rotation.y = Math.PI; // its straps against the back, the pockets and logo facing out
  const strapMat = new THREE.MeshLambertMaterial({ color: look.bag.trim, side: THREE.DoubleSide });
  const strap = new THREE.Mesh(strapGeometry(), strapMat); strap.castShadow = true; g.torso.add(strap);
  const c = { golfer: g, bag, sling, strap, carried: true, stillT: 0, x: 0, z: 0, heading: 0, phase: 0, speed: 0, lodT: 0, moving: false };
  carryBag(c, true);
  return c;
}
// on the back (walking) or set down upright beside the caddy, on its stand (standing still)
export function carryBag(c, on) {
  c.carried = on; c.strap.visible = on;
  if (on) { c.sling.add(c.bag); c.bag.position.set(0, 0, 0); c.bag.rotation.set(0, Math.PI, 0); }
  else { c.golfer.root.add(c.bag); c.bag.position.set(0.12, 0, 0.5); c.bag.rotation.set(c.bag.userData.type === 'stand' ? 0 : -0.08, -Math.PI / 2, 0); }
  if (c.bag.userData.setDown) c.bag.userData.setDown(!on); // a stand bag on its legs; the others upright
}
// the hand: on the strap at the chest while carrying, resting on top of the bag when it's down
const tmp = new THREE.Vector3();
export function caddyHands(c) {
  const g = c.golfer;
  if (c.carried) { g.torso.updateMatrixWorld(true); g.reachHand(0, g.torso.localToWorld(tmp.copy(STRAP_HOLD)), 1); }
  else { g.root.updateMatrixWorld(true); g.reachHand(1, g.root.localToWorld(tmp.set(0.12, 0.86, 0.44)), 1); }
}
