// signFit.js: fitting sign text to its board (no three.js here, so the tests can use it in node).

// The largest font size up to want whose text, measured with measure(px), is no wider than maxW.
// Text width grows in step with the font size, so one scale and a few small steps are enough.
export function fitFontSize(want, maxW, measure) {
  let size = want, width = measure(size);
  if (width > maxW) size = Math.floor(want * maxW / width);
  while (size > 6 && measure(size) > maxW) size -= 1;
  return size;
}

// Every sign in the game: its lines and canvas size (see signTexture in textures.js)
export const SIGN_SPECS = [
  ...Array.from({ length: 18 }, (_, i) => ({ lines: [`HOLE ${i + 1}`, `PAR ${[3, 4, 5][i % 3]}`], w: 256, h: 256 })),
  { lines: ['FAIRWAY FRIENDS'], w: 512, h: 96 },
  ...Array.from({ length: 12 }, (_, i) => ({ lines: [String(i + 1)], w: 128, h: 96 })),
  ...[50, 100, 150, 200, 250, 300].map(v => ({ lines: [String(v), 'YDS'], w: 256, h: 160 })),
  ...[50, 100, 150, 200, 250, 300].map(v => ({ lines: [String(v), 'M'], w: 256, h: 160 })),
];
// the font size signTexture asks for before fitting
export const wantSize = (lines, i, h) => (i === 0 ? h * 0.62 / lines.length * (lines.length > 1 ? 1.25 : 1) : h * 0.22);
