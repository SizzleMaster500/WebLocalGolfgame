// beerCart.js: the beer cart that comes to you.
// One computer runs it (the host online, or this computer in a local game); everyone else only shows where it is.
//   potter: drives slowly up and down the cart path, pausing for a few seconds when it passes players.
//   go:     on its way to serve someone: called with J, or a player close by who walks or drives towards it.
//           It follows the cart path to the point nearest them, and may leave the path for the last 15 m
//           (fairway or rough only, never greens, tees, bunkers or water).
//   stop:   parked next to them, facing along the path. The driver waves and the horn goes "beep beep". It waits up to
//           20 s (30 s when called), or until everyone near it has a drink, then carries on.
//   back:   back to the path after serving someone off it.
// It never moves while a player near its way is at address in front of it: it waits until the shot is played.
//
// The host sends { x, z, yaw, speed, steer, mode, wave and horn counters, the queue with times } ten times a second;
// guests draw the cart about 100 ms behind, in between the last two updates, the same way as the other golfers.
export const BEER = { NEAR: 15, CLOSE: 6, WAIT_NEAR: 20, WAIT_CALL: 30, OFF_PATH: 15, SPEED: 3.6, GRAB: 4.5 };
const MODES = ['potter', 'pause', 'go', 'stop', 'back', 'hold'];
const OK_OFF = new Set(['fairway', 'rough', 'fringe']); // where it may leave the path (not 'green', 'tee', 'bunker', 'water', 'ob')

// the nearest point of a polyline to (x, z): its index, the distance, and the point
export function nearestOnPath(cp, x, z) {
  let best = { i: 0, d: Infinity, x: cp[0].x, z: cp[0].z };
  for (let i = 0; i < cp.length - 1; i++) {
    const a = cp[i], b = cp[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)), px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { i: t > 0.5 ? i + 1 : i, d, x: px, z: pz };
  }
  return best;
}
// the points to drive through along the path, from index i to index j
export function pathBetween(cp, i, j) { return i <= j ? cp.slice(i, j + 1) : cp.slice(j, i + 1).reverse(); }
const routeLen = (x, z, pts) => { let L = 0, px = x, pz = z; for (const p of pts) { L += Math.hypot(p.x - px, p.z - pz); px = p.x; pz = p.z; } return L; };

// A straight run from (ax, az) to (bx, bz) that stays on fairway or rough and clear of trees
export function clearRun(W, ax, az, bx, bz) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(L));
  for (let k = 1; k <= n; k++) {
    const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
    if (!OK_OFF.has(W.surf(x, z))) return false;
    if (W.trees && W.trees.some(t => Math.abs(t.x - x) < 1.6 && Math.abs(t.z - z) < 1.6)) return false;
  }
  return true;
}

export class BeerCart {
  // cart: a GolfCart (with the driver seated), H: hooks from course/play.js:
  //   players(): [{ pid, x, z, hasDrink, addressing: { bx, bz, yaw } | null }]  (only the ones it can serve)
  //   horn(), toast(html), me(): my pid (for the "on its way" line)
//   avoid(): golfers and carts to steer round, reset(): it got stuck and started again somewhere else,
//   notice(pid, metres): it can't get off the path to someone and waits on it this far away
  constructor(cart, driver, world, H) {
    this.cart = cart; this.driver = driver; this.W = world; this.H = H;
    this.mode = 'pause'; this.t = 0; this.pause = 3; this.dir = 1; this.queue = []; this.target = null;
    this.served = {}; this.passed = {}; this.track = {}; this.nobodyT = 0; this.waveN = 0; this.hornN = 0; this.waveT = 9;
    this.lastSeen = { wave: 0, horn: 0 }; this.buf = []; this.etas = [];
    this.i = nearestOnPath(world.cartPath, cart.x, cart.z).i;
    this.resetN = 0; this.fade = 1;
    cart.onReset = () => { this.resetN++; this.H.reset && this.H.reset(); };
  }
  get cp() { return this.W.cartPath; }
  // ---------- asking for it ----------
  call(pid) {
    if (this.target && this.target.pid === pid && (this.mode === 'go' || this.mode === 'stop')) return 'coming';
    if (this.queue.some(q => q.pid === pid)) return 'queued';
    this.queue.push({ pid, at: Date.now() });
    return 'ok';
  }
  // ---------- the host's (or local) brain, every frame ----------
  frame(dt) {
    const c = this.cart, P = this.H.players(), now = performance.now() / 1000;
    this.t += dt; this.waveT += dt;
    // who is coming towards it (distance shrinking), smoothed
    for (const p of P) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), tr = this.track[p.pid] || (this.track[p.pid] = { d, v: 0 });
      tr.v += ((tr.d - d) / Math.max(dt, 1e-3) - tr.v) * Math.min(1, dt * 3); tr.d = d; p.d = d; p.toward = tr.v > 0.4;
    }
    const hold = this.mustHold(P);
    if (this.mode === 'potter' || this.mode === 'pause') {
      // a call waiting: off to serve it (nearest first if callers are close together)
      const next = this.nextCall(P);
      if (next) this.serve(next.p, 'call');
      else {
        // someone close by, walking or driving towards it (or right next to it), who hasn't got a drink: stop for them
        const pt = P.find(p => !p.hasDrink && !p.addressing && now - (this.served[p.pid] || -1e9) > 45 &&
          (p.d < BEER.CLOSE || (p.d < BEER.NEAR && p.toward && nearestOnPath(this.cp, p.x, p.z).d < BEER.NEAR)));
        if (pt) { if (pt.d < 9) this.stopHere(pt, 'near'); else this.serve(pt, 'near'); }
        else if (this.mode === 'pause') { this.pause -= dt; if (this.pause <= 0) this.potterOn(); }
        else {
          // pottering past players: a short pause near them (tees and greens are where they gather)
          const by = P.find(p => p.d < 22 && now - (this.passed[p.pid] || -1e9) > 40);
          if (by) { this.passed[by.pid] = now; this.mode = 'pause'; this.pause = 5 + Math.random() * 3; c.auto = null; }
        }
      }
    } else if (this.mode === 'stop') {
      const near = P.filter(p => p.d < 8);
      this.nobodyT = near.length ? 0 : this.nobodyT + dt;
      const all = near.length > 0 && near.every(p => p.hasDrink);
      for (const p of near) this.queue = this.queue.filter(q => q.pid !== p.pid); // they're here: no need to come again
      if (this.t > this.wait || (this.t > 4 && all) || (this.target.kind === 'near' && this.nobodyT > 6)) this.leave(P, now);
    }
    // drive (or brake while someone in front is about to hit)
    if (hold && c.auto) { const a = c.auto; c.auto = null; c.update(dt, { throttle: c.speed > 0.3 ? -1 : 0, steer: 0 }); c.auto = a; }
    else if (c.auto) c.update(dt, { avoid: this.H.avoid ? this.H.avoid() : [] });
    else c.update(dt, { throttle: c.speed > 0.3 ? -1 : 0, steer: 0 });
    this.holding = hold && !!c.auto;
    // the driver's wave, for a couple of seconds after stopping
    this.animate();
    this.etas = this.queueEtas(P);
  }
  // somebody at address with the cart in front of them (or close by): wait
  mustHold(P) {
    const c = this.cart;
    for (const p of P) {
      const a = p.addressing; if (!a) continue;
      const dx = c.x - a.bx, dz = c.z - a.bz, d = Math.hypot(dx, dz);
      if (d < 14) return true;
      const f = { x: Math.sin(a.yaw), z: -Math.cos(a.yaw) }, cos = (dx * f.x + dz * f.z) / (d || 1);
      if (d < 320 && cos > Math.cos(0.5)) return true; // within about 30 degrees of their line
    }
    return false;
  }
  nextCall(P) {
    while (this.queue.length) {
      const head = this.queue[0], hp = P.find(p => p.pid === head.pid);
      if (!hp) { this.queue.shift(); continue; } // gone
      // another caller close to the first one and nearer to the cart: serve them on the way
      let best = hp;
      for (const q of this.queue.slice(1)) { const p = P.find(o => o.pid === q.pid); if (p && Math.hypot(p.x - hp.x, p.z - hp.z) < 30 && p.d < best.d) best = p; }
      return { p: best };
    }
    return null;
  }
  // the route to someone: along the path to the point nearest them, then off it for the last bit if it can
  route(p) {
    const c = this.cart, cp = this.cp, from = nearestOnPath(cp, c.x, c.z), to = nearestOnPath(cp, p.x, p.z);
    const pts = pathBetween(cp, from.i, to.i).slice(1).map(q => ({ x: q.x, z: q.z }));
    pts.push({ x: to.x, z: to.z });
    let off = false;
    if (to.d > 3 && to.d < BEER.OFF_PATH + 2.5) {
      const k = (to.d - 2.5) / to.d, sx = to.x + (p.x - to.x) * k, sz = to.z + (p.z - to.z) * k;
      if (clearRun(this.W, to.x, to.z, sx, sz)) { pts.push({ x: sx, z: sz }); off = true; }
    }
    return { pts, off, back: { x: to.x, z: to.z }, i: to.i, far: Math.hypot(p.x - to.x, p.z - to.z) };
  }
  serve(p, kind) {
    const r = this.route(p);
    this.target = { pid: p.pid, kind, off: r.off, back: r.back, i: r.i, far: r.far };
    this.mode = 'go'; this.t = 0;
    this.cart.driveTo(r.pts, () => this.arrive());
  }
  stopHere(p, kind) {
    const n = nearestOnPath(this.cp, this.cart.x, this.cart.z);
    this.target = { pid: p.pid, kind, off: n.d > 3, back: { x: n.x, z: n.z }, i: n.i }; this.cart.auto = null; this.arrive();
  }
  arrive() {
    this.mode = 'stop'; this.t = 0; this.nobodyT = 0;
    this.wait = this.target.kind === 'call' ? BEER.WAIT_CALL : BEER.WAIT_NEAR;
    this.queue = this.queue.filter(q => q.pid !== this.target.pid);
    this.waveN++; this.hornN++; this.waveT = 0; this.H.horn && this.H.horn();
    // called, but the way off the path to them is blocked: it waits on the path and says how far
    const tg = this.target;
    if (tg.kind === 'call' && !tg.off && tg.far > 4 && this.H.notice) this.H.notice(tg.pid, tg.far);
  }
  leave(P, now) {
    for (const p of P) if (p.d < 10) this.served[p.pid] = now;
    const tg = this.target; this.target = null; this.t = 0;
    if (tg && tg.off) { this.mode = 'back'; this.cart.driveTo([tg.back], () => { this.i = tg.i; this.afterServe(); }); }
    else { this.i = nearestOnPath(this.cp, this.cart.x, this.cart.z).i; this.afterServe(); }
  }
  afterServe() { this.mode = 'pause'; this.pause = this.queue.length ? 0.5 : 2; }
  potterOn() {
    const cp = this.cp, i = nearestOnPath(cp, this.cart.x, this.cart.z).i;
    if ((this.dir > 0 && i >= cp.length - 2) || (this.dir < 0 && i <= 1)) this.dir = -this.dir; // at an end: turn round
    const end = this.dir > 0 ? cp.length - 1 : 0;
    this.mode = 'potter';
    this.cart.driveTo(pathBetween(cp, i, end).slice(1), () => { this.dir = -this.dir; this.mode = 'pause'; this.pause = 8 + Math.random() * 8; });
  }
  // rough seconds until it reaches each caller, in order
  queueEtas(P) {
    const out = [], c = this.cart; let t = 0, x = c.x, z = c.z;
    if (this.mode === 'go' && this.target) {
      const pts = c.auto ? c.auto.points.slice(c.auto.i) : [];
      out.push([this.target.pid, Math.round(routeLen(x, z, pts) / BEER.SPEED + 2)]);
      if (pts.length) { x = pts[pts.length - 1].x; z = pts[pts.length - 1].z; }
      t = out[0][1] + BEER.WAIT_NEAR / 2;
    } else if (this.mode === 'stop') t = Math.max(0, this.wait - this.t);
    for (const q of this.queue) {
      if (this.target && q.pid === this.target.pid) continue; // already on its way to them (counted above)
      const p = P.find(o => o.pid === q.pid); if (!p) continue;
      t += Math.hypot(p.x - x, p.z - z) * 1.25 / BEER.SPEED + 2; x = p.x; z = p.z;
      out.push([q.pid, Math.round(t)]); t += BEER.WAIT_NEAR / 2;
    }
    return out;
  }
  // ---------- online ----------
  netState() {
    const c = this.cart, r = v => Math.round(v * 100) / 100;
    return [r(c.x), r(c.z), Math.round(c.yaw * 1000) / 1000, r(c.speed), Math.round(c.steer * 1000) / 1000, MODES.indexOf(this.holding ? 'hold' : this.mode), this.waveN, this.hornN, this.etas.flat(), this.resetN, Math.round((c.fade == null ? 1 : c.fade) * 100) / 100];
  }
  // a guest: the host's latest, drawn ~100 ms behind
  applyNet(a) {
    this.buf.push({ t: performance.now(), x: a[0], z: a[1], yaw: a[2], speed: a[3], steer: a[4] });
    if (this.buf.length > 6) this.buf.shift();
    this.mode = MODES[a[5]] || 'potter';
    if (a[6] !== this.waveN) { if (this.lastSeen.init) this.waveT = 0; this.waveN = a[6]; }
    if (a[7] !== this.hornN) { if (this.lastSeen.init) this.H.horn && this.H.horn(); this.hornN = a[7]; }
    if (a[9] != null && a[9] !== this.resetN) { if (this.lastSeen.init) { this.H.reset && this.H.reset(); this.buf = this.buf.slice(-1); } this.resetN = a[9]; }
    this.fade = a[10] == null ? 1 : a[10];
    this.lastSeen.init = true;
    const e = a[8] || []; this.etas = []; for (let i = 0; i + 1 < e.length; i += 2) this.etas.push([e[i], e[i + 1]]);
  }
  guestFrame(dt) {
    const c = this.cart, b = this.buf; this.waveT += dt;
    if (b.length) {
      const t = performance.now() - 100; let s = b[b.length - 1];
      for (let i = b.length - 1; i > 0; i--) if (t >= b[i - 1].t && t < b[i].t) {
        const A = b[i - 1], B = b[i], k = (t - A.t) / (B.t - A.t || 1); let dy = B.yaw - A.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        s = { x: A.x + (B.x - A.x) * k, z: A.z + (B.z - A.z) * k, yaw: A.yaw + dy * k, speed: B.speed, steer: B.steer }; break;
      }
      if (t < b[0].t) s = b[0];
      c.x = s.x; c.z = s.z; c.yaw = s.yaw; c.speed = s.speed; c.steer = s.steer; c.auto = null;
    }
    c.fade = this.fade;
    c.sync(dt);
    this.animate();
  }
  animate() {
    if (this.waveT < 2.4) { const w = Math.min(1, this.waveT * 4, (2.4 - this.waveT) * 4); this.driver.applyEmote(0, this.waveT, w); }
  }
  etaFor(pid) { const e = this.etas.find(q => q[0] === pid); return e ? e[1] : null; }
  stopped() { return this.mode === 'stop'; }
}
