// showState.js: what this screen shows, as opposed to the rules state.
// The host applies a shot's result as soon as it's struck (that keeps everyone in step), but a
// screen still replaying that shot must not show the result before the ball has stopped: the
// distance to the pin, "Holed: Par", the new score and the match status all wait for the replay.
// Pure: no three.js, no DOM, so it can be tested.

// Is this screen holding back the result of shot `H.shotNo`? replay: { pid, no, t0, dur, done };
// a replay holds it for at most its real flight time plus 1 s (a slow or background screen
// mustn't hold the display back for ever).
// flying: this screen is still animating the ball (on a slow screen the flight runs slower than real
// time, so it's waited for, up to four times its length); the next turn's state (no shot in it, but
// the same shot number) still holds the result until the replay is over.
export function holding(replay, H, now, slack = 1000, flying = false) {
  if (!replay || replay.done || !H) return false;
  if (replay.no !== H.shotNo || (H.shot && H.shot.pid !== replay.pid)) return false; // the state hasn't got this shot yet
  return stillReplaying(replay, now, slack, flying);
}
// is this screen still replaying a shot? Its flight time plus the slack, or longer while the ball is
// still in the air here (a slow or stalled screen), but never more than 4 times the flight plus 4 s
export function stillReplaying(replay, now, slack = 1000, flying = false) {
  if (!replay || replay.done) return false;
  const t = now - replay.t0, d = replay.dur * 1000;
  return t < d + slack || (flying && t < d * 4 + slack + 4000);
}

// Phase 13: which shots this screen has replayed. Every shot has one id from the host (its shot number,
// on its hole). The 'shot' message and the state both carry it with the flight, and they can arrive in
// either order: whichever comes first starts the replay, and the other is ignored. seen: a Set.
export function firstSight(seen, holeIdx, id) {
  if (id == null) return false;
  const key = `${holeIdx}:${id}`;
  if (seen.has(key)) return false;
  seen.add(key); return true;
}

// The hole state each player is shown with: the newest, except the player whose shot is held,
// who keeps what they had before it. prev: the shown copies (or nulls), H.hs: the newest.
export function shownHoles(prev, hs, heldPid) {
  return hs.map((h, i) => (i === heldPid && prev[i] ? prev[i] : Object.assign({}, h, prev[i] && prev[i].prev && !h.prev ? { prev: prev[i].prev } : {})));
}

// The scores and the match as last shown: a copy taken whenever nothing is held
export function snapshot(R) {
  return { players: R.players.map(p => ({ card: Object.assign({}, p.card), picked: Object.assign({}, p.picked) })), match: R.match ? JSON.parse(JSON.stringify(R.match)) : null };
}
// The round as this screen shows it: the real one, or (while a result is held) with the scores and
// match from the last snapshot. Everything else (names, colours, setup) is the newest.
export function shownRound(R, snap, held) {
  if (!held || !snap || snap.players.length !== R.players.length) return R;
  return Object.assign({}, R, { players: R.players.map((p, i) => Object.assign({}, p, snap.players[i])), match: snap.match });
}
