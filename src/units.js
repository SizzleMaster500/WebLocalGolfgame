// units.js: show distances in yards or metres. Everything inside the game is in metres.
import { settings } from './settings.js';

export const M_TO_YD = 1.0936133;
export const unitLabel = () => (settings.units === 'metres' ? 'm' : 'yd');
export const toUnits = m => (settings.units === 'metres' ? m : m * M_TO_YD);
export const fromUnits = u => (settings.units === 'metres' ? u : u / M_TO_YD);

// "142 yd", or "4.2 m" with one decimal for short putts
export function fmtDist(m, opts = {}) {
  const v = toUnits(m);
  const txt = (v < 20 && !opts.round) ? v.toFixed(1) : String(Math.round(v));
  return opts.noUnit ? txt : `${txt} ${unitLabel()}`;
}
// a closest-to-the-pin distance: two decimals up close ("0.42 m"), one further away
export function fmtCtp(m) {
  if (m == null) return 'no score';
  const v = toUnits(m);
  return `${v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v)} ${unitLabel()}`;
}
// Short heights (ball peak) and green-reading distances
export function fmtShort(m) {
  if (settings.units === 'metres') return `${m.toFixed(m < 10 ? 1 : 0)} m`;
  const ft = m * 3.28084;
  return ft < 30 ? `${Math.round(ft)} ft` : `${Math.round(m * M_TO_YD)} yd`;
}
