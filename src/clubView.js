// clubView.js: the club inspection view (open the game with ?clubview).
// One club head on a neutral background, slowly turning, with buttons for each club, model and finish, fixed
// views (front, at an angle, from the toe, from above like the address camera, from the back) and a light you can
// move (drag on the picture, or the slider). For checking that faces, grooves and decals sit flush on the heads.
import * as THREE from 'three';
import * as CM from './render/clubModels.js';

document.body.innerHTML = '';
document.body.style.cssText = 'margin:0;background:#c9ccd0;font:14px system-ui,sans-serif;overflow:hidden';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xc9ccd0);
// a soft sky and ground for the reflections (made into the environment map once)
const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(vec3(0.85,0.9,0.95), vec3(0.35,0.55,0.85), h) : mix(vec3(0.55,0.6,0.5), vec3(0.25,0.3,0.22), -h); gl_FragColor = vec4(c, 1.0); }',
}));
CM.setEnvironment(renderer, sky);
scene.add(new THREE.HemisphereLight(0xffffff, 0x445040, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); scene.add(sun);
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 10);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

const S = { club: '7i', iron: 'cavity', wedgeModel: 'match', putter: 'blade', driver: 'classic', finish: 'chrome', wedgeRaw: false, view: 'turn', lightA: 0.8, lightH: 0.7, t: 0 };
const KIND = { D: 'wood', '3W': 'wood', '5W': 'wood', '4i': 'iron', '5i': 'iron', '6i': 'iron', '7i': 'iron', '8i': 'iron', '9i': 'iron', PW: 'wedge', SW: 'wedge', LW: 'wedge', P: 'putter' };
let head = null, center = new THREE.Vector3(), size = 0.08;
function build() {
  if (head) scene.remove(head);
  const kind = KIND[S.club];
  const look = { driver: S.driver, iron: S.iron, putter: S.putter, wedgeModel: S.wedgeRaw ? 'tour' : 'match', finishWoods: S.finish, finishIrons: S.finish, finishPutter: S.finish, accent: 0xe8412c, crown: 0x15171a, shaft: 0xdfe3e7, grip: 0x1b1d20 };
  head = CM.clubHead({ id: S.club, kind }, look);
  scene.add(head);
  const b = new THREE.Box3().setFromObject(head); b.getCenter(center); size = b.getSize(new THREE.Vector3()).length();
  refreshUI();
}
// fixed views: the face looks towards -z; x runs from the heel to the toe
const VIEWS = {
  turn: null,
  front: [0, 0.1, -1], angle: [0.8, 0.35, -0.8], toe: [1, 0.12, -0.05], heel: [-1, 0.12, -0.05], back: [0.2, 0.3, 1], address: [0.05, 1, -0.25], sole: [0.1, -1, -0.3],
};
function placeCamera(dt) {
  S.t += dt;
  let d = VIEWS[S.view];
  if (!d) { const a = S.t * 0.5; d = [Math.sin(a), 0.25 + 0.15 * Math.sin(S.t * 0.3), -Math.cos(a)]; }
  const v = new THREE.Vector3(...d).normalize().multiplyScalar(size * 2.6);
  camera.position.copy(center).add(v); camera.up.set(0, 1, 0);
  if (S.view === 'address') camera.up.set(0, 0, -1);
  camera.lookAt(center);
  sun.position.set(Math.sin(S.lightA) * Math.cos(S.lightH), Math.sin(S.lightH), -Math.cos(S.lightA) * Math.cos(S.lightH)).multiplyScalar(2).add(center);
  sun.target.position.copy(center); sun.target.updateMatrixWorld();
}
// ---------- the buttons ----------
const ui = document.createElement('div');
ui.style.cssText = 'position:fixed;left:10px;top:10px;max-width:440px;background:rgba(255,255,255,.88);border-radius:10px;padding:10px 12px;box-shadow:0 4px 18px rgba(0,0,0,.15)';
document.body.appendChild(ui);
const rows = [
  ['Club', 'club', ['D', '3W', '4i', '5i', '7i', '9i', 'PW', 'SW', 'LW', 'P']],
  ['Irons', 'iron', [['blade', 'Muscle Back'], ['cavity', 'Cavity Back'], ['wide', 'Game Improvement']]],
  ['Wedges', 'wedgeRaw', [[false, 'Match irons'], [true, 'Raw tour']]],
  ['Driver', 'driver', [['classic', 'Classic'], ['carbon', 'Carbon'], ['retro', 'Persimmon']]],
  ['Putter', 'putter', [['blade', 'Blade'], ['blade-flow', 'Flow'], ['wing', 'Wing'], ['fang', 'Fork'], ['round', 'Half-moon']]],
  ['Finish', 'finish', ['chrome', 'satin', 'black', 'copper', 'gold']],
  ['View', 'view', [['turn', 'Turning'], ['front', 'Front'], ['angle', 'Angle'], ['toe', 'Toe'], ['heel', 'Heel'], ['address', 'Address cam'], ['back', 'Back'], ['sole', 'Sole']]],
];
function refreshUI() {
  ui.innerHTML = '<b>Club inspection</b> <span style="color:#667">(?clubview) drag the picture to move the light</span>' + rows.map(([label, key, opts]) => `<div style="margin-top:6px"><span style="display:inline-block;width:56px;color:#445">${label}</span>${opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; const on = S[key] === v; return `<button data-k="${key}" data-v="${String(v)}" style="margin:2px;padding:3px 7px;border-radius:6px;border:1px solid #aab;background:${on ? '#1f3d26' : '#fff'};color:${on ? '#fff' : '#223'};cursor:pointer">${t}</button>`; }).join('')}</div>`).join('');
  ui.querySelectorAll('button').forEach(b => b.onclick = () => { const k = b.dataset.k, v = b.dataset.v; S[k] = v === 'true' ? true : v === 'false' ? false : v; if (k === 'view') { S.t = 0; refreshUI(); } else build(); });
}
// drag on the picture: move the light round the head (left-right) and up-down
let drag = null;
renderer.domElement.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY }; });
addEventListener('mouseup', () => { drag = null; });
addEventListener('mousemove', e => { if (!drag) return; S.lightA += (e.clientX - drag.x) * 0.01; S.lightH = Math.max(-0.3, Math.min(1.5, S.lightH - (e.clientY - drag.y) * 0.01)); drag = { x: e.clientX, y: e.clientY }; });
// for scripted checks: window.__cv.set({ club: 'SW', view: 'toe' })
window.__cv = { set(o) { Object.assign(S, o); S.t = 0; build(); }, state: S };
build();
let last = performance.now();
(function loop() {
  requestAnimationFrame(loop);
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  placeCamera(dt); renderer.render(scene, camera);
})();
