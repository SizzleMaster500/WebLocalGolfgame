// caddy.js: what your caddy says (Tour Match Play). Pure: no three.js, so it can be tested.
// The advice is accurate but leaves the swing to you:
//  - plays-like distance (wind along the line, and the rise or fall to the target) and a club;
//  - where to miss round the green, or off the tee;
//  - on the green, which way it breaks and whether it's uphill or downhill (no aim point);
//  - a word of encouragement after a bad hole, at most once a round, and the odd joke.
import { carryAt, lieFactor, mulberry32 } from '../physics.js';

// m the target plays like: a headwind adds about 1.6% per m/s, a tailwind takes off about 0.8%;
// every metre the target is above you adds a metre
export function playsLike(dist, wind, dir, rise) {
  const along = (wind.x * dir.x + wind.z * dir.z); // + = helping (tailwind)
  const k = along >= 0 ? -0.008 * along : -0.016 * along;
  return dist * (1 + k) + rise;
}
// the club whose full carry (from this lie) is closest to the distance
export function pickClub(bag, dist, lie = 'fairway') {
  let best = null, bd = Infinity;
  for (const c of bag) {
    if (c.putter) continue;
    const d = Math.abs(carryAt(c, 1) * lieFactor(lie, c) - dist);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}
const SIDE_NAME = { left: 'left', right: 'right', short: 'short', long: 'long' };
// What's round the green (or a point): water, sand, out of bounds or fine, on each side as you look at it
export function trouble(W, at, dir, r) {
  const right = { x: -dir.z, z: dir.x }, out = {};
  const sides = { left: [-right.x, -right.z], right: [right.x, right.z], short: [-dir.x, -dir.z], long: [dir.x, dir.z] };
  for (const [name, [sx, sz]] of Object.entries(sides)) {
    let worst = 'fine';
    for (const d of [r * 0.7, r, r + 5]) for (const spread of [-0.35, 0, 0.35]) {
      const x = at.x + (sx + (sz * spread)) * d, z = at.z + (sz - (sx * spread)) * d;
      const s = W.waterAt && W.waterAt(x, z) ? 'water' : W.surf(x, z);
      if (s === 'water') worst = 'water'; else if (s === 'ob' && worst !== 'water') worst = 'ob'; else if (s === 'sand' && worst === 'fine') worst = 'sand';
    }
    out[name] = worst;
  }
  return out;
}
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
function missLine(t, approach) {
  const bad = Object.entries(t).filter(([, v]) => v === 'water' || v === 'ob'), sand = Object.entries(t).filter(([, v]) => v === 'sand');
  const fine = Object.entries(t).filter(([, v]) => v === 'fine').map(([k]) => k);
  const what = v => (v === 'water' ? "there's water" : v === 'ob' ? "it's out of bounds" : 'there is sand');
  let s = '';
  if (bad.length >= 3 && bad.every(([, v]) => v === 'water')) return "Water all round: the green's the only safe place.";
  if (bad.length) s = `Don't go ${SIDE_NAME[bad[0][0]]}, ${what(bad[0][1])}.`;
  else if (sand.length && approach) s = `Bunker ${SIDE_NAME[sand[0][0]]}.`;
  const safe = approach ? fine.find(k => k === 'short') || fine[0] : fine.find(k => k === 'left' || k === 'right');
  if (safe && s) s += ` ${capital(safe)} is fine.`;
  return s;
}

// The green: which way it breaks along the line and whether it's up or down. grad(x, z) -> [dh/dx, dh/dz]
export function greenRead(W, ball, cup) {
  const dx = cup.x - ball.x, dz = cup.z - ball.z, len = Math.hypot(dx, dz) || 1, d = { x: dx / len, z: dz / len }, right = { x: -d.z, z: d.x };
  let side = 0;
  const n = 8;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = ball.x + dx * t, z = ball.z + dz * t, g = W.grad(x, z); side += -(g[0] * right.x + g[1] * right.z); }
  side /= n; // downhill slope across the line: + means it falls to the right
  const rise = W.height(cup.x, cup.z) - W.height(ball.x, ball.z);
  const amt = Math.abs(side) * len; // roughly how much it moves, in m
  const brk = Math.abs(side) < 0.004 || amt < 0.06 ? 'Pretty straight' : `Breaks ${amt > 0.6 ? 'a lot' : amt > 0.25 ? 'a bit' : 'a little'} ${side > 0 ? 'right' : 'left'}`;
  const ud = rise > 0.12 ? (rise > 0.4 ? 'uphill, give it a good rap' : 'slightly uphill') : rise < -0.12 ? (rise < -0.4 ? "downhill, just get it rolling" : "slightly downhill. Don't give it too much") : 'and fairly flat';
  return { side, rise, text: `${brk}, ${ud}.` };
}

const JOKES = [
  "I'd tell you a golf joke, but the timing's all wrong.",
  "The ball doesn't know the score. Neither do I, officially.",
  "Nice and smooth. Pretend the crowd isn't there.",
  "Fun fact: the hole is always bigger than it looks. Mostly.",
  "If in doubt, take one more club. I'll carry it.",
];
const CHEER_UP = [
  'Shake it off. New hole, clean slate.',
  "That one's gone. Let's win the next.",
  'Deep breath. We get a few back from here.',
];

// The line your caddy says when you get to your ball. o: { W, ball: { x, z, lie }, cup: { x, z },
// wind: { x, z }, bag (clubs), fmt (m -> "149 yd"), par, shotNo, holeN, teeShot, badHole (true once,
// after a bad hole), seed }. Returns { text, club } (club: the suggested club's id, or null).
export function caddyAdvice(o) {
  const { W, ball, cup, wind, bag, fmt } = o, rnd = mulberry32(o.seed ?? (o.holeN * 97 + (o.shotNo || 0)));
  const dx = cup.x - ball.x, dz = cup.z - ball.z, dist = Math.hypot(dx, dz), dir = { x: dx / (dist || 1), z: dz / (dist || 1) };
  const pre = o.badHole ? CHEER_UP[Math.floor(rnd() * CHEER_UP.length)] + ' ' : '';
  if (ball.lie === 'green') {
    const r = greenRead(W, ball, cup);
    return { text: pre + `${fmt(dist)}. ${r.text}`, club: 'P' };
  }
  const rise = W.height(cup.x, cup.z) - W.height(ball.x, ball.z);
  const along = wind.x * dir.x + wind.z * dir.z, ws = Math.hypot(wind.x, wind.z);
  // off the tee on a long hole: the driver (or less if there's trouble where it lands)
  const g = W.green;
  if (o.teeShot && o.par > 3) {
    const club = bag.find(c => !c.putter) || bag[0], carry = carryAt(club, 1);
    const land = { x: ball.x + dir.x * Math.min(carry, dist * 0.8), z: ball.z + dir.z * Math.min(carry, dist * 0.8) };
    // along the hole rather than straight at the pin, for the landing area
    const I = W.info(land.x, land.z), q = W.pointOn(Math.max(0, Math.min(W.L, I.s))), ld = { x: q.dx, z: q.dz };
    const t = trouble(W, q, ld, W.def.fw / 2 + 6), miss = missLine({ left: t.left, right: t.right }, false);
    const windTxt = ws < 1.5 ? '' : along < -1.5 ? ' Into the wind, so it will come up short.' : along > 1.5 ? " It's helping today." : ' Watch the crosswind.';
    return { text: pre + `${club.name} here.${windTxt}${miss ? ' ' + miss : ''}`, club: club.id };
  }
  const pl = playsLike(dist, wind, dir, rise);
  const club = pickClub(bag, pl, ball.lie);
  const windTxt = Math.abs(pl - dist) < 3 ? '' : along < -0.5 ? ' into the wind' : along > 0.5 ? ' with the wind helping' : '';
  const slope = rise > 2 ? ' and uphill' : rise < -2 ? ' and downhill' : '';
  let text = Math.abs(pl - dist) >= 3 ? `${fmt(dist)} to the pin, playing about ${fmt(pl)}${windTxt}${slope}.` : `${fmt(dist)} to the pin${slope ? ', ' + slope.slice(5) : ''}.`;
  if (club) text += ` ${club.name}.`;
  if (dist < 260 && g) { const miss = missLine(trouble(W, g, dir, Math.max(g.rx, g.rz) + 3), true); if (miss) text += ' ' + miss; }
  if (!pre && rnd() < 0.08) text += ' ' + JOKES[Math.floor(rnd() * JOKES.length)];
  return { text: pre + text, club: club ? club.id : null };
}
