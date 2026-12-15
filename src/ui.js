// ui.js: the HUD (carry card, swing meters, key hints, bag, dispersion map) and the menus.
import { logoDataURL } from './render/logo.js';
import { settings, setSetting, saveSettings, localeUnits, DEFAULTS } from './settings.js';
import { fmtDist, fmtShort, toUnits, unitLabel } from './units.js';
import { CLUBS, carryAt, clubById } from './physics.js';
import { getBag, BAG_SIZE, DEFAULT_BAG } from './bag.js';

export const $ = id => document.getElementById(id);
export function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
// The first six are the player colours online: white, yellow, red, blue, orange and purple, chosen to
// stay clearly different for colour-blind players too (balls, shirts, name tags and the map).
export const PLAYER_COLORS = ['#ffffff', '#ffd23f', '#e8412c', '#2a7bff', '#ff8a1f', '#8e4dd8'];
export const SHIRT_COLORS = [...PLAYER_COLORS, '#27a65a', '#f06ba8', '#1fb5c9', '#30343b'];

let toastT = 0;
export function toast(html, ms = 2400) {
  const t = $('toast'); t.innerHTML = html; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- overlay menus ----------
export function ov(html) {
  if (document.pointerLockElement) document.exitPointerLock(); // menus always get the mouse pointer back
  $('ovBox').classList.remove('wide', 'tvCardOv'); $('ovBox').innerHTML = html; $('overlay').classList.remove('hidden'); }
export function closeOv() { $('overlay').classList.add('hidden'); }
export const ovOpen = () => !$('overlay').classList.contains('hidden');

export function showTitle(actions) {
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  ov(`<h1 class="titleLogo"><img src="${logoDataURL('dark')}" alt="">Fairway Friends</h1>
  <p class="tag">Low-poly golf for you and your mates. Swing with the mouse.</p>
  ${coarse ? '<p style="background:#fff3cd;border-radius:10px;padding:10px"><b>Best on a computer with a mouse.</b> The swing needs a mouse or trackpad.</p>' : ''}
  ${actions.offerTutorial ? `<div class="tutOffer" id="mTutOffer"><b>New here? Take the 3-minute tutorial</b><span class="small">Learn the swing, aiming, chipping and putting by doing them.</span><span class="tBtns"><button class="primary" id="mTutStart">Start <span>&#x25B6;</span></button><button class="secondary" id="mTutSkip">Skip</button></span></div>` : ''}
  <div class="menu">
    <button class="secondary" id="mRange">Driving range <span>&#x25B6;</span></button>
    ${actions.hostResume ? `<button class="primary" id="mHostResume">${esc(actions.hostResumeText)} <span>&#x1F310;</span></button>` : ''}
    ${actions.resume ? `<button class="${actions.hostResume ? 'secondary' : 'primary'}" id="mResume">Resume round <span class="soon">${esc(actions.resumeText || '')}</span></button>` : ''}
    <button class="${actions.resume ? 'secondary' : 'primary'}" id="mCourse">Play a round <span>&#x26F3;</span></button>
    <button class="secondary" id="mOnline">Play online <span>&#x1F310;</span></button>
    <button class="secondary" id="mLocker">Locker room <span>&#x1F455;</span></button>
    <button class="secondary" id="mStats">Stats <span>&#x1F4CA;</span></button>
    <button class="secondary" id="mOptions">Options and player</button>
    <button class="secondary" id="mHelp">How to play</button>
    ${actions.tutorial ? '<button class="secondary" id="mTutorial">Tutorial <span>&#x1F393;</span></button>' : ''}
  </div>
  <p class="small" style="margin-top:16px">Playing as <b>${esc(settings.name)}</b> &middot; ${settings.handed === 'left' ? 'left' : 'right'}-handed &middot; ${settings.units}</p>`);
  $('mRange').onclick = actions.range;
  if ($('mCourse') && actions.course) $('mCourse').onclick = actions.course;
  if ($('mResume')) $('mResume').onclick = actions.resume;
  if ($('mHostResume')) $('mHostResume').onclick = actions.hostResume;
  if (actions.online) $('mOnline').onclick = actions.online;
  $('mOptions').onclick = () => showOptions(() => showTitle(actions));
  if ($('mLocker')) $('mLocker').onclick = actions.locker || (() => {});
  $('mStats').onclick = () => import('./statsUI.js').then(m => m.showStats(() => showTitle(actions)));
  $('mHelp').onclick = () => showHelp(() => showTitle(actions));
  if ($('mTutorial')) $('mTutorial').onclick = actions.tutorial;
  if ($('mTutStart')) $('mTutStart').onclick = actions.tutorial;
  if ($('mTutSkip')) $('mTutSkip').onclick = () => { actions.skipTutorial(); $('mTutOffer').remove(); };
}

function seg(id, value, options) {
  return `<span class="seg" id="${id}">${options.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(value) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</span>`;
}
function bindSeg(id, key, cast = v => v) {
  const el = $(id);
  el.querySelectorAll('button').forEach(b => b.onclick = () => {
    el.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on');
    setSetting(key, cast(b.dataset.v));
  });
}

export function showOptions(back) {
  const bag = getBag().map(c => c.id);
  ov(`<h2>Options and player</h2>
  <h3>Player</h3>
  <label><span>Name</span><input type="text" id="oName" maxlength="14" value="${esc(settings.name)}"></label>
  <label><span>Shirt colour</span><span class="swatches" id="oColors">${SHIRT_COLORS.map(c => `<button type="button" class="swatch ${c === settings.color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="colour ${c}"></button>`).join('')}</span></label>
  <label><span>Plays</span>${seg('oHand', settings.handed, [['right', 'Right-handed'], ['left', 'Left-handed']])}</label>
  <p><button type="button" class="secondary small" id="oPlayers">Players on this computer: stats, export and import</button></p>
  <h3>Game</h3>
  <div class="cols">
  <label><span>Mouse</span>${seg('oInput', settings.swingInput, [['live', 'Moves the club'], ['click', 'Click to swing']])}</label>
  <label><span>Club sensitivity</span>${seg('oSens', settings.swingSens, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}</label>
  <label><span>Swing</span>${seg('oSwing', settings.swingStyle, [['horizontal', 'Horizontal'], ['vertical', 'Vertical']])}</label>
  <label><span>Distances</span>${seg('oUnits', settings.units, [['yards', 'Yards'], ['metres', 'Metres']])}</label>
  <label><span>Graphics</span>${seg('oQuality', settings.quality, [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}</label>
  <label><span>Crowd (Tour Match Play)</span>${seg('oCrowd', settings.crowd || 'auto', [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['auto', 'Auto']])}</label>
  <label><span>Caddy advice (Tour Match Play)</span>${seg('oCaddy', settings.caddyAdvice, [['off', 'Off'], ['basic', 'Basic'], ['pro', 'Pro']])}</label>
  <label><span>TV graphics</span>${seg('oTvg', settings.tvGraphics || 'on', [['on', 'On'], ['minimal', 'Minimal'], ['replays', 'Replays only']])}</label>
  <label><span>Auto replays</span>${seg('oReplay', settings.autoReplays || 'auto', [['auto', 'Auto'], ['great', 'Great shots'], ['off', 'Off']])}</label>
  <label><span>Commentary voice (Tour Match Play)</span>${seg('oVoice', !!settings.commentaryVoice, [['false', 'Off'], ['true', 'On']])}</label>
  <label><span>Sound</span>${seg('oSound', settings.sound, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Crowd ambience</span><span class="range"><input type="range" id="oCrowdVol" min="0" max="100" step="5" value="${settings.crowdVolume ?? 100}"> <b id="oCrowdVolV">${settings.crowdVolume ?? 100}%</b></span></label>
  <label><span>Wind &amp; birds</span><span class="range"><input type="range" id="oAmbVol" min="0" max="100" step="5" value="${settings.ambienceVolume ?? 100}"> <b id="oAmbVolV">${settings.ambienceVolume ?? 100}%</b></span></label>
  <label><span>Wind (range)</span>${seg('oWind', settings.wind, [['true', 'On'], ['false', 'Calm']])}</label>
  <label><span>Show FPS</span>${seg('oFps', settings.showFps, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Camera follows the ball</span>${seg('oFollow', settings.followBall, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Green reading</span>${seg('oGreen', settings.greenRead, [['off', 'Off'], ['key', 'With G'], ['auto', 'Automatic']])}</label>
  <label><span>Watch other players' shots (online)</span>${seg('oWatch', settings.watchShots, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Cheeky emotes (online: the host decides)</span>${seg('oCheeky', settings.cheekyEmotes, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Control hints (bottom bar)</span>${seg('oHints', settings.controlHints, [['full', 'Full'], ['compact', 'Compact'], ['off', 'Off']])}</label>
  <label><span>Show net scores (with handicaps)</span>${seg('oNet', settings.netScores !== false, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Beginner tips (your first 3 rounds)</span>${seg('oTips', settings.tips !== false, [['true', 'On'], ['false', 'Off']])}</label>
  <label><span>Drunk screen effects</span>${seg('oDrunk', settings.drunkFx, [['on', 'On'], ['subtle', 'Subtle'], ['off', 'Off']])}</label>
  <label><span>Cart knockdowns (online: the host decides)</span>${seg('oKnock', settings.cartKnock, [['true', 'On'], ['false', 'Off']])}</label>
  </div>
  <h3>Your bag (${BAG_SIZE} clubs)</h3>
  <p class="small">The rules allow 14 clubs, and there are 15 to choose from, so leave one out. The putter always comes.</p>
  <div class="bagGrid" id="oBag">${CLUBS.filter(c => !c.putter).map(c => `<label><input type="checkbox" data-id="${c.id}" ${bag.includes(c.id) ? 'checked' : ''}> ${c.name} <span class="small">${fmtDist(c.carry, { round: true })}</span></label>`).join('')}</div>
  <p class="small" id="oBagMsg"></p>
  <p style="margin-top:18px;display:flex;gap:10px"><button class="primary" id="oDone">Done</button><button class="secondary" id="oReset">Reset to defaults</button></p>`);
  $('oName').oninput = e => setSetting('name', e.target.value.trim().slice(0, 14) || 'Player 1');
  $('oColors').querySelectorAll('.swatch').forEach(b => b.onclick = () => {
    $('oColors').querySelectorAll('.swatch').forEach(x => x.classList.remove('on')); b.classList.add('on'); setSetting('color', b.dataset.c);
  });
  for (const [id, key] of [['oCrowdVol', 'crowdVolume'], ['oAmbVol', 'ambienceVolume']]) $(id).oninput = e => { $(id + 'V').textContent = e.target.value + '%'; setSetting(key, +e.target.value); };
  bindSeg('oHand', 'handed'); bindSeg('oSwing', 'swingStyle'); bindSeg('oInput', 'swingInput'); bindSeg('oSens', 'swingSens'); bindSeg('oUnits', 'units'); bindSeg('oQuality', 'quality');
  bindSeg('oSound', 'sound', v => v === 'true'); bindSeg('oWind', 'wind', v => v === 'true'); bindSeg('oFps', 'showFps', v => v === 'true'); bindSeg('oFollow', 'followBall', v => v === 'true'); bindSeg('oWatch', 'watchShots', v => v === 'true'); bindSeg('oGreen', 'greenRead'); bindSeg('oCheeky', 'cheekyEmotes', v => v === 'true'); bindSeg('oKnock', 'cartKnock', v => v === 'true'); bindSeg('oDrunk', 'drunkFx'); bindSeg('oCrowd', 'crowd'); bindSeg('oCaddy', 'caddyAdvice'); bindSeg('oVoice', 'commentaryVoice', v => v === 'true'); bindSeg('oReplay', 'autoReplays'); bindSeg('oTvg', 'tvGraphics'); bindSeg('oHints', 'controlHints'); bindSeg('oTips', 'tips', v => v === 'true'); bindSeg('oNet', 'netScores', v => v === 'true');
  $('oPlayers').onclick = () => import('./statsUI.js').then(m => m.showPlayers(() => showOptions(back)));
  const bagMsg = () => {
    const ids = [...$('oBag').querySelectorAll('input:checked')].map(i => i.dataset.id);
    const n = ids.length + 1;
    if (n === BAG_SIZE) { setSetting('bag', ids.concat('P')); $('oBagMsg').textContent = 'Bag saved: 14 clubs.'; }
    else $('oBagMsg').innerHTML = `<b style="color:#b3261e">${n} clubs chosen; pick exactly ${BAG_SIZE} (13 plus the putter).</b> Until then the previous bag is used.`;
  };
  $('oBag').querySelectorAll('input').forEach(i => i.onchange = bagMsg);
  $('oDone').onclick = back;
  $('oReset').onclick = () => {
    for (const k of Object.keys(DEFAULTS)) if (k !== 'name' && k !== 'color' && k !== 'unitsChosen') setSetting(k, k === 'units' ? localeUnits() : DEFAULTS[k]);
    settings.unitsChosen = false; saveSettings();
    setSetting('bag', DEFAULT_BAG.slice()); showOptions(back);
  };
}

// H: the full list of controls (the first tab), then How to play
const KEYS = [
  ['Moving', [['W A S D', 'Walk (Shift: run)'], ['Space', 'Jump'], ['T', 'Go to my ball'], ['Mouse', 'Look around (drag, or click first)']]],
  ['Playing', [['F', 'Play / step up to the ball / step back'], ['\u2190 \u2192', 'Aim (Shift: fine aim)'], ['\u2191 \u2193', 'Change club (or Shift + wheel)'], ['Mouse', 'Swing: move it back and through'], ['Hold click', 'Hit it (let go to cancel)'], ['Q E', 'Backspin / topspin'], ['U', 'Unplayable (on the course)'], ['R', 'Mulligan (if allowed)'], ['Space', 'Fast-forward the ball / next player'], ['Esc', 'Step back, or the menu']]],
  ['Carts', [['E', 'Get in or out (hold to slide over)'], ['W S', 'Drive / brake'], ['A D', 'Steer'], ['Shift', 'Boost'], ['C', 'Call your cart'], ['J', 'Call the beer cart']]],
  ['Drinks', [['K', 'Grab a beer (hold to drink)'], ['I', 'Grab a VOLT (hold to drink)'], ['L', 'Drop the can']]],
  ['Social', [['B', 'Emote wheel'], ['1 \u2013 8', 'Emotes'], ['Y', 'Watch the player hitting (online)'], ['Tab', 'Scorecard'], ['P', 'Replay the last shot']]],
  ['Camera & tools', [['V', 'Rangefinder / overview'], ['G', 'Green reading (on or near a green)'], ['N', 'Big map'], ['F8', 'Performance'], ['M', 'Mute'], ['O', 'Options'], ['H', 'This list']]],
];
export const helpOpen = () => ovOpen() && !!$('helpTabs');
export function showHelp(back, tab = 'keys') {
  if (tab === 'keys') {
    ov(`<div id="helpTabs" class="seg"><button type="button" class="on">Controls</button><button type="button" id="hHow">How to play</button></div>
  <div class="keysGrid">${KEYS.map(([g, list]) => `<div><h3>${g}</h3>${list.map(([k, t]) => `<p>${k.split(' ').map(x => `<kbd>${x}</kbd>`).join(' ')} <span>${t}</span></p>`).join('')}</div>`).join('')}</div>
  <p class="small"><kbd>H</kbd> or <kbd>Esc</kbd> closes this list. Online the game keeps going while it is open.</p>
  <p style="margin-top:12px"><button class="primary" id="hBack">Got it</button></p>`);
    $('ovBox').classList.add('wide');
    $('hHow').onclick = () => showHelp(back, 'how');
    $('hBack').onclick = () => { $('ovBox').classList.remove('wide'); back(); };
    return;
  }
  $('ovBox').classList.remove('wide');
  const L = settings.handed === 'left';
  const V = settings.swingStyle === 'vertical';
  const bk = V ? 'down' : L ? 'left' : 'right', th = V ? 'up' : L ? 'right' : 'left';
  const live = settings.swingInput === 'live';
  ov(`<div id="helpTabs" class="seg"><button type="button" id="hKeys">Controls</button><button type="button" class="on">How to play</button></div><h2>How to play</h2>
  <h3>Step up to the ball</h3>
  <p>Behind the golfer you look down the target line and aim with <kbd>&larr;</kbd> <kbd>&rarr;</kbd>. To swing, step up to the ball: press <kbd>F</kbd>, click the ball, or roll the mouse wheel forward. The camera moves down to the club head. <kbd>F</kbd>, <kbd>Esc</kbd> or the wheel back steps you out again.</p>
  <h3>Swing</h3>
  ${live ? `<p>At the ball the mouse pointer disappears and <b>the mouse moves the club</b>: ${bk} takes it back (further means more power), ${th} brings it through.</p>
  <p><b>Practice swing:</b> swing without pressing anything. The club passes over the ball and a faded note shows the power, tempo, the face and how far it would have gone. Practise as often as you like.</p>
  <p><b>Real swing:</b> <b>hold the left mouse button</b> at any point in the backswing. The bar turns red and says <b>LIVE</b>, and the ring round the ball turns red. The ball is struck when the club comes through. Let go before impact to cancel.</p>
  <p class="small">If your browser won't hide the pointer, the game falls back to <i>click to swing</i>, which you can also choose in Options.</p>`
  : `<p>Hold the left mouse button and drag <b>${bk}</b> for the backswing (further means more power), then drag back <b>${th}</b>. The ball is struck when the mouse crosses the point where you started. Let go of the button to cancel.</p>`}
  <p><b>Accuracy:</b> keep the mouse level on the way through. Drifting ${V ? '<b>sideways</b> curves the ball that way' : '<b>up</b> hooks or pulls the ball, drifting <b>down</b> slices or pushes it'}. <b>Tempo:</b> a smooth downswing, a bit quicker than the backswing, gives a small bonus; snatching it adds error, and so does going past 100%.</p>
  <h3>Keys</h3>
  <p><kbd>F</kbd> step up to the ball / step back / next ball &middot; <kbd>&larr;</kbd> <kbd>&rarr;</kbd> aim (<kbd>Shift</kbd> for fine aim) &middot; <kbd>&uarr;</kbd> <kbd>&darr;</kbd> or <kbd>Shift</kbd>+wheel change club &middot; <kbd>V</kbd> overview &middot; <kbd>Space</kbd> fast-forward the ball &middot; <kbd>T</kbd> follow the ball on/off &middot; <kbd>U</kbd> metres/yards &middot; <kbd>M</kbd> mute &middot; <kbd>O</kbd> options &middot; <kbd>Esc</kbd> step back or menu</p>
  <h3>On the course</h3>
  <p>Walk with <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> (<kbd>Shift</kbd> to run) and look around with the mouse (click first, or drag). At your ball press <kbd>F</kbd> to step up behind it, and <kbd>F</kbd> again for the swing view. <kbd>E</kbd> gets in or out of your golf cart (<kbd>W</kbd>/<kbd>S</kbd> drive and brake, <kbd>A</kbd>/<kbd>D</kbd> steer, <kbd>Shift</kbd> boost). <kbd>C</kbd> calls your cart to the cart path near you. <kbd>T</kbd> takes you straight to your ball at any time.</p>
  <p><kbd>V</kbd> rangefinder (it locks onto the flag) &middot; <kbd>G</kbd> slope arrows on the green &middot; <kbd>U</kbd> unplayable (one-stroke penalty, drop within two club lengths) &middot; <kbd>Tab</kbd> scorecard. The hole map shows the distances to the front, middle and back of the green and the reach / carry to the hazards along your aim.</p>
  <p class="small">Rules: water is a one-stroke penalty with a drop where the ball went in; out of bounds (white stakes) is stroke and distance. With gimmes on, a ball inside 4 ft counts as holed with one more putt. With the limit on, you pick up at double par.</p>
  <h3>Driving range</h3>
  <p>On the range <kbd>U</kbd> switches metres and yards (on the course, use the <b>m / yd</b> button). Unlimited balls, all hit from your mat: <kbd>F</kbd> after a shot puts a new ball down. The coloured flags sit at 60, 100, 140, 180 and 220 yards (55 to 200 m), and the boards mark the distances. Your last 10 shots appear on the little map, bottom right.</p>
  <p style="margin-top:16px"><button class="primary" id="hBack">Got it</button></p>`);
  $('hBack').onclick = back;
  $('hKeys').onclick = () => showHelp(back, 'keys');
}

// ---------- HUD ----------
// The control bar. list: every hint for the moment, most important first; compact: the short version (up to 5),
// if the caller has one. Options > Control hints: Full shows list, Compact (the default) shows compact (or the first
// four of list and "H All controls"), Off shows nothing. The bar fades to 40% after 5 s with nothing new.
let hintKey = '', hintFade = 0;
// the keys the tutorial is asking for: lit up in the hint bar (the same strings setHints is given)
let hintHL = new Set(), lastHints = null;
export function setHintHighlight(keys) {
  hintHL = new Set(keys || []);
  if (lastHints) { hintKey = ''; setHints(...lastHints); }
}
export function setHints(list, compact) {
  lastHints = [list, compact];
  const mode = settings.controlHints || 'compact', el = $('hints');
  let show = mode === 'off' ? [] : mode === 'full' ? list : compact || (list.length > 5 ? [...list.slice(0, 4), ['H', 'All controls']] : list);
  // the tutorial wants a key the short list leaves out: add it, so it can light up
  if (hintHL.size && mode !== 'off') { const miss = list.filter(h => hintHL.has(h[0]) && !show.some(x => x[0] === h[0] || (x[0] === 'Hold click' && h[0] === 'Hold'))); if (miss.length) show = [...miss, ...show]; }
  const html = show.map(([k, t]) => `<span class="hint${hintHL.has(k) || (k === 'Hold click' && hintHL.has('Hold')) ? ' hl' : ''}">${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}${t}</span>`).join('');
  if (html === hintKey) return;
  hintKey = html; el.innerHTML = html;
  el.classList.remove('dim'); clearTimeout(hintFade);
  hintFade = setTimeout(() => el.classList.add('dim'), 5000);
}

export function updateWind(wind, cameraYaw) {
  const s = Math.hypot(wind.x, wind.z);
  const shown = settings.units === 'metres' ? `${s.toFixed(1)} m/s` : `${Math.round(s * 2.237)} mph`;
  $('windText').textContent = s < 0.3 ? 'calm' : shown;
  $('windArrow').style.visibility = s < 0.3 ? 'hidden' : 'visible';
  const wYaw = Math.atan2(wind.x, -wind.z);
  $('windArrow').style.transform = `rotate(${(wYaw - cameraYaw) * 180 / Math.PI}deg)`;
}

export function renderBag(bag, currentId, lieMul, onPick, allowed) {
  $('bagPanel').innerHTML = bag.map(c => `<div class="bagRow ${c.id === currentId ? 'sel' : ''}${allowed && !allowed(c) ? ' off' : ''}" data-id="${c.id}"><span>${c.name}</span><span>${c.putter ? '' : fmtDist(carryAt(c, 1) * (lieMul ? lieMul(c) : 1), { round: true })}</span></div>`).join('');
  $('bagPanel').querySelectorAll('.bagRow').forEach(r => r.onclick = () => onPick(r.dataset.id));
  const sel = $('bagPanel').querySelector('.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' });
}

export function renderClub(club, lie, lieMul) {
  $('clubName').innerHTML = `${club.name}<small>${club.putter ? 'rolls up to ' + fmtDist(30, { round: true }) : 'full carry ' + fmtDist(carryAt(club, 1) * lieMul, { round: true })}</small>`;
}

// ---------- carry card ----------
export function showCarryCard(info) {
  const c = $('carryCard'); c.classList.remove('hidden');
  c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
  updateCarryCard(info);
}
let lastCard = null;
export function updateCarryCard(info) {
  lastCard = info;
  $('ccCarry').textContent = info.carry == null ? '...' : Math.round(toUnits(info.carry));
  $('ccUnit').textContent = unitLabel();
  $('ccPeak').textContent = info.apex == null ? '-' : fmtShort(info.apex);
  $('ccTotal').textContent = info.total == null ? '...' : fmtDist(info.total, { round: true });
  $('ccTotalWrap').classList.toggle('pending', info.total == null);
  $('ccSide').innerHTML = info.side == null ? '' : (Math.abs(info.side) < 1 ? 'ON LINE' : `<b>${fmtDist(Math.abs(info.side), { round: true })}</b> ${info.side < 0 ? 'LEFT' : 'RIGHT'}`);
  $('ccSub').textContent = info.sub || '';
  $('carryCard').querySelector('.ccLabel').textContent = info.putt ? 'PUTT' : 'CARRY';
}
export function hideCarryCard() { $('carryCard').classList.add('hidden'); }
export function refreshCarryCard() { if (lastCard && !$('carryCard').classList.contains('hidden')) updateCarryCard(lastCard); }

// ---------- practice swing readout ----------
let practiceT = 0;
export function showPractice(html) {
  const p = $('practice'); p.innerHTML = html; p.classList.add('show');
  clearTimeout(practiceT); practiceT = setTimeout(() => p.classList.remove('show'), 7000);
}
export function hidePractice() { $('practice').classList.remove('show'); }

// ---------- swing meters ----------
export function setupSwingPanel(handed, vertical) {
  const L = handed === 'left';
  $('lblL').textContent = vertical ? 'PUSH UP' : (L ? 'BACKSWING' : 'DOWNSWING');
  $('lblR').textContent = vertical ? 'PULL DOWN' : (L ? 'DOWNSWING' : 'BACKSWING');
  // the ball goes left/right on screen; for a left-hander a hook goes right
  $('accL').textContent = vertical ? 'LEFT' : (L ? 'SLICE' : 'HOOK');
  $('accR').textContent = vertical ? 'RIGHT' : (L ? 'HOOK' : 'SLICE');
  const tick = $('tick100');
  const pos = 50 + 50 / 1.3; // 100% sits at raw 1 of a bar that shows up to 130%
  tick.style.left = L && !vertical ? `${100 - pos}%` : `${pos}%`;
  $('swingPanel').dataset.dir = L && !vertical ? 'left' : 'right';
}

const accTrail = [];
// s: the swing in progress (null when not swinging); est: text under the bar;
// opts.live: the swing will hit the ball; opts.mode: 'live' | 'click' | 'waiting' | 'behind'
export function updateSwingPanel(s, est, opts = {}) {
  const P = $('swingPanel');
  if (opts.mode) P.className = 'mode-' + opts.mode + (opts.live ? ' isLive' : '');
  $('liveTag').textContent = opts.live ? 'LIVE' : 'PRACTICE';
  const dirLeft = P.dataset.dir === 'left';
  const back = $('fillBack'), down = $('fillDown');
  if (!s) {
    back.style.width = '0'; down.style.width = '0'; $('sReadout').innerHTML = est || '';
    $('lblL').classList.remove('on'); $('lblR').classList.remove('on');
    accTrail.length = 0; drawAcc(null); return;
  }
  const raw = Math.min(1.3, s.raw || 0), w = raw / 1.3 * 50;
  back.style.width = w + '%'; back.style.left = dirLeft ? (50 - w) + '%' : '50%';
  back.classList.toggle('over', s.raw > 1.08);
  const cur = Math.max(0, Math.min(1.3, (s.b || 0) / (s.max || 1) * raw)) / 1.3 * 50;
  if (s.phase === 'down') { down.style.width = cur + '%'; down.style.left = dirLeft ? (50 - cur) + '%' : '50%'; }
  else down.style.width = '0';
  const backLbl = dirLeft ? $('lblL') : $('lblR'), downLbl = dirLeft ? $('lblR') : $('lblL');
  backLbl.classList.toggle('on', s.phase === 'back'); downLbl.classList.toggle('on', s.phase === 'down');
  $('sReadout').innerHTML = `${Math.round((s.raw || 0) * 100)}%${s.raw > 1.08 ? ' <span style="color:#ff8a7a">overswing!</span>' : ''}${est ? ' &middot; ' + est : ''}`;
  if (s.phase === 'down') { accTrail.push(s.acc); if (accTrail.length > 40) accTrail.shift(); }
  drawAcc(s.phase === 'down' ? s.acc : null);
}
function drawAcc(acc) {
  const cv = $('accCanvas'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  const X = a => W / 2 + Math.max(-1.2, Math.min(1.2, a)) / 1.2 * (W / 2 - 6);
  accTrail.forEach((a, i) => { g.fillStyle = `rgba(255,255,255,${0.15 + 0.5 * i / accTrail.length})`; g.beginPath(); g.arc(X(a), H / 2, 3, 0, 7); g.fill(); });
  if (acc != null) { g.fillStyle = '#fff'; g.strokeStyle = '#11261b'; g.lineWidth = 2; g.beginPath(); g.arc(X(acc), H / 2, 7, 0, 7); g.fill(); g.stroke(); }
}

// ---------- dispersion map ----------
// shots: [{carry, side, total, tside, color, club}] relative to the target line; newest last
export function drawDispersion(shots, boardsM) {
  const cv = $('dispCanvas'), g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#2f6e2c'; g.fillRect(0, 0, W, H);
  const maxD = Math.max(80, ...shots.map(s => Math.max(s.carry, s.total))) * 1.12;
  const sc = (H - 22) / maxD, ox = W / 2, oy = H - 10;
  // mown stripes
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)'; g.fillRect(i * W / 8, 0, W / 8, H); }
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = '10px system-ui, sans-serif'; g.lineWidth = 1;
  for (const d of boardsM) {
    if (d > maxD) continue;
    const y = oy - d * sc;
    g.beginPath(); g.arc(ox, oy, d * sc, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.fillText(String(Math.round(toUnits(d))), ox + 4, y - 2);
  }
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox, 4); g.stroke(); g.setLineDash([]);
  shots.forEach((s, i) => {
    const newest = i === shots.length - 1;
    const x = ox + s.side * sc, y = oy - s.carry * sc, tx = ox + s.tside * sc, ty = oy - s.total * sc;
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(x, y); g.lineTo(tx, ty); g.stroke();
    g.fillStyle = s.color; g.strokeStyle = '#102017'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(x, y, newest ? 5 : 3.5, 0, 7); g.fill(); g.stroke();
    if (newest) { g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.stroke(); }
  });
  g.fillStyle = '#fff'; g.beginPath(); g.arc(ox, oy, 3, 0, 7); g.fill();
  if (!shots.length) { g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Hit some balls!', W / 2, H / 2); g.textAlign = 'left'; }
}

// ---------- achievements: a banner at the top, with a chime (several in a row wait their turn) ----------
import { iconSVG } from './achievements.js';
import * as SFX_ from './audio.js';
const achQ = []; let achBusy = false;
export function achievementBanner(a, who = '') {
  if (!a) return; achQ.push({ a, who }); if (!achBusy) nextAch();
}
function nextAch() {
  const it = achQ.shift(); if (!it) { achBusy = false; return; }
  achBusy = true;
  let el = $('achBanner'); if (!el) { el = document.createElement('div'); el.id = 'achBanner'; document.body.appendChild(el); }
  el.innerHTML = `${iconSVG(it.a.icon, '#13261b')}<div><small>&#x1F3C6; Achievement${it.who ? ` &middot; ${esc(it.who)}` : ''}</small><b>${esc(it.a.name)}</b><span>${esc(it.a.desc)}</span></div>`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  try { SFX_.playTurn(); } catch (e) { /* ignore */ }
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextAch, 400); }, 3800);
}
