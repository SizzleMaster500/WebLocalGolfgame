// course/tvTheme.js: the FF TV colours, in one place, and the text-on-background pairs they're used in
// (style.css has the same colours as CSS variables, --tv-*; a test checks they match and that every pair
// reads clearly: a contrast ratio of at least 4.5 to 1, the usual rule for normal-sized text).
export const TV_COLORS = {
  navy: '#0b1830',     // the panels
  navy2: '#14284d',    // panel tops, table headings, buttons
  row: '#0f2140',      // the scorecard's rows on the TV card
  btn: '#22406f',      // a secondary button on the TV card
  btnHover: '#2d528c',
  gold: '#f2c94c',     // the line, the logo, highlights
  white: '#ffffff',
  muted: '#c9d3e6',    // quieter text on navy
  good: '#7fe0a0',     // birdies on the dark card
  bad: '#ff9a8f',      // bogeys, and live scores on the dark card
  half: '#5b6472',     // a halved hole's dot
};

// [text, background, where]
export const TV_PAIRS = [
  ['white', 'navy', 'panels: names, lines'], ['gold', 'navy', 'panels: highlights'], ['muted', 'navy', 'panels: small print'],
  ['white', 'navy2', 'headings'], ['gold', 'navy2', 'heading highlights'], ['muted', 'navy2', 'small print on headings'],
  ['navy', 'gold', 'the logo, the result banner, the current hole, primary buttons'],
  ['white', 'row', 'scorecard rows'], ['muted', 'row', 'par, index and length rows'], ['gold', 'row', 'the match row'],
  ['good', 'row', 'birdies'], ['bad', 'row', 'bogeys and live scores'],
  ['white', 'btn', 'secondary buttons'], ['white', 'btnHover', 'secondary buttons (hover)'], ['white', 'half', 'a halved hole'],
];

// WCAG relative luminance and contrast ratio of two #rrggbb colours
export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// every pair below 4.5 to 1: [text, background, ratio, where] (empty when all read clearly)
export function weakPairs(colors = TV_COLORS, pairs = TV_PAIRS, min = 4.5) {
  return pairs.map(([t, b, w]) => [t, b, contrast(colors[t], colors[b]), w]).filter(p => p[2] < min);
}
