// lockerRoom.js: choose your look. A 3D preview of your golfer on the left (slowly turning, drag to
// turn it yourself) with buttons to look at the driver, 7 iron, wedge, putter, bag, cart and ball;
// tabs of choices on the right. Everything is cosmetic and unlocked; club models play exactly the same.
// openLocker({ name, color, handed, look }, onSave(look), onClose) shows it over the game.
// The preview is drawn by the game's own renderer (main.js calls lockerRender() instead of drawing the
// course while the Locker room is open) into a see-through window in the panel, so the shiny clubs
// use the same reflections as in the game.
import * as THREE from 'three';
import { Golfer, buildBag } from './golfer.js';
import { GolfCart } from './render/golfCart.js';
import { Ball } from './render/ball.js';
import * as CM from './render/clubModels.js';
import { resolveLook, sanitizeLook, randomLook, choicesFor, DEFAULT_LOOK, cleanPlate } from './cosmetics.js';
import { $, ov, esc, closeOv } from './ui.js';
import { tourMatches, profileByName } from './profiles.js';
import * as ACH from './achievements.js';
import { toast } from './ui.js';
import { tourRecord } from './course/tourStats.js';
import { courseById } from './course/courses.js';

const TABS = [
  ['Golfer', [['shirtPattern', 'Shirt'], ['collar', 'Collar'], ['cap', 'Cap'], ['brim', 'Brim'], ['capLogo', 'Cap logo'], ['trousers', 'Trousers'], ['bottoms', 'Bottoms'], ['hairStyle', 'Hair'], ['hairColor', 'Hair colour']]],
  ['Clubs', [['driver', 'Driver'], ['iron', 'Irons'], ['wedge', 'Wedges'], ['putter', 'Putter'], ['finishWoods', 'Woods finish'], ['finishIrons', 'Irons finish'], ['finishPutter', 'Putter finish'], ['accent', 'Paint fill'], ['shaft', 'Shaft'], ['grip', 'Grip']]],
  ['Bag', [['bagType', 'Type'], ['bagColor', 'Colour'], ['bagTrim', 'Trim'], ['bagPattern', 'Pattern']]],
  ['Cart', [['cartBody', 'Body'], ['cartRoof', 'Roof'], ['cartSeat', 'Seats'], ['wheels', 'Wheels'], ['plate', 'Number plate']]],
  ['Ball', [['ball', 'Ball'], ['ballSize', 'Ball size'], ['ballLine', 'Alignment line'], ['trail', 'Shot trail']]],
];
const VIEWS = { Driver: { club: 'D', kind: 'wood' }, '7 iron': { club: '7i', kind: 'iron' }, Wedge: { club: 'SW', kind: 'wedge' }, Putter: { club: 'P', kind: 'putter' }, Bag: 'bag', Cart: 'cart', Ball: 'ball' };
const hex = c => '#' + c.toString(16).padStart(6, '0');

export function openLocker(player, onSave, onClose) {
  let look = sanitizeLook(player.look), tab = 'Golfer', view = 'Golfer';
  const prof = profileByName(player.name || ''); // (whose achievements unlock the items to earn)
  ov(`<div class="locker"><div class="lkLeft"><div id="lkCanvas"></div><div class="lkViews">${['Golfer', ...Object.keys(VIEWS)].map(v => `<button data-v="${v}">${v}</button>`).join('')}</div></div>
    <div class="lkRight"><h2>Locker room <span class="small">${esc(player.name || '')}</span></h2><div class="lkTabs">${TABS.map(([t]) => `<button data-t="${t}">${t}</button>`).join('')}<button data-t="Trophies">Trophies</button></div><div id="lkBody"></div>
    <p class="small">Looks play exactly the same. A few (&#x1F512;) are earned with achievements (Stats, Achievements).</p>
    <p class="lkBtns"><button class="primary" id="lkSave">Save</button><button class="secondary" id="lkRandom">Randomise</button><button class="secondary" id="lkReset">Reset</button><button class="secondary" id="lkCancel">Cancel</button></p></div></div>`);
  $('ovBox').classList.add('wide', 'lockerBox');

  // ---- the 3D preview (drawn by the game's renderer, see lockerRender) ----
  const cv = $('lkCanvas'); document.getElementById('overlay').classList.add('lockerOpen');
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0xb8d4e6);
  scene.add(new THREE.HemisphereLight(0xd6ebff, 0x5c7a3c, 1.75));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.6); sun.position.set(2, 4, 3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 40), new THREE.MeshLambertMaterial({ color: 0x5d9a48 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 50), turn = new THREE.Group(); scene.add(turn);
  let objs = [], spin = 0.6, drag = null, camTo = null;
  function build() {
    for (const o of objs) turn.remove(o); objs = [];
    const L = resolveLook({ color: player.color, look }, 0);
    const v = VIEWS[view];
    if (v === 'cart') { const k = new GolfCart(L, { bag: true, plate: look.plate || player.name }); k.group.position.set(0, 0, 0); turn.add(k.group); objs.push(k.group); camTo = { pos: [3.4, 1.9, 3.6], look: [0, 0.8, 0] }; return; }
    if (v === 'ball') { const b = new Ball(new THREE.Scene(), L.ball); b.mesh.position.set(0, 0.06, 0); b.mesh.scale.setScalar(2.5); turn.add(b.mesh); objs.push(b.mesh); camTo = { pos: [0.18, 0.16, 0.26], look: [0, 0.06, 0] }; return; }
    if (v === 'bag') { const bag = buildBag(L, { legsOut: true, name: player.name }); turn.add(bag); objs.push(bag); camTo = { pos: [1.9, 1.3, 2.1], look: [0, 0.74, 0] }; return; }
    const g = new Golfer({ look: L }); g.setHanded(player.handed || 'right'); g.root.rotation.y = -Math.PI / 2; // facing the camera
    const club = v && v.club ? v : { club: '7i', kind: 'iron' };
    g.setClub({ id: club.club, kind: club.kind }); g.pose(0);
    turn.add(g.root); objs.push(g.root);
    const bag = buildBag(L, { legsOut: true }); bag.position.set(-0.7, 0, -0.5); bag.rotation.y = 0.6; turn.add(bag); objs.push(bag);
    if (v && v.club) { // zoom in on the club head at the ball
      g.root.updateMatrixWorld(true); const h = g.clubHeadWorld(new THREE.Vector3());
      camTo = { pos: [h.x + 0.28, h.y + 0.2, h.z + 0.3], look: [h.x, h.y, h.z], keepTurn: true };
    } else camTo = { pos: [2.6, 1.5, 2.9], look: [0, 0.9, 0] };
  }
  // each frame (from main.js): turn slowly, ease the camera, draw into the window's rectangle
  current = renderer => {
    const rc = cv.getBoundingClientRect(); if (!rc.width) return;
    if (!drag && !(camTo && camTo.keepTurn)) turn.rotation.y += 0.004 * spin;
    if (camTo) { cam.position.lerp(new THREE.Vector3(...camTo.pos), 0.15); cam.lookAt(...camTo.look); }
    cam.aspect = rc.width / rc.height; cam.updateProjectionMatrix();
    const H = renderer.domElement.clientHeight, y = H - rc.bottom;
    renderer.setScissorTest(true); renderer.setScissor(rc.left, y, rc.width, rc.height); renderer.setViewport(rc.left, y, rc.width, rc.height);
    renderer.render(scene, cam);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, renderer.domElement.clientWidth, H);
  };
  cv.addEventListener('pointerdown', e => { drag = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (drag != null) { turn.rotation.y += (e.clientX - drag) * 0.01; drag = e.clientX; } });
  cv.addEventListener('pointerup', () => { drag = null; });

  // ---- the choices ----
  function body() {
    if (tab === 'Trophies') { $('lkBody').innerHTML = cabinet(player.name); document.querySelectorAll('.lkTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab)); return; }
    const [, items] = TABS.find(([t]) => t === tab);
    $('lkBody').innerHTML = items.map(([k, label]) => {
      if (k === 'plate') return `<div class="lkRow"><span>${label}</span><input type="text" id="lkPlate" maxlength="8" placeholder="${esc(cleanPlate(player.name || ''))}" value="${esc(look.plate || '')}"></div>`;
      // items to earn (achievements.js) stay locked until this player has the achievement; what they have stays theirs
      const lock = item => (item && !ACH.itemUnlocked(prof && prof.id, item) && look[k] !== item.split(':')[1] ? ACH.unlockFor(item) : null);
      return `<div class="lkRow"><span>${label}</span><span class="lkTiles">${choicesFor(k).map(([id, name, c, item]) => { const l = lock(item), t = l ? `${esc(name)}: earn it with the ${esc(l.secret ? 'secret' : l.name)} achievement` : esc(name); return c != null
        ? `<button class="lkSw ${look[k] === id ? 'on' : ''} ${l ? 'locked' : ''}" data-k="${k}" data-id="${id}" ${l ? `data-lock="${esc(l.secret ? 'a secret achievement' : l.name)}"` : ''} title="${t}" style="background:${hex(c)}"></button>`
        : `<button class="lkTile ${look[k] === id ? 'on' : ''} ${l ? 'locked' : ''}" data-k="${k}" data-id="${id}" ${l ? `data-lock="${esc(l.secret ? 'a secret achievement' : l.name)}"` : ''} title="${t}">${esc(name)}</button>`; }).join('')}</span></div>`;
    }).join('');
    $('lkBody').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { if (b.dataset.lock) { toast(`&#x1F512; Earn it: <b>${esc(b.dataset.lock)}</b> (see Stats, Achievements)`, 2400); return; } look[b.dataset.k] = b.dataset.id; changed(); });
    const plate = $('lkPlate'); if (plate) plate.oninput = () => { look.plate = cleanPlate(plate.value); plate.value = look.plate; changed(false); };
    document.querySelectorAll('.lkTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    document.querySelectorAll('.lkViews button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  }
  function changed(redraw = true) { look = sanitizeLook(look); build(); if (redraw) body(); }
  document.querySelectorAll('.lkTabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; body(); });
  document.querySelectorAll('.lkViews button').forEach(b => b.onclick = () => { view = b.dataset.v; build(); body(); });
  const close = () => { current = null; document.getElementById('overlay').classList.remove('lockerOpen'); $('ovBox').classList.remove('lockerBox'); };
  $('lkSave').onclick = () => { close(); onSave(sanitizeLook(look)); };
  $('lkRandom').onclick = () => { look = sanitizeLook(Object.assign(randomLook(), { plate: look.plate })); build(); body(); };
  $('lkReset').onclick = () => { look = sanitizeLook(DEFAULT_LOOK); build(); body(); };
  $('lkCancel').onclick = () => { close(); if (onClose) onClose(); else closeOv(); };
  build(); body();
}
// main.js: while the Locker room is open it draws only the preview (returns true), not the course
let current = null;
export function lockerRender(renderer) { if (!current) return false; renderer.clear(); current(renderer); return true; }
export const lockerOpen = () => !!current;

// The trophy cabinet: a shelf with a small trophy for each Tour Match Play title won (on this computer)
const cupSVG = `<svg viewBox="0 0 40 52" width="40" height="52"><path d="M10 4h20v10c0 8-4 13-10 14C14 27 10 22 10 14z" fill="#f2c230" stroke="#a87b12"/><path d="M10 7H4c0 7 3 10 7 10M30 7h6c0 7-3 10-7 10" fill="none" stroke="#a87b12" stroke-width="2"/><rect x="18" y="28" width="4" height="10" fill="#d9a821"/><rect x="11" y="38" width="18" height="5" rx="1" fill="#6b4a2a"/><rect x="9" y="43" width="22" height="6" rx="1" fill="#4a321c"/></svg>`;
function cabinet(name) {
  const t = tourRecord(tourMatches(), name).trophies;
  if (!t.length) return '<p>The trophy cabinet is empty. Win a <b>Tour Match Play</b> match and its trophy goes on the shelf here.</p>';
  return `<div class="cabinet">${t.slice().reverse().map(x => `<div class="trophy" title="${esc(x.margin)}">${cupSVG}<b>${esc(courseById(x.course).name)}</b><span>${new Date(x.date).toLocaleDateString()}</span><span>v ${esc(x.opp)}, ${esc(x.margin)}</span></div>`).join('')}</div><p class="small">${t.length} title${t.length > 1 ? 's' : ''}</p>`;
}
