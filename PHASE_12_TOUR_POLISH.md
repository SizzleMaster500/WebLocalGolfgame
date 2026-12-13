# Phase 12: Tour Match Play polish

Tour Match Play (phase 11) works well, and the owner likes it. This phase fixes and polishes six things, plus one bug in every mode (section 7). **Don't change anything else.** Keep the phase 11 performance budget (Tour mode costs at most 2–3 ms per frame, measured with `F8`). After each section, test Tour mode locally and online, and run `node --test tests/`.

---

## 1. The walking scoreboard stays off the fairway and doesn't chase the ball

**The problem:** the volunteer with the status sign ("ETHAN 1 UP") stands **in the middle of the fairway** and **follows the ball**.

**Cause** (`walkerTarget()` in `src/render/tourScene.js`):
- The target is worked out from **the ball being played**: 9 m to the side of it and 4–10 m back.
- The only spots ruled out are water, the green and out of bounds, so the fairway is allowed.
- It updates every frame while a ball is in play (`if (ball) target = walkerTarget(…)`), so the walker heads after each new ball position.

**Change: the scoreboard walks with the group, at the side**, as at a real tournament:
- **Never on the fairway, the green, the tee or in a bunker.** Only in the **rough**, at least **3 m outside the edge of the fairway**, or on the cart path. Add the fairway, the green, the tee and sand to `okSpot()`, plus a check for distance from the fairway edge.
- **Pick a new spot only between shots:**
  - when a new turn starts (the next player is known);
  - when the players walk on after everyone has played.
- **During a swing and while a ball is in the air or rolling, the walker stands still**, holding the sign up and facing the player.
- **Where to stand:** level with or slightly behind the player furthest back (the one about to play), on the **side away from their line to the hole**, 6–12 m out. Never in front of a player, within 25° either side of the line of play.
- **On the green:** outside the green, at the edge of the fringe or the rough, about 5–8 m from the green.
- **On the tee:** beside the tee box, behind the ropes.
- **Fast travel:** if the group fast-travels, the walker comes along (as now), but to the new valid spot, not next to the ball.
- Walk at a normal pace along the rough. If the way along the rough is blocked (water, trees), go round, or as a last resort fade out and back in at the new spot.
- **Test:** a small test of `walkerTarget()` without rendering, for a ball on the fairway, in the rough, in a bunker, on the green and on the tee. The spot is never on fairway, green, tee, sand, water or out of bounds, and never in front of the player.

---

## 2. Commentators: proper people in suits, moving a little

**The problem:** the two commentators in the booth are **crowd figures** (the cheap 150–250-triangle spectator model, added as staff in `tourScene.js`). Up close in the opening sequence, they look too simple.

**Change:**
- Use the **golfer model** (the same detail as the players) for the two commentators, with:
  - **No cap.** Proper hair instead (a short side-parting for one, longer or a different colour for the other, so they're easy to tell apart).
  - **A suit:** a jacket in dark navy or charcoal with lapels (a slightly wider torso shape with a V-shaped opening at the front), a white or light blue **shirt** and a **tie** showing in the V, and suit trousers. Dark **shoes** instead of golf shoes.
  - A **headset**: a thin band over the head, an ear cup on one side and a small microphone arm reaching towards the mouth.
  - Each has a different tie colour (e.g. dark red and blue).
- **Sitting** at the desk, as a seated pose, with notes and a monitor in front of them.
- **They move a little.** Cheap, procedural animation only, no new animation system:
  - small head turns towards each other and towards the course;
  - a slight lean forward and back;
  - **when their commentary line is showing**, the speaking commentator moves their head and one hand a little (a gentle gesture), and the other one nods;
  - occasionally one looks down at their notes.
- **Performance:** they only animate when the camera is within about 60 m of the booth (for example in the opening sequence or on the 1st tee). Otherwise, a still pose. These two figures should cost almost nothing.
- Camera operators on the TV towers can stay as simple crowd figures.

---

## 3. The caddy only gives advice when you're at your ball

**The problem:** the caddy gives advice **as soon as your turn starts**, even when you're still walking to the ball, so you forget it.

**Cause:** `beginTurn` in `src/course/play.js` (around line 1200) calls `askCaddy(false)` 0.9 s after your turn starts, wherever you are.

**Change:**
- **On the tee:** advice is fine as soon as your turn starts and you're on the tee (as now).
- **Everywhere else:** the caddy gives the advice **when you step up to the ball**: when you press `F` and are at the ball (the `aim` state). Not when the turn starts, and not while walking or driving.
- If you've been standing at your ball waiting (within 3 m) when your turn starts, give it straight away.
- **`?` asks again at any time** during your turn (as now), from wherever you are. It also works when advice was already given.
- Keep the bubble visible a bit longer (about 12 s) or until the swing starts, whichever comes first. Hide it during the swing.
- **Test:** turn starts while you're 80 m from the ball → no advice; step up with `F` → advice; `?` while walking → advice.

---

## 4. The caddy's bag: a strap and a natural position, in the player's colour

**The problem:** the bag just sits behind the caddy (attached to the torso at a fixed offset in `caddyLook.js`, without a strap), so it doesn't look carried. Both caddies' bags look the same.

**Change:**
- **Carry it like a real caddy:** the bag hangs **diagonally across the back**, with the top behind the **right shoulder** and the bottom near the **left hip**, at about 30–40° from upright. The **club heads stick out above the right shoulder**.
- **A shoulder strap:** a flat strap (a thin, slightly curved band) from the top of the bag, over the right shoulder, across the chest, to the bottom of the bag. It has to follow the torso, so attach it to the torso and pose it to sit on the shoulder.
- **One hand on the strap** at chest height while walking; the other arm swings normally.
- **When standing still** (a player at address, or waiting), the caddy **puts the bag down**: the bag stands upright on its stand legs (stand bag) or leans upright beside them, with the caddy's hand resting on top. They pick it up again when they start walking.
- **Bag colour:**
  - By default it's in the **player's colour**, as on the normal course.
  - If the player chose their own bag in the locker room, use that, but with **at least the band or trim in the player's colour**, so the two caddies never look identical.
- Check from behind (walking), from the side, and with the bag set down. The strap must not poke through the body in any of them.

---

## 5. Better crowd sounds: nicer clapping, and audible "ooh", "aah" and "aww"

**What the owner said:** the clapping is cool but sounds a bit odd, and he never heard an "ooh", an "aah" or an "aww".

**Why** (`src/audio.js`):
- **Clapping:**
  - The applause is 70 clappers made from very short, plain noise bursts. Each burst goes through a simple filter, which sounds more like **crackling or rain** than clapping.
  - There's no room or open-air sound at all.
  - Every round of applause has the same shape.
- **Voices:**
  - "Ooh" and "aww" are made of sawtooth tones through narrow filters at only `0.2 × gain`, so they're **much quieter** than the applause and easy to miss.
  - They only play in a few cases (`crowdReaction()` in `rules.js`: a lip-out, a near miss of the green, water or out of bounds, a missed putt under 2.5 m).
  - There's no "aah" at all.

**Change:**
- **Best option: use real recordings** if CC0 recordings can be found (Freesound CC0, or other CC0 sound libraries). Use them for: polite applause, big applause, a cheer or roar, an "ooh", an "aah", an "aww", and a background murmur. Keep them small (MP3 or OGG, mono, under about 150 KB each, about 2.5 MB in total), put them in `assets/sound/`, credit them in `CREDITS.md`, and load them only in Tour mode. Fall back to the generated sounds below if a file is missing.
- **If generating them** (or for the fallback):
  - **Clapping:**
    - Use about **150–250 clappers**. Each clap is a very short burst (5–10 ms) through a **band-pass "palm" resonance** (each person between 900 and 2,500 Hz, Q about 2–4) so each clap has a little tone. Each person has their own pace (3–6 claps per second) and loudness.
    - Add a **light open-air reverb** (a generated impulse response, about 1 s of soft decaying noise, mixed in at about 15–20%).
    - Shape each round: it **swells** quickly, holds, then **tails off** with fewer and fewer people still clapping at the end. Spread it in stereo.
    - Make 2–3 variations and pick one at random.
  - **"Ooh", "aah", "aww":** more voices (20–30), a **breathy noise layer** under the tones, wider and more natural vowel filters, and a **level matched to the applause** (they must be clearly audible at the same distance).
    - "Ooh" rises and falls, about 1.2 s.
    - "Aah" opens and rises, about 1 s.
    - "Aww" falls, about 1.4 s.
- **When they play** (extend `crowdReaction()` and the playback):
  - **"Aah…" building while a long putt is tracking towards the hole:** when a putt from over 4 m is within 1.5 m of the cup and still heading within about 15 cm of it, start a **rising "oohhh"** that gets louder as it gets closer. Then:
    - holed → **roar and big applause**;
    - lips out or stops on the edge → **"ooh!"** dropping off;
    - just misses → **"aww"**.
  - **"Ooh":** a lip-out; a ball hitting the flagstick; an approach that lands on the green and spins or rolls off; a tee shot that only just clears water; a chip that stops within 30 cm without dropping.
  - **"Aah" (admiring):** a drive over about 260 m in the fairway, or an approach that lands within 2 m (before the applause).
  - **"Aww":** water, out of bounds, a putt under 2.5 m missed, a ball rolling into a bunker from the green's edge.
  - Reactions play on everyone's screen (from the shot data, as in phase 11), louder the closer you are to the crowd that's reacting.
- **Never during a swing:** from address until the strike, there's no crowd sound at all (as in phase 11).
- Check the levels by playing a hole: the murmur is quiet in the background, clapping is clear but not overwhelming, and an "ooh" or "aww" is clearly heard.

---

## 6. A tournament clock on the tee

Real tournaments have a big **sponsor clock on a post** at the first tee and by the final green. Add our own version. **No real watch brands**, no crowns or real logos: it belongs to our made-up sponsor **"Alpine Clockworks"**, with its own small logo (a simple mountain peak outline).
- **The post:** about 3 m tall, a slim **dark green** post with a **gold** band near the top and the base, standing on a small base.
- **The clock:** a large round face, about 0.9 m across, on top, with **faces on both sides**:
  - a white dial with simple hour markers and Roman numerals or plain bars;
  - a **gold** rim;
  - **black hands that show the real local time** (from the computer's clock, `new Date()`), with the minute hand moving every minute and a thin **second hand** ticking (seconds only when the camera is within about 40 m).
  - "ALPINE CLOCKWORKS" and the logo in small letters on the dial.
- **Where:** next to the **1st tee** (behind the tee box, beside the booth or the ropes, never in the line of play), and by the **18th green** (and the 9th green on a front-9 round). Also on the 10th tee for a back-9 round.
- Show it in the **opening sequence** (a short shot of the clock just before the cut to the players), and in the trophy ceremony if it's in view.
- **Performance:** the post and dial are part of the merged static props; only the 2–3 hands are separate meshes and are updated once a second.

---

## 7. Don't show a shot's result before the ball has finished (all modes, important)

**The problem:**
- The top-left panel says "**27 m to the pin**" while the ball is **still in the air**.
- It says "**Holed: Par**" for Ethan **the moment he starts his putt**.
- The result is shown before the ball has got there. This affects all modes, not just Tour mode.

**Cause** (`present()` in `src/course/play.js`, around line 1015):
- Since phase 6, the host applies a shot's result straight from the shot data and sends the new state at once, which is correct for keeping the game in sync.
- `present()` then holds back only the **result message** (`showResult`) while the replay is running.
- But on every new state it **copies each player's hole state straight away**: `p.hs = Object.assign({}, H.hs[i], …)`, with the ball position, strokes, lie and done/holed.
- Everything that reads `p.hs` therefore already shows the result while the ball is still flying or rolling:
  - `refreshInfo()` (distance to the pin, "Holed: Par", the score badge);
  - the players panel and the map dots (`renderBalls()`);
  - the scorecard and the match status ("Ethan 1 UP") on the leaderboards and the walking scoreboard's sign;
  - in Tour mode also the commentary and the crowd.
- On one computer (local play), the same happens because `onStrike()` applies the shot before the ball flies.

**Fix: keep the host's state as the authority, but show the result only when the ball has finished:**
- Separate **the rules state** (`C.H`, always the newest, used by the host's logic and for whose turn it is) from **what this screen shows**. Keep a **displayed copy** for each player: `p.view` for hole state, plus the displayed scores and match status.
- When a new state arrives while **this screen is replaying that shot** (the existing `replaying` check, keyed by the shot number), update everything **except** the shooting player's hole state and anything derived from the result (scores, match status, "Holed", the leaderboards, the scoreboard sign, the map dot for that ball). Keep those at their **pre-shot values** until the replay ends: the ball stops, or the drop into the cup (phase 5) finishes.
- When the replay ends, **apply the held result at once**, together with the result message, the crowd reaction and the commentary line, so they all appear together.
- **Every display reads from the displayed copy**, never straight from `C.H`: `refreshInfo()`, `renderPlayers()`, `renderBalls()` / the minimap, the scorecard (`Tab`), the end-of-hole screen, the tour leaderboards, the walking scoreboard's sign, the caddy, the commentary and the crowd.
- **While the ball is moving**, the top-left panel shows "**Shot 2 · ball in the air…**" (or "**rolling…**" on the green) instead of a distance. Optionally, show the live distance of the ball from the pin while it rolls on the green. Never show the final distance or the result before it stops.
- **Safety limit:** the existing rule stays. A replay may hold the result for at most its real flight time plus 1 s, so a slow or background screen doesn't hold the display back forever.
- **Hole-end and turn screens:** they already wait for `busy`. Check they also wait for the held result, so the end-of-hole screen never appears before the last putt has dropped.
- **Local play (one computer):** same rule. The rules can be applied at the strike, but the panel, scores and messages only change when the ball has stopped.
- **Tests:**
  - A small unit test for the "what to show" logic, without rendering: a state with the shot's result arrives during a replay → the displayed copy keeps the old values; the replay ends → it has the new ones; the replay is stuck → it updates after flight time + 1 s.
  - By hand, locally and online with 2 windows:
    - hit a drive and watch the panel during flight: no distance until it stops;
    - hole a putt: "Holed: Par" only after the ball drops;
    - the match status changes only after the deciding putt drops.

---

## Done when
- The scoreboard volunteer never walks on the fairway, green, tee or bunkers, doesn't chase the ball, and stands still beside the group during shots.
- The commentators are detailed figures in suits and headsets, with no caps, seated, and move a little while talking.
- The caddy only gives advice on the tee or when you step up to the ball, and `?` asks at any time.
- The caddy carries the bag diagonally on a strap over the shoulder, sets it down when standing still, and each player's bag is in their colour.
- Clapping sounds natural, and "ooh", "aah" and "aww" are clearly heard at the right moments, including the building "oohhh" for a long putt tracking towards the hole.
- A green-and-gold Alpine Clockworks clock on a post at the 1st tee and the final green shows the real time.
- No result shows before the ball has stopped: no distance to the pin while it's in the air, no "Holed" or new score or match status until the putt has dropped, in every mode, locally and online.
- Tour mode stays within the performance budget, nothing else changes, there are no console errors, and all tests pass.
