# Phase 6: reliable multiplayer, 6 players, rejoining, performance

The owner played online rounds with several friends. It's fun, but online play breaks sometimes, and it gets slower with more players. This phase is mainly about **making online play reliable**, then **6 players**, **rejoining**, **performance** and a few smaller fixes.

The order matters: section 1 fixes the root cause of several bugs at once. After each section, test with at least **3 browser windows on `localhost`** (one host, two guests), including the tests described in that section, then run `node --test tests/`.

---

## 0. Quick fix: signs lose their first letter
**Bug:** signs show "OLE 1" and "AIRWAY FRIENDS".
**Cause:** `signTexture()` in `src/render/textures.js` sets the font size from the canvas height and never checks the width. "HOLE 4" at about 99px bold is far wider than the 256px canvas, so the text is cut off on both sides. The same happens with "FAIRWAY FRIENDS" (59px on a 512px canvas).
**Fix:** for each line, measure the text with `g.measureText(ln).width`, and if it's wider than `w * 0.86`, scale the font down until it fits (or pass a `maxWidth` to `fillText`, but proper scaling looks better). Check every sign: the hole number boards, the clubhouse sign, the range bay numbers and distance boards, and the beer cart. Add a small test that builds each sign's lines and checks that the measured width fits. If node has no canvas, test the size calculation as a pure function.

---

## 1. Multiplayer reliability: the host is always in charge, and the game can't get stuck

### Symptoms the owner saw
- Sometimes the game got stuck at the end of a hole and nobody could continue.
- Player 2's screen said player 1 was up while player 1's screen said player 2 was up, so nobody could play.
- Other players' balls sometimes disappeared.

### Causes found in the code
1. **The host only moves the game on when its own screen finishes animating the shot.** The host's `onShotEnd()` in `src/course/play.js` runs the rules, the next turn and the end of the hole, but only after the host's *own* replay of the flight finishes. When the host's tab is in the background (someone switches to Discord), the browser pauses `requestAnimationFrame`, so the host's replay never ends. Then the turn never moves on, for everyone. There's no `visibilitychange` handling anywhere.
2. **No order numbers and no full state.** Guests apply `turn`, `sync`, `hole` and `holeEnd` messages one at a time, partly delayed (`pendingTurn`, `pendingSync`) until their own animations finish. `remoteShot()` also sets `C.cur` locally. If a message is missed, overwritten (a second `pendingTurn` replaces the first) or arrives in a different order, the guest's idea of whose turn it is drifts from the host's and never gets corrected.
3. **Everything goes over one reliable channel.** Presence messages, 10–20 a second from every player, queue up in front of important messages such as `turn`, so turns arrive late and more so with more players.

### The fix: one shared game state, owned by the host
- **Keep the round's rules in one place, separate from drawing**, in a new module `src/course/roundState.js`: the hole, whose turn it is, the phase (`teeing`, `playing`, `shotInFlight`, `holeEnd`, `roundEnd`), each player's hole state (ball position, lie, strokes, done or picked up, connected), the scores, and a **sequence number `seq`** that goes up on every change.
- **Only the host changes this state.** The host's game logic must **not depend on animations or `requestAnimationFrame`**:
  - When a shot arrives, the host applies the rules straight from the shot data (end point, water, out of bounds, holed). The result is already in the shot (`res`); none of it needs the replay.
  - Set the next turn after a **fixed pause based on the shot's flight time** (`res` duration plus about 1.5 s for the result message), using `setTimeout` or `setInterval`, never the render loop.
  - **The host's logic must keep running when the host's tab is in the background.** Timers are slowed down in background tabs too (to about one per second), so the host should work on "has enough time passed since X" checks, not on counting animation frames. Also use the `visibilitychange` event: when the host's tab comes back, catch up straight away. When it's hidden, show the others a small "Host is away" note, but keep the game going.
- **The host sends the full state in every update:** after every change, send `state { seq, ...full state }`. While nothing is happening, resend it every 2 s as a heartbeat. The state is small (a few hundred bytes), so sending all of it every time is fine.
- **Guests only display the latest state:**
  - Ignore any state with a `seq` lower than the one already applied.
  - Rebuild what's shown from the state every time: whose turn it is, where every ball lies, scores, the players panel, the hole number.
  - Animations, such as a flight replay, play on top of this, but must never hold back or change the state.
  - If a guest receives a new state while its replay is still running, the replay may finish, but the HUD and turn display update straight away.
  - **Remove `pendingTurn`, `pendingSync` and the local `C.cur` change in `remoteShot()`.**
- **Guests ask for something, the host decides:** a guest's shot, unplayable, mulligan, or "ready for the next hole" is sent as a request. The host checks it (is it really that player's turn? does that computer own that player?), applies it, and sends the new state. The guest's own screen may play its shot immediately, but the result counts only once the host's state confirms it.
- **Moving to the next hole:** the host moves everyone on when every connected player has pressed "Next hole", or after 20 seconds, whichever comes first. A player who is disconnected or in the menu never holds the group up.
- **Balls never disappear:** every player's ball is drawn from the state (not done, and teed off), on every computer, through one `renderBalls()` function that runs whenever a state arrives. A ball is hidden only when that player has holed out or picked up.
- **Separate channels:** open a second PeerJS data connection with `reliable: false` (or `ordered: false`) for **presence only**: positions, poses, carts. Keep the reliable channel for game messages and state. Presence that arrives late is simply ignored, because each presence message carries a timestamp and older ones are dropped.
- **Watchdog:** if a guest gets no state for 6 s, show "Reconnecting…" and ask the host for a fresh state (`stateRequest`). If nothing comes back for 15 s, offer to rejoin (section 2).
- **Host "Fix game" button** in the in-game menu (host only): resends the state and asks every guest to rebuild from it. It's a safety net that should never be needed.
- **Network debug panel** (toggled with `F9`): shows my id, host or guest, the last `seq`, whose turn the state says, the phase, ping to the host, and the last 10 messages. This helps the owner report bugs; it's hidden by default.

### Tests
- Unit tests for `roundState.js` without any rendering: play a 3-player hole from state changes only (shots, water, out of bounds, holed, gimme, picked up); check the turn order, the next-hole move and the `seq` increase; check that a guest given states out of order ends up on the newest one.
- Manual test with 3 windows: **while it's a guest's turn, put the host's tab in the background for 30 s.** The guest's shot must be resolved and the turn must move on; bringing the host's tab back must show everything correctly. Also: refresh a guest mid-shot, close the host's tab briefly (section 2), and play a full 3-hole round twice with no stuck turns.

---

## 2. Rejoining after a disconnect

### Guests
- When a guest first joins a room, they get a **player token** (random, saved in `localStorage` under the room code). When joining again with the same code and token, **the host gives them back their old slot** (name, colour, scores, ball), updates which computer owns that player, and sends the full state.
- When a guest's connection drops, they're marked **disconnected, not left**:
  - Their golfer fades out, and their name tag shows "reconnecting…".
  - Their turn is skipped while they're away; they play the shots they missed once they're back (the "farthest from the hole plays first" order sorts this out).
  - If they're still gone at the end of a hole, they get the stroke limit for that hole, as for leaving now.
  - After **5 minutes** without them coming back, they count as left.
- **On the guest's side:** when the host connection drops, try to reconnect by itself (after 1 s, 3 s, 6 s and 10 s), with a "Reconnecting…" banner. If that fails, show a **Rejoin** button and a **Back to menu** button. Opening the same invite link again also rejoins.
- **A guest refreshing the page:** the `#join=CODE` in the address and the saved token make them rejoin automatically, straight back into the round.

### The host
- The host saves the round state in `localStorage` after every change.
- If the host's page closes or refreshes, the title menu shows "**Resume hosting game ABCDE**". It registers the same PeerJS id again (retry every 2 s for up to 60 s, since the PeerJS server may keep the old id for a short while) and reloads the state. Guests' reconnect attempts then find the host again by themselves.
- While the host is gone, guests see "Waiting for the host to come back…" with a **Back to menu** button, not an immediate "game over".

---

## 3. Up to 6 players online
- `MAX_PLAYERS = 6` in `src/net/lobby.js`. Local play on one computer can stay at 4 (it's too slow with 6 taking turns), but make it a setting so it's easy to change.
- **Colours:** 6 clearly different player colours that work for colour-blind players too (for example white, yellow, red, blue, orange, purple). Use them for balls, shirts, name tags and lines on the map.
- **Carts:** 3 carts for 6 players, **two players per cart** (driver and passenger, which already exists as "ride"). Pair players automatically in join order, and let them swap seats. Any player can still walk or fast-travel.
- **Tee:** spread up to 5 waiting golfers in a curve behind and to the side of the tee, never on the hitting spot.
- **UI:** the players panel, scorecard and end-of-round screen must fit 6 players at 1280×720 (smaller rows, with the hole columns scrolling sideways if needed). Lobby: 6 places.
- **Order of play:** honours on the tee still use the last hole's scores for all 6.
- Do this after sections 1 and 2, then test with 6 windows. Two computers with 3 windows each is fine.

---

## 4. Performance with more players

The owner noticed the game gets slower with more players. Measure first, then fix. Add an **in-game performance panel** (`F8`): FPS, frame time, draw calls (`renderer.info.render.calls`), triangles, number of shadow casters, and milliseconds spent in physics, network, updates and drawing.

Likely costs and fixes:
- **Network:**
  - Presence goes on the unreliable channel (section 1).
  - Send it **only when something has changed**, as short arrays instead of JSON with field names: about 10 Hz walking, 20 Hz at address, and every 1 s when idle.
  - The host relays messages to all the other guests once, not twice.
  - Smoothly interpolate other players' positions, keeping about 100 ms of buffer.
- **Other players' golfers:**
  - Far-away golfers update their animation less often: every frame within 30 m, every 3rd frame within 80 m, and beyond that, a static pose that only moves position.
  - Turn off their shadows beyond about 40 m.
  - Hide golfers that are off-screen (frustum check) before doing their bone maths.
- **Name tags:** update their screen position at most 20 times a second, and change the DOM only when the position moves by more than a pixel. Better: draw them as sprites in the 3D scene instead of DOM elements.
- **Carts, ragdolls and the beer cart:** no shadows beyond 40 m; and as already planned, ragdolls run only while needed.
- **Grass:** keep the instancing, but make the visible range and density depend on the quality setting. Add an **"Auto" quality** (the new default) that lowers the pixel ratio, grass density and shadow resolution step by step when FPS stays under 50 for 3 s, and raises them again above 58.
- **Shadows:** one directional light. Shadow map 2048 on high, 1024 on medium, off on low. The shadow area follows the camera and only covers about 120 m around it.
- **Drawing:** combine static props (fences, stakes, signs, benches) per hole into a few merged meshes or `InstancedMesh`es to reduce draw calls. Aim for fewer than about 300 draw calls on a busy hole.
- **Rendering in the background:** when the tab is hidden, stop rendering entirely; the game logic carries on (section 1).

**Target:** with 6 players on one hole, the game should hold at least 55 FPS on "Auto" on a normal laptop with a graphics chip from the last few years, and online play shouldn't slow down compared with playing alone.

---

## 5. Watch camera (Y) gets stuck on the last position
**Bug:** pressing `Y` to watch the player who's hitting leaves the camera stuck where it was.
**Cause (`camera()` in `src/course/play.js`, around line 1190):**
- While watching, the course camera `return false`s in two cases: when the other player is at address, and during their flight or rest. That hands control back to the main camera rig in `main.js`, which uses `game.pos` and `game.yaw`.
- Those only follow the other player in one place (`netFrame()`, around line 1107), and only in some states. The rig's mode is also left over from walking or `'follow'`, so it doesn't switch to the flight camera.
- The result is a camera stuck on old values.

**Fix:** make a proper **watch camera** in its own small function, which takes its targets directly every frame and never relies on the shared `game.pos`, `game.yaw` or rig mode:
- **They're walking or driving:** follow their golfer or cart from behind, as today.
- **They're at address:** a camera behind them and slightly to the side, looking along their aim line (using the `yaw` in their presence), so you see them swing.
- **Their shot is in flight:** follow their ball using the same flight and landing camera as your own shots, then show where it finishes for 1.5 s.
- **Then** stay on them until `Y` is pressed again, or until it's your turn.
- Switching between these must always blend smoothly, and switching off watch mode always returns the camera to your own golfer or cart.
- The "Watch other players' shots" option uses this same camera, just for the flight part.

---

## 6. Rangefinder always available, and others can see you use it
- `V` opens the rangefinder **at any time**: walking, waiting for your turn, at your ball before stepping up, sitting in or driving the cart (it stops the cart), on the tee while others hit.
- It's not available while swinging, at address with the mouse locked, or in the ragdoll. Pressing `V` at address steps back out first, then opens it.
- It reads the distance from **your own position** to the point under the crosshair, and locks onto any flag. It also shows the height difference ("+4 m uphill").
- **Online:** send `rf: true` in presence while it's open. Other players see your golfer **holding a small rangefinder up to their eye**: a little dark box with a lens in the lead hand, at eye height, with the head tilted slightly. Fade it out when closed.
- Your own golfer uses the same pose (visible if you look at yourself in watch or other camera views).

---

## 7. Minimap: zoom and pan to plan shots
- **Mouse wheel over the map** zooms it, from the whole hole (as now) to about 6× closer, centred on the mouse. Scrolling over the map must not change club or step back from the ball. Add **+ / −** buttons on the map and a **Reset** button that shows the whole hole again.
- **Drag** to pan when zoomed in. The map keeps your ball and the flag marked even off-screen, with small arrows at the edge.
- **Hover** shows a crosshair with the distance **from your ball** to that point and **from that point to the pin**, in your units, e.g. "165 m · then 87 m to pin". **Click** sets your aim at that point, as today if that's already supported.
- Press **`N`** to show a **big map** (about 60% of the screen, centred), with the same zoom, pan and hover. Press `N` or `Esc` to close it. (`M` stays mute.) On the green, the zoomed map also shows the slope balls (green reading) if those are on.
- Keep the map sharp when zoomed: draw it from the hole data (vector shapes on the canvas) at the current zoom, rather than scaling up a small bitmap.
- Show any other player's ball, in their colour, when it falls within the view.

---

## Done when
- Signs show their full text ("HOLE 1", "FAIRWAY FRIENDS").
- Online, turns can't get stuck or out of sync, even when the host's tab is in the background for 30 seconds or longer. Every computer shows the same player up, and other players' balls never disappear.
- A guest who refreshes or loses their connection can rejoin and carry on with their scores. A host who refreshes can resume hosting.
- 6 players can play an online round.
- `F8` shows performance numbers, and with 6 players the game holds about 55 FPS on Auto quality on a normal laptop.
- `Y` watches the player who's hitting properly (walking, at address, ball flight), and switching back always works.
- The rangefinder works at any time, and others see you holding it up.
- The minimap can be zoomed, panned and hovered for distances, and `N` opens a big map.
- Local play still works, there are no console errors, and all tests pass, including the new `roundState` tests.
