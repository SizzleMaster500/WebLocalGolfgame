// course/hud.js: the HUD: reading the green, the rangefinder, the info panel, the players panel, the map and the control hints.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist, unitLabel, toUnits } from '../units.js';
import { setupHoles } from './courses.js';
import { scoreName, toParText, totals } from './rules.js';
import * as UI from '../ui.js';
import * as RS from './roundState.js';
import * as CU from './ui.js';
import * as TM from './teams.js';
import { GreenReader } from '../render/greenRead.js';
import * as SHOW from './showState.js';
import { NEAR_CART, $ } from './playShared.js';

export function installHud(X) {
  const { C, E, atBall, beerOn, caddyOn, canConcede, ctlP, curP, game, holdsVolt, mine, moveState, mullFor, mulligansLeft, myPlayer, myTurn,
    nearCooler, nearestCart, powerOn, setMyMode, tourOn, voltLeft, noCarts, ctpBadge, ctpShotLine } = X;
  // ---------- reading the green: little balls rolling downhill (render/greenRead.js) ----------
  // G shows or hides them any time you're on or next to the green: walking up, waiting while someone
  // else putts, or at your ball. They hide during your own stroke and while your ball rolls, then come back.
  function buildSlope() {
    const W = C.world, g = W.green;
    C.slope = new GreenReader(E.scene, { x: g.x, z: g.z, r: Math.max(g.rx, g.rz), dist: W.greenDist }, W, E.visualGround, W.n);
  }
  // am I on or next to the green (me, or my ball when I'm at it)?
  function nearGreen() {
    const W = C.world, p = ctlP(); if (!W || !p || !W.greenDist) return false;
    const st = moveState();
    if ((st === 'aim' || st === 'address') && myTurn()) return game.lie === 'green' || W.greenDist(game.pos.x, game.pos.z) < 4;
    if (st === 'walk' || st === 'spectate' || st === 'rangefinder') return W.greenDist(p.x, p.z) < 5;
    return false;
  }
  function slopeVisible() {
    if (!C.slopeOn || settings.greenRead === 'off') return false;
    if (game.state === 'address' && E.swing.swinging) return false;        // my stroke
    if (game.state === 'flight' && myTurn()) return false;                 // my ball rolling
    if (game.state === 'between' || game.state === 'flyover') return false;
    return nearGreen();
  }
  function updateSlope(dt = 0) {
    if (!C.world || !C.world.green) return;
    if (!C.slope) buildSlope();
    const S = C.slope, me = myPlayer(), W = C.world, ng = nearGreen();
    if (ng !== C.lastNear) { C.lastNear = ng; E.refreshHints(); } // the G hint comes and goes at the green
    const cp = ctlP(), nc = cp ? `${nearCooler(cp)}${!!nearestCart(cp, NEAR_CART)}` : '';
    if (nc !== C.lastNearCart) { C.lastNearCart = nc; E.refreshHints(); } // and the cart keys at a cart
    // auto (Options): on by itself whenever you come to the green, unless you've hidden it with G
    if (settings.greenRead === 'auto' && C.slopeAuto !== false && ng) C.slopeOn = true;
    S.visible = slopeVisible();
    if (!S.visible) return;
    // the line of my putt: from my ball (if it's on or by the green) to the hole
    const bx = me && me.hs ? me.hs.bx : null, bz = me && me.hs ? me.hs.bz : null;
    if (bx != null && !me.hs.done && W.greenDist(bx, bz) < 1.5) S.setLine(bx, bz, W.cupX, W.cupZ); else S.setLine(null);
    S.update(dt, E.camera);
  }
  function toggleSlope() {
    if (settings.greenRead === 'off') { UI.toast('Green reading is off in Options', 1400); return; }
    if (!nearGreen()) { UI.toast('Green reading works on or next to the green', 1300); return; }
    C.slopeOn = !C.slopeOn; C.slopeAuto = C.slopeOn; updateSlope(); E.refreshHints();
  }

  // ---------- rangefinder ----------
  // V: the rangefinder, any time except while swinging, while your own ball is in the air, or
  // lying on the ground after a cart. It's a mode of your own golfer (like walking), so it also works
  // while someone else's ball is in the air. Others see you holding it up (presence: rf).
  const rfOn = () => moveState() === 'rangefinder' && !!C.rf;
  function openRangefinder() {
    const p = ctlP(); if (!p || p.rag) return;
    const st = moveState();
    if (st === 'address' && E.swing.swinging) return;
    if (['flight', 'rest'].includes(st)) { UI.toast('After the shot', 900); return; } // your own ball is in the air
    if (p.inCart) p.cart.speed = 0; // it stops the cart
    const from = rfOrigin();
    C.rf = { back: st, yaw: Math.atan2(C.world.cupX - from.x, -(C.world.cupZ - from.z)), pitch: -0.02, cx: 0, cy: 0 };
    if (st === 'address') E.exitAddress();
    if (C.net && !myTurn() && ['flight', 'rest', 'between'].includes(game.state)) C.myMode = 'rangefinder'; else game.state = 'rangefinder';
    C.myMode = C.myMode === 'rangefinder' || game.state === 'rangefinder' ? 'rangefinder' : C.myMode;
    E.rig.setMode('follow');
    $('rangefinder').classList.remove('hidden');
    E.refreshHints();
  }
  function closeRangefinder() {
    if (!C.rf) return;
    const back = C.rf.back === 'address' ? 'aim' : C.rf.back; C.rf = null; $('rangefinder').classList.add('hidden');
    if (back === 'aim') { game.state = 'aim'; C.myMode = null; E.rig.setMode('address'); }
    else setMyMode(['walk', 'cart', 'ride'].includes(back) ? back : (ctlP() && ctlP().inCart ? 'cart' : 'walk'));
    E.refreshHints();
  }
  function rfOrigin() {
    const p = ctlP();
    if (myTurn() && C.cur >= 0 && (game.state === 'aim' || game.state === 'address' || (C.rf && (C.rf.back === 'aim' || C.rf.back === 'address')))) return { x: game.pos.x, z: game.pos.z };
    if (p.inCart) return { x: p.cart.x, z: p.cart.z };
    return { x: p.x, z: p.z };
  }
  function rangefinderFrame() {
    const W = C.world, rf = C.rf, o = rfOrigin(), y = W.height(o.x, o.z) + 1.65;
    const cam = E.camera;
    // the reticle follows the mouse; reading: ray-march the ground under it
    const ndc = new THREE.Vector2(rf.cx / (innerWidth / 2), -rf.cy / (innerHeight / 2));
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, cam);
    let hit = null; const p0 = ray.ray.origin, d = ray.ray.direction;
    for (let t = 1; t < 700; t += t < 60 ? 0.25 : 0.75) { const x = p0.x + d.x * t, yy = p0.y + d.y * t, z = p0.z + d.z * t; if (yy <= W.height(x, z)) { hit = { x, z }; break; } }
    // lock onto the flag when the reticle is near it
    const flag = new THREE.Vector3(W.cupX, W.height(W.cupX, W.cupZ) + 1.2, W.cupZ).project(cam);
    const fx = flag.x * innerWidth / 2, fy = -flag.y * innerHeight / 2, lock = flag.z < 1 && Math.hypot(fx - rf.cx, fy - rf.cy) < 26;
    const dist = lock ? Math.hypot(W.cupX - o.x, W.cupZ - o.z) : hit ? Math.hypot(hit.x - o.x, hit.z - o.z) : null;
    const el = $('rfReticle'); el.style.transform = `translate(${lock ? fx : rf.cx}px, ${lock ? fy : rf.cy}px)`; el.classList.toggle('lock', lock);
    $('rfRead').innerHTML = dist == null ? '- - -' : `${lock ? '<span>FLAG</span> ' : ''}${Math.round(toUnits(dist))} <small>${unitLabel()}</small>`;
    // and how far up or down it is from where you stand
    const tgt = lock ? { x: W.cupX, z: W.cupZ } : hit, dy = tgt ? W.height(tgt.x, tgt.z) - W.height(o.x, o.z) : 0;
    const hTxt = !tgt || Math.abs(dy) < 0.5 ? '' : ` \u00b7 ${dy > 0 ? '+' : '\u2212'}${settings.units === 'yards' ? Math.round(Math.abs(dy) * 3.281) + ' ft' : Math.round(Math.abs(dy)) + ' m'} ${dy > 0 ? 'uphill' : 'downhill'}`;
    $('rfSurf').textContent = (lock ? 'locked on the flag' : hit ? W.surf(hit.x, hit.z) : 'sky') + hTxt;
    const pos = new THREE.Vector3(o.x, y, o.z), look = pos.clone().add(new THREE.Vector3(Math.sin(rf.yaw) * Math.cos(rf.pitch), Math.sin(rf.pitch), -Math.cos(rf.yaw) * Math.cos(rf.pitch)));
    return { pos, look, k: 30, fov: 9, fovSnap: true };
  }

  // ---------- HUD ----------
  function refreshInfo() {
    if (!C.active || !C.world) return;
    const W = C.world, def = W.def, R = shownR();
    const holes = setupHoles(R.setup);
    const p = curP();
    let body = '';
    if (p && p.hs) {
      const t = totals(R.players[p.id].card, holes, R.players[p.id].picked);
      // the score badge: like the scorecard, red under par, neutral for level, blue over
      let badge, cls, sub;
      if (RS.isCtp(R)) ({ badge, sub } = ctpBadge(R, p.id)), cls = 'even';
      else if (R.setup.scoring === 'stableford') { badge = `${t.points} pts`; cls = 'even'; sub = t.played ? `thru ${t.played}` : ''; }
      else { badge = t.played ? toParText(t.toPar) : 'E'; cls = !t.played || t.toPar === 0 ? 'even' : t.toPar < 0 ? 'under' : 'over'; sub = t.played ? `thru ${t.played}` : ''; }
      const other = C.net && !mine(p);
      const pin = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
      const moving = C.replay && C.replay.pid === p.id && !C.replay.done && game.state === 'flight'; // the ball is still going: no distance yet
      const shot = RS.isCtp(R) ? ctpShotLine(R, p.hs) : p.hs.done ? (p.hs.picked ? 'Picked up' : `Holed: ${scoreName(p.hs.strokes, def.par)}`) : `Shot ${p.hs.strokes + 1}`;
      const lie = !p.hs.done && (myTurn() && (game.state === 'aim' || game.state === 'address') ? game.lie : p.hs.teedOff ? p.hs.lie : 'tee');
      body = `<div class="ip">
        <div class="ipName" style="color:${p.color}"><span class="dot" style="background:${p.color}"></span>${UI.esc(p.name)}${other ? ' <span class="ipTo">to play</span>' : ''}</div>
        <div class="ipBadge"><span class="badge ${cls}">${badge}</span>${sub ? `<small>${sub}</small>` : ''}</div>
      </div>
      <div class="ipShot"><b>${shot}</b>${p.hs.done ? '' : moving ? ` &middot; ${game.lie === 'green' ? 'rolling' : 'ball in the air'}&hellip;` : ` &middot; ${fmtDist(pin, { round: true })} to the pin`}</div>
      ${lie ? `<div class="ipLie">Lie: ${UI.esc(SURF_NAMES[lie] || lie)}</div>` : ''}${X.teamInfo(p)}`;
    }
    const match = tourOn() && !RS.isCtp(R) ? `<div class="ipMatch">${UI.esc(RS.matchNow(R).text)}</div>` : ''; // Tour Match Play: where the match stands
    const sk = TM.isSkins(R.setup) ? TM.skinsWorth(CU.skinsOf(R)) : 0; // skins: what this hole is worth
    $('info').innerHTML = `<div class="t">Hole ${def.n} &middot; ${def.name}${sk ? ` &middot; worth ${sk} skin${sk > 1 ? 's' : ''}` : ''}</div><div class="ih">Par ${def.par} &middot; ${fmtDist(W.length(R.setup.tee), { round: true })} &middot; SI ${def.si}${R.hcp && R.hcp.player[p ? p.id : -1] && R.hcp.player[p.id][def.n] ? ` &middot; <span title="Handicap strokes on this hole">${'\u2022'.repeat(R.hcp.player[p.id][def.n])} stroke${R.hcp.player[p.id][def.n] > 1 ? 's' : ''}</span>` : ''}</div>${match}${body}`;
    $('info').classList.add('course');
    renderPlayers();
  }
  const SURF_NAMES = { tee: 'tee', fairway: 'fairway', fringe: 'fringe', green: 'green', rough: 'rough', sand: 'bunker', path: 'cart path', ob: 'out of bounds', water: 'water' };
  const holdSlack = () => window.__holdSlack || 1000; // (a test on a very slow screen can make the limit longer)
  // the round as this screen shows it (scores and match held back while a shot's result is held)
  const shownR = () => SHOW.shownRound(C.R, C.shownSnap, C.heldPid != null && C.heldPid >= 0);
  function renderPlayers() { if (C.active && C.P.length && C.P[0].hs) CU.renderPlayers(shownR(), C.P, C.H && C.H.cur >= 0 ? C.H.cur : C.cur, C.order); } // who's up: straight from the state
  // the hole map: a click aims there (when you're at your ball); hover distances are from your ball
  const mapOpts = {
    onAim(x, z) {
      const p = curP(); if (!p || !mine(p) || !myTurn() || game.state !== 'aim') return;
      game.yaw = Math.atan2(x - p.hs.bx, -(z - p.hs.bz)); E.placeGolfer(); E.refreshHUD(); drawMap();
    },
  };
  // N: a big map in the middle of the screen, with the same zoom, pan and hover
  function toggleBigMap(show) {
    let el = $('bigMap');
    if (!el) {
      el = document.createElement('div'); el.id = 'bigMap'; el.className = 'hidden';
      el.innerHTML = '<canvas id="bigMapCanvas"></canvas><div class="mapBtns"><button>+</button><button>&minus;</button><button>Reset</button><button>Close</button></div><p>Scroll to zoom, drag to move, click to aim &middot; <b>N</b> or <b>Esc</b> to close</p>';
      document.body.appendChild(el);
      C.bigMap = new CU.HoleMap($('bigMapCanvas'), mapOpts);
      const [bi, bo, br, bc] = el.querySelectorAll('button');
      bi.onclick = () => C.bigMap.zoomAt(1.5); bo.onclick = () => C.bigMap.zoomAt(1 / 1.5); br.onclick = () => { C.bigMap.reset(); drawMap(); }; bc.onclick = () => toggleBigMap(false);
    }
    const on = show == null ? el.classList.contains('hidden') : show;
    el.classList.toggle('hidden', !on);
    if (on && C.world) { C.bigMap.setHole(C.world); drawMap(); }
    return true;
  }
  const bigMapOpen = () => { const el = $('bigMap'); return !!el && !el.classList.contains('hidden'); };
  function drawMap() {
    const p = curP(); if (!C.map || !C.world) return;
    const me = ctlP();
    const atBall = p && (game.state === 'aim' || game.state === 'address');
    const ball = p && !p.hs.done ? { x: p.hs.bx, z: p.hs.bz } : null;
    const yaw = atBall ? game.yaw : ball ? Math.atan2(C.world.cupX - ball.x, -(C.world.cupZ - ball.z)) : 0;
    const st = { ball, yaw, club: atBall ? E.club() : null, lie: game.lie, color: p ? p.color : '#fff',
      me: p && (game.state === 'walk' || game.state === 'cart') ? { x: p.x, z: p.z } : null,
      others: C.P.filter(q => q !== p && q.hs && q.hs.teedOff && !q.hs.done).map(q => ({ x: q.hs.bx, z: q.hs.bz, color: q.color, ring: X.teamTagColor(q.id) })),
      mine: me && me.hs && !me.hs.done ? { x: me.hs.bx, z: me.hs.bz } : null,
      carts: C.H && C.H.carts && !noCarts() ? C.carts.map((k, i) => ({ x: k.x, z: k.z, yaw: k.yaw, colors: C.H.carts[i].bags.map(pid => C.P[pid] && C.P[pid].color).filter(Boolean) })) : [], slope: C.slope && C.slope.visible ? slopePoints() : null,
      beer: C.beerCart ? { x: C.beerCart.cart.x, z: C.beerCart.cart.z, yaw: C.beerCart.cart.yaw, coming: me && C.beerCart.etaFor(me.id) != null } : null };
    C.map.draw(st);
    if (bigMapOpen()) C.bigMap.draw(st);
    $('mapRead').innerHTML = C.map.readout(ball, yaw);
  }
  const slopePoints = () => C.slope.points();
  const beerHint = p => (p && p.can ? [[holdsVolt(p) ? 'I' : 'K', 'Drink'], ['L', 'Drop']]
    : [...(beerOn() ? [['K', 'Beer'], ['J', 'Beer cart']] : []), ...(powerOn() && p && voltLeft(p) > 0 ? [['I', 'VOLT']] : [])]);
  // Compact bar (Phase 10): at most 5 hints, the last one always "H All controls".
  // pick: the hints for this moment, most important first. Near a cart (or the beer cart) its keys
  // come in after the first one; a can in the hand takes the place of the two least important.
  const HELP = ['H', 'All controls'];
  function compact(pick, p, keep = 1) {
    let a = pick.filter(Boolean);
    if (p && p.can) a = [...a.slice(0, 2), [holdsVolt(p) ? 'I' : 'K', 'Drink'], ['L', 'Drop'], ...a.slice(2)];
    else if (p && !p.inCart && p.ride == null && nearCooler(p)) {
      const near = [...(nearestCart(p, NEAR_CART) ? [['E', 'Cart']] : []), ...(beerOn() ? [['K', 'Beer']] : []), ...(powerOn() && voltLeft(p) > 0 ? [['I', 'VOLT']] : [])];
      a = [...a.slice(0, keep), ...near, ...a.slice(keep)];
    }
    const seen = new Set();
    a = a.filter(h => !seen.has(h[0]) && seen.add(h[0]));
    return [...a.slice(0, 4), HELP];
  }
  function hints() {
    if (!C.active) return false;
    const st = game.state, p = curP();
    // Tour Match Play: no cart or drink keys; C concedes the other player's putt when it can
    const tourKeys = l => l && (tourOn() ? [...(canConcede() ? [['C', 'Concede putt']] : []), ...(caddyOn() && !C.cer && myPlayer() && C.cur === myPlayer().id && myTurn() ? [['?', 'Ask your caddy']] : []), ...l.filter(h => !/^(E|C|K|I|J|Hold E)$/.test(h[0]) || /Get out/.test(h[1]))] : l);
    const H = (l, c) => { let k = c && tourKeys(c); if (k && k.length > 5) k = [...k.filter(h => h !== HELP).slice(0, 4), HELP]; UI.setHints(tourKeys(l), k); };
    const other = C.net && !myTurn(), mv = moveState();
    const gr = settings.greenRead !== 'off' && nearGreen() ? [['G', C.slopeOn ? 'Hide slopes' : 'Show slopes']] : [];
    if (other && st !== 'flyover' && st !== 'between' && st !== 'rangefinder') {
      const nm = UI.esc(curP().name), watch = ['Y', C.watch ? 'Stop watching' : `Watch ${nm}`];
      const me = ctlP();
      if (mv === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([['W/S', 'Drive'], ['A/D', 'Steer'], ['E', 'Get out'], ['T', 'To my ball']], me, 2));
      else if (mv === 'ride') H([['E', 'Get out'], ['T', 'To my ball'], watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([['E', 'Get out'], watch, ['T', 'To my ball'], ['B', 'Emotes']], me));
      else H([['W A S D', ' Walk'], ['Shift', 'Run'], ['E', 'Cart'], ...beerHint(me), ['T', 'To my ball'], ['V', 'Rangefinder'], ...gr, watch, ['B', 'Emotes'], ['Tab', 'Card']], compact([watch, ['T', 'To my ball'], ['V', 'Rangefinder'], ['B', 'Emotes']], me));
      return true;
    }
    if (C.cer) H([['Click', 'Skip']]);
    else if (st === 'flyover') H([['Click', 'Skip the flyover']]);
    else if (st === 'walk') H([['W A S D', ' Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ...beerHint(p), ['F', 'Play'], ['E', 'Cart'], ['C', 'Call cart'], ['T', 'To my ball'], ['V', 'Rangefinder'], ...gr, ['B', 'Emotes'], ['Tab', 'Card']], compact([['F', 'Play'], ['T', 'To my ball'], ...gr, ['V', 'Rangefinder']], p));
    else if (st === 'cart') H([['W S', ' Drive / brake'], ['A D', ' Steer'], ['Shift', 'Boost'], ['E', 'Get out'], ['F', 'At the ball: play'], ['T', 'Go to my ball'], ['V', 'Rangefinder'], ['Tab', 'Scorecard']], compact([['W/S', 'Drive'], ['A/D', 'Steer'], ['E', 'Get out'], ['T', 'To my ball']], p, 2));
    else if (st === 'spectate') H([['Tab', 'Scorecard'], ...gr, ['B', 'Emotes'], ['Mouse', ' Look (drag)']], compact([...gr, ['B', 'Emotes'], ['Tab', 'Scorecard']], null));
    else if (st === 'ride') H([['E', 'Get out'], ['Hold E', ' Drive (if free)'], ['T', 'Go to my ball'], ['B', 'Emotes'], ['Tab', 'Scorecard']], compact([['E', 'Get out'], ['Hold E', ' Drive'], ['T', 'To my ball'], ['B', 'Emotes']], p));
    else if (st === 'rangefinder') H([['Mouse', ' Aim'], ['&#x2190; &#x2192; &#x2191; &#x2193;', ' Look around'], ['V Esc', ' Close']]);
    else if (st === 'aim') H([['F', 'Step up to the ball'], ['&#x2190; &#x2192;', 'Aim'], ['&#x2191; &#x2193;', 'Club'], ['V', 'Rangefinder'], ...gr, ['U', 'Unplayable'], ['W A S D', ' Walk away'], ['Tab', 'Scorecard']], compact([['F', 'Step up'], ['&#x2190;&#x2192;', 'Aim'], ['&#x2191;&#x2193;', 'Club'], ...gr, ['V', 'Rangefinder']], ctlP()));
    else if (st === 'rest') { const mu = myPlayer() && mullFor(myPlayer()) && mulligansLeft(myPlayer()) > 0 ? [['R', 'Mulligan']] : []; H([['Space', 'Next player'], ...mu, ['Tab', 'Scorecard']], [['Space', 'Next player'], ...mu, ['Tab', 'Scorecard'], HELP]); }
    else if (st === 'between') H([['Tab', 'Scorecard']]);
    else if (st === 'flight') H([['Space', game.fast ? 'Normal speed' : 'Fast-forward'], ['Tab', 'Scorecard']], [['Space', game.fast ? 'Normal speed' : 'Skip'], ...(other ? [['Y', 'Watch']] : [])]);
    else return false; // address and flight use the engine's hints
    void p;
    return true;
  }


  Object.assign(X, { buildSlope, nearGreen, slopeVisible, updateSlope, toggleSlope, rfOn, openRangefinder, closeRangefinder, rfOrigin,
    rangefinderFrame, refreshInfo, SURF_NAMES, holdSlack, shownR, renderPlayers, mapOpts, toggleBigMap, bigMapOpen, drawMap, slopePoints, beerHint,
    HELP, compact, hints });
}
