import { openLocker } from '../lockerRoom.js';
// course/ui.js: the screens and HUD pieces for a round: the setup screen, the scorecard, the
// winner screen, the hole banner, the players panel and the hole map.
import { settings, setSetting } from '../settings.js';
import { fmtDist, toUnits, unitLabel, fmtCtp } from '../units.js';
import { $, ov, esc, SHIRT_COLORS } from '../ui.js';
import { COURSES, courseById, holeSets, holeSetChoices, holeNums, setupHoles, courseMapSVG, DEFAULT_COURSE, ctpHoleSets, altitudeNote } from './courses.js';
import { totals, toParText, matchStatus, stablefordPoints } from './rules.js';
import { carryAt, lieFactor } from '../physics.js';
import { VOLT_CHOICES, voltSetting } from './volt.js';
import { isTour, matchNow } from './roundState.js';
import { standings, bestBall } from './ctp.js';
import * as TM from './teams.js';
import * as PR from '../profiles.js';
import { indexText } from '../handicap.js';

// The fixed rules of a mode. Tour Match Play: match play from the course's tour tees (the championship
// tees; the back tees on the Short Nine), no carts, drinks or mulligans. Closest to the pin: tee shots
// only, so no gimmes, mulligans, beer or VOLT, and no side contest.
export function tourSetup(S) {
  if (S.mode === 'ctp') return Object.assign(S, { scoring: 'stroke', gimmes: false, beer: false, volt: 'off', mulligans: 'off', ctpSide: false, ctpBalls: +S.ctpBalls === 3 ? 3 : 1, ctpWin: S.ctpWin === 'wins' ? 'wins' : 'total' });
  if (S.mode !== 'tour') return S;
  return Object.assign(S, { tee: courseById(S.course).tourTee || 'championship', scoring: 'match', gimmes: false, beer: false, volt: 'off', mulligans: 'off', maxDouble: true, ctpSide: false });
}
// closest to the pin as a side contest in a normal round: on by default on a par-3 course
const sideDefault = c => c.holes.every(h => h.par === 3);
export const CTP_MAX_PLAYERS = 6; // the closest-to-the-pin challenge is quick: up to 6 on one computer
// the hole numbers a round plays (from its course and the Holes choice)
export const roundHoleNums = R => holeNums(R.setup);
const SETUP_KEY = 'fairway-friends-course-setup-v1';
export const LOCAL_MAX_PLAYERS = 4; // taking turns on one computer gets slow beyond this (online allows 6)
const DEFAULT_NAMES = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5', 'Player 6'];

export function loadSetup() {
  let s = null; try { s = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null'); } catch (e) { /* ignore */ }
  const d = { format: 'individual', teamFormat: 'scramble', teamScoring: 'stroke', teamAssign: [0, 1, 0, 1, 0, 1], nTeams: 2, minDrives: 0, handicaps: false, course: DEFAULT_COURSE, ctpN: 3, ctpBalls: 1, ctpWin: 'total', ctpSideBy: {}, mode: 'casual', holes: 'front', count: 1, players: [], tee: 'middle', scoring: 'stroke', gimmes: true, wind: true, maxDouble: true, autoTravel: false, mulligans: 'nine', beer: true, volt: '2', autoNext: 'off' };
  s = Object.assign(d, s || {});
  for (let i = 0; i < CTP_MAX_PLAYERS; i++) s.players[i] = Object.assign({ name: i === 0 ? settings.name : DEFAULT_NAMES[i], color: i === 0 ? settings.color : SHIRT_COLORS[(i * 2 + 1) % SHIRT_COLORS.length], handed: i === 0 ? settings.handed : 'right' }, s.players[i] || {});
  return s;
}
function saveSetup(s) { try { localStorage.setItem(SETUP_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }
// the setup screen opens on this course, as a casual round (after the tutorial: the Short Nine)
export function presetCourse(id) { const S = loadSetup(); S.course = id; S.mode = 'casual'; saveSetup(S); }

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
  const sets = () => holeSets(courseById(S.course));
  const lenOf = (set, tee) => sets()[set].reduce((a, n) => a + Math.round(holeLen(n, tee, S.course)), 0);
  const parOf = set => sets()[set].reduce((a, n) => a + courseById(S.course).holes[n - 1].par, 0);
  function render() {
    S.course = courseById(S.course).id; if (!sets()[S.holes]) S.holes = 'full'; // a course that's gone, or a nine-hole course
    const course = courseById(S.course);
    if (!course.teeNames[S.tee]) S.tee = 'middle';
    const ctpSets = ctpHoleSets(course); if (!ctpSets[S.ctpN]) S.ctpN = +Object.keys(ctpSets)[0];
    if (S.mode === 'tour' && !opts.online) S.count = Math.max(2, S.count); // match play: 2 to 4 players here
    if (S.mode !== 'ctp') S.count = Math.min(S.count, LOCAL_MAX_PLAYERS);
    const teams = S.mode === 'casual' && S.format === 'teams';
    if (teams && !opts.online) { S.count = 4; S.nTeams = 2; } // on one computer: 2 v 2
    const sideOn = S.ctpSideBy[course.id] ?? sideDefault(course);
    const rows = S.players.slice(0, S.count).map((p, i) => `
      <div class="pRow">
        <span class="pNum" style="background:${p.color}">${i + 1}</span>
        <input type="text" maxlength="14" data-i="${i}" class="pName" value="${esc(p.name)}" list="profileNames" autocomplete="off">
        <span class="pHcp small" title="Handicap index (from this player's rounds on this computer)">${opts.online && i > 0 ? '' : `HCP ${indexText(PR.indexFor(p.name))}`}</span>
        <span class="swatches small">${SHIRT_COLORS.map(c => `<button type="button" class="swatch ${c === p.color ? 'on' : ''}" data-i="${i}" data-c="${c}" style="background:${c}" aria-label="colour"></button>`).join('')}</span>
        ${seg('pHand' + i, p.handed, [['right', 'R'], ['left', 'L']])}
        <button type="button" class="secondary lookBtn" data-i="${i}" title="Choose this player's clothes, clubs, bag, cart and ball">Look</button>
        ${S.mode === 'casual' && S.format === 'teams' && !opts.online ? `<button type="button" class="teamChip" data-i="${i}" style="background:${TM.TEAM_COLORS[S.teamAssign[i] % 2].color}" title="Click to change team">${TM.TEAM_COLORS[S.teamAssign[i] % 2].name}</button>` : ''}
      </div>`).join('');
    const tour = S.mode === 'tour', ctp = S.mode === 'ctp', tee = tour ? course.tourTee : S.tee;
    const ctpNums = ctpSets[S.ctpN], list = ns => ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}` : String(ns[0]);
    ov(`<h2>${opts.online ? 'Host an online round' : 'Play a round'}</h2>
    <p class="small">${esc(course.name)} &middot; ${ctp ? `closest to the pin on hole${ctpNums.length > 1 ? 's' : ''} ${list(ctpNums)}` : `par ${parOf(S.holes)} &middot; ${fmtDist(lenOf(S.holes, tee), { round: true })} from the ${course.teeNames[tee].toLowerCase()} tees`}</p>
    <h3>Course</h3>
    <div class="courseList" id="sCourse">${COURSES.map(c => `<button type="button" class="courseCard ${c.id === S.course ? 'on' : ''}" data-v="${c.id}">${courseMapSVG(c)}<b>${esc(c.name)}</b><span class="small">${c.holes.length} holes &middot; par ${c.par}</span>${c.altitude ? `<span class="small altNote">${esc(altitudeNote(c))}</span>` : ''}</button>`).join('')}</div>
    <h3>Game type</h3>${seg('sMode', S.mode || 'casual', [['casual', 'Casual round'], ['tour', 'Tour Match Play'], ['ctp', 'Closest to the pin']])}
    ${S.mode === 'casual' ? `<div class="setupOpts fmtOpts"><label><span>Format</span>${seg('sFormat', S.format, [['individual', 'Individual'], ['teams', 'Teams']])}</label>
      ${teams ? `<label><span>Team format</span>${seg('sTFormat', S.teamFormat, Object.entries(TM.FORMATS).map(([k, f]) => [k, f.name]))}</label>
      <label><span>Team scoring</span>${seg('sTScore', S.teamScoring, [['stroke', 'Stroke play'], ['match', 'Match play']])}</label>
      ${S.teamFormat === 'scramble' ? `<label><span>Minimum drives per player (18 holes; half on 9)</span>${seg('sMinDr', S.minDrives, [[0, 'Off'], [2, '2'], [3, '3'], [4, '4']])}</label>` : ''}` : ''}</div>
    ${teams ? `<p class="small"><b>${TM.FORMATS[S.teamFormat].name}</b>: ${TM.FORMATS[S.teamFormat].text} ${opts.online ? 'Teams need <b>4 players</b> (2 v 2) or <b>6</b> (3 v 3, or three teams of 2): you set them in the lobby once your friends have joined.' : 'Four players on this computer, two teams of two: click a player\'s team to change it, or <button type="button" class="secondary small" id="sRandTeams">Random teams</button>'}</p>` : ''}` : ''}
    ${ctp ? `<p class="small"><b>Closest to the pin challenge</b>: tee shots only, no putting. Each ball is measured where it stops; a ball off the green counts after every ball on it, and water or out of bounds is no score. A leaderboard after each hole; the winner has the smallest total of their best distances, or the most holes won. 1 to 6 players${opts.online ? ' (friends join from the link)' : ''}.</p>` : ''}
    ${tour ? `<p class="small">The <b>${esc(course.event || 'Fairway Friends Match Play Championship')}</b>: match play from the ${tee === 'championship' ? 'black championship' : 'back'} tees: the outright lowest score wins a hole, a tie halves it, and the most holes won takes the match (sudden death if it's level). No carts, beer, VOLT or mulligans, and no gimmes: one against one, press <b>C</b> to concede your opponent's putt.${opts.online ? ' <b>2 to 5 players</b>: start when at least one friend has joined.' : ' 2 to 4 players on this computer (up to 5 online).'}</p>` : ''}
    <h3>Holes</h3>${ctp ? seg('sCtpN', S.ctpN, Object.keys(ctpSets).map(k => [k, `${k} hole${k > 1 ? 's' : ''}`])) : seg('sHoles', S.holes, holeSetChoices(course))}
    <h3>${opts.online ? 'You' : 'Players'}</h3>
    ${opts.online || teams ? '' : seg('sCount', S.count, (tour ? [] : [[1, '1']]).concat([[2, '2'], [3, '3'], [4, '4']], ctp ? [[5, '5'], [6, '6']] : []))}
    <div class="pRows">${rows}</div><datalist id="profileNames">${PR.profiles().map(pr => `<option value="${esc(pr.name)}">`).join('')}</datalist>
    <p class="small">${opts.online ? 'Friends join with the link you get next. R / L: right- or left-handed.' : 'Local play: everyone takes turns on this computer. R / L: right- or left-handed.'}</p>
    <h3>Round</h3>
    <div class="setupOpts">
      ${tour ? '' : `<label><span>Tees</span>${seg('sTee', S.tee, Object.entries(course.teeNames))}</label>`}
      ${ctp ? `<label><span>Balls per player per hole</span>${seg('sCtpBalls', S.ctpBalls, [[1, '1'], [3, '3']])}</label>
      <label><span>The winner</span>${seg('sCtpWin', S.ctpWin, [['total', 'Smallest total'], ['wins', 'Most holes won']])}</label>` : ''}
      ${tour || ctp ? '' : `<label><span>Closest to the pin (hole${course.ctpHoles.length > 1 ? 's' : ''} ${list(course.ctpHoles)})</span>${seg('sCtpSide', sideOn, [['true', 'On'], ['false', 'Off']])}</label>
      ${teams ? '' : `<label><span>Scoring</span>${seg('sScore', S.scoring, [['stroke', 'Stroke'], ['stableford', 'Stableford'], ['match', 'Match'], ['skins', 'Skins']])}</label>`}
      <label><span>Use handicaps</span>${seg('sHcp', !!S.handicaps, [['false', 'Off'], ['true', 'On']])}</label>
      <label><span>Gimmes (4 ft)</span>${seg('sGimme', S.gimmes, [['true', 'On'], ['false', 'Off']])}</label>
      <label><span>Beer on the course</span>${seg('sBeer', S.beer !== false, [['true', 'On'], ['false', 'Off']])}</label>
      <label><span>VOLT energy drinks</span>${seg('sVolt', voltSetting(S), VOLT_CHOICES)}</label>`}
      <label><span>Wind</span>${seg('sWind', S.wind, [['true', 'On'], ['false', 'Calm']])}</label>
      ${course.theme === 'coastal' ? `<label><span>Time of day</span>${seg('sLight', S.light || 'random', [['midday', 'Midday'], ['golden', 'Golden evening'], ['random', 'Either (1 in 3 golden)']])}</label>` : ''}
      ${tour || ctp ? '' : `<label><span>Pick up at double par</span>${seg('sMax', S.maxDouble, [['true', 'On'], ['false', 'Off']])}</label>`}
      ${opts.online ? `<label><span>Auto next hole</span>${seg('sNext', S.autoNext || 'off', [['off', 'Off'], ['60', 'After 60 s'], ['120', 'After 120 s']])}</label>` : ''}
      ${tour || ctp ? '' : `<label><span>Mulligans (redo a tee shot)</span>${seg('sMull', S.mulligans, [['off', 'Off'], ['nine', 'One per nine'], ['any', 'Unlimited']])}</label>`}
      ${ctp ? '' : `<label><span>Start turns at my ball</span>${seg('sAuto', S.autoTravel, [['false', 'No, walk'], ['true', 'Yes']])}</label>`}
      <label><span>Distances</span>${seg('sUnits', settings.units, [['metres', 'Metres'], ['yards', 'Yards']])}</label>
    </div>
    <p class="small" id="sNote">${!tour && !ctp && !opts.online && S.scoring === 'match' && S.count !== 2 ? '<b style="color:#b3261e">Match play is for 2 players.</b> With another number of players the round is played as stroke play.' : ''}</p>
    <p style="margin-top:16px;display:flex;gap:10px"><button class="primary" id="sStart">${opts.online ? 'Create game' : 'Tee off'} <span>&#x25B6;</span></button><button class="secondary" id="sBack">Back</button></p>`);
    document.querySelectorAll('#sCourse .courseCard').forEach(b => b.onclick = () => { S.course = b.dataset.v; render(); });
    bindSeg('sMode', v => { S.mode = v; render(); });
    bindSeg('sHoles', v => { S.holes = v; render(); });
    bindSeg('sCtpN', v => { S.ctpN = +v; render(); });
    bindSeg('sCtpBalls', v => { S.ctpBalls = +v; });
    bindSeg('sCtpWin', v => { S.ctpWin = v; });
    bindSeg('sCtpSide', v => { S.ctpSideBy[course.id] = v === 'true'; });
    bindSeg('sCount', v => { S.count = +v; render(); });
    bindSeg('sTee', v => { S.tee = v; render(); });
    bindSeg('sScore', v => { S.scoring = v; render(); });
    bindSeg('sFormat', v => { S.format = v; render(); });
    bindSeg('sTFormat', v => { S.teamFormat = v; render(); });
    bindSeg('sTScore', v => { S.teamScoring = v; });
    bindSeg('sMinDr', v => { S.minDrives = +v; });
    bindSeg('sHcp', v => { S.handicaps = v === 'true'; });
    document.querySelectorAll('.teamChip').forEach(b => b.onclick = () => { const i = +b.dataset.i; S.teamAssign[i] = (S.teamAssign[i] + 1) % 2; render(); });
    if ($('sRandTeams')) $('sRandTeams').onclick = () => { const a = TM.randomAssign(4, 2); a.forEach((t, i) => { S.teamAssign[i] = t; }); render(); };
    bindSeg('sGimme', v => { S.gimmes = v === 'true'; });
    bindSeg('sBeer', v => { S.beer = v === 'true'; });
    bindSeg('sVolt', v => { S.volt = v; delete S.power; });
    bindSeg('sWind', v => { S.wind = v === 'true'; });
    bindSeg('sLight', v => { S.light = v; });
    bindSeg('sMax', v => { S.maxDouble = v === 'true'; });
    bindSeg('sAuto', v => { S.autoTravel = v === 'true'; });
    bindSeg('sMull', v => { S.mulligans = v; });
    bindSeg('sNext', v => { S.autoNext = v; });
    bindSeg('sUnits', v => { setSetting('units', v); render(); });
    for (let i = 0; i < S.count; i++) bindSeg('pHand' + i, v => { S.players[i].handed = v; });
    // Who's playing: a name that's a profile on this computer brings its colour and look (chosen from the list)
    document.querySelectorAll('.pName').forEach(inp => inp.oninput = () => {
      const i = +inp.dataset.i, pl = S.players[i]; pl.name = inp.value.trim().slice(0, 14) || DEFAULT_NAMES[i];
      const pr = PR.profileByName(pl.name), hc = inp.parentElement.querySelector('.pHcp'); if (hc) hc.textContent = `HCP ${indexText(PR.indexFor(pl.name))}`;
      if (pr && (inp.list && [...inp.list.options].some(o => o.value === inp.value))) { if (pr.color) pl.color = pr.color; if (pr.look) pl.look = pr.look; saveSetup(S); render(); const again = document.querySelector(`.pName[data-i="${i}"]`); if (again) { again.focus(); again.setSelectionRange(99, 99); } }
    });
    document.querySelectorAll('.pRow .swatch').forEach(b => b.onclick = () => { S.players[+b.dataset.i].color = b.dataset.c; render(); });
    // each player's look, in the Locker room (player 1's is your own, also used on the range and online)
    document.querySelectorAll('.lookBtn').forEach(b => b.onclick = () => {
      const i = +b.dataset.i, pl = S.players[i];
      if (i === 0 && !pl.look) pl.look = settings.look;
      openLocker(pl, look => { pl.look = look; if (i === 0) setSetting('look', look); saveSetup(S); render(); }, render);
    });
    $('sStart').onclick = () => {
      saveSetup(S);
      if (S.players[0].name !== settings.name) setSetting('name', S.players[0].name);
      if (!S.players[0].look) S.players[0].look = settings.look; // your own look
      // the course and its hole numbers go with the setup (sent to friends online and saved with the round)
      const nums = ctp ? ctpNums : holeNums({ course: S.course, holes: S.holes });
      const tf = teams ? S.teamFormat : 'individual';
      if (teams && !opts.online && !TM.teamsValid(TM.makeTeams(S.teamAssign.slice(0, 4), 2), 4)) { $('sNote').innerHTML = '<b style="color:#b3261e">The teams must be two players each.</b> Click a team to change it, or use Random teams.'; return; }
      const out = JSON.parse(JSON.stringify(Object.assign({}, S, { holeNums: nums, players: S.players.slice(0, S.count).map(p => Object.assign({}, p, { index: PR.indexFor(p.name) })), scoring: teams ? 'stroke' : !ctp && !opts.online && S.scoring === 'match' && S.count !== 2 ? 'stroke' : S.scoring,
        ctpSide: !ctp && !tour && sideOn, ctpHoles: course.ctpHoles.slice(), format: tour || ctp ? 'individual' : tf,
        teams: teams && !opts.online ? TM.makeTeams(S.teamAssign.slice(0, 4), 2) : null, handicaps: !tour && !ctp && !!S.handicaps })));
      delete out.ctpSideBy; delete out.ctpN; delete out.teamAssign; delete out.teamFormat;
      onStart(tourSetup(out)); // (the saved setup keeps the casual choices for next time)
    };
    $('sBack').onclick = onBack;
  }
  render();
}
// Hole length from a tee (cached, computed from the hole data without building the world)
const lenCache = {};
import { buildHoleWorld } from './hole.js';
export function holeLen(n, tee, courseId) {
  const c = courseById(courseId), k = c.id + n + tee; if (lenCache[k] == null) lenCache[k] = buildHoleWorld(c.holes[n - 1]).length(tee);
  return lenCache[k];
}

// ---------- scorecard ----------
// R: the round (setup, players with card/picked); current: the hole number being played (or null)
export function scorecardHTML(R, current, liveStrokes = {}) {
  const holes = setupHoles(R.setup);
  const halves = [holes.filter(h => h.n <= 9), holes.filter(h => h.n > 9)].filter(a => a.length);
  // bolt: a charged (VOLT) shot was played on this hole, marked so everyone can see
  const tour = isTour(R);
  const cell = (s, par, picked, bolt) => {
    if (tour && s != null && picked) return '<td><span class="sc pu" title="Didn\'t hole out (conceded or picked up)">-</span></td>';
    if (s == null) return bolt ? '<td><span class="bolt" title="Charged shot (VOLT)">\u26A1</span></td>' : '<td></td>';
    const d = s - par, cls = picked ? 'pu' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'dbl' : '';
    return `<td><span class="sc ${cls}">${s}</span>${bolt ? '<span class="bolt" title="Charged shot (VOLT)">\u26A1</span>' : ''}</td>`;
  };
  let html = '<div class="cardWrap">';
  for (const half of halves) {
    const label = half[0].n <= 9 ? 'Out' : 'In';
    html += `<table class="card"><tr class="hd"><th>Hole</th>${half.map(h => `<th class="${h.n === current ? 'cur' : ''}">${h.n}</th>`).join('')}<th>${label}</th></tr>`;
    html += `<tr class="par"><th>Par</th>${half.map(h => `<td>${h.par}</td>`).join('')}<td>${half.reduce((a, h) => a + h.par, 0)}</td></tr>`;
    html += `<tr class="si"><th>SI</th>${half.map(h => `<td>${h.si}</td>`).join('')}<td></td></tr>`;
    html += `<tr class="len"><th>${unitLabel()}</th>${half.map(h => `<td>${Math.round(toUnits(holeLen(h.n, R.setup.tee, R.setup.course)))}</td>`).join('')}<td></td></tr>`;
    const one = TM.oneScore(R.setup), dots = (k, n) => { const v = k && k[n]; return v > 0 ? `<i class="hsDots" title="${v} handicap stroke${v > 1 ? 's' : ''}">${'\u2022'.repeat(Math.min(3, v))}</i>` : ''; };
    const withDots = (td, k, n) => (k ? td.replace('</td>', `${dots(k, n)}</td>`) : td);
    // one ball per team (scramble, alternate shot): a row for each team instead of each player
    if (one) R.setup.teams.forEach((T, t) => {
      const tc = (R.teamCards && R.teamCards[t]) || {}, sum = half.reduce((a, h) => a + (tc[h.n] ?? 0), 0), k = R.hcp && R.hcp.team[t];
      const live = h => h.n === current && tc[h.n] == null && liveStrokes[R.players[T.members[0]].name];
      html += `<tr class="teamRow"><th><span class="dot" style="background:${T.color}"></span>${esc(T.name)} <small>${T.members.map(pid => esc(R.players[pid].name)).join(' &amp; ')}</small></th>${half.map(h => withDots(live(h) ? `<td class="live">${live(h)}</td>` : cell(tc[h.n], h.par, R.players[T.members[0]].picked[h.n]), k, h.n)).join('')}<td><b>${sum || ''}</b></td></tr>`;
    });
    for (const p of one ? [] : TM.isTeamFormat(R.setup) ? R.setup.teams.flatMap(T => T.members.map(pid => R.players[pid])) : R.players) {
      const sum = tour ? '' : half.reduce((a, h) => a + (p.card[h.n] ?? 0), 0), pid = R.players.indexOf(p), k = R.hcp && R.hcp.player[pid];
      const tcol = TM.isTeamFormat(R.setup) ? R.setup.teams[TM.teamOf(R.setup.teams, pid)].color : null;
      html += `<tr${tcol ? ` style="box-shadow:inset 4px 0 ${tcol}"` : ''}><th><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</th>${half.map(h => withDots(h.n === current && p.card[h.n] == null && liveStrokes[p.name] ? `<td class="live">${liveStrokes[p.name]}${p.bolts && p.bolts[h.n] ? '<span class="bolt" title="Charged shot (VOLT)">\u26A1</span>' : ''}</td>` : cell(p.card[h.n], h.par, p.picked[h.n], p.bolts && p.bolts[h.n]), k, h.n)).join('')}<td><b>${sum || ''}</b></td></tr>`;
      // best ball: the team's row after its last player (the best score counts)
      if (R.setup.format === 'bestball') { const t = TM.teamOf(R.setup.teams, pid), T = R.setup.teams[t]; if (T.members[T.members.length - 1] === pid) html += teamBestRow(R, t, half); }
      if (isTour(R) && p === R.players[R.players.length - 1]) html += matchRow(R, half);
      if (R.setup.scoring === 'stableford' && !TM.isTeamFormat(R.setup)) { const k = R.hcp && R.hcp.player[pid], sp = h => stablefordPoints(p.card[h.n] - ((k && k[h.n]) || 0), h.par, p.picked[h.n]); html += `<tr class="pts"><th>points${k ? ' (net)' : ''}</th>${half.map(h => `<td>${p.card[h.n] == null ? '' : sp(h)}</td>`).join('')}<td>${half.reduce((a, h) => a + (p.card[h.n] == null ? 0 : sp(h)), 0)}</td></tr>`; }
    }
    if (TM.isSkins(R.setup)) html += skinsRow(R, half);
    html += '</table>';
  }
  if (TM.isTeamFormat(R.setup)) return `<div class="cardScroll">${html}</div>${teamTotalsHTML(R, holes)}${legend(R)}</div>`; // (html opens the card's wrapper)
  if (tour) {
    // match play: holes won, not strokes
    const res = (R.match && R.match.res) || [];
    html += '</div><table class="card tot"><tr class="hd"><th></th><th>Holes won</th><th>Halved</th><th>Thru</th></tr>';
    R.players.forEach((p, i) => { html += `<tr><th><span class="dot" style="background:${p.color}"></span>${esc(p.name)}</th><td><b>${res.filter(r => r.w === i).length}</b></td><td>${res.filter(r => r.w < 0).length}</td><td>${res.length}</td></tr>`; });
  } else html += '</div><table class="card tot"><tr class="hd"><th></th><th>Total</th><th>To par</th>' + (R.setup.scoring === 'stableford' ? '<th>Points</th>' : '') + (TM.isSkins(R.setup) ? '<th>Skins</th>' : '') + (R.hcp && settings.netScores !== false ? '<th>Net</th>' : '') + '<th>Thru</th></tr>';
  const sk = TM.isSkins(R.setup) ? skinsOf(R) : null;
  if (!tour) R.players.forEach((p, pid) => {
    const t = totals(p.card, holes, p.picked, R.hcp && R.hcp.player[pid]), net = R.hcp && settings.netScores !== false ? netTotal(p.card, holes, R.hcp.player[pid]) : null;
    html += `<tr><th><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${R.hcp ? ` <small>(${R.hcp.play[pid]})</small>` : ''}</th><td><b>${t.total || '-'}</b></td><td>${t.played ? toParText(t.toPar) : '-'}</td>${R.setup.scoring === 'stableford' ? `<td><b>${t.points}</b></td>` : ''}${sk ? `<td><b>${sk.won[pid]}</b></td>` : ''}${net ? `<td>${net.played ? net.total : '-'}</td>` : ''}<td>${t.played}</td></tr>`;
  });
  html += '</table>';
  if (isTour(R)) html += matchLine(R);
  else if (sk) html += `<p class="matchLine">Skins: ${R.players.map((p, i) => `<b>${esc(p.name)}</b> ${sk.won[i]}`).join(' &middot; ')}${sk.carry ? ` <span class="small">&middot; ${sk.carry} carried over</span>` : ''}</p>`;
  else if (R.setup.scoring === 'match' && R.players.length === 2) html += `<p class="matchLine">Match play: <b>${matchStatus(R.players[0].card, R.players[1].card, holes, R.players.map(p => p.name)).text}</b></p>`;
  html += isTour(R) ? '<p class="small legend"><span class="sc birdie">3</span> birdie or better &nbsp; <span class="sc bogey">5</span> bogey &nbsp; <span class="sc pu">-</span> didn\'t hole out (conceded or picked up) &nbsp; Match: who won the hole, <b>\u00BD</b> halved</p>'
    : '<p class="small legend"><span class="sc birdie">3</span> birdie or better &nbsp; <span class="sc bogey">5</span> bogey &nbsp; <span class="sc dbl">6</span> double bogey or worse &nbsp; <span class="sc pu">8</span> picked up</p>';
  return `<div class="cardScroll ${R.players.length > 4 ? 'many' : ''}">${html}</div>`; // 5-6 players: smaller rows; the holes scroll sideways if needed
}
export function showScorecard(R, current, live, title, buttons = []) {
  ov(`<h2>${title || 'Scorecard'}</h2>${scorecardHTML(R, current, live)}<p style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap">${buttons.map((b, i) => `<button class="${i ? 'secondary' : 'primary'}" id="scB${i}">${b.label}</button>`).join('')}</p>`);
  $('ovBox').classList.add('wide');
  buttons.forEach((b, i) => $('scB' + i).onclick = b.onClick);
}

// ---------- teams, skins and net scores on the card ----------
const netOf = R => (R.hcp ? { player: R.hcp.player, team: R.hcp.team } : null);
function netTotal(card, holes, k) { let total = 0, played = 0; for (const h of holes) { if (card[h.n] == null) continue; total += card[h.n] - ((k && k[h.n]) || 0); played++; } return { total, played }; }
function teamBestRow(R, t, half) {
  const T = R.setup.teams[t], net = netOf(R);
  const td = h => { const s = TM.teamHoleScore(R, t, h.n, net); return `<td>${s == null ? '' : `<span class="sc best">${s}</span>`}</td>`; };
  const sum = half.reduce((a, h) => a + (TM.teamHoleScore(R, t, h.n, net) ?? 0), 0);
  return `<tr class="teamRow"><th><span class="dot" style="background:${T.color}"></span>${esc(T.name)} <small>best${net ? ' (net)' : ''}</small></th>${half.map(td).join('')}<td><b>${sum || ''}</b></td></tr>`;
}
function teamTotalsHTML(R, holes) {
  const net = netOf(R), tt = TM.teamTotals(R, holes, net);
  let html = `<table class="card tot"><tr class="hd"><th></th><th>${net ? 'Net' : 'Total'}</th><th>To par</th><th>Thru</th></tr>`;
  for (const t of tt) { const T = R.setup.teams[t.t]; html += `<tr><th><span class="dot" style="background:${T.color}"></span>${esc(T.name)}${R.hcp && R.hcp.teamPlay.length ? ` <small>(${R.hcp.teamPlay[t.t]})</small>` : ''}</th><td><b>${t.played ? t.total : '-'}</b></td><td>${t.played ? toParText(t.toPar) : '-'}</td><td>${t.played}</td></tr>`; }
  html += '</table>';
  if (R.setup.teamScoring === 'match') html += `<p class="matchLine">Team match play: <b>${esc(TM.teamMatch(R, holes, net).text)}</b></p>`;
  if (R.setup.format === 'scramble' && R.teamDrives && +R.setup.minDrives) html += `<p class="small">Drives used: ${R.setup.teams.map((T, t) => T.members.map(pid => `${esc(R.players[pid].name)} ${(R.teamDrives[t] || {})[pid] || 0}`).join(', ')).join(' &middot; ')} (at least ${TM.minDrives(R.setup, holes.length)} each)</p>`;
  return html;
}
const legend = R => `<p class="small legend">${TM.FORMATS[R.setup.format].name}${R.setup.teamScoring === 'match' ? ', match play' : ', stroke play'} &middot; <span class="sc birdie">3</span> birdie or better &nbsp; <span class="sc bogey">5</span> bogey${R.hcp ? ' &nbsp; • handicap stroke' : ''}</p>`;
// skins so far, from the cards (net with handicaps)
export function skinsOf(R) {
  const holes = setupHoles(R.setup), k = R.hcp ? R.hcp.player : null;
  return TM.skins(holes.filter(h => R.players.some(p => p.card[h.n] != null)).map(h => ({ n: h.n, s: R.players.map((p, i) => (p.card[h.n] == null ? null : p.card[h.n] - ((k && k[i] && k[i][h.n]) || 0))) })), R.players.length);
}
function skinsRow(R, half) {
  const sk = skinsOf(R), byN = {}; for (const h of sk.holes) byN[h.n] = h;
  const td = h => { const r = byN[h.n]; if (!r || r.w == null) return '<td></td>'; if (r.w < 0) return `<td><span class="mr half" title="Tied: carried over">&rarr;</span></td>`; const p = R.players[r.w]; return `<td><span class="mr" style="background:${p.color}" title="${esc(p.name)} won ${r.worth} skin${r.worth > 1 ? 's' : ''}">${r.worth}</span></td>`; };
  return `<tr class="match"><th>Skins</th>${half.map(td).join('')}<td></td></tr>`;
}

// Tour Match Play: who won each hole (a dot in their colour and their initial, ½ for halved, - for
// holes played after the match was decided), then the status line and any sudden-death holes
function matchRow(R, half) {
  const res = (R.match && R.match.res) || [], byN = {};
  for (const r of res) if (!r.sd) byN[r.n] = r;
  const done = n => R.players[0].card[n] != null;
  const td = h => {
    const r = byN[h.n]; if (!r) return `<td>${done(h.n) ? '<span class="mr fun" title="After the match was decided: for fun">-</span>' : ''}</td>`;
    if (r.w < 0) return '<td><span class="mr half" title="Halved">½</span></td>';
    const p = R.players[r.w]; return `<td><span class="mr" style="background:${p.color}" title="${esc(p.name)} won the hole">${esc(p.name.slice(0, 1).toUpperCase())}</span></td>`;
  };
  return `<tr class="match"><th>Match</th>${half.map(td).join('')}<td></td></tr>`;
}
function matchLine(R) {
  const m = matchNow(R), sd = ((R.match && R.match.res) || []).filter(r => r.sd);
  const sdTxt = sd.length ? ` &middot; sudden death: ${sd.map(r => `hole ${r.n} ${r.w < 0 ? 'halved' : 'to ' + esc(R.players[r.w].name)}`).join(', ')}` : '';
  const over = R.match && R.match.over;
  return `<p class="matchLine">Match play: <b>${esc(over ? over.text : m.text)}</b>${over && R.match.fun ? ' <span class="small">(the holes after that were for fun)</span>' : ''}${sdTxt}</p>`;
}

// The end of the round: who won, by the chosen scoring
export function winnerText(R) {
  if (isTour(R)) { const o = R.match && R.match.over; return o ? `<b>${esc(o.text)}</b>!` : `The match is <b>${esc(matchNow(R).text)}</b>.`; }
  const holes = setupHoles(R.setup);
  if (TM.isTeamFormat(R.setup)) {
    const net = netOf(R);
    if (R.setup.teamScoring === 'match') { const m = TM.teamMatch(R, holes, net); return m.lead === 0 ? 'The team match is <b>halved</b>!' : `<b>${esc(m.text)}</b>!`; }
    const tt = TM.teamTotals(R, holes, net), best = Math.min(...tt.map(t => t.total)), w = tt.filter(t => t.total === best);
    return w.length > 1 ? `A tie on <b>${best}</b>${net ? ' net' : ''} between ${w.map(t => esc(R.setup.teams[t.t].name)).join(' and ')}!` : `<b>${esc(R.setup.teams[w[0].t].name)}</b> wins with <b>${best}</b>${net ? ' net' : ''} (${toParText(w[0].toPar)})!`;
  }
  if (TM.isSkins(R.setup)) {
    const sk = skinsOf(R), best = Math.max(...sk.won), w = sk.won.map((v, i) => (v === best ? i : -1)).filter(i => i >= 0);
    return `${w.length > 1 ? `${w.map(i => `<b>${esc(R.players[i].name)}</b>`).join(' and ')} share the most skins` : `<b>${esc(R.players[w[0]].name)}</b> wins the skins`} with <b>${best}</b>${sk.carry ? ` (${sk.carry} left on the table)` : ''}!`;
  }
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
  const holes = setupHoles(R.setup);
  $('playersPanel').classList.toggle('many', R.players.length > 4);
  if (R.setup.mode === 'ctp') { renderCtpPlayers(R, P, cur, order); return; }
  if (TM.isTeamFormat(R.setup)) { renderTeamPlayers(R, P, cur, holes); return; }
  const sk = TM.isSkins(R.setup) ? skinsOf(R) : null;
  $('playersPanel').innerHTML = order.map(id => {
    const p = P[id], rp = R.players[id], t = totals(rp.card, holes, rp.picked);
    const now = p.hs.done ? (p.hs.out ? 'out' : p.hs.conceded ? 'conceded' : p.hs.picked ? 'picked up' : isTour(R) && !p.hs.holed ? '' : `in ${p.hs.strokes}`) : p.hs.strokes ? `${p.hs.strokes} so far` : '';
    const won = ((R.match && R.match.res) || []).filter(r => r.w === id).length;
    const score = isTour(R) ? `${won} won` : sk ? `${sk.won[id]} skin${sk.won[id] === 1 ? '' : 's'}` : R.setup.scoring === 'stableford' ? `${t.points} pts` : t.played ? toParText(t.toPar) : 'E';
    return `<div class="pl ${id === cur ? 'turn' : ''}" data-id="${id}"><span class="dot" style="background:${rp.color}"></span><b>${esc(rp.name)}</b><span class="pls">${score}</span><span class="pln">${now}</span></div>`;
  }).join('') + (sk ? `<div class="pl match">This hole: worth ${TM.skinsWorth(sk)} skin${TM.skinsWorth(sk) > 1 ? 's' : ''}</div>` : '') + (isTour(R) ? `<div class="pl match">${esc((R.match && R.match.over && R.match.over.text) || matchNow(R).text)}</div>` : R.setup.scoring === 'match' && R.players.length === 2 ? `<div class="pl match">${matchStatus(R.players[0].card, R.players[1].card, holes, R.players.map(p => p.name)).text}</div>` : '');
  void holeN;
}

// team formats: each team with its score, then its players
function renderTeamPlayers(R, P, cur, holes) {
  const net = netOf(R), tt = TM.teamTotals(R, holes, net), one = TM.oneScore(R.setup);
  let html = '';
  R.setup.teams.forEach((T, t) => {
    const x = tt[t];
    html += `<div class="pl teamHead" style="border-left:4px solid ${T.color}"><b>${esc(T.name)}</b><span class="pls">${x.played ? toParText(x.toPar) : 'E'}${net ? ' net' : ''}</span></div>`;
    for (const id of T.members) {
      const p = P[id], rp = R.players[id], hs = p.hs || {};
      const now = hs.done ? (hs.picked ? 'picked up' : `in ${hs.strokes}`) : hs.strokes ? (one ? `team ${hs.strokes}` : `${hs.strokes} so far`) : '';
      html += `<div class="pl ${id === cur ? 'turn' : ''}" data-id="${id}" style="border-left:4px solid ${T.color}"><span class="dot" style="background:${rp.color}"></span><b>${esc(rp.name)}</b><span class="pls"></span><span class="pln">${now}</span></div>`;
    }
  });
  if (R.setup.teamScoring === 'match') html += `<div class="pl match">${esc(TM.teamMatch(R, holes, net).text)}</div>`;
  $('playersPanel').innerHTML = html;
}

// the closest to the pin challenge: the standings (total of best distances, or holes won) and this hole's best ball
function renderCtpPlayers(R, P, cur, order) {
  const ns = [...new Set(R.players.flatMap(rp => Object.keys(rp.ctp || {}).map(Number)))];
  const rows = standings(R.players.map((rp, i) => ({ pid: i, name: rp.name })), ns.map(n => ({ n, entries: R.players.map((rp, i) => ({ pid: i, name: rp.name, balls: (rp.ctp && rp.ctp[n]) || [] })) })), R.setup.ctpWin);
  $('playersPanel').innerHTML = order.map(id => {
    const rp = R.players[id], r = rows.find(x => x.pid === id), hs = P[id].hs || {}, b = bestBall(hs.balls);
    const score = !ns.length ? '-' : R.setup.ctpWin === 'wins' ? `${r.wins} won` : fmtCtp(r.total);
    const now = b ? (b.kind === 'ace' ? 'ACE!' : b.d == null ? 'no score' : fmtCtp(b.d)) : '';
    return `<div class="pl ${id === cur ? 'turn' : ''}" data-id="${id}"><span class="dot" style="background:${rp.color}"></span><b>${esc(rp.name)}</b><span class="pls">${score}</span><span class="pln">${now}</span></div>`;
  }).join('');
}

// ---------- hole map ----------
// Draws the hole top-down with the tee at the bottom and the green at the top, the balls, the
// aim line and where a full swing lands, and lists the green and hazard distances underneath.
export class HoleMap {
  // canvas: the <canvas> to draw in. opts.onAim(x, z): a click on the map (aim there).
  // opts.hoverFrom(): where hover distances are measured from (your ball).
  constructor(canvas = $('mapCanvas'), opts = {}) {
    this.cv = canvas; this.g = this.cv.getContext('2d'); this.bg = null; this.opts = opts;
    this.zoom = 1; this.hover = null; this.drag = null; this.last = null;
    this.bindMouse();
  }
  // the canvas keeps its own pixel size in step with how big it's shown (sharp on any screen)
  fitCanvas() {
    const r = this.cv.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(450000 / Math.max(1, r.width * r.height))); // at most ~450k pixels to draw
    const w = Math.max(50, Math.round(r.width * k)), h = Math.max(50, Math.round(r.height * k)); this.pr = r.width ? w / r.width : 1;
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; this.bg = null; return true; }
    return false;
  }
  setHole(world) {
    this.world = world;
    const t = world.tees.back, g = world.green;
    this.ang = Math.atan2(g.x - t.x, -(g.z - t.z));               // tee -> green direction (yaw)
    // the whole hole: tees to behind the green, plus the sides of every path point
    const pts = [[t.x, t.z], [g.x, g.z]].concat(world.def.path, world.cartPath.map(c => [c.x, c.z]));
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (const [x, z] of pts) { const [u, v] = this.rot(x, z); minU = Math.min(minU, u); maxU = Math.max(maxU, u); minV = Math.min(minV, v); maxV = Math.max(maxV, v); }
    this.box = { minU: minU - 30, maxU: maxU + 30, minV: minV - 25, maxV: maxV + 45 };
    this.reset();
  }
  // whole hole again
  reset() { this.zoom = 1; this.cu = (this.box.minU + this.box.maxU) / 2; this.cvv = (this.box.minV + this.box.maxV) / 2; this.bg = null; this.fitCanvas(); }
  get sc() { const W = this.cv.width, H = this.cv.height, b = this.box; return Math.min(W / (b.maxU - b.minU), H / (b.maxV - b.minV)) * this.zoom; }
  // zoom by k around canvas point (px, py), from the whole hole to 6x closer
  zoomAt(k, px = this.cv.width / 2, py = this.cv.height / 2) {
    const [x, z] = this.toWorld(px, py), [u, v] = this.rot(x, z);
    const nz = Math.max(1, Math.min(6, this.zoom * k)); if (nz === this.zoom) return;
    this.zoom = nz; const sc = this.sc;
    this.cu = u - (px - this.cv.width / 2) / sc; this.cvv = v + (py - this.cv.height / 2) / sc;
    if (nz === 1) { this.cu = (this.box.minU + this.box.maxU) / 2; this.cvv = (this.box.minV + this.box.maxV) / 2; }
    this.redraw();
  }
  pan(dx, dy) { if (this.zoom <= 1) return; const sc = this.sc; this.cu -= dx / sc; this.cvv += dy / sc; this.redraw(); }
  redraw() { if (this.last) this.draw(this.last); }
  bindMouse() {
    const cv = this.cv, pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    // the wheel over the map zooms the map (and doesn't change club or step back from the ball)
    cv.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); const [x, y] = pos(e); this.zoomAt(e.deltaY < 0 ? 1.25 : 0.8, x, y); }, { passive: false });
    cv.addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); this.drag = { p: pos(e), moved: 0 }; });
    window.addEventListener('mousemove', e => {
      if (!this.world) return;
      if (this.drag) { const p = pos(e), dx = p[0] - this.drag.p[0], dy = p[1] - this.drag.p[1]; this.drag.moved += Math.abs(dx) + Math.abs(dy); this.drag.p = p; this.pan(dx, dy); }
      const r = cv.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const was = this.hover; this.hover = inside ? pos(e) : null;
      if (inside || was) this.redraw();
    });
    window.addEventListener('mouseup', e => {
      const d = this.drag; this.drag = null;
      if (d && d.moved < 6 && this.opts.onAim) { const [x, z] = this.toWorld(...pos(e)); this.opts.onAim(x, z); } // a click: aim there
    });
  }
  rot(x, z) { const c = Math.cos(this.ang), s = Math.sin(this.ang); return [x * c + z * s, -(x * -s + z * c)]; } // u = across (right), v = towards the green
  toMap(x, z) { const [u, v] = this.rot(x, z), sc = this.sc; return [this.cv.width / 2 + (u - this.cu) * sc, this.cv.height / 2 - (v - this.cvv) * sc]; }
  toWorld(px, py) {
    const sc = this.sc, u = (px - this.cv.width / 2) / sc + this.cu, v = -(py - this.cv.height / 2) / sc + this.cvv;
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    // invert rot: u = x c + z s ; v = x s - z c  ->  x = u c + v s ; z = u s - v c
    return [u * c + v * s, u * s - v * c];
  }
  // The ground, drawn from the hole itself at the current zoom (so it stays sharp when zoomed in).
  // Redrawn only when the view changes; while you zoom or pan, the last one is stretched until then.
  renderBg() {
    const W = this.cv.width, H = this.cv.height, world = this.world;
    const img = this.g.createImageData(W, H), col = { fairway: [96, 168, 64], green: [120, 200, 90], fringe: [86, 150, 58], rough: [52, 110, 42], sand: [236, 214, 150], water: [60, 135, 190], tee: [110, 180, 80], ob: [44, 84, 40], path: [176, 170, 158] };
    const sc = this.sc, stripeW = Math.max(3, 6 * (sc / (this.sc / this.zoom)) * 0.5);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const [x, z] = this.toWorld(px, py), s = world.surf(x, z), c = col[s] || col.rough, i = (py * W + px) * 4;
      const stripe = s === 'fairway' && (Math.floor((x * 0.7 + z * 0.3) / 8) % 2) ? 8 : 0;
      img.data[i] = c[0] + stripe; img.data[i + 1] = c[1] + stripe; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    void stripeW;
    const bg = document.createElement('canvas'); bg.width = W; bg.height = H; const bgc = bg.getContext('2d'); bgc.putImageData(img, 0, 0);
    // trees as dark dots
    bgc.fillStyle = 'rgba(20,50,20,0.55)';
    for (const tr of world.trees) { const [px, py] = this.toMap(tr.x, tr.z); if (px > -8 && px < W + 8 && py > -8 && py < H + 8) { bgc.beginPath(); bgc.arc(px, py, Math.max(1.5, tr.cr * sc * 0.8), 0, 7); bgc.fill(); } }
    this.bg = bg; this.bgView = { zoom: this.zoom, cu: this.cu, cvv: this.cvv, sc };
  }
  // st: { ball:{x,z}, yaw, club, lie, others:[{x,z,color}], color, me, slope:[[x,z],...], mine:{x,z} }
  draw(st) {
    const g = this.g, W = this.world; if (!W) return;
    this.last = st;
    this.fitCanvas();
    const w = this.cv.width, h = this.cv.height, k = this.pr || 1; // marker and text sizes in screen pixels
    const view = this.bgView, same = this.bg && view && view.zoom === this.zoom && view.cu === this.cu && view.cvv === this.cvv;
    if (!this.bg) this.renderBg();
    else if (!same) {
      // stretch the old picture into place now; draw a sharp one when the view has settled
      const s = this.sc / view.sc, ox = w / 2 - w / 2 * s + (view.cu - this.cu) * this.sc, oy = h / 2 - h / 2 * s - (view.cvv - this.cvv) * this.sc;
      g.fillStyle = '#34692a'; g.fillRect(0, 0, w, h); g.drawImage(this.bg, ox, oy, w * s, h * s);
      clearTimeout(this.bgT); this.bgT = setTimeout(() => { this.renderBg(); this.redraw(); }, 90);
    }
    if (same || !view) g.drawImage(this.bg, 0, 0);
    // the flag (an arrow at the edge if it's off the map)
    this.marker(W.cupX, W.cupZ, (x, y) => {
      g.strokeStyle = '#fff'; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 12 * k); g.stroke();
      g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(x, y - 12 * k); g.lineTo(x + 8 * k, y - 9 * k); g.lineTo(x, y - 6 * k); g.fill();
    }, '#ffd23f');
    // green reading (slope balls) when they're on and you've zoomed in
    if (st.slope && this.zoom > 2) { g.fillStyle = 'rgba(255,255,255,0.8)'; for (const [x, z] of st.slope) { const [px, py] = this.toMap(x, z); g.fillRect(px - k * 0.8, py - k * 0.8, k * 1.6, k * 1.6); } }
    // the carts: a small cart shape, with a dot for each bag on board in its owner's colour
    for (const c of st.carts || []) {
      const [x, y] = this.toMap(c.x, c.z); if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;
      g.save(); g.translate(x, y); g.rotate(c.yaw - this.ang); g.fillStyle = '#f2f2ec'; g.strokeStyle = '#102017'; g.lineWidth = k;
      g.fillRect(-3 * k, -4.5 * k, 6 * k, 9 * k); g.strokeRect(-3 * k, -4.5 * k, 6 * k, 9 * k);
      c.colors.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc((c.colors.length > 1 ? (i ? 1.5 : -1.5) : 0) * k, 2.5 * k, 1.4 * k, 0, 7); g.fill(); });
      g.restore();
    }
    // the beer cart: a yellow cart with a beer glass, with a pulsing ring while it's on its way to you
    if (st.beer) {
      const [x, y] = this.toMap(st.beer.x, st.beer.z);
      if (x > -8 && y > -8 && x < w + 8 && y < h + 8) {
        if (st.beer.coming) { const r = (5 + 3 * (0.5 + 0.5 * Math.sin(performance.now() / 180))) * k; g.strokeStyle = 'rgba(255,210,63,0.9)'; g.lineWidth = 1.5 * k; g.beginPath(); g.arc(x, y, r + 4 * k, 0, 7); g.stroke(); }
        g.save(); g.translate(x, y); g.rotate(st.beer.yaw - this.ang); g.fillStyle = '#f2c230'; g.strokeStyle = '#102017'; g.lineWidth = k;
        g.fillRect(-3 * k, -4.5 * k, 6 * k, 9 * k); g.strokeRect(-3 * k, -4.5 * k, 6 * k, 9 * k); g.restore();
        g.font = `${Math.round(9 * k)}px sans-serif`; g.textAlign = 'center'; g.fillText('\u{1F37A}', x, y - 7 * k);
      }
    }
    // everyone else's ball, in their colour
    for (const o of st.others) { const [x, y] = this.toMap(o.x, o.z); if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue; g.fillStyle = o.color; g.strokeStyle = o.ring || '#102017'; g.lineWidth = (o.ring ? 2 : 1) * k; g.beginPath(); g.arc(x, y, 3 * k, 0, 7); g.fill(); g.stroke(); } // (a ring in the team colour in team formats)
    if (st.ball) {
      const [bx, by] = this.toMap(st.ball.x, st.ball.z);
      if (st.club && !st.club.putter) {
        const L = carryAt(st.club, 1) * lieFactor(st.lie, st.club), ex = st.ball.x + Math.sin(st.yaw) * L, ez = st.ball.z - Math.cos(st.yaw) * L;
        const [lx, ly] = this.toMap(ex, ez);
        g.setLineDash([4 * k, 3 * k]); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(bx, by); g.lineTo(lx, ly); g.stroke(); g.setLineDash([]);
        g.beginPath(); g.arc(lx, ly, Math.max(4 * k, L * 0.06 * this.sc), 0, 7); g.stroke();
      }
      this.marker(st.ball.x, st.ball.z, (x, y) => { g.fillStyle = '#fff'; g.strokeStyle = st.color || '#e8412c'; g.lineWidth = 2.5 * k; g.beginPath(); g.arc(x, y, 4 * k, 0, 7); g.fill(); g.stroke(); }, st.color || '#fff');
    }
    if (st.me) { const [mx, my] = this.toMap(st.me.x, st.me.z); g.fillStyle = st.color; g.beginPath(); g.moveTo(mx, my - 5 * k); g.lineTo(mx + 4 * k, my + 4 * k); g.lineTo(mx - 4 * k, my + 4 * k); g.fill(); }
    // hover: a crosshair, and how far it is from your ball, then on to the pin
    if (this.hover && !this.drag) {
      const [hx, hy] = this.hover, [x, z] = this.toWorld(hx, hy), from = st.mine || st.ball;
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = k; g.beginPath(); g.moveTo(hx - 8 * k, hy); g.lineTo(hx + 8 * k, hy); g.moveTo(hx, hy - 8 * k); g.lineTo(hx, hy + 8 * k); g.stroke();
      if (from) {
        const [fx, fy] = this.toMap(from.x, from.z); g.setLineDash([2 * k, 3 * k]); g.beginPath(); g.moveTo(fx, fy); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
        const a = Math.hypot(x - from.x, z - from.z), b = Math.hypot(W.cupX - x, W.cupZ - z);
        const txt = `${Math.round(toUnits(a))} ${unitLabel()} · then ${Math.round(toUnits(b))} to pin`;
        g.font = `700 ${11 * k}px system-ui, sans-serif`; const tw = g.measureText(txt).width;
        const tx = Math.max(4 * k, Math.min(w - tw - 10 * k, hx - tw / 2)), ty = hy > 30 * k ? hy - 14 * k : hy + 22 * k;
        g.fillStyle = 'rgba(14,30,22,0.85)'; g.fillRect(tx - 4 * k, ty - 12 * k, tw + 8 * k, 16 * k); g.fillStyle = '#fff'; g.fillText(txt, tx, ty);
      }
    }
  }
  // draw a marker at (x, z), or a small arrow at the edge of the map pointing to it when it's off the map
  marker(x, z, drawIt, color) {
    const [px, py] = this.toMap(x, z), w = this.cv.width, h = this.cv.height, m = 8 * (this.pr || 1);
    if (px >= 0 && py >= 0 && px <= w && py <= h) { drawIt(px, py); return; }
    const cx = Math.max(m, Math.min(w - m, px)), cy = Math.max(m, Math.min(h - m, py)), a = Math.atan2(py - h / 2, px - w / 2), g = this.g;
    g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = color; g.strokeStyle = '#102017'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(m * 0.9, 0); g.lineTo(-m * 0.5, -m * 0.6); g.lineTo(-m * 0.5, m * 0.6); g.closePath(); g.fill(); g.stroke(); g.restore();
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
