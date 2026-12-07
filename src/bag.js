// bag.js: which 14 clubs a player carries. The rules allow 14; there are 15 clubs, so one stays home.
import { CLUBS, clubById } from './physics.js';
import { settings } from './settings.js';

export const BAG_SIZE = 14;
export const DEFAULT_BAG = CLUBS.filter(c => c.id !== '3i').map(c => c.id);

// Returns the bag as club objects, longest first, putter last.
export function getBag(ids = settings.bag) {
  let list = Array.isArray(ids) ? ids.filter(id => clubById(id)) : DEFAULT_BAG;
  if (!list.includes('P')) list = list.concat('P');
  if (list.length !== BAG_SIZE) list = DEFAULT_BAG;
  return CLUBS.filter(c => list.includes(c.id));
}
