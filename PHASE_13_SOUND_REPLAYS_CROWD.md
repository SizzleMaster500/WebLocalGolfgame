# Phase 13: sound fixes, other players' shots, the crowd making room

Four fixes from the last round. The first two are **urgent**: one hurt the players' ears, and the other is the "result before the ball lands" bug coming back for other players' shots. **Don't change anything else.** After each section, test locally and online with 2–3 windows (Tour mode and a normal round), and run `node --test tests/`.

---

## 1. Sound safety: nothing may ever blast or spam (urgent)

### 1a. A ball stuck against a tree spams the tree sound (it was painfully loud)
**What happened:** a friend's ball hit a tree and "spammed out", and the sound went haywire and was extremely loud.

**Causes:**
- **Physics** (`trunk()` and `treeHit()` in `src/physics.js`):
  - When a slow or rolling ball is **inside a trunk's 0.35 m radius**, `trunk()` reverses its speed but **never pushes it back outside**. If the ball keeps moving into the trunk (pushed by a slope, or rolling slowly), the check fires again on **every physics step**, up to 240 times a second. Each time it sets `b.ev = 'tree'` and the ball jitters in place.
  - At the edge of a canopy, a ball can also go in and out of `inTree` every step, setting `'tree'` each time.
- **Sound:** `main.js` plays `SFX.playTree()` (a square-wave tone plus a noise burst) for **every** `'tree'` event, with no limit, and there's **no compressor or limiter** on the master output. Hundreds of overlapping tones add up to an extremely loud, distorted noise.

**Fix, physics:**
- **Trunk:** when the ball is inside the trunk radius, **move it back out** to `radius + ball radius + 1 cm` along the contact normal, then reflect its speed (as now). Count it as a tree hit **at most once per trunk per 0.3 s**.
- **Canopy:** add hysteresis. A ball only leaves a canopy when it's **at least 0.3 m outside** the sphere, so it can't flicker in and out at the edge. One canopy hit per tree per shot is enough.
- **Stuck ball:** if a ball moves less than 5 cm in 0.5 s while touching a trunk, stop it there (at the pushed-out spot) and treat it as at rest.
- **Tests:** a ball rolling slowly into a trunk on a slope towards the trunk ends at rest outside the trunk within 2 s of simulated time, with no more than 3 tree hits. A ball dropping onto the edge of a canopy gives at most 1 canopy hit.

**Fix, sound (in `src/audio.js`, applies to all sounds):**
- **A master limiter:** put a `DynamicsCompressor` between `master` and `ctx.destination`, set as a limiter (threshold about −10 dB, ratio about 20, knee 0, attack 3 ms, release 250 ms). Nothing can then come out louder than that, whatever happens.
- **Rate-limit every one-shot sound by kind:**
  - the same sound can start **at most once every 120 ms**: tree, bounce, cup, cart bump, splash, clap emote;
  - **at most 4 copies** of any sound can play at once;
  - extra calls are simply skipped.
  Put this in one helper (`canPlay(kind)`) used by every `play…()` function.
- **Overall voice cap:** at most about **24 sound sources** at once (oscillators and buffer sources). The crowd applause, murmur, wind and birds count as one each.
- **The game's volume levels must stay the same**; only peaks and spam get cut. Check with Space (fast-forward) on a shot into trees, several balls hitting trees, a cart driving into a tree repeatedly, and clapping emotes from 6 players at once: no loud spikes.

### 1b. A buzzing, wind-like noise when you're not hitting
**What happened:** a weird, annoying buzzing noise, like wind, when you're not hitting or watching a shot. It **stops when you're at address**.

**Likely cause:** it goes quiet exactly at address, and that's what the **crowd murmur** does (`setCrowdMurmur()` in `audio.js`, set to 0 when `quiet`). The murmur is white noise through three narrow band-pass filters whose volume is wobbled by slow oscillators. It's built on the same **2-second looping noise buffer** as everything else, so the loop's repetition and the narrow filters make a buzzing, droning sound. (The gusting wind sound uses the same 2 s loop and could make it worse, so check both.)

**Fix:**
- **Reproduce it first:** play a Tour hole and a normal hole, and turn the murmur, the wind and the birds off one at a time (add a temporary debug toggle) to confirm which one buzzes. Report which it was in the commit message.
- **The murmur:**
  - **Best:** use a **CC0 recording** of a crowd murmuring outdoors (the same source as the applause in phase 12), as a smooth, gently crossfaded loop of at least 20 s.
  - **If generating it:** a much longer noise buffer (at least **12 s**, not 2 s), **wider and lower filters** (no narrow bands), slow volume movement only (no LFO on the filter gains faster than 0.2 Hz), and about **half the current level**. It must sound like distant chatter, not a hum or buzz.
  - Fade it with **distance to the nearest spectators** (silent when the nearest crowd is over 60 m away), and duck it slightly while a ball is in the air.
- **The wind:** use a separate, longer noise buffer (at least 10 s, generated as pink or brown noise, not white), keep the gusts, and make sure it has no audible loop or tone.
- **Options → Sound:** add **"Crowd ambience" and "Wind & birds" volume sliders** (0–100%), next to the existing mute. Saved in settings.

---

## 2. Other players' shots: no result, teleporting or jittering before the ball lands (urgent)

**What happened (online):** when the other player hit:
- their golfer **immediately teleported to where their ball would end up**;
- the panel **already showed how far it went**, and the **crowd clapped** while the ball was still in the air;
- their golfer **twitched and jittered in the hitting position**.

This is the phase 12, section 7 problem coming back for **other players' shots**.

**Likely cause (check it):** the guard in `present()` that holds a result back only works if **this screen already knows it's replaying that shot** (`C.replay`, which `remoteShot()` sets when the `shot` message arrives). But the host sends **two separate messages** for a guest's shot: the relayed `shot` (with the flight data) and the new `state` (with the result), and they can **arrive in either order**. If the `state` comes first:
- `present()` sees no replay running, so it applies the result at once (panel, scores, crowd reaction);
- it puts the player's golfer at the new ball position (the "teleport");
- then the `shot` message arrives and starts the flight afterwards.

`remoteShot()` also guesses the shot number (`C.H.shotNo + …`), which can be off by one, so even when the order is right, the guard can miss.

On top of this, the other player's **presence** messages (position, `st: 'address'`, swing angle) keep arriving while their flight is replaying, so their golfer gets pulled between the follow-through pose, the address pose and their new position: the jitter.

**Fix:**
- **Every shot gets one id** from the host (for example `shotId = H.shotNo` after applying), and **both** the `shot` message and the `state` carry it. **The `state` also carries the shot's flight data** (the `res` the replay needs: the sampled path and events), so the shot can be replayed from either message, whichever arrives first.
- **Whichever arrives first starts the replay** for that `shotId` (if this screen hasn't already played it). The other message is then only used for its extra data. Never guess shot numbers.
- **While a shot is replaying, hold everything from its result** (as in phase 12, section 7): ball position, distance, strokes, "Holed", scores and match status, the crowd reaction, the commentary, and the hitter's golfer position. Apply them all **when the ball stops** (or after flight time + 1 s at most).
- **The hitter's golfer during the replay:**
  - Stays **exactly where they hit from**, plays the **follow-through** and holds it until the ball has landed, then relaxes into the normal stance.
  - **Ignore that player's presence position and pose** while their shot replays.
  - Once the result is applied, go back to using their presence: their golfer then **walks** (or rides) from the tee towards the ball, as they really do on their own screen.
  - Use **fast travel** only if they actually fast-travelled (their presence jumps more than 30 m), and then with the usual fade, never a sudden pop.
- **Smooth presence for other players in general:** buffer and interpolate positions and the swing angle (about 100 ms behind, as planned in phase 6). When a player changes state (walking → address), blend the pose over 0.2 s instead of snapping. No jitter between states.
- **Tests:**
  - Unit test for the replay logic: state-before-shot and shot-before-state both play the flight once and apply the result only at the end; a repeated message doesn't restart it.
  - By hand with 2 windows, and a third as a spectator:
    - the hitter's golfer stays at the tee until the ball lands;
    - no distance, clapping or score until it stops;
    - no jitter in the hitting position;
    - then the golfer walks off normally.

---

## 3. The gallery makes room when a ball lands in the crowd (Tour mode)

**What happened:** a ball that lands among spectators leaves the player standing in the middle of the crowd. You can't walk through them properly and you're hitting at or over people.

**Change:** act like real tournament galleries:
- **"Fore!"** When a ball's flight is heading for a spot **within about 10 m of spectators**, shout **"FORE!"** as soon as that's clear (a short shout sound, plus "FORE!" in the commentary box). The spectators in that area **duck and cover their heads** (a crowd animation, as with the existing reactions) until the ball lands.
- **The crowd makes a ring around the ball:** when a ball comes to rest **inside or near the gallery** (within about 3 m of any spectator or rope):
  1. The spectators within about **6 m** of the ball **walk out of the way** over 1.5–2 s and form a loose **ring about 5–6 m from the ball**.
  2. The ring leaves an **open lane towards the hole** (the line from the ball to the pin, at least 25° wide on each side), so the shot isn't over or into people.
  3. It also leaves a space behind the ball for the swing.
  4. Marshals walk over and stand at the edge of the lane.
- When the ball has been played, the spectators drift back to their usual spots over a few seconds.
- **Walking through the crowd:** players (and caddies) can walk into the gallery: spectators within about **1.5 m** of a walking player **step aside** (a sideways offset of 1–1.5 m, eased over 0.3 s) and step back once you've passed. No blocking, no walking through bodies.
- **The ropes:** walking golfers simply step over the gallery ropes (no collision). A ball can roll under them as now.
- **How to build it, keeping performance:** give the crowd instances a per-instance **offset** (an `InstancedBufferAttribute` with x and z) that the vertex shader adds. Only update the offsets of the few spectators affected (near the ball or near a walking player), and only while they're moving. Everything else stays in the shader as now. This should cost nothing noticeable.
- **Relief from grandstands and tents:** if a ball comes to rest **under or against a grandstand, the hospitality tent, a TV tower or the commentary booth**, give a **free drop**: the nearest point outside it, plus one club length, not closer to the hole. Show "Free drop: grandstand" in the result. (In real golf there's no relief from spectators, so the ring handles them.)
- **Spectators hit by a ball:** if a ball in flight hits a spectator, stop most of its speed and drop it near their feet, with a crowd "ooh" and a short "ouch". No penalty; play it from there (the ring then forms).
- **Online:** worked out on each computer from the ball's resting position (from the state), so no extra messages are needed. Use the shot seed for anything random, so all screens look the same.
- **Test:** hit a ball into the gallery round a green and the landing zone. The crowd ducks, the ring forms with a clear lane to the hole, you can walk up and hit, and the crowd returns afterwards. FPS doesn't drop.

---

## Done when
- No sound can blast: there's a master limiter and rate limits on every sound, and a ball against a tree gives at most a couple of tree sounds, comes to rest outside the trunk, and never jitters.
- The buzzing noise is gone (cause found and reported), the murmur sounds like distant chatter, the wind has no loop or tone, and there are crowd and wind volume sliders.
- Other players' shots: their golfer stays where they hit until the ball lands, with no teleport and no jitter, and no distance, clapping or score before the ball stops, whatever order the messages arrive in.
- In Tour mode, "FORE!" with the crowd ducking, a ring of spectators with a clear lane to the hole round a ball in the gallery, spectators stepping aside as you walk through, and free drops from grandstands and tents.
- Nothing else changed: local and online play work, there are no console errors, and all tests pass.
