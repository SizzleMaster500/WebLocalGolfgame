// lobby.js: the online screens. Host a game (choose the round, get a link to send), or join one
// from a link (enter your name and colour), then wait in the lobby until the host tees off.
import { settings, setSetting } from '../settings.js';
import { $, ov, esc, toast, SHIRT_COLORS } from '../ui.js';
import { Net, newRoomCode, joinLink, codeFromLink } from './net.js';
import { showCourseSetup } from '../course/ui.js';

const MAX_PLAYERS = 4;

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
const lobbyList = players => `<div class="lobbyList">${players.map((p, i) => `<div class="lp"><span class="pNum" style="background:${p.color}">${i + 1}</span><b>${esc(p.name)}</b>${i === 0 ? ' <span class="small">(host)</span>' : ''}<span class="small">${p.handed === 'left' ? 'left-handed' : ''}</span></div>`).join('')}${players.length < MAX_PLAYERS ? '<div class="lp empty">waiting for friends&hellip;</div>' : ''}</div>`;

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
      const players = [{ name: me.name, color: me.color, handed: me.handed, owner: net.id }];
      const render = () => {
        const link = joinLink(code);
        ov(`<h2>Your online game</h2>
        <p>Send this link to your friends (up to ${MAX_PLAYERS - 1}). They open it, type their name, and appear below.</p>
        <div class="linkBox"><input type="text" id="lLink" readonly value="${esc(link)}"><button class="primary" id="lCopy">Copy link</button></div>
        <p class="small">Game code: <b class="code">${code}</b></p>
        <h3>Players</h3>${lobbyList(players)}
        <p style="margin-top:16px;display:flex;gap:10px"><button class="primary" id="lStart">Tee off <span>&#x25B6;</span></button><button class="secondary" id="lCancel">Cancel</button></p>
        <p class="small">${players.length === 1 ? 'You can also start on your own; friends can only join before you tee off.' : ''}</p>`);
        $('lCopy').onclick = () => { const i = $('lLink'); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => toast('Link copied'), () => { document.execCommand && document.execCommand('copy'); toast('Link copied'); }); };
        $('lStart').onclick = () => { started = true; net.send('starting', {}); course.startOnline(Object.assign({}, setup, { players: players.slice() }), net); };
        $('lCancel').onclick = () => { net.send('cancel', {}); leave(); menu(); };
      };
      let started = false;
      net.on('hello', (m, from) => {
        if (started) { net.sendTo(from, 'full', { why: 'The round has already started.' }); return; }
        if (players.length >= MAX_PLAYERS) { net.sendTo(from, 'full', { why: 'That game is full.' }); return; }
        const name = String(m.name || 'Player').slice(0, 14);
        // everyone gets their own colour: if theirs is taken, the first free one
        let color = SHIRT_COLORS.includes(m.color) ? m.color : SHIRT_COLORS[players.length];
        if (players.some(p => p.color === color)) color = SHIRT_COLORS.find(c => !players.some(p => p.color === c));
        players.push({ name, color, handed: m.handed === 'left' ? 'left' : 'right', owner: from });
        toast(`<b>${esc(name)}</b> joined`); net.send('lobby', { players }); render();
      });
      net.on('peer-left', (m, from) => {
        if (started) return;
        const i = players.findIndex(p => p.owner === from); if (i > 0) { toast(`<b>${esc(players[i].name)}</b> left`); players.splice(i, 1); net.send('lobby', { players }); render(); }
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
    $('jJoin').onclick = async () => {
      if (me.name !== settings.name) setSetting('name', me.name);
      ov(`<h2>Joining&hellip;</h2><p>Connecting to the host.</p>`);
      net = new Net();
      try { await net.join(code); } catch (e) {
        ov(`<h2>Could not join</h2><p>${esc(e.message)}</p><p style="display:flex;gap:10px"><button class="primary" id="eRetry">Try again</button><button class="secondary" id="eBack">Back</button></p>`);
        $('eRetry').onclick = () => joinForm(code); $('eBack').onclick = () => { leave(); back(); }; return;
      }
      let players = [];
      const wait = () => {
        ov(`<h2>You're in!</h2><p>Waiting for the host to tee off&hellip;</p><h3>Players</h3>${lobbyList(players)}<p><button class="secondary" id="wLeave">Leave</button></p>`);
        $('wLeave').onclick = () => { leave(); back(); };
      };
      net.on('lobby', m => { players = m.players || []; if (!course.active) wait(); });
      net.on('full', m => { ov(`<h2>Can't join</h2><p>${esc(m.why || 'That game is full.')}</p><p><button class="secondary" id="eBack">Back</button></p>`); $('eBack').onclick = () => { leave(); back(); }; leave(); });
      net.on('cancel', () => { ov('<h2>The host cancelled the game</h2><p><button class="secondary" id="eBack">Back</button></p>'); $('eBack').onclick = () => { leave(); back(); }; leave(); });
      net.on('starting', () => ov('<h2>Teeing off&hellip;</h2>'));
      course.joinOnline(net, () => { leave(); back(); });
      net.send('hello', { name: me.name, color: me.color, handed: me.handed });
      wait();
    };
  }

  return {
    showMenu: () => { leave(); menu(); }, // a fresh start every time (after leaving a game too)
    // opened from a link with #join=CODE: go straight to the join form
    openFromLink() { const c = codeFromLink(); if (c) { joinForm(c); return true; } return false; },
  };
}
