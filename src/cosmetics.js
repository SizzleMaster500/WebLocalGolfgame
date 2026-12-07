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
  shafts: {
    steel: { name: 'Steel', color: 0xc9ced6 },
    graphite: { name: 'Graphite', color: 0x2b2f36 },
    blue: { name: 'Blue graphite', color: 0x2a5bd7 },
  },
  grips: {
    black: { name: 'Black', color: 0x1d1f23 },
    red: { name: 'Red', color: 0xc8352a },
    white: { name: 'White', color: 0xeeeeea },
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
export const DEFAULT_LOOK = { cap: 'white', trousers: 'navy', clubHeads: 'classic', shaft: 'steel', grip: 'black', bag: 'classic', cart: 'white' };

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
  };
}
