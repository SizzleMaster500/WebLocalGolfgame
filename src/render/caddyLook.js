// caddyLook.js: a caddy for Tour Match Play: the shared golfer model in plain clothes, a white bib
// with the player's surname on the back (a canvas texture), and the player's own bag on the shoulder.
import * as THREE from 'three';
import { Golfer, buildBag } from '../golfer.js';
import { resolveLook } from '../cosmetics.js';
import { mergeStatic } from './merge.js';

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

// player: { name, look (resolved) }
export function buildCaddy(player) {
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
  // the player's bag on the shoulder, slung across the back
  const bag = buildBag(player.look); mergeStatic(bag, [], { colors: true });
  bag.scale.setScalar(0.92); bag.position.set(-0.26, -0.35, 0.05); bag.rotation.set(0.55, 0, -0.18); g.torso.add(bag);
  return { golfer: g, bag, x: 0, z: 0, heading: 0, phase: 0, speed: 0, lodT: 0, moving: false };
}
