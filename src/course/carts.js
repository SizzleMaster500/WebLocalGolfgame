// carts.js: who sits where. Carts are shared: anyone can drive any free cart.
//
// The seats are part of the hole state (roundState.js, H.carts), so online the host decides: a
// player asks for a seat, the host answers in the next state. Each cart has a driver's seat, a
// passenger seat and two places for bags on the back. A player's bag goes onto whichever cart they
// get into, and stays there when they walk off, until they get into another one.
//
// seats: [{ driver: pid|null, passenger: pid|null, bags: [pid, ...] }, ...] (index = cart id)

// One cart for every two players, rounded up, and at least 2
export const cartCount = n => Math.max(2, Math.ceil(n / 2));

// The seats at the start of a hole: everyone on foot, bags two to a cart in player order
export function newSeats(n) {
  const seats = Array.from({ length: cartCount(n) }, () => ({ driver: null, passenger: null, bags: [] }));
  for (let i = 0; i < n; i++) seats[Math.floor(i / 2) % seats.length].bags.push(i);
  return seats;
}

// Where a player is sitting: { cid, seat: 'driver'|'passenger' }, or null on foot
export function seatOf(seats, pid) {
  for (let i = 0; i < seats.length; i++) {
    if (seats[i].driver === pid) return { cid: i, seat: 'driver' };
    if (seats[i].passenger === pid) return { cid: i, seat: 'passenger' };
  }
  return null;
}
// The cart a player's bag is on
export const bagCart = (seats, pid) => seats.findIndex(c => c.bags.includes(pid));

// Get out. Returns true if they were sitting somewhere.
export function leaveSeat(seats, pid) {
  const s = seatOf(seats, pid); if (!s) return false;
  seats[s.cid][s.seat] = null; return true;
}

// Get into cart cid: the driver's seat if it's free (and wanted), otherwise the passenger seat if
// that's free. Returns the seat taken, or null if the cart is full (then nothing changes).
// Two players asking at the same moment: the host handles one after the other, so the second
// finds the driver's seat taken and gets the passenger seat.
export function claimSeat(seats, cid, pid, want = 'driver') {
  const c = seats[cid]; if (!c) return null;
  const now = seatOf(seats, pid); if (now && now.cid === cid) return now.seat; // already in this cart
  let seat = null;
  if (want === 'driver' && c.driver == null) seat = 'driver';
  else if (c.passenger == null) seat = 'passenger';
  else if (c.driver == null) seat = 'driver';
  if (!seat) return null;
  leaveSeat(seats, pid);
  c[seat] = pid;
  moveBag(seats, cid, pid);
  return seat;
}

// Passenger slides over into the empty driver's seat. Returns true if they did.
export function slideOver(seats, pid) {
  const s = seatOf(seats, pid); if (!s || s.seat !== 'passenger') return false;
  const c = seats[s.cid]; if (c.driver != null) return false;
  c.driver = pid; c.passenger = null; return true;
}

// A player's bag goes onto cart cid. If both places there are taken, the bag of someone who isn't
// sitting in that cart moves to a cart with room (there's always one: two places per two players).
export function moveBag(seats, cid, pid) {
  for (const c of seats) { const i = c.bags.indexOf(pid); if (i >= 0) c.bags.splice(i, 1); }
  const c = seats[cid]; c.bags.push(pid);
  if (c.bags.length > 2) {
    const out = c.bags.find(b => b !== c.driver && b !== c.passenger && b !== pid) ?? c.bags.find(b => b !== pid);
    c.bags.splice(c.bags.indexOf(out), 1);
    const room = seats.find(o => o !== c && o.bags.length < 2) || seats.find(o => o !== c);
    room.bags.push(out);
  }
}
