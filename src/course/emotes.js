// course/emotes.js: emotes, the emote wheel and the name tags.
// Moved out of play.js as it was; play.js wires the parts together. Each part shares the round (C), the
// engine (E) and the other parts' functions through X.
import * as THREE from 'three';
import { settings } from '../settings.js';
import * as UI from '../ui.js';
import * as SFX from '../audio.js';
import { EMOTES, FINGER, TOUR_EMOTES } from './playShared.js';

export function installEmotes(X) {
  const { C, E, ctlP, game, isHost, mine, myPlayer, send, tourOn } = X;
  // (parts installed after this one: called through X)
  const rfOn = (...a) => X.rfOn(...a);
  // ---------- emotes and name tags ----------
  // the middle finger can be switched off; online the host's choice counts for everyone
  const cheeky = () => (C.net && !isHost() ? !(C.R && C.R.cheeky === false) : settings.cheekyEmotes !== false);
  function showEmote(pid, i) {
    const p = C.P[pid], e = EMOTES[i]; if (!p || !e || (i === FINGER && !cheeky())) return;
    const b = p.tag.querySelector('.nb'); b.textContent = e[1] ? `${e[0]} ${e[1]}` : e[0]; b.classList.add('on');
    clearTimeout(p.emoteT); p.emoteT = setTimeout(() => b.classList.remove('on'), 2600);
    p.emo = { i, t: 0, claps: 0 };
    const g = emoteGain(p);
    if (i === 4) SFX.playLaugh(g);
    if (i === 5) SFX.playCheer(g);
  }
  // sounds are quieter for golfers further from the camera
  function emoteGain(p) { const c = E.camera.position, r = p.golfer.root.position; return Math.max(0.12, 1 - Math.hypot(c.x - r.x, c.z - r.z) / 60); }
  function swingingNow(p) { return C.cur === p.id && game.state === 'address' && (mine(p) || !C.net) || (p.net && p.net.st === 'address' && !mine(p)); }
  function emote(i) {
    const p = myPlayer(); if (!p) return;
    if (tourOn() && !TOUR_EMOTES.includes(i)) { UI.toast('On tour: wave, thumbs up, clap and celebrate only', 1400); return; }
    if (i === FINGER && !cheeky()) { UI.toast('Cheeky emotes are off in this game', 1200); return; }
    if (swingingNow(p)) return;
    showEmote(p.id, i); send('emote', { pid: p.id, e: i }, true);
  }
  // an emote for any player (the host uses it for the automatic celebrate and facepalm)
  function emoteFor(p, i) { showEmote(p.id, i); send('emote', { pid: p.id, e: i }, true); }
  function emoteFrame(dt) {
    for (const q of C.P) {
      const m = q.emo; if (!m || q.rag) continue;
      const dur = EMOTES[m.i][3];
      if (swingingNow(q)) { q.emo = null; continue; }
      m.t += dt;
      const w = Math.min(1, m.t / 0.25, Math.max(0, (dur - m.t) / 0.3));
      q.golfer.applyEmote(m.i, m.t, w);
      if (m.i === 2) { const n = Math.floor((m.t - 0.2) / 0.32); if (n > m.claps && n <= 5) { m.claps = n; SFX.playClap(emoteGain(q)); } }
      // celebrate: a little hop (not in a cart, and not on top of a real jump)
      if (m.i === 5 && !q.inCart && q.ride == null && !q.jump && game.state !== 'address') {
        const r = q.golfer.root.position, u = (m.t - 0.3) / 0.45;
        r.y = E.visualGround(r.x, r.z) + (u > 0 && u < 1 ? Math.sin(Math.PI * u) * 0.22 : 0);
      }
      if (m.t >= dur) { q.emo = null; q.golfer.applyEmote(m.i, m.t, 0); }
    }
  }
  // golfers using a rangefinder hold it up to their eye (mine, and others' from their presence); fades in and out
  function rfPoseFrame(dt) {
    for (const q of C.P) {
      const on = !q.rag && (mine(q) ? q === ctlP() && rfOn() : !!(q.net && q.net.rf));
      q.rfW = Math.max(0, Math.min(1, (q.rfW || 0) + (on ? dt : -dt) * 3));
      // The rangefinder camera is first person, at my golfer's eye: hide my own golfer so the raised arms and the
      // device never sit in front of the lens (others still see me holding it up).
      const firstPerson = q === ctlP() && mine(q) && rfOn();
      if (firstPerson) { q.golfer.root.visible = false; q.rfHidden = true; }
      else if (q.rfHidden) { q.rfHidden = false; q.golfer.root.visible = !(C.R.players[q.id] && C.R.players[q.id].left); }
      if (q.rfW > 0 && !q.emo && !(q.drinkW > 0) && !q.rag) { q.rfT = (q.rfT || 0) + dt; q.golfer.applyEmote(9, q.rfT, q.rfW); }
      else if (q.rfW === 0 && q.golfer.rfDev.visible) q.golfer.applyEmote(-1, 0, 0);
    }
  }
  const wheel = document.createElement('div'); wheel.id = 'emoteWheel';
  wheel.innerHTML = EMOTES.map((e, i) => `<div class="ew" data-i="${i}" style="--a:${i * 45}deg"><b>${e[0]}</b><span>${i + 1} ${e[2]}</span></div>`).join('') + '<div class="ewMid">Emotes</div>';
  document.body.appendChild(wheel);
  function openWheel() {
    if (C.wheel) return;
    C.wheel = { x: 0, y: 0, sel: -1 };
    wheel.querySelectorAll('.ew').forEach(el => el.classList.toggle('off', +el.dataset.i === FINGER && !cheeky()));
    wheel.classList.add('on'); wheelSel();
  }
  function wheelSel() {
    const w = C.wheel, d = Math.hypot(w.x, w.y);
    w.sel = d < 28 ? -1 : ((Math.round(Math.atan2(w.x, -w.y) / (Math.PI / 4)) % 8) + 8) % 8;
    if (w.sel === FINGER && !cheeky()) w.sel = -1;
    wheel.querySelectorAll('.ew').forEach(el => el.classList.toggle('sel', +el.dataset.i === w.sel));
  }
  function closeWheel(play) {
    if (!C.wheel) return;
    const sel = C.wheel.sel; C.wheel = null; wheel.classList.remove('on');
    if (play && sel >= 0) emote(sel);
  }
  const headV = new THREE.Vector3();
  // Name tags: at most 20 times a second, and the page is only touched when a tag moves by a pixel
  // or more (changing the page is what costs time, not the maths).
  let tagT = 0;
  function updateTags() {
    const now = performance.now(); if (now - tagT < 50) return; tagT = now;
    const show = C.P.length > 1 || C.net, cam = E.camera, w = innerWidth, h = innerHeight;
    const hide = p => { if (p.tagShown !== false) { p.tag.style.display = 'none'; p.tagShown = false; } };
    for (const p of C.P) {
      if (!show || !p.golfer.root.visible || (C.R.players[p.id] && C.R.players[p.id].left)) { hide(p); continue; }
      p.golfer.head.getWorldPosition(headV); headV.y += 0.5;
      const d = cam.position.distanceTo(headV); headV.project(cam);
      if (headV.z > 1 || d > 260 || Math.abs(headV.x) > 1.1 || Math.abs(headV.y) > 1.1) { hide(p); continue; }
      const k = Math.max(0.6, Math.min(1, 14 / d)), x = Math.round((headV.x + 1) / 2 * w), y = Math.round((1 - headV.y) / 2 * h), kk = Math.round(k * 50);
      if (p.tagShown !== true) { p.tag.style.display = ''; p.tagShown = true; }
      if (x !== p.tagX || y !== p.tagY || kk !== p.tagK) { p.tagX = x; p.tagY = y; p.tagK = kk; p.tag.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%) scale(${kk / 50})`; }
      const turn = p.id === C.cur; if (turn !== p.tagTurn) { p.tagTurn = turn; p.tag.classList.toggle('turn', turn); }
    }
  }


  Object.assign(X, { cheeky, showEmote, emoteGain, swingingNow, emote, emoteFor, emoteFrame, rfPoseFrame, wheel, openWheel, wheelSel, closeWheel,
    headV, updateTags });
}
