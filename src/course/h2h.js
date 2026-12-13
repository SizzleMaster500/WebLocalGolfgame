// h2h.js: each pair of players' record against each other in Tour Match Play, kept in this
// browser (localStorage). Online, every computer keeps its own. Used by the end-of-match screen
// and the commentary ("Reed leads their head-to-head 4-2").
const KEY = 'fairway-friends-h2h-v1';
const norm = n => String(n || '').trim().toLowerCase();
export const pairKey = (a, b) => [norm(a), norm(b)].sort().join('|');

function load(store) { try { return JSON.parse(store.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
function saveAll(store, all) { try { store.setItem(KEY, JSON.stringify(all)); } catch (e) { /* ignore */ } }
const defStore = () => (typeof localStorage !== 'undefined' ? localStorage : null);

// { played, wins: { [name]: n } } for the pair (names as typed, matched without caring about case)
export function record(a, b, store = defStore()) {
  const r = store ? load(store)[pairKey(a, b)] : null;
  return { played: (r && r.played) || 0, a: (r && r.w && r.w[norm(a)]) || 0, b: (r && r.w && r.w[norm(b)]) || 0 };
}
// a finished match: winner and loser by name. id: the round, so it's only counted once
export function addResult(winner, loser, id, store = defStore()) {
  if (!store) return null;
  const all = load(store), k = pairKey(winner, loser), r = all[k] || (all[k] = { played: 0, w: {}, ids: [] });
  if (id && r.ids.includes(id)) return record(winner, loser, store);
  r.played++; r.w[norm(winner)] = (r.w[norm(winner)] || 0) + 1;
  if (id) { r.ids.push(id); r.ids = r.ids.slice(-20); }
  saveAll(store, all);
  return record(winner, loser, store);
}
// "Reed leads their head-to-head 4-2", "All square in their head-to-head at 3-3", or '' if they've never met
export function recordText(a, b, store = defStore()) {
  const r = record(a, b, store); if (!r.played) return '';
  if (r.a === r.b) return `${a} and ${b} are level in their head-to-head, ${r.a}-${r.b}`;
  const [lead, l, t] = r.a > r.b ? [a, r.a, r.b] : [b, r.b, r.a];
  return `${lead} leads their head-to-head ${l}-${t}`;
}
