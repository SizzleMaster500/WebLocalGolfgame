// statsUI.js: the Stats screen (from the menu, and the end of a round): a profile's career stats in tabs
// (Overview, Long game, Short game, Scoring, Rounds, Head-to-head, Tour), and the Players screen (rename,
// delete, export and import). Charts are plain HTML bars and small SVGs, in the game's own style.
import { $, ov, esc, toast } from './ui.js';
import * as PR from './profiles.js';
import * as ST from './stats.js';
import * as TS from './course/tourStats.js';
import { indexText } from './handicap.js';
import { courseById } from './course/courses.js';
import { fmtDist, toUnits, unitLabel } from './units.js';
import { toParText } from './course/rules.js';
import { clubById } from './physics.js';
import { settings } from './settings.js';

const TABS = [['overview', 'Overview'], ['long', 'Long game'], ['short', 'Short game'], ['scoring', 'Scoring'], ['rounds', 'Rounds'], ['h2h', 'Head-to-head'], ['tour', 'Tour']];
const extraTabs = []; // other screens add tabs here (Part D: Achievements): { id, label, html(profile), bind() }
export function addStatsTab(t) { if (!extraTabs.some(x => x.id === t.id)) extraTabs.push(t); }
const f1 = v => (v == null ? '—' : (Math.round(v * 10) / 10).toFixed(1));
const pc = v => (v == null ? '—' : `${Math.round(v)}%`);
const dist = v => (v == null ? '—' : fmtDist(v, { round: true }));
const date = t => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const courseName = id => courseById(id).name;
const teeName = (id, tee) => (courseById(id).teeNames[tee] || tee || '');
const tile = (big, label, sub = '') => `<div class="stTile"><b>${big}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
const bar = (label, v, max, text) => `<div class="stBar"><span>${label}</span><i><em style="width:${max ? Math.max(0, Math.min(100, v / max * 100)) : 0}%"></em></i><b>${text}</b></div>`;

// The Stats screen. back(): where Back goes. opts: { profile (id or name), tab }
export function showStats(back, opts = {}) {
  const list = PR.profiles();
  if (!list.length) {
    ov(`<h2>Stats</h2><p>No rounds yet. Play a round and your stats start here: everyone who plays on this computer gets a profile with their name the first time.</p>
      <p style="display:flex;gap:10px"><button class="secondary" id="stPlayers">Players</button><button class="primary" id="stBack">Back</button></p>`);
    $('stBack').onclick = back; $('stPlayers').onclick = () => showPlayers(() => showStats(back, opts));
    return;
  }
  const want = opts.profile && (PR.profileById(opts.profile) || PR.profileByName(opts.profile));
  const p = want || PR.profileByName(settings.name) || list[0];
  const tab = opts.tab || 'overview', st = PR.statsOf(p.id), rounds = st.rounds.slice().sort((a, b) => (a.date || 0) - (b.date || 0));
  const all = TABS.concat(extraTabs.map(t => [t.id, t.label]));
  const extra = extraTabs.find(t => t.id === tab);
  const body = extra ? extra.html(p) : tab === 'tour' ? tourHTML(p, rounds, st) : tabHTML(tab, p, rounds, st);
  ov(`<div class="stHead"><h2>Stats</h2><select id="stWho">${list.map(x => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <span class="stIdx" title="Handicap index">HCP <b>${indexText(ST.indexOf(rounds))}</b></span></div>
    <div class="stTabs">${all.map(([k, l]) => `<button type="button" class="${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div class="stBody ${tab === 'tour' ? 'tvStats' : ''}">${body}</div>
    <p style="margin-top:12px;display:flex;gap:10px"><button class="primary" id="stBack">Back</button><button class="secondary" id="stPlayers">Players</button></p>`);
  $('ovBox').classList.add('wide', 'statsBox');
  $('stWho').onchange = e => showStats(back, { profile: e.target.value, tab });
  document.querySelectorAll('.stTabs button').forEach(b => b.onclick = () => showStats(back, { profile: p.id, tab: b.dataset.t }));
  $('stBack').onclick = back; $('stPlayers').onclick = () => showPlayers(() => showStats(back, { profile: p.id, tab }));
  document.querySelectorAll('.stRound').forEach(el => el.onclick = () => el.classList.toggle('open'));
  if (extra && extra.bind) extra.bind(p);
}

function tabHTML(tab, p, rounds, st) {
  const c = ST.career(rounds, st.shots);
  if (!rounds.length) return '<p>No rounds yet for this player.</p>';
  if (tab === 'overview') {
    const tr = c.trend;
    return `<div class="stTiles">${tile(c.rounds, 'rounds', `${c.complete} finished`)}${tile(f1(c.scoringAvg), 'scoring average', 'per 18 holes')}${tile(indexText(c.index), 'handicap index', c.index == null ? 'after 3 counted rounds' : '')}${tile(c.birdies, 'birdies')}${tile(c.eagles, 'eagles')}${tile(c.aces, 'holes in one')}</div>
      ${tr.length > 1 ? `<h3>Handicap index</h3>${sparkline(tr.map(t => t.index))}` : ''}
      <h3>Best rounds</h3>${c.best.length ? `<table class="stTable"><tr><th>Course</th><th>Tees</th><th>Best</th><th>Average</th><th>Date</th></tr>${c.best.map(b => `<tr><td>${esc(courseName(b.course))}</td><td>${esc(teeName(b.course, b.tee))}</td><td><b>${b.score}</b> (${toParText(b.toPar)}${b.holes < 18 ? `, ${b.holes} holes` : ''})</td><td>${f1(b.avg)}</td><td>${date(b.date)}</td></tr>`).join('')}</table>` : '<p class="small">Finish a round to see it here.</p>'}`;
  }
  if (tab === 'long') {
    const clubs = Object.entries(c.clubCarry).sort((a, b) => b[1].avg - a[1].avg), max = clubs.length ? clubs[0][1].avg : 1;
    return `<div class="stTiles">${tile(dist(c.driveAvg), 'average drive')}${tile(dist(c.driveLong), 'longest drive')}${tile(pc(c.fairwayPct), 'fairways hit', `${c.drives} drives`)}${tile(pc(c.girPct), 'greens in regulation')}</div>
      <div class="stRow"><div><h3>Drives</h3>${fairwayPic(c)}</div>
      <div style="flex:1"><h3>Carry per club <span class="small">(full swings)</span></h3>${clubs.length ? clubs.map(([id, v]) => bar((clubById(id) || { name: id }).name, v.avg, max, `${Math.round(toUnits(v.avg))} ${unitLabel()} <small>(${v.n})</small>`)).join('') : '<p class="small">No full swings yet.</p>'}</div></div>`;
  }
  if (tab === 'short') {
    const mb = c.makeBands;
    return `<div class="stTiles">${tile(f1(c.puttsPerRound), 'putts per round')}${tile(f1(c.puttsPerGir), 'putts per GIR')}${tile(pc(c.onePutt), 'one-putts')}${tile(pc(c.threePutt), 'three-putts')}${tile(pc(c.upDownPct), 'up and down')}${tile(pc(c.sandPct), 'sand saves')}</div>
      <h3>Putts holed, by distance</h3>${mb.map(b => bar(b.b === Infinity ? `${b.a}+ m` : `${b.a}–${b.b} m`, b.pct || 0, 100, b.of ? `${Math.round(b.pct)}% <small>(${b.made}/${b.of})</small>` : '—')).join('')}`;
  }
  if (tab === 'scoring') {
    const r = c.results, n = Math.max(1, c.holes), rows = [['eagle', 'Eagle or better'], ['birdie', 'Birdie'], ['par', 'Par'], ['bogey', 'Bogey'], ['double', 'Double bogey or worse']];
    return `<div class="stTiles">${tile(f1(c.par3), 'par 3 average')}${tile(f1(c.par4), 'par 4 average')}${tile(f1(c.par5), 'par 5 average')}${tile(c.holes, 'holes played')}</div>
      <h3>How often</h3>${rows.map(([k, l]) => bar(l, r[k], n, `${Math.round(r[k] / n * 100)}% <small>(${r[k]})</small>`)).join('')}`;
  }
  if (tab === 'rounds') return `<p class="small">Click a round for its scorecard and shots. Shots are kept for the last ${ST.KEEP_SHOT_ROUNDS} rounds. (Replays are kept only while you play.)</p>` + rounds.slice().reverse().map(r => roundHTML(r, st.shots[r.id])).join('');
  if (tab === 'h2h') {
    const names = [...new Set(rounds.flatMap(r => (r.opp || []).map(o => o.name)))];
    if (!names.length) return '<p>No rounds against friends yet.</p>';
    return `<table class="stTable"><tr><th>Against</th><th>Played</th><th>Won</th><th>Lost</th><th>Halved</th></tr>${names.map(n => { const h = ST.headToHead(rounds, n); return h.played ? `<tr><td><b>${esc(n)}</b></td><td>${h.played}</td><td>${h.won}</td><td>${h.lost}</td><td>${h.halved}</td></tr>` : ''; }).join('')}</table>
      <p class="small">Every format: stroke play by the lower score, match play and Tour by the result. Finished rounds only.</p>`;
  }
  return '';
}
function roundHTML(r, shots) {
  const hs = (r.holeList || []).slice().sort((a, b) => a.hi - b.hi);
  const counted = r.complete ? (r.counts ? 'counts for the handicap' : r.volts > 0 ? 'not counted (power-ups)' : r.format && r.format !== 'individual' ? 'not counted (team format)' : 'not counted') : 'not finished';
  const cells = hs.map(h => { const d = h.strokes - h.par; return `<td><span class="sc ${h.picked ? 'pu' : d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'dbl' : ''}">${h.strokes}</span></td>`; }).join('');
  const list = (shots || []).map(s => `<tr><td>${s.n}</td><td>${esc((clubById(s.club) || { name: s.club || '' }).name)}</td><td>${s.lie}</td><td>${dist(s.from)}</td><td>${s.club === 'P' ? dist(s.total) : dist(s.carry)}</td><td>${s.after}${s.pen ? ' +1' : ''}</td><td>${s.after === 'holed' ? '' : dist(s.fin)}</td></tr>`).join('');
  return `<div class="stRound"><div class="stRoundHead"><b>${date(r.date)}</b> &middot; ${esc(courseName(r.course))} (${esc(teeName(r.course, r.tee))}) &middot; ${r.format && r.format !== 'individual' ? esc(r.format) + ' &middot; ' : ''}${r.mode === 'tour' ? 'Tour &middot; ' : ''}<b>${r.score ?? '-'}</b> ${r.played ? `(${toParText(r.toPar)}, ${r.played} holes)` : ''} <span class="small">${counted}</span></div>
    <div class="stRoundBody"><table class="card mini"><tr class="hd">${hs.map(h => `<th>${h.n}</th>`).join('')}</tr><tr class="par">${hs.map(h => `<td>${h.par}</td>`).join('')}</tr><tr>${cells}</tr></table>
    <p class="small">Putts ${r.putts ?? '-'} &middot; fairways ${r.fairways ? `${r.fairways.hit}/${r.fairways.of}` : '-'} &middot; greens ${r.gir ? `${r.gir.hit}/${r.gir.of}` : '-'} &middot; penalties ${r.pen ?? 0}${r.beers ? ` &middot; &#x1F37A; ${r.beers}` : ''}${r.volts ? ` &middot; &#x26A1; ${r.volts}` : ''}</p>
    ${list ? `<table class="stTable small"><tr><th>Hole</th><th>Club</th><th>From</th><th>To pin</th><th>Carry</th><th>Finished</th><th>Left</th></tr>${list}</table>` : '<p class="small">(Shots no longer kept for this round.)</p>'}</div></div>`;
}
// the handicap index over time: a small line
function sparkline(vals) {
  const w = 320, h = 60, lo = Math.min(...vals), hi = Math.max(...vals), sp = hi - lo || 1;
  const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1) * (w - 10) + 5).toFixed(1)},${(h - 8 - (v - lo) / sp * (h - 16)).toFixed(1)}`);
  return `<svg class="stSpark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><polyline points="${pts.join(' ')}" fill="none" stroke="#2b6e2a" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1].split(',')[0]}" cy="${pts[pts.length - 1].split(',')[1]}" r="4" fill="#e8412c"/><text x="4" y="12" font-size="10" fill="#5a6b60">${indexText(hi)}</text><text x="4" y="${h - 2}" font-size="10" fill="#5a6b60">${indexText(lo)}</text></svg>`;
}
// fairways hit, and the misses left and right: a fairway seen from the tee
function fairwayPic(c) {
  if (!c.drives) return '<p class="small">No drives on par 4s and 5s yet.</p>';
  const n = Math.max(1, c.drives), L = Math.round(c.missLeft / n * 100), R = Math.round(c.missRight / n * 100), F = 100 - L - R;
  return `<svg class="stFair" viewBox="0 0 220 120" width="220" height="120"><rect x="0" y="0" width="220" height="120" rx="10" fill="#34692a"/><path d="M80 118 L70 6 L150 6 L140 118 Z" fill="#6fbf4e"/>
    <text x="36" y="66" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">${L}%</text><text x="110" y="66" text-anchor="middle" font-size="20" font-weight="800" fill="#13261b">${F}%</text><text x="184" y="66" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">${R}%</text>
    <text x="36" y="86" text-anchor="middle" font-size="10" fill="#e3f0df">left</text><text x="184" y="86" text-anchor="middle" font-size="10" fill="#e3f0df">right</text></svg>`;
}

// ---------- the Tour tab: the FF TV look ----------
function tourHTML(p, rounds, st) {
  const ms = PR.tourMatches(), r = TS.tourRecord(ms, p.name);
  if (!r.played) return '<p>No Tour Match Play matches yet. Win one and the trophy goes in your locker.</p>' + meritHTML(ms);
  const c = ST.career(rounds, st.shots, x => x.mode === 'tour'), byC = TS.tourByCourse(ms, p.name), riv = TS.rival(ms, p.name);
  const opps = [...new Set(ms.filter(m => m.names.length === 2 && m.names.some(n => n.toLowerCase() === p.name.toLowerCase())).map(m => m.names.find(n => n.toLowerCase() !== p.name.toLowerCase())))];
  const badge = x => `<span class="wlh ${x.r}" title="${date(x.date)} ${x.margin}">${x.r}</span>`;
  const rh = riv ? TS.tourH2H(ms, p.name, riv) : null;
  return `<div class="tvRow"><span class="tvLogo">FF TV</span> <b>${esc(p.name)}</b> &middot; Tour record</div>
    <div class="stTiles">${tile(`${r.won}-${r.lost}${r.halved ? `-${r.halved}` : ''}`, 'won-lost', `${r.winPct}% won`)}${tile('&#x1F3C6;'.repeat(Math.min(5, r.titles)) + (r.titles > 5 ? ` ${r.titles}` : '') || '0', 'titles')}${tile(r.streak > 0 ? `W${r.streak}` : r.streak < 0 ? `L${-r.streak}` : '—', 'current streak', `best: ${r.bestStreak} wins`)}${tile(r.biggest || '—', 'biggest win', r.avgMargin != null ? `average ${r.avgMargin} up` : '')}</div>
    <table class="stTable"><tr><td>Went the distance</td><td>${r.distance}</td><td>Sudden death</td><td>${r.sdWon}-${r.sdLost}</td></tr>
      <tr><td>Comebacks (won from 2+ down)</td><td>${r.comebacks}</td><td>Lost from a lead</td><td>${r.fromLead}</td></tr>
      <tr><td>Holes won</td><td>${r.holesWonPct}%</td><td>Closing holes (16-18)</td><td>won ${r.closing.won}, lost ${r.closing.lost}</td></tr>
      <tr><td>Putts conceded to you</td><td>${r.conceded}</td><td>Putts holed under pressure</td><td>${r.pressure}</td></tr></table>
    <h3>In Tour matches</h3><div class="stTiles">${tile(f1(c.scoringAvg), 'scoring average')}${tile(pc(c.fairwayPct), 'fairways')}${tile(pc(c.girPct), 'greens')}${tile(f1(c.puttsPerRound), 'putts / round')}${tile(pc(c.upDownPct), 'up and down')}${tile(dist(c.driveAvg), 'average drive')}${tile(r.played ? f1(c.birdies / r.played) : '—', 'birdies / match')}</div>
    <h3>Per course</h3><table class="stTable"><tr><th>Course</th><th>Played</th><th>Won</th><th>Best</th></tr>${Object.entries(byC).map(([id, x]) => `<tr><td>${esc(courseName(id))}</td><td>${x.played}</td><td>${x.won}</td><td>${x.best || '—'}</td></tr>`).join('')}</table>
    ${rh ? `<div class="rivalry"><small>Rivalry</small><b>${esc(p.name)} ${rh.a} &ndash; ${rh.b} ${esc(riv)}</b><span>${rh.streak ? `${esc(rh.streak.who)} has won the last ${rh.streak.n}` : ''}</span></div>` : ''}
    <h3>Head-to-head</h3><table class="stTable"><tr><th>Against</th><th>W-L-H</th><th>Holes won</th><th>Last 5</th><th>Biggest wins</th><th>Average (per 18)</th></tr>${opps.map(o => { const h = TS.tourH2H(ms, p.name, o); return `<tr><td><b>${esc(o)}</b></td><td>${h.a}-${h.b}-${h.halved}</td><td>${h.holesA}-${h.holesB}</td><td>${h.last5.map(badge).join('')}</td><td>${h.bigA || '—'} / ${h.bigB || '—'}</td><td>${f1(h.avgA)} v ${f1(h.avgB)}</td></tr>`; }).join('')}</table>
    ${meritHTML(ms)}`;
}
function meritHTML(ms) {
  const t = TS.meritWithMoves(ms); if (!t.length) return '';
  return `<h3>FF Tour Order of Merit</h3><table class="stTable merit"><tr><th>Pos</th><th></th><th>Player</th><th>Points</th><th>Played</th><th>Won</th></tr>${t.map(x => `<tr><td><b>${x.pos}</b></td><td class="mv">${x.move > 0 ? `<span class="up">&#x25B2;${x.move}</span>` : x.move < 0 ? `<span class="down">&#x25BC;${-x.move}</span>` : x.move === 0 ? '&ndash;' : '<span class="small">new</span>'}</td><td>${esc(x.name)}</td><td><b>${x.pts}</b></td><td>${x.played}</td><td>${x.won}</td></tr>`).join('')}</table>
    <p class="small">Win 3 points, halve 1, and 1 more for a win by 5 &amp; 4 or more. Level on points: the better win %.</p>`;
}

// ---------- Players: rename, delete, export, import ----------
export function showPlayers(back) {
  const list = PR.profiles();
  ov(`<h2>Players on this computer</h2>
    <p class="small">A player's profile is made the first time their name is used to play. Their stats stay on this computer; <b>Export</b> copies them as text (a backup, or to move to another computer), <b>Import</b> loads them back.</p>
    <div class="plList">${list.length ? list.map(p => `<div class="plRow" data-id="${p.id}"><span class="dot" style="background:${p.color || '#888'}"></span><input type="text" maxlength="14" value="${esc(p.name)}" class="plName"><span class="small">${PR.statsOf(p.id).rounds.length} rounds &middot; HCP ${indexText(ST.indexOf(PR.statsOf(p.id).rounds))}</span>
      <button type="button" class="secondary small plRen">Rename</button><button type="button" class="secondary small plExp">Export</button><button type="button" class="secondary small plDel">Delete</button></div>`).join('') : '<p>No players yet.</p>'}</div>
    <h3>Import</h3><textarea id="plImport" rows="3" placeholder="Paste an exported profile here"></textarea>
    <p style="display:flex;gap:10px;margin-top:10px"><button class="secondary" id="plDoImport">Import</button><button class="primary" id="plBack">Back</button></p>`);
  $('plBack').onclick = back;
  document.querySelectorAll('.plRow').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('.plRen').onclick = () => { if (PR.renameProfile(id, row.querySelector('.plName').value)) { toast('Renamed', 1400); showPlayers(back); } else toast('That name is empty or already taken', 1800); };
    row.querySelector('.plExp').onclick = () => {
      const text = PR.exportProfile(id);
      const done = () => toast('Copied: paste it somewhere safe', 2000);
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done, () => { $('plImport').value = text; $('plImport').select(); toast('Select and copy the text in the box (Ctrl+C)', 2600); });
    };
    row.querySelector('.plDel').onclick = () => {
      const p = PR.profileById(id);
      ov(`<h2>Delete ${esc(p.name)}?</h2><p>Their profile and stats on this computer go. (Export them first to keep a copy.)</p><p style="display:flex;gap:10px"><button class="primary" id="plYes">Delete</button><button class="secondary" id="plNo">Cancel</button></p>`);
      $('plYes').onclick = () => { PR.deleteProfile(id); showPlayers(back); }; $('plNo').onclick = () => showPlayers(back);
    };
  });
  $('plDoImport').onclick = () => { try { const p = PR.importProfile($('plImport').value); toast(`Imported <b>${esc(p.name)}</b>`, 2000); showPlayers(back); } catch (e) { toast(esc(e.message), 2600); } };
}

// ---------- the Achievements tab: all of them in a grid, locked ones greyed, secret ones as "???" ----------
import * as ACH from './achievements.js';
import { choicesFor } from './cosmetics.js';
const itemName = item => { if (!item) return ''; const [list, id] = item.split(':'); const LOOK = { balls: 'ball', finishes: 'finishPutter', capLogos: 'capLogo', bagColors: 'bagColor', bagPatterns: 'bagPattern', cartColors: 'cartRoof', trails: 'trail', shirtPatterns: 'shirtPattern' }; const c = choicesFor(LOOK[list] || list).find(x => x[0] === id); const what = { balls: 'ball', finishes: 'club finish', capLogos: 'cap logo', bagColors: 'bag colour', bagPatterns: 'bag pattern', cartColors: 'cart colour', trails: 'shot trail', shirtPatterns: 'shirt' }[list] || 'item'; return c ? `${c[1]} (${what})` : id; };
addStatsTab({
  id: 'ach', label: 'Achievements',
  html(p) {
    const got = ACH.load(p.id).got, n = Object.keys(got).filter(id => ACH.byId(id)).length;
    const groups = [...new Set(ACH.ACHIEVEMENTS.map(a => a.g))];
    return `<p><b>${n} / ${ACH.ACHIEVEMENTS.length}</b> unlocked. Many unlock something new in the Locker room.</p>` + groups.map(g => `<div class="achGroup">${esc(g)}</div><div class="achGrid">${ACH.ACHIEVEMENTS.filter(a => a.g === g).map(a => {
      const t = got[a.id], hide = a.secret && !t;
      return `<div class="ach ${t ? '' : 'locked'}">${ACH.iconSVG(hide ? 'fore' : a.icon, t ? '#2b6e2a' : '#7c8a80')}<div><b>${hide ? '???' : esc(a.name)}</b><span>${hide ? 'A secret: you\'ll know it when it happens.' : esc(a.desc)}</span>${t ? `<small>Unlocked ${date(t)}</small>` : ''}${a.unlock && !hide ? `<small>Unlocks: ${esc(itemName(a.unlock))}</small>` : ''}</div></div>`;
    }).join('')}</div>`).join('');
  },
});
