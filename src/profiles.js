// profiles.js: the players on this computer, and their saved statistics (localStorage, versioned, every
// read and write in try/catch). A profile is a name, a colour, a look and a random id; it's made the first
// time a name is used to play. Each profile's rounds and shots are kept under their own key. The Tour
// Match Play matches are kept once for everyone (they're shared by the players in them).
//
//   ff-profiles-v1         [{ id, name, color, look, created }]
//   ff-stats-v1:<id>       { v: 1, rounds: [...], shots: { roundId: [...] } }
//   ff-tour-v1             [match, ...] (course/tourStats.js says what a match holds)
import { trimShots } from './stats.js';

const PKEY = 'ff-profiles-v1', SKEY = id => `ff-stats-v1:${id}`, TKEY = 'ff-tour-v1';
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
let store = null;
const S = () => store || (store = (typeof localStorage !== 'undefined' ? localStorage : memStore()));
export function useStorage(s) { store = s; } // (tests)
const read = (k, d) => { try { const v = JSON.parse(S().getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
const write = (k, v) => { try { S().setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const norm = s => String(s || '').trim().toLowerCase();
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// ---------- profiles ----------
export const profiles = () => read(PKEY, []).filter(p => p && p.id && p.name);
export const profileById = id => profiles().find(p => p.id === id) || null;
export const profileByName = name => profiles().find(p => norm(p.name) === norm(name)) || null;
// the profile with this name, made now if there isn't one (colour and look from the player)
export function ensureProfile(name, extra = {}) {
  name = String(name || '').trim().slice(0, 14); if (!name) return null;
  const list = profiles(), had = list.find(p => norm(p.name) === norm(name));
  if (had) { if (extra.color || extra.look) { Object.assign(had, extra.color ? { color: extra.color } : {}, extra.look ? { look: extra.look } : {}); write(PKEY, list); } return had; }
  const p = { id: newId(), name, color: extra.color || '#e8412c', look: extra.look || null, created: Date.now() };
  list.push(p); write(PKEY, list);
  return p;
}
export function renameProfile(id, name) {
  name = String(name || '').trim().slice(0, 14); const list = profiles(), p = list.find(x => x.id === id);
  if (!p || !name || list.some(x => x !== p && norm(x.name) === norm(name))) return false;
  p.name = name; write(PKEY, list); return true;
}
export function deleteProfile(id) {
  write(PKEY, profiles().filter(p => p.id !== id));
  try { S().removeItem(SKEY(id)); } catch (e) { /* ignore */ }
}

// ---------- a profile's rounds and shots ----------
export function statsOf(id) { const s = read(SKEY(id), null); return s && s.v === 1 ? Object.assign({ rounds: [], shots: {} }, s) : { v: 1, rounds: [], shots: {} }; }
export function saveStats(id, st) { trimShots(st.rounds, st.shots); return write(SKEY(id), st); }
// add or update a round (by its id), with its shots
export function putRound(id, round, shots) {
  const st = statsOf(id), i = st.rounds.findIndex(r => r.id === round.id);
  if (i >= 0) st.rounds[i] = round; else st.rounds.push(round);
  if (shots) st.shots[round.id] = shots;
  saveStats(id, st); return st;
}

// ---------- Tour matches (everyone's, on this computer) ----------
export const tourMatches = () => read(TKEY, []);
export function addTourMatch(m) {
  const list = tourMatches(); if (m.id && list.some(x => x.id === m.id)) return false;
  list.push(m); write(TKEY, list.slice(-400)); return true;
}

// ---------- export and import (a backup, or moving to another computer) ----------
export function exportProfile(id) {
  const p = profileById(id); if (!p) return '';
  const tour = tourMatches().filter(m => m.names.some(n => norm(n) === norm(p.name)));
  return JSON.stringify({ ff: 'profile', v: 1, profile: p, stats: statsOf(id), tour });
}
// Load an exported profile. A profile with the same name gets the rounds it doesn't have yet; otherwise
// it's added. Returns the profile, or throws with a reason.
export function importProfile(text) {
  let d; try { d = JSON.parse(String(text || '').trim()); } catch (e) { throw new Error('That isn\'t an exported profile (not readable).'); }
  if (!d || d.ff !== 'profile' || d.v !== 1 || !d.profile || !d.profile.name) throw new Error('That isn\'t an exported Fairway Friends profile.');
  const p = ensureProfile(d.profile.name, { color: d.profile.color, look: d.profile.look });
  const st = statsOf(p.id), have = new Set(st.rounds.map(r => r.id));
  for (const r of (d.stats && d.stats.rounds) || []) if (r && r.id && !have.has(r.id)) { st.rounds.push(r); if (d.stats.shots && d.stats.shots[r.id]) st.shots[r.id] = d.stats.shots[r.id]; }
  st.rounds.sort((a, b) => (a.date || 0) - (b.date || 0));
  saveStats(p.id, st);
  for (const m of d.tour || []) addTourMatch(m);
  return p;
}

// A player's handicap index by name (null: no profile, or fewer than 3 counted rounds)
import { indexOf } from './stats.js';
export function indexFor(name) { const p = profileByName(name); return p ? indexOf(statsOf(p.id).rounds) : null; }
