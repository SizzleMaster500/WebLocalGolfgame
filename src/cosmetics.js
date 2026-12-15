// cosmetics.js: every "look" in the game in one place. The golfer, clubs, bag, cart and ball read
// their colours and shapes from here, so a new skin is just a new entry below. Everything is
// cosmetic only; a few (marked earn) are unlocked by achievements (achievements.js), the rest from the start: no payments, no accounts, no loot boxes. Club models
// are looks only: every model of a club plays exactly the same (physics.js never sees the look).
// The Locker room (lockerRoom.js) picks them; a player's choices are their `look` (ids only), saved
// in the browser and sent to the others online, where sanitizeLook() checks every id.
// Our own names and generic shapes throughout: no real brands, logos or model names.

// Colours to pick from (cloth, bags, carts)
export const PALETTE = {
  white: { name: 'White', color: 0xf4f4f0 }, black: { name: 'Black', color: 0x1d1f23 }, navy: { name: 'Navy', color: 0x24304f },
  red: { name: 'Red', color: 0xd23a2a }, blue: { name: 'Blue', color: 0x2a6fd7 }, sky: { name: 'Sky', color: 0x6fb6e8 },
  green: { name: 'Club green', color: 0x1f7a3a }, lime: { name: 'Lime', color: 0x9ccf3a }, yellow: { name: 'Yellow', color: 0xf2c230 },
  orange: { name: 'Orange', color: 0xf0802a }, pink: { name: 'Pink', color: 0xec7aa8 }, purple: { name: 'Purple', color: 0x7d4fc9 },
  grey: { name: 'Grey', color: 0x8a9099 }, stone: { name: 'Stone', color: 0xc9b99a }, charcoal: { name: 'Charcoal', color: 0x3b3f46 },
  brown: { name: 'Brown', color: 0x6b4428 },
};
// Colours that have to be earned (achievements.js unlocks them in the Locker room), on top of the palette
const EARNED = { gold: { name: 'Gold', color: 0xd9a828, earn: true } };
const pal = (id, fallback) => (PALETTE[id] || EARNED[id] || PALETTE[fallback]).color;

export const COSMETICS = {
  // ---- the golfer ----
  shirtPatterns: { plain: { name: 'Plain' }, stripes: { name: 'Thin stripes' }, twotone: { name: 'Two-tone shoulders' }, blazer: { name: "Champion's blazer", earn: true } },
  caps: PALETTE, brims: Object.assign({ match: { name: 'Same as cap' } }, PALETTE), collars: Object.assign({ match: { name: 'Same as shirt' } }, PALETTE),
  capLogos: { auto: { name: 'Automatic' }, light: { name: 'Light logo' }, dark: { name: 'Dark logo' }, crest: { name: 'Gold crest', earn: true } },
  hairStyles: { short: { name: 'Short' }, long: { name: 'Long, loose' }, ponytail: { name: 'Ponytail' }, braid: { name: 'Long braid' }, bun: { name: 'Bun' } },
  hairColors: {
    brown: { name: 'Brown', color: 0x4a3322 }, black: { name: 'Black', color: 0x17141a }, blonde: { name: 'Blonde', color: 0xe3c068 }, red: { name: 'Ginger', color: 0xb5482a },
    auburn: { name: 'Auburn', color: 0x7a3320 }, grey: { name: 'Silver', color: 0xb9bdc4 }, pink: { name: 'Pink', color: 0xec7aa8 }, blue: { name: 'Blue', color: 0x2a6fd7 },
  },
  bottoms: { trousers: { name: 'Trousers' }, skort: { name: 'Skort (short skirt)' } },
  trousers: { navy: PALETTE.navy, stone: PALETTE.stone, charcoal: PALETTE.charcoal, white: PALETTE.white, black: PALETTE.black, grey: PALETTE.grey },
  // ---- clubs (render/clubModels.js) ----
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
  wedges: { match: { name: 'Match the irons' }, tour: { name: 'Tour Wedge (raw)' } },
  finishes: { chrome: { name: 'Chrome' }, satin: { name: 'Satin' }, black: { name: 'Black' }, copper: { name: 'Copper' }, gold: { name: 'Gold' }, champion: { name: 'Champion gold', earn: true } },
  accents: PALETTE,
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
  // ---- bag ----
  bagTypes: {
    stand: { name: 'Stand bag' },     // slim, with two legs that fold out when it's put down
    cart: { name: 'Cart bag' },       // rounder, more pockets
    staff: { name: 'Tour staff bag' }, // big and shiny, with a large logo panel
  },
  bagPatterns: { plain: { name: 'Plain' }, band: { name: 'Band' }, stripes: { name: 'Stripes' }, twotone: { name: 'Two-tone' }, tour: { name: 'Tour stripes', earn: true } },
  bagColors: Object.assign({}, PALETTE, EARNED),
  // ---- cart ----
  cartColors: Object.assign({}, PALETTE, EARNED),
  wheels: { standard: { name: 'Standard' }, chrome: { name: 'Chrome' } },
  // ---- ball ----
  balls: {
    white: { name: 'White', color: 0xffffff }, yellow: { name: 'Yellow', color: 0xf6e04a }, orange: { name: 'Orange', color: 0xff9a3c },
    pink: { name: 'Pink', color: 0xff8fc0 }, green: { name: 'Green', color: 0x7fe07a }, blue: { name: 'Blue', color: 0x6fb2ff },
    mattered: { name: 'Matte red', color: 0xd8463a, matte: true }, panda: { name: 'Panda', color: 0xffffff, panda: true },
    gold: { name: 'Gold', color: 0xe8c04a, earn: true }, midnight: { name: 'Midnight', color: 0x2a2d36, earn: true }, pearl: { name: 'Pearl', color: 0xf3ecdc, earn: true },
  },
  // looks only: the physics always uses a regulation ball
  ballSizes: { normal: { name: 'Regulation', size: 1 }, big: { name: 'Big (2x)', size: 2 }, huge: { name: 'Huge (3.5x)', size: 3.5 }, beach: { name: 'Beach ball (6x)', size: 6 } },
  ballLines: Object.assign({ none: { name: 'No line' } }, PALETTE),
  trails: Object.assign({ player: { name: 'My colour' } }, PALETTE, EARNED),
  // ---- older looks (the simple far-away clubs and the range) ----
  clubHeads: {
    classic: { name: 'Classic', wood: 0x22262d, fairwayWood: 0x2c3e5a, face: 0xb8bec7, iron: 0xd7dde3, cavity: 0x8a96a3, putter: 0x9aa1aa, putterBack: 0x3a3f47, accent: 0xe8412c },
  },
};

// The look every player starts with (ids). The shirt follows the colour the player chose.
export const DEFAULT_LOOK = {
  shirtPattern: 'plain', collar: 'match', cap: 'white', brim: 'match', capLogo: 'auto', trousers: 'navy', hairStyle: 'short', hairColor: 'brown', bottoms: 'trousers',
  driver: 'classic', iron: 'cavity', putter: 'blade', wedge: 'match', finishWoods: 'chrome', finishIrons: 'chrome', finishPutter: 'satin', accent: 'red',
  shaft: 'steel', grip: 'black',
  bagType: 'cart', bagColor: 'navy', bagTrim: 'white', bagPattern: 'band',
  cartBody: 'white', cartRoof: 'green', cartSeat: 'brown', wheels: 'standard', plate: '',
  ball: 'white', ballSize: 'normal', ballLine: 'none', trail: 'player',
};
// which list each look id is checked against
const LISTS = {
  shirtPattern: 'shirtPatterns', collar: 'collars', cap: 'caps', brim: 'brims', capLogo: 'capLogos', trousers: 'trousers', hairStyle: 'hairStyles', hairColor: 'hairColors', bottoms: 'bottoms',
  driver: 'drivers', iron: 'irons', putter: 'putters', wedge: 'wedges', finishWoods: 'finishes', finishIrons: 'finishes', finishPutter: 'finishes', accent: 'accents',
  shaft: 'shafts', grip: 'grips', bagType: 'bagTypes', bagColor: 'bagColors', bagTrim: 'bagColors', bagPattern: 'bagPatterns',
  cartBody: 'cartColors', cartRoof: 'cartColors', cartSeat: 'cartColors', wheels: 'wheels', ball: 'balls', ballSize: 'ballSizes', ballLine: 'ballLines', trail: 'trails',
};
// The number plate: up to 8 letters, numbers, spaces or dashes. (Drawn as text, never as HTML.)
export const cleanPlate = t => String(t == null ? '' : t).toUpperCase().replace(/[^A-Z0-9 \-]/g, '').slice(0, 8);

// Check a look (yours, a saved one, or one sent by another player): anything unknown becomes the default
export function sanitizeLook(look) {
  const out = {}, src = look && typeof look === 'object' ? look : {};
  for (const [k, list] of Object.entries(LISTS)) { const v = src[k]; out[k] = typeof v === 'string' && Object.prototype.hasOwnProperty.call(COSMETICS[list], v) ? v : DEFAULT_LOOK[k]; }
  out.plate = cleanPlate(src.plate);
  return out;
}
// A random look (the Locker room's Randomise)
export function randomLook(rnd = Math.random) {
  const out = {};
  for (const [k, list] of Object.entries(LISTS)) { const ids = Object.keys(COSMETICS[list]).filter(id => !COSMETICS[list][id].earn); out[k] = ids[Math.floor(rnd() * ids.length)]; } // (never an item still to be earned)
  out.plate = ''; return out;
}
// The choices for one look id, as [id, name] (the Locker room's tiles)
export const choicesFor = k => Object.entries(COSMETICS[LISTS[k]]).map(([id, v]) => [id, v.name, v.color, v.earn ? `${LISTS[k]}:${id}` : null]); // (the 4th: the item to earn, if it has to be)

// Bags and carts given out by player number when nobody chose (easy to tell apart in local play)
const BAG_BY_PLAYER = [['navy', 'white'], ['white', 'red'], ['green', 'stone'], ['black', 'yellow']], CART_BY_PLAYER = [['white', 'green'], ['green', 'white'], ['red', 'black'], ['sky', 'white']];

// The full look for a player, as colours and shapes
export function resolveLook(player = {}, index = 0) {
  const chosen = player.look || {};
  const ids = sanitizeLook(Object.assign({}, DEFAULT_LOOK,
    chosen.bagColor ? {} : { bagColor: BAG_BY_PLAYER[index % 4][0], bagTrim: BAG_BY_PLAYER[index % 4][1] },
    chosen.cartBody ? {} : { cartBody: CART_BY_PLAYER[index % 4][0], cartRoof: CART_BY_PLAYER[index % 4][1] }, chosen));
  const C = COSMETICS, shirt = player.color || '#e8412c', cap = pal(ids.cap, 'white');
  const shirtHex = parseInt(String(shirt).replace('#', ''), 16) || 0xe8412c;
  return {
    ids,
    shirt, shirtPattern: ids.shirtPattern, collar: ids.collar === 'match' ? shirt : pal(ids.collar, 'white'),
    cap, brim: ids.brim === 'match' ? cap : pal(ids.brim, 'white'), capLogo: ids.capLogo === 'auto' ? null : ids.capLogo,
    trousers: pal(ids.trousers, 'navy'), hairStyle: ids.hairStyle, hairColor: C.hairColors[ids.hairColor].color, bottoms: ids.bottoms,
    shaft: C.shafts[ids.shaft].color, grip: C.grips[ids.grip].color,
    clubHeads: C.clubHeads.classic,
    // the clubs (render/clubModels.js): models, finishes, shaft and grip
    clubs: {
      driver: ids.driver, iron: ids.iron, putter: ids.putter, wedgeModel: ids.wedge,
      finishWoods: ids.finishWoods, finishIrons: ids.finishIrons, finishPutter: ids.finishPutter,
      accent: pal(ids.accent, 'red'), shaftKind: C.shafts[ids.shaft].kind, shaftColor: C.shafts[ids.shaft].color,
      grip: C.grips[ids.grip].color, gripBand: C.grips[ids.grip].band,
    },
    bag: { type: ids.bagType, body: pal(ids.bagColor, 'navy'), trim: pal(ids.bagTrim, 'white'), pattern: ids.bagPattern },
    cart: { body: pal(ids.cartBody, 'white'), roof: pal(ids.cartRoof, 'green'), seat: pal(ids.cartSeat, 'brown'), trim: 0x2b2f33, wheels: ids.wheels, plate: ids.plate || '' },
    ball: Object.assign({}, C.balls[ids.ball], { line: ids.ballLine === 'none' ? null : pal(ids.ballLine, 'red'), size: C.ballSizes[ids.ballSize].size }),
    trail: ids.trail === 'player' ? shirt : '#' + pal(ids.trail, 'white').toString(16).padStart(6, '0'),
    shirtHex,
  };
}
