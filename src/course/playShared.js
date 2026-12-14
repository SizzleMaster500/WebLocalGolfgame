// course/playShared.js: constants shared by play.js and its parts.
import * as UI from '../ui.js';

export const SAVE_KEY = 'fairway-friends-round-v1';
export const HOST_KEY = 'fairway-friends-hosting-v1'; // the host's online round, to resume hosting after a refresh
export const AWAY_LIMIT = 5 * 60000; // a player who stays disconnected this long counts as left
export const WALK = 2.4, RUN = 5.2;             // m/s (the cart is much quicker: 13 m/s, 18 with boost)
export const NEAR_BALL = 4, NEAR_CART = 3.5;
// Emotes: [emoji, bubble text, name, seconds]. Each is a gesture the golfer performs (golfer.js applyEmote).
export const EMOTES = [
  ['\u{1F44B}', 'Hi!', 'Wave', 1.8], ['\u{1F44D}', 'Nice!', 'Thumbs up', 1.6], ['\u{1F44F}', 'Nice shot!', 'Clap', 1.95], ['\u{1F595}', '', 'Middle finger', 1.6],
  ['\u{1F602}', 'Haha', 'Laugh', 1.9], ['\u{1F64C}', 'Yes!', 'Celebrate', 1.8], ['\u{1F926}', 'Oh no', 'Facepalm', 1.9], ['\u{1F37A}', 'Cheers!', 'Cheers', 1.7],
];
export const FINGER = 3;
export const TOUR_EMOTES = [0, 1, 2, 5]; // Tour Match Play keeps it polite: wave, thumbs up, clap, celebrate
export const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
export const $ = UI.$;
