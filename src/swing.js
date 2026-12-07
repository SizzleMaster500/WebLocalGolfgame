// swing.js: reads the mouse swing.
// Horizontal (default, right-handed): hold the left button, drag RIGHT for the backswing
// (distance = power), then drag back LEFT; the ball is struck when the mouse crosses the start point.
// Vertical drift on the way down sets the face: up = hook/pull, down = slice/push.
// Left-handed mirrors the directions. The old vertical swing (pull down, push up) is an option.

const ACC_PX = 110;     // pixels of drift for a full "1.0" accuracy error
const TURN_PX = 10;     // how far back from the top you must move to start the downswing

export class SwingInput {
  constructor(el, opts) {
    this.el = el; this.opts = opts; // opts: { canStart(), onStart(), onUpdate(s), onStrike(result), onCancel(), style(), handed(), isPutt() }
    this.s = null;
    el.addEventListener('mousedown', e => this.down(e));
    window.addEventListener('mousemove', e => this.move(e));
    window.addEventListener('mouseup', e => this.up(e));
    window.addEventListener('blur', () => this.cancel());
  }
  get active() { return !!this.s; }
  get vertical() { return this.opts.style() === 'vertical'; }
  get sign() { return this.opts.handed() === 'left' ? -1 : 1; }
  // pixels of backswing for 100% power
  get fullPx() { return this.vertical ? Math.max(150, Math.min(300, window.innerHeight * 0.32)) : Math.max(170, Math.min(340, window.innerWidth * 0.22)); }

  // backswing coordinate (positive = further back) and drift coordinate for a mouse event
  coords(e) {
    if (this.vertical) return { b: e.clientY - this.s.y0, d: e.clientX - (this.s.xTop ?? this.s.x0) };
    return { b: (e.clientX - this.s.x0) * this.sign, d: e.clientY - (this.s.yTop ?? this.s.y0) };
  }

  down(e) {
    if (e.button !== 0 || this.s || !this.opts.canStart()) return;
    e.preventDefault();
    this.s = { x0: e.clientX, y0: e.clientY, t0: performance.now(), phase: 'back', max: 0, b: 0, tTop: 0, drifts: [], acc: 0, raw: 0 };
    this.opts.onStart();
    this.emit();
  }

  move(e) {
    const s = this.s; if (!s) return;
    const { b } = this.coords(e);
    s.b = b;
    if (s.phase === 'back') {
      if (b > s.max) { s.max = b; s.tTop = performance.now(); }
      if (s.max > 12 && b < s.max - TURN_PX) {
        s.phase = 'down'; s.xTop = e.clientX; s.yTop = e.clientY; s.tDown = performance.now();
      }
    }
    s.raw = s.max / this.fullPx;
    if (s.phase === 'down') {
      const { d } = this.coords(e);
      s.drift = d;
      s.drifts.push(d);
      s.acc = this.accFrom(d, s.drifts);
      s.progress = Math.max(0, Math.min(1, 1 - b / s.max));
      if (b <= 0) return this.strike();
    }
    this.emit();
  }

  accFrom(d, list) {
    const mean = list.reduce((a, v) => a + v, 0) / list.length;
    let v = (0.6 * d + 0.4 * mean) / ACC_PX;
    if (!this.vertical) v *= this.sign; // horizontal: up = hook (left for a right-hander, right for a left-hander)
    v = Math.max(-1.2, Math.min(1.2, v));
    return Math.abs(v) < 0.05 ? 0 : v;
  }

  strike() {
    const s = this.s; this.s = null;
    const now = performance.now();
    const tb = Math.max(1, s.tTop - s.t0), td = Math.max(1, now - s.tDown);
    const raw = s.max / this.fullPx;
    const res = { power: Math.min(1, raw), raw, over: raw > 1.08, acc: s.acc, tempo: tb / td, backMs: tb, downMs: td };
    this.opts.onStrike(res);
  }

  up() { if (this.s) this.cancel(); }
  cancel() { if (!this.s) return; this.s = null; this.opts.onCancel(); }
  emit() { this.opts.onUpdate(this.s); }

  // Golfer swing angle for the current mouse position (see golfer.js)
  alpha(putt) {
    const s = this.s; if (!s) return 0;
    const raw = Math.min(1.3, s.max / this.fullPx);
    const top = putt ? 0.12 + raw * 0.5 : Math.min(2.7, raw * 2.35);
    if (s.phase === 'back') return top * Math.max(0, s.b) / Math.max(1, s.max);
    return top * Math.max(0, s.b) / Math.max(1, s.max);
  }
}
