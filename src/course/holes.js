// holes.js: the 18 holes of "Fairway Friends Golf Club", as data.
//
// Each hole is laid out in its own local space: the middle tee is at (0, 0) and the hole plays
// roughly towards -z (x is to the right). Distances are in metres.
//   path      centre line from the middle tee to the middle of the green
//   fw        fairway width; fwStart: how far from the middle tee the fairway begins
//   tees      how far the back tee sits behind, and the forward tee ahead of, the middle tee;
//             champ: the championship tee (default: 20 m behind the back tee, 12 m on par 3s)
//   elev      height profile along the hole: [[distance, height], ...] (smoothly joined)
//   green     r: radius, sx/sz: stretch, rot: turn (radians), slope: [dh/dx, dh/dz],
//             tier: an optional step { dir: [x, z], h } across the green
//   bunkers   { x, z, r } circles or { x, z, rx, rz, rot } ellipses; waste: true for a waste area
//   water     ponds (circles/ellipses) and creeks { creek: [[x, z], ...], w }
//   ob        'left' or 'right': out of bounds (white stakes) along that side
//   trees     extra clumps [x, z, radius, count]; treeDensity scales the tree lines
//   cart      which side the cart path runs on (-1 left, 1 right)
//   club      'tee' / 'green': where the clubhouse and putting green sit for this hole
//   greenPattern  'checker' (default: soft diamond checkerboard mowing) or 'plain' (an even cut)

export const COURSE_NAME = 'Fairway Friends Golf Club';

export const HOLES = [
  { n: 1, name: 'First Light', par: 4, si: 12, path: [[0, 0], [-6, -110], [-12, -220], [8, -340]], fw: 44, fwStart: 70,
    tees: { back: 20, forward: 40 }, green: { r: 15, sx: 1.1, sz: 0.95, rot: 0.2, slope: [0.008, -0.01] },
    bunkers: [{ x: -8, z: -334, rx: 6, rz: 4, rot: 0.5 }, { x: 24, z: -348, rx: 5, rz: 4, rot: -0.4 }],
    cart: 1, club: 'tee' },
  { n: 2, name: 'Bending Birches', par: 5, si: 5, path: [[0, 0], [0, -245], [55, -320], [95, -465]], fw: 40, fwStart: 75,
    tees: { back: 25, forward: 45 }, green: { r: 15, sx: 0.9, sz: 1.15, rot: -0.25, slope: [-0.01, 0.008] },
    bunkers: [{ x: -13, z: -231, rx: 8, rz: 5, rot: 0.2 }, { x: 36, z: -253, rx: 7, rz: 5, rot: -0.6 }, { x: 78, z: -460, r: 5 }, { x: 108, z: -478, r: 4.5 }],
    trees: [[38, -228, 14, 9]], cart: -1 },
  { n: 3, name: 'Duck Pond', par: 3, si: 17, path: [[0, 0], [4, -150]], fw: 30, fwStart: 128,
    tees: { back: 14, forward: 22 }, green: { r: 14, sx: 1.35, sz: 0.8, rot: 0.55, slope: [0.006, 0.012] },
    water: [{ x: 1, z: -86, rx: 24, rz: 30, rot: 0.15 }],
    bunkers: [{ x: 4, z: -170, rx: 9, rz: 3.5, rot: 0.5 }], cart: 1 },
  { n: 4, name: 'The Climb', par: 4, si: 2, path: [[0, 0], [12, -130], [16, -250], [-14, -375]], fw: 36, fwStart: 80,
    tees: { back: 20, forward: 38 }, elev: [[0, 0], [120, 2], [375, 12]],
    green: { r: 16, sx: 0.95, sz: 1.2, rot: 0.1, slope: [0.004, 0.008], tier: { dir: [0, -1], h: 0.4 } },
    bunkers: [{ x: -34, z: -366, r: 5 }, { x: 6, z: -360, rx: 5, rz: 3.5, rot: 0.3 }], cart: -1 },
  { n: 5, name: 'Temptation', par: 4, si: 14, path: [[0, 0], [18, -140], [-4, -290]], fw: 34, fwStart: 70,
    tees: { back: 18, forward: 35 }, green: { r: 13, sx: 1, sz: 1.05, rot: 0, slope: [0.01, 0.006] },
    bunkers: [{ x: -21, z: -286, r: 4.5 }, { x: 13, z: -280, r: 4.5 }, { x: -4, z: -309, rx: 7, rz: 3.5, rot: 0 }, { x: -10, z: -270, r: 4 }, { x: 4, z: -269, r: 3.5 }],
    cart: 1 },
  { n: 6, name: 'Lookout', par: 3, si: 13, path: [[0, 0], [-6, -175]], fw: 30, fwStart: 140,
    tees: { back: 14, forward: 25 }, elev: [[0, 13], [40, 11], [150, 0]],
    green: { r: 15, sx: 1.15, sz: 0.95, rot: -0.3, slope: [-0.008, 0.01] },
    bunkers: [{ x: -26, z: -170, r: 5 }, { x: 12, z: -182, r: 5 }], cart: -1 },
  { n: 7, name: 'Willow Bend', par: 4, si: 3, path: [[0, 0], [0, -225], [-72, -378]], fw: 36, fwStart: 80,
    tees: { back: 22, forward: 40 }, green: { r: 14, sx: 1.05, sz: 1, rot: 0.4, slope: [0.01, -0.006] },
    water: [{ creek: [[-110, -330], [-70, -350], [-40, -352], [0, -340], [40, -350]], w: 5 }],
    bunkers: [{ x: -90, z: -372, r: 4.5 }],
    trees: [[-34, -205, 16, 14], [-48, -260, 12, 8]], cart: 1 },
  { n: 8, name: 'Mill Creek', par: 5, si: 7, path: [[0, 0], [-14, -150], [6, -262], [30, -380], [-10, -505]], fw: 40, fwStart: 80,
    tees: { back: 25, forward: 45 }, green: { r: 15, sx: 0.95, sz: 1.1, rot: -0.15, slope: [-0.006, -0.012] },
    water: [{ creek: [[-80, -250], [-30, -262], [10, -256], [50, -268], [90, -260]], w: 6 }],
    bunkers: [{ x: 43, z: -377, rx: 8, rz: 5, rot: 0.3 }, { x: -28, z: -500, r: 5 }],
    cart: -1 },
  { n: 9, name: 'Homeward', par: 4, si: 10, path: [[0, 0], [-18, -120], [-22, -230], [0, -365]], fw: 38, fwStart: 75,
    tees: { back: 20, forward: 38 }, green: { r: 15, sx: 1.1, sz: 1, rot: 0.15, slope: [0.008, 0.008] },
    bunkers: [{ x: -18, z: -360, r: 5 }, { x: 18, z: -372, r: 5 }, { x: -1, z: -205, rx: 7, rz: 5, rot: 0.4 }],
    cart: 1, club: 'green' },
  { n: 10, name: 'The Avenue', par: 4, si: 9, path: [[0, 0], [-8, -180], [6, -355]], fw: 27, fwStart: 70,
    tees: { back: 20, forward: 36 }, treeDensity: 2.2, rough: 9,
    green: { r: 13, sx: 1, sz: 1.15, rot: 0.05, slope: [-0.01, 0.006] },
    bunkers: [{ x: -12, z: -348, r: 4 }, { x: 22, z: -356, r: 4 }], cart: -1, club: 'tee' },
  { n: 11, name: 'Lily Pad', par: 3, si: 18, path: [[0, 0], [-3, -135]], fw: 26, fwStart: 400,
    tees: { back: 12, forward: 20 }, island: { r: 30 },
    green: { r: 13, sx: 1.05, sz: 1, rot: 0.3, slope: [0.006, -0.006] },
    bunkers: [{ x: -12, z: -148, r: 3 }], cart: 1 },
  { n: 12, name: 'Snake', par: 5, si: 4, path: [[0, 0], [0, -170], [45, -300], [22, -462]], fw: 36, fwStart: 80,
    tees: { back: 25, forward: 45 }, ob: 'left',
    green: { r: 14, sx: 0.9, sz: 1.2, rot: 0.2, slope: [0.01, 0.005] },
    bunkers: [{ x: 28, z: -185, rx: 8, rz: 5, rot: -0.5 }, { x: 19, z: -321, r: 6 }, { x: 4, z: -455, r: 4.5 }, { x: 40, z: -470, r: 4.5 }],
    cart: 1 },
  { n: 13, name: 'Headwind Hill', par: 4, si: 1, path: [[0, 0], [-10, -200], [4, -410]], fw: 34, fwStart: 80, wind: 'into',
    tees: { back: 22, forward: 45 }, elev: [[0, 0], [150, 2], [410, 10]],
    green: { r: 14, sx: 1, sz: 1.1, rot: -0.1, slope: [0.006, 0.014] },
    bunkers: [{ x: -27, z: -230, rx: 8, rz: 5, rot: 0.2 }, { x: 12, z: -250, rx: 8, rz: 5, rot: -0.2 }, { x: -12, z: -398, r: 4.5 }], cart: -1 },
  { n: 14, name: 'Lakeside', par: 4, si: 11, path: [[0, 0], [-14, -160], [-5, -320]], fw: 36, fwStart: 70,
    tees: { back: 20, forward: 36 }, elev: [[0, 9], [60, 8], [320, 0]],
    green: { r: 14, sx: 1.1, sz: 0.95, rot: 0.25, slope: [0.012, 0.004] },
    water: [{ x: 40, z: -190, rx: 18, rz: 115, rot: 0.03 }],
    bunkers: [{ x: -24, z: -315, r: 5 }], cart: -1 },
  { n: 15, name: 'Sahara', par: 3, si: 15, path: [[0, 0], [6, -190]], fw: 30, fwStart: 158,
    tees: { back: 15, forward: 28 }, green: { r: 15, sx: 1.1, sz: 1, rot: -0.2, slope: [-0.006, 0.01] },
    bunkers: [{ x: 2, z: -100, rx: 26, rz: 46, rot: 0.1, waste: true }, { x: 26, z: -192, r: 4.5 }], cart: 1 },
  { n: 16, name: 'The Corner', par: 4, si: 8, path: [[0, 0], [0, -230], [60, -370]], fw: 36, fwStart: 80,
    tees: { back: 22, forward: 40 }, green: { r: 14, sx: 1, sz: 1.1, rot: -0.5, slope: [-0.01, 0.006] },
    bunkers: [{ x: 29, z: -230, rx: 9, rz: 6, rot: -0.3 }, { x: 44, z: -372, r: 4.5 }, { x: 74, z: -360, r: 4 }],
    trees: [[38, -195, 14, 10]], cart: -1 },
  { n: 17, name: 'Peninsula', par: 5, si: 16, path: [[0, 0], [-18, -150], [-5, -280], [10, -520]], fw: 40, fwStart: 80,
    tees: { back: 25, forward: 48 }, elev: [[0, 10], [270, 10], [420, 0]],
    green: { r: 14, sx: 1, sz: 1, rot: 0, slope: [0.004, -0.01] },
    water: [{ x: -22, z: -522, rx: 14, rz: 34, rot: 0 }, { x: 42, z: -522, rx: 14, rz: 34, rot: 0 }, { x: 10, z: -553, rx: 44, rz: 13, rot: 0 }],
    bunkers: [{ x: -20, z: -330, rx: 7, rz: 5, rot: 0.3 }], cart: 1 },
  { n: 18, name: 'Clubhouse Return', par: 4, si: 6, path: [[0, 0], [16, -110], [10, -240], [-4, -400]], fw: 38, fwStart: 80,
    tees: { back: 22, forward: 40 }, green: { r: 15, sx: 1.15, sz: 1, rot: 0.3, slope: [0.01, 0.004] },
    water: [{ x: -45, z: -394, rx: 14, rz: 28, rot: 0.1 }],
    bunkers: [{ x: 18, z: -404, r: 5 }, { x: -6, z: -220, rx: 7, rz: 4, rot: 0.3 }], cart: 1, club: 'green' },
];

export const TEE_NAMES = { forward: 'Forward', middle: 'Middle', back: 'Back', championship: 'Championship' };
export const TEE_COLORS = { forward: 0xe8412c, middle: 0xffffff, back: 0x2a7bff, championship: 0x16181c };
