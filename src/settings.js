// settings.js: options saved in the browser (localStorage).
const KEY = 'fairway-friends-settings-v2';

// Metres unless the browser is set to US English (golf in the US is played in yards).
export function localeUnits() {
  try {
    const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']);
    return String(langs[0] || '').toLowerCase() === 'en-us' ? 'yards' : 'metres';
  } catch (e) { return 'metres'; }
}

export const DEFAULTS = {
  units: localeUnits(),    // 'yards' or 'metres'
  unitsChosen: false,      // true once the player picks units; until then they follow the browser's language
  handed: 'right',         // 'right' or 'left'
  swingStyle: 'horizontal',// 'horizontal' or 'vertical'
  swingInput: 'live',      // 'live': the mouse moves the club at the ball; 'click': only while the button is held
  swingSens: 'medium',     // live club sensitivity: 'low' (more mouse travel), 'medium', 'high' (the first Part A feel)
  quality: 'auto',         // 'auto' (adjusts itself to keep the game smooth), 'low', 'medium', 'high'
  sound: true,
  crowdVolume: 100,        // Options → Sound: the crowd (murmur, applause, voices), 0-100 %
  ambienceVolume: 100,     // Options → Sound: the wind and the birds, 0-100 %
  wind: true,
  name: 'Player 1',
  color: '#e8412c',
  bag: null,               // array of club ids, null = default bag
  followBall: true,
  watchShots: true,
  greenRead: 'key',        // green reading (rolling balls): 'off', 'key' (press G), 'auto' (on the green)        // online: the camera follows other players' shots, then comes back to you
  showFps: false,
  look: null,              // your look from the Locker room (cosmetics.js ids); null = the defaults
  cheekyEmotes: true,
  cartKnock: true,
  controlHints: 'compact', // the control bar at the bottom: 'full' (everything), 'compact' (up to 5 for the moment), 'off' (H still lists them all)
  crowd: 'auto',            // Tour Match Play spectators: 'off', 'low' (~150), 'medium' (~400), 'high' (~800), 'auto'
  caddyAdvice: 'pro',       // Tour Match Play: your caddy's advice, 'off', 'basic' or 'pro' (the caddy walks with you either way)
  tvGraphics: 'on',        // Tour Match Play TV graphics: on; minimal (the score bug and the tracer); replays (only in replays and the opening)
  autoReplays: 'auto',      // replays of great shots by themselves: auto (on in Tour Match Play, off otherwise), great, off
  commentaryVoice: false,   // Tour Match Play: read the commentary aloud (the browser's own voices)
  tips: true, netScores: true,               // beginner tips: a short tip the first time something happens (a bunker, the green, water...), in your first 3 rounds
  drunkFx: 'on',            // drunk screen effects: 'on', 'subtle', 'off' (off keeps the tint but no wobble or sway)         // carts knock golfers over (online, the host's choice counts)      // the middle-finger emote (online, the host's choice counts)
};

export const settings = Object.assign({}, DEFAULTS, load());
if (!settings.unitsChosen) settings.units = localeUnits();
if (typeof settings.caddyAdvice === 'boolean') settings.caddyAdvice = settings.caddyAdvice ? 'pro' : 'off'; // (it was On/Off)

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; }
}
export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* private mode: ignore */ }
}

const listeners = [];
export function onSettingsChange(fn) { listeners.push(fn); }
export function setSetting(k, v) {
  if (k === 'units') settings.unitsChosen = true;
  if (settings[k] === v) { if (k === 'units') saveSettings(); return; }
  settings[k] = v; saveSettings();
  for (const fn of listeners) fn(k, v);
}
