// plateau.js: "Le Plateau Golf Club", an 18-hole alpine course (par 71) on a sunny high plateau,
// 1,500 m above the sea, in the same form as holes.js. Our own course, in the spirit of the mountain
// courses of the Alps: big downhill tee shots, uphill approaches, holes along the hillside, larches,
// and the bisse (a narrow old water channel) crossing a few holes as a water hazard.
// Extra fields used here (see hole.js): theme 'alpine' (larches, spruces, rocks, flowers), altitude
// (thinner air: physics.js), hill (the ground rises to one side of the hole: + right, - left),
// seed (so its holes get their own trees).

export const PLATEAU_NAME = 'Le Plateau Golf Club';
export const PLATEAU_ALTITUDE = 1500;
export const PLATEAU_TEES = { forward: 'Forward', middle: 'Middle', back: 'Back', championship: 'Championship' };

const A = { theme: 'alpine', altitude: PLATEAU_ALTITUDE, seed: 300, greenPattern: 'plain' };
// the bisse: a narrow channel across the hole, z at the middle, with a little wander
const bisse = (z, x0 = -140, x1 = 140, w = 2.6) => ({ creek: [[x0, z + 6], [x0 / 2, z - 3], [0, z + 2], [x1 / 2, z - 4], [x1, z + 5]], w, bisse: true });

export const PLATEAU = [
  // 1: a gentle start, a little downhill, the peaks straight ahead
  { n: 1, name: 'Le Départ', par: 4, si: 13, path: [[0, 0], [8, -150], [-4, -370]], fw: 42, fwStart: 70,
    tees: { back: 20, forward: 40 }, elev: [[0, 6], [370, 0]], hill: 0.08,
    green: { r: 15, sx: 1.1, sz: 1, rot: 0.15, slope: [0.006, -0.008] },
    bunkers: [{ x: -18, z: -364, rx: 6, rz: 4, rot: 0.4 }, { x: 20, z: -378, r: 4.5 }], cart: 1, club: 'tee' },
  // 2: a dogleg left round a stand of larches
  { n: 2, name: 'Le Mélèze', par: 4, si: 5, path: [[0, 0], [4, -220], [-70, -385]], fw: 36, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[0, 0], [220, 3], [385, 6]],
    green: { r: 14, sx: 1, sz: 1.1, rot: -0.4, slope: [-0.008, 0.008] },
    bunkers: [{ x: 28, z: -232, rx: 8, rz: 5, rot: -0.3 }, { x: -86, z: -380, r: 4.5 }],
    trees: [[-40, -235, 18, 16]], cart: -1 },
  // 3: the long one along the hillside; the bisse crosses where you lay up
  { n: 3, name: 'La Bisse', par: 5, si: 3, path: [[0, 0], [-10, -200], [10, -360], [-6, -525]], fw: 38, fwStart: 80,
    tees: { back: 25, forward: 45 }, elev: [[0, 0], [300, -4], [525, -8]], hill: 0.16,
    green: { r: 14, sx: 0.95, sz: 1.15, rot: 0.1, slope: [0.01, -0.004] },
    water: [bisse(-335)],
    bunkers: [{ x: 22, z: -300, rx: 7, rz: 4, rot: 0.3 }, { x: -22, z: -515, r: 4.5 }, { x: 10, z: -540, r: 4 }], cart: 1 },
  // 4: from a high tee, 30 m down to a green beside the pond
  { n: 4, name: 'Le Lac', par: 3, si: 15, path: [[0, 0], [-6, -165]], fw: 30, fwStart: 400,
    tees: { back: 14, forward: 24 }, elev: [[0, 30], [35, 28], [150, 0]],
    green: { r: 15, sx: 1.2, sz: 0.95, rot: 0.3, slope: [-0.008, 0.008] },
    water: [{ x: -34, z: -150, rx: 20, rz: 30, rot: 0.2 }],
    bunkers: [{ x: 18, z: -176, r: 4.5 }], cart: -1 },
  // 5: short and steep, the green on a ledge above you
  { n: 5, name: 'La Corniche', par: 4, si: 11, path: [[0, 0], [6, -170], [-2, -295]], fw: 32, fwStart: 70,
    tees: { back: 18, forward: 34 }, elev: [[0, 0], [150, 6], [250, 18], [295, 22]],
    green: { r: 13, sx: 1.15, sz: 0.85, rot: 0, slope: [0.006, 0.01] },
    bunkers: [{ x: -16, z: -272, rx: 6, rz: 3, rot: 0.1 }, { x: 14, z: -276, rx: 6, rz: 3, rot: -0.1 }], cart: 1 },
  // 6: through the summer pastures
  { n: 6, name: 'Les Mayens', par: 4, si: 7, path: [[0, 0], [-12, -180], [8, -405]], fw: 38, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[0, 4], [405, 0]], hill: -0.1,
    green: { r: 15, sx: 1.05, sz: 1.05, rot: 0.2, slope: [0.008, 0.006] },
    bunkers: [{ x: 20, z: -230, rx: 8, rz: 5, rot: 0.2 }, { x: -12, z: -398, r: 5 }], cart: -1, cows: 'left' },
  // 7: the signature hole: the tee perched on a rock, the peaks ahead, a long carry over the ravine
  { n: 7, name: 'Le Belvédère', par: 4, si: 1, path: [[0, 0], [4, -200], [-14, -415]], fw: 40, fwStart: 190,
    tees: { back: 20, forward: 30 }, elev: [[-40, 26], [0, 26], [35, 22], [90, -6], [150, -7], [200, 4], [415, 6]],
    green: { r: 15, sx: 1.1, sz: 1, rot: -0.1, slope: [-0.006, 0.01] },
    bunkers: [{ x: -36, z: -230, rx: 9, rz: 5, rot: 0.4 }, { x: -2, z: -428, rx: 7, rz: 3.5, rot: 0 }],
    rocks: true, cart: 1 },
  // 8: a par 3 past the cows' field (behind the fence on the right)
  { n: 8, name: 'Les Vaches', par: 3, si: 17, path: [[0, 0], [4, -180]], fw: 28, fwStart: 400,
    tees: { back: 14, forward: 26 }, elev: [[0, 4], [180, 0]], cows: 'right',
    green: { r: 14, sx: 1, sz: 1.1, rot: 0.1, slope: [0.008, -0.006] },
    bunkers: [{ x: -16, z: -172, r: 4.5 }, { x: 4, z: -198, rx: 7, rz: 3, rot: 0 }], cart: -1, ob: 'right' },
  // 9: an uphill approach to the green below the chapel
  { n: 9, name: 'La Chapelle', par: 4, si: 9, path: [[0, 0], [10, -190], [-4, -392]], fw: 36, fwStart: 75,
    tees: { back: 20, forward: 38 }, elev: [[0, 0], [200, 2], [392, 14]],
    green: { r: 14, sx: 1.05, sz: 1, rot: 0.15, slope: [0.004, 0.012], tier: { dir: [0, -1], h: 0.35 } },
    bunkers: [{ x: -16, z: -372, rx: 6, rz: 3.5, rot: 0.3 }, { x: 18, z: -380, r: 4.5 }], cart: 1, club: 'green', chapel: true },
  // 10: the big meadow, wide and long, gently down
  { n: 10, name: 'Le Grand Pré', par: 5, si: 6, path: [[0, 0], [14, -230], [-10, -390], [6, -535]], fw: 44, fwStart: 80,
    tees: { back: 25, forward: 45 }, elev: [[0, 8], [535, 0]], hill: 0.06,
    green: { r: 15, sx: 1, sz: 1.1, rot: -0.2, slope: [-0.008, -0.006] },
    bunkers: [{ x: -18, z: -380, rx: 9, rz: 5, rot: 0.2 }, { x: 22, z: -528, r: 4.5 }], cart: -1, club: 'tee' },
  // 11: a mountain stream across the fairway
  { n: 11, name: 'Le Torrent', par: 4, si: 4, path: [[0, 0], [-6, -200], [16, -388]], fw: 36, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[0, 2], [388, 0]],
    green: { r: 14, sx: 1.05, sz: 1, rot: 0.3, slope: [0.01, 0.004] },
    water: [{ creek: [[-120, -262], [-50, -250], [0, -268], [50, -254], [120, -270]], w: 5 }],
    bunkers: [{ x: 32, z: -382, r: 4.5 }], cart: 1 },
  // 12: stone pines on the corner
  { n: 12, name: "L'Arolle", par: 4, si: 10, path: [[0, 0], [0, -210], [48, -355]], fw: 36, fwStart: 80,
    tees: { back: 20, forward: 38 }, elev: [[0, 0], [355, -3]], hill: -0.14,
    green: { r: 14, sx: 1, sz: 1.1, rot: -0.5, slope: [-0.008, 0.006] },
    bunkers: [{ x: 26, z: -210, rx: 8, rz: 5, rot: -0.3 }, { x: 62, z: -358, r: 4 }],
    trees: [[32, -175, 13, 10]], cart: -1 },
  // 13: downhill towards the glacier
  { n: 13, name: 'Le Glacier', par: 3, si: 14, path: [[0, 0], [-4, -200]], fw: 30, fwStart: 400,
    tees: { back: 15, forward: 28 }, elev: [[0, 15], [40, 14], [190, 0]],
    green: { r: 15, sx: 1.1, sz: 1, rot: -0.2, slope: [-0.006, 0.01] },
    bunkers: [{ x: -22, z: -196, r: 4.5 }, { x: 20, z: -205, r: 4.5 }, { x: -4, z: -180, rx: 7, rz: 2.6, rot: 0 }], cart: 1 },
  // 14: a dogleg right past the old chalet, the bisse short of the green
  { n: 14, name: 'Le Chalet', par: 4, si: 2, path: [[0, 0], [-4, -230], [60, -405]], fw: 36, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[0, 0], [405, 4]], hill: 0.12,
    green: { r: 14, sx: 1.1, sz: 0.95, rot: 0.4, slope: [0.008, 0.006] },
    water: [bisse(-340, -60, 160, 2.4)],
    bunkers: [{ x: -26, z: -235, rx: 8, rz: 5, rot: 0.3 }, { x: 76, z: -398, r: 4.5 }], cart: -1 },
  // 15: short, uphill, where the marmots whistle
  { n: 15, name: 'Les Marmottes', par: 4, si: 16, path: [[0, 0], [12, -160], [2, -318]], fw: 34, fwStart: 70,
    tees: { back: 18, forward: 35 }, elev: [[0, 0], [318, 12]],
    green: { r: 13, sx: 1, sz: 1.05, rot: 0, slope: [0.01, 0.01] },
    bunkers: [{ x: -14, z: -305, r: 4.5 }, { x: 18, z: -312, r: 4 }, { x: 4, z: -255, rx: 6, rz: 3, rot: 0.2 }], cart: 1 },
  // 16: a big downhill drive from a high tee, then down the combe; the bisse crosses before the green
  { n: 16, name: 'La Combe', par: 5, si: 8, path: [[0, 0], [-8, -240], [20, -380], [4, -510]], fw: 40, fwStart: 90,
    tees: { back: 25, forward: 45 }, elev: [[0, 28], [40, 26], [260, 6], [510, 0]], hill: -0.08,
    green: { r: 15, sx: 0.95, sz: 1.15, rot: -0.1, slope: [-0.006, -0.01] },
    water: [bisse(-455, -120, 120, 2.6)],
    bunkers: [{ x: -26, z: -250, rx: 8, rz: 5, rot: 0.2 }, { x: 18, z: -506, r: 4.5 }], cart: -1 },
  // 17: a little uphill to a green under the bell tower
  { n: 17, name: 'Le Clocher', par: 3, si: 18, path: [[0, 0], [6, -150]], fw: 28, fwStart: 400,
    tees: { back: 12, forward: 22 }, elev: [[0, 0], [150, 5]],
    green: { r: 13, sx: 1.05, sz: 1, rot: 0.25, slope: [0.006, 0.012] },
    bunkers: [{ x: -12, z: -142, r: 4 }, { x: 22, z: -150, r: 4 }, { x: 6, z: -166, rx: 7, rz: 3, rot: 0 }], cart: 1, chapel: true },
  // 18: home, downhill towards the clubhouse, a stream in front of a big green
  { n: 18, name: 'Le Retour', par: 4, si: 12, path: [[0, 0], [-10, -170], [4, -420]], fw: 40, fwStart: 80,
    tees: { back: 22, forward: 40 }, elev: [[0, 14], [60, 12], [420, 0]],
    green: { r: 18, sx: 1.15, sz: 1, rot: 0.1, slope: [0.006, 0.008] },
    water: [{ creek: [[-120, -380], [-60, -388], [0, -381], [60, -389], [120, -383]], w: 4 }],
    bunkers: [{ x: -26, z: -425, r: 5 }, { x: 28, z: -432, r: 4.5 }], cart: 1, club: 'green' },
].map(h => Object.assign({}, A, h));
