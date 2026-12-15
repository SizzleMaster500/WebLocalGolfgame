// courses.js: the list of courses you can play. Each course carries its holes (see holes.js for
// how a hole is described), its name, par, tee names, look ('theme') and height above the sea.
// The setup stores the course id ('ff', ...), which is sent to friends online and kept with a
// saved round, the head-to-head records and anything else that belongs to one course.
import { HOLES, COURSE_NAME, TEE_NAMES } from './holes.js';
import { SHORT_NINE, SHORT_NINE_NAME, SHORT_NINE_TEES, SHORT_NINE_CTP } from './shortNine.js';
import { PLATEAU, PLATEAU_NAME, PLATEAU_TEES, PLATEAU_ALTITUDE } from './plateau.js';
import { KUMSAL, KUMSAL_NAME, KUMSAL_TEES, KUMSAL_WIND } from './kumsal.js';
import { altitudeCarry, clubById } from '../physics.js';

// ratings: each tee's course rating and slope (npm run ratings works them out with the robot golfer; see README);
// tourTee: the tees Tour Match Play uses; walkOnly: no carts; crowdScale: the Tour crowd's size;
// ctpHoles: the closest-to-the-pin holes (the side contest, and the holes of the challenge)
export const COURSES = [
  { id: 'ff', name: COURSE_NAME, holes: HOLES, par: 72, theme: 'parkland', altitude: 0, teeNames: TEE_NAMES, tourTee: 'championship',
    ctpHoles: HOLES.filter(h => h.par === 3).map(h => h.n),
    ratings: { forward: { rating: 67.9, slope: 91 }, middle: { rating: 71.4, slope: 98 }, back: { rating: 72.5, slope: 106 }, championship: { rating: 73.8, slope: 106 } } },
  { id: 'sn', name: SHORT_NINE_NAME, holes: SHORT_NINE, par: 27, theme: 'parkland', altitude: 0, teeNames: SHORT_NINE_TEES, tourTee: 'back',
    walkOnly: true, crowdScale: 0.5, ctpHoles: SHORT_NINE_CTP,
    ratings: { forward: { rating: 26.5, slope: 90 }, middle: { rating: 27.3, slope: 91 }, back: { rating: 28.2, slope: 91 } } }, // (nine holes: a nine-hole rating, the slope on the usual scale)
  { id: 'lp', name: PLATEAU_NAME, holes: PLATEAU, par: 71, theme: 'alpine', altitude: PLATEAU_ALTITUDE, teeNames: PLATEAU_TEES, tourTee: 'championship',
    ctpHoles: PLATEAU.filter(h => h.par === 3).map(h => h.n),
    ratings: { forward: { rating: 70.5, slope: 128 }, middle: { rating: 72.0, slope: 144 }, back: { rating: 75.3, slope: 144 }, championship: { rating: 76.0, slope: 144 } } },
  // the coast: wind from the sea (3-9 m/s, gusting), no beer cart (drink huts instead); the hardest course in the game
  { id: 'kp', name: KUMSAL_NAME, holes: KUMSAL, par: 72, theme: 'coastal', altitude: 0, teeNames: KUMSAL_TEES, tourTee: 'championship',
    ctpHoles: KUMSAL.filter(h => h.par === 3).map(h => h.n), wind: KUMSAL_WIND, huts: true, event: 'Fairway Friends Mediterranean Masters',
    ratings: { forward: { rating: 73.9, slope: 143 }, middle: { rating: 82.3, slope: 143 }, back: { rating: 82.3, slope: 148 }, championship: { rating: 82.4, slope: 155 } } },
];
export const DEFAULT_COURSE = 'ff';

// the course with this id (an unknown or missing id gives the home course, so old saves still load)
export function courseById(id) { return COURSES.find(c => c.id === id) || COURSES[0]; }
// the course a round's setup is played on
export const courseOf = setup => courseById(setup && setup.course);
// "Altitude 1,500 m: the ball flies about 7% further" (the 7 iron's gain, from the flight model), or ''
export function altitudeNote(course) {
  const a = course && course.altitude; if (!a) return '';
  return `Altitude ${a.toLocaleString('en-GB')} m: the ball flies about ${Math.round((altitudeCarry(clubById('7i'), a) - 1) * 100)}% further`;
}

// Which holes a choice in the setup means. A nine-hole course only has 'full' (all of them).
export function holeSets(course) {
  const all = course.holes.map(h => h.n);
  return all.length > 9 ? { full: all, front: all.slice(0, 9), back: all.slice(9) } : { full: all };
}
export const holeSetChoices = course => (course.holes.length > 9 ? [['full', 'Full 18'], ['front', 'Front 9'], ['back', 'Back 9']] : [['full', `All ${course.holes.length}`]]);
// the hole numbers a setup plays (an unknown choice on this course plays all of them)
// (a started round keeps its list in setup.holeNums)
export function holeNums(setup) { if (setup && setup.holeNums) return setup.holeNums; const s = holeSets(courseOf(setup)); return s[setup && setup.holes] || s.full; }
// the holes (their data) a round's setup plays, in order
export const setupHoles = setup => { const c = courseOf(setup); return holeNums(setup).map(n => c.holes[n - 1]); };
// The closest-to-the-pin challenge: which holes for each "how many holes" choice. A par-3 course: its
// contest holes (3), those and the hole before each (6), or all of them (9); a big course: its par 3s.
export function ctpHoleSets(course) {
  const par3 = course.holes.filter(h => h.par === 3).map(h => h.n), ctp = course.ctpHoles || par3.slice(0, 3);
  if (par3.length === course.holes.length) {
    const six = [...new Set(ctp.flatMap(n => [n - 1, n]).filter(n => n >= 1))].sort((a, b) => a - b).slice(0, 6);
    const out = { 3: ctp }; if (par3.length >= 6) out[6] = six; if (par3.length >= 9) out[9] = par3.slice(0, 9);
    return out;
  }
  return par3.length > 3 ? { 3: par3.slice(0, 3), [par3.length]: par3 } : { [par3.length]: par3 };
}
// a hole of a course by its number
export const holeOf = (course, n) => course.holes[n - 1];

// A small map of the course: every hole's centre line, laid out side by side, as SVG. Built from the
// hole data alone (no 3D world), for the Course choice in the setup.
export function courseMapSVG(course, w = 150, h = 64) {
  const holes = course.holes, n = holes.length, cols = Math.min(n, 9), rows = Math.ceil(n / cols);
  const cw = w / cols, ch = h / rows;
  let out = '';
  holes.forEach((hole, i) => {
    const xs = hole.path.map(p => p[0]), zs = hole.path.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const s = Math.min((cw - 4) / Math.max(30, maxX - minX), (ch - 6) / Math.max(30, maxZ - minZ));
    const left = (i % cols) * cw, top = Math.floor(i / cols) * ch, midX = (minX + maxX) / 2;
    // the tee (z near 0) at the bottom of its cell, the green towards the top
    const pts = hole.path.map(([x, z]) => `${(left + cw / 2 + (x - midX) * s).toFixed(1)},${(top + 3 + (z - minZ) * s).toFixed(1)}`);
    const last = pts[pts.length - 1].split(',');
    out += `<polyline points="${pts.join(' ')}" fill="none" stroke="#5fae4e" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    out += `<circle cx="${last[0]}" cy="${last[1]}" r="2.2" fill="#e8412c"/>`;
  });
  return `<svg class="courseMap" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><rect width="${w}" height="${h}" rx="6" fill="#1f3d22"/>${out}</svg>`;
}

// The course rating and slope for the holes a round plays from a tee (handicap.js). course.ratings[tee] holds
// the 18-hole { rating, slope } (worked out from the robot golfer, see README); a nine is half the rating on
// its own par share. Without one: par and 113 (an average course).
export function courseRate(setup) {
  const c = courseOf(setup), holes = setupHoles(setup), par = holes.reduce((a, h) => a + h.par, 0);
  const r = c.ratings && c.ratings[setup.tee];
  if (!r) return { rating: par, slope: 113, par };
  const full = c.holes.reduce((a, h) => a + h.par, 0), k = par / full;
  return { rating: Math.round(r.rating * k * 10) / 10, slope: r.slope, par };
}
