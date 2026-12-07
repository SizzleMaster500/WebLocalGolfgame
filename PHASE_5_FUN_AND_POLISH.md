# Phase 5: polish, then fun features for friends

The phase 4 fixes work. This brief has two parts: **A, polish** (greens, the info panel, golfer feet, backspin, real holes, green reading) and **B, fun features** for playing with friends (jumping, better emotes, beer, cart knockdowns with a ragdoll).

Do Part A first and check it, then Part B. The game must stay smooth and clean in the browser. Everything in Part B is cheap to run if it's built as described: no physics library and no heavy effects running when nothing is happening. After each section, check that local and online play still work, there are no console errors, and `node --test tests/` passes.

---

## Part A: polish

### A1. Greens: bring back the checkerboard, with more contrast and a colour of their own

Phase 4 made the greens one flat colour. The owner finds that too bland ("a texture pasted over the whole thing"). He liked the old checkerboard better, but it looked too much like the fairway.

The target is a real tournament green (the owner sent a reference photo): **a clear but soft checkerboard of light and dark mowing squares**, darker and richer than the fairway, inside a collar of slightly longer grass.

In `src/render/terrainMesh.js`, replace the current `cGreen`:
- **Checkerboard:** squares about **3 m** wide, turned 45° to the line of the hole so they look like diamonds from the tee. Fade it a little with distance so it doesn't shimmer far away. Remove the `greenStripes` option and use this as the default; to keep the plain look, add `greenPattern: 'checker' | 'plain'` in the course data, defaulting to `'checker'`.
- **Colour:** make the green clearly different from the fairway. The fairway is a warm, yellowish green (`0.30–0.42, 0.56–0.70, 0.16–0.22`). The green should be a **cooler, deeper emerald**: for example, light squares around `(0.30, 0.66, 0.24)` and dark squares around `(0.20, 0.50, 0.17)`. That's about ±12% contrast between squares, much more than the old checkerboard. Tune by eye, but from the tee the green must stand out from the fairway in front of it.
- **Grain:** keep the fine grass grain on top (low contrast), so it looks like short dense grass close up.
- **Soft edges:** blend the squares softly (a smooth step, not hard edges), as real mowing patterns do.
- **Collar:** keep the darker, longer collar ring from phase 4, plus the white-rimmed cup and the flagstick's shadow.

Check it from three places: the tee, about 100 m out, and the address view on the green. In all three it should look like a mown green with a soft checkerboard, clearly separate from the fairway.

### A2. Make the top-left info panel clearer

The top-left panel (`refreshInfo()` in `src/course/play.js`, and `#info` in `src/style.css`) puts the player, score and shot number on one small line that's hard to read at a glance. Keep the same panel style, just restructure it:

```
Hole 4 · Uphill Climb                 (as now)
Par 4 · 375 m · SI 3                  (as now, smaller)
──────────────────────────
● ETHAN                     [ +1 ]    player name large (20–22px, bold), in their colour; score badge
  Shot 3   ·   146 m to the pin       shot number large and bold
  Lie: fairway
```

- **Score badge:** a pill showing the score against par, coloured like the scorecard: red under par, dark/neutral for E, blue over par. Show "E" before the first hole is finished and "thru 4" in small text under it. For Stableford, show the points instead.
- **"Shot 3"** at about 18px bold. After holing out, show "Holed: Birdie" (and so on) instead.
- When it's **someone else's turn online**, label the panel "**Reed** to play" in that player's colour so it's obvious it isn't your turn.
- Keep the panel's width. It must still fit at 1280×720 without covering the wind box or the players panel.

### A3. Golfer feet: proper shoes, not blocks

The feet in `src/golfer.js` are `BoxGeometry(0.3, 0.1, 0.13)`. Replace them with a simple golf-shoe shape, made of a few primitives or one small `LatheGeometry`/`ExtrudeGeometry` per shoe:
- A sole that's a little wider and slightly darker (light grey) than the upper.
- A rounded toe, a lower and narrower toe box, and a higher heel and ankle where the trouser leg meets it.
- White leather upper, with optional small dark details (a stripe or laces) that can take a skin colour from `cosmetics.js` later.
- The trouser leg should cover the top of the shoe slightly, so there's no visible gap.
- **Animate the feet**: they should follow the ground when walking (heel down, roll, toe off) instead of sliding flat. At address, both feet are flat, and in the follow-through the back foot turns up onto its toe. Add one extra pivot per foot, at the ball of the foot, so the toe can bend.
- Use the same shoe on every golfer, including the ball-picker driver and anyone sitting in a cart.

### A4. Backspin: make it bite and spin back

**What's wrong now** (`landBall()` in `src/physics.js`):
- Backspin only acts on the **first** bounce. Then it's capped at `keep = -0.1`, so at most 10% of the speed reverses.
- After that the ball bounces again, without any spin effect, and rolls with plain friction. Once rolling, the ball has no memory of its spin, so it nearly always rolls on.
- Most wedges also hit the same cap, so how hard you swung and which club you used make almost no difference.

**Fix: give the ball a spin value that persists after landing.**
- At launch, store `b.spin` (backspin, in "spin units"). It depends on the **club's loft** (wedges most, driver almost none), **how hard you swung** (a full swing spins more than a half one), the **player's spin choice** (Q/E), and the **lie**: tee/fairway 100%, fringe 80%, rough 25% (a flier), sand 60% for wedges and 30% for other clubs.
- The spin decays slowly in the air.
- On each bounce on a **firm** surface (green, fringe, fairway, tee), the spin acts like a backward force along the ground. It slows the ball, can reverse it, and uses up some of `b.spin` each time.
- **While rolling** on a firm surface, any spin that's left pulls the ball backwards (opposite to the direction it was hit) for about the first second, shrinking as `b.spin` runs out. That makes the ball check, stop, and then roll back slightly.
- **Soft surfaces** (rough, sand) cancel the spin straight away.
- **Topspin** (E) works the other way: less grip on landing and more roll.
- **Putts** never have spin.

**Distances to hit** on a flat, firm green with no wind. Add these as unit tests in `tests/physics.test.mjs`. All distances are measured from where the ball first lands to where it stops.

| Shot | Spin choice | Where it should stop |
|---|---|---|
| Full lob wedge (LW) | max backspin | **3–6 m back** from the landing spot |
| Full sand wedge (SW) | max backspin | **2–5 m back** |
| Full pitching wedge (PW) | max backspin | **1–4 m back** |
| Full PW | normal (no Q/E) | between 1 m back and 2 m forward (it checks) |
| 50% PW | max backspin | between 1 m back and 1 m forward (stops dead) |
| Full 9 iron | max backspin | between 1 m back and 2 m forward |
| Full 7 iron | normal | 4–10 m forward |
| Full 7 iron | max backspin | 0–4 m forward |
| Driver | max backspin | never goes backwards; rolls forward |
| Any wedge from rough | max backspin | never goes backwards; rolls forward 3–8 m |
| Any shot | max topspin | rolls further than with normal spin |

Keep the existing carry tests passing: spin shouldn't change carry distances by more than about 5%. Show the spin on the carry card after the shot, e.g. "Backspin: pulled back 3 m".

### A5. Real holes that the ball drops into
**What's wrong now:** the cup (`courseProps.js`, around line 169) is a flat `CircleGeometry` with a dark texture lying on the green, so it looks like a black blob painted on the grass. When a ball is holed, `physics.js` simply moves it to the centre of the cup (`b.x = H.cupX`), so it never drops in.

**Make it a real hole:**
- **Cut the hole into the green.** Add `uCupPos` / `uCupR` uniforms to the terrain shader, and `discard` fragments within `CUP_R` of the cup. The green mesh is then actually open there. Use a small polygon offset or a slightly smaller radius so there's no gap or flicker at the edge.
- **The cup itself:** an **open cylinder seen from the inside** (radius `CUP_R`, about 10 cm deep, `side: BackSide`):
  - the top 2–3 cm a white plastic liner, the rest dark brown soil, getting darker towards the bottom;
  - a dark bottom disc;
  - the flagstick standing in the middle, going down into the hole.
- **The edge:** a very thin ring of slightly darker, trimmed grass right around the edge, and the existing white rim at the top of the liner, slightly below the grass surface. From far away it should read as a small dark round hole with a bright rim; from the address view on the green you should be able to see into it.
- **Ball falling in:** when the physics reports `holed`, don't jump the ball to the centre. Animate it visually: the ball keeps its last direction, tips over the edge, drops to the bottom over about 0.25 s with gravity, and gives one or two small rattle bounces against the liner. Play the existing cup sound when it hits the bottom.
  - A fast ball that's still holed (just under the speed limit) hits the far side of the liner first and then drops.
  - A ball holed straight from the air (a hole-in-one or a chip-in) drops straight in.
- **The ball stays in the cup** until that player's turn is over, then disappears. Other players' balls can drop in too; each ball sits at the bottom, slightly offset.
- **Lip-outs:** when the physics reports a `lip` event, show the ball dipping slightly into the edge and swinging around part of the rim before rolling away, instead of just changing direction.
- Keep the physics the same (`CUP_R`, the 1.35 m/s capture speed). This is a visual change, plus the drop animation. Online, the holed event already arrives with the shot result, so play the same drop animation on everyone's screen.

### A6. Green reading: moving balls only, no arrows
**What's wrong now:** the slope display (`buildSlope()` in `src/course/play.js`, around line 680) shows **both** coloured arrows (`LineSegments`) and moving dots. Together they're messy.

- **Remove the arrows completely.** Keep only the **small moving balls**.
- The balls are small white spheres (instanced, or points drawn as round dots), about 2 cm, slightly transparent, with a faint shadow. They roll downhill over the green and fringe like tiny golf balls. Their speed shows how steep it is: on flat parts they hardly move, on steep parts they move noticeably faster. Optionally tint them very lightly by steepness (white → yellow → orange).
- Each ball fades in, rolls a short way (1–2 m), then fades out and starts again somewhere else, so the green is evenly covered.
- Use about 250–400 balls for a normal green, spread evenly (a jittered grid, not random clumps).
- Shown only on and around the green, only when toggled with `G` (or automatically at address on the green, if that option is on). Hidden during the swing and the ball's roll, so it doesn't distract.
- Add a "Green reading" option: off / when `G` is pressed (default) / automatic on the green.

---

## Part B: fun features

### B1. Jumping
- **Space** makes your golfer jump while walking (not in a cart, not at address, not during a shot). Space keeps its other uses: fast-forwarding a ball in flight and skipping waits after a shot.
- A small hop about 0.5 m high and 0.6 s long, using real gravity. Crouch slightly before taking off and on landing; arms swing up. You can steer a little in the air and keep running speed.
- Ground collision follows the terrain. Collisions from phase 4 still apply: you can't jump onto or through carts or other golfers. A jumping golfer bumping into something just lands.
- Online: send a "jump" event in the presence messages so others see it smoothly.
- Small jump sound (a soft whoosh) and a landing thud on the grass.

### B2. Emotes with gestures and sounds
Today the emotes are text bubbles with an emoji. Make each one a **gesture the golfer actually performs** (about 1.5–2 s, then back to the normal pose), plus the bubble, and on some a sound.

Emote wheel: hold **B** to open a radial menu and pick with the mouse, or press **1–8** directly:
1. 👋 **Wave**: raises an arm and waves.
2. 👍 **Thumbs up**: arm out, thumb up (a small thumb shape on the glove).
3. 👏 **Clap**: both hands clap 4–5 times, with **clap sounds** in time.
4. 🖕 **Middle finger**: arm out with one finger up, as a joke between friends. Make the hand from a few small boxes: a fist with one finger raised. It's tied to the option below.
5. 😂 **Laugh**: leans back, shoulders shaking, with a short laugh sound.
6. 🙌 **Celebrate**: both arms up, a small jump. Also plays automatically after a birdie or better.
7. 🤦 **Facepalm**: hand to face, head down. Also plays automatically after a shot into the water or out of bounds.
8. 🍺 **Cheers**: raises a beer can (see B3).

- Build the hand and finger shapes on the existing glove, so it stays low-poly and cheap.
- Online: send the emote number with the existing `emote` message, and everyone sees the same animation and hears the sound (quieter for golfers further away).
- Options: **"Cheeky emotes"** (on by default). When the host turns it off, the middle finger is hidden for everyone in that game.
- An emote can't be played while swinging; one played while walking plays on the upper body only, so the legs keep walking.
- Synthesise the sounds in `audio.js` (claps: short filtered noise bursts) or use CC0 recordings credited in `CREDITS.md`.

### B3. Beer
A joke feature for the owner and his friends, so make it funny and harmless.

**Getting a beer**
- Each golf cart has a **cooler**. Press **K** in or next to your cart to grab a beer.
- There's a **beer cart** (a second cart driven by a staff golfer, like the range ball-picker) that drives around the course. Walk up to it and press K for a beer.
- Grabbing one puts a can (a cylinder with a simple label texture, our own design and not a real brand) in the golfer's hand.

**Drinking**
- **Hold K** to drink: the golfer raises the can and tilts his head back, with a "pssht" opening sound and gulping sounds. A full can takes about 3 s of holding; letting go part way leaves the rest for later.
- You can drink while walking, while riding in a cart, or while waiting for others, but not while at the ball. The can goes away when you step up to hit and comes back afterwards.
- Toss an empty can with K (it bounces on the grass and disappears after a few seconds).
- The 🍺 Cheers emote raises the can.

**Getting drunk.** Track a `buzz` value from 0 to 1 for each player:
- Each beer adds 0.25 to the buzz. It wears off by about 0.25 every 3 minutes of play, so roughly one beer per 3 minutes. Save it with the round.
- Up to **2 beers**: no effect, apart from an occasional happy hiccup sound.
- **From 3 beers** (buzz ≥ 0.6) the screen starts to look drunk, getting stronger up to 4–5 beers:
  - A warm **yellow-brown haze**: a tint plus a slight brightness lift at the edges of the screen (vignette).
  - A gentle **wobble**: the image waves slowly (a sine-wave distortion of the screen) and the camera sways a little.
  - **Double vision** at 4+ beers: a faint second copy of the image, offset by a few pixels, drifting in and out.
  - The walk wanders slightly and the cart steering pulls to one side a bit.
- **Effect on the swing:** the swing gets a little **sway**, so the club drifts slowly by itself and the accuracy meter's dot moves around. Accuracy gets slightly worse, e.g. up to +20% random error at 4+ beers. Keep it funny, not unplayable. The ball physics itself doesn't change.
- **A small beer icon with a count** in the HUD, plus a "Buzz" meter that empties over time.

**Implementation**
- Do the screen effects as **one full-screen shader pass** (EffectComposer from `lib/three/addons`, or a single render-target quad): tint, vignette, sine-wave UV wobble and the offset double image all in one shader. **Only turn the pass on when buzz > 0.5**; otherwise render exactly as now, so there's no cost when sober.
- Respect `prefers-reduced-motion` and add an option, **"Drunk screen effects"** (on / subtle / off). When off, keep the tint but drop all wobble and sway, because wobble can make some people motion-sick.
- Online: other players see your golfer drink, see you wobble a little when walking, and see a small beer count by your name tag. Each player's screen effect is only on their own screen.
- Host option in the game setup: **"Beer on the course"** (on by default). When off, there are no coolers and no beer cart.

### B4. Cart knockdowns with a ragdoll
If you hit a golfer with your cart at speed, they fly off like a ragdoll, get back up and carry on. This is cheap if done as below: one simple ragdoll for a few seconds, and no physics library.

**When it happens**
- The phase 4 collision check finds a cart hitting a golfer at **more than about 12 km/h (3.3 m/s)**. Below that it stays a bump, as in phase 4.
- A golfer **at address or swinging can't be knocked over**: the cart just bumps, so nobody's shot gets ruined.
- Riders in a cart can't be knocked over.

**The ragdoll** (`src/render/ragdoll.js`)
- Use a **simple Verlet ragdoll**: about 12 points (head, chest, hips, shoulders, elbows, hands, knees and feet) joined by fixed-length sticks, with a few extra stiff sticks across the chest and hips so the body doesn't fold up.
- Start it from the golfer's current pose. Push it with the cart's velocity plus a lift of about 3–4 m/s, and some spin.
- Each frame, run gravity, then 4–6 rounds of the stick constraints, then terrain collision (points can't go below the ground, with friction). Pose the golfer's body parts to follow the points: limbs aim from joint to joint.
- After about 1.5 s on the ground with little movement, blend smoothly (about 0.6 s) from the ragdoll pose into a "getting up" animation, then the normal stance.
- The knocked-down player can't move or act for about 3 seconds in total.
- Play an "oof" sound and a thud on landing, plus a short **slow-motion** (0.5 s at half speed) on the knocked-down player's screen. Add 🤕 above their head for a moment.
- **Limit: at most 4 ragdolls at the same time.** Each costs a few hundred simple calculations per frame, which is nothing next to the grass.
- The cart that hit them slows down a lot (as with the bump) and plays its bump sound.

**Online**
- The **driver's computer** detects the hit and sends `knockdown { pid, impulse }`. Every computer runs the ragdoll from the same start (it doesn't have to match exactly).
- The **knocked-down player's computer** decides where they get up, and sends that position in its next presence message.
- The knocked-down player's ball, score and turn are not affected. If it's their turn, they just get up and play.
- Also add a toast for everyone, such as "Reed ran over Ethan!", and count "pedestrians hit" as a fun stat on the end-of-round screen.

**Options:** "Cart knockdowns" (on by default; the host can turn it off for the game).

---

## Order of work
1. A1 greens, A5 real holes, A6 green reading and A2 info panel (quick to check by eye).
2. A4 backspin, with the new tests.
3. A3 shoes and foot animation.
4. B1 jumping.
5. B2 emotes and sounds.
6. B4 cart knockdowns and ragdoll.
7. B3 beer (the screen effect shader last).

## Done when
- From the tee, the greens show a clear, soft checkerboard that looks different from the fairway, with a collar and a proper cup.
- The holes are real holes you can see into, the ball visibly drops in with a rattle, and lip-outs swing round the rim.
- Green reading shows only small moving balls, no arrows.
- The info panel shows the player name, score badge and shot number clearly at a glance, and it's obvious when it's someone else's turn.
- Golfers have proper shoes that roll heel-to-toe when walking.
- Full wedges with backspin pull back a few metres on the green, and all the backspin tests in the table pass.
- Space jumps; emotes are animated with sounds, including clapping; the middle finger can be turned off by the host.
- Beer can be grabbed from the cart cooler or the beer cart and drunk; 3–4 beers give a yellow-brown haze, wobble and a swaying swing, with an option to switch the wobble off; it's not unplayable.
- Hitting a golfer fast with a cart knocks them into a ragdoll, and they get back up after a few seconds, online too, and never while someone is swinging.
- The game still runs as smoothly as before; with nobody drunk and no ragdolls, nothing extra runs. Local and online play work, there are no console errors, and all tests pass.
