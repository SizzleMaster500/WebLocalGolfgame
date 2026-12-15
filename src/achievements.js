// achievements.js: about 35 achievements, checked from real play only (the recorded rounds and shots, the
// Tour matches, the range), never from replays or the tutorial (except Rookie). Many unlock a new item in
// the Locker room; everything that was unlocked before stays unlocked. Plain functions plus a small save
// per profile (ff-ach-v1:<id>), so the checks can be tested in Node.
import { tourRecord } from './course/tourStats.js';

// group, id, name, how to get it, icon (a key into ICONS), the Locker room item it unlocks ('list:id'), secret
export const ACHIEVEMENTS = [
  { g: 'First steps', id: 'rookie', name: 'Rookie', desc: 'Finish the tutorial.', icon: 'cap' },
  { g: 'First steps', id: 'firstRound', name: 'First Round', desc: 'Finish a round of 9 or 18 holes.', icon: 'flag' },
  { g: 'First steps', id: 'firstBirdie', name: 'First Birdie', desc: 'Make a birdie.', icon: 'bird' },
  { g: 'First steps', id: 'par5Reg', name: 'In Regulation', desc: 'Hit a par 5 green in regulation (in 3 or fewer).', icon: 'green' },
  { g: 'First steps', id: 'rangeRat', name: 'Range Rat', desc: 'Hit 100 balls on the driving range.', icon: 'basket', unlock: 'cartColors:gold' },
  { g: 'Scoring', id: 'eagle', name: 'Eagle', desc: 'Two under par on a hole.', icon: 'eagle', unlock: 'trails:gold' },
  { g: 'Scoring', id: 'albatross', name: 'Albatross', desc: 'Three under par on a hole.', icon: 'eagle', unlock: 'balls:pearl', secret: true },
  { g: 'Scoring', id: 'holeInOne', name: 'Hole-in-One', desc: 'Hole a tee shot.', icon: 'ace', unlock: 'balls:gold' },
  { g: 'Scoring', id: 'break90', name: 'Break 90', desc: 'Go round 18 holes in 89 or fewer.', icon: 'card', unlock: 'capLogos:crest' },
  { g: 'Scoring', id: 'break80', name: 'Break 80', desc: 'Go round 18 holes in 79 or fewer.', icon: 'card', unlock: 'bagColors:gold' },
  { g: 'Scoring', id: 'break70', name: 'Break 70', desc: 'Go round 18 holes in 69 or fewer.', icon: 'card', unlock: 'bagPatterns:tour' },
  { g: 'Scoring', id: 'bogeyFree', name: 'Bogey-Free', desc: 'A round of 9 or more holes with nothing worse than par.', icon: 'shield' },
  { g: 'Scoring', id: 'threeBirdies', name: 'Three in a Row', desc: 'Three birdies (or better) in a row.', icon: 'bird' },
  { g: 'Skill', id: 'longBall', name: 'Long Ball', desc: 'A drive of 280 m or more.', icon: 'driver', unlock: 'balls:midnight' },
  { g: 'Skill', id: 'dartThrower', name: 'Dart Thrower', desc: 'An approach from over 140 m that stops within 1 m.', icon: 'target' },
  { g: 'Skill', id: 'spinDoctor', name: 'Spin Doctor', desc: 'A ball that spins back 4 m or more.', icon: 'spin' },
  { g: 'Skill', id: 'chipIn', name: 'Chip-In', desc: 'Hole a shot from off the green (not a putt).', icon: 'chip' },
  { g: 'Skill', id: 'longPutt', name: 'Long Putt', desc: 'Hole a putt from 15 m or more.', icon: 'putt', unlock: 'finishes:champion' },
  { g: 'Skill', id: 'sandy', name: 'Sandy', desc: 'Up and down from a greenside bunker.', icon: 'sand' },
  { g: 'Skill', id: 'fairwayFinder', name: 'Fairway Finder', desc: 'Hit every fairway in a round (at least 5 drives).', icon: 'fairway' },
  { g: 'Courses', id: 'everyCourse', name: 'Course Collector', desc: 'Finish a round on every course.', icon: 'map' },
  { g: 'Courses', id: 'tamedPlateau', name: 'Tamed Le Plateau', desc: 'Par or better over nine holes of Le Plateau.', icon: 'mountain' },
  { g: 'Courses', id: 'shortNineAce', name: 'Short Nine Ace', desc: 'A hole-in-one on the Short Nine.', icon: 'ace' },
  { g: 'Courses', id: 'closestEver', name: 'Closest Ever', desc: 'Closest to the pin within 30 cm.', icon: 'target' },
  { g: 'With friends', id: 'scrambleWin', name: 'Team Player', desc: 'Win a scramble.', icon: 'team' },
  { g: 'With friends', id: 'skinsKing', name: 'Skins King', desc: 'Win 5 or more skins in a round.', icon: 'crown' },
  { g: 'With friends', id: 'tourChampion', name: 'Tour Champion', desc: 'Win a Tour Match Play match.', icon: 'trophy', unlock: 'shirtPatterns:blazer' },
  { g: 'With friends', id: 'hatTrick', name: 'Hat-Trick', desc: 'Win three Tour titles.', icon: 'trophy' },
  { g: 'With friends', id: 'comebackKid', name: 'Comeback Kid', desc: 'Win a Tour match after being 3 down.', icon: 'comeback' },
  { g: 'With friends', id: 'suddenDeath', name: 'Nerves of Steel', desc: 'Win a Tour match in sudden death.', icon: 'clock' },
  { g: 'With friends', id: 'rivalry', name: 'Rivalry', desc: 'Play 10 rounds against the same friend.', icon: 'vs' },
  { g: 'Just for fun', id: 'partyGolfer', name: 'Party Golfer', desc: '3 or more beers in a round, and still better than a bogey a hole.', icon: 'beer', secret: true },
  { g: 'Just for fun', id: 'bowling', name: 'Bowling', desc: 'Knock over a friend with a cart.', icon: 'cart', secret: true },
  { g: 'Just for fun', id: 'fore', name: 'Fore!', desc: 'Hit someone in the gallery.', icon: 'fore', secret: true },
  { g: 'Just for fun', id: 'luckyBounce', name: 'Lucky Bounce', desc: 'A ball off a tree that finishes on the green.', icon: 'tree' },
  { g: 'Just for fun', id: 'charged', name: 'Charged', desc: 'Five charged VOLT shots in one round.', icon: 'bolt' },
];
export const byId = id => ACHIEVEMENTS.find(a => a.id === id);
// which achievement unlocks a Locker room item ('list:id'), or null (not an item to earn)
export const unlockFor = item => (ACHIEVEMENTS.find(a => a.unlock === item) || null);

// ---------- checks ----------
const holes = r => (r.holeList || []).filter(h => h.strokes != null).sort((a, b) => a.hi - b.hi);
// From one round (a record from stats.js, while it's played or once finished) and its shots. extra: what
// the round alone doesn't say { skins (won), teamWon, ranOver, gallery, chargedShots }
export function fromRound(r, shots = [], extra = {}) {
  const out = new Set(), hs = holes(r);
  const fin = !!r.complete, solo = !r.format || r.format === 'individual';
  if (fin && (r.holes === 9 || r.holes === 18)) out.add('firstRound');
  for (const h of hs) {
    if (h.picked) continue;
    const d = h.strokes - h.par;
    if (d === -1) out.add('firstBirdie');
    if (d === -2 && h.strokes > 1) out.add('eagle');
    if (d <= -3 && h.strokes > 1) out.add('albatross');
    if (h.strokes === 1 && solo) { out.add('holeInOne'); if (r.course === 'sn') out.add('shortNineAce'); }
    if (h.par === 5 && h.gir && solo) out.add('par5Reg');
    if (h.sand === true && solo) out.add('sandy');
  }
  // three birdies (or better) in a row
  let run = 0; for (const h of hs) { run = !h.picked && h.strokes < h.par ? run + 1 : 0; if (run >= 3 && solo) out.add('threeBirdies'); }
  if (fin && solo && r.played >= 18) { if (r.score <= 89) out.add('break90'); if (r.score <= 79) out.add('break80'); if (r.score <= 69) out.add('break70'); }
  if (fin && solo && r.played >= 9 && hs.every(h => !h.picked && h.strokes <= h.par)) out.add('bogeyFree');
  if (fin && solo && r.fairways && r.fairways.of >= 5 && r.fairways.hit === r.fairways.of) out.add('fairwayFinder');
  // Le Plateau: par or better over nine holes in a row
  if (r.course === 'lp' && solo) for (let i = 0; i + 9 <= hs.length; i++) { const nine = hs.slice(i, i + 9); if (nine.every(h => !h.picked) && nine.reduce((a, h) => a + h.strokes - h.par, 0) <= 0) { out.add('tamedPlateau'); break; } }
  // shots
  for (const s of shots) {
    if (s.lie === 'tee' && s.club === 'D' && s.total >= 280 && s.after !== 'water' && s.after !== 'ob') out.add('longBall');
    if (s.lie !== 'green' && s.lie !== 'tee' && s.from > 140 && s.after !== 'water' && s.after !== 'ob' && s.fin <= 1) out.add('dartThrower');
    if (s.lie === 'tee' && s.from > 140 && s.fin <= 1 && s.after !== 'water' && s.after !== 'ob') out.add('dartThrower');
    if ((s.back || 0) >= 4) out.add('spinDoctor');
    if (s.after === 'holed' && s.lie !== 'green' && s.club !== 'P' && s.lie !== 'tee') out.add('chipIn');
    if (s.after === 'holed' && s.lie === 'green' && s.from >= 15) out.add('longPutt');
    if (s.trees && s.after === 'green') out.add('luckyBounce');
    if (s.person) out.add('fore');
  }
  if (fin && (r.beers || 0) >= 3 && r.played && r.score < r.par + r.played) out.add('partyGolfer');
  if ((extra.skins || 0) >= 5) out.add('skinsKing');
  if (fin && r.format === 'scramble' && extra.teamWon) out.add('scrambleWin');
  if ((extra.ranOver || 0) > 0) out.add('bowling');
  if ((extra.gallery || 0) > 0) out.add('fore');
  if ((extra.chargedShots ?? shots.filter(s => s.charged).length) >= 5) out.add('charged');
  return [...out];
}
// From the whole career: rounds (finished) and the Tour matches
export function fromCareer(rounds, matches, name, courses = []) {
  const out = new Set();
  const played = new Set(rounds.filter(r => r.complete).map(r => r.course));
  if (courses.length && courses.every(c => played.has(c))) out.add('everyCourse');
  const vs = {};
  for (const r of rounds) if (r.complete) for (const o of r.opp || []) { const k = String(o.name).toLowerCase(); vs[k] = (vs[k] || 0) + 1; }
  if (Object.values(vs).some(n => n >= 10)) out.add('rivalry');
  const t = tourRecord(matches, name);
  if (t.won >= 1) out.add('tourChampion');
  if (t.won >= 3) out.add('hatTrick');
  if (t.sdWon >= 1) out.add('suddenDeath');
  const norm = s => String(s).toLowerCase();
  for (const m of matches) { // won after being 3 down
    const i = m.names.findIndex(n => norm(n) === norm(name)); if (i < 0 || m.w !== i) continue;
    const wins = m.names.map(() => 0); let worst = 0;
    for (const x of m.res) { if (x.w >= 0) wins[x.w]++; worst = Math.min(worst, wins[i] - Math.max(...wins.filter((w, k) => k !== i))); }
    if (worst <= -3) out.add('comebackKid');
  }
  return [...out];
}
export const fromRange = balls => (balls >= 100 ? ['rangeRat'] : []);
export const fromCtp = bestM => (bestM != null && bestM <= 0.3 ? ['closestEver'] : []);

// ---------- saving (per profile) ----------
const KEY = id => `ff-ach-v1:${id}`;
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
let store = null;
const S = () => store || (store = (typeof localStorage !== 'undefined' ? localStorage : memStore()));
export function useStorage(s) { store = s; } // (tests)
export function load(pid) { try { const d = JSON.parse(S().getItem(KEY(pid)) || 'null'); return d && d.v === 1 ? d : { v: 1, got: {}, range: 0 }; } catch (e) { return { v: 1, got: {}, range: 0 }; } }
function save(pid, d) { try { S().setItem(KEY(pid), JSON.stringify(d)); } catch (e) { /* ignore */ } }
// Unlock these (each only once): returns the ones that are new
export function unlock(pid, ids, now = Date.now()) {
  if (!pid || !ids.length) return [];
  const d = load(pid), fresh = ids.filter(id => byId(id) && !d.got[id]);
  for (const id of fresh) d.got[id] = now;
  if (fresh.length) save(pid, d);
  return fresh;
}
// a ball hit on the range: the count, and Range Rat at 100
export function rangeBall(pid) { const d = load(pid); d.range = (d.range || 0) + 1; save(pid, d); return unlock(pid, fromRange(d.range)); }
// is a Locker room item unlocked for this profile? (items nobody has to earn always are)
export function itemUnlocked(pid, item) { const a = unlockFor(item); return !a || !!(pid && load(pid).got[a.id]); }

// ---------- icons: small SVGs in our own style ----------
const P = (d, fill = '#fff') => `<path d="${d}" fill="${fill}"/>`;
export const ICONS = {
  cap: P('M6 20c0-7 5-11 10-11s10 4 10 11H6zm-2 0h26v3H4z'), flag: P('M10 4h2v24h-2zM12 5l12 4-12 4z'), bird: P('M4 18c6-1 9-6 14-6 4 0 6 2 10 2-3 2-5 3-8 3l-5 6-1-5c-4 1-7 1-10 0z'),
  green: '<ellipse cx="16" cy="20" rx="12" ry="5" fill="#fff"/>' + P('M15 5h2v15h-2zM17 6l8 3-8 3z', '#ffd23f'), basket: P('M6 12h20l-3 14H9zM8 9h16v2H8z'),
  eagle: P('M2 14c5-4 10-4 14 0 4-4 9-4 14 0-4 0-7 2-9 5h-10c-2-3-5-5-9-5zM14 19h4l-2 6z'), ace: '<circle cx="16" cy="16" r="10" fill="none" stroke="#fff" stroke-width="3"/><circle cx="16" cy="16" r="4" fill="#ffd23f"/>',
  card: P('M7 4h18v24H7zm3 4v2h12V8zm0 5v2h12v-2zm0 5v2h8v-2z'), shield: P('M16 3l11 4v8c0 7-5 12-11 14C10 27 5 22 5 15V7z'), driver: P('M6 26L22 6l3 2L9 28zM20 4h8v6h-6z'),
  target: '<circle cx="16" cy="16" r="11" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="16" r="6" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="16" cy="16" r="2" fill="#ffd23f"/>',
  spin: '<path d="M16 6a10 10 0 1 1-9 6" fill="none" stroke="#fff" stroke-width="3"/>' + P('M3 8l7 1-4 5z'), chip: P('M4 26l10-14 3 2-9 13zM18 8a4 4 0 1 0 0.1 0z'), putt: P('M14 4h2v18h-2zM10 22h10v3H10zM24 24a2 2 0 1 0 .1 0z'),
  sand: P('M3 24c5-5 9-5 13-2s8 3 13-2v6H3z') + P('M20 6h2v12h-2zM22 7l6 2-6 2z', '#ffd23f'), fairway: P('M12 28l2-24h4l2 24z'), map: P('M4 8l8-3 8 3 8-3v19l-8 3-8-3-8 3z'),
  mountain: P('M2 26l10-16 5 7 4-5 9 14z'), team: '<circle cx="11" cy="11" r="4" fill="#fff"/><circle cx="21" cy="11" r="4" fill="#fff"/>' + P('M4 25c0-5 3-8 7-8s7 3 7 8zM14 25c0-5 3-8 7-8s7 3 7 8z'),
  crown: P('M4 24l2-14 6 6 4-9 4 9 6-6 2 14z'), trophy: P('M10 4h12v8c0 5-3 8-6 8s-6-3-6-8zM14 20h4v4h-4zM10 24h12v3H10z'), comeback: '<path d="M8 22c0-8 6-12 14-12" fill="none" stroke="#fff" stroke-width="3"/>' + P('M20 5l7 5-7 5z'),
  clock: '<circle cx="16" cy="16" r="11" fill="none" stroke="#fff" stroke-width="2.5"/>' + P('M15 9h2v8h-2zM16 16h6v2h-6z'), vs: '<text x="16" y="21" text-anchor="middle" font-size="13" font-weight="900" fill="#fff">VS</text>',
  beer: P('M9 8h12v18H9zM21 11h4v10h-4v-2h2v-6h-2z') + P('M9 6h12v3H9z', '#f4efe0'), cart: P('M5 8h20v2H5zM7 10h2v8H7zM22 10h2v8h-2zM4 18h24v4H4z') + '<circle cx="9" cy="24" r="2.5" fill="#fff"/><circle cx="23" cy="24" r="2.5" fill="#fff"/>',
  fore: '<text x="16" y="22" text-anchor="middle" font-size="14" font-weight="900" fill="#fff">!</text><circle cx="16" cy="16" r="12" fill="none" stroke="#fff" stroke-width="2.5"/>',
  tree: P('M15 18h2v9h-2zM16 3l9 15H7z'), bolt: P('M18 3L7 18h7l-2 11 11-15h-7z'),
};
export const iconSVG = (key, color = '#2b6e2a') => `<svg viewBox="0 0 32 32" width="40" height="40" class="achIcon"><rect width="32" height="32" rx="8" fill="${color}"/>${ICONS[key] || ICONS.flag}</svg>`;
