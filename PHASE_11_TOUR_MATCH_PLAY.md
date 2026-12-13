# Phase 11: Tour Match Play, a tournament-style head-to-head

A new game mode that turns match play against a friend into a **TV-style tournament**:
- championship tees and match-play rules;
- crowds round the tee and the green that go quiet when you hit and clap or groan after;
- marshals with "Quiet please" paddles, a caddy who gives advice, and ground staff;
- a commentary booth with TV-style commentary text, and a trophy at the end.

**It must stay fast.** The extras get a strict performance budget (section 8), and everything is built so it costs almost nothing when it's off. Don't change the normal modes. Work in the order at the end and check after each step: local and online play, `F8` before and after, and `node --test tests/`.

> **No real brands, tours or sponsors.** The owner's reference photo is a famous tour event. Use it only for the *atmosphere*. Our event is the **"Fairway Friends Match Play Championship"**, with our own logo, made-up sponsors and made-up commentators. No PGA Tour, Rolex or other real names, logos or trophy designs.

---

## 1. The mode and its rules

- A new choice in the round setup (local and online): **Game type: Casual round / Tour Match Play**.
  - Tour Match Play is for **2 players** (one against one).
  - The host picks 9 or 18 holes as usual (front 9, back 9 or all 18).
  - Online: the host chooses it in the lobby; local: in the setup screen.
- **Championship tees:** add a new tee set, `championship`, to every hole in `src/course/holes.js`: **15–25 m behind the back tee** (on par 3s, 10–15 m), with **black tee markers**. The hole card shows the championship length. Tour Match Play always plays from these; the normal modes can also choose them, as a 4th tee option.
  - Where there's no room behind the back tee, move the tee sideways for a harder angle, or use the back tee and lengthen it a little by moving it back 5–10 m.
- **Match play scoring** (already in `src/course/rules.js`, extend it):
  - Each hole is won, lost or halved. The status reads "**Ethan 2 UP**", "**All square**", "**Dormie**" (up by as many holes as are left).
  - **The match ends early** as soon as one player is up by more holes than are left (for example "wins **3 & 2**"). Ask the host whether to play the remaining holes for fun; they don't count.
  - If it's level after 18 (or 9), go to **sudden death**: replay holes 1, 2, … until someone wins a hole.
- **Conceding:** instead of automatic gimmes, the opponent can **concede** a putt. When the other player's ball is on the green and it's their turn, press `C` (shown in the hints) to give them the putt. In normal rounds `C` calls the cart, but there are no carts in this mode, so it's free. It counts as holed with one stroke added. Also allow conceding a whole hole from the menu.
- **Switched off in this mode:**
  - beer, VOLT, the beer cart and drink coolers;
  - cart driving (players walk, as on tour, and the caddy carries the bag), so also no cart knockdowns;
  - mulligans;
  - cheeky emotes. Wave, thumbs up, clap and celebrate stay.
- **Fast travel (`T`)** stays, so the round doesn't get slow. With it, the caddy comes along too. Walking is just nicer to watch.
- **Order of play:** furthest from the hole plays first (as now). On the tee: the winner of the last hole goes first.
- **The scorecard** shows match play: a row of hole results (Ethan / Reed / halved), the running status, and the final result.
- Also keep each player's **record against each other** in `localStorage`, for the commentary ("Reed leads their head-to-head 4–2"). Online, each computer keeps its own.

---

## 2. Opening: a TV-style intro and a commentary booth

- **On the first tee** (and the 10th, if starting there), a **commentary booth**: a small raised box on scaffolding, with a glass front, two commentators (golfer models in blazers and headsets) and a "FF TV" sign. Also a **TV camera tower** (scaffolding with a camera on top) beside the first fairway, and another by the 18th green.
- **Opening sequence** (about 10–12 s, skippable with a click or a key):
  1. A slow, high **flyover** of the first hole with the crowds and grandstands (reuse the existing flyover, slower and higher).
  2. A cut to the **commentary booth**.
  3. A cut to **the two players on the tee**, side by side.
  4. While this plays, **TV-style lower-third graphics**: the event name and logo, "**Ethan vs Reed**", the round ("18 holes · Match Play"), and the weather (from the wind).
- **Commentary as text:** a small "lower third" box at the bottom of the screen (above the control bar), with the speaker's name: two made-up commentators, e.g. "**Gordon Fairweather**" and "**Linda Birdie**".
  - Lines come from **templates filled in with real data**, e.g.
    - "Ethan vs Reed, folks. It's going to be a close one out here today."
    - "These two have met 6 times: Reed leads 4–2."
    - "Championship tees today: 6,450 metres and the wind is up."
  - Make **15–25 opening lines** and pick 2–3 at random, so it's not the same every time.
- **Commentary during the round:** short lines, at most one every 20–30 s, never while someone is at address.
  - **On each tee:** the status and the hole ("Ethan 1 UP. The 7th: a dogleg left, with the creek in front of the green.").
  - **After notable shots:** a great drive (over 250 m and in the fairway), close approaches (within 3 m), long putts holed (over 5 m), chip-ins, water and out of bounds, lip-outs, hole-in-one.
  - **Match moments:** "All square!", "Dormie", "Reed wins 2 & 1!".
  - Write **at least 80 lines in total**, grouped by situation, each with 3–5 versions. Use the players' names and real numbers. Keep it light and fun, occasionally a little cheeky, never mean.
- **Optional voice:** an Options setting, **"Commentary voice: off (default) / on"**, which reads the lines aloud with the browser's built-in `speechSynthesis`, using two different voices if available. If the browser has no voices, just show the text.

---

## 3. The gallery: spectators, ropes and grandstands

**Where:**
- **Round the tee:** 2–4 rows of spectators behind gallery ropes, along both sides and behind the tee box (the reference photo has the look).
- **Along the fairway:** small groups in the landing zone (around 220–280 m) behind ropes on both sides, and some along the rough.
- **Round the green:** the biggest crowds, with rows behind ropes on all sides except in front.
- **Grandstands** at the greens of holes 9 and 18 (and 17 if it's an island or a peninsula): seating made of a few rows of instanced spectators on a stepped frame.
- **Never** place spectators where a reasonable shot lands, or in water. Keep **at least 15 m** from the edge of the fairway and 8 m from the green.

**What they look like and do:**
- **One cheap crowd figure:** a low-poly person of about **150–250 triangles** (a body, head, arms, legs and optional cap), built once and drawn with **`InstancedMesh`**. Each spectator gets their own **shirt, trousers, skin and cap colours** (instance colours, or a small colour-palette texture), and slight differences in height and width.
- **Animate them in the vertex shader**, not in JavaScript per person: idle swaying, turning the head towards the player, **clapping** (hands together), **cheering** (arms up and a small hop) and **groaning** (hands on head). Pass the crowd's mood and a start time as uniforms. Give each spectator a random offset so they don't move in sync. Some hold a **phone up** (a tiny dark rectangle in hand), as in the reference.
- **Ropes:** short white stakes with a rope between them (instanced stakes, plus one line mesh per run of rope).
- **Seen from far away**, the crowd can be drawn as **billboards** (flat, camera-facing pictures of the figure, also instanced), or simply left out beyond about 150 m except for grandstands.
- **They react to shots** (the shot result data is already there; on every computer, everyone sees the same reaction):
  - **Before a shot:** when a player steps up to the ball (address), the **marshals raise their "QUIET PLEASE" paddles**, the crowd **goes still** and the background murmur **fades out** over 1 s. No sound until the ball is struck. Any crowd sound while someone swings would be a bug.
  - **After the strike:** a short silence, then a reaction once the ball lands or stops, depending on how good the shot was:
    - **Polite applause:** fairway hit, or on the green.
    - **Big applause and cheering:** a long drive in the fairway, an approach within 3 m, a putt over 5 m holed.
    - **A roar, everyone jumping up:** a chip-in, a hole-in-one, or a putt that wins the match.
    - **"Ooooh"** (a rising "oh" that drops): a lip-out, just missing the green, a putt that stops on the edge.
    - **"Awww" and hands on heads:** water, out of bounds, a short missed putt.
  - **On holing out:** applause from the green's crowd, and players can tip their cap (the celebrate emote, or a new "cap tip").
- **Sound:** a background **murmur** (filtered noise with soft talking shapes), **clapping** (many short random noise bursts with an echo, getting more intense with the reaction), **cheers** and **ooh/aww** sounds. Either generate them in `audio.js`, or use **CC0 recordings** (credit them in `CREDITS.md`). Volume depends on distance to the crowd, and the murmur goes silent at address as above.
- **Quality setting** for the crowd (Options → Graphics): **Crowd: Off / Low / Medium / High / Auto**. Auto follows the existing auto quality. Rough numbers for each hole: low about 150 spectators, medium about 400, high about 800.

---

## 4. Marshals, ground staff and volunteers

- **Marshals** (in high-visibility vests and caps, using the golfer model with a vest), about 2–4 per hole, at the tee and along the ropes. When a player steps up to the ball, they **raise their "QUIET PLEASE" paddles**, and lower them after the strike.
- **The walking scoreboard:** a volunteer who walks with the group (behind the players, at a distance), carrying a tall **sign on a pole showing the match status**, e.g. "ETHAN 2 UP". It updates after every hole.
- **Ground staff by the green:** 1–2 greenkeepers in green overalls standing near the green (one holding a **rake**, one leaning on a **hole-cutter** or broom), plus a parked **greens mower** (a simple model) on the side.
  - When a ball has been played **from a bunker**, a greenkeeper walks over and **rakes** it (a simple back-and-forth animation) after the player has walked off. That's optional, but fun.
- **Other furniture on some holes:** a **hospitality tent** (a white tent with a few tables), **leaderboard boards** at a few greens showing "Ethan vs Reed · 2 UP · thru 7", and **sponsor boards** with **made-up sponsors** (e.g. "Alpine Clockworks", "Bergbank", "Fondue Express").
- All the staff are **instanced or simple** (they share the golfer model, but only animate when close, as other players do in phase 6).

---

## 5. The caddy

Each player gets a **caddy** who walks with them and gives advice.
- **Look:** the golfer model in a **white caddy bib with the player's surname** on the back (canvas texture), carrying the player's **bag** on their shoulder (the bag from the locker room).
- **Moving:**
  - The caddy follows the player at about 2–3 m and stops beside them.
  - When the player steps up to the ball, the caddy steps back about 4 m behind and to the side, and stays still and quiet.
  - With fast travel, the caddy comes along.
  - Caddies take part in collisions as golfers do (phase 4).
- **Advice:** shown in a small speech bubble, and in the commentary box when it's your turn. One short line when you get to your ball, plus `?` to ask again. The advice is accurate but leaves the swing to you:
  - **Plays-like distance:** "149 to the pin, playing about 158 into the wind and slightly uphill. **8 iron**." (Use the existing wind and elevation; recommend the club whose carry is closest.)
  - **Where to miss:** "Don't go left, there's water. Short right is fine."
  - **On the green:** "Breaks a little left, slightly downhill. Don't give it too much." (From the green slope along the line; no exact aim point.)
  - **Encouragement after a bad hole**, at most once, and the occasional joke.
- Option: **"Caddy advice: On / Off"**. When off, the caddy still walks with you.
- Online, every player sees all the caddies, but each caddy's advice only appears on their own player's screen.

---

## 6. End of the match: a trophy

- When the match is decided, the winner's name and result appear in a big TV-style graphic ("**Reed wins 3 & 2**").
- A short **ceremony** (about 8 s, skippable) on the green of the final hole:
  - the crowd cheers and confetti falls;
  - the winner lifts a **trophy** (our own design: a silver cup with handles on a wooden base, low-poly and shiny);
  - the loser shakes hands (both golfers turn to each other with a hand-shake pose);
  - a closing commentary line.
- Then the scorecard with the match result, the head-to-head record, and **"Rematch"** and **"Back to menu"** buttons.

---

## 7. Online

- Everything is driven by the existing **round state** (phase 6): mode, status, shots and results. The crowd, marshals, ground staff, caddies and commentary are **local visuals** on each computer, worked out from the state and the shot results, so nothing extra has to be sent over the network.
- Use a **seed** (hole number + shot number) for anything random (which commentary line, which spectators cheer), so every screen looks and reads the same.
- **The concede button** (`C`) sends a request to the host, as other actions do.
- Each player's own caddy advice is calculated on their own computer.

---

## 8. Performance budget (strict)

The owner doesn't want FPS to drop. **Measure with `F8`** before and after, on the owner's kind of laptop (a few years old, no gaming graphics card):
- **All of Tour mode together may cost at most about 2–3 ms per frame**, and at most **15 extra draw calls** on a busy green.
- **The crowd:**
  - one `InstancedMesh` per kind of figure (plus one for billboards), animated in the vertex shader, with no per-person JavaScript;
  - **no real shadows** for spectators, only a cheap dark blob on the ground (instanced);
  - build only the **current hole's** crowd, and remove it when the hole changes;
  - skip spectators off screen or far away.
- **Staff and caddies:** use the shared golfer model with the phase 6 rules (full animation close up, less often further away, a static pose far away).
- **Sound:** reuse a small set of short sounds and mix them into a few looping layers; never start hundreds of sounds at once.
- **Auto quality:** the existing auto quality lowers the crowd setting first, before grass or shadows, if FPS stays low.
- **Target:** with Tour mode on Auto, FPS stays at least as high as a normal round with 4 players on the same laptop (about 55 FPS or more).

---

## Order of work (stop and test after each)
1. Section 1: the mode, rules, championship tees, conceding, scorecard, head-to-head record. (Testable without any visuals.)
2. Section 3: the crowd, ropes and grandstands, quiet at address, and the reactions and sounds. **Measure performance here.**
3. Section 4: marshals with paddles, the walking scoreboard, ground staff and furniture.
4. Section 5: the caddy and advice.
5. Section 2: the commentary booth, the opening sequence and commentary lines (and the optional voice).
6. Section 6: the trophy ceremony.

## Done when
- Tour Match Play can be chosen for 2 players, locally and online. It plays from the new championship tees with match-play scoring (UP/DOWN, halved, dormie, X & Y, sudden death), conceded putts, and no beer, VOLT, carts or mulligans.
- An opening sequence with the booth, the players and TV-style graphics, and commentary text that uses the real names, status and shots, varied and never during a swing.
- Crowds round the tee, the landing zone and the green, plus grandstands at the main greens. They go silent at address (marshals with paddles), and clap, cheer, "ooh" or "aww" depending on the shot.
- A caddy who walks with each player and gives sensible plays-like distance, club and green advice (can be turned off).
- Staff, a walking scoreboard, sponsor boards with made-up sponsors, and a trophy ceremony at the end.
- No real brands, tours or sponsors anywhere.
- Within the performance budget: FPS about as high as a 4-player casual round. Nothing changes in the normal modes. No console errors, and all tests pass (including new ones for match play scoring and championship tees).
