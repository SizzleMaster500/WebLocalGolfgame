// commentary.js: the TV commentators for Tour Match Play (made-up people, our own event).
// Lines are picked with a seed from the hole and shot number, so every screen shows the same line.
// Placeholders: {a} {b} the players (two), {name} the player, {other}, {status} the match,
// {hole} hole number, {holeName}, {par}, {len} the length, {dist} a distance, {ord} "7th".
import { mulberry32 } from '../physics.js';

export const SPEAKERS = ['Gordon Fairweather', 'Linda Birdie'];
// the on-course reporter (Phase 15 E2): beside the green with a microphone, says the lines about shots onto and round it
export const REPORTER = 'Rosie Greenside';
export const ON_COURSE = new Set(['close', 'nearGreen', 'lipOut', 'missedShort']);
export const EVENT = 'Fairway Friends Match Play Championship';
// the event on this course (courses.js: the coast hosts the Fairway Friends Mediterranean Masters)
let eventName = EVENT;
export const eventNow = () => eventName;
export function setEvent(name) { eventName = name || EVENT; }
// a word about the hole on the coast (Kumsal Pines), by hole number: said at the tee, once a match
export const COAST_LINES = {
  2: 'The umbrella pines don\'t forgive a high fade down here.',
  4: 'The lake runs all the way down the left: only the brave go for this green in two.',
  9: 'A peninsula green below the terrace: water right and long.',
  12: 'Across the river to that spit of land: the wind off the sea makes it a guessing game.',
  13: 'The sea breeze is picking up on 13: the hardest hole on the course, straight into it.',
  15: 'Cut the corner over the sand if you dare: the pier right behind the green.',
  17: 'Water all around the 17th: no bail-out here.',
  18: 'Home towards the clubhouse, the lakes all down the left.',
};

export const LINES = {
  opening: [
    "Good day and welcome to the {event}. What a setting for it.",
    "Welcome, everyone. The flags are fluttering and the greens are quick. It's match day.",
    "Hello and welcome. {a} and {b}, head to head, one hole at a time.",
    "A big crowd round the first tee already. They know what's at stake.",
    "Match play, Linda: you don't have to beat the course, just the person next to you.",
    "Gordon, I've walked the course this morning. The greens are like glass.",
    "Championship tees today. Every bit of the course is in play.",
    "The trophy's on the table by the clubhouse. Somebody's lifting it later.",
    "No gimmes out here. Every putt has to be holed, or conceded.",
    "The wind will have its say today, I suspect.",
    "Lovely morning for it. Not a cloud, and not a spare seat in the grandstand.",
    "These two know each other's games inside out. That makes it interesting.",
    "Remember, in match play a bad hole only costs you one hole. Nerve is everything.",
    "The marshals are ready, the paddles are up. Let's get under way.",
    "If you're just joining us, welcome to a cracking day of golf.",
    "They've shaken hands on the tee. Now it's all business.",
    "I'm told the coffee in the hospitality tent is excellent. The golf should be too.",
    "Eighteen holes, Gordon. Or fewer, if somebody runs away with it.",
    "Big crowd, big stage. Let's see who handles it.",
    "Here we go then. Quiet please on the first tee.",
  ],
  tee: [
    "{status} as we come to the {ord}, {holeName}.",
    "To the {ord}. {status}.",
    "Hole {hole}, {holeName}. {status}.",
    "On to the {ord} tee, and it's {status}.",
    "{holeName} next, the {ord}. {status}.",
  ],
  par3: [
    "A par 3 of {len}. Pick the right club and it's a birdie chance.",
    "Short hole, {len}. Plenty of trouble if you miss.",
    "The {ord} is a par 3, {len}. All about the tee shot.",
    "Par 3, {len}. The green looks small from up here.",
  ],
  par4: [
    "A par 4 of {len}. Find the fairway first.",
    "Par 4, {len}. A good drive opens it right up.",
    "{len}, par 4. Position off the tee matters here.",
    "A strong par 4, {len}. Par is a good score.",
  ],
  par5: [
    "The par 5, {len}. A real birdie chance if you find the short grass.",
    "Par 5 and {len}. The big hitters might have a go in two.",
    "{len}, par 5. Three good shots and you're putting for birdie.",
    "A long par 5, {len}. Patience.",
  ],
  longDrive: [
    "Oh, that's a big one from {name}! Right down the middle.",
    "{name} absolutely smoked that. {dist} and in the fairway.",
    "Listen to the crowd! That's a huge drive from {name}.",
    "{dist} off the tee. {name} means business.",
    "What a strike. {name} will have a short club in.",
  ],
  close: [
    "Lovely shot from {name}. That's close!",
    "{name} has knocked it stiff. Inside three metres.",
    "That's a beauty. {name} has a great look at birdie.",
    "Right at the flag. {name} will fancy that putt.",
    "Superb approach from {name}. The crowd love it.",
  ],
  longPutt: [
    "It's in! {name} holes from {dist}!",
    "What a putt! {name} rolls it in from {dist}.",
    "{name} drains it! Never in doubt... well, a little bit.",
    "From {dist}, and it drops! The crowd are on their feet.",
    "Read it perfectly. {name} holes a long one.",
  ],
  chipIn: [
    "It's gone in! {name} chips in!",
    "Oh, you're joking! {name} holes it from off the green!",
    "In the hole! What a moment for {name}.",
    "{name} holes out from {dist}. Unbelievable.",
  ],
  holeInOne: [
    "IT'S IN! A hole-in-one for {name}!",
    "Hole-in-one! {name} has aced the {ord}! You'll never hear a roar like it.",
    "Straight in the cup! {name}, a hole-in-one, in match play!",
  ],
  water: [
    "Oh no, that's wet. {name} will have to take a drop.",
    "Splash. That's not what {name} wanted.",
    "Into the water. A big opening for {other}.",
    "The water claims another one. That's a blow for {name}.",
    "Too much club, or too little? Either way it's in the drink.",
  ],
  ob: [
    "That's out of bounds. {name} has to play again.",
    "Over the stakes. Stroke and distance for {name}.",
    "That's gone out. {name} will be kicking themselves.",
    "Out of bounds. Match play is cruel sometimes.",
  ],
  lipOut: [
    "Oh, it lipped out! So unlucky for {name}.",
    "Round the edge and out! {name} can't believe it.",
    "Lip-out! It had the pace, but not the line.",
    "The hole just didn't want it. Hard luck, {name}.",
  ],
  missedShort: [
    "Oh, {name} has missed a short one.",
    "That's a costly miss from {name}.",
    "Pushed it. {name} won't want to see that again.",
    "From that range you expect to hole it. Not today.",
  ],
  nearGreen: [
    "Just off the green. Not a bad miss.",
    "Oh, that's on the edge. Nearly perfect.",
    "Ooh, so close to being on.",
  ],
  holeWon: [
    "{name} takes the hole. {status}.",
    "That's the hole to {name}. {status}.",
    "{name} wins the {ord}. {status}.",
    "And the hole goes to {name}. {status}.",
    "A big hole won for {name}. {status}.",
  ],
  halved: [
    "Hole halved. {status}.",
    "They share the {ord}. {status}.",
    "Nothing between them on that hole. {status}.",
    "A half. {status}.",
  ],
  dormie: [
    "{status}. Dormie: {other} must win every hole that's left.",
    "Dormie. {other} has no more room for error.",
    "{name} can't lose it now in regulation. {status}.",
  ],
  suddenDeath: [
    "All square after regulation. We're going to sudden death!",
    "Nothing to separate them. Sudden death it is.",
    "Extra holes! The crowd are going nowhere.",
  ],
  concedePutt: [
    "{name} concedes the putt. Good sportsmanship.",
    "That's given. A nice gesture from {name}.",
    "No need to putt that one. {name} picks it up for them.",
  ],
  concedeHole: [
    "{name} concedes the hole.",
    "{name} picks up. The hole is gone.",
    "That's a concession from {name}. On to the next.",
  ],
  matchOver: [
    "That's it! {status}!",
    "{name} has done it! {status}!",
    "The match is over. {status}. What a performance.",
    "Game, set and match... wrong sport, Gordon. {status}!",
    "And {name} is the champion! {status}.",
  ],
  closing: [
    "A worthy champion. Thanks for joining us at the {event}.",
    "What a day. The trophy goes to {name}. Goodbye from all of us.",
    "Brilliant golf, brilliant crowd. See you next year.",
    "{name} lifts the cup. That's all from us. Goodbye!",
    "And that's the {event}. Congratulations, {name}.",
  ],
};
export const lineCount = () => Object.values(LINES).reduce((a, l) => a + l.length, 0);

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
const capFirst = s => s.charAt(0).toUpperCase() + s.slice(1);
// a line that talks to one commentator by name is said by the other
const speakerFor = (text, i) => (/\bLinda\b/.test(text) ? 0 : /\bGordon\b/.test(text) ? 1 : i);

// The same line and speaker on every screen: seed = the hole played (index) and the shot number
export function pickLine(kind, seed, vars = {}) {
  const list = LINES[kind]; if (!list) return null;
  const rnd = mulberry32(hash(`${kind}:${seed}`));
  const text = capFirst(fill(list[Math.floor(rnd() * list.length)], Object.assign({ event: eventName }, vars)));
  const booth = SPEAKERS[speakerFor(text, Math.floor(rnd() * SPEAKERS.length))];
  return { kind, text, speaker: ON_COURSE.has(kind) && !/\b(Linda|Gordon)\b/.test(text) ? REPORTER : booth };
}
// 2 or 3 different opening lines
export function openingLines(seed, vars) {
  const rnd = mulberry32(hash(`open:${seed}`)), n = 2 + Math.floor(rnd() * 2), out = [], used = new Set();
  while (out.length < n) { const i = Math.floor(rnd() * LINES.opening.length); if (used.has(i)) continue; used.add(i); const text = fill(LINES.opening[i], Object.assign({ event: eventName }, vars)); out.push({ kind: 'opening', text, speaker: SPEAKERS[speakerFor(text, out.length % 2)] }); }
  return out;
}
// The commentary for a shot result (H.shot: { kind, react, big: { carry, endCup, startCup, lie, surf } })
// and the hole state of that player (strokes, holed). Returns the kind of line, or null for nothing.
export function shotLine(shot, hs) {
  const b = shot.big || {}, putt = b.lie === 'green';
  if (shot.kind === 'birdie' || shot.kind === 'holed') {
    if (hs && hs.strokes === 1) return 'holeInOne';
    if (!putt && b.startCup > 3) return 'chipIn';
    if (putt && b.startCup > 5) return 'longPutt';
    return null;
  }
  if (shot.kind === 'water') return 'water';
  if (shot.kind === 'ob') return 'ob';
  if (shot.react === 'ooh' && putt) return 'lipOut';
  if (shot.react === 'aww' && putt) return 'missedShort';
  if (b.lie === 'tee' && b.surf === 'fairway' && b.carry >= 250) return 'longDrive';
  if (b.endCup <= 3 && b.startCup > 25) return 'close';
  if (shot.react === 'ooh') return 'nearGreen';
  return null;
}
// The most important lines always play; others wait their turn (at most one every 20-30 s)
export const PRIORITY = new Set(['holeInOne', 'chipIn', 'matchOver', 'closing', 'suddenDeath', 'longPutt']);
