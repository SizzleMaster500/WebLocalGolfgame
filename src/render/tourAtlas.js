// tourAtlas.js: one canvas texture for all the writing on a Tour Match Play hole: the marshals'
// "QUIET PLEASE" paddles, the sponsor boards (made-up sponsors), the leaderboards, the walking
// scoreboard's sign and the "FF TV" signs. Sharing it keeps the gallery to a few draw calls.
// The leaderboard and sign parts are redrawn when the match status changes.
import * as THREE from 'three';

const S = 1024;
// [x, y, w, h] in canvas pixels
export const RECTS = {
  white: [0, 0, 32, 32],
  quiet: [40, 0, 256, 128],
  fftv: [304, 0, 256, 128],
  leader: [0, 704, 1024, 160],
  sign: [0, 872, 512, 128],
  cup: [568, 0, 64, 64],
  dial: [0, 448, 256, 256], // the Alpine Clockworks clock face
};
// made-up sponsors: name, colours, small line
export const SPONSORS = [
  ['Alpine Clockworks', '#1d3557', '#f1faee', 'precision since forever'],
  ['Bergbank', '#2a9d8f', '#ffffff', 'banking at altitude'],
  ['Fondue Express', '#e9c46a', '#3d2b1f', 'melted to your door'],
  ['Summit Air', '#e63946', '#ffffff', 'fly higher'],
  ['Lakeside Mills', '#264653', '#e9f5db', 'flour & oats'],
  ['Fairway Friends', '#1f4e3d', '#ffffff', 'Match Play Championship'],
];
SPONSORS.forEach((s, i) => { RECTS['sp' + i] = [(i % 2) * 512, 136 + Math.floor(i / 2) * 104, 512, 96]; });

// texture coordinates of a rect: [u0, v0, u1, v1] (v from the bottom, as three.js flips canvases)
export function uvOf(name) { const [x, y, w, h] = RECTS[name]; return [x / S, 1 - (y + h) / S, (x + w) / S, 1 - y / S]; }

function fit(g, text, maxW, size, weight = 'bold') {
  let s = size; do { g.font = `${weight} ${s}px system-ui, sans-serif`; s -= 2; } while (g.measureText(text).width > maxW && s > 10);
}

// on the coast, three local-style boards (made up) take the place of three of the mountain ones
const COAST_SPONSORS = { 1: ['Turkuaz Bank', '#1aa39a', '#ffffff', 'banking by the sea'], 2: ['Antik Tea House', '#b4461e', '#fff3e0', 'çay since the old days'], 3: ['Sahil Airways', '#1d6fb8', '#ffffff', 'fly the coast'] };
export function createAtlas(theme) {
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // the paddle: red rim, white face, black writing, the same on both sides
  { const [x, y, w, h] = RECTS.quiet; g.fillStyle = '#c62828'; g.fillRect(x, y, w, h); g.fillStyle = '#fff'; g.fillRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#111'; fit(g, 'QUIET', w - 30, 54, '900'); g.fillText('QUIET', x + w / 2, y + h * 0.36); fit(g, 'PLEASE', w - 30, 40, '900'); g.fillText('PLEASE', x + w / 2, y + h * 0.72); }
  { const [x, y, w, h] = RECTS.fftv; g.fillStyle = '#10151c'; g.fillRect(x, y, w, h); g.fillStyle = '#f2c230'; fit(g, 'FF TV', w - 30, 80, '900'); g.fillText('FF TV', x + w / 2, y + h / 2 + 4); }
  { const [x, y, w, h] = RECTS.cup; const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(0.5, '#b9c2cc'); gr.addColorStop(1, '#eef1f4'); g.fillStyle = gr; g.fillRect(x, y, w, h); }
  // the clock face: white, plain bars (thick at 12, 3, 6 and 9), and the sponsor's name and a mountain-peak logo
  { const [x, y, w] = RECTS.dial, cx = x + w / 2, cy = y + w / 2, R = w / 2;
    g.fillStyle = '#ffffff'; g.fillRect(x, y, w, w);
    g.strokeStyle = '#111'; g.lineCap = 'butt';
    for (let k = 0; k < 60; k++) {
      const a = k / 60 * Math.PI * 2, big = k % 15 === 0, hour = k % 5 === 0, r0 = R * (big ? 0.72 : hour ? 0.78 : 0.88), r1 = R * 0.94;
      g.lineWidth = big ? 9 : hour ? 6 : 2;
      g.beginPath(); g.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); g.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1); g.stroke();
    }
    g.fillStyle = '#1d3557'; g.strokeStyle = '#1d3557'; g.lineWidth = 3; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(cx - 22, cy - 34); g.lineTo(cx - 6, cy - 54); g.lineTo(cx + 2, cy - 44); g.lineTo(cx + 9, cy - 52); g.lineTo(cx + 22, cy - 34); g.stroke(); // the peak
    fit(g, 'ALPINE CLOCKWORKS', R * 1.0, 15, '800'); g.fillText('ALPINE CLOCKWORKS', cx, cy - 20);
    fit(g, 'OFFICIAL TIMEKEEPER', R * 0.8, 9, '600'); g.fillText('OFFICIAL TIMEKEEPER', cx, cy + 40); }
  SPONSORS.map((s, i) => (theme === 'coastal' && COAST_SPONSORS[i]) || s).forEach(([name, bg, fg, sub], i) => {
    const [x, y, w, h] = RECTS['sp' + i];
    g.fillStyle = bg; g.fillRect(x, y, w, h); g.strokeStyle = fg; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
    g.fillStyle = fg; fit(g, name, w - 40, 46, '800'); g.fillText(name, x + w / 2, y + h * 0.42);
    fit(g, sub, w - 60, 18, '600'); g.fillText(sub.toUpperCase(), x + w / 2, y + h * 0.78);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  let lastBoard = '', lastSign = '';
  return {
    texture: tex, canvas: c,
    // the leaderboard: the event, the match line, and the holes played
    setBoard(title, line, sub) {
      const key = title + line + sub; if (key === lastBoard) return; lastBoard = key;
      const [x, y, w, h] = RECTS.leader;
      g.fillStyle = '#123524'; g.fillRect(x, y, w, h); g.fillStyle = '#f2c230'; g.fillRect(x, y, w, 34);
      g.fillStyle = '#123524'; fit(g, title, w - 40, 26, '800'); g.fillText(title, x + w / 2, y + 18);
      g.fillStyle = '#ffffff'; fit(g, line, w - 40, 66, '800'); g.fillText(line, x + w / 2, y + 80);
      g.fillStyle = '#cfe8d8'; fit(g, sub, w - 40, 28, '600'); g.fillText(sub, x + w / 2, y + 136);
      tex.needsUpdate = true;
    },
    // the walking scoreboard's sign ("ETHAN 2 UP")
    setSign(text) {
      if (text === lastSign) return; lastSign = text;
      const [x, y, w, h] = RECTS.sign;
      g.fillStyle = '#ffffff'; g.fillRect(x, y, w, h); g.fillStyle = '#1f4e3d'; g.fillRect(x + 6, y + 6, w - 12, h - 12);
      g.fillStyle = '#ffffff'; fit(g, text, w - 40, 64, '900'); g.fillText(text, x + w / 2, y + h / 2 + 3);
      tex.needsUpdate = true;
    },
    dispose() { tex.dispose(); },
  };
}
