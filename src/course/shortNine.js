// shortNine.js: "The Short Nine", a 9-hole par-3 course (par 27), as data in the same form as holes.js.
// Middle tees 60-165 m; the back tees about 10% longer and the forward tees about 15% shorter; no
// championship tees (noChamp). seed: so its holes get their own trees, not the big course's.
// Closest to the pin is played on holes 2, 5 and 8 (CTP_HOLES).

export const SHORT_NINE_NAME = 'The Short Nine';
export const SHORT_NINE_TEES = { forward: 'Forward', middle: 'Middle', back: 'Back' };
export const SHORT_NINE_CTP = [2, 5, 8];

// tees: back / forward offsets from the middle tee, from the hole's length L
const tees = L => ({ back: Math.round(L * 0.1), forward: Math.round(L * 0.15), champ: Math.round(L * 0.1) });
const P3 = { par: 3, seed: 100, noChamp: true };

export const SHORT_NINE = [
  // 1: a gentle opener, a big green, one bunker in front
  Object.assign({ n: 1, name: 'Easy Does It', si: 8, path: [[0, 0], [3, -95]], fw: 22, fwStart: 70, tees: tees(95),
    green: { r: 16, sx: 1.05, sz: 1, rot: 0.1, slope: [0.004, 0.006] },
    bunkers: [{ x: 1, z: -76, rx: 6, rz: 2.4, rot: 0.05 }], cart: 1 }, P3),
  // 2: over a pond to a wide but shallow green
  Object.assign({ n: 2, name: 'Pond Crossing', si: 4, path: [[0, 0], [-4, -130]], fw: 24, fwStart: 400, tees: tees(130),
    green: { r: 14, sx: 1.45, sz: 0.62, rot: -0.05, slope: [-0.006, 0.008] },
    water: [{ x: -2, z: -88, rx: 24, rz: 19, rot: 0.1 }],
    bunkers: [{ x: -4, z: -143, rx: 9, rz: 2.5, rot: 0 }], cart: -1 }, P3),
  // 3: short and downhill to a small green ringed by bunkers
  Object.assign({ n: 3, name: 'The Ring', si: 7, path: [[0, 0], [2, -70]], fw: 20, fwStart: 400, tees: tees(70),
    elev: [[0, 9], [20, 8], [70, 0]],
    green: { r: 9, sx: 1, sz: 1, rot: 0, slope: [0.006, -0.004] },
    bunkers: [{ x: -9, z: -63, rx: 3.5, rz: 2.5, rot: 0.6 }, { x: 15, z: -65, rx: 3.5, rz: 2.5, rot: -0.6 }, { x: -9, z: -79, rx: 3.5, rz: 2.5, rot: -0.6 },
      { x: 12, z: -79, rx: 3.5, rz: 2.5, rot: 0.6 }, { x: 2, z: -84, rx: 4, rz: 2.2, rot: 0 }], cart: 1 }, P3),
  // 4: long and a little uphill, out of bounds all down the left
  Object.assign({ n: 4, name: 'Long Stakes', si: 1, path: [[0, 0], [6, -80], [4, -155]], fw: 26, fwStart: 95, tees: tees(155),
    elev: [[0, 0], [155, 5]], ob: 'left',
    green: { r: 14, sx: 0.95, sz: 1.15, rot: 0.15, slope: [-0.006, 0.01] },
    bunkers: [{ x: 24, z: -150, r: 4 }, { x: -12, z: -165, rx: 4, rz: 3, rot: 0.3 }], cart: 1 }, P3),
  // 5: a two-tier green, the hole always on the top (back) tier
  Object.assign({ n: 5, name: 'Upstairs', si: 3, path: [[0, 0], [-5, -110]], fw: 22, fwStart: 80, tees: tees(110),
    green: { r: 15, sx: 1.1, sz: 1.2, rot: -0.1, slope: [0.004, 0.006], tier: { dir: [0, -1], h: 0.55 } },
    pins: [[-0.3, -0.42], [0.34, -0.4], [0.02, -0.5]],
    bunkers: [{ x: -27, z: -106, r: 4 }, { x: 13, z: -96, rx: 4, rz: 3, rot: 0.4 }], cart: -1 }, P3),
  // 6: "The Postage Stamp": a tiny green and deep pot bunkers
  Object.assign({ n: 6, name: 'The Postage Stamp', si: 6, path: [[0, 0], [1, -60]], fw: 18, fwStart: 400, tees: tees(60),
    green: { r: 7, sx: 1.1, sz: 0.9, rot: 0.2, slope: [0.008, 0.004] },
    bunkers: [{ x: -7, z: -55, r: 2.2, depth: 1.2 }, { x: 10.5, z: -57, r: 2.2, depth: 1.2 }, { x: 1, z: -50, r: 2, depth: 1.2 }, { x: -3, z: -69.5, r: 2.2, depth: 1.2 }, { x: 8.5, z: -67, r: 2, depth: 1.2 }],
    cart: 1 }, P3),
  // 7: an island green, a shorter cousin of the big course's 11th
  Object.assign({ n: 7, name: 'Little Lily', si: 2, path: [[0, 0], [2, -140]], fw: 22, fwStart: 400, tees: tees(140),
    island: { r: 26 }, green: { r: 12, sx: 1.05, sz: 0.95, rot: -0.2, slope: [-0.006, 0.006] }, cart: -1 }, P3),
  // 8: a big oak on the right guards the green: the shot fades round it
  Object.assign({ n: 8, name: 'The Old Oak', si: 5, path: [[0, 0], [-6, -120]], fw: 24, fwStart: 85, tees: tees(120),
    green: { r: 13, sx: 1.1, sz: 1, rot: 0.3, slope: [0.008, 0.006] },
    bigTrees: [[17, -102, 2.1]], bunkers: [{ x: -25, z: -122, r: 4 }], cart: -1 }, P3),
  // 9: the finishing hole, down to a green below the clubhouse terrace
  Object.assign({ n: 9, name: 'Below the Terrace', si: 9, path: [[0, 0], [-8, -90], [-2, -165]], fw: 26, fwStart: 105, tees: tees(165),
    elev: [[0, 7], [60, 5], [165, 0]],
    green: { r: 15, sx: 1.15, sz: 1, rot: 0.2, slope: [0.006, 0.01] },
    bunkers: [{ x: -24.5, z: -158, r: 4.5 }, { x: 20.5, z: -172, r: 4 }], cart: 1, club: 'green' }, P3),
];
