// course/tvGraphics.js: the "FF TV" broadcast graphics of Tour Match Play (Phase 15 Part E1), kept out
// of the player's way (Phase 16 Part A). While you play you see your own HUD; the TV owns the screen
// only in replays, the hole's flyover (and the opening) and the trophy ceremony ("TV moments"), when
// the player HUD is hidden (body.tvScreen, style.css).
//  - the score bug (top left): the hole, the players, the match; in TV moments only;
//  - the player lower third (shot, distance, lie, club and a stat): in replays, and as a short card at
//    the top while watching someone else's shot in flight; never while you're at your ball;
//  - the hole card during the flyover: name, par, length, stroke index and a little picture of the hole;
//  - the tracer's live box (ball speed, height, how far so far), "Carry" where it lands, "Total" where
//    it stops, and "Putt 6.2 m" once a putt has been struck (never before); gone once you're at your ball;
//  - the wipe at the start and end of a replay.
// Scores and the match come from shownR() (held back until results show, as everywhere). The option
// "TV graphics": On; Minimal (the score bug and the tracer); Replays only (the score bug and the lower
// third in replays and the opening, nothing during play).
import { summaryLine } from './tourStats.js';
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist, fmtShort } from '../units.js';
import { clubById } from '../physics.js';
import * as RS from './roundState.js';
import * as UI from '../ui.js';
import { newStats, addShot, statLine, flightNumbers, landTime } from './tvStats.js';

const LIE = { tee: 'Tee', fairway: 'Fairway', fringe: 'Fringe', green: 'Green', rough: 'Rough', sand: 'Bunker', path: 'Cart path', ob: 'Out of bounds', water: 'Water' };
const CARD_MS = 4200, LT_MS = 7000, TAG_MS = 7000;

export function installTvGraphics(X) {
  const { C, E, curP, game, mine, myTurn, tourOn } = X;
  const shownR = (...a) => X.shownR(...a);
  const atBall = (...a) => X.atBall(...a);
  const esc = s => UI.esc(String(s));
  C.tvStats = newStats();

  // ---------- the pieces (made once, shown and hidden) ----------
  const el = (id, cls) => { const d = document.createElement('div'); d.id = id; d.className = (cls || '') + ' tvHide'; document.body.appendChild(d); return d; };
  const bug = el('tvBug', 'tvPanel'), lt = el('tvLT', 'tvPanel'), card = el('tvCard', 'tvPanel'), live = el('tvLive'), carryTag = el('tvCarry', 'tvTag'), totalTag = el('tvTotal', 'tvTag'), puttTag = el('tvPutt', 'tvTag');
  const wipe = el('tvWipe');
  const show = (d, on) => d.classList.toggle('tvHide', !on);
  const tvOn = () => !!(C.active && C.world && C.R && tourOn());
  const mode = () => settings.tvGraphics || 'on'; // on, minimal or replays
  // a TV moment: a replay, the flyover (and the opening on the first tee), the trophy ceremony
  const tvScreen = () => tvOn() && !!(C.rv || game.state === 'flyover' || C.cer);
  const v3 = new THREE.Vector3();
  // a point in the world to the screen (null when behind the camera)
  function toScreen(x, y, z) {
    v3.set(x, y, z).project(E.camera);
    if (v3.z > 1 || Math.abs(v3.x) > 1.2 || Math.abs(v3.y) > 1.2) return null;
    return { x: (v3.x + 1) / 2 * innerWidth, y: (1 - v3.y) / 2 * innerHeight };
  }
  function pin(d, p, dx = 0, dy = 0) {
    if (!p) { d.style.visibility = 'hidden'; return; }
    d.style.visibility = ''; d.style.transform = `translate(${Math.round(p.x + dx)}px, ${Math.round(p.y + dy)}px) translate(-50%, -100%)`;
  }

  // ---------- the score bug ----------
  // Top left in TV moments (the normal info panel is there the rest of the time). Returns its HTML.
  function tvBugHTML() {
    if (!tvOn()) return null;
    const R = shownR(), W = C.world, def = W.def, m = RS.matchNow(R), p = curP();
    const rows = R.players.map((q, i) => {
      const P = C.P[i], cur = p && p.id === i, hs = P && P.hs;
      const st = hs ? (hs.done ? (hs.out ? 'out' : hs.conceded ? 'conceded' : hs.picked ? 'picked up' : hs.holed ? `in ${hs.strokes}` : '') : hs.strokes ? `${hs.strokes} shot${hs.strokes === 1 ? '' : 's'}` : '') : ''; // (as the players panel)
      return `<div class="bugP${cur ? ' cur' : ''}"><span class="bugC" style="background:${P ? P.color : '#fff'}"></span><span class="bugN">${esc(q.name.toUpperCase())}</span><span class="bugS">${esc(st)}</span></div>`;
    }).join('');
    const thru = m.played ? ` &middot; thru ${m.played}` : '';
    let shot = '';
    if (p && p.hs && !p.hs.done && !C.rv && game.state !== 'flyover') {
      const moving = game.state === 'flight';
      const lie = myTurn() && (game.state === 'aim' || game.state === 'address') ? game.lie : p.hs.teedOff ? p.hs.lie : 'tee';
      const dist = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
      shot = `<div class="bugShot">${moving ? 'Ball in play&hellip;' : `Shot ${p.hs.strokes + 1} &middot; ${fmtDist(dist, { round: true })} &middot; ${esc(LIE[lie] || lie)}`}</div>`;
    }
    return `<div class="bugTop"><span class="tvLogo">FF TV</span><span class="bugH">HOLE ${def.n}</span><span class="bugM">PAR ${def.par} &middot; ${fmtDist(W.length(R.setup.tee), { round: true })}</span></div>
      ${rows}<div class="bugMatch">${esc(m.text.toUpperCase())}${thru}</div>${shot}`;
  }

  // ---------- the stats (only shots whose results have been shown here) ----------
  function tvShotShown(H, p, rec) {
    if (!H || !H.shot || !p || !C.R) return;
    const res = rec && rec.res, kind = H.shot.kind;
    addShot(C.tvStats, p.id, { hole: C.R.holeIdx, par: C.world.par, no: H.shot.no || 0, from: rec ? rec.lie || 'tee' : '', to: res ? res.surf : '',
      holed: !!(res && res.holed), water: kind === 'water' || !!(res && res.water), ob: kind === 'ob', putt: !!(res && clubById(res.club) && clubById(res.club).putter), total: res ? res.total || 0 : 0 });
  }

  // ---------- the hole card ----------
  function holePicture(W) {
    const t = W.tees[C.R.setup.tee] || W.tees.back, g = W.green, ang = Math.atan2(g.x - t.x, -(g.z - t.z));
    const fx = Math.sin(ang), fz = -Math.cos(ang), rx = -fz, rz = fx;
    const pts = [[t.x, t.z], [g.x, g.z], ...(W.def.path || [])];
    let u0 = -25, u1 = 25, v0 = -12, v1 = 0;
    for (const [x, z] of pts) { const u = (x - t.x) * rx + (z - t.z) * rz, v = (x - t.x) * fx + (z - t.z) * fz; u0 = Math.min(u0, u - 30); u1 = Math.max(u1, u + 30); v1 = Math.max(v1, v + 25); }
    const span = Math.max(u1 - u0, (v1 - v0) * 0.55), uc = (u0 + u1) / 2; u0 = uc - span / 2; u1 = uc + span / 2;
    const Wd = 60, Hd = Math.round(Wd * (v1 - v0) / (u1 - u0));
    const cv = document.createElement('canvas'); cv.width = Wd; cv.height = Math.max(40, Math.min(160, Hd)); const g2 = cv.getContext('2d'), img = g2.createImageData(cv.width, cv.height);
    const col = { fairway: [96, 168, 64], green: [140, 215, 100], fringe: [86, 150, 58], rough: [48, 96, 44], sand: [236, 214, 150], water: [60, 135, 190], tee: [110, 180, 80], ob: [36, 66, 36], path: [150, 146, 136] };
    for (let py = 0; py < cv.height; py++) for (let px = 0; px < cv.width; px++) {
      const u = u0 + (px + 0.5) / cv.width * (u1 - u0), v = v1 - (py + 0.5) / cv.height * (v1 - v0);
      const x = t.x + rx * u + fx * v, z = t.z + rz * u + fz * v, c = col[W.surf(x, z)] || col.rough, i = (py * cv.width + px) * 4;
      img.data[i] = c[0]; img.data[i + 1] = c[1]; img.data[i + 2] = c[2]; img.data[i + 3] = 255;
    }
    g2.putImageData(img, 0, 0);
    const toPx = (x, z) => { const u = (x - t.x) * rx + (z - t.z) * rz, v = (x - t.x) * fx + (z - t.z) * fz; return [(u - u0) / (u1 - u0) * cv.width, (v1 - v) / (v1 - v0) * cv.height]; };
    g2.fillStyle = '#fff'; { const [a, b] = toPx(t.x, t.z); g2.fillRect(a - 1.5, b - 1.5, 3, 3); }
    g2.fillStyle = '#ffd23f'; { const [a, b] = toPx(W.cupX, W.cupZ); g2.beginPath(); g2.arc(a, b, 2, 0, 7); g2.fill(); }
    return cv;
  }
  function showHoleCard() {
    const W = C.world, def = W.def, R = C.R;
    card.innerHTML = `<div class="tvCardHd"><span class="tvLogo">FF TV</span>HOLE ${def.n}</div>
      <div class="tvCardBody"><div class="tvCardPic"></div><div class="tvCardTx"><div class="tvCardName">${esc(def.name)}</div>
      <div class="tvCardRow"><b>PAR ${def.par}</b></div><div class="tvCardRow">${fmtDist(W.length(R.setup.tee), { round: true })}</div><div class="tvCardRow">Stroke index ${def.si}</div></div></div>`;
    try { const pic = holePicture(W); pic.className = 'tvPic'; card.querySelector('.tvCardPic').appendChild(pic); } catch (e) { /* no picture: the words are enough */ }
    show(card, true); C.tvCardUntil = performance.now() + CARD_MS;
  }

  // ---------- the lower third ----------
  // name, shot, distance to the pin, lie, club and a stat; top: the short card at the top of the screen
  function showLowerThird({ pid, name, color, no, dist, lie, club, holeIdx }, top, ms = LT_MS) {
    const rp = C.R && C.R.players[pid], stat = statLine(C.tvStats, pid, { hole: holeIdx, lie }, m => fmtDist(m, { round: true })) || (rp && C.R.setup.mode === 'tour' ? summaryLine(rp.tour) : ''); // (or their Tour record)
    lt.innerHTML = `<div class="ltName"><span class="ltBar" style="background:${color}"></span>${esc(name)}</div>
      <div class="ltLine">Shot ${no} &middot; ${fmtDist(dist, { round: true })} to the pin &middot; ${esc(LIE[lie] || lie)}${club ? ` &middot; ${esc(club.name)}` : ''}</div>
      ${stat && !top ? `<div class="ltStat">${esc(stat)}</div>` : ''}`;
    lt.classList.toggle('ltTop', !!top);
    show(lt, true); C.tvLTUntil = performance.now() + ms;
  }

  // ---------- each frame ----------
  let lastRes = null, landT = null, wasOn = null, bugHTML = '';
  function hideAll() { for (const d of [bug, lt, card, live, carryTag, totalTag, puttTag]) show(d, false); }
  function tvGraphicsFrame() {
    const on = tvOn(), m = mode(), screen = tvScreen();
    if (on !== wasOn) { wasOn = on; document.body.classList.toggle('tvMode', on); if (!on) { hideAll(); C.tvHole = null; } }
    document.body.classList.toggle('tvMin', on && m === 'minimal');
    document.body.classList.toggle('tvScreen', screen); // the player HUD makes way (style.css)
    game.tvGlow = on && m !== 'replays'; // the tracer glows on TV (main.js)
    if (!on) return;
    const now = performance.now(), p = curP();
    // the score bug: TV moments only
    if (screen) { const h = tvBugHTML() || ''; if (h !== bugHTML) { bugHTML = h; bug.innerHTML = h; } }
    show(bug, screen);
    // the hole card: during the flyover (after the opening's captions on the first tee)
    const fly = game.state === 'flyover' && C.fly, cardTime = fly && (!C.fly.open || C.fly.t > 10.3);
    if (m === 'on' && cardTime && C.tvHole !== C.R.holeIdx) { C.tvHole = C.R.holeIdx; showHoleCard(); }
    if (!fly && !card.classList.contains('tvHide')) show(card, false);
    document.body.classList.toggle('tvCardOn', !card.classList.contains('tvHide'));
    // the lower third: the shot being replayed; or a short card while someone else's shot is in the air
    const rv = C.rv;
    if (rv && rv.rec && m !== 'minimal') {
      const rec = rv.rec, key = `rv:${rec.id || ''}:${rec.hole}:${rec.pid}:${rec.no}:${rv.i}`;
      if (C.tvLTKey !== key) {
        C.tvLTKey = key; const res = rec.res;
        showLowerThird({ pid: rec.pid, name: rec.name, color: rec.color || '#fff', no: rec.no || 1, dist: rec.cup ? Math.hypot(rec.cup.x - res.start.x, rec.cup.z - res.start.z) : 0,
          lie: rec.lie || 'tee', club: clubById(res.club), holeIdx: rec.holeIdx ?? C.R.holeIdx }, false, 60000);
      }
    } else if (!rv && m === 'on' && game.state === 'flight' && p && p.hs && !mine(p) && game.res && game.res.start) {
      const key = `fl:${C.R.holeIdx}:${p.id}:${p.hs.strokes}`;
      if (C.tvLTKey !== key) {
        C.tvLTKey = key; const W = C.world, r = game.res;
        showLowerThird({ pid: p.id, name: p.name, color: p.color, no: p.hs.strokes + 1, dist: Math.hypot(W.cupX - r.start.x, W.cupZ - r.start.z), lie: p.hs.lie || 'tee', club: clubById(r.club), holeIdx: C.R.holeIdx }, true, 4000);
      }
    }
    const ltTop = lt.classList.contains('ltTop');
    if (ltTop && !lt.classList.contains('tvHide')) { // under the carry card (the player's own numbers), never over it
      const cc = document.getElementById('carryCard'), r = cc && !cc.classList.contains('hidden') ? cc.getBoundingClientRect() : null;
      const top = r && r.height ? Math.round(r.bottom + 8) : 14;
      if (lt.dataset.top !== String(top)) { lt.dataset.top = top; lt.style.top = top + 'px'; }
    }
    if (!lt.classList.contains('tvHide') && (now > C.tvLTUntil || (ltTop ? game.state !== 'flight' || !!rv : !rv))) show(lt, false);
    // during play (not in replays, nor with "Replays only"): the tracer's numbers, and none of it once
    // you're at your own ball
    const atMyBall = myTurn() && (game.state === 'aim' || game.state === 'address');
    if (rv || m === 'replays' || atMyBall || screen) { for (const d of [live, carryTag, totalTag, puttTag]) show(d, false); if (rv || screen) return; }
    if (m === 'replays') return;
    // the shot: live numbers in the air, then carry and total where it came down and stopped
    const r = game.res, flying = game.state === 'flight' && r && r.samples;
    if (flying && r !== lastRes) {
      lastRes = r; landT = landTime(r);
      for (const d of [carryTag, totalTag, puttTag]) show(d, false);
      delete carryTag.dataset.done; delete totalTag.dataset.done;
      const putt = clubById(r.club) && clubById(r.club).putter;
      if (putt) { // the distance of the putt, shown only once it's on its way
        const d = Math.hypot(C.world.cupX - r.start.x, C.world.cupZ - r.start.z);
        puttTag.innerHTML = `<b>Putt</b> ${fmtShort(d)}`; puttTag.dataset.x = r.start.x; puttTag.dataset.y = r.start.y; puttTag.dataset.z = r.start.z; show(puttTag, true); C.tvPuttUntil = now + 5000;
      }
      r.tvPutt = putt;
    }
    if (flying && !r.tvPutt && (landT == null || game.t < landT)) {
      const f = flightNumbers(r, game.t);
      if (f) { live.innerHTML = `<span>Ball speed <b>${Math.round(f.speed)} m/s</b></span><span>Height <b>${fmtShort(f.height)}</b></span><span>Carry <b>${fmtDist(f.dist, { round: true })}</b></span>`; show(live, true); pin(live, toScreen(f.x, f.y, f.z), 0, -26); }
    } else show(live, false);
    if (atMyBall) return;
    if (lastRes && !lastRes.tvPutt && landT != null && lastRes.land && (game.res !== lastRes || game.t >= landT)) {
      if (carryTag.classList.contains('tvHide') && !carryTag.dataset.done) { carryTag.innerHTML = `Carry <b>${fmtDist(lastRes.carry, { round: true })}</b>`; show(carryTag, true); carryTag.dataset.done = '1'; C.tvTagUntil = now + TAG_MS; }
    }
    if (lastRes && !lastRes.tvPutt && game.res === lastRes && game.state === 'rest' && !totalTag.dataset.done) {
      totalTag.innerHTML = `Total <b>${fmtDist(lastRes.total, { round: true })}</b>`; show(totalTag, true); totalTag.dataset.done = '1'; C.tvTagUntil = now + TAG_MS;
    }
    if (now > (C.tvTagUntil || 0) || (game.res !== lastRes && game.state === 'flight')) { show(carryTag, false); show(totalTag, false); }
    if (now > (C.tvPuttUntil || 0)) show(puttTag, false);
    const W = C.world;
    if (!carryTag.classList.contains('tvHide')) { const l = lastRes.land; pin(carryTag, toScreen(l.x, W.height(l.x, l.z) + 0.3, l.z)); }
    if (!totalTag.classList.contains('tvHide')) { const e = lastRes.end; pin(totalTag, toScreen(e.x, e.y + 0.3, e.z), 0, -22); }
    if (!puttTag.classList.contains('tvHide')) pin(puttTag, toScreen(+puttTag.dataset.x, +puttTag.dataset.y + 0.25, +puttTag.dataset.z), 0, -10);
  }
  // a new hole, the end of the round, leaving: clear it all
  function tvReset() { hideAll(); C.tvHole = null; C.tvLTKey = null; lastRes = null; bugHTML = ''; delete carryTag.dataset.done; delete totalTag.dataset.done; }
  // a replay starts or ends: a wipe across the screen (TV only)
  function tvWipe() {
    if (!tvOn()) return;
    wipe.classList.remove('tvHide', 'go'); void wipe.offsetWidth; wipe.classList.add('go');
    clearTimeout(C.tvWipeT); C.tvWipeT = setTimeout(() => wipe.classList.add('tvHide'), 700);
  }

  Object.assign(X, { tvBugHTML, tvShotShown, tvGraphicsFrame, tvReset, tvWipe, tvOnScreen: tvOn, tvScreen });
}
