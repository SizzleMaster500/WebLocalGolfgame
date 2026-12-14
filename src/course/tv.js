// tv.js: the TV graphics of Tour Match Play, drawn over the game as HTML:
//  - the commentary box (a lower-third with the speaker's name), and the voice if it's switched on;
//  - the opening captions (event name, who's playing, the format, the weather);
//  - the big graphic when the match is won ("Reed wins 3 & 2").
import { settings } from '../settings.js';
import { SPEAKERS } from './commentary.js';
import { playMurmur } from '../audio.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createTV(parent = document.body) {
  const el = (cls) => { const d = document.createElement('div'); d.className = cls + ' hidden'; parent.appendChild(d); return d; };
  const box = el('tvBox'), cap = el('tvCap'), big = el('tvBig');
  let boxT = 0, capT = 0, talk = null; // talk: which commentator's line is in the box, and until when
  const show = (d, html, ms, t) => { d.innerHTML = html; d.classList.remove('hidden', 'out'); clearTimeout(t); return ms ? setTimeout(() => d.classList.add('out'), ms) : 0; };

  // the voice: two of the browser's English voices if it has two, else one voice at two pitches
  function speak(line) {
    if (!settings.commentaryVoice || !settings.sound || typeof speechSynthesis === 'undefined' || !line.speaker || !SPEAKERS.includes(line.speaker)) return;
    try {
      const i = SPEAKERS.indexOf(line.speaker), all = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
      const u = new SpeechSynthesisUtterance(line.text);
      if (all.length) u.voice = all[Math.min(i, all.length - 1)];
      u.pitch = i === 0 ? 0.85 : 1.15; u.rate = 1.03; u.volume = 0.9;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) { /* no voice: the text is enough */ }
  }
  return {
    // line: { speaker, text }; who: the label in the box (the speaker, or 'Your caddy')
    say(line, ms = 7000) {
      const caddy = !SPEAKERS.includes(line.speaker);
      boxT = show(box, `<div class="tvWho${caddy ? ' caddy' : ''}"><span class="tvLogo">FF TV</span>${esc(line.speaker)}</div><div class="tvLine">${esc(line.text)}</div>`, ms, boxT);
      talk = caddy ? null : { i: SPEAKERS.indexOf(line.speaker), until: ms ? performance.now() + ms : Infinity };
      if (!caddy) { if (settings.commentaryVoice && typeof speechSynthesis !== 'undefined') speak(line); else if (settings.commentaryMurmur !== false && settings.sound) playMurmur(SPEAKERS.indexOf(line.speaker), line.text); }
    },
    // the commentator (0 or 1) whose line is showing, or -1
    speaker() { return talk && performance.now() < talk.until ? talk.i : -1; },
    caption(top, main, ms = 3500) { capT = show(cap, `<div class="tvTop">${esc(top)}</div><div class="tvMain">${esc(main)}</div>`, ms, capT); },
    graphic(title, sub) { show(big, `<div class="tvLogo">FF TV</div><div class="tvBigT">${esc(title)}</div>${sub ? `<div class="tvBigS">${esc(sub)}</div>` : ''}`, 0, 0); },
    hideGraphic() { big.classList.add('hidden'); },
    hideBox() { box.classList.add('hidden'); talk = null; if (typeof speechSynthesis !== 'undefined') try { speechSynthesis.cancel(); } catch (e) { /* */ } },
    clear() {
      talk = null;
      for (const d of [box, cap, big]) d.classList.add('hidden');
      if (typeof speechSynthesis !== 'undefined') try { speechSynthesis.cancel(); } catch (e) { /* */ }
    },
  };
}
