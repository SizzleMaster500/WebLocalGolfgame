// One share of the robot's rounds, in its own thread (tests/courseDifficulty.test.mjs runs several at once).
import { parentPort, workerData } from 'node:worker_threads';
import { buildHoleWorld } from '../../src/course/hole.js';
import { courseById } from '../../src/course/courses.js';
import { playRounds } from './robot.mjs';

const { course, rounds, seed, first, tee = 'championship', skill = null } = workerData;
const worlds = courseById(course).holes.map(def => buildHoleWorld(def, { pin: 0 }));
parentPort.postMessage(playRounds(worlds, rounds, seed, tee, first, skill, courseById(course).wind || null)); // (the course's own wind: the coast's sea breeze)
