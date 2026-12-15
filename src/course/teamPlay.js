// course/teamPlay.js: team formats on the screen: the scramble pick (a panel with the team's balls), the team
// line in the info panel, "Pick up, partner has it" (best ball), team colours on name tags, and the online
// requests that go with them. The rules are in roundState.js and teams.js; the host decides.
import { fmtDist } from '../units.js';
import * as RS from './roundState.js';
import * as TM from './teams.js';
import * as UI from '../ui.js';
import { $ } from './playShared.js';

const LIE_NAMES = { tee: 'tee', fairway: 'fairway', fringe: 'fringe', green: 'green', rough: 'rough', sand: 'bunker', path: 'cart path', waste: 'sandy waste', dune: 'dune grass' };

export function installTeamPlay(X) {
  const { C, E, commit, isHost, send, myPlayer } = X;
  const teamsOn = () => !!(C.R && TM.isTeamFormat(C.R.setup));
  // the players this screen plays for (on one computer: everyone)
  const myIds = () => (C.net ? (myPlayer() ? [myPlayer().id] : []) : C.R.players.map((p, i) => i));

  // ---------- the scramble pick ----------
  let box = null;
  function pickBox() {
    if (box) return box;
    box = document.createElement('div'); box.id = 'pickBox'; box.className = 'hidden';
    document.body.appendChild(box);
    box.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || !C.H || !C.H.pick) return;
      if (b.dataset.pid != null) choose(+b.dataset.pid);
      else if (b.id === 'pkOk') confirm();
    });
    return box;
  }
  function showPick() {
    const H = C.H, P = H && H.pick, el = pickBox();
    if (!P || H.phase !== 'pick' || !teamsOn()) { el.classList.add('hidden'); el.dataset.key = ''; return; }
    const R = C.R, T = R.setup.teams[P.t], W = C.world, mine = myIds().filter(i => T.members.includes(i));
    const left = Math.max(0, Math.ceil((P.until - Date.now()) / 1000));
    // only the seconds change: update them, and keep the buttons (so a click never lands on a rebuilt one)
    const key = JSON.stringify([H.seq, P.choice, P.ok, P.t, P.opts.length]);
    if (key === el.dataset.key && !el.classList.contains('hidden')) { const sec = el.querySelector('.pkSec'); if (sec) sec.textContent = `${left} s`; return; }
    el.dataset.key = key;
    const used = (R.teamDrives && R.teamDrives[P.t]) || {}, min = TM.minDrives(R.setup, RS.baseHoleCount(R));
    const rows = P.opts.map(o => {
      const d = Math.hypot(o.x - W.cupX, o.z - W.cupZ), name = R.players[o.pid].name;
      const what = o.kind === 'water' ? 'water (+1)' : o.kind === 'ob' ? 'out of bounds (+1)' : o.kind === 'holed' ? 'holed!' : `${fmtDist(d, { round: true })} &middot; ${LIE_NAMES[o.lie] || o.lie}`;
      const blocked = P.tee && P.need.length && !P.need.includes(o.pid);
      return `<button type="button" class="pkOpt ${P.choice === o.pid ? 'on' : ''}" data-pid="${o.pid}" ${!mine.length || blocked ? 'disabled' : ''}>
        <span class="dot" style="background:${R.players[o.pid].color}"></span><b>${UI.esc(name)}</b><span>${what}</span>${P.suggest === o.pid ? '<em>suggested</em>' : ''}${P.tee && min ? `<small>drives ${used[o.pid] || 0}/${min}</small>` : ''}</button>`;
    }).join('');
    const okd = T.members.filter(pid => P.ok[pid]).map(pid => UI.esc(R.players[pid].name));
    el.innerHTML = `<div class="pkHead" style="border-color:${T.color}"><b>${UI.esc(T.name)}</b>: pick the ball to play <span class="small pkSec">${left} s</span></div>${rows}
      ${mine.length ? `<button type="button" class="primary" id="pkOk">Use this ball</button>` : `<p class="small">${UI.esc(T.name)} is choosing&hellip;</p>`}
      ${okd.length ? `<p class="small">Ready: ${okd.join(', ')}</p>` : ''}${P.need.length && P.tee ? `<p class="small">Minimum drives: ${P.need.map(pid => UI.esc(R.players[pid].name)).join(' and ')} still need${P.need.length > 1 ? '' : 's'} theirs.</p>` : ''}`;
    el.classList.remove('hidden');
    if (mine.length && document.pointerLockElement) document.exitPointerLock(); // the panel needs the mouse (the swing may still hold it)
  }
  setInterval(() => { if (C.active && C.H && C.H.phase === 'pick') showPick(); }, 1000);
  function choose(pid) {
    const H = C.H, me = myIds().find(i => C.R.setup.teams[H.pick.t].members.includes(i)); if (me == null) return;
    if (!isHost()) { send('req', { a: 'scramblePick', pid: me, choice: pid }); return; }
    if (RS.choosePick(H, C.R, me, pid)) commit(); else UI.toast('That ball can\'t be used: someone still needs their drives', 2200);
  }
  function confirm() {
    const H = C.H, members = C.R.setup.teams[H.pick.t].members, mine = myIds().filter(i => members.includes(i)); if (!mine.length) return;
    if (!isHost()) { send('req', { a: 'pickOk', pid: mine[0] }); return; }
    let ch = false; for (const pid of mine) if (H.pick && RS.confirmPick(H, C.R, C.world, pid, Date.now())) ch = true; // (one computer: everyone at once)
    if (ch) commit();
  }
  // the host: a guest's pick or "use this ball"
  function teamReq(m, now) {
    if (m.a === 'scramblePick') { if (RS.choosePick(C.H, C.R, m.pid, m.choice)) commit(); return true; }
    if (m.a === 'pickOk') { if (RS.confirmPick(C.H, C.R, C.world, m.pid, now)) commit(); return true; }
    if (m.a === 'pickUp') { if (RS.pickUpForPartner(C.H, C.R, C.world, m.pid, now)) commit(); return true; }
    return false;
  }

  // ---------- best ball: pick up when the partner has it ----------
  function pickUp() {
    const H = C.H; if (!H) return;
    const pid = C.net ? (myPlayer() ? myPlayer().id : -1) : H.cur; if (pid < 0) return;
    if (!RS.canPickUpForPartner(H, C.R, pid)) return;
    E.exitAddress();
    if (!isHost()) { send('req', { a: 'pickUp', pid }); return; }
    if (RS.pickUpForPartner(H, C.R, C.world, pid, Date.now())) commit();
  }

  // ---------- the info panel ----------
  // "Team Blue · Shot 3 · from Ethan's ball", "Team Red · Reed hits next", plus the pick-up button
  function teamInfo(p) {
    if (!teamsOn() || !C.H || !p) return '';
    const R = C.R, H = C.H, t = TM.teamOf(R.setup.teams, p.id); if (t < 0) return '';
    const T = R.setup.teams[t], st = H.teams && H.teams[t];
    let line = `<b style="color:${T.color}">${UI.esc(T.name)}</b>`;
    if (R.setup.format === 'scramble' && st) line += ` &middot; Shot ${(st.strokes || 0) + 1}${st.from != null ? ` &middot; from ${UI.esc(R.players[st.from].name)}'s ball` : ''}`;
    if (R.setup.format === 'alternate' && st && !p.hs.done) line += ` &middot; ${UI.esc(R.players[st.next].name)} hits next`;
    const me = C.net ? myPlayer() : p, can = me && RS.canPickUpForPartner(H, R, me.id);
    return `<div class="ipTeam">${line}</div>${can ? '<button type="button" class="secondary small" id="pickUpBtn">Pick up, partner has it</button>' : ''}`;
  }
  document.addEventListener('click', e => { if (e.target && e.target.id === 'pickUpBtn') pickUp(); });

  // name tags with a team colour band
  function teamTagColor(pid) { if (!teamsOn()) return null; const t = TM.teamOf(C.R.setup.teams, pid); return t >= 0 ? C.R.setup.teams[t].color : null; }

  Object.assign(X, { showPick, teamReq, teamInfo, teamTagColor, pickUp, teamsOn });
}
