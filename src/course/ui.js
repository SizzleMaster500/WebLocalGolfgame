// course/ui.js: the screens and HUD pieces for a round: the setup screen, the scorecard, the
// winner screen, the hole banner, the players panel and the hole map.
import { settings, setSetting } from '../settings.js';
import { fmtDist, toUnits, unitLabel } from '../units.js';
import { $, ov, esc, SHIRT_COLORS } from '../ui.js';
import { HOLES, COURSE_NAME, TEE_NAMES } from './holes.js';
import { totals, toParText, matchStatus, stablefordPoints } from './rules.js';
import { carryAt, lieFactor } from '../physics.js';

export const HOLE_SETS = { full: HOLES.map(h => h.n), front: HOLES.slice(0, 9).map(h => h.n), back: HOLES.slice(9).map(h => h.n) };
const SETUP_KEY = 'fairway-friends-course-setup-v1';
export const LOCAL_MAX_PLAYERS = 4; // taking turns on one computer gets slow beyond this (online allows 6)
const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6'];

export function loadSetup() {
  let s = null; try { s = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null'); } catch (e) { /* ignore */ }
  const d = { holes: 'front', count: 1, players: [], tee: 'middle', scoring: 'stroke', gimmes: true, wind: true, maxDouble: true, autoTravel: false, mulligans: 'nine', beer: true };
  s = Object.assign(d, s || {});
  for (let i = 0; i < LOCAL_MAX_PLAYERS; i++) s.players[i] = Object.assign({ name: i === 0 ? settings.name : DEFAULT_NAMES[i], color: i === 0 ? settings.color : SHIRT_COLORS[(i * 2 + 1) % SHIRT_COLORS.length], handed: i === 0 ? settings.handed : 'right' }, s.players[i] || {});
  return s;
}
function saveSetup(s) { try { localStorage.setItem(SETUP_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

function seg(id, value, options) {
  return `<span class="seg" id="${id}">${options.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(value) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</span>`;
}
function bindSeg(id, fn) {
  const el = $(id); if (!el) return;
  el.querySelectorAll('button').forEach(b => b.onclick = () => { el.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); fn(b.dataset.v); });
}

// The "Play a round" screen. onStart(setup) is called with the chosen setup.
export function showCourseSetup(onStart, onBack, opts = {}) {
  const S = loadSetup();
  if (opts.online) S.count = 1; // online: just you here; friends join from the link
  const lenOf = (set, tee) => HOLE_SETS[set].reduce((a, n) => a + Math.round(holeLen(n, tee)), 0);
  const parOf = set => HOLE_SETS[set].reduce((a, n) => a + HOLES[n - 1].par, 0);
  function render() {
    const rows = S.players.slice(0, S.count).map((p, i) => `
      <div class="pRow">
        <span class="pNum" style="background:${p.color}">${i + 1}</span>
        <input type="text" maxlength="14" data-i="${i}" class="pName" value="${esc(p.name)}">
        <span class="swatches small">${SHIRT_COLORS.map(c => `<button type="button" class="swatch ${c === p.color ? 'on' : ''}" data-i="${i}" data-c="${c}" style="background:${c}" aria-label="colour"></button>`).join('')}</span>
        ${seg('pHand' + i, p.handed, [['right', 'R'], ['left', 'L']])}
      </div>`).join('');
    ov(`<h2>${opts.online ? 'Host an online round' : 'Play a round'}</h2>
    <p class="small">${COURSE_NAME} &middot; par ${parOf(S.holes)} &middot; ${fmtDist(lenOf(S.holes, S.tee), { round: true })} from the ${TEE_NAMES[S.tee].toLowerCase()} tees</p>
    <h3>Holes</h3>${seg('sHoles', S.holes, [['full', 'Full 18'], ['front', 'Front 9'], ['back', 'Back 9']])}
    <h3>${opts.online ? 'You' : 'Players'}</h3>
    ${opts.online ? '' : seg('sCount', S.count, [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}
    <div class="pRows">${rows}</div>
    <p class="small">${opts.online ? 'Friends join with the link you get next. R / L: right- or left-handed.' : 'Local play: everyone takes turns on this computer. R / L: right- or left-handed.'}</p>
    <h3>Round</h3>
    <div class="setupOpts">
      <label><span>Tees</span>${seg('sTee', S.tee, [['forward', 'Forward'], ['middle', 'Middle'], ['back', 'Back']])}</label>
      <label><span>Scoring</span>${seg('sScore', S.scoring, [['stroke', 'Stroke'], ['stableford', 'Stableford'], ['match', 'Match']])}</label>
      <label><span>Gimmes (4 ft)</span>${seg('sGimme', S.gimmes, [['true', 'On'], ['false', 'Off']])}</label>
      <label><span>Beer on the course</span>${seg('sBeer', S.beer !== false, [['true', 'On'], ['false', 'Off']])}</label>
      <label><span>Wind</span>${seg('sWind', S.wind, [['true', 'On'], ['false', 'Calm']])}</label>
      <label><span>Pick up at double par</span>${seg('sMax', S.maxDouble, [['true', 'On'], ['false', 'Off']])}</label>
      <label><span>Mulligans (redo a tee shot)</span>${seg('sMull', S.mulligans, [['off', 'Off'], ['nine', 'One per nine'], ['any', 'Unlimited']])}</label>
      <label><span>Start turns at my ball</span>${seg('sAuto', S.autoTravel, [['false', 'No, walk'], ['true', 'Yes']])}</label>
      <label><span>Distances</span>${seg('sUnits', settings.units, [['metres', 'Metres'], ['yards', 'Yards']])}</label>
    </div>
    <p class="small" id="sNote">${!opts.online && S.scoring === 'match' && S.count !== 2 ? '<b style="color:#b3261e">Match play is for 2 players.</b> With another number of players the round is played as stroke play.' : ''}</p>
    <p style="margin-top:16px;display:flex;gap:10px"><button class="primary" id="sStart">${opts.online ? 'Create game' : 'Tee off'} <span>&#x25B6;</span></button><button class="secondary" id="sBack">Back</button></p>`);
    bindSeg('sHoles', v => { S.holes = v; render(); });
    bindSeg('sCount', v => { S.count = +v; render(); });
    bindSeg('sTee', v => { S.tee = v; render(); });
    bindSeg('sScore', v => { S.scoring = v; render(); });
    bindSeg('sGimme', v => { S.gimmes = v === 'true'; });
    bindSeg('sBeer', v => { S.beer = v === 'true'; });
    bindSeg('sWind', v => { S.wind = v === 'true'; });
    bindSeg('sMax', v => { S.maxDouble = v === 'true'; });
    bindSeg('sAuto', v => { S.autoTravel = v === 'true'; });
    bindSeg('sMull', v => { S.mulligans = v; });
    bindSeg('sUnits', v => { setSetting('units', v); render(); });
    for (let i = 0; i < S.count; i++) bindSeg('pHand' + i, v => { S.players[i].handed = v; });
    document.querySelectorAll('.pName').forEach(inp => inp.oninput = () => { S.players[+inp.dataset.i].name = inp.value.trim().slice(0, 14) || DEFAULT_NAMES[+inp.dataset.i]; });
    document.querySelectorAll('.pRow .swatch').forEach(b => b.onclick = () => { S.players[+b.dataset.i].color = b.dataset.c; render(); });
    $('sStart').onclick = () => {
      saveSetup(S);
      if (S.players[0].name !== settings.name) setSetting('name', S.players[0].name);
      onStart(JSON.parse(JSON.stringify(Object.assign({}, S, { players: S.players.slice(0, S.count), scoring: !opts.online && S.scoring === 'match' && S.count !== 2 ? 'stroke' : S.scoring }))));
    };
    $('sBack').onclick = onBack;
  }
  render();
}
// Hole length from a tee (cached, computed from the hole data without building the world)
const lenCache = {};
import { buildHoleWorld } from './hole.js';
export function holeLen(n, tee) {
  const k = n + tee; if (lenCache[k] == null) lenCache[k] = buildHoleWorld(HOLES[n - 1]).length(tee);
  return lenCache[k];
}

// ---------- scorecard ----------
// R: the round (setup, players with card/picked); current: the hole number being played (or null)
export function scorecardHTML(R, current, liveStrokes = {}) {
  const nums = HOLE_SETS[R.setup.holes], holes = nums.map(n => HOLES[n - 1]);
  const halves = [holes.filter(h => h.n <= 9), holes.filter(h => h.n > 9)].filter(a => a.length);
  const cell = (s, par, picked) => {
    if (s == null) return '<td></td>';
    const d = s - par, cls = picked ? 'pu' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'dbl' : '';
    return `<td><span class="sc ${cls}">${s}</span></td>`;
  };
  let html = '<div class="cardWrap">';
  for (const half of halves) {
    const label = half[0].n <= 9 ? 'Out' : 'In';
    html += `<table class="card"><tr class="hd"><th>Hole</th>${half.map(h => `<th class="${h.n === current ? 'cur' : ''}">${h.n}</th>`).join('')}<th>${label}</th></tr>`;
    html += `<tr class="par"><th>Par</th>${half.map(h => `<td>${h.par}</td>`).join('')}<td>${half.reduce((a, h) => a + h.par, 0)}</td></tr>`;
    html += `<tr class="si"><th>SI</th>${half.map(h => `<td>${h.si}</td>`).join('')}<td></td></tr>`;
    html += `<tr class="len"><th>${unitLabel()}</th>${half.map(h => `<td>${Math.round(toUnits(holeLen(h.n, R.setup.tee)))}</td>`).join('')}<td></td></tr>`;
    for (const p of R.players) {
      const sum = half.reduce((a, h) => a + (p.card[h.n] ?? 0), 0);
      html += `<tr><th><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</th>${half.map(h => h.n === current && p.card[h.n] == null && liveStrokes[p.name] ? `<td class="live">${liveStrokes[p.name]}</td>` : cell(p.card[h.n], h.par, p.picked[h.n])).join('')}<td><b>${sum || ''}</b></td></tr>`;
      if (R.setup.scoring === 'stableford') html += `<tr class="pts"><th>points</th>${half.map(h => `<td>${p.card[h.n] == null ? '' : stablefordPoints(p.card[h.n], h.par, p.picked[h.n])}</td>`).join('')}<td>${half.reduce((a, h) => a + (p.card[h.n] == null ? 0 : stablefordPoints(p.card[h.n], h.par, p.picked[h.n])), 0)}</td></tr>`;
    }
    html += '</table>';
  }
  html += '</div><table class="card tot"><tr class="hd"><th></th><th>Total</th><th>To par</th>' + (R.setup.scoring === 'stableford' ? '<th>Points</th>' : '') + '<th>Thru</th></tr>';
  for (const p of R.players) {
    const t = totals(p.card, holes, p.picked);
    html += `<tr><th><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</th><td><b>${t.total || '-'}</b></td><td>${t.played ? toParText(t.toPar) : '-'}</td>${R.setup.scoring === 'stableford' ? `<td><b>${t.points}</b></td>` : ''}<td>${t.played}</td></tr>`;
  }
  html += '</table>';
  if (R.setup.scoring === 'match' && R.players.length === 2) html += `<p class="matchLine">Match play: <b>${matchStatus(R.players[0].card, R.players[1].card, holes, R.players.map(p => p.name)).text}</b></p>`;
  html += '<p class="small legend"><span class="sc birdie">3</span> birdie or better &nbsp; <span class="sc bogey">5</span> bogey &nbsp; <span class="sc dbl">6</span> double bogey or worse &nbsp; <span class="sc pu">8</span> picked up</p>';
  return `<div class="cardScroll ${R.players.length > 4 ? 'many' : ''}">${html}</div>`; // 5-6 players: smaller rows; the holes scroll sideways if needed
}
export function showScorecard(R, current, live, title, buttons = []) {
  ov(`<h2>${title || 'Scorecard'}</h2>${scorecardHTML(R, current, live)}<p style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">${buttons.map((b, i) => `<button class="${i ? 'secondary' : 'primary'}" id="scB${i}">${b.label}</button>`).join('')}</p>`);
  $('ovBox').classList.add('wide');
  buttons.forEach((b, i) => $('scB' + i).onclick = b.onClick);
}

// The end of the round: who won, by the chosen scoring
export function winnerText(R) {
  const holes = HOLE_SETS[R.setup.holes].map(n => HOLES[n - 1]);
  const T = R.players.map(p => Object.assign({ p }, totals(p.card, holes, p.picked)));
  if (R.players.length === 1) { const t = T[0]; return `<b>${esc(t.p.name)}</b> went round in <b>${t.total}</b> (${toParText(t.toPar)})${R.setup.scoring === 'stableford' ? `, <b>${t.points}</b> Stableford points` : ''}.`; }
  if (R.setup.scoring === 'match') { const m = matchStatus(R.players[0].card, R.players[1].card, holes, R.players.map(p => p.name)); return m.up === 0 ? 'The match is <b>halved</b>!' : `<b>${esc(m.up > 0 ? R.players[0].name : R.players[1].name)}</b> wins the match, ${Math.abs(m.up)} up.`; }
  if (R.setup.scoring === 'stableford') {
    const best = Math.max(...T.map(t => t.points)), w = T.filter(t => t.points === best);
    return w.length > 1 ? `A tie on <b>${best}</b> points between ${w.map(t => esc(t.p.name)).join(' and ')}!` : `<b>${esc(w[0].p.name)}</b> wins with <b>${best}</b> points!`;
  }
  const best = Math.min(...T.map(t => t.total)), w = T.filter(t => t.total === best);
  return w.length > 1 ? `A tie on <b>${best}</b> between ${w.map(t => esc(t.p.name)).join(' and ')}!` : `<b>${esc(w[0].p.name)}</b> wins with <b>${best}</b> (${toParText(w[0].toPar)})!`;
}

// ---------- hole banner ----------
export function showBanner(html, ms = 0) {
  const b = $('holeBanner'); b.innerHTML = html; b.classList.add('show');
  clearTimeout(showBanner.t); if (ms) showBanner.t = setTimeout(() => b.classList.remove('show'), ms);
}
export function hideBanner() { $('holeBanner').classList.remove('show'); }

// ---------- players panel ----------
export function renderPlayers(R, P, cur, order, holeN) {
  const holes = HOLE_SETS[R.setup.holes].map(n => HOLES[n - 1]);
  $('playersPanel').classList.toggle('many', R.players.length > 4);
  $('playersPanel').innerHTML = order.map(id => {
    const p = P[id], rp = R.players[id], t = totals(rp.card, holes, rp.picked);
    const now = p.hs.done ? (p.hs.picked ? 'picked up' : `in ${p.hs.strokes}`) : p.hs.strokes ? `${p.hs.strokes} so far` : '';
    const score = R.setup.scoring === 'stableford' ? `${t.points} pts` : t.played ? toParText(t.toPar) : 'E';
    return `<div class="pl ${id === cur ? 'turn' : ''}" data-id="${id}"><span class="dot" style="background:${rp.color}"></span><b>${esc(rp.name)}</b><span class="pls">${score}</span><span class="pln">${now}</span></div>`;
  }).join('') + (R.setup.scoring === 'match' && R.players.length === 2 ? `<div class="pl match">${matchStatus(R.players[0].card, R.players[1].card, holes, R.players.map(p => p.name)).text}</div>` : '');
  void holeN;
}

// ---------- hole map ----------
// Draws the hole top-down with the tee at the bottom and the green at the top, the balls, the
// aim line and where a full swing lands, and lists the green and hazard distances underneath.
export class HoleMap {
  constructor() { this.cv = $('mapCanvas'); this.g = this.cv.getContext('2d'); this.bg = null; }
  setHole(world) {
    this.world = world;
    const t = world.tees.back, g = world.green;
    this.ang = Math.atan2(g.x - t.x, -(g.z - t.z));               // tee -> green direction (yaw)
    const W = this.cv.width, H = this.cv.height;
    // fit the playing area (tees to behind the green, plus the sides of every path point) in the canvas
    const pts = [[t.x, t.z], [g.x, g.z]].concat(world.def.path, world.cartPath.map(c => [c.x, c.z]));
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (const [x, z] of pts) { const [u, v] = this.rot(x, z); minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v); }
    minU -= 30; maxU += 30; minV -= 25; maxV += 45;
    this.sc = Math.min(W / (maxU - minU), H / (maxV - minV));
    this.cu = (minU + maxU) / 2; this.cvv = (minV + maxV) / 2;
    // background: sample the surface for every pixel
    const img = this.g.createImageData(W, H), col = { fairway: [96, 168, 64], green: [120, 200, 90], fringe: [86, 150, 58], rough: [52, 110, 42], sand: [236, 214, 150], water: [60, 135, 190], tee: [110, 180, 80], ob: [44, 84, 40] };
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const [x, z] = this.toWorld(px, py), s = world.surf(x, z), c = col[s] || col.rough, i = (py * W + px) * 4;
      const stripe = s === 'fairway' && (Math.floor((px + py * 0.3) / 6) % 2) ? 8 : 0;
      img.data[i] = c[0] + stripe; img.data[i + 1] = c[1] + stripe; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    const bg = document.createElement('canvas'); bg.width = W; bg.height = H; bg.getContext('2d').putImageData(img, 0, 0);
    // trees as dark dots
    const bgc = bg.getContext('2d'); bgc.fillStyle = 'rgba(20,50,20,0.55)';
    for (const tr of world.trees) { const [px, py] = this.toMap(tr.x, tr.z); if (px > -4 && px < W + 4 && py > -4 && py < H + 4) { bgc.beginPath(); bgc.arc(px, py, Math.max(1.5, tr.cr * this.sc * 0.8), 0, 7); bgc.fill(); } }
    this.bg = bg;
  }
  rot(x, z) { const c = Math.cos(this.ang), s = Math.sin(this.ang); return [x * c + z * s, -(x * -s + z * c)]; } // u = across (right), v = towards the green
  toMap(x, z) { const [u, v] = this.rot(x, z); return [this.cv.width / 2 + (u - this.cu) * this.sc, this.cv.height / 2 - (v - this.cvv) * this.sc]; }
  toWorld(px, py) {
    const u = (px - this.cv.width / 2) / this.sc + this.cu, v = -(py - this.cv.height / 2) / this.sc + this.cvv;
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    // invert rot: u = x c + z s ; v = x s - z c  ->  x = u c + v s ; z = u s - v c
    return [u * c + v * s, u * s - v * c];
  }
  // st: { ball:{x,z}, yaw, club, lie, others:[{x,z,color}], color }
  draw(st) {
    const g = this.g, W = this.world; if (!this.bg) return;
    g.drawImage(this.bg, 0, 0);
    const [fx, fy] = this.toMap(W.cupX, W.cupZ);
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - 12); g.stroke();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(fx, fy - 12); g.lineTo(fx + 8, fy - 9); g.lineTo(fx, fy - 6); g.fill();
    for (const o of st.others) { const [x, y] = this.toMap(o.x, o.z); g.fillStyle = o.color; g.strokeStyle = '#102017'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); g.stroke(); }
    if (st.ball) {
      const [bx, by] = this.toMap(st.ball.x, st.ball.z);
      if (st.club && !st.club.putter) {
        const L = carryAt(st.club, 1) * lieFactor(st.lie, st.club), ex = st.ball.x + Math.sin(st.yaw) * L, ez = st.ball.z - Math.cos(st.yaw) * L;
        const [lx, ly] = this.toMap(ex, ez);
        g.setLineDash([4, 3]); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx, by); g.lineTo(lx, ly); g.stroke(); g.setLineDash([]);
        g.beginPath(); g.arc(lx, ly, Math.max(4, L * 0.06 * this.sc), 0, 7); g.stroke();
      }
      g.fillStyle = '#fff'; g.strokeStyle = st.color || '#e8412c'; g.lineWidth = 2.5; g.beginPath(); g.arc(bx, by, 4, 0, 7); g.fill(); g.stroke();
    }
    if (st.me) { const [mx, my] = this.toMap(st.me.x, st.me.z); g.fillStyle = st.color; g.beginPath(); g.moveTo(mx, my - 5); g.lineTo(mx + 4, my + 4); g.lineTo(mx - 4, my + 4); g.fill(); }
  }
  // distances to the front, middle and back of the green, and to hazards along the aim line
  readout(ball, yaw) {
    const W = this.world; if (!ball) return '';
    const gx = W.green.x, gz = W.green.z, d = Math.hypot(gx - ball.x, gz - ball.z), ux = (gx - ball.x) / (d || 1), uz = (gz - ball.z) / (d || 1);
    let front = null, back = null;
    for (let s = 0; s < d + 60; s += 0.5) { const inG = W.greenDist(ball.x + ux * s, ball.z + uz * s) < 0; if (inG && front == null) front = s; if (inG) back = s; }
    const pin = Math.hypot(W.cupX - ball.x, W.cupZ - ball.z);
    let html = `<div class="mr"><b>Pin ${fmtDist(pin, { round: true })}</b>${front != null ? ` &middot; F ${Math.round(toUnits(front))} &middot; M ${Math.round(toUnits(d))} &middot; B ${Math.round(toUnits(back))}` : ''}</div>`;
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), list = [];
    for (const h of W.hazards) {
      let reach = 1e9, carry = -1e9;
      for (const [x, z] of h.pts) { const dx = x - ball.x, dz = z - ball.z, along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx); if (along > 3 && side < 28) { reach = Math.min(reach, along); carry = Math.max(carry, along); } }
      if (reach < 330 && carry > 0) list.push({ k: h.kind, reach, carry });
    }
    list.sort((a, b) => a.reach - b.reach);
    for (const h of list.slice(0, 3)) html += `<div class="mr"><span>${h.k}</span> ${Math.round(toUnits(h.reach))} / ${Math.round(toUnits(h.carry))}</div>`;
    if (list.length) html += `<div class="mr small">reach / carry, ${unitLabel()}</div>`;
    return html;
  }
}
