// course/tourStats.js: the Tour Match Play career, from the finished matches kept on this computer (h2h.js
// keeps them, with the head-to-head tallies). Plain functions, tested in tests/tourStats.test.mjs.
//
// A match: { id, date, course, total (holes in the match), names: [..], w (winner index), lead, left (holes
//   to spare), played (holes played), sd (went to sudden death), res: [{ n, w, s: [strokes] }] in the order
//   played, conceded: [putts conceded to each player], pressure: [putts holed to win or halve a hole] }
const norm = s => String(s || '').trim().toLowerCase();
const idx = (m, name) => m.names.findIndex(n => norm(n) === norm(name));

// The running lead of player i over the best of the others after each hole (+ ahead, - behind)
function leads(m, i) {
  const wins = new Array(m.names.length).fill(0), out = [];
  for (const r of m.res) {
    if (r.w >= 0) wins[r.w]++;
    const others = Math.max(...wins.filter((w, k) => k !== i));
    out.push(wins[i] - others);
  }
  return out;
}
// a margin's size for "biggest": more holes up first, then more holes to spare
const marginKey = m => m.lead * 100 + m.left;
export const marginText = m => (m.sd ? `at the ${m.played}${m.played % 10 === 1 && m.played !== 11 ? 'st' : m.played % 10 === 2 && m.played !== 12 ? 'nd' : m.played % 10 === 3 && m.played !== 13 ? 'rd' : 'th'}` : m.left > 0 ? `${m.lead} & ${m.left}` : `${m.lead} up`);

// One player's Tour record from all matches (oldest first)
export function tourRecord(matches, name) {
  const mine = matches.filter(m => idx(m, name) >= 0);
  let won = 0, lost = 0, halved = 0, streak = 0, best = 0, run = 0, sdW = 0, sdL = 0, distance = 0, comebacks = 0, fromLead = 0, holesWon = 0, holes = 0;
  let close = { won: 0, lost: 0 }, conceded = 0, pressure = 0;
  const margins = [];
  for (const m of mine) {
    const i = idx(m, name), win = m.w === i, half = m.w < 0;
    if (win) { won++; run = run >= 0 ? run + 1 : 1; margins.push(m); } else if (half) { halved++; run = 0; } else { lost++; run = run <= 0 ? run - 1 : -1; }
    best = Math.max(best, run);
    if (m.sd) { if (win) sdW++; else if (!half) sdL++; }
    if (m.played >= m.total) distance++;
    const L = leads(m, i);
    if (win && Math.min(0, ...L) <= -2) comebacks++;          // won after being 2 or more down
    if (!win && !half && Math.max(0, ...L) >= 1) fromLead++;  // lost after leading
    m.res.forEach((r, k) => { holes++; if (r.w === i) holesWon++; if (k >= m.total - 3 && k < m.total && !r.sd) { if (r.w === i) close.won++; else if (r.w >= 0) close.lost++; } }); // the closing holes: the last three of the match (16-18)
    conceded += (m.conceded && m.conceded[i]) || 0; pressure += (m.pressure && m.pressure[i]) || 0;
  }
  streak = run;
  const big = margins.length ? margins.reduce((a, b) => (marginKey(b) > marginKey(a) ? b : a)) : null;
  return {
    played: mine.length, won, lost, halved, winPct: mine.length ? Math.round(won / mine.length * 100) : 0, titles: won,
    streak, bestStreak: best, avgMargin: margins.length ? Math.round(margins.reduce((a, m) => a + m.lead, 0) / margins.length * 10) / 10 : null,
    biggest: big ? marginText(big) : null, distance, sdWon: sdW, sdLost: sdL, comebacks, fromLead,
    holesWonPct: holes ? Math.round(holesWon / holes * 100) : 0, closing: close, conceded, pressure,
    trophies: mine.filter(m => m.w === idx(m, name)).map(m => ({ course: m.course, date: m.date, opp: m.names.filter((n, k) => k !== m.w).join(', '), margin: marginText(m) })),
  };
}
// Per course: record and best result
export function tourByCourse(matches, name) {
  const out = {};
  for (const m of matches) {
    const i = idx(m, name); if (i < 0) continue;
    const c = out[m.course] || (out[m.course] = { played: 0, won: 0, best: null });
    c.played++; if (m.w === i) { c.won++; if (!c.best || marginKey(m) > marginKey(c.best)) c.best = m; }
  }
  for (const c of Object.values(out)) c.best = c.best ? marginText(c.best) : null;
  return out;
}
// Head-to-head against one friend (two-player matches between them)
export function tourH2H(matches, a, b) {
  const ms = matches.filter(m => m.names.length === 2 && idx(m, a) >= 0 && idx(m, b) >= 0);
  let wa = 0, wb = 0, h = 0, ha = 0, hb = 0, sa = [], sb = [], bigA = null, bigB = null;
  for (const m of ms) {
    const ia = idx(m, a), ib = idx(m, b);
    if (m.w === ia) { wa++; if (!bigA || marginKey(m) > marginKey(bigA)) bigA = m; } else if (m.w === ib) { wb++; if (!bigB || marginKey(m) > marginKey(bigB)) bigB = m; } else h++;
    for (const r of m.res) { if (r.w === ia) ha++; if (r.w === ib) hb++; if (r.s) { sa.push(r.s[ia]); sb.push(r.s[ib]); } }
  }
  const last5 = ms.slice(-5).reverse().map(m => ({ r: m.w === idx(m, a) ? 'W' : m.w < 0 ? 'H' : 'L', date: m.date, margin: marginText(m) }));
  let streak = 0, who = null;
  for (const m of ms.slice().reverse()) { const r = m.w === idx(m, a) ? a : m.w === idx(m, b) ? b : null; if (!r) break; if (who == null) who = r; if (r !== who) break; streak++; }
  const perHole = l => (l.length ? Math.round(l.reduce((x, y) => x + y, 0) / l.length * 18 * 10) / 10 : null); // per 18 holes
  return { played: ms.length, a: wa, b: wb, halved: h, holesA: ha, holesB: hb, last5, streak: who ? { who, n: streak } : null,
    bigA: bigA ? marginText(bigA) : null, bigB: bigB ? marginText(bigB) : null, avgA: perHole(sa), avgB: perHole(sb) };
}
// The friend played most (for the rivalry card)
export function rival(matches, name) {
  const count = {};
  for (const m of matches) { if (m.names.length !== 2 || idx(m, name) < 0) continue; const o = m.names[1 - idx(m, name)]; count[norm(o)] = { name: o, n: ((count[norm(o)] || {}).n || 0) + 1 }; }
  const list = Object.values(count).sort((x, y) => y.n - x.n);
  return list.length ? list[0].name : null;
}
// FF Tour Order of Merit: win 3, halved 1, loss 0, and +1 for a win by 5 & 4 or more. By points, then win %.
export function meritPoints(m, i) { return m.w === i ? 3 + (m.lead >= 5 && m.left >= 4 ? 1 : 0) : m.w < 0 ? 1 : 0; }
export function orderOfMerit(matches) {
  const table = {};
  for (const m of matches) m.names.forEach((n, i) => {
    const t = table[norm(n)] || (table[norm(n)] = { name: n, pts: 0, played: 0, won: 0 });
    t.pts += meritPoints(m, i); t.played++; if (m.w === i) t.won++;
  });
  const list = Object.values(table).map(t => Object.assign(t, { winPct: t.played ? t.won / t.played : 0 }));
  list.sort((x, y) => y.pts - x.pts || y.winPct - x.winPct || x.name.localeCompare(y.name));
  list.forEach((t, k) => { t.pos = k + 1; });
  return list;
}
// The table with the change since the last match (+ up, - down, 0 the same, null new)
export function meritWithMoves(matches) {
  const now = orderOfMerit(matches), before = orderOfMerit(matches.slice(0, -1));
  for (const t of now) { const b = before.find(x => norm(x.name) === norm(t.name)); t.move = b ? b.pos - t.pos : null; }
  return now;
}
// A short line for TV: "Tour record 12-5 · Order of Merit No. 1"
export function tvLine(matches, name) {
  const r = tourRecord(matches, name); if (!r.played) return '';
  const pos = orderOfMerit(matches).find(t => norm(t.name) === norm(name));
  return `Tour record ${r.won}-${r.lost}${r.halved ? `-${r.halved}` : ''}${pos ? ` · Order of Merit No. ${pos.pos}` : ''}`;
}
// "Reed has won the last 3 meetings" (or '')
export function meetingsLine(matches, a, b) {
  const h = tourH2H(matches, a, b);
  if (!h.streak || h.streak.n < 2) return h.played ? `${a} ${h.a}-${h.b} ${b} in their Tour meetings` : '';
  return `${h.streak.who} has won the last ${h.streak.n} meetings`;
}
// A summary sent with a player's profile at the start of an online Tour match (so both screens agree)
export function summary(matches, name, opp) {
  const r = tourRecord(matches, name), pos = orderOfMerit(matches).find(t => norm(t.name) === norm(name));
  return { w: r.won, l: r.lost, h: r.halved, oom: pos ? pos.pos : null, pts: pos ? pos.pts : 0, sdW: r.sdWon, sdL: r.sdLost, cb: r.comebacks, vs: opp ? tourH2H(matches, name, opp) : null };
}
// What the commentators can say about a player from their summary (summary() above): a list of lines
export function factLines(name, s) {
  if (!s) return [];
  const out = [];
  if (s.sdW >= 1 && !s.sdL) out.push(`${name}'s never lost a match that went to sudden death.`);
  if (s.cb >= 2) out.push(`${name} has come back from two down ${s.cb} times on this tour.`);
  if (s.oom === 1 && s.w >= 2) out.push(`${name} arrives as number one on the Order of Merit.`);
  if (s.w + s.l >= 3 && s.w >= 2 * Math.max(1, s.l)) out.push(`${name} has won ${s.w} of ${s.w + s.l + (s.h || 0)} tour matches.`);
  return out;
}
// the record line from a summary: "Tour record 12-5 · Order of Merit No. 1"
export const summaryLine = s => (s && s.w + s.l + (s.h || 0) ? `Tour record ${s.w}-${s.l}${s.h ? `-${s.h}` : ''}${s.oom ? ` · Order of Merit No. ${s.oom}` : ''}` : '');
