# Phase 14: the crowd ring that actually happens, and a caddy whose advice is right

Two things from the last Tour Match Play round:
1. "Fore!" works, but the crowd **doesn't move**: no ring, no lane, no marshals.
2. The caddy's advice is often **wrong or random**: clubs and putt reads that don't play like the caddy says, and caddies standing in odd places.

**Don't change anything else.** After each section, test Tour mode locally and online, check FPS with `F8`, and run `node --test tests/`.

---

## 1. The ring never forms

**What the owner saw (screenshot):** his ball is in the rough, right by the gallery rope, about 20 m from the pin. The spectators stand where they always stand, right behind the rope. No ring, no lane to the hole, no marshals.

**Likely causes** (check each, with the `roomDebug()` numbers on screen in the `F9` panel):
1. **The ropes are ignored.** `setBalls()` in `src/render/crowd.js` calls `inGallery(list, null, b.x, b.z)`, passing **`null` for the ropes**. So a ball only counts as "in the gallery" if a **spectator** is within 3 m. A ball lying by the rope, with the front row 2–4 m behind it, usually doesn't count, so no ring is made.
2. **3 m is too tight.** Spectators stand a little behind the ropes, so a ball just outside the rope or a metre inside it is often 3–5 m from the nearest person.
3. **The ball list:** `roomFrame()` builds the list from `q.hs` (the result that's been shown). Check that it updates once the result is applied (phase 12/13 hold the result back during the replay), and that it includes **the ball of the player whose turn it is**.
4. **`movable(i)` and `shownN()`:** check that the spectators near the ball count as movable at every crowd level (low, medium, high, auto), and that a crowd level change (auto quality) doesn't reset the ring for good (`reset()` sets `ringKey = ''`; the next `setBalls()` call must rebuild it).
5. **Is the offset buffer actually uploaded?** Check that the moved spectators' `aOff` values are written and `needsUpdate` is set while they move, and that the vertex shader really uses `aOff`.

**Fix:**
- **Pass the ropes** to `inGallery()` and use a wider rule: a ball is "in the gallery" if it's within **4 m of a rope** or **5 m of a spectator**.
- **Also make room when the ball is just outside the ropes**, if the line to the hole or the swing space (3 m behind the ball) would hit spectators. In other words, whenever a spectator stands within 6 m of the ball **inside the lane or the swing area**.
- **When the player walks up to their ball** (within 25 m), the ring must already be there or form then. It must never wait until the player is at address.
- **Marshals:** the two nearest marshals (within 60 m) walk over at walking pace (not teleporting) and stand at the edges of the lane, facing the crowd, arms out a little. If there are no marshals close enough, use two spectators from the ring to stand there instead (so there's always someone holding the line).
- **When the ball has been played** (and has landed somewhere else), everyone walks back to their spot over about 3 s, as planned.
- **Online:** the same on every screen, worked out from the shown ball positions (no messages), as now.
- **Tests** (`makeRoom.js`, no rendering):
  - a ball 1 m inside a rope with spectators 3.5 m away makes a ring;
  - a ball 2 m outside the rope with spectators in the line to the hole clears the lane;
  - a ball 20 m from any spectator does nothing;
  - nobody in the lane (±25°) or within 5 m of the ball after the ring forms;
  - the two marshal spots are on the edges of the lane.
- **Check by hand:** hit balls on purpose into the gallery at a tee, the landing zone and round a green. The ring forms within 2 s, the lane to the hole is clear, the marshals come over, you can walk up and hit, and the crowd returns afterwards.

---

## 2. Caddy advice that matches how the ball actually plays

**What the owner said:** the caddy says random stuff, the advice doesn't play like that, and the putt reads aren't accurate.

**Why** (`src/course/caddy.js`): the advice comes from rough formulas, not from the game's real physics:
- **Wind:** `playsLike()` uses a flat +1.6% per m/s into the wind and −0.8% downwind. The real ball flight in `physics.js` reacts quite differently (more for high shots, less for low ones). A **crosswind is ignored**, so there's never "aim left".
- **Height:** every metre up adds one metre, which is only roughly right.
- **Club choice:** `pickClub()` picks the club whose **full carry** matches the distance to the **pin**. It ignores the roll after landing (full irons roll 5–10 m, wedges with spin come back), so the ball often runs past. There are **no part swings**: in the owner's screenshot, 20 m from the pin in the rough, the advice is a full lob wedge (51 m).
- **Off the tee:** it always suggests the driver, unless there's trouble beside the landing area. It doesn't check hazards **in front** (a creek at 260 m), so it suggests a driver into the water.
- **Putts:** `greenRead()` averages the slope across the straight line and multiplies it by the length. It ignores how fast the ball is going (a slow ball breaks much more), how the slope changes along the line, and the green's speed. It also gives **no aim point and no pace**, so it's often simply wrong.

**Fix: the caddy simulates the shot with the real physics** before speaking, and then says what the simulation shows. `physics.js` is pure and fast, and simulating a shot takes well under a millisecond, so trying 50–100 shots is fine (spread it over a few frames if needed so nothing stutters).

### Full shots and approaches
- From the **real ball position, lie, wind, terrain and trees**, simulate a **perfect strike** (no random error, normal spin) for **every club in the player's bag** at **100%**, plus, for the wedges and 9 iron, at **95% down to 40% in 5% steps**.
- Aim each one straight at the target. Then **adjust the aim** (a few quick tries) so the ball **finishes** on the line to the target, which accounts for crosswind and curve. Remember that aim offset.
- **The target:**
  - Usually the pin.
  - If the pin is within 5 m of water, a bunker or the edge of the green on the side of the trouble, aim for the **middle of the green**, and say so ("Pin's tucked by the water, play to the middle").
  - From over 230 m away on a par 5, the target is a good **lay-up spot** (fairway, a full wedge from the green, away from hazards) or the green if it can be reached safely.
- **Choose the shot** whose **final resting spot** is closest to the target **without** finishing in water, out of bounds, a bunker or behind trees. Prefer a full swing over a part swing when both are within about 3 m.
- **What the caddy says**, using the simulated numbers, e.g.:
  - "**149 to the pin, playing about 160**: into the wind and a little uphill. **8 iron, full.** Aim about **4 m left of the flag**, the wind will bring it back."
  - "**36 to the pin**, from the rough. **Sand wedge, about a 70% swing.** It'll release a few metres."
  - "**Lay up.** 7 iron to about 100 out, short of the creek."
  - The "playing about" number is the carry the chosen shot needs, from the simulation (not the formula).
  - Mention **roll** when it's over 5 m ("it'll run about 8 m"), and **spin** when the ball will check or come back.
- **Off the tee:** simulate the driver and the next 2–3 clubs down. If the driver's simulated finish is in water, a bunker, out of bounds or the trees, or brings a hazard into play within about 10 m, suggest the longest club that finishes **safely in the fairway**, and say why ("**3 wood.** Driver brings the creek into play").
- **The suggested club is pre-selected** for you when the advice is given (as the automatic club choice now does). You can change it as usual. The aim line is **not** moved for you; you aim yourself, using the advice.
- **The power percentage** matches the swing meter's percentage, so "about 70%" means filling the meter to 70%.

### Putts
- **Simulate putts with the real green physics:** from the ball, try aim points across the hole (from 2 m left to 2 m right of the cup, in 2 cm steps) and speeds (so the ball would finish **0.3–0.5 m past the hole** if it missed). Find the combination that **holes** it, or finishes closest, with the ball dying at the hole.
- **What the caddy says:**
  - **The break** in a way players understand, at the hole: "**aim 2 cups outside the right edge**", "**inside left**", "**just outside left**" or "**straight**", with 1 cup = 10.8 cm, measured at the hole's distance.
  - **The pace:** "**plays like 9 m**: it's uphill" or "**plays like 4 m**: quick, downhill", using the simulated speed converted back to the flat-green distance that speed would roll, plus the **putter meter percentage**: "about **35%**".
  - Mention a **double break** if the simulated path changes sides: "breaks left first, then back right near the hole".
- **Long putts** (over 15 m): give the pace first ("get it close") and a simpler read ("moves about a metre right").
- The putt read must **agree with the green-reading balls** (`G`): the same slope from the same physics.

### Advice detail (Options)
- Add **"Caddy advice: Off / Basic / Pro"**:
  - **Basic:** club, plays-like distance, trouble to avoid, and break as left/right and a lot/a little.
  - **Pro** (default in Tour mode): everything above with aim offsets, swing %, putt aim in cups and pace %.
- `?` repeats or refreshes the advice. It's recalculated if the ball, wind or club choice changed.

### Tests (the important part)
Add `tests/caddy.test.mjs`, which runs the caddy's simulation, then **plays the advised shot with the real physics, with no random error**, from several test situations, and checks it works out:
- A 150 m approach, no wind → finishes within 5 m of the pin.
- The same into a 6 m/s headwind and with a 6 m/s crosswind → still within 6 m (the crosswind advice includes an aim offset of the right side).
- 40 m from the rough → a part-swing wedge, finishing within 4 m.
- A tee shot where the driver finishes in a creek → suggests a shorter club that stays dry.
- Putts of 2, 6 and 12 m on a sloping green, played with the advised aim and pace → holed at 2 m and 6 m, and within 0.6 m at 12 m.
- A putt that should be "straight" says straight; one breaking right says right.

---

## 3. The caddy stands in sensible places

**What the owner saw:** caddies sometimes stand in odd places.

**Why** (`caddyFrame()` / `atBall()` in `src/course/play.js`):
- At address, the caddy stands **4 m behind and 2.2 m to the side of the line to the cup**:
  - always to the same side, whatever the player's handedness;
  - along the line to the **cup**, not the player's actual aim;
  - with **no check of the ground**, so a caddy can end up in water, a bunker, a tree, the crowd, or on another player's putting line.
- While following, a caddy can also end up in front of the **other** player when they hit.

**Rules for where a caddy stands:**
- **At their player's address:**
  - Off to the side the player faces (for a right-hander, on the far side of the ball from their feet) and a little back, about **3–4 m from the ball**, facing the player, as caddies stand on tour.
  - **Never on the line of play behind the ball** (not within 15° of the extension of the aim line). Use the player's **real aim** (`game.yaw` or their presence yaw), not the line to the cup.
  - Mirror it for left-handers.
- **Never** in water, a bunker or out of bounds, inside a tree's trunk or canopy area, in the crowd or on a rope, or within 1 m of another golfer or caddy. Try a few spots in order of preference, and if none is good, stand a little further back.
- **On the green:**
  - Stand off the green (on the fringe or just beyond) on the side opposite the player's line.
  - **Never on anyone's putting line** (the line from any ball on the green to the hole, plus 0.5 m either side, and the 1 m beyond the hole).
  - Set the bag down off the green, never on it.
- **When the other player is hitting:**
  - Both caddies (and their players) stay **out of that player's line of play** and at least 3 m from them.
  - Never in front of them (the 120° in front of the ball).
- **While walking:** follow the player at 2–3 m, but go round greens, bunkers and water rather than across them, and don't walk in front of a player who is at address.
- **On the tee:** by the side of the tee box with the bag, outside the tee markers, not behind the hitter in line.
- **Test:** a small test of the spot-picking function (pure, without rendering). For a right- and a left-handed player at a few positions (fairway, beside a bunker, next to water, on a green with another ball), the spot is never in a hazard, never on the line of play or a putting line, and never too close to another golfer.

---

## Done when
- A ball in or by the gallery always gets a ring of spectators with a clear lane to the hole and two marshals at its edges, by the time the player walks up. The crowd returns afterwards, and the tests in section 1 pass.
- The caddy's advice comes from simulated shots: club and swing %, plays-like distance, aim offsets for wind, sensible lay-ups, and putt reads in cups with pace. Playing the advice exactly gives the results in the tests.
- Caddies stand in sensible places: never in hazards, on putting lines, in the line of play or in the crowd.
- Nothing else changed: local and online play work, there are no console errors, and all tests pass.
