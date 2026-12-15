// course/turns.js: turns: starting a round and a hole, the flyover and the opening, whose turn it is, going to the ball, fast travel, the watch camera.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import { fmtDist } from '../units.js';
import * as RS from './roundState.js';
import { buildHoleWorld } from './hole.js';
import { buildHoleView } from '../render/holeView.js';
import { sanitizeLook } from '../cosmetics.js';
import * as UI from '../ui.js';
import * as CU from './ui.js';
import * as SFX from '../audio.js';
import { createTourScene } from '../render/tourScene.js';
import { openingLines, SPEAKERS, eventNow, setEvent } from './commentary.js';
import { freeSpot } from './collide.js';
import { courseOf, altitudeNote, courseRate, setupHoles } from './courses.js';
import * as TM from './teams.js';
import * as TS from './tourStats.js';
import * as PR from '../profiles.js';
import { NEAR_BALL, ORD, $ } from './playShared.js';
import { tipsRoundStarted } from '../tutorial.js';

export function installTurns(X) {
  const { C, E, TV, applySeats, askCaddy, buildPlayers, clearCans, closeRangefinder, commit, crowdLevel, ctlP, curP, disposePlayers, drawMap,
    endCeremony, followCamera, game, hideCaddyBubble, holeDef, isHost, leaveCart, leaveRide, loadSaved, mapOpts, mine, moveCartNear, moveState, myTurn,
    obstacles, placeCaddy, present, renderBalls, renderPlayers, rfOn, save, setMyMode, setupBeerCart, standGolfer, teeComment, teeWaitSpot,
    toggleBigMap, tourOn, updateBeerHud, updateNetNote, updateSlope, noCarts, ctpHoleStart, ctpTeardown, ctpBannerLine } = X;
  // ---------- starting a round and a hole ----------
  // Tour Match Play needs exactly two players; its rules are fixed (ui.js tourSetup)
  function prepSetup(setup) {
    if (setup.mode === 'tour' && (setup.players.length < 2 || setup.players.length > 5)) setup.mode = 'casual';
    if (setup.mode !== 'casual') setup.format = 'individual';
    // team formats: the teams must work out (equal teams of 2 or 3), or it's an individual round
    if (TM.isTeamFormat(setup) && !TM.teamsValid(setup.teams, setup.players.length)) { setup.format = 'individual'; setup.teams = null; UI.toast('The teams need equal sides of 2 or 3: playing individually', 3000); }
    if (TM.isTeamFormat(setup)) setup.scoring = 'stroke'; else { setup.teams = null; if (!setup.format) setup.format = 'individual'; }
    return CU.tourSetup(setup);
  }
  // handicap strokes for the round, worked out once (the setup's players carry their handicap index)
  function roundExtras(R) {
    // the coast's light for the round: midday, or the golden evening (the host's choice, or about 1 round in 3)
    if (courseOf(R.setup).theme === 'coastal') R.golden = R.setup.light === 'golden' || (R.setup.light !== 'midday' && Math.random() < 1 / 3);
    if (R.setup.handicaps) R.hcp = TM.roundStrokes(R.setup, R.setup.players, setupHoles(R.setup), courseRate(R.setup));
    // Tour Match Play: each player's Tour summary (a guest's own came with them from their computer), and the
    // head-to-head line from this computer (the host's), so every screen shows the same numbers on TV
    if (R.setup.mode === 'tour') {
      const ms = PR.tourMatches(), names = R.players.map(p => p.name);
      R.players.forEach((rp, i) => { if (!rp.tour) rp.tour = TS.summary(ms, rp.name, names.length === 2 ? names[1 - i] : null); });
      R.tvMeet = names.length === 2 ? TS.meetingsLine(ms, names[0], names[1]) : '';
    }
    return R;
  }
  function start(setup) {
    UI.closeOv(); prepSetup(setup);
    const rnd = Math.random;
    C.R = { v: 1, setup, holeIdx: 0, pins: CU.roundHoleNums({ setup }).map(() => Math.floor(rnd() * 3)), order: setup.players.map((_, i) => i), lastScores: null, cheeky: settings.cheekyEmotes !== false, knock: settings.cartKnock !== false,
      players: setup.players.map(p => ({ name: p.name, color: p.color, handed: p.handed, look: sanitizeLook(p.look), card: {}, picked: {} })), hole: null };
    if (setup.mode === 'tour') { C.R.match = RS.newMatch(); C.R.id = String(Date.now()) + Math.floor(Math.random() * 1e6); }
    roundExtras(C.R);
    C.H = null; C.shown = {};
    tipsRoundStarted(); // (the beginner tips are for the first rounds)
    begin();
    startHole(false);
  }
  function resume() {
    const R = loadSaved(); if (!R) return;
    UI.closeOv(); C.R = R; begin(); startHole(!!R.hole);
  }
  function begin() {
    if (C.active) teardownHole();
    disposePlayers();
    C.active = true; game.mode = 'course';
    C.rec = {}; C.tourNotes = {}; // the stats records (statsRec.js) start again (a resumed round finds its saved one)
    E.showRange(false); $('hud').classList.remove('hidden'); $('coursePanels').classList.remove('hidden');
    game.started = true;
    buildPlayers();
    if (!C.map) {
      C.map = new CU.HoleMap($('mapCanvas'), mapOpts);
      const btns = document.createElement('div'); btns.className = 'mapBtns';
      btns.innerHTML = '<button title="Zoom in">+</button><button title="Zoom out">&minus;</button><button title="The whole hole">Reset</button><button title="Big map (N)">N</button>';
      const [bi, bo, br, bn] = btns.querySelectorAll('button');
      bi.onclick = () => C.map.zoomAt(1.5); bo.onclick = () => C.map.zoomAt(1 / 1.5); br.onclick = () => C.map.reset() || drawMap(); bn.onclick = () => toggleBigMap();
      $('holeMapPanel').insertBefore(btns, $('mapRead'));
    }
  }
  function teardownHole() {
    X.stopReplay(true); C.autoQ = null; // a replay (or one waiting) ends with its hole
    X.tvReset();
    E.exitAddress();
    if (C.view) { C.view.dispose(); C.view = null; }
    if (C.slope) { C.slope.dispose(); C.slope = null; }
    E.clearTracers();
    clearCans(); if (C.beerCart) { E.scene.remove(C.beerCart.cart.group); C.beerCart = null; }
    for (const q of C.P) if (q.spark) { E.scene.remove(q.spark); q.spark.geometry.dispose(); q.spark = null; }
    if (C.crowd) { C.crowd.dispose(); C.crowd = null; SFX.setCrowdMurmur(0); }
    SFX.setCoast(null); X.coastTeardown(); // (the coast's sounds, huts and staff go with its hole)
    ctpTeardown();
  }
  function quit() {
    SFX.setCartSound(0, false);
    if (C.cer) { const c = C.cer; c.done = () => {}; endCeremony(); }
    TV.clear();
    teardownHole(); disposePlayers();
    if (C.net) { C.net.close(); C.net = null; }   // destroys the PeerJS peer and every connection
    C.reconnecting = false; C.H = null; C.shown = {}; C.replay = null; C.watch = false; C.myMode = null; C.onExit = null; C.hostAway = false; C.watchdog = 0; updateNetNote();
    if ((location.hash || '').startsWith('#join')) history.replaceState(null, '', location.pathname + location.search);
    C.active = false; C.world = null; C.R = null; game.mode = 'range'; game.drunk = null; E.swing.drunk = 0; updateBeerHud(null);
    $('coursePanels').classList.add('hidden'); CU.hideBanner(); $('rangefinder').classList.add('hidden'); $('info').classList.remove('course');
  }

  // Load a hole and set the scene. The host (or a single computer) also starts the hole state;
  // a guest passes the state it was sent (opts.H) and just shows it.
  function startHole(restore, opts = {}) {
    teardownHole();
    UI.closeOv();
    const def = holeDef();
    setEvent(courseOf(C.R.setup).event); // (the coast has its own event name)
    const world = buildHoleWorld(def, { pin: RS.pinAt(C.R, C.R.holeIdx) });
    world.golden = !!C.R.golden; // (the coast: the golden-evening light, chosen once a round)
    C.world = world; E.setWorld(world);
    C.view = buildHoleView(E.scene, world, E.W.quality, settings.quality);
    ctpHoleStart(); // closest to the pin: the sign and the balls on the green (ctpPlay.js)
    clearCans(); setupBeerCart(world); X.coastSetup(); // (the coast: drink huts, grounds staff)
    if (tourOn()) C.crowd = createTourScene(E.scene, world, { ground: E.visualGround, tee: C.R.setup.tee, level: crowdLevel(), scale: courseOf(C.R.setup).crowdScale ?? 1,
      teeClock: C.R.holeIdx === 0, greenClock: C.R.holeIdx === RS.baseHoleCount(C.R) - 1 }); // the clocks: first tee, final green
    if (C.crowd) { // free drops from the stands, tent, towers and booth (the rules); balls hitting spectators (the physics)
      world.structures = C.crowd.structures;
      const crowd = C.crowd; world.people = (x, z) => crowd.people(x, z);
    }
    C.fore = null;
    C.hush = false;
    C.map.setHole(world); if (C.bigMap) C.bigMap.setHole(world);
    const H = restore && C.R.hole && C.R.hole.H ? C.R.hole : null;
    // wind for this hole; the hardest hole plays into a stiff breeze
    if (H) game.wind = H.wind;
    else if (opts.H) game.wind = opts.H.wind; // online: the host decides the wind
    else if (!C.R.setup.wind) game.wind = { x: 0, z: 0 };
    else if (courseOf(C.R.setup).wind) { // the coast: 3-9 m/s from the sea (within about 50° of it), a little different every hole
      const cw = courseOf(C.R.setup).wind, t = world.tees.middle, a = t.yaw + ((def.sea || 0) + (Math.random() * 2 - 1) * cw.spread) * Math.PI / 180, sp = cw.min + Math.random() * (cw.max - cw.min);
      game.wind = { x: -Math.sin(a) * sp, z: Math.cos(a) * sp }; // (blowing from the sea's side towards the land)
    }
    else if (def.wind === 'into') { const t = world.tees.middle, g = world.green, d = Math.hypot(g.x - t.x, g.z - t.z), s = 4 + Math.random() * 2; game.wind = { x: -(g.x - t.x) / d * s, z: -(g.z - t.z) / d * s }; }
    else { const s = Math.random() * 5, a = Math.random() * Math.PI * 2; game.wind = { x: Math.sin(a) * s, z: -Math.cos(a) * s }; }
    C.windBase = { x: game.wind.x, z: game.wind.z }; // (the coast: gusts come and go round it, play.js)
    C.view.grass.setWind(game.wind.x, game.wind.z); SFX.setWindLevel(Math.hypot(game.wind.x, game.wind.z));
    const tee = world.tees[C.R.setup.tee];
    // the hole state: from the save, from the host, or new (host)
    if (opts.H) C.H = opts.H;
    else if (H) C.H = H.H;
    else C.H = RS.newHole(C.R, world, { seq: C.H ? C.H.seq : 0, wind: game.wind, now: Date.now() });
    C.shown = { holeIdx: C.R.holeIdx };
    C.order = C.H.order;
    // carts parked by the cart path near the tee, golfers waiting beside the tee box
    const cp = world.cartPath, ci = nearestIdx(cp, tee.x, tee.z);
    C.carts.forEach((k, i) => {
      k.setDriver(null, E.scene); k.setPassenger(null, E.scene); k.parkKey = null; k.auto = null;
      const a = cp[Math.min(cp.length - 1, ci + i * 2)], b = cp[Math.min(cp.length - 1, ci + i * 2 + 1)], sv = H && H.carts && H.carts[i];
      if (sv) k.place(world, sv.x, sv.z, sv.yaw); else k.place(world, a.x, a.z, Math.atan2(b.x - a.x, -(b.z - a.z)) || tee.yaw);
      k.group.visible = !noCarts();
      if (noCarts()) k.place(world, 5000 + i * 10, 5000, 0); // on tour (or a walking course) everyone walks: the carts are kept well out of the way
    });
    C.P.forEach((p, i) => {
      const hs = H ? Object.assign({}, C.H.hs[i], H.players[i]) : null;
      p.hs = Object.assign({}, C.H.hs[i]);
      p.inCart = false; p.ride = null; p.cid = null; p.net = null;
      p.golfer.root.visible = !C.R.players[i].left;
      // everyone starts the hole in a group beside and behind the tee box, never on the hitting spot
      const e = teeWaitSpot(i);
      p.x = hs ? hs.x : e.x; p.z = hs ? hs.z : e.z;
      p.heading = hs ? hs.heading : tee.yaw;
      // a resumed round: positions are saved only when the round's state changes, so someone may have walked
      // on since. A player whose ball is in play and who isn't near it comes back beside their ball
      if (hs && p.hs.teedOff && !p.hs.done && Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) > 15) {
        const toCup = Math.atan2(world.cupX - p.hs.bx, -(world.cupZ - p.hs.bz)), avoid = C.P.filter(q => q.hs && !q.hs.done && q !== p).map(q => ({ x: q.hs.bx, z: q.hs.bz }));
        const spot = freeSpot(p.hs.bx, p.hs.bz, obstacles(p, false), { minR: 2.5, avoid, avoidR: 2, prefer: toCup + Math.PI * 0.75, ok: (x, z) => world.surf(x, z) !== 'water' });
        p.x = spot.x; p.z = spot.z; p.heading = toCup;
      }
      standGolfer(p);
      if (p.caddy) { const c = p.caddy; c.x = p.x - Math.sin(tee.yaw) * 3.2 + Math.cos(tee.yaw) * 1.4; c.z = p.z + Math.cos(tee.yaw) * 3.2 + Math.sin(tee.yaw) * 1.4; c.heading = tee.yaw; c.lodT = 0; c.moving = null; placeCaddy(c, 0, 0); }
    });
    C.caddyLine = null; C.caddyJob = null; hideCaddyBubble();
    applySeats();
    C.slopeOn = false; C.cur = -1; C.replay = null;
    renderBalls();
    E.refreshHUD();
    const n = C.R.holeIdx + 1, total = RS.holeCount(C.R), sd = RS.isSuddenDeath(C.R);
    const banner = `<div class="bn">Hole ${def.n}<small>${sd ? 'Sudden death' : `${n} of ${total}`}</small></div>${tourOn() ? `<div class="bs tourSt">${UI.esc(RS.matchNow(C.R).text)}</div>` : ''}<div class="bt">${def.name}</div><div class="bs">${RS.isCtp(C.R) ? '' : `Par ${def.par} &middot; `}${fmtDist(world.length(C.R.setup.tee), { round: true })}${RS.isCtp(C.R) ? '' : ` &middot; Stroke index ${def.si}`}</div>${ctpBannerLine() ? `<div class="bs ctpLine">${ctpBannerLine()}</div>` : ''}${C.R.holeIdx === 0 && altitudeNote(courseOf(C.R.setup)) ? `<div class="bs altLine">${altitudeNote(courseOf(C.R.setup))}</div>` : ''}`;
    if (H) CU.showBanner(banner, 2500);
    else if (tourOn() && C.R.holeIdx === 0 && C.tvOpenedFor !== (C.R.id || 'x')) { C.tvOpenedFor = C.R.id || 'x'; startOpening(banner); } // the TV opening, once a match on each screen
    else { CU.showBanner(banner + '<div class="bk">Click or press any key to skip the flyover</div>'); startFlyover(); }
    if (isHost() && !opts.H) commit(); // everyone gets the new hole (the turn shows here after the flyover)
    else present();
    save();
  }
  function nearestIdx(pts, x, z) { let bi = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; bi = i; } }); return bi; }

  // ---------- flyover ----------
  function startFlyover() {
    const W = C.world;
    C.fly = { t: 0, dur: Math.min(9, 4.5 + W.L / 110) };
    game.state = 'flyover'; E.rig.setMode('follow');
    E.refreshHints();
  }
  function endFlyover() {
    if (!C.fly) return;
    const open = C.fly.open, html = open ? open.banner : $('holeBanner').innerHTML.replace(/<div class="bk">.*<\/div>/, '');
    C.fly = null; CU.hideBanner();
    if (open) { TV.clear(); C.tvLast = performance.now(); C.tvNext = C.tvLast + 15000; }
    setTimeout(() => CU.showBanner(html, open ? 2600 : 1), 0);
    if (!open) setTimeout(teeComment, 1200);
    present();
  }
  // The TV opening on the first tee of a Tour match (about 11 s, any key skips it): high over the
  // hole, then the commentators in their booth, then the players on the tee, with captions.
  const hashStr = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h; };
  function startOpening(banner) {
    const R = C.R, names = R.players.map(p => p.name), W = C.world, ws = Math.hypot(game.wind.x, game.wind.z);
    const wind = settings.units === 'metres' ? `${ws.toFixed(1)} m/s` : `${Math.round(ws * 2.237)} mph`;
    const weather = ws < 1.5 ? 'Sunny and calm' : ws < 4 ? `Sunny, light breeze, ${wind}` : ws < 7 ? `Sunny and breezy, ${wind}` : `Windy, ${wind}`;
    const lines = openingLines(R.id || names.join('|'), { a: names.slice(0, -1).join(', '), b: names[names.length - 1] });
    const cues = [
      [0.3, () => TV.caption('Live', eventNow(), 3800)],
      [1.0, () => TV.say(lines[0], 4200)],
      [4.6, () => TV.caption('In the commentary box', SPEAKERS.join(' & '), 3200)],
      [5.4, () => TV.say(lines[1], 4200)],
      [8.0, () => TV.caption(`${RS.baseHoleCount(R)} holes · Match Play`, R.players.map(p => { const t = p.tour && p.tour.w + p.tour.l ? ` (${p.tour.w}-${p.tour.l})` : ''; return `${p.name}${t}`; }).join(' vs '), 2200)],
      [10.0, () => TV.caption('Weather', weather, 2000)],
    ];
    // the Tour numbers: who has won their last meetings, or something about a player's record
    const facts = [R.tvMeet ? R.tvMeet + '.' : '', ...R.players.flatMap(p => TS.factLines(p.name, p.tour))].filter(Boolean);
    if (facts.length) cues.push([9.6, () => TV.say(facts[Math.abs(hashStr(R.id || names.join())) % facts.length], 2600)]);
    else if (lines[2]) cues.push([9.6, () => TV.say(lines[2], 2600)]);
    CU.showBanner('<div class="bk">Click or press any key to skip</div>');
    C.fly = { t: 0, dur: 12, open: { banner, cues, booth: C.crowd && C.crowd.plan && C.crowd.plan.booth,
      clock: C.crowd && C.crowd.clocks && C.crowd.clocks.find(c => c.at === 'tee'), shot: -1 } };
    game.state = 'flyover'; E.rig.setMode('follow');
    E.refreshHints();
  }
  function openingCamera() {
    const W = C.world, f = C.fly, o = f.open, t = f.t;
    for (const c of o.cues) if (!c.done && t >= c[0]) { c.done = true; c[1](); }
    // with the club's clock on the tee: booth 4.5-7.2 s, a short look at the clock to 8.6 s, then the players
    const cut = o.clock ? 7.2 : 8, pl = o.clock ? 8.6 : 8;
    const shot = t < 4.5 ? 0 : t < cut ? 1 : t < pl ? 3 : 2, snap = shot !== o.shot; o.shot = shot;
    const tee = W.tees[C.R.setup.tee], fw = { x: Math.sin(tee.yaw), z: -Math.cos(tee.yaw) };
    if (shot === 0 || (shot === 1 && !o.booth)) { // high over the hole, drifting towards the green
      const k = Math.min(1, t / 4.5), q = W.pointOn(Math.min(W.L, k * W.L * 0.55)), la = W.pointOn(Math.min(W.L, k * W.L * 0.55 + 160));
      const pos = new THREE.Vector3(q.x - q.dx * 70, W.height(q.x, q.z) + 75 - 15 * k, q.z - q.dz * 70);
      return { pos, look: new THREE.Vector3(la.x, W.height(la.x, la.z), la.z), k: 3, snap };
    }
    if (shot === 1) { // the booth: in front of it, a slow push in on the two commentators
      const b = o.booth, bf = { x: Math.sin(b.yaw), z: Math.cos(b.yaw) }, k = (t - 4.5) / (cut - 4.5), d = 11 - 3 * k, gy = W.height(b.x, b.z);
      const pos = new THREE.Vector3(b.x + bf.x * d + bf.z * 1.5, gy + 4.6, b.z + bf.z * d - bf.x * 1.5);
      return { pos, look: new THREE.Vector3(b.x, gy + 4.4, b.z), k: 3, snap };
    }
    if (shot === 3) { // the clock by the tee: its face, close up, the minute hand on the real time
      const c = o.clock, n = { x: Math.sin(c.yaw), z: Math.cos(c.yaw) }, k = (t - cut) / (pl - cut), d = 3.6 - 0.8 * k, cy = c.y + 3.43;
      const pos = new THREE.Vector3(c.x + n.x * d + n.z * 0.9, cy - 0.35, c.z + n.z * d - n.x * 0.9);
      return { pos, look: new THREE.Vector3(c.x, cy - 0.45, c.z), k: 3, snap }; // the dial above the captions
    }
    // the players waiting on the tee, from in front and to the side
    let cx = 0, cz = 0, n = 0; for (const p of C.P) if (p.golfer.root.visible) { cx += p.x; cz += p.z; n++; }
    cx /= n || 1; cz /= n || 1;
    const k = (t - pl) / (12 - pl), side = { x: -fw.z, z: fw.x }, gy = W.height(cx, cz);
    const pos = new THREE.Vector3(cx + fw.x * (9 - k) + side.x * 4, gy + 2.2, cz + fw.z * (9 - k) + side.z * 4);
    return { pos, look: new THREE.Vector3(cx, gy + 1.2, cz), k: 3, snap };
  }
  function flyCamera() {
    if (C.fly.open) return openingCamera();
    const W = C.world, f = C.fly, k = f.t / f.dur, e = k * k * (3 - 2 * k), s = e * W.L;
    const q = W.pointOn(Math.max(0, Math.min(W.L, s))), la = W.pointOn(Math.min(W.L, s + 110));
    const h = 34 - 14 * e, back = 60 - 30 * e;
    const pos = new THREE.Vector3(q.x - q.dx * back, 0, q.z - q.dz * back); pos.y = Math.max(W.height(pos.x, pos.z), W.height(q.x, q.z)) + h;
    const look = new THREE.Vector3(la.x, W.height(la.x, la.z), la.z);
    if (k > 0.85) look.lerp(new THREE.Vector3(W.cupX, W.height(W.cupX, W.cupZ), W.cupZ), (k - 0.85) / 0.15);
    return { pos, look, k: 3, snap: f.t === 0 };
  }

  function beginTurn(id) {
    const prev = C.prevTurn; C.cur = id; C.prevTurn = id;
    if (tourOn()) hideCaddyBubble(); // the caddy speaks when you step up to the ball (goToBall), not when the turn starts
    const p = curP(), W = C.world;
    // the others stand (or sit in their carts) where they are; online, my own golfer carries on as it was
    const me = ctlP();
    for (const q of C.P) if (q !== p && !(C.net && q === me) && (mine(q) || !q.net)) standGolfer(q);
    for (const q of C.P) q.beacon.visible = false;
    E.setActor(p.golfer, p.ball, p.handed, p.color, p.look.trail);
    UI.hideCarryCard(); E.aim.clearClubTracer(); E.aim.hide();
    if (!mine(p)) { // someone else's turn (online): I keep moving my own golfer; I just can't hit yet
      game.lie = p.hs.lie;
      if (game.state === 'aim' || game.state === 'address') E.exitAddress();
      const mode = rfOn() ? 'rangefinder' : me && me.inCart ? 'cart' : me && me.ride != null ? 'ride' : 'walk';
      if (mode !== 'rangefinder') setMyMode(mode);
      p.ball.setVisible(!p.hs.done && p.hs.teedOff); if (p.hs.teedOff && !p.hs.done) { const y = E.visualGround(p.hs.bx, p.hs.bz); p.ball.set(p.hs.bx, y, p.hs.bz, y); }
      UI.toast(`<b>${UI.esc(p.name)}</b> to play &middot; ${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin. <b>Y</b> to watch.`, 2600);
      E.refreshHUD(); renderPlayers();
      return;
    }
    C.watch = false;
    if (rfOn()) closeRangefinder();
    if (C.net && prev !== id) { // online: make it obvious that it's your turn now
      CU.showBanner(`<div class="bt">Your turn</div><div class="bs">${fmtDist(Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz), { round: true })} to the pin</div>`, 2400);
      SFX.playTurn();
    }
    if (p.ride != null && p.hs.teedOff && Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) > NEAR_BALL && !C.R.setup.autoTravel) {
      setMyMode('ride');
      UI.toast(`Your turn: you're riding in a cart. <b>E</b> to get out, <b>T</b> to go to your ball.`, 3600);
      E.refreshHUD(); renderPlayers(); return;
    }
    const pin = Math.hypot(W.cupX - p.hs.bx, W.cupZ - p.hs.bz);
    const who = C.P.length > 1 && !C.net ? `<b>${UI.esc(p.name)}</b> to play &middot; ` : ''; // online you get the "Your turn" banner instead
    const cap = t => (who ? t : t.charAt(0).toUpperCase() + t.slice(1));
    if (!p.hs.teedOff) {
      if (p.inCart) leaveCart(p);
      goToBall(p, true);
      const what = RS.isCtp(C.R) ? `ball ${Math.min(RS.ctpBalls(C.R), (p.hs.balls || []).length + 1)} of ${RS.ctpBalls(C.R)}` : 'tee shot';
      UI.toast(`${who}${cap(what)} &middot; ${fmtDist(pin, { round: true })} to the pin`, 2600);
    } else if (C.R.setup.autoTravel || Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz) < NEAR_BALL) {
      if (p.inCart) moveCartNear(p);
      goToBall(p);
      UI.toast(`${who}${ORD[Math.min(11, p.hs.strokes)]} shot &middot; ${fmtDist(pin, { round: true })} to the pin`, 2400);
    } else {
      setMyMode(p.inCart ? 'cart' : 'walk');
      C.camYaw = Math.atan2(p.hs.bx - p.x, -(p.hs.bz - p.z));
      UI.toast(`${who}${cap('your ball is')} <b>${fmtDist(Math.hypot(p.x - p.hs.bx, p.z - p.hs.bz), { round: true })}</b> away. Walk (W A S D)${noCarts() ? '' : ', drive your cart (<b>E</b>),'} or press <b>T</b> to go there.`, 4200);
    }
    if (prev !== id) save();
    E.refreshHUD(); renderPlayers();
  }

  // step up behind the ball (the behind view, ready to aim)
  function goToBall(p, isTee) {
    const W = C.world, hs = p.hs;
    if (p.inCart) leaveCart(p);
    if (p.ride != null) leaveRide(p);
    if (p.golfer.root.parent !== E.scene) E.scene.add(p.golfer.root);
    p.golfer.root.rotation.set(0, 0, 0);
    const dist = Math.hypot(W.cupX - hs.bx, W.cupZ - hs.bz);
    // aim at the flag; off the tee of a long hole, aim along the fairway instead
    let tx = W.cupX, tz = W.cupZ;
    if (isTee && W.par > 3) { const q = W.pointOn(Math.min(W.L - 20, Math.max(150, W.tees[C.R.setup.tee].s + 225))); tx = q.x; tz = q.z; }
    game.yaw = Math.atan2(tx - hs.bx, -(tz - hs.bz));
    game.lie = hs.lie;
    game.clubIdx = E.pickClub(dist, hs.lie);
    if (isTee && W.par > 3) game.clubIdx = 0;
    E.placeBall(hs.bx, hs.bz, hs.lie, { snap: true });
    p.x = hs.bx; p.z = hs.bz; // the player is at the ball now (saved, so a reload resumes here)
    save();
    C.view.props.hole.setPulled(hs.lie === 'green');
    p.beacon.visible = false;
    // Tour: your caddy's advice, now that you're at the ball (on the tee, that's as soon as your turn starts)
    if (tourOn() && mine(p) && myTurn()) { const id = p.id, key = `${C.H.holeIdx}:${C.H.turnNo}`; clearTimeout(C.caddyAskT); C.caddyAskT = setTimeout(() => { if (C.active && C.cur === id && C.H && `${C.H.holeIdx}:${C.H.turnNo}` === key && !E.swing.swinging && game.state !== 'flight') askCaddy(false); }, 700); }
    if (hs.lie === 'sand' && dist < 45 && !C.sandTip) { C.sandTip = true; UI.toast('Bunker shot: the sand takes the pace off, so <b>swing about twice as hard</b> as the distance looks.', 4200); }
    // Green reading (Options): off, with G (default), or automatic on the green
    if (settings.greenRead === 'off') C.slopeOn = false;
    updateSlope();
    E.refreshHUD();
  }

  // I hit the ball. The host applies the rules straight away; a guest sends the shot to the host
  // (and to everyone, who replay it). It counts once the host's state says so.
  // ---------- fast travel ----------
  function fastTravel() {
    const p = curP(); if (!p || p.hs.done) return;
    const f = $('fade'); f.classList.add('on');
    setTimeout(() => {
      if (p.inCart) { moveCartNear(p); }
      goToBall(p);
      f.classList.remove('on');
    }, 320);
  }

  // T while someone else is hitting: go and wait at a free spot near your ball (you can't hit yet).
  // Never onto anyone's ball or golfer, and never inside a cart.
  function travelNearBall(p) {
    if (!p || !p.hs || p.hs.done) return;
    const W = C.world, hs = p.hs, h = curP(), f = $('fade');
    const at = hs.teedOff ? { x: hs.bx, z: hs.bz } : teeWaitSpot(p.id);
    f.classList.add('on');
    setTimeout(() => {
      if (p.ride != null) leaveRide(p);
      const toCup = Math.atan2(W.cupX - at.x, -(W.cupZ - at.z));
      if (p.inCart) moveCartNear(p);
      else {
        const avoid = C.P.filter(q => q.hs && !q.hs.done).map(q => ({ x: q.hs.bx, z: q.hs.bz }));
        if (h) avoid.push({ x: h.golfer.root.position.x, z: h.golfer.root.position.z });
        const spot = hs.teedOff ? freeSpot(at.x, at.z, obstacles(p, false), { minR: 2.5, avoid, avoidR: 2, prefer: toCup + Math.PI * 0.75, ok: (x, z) => W.surf(x, z) !== 'water' })
          : at;
        p.x = spot.x; p.z = spot.z; p.heading = toCup; standGolfer(p); setMyMode('walk');
      }
      f.classList.remove('on');
      UI.toast(`Waiting by your ball for <b>${UI.esc(h ? h.name : '')}</b> to play`, 1800);
    }, 300);
  }
  // After hitting: off the tee, back to your waiting spot beside it; elsewhere, a step away from any
  // ball someone still has to play, so nobody stands on another player's spot.
  function stepAside(p) {
    const W = C.world, last = C.shots[C.shots.length - 1];
    if (last && last.res && last.res.lie === 'tee' && C.P.some(q => q !== p && q.hs && !q.hs.teedOff)) { const s2 = teeWaitSpot(p.id); p.x = s2.x; p.z = s2.z; return; }
    const balls = C.P.filter(q => q !== p && q.hs && !q.hs.done && q.hs.teedOff).map(q => ({ x: q.hs.bx, z: q.hs.bz }));
    if (balls.some(b => Math.hypot(b.x - p.x, b.z - p.z) < 2)) {
      const s2 = freeSpot(p.x, p.z, obstacles(p, false), { minR: 1.5, maxR: 6, avoid: balls, avoidR: 2.2, ok: (x, z) => W.surf(x, z) !== 'water' });
      p.x = s2.x; p.z = s2.z;
    }
  }
  // where a player waits at the start of a hole: in a group beside and behind the tee box
  // ---------- the watch camera (Y) ----------
  // Takes its target straight from the player being watched every frame (never from the shared
  // aim position or camera mode), so it can't get stuck on old values.
  const watched = () => (C.H && C.H.cur >= 0 ? C.P[C.H.cur] : curP());
  // is this screen showing their shot right now (in the air, or for 1.5 s after it stops)?
  function watchingShot() {
    const r = C.replay || C.lastReplay;
    return !!r && ((game.state === 'flight' && C.replay) || (game.state === 'rest' && game.restT < 1.5));
  }
  function watchCamera(dt) {
    const p = watched(), W = C.world; if (!p) return null;
    if (watchingShot()) { if (E.rig.mode !== 'flight') E.rig.setMode('flight'); return 'flight'; }
    const n = p.net;
    if (n && (n.st === 'aim' || n.st === 'address') && p.hs) {
      // at their ball: behind them and a little to the side, looking down their aim line
      const yaw = n.yaw || 0, f = { x: Math.sin(yaw), z: -Math.cos(yaw) }, r = { x: -f.z, z: f.x }, side = p.handed === 'left' ? -1 : 1;
      const bx = p.hs.bx, bz = p.hs.bz, by = W.height(bx, bz);
      const pos = new THREE.Vector3(bx - f.x * 3.4 - r.x * 1.3 * side, 0, bz - f.z * 3.4 - r.z * 1.3 * side);
      pos.y = Math.max(W.height(pos.x, pos.z) + 1.2, by + 1.7);
      const look = new THREE.Vector3(bx + f.x * 18, by + 0.6, bz + f.z * 18);
      return { pos, look, k: 3 };
    }
    // walking or driving: follow from behind
    const tx = p.inCart ? p.cart.x : p.x, tz = p.inCart ? p.cart.z : p.z, want = p.inCart ? p.cart.yaw : p.heading;
    if (C.watchYaw == null) C.watchYaw = want;
    let d = want - C.watchYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); C.watchYaw += d * Math.min(1, dt * 1.5);
    const keep = C.camYaw; C.camYaw = C.watchYaw;
    const fc = followCamera({ x: tx, y: W.height(tx, tz), z: tz }, p.inCart ? 7.5 : 5, p.inCart ? 1.8 : 1.3, 4);
    C.camYaw = keep;
    return fc;
  }
  // Y (or clicking their name): watch the player who is hitting, then Y again to come back
  function toggleWatch() {
    if (!C.net || myTurn()) return;
    const p = watched(); if (!p) return;
    C.watch = !C.watch; C.watchYaw = p.heading;
    UI.toast(C.watch ? `Watching <b>${UI.esc(p.name)}</b>. <b>Y</b> to come back.` : 'Back to your own golfer', 1600);
    E.refreshHints();
  }
  function focus() {
    const p = curP();
    if (!C.active || !p) return null;
    const me = ctlP() || p, mv = moveState();
    if (C.watch && C.net && !myTurn()) { const w = watched() || p; if (w.net && (w.net.st === 'aim' || w.net.st === 'address') && w.hs) return new THREE.Vector3(w.hs.bx, 0, w.hs.bz); return new THREE.Vector3(w.inCart ? w.cart.x : w.x, 0, w.inCart ? w.cart.z : w.z); }
    if (['flight', 'rest'].includes(game.state) && (!C.net || myTurn() || settings.watchShots)) return null; // the ball
    if (mv === 'walk' || mv === 'ride') return new THREE.Vector3(me.x, 0, me.z);
    if (mv === 'cart') return new THREE.Vector3(me.cart.x, 0, me.cart.z);
    if (game.state === 'flyover' && C.fly) { const q = C.world.pointOn(C.fly.t / C.fly.dur * C.world.L); return new THREE.Vector3(q.x, 0, q.z); }
    return null;
  }


  Object.assign(X, { prepSetup, roundExtras, start, resume, begin, teardownHole, quit, startHole, nearestIdx, startFlyover, endFlyover, startOpening, openingCamera,
    flyCamera, beginTurn, goToBall, fastTravel, travelNearBall, stepAside, watched, watchingShot, watchCamera, toggleWatch, focus });
}
