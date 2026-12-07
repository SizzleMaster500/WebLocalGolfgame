# Phase 3 brief: range fixes, then the 18-hole course

Read this together with `GOLF_GAME_SPEC.md` (the overall brief). Where they disagree, **this file wins**. The owner has played the phase 2 driving range and likes the look and feel. Keep everything that works; the changes below come from his feedback.

Do **Part A** first and stop for the owner to test it, then do **Part B**.

---

## Part A: driving range fixes

### A1. Swing only from the address view
Swinging in the third-person view from behind the golfer doesn't work: dragging right then left makes no sense when the camera looks down the target line.

- The **behind view** is for looking around and aiming only. Clicking there does not swing.
- To swing, the player **steps into the address view**: press `F`, or click the ball, or use the mouse wheel. The camera moves to the close-up of the club head behind the ball, looking along the ball-to-target line, like the top-down close-up described in the spec.
- Fix the current bug where the zoomed camera clips into the bay divider and shows a grey surface. The ball, the club head, the dashed aim line and the swing path must all be clearly visible.
- Press `F` again, or `Esc`, to step back out to the behind view.

### A2. The mouse moves the club as soon as you're at the ball, with practice swings
This should feel like Nintendo Switch Sports golf.

- Entering the address view **locks the pointer** (Pointer Lock API). From then on, moving the mouse moves the club live with no click needed: right takes it back, left brings it through, and the golfer and club-head tracer follow.
- **Practice swing:** swinging **without** holding the left button is a practice swing. The club passes over the ball without hitting it. Afterwards, show a small faded readout: power %, tempo, the path (face open/closed), and "would have carried about X m". Practice as often as you like.
- **Real swing:** **hold the left mouse button** at any point during the backswing and the swing becomes live; the ball is struck when the club comes through. Let go before impact to cancel. Show this clearly with a "LIVE" marker on the swing meter, and the ghost club or ball outline turning solid.
- In Options, keep a **"Click to swing"** setting as the alternative: there, the mouse only moves the club while the button is held, which is how phase 2 works.
- `Esc` releases the mouse pointer at any time. If pointer lock is refused or lost, fall back to click-to-swing without breaking.

### A3. On the range, only hit from the mat
- Remove "Drop a ball here" (`R`) from the driving range. Every range shot is hit from the player's mat, and `F`/next ball gives a new ball on the mat.
- (The drop-a-ball idea moves to a short-game practice area later, not now.)

### A4. The ball-picker cart needs a driver
- Rebuild the ball-picker as a proper small utility vehicle: a body, 4 wheels that turn, a wire cage around the driver's seat, and the collecting gang (a row of picker reels) pulled behind.
- Put a **seated driver** in it: reuse the golfer model with a different shirt colour (staff green), hands on the steering wheel, head turning slightly.
- Make it drive smooth curves around the range, avoid the target greens, slow down for turns, and show the wheels spinning. It doesn't need to be beautiful, but it must look like a vehicle with someone driving it, not floating shapes.

### A5. Metres by default
- Yards/metres is already in Options. Make **metres the default** when the browser's language or region is European (i.e. not en-US), and put a quick **m / yd** toggle on the HUD as well as in Options.
- Everything follows it: distance boards, the carry card, the bag panel, the hole map and the rangefinder.

**Stop here** and let the owner test Part A.

---

## Part B: the 18-hole course

### B1. Course and round choice
- Build an 18-hole, par-72 course (front 9 = par 36, back 9 = par 36), in the same visual style as the range.
- Setup screen: **Full 18 / Front 9 / Back 9**, 1–4 players with names and colours, tee choice (forward / middle / back, changing hole lengths), and options for gimmes, wind and units.

Suggested layout (lengths in metres from the middle tees). Adjust freely, but keep the variety:

| # | Par | Length | Character |
|---|---|---|---|
| 1 | 4 | 340 | Gentle opener, wide fairway, two greenside bunkers |
| 2 | 5 | 480 | Dogleg right, fairway bunkers where a drive lands, reachable in two |
| 3 | 3 | 150 | Over a pond to a green angled across it |
| 4 | 4 | 375 | Uphill, two-tier green |
| 5 | 4 | 290 | Drivable short par 4, green ringed by bunkers |
| 6 | 3 | 175 | Long par 3, downhill from an elevated tee |
| 7 | 4 | 395 | Dogleg left around trees, creek short of the green |
| 8 | 5 | 505 | Creek crosses the fairway at around 260 m |
| 9 | 4 | 365 | Finishing hole back towards the clubhouse |
| 10 | 4 | 355 | Tree-lined, narrow |
| 11 | 3 | 135 | Short island green |
| 12 | 5 | 470 | Double dogleg, out of bounds along the left |
| 13 | 4 | 410 | Hardest hole: long, uphill, into the prevailing wind |
| 14 | 4 | 320 | Downhill, lake along the right side |
| 15 | 3 | 190 | Long carry over a waste bunker |
| 16 | 4 | 380 | Dogleg right with a fairway bunker at the corner |
| 17 | 5 | 520 | Long, downhill second shot to a peninsula green |
| 18 | 4 | 400 | Big finish towards the clubhouse, water left of the green |

- Each hole has a hole card (number, name, par, length, stroke index) and a short flyover from tee to green at the start of the hole (click to skip).
- Greens: proper shapes, a fringe, real slopes, a cup with a flag that waves in the wind, and 2–3 hole positions per green chosen each round.
- Include a small clubhouse and putting green near holes 1, 9, 10 and 18; cart paths connect each green to the next tee.

### B2. Getting around: walk, cart or fast travel
- **Walk:** third-person, `WASD` to move, the mouse to look, `Shift` to run. Walk up to your ball and press `F` to step into the address view (Part A rules apply).
- **Golf cart:** each player has a cart, parked by the first tee. Press `E` next to it to get in or out. `W`/`S` accelerate and brake, `A`/`D` steer, `Shift` boosts. The cart has the player's bag on the back and the player is seen sitting in it.
  - Carts can't go onto greens, tees or bunkers, or into water (blocked with a gentle bump and a message). They're a bit slower in the rough.
  - `C` calls your cart: it drives itself to the nearest cart path by you.
- **Fast travel:** `T`, or a "Go to my ball" button, teleports the player (and their cart if they were in it) next to their ball with a short fade. Always available, so nobody has to walk if they don't want to.
- When it's someone else's turn in local play, the camera follows that player's golfer, and their ball is marked on the map.

### B3. Rules and scoring
- Stroke play: count every stroke and penalty. Order of play: honours on the tee (lowest score on the last hole tees off first), then whoever is furthest from the hole.
- Water: one-stroke penalty, drop where the ball went in. Out of bounds (white stakes): stroke and distance. An unplayable lie option (`U`): one stroke, drop within two club lengths.
- Optional gimme: a ball that stops inside 4 ft (1.2 m) of the cup counts as holed with one putt added.
- Maximum strokes per hole: double par (an option), then pick up.
- **Scorecard** (`Tab`): par, stroke index, each player's score per hole with birdie circles and bogey squares, Out / In / Total, and score relative to par. Show it after each hole and at the end of the round, with a winner screen.
- Options for **Stableford** points and **match play** (holes won) for 2 players, besides stroke play.
- A round in progress is saved in localStorage, so a refresh resumes it.

### B4. HUD on the course
- Hole card at the top left: hole, par, length, stroke index, the player's score.
- Hole map: the hole, your aim and where a full swing lands, the front, middle and back of the green, and the reach and carry to each hazard ahead, in the chosen units.
- **Rangefinder** (`V`): aim with the mouse and it reads the distance under the crosshair, locking onto the flag.
- On the green: `G` shows a slope grid. The hint bar always shows what each key does; on the course, the range's `T` (follow the ball) moves into Options.

---

## Part C: plan for later, but build the hooks now

Don't build these features yet, but structure the code so they can be added without rewriting.

### C1. Skins for clubs, bag, cart and clothes
- Put all looks in one data file, `src/cosmetics.js`: club head colours and materials, shaft colours, grips, bag colours and patterns, cart body colours and roof, shirt, cap and trousers.
- Golfer, clubs, bag and cart read their look from the player's chosen cosmetics instead of fixed colours, so a new skin is just a new entry in that file.
- Later: a **Locker room** screen to pick and preview skins. Unlocks could come from achievements (first birdie, hole-in-one, 10 rounds played). No real money, and no accounts. Choices are saved in localStorage and sent to the other players in online play.

### C2. Shot replay
- Every shot is already stored as a list of points with events. Keep the last shot (and the best shots of the round) in memory.
- Later: after a shot, `P` plays a replay with cinematic cameras: a slow-motion view from behind the golfer at impact, a side camera following the flight, a camera at the landing spot, then the roll. Skippable. Add a "shot of the round" replay on the end-of-round screen.

---

## Done when
- Part A: on the range you can only swing from the address view; the mouse moves the club as soon as you're there; practice swings work and only a held-button swing hits the ball; there's no ball drop on the range; the ball-picker has a seated driver and turning wheels; metres is the default in Europe, with a quick toggle.
- Part B: a full round can be played with 1–4 local players on Front 9, Back 9 or all 18; you can walk, drive a cart or fast-travel to the ball; the scorecard and rules work; everything shows in metres or yards as chosen; no console errors.
- Part C: `cosmetics.js` exists and the golfer, clubs, bag and cart take their looks from it; shots are kept in a form a replay can use.
- The physics tests still pass, and new tests cover the scoring (stroke play, Stableford, match play) and the penalty drops.
