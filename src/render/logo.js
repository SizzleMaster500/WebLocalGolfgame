// logo.js: the Fairway Friends logo, our own: a flag on a green inside a ring, with
// "FAIRWAY FRIENDS" around it. Three colours. It's the only logo in the game.
// logoSVG() gives the SVG text (the page's tab icon and the title screen); logoTexture() draws it
// into a canvas texture once per size and colour scheme (cap, shirt, bag, cart, clubhouse sign).
import * as THREE from 'three';

export const LOGO_COLORS = {
  dark: { ring: '#1d5a35', ground: '#f4efe0', green: '#5fae4a', flag: '#ffd23f', text: '#f4efe0', pole: '#1d3b2a' },  // on light cloth
  light: { ring: '#f4efe0', ground: '#1d5a35', green: '#7cc85f', flag: '#ffd23f', text: '#1d5a35', pole: '#f4efe0' }, // on dark cloth
  crest: { ring: '#c99a22', ground: '#13261b', green: '#5fae4a', flag: '#ffd23f', text: '#ffe9a8', pole: '#ffe9a8' },  // the gold crest (earned: Break 90)
};

export function logoSVG(scheme = 'dark') {
  const c = LOGO_COLORS[scheme] || LOGO_COLORS.dark;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <circle cx="50" cy="50" r="48" fill="${c.ring}"/>
  <circle cx="50" cy="50" r="33" fill="${c.ground}"/>
  <path id="t" d="M 13 50 A 37 37 0 0 1 87 50" fill="none"/>
  <path id="b" d="M 15 52 A 35 35 0 0 0 85 52" fill="none"/>
  <text font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="11" letter-spacing="1.4" fill="${c.text}"><textPath href="#t" startOffset="50%" text-anchor="middle">FAIRWAY</textPath></text>
  <text font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="11" letter-spacing="1.4" fill="${c.text}"><textPath href="#b" startOffset="50%" text-anchor="middle" dominant-baseline="hanging">FRIENDS</textPath></text>
  <ellipse cx="50" cy="66" rx="23" ry="9" fill="${c.green}"/>
  <ellipse cx="55" cy="66" rx="3" ry="1.3" fill="${c.pole}"/>
  <rect x="53.6" y="27" width="2.6" height="39" rx="1" fill="${c.pole}"/>
  <path d="M 56 27 L 76 33 L 56 40 Z" fill="${c.flag}"/>
</svg>`;
}
export const logoDataURL = (scheme = 'dark') => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logoSVG(scheme))}`;

// One texture per size (64, 128, 256) and scheme, made once. The picture arrives a moment later
// (images load asynchronously); the texture updates itself when it does.
const cache = new Map();
export function logoTexture(size = 128, scheme = 'dark') {
  const key = `${size}:${scheme}`; if (cache.has(key)) return cache.get(key);
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return null;
  cv.width = cv.height = size;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const img = new Image();
  img.onload = () => { cv.getContext('2d').drawImage(img, 0, 0, size, size); tex.needsUpdate = true; };
  img.src = logoDataURL(scheme);
  cache.set(key, tex);
  return tex;
}
// A round decal with the logo on it, for putting on surfaces (transparent outside the circle)
const decalMats = new Map();
export function logoMaterial(size = 128, scheme = 'dark') {
  const key = `${size}:${scheme}`; if (decalMats.has(key)) return decalMats.get(key);
  const m = new THREE.MeshLambertMaterial({ map: logoTexture(size, scheme), transparent: true, alphaTest: 0.4, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -2 });
  decalMats.set(key, m); return m;
}
// Put the logo as the page's tab icon
export function setFavicon() {
  if (typeof document === 'undefined') return;
  let l = document.querySelector('link[rel="icon"]');
  if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); }
  l.type = 'image/svg+xml'; l.href = logoDataURL('dark');
}
