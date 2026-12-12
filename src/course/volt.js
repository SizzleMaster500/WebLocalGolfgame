// volt.js: the rules for VOLT, the energy drink, with no rendering (tested in tests/volt.test.mjs).
// The host (or this computer, in a local game) keeps the count on the round's player record rp:
//   rp.volts   VOLTs taken this round (counted when grabbed: a dropped or thrown one is gone)
//   rp.voltsDone  VOLTs finished (only a finished can charges you)
//   rp.charge  charged shots left (finishing a VOLT sets it to 3; it never adds up)
//   rp.bolts   { holeNumber: 1 } for every hole with a charged shot (the scorecard shows a bolt)
export const VOLT_SHOTS = 3;
export const VOLT_CHOICES = [['off', 'Off'], ['1', '1 per round'], ['2', '2 per round'], ['3', '3 per round'], ['unlimited', 'Unlimited']];

// the host's setting: 'off', '1', '2', '3' or 'unlimited' (older saved games: power: false is off, anything else 2)
export function voltSetting(setup) {
  if (!setup) return '2';
  if (setup.volt != null) return String(setup.volt);
  return setup.power === false ? 'off' : '2';
}
// how many a player may take in a round (Infinity when unlimited, 0 when off)
export function voltAllowance(setup) {
  const s = voltSetting(setup);
  return s === 'off' ? 0 : s === 'unlimited' ? Infinity : Math.max(0, parseInt(s, 10) || 0);
}
export const voltLeftFor = (rp, setup) => Math.max(0, voltAllowance(setup) - ((rp && rp.volts) || 0));
export const voltLabel = setup => (VOLT_CHOICES.find(c => c[0] === voltSetting(setup)) || VOLT_CHOICES[2])[1].toLowerCase();

// Taking one from a cooler or the beer cart: counted straight away. False if the allowance is used up.
export function grabVolt(rp, setup) {
  if (!rp || voltLeftFor(rp, setup) <= 0) return false;
  rp.volts = (rp.volts || 0) + 1;
  return true;
}
// Finishing one: 3 charged shots (back to 3 if some were left, never more). False if they never took one.
export function finishVolt(rp, setup) {
  if (!rp || voltAllowance(setup) <= 0 || (rp.voltsDone || 0) >= (rp.volts || 0)) return false;
  rp.voltsDone = (rp.voltsDone || 0) + 1;
  rp.charge = VOLT_SHOTS;
  return true;
}
// A charged shot was played on hole n: one less to go, and a bolt for that hole. False if there was no charge left.
export function useCharge(rp, n) {
  if (!rp || !(rp.charge > 0)) return false;
  rp.charge--;
  (rp.bolts || (rp.bolts = {}))[n] = 1;
  return true;
}
