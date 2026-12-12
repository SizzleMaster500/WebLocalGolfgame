// swing.js: reads the mouse swing at the ball (the address view).
//
// Two ways to play (Options > "Mouse"):
//  live  (default): stepping up to the ball locks the mouse pointer. From then on the mouse moves
//        the club: right takes it back, left brings it through (mirrored for left-handers).
//        Swinging without the button is a PRACTICE swing. Hold the left button at any point in the
//        backswing and the swing is LIVE: the ball is struck when the club comes through.
//        Letting go before impact cancels the shot.
//  click: the phase 2 way. The mouse only moves the club while the button is held; letting go
//        cancels. Also used automatically if the browser refuses to lock the pointer.
//
// Vertical drift on the downswing sets the face: up = hook/pull, down = slice/push.
// The old vertical swing (pull down, push up) is still an option (settings.swingStyle).

const ACC_PX = 110;     // pixels of drift for a full "1.0" accuracy error
const TURN_PX = 8;     // how far back from the top you must move to start the downswing
const START_PX = 6;     // movement back from the ball before a swing starts
const MIN_SWING_PX = 12; // smaller than this is a waggle, not a swing (small, so short putts work)
// Live club sensitivity: how much more mouse travel a full swing needs than with click-to-swing
export const SENS = { low: 2.2, medium: 1.6, high: 1.0 };
// The putter needs this much more mouse travel for its full 30 m than a full swing, so a 1-3 m
// putt is a calm, readable movement rather than a twitch.
export const PUTT_TRAVEL = 1.4;

export class SwingInput {
  // opts: { mode(), style(), handed(), onUpdate(s), onStrike(res), onPractice(res), onCancel(),
  //         onLockChange(locked), onLockLost(), onLockError() }
  constructor(el, opts) {
    this.el = el; this.opts = opts;
    this.enabled = false; this.locked = false; this.fallback = false; this.held = false;
    this.exiting = false; this.wantLock = false; this.lostAt = -1e9;
    this.reset();
    el.addEventListener('mousedown', e => this.down(e));
    window.addEventListener('mousemove', e => this.move(e));
    window.addEventListener('mouseup', e => this.up(e));
    window.addEventListener('blur', () => { this.held = false; if (this.clickMode) this.resetToIdle(true); });
    document.addEventListener('pointerlockchange', () => this.lockChanged());
    document.addEventListener('pointerlockerror', () => this.lockError());
  }

  reset() { this.s = { phase: 'idle', b: 0, d: 0, max: 0, raw: 0, acc: 0, live: false, cancelled: false, drifts: [] }; }
  get vertical() { return this.opts.style() === 'vertical'; }
  get sign() { return this.opts.handed() === 'left' ? -1 : 1; }
  // pixels of backswing for 100% power
  get fullPx() { return this.basePx * this.sens * (this.opts.isPutt && this.opts.isPutt() ? PUTT_TRAVEL : 1); }
  get basePx() { return this.vertical ? Math.max(150, Math.min(300, window.innerHeight * 0.32)) : Math.max(170, Math.min(340, window.innerWidth * 0.22)); }
  // the live club reads raw mouse movement, which is quicker than the on-screen pointer: scale it down
  get sens() { return this.clickMode ? 1 : (SENS[this.opts.sens ? this.opts.sens() : 'medium'] || 1.6); }
  get accPx() { return ACC_PX * this.sens; }
  // click-to-swing: chosen in Options, or the pointer could not be locked
  get clickMode() { return this.opts.mode() === 'click' || this.fallback; }
  get swinging() { return this.s.phase === 'back' || this.s.phase === 'down'; }
  get live() { return this.clickMode ? this.held : (this.held && this.s.live && !this.s.cancelled); }

  // ---- entering and leaving the address view ----
  enable(gesture) {
    this.enabled = true; this.fallback = false; this.held = false; this.reset();
    if (this.opts.mode() === 'live' && !this.locked && gesture) this.requestLock();
    this.emit();
  }
  disable() {
    this.enabled = false; this.held = false; this.reset();
    if (this.locked) { this.exiting = true; document.exitPointerLock(); }
  }
  // after a real shot: stop reading the swing but keep hold of the mouse for the next ball
  suspend() { this.enabled = false; this.held = false; this.reset(); }
  requestLock() {
    this.wantLock = true;
    try {
      const p = this.el.requestPointerLock();
      if (p && p.catch) p.catch(() => {}); // the pointerlockerror event handles it
    } catch (e) { this.lockError(); }
  }
  lockChanged() {
    const was = this.locked;
    this.locked = document.pointerLockElement === this.el;
    if (this.locked) { this.fallback = false; this.wantLock = false; this.reset(); }
    if (was && !this.locked) {
      this.held = false; this.lostAt = performance.now();
      if (this.enabled && !this.exiting) this.opts.onLockLost(); // Esc pressed: the browser took the pointer back
      this.reset();
    }
    this.exiting = false;
    this.opts.onLockChange(this.locked);
    this.emit();
  }
  lockError() {
    if (!this.wantLock) return;
    this.wantLock = false;
    if (this.enabled) { this.fallback = true; this.opts.onLockError(); this.emit(); }
  }

  // ---- mouse events ----
  down(e) {
    if (e.button !== 0 || !this.enabled) return;
    e.preventDefault();
    if (!this.clickMode && !this.locked) { this.requestLock(); return; } // the first click takes hold of the club
    this.held = true;
    if (this.clickMode) { this.reset(); this.s.live = true; }
    else if (this.swinging) this.s.live = true; // pressed during the backswing: this one counts
    this.emit();
  }
  up(e) {
    if (e.button !== 0) return;
    const wasHeld = this.held; this.held = false;
    if (!this.enabled || !wasHeld) return;
    if (this.clickMode) { if (this.swinging) this.opts.onCancel(); this.resetToIdle(); return; }
    if (this.swinging && this.s.live && !this.s.cancelled) { this.s.cancelled = true; this.opts.onCancel(); }
    this.emit();
  }
  resetToIdle(silent) { this.reset(); if (!silent) this.emit(); }

  move(e) {
    if (!this.enabled) return;
    if (this.clickMode ? !this.held : !this.locked) return;
    const clampM = v => Math.max(-250, Math.min(250, v || 0));
    const mx = clampM(e.movementX), my = clampM(e.movementY);
    const s = this.s;
    const db = this.vertical ? my : mx * this.sign;
    const dd = this.vertical ? mx : my;
    s.b = Math.max(-this.fullPx * 1.1, Math.min(this.fullPx * 1.35, s.b + db));
    this.step(dd);
  }

  step(dd) {
    const s = this.s, now = performance.now();
    s.y = (s.y || 0) + dd;
    // after a few beers the hand sways by itself (this.drunk 0..1, set by the course)
    const sy = s.y + (this.drunk || 0) * this.accPx * 0.3 * (Math.sin(now * 0.0017) + 0.6 * Math.sin(now * 0.0029 + 1))
      + (this.jitter || 0) * this.accPx * 0.05 * (Math.sin(now * 0.041) + 0.7 * Math.sin(now * 0.067 + 2)); // VOLT: a quick, small tremble
    if (s.phase === 'through' && s.b > 0) s.phase = 'idle';
    if (s.phase === 'idle' && s.b > START_PX) {
      Object.assign(s, { phase: 'back', t0: now, max: s.b, tTop: now, live: this.held, cancelled: false, drifts: [], d: 0, acc: 0, y: 0, track: [[s.b, 0]] });
    }
    if (s.phase === 'back') {
      if (s.b > s.max) { s.max = s.b; s.tTop = now; }
      // remember the path the hand took on the way back
      if (s.b > s.track[s.track.length - 1][0] + 2) s.track.push([s.b, sy]);
      if (s.max > MIN_SWING_PX && s.b < s.max - TURN_PX) { s.phase = 'down'; s.tDown = now; s.d = 0; s.drifts = []; }
      else if (s.b < START_PX * 0.5) { s.phase = 'idle'; } // a waggle, not a swing
    } else if (s.phase === 'down') {
      if (s.b > s.max) { s.phase = 'back'; s.max = s.b; s.tTop = now; }
      else {
        // The face is read from how far the hand strays from the path it took on the way back.
        // A mouse moved sideways naturally follows a slight arc; coming back along the same arc is
        // straight, so that natural curve doesn't turn every shot into a draw.
        const off = sy - this.backPathY(s.b);
        s.d = Math.max(-this.accPx * 1.5, Math.min(this.accPx * 1.5, off));
        s.drifts.push(s.d);
        s.acc = this.accFrom(s.d, s.drifts);
        if (s.b <= 0) return this.impact(now);
      }
    }
    s.raw = s.max / this.fullPx;
    this.emit();
  }
  // height of the backswing path at backswing position b (the track is in rising b)
  backPathY(b) {
    const t = this.s.track; if (!t || !t.length) return 0;
    if (b <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (b <= t[i][0]) { const a = t[i - 1], c = t[i], k = (b - a[0]) / (c[0] - a[0] || 1); return a[1] + (c[1] - a[1]) * k; }
    return t[t.length - 1][1];
  }

  accFrom(d, list) {
    const mean = list.reduce((a, v) => a + v, 0) / list.length;
    let v = (0.6 * d + 0.4 * mean) / this.accPx;
    if (!this.vertical) v *= this.sign; // horizontal: up = hook (left for a right-hander, right for a left-hander)
    v = Math.max(-1.2, Math.min(1.2, v));
    return Math.abs(v) < 0.05 ? 0 : v;
  }

  impact(now) {
    const s = this.s;
    const tb = Math.max(1, s.tTop - s.t0), td = Math.max(1, now - s.tDown);
    const raw = s.max / this.fullPx;
    const acc = this.drunk ? Math.max(-1.2, Math.min(1.2, s.acc + (Math.random() * 2 - 1) * 0.2 * this.drunk)) : s.acc; // up to 20% extra error
    const res = { power: Math.min(1, raw), raw, over: raw > 1.08, acc, tempo: tb / td, backMs: tb, downMs: td };
    const live = this.live;
    s.phase = 'through'; s.raw = raw;
    if (live) { this.held = false; this.opts.onStrike(res); }
    else if (!s.cancelled) this.opts.onPractice(res);
    if (this.clickMode) { this.held = false; this.reset(); }
    this.emit();
  }

  cancel() { if (this.swinging) { this.reset(); this.opts.onCancel(); this.emit(); } }
  emit() { this.opts.onUpdate(this.s, this); }

  // Golfer swing angle for the club's current position (see golfer.js). One smooth function of
  // where the mouse is now (b), the same in every phase, so the club never sticks or jumps.
  alpha(putt) {
    const u = this.s.b / this.fullPx;
    if (putt) return Math.max(-1, Math.min(1.3, u)) * 0.6;
    return Math.max(-2.6, Math.min(2.7, u * 2.35));
  }
}
