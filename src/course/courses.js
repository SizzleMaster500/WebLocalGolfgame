// courses.js: the list of courses you can play. Each course carries its holes (see holes.js for
// how a hole is described), its name, par, tee names, look ('theme') and height above the sea.
// The setup stores the course id ('ff', ...), which is sent to friends online and kept with a
// saved round, the head-to-head records and anything else that belongs to one course.
import { HOLES, COURSE_NAME, TEE_NAMES } from './holes.js';

export const COURSES = [
  { id: 'ff', name: COURSE_NAME, holes: HOLES, par: 72, theme: 'parkland', altitude: 0, teeNames: TEE_NAMES }
];
export const DEFAULT_COURSE = 'ff';

// the course with this id (an unknown or missing id gives the home course, so old saves still load)
export function courseById(id) { return COURSES.find(c => c.id === id) || COURSES[0]; }
// the course a round's setup is played on
export const courseOf = setup => courseById(setup && setup.course);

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
