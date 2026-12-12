# Phase 9: green reading back to how it was, a beer cart that comes to you, energy drinks

Three changes. The owner is otherwise happy with the game, so **don't change anything else**. After each section, check local and online play, compare FPS with `F8` before and after, and run `node --test tests/`.

---

## 1. Green reading: back to the earlier, simple version (most important)

**The problem (screenshot from the owner):** since phase 8, pressing `G` covers the green in hundreds of big, pulsating balls. You can't tell which way the green falls, and **FPS drops** as soon as it's switched on. The owner says the earlier version was "a million times better".

**Why, in `src/render/greenRead.js`:**
- **Far too many objects:** 400 balls, plus 3 tail balls each (1,200), plus 400 shadows, so about **2,000 transparent spheres**, each with about 140 triangles. They all overlap and are drawn on top of each other every frame, which costs a lot.
- **They grow with distance:** `readRadius = max(0.035, d * 0.004)`, so balls 20 m away are 8 cm across, and the whole green turns into a carpet of balls.
- **Fading in and out:** each ball fades in, moves only 1–2 m, fades out and starts again, so everything pulses instead of flowing.

**Change: go back to the phase 5 look, made lighter.** Small dots that clearly roll downhill. Change `GreenReader` (keep the class and its use on the course and the range practice green) to this:
- **About 150 dots** for a normal green (between 100 and 180 by green size), spread **evenly** (a jittered grid, about one per 1.5 × 1.5 m), not random clumps. **No extra dots along the putt line.**
- **A fixed size in the world:** **2 cm radius** (a bit bigger than a real ball's 2.1 cm diameter, so slightly larger than the first version's 1.3 cm). **Not** scaled with distance: far away they should look small, as real balls would.
- **No tails, no shadows, no pulsing.** Each dot rolls downhill **for 3–5 seconds** at a steady speed set by the steepness (slow on gentle parts, faster on steep ones, at most about 0.5 m/s). It fades out only in its last 0.3 s, then starts again at its grid spot. Stagger the start times so they don't all reset together.
- **Colour:** white on gentle slopes, turning **light yellow to orange** on steeper ones (from about 3%). Keep it subtle; most dots should be white.
- **One draw call:** draw all the dots as **one `THREE.Points`** with a small round soft-edged sprite texture (`sizeAttenuation: true`, so the size stays fixed in the world), `depthWrite: false`, updating only one position buffer and one colour buffer. Or use one `InstancedMesh` of a **low-poly** sphere (an `IcosahedronGeometry(1, 1)`, 80 triangles). No tails, no shadows.
- **Update cheaply:** move the dots at most 30 times a second, and only while they're shown. When hidden, nothing runs.
- **Only near the camera:** skip dots more than about 35 m from the camera.
- **Performance target:** switching `G` on must cost **less than 1 ms per frame** and no visible FPS drop. Measure with `F8` on the owner's kind of laptop (a few years old, no gaming graphics card).
- **Keep:** the `G` toggle, the Options setting (off / with G / automatic) and when it's shown (from phase 8: on or near a green, hidden during your own stroke and roll).

Check it from the putting camera (about 3 m) and from about 15 m: you should see at a glance which way the green falls and where it's steeper, without the green being covered.

---

## 2. The beer cart comes to you

**How it is now** (`setupBeerCart()` / `beerCartFrame()` in `src/course/play.js`): the beer cart drives from one end of the cart path to the other, waits 8–16 s, and drives back, whatever the players are doing. You have to catch it. **Online, every computer runs its own beer cart**, so it's in a different place on each screen.

**Change: the beer cart serves players.**
- **It stops for you when you're close:** when a player is within **15 m** of the beer cart's route and walks or drives towards it (or is within 6 m), it **slows down and stops next to them**, facing along the path. The driver waves (the wave emote), and a short horn plays ("beep beep"). It waits **up to 20 s**, or until everyone near it has grabbed a drink, then carries on.
- **Call it:** press **`J`** (or the "Call the beer cart" button in the cart's menu or the HUD drinks icon) to call it. It then drives along the cart path to the **point on the path nearest to you**, stops there, and waits up to 30 s. While it's on the way, show "🍺 Beer cart on its way (about 25 s)" in the HUD and an icon on the minimap.
  - If several players call it, it serves them **in the order they called**, nearest first if they're close together.
  - The cart can leave the path for the last **15 m** to get to a player standing off it, as long as the ground is fairway or rough (never greens, tees, bunkers or water). It goes back to the path afterwards.
  - It never drives onto a green or across the line of a player who is at address. If someone is about to hit, it waits on the path until the shot is played.
- **When nobody wants it:** it potters slowly along the cart path as now, but pauses more often near tees and greens where players are.
- **Grabbing a drink:** walk up to it (within 4.5 m) and press `K` (beer) or `I` (energy drink, section 3), as now. While stopped, it shows a small menu above it: "**K** Beer · **I** Energy drink".
- **Online:** **the host runs the beer cart**:
  - The host decides where it drives, who it serves and when it stops, and sends its position, yaw and state in the regular state updates (or the fast channel, 10 times a second, smoothed on the guests' side).
  - Guests send `callBeerCart` to the host. Every screen shows the same beer cart in the same place.
- **Local play:** the same, with the current player's golfer as the one it serves.
- Keep the speed, the collision box and the knockdown rule from before (the beer cart driver can't be knocked over, and it never knocks anyone over).

---

## 3. Energy drink power-up

A fun power-up between friends. **Our own drink**, not a real brand: call it **"VOLT"**, with a slim can (taller and thinner than the beer can), a silver-and-blue design with a lightning bolt, drawn as a canvas texture like the beer label. No real brand names, logos or can designs.

**Getting one:** from the **cart cooler** or the **beer cart**: press **`I`** to grab a VOLT. Each player can have **2 per round** (18 holes), or **1** for 9 holes. The HUD drinks icon shows how many are left: "⚡ 2".

**Drinking:** the same as beer. **Hold `I`** to drink (about 2 s for the whole can, with a "pssht" and gulps), and **`L` drops it** (from phase 8). It only counts once the can is finished.

**Effect: "Charged" for your next 3 full shots:**
- **+6% ball speed**, which is about **+7–8% carry**: a 230 m driver carries about 247 m. Apply this **only to full swings with the driver to 9 iron**, not to wedges, chips or putts (it shouldn't mess up the short game).
- **Downside: jittery hands.** The swing gets a slight tremble (the accuracy dot shakes a little), adding about **+5% random accuracy error**. A gamble, not a free bonus.
- A **lightning-bolt ⚡ glow** around the player's golfer (a faint blue outline or a few small sparks around the hands) while charged, visible to everyone online, plus "⚡ 3 charged shots" in the HUD, counting down.
- A short **heartbeat or buzz sound** when it kicks in, and an electric "zap" on each charged strike.
- **Beer and VOLT together:** drinking a VOLT while drunk cuts the wobble and the swing sway in half for the 3 charged shots (it "wakes you up"), but doesn't change the buzz.
- The physics tests must show that **without the power-up, distances are exactly as before**, and with it a full driver and a full 7 iron carry about +7% (from 6% to 9%).

**Fairness:**
- A host option in the game setup: **"Power-ups: on (default) / off"**. When it's off, there's no VOLT in coolers or on the beer cart.
- The **scorecard** marks every hole where a player used a charged shot with a small ⚡ next to their score, so everyone can see.
- Online, **the host checks the count**: a guest can drink at most the allowed number per round, and charged shots are part of the shot data the host checks (from phase 6).

---

## Done when
- Pressing `G` shows about 150 small dots rolling smoothly downhill, with no tails, no shadows and no pulsing. You can read the slope at a glance, and FPS doesn't visibly drop (under 1 ms per frame).
- The beer cart stops for players who come close, comes when called with `J` (shown on the map), waits, then carries on. It's in the same place on every screen online.
- A VOLT energy drink from the cooler or the beer cart gives 3 charged full shots (about +7% carry, slightly shakier aim). There are 2 per round, a host option turns it off, and it's marked ⚡ on the scorecard.
- Nothing else changed: local and online play work, there are no console errors, and all tests pass.
