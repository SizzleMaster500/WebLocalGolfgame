# Phase 10: VOLT fixes and setting, a tidy control bar, a beer cart that gets itself unstuck

Four fixes from playing phase 9. **Don't change anything else.** After each section, check local and online play, and run `node --test tests/`.

---

## 1. VOLT: you can take several but can't drink one

**What the owner saw:** he could take several VOLTs from the cart, but couldn't drink one. In his screenshot his golfer is holding a VOLT, yet the hint bar shows "**K** Beer" and "**J** Beer cart" instead of "**I** Drink" and "**L** Drop".

**What to look at in `src/course/play.js`** (reproduce first, then fix every one of these):
1. **Drinking needs a second, separate press.** `keydown` only calls `voltKey()` when `!e.repeat`. The first press of `I` *grabs* the can; holding `I` from that same press does nothing, because the repeats are ignored. You have to let go and press `I` again, and hold it. The toast says "Hold I to drink", so players hold the first press and nothing happens. The same applies to beer with `K`.
   **Fix:** keep holding the grab press. If `I` (or `K`) is **still held about 0.4 s after grabbing**, start drinking straight away. Pressing again also drinks. Release stops drinking, as now.
2. **The hint bar shows the wrong player.** `beerHint(p)` (around line 1908) gets a player who **isn't** the one holding the can. The can is set on `ctlP()` in `voltKey(ctlP() || p, …)`, but the hints are made for another player object (`curP()` or `myPlayer()` in some states, for example when it isn't your turn or in local play). Use **the same player everywhere**: the one this computer controls right now (`ctlP()`), for grabbing, drinking, dropping, the hints and the drinks HUD.
3. **A dropped VOLT goes back on the shelf.** `voltLeft()` counts only finished VOLTs plus the one in your hand. Grab, drop with `L`, grab again, and you can take as many as you like.
   **Fix:** **count a VOLT when it's grabbed**, not when it's finished. Ask the host when grabbing (`req { a: 'voltGrab' }`); the host checks the allowance (section 2), counts it, and only then does the can appear in the hand. A dropped or thrown VOLT is gone, and the charge only comes from finishing it (as now).
4. **One can in your hand at a time**, beer or VOLT: you can't grab anything while holding a can. Show "You've already got a can: drink it (hold I/K) or drop it (L)".
5. Check that drinking isn't blocked by the "at the ball" rule in any state where you're walking or in the cart (`atBall` must only be true in `aim`/`address` for **your own** turn).

**Tests:** a small test for the VOLT count without rendering: grab → counted; drop → stays counted; grab when the allowance is used up → refused; finish → 3 charged shots; finish again while charged → back to 3 (they don't add up).

Then test by hand: local play with 2 players and online with 2 windows. Grab and drink a VOLT by pressing and holding `I` once. The hint bar must show **I Drink / L Drop** while holding it.

---

## 2. Setting: how many VOLTs per round

Replace the fixed allowance (`voltMax()`: 2 for 18 holes, 1 for 9) with a **host option in the game setup** (local setup and the online lobby):

**VOLT energy drinks:** `Off` · `1 per round` · `2 per round` (default) · `3 per round` · `Unlimited`

- The number is **per player per round**, whether 9 or 18 holes.
- **Unlimited:** grab as many as you like, still one can in your hand at a time. Finishing a VOLT while charged **refills to 3** charged shots; they **never add up** (no 6 or 9 charged shots), so the boost stays the same size.
- `Off` works like today's "Power-ups: off" (replace that option with this one).
- The drinks HUD shows "⚡ 2" (how many are left), or "⚡ ∞" when unlimited.
- The scorecard keeps marking holes with charged shots (⚡). The end-of-round screen shows the setting used, e.g. "VOLT: unlimited".
- Online, the host checks the allowance (section 1, point 3).

---

## 3. A tidy control bar at the bottom

**The problem:** the hint bar now shows two full rows (Walk, Run, Jump, Beer, Beer cart, Play, Call cart, To my ball, Rangefinder, Emotes, Card, …). It's cluttered and covers the view. The owner likes having the controls at the bottom, but fewer of them.

**Change:**
- **At most 5 hints at a time, in one row**, chosen for the current situation and in order of importance. Everything else goes into a full **controls list**.
- **What to show in each situation:**

| Situation | Hints shown |
|---|---|
| Walking, your turn | F Play · T To my ball · E Cart (when near one) · V Rangefinder · H All controls |
| Walking, not your turn | Y Watch · T To my ball · V Rangefinder · B Emotes · H All controls |
| In the cart | W/S Drive · A/D Steer · E Get out · T To my ball · H All controls |
| At the ball (aim) | F Step up · ←→ Aim · ↑↓ Club · V Rangefinder · H All controls |
| At address | Mouse Swing · Hold click Hit · Esc Back · G Green read (on the green) |
| Holding a can | I/K Drink · L Drop (instead of the two least important hints) |
| Ball in flight | Space Skip · Y Watch |

  "Near a cart / beer cart" hints (E, K, I, J) only appear **when you're actually close** to a cart or the beer cart, and replace the least important hint.
- **`H` (or the "?" button in the corner) opens the full controls list.** `H` already opens How to play (`UI.showHelp`); give that screen a **Controls** tab that opens first. It's a neat panel in groups (Moving, Playing, Carts, Drinks, Social, Camera & tools), showing all keys. `H` or `Esc` closes it. It doesn't pause the game online.
- **The bar fades to about 40% opacity** after 5 s with nothing new, and comes back to full when the situation changes or a new hint appears.
- An option under Options → Display: **"Control hints: Full / Compact (default) / Off"**. Full is today's behaviour, Compact is the above, Off hides the bar (`H` still works).
- Keep the current key-cap style.

---

## 4. Beer cart (and called carts) get stuck on trees

**What the owner saw:** he called the beer cart; while turning round, it hit a tree and stayed stuck.

**Cause** (`autopilot()` and `update()` in `src/render/golfCart.js`): the self-driving cart **never reverses**. When it bumps a tree, `update()` bounces it back a little (`speed = -speed * 0.25`), but the autopilot then drives **forwards into the same tree again**, forever. Its turns are also very wide (it keeps 30% throttle while turning sharply), so turning round near trees easily runs into them. The same autopilot is used when a player calls their own cart, so that can get stuck too.

**Fix: make the autopilot smart enough to get out on its own:**
- **Look ahead and avoid:** before each step, probe 3 directions (straight, 30° left, 30° right), about 4–6 m ahead, for trees, blocked ground (greens, tees, bunkers, water), golfers and carts. Steer towards the clearest one that still leads towards the next waypoint.
- **Turning round:** for a turn of more than about 120°, do a **three-point turn**:
  1. Slow down and stop.
  2. Reverse with full lock one way for about 1–1.5 s.
  3. Drive forward with full lock the other way.
  Or, if there's room, turn in a wide loop on open fairway. Never just keep crawling forwards into something.
- **Notice when it's stuck:** if the cart has moved less than about 0.5 m in 1.5 s while trying to drive, it's stuck. Then:
  1. Reverse straight back for about 1.5 s (2–3 m), with the wheels turned away from the obstacle.
  2. Try again, steering to the other side of the obstacle.
  3. If it's stuck **3 times in a row**, or for over 10 s in total, **reset it**: fade it out, put it back at the nearest free point on the cart path, facing the right way, and fade it in. Tell the player who called it: "The beer cart found another way".
- **Driving to a player off the path:** follow the path as far as possible. Only leave it for the last 15 m (from phase 9), on fairway or rough, with the look-ahead avoiding trees. If the straight route from the path is blocked, wait on the path and show "The beer cart is waiting on the path, 20 m away".
- **Use this for all self-driving carts:** the beer cart, a player's called cart (`C`) and the range ball-picker cart if it shares the code.
- **Online:** the host runs the beer cart (phase 9), so the host's computer does all of this and the others just see the result.
- **Test:** a small test without rendering: put a cart facing a tree with the next waypoint behind it. Within 10 s of simulated time it must either reach the waypoint or be reset to the path, and never sit still. Also a cart that has to turn round next to trees.

---

## Done when
- A VOLT is grabbed and drunk with one press-and-hold of `I`. While holding it, the hints show I Drink / L Drop. Dropping one doesn't give it back, and you can't hold two cans.
- The host can choose VOLTs per round: Off, 1, 2, 3 or Unlimited. Unlimited never gives more than 3 charged shots at once.
- The control bar shows at most 5 hints that fit the situation, fades when nothing changes, `H` opens the full list, and Options has Full / Compact / Off.
- A called beer cart (or player cart) that bumps into a tree reverses and gets round it, turns round with a three-point turn, and resets itself to the path if it can't get free.
- Nothing else changed: local and online play work, there are no console errors, and all tests pass.
