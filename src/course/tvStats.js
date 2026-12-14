// course/tvStats.js: the little numbers on the TV lower third ("Fairways hit 5/7", "Putts today 14"),
// counted on this screen from the shots whose results have been shown. Pure: no DOM, no three.js.

export function newStats() { return {}; }

// One shot whose result has just been shown. s: { hole (index), par, no (shot number), from (the lie it
// was played from), to (where it finished), holed, water, ob, putt (played with the putter), total }
export function addShot(st, pid, s) {
  const p = st[pid] || (st[pid] = { fw: 0, fwTries: 0, putts: 0, gir: 0, longest: 0, holes: {}, seen: {} });
  const key = s.hole + ':' + s.no;
  if (p.seen[key]) return p; // the same shot shown twice (a re-sent state): count it once
  p.seen[key] = true;
  const h = p.holes[s.hole] || (p.holes[s.hole] = { gir: false });
  const lost = !!(s.water || s.ob);
  if (s.no === 1 && s.par >= 4) {
    p.fwTries++;
    if (!lost && s.to === 'fairway') p.fw++;
    if (!lost && s.to !== 'water' && s.total > p.longest) p.longest = s.total;
  }
  if (s.putt || s.from === 'green') p.putts++;
  if (!h.gir && !lost && (s.holed || s.to === 'green') && s.no <= s.par - 2) { h.gir = true; p.gir++; }
  return p;
}

// The line for a player stepping up on hole `hole` from lie `lie` (or '' with nothing to say yet).
// fmt(m): a distance in the player's units.
export function statLine(st, pid, { hole, lie }, fmt = m => Math.round(m) + ' m') {
  const p = st[pid]; if (!p) return '';
  const done = Object.keys(p.holes).filter(k => +k !== hole).length; // holes before this one
  if (lie === 'green' && p.putts > 0) return `Putts today ${p.putts}`;
  if (lie === 'tee' && p.fwTries > 0) return `Fairways hit ${p.fw}/${p.fwTries}`;
  if (done > 0 && lie !== 'tee') return `Greens in regulation ${p.gir}/${done}`;
  if (p.longest > 0) return `Longest drive ${fmt(p.longest)}`;
  return '';
}

// Live numbers for the box next to a ball in the air, at time t of a shot (res from physics):
// speed (m/s, from the path), height above where it was struck, and how far it has gone so far.
export function flightNumbers(res, t) {
  const S = res.samples; if (!S || S.length < 2) return null;
  let i = 1; while (i < S.length - 1 && S[i][0] < t) i++;
  const a = S[i - 1], b = S[i], dt = Math.max(1e-4, b[0] - a[0]), k = Math.max(0, Math.min(1, (t - a[0]) / dt));
  const x = a[1] + (b[1] - a[1]) * k, y = a[2] + (b[2] - a[2]) * k, z = a[3] + (b[3] - a[3]) * k;
  const speed = Math.hypot(b[1] - a[1], b[2] - a[2], b[3] - a[3]) / dt;
  return { speed, height: Math.max(0, y - res.start.y), dist: Math.hypot(x - res.start.x, z - res.start.z), x, y, z };
}
// when the ball first comes down (landing or splash), or null
export function landTime(res) { const e = (res.events || []).find(e => e[1] === 'land' || e[1] === 'splash' || e[1] === 'holed'); return e ? e[0] : null; }
