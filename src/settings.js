// settings.js: options saved in the browser (localStorage).
const KEY = 'fairway-friends-settings-v2';

export const DEFAULTS = {
  units: 'yards',          // 'yards' or 'metres'
  handed: 'right',         // 'right' or 'left'
  swingStyle: 'horizontal',// 'horizontal' or 'vertical'
  quality: 'medium',       // 'low', 'medium', 'high'
  sound: true,
  wind: true,
  name: 'Player 1',
  color: '#e8412c',
  bag: null,               // array of club ids, null = default bag
  followBall: true,
  showFps: false,
};

export const settings = Object.assign({}, DEFAULTS, load());

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
}
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* private mode: ignore */ }
}

const listeners = [];
export function onSettingsChange(fn) { listeners.push(fn); }
export function setSetting(k, v) {
  if (settings[k] === v) return;
  settings[k] = v; saveSettings();
  for (const fn of listeners) fn(k, v);
}
