// tutorial.js: the tutorial for first-time players, as a list of steps (Phase 17 Part A), the "Quick
// basics" cards for a friend joining online for the first time, and the beginner tips of the first rounds.
// No browser code here (tests/tutorial.test.mjs runs it in Node): src/tutorialUI.js shows it and feeds it.
//
// Each step: an id, a title, the coach's text (HTML), the keys to light up in the hint bar, where it's
// played ('walk': walking in the short-game area, 'mats': the range mats, 'short': the short-game area,
// 'cards': text only), an optional set-up name for tutorialUI.js, and check(d, snap): has the player done
// it? d is what has happened since the step started (shots, practice swings, spin, Next presses) and snap
// is the game as it is now. A step with tries gives up kindly after that many shots that count.

export const TUTORIAL_KEY = 'ff-tutorial-v1';   // { done, skipped, at }: saved once the tutorial is finished or skipped
export const BASICS_KEY = 'ff-basics-v1';       // { seen, at }: the online quick-basics cards
export const TIPS_KEY = 'ff-tips-v1';           // { rounds, seen: { bunker: true, ... } }: the first-round tips

// the 140-yard (Blue) target green on the range: the straight-shot step's ring is round its flag
export const STRAIGHT_RING_R = 15;
export const CHIP_WITHIN = 5;      // metres from the hole for the chipping step
export const PUTT_LEN = 3;         // metres: the putt the putting step sets up

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const STEPS = [
  { id: 'look', title: 'Look and move', where: 'walk', setup: 'walk', keys: ['W A S D', 'Drag'],
    text: 'Hello, I\'m your coach! First, stretch your legs. <b>Drag the mouse</b> to look around and walk with <b>W A S D</b> to the <b>yellow ring</b>. (Hold <b>Shift</b> to run.)',
    check: (d, s) => !!s.atMarker },
  { id: 'address', title: 'Step up', where: 'mats', setup: 'mats', keys: ['F'],
    text: 'This is your mat on the driving range. Press <b>F</b> (or click the ball) to <b>step up to the ball</b>.',
    check: (d, s) => s.state === 'address' },
  { id: 'aimClub', title: 'Aim and club', where: 'mats', setup: 'wrongClub', keys: ['&#x2190; &#x2192;', '&#x2191; &#x2193;'],
    text: 'Turn your aim with <b>&larr; &rarr;</b> (watch the line on the ground). Change club with <b>&uarr; &darr;</b> or the mouse wheel over the bag. Pick the <b>7 iron</b>.',
    check: (d, s) => Math.abs(s.yaw - d.yaw0) > 0.03 && s.club === '7i' },
  { id: 'practice', title: 'Practice swing', where: 'mats', keys: ['Mouse'],
    text: 'Now a <b>practice swing</b>: without clicking, move the mouse <b>right</b> (the backswing) then <b>left</b> (through). The meter shows how hard: the further back, the further the ball goes. Try one of <b>50%</b> or more.',
    textLeft: 'Now a <b>practice swing</b>: without clicking, move the mouse <b>left</b> (the backswing) then <b>right</b> (through). The meter shows how hard: the further back, the further the ball goes. Try one of <b>50%</b> or more.',
    check: (d, s) => d.practiceMax >= 0.5 || s.clickMode },
  { id: 'swing', title: 'Real swing', where: 'mats', keys: ['Hold'], tries: 5, giveUp: "You'll get there! The swing comes with practice.",
    text: 'Now for real: <b>hold the left button</b>, then swing the same way. Let go to cancel. Hit it <b>past the 100 m board</b>.',
    counts: sh => !sh.putter, check: d => d.shots.some(sh => sh.carry > 100) },
  { id: 'straight', title: 'Straight shots', where: 'mats', setup: 'straightRing', keys: ['Mouse'], tries: 3, giveUp: 'Close! Straight shots take practice.',
    text: 'The way you swing curves the ball: sweeping the mouse <b>up</b> on the way through opens the face (the ball curves right), sweeping <b>down</b> closes it (it curves left). Keep it level for a straight shot. Land one inside the <b>big ring on the blue green</b>.',
    counts: sh => !sh.putter, check: d => d.shots.some(sh => sh.land && d.ring && dist(sh.land, d.ring) <= STRAIGHT_RING_R) },
  { id: 'wind', title: 'Wind', where: 'mats', setup: 'headwind', keys: [], highlight: 'wind',
    text: 'See the <b>wind arrow</b> at the top right? Here it blows <b>into your face</b>. The yellow ring on the ground shows a full shot\'s carry <b>without</b> the wind, so allow for it: take more club into the wind. Hit one shot.',
    counts: sh => !sh.putter, check: d => d.shots.some(sh => !sh.putter) },
  { id: 'spin', title: 'Spin', where: 'mats', setup: 'calm', keys: ['Q E'], optional: true,
    text: '<b>Q</b> adds <b>backspin</b> (the ball stops or spins back on the green) and <b>E</b> adds <b>topspin</b> (it runs on). Set some spin and hit a shot if you like, or press <b>Next</b>.',
    check: d => d.shots.some(sh => sh.spin) },
  { id: 'chip', title: 'Chipping', where: 'short', setup: 'short', keys: ['R', 'F'], tries: 3, giveUp: 'Nearly! Chips get easier with a softer swing.',
    text: 'Welcome to the <b>short-game area</b>. Walk off the green, press <b>R</b> to <b>drop a ball</b>, then <b>F</b> to step up to it. Take a wedge and a <b>small swing</b>: get it within <b>5 m</b> of the hole with the ring.',
    counts: sh => !sh.putter, check: d => d.shots.some(sh => !sh.putter && sh.toHole <= CHIP_WITHIN) },
  { id: 'putt', title: 'Putting', where: 'short', setup: 'putt', keys: ['G', 'F'], tries: 4, giveUp: 'Close enough! That one\'s a gimme.',
    text: 'There\'s a ball on the green, about 3 m from the hole. Walk to it and press <b>F</b>. Press <b>G</b> to see the <b>slope</b>: the little balls roll the way the green falls, so aim a little above the hole. Hole it!',
    counts: sh => sh.putter, check: d => d.shots.some(sh => sh.putter && sh.holed) },
  { id: 'course', title: 'On the course', where: 'cards', keys: [],
    pages: [
      '<b>Rangefinder:</b> press <b>V</b> on the course for the distance to the pin, the hazards and the carries.',
      '<b>The map</b> at the bottom right shows the hole, you and the flag. <b>N</b> opens the big map.',
      '<b>T</b> takes you straight to your ball. <b>E</b> gets you into a cart (W S to drive, A D to steer).',
      'Stuck? Your <b>caddy</b> gives advice with <b>?</b>, and <b>H</b> lists all the controls.',
    ],
    text: '', check: (d, s, step) => d.next >= step.pages.length },
];

// ---------- the run: which step, what's happened in it ----------
export function newRun(snap) { return { i: 0, d: stepData(snap), done: false, results: [] }; }
export function stepData(snap) { return { shots: [], practiceMax: 0, spinSet: false, next: 0, yaw0: snap ? snap.yaw : 0, ring: null }; }
export const currentStep = run => STEPS[run.i] || null;
// something happened: { type: 'shot', shot }, { type: 'practice', raw }, { type: 'spin' }, { type: 'next' }
export function record(run, ev) {
  if (run.done) return;
  const d = run.d;
  if (ev.type === 'shot') d.shots.push(ev.shot);
  else if (ev.type === 'practice') d.practiceMax = Math.max(d.practiceMax, ev.raw || 0);
  else if (ev.type === 'spin') d.spinSet = true;
  else if (ev.type === 'next') d.next++;
}
// Is the step done? 'passed', 'gaveUp' (all its tries used: move on with a kind word), or null
export function evaluate(run, snap) {
  const st = currentStep(run); if (!st || run.done) return null;
  if (st.check(run.d, snap || {}, st)) return 'passed';
  if (st.tries && run.d.shots.filter(sh => (st.counts ? st.counts(sh) : true)).length >= st.tries) return 'gaveUp';
  return null;
}
// on to the next step: how ('passed', 'gaveUp', 'skipped')
export function advance(run, how, snap) {
  if (run.done) return;
  run.results.push({ id: STEPS[run.i].id, how });
  run.i++; run.d = stepData(snap);
  if (run.i >= STEPS.length) run.done = true;
}
// how much of it is done, for the progress bar
export const progress = run => ({ n: Math.min(run.i + 1, STEPS.length), of: STEPS.length, frac: run.i / STEPS.length });

// ---------- saved: was the tutorial done, the basics seen, the tips ----------
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
let store = null;
const S = () => store || (store = (typeof localStorage !== 'undefined' ? localStorage : memStore()));
export function useStorage(s) { store = s; } // (tests)
function get(k) { try { return JSON.parse(S().getItem(k) || 'null'); } catch (e) { return null; } }
function put(k, v) { try { S().setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: ignore */ } }
export const tutorialState = () => get(TUTORIAL_KEY) || {};
export function saveTutorial(how) { put(TUTORIAL_KEY, Object.assign(tutorialState(), how === 'done' ? { done: true, at: Date.now() } : { skipped: true, at: Date.now() })); }
// The first start: nothing saved yet (no settings, no tutorial done or skipped): offer the tutorial
export function offerTutorial(settingsSaved) { const t = tutorialState(); return !t.done && !t.skipped && !settingsSaved; }
export const basicsSeen = () => !!(get(BASICS_KEY) || {}).seen || !!tutorialState().done;
export function saveBasicsSeen() { put(BASICS_KEY, { seen: true, at: Date.now() }); }

// ---------- the quick basics (online, waiting in the lobby the first time): 5 cards ----------
// anim: the little animation drawn on the card (style.css .bAnim.*)
export const BASICS = [
  { title: 'Swing', anim: 'swing', text: 'At the ball, <b>hold the left button</b> and move the mouse <b>back</b>, then <b>through</b>. Further back hits it further. Let go to cancel.' },
  { title: 'Aim', anim: 'aim', text: '<b>&larr; &rarr;</b> turn your aim. The yellow ring shows where a full shot lands (without the wind).' },
  { title: 'Club', anim: 'club', text: '<b>&uarr; &darr;</b> (or the wheel over the bag) change club. Your caddy suggests one: press <b>?</b>.' },
  { title: 'Putt', anim: 'putt', text: 'On the green the putter swings the same way, softer. <b>G</b> shows the slope: the little balls roll where the green falls.' },
  { title: 'Keys', anim: 'keys', text: '<b>F</b> step up to the ball &middot; <b>T</b> go to your ball &middot; <b>V</b> rangefinder &middot; <b>E</b> cart &middot; <b>H</b> all the controls.' },
];

// ---------- beginner tips: the first time each thing happens, in a player's first 3 rounds ----------
export const TIP_ROUNDS = 3;
export const TIPS = {
  bunker: 'In a <b>bunker</b>: take a wedge. The sand takes about 30% off the distance, so swing a little harder.',
  green: 'On the <b>green</b>: press <b>G</b> to read the slope. The little balls roll the way the putt will break.',
  water: 'In the <b>water</b>: one penalty stroke, and you drop a ball near where it went in (the game does it for you).',
  ob: '<b>Out of bounds</b> (past the white stakes): one penalty stroke, and you play again from where you hit it ("stroke and distance").',
  cart: 'In a <b>cart</b>: <b>W</b> drive, <b>S</b> brake and reverse, <b>A D</b> steer, <b>Shift</b> boost, <b>E</b> get out. <b>C</b> calls your cart.',
};
export const tipsState = () => Object.assign({ rounds: 0, seen: {} }, get(TIPS_KEY) || {});
export function tipsRoundStarted() { const t = tipsState(); t.rounds++; put(TIPS_KEY, t); }
// The tip for a situation, once: null if it's been shown, tips are off, or it's past the first rounds
export function tipFor(kind, on = true) {
  if (!on || !TIPS[kind]) return null;
  const t = tipsState();
  if (t.rounds > TIP_ROUNDS || t.seen[kind]) return null;
  t.seen[kind] = true; put(TIPS_KEY, t);
  return TIPS[kind];
}
// what a shot's result means for the tips: water / ob from the shot, else the lie it finished on
export function tipKind(shotKind, lie) {
  if (shotKind === 'water') return 'water';
  if (shotKind === 'ob') return 'ob';
  if (lie === 'sand') return 'bunker';
  if (lie === 'green') return 'green';
  return null;
}
