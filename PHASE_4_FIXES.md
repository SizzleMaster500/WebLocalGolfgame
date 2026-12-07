# Phase 4: multiplayer and polish fixes

The owner has played full online rounds with a friend. The course, carts, swing and online play work well. This file lists what to fix next, in priority order. Keep everything else as it is, and keep local (one-computer) play working exactly as now.

After each section, check that local play and online play (two browser windows on `localhost`) both still work, and that `node --test tests/` passes.

---

## 1. Online: free movement when it isn't your turn (most important)

**The problem.** When it's another player's turn, you're put in the `spectate` state (`beginTurn()` in `src/course/play.js`). In that state `keydown()` blocks almost every key, the camera is locked to the other player, and `game.pos` is set to *their* ball, so your golfer can end up standing on the same spot as theirs. You can't walk, drive to your ball or do anything until they've hit. The same happens the other way round.

**What we want.** Online, every player always controls their own golfer. Only the *hitting* is turn-based.

- When it's not your turn, you're in your normal `walk` / `cart` state: walk with WASD, run, get in and drive your cart, drive to your ball, use the rangefinder, look at the scorecard, emote. Your position is sent to the others through `presence` as it is now.
- You **can't** step into the address view or hit a ball until it's your turn. Pressing `F` at your ball then shows "Waiting for Reed to play", for example.
- The camera follows **your own** golfer or cart, not the player who is hitting.
- **Watch mode** (optional): press `Y`, or click the hitting player's name in the players panel, to watch them. The camera then uses today's spectate camera on them, and `Y` again returns to your own golfer. Also add an option, **"Watch other players' shots"** (on by default): when someone else strikes the ball, the camera follows their ball flight to where it stops, then returns to your own golfer by itself. You can move your golfer while this happens.
- When your turn comes, show a clear banner "**Your turn**" with a short sound. If you're far from your ball, remind the player of `T` (fast travel) and the cart.
- **On the tee:** at the start of a hole, put every player's golfer in a group at the side of and behind the tee box, a couple of metres apart, never on the hitting spot. The player whose turn it is gets placed at the ball as now. Do the same if someone fast-travels to a ball another player is about to hit.
- **Never move a player who isn't hitting onto another player's ball.** Remove the code in `netFrame()` that sets `game.pos` to the other player's ball while spectating, except in watch mode, where only the camera moves.
- When a shot lands close to another player's golfer, that player isn't moved; the ball can simply stop next to them.

Keep the host in charge of whose turn it is, as now. Only the ability to move freely changes.

---

## 2. Leaving an online game and starting a new one

**The problem.** There's no way to leave an online game from inside it. After a round with one friend, the owner couldn't start a new game with someone else.

- Add **"Leave game"** to the in-game menu (`Esc` / the menu button) and to the scorecard screen whenever you're online. Ask for confirmation first.
- **A guest leaving:** tell the host (the existing `peer-left` handling marks them as left), close the connection, and go back to the title menu.
- **The host leaving:** ask whether to "End the game for everyone". If yes, tell all guests "The host ended the game" (reuse the existing message) and close every connection.
- In both cases, completely reset the online state: destroy the PeerJS peer (`peer.destroy()`), clear the `Net` object, remove `#join=CODE` from the address bar (`history.replaceState`), clear any saved online round, and reset the lobby. After that, **Play online** must be able to host a new game or join another one without reloading the page.
- **"Resume round"** in the title menu must only offer local rounds. An online round that was left can't be resumed alone. Either don't save online rounds, or save them with a flag and skip them in the menu.
- The end-of-round screen online should show "Play again with the same players" (host only) and "Leave game".

---

## 3. Collisions: golfers and carts can't pass through each other

**The problem.** You can walk straight through carts, and carts drive through golfers.

Add simple 2D collision (on the ground plane, x/z only) in one new module, `src/course/collide.js`, used by both walking and driving:

- **Golfer:** a circle, radius 0.35 m.
- **Cart:** a box about 1.3 m × 2.4 m, rotated with the cart's yaw. Check with oriented-box against circle, and oriented-box against oriented-box for cart against cart.
- **Rules:**
  - A golfer can't walk into a cart or another golfer: push them back out along the contact normal so they slide along the edge instead of getting stuck.
  - A cart can't drive through a golfer or another cart: on contact, stop it with a small bounce, as `golfCart.js` already does for trees (`speed = -speed * 0.25`), play the bump sound, and show a toast like "Watch out for Ethan!" no more than once every few seconds.
  - Golfers also can't walk through tree trunks (reuse the tree list the carts use).
- **Include the other online players**, using their latest synced positions from `presence`. Each computer only moves its own player and cart, so a remote player is treated as a fixed obstacle, never pushed.
- **Ignore collisions** for a player sitting in a cart (riding or driving uses the cart's box), for golfers at the address view, and during fast travel. Fast travel should place you at a free spot next to your ball, never inside a cart or another golfer.
- Keep it cheap: only check objects within about 10 m.

---

## 4. Putting: the swing sticks, then jumps

**The problem.** The putter feels stuck and then jumps as you take it back. It's worse online.

**Cause 1 (both modes), in `SwingInput.alpha()` in `src/swing.js`.**
- Before the swing starts, the putter angle is `b / full * 2.35`, capped at 0.15.
- When the backswing starts, it switches to `top * b / max`, where `top = 0.12 + raw * 0.5`, which already includes a fixed 0.12.
- So the putter jumps as the swing starts, then moves slowly, because the angle depends on `max` and not on where the mouse is.
- **Fix:** make the club angle a smooth, continuous function of the current position `b` only, in every phase. For the putter, use something like `alpha = clamp(b / full, -1, 1.3) * 0.6`. For full swings, keep `b / full * 2.35` capped at 2.7, which is what the current formula works out to anyway.
- No offsets, and no change of formula between idle, back and down.
- Add a unit test: moving `b` in small steps from 0 to full and back changes `alpha` by only a small amount per step, with no jumps.

**Cause 2 (online).** Other players' swing angle (`presence.a`) arrives only 10 times a second and is applied straight away with `golfer.pose(n.a)`, so a watched swing looks jerky.
- **Fix:** smooth the received angle towards the target each frame, the same way positions are smoothed.
- While a player is at the address view, send presence more often (every 50 ms).
- When their real strike happens (the `shot` message), play the follow-through on the watching computers immediately.

Also check that **putting distance feels right at low power**: a 1–3 m putt must be easy to control. If the mouse sensitivity setting makes short putts too twitchy, give the putter its own sensitivity, using less mouse travel per metre than full swings.

---

## 5. Greens: a clean cut, no checkerboard

**The owner's taste:** no checkerboard. Greens should look like a freshly cut, smooth real green.

In the terrain shader (`src/render/terrainMesh.js`, the `cGreen` part around line 82):
- **Remove the checkerboard.** Use one even, rich green with a very fine grain (high-frequency noise, low contrast), so it reads as short, dense, smooth grass from close up and as a flat colour from far away.
- If there's any pattern at all, make it very faint, wide stripes in a single direction (the direction of the last mowing), about 1 m wide, hardly visible. Make this an option in the course data (`greenStripes: false` by default).
- Make the **fringe/collar** clearly different: a band about 1 m wide around the green, slightly longer grass and a slightly darker and more yellow green, with a soft edge into the green and a sharper one into the rough.
- **Cup:** a clean white rim (the liner), a dark inside with a little depth (a short dark cylinder), and the flagstick's shadow on the green.
- Remove the green-on-green lighting noise that makes greens look patchy, and add a very slight sheen at low sun angles if it's cheap.
- Check the green mesh is fine enough that slopes look smooth, with no visible steps or triangles near the cup.
- Check it from the address view on the green (close up) and from the tee (far away). It should look like a real, freshly cut green in both.

---

## Done when
- Online, while another player is hitting, I can walk, drive my cart to my ball and look around. I'm never moved to their spot, and I can't hit until it's my turn. `Y` lets me watch them, and their shots are followed automatically if the option is on.
- I can leave an online game from the menu, then host or join a new one with someone else without reloading the page.
- Golfers can't walk through carts, golfers or tree trunks, and carts can't drive through golfers or other carts, online too.
- The putter moves smoothly with the mouse, with no stick or jump, and other players' swings look smooth online.
- Greens look like a clean, real cut green with a proper fringe and cup, and no checkerboard.
- Local play still works as before, there are no console errors, and all tests pass (including the new ones for the putter angle and collisions).
