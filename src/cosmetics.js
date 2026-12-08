// cosmetics.js: every "look" in the game in one place: shirts, caps, trousers, club heads, shafts,
// grips, bags and golf carts. The golfer, clubs, bag and cart read their colours from here, so a
// new skin is just a new entry below. (Later: a Locker room screen to pick them, unlocked by
// achievements, saved in localStorage and sent to the other players in online play.)

export const COSMETICS = {
  caps: {
    white: { name: 'White cap', color: 0xffffff },
    navy: { name: 'Navy cap', color: 0x24304f },
    green: { name: 'Club green cap', color: 0x1f7a3a },
    red: { name: 'Red cap', color: 0xd23a2a },
  },
  trousers: {
    navy: { name: 'Navy', color: 0x2b3550 },
    stone: { name: 'Stone', color: 0xc9b99a },
    charcoal: { name: 'Charcoal', color: 0x3b3f46 },
    white: { name: 'White', color: 0xeeeeea },
  },
  clubHeads: {
    classic: { name: 'Classic', wood: 0x22262d, fairwayWood: 0x2c3e5a, face: 0xb8bec7, iron: 0xd7dde3, cavity: 0x8a96a3, putter: 0x9aa1aa, putterBack: 0x3a3f47, accent: 0xe8412c },
    blackout: { name: 'Blackout', wood: 0x15171a, fairwayWood: 0x15171a, face: 0x4a4f57, iron: 0x3a3e44, cavity: 0x1d2024, putter: 0x2a2d31, putterBack: 0x15171a, accent: 0x9cff57 },
    gold: { name: 'Gold', wood: 0x3a2a12, fairwayWood: 0x3a2a12, face: 0xe0c070, iron: 0xe6c66a, cavity: 0xb08a3a, putter: 0xe0c070, putterBack: 0x5a4320, accent: 0xffffff },
  },
  // Club models: looks only. Every model of a club plays exactly the same (physics.js doesn't know them).
  // Built by render/clubModels.js. Our own names and generic shapes, no real brands.
  putters: {
    blade: { name: 'Classic Blade', builder: 'blade' },          // heel-toe weighted blade, plumber's neck, one sight line
    'blade-flow': { name: 'Flow Blade', builder: 'blade-flow' }, // slimmer, softer back, short slant neck, sight dot
    wing: { name: 'Wing Mallet', builder: 'wing' },              // high-MOI mallet with two wings and a long line
    fang: { name: 'Fork Mallet', builder: 'fang' },              // two prongs, open middle, two lines
    round: { name: 'Half-Moon Mallet', builder: 'round' },       // rounded half-moon, one line, centre neck
  },
  drivers: {
    classic: { name: 'Classic', builder: 'classic' },     // deep, rounded pear, glossy black crown
    carbon: { name: 'Carbon', builder: 'carbon' },        // shallower, more triangular, carbon weave crown
    retro: { name: 'Persimmon', builder: 'retro' },       // small, deep, wood grain, face insert
  },
  irons: {
    blade: { name: 'Muscle Back', builder: 'blade' },
    cavity: { name: 'Cavity Back', builder: 'cavity' },
    wide: { name: 'Game Improvement', builder: 'wide' },
  },
  wedges: {
    match: { name: 'Match the irons' },
    tour: { name: 'Tour Wedge (raw)' },
  },
  finishes: {
    chrome: { name: 'Chrome' }, satin: { name: 'Satin' }, black: { name: 'Black' }, copper: { name: 'Copper' }, gold: { name: 'Gold' },
  },
  shafts: {
    steel: { name: 'Steel', color: 0xc9ced6, kind: 'steel' },
    graphite: { name: 'Graphite black', color: 0x2b2f36, kind: 'graphite' },
    blue: { name: 'Graphite colour', color: 0x2a5bd7, kind: 'graphite' },
  },
  grips: {
    black: { name: 'Black', color: 0x1d1f23, band: 0xffffff },
    red: { name: 'Red', color: 0xc8352a, band: 0x1d1f23 },
    white: { name: 'White', color: 0xeeeeea, band: 0x1d1f23 },
    blue: { name: 'Blue', color: 0x2a5bd7, band: 0xffffff },
    twotone: { name: 'Two-tone', color: 0x1d1f23, band: 0xe8412c },
  },
  bags: {
    classic: { name: 'Classic', body: 0x1f4e8c, trim: 0xffffff, pattern: 'band' },
    tour: { name: 'Tour', body: 0xf4f4ef, trim: 0xd23a2a, pattern: 'stripes' },
    forest: { name: 'Forest', body: 0x1f5a35, trim: 0xe8d9a8, pattern: 'band' },
    midnight: { name: 'Midnight', body: 0x1b1d24, trim: 0xffd23f, pattern: 'stripes' },
  },
  carts: {
    white: { name: 'Clubhouse white', body: 0xf2f2ec, roof: 0x2b6e3a, seat: 0x4a3426, trim: 0x2b2f33 },
    green: { name: 'Racing green', body: 0x1f6b3a, roof: 0xf2f2ec, seat: 0xe8d9a8, trim: 0x2b2f33 },
    red: { name: 'Red', body: 0xc8352a, roof: 0x22262d, seat: 0x22262d, trim: 0x22262d },
    blue: { name: 'Sky blue', body: 0x4aa6e0, roof: 0xf2f2ec, seat: 0x2b3550, trim: 0x2b2f33 },
  },
};

// The look every player starts with. The shirt follows the colour the player chose.
export const DEFAULT_LOOK = { cap: 'white', trousers: 'navy', clubHeads: 'classic', shaft: 'steel', grip: 'black', bag: 'classic', cart: 'white',
  driver: 'classic', iron: 'cavity', putter: 'blade', wedge: 'match', finishWoods: 'chrome', finishIrons: 'chrome', finishPutter: 'satin' };

// Bag and cart looks given out by player number, so carts are easy to tell apart in local play
const BAG_BY_PLAYER = ['classic', 'tour', 'forest', 'midnight'], CART_BY_PLAYER = ['white', 'green', 'red', 'blue'];

// The full look for a player: { shirt, cap, trousers, clubHeads, shaft, grip, bag, cart } as colours
export function resolveLook(player = {}, index = 0) {
  const ids = Object.assign({}, DEFAULT_LOOK, { bag: BAG_BY_PLAYER[index % 4], cart: CART_BY_PLAYER[index % 4] }, player.look || {});
  const C = COSMETICS;
  return {
    ids,
    shirt: player.color || '#e8412c',
    cap: (C.caps[ids.cap] || C.caps.white).color,
    trousers: (C.trousers[ids.trousers] || C.trousers.navy).color,
    clubHeads: C.clubHeads[ids.clubHeads] || C.clubHeads.classic,
    shaft: (C.shafts[ids.shaft] || C.shafts.steel).color,
    grip: (C.grips[ids.grip] || C.grips.black).color,
    bag: C.bags[ids.bag] || C.bags.classic,
    cart: C.carts[ids.cart] || C.carts.white,
    // the clubs (render/clubModels.js): models, finishes, shaft and grip
    clubs: {
      driver: C.drivers[ids.driver] ? ids.driver : 'classic', iron: C.irons[ids.iron] ? ids.iron : 'cavity', putter: C.putters[ids.putter] ? ids.putter : 'blade',
      wedgeModel: C.wedges[ids.wedge] ? ids.wedge : 'match',
      finishWoods: C.finishes[ids.finishWoods] ? ids.finishWoods : 'chrome', finishIrons: C.finishes[ids.finishIrons] ? ids.finishIrons : 'chrome', finishPutter: C.finishes[ids.finishPutter] ? ids.finishPutter : 'satin',
      accent: parseInt(String(player.color || '#e8412c').replace('#', ''), 16) || 0xe8412c,
      shaftKind: (C.shafts[ids.shaft] || C.shafts.steel).kind, shaftColor: (C.shafts[ids.shaft] || C.shafts.steel).color,
      grip: (C.grips[ids.grip] || C.grips.black).color, gripBand: (C.grips[ids.grip] || C.grips.black).band,
    },
  };
}
