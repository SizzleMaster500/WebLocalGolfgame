// lobby.js: the online screens. Host a game (choose the round, get a link to send), or join one
// from a link (enter your name and colour), then wait in the lobby until the host tees off.
import * as TM from '../course/teams.js';
import * as PR from '../profiles.js';
import * as TS from '../course/tourStats.js';
import { settings, setSetting } from '../settings.js';
import { $, ov, esc, toast, SHIRT_COLORS, PLAYER_COLORS } from '../ui.js';
import { Net, newRoomCode, joinLink, codeFromLink } from './net.js';
import { showCourseSetup } from '../course/ui.js';
import { sanitizeLook } from '../cosmetics.js';
import { BASICS, basicsSeen, saveBasicsSeen } from '../tutorial.js';

export const MAX_PLAYERS = 6; // online; on one computer it's LOCAL_MAX_PLAYERS (course/ui.js)

// Each guest gets a token for a game (saved in this browser under the game code). Joining the same
// game again with it gives you your old place back: name, colour, scores and ball.
const TOKEN_KEY = code => `ffgolf-token-${code}`;
export function savedToken(code) { try { return localStorage.getItem(TOKEN_KEY(code)); } catch (e) { return null; } }
function tokenFor(code) {
  let t = savedToken(code);
  if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); try { localStorage.setItem(TOKEN_KEY(code), t); } catch (e) { /* private mode */ } }
  return t;
}

function seg(id, value, options) {
  return `<span class="seg" id="${id}">${options.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(value) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</span>`;
}
function bindSeg(id, fn) {
  const el = $(id); if (!el) return;
  el.querySelectorAll('button').forEach(b => b.onclick = () => { el.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); fn(b.dataset.v); });
}
function playerForm(me) {
  return `<label><span>Your name</span><input type="text" id="jName" maxlength="14" value="${esc(me.name)}"></label>
  <label><span>Colour</span><span class="swatches" id="jColors">${SHIRT_COLORS.map(c => `<button type="button" class="swatch ${c === me.color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="colour"></button>`).join('')}</span></label>
  <label><span>Plays</span>${seg('jHand', me.handed, [['right', 'Right-handed'], ['left', 'Left-handed']])}</label>`;
}
function bindPlayerForm(me) {
  $('jName').oninput = e => { me.name = e.target.value.trim().slice(0, 14) || 'Player'; };
  $('jColors').querySelectorAll('.swatch').forEach(b => b.onclick = () => { $('jColors').querySelectorAll('.swatch').forEach(x => x.classList.remove('on')); b.classList.add('on'); me.color = b.dataset.c; });
  bindSeg('jHand', v => { me.handed = v; });
}
const strip = p => Object.assign({}, p, { token: undefined }); // tokens stay with the host
const lobbyList = (players, chip = () => '') => `<div class="lobbyList">${players.map((p, i) => `<div class="lp"><span class="pNum" style="background:${p.color}">${i + 1}</span><b>${esc(p.name)}</b>${i === 0 ? ' <span class="small">(host)</span>' : ''}<span class="small">${p.handed === 'left' ? 'left-handed' : ''}</span>${chip(i)}</div>`).join('')}${players.length < MAX_PLAYERS ? '<div class="lp empty">waiting for friends&hellip;</div>' : ''}</div>`;

// course: the round controller (course/play.js); back: return to the title screen
export function createLobby(course, back) {
  let net = null;
  const leave = () => { if (net) net.close(); net = null; if (location.hash.startsWith('#join')) history.replaceState(null, '', location.pathname); };

  function menu() {
    ov(`<h2>Play online</h2>
    <p>Play a round with friends on their own computers. One of you hosts and sends the others a link.</p>
    <div class="menu">
      <button class="primary" id="oHost">Host a game <span>&#x25B6;</span></button>
      <button class="secondary" id="oJoin">Join with a code</button>
      <button class="secondary" id="oBack">Back</button>
    </div>
    <p class="small" style="margin-top:14px">Online play connects your browsers directly. On some strict networks (some offices and schools) that isn't allowed; at home it normally just works.</p>`);
    $('oHost').onclick = hostSetup; $('oBack').onclick = () => { leave(); back(); };
    $('oJoin').onclick = () => {
      ov(`<h2>Join a game</h2><label><span>Game code</span><input type="text" id="jCode" maxlength="8" placeholder="e.g. K7QXP" style="text-transform:uppercase"></label>
      <p style="display:flex;gap:10px;margin-top:14px"><button class="primary" id="jGo">Next</button><button class="secondary" id="jBack">Back</button></p>`);
      $('jGo').onclick = () => { const c = $('jCode').value.trim().toUpperCase(); if (c.length >= 4) joinForm(c); else toast('Type the code from the link'); };
      $('jBack').onclick = menu;
    };
  }

  // ---- hosting ----
  function hostSetup() {
    showCourseSetup(async setup => {
      const me = setup.players[0];
      ov('<h2>Creating the game&hellip;</h2><p>Getting a link for your friends.</p>');
      net = new Net();
      let code = newRoomCode();
      try { await net.host(code); } catch (e) {
        try { code = newRoomCode(); net.close(); net = new Net(); await net.host(code); } catch (e2) { ov(`<h2>Could not start an online game</h2><p>${esc(e2.message)}</p><p><button class="secondary" id="eBack">Back</button></p>`); $('eBack').onclick = menu; return; }
      }
      const tour = setup.mode === 'tour';
      const players = [{ name: me.name, color: me.color, handed: me.handed, owner: net.id, look: me.look || settings.look, index: PR.indexFor(me.name), tour: TS.summary(PR.tourMatches(), me.name) }];
      // team formats: the host puts the players in teams here, once they've joined (4: 2 v 2; 6: 3 v 3 or three teams of 2)
      const teamsOn = TM.isTeamFormat(setup); let assign = [], shape = 0;
      const shapes = () => TM.teamShapes(players.length), nTeams = () => (shapes()[shape] || shapes()[0] || { teams: 2 }).teams;
      const fixAssign = () => { const n = nTeams(); for (let i = 0; i < players.length; i++) if (assign[i] == null || assign[i] >= n) assign[i] = i % n; assign.length = players.length; };
      const teamsOk = () => { fixAssign(); return !teamsOn || TM.teamsValid(TM.makeTeams(assign, nTeams()), players.length); };
      const chip = i => (teamsOn && shapes().length ? `<button type="button" class="teamChip" data-i="${i}" style="background:${TM.TEAM_COLORS[assign[i]].color}">${TM.TEAM_COLORS[assign[i]].name}</button>` : '');
      const render = () => {
        fixAssign();
        const link = joinLink(code);
        ov(`<h2>Your online game</h2>
        <p>Send this link to your friends (up to ${MAX_PLAYERS - 1}). They open it, type their name, and appear below.</p>
        <div class="linkBox"><input type="text" id="lLink" readonly value="${esc(link)}"><button class="primary" id="lCopy">Copy link</button></div>
        <p class="small">Game code: <b class="code">${code}</b></p>
        <h3>Players</h3>${lobbyList(players, chip)}
        ${teamsOn ? `<p class="small"><b>${TM.FORMATS[setup.format].name}</b> in teams: ${shapes().length ? `${shapes().length > 1 ? shapes().map((sh, k) => `<button type="button" class="secondary small lShape ${k === shape ? 'on' : ''}" data-k="${k}">${sh.label}</button>`).join(' ') : shapes()[0].label}. Click a player's team to change it, or <button type="button" class="secondary small" id="lRand">Random teams</button>` : `teams need <b>4 or 6 players</b> (${players.length} now).`}${!teamsOk() && shapes().length ? ' <b style="color:#b3261e">The teams must be the same size.</b>' : ''}</p>` : ''}
        <p style="margin-top:16px;display:flex;gap:10px"><button class="primary" id="lStart" ${(tour && (players.length < 2 || players.length > 5)) || (teamsOn && !teamsOk()) ? 'disabled' : ''}>Tee off <span>&#x25B6;</span></button><button class="secondary" id="lCancel">Cancel</button></p>
        <p class="small">${tour ? (players.length < 2 ? '<b>Tour Match Play</b> is for 2 to 5 players: waiting for a friend to join.' : '<b>Tour Match Play</b>: ' + (players.length === 2 ? 'you against ' + esc(players[1].name) : players.length + ' players, the outright lowest score wins each hole') + ', from the championship tees.') : players.length === 1 ? 'You can also start on your own; friends can only join before you tee off.' : ''}</p>`);
        $('lCopy').onclick = () => { const i = $('lLink'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('Link copied'), () => { document.execCommand && document.execCommand('copy'); toast('Link copied'); }); };
        document.querySelectorAll('.lobbyList .teamChip').forEach(b => b.onclick = () => { const i = +b.dataset.i; assign[i] = (assign[i] + 1) % nTeams(); render(); });
        document.querySelectorAll('.lShape').forEach(b => b.onclick = () => { shape = +b.dataset.k; assign = []; render(); });
        if ($('lRand')) $('lRand').onclick = () => { assign = TM.randomAssign(players.length, nTeams()); render(); };
        $('lStart').onclick = () => { if (tour && (players.length < 2 || players.length > 5)) return; if (teamsOn && !teamsOk()) return; started = true; net.send('starting', {}); course.startOnline(Object.assign({}, setup, { players: players.slice(), teams: teamsOn ? TM.makeTeams(assign, nTeams()) : null }), net); };
        $('lCancel').onclick = () => { net.send('cancel', {}); leave(); menu(); };
      };
      let started = false;
      net.on('hello', (m, from) => {
        if (started) return; // once the round is on, the round itself answers (a returning player gets their place back)
        if (players.length >= (tour ? Math.min(5, MAX_PLAYERS) : MAX_PLAYERS) && !(m.token && players.some(p => p.token === m.token))) { net.sendTo(from, 'full', { why: tour ? 'That match already has five players.' : 'That game is full.' }); return; }
        const name = String(m.name || 'Player').slice(0, 14);
        // everyone gets their own colour: if theirs is taken, the first free one
        let color = SHIRT_COLORS.includes(m.color) ? m.color : PLAYER_COLORS[players.length];
        if (players.some(p => p.color === color)) color = PLAYER_COLORS.concat(SHIRT_COLORS).find(c => !players.some(p => p.color === c));
        const back = m.token && players.find(p => p.token === m.token);
        if (back) { back.owner = from; net.send('lobby', { players: players.map(strip) }); render(); return; } // the same guest again (a refresh)
        players.push({ name, color, handed: m.handed === 'left' ? 'left' : 'right', owner: from, token: m.token ? String(m.token).slice(0, 40) : null, look: sanitizeLook(m.look),
          index: Number.isFinite(m.index) ? Math.max(-10, Math.min(54, m.index)) : null, tour: m.tour && typeof m.tour === 'object' ? { w: +m.tour.w || 0, l: +m.tour.l || 0, h: +m.tour.h || 0, oom: +m.tour.oom || null, pts: +m.tour.pts || 0, sdW: +m.tour.sdW || 0, sdL: +m.tour.sdL || 0, cb: +m.tour.cb || 0 } : null }); // (their handicap and Tour record, from their own computer)
        toast(`<b>${esc(name)}</b> joined`); net.send('lobby', { players: players.map(strip) }); render();
      });
      net.on('peer-left', (m, from) => {
        if (started) return;
        const i = players.findIndex(p => p.owner === from); if (i > 0) { const left = players[i]; setTimeout(() => { if (left.owner !== from || started) return; const j = players.indexOf(left); if (j > 0) { toast(`<b>${esc(left.name)}</b> left`); players.splice(j, 1); net.send('lobby', { players: players.map(strip) }); render(); } }, 4000); } // a refresh comes back within a moment
      });
      render();
    }, menu, { online: true });
  }

  // ---- joining ----
  function joinForm(code) {
    const me = { name: settings.name, color: settings.color, handed: settings.handed };
    ov(`<h2>Join ${esc(code)}</h2><p>You're joining a friend's game of golf.</p>${playerForm(me)}
    <p style="display:flex;gap:10px;margin-top:14px"><button class="primary" id="jJoin">Join <span>&#x25B6;</span></button><button class="secondary" id="jBack">Back</button></p>`);
    bindPlayerForm(me);
    $('jBack').onclick = () => { leave(); back(); };
    $('jJoin').onclick = () => { if (me.name !== settings.name) setSetting('name', me.name); join(code, me); };
  }
  async function join(code, me) {
    {
      ov(`<h2>Joining&hellip;</h2><p>Connecting to the host.</p>`);
      net = new Net();
      try { await net.join(code); } catch (e) {
        ov(`<h2>Could not join</h2><p>${esc(e.message)}</p><p style="display:flex;gap:10px"><button class="primary" id="eRetry">Try again</button><button class="secondary" id="eBack">Back</button></p>`);
        $('eRetry').onclick = () => joinForm(code); $('eBack').onclick = () => { leave(); back(); }; return;
      }
      let players = [];
      // the first time you join a friend's game: Quick basics (60 s), five cards to read while you wait
      // (skip them any time; they never hold anything up: the host tees off whenever they like)
      let card = basicsSeen() ? -1 : 0;
      const basicsHTML = () => {
        if (card < 0) return '';
        const b = BASICS[card];
        return `<div class="basics"><div class="bAnim ${b.anim}">${b.anim === 'keys' ? '<i style="left:8px;top:24px">F</i><i style="left:36px;top:24px;animation-delay:.3s">T</i><i style="left:64px;top:24px;animation-delay:.6s">H</i>' : '<i></i>'}</div>
          <h3>Quick basics (60 s) &middot; ${esc(b.title)}</h3><p>${b.text}</p>
          <div class="bNav"><button class="primary small" id="bNext">${card < BASICS.length - 1 ? 'Next <span>&#x25B6;</span>' : 'Got it'}</button><button class="secondary small" id="bSkip">Skip</button><span class="small">${card + 1} / ${BASICS.length}</span></div></div>`;
      };
      const wait = () => {
        ov(`<h2>You're in!</h2><p>Waiting for the host to tee off&hellip;</p>${basicsHTML()}<h3>Players</h3>${lobbyList(players)}<p><button class="secondary" id="wLeave">Leave</button></p>`);
        $('wLeave').onclick = () => { leave(); back(); };
        if ($('bNext')) $('bNext').onclick = () => { card++; if (card >= BASICS.length) { card = -1; saveBasicsSeen(); } wait(); };
        if ($('bSkip')) $('bSkip').onclick = () => { card = -1; saveBasicsSeen(); wait(); };
      };
      net.on('lobby', m => { players = m.players || []; if (!course.active) wait(); });
      net.on('full', m => { ov(`<h2>Can't join</h2><p>${esc(m.why || 'That game is full.')}</p><p><button class="secondary" id="eBack">Back</button></p>`); $('eBack').onclick = () => { leave(); back(); }; leave(); });
      net.on('cancel', () => { ov('<h2>The host cancelled the game</h2><p><button class="secondary" id="eBack">Back</button></p>'); $('eBack').onclick = () => { leave(); back(); }; leave(); });
      net.on('starting', () => ov('<h2>Teeing off&hellip;</h2>'));
      course.joinOnline(net, () => { leave(); back(); }, () => net.send('hello', hello));
      const hello = { name: me.name, color: me.color, handed: me.handed, token: tokenFor(code), look: settings.look, index: PR.indexFor(me.name), tour: TS.summary(PR.tourMatches(), me.name) }; // (handicap and Tour record from this computer)
      net.send('hello', hello);
      wait();
    }
  }

  return {
    showMenu: () => { leave(); menu(); }, // a fresh start every time (after leaving a game too)
    // opened from a link with #join=CODE: go straight to the join form
    // (with a saved token for that game, this is a player coming back: straight in, no form)
    openFromLink() {
      const c = codeFromLink(); if (!c) return false;
      if (savedToken(c)) join(c, { name: settings.name, color: settings.color, handed: settings.handed }); else joinForm(c);
      return true;
    },
    // the host's page was closed or refreshed: get the same game code back and carry on
    async resumeHost(saved) {
      const code = saved.code;
      ov(`<h2>Getting game ${esc(code)} back&hellip;</h2><p id="rhNote">Connecting.</p><p><button class="secondary" id="rhBack">Back</button></p>`);
      let cancelled = false; $('rhBack').onclick = () => { cancelled = true; leave(); back(); };
      net = new Net();
      try { await net.hostAgain(code, n => { const el = $('rhNote'); if (el && n > 1) el.textContent = `The game code is still taken by your old window. Trying again (${n})...`; }); }
      catch (e) { if (cancelled) return; ov(`<h2>Could not get the game back</h2><p>${esc(e.message)}</p><p><button class="secondary" id="eBack">Back</button></p>`); $('eBack').onclick = () => { leave(); back(); }; return; }
      if (cancelled) { leave(); return; }
      course.resumeHosting(saved, net);
    },
  };
}
