// course/tvGraphics.js: the "FF TV" broadcast graphics of Tour Match Play (Phase 15 Part E1).
//  - the score bug (top left, in place of the info panel): the hole, the players, the match;
//  - the player lower third when someone steps up: shot, distance, lie, club and a stat;
//  - the hole card on each tee: name, par, length, stroke index and a little picture of the hole;
//  - the tracer's live box (ball speed, height, how far so far), "Carry" where it lands, "Total" where
//    it stops, and "Putt 6.2 m" once a putt has been struck (never before);
//  - the wipe at the start and end of a replay.
// All of it is HTML over the game. Scores and the match come from shownR() (held back until results
// show, as everywhere). The option "TV graphics: Minimal" keeps the score bug and the tracer only.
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
  const lt = el('tvLT', 'tvPanel'), card = el('tvCard', 'tvPanel'), live = el('tvLive'), carryTag = el('tvCarry', 'tvTag'), totalTag = el('tvTotal', 'tvTag'), puttTag = el('tvPutt', 'tvTag');
  const wipe = el('tvWipe');
  const show = (d, on) => d.classList.toggle('tvHide', !on);
  const tvOn = () => !!(C.active && C.world && C.R && tourOn());
  const full = () => tvOn() && settings.tvGraphics !== 'minimal';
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
  // The info panel's place in Tour Match Play. Returns its HTML (refreshInfo in hud.js puts it in).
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
    if (p && p.hs && !p.hs.done) {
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
  function showLowerThird(p, ab) {
    const W = C.world, hs = p.hs, lie = ab.tee ? 'tee' : (mine(p) && myTurn() && game.lie) || hs.lie || 'fairway';
    const dist = Math.hypot(W.cupX - ab.bx, W.cupZ - ab.bz);
    const cid = mine(p) && myTurn() ? E.club().id : p.net && p.net.club, club = cid && clubById(cid);
    const stat = statLine(C.tvStats, p.id, { hole: C.R.holeIdx, lie }, m => fmtDist(m, { round: true }));
    lt.innerHTML = `<div class="ltName"><span class="ltBar" style="background:${p.color}"></span>${esc(p.name)}</div>
      <div class="ltLine">Shot ${hs.strokes + 1} &middot; ${fmtDist(dist, { round: true })} to the pin &middot; ${esc(LIE[lie] || lie)}${club ? ` &middot; ${esc(club.name)}` : ''}</div>
      ${stat ? `<div class="ltStat">${esc(stat)}</div>` : ''}`;
    show(lt, true); C.tvLTUntil = performance.now() + LT_MS;
  }

  // ---------- each frame ----------
  let lastRes = null, landT = null, wasOn = null;
  function hideAll() { for (const d of [lt, card, live, carryTag, totalTag, puttTag]) show(d, false); }
  function tvGraphicsFrame() {
    const on = tvOn(), fl = full();
    if (on !== wasOn) { wasOn = on; document.body.classList.toggle('tvMode', on); if (!on) { hideAll(); C.tvHole = null; } }
    document.body.classList.toggle('tvMin', on && !fl);
    document.body.classList.toggle('tvNoBanner', on && fl && game.state !== 'flyover'); // the hole card says it (the flyover keeps the banner)
    game.tvGlow = on; // the tracer glows on TV (main.js)
    if (!on) return;
    const now = performance.now();
    if (C.rv || C.cer || !fl) { hideAll(); if (!fl) C.tvHole = C.R.holeIdx; return; } // a replay or the ceremony on screen; or Minimal
    // a new hole: the card, once the first player is on the tee (after the flyover)
    const p = curP(), ab = p && p.hs && !p.hs.done ? atBall(p) : null;
    if (C.tvHole !== C.R.holeIdx && ab && ab.tee && !ab.played) { C.tvHole = C.R.holeIdx; showHoleCard(); }
    const addr = game.state === 'address' || C.P.some(q => !mine(q) && q.net && q.net.st === 'address');
    if (!card.classList.contains('tvHide') && (now > C.tvCardUntil || (addr && now > C.tvCardUntil - CARD_MS + 1200))) show(card, false);
    // the lower third: once per shot, when the player is at their ball (after the hole card)
    if (ab && !ab.played && card.classList.contains('tvHide')) {
      const key = `${C.R.holeIdx}:${p.id}:${p.hs.strokes}`;
      if (C.tvLTKey !== key) { C.tvLTKey = key; showLowerThird(p, ab); }
    }
    if (!lt.classList.contains('tvHide') && (now > C.tvLTUntil || game.state === 'flight' || (ab && ab.played))) show(lt, false);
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
  function tvReset() { hideAll(); C.tvHole = null; C.tvLTKey = null; lastRes = null; delete carryTag.dataset.done; delete totalTag.dataset.done; }
  // a replay starts or ends: a wipe across the screen (TV only)
  function tvWipe() {
    if (!tvOn()) return;
    wipe.classList.remove('tvHide', 'go'); void wipe.offsetWidth; wipe.classList.add('go');
    clearTimeout(C.tvWipeT); C.tvWipeT = setTimeout(() => wipe.classList.add('tvHide'), 700);
  }

  Object.assign(X, { tvBugHTML, tvShotShown, tvGraphicsFrame, tvReset, tvWipe, tvOnScreen: tvOn });
}
