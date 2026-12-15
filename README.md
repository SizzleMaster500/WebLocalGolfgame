# WebLocalGolfgame

Just a free local web golf game for me and my friends.

This is "Fairway Friends" (golf game v2): a browser golf game built with three.js. It's plain ES modules with no build step, so it runs straight from GitHub Pages.

What's in it:
- **Driving range** with a short-game area: you swing from the address view, where the mouse moves the club, with practice swings. Distances default to metres outside the US.
- **The course:** a full 18-hole, par-72 course on one computer, with stroke play, Stableford and match play. You can walk, drive a golf cart or fast-travel to your ball, with rules, a scorecard and saving.
- **Tour Match Play:** a championship match with a gallery, marshals, caddies who give advice, commentary and a trophy ceremony.
- **Online play:** play with friends on their own computers by sending them a link (see below).
- **The Locker room:** clothes, clubs, bags and carts (`src/cosmetics.js` holds every look).

The original 6-hole prototype is still playable in `prototype/index.html`.

## Run it on your computer

You need Python 3, which you already have. The game must be served by a web server, because browsers block ES modules opened straight from a `file://` path.

1. Open a terminal in this folder (the one with `index.html`).
2. Start the server:
   ```
   python -m http.server 8000
   ```
   (On some Macs the command is `python3` instead of `python`.)
3. Open <http://localhost:8000> in Chrome, Edge, Firefox or Safari.
4. Press `Ctrl+C` in the terminal to stop the server.

## Run the tests

You need Node.js 18 or newer (from nodejs.org). In this folder, run:
```
npm test
```
(It runs the fast tests, every `tests/*.mjs` file, in a few seconds.) The slow ones (the robot golfer that plays each course 30 times, a few minutes) are in `tests/slow/`:
```
npm run test:slow
npm run test:all
```
(`test:all` runs the fast and the slow tests together.)
The tests check every club's carry, roll on flat ground, rough and sand penalties, hooks and slices, wind, putt distance, holing a putt (plus lip-outs and misses), the break on a sloping green, water, trees, and that the same random seed always gives the same shot. The rules tests check the par and stroke indexes, stroke play, Stableford and match play scoring, the order of play and honours, gimmes and the double-par limit, the water, out-of-bounds and unplayable drops, and that every hole's tees, green and pins are in the right place.

There is also a browser smoke test that plays a range swing, two tee shots in a 2-player round, a 2 v 2 scramble hole up to the team's pick, the Tour address view on every course and one Tour shot in a real (headless) browser, and fails on any error in the page. It needs Playwright (`npm install`, then `npx playwright install chromium` once):
```
npm run smoke
```
Screenshots go to `tests/smoke/out/`. On a computer without a graphics card, run it with `SMOKE_SLOW=1` (more time for everything).

## Put it on GitHub Pages

The code lives at https://github.com/SizzleMaster500/WebLocalGolfgame.

1. On GitHub, open the repository's **Settings > Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, then click **Save**.
3. After a minute or so the game is live at https://sizzlemaster500.github.io/WebLocalGolfgame/. Every new push to `main` updates it automatically.

Nothing needs building. Every file, including three.js in `lib/`, is served as it is.

## New to golf? The tutorial

The first time you open the game (nothing saved yet) the title screen asks **"New here? Take the 3-minute tutorial"**, with **Start** and **Skip**. The **Tutorial** button on the title screen is always there, so you can take it (again) any time.

A coach talks you through it in a box at the top right, with a progress bar ("Step 3 of 11"), and the key you need lights up yellow in the hint bar. Each step ticks itself off when you've done it. **Skip step** (or `X`) moves on, **Next** (or `Enter`) turns the pages, and **Exit tutorial** stops (when you've stepped up to the ball the swing has the mouse: press `Esc` to get it back). The steps:

1. **Look and move:** drag the mouse to look, walk with W A S D to the yellow ring (in the short-game area).
2. **Step up:** on the range mats, press `F`.
3. **Aim and club:** turn with ← → and change club with ↑ ↓ to the 7 iron (you start with the wrong one on purpose).
4. **Practice swing:** a practice swing of 50% or more.
5. **Real swing:** carry it over 100 m (after 5 tries: "You'll get there!" and on you go).
6. **Straight shots:** land one inside a 15 m ring on the blue green (140 yd), no wind, 3 tries.
7. **Wind:** the wind arrow lights up; one shot into a headwind.
8. **Spin:** `Q` and `E` (try a shot, or press Next).
9. **Chipping:** in the short-game area, drop a ball with `R` and chip to within 5 m (3 tries).
10. **Putting:** a ball 3 m from the hole; `G` shows the slope; hole it (after 4 tries: "Close enough!").
11. **On the course:** four cards about the rangefinder (`V`), the map, `T`, carts (`E`), the caddy (`?`) and all the controls (`H`).

At the end: **You're ready!**, the **Rookie** award, and **Play a round** (the Short Nine is picked for you) or **Back to the menu**. Finishing (or skipping) is saved, so the offer doesn't come back.

**Beginner tips:** during your first 3 rounds a short tip pops up the first time something happens: your first bunker, green, water, out of bounds and cart. Each one shows once. **Options → Beginner tips** switches them off.

**Online, quick basics (60 s):** the first time you join a friend's game you get five small animated cards (swing, aim, club, putt, keys) to read while you wait in the lobby. Skip them any time; they never hold the host up, and they don't come back once seen (or if you've done the tutorial).

## How to play (driving range)

**Two views.** Behind the golfer you look down the target line and aim. To swing, step up to the ball: press `F`, click the ball, or roll the mouse wheel forward. The camera moves down to the club head. `F`, `Esc` or the wheel back steps you out again.

**Swinging (default: "Mouse moves the club").** At the ball the mouse pointer disappears (the browser "locks" it), and moving the mouse moves the club: **right** takes it back, **left** brings it through (mirrored for left-handers).
- **Practice swing:** just swing the mouse. The club passes over the ball, and a faded note shows the power, tempo, the face (open or closed) and how far it would have gone.
- **Real swing:** **hold the left mouse button** at any point in the backswing. The bar turns red and says **LIVE**, and the ring round the ball turns red. The ball is struck when the club comes through. Let go before impact to cancel.
- `Esc` always gives you the mouse back. If the browser won't lock the pointer, the game switches to *click to swing* by itself.

**Click to swing** (Options > Mouse) is the phase 2 way: hold the button, drag right for the backswing, then drag back left; the ball is struck when the mouse crosses where you started.

**Accuracy:** keep the mouse level on the way through. Drifting **up** hooks or pulls the ball, drifting **down** slices or pushes it. **Tempo:** a smooth downswing, a bit quicker than the backswing, gives a small bonus; a snatch or an overswing (past 100%) adds error.

| Action | Control |
|---|---|
| Step up to the ball / step back | `F`, click the ball, or mouse wheel forward / back |
| Aim | `←` `→` (hold `Shift` for fine aim) |
| Club | `↑` `↓`, `Shift` + mouse wheel, or click a club in the bag panel |
| Next ball on your mat (after a shot) | `F` |
| Short-game area (and back to the mats) | `G` |
| Overview (from behind the golfer) | `V` |
| Fast-forward the ball | `Space` |
| Follow the ball on/off | `T` |
| Metres / yards | `U`, or the **m / yd** button top right |
| Mute / Options / Menu | `M` / `O` / `Esc` |

Every full shot is hit from your mat. For chipping and putting there's a **short-game area** beside the bays (`G` takes you there, `G` away from the green takes you back to the mats, or use **Back to the mats** in the `Esc` menu):

- A practice green with a tier and a swale and **5 holes** with numbered flags in different colours, around it a fringe, rough, a bunker and a chipping fairway up to about 30 m out.
- Walk with `W A S D` (`Shift` to run) and drag the mouse to look round.
- `R` drops a ball where you stand (up to 5; a sixth picks up the oldest). `F` steps up to the nearest ball within 2 m, `F` again steps back.
- `Tab` or a click on a flag picks the hole you're aiming at; it gets a ring and a marker.
- On the green you putt; off it you can use the wedges, the 8 and 9 iron and the putter (the other clubs are greyed out).
- A ball that drops goes into the cup (with a cheer for a chip-in) and is gone. `C` picks up all your balls. `G` near the green shows the slopes.
- The HUD shows the hole and the distance, e.g. "Short-game area · Hole 3 · 7.4 m". Range balls and the shot map are coloured by club, so you can tell which club went where. Distances are in metres unless your browser is set to US English; the quick **m / yd** button switches everything (boards, carry card, bag, wind, shot map).

In **Options** you can also set your name and shirt colour, play left-handed (which mirrors the swing and the golfer), switch to the old vertical swing (pull down, push up), set the graphics quality (low, medium or high), and pick which 14 clubs go in your bag. All 15 clubs are available; the default bag leaves out the 3 Iron.

**Sound:** **Options → Sound** has the mute switch plus two volume sliders, **Crowd ambience** (the murmur, applause and crowd voices) and **Wind & birds**. A limiter on the master output means nothing can ever come out painfully loud, each kind of sound can only start so often (a ball stuck against a tree gives one or two knocks, not hundreds), and there are never more than 24 sounds playing at once. The crowd murmur is generated as distant chatter (14 seconds long, so it doesn't drone) and fades away when you're more than 60 m from the nearest spectators; the wind is a long, soft rumble.

## Playing a round

Choose **Play a round** on the title screen. Pick:
- the course: each card shows its name, number of holes, par and a small map (online, the host's choice goes to everyone and is saved with the round; head-to-head records keep a tally per course too)
- the holes: the full 18, the front 9 or the back 9 (the Short Nine has nine)
- 1 to 4 players, each with a name, a colour and right- or left-handed
- the game type: a **Casual round**, **Tour Match Play** or the **Closest to the pin** challenge (both below)
- the tees: forward, middle, back or championship (black markers, 10-25 m behind the back tee; the Short Nine has no championship tees). Tee markers are small blocks (about 25 cm) in the tee's colour with a gold or navy FF, set beside the hitting area a little ahead of the ball; one the camera comes within 2 m of fades out
- **Closest to the pin** (a side contest in a casual round): on by default on the Short Nine (holes 2, 5 and 8), and can be switched on for the big course's par 3s (3, 6, 11 and 15). The closest tee shot that finishes on the green leads; a small white sign on a stake with the leader's name in their colour stands where their ball stopped, and moves when someone beats it (a mulligan taken instead of the shot doesn't count). The winners are listed next to the scorecard at the end of the round
- the scoring: stroke play, Stableford, or match play for 2 players
- whether gimmes, wind and the double-par pick-up are on, and the units

The bar at the bottom shows at most five key hints for what you're doing right now (cart keys only when you're next to a cart), ending with **H All controls**, and fades after a few seconds. **Options → Control hints** switches it to Full (every hint) or Off.

**Self-driving carts** (a cart you call with `C`, and the beer cart) look a few metres ahead and steer round trees, golfers and other carts, back up for a sharp turn-round, and if they get stuck they reverse and try the other side. If that still doesn't work within about 10 seconds, the cart fades out and back in at the nearest free spot on the path ("The beer cart found another way"). When the beer cart can't get off the path to you, it waits on the path and tells you how far away it is.

Each hole starts with a short flyover; click to skip it. Everyone tees off in order of honours (the lowest score on the last hole goes first). After that, whoever is furthest from the hole plays next. The camera follows whoever's turn it is, and their ball has a coloured beacon over it. On one computer you can stop early with **End round** (in the `Esc` menu or on the scorecard): it shows the card so far and doesn't keep the round to resume.

| Action | Control |
|---|---|
| Walk / run | `W` `A` `S` `D` / hold `Shift` |
| Look around | the mouse (click once so it takes the pointer, or drag) |
| At your ball: step up behind it, then into the swing view | `F`, then `F` again |
| Get in or out of your golf cart | `E` |
| Drive the cart | `W` / `S` go and brake, `A` / `D` steer, `Shift` boost |
| Call your cart to the cart path near you | `C` |
| Go straight to your ball (fast travel) | `T` |
| Rangefinder (locks onto the flag) | `V` |
| Green reading (rolling dots), on or near a green | `G` |
| Beer: grab and drink (keep holding), drop it | hold `K`, `L` |
| Call the beer cart | `J` (or the button under the drinks icon) |
| VOLT energy drink: grab and drink (keep holding) | hold `I` (`L` drops it) |
| Unplayable lie (one-stroke penalty, drop within two club lengths) | `U` |
| Mulligan: take a tee shot again (if allowed in the setup) | `R` after the shot |
| Spin for the next shot: backspin / topspin | `Q` / `E` at the ball |
| Emotes (with more than one player) | `1` to `6` |
| Ride in a friend's cart / get out | `E` next to their cart |
| All the controls (a Controls tab, then How to play) | `H`, or the **?** button top right (`H` or `Esc` closes it) |
| Scorecard | `Tab` |
| Metres / yards | the **m / yd** button, top right |

Carts can't go onto greens, tees or bunkers, or into water, and they're slower in the rough. Golfers and carts bump into each other instead of passing through: you slide round a cart, golfers or tree trunks when walking, and a cart stops with a bump (and a "Watch out!") if it meets a golfer or another cart. Online, the other players count too. Bridges carry the cart paths over the water.

**Cart paths:** a ball that stops on a cart path gets **free relief**. It's dropped at the nearest spot off the path, no nearer the hole.

**Reading the greens:** press `G` on or near a green (walking up, waiting, at your ball) and about 150 small dots, spread evenly over the green, roll downhill for a few seconds and start again. They roll faster where it's steeper, and most are white; light yellow to orange means steep (from about 3%). They're the size of a real ball, so far-away ones look small. They hide while your own ball is rolling. In Options, green reading can be Off, on `G`, or Auto (on whenever you're near the green).

**Rules:**
- **Water:** a one-stroke penalty, and you drop where the ball went in.
- **Out of bounds (white stakes on hole 12):** stroke and distance, so you play again from where you were.
- **Gimmes:** with them on, a ball that stops inside 4 ft (1.2 m) counts as holed, with one more putt added.
- **Stroke limit:** with it on, you pick up at double par.

**After a shot:** the result (the score, the distance to the pin, the match status, the scorecard, the hole-end screens) only shows once the ball has stopped on your screen. While it's moving, the panel reads "ball in the air…" or "rolling…". Online, another player's shot replays on your screen from the first message to arrive (the shot or the new score, whichever comes first), and only once. Their golfer stays where they hit from, in the follow-through, until the ball lands, and only then walks off towards it.

A round in progress is saved in the browser: after a refresh, choose **Resume round** on the title screen.

**The Short Nine** is the second course: nine par 3s (par 27, 55 to 165 m from the middle tees; the forward tees about 15% shorter, the back tees about 10% longer). Everyone walks (no carts); beer and VOLT are as usual, and Tour Match Play works there too, with a smaller crowd at the tees and greens. The holes: 1 Easy Does It (95 m, a bunker in front), 2 Pond Crossing (130 m over a pond to a wide, shallow green), 3 The Ring (70 m downhill to a small green ringed by bunkers), 4 Long Stakes (155 m uphill, out of bounds left), 5 Upstairs (110 m to a two-tier green, the pin on the top tier), 6 The Postage Stamp (60 m, a tiny green and pot bunkers), 7 Little Lily (140 m to an island green), 8 The Old Oak (120 m, a big oak on the right), 9 Below the Terrace (165 m to a green below the clubhouse terrace).

**Le Plateau Golf Club** is the third course: 18 holes, par 71, on a sunny plateau 1,500 m up in the mountains. The air is thinner up there, so the ball flies about 7% further (a 7 iron about 7%, a driver a little more): the course card and the first tee say so, the bag shows the longer carries, and the caddy allows for it. Snow-capped peaks stand all round, with one sharp peak and a glacier; on one side the valley falls away to a lake far below, on the other the mountainside climbs past chalets and a cable car. Larches (some turning gold), spruces and mountain pines line the holes; the rough is drier and yellower, with wildflowers and boulders, and dry-stone walls run along out of bounds. The mountains are the scenery; where you play, the ground is gentle (redesigned in Phase 16): fairways never steeper than 6% along and 4% across, greens never over 3%, level tees, and no cliffs or hills in front of a tee. It is a much stiffer test than the main course: narrow fairways (24-30 m, 22-26 m where the drives land) with a short rough and then tree lines three rows deep, thirteen doglegs (with an S-shaped par 5 and a double dogleg), a hazard where the drives land on every par 4 and 5 and at least two round every green, water on all but one hole (ponds, the bisse, a stream, the lake by the 18th), out of bounds on seven, and small raised greens with tiers and false fronts. The bisse, an old narrow water channel, crosses three holes as a water hazard. The holes: 1 Le Départ (par 4, out of bounds left), 2 Le Mélèze (a 40° dogleg round the larches), 3 La Bisse (an S-shaped par 5, the bisse where you lay up), 4 Le Lac (par 3 over the pond, a gentle drop), 5 La Corniche (the drivable par 4, a ring of bunkers), 6 Les Mayens (the cows' fence out of bounds, a two-level green), 7 Le Belvédère (the signature hole: the tee high on the rock, the peaks straight ahead, a carry over the hollow), 8 Les Vaches (par 3 past the cows' field; listen for the cowbells), 9 La Chapelle (gently uphill to the chapel on its knoll), 10 Le Grand Pré (par 5, a pond guarding the green), 11 Le Torrent (a mountain stream across the fairway: pick how much to carry), 12 L'Arolle (dogleg right round the stone pines), 13 Le Glacier (par 3), 14 Le Chalet (stroke index 1), 15 Les Marmottes (short and tight), 16 La Combe (a double-dogleg par 5, the bisse before the green), 17 Le Clocher (par 3 under the bell tower, ringed by sand and water), 18 Le Retour (dogleg left home past the lake to a big green with a stream in front, the clubhouse behind; the Tour grandstand is here). Three tests check it: `tests/plateauTerrain.test.mjs` walks every hole on a 2 m grid and lists any spot that breaks the ground rules; `tests/plateau.test.mjs` checks the design rules; `tests/slow/courseDifficulty.test.mjs` (`npm run test:slow`) sends a robot golfer (it plays what the caddy advises, with a normal golfer's spread of mistakes) round each course 30 times and checks Le Plateau costs it at least 5 strokes more than the main course, with no hole averaging more than 2.5 over par. That test prints each hole's average and where the trouble was, and saves a picture of every Le Plateau hole from above, with the robot's shots, to `tests/out/plateau/` (it takes a few minutes). Closest to the pin uses its par 3s (4, 8, 13 and 17).

**The holes (the Fairway Friends course):**
- **Front nine:** 1 First Light, 2 Bending Birches, 3 Duck Pond, 4 The Climb, 5 Temptation, 6 Lookout, 7 Willow Bend, 8 Mill Creek, 9 Homeward.
- **Back nine:** 10 The Avenue, 11 Lily Pad, 12 Snake, 13 Headwind Hill, 14 Lakeside, 15 Sahara, 16 The Corner, 17 Peninsula, 18 Clubhouse Return.
- **Clubhouse:** the clubhouse and its putting green sit by the 1st and 10th tees and behind the 9th and 18th greens.
- **How the holes load:** each hole is its own area. The next one loads (with its flyover) when you move on, rather than the whole course being one huge map. That keeps it quick in a browser.

**Kumsal Pines Golf & Beach Resort** ("kumsal" means sandy beach) is the fourth course and the hardest: 18 holes, par 72, about 6,350 m from the back tees and 6,650 m from the championship tees, on a flat Mediterranean coastal plain between a sandy beach, a river mouth and an umbrella-pine forest. It's our own course, inspired by the mood, colours and kind of landscape of a Turkish resort coast, not a copy of any real course, resort or event. The front nine is inland among the umbrella pines and ponds; the back nine goes out along the river and comes back along the beach, finishing by the lakes in front of the clubhouse. The holes: 1 Hoş Geldin (dogleg right round a pond), 2 Çam Yolu (a tunnel of pines), 3 Nilüfer (over a lily pond), 4 Uzun Göl (a lake all down the left; in two only over its end), 5 Kumul (the drivable par 4), 6 İki Göl (a pond each side of the landing area), 7 Gölge (through a gap in the pines), 8 Kıvrım (an S-shaped par 5, SI 2), 9 Kulüp (a peninsula green below the terrace), 10 Nehir Ağzı (the river all down the left), 11 Sazlık (the longest: a reed pond across at 300 m), 12 Köprü (across the river to a green on a spit), 13 Rüzgâr (the first beach hole, into the sea wind, SI 1), 14 Sahil (along the beach the other way), 15 İskele (round a big waste area, the pier behind the green), 16 Martı (in two over a pond), 17 Ada (the island green) and 18 Final (lakes left, home to the clubhouse).
- **New ground:** **sandy waste** (natural sand and scrub; about 20% off a shot, a little random, it rolls more than a bunker; not a hazard), **dune grass** on the 2-6 m dunes along the beach holes (40% off, very random, the ball stops dead), **reeds** 1-2 m wide round the ponds and along the river (part of the penalty area: a ball in the reeds is in the water, one-stroke drop), and the **beach** beyond the dunes (out of bounds). The greens are firm and about 10% faster than on the main course.
- **The sea wind:** 3-9 m/s, mostly from the sea (within about 50° of it), a little different on every hole, and gusting about 20% either way over 5-10 seconds. The caddy allows for it.
- **Trees and plants:** umbrella (stone) pines in four shapes, tall bare trunks with a flat, wide canopy about 8-9 m up: **a low shot runs under it, a high one can be caught**; palms by the tees and the clubhouse, rows of cypresses, oleander and bougainvillea in flower, reeds, and tufts of scrub and marram grass.
- **Around it:** the sea (turquoise near the shore, deep blue further out, with surf), the golden beach with rows of umbrellas and loungers, a wooden pier, boats and gulls, big white and cream resort hotels with water slides behind the trees, the hazy blue Taurus mountains far inland, lily pads and ducks on the ponds, and a modern clubhouse with dark grey roofs, a pool, a car park and covered range bays. **Time of day** in the setup: Midday, Golden evening (a low warm sun and long pine shadows; lighting only), or either (about 1 round in 3 golden).
- **Drink huts** instead of the beer cart: beside the 5th green and 6th tee, at the turn (9th green, 10th tee) and on the 14th. Walk up and **K** beer, **I** VOLT (the usual setting), or click **Çay**: Turkish tea in a little tulip glass, which takes the buzz down a little. Closed in Tour Match Play.
- **Grounds staff** in green overalls (raking a bunker, trimming bushes, watering, blowing leaves off the path), always out in the rough off the line of play; they stop and stand still when someone near is at address. A ride-on mower and sprinklers work on a patch out wide when nobody is near.
- **Sounds:** cicadas in the pines, waves and gulls by the beach, the wind (all soft, under the ambience slider and the limiter).
- **Tour Match Play** here is the **Fairway Friends Mediterranean Masters**: grandstands at 9, 17 (round the island green) and 18, TV towers at 9, 13, 17 and 18, local-style sponsor boards (Turkuaz Bank, Antik Tea House, Sahil Airways, all made up) beside the usual ones, a summer crowd in light colours, and commentary about the course ("Water all around the 17th: no bail-out here").
- **Checks:** `tests/kumsal.test.mjs` (the design rules: fairway widths, water on 12 holes, out of bounds on 7, waste on 8, 12 holes that bend, three greens almost surrounded by water, the surfaces and trees), the ground rules in `tests/plateauTerrain.test.mjs` (now for Le Plateau and Kumsal Pines), and the slow robot test, which must find Kumsal Pines at least 2 strokes harder than Le Plateau with its sea wind, no hole over par + 2.5 and the 17th not over par + 1.5. It saves a picture of every hole and one of the whole course to `tests/out/kumsal/`.

## Closest to the pin challenge

Choose **Closest to the pin** as the game type: 1 to 6 players (on one computer or online), on the Short Nine (3, 6 or 9 holes) or the big course's par 3s (3 or 4), with 1 or 3 balls each per hole. There's no putting: every ball is measured where it stops ("Ann: **4.21 m** from the hole"). Players take turns, whoever has hit the fewest balls first.
- A ball on the green always beats one off it; misses of the green still count, but come after every ball on the green. Water and out of bounds are **no score**. Each player's best ball counts.
- After each hole, a leaderboard: everyone's best ball, the positions, every ball hit, and a small picture of the green with the balls in each player's colour; then the standings so far. During the hole, every ball that scored stays on the green as a small ball in its player's colour, with a sign at the closest.
- **The winner** (the host chooses): the smallest total of best distances (a hole with no ball scored counts 50 m), or the most holes won (an outright best ball wins the hole; a tie on holes won goes to the smaller total).
- **A hole in one:** "ACE!" across the screen, confetti, a cheer (and the crowd's roar in Tour Match Play), and a line in the final results.
- **Records**, kept in this browser (online, each computer keeps its own): every player's best ball on the green, per hole and course, and the list of aces (date, hole, club). The hole's banner shows the course record ("Course record: 0.42 m, Ethan"), and the leaderboard announces new course records and personal bests.

## Shot replays

The last 20 shots of the round are kept (the ball's path, the swing, who hit it, the club and the hole), so any of them can be watched again as a short film from TV-style cameras.
- **P** replays the last shot (anyone's), whenever you're not about to swing. **Space**, **Esc** or a click skips it. A "REPLAY" label sits in the corner while one plays.
- **The cameras depend on the shot.** A full shot: the swing face-on at a quarter speed through impact, a camera behind the golfer following the ball, one waiting where it lands, and a low one for the roll. An approach: the swing, then a camera behind the green as it lands and stops. A putt: low behind the ball along the line, then behind the hole as it comes. A chip-in or an ace drops in slow motion (with the crowd, if there is one). The trail is drawn as it flies, and the carry and total show at the end.
- **Great shots replay by themselves** (Options, "Auto replays"): an ace, a chip-in, a putt over 8 m holed, an approach to within 1 m, or an eagle. "Auto" means on in Tour Match Play and off in other rounds. An automatic replay waits until the ball has stopped and the result has shown, and never plays when it's your turn or while anyone is at address. On one computer the next turn waits for it; online it's only ever on your own screen and never holds anyone up.
- **Replay buttons** after each hole (for that hole's great and holed shots), and at the end of the round **Shots of the round**: the three best shots back to back, each on its own hole.
- Online, every screen already has every shot's path; the swing (about 30 points) comes with it.

## Tour Match Play

The **Fairway Friends Match Play Championship**: 2 to 5 players (up to 4 on one computer, 5 online), always from the championship tees (the back tees on the Short Nine).
- **Match play:** each hole is won, lost or halved. The status reads "Ethan 2 UP", "All square", or "dormie" when someone is up by as many holes as are left. The match ends as soon as one player is up by more holes than are left ("Reed wins 3 & 2"); the host can then play the last holes **for fun** (they don't count) or finish. If it's level after the last hole, it goes to **sudden death**: holes 1, 2, ... again until someone wins one.
- **More than two players:** the outright lowest score wins a hole; if the best score is shared, the hole is halved. Whoever has won the most holes leads ("Sam leads by 2"), and the match ends when nobody can catch them ("Sam wins 5 & 4"). A player who can no longer beat the best score on a hole picks up. If two or more are level for the lead after the last hole, only they play the sudden-death holes.
- **Conceding:** there are no gimmes. When your opponent's ball is on the green and it's their turn, press **`C`** to give them the putt (holed, one more stroke; one against one only). You can also give up a whole hole from the `Esc` menu ("Concede this hole"). With two players the hole goes to the other player; with more, the rest play on. When one player has holed out and the other can no longer halve the hole, the hole ends there.
- **Off on tour:** carts (everyone walks; `T` still takes you to your ball), beer, VOLT, the beer cart, mulligans and the cheekier emotes (wave, thumbs up, clap and celebrate stay).
- The winner of a hole has the honour on the next tee. The scorecard shows who won each hole, holes won, and the match result; holes a player didn't hole out show as "-".
- Each pair of players' **head-to-head record** is kept in this browser ("Ethan leads their head-to-head 3-1"). Online, each computer keeps its own.
- **The gallery:** spectators line the tee, the landing area and the green (behind ropes, out of play), with grandstands on holes 9, 17 and 18. They applaud a good shot (about 200 people clapping, with a little open-air echo) and roar at a holed chip or long putt. They go **"aah"** at a drive over about 260 m in the fairway or an approach that lands within 2 m; **"ooh"** at a lip-out, a chip that stops within 30 cm, a ball that lands on the green and runs off, or a tee shot that only just clears water; and **"aww"** at water, out of bounds, a missed short putt or a ball running into a bunker from the edge of the green. When a putt from over 4 m is tracking towards the hole, a rising "oohhh" builds as it gets close. All the crowd sounds are generated in the browser (no recordings). Marshals raise **QUIET PLEASE** paddles when someone is at address and the crowd goes still. **Options → Crowd** sets Off, Low (~150), Medium (~400), High (~800) or Auto (Auto shrinks the crowd first if the frame rate drops).
- **The gallery makes room:** when a shot is coming down within about 10 m of spectators, the player shouts **"FORE!"** (in the commentary box too) and the people near where it comes down duck and cover their heads until it lands. A ball that hits a spectator drops at their feet with an "ooh" and an "ouch" (no penalty: play it from there). When a ball stops in or near the gallery (within 4 m of a rope or 5 m of a spectator, or with anyone within 6 m in the line to the hole or the swing area), the people near it walk out to a loose ring about 5 m from it, leaving an open lane towards the hole (at least 25° each side) and room behind the ball for the swing; anyone standing in the lane further out steps to its edge. The two nearest marshals (within 60 m) walk over and stand at the edges of the lane facing the crowd, arms a little out; if no marshal is near, two of the ring stand in for them. The **F9** panel shows the gallery numbers (rings, people in them, lane holders, moving, stepping aside, ducking). Once the ball has been played they drift back. Spectators step aside for golfers and caddies walking through the gallery and step back once they've passed, and golfers step over the ropes. Every screen works this out from where the ball stopped, so it looks the same online without any extra messages.
- **Free drops:** a ball that stops under or against a grandstand, the hospitality tent, a TV tower or the commentary booth gets a free drop: the nearest point outside it plus one club length, no nearer the hole ("Free drop: grandstand"). There's no relief from spectators (the ring handles them), as in real golf.
- **Staff and boards:** marshals in hi-vis, greenkeepers with rakes, a walking scorer carrying the match score (they walk to a new spot between shots, in the rough 6-12 m to the side of the player, never on the fairway or in front of the shot, and stand still while you play), a mower and a hospitality tent, sponsor boards (all made up: Alpine Clockworks, Bergbank, Fondue Express, Summit Air, Lakeside Mills) and leaderboards with the live match status. The commentary booth stands on scaffolding by the 1st and 10th tees, and TV camera towers by the first fairway and the 18th green. The two commentators sit at the desk in suits and headsets, with their notes and a monitor; up close they turn to each other, gesture while they speak and nod along. A tall **Alpine Clockworks** clock, showing your real local time, stands by the first tee of the round and by the final green.
- **Your caddy** wears a white bib with your surname on the back and carries your bag on a strap across the back (in your colour, or your own bag with trim in your colour), and sets it down beside them when they stop. They follow 3 to 4 m behind (and step back if you walk up close), going round greens, bunkers and water and never across the front of someone at address. When you address the ball they stand across from you (on the side you face, mirrored for a left-hander), a little back, 3 to 4 m away and facing you, never in line behind the ball or in front of it, and never in water, sand, out of bounds, under a tree, in the crowd or on a rope; on the tee they stand beside the tee box outside the markers; on the green they wait off the green, clear of every putting line (and 1 m past the hole). While someone else plays, caddies stay at least 3 m from that ball and out of the 120° in front of it.
- **Caddy advice** comes from actually playing the shot first with the game's own physics (a perfect strike, this lie, this wind, these slopes). For a full shot they try every club at 100%, and the 9 iron and wedges from 95% down to 40%, aim each so it finishes on the line to the target, and pick the one that finishes closest without finding water, out of bounds, a bunker or the trees (a full swing wins over a part swing when they're within about 3 m). For example: *"149 m to the pin, playing about 160 m: into the wind and a little uphill. 8 Iron, full. Aim about 4 m left of the flag, the wind will bring it back."* The "playing about" figure is how far that swing would carry on a calm, flat day. They mention a ball that will run on more than 5 m, or check and spin back. If the pin is tucked within 5 m of water, a bunker or the edge with trouble beyond it, they play to the middle of the green and say so; on a par 5 from over 230 m they go for the green only if it's safe, otherwise lay up in the fairway about a full wedge out. Off the tee it's the driver, unless the driver finds trouble (or finishes within about 10 m of it), when they suggest the longest club that stays in the fairway and say why. **On the green** they try aim points and speeds on the real green until the putt drops and would finish 0.3 to 0.5 m past: the break in cups at the hole (1 cup = 10.8 cm: "aim 2 cups outside the left edge", "inside the right edge", "straight"), a double break when there is one, the pace ("plays like 9 m: it's uphill") and the putter meter % (100% rolls 30 m on the flat). Over 15 m it's the pace first ("get it close") and a simpler read ("moves about a metre right"). The read agrees with the green-reading balls (**G**). The suggested club is put in your hand (your aim isn't touched); the power % they give is the swing meter %. The sums are spread over a few frames so nothing stutters. Press **`?`** on your turn to hear it again (if the ball, the wind or your club has changed, they work it out again, and say how hard to hit the club you're holding). **Options → Caddy advice**: Off, Basic (distance, club and swing, or the putt's break and pace) or Pro (everything above; the default). After a bad hole they have a word of encouragement, and now and then a joke. Online, your caddy's advice shows only on your own screen.
- **On TV:** the first tee opens with about 12 seconds of TV coverage (any key skips it): high over the hole, the commentators in their booth, a look at the tee clock, then the players on the tee, with captions for the event, the players, the format and the weather. During the round, commentators Gordon Fairweather and Linda Birdie say a line now and then (at most one every 20 to 30 seconds, never while someone is at address; big moments always get one): at the tee, after a big drive or a close approach, a chip-in or a long putt, water, a lip-out, conceded putts and the end of each hole. Every screen shows the same lines. **Options → Commentary voice** (off by default) reads the lines aloud with your browser's voices instead.
- **FF TV graphics** (on every course) never cover what you need as a golfer. While you play, you see your own panels: the info panel top left (with where the match stands), the clubs, the minimap and the hints. The TV takes over the screen only at TV moments (a replay, the hole's flyover and the opening, the trophy ceremony), and then the player panels step aside until it's over. Everything TV has the broadcast look (dark navy panels with a thin gold line and the FF TV logo):
  - a **score bug** top left at TV moments: the hole, par and length, the players (a ▸ shows whose turn it is) and the match ("ANN 2 UP · thru 7"). Like everything since Phase 12, it only changes once a result has been shown;
  - a **lower third** in replays: the player's name in their colour, shot number, distance to the pin, lie, club, and a stat from the round so far ("Fairways hit 5/7", "Putts today 14", "Greens in regulation 4/6", "Longest drive"). While you watch someone else's shot fly (online), a short version shows at the top for a few seconds, under the carry card;
  - a **hole card** during the flyover (name, par, length, stroke index and a little picture of the hole);
  - the **TV tracer**: the trail glows in the player's colour and stays a few seconds; while the ball flies a small box beside it shows ball speed, height and carry so far; "Carry 152 m" appears where it lands and "Total 158 m" where it stops (gone again once you're at your own ball). Putts show their distance ("Putt 6.2 m") only once they've been struck, with the trail as a thin line on the green;
  - the **commentary box** sits centred just above the control hints; it never shows at address, and when your caddy is talking it waits until the speech bubble has gone;
  - the hole-end and final cards: navy all the way through (the result in navy on a gold band, a dark scorecard with the current hole in gold, a gold main button and solid blue buttons for the rest, Replay included, each lighting up under the mouse). The TV colours live in `src/course/tvTheme.js`, and a test checks every text colour against its background (at least 4.5 : 1) and that the stylesheet uses the same colours.
  - replays ("FF TV · REPLAY" with a wipe in and out), in the same look. Outside Tour Match Play there are no TV graphics, and replays have a plain "REPLAY" label.
  - **Options → TV graphics: On / Minimal / Replays only.** Minimal keeps the score bug and the tracer; Replays only shows the TV graphics only in replays and the opening (not even the tracer numbers).
- **The TV crew** walks with the match, by the walking scorer's rules (rough or paths only, never on a fairway, green, tee or bunker, never in the line of play, and still while anyone plays): a camera operator with a shoulder camera 10-15 m to the side of the player, a sound operator with a boom just behind them, a second camera operator waiting ahead beside the landing area or the green, and an on-course reporter, **Rosie Greenside**, beside the green, who lifts her microphone and turns to the camera when she has a line (she calls the shots onto and round the green). The cameras point at the player during the swing and then turn to follow the ball, and the cameras on the TV towers turn with the ball too. Cables run from the towers towards the green, and on holes by the clubhouse there's a TV compound: white FF TV trucks with satellite dishes.
- **The trophy:** when the match is won, a TV graphic ("Reed wins 3 & 2"), a roar and confetti; on the green the winner lifts the Fairway Friends cup while the others applaud, then they turn and shake hands, and the commentators sign off. It lasts about 8 seconds (any key skips it), then the scorecard shows the result, the head-to-head record and Rematch / Back to the menu.

## Team formats and skins

In the round setup (a **Casual round**), **Format: Individual / Teams**.

**Teams** are for **4 players** (2 v 2) or, online, **6** (3 v 3, or three teams of 2). Each team has a colour (Blue, Red, Gold): a band on the players' sleeves, a line under their name tags, their rows in the players panel and the scorecard, and a ring round their balls on the map. On one computer, click a player's team to change it, or press **Random teams**. Online, the host sets the teams in the lobby once friends have joined (click a name's team, Random teams, and with 6 players choose 3 v 3 or three teams of 2).

| Format | How it works | Team score |
|---|---|---|
| **Scramble** | Everyone tees off, the team picks the best ball, and everyone plays the next shot from there, until it's holed | one score: the shots taken as a team |
| **Best ball** (four-ball) | Everyone plays their own ball | the best score on the team |
| **Alternate shot** (foursomes) | One ball per team; players take turns. The first player tees off on odd holes, the second on even holes (three players: in turn) | one score |

Each is scored as **stroke play** (lowest team total) or **match play** (holes won, team against team; level after the last hole is a halved match). Team formats aren't in Tour Match Play.

- **The scramble pick:** when everyone on the team has hit, a panel lists the team's balls with the distance to the pin and the lie, and **suggests** one (the closest, preferring fairway over rough over sand, never water or out of bounds). Any team member can click another ball; **Use this ball** confirms (online, once everyone on the team has confirmed), and after **30 s** the choice stands anyway. Every member's next ball is placed within a club length of the chosen spot, no closer to the hole, on the same lie (on the green, on the spot). The team furthest from the hole plays first, and plays its whole set of shots before the next team. A holed ball (or a gimme) ends the hole for the team. The info panel shows "**Team Blue · Shot 3 · from Ethan's ball**". **Minimum drives per player** (off, 2, 3 or 4 on 18 holes, half on 9): the pick shows the drives each player has used, and the suggestion (and what can be picked) makes sure everyone gets theirs. No mulligans in a scramble (everyone hits anyway).
- **Best ball:** everyone plays as in an individual round. The scorecard shows each player and the team's best score (highlighted). When your partner has holed out, a **Pick up, partner has it** button appears under your name.
- **Alternate shot:** the info panel says who hits next ("**Reed hits next**"). Penalty strokes don't change whose turn it is; a mulligan is taken again by the same player.

**Handicaps:** with **Use handicaps: On**, strokes are given on the holes with the lowest stroke index: the full playing handicap in individual rounds and skins; in teams the usual allowances (best ball 85 % of each player's; scramble 35 % of the lower + 15 % of the higher handicap, or 20/15/10 % with three; alternate shot 50 % of the team's total). In match play everyone plays off the difference to the lowest. The scorecard shows the strokes as small dots in the hole cells and the net totals. (The handicap index comes from Part C's player profiles; until a player has one, they get no strokes.)

**Skins** (Scoring: Skins, individual rounds, 2 to 6 players): each hole is worth one skin; the lowest score on its own wins it, and a tie carries it over to the next hole (worth 2, and so on). The info panel shows "Hole 7 · worth 3 skins", the scorecard a Skins row (who won each hole and how many) and a Skins column. Skins still carried over after the last hole are left on the table.

## Stats, handicap and the Tour record

**Players on this computer.** Everyone who plays gets a **profile** the first time their name is used to play: the name, shirt colour, look and a random id. In the round setup, the name boxes suggest the profiles already here (choose one and its colour and look come with it), and each shows the player's handicap index. Online, each computer records its own player. **Options → Players on this computer** renames or deletes profiles, and **Export** copies a profile's stats (and its Tour matches) as text, a backup or a way to move to another computer; **Import** loads it back (rounds already there aren't added twice). Everything is in the browser's storage, versioned (`ff-profiles-v1`, `ff-stats-v1:<id>`, `ff-tour-v1`).

**What's recorded:** every shot (club, distance, carry, lie before and after, distance to the pin before and after, how it ended) once its result shows; every hole as it ends (so a round you quit still counts for the hole stats); and the round when it's finished: date, course, tees, holes, format, score, to par, the adjusted score for the handicap, putts, fairways hit (and misses left and right), greens in regulation, penalties, birdies and better, and beers and VOLTs. Shots are kept for the last 20 rounds.

**Stats** (in the menu, and a button on the card at the end of a round), with a tab for each part:
- **Overview:** rounds, scoring average (per 18 holes), the **handicap index** with a little trend line, best rounds on each course and tee, birdies, eagles and holes in one.
- **Long game:** average and longest drive, fairways hit with a picture of the misses left and right, greens in regulation, and the average carry of each club from your full swings.
- **Short game:** putts per round and per green in regulation, one-putts and three-putts, putts holed by distance (0-1, 1-2, 2-4, 4-8 and 8+ m), up and downs and sand saves.
- **Scoring:** the average on par 3s, 4s and 5s, and how often you make an eagle, birdie, par, bogey or worse.
- **Rounds:** every round with its date and a mini scorecard; click one for its card and its shots.
- **Head-to-head:** your record against each friend in every format (stroke play by the score, match play and Tour by the result).
- **Tour** (in the TV look): your Tour Match Play record (won, lost, halved, win %), titles as trophies, current and best winning streak, the average and biggest winning margin, matches that went the distance, the sudden-death record, comebacks from 2 or more down, matches lost from a lead, holes won %, putts conceded to you and putts holed to win or halve a hole, the closing holes (16-18); how you play in Tour matches (scoring, fairways, greens, putts, up and downs, birdies per match, driving); a record per course; head-to-head against each friend (W-L-H, holes won, the last 5 results as badges, the biggest win each way, the average score per 18); a big **rivalry** card for the friend you've played most ("Ethan 7 – 4 Reed"); and the **FF Tour Order of Merit**: win 3 points, halve 1, and 1 more for a win by 5 & 4 or more, ranked by points then win %, with ▲▼ since the last match.

The **trophy cabinet** is a tab in the Locker room: a small trophy for every Tour title, with the course, the date and who you beat. On TV, the opening shows each player's Tour record and the commentators use the numbers ("Reed has won the last 3 meetings", "Ethan's never lost a match that went to sudden death"); the lower third in replays shows "Tour record 12-5 · Order of Merit No. 1". Online, each player's Tour summary comes from their own computer when they join, and the head-to-head line is the host's, so every screen shows the same numbers.

**The handicap** (simplified, in the spirit of the World Handicap System):
- Every course and tee has a **course rating** (what a scratch golfer is expected to shoot) and a **slope** (55-155, 113 is average), stored in `src/course/courses.js`. They come from the robot golfer (`npm run ratings`, a few minutes): a "good" robot (small mistakes) and an "average" robot (bigger ones) play rounds from every tee; the rating is the good robot's average, the slope is 5.381 × (average robot − good robot) as in the real system, both made to rise with the tees (the robot is a little noisy, so a tee that came out easier than the one in front is pooled with it) and the slope kept between 55 and 155. Kumsal Pines is the hardest: 82.4 / 155 from the championship tees, against Le Plateau's 76.0 / 144. The Short Nine has its own nine-hole rating.
- A round's **score differential** is (adjusted gross − course rating) × 113 / slope. The adjusted gross caps each hole at **net double bogey** (par + 2 + any handicap strokes there), or par + 5 before you have a handicap. Two nine-hole rounds make one 18-hole differential.
- The **handicap index** is the average of the best 8 of your last 20 differentials (with fewer, the usual table: 3 rounds, the lowest minus 2; 4, the lowest minus 1; 5, the lowest; 6, the lowest 2 minus 1; and so on). At most 54.0, shown with one decimal, and "—" until 3 rounds.
- **Which rounds count:** finished individual rounds of 9 or 18 holes (stroke play, Stableford, match play, skins and Tour Match Play), not team formats or closest to the pin, and not a round in which a **VOLT** was drunk ("not counted (power-ups)"). Beer is fine.
- The **playing handicap** for a round is index × slope / 113 + (course rating − par), rounded (for nine holes, half the index on the nine's rating). With **Use handicaps: On** in the setup, it gives strokes (see Team formats above), Stableford points are counted net, and with **Options → Show net scores** the scorecard has a Net column.

## Achievements

36 achievements, in six groups, each with its own small icon: **First steps** (Rookie: finish the tutorial; First Round; First Birdie; In Regulation: a par-5 green in regulation; Range Rat: 100 balls on the range), **Scoring** (Eagle, a secret one, Hole-in-One, Break 90 / 80 / 70 over 18 holes, Bogey-Free, Three in a Row), **Skill** (Long Ball: a 280 m drive; Dart Thrower: an approach from over 140 m to within 1 m; Spin Doctor: a ball spinning back 4 m or more; Chip-In; Long Putt: holed from 15 m; Sandy: up and down from a greenside bunker; Fairway Finder: every fairway in a round), **Courses** (Course Collector: a round on every course; Tamed Le Plateau: par or better over nine holes there; Short Nine Ace; Closest Ever: closest to the pin within 30 cm), **With friends** (Team Player: win a scramble; Skins King: 5 skins in a round; Tour Champion; Hat-Trick: three Tour titles; Comeback Kid: win a Tour match after being 3 down; Nerves of Steel: win one in sudden death; Rivalry: 10 rounds against the same friend) and **Just for fun** (three secret ones, Lucky Bounce: off a tree onto the green, and Charged: 5 charged VOLT shots in a round).

- They count only from real play (your recorded rounds, shots and Tour matches, and the range), never from replays or the tutorial, except Rookie. Each unlocks once per player profile and is saved with it (`ff-ach-v1:<id>`).
- Unlocking shows a gold banner at the top with a chime; online, the others get a small toast ("Ethan unlocked Chip-In").
- **Stats → Achievements** shows them all in a grid: unlocked ones with the date, locked ones greyed with how to get them, the secret ones as "???" until you get them, a counter ("14 / 36") and the item each one unlocks.
- **New Locker room items to earn** (everything that was unlocked before stays unlocked): a gold ball (Hole-in-One), a midnight ball (Long Ball), a pearl ball (a secret), a gold shot trail (Eagle), a gold crest cap logo (Break 90), a gold bag (Break 80), tour-stripe bags (Break 70), a "Champion gold" club finish (Long Putt), a gold cart (Range Rat) and the champion's blazer (Tour Champion). Locked ones show a 🔒 and say which achievement earns them.

## The Locker room

Choose your look from **Locker room** on the title screen (or the `Esc` menu during a round, except while it's your turn). In local play, each player has a **Look** button on the setup screen. On the left, a 3D preview of your golfer slowly turns (drag it to turn it yourself); the buttons under it show the driver, 7 iron, wedge, putter, bag, cart and ball up close.

- **Golfer:** shirt (plain, thin stripes, two-tone shoulders), collar, cap and brim colours, a light or dark logo, trousers or a skort, and hair (short, long, ponytail, braid or bun) in eight colours.
- **Clubs:** driver (Classic, Carbon, Persimmon), irons (Muscle Back, Cavity Back, Game Improvement), wedges (match the irons, or a raw Tour Wedge), putter (Classic Blade, Flow Blade, Wing Mallet, Fork Mallet, Half-Moon Mallet), finishes for the woods, irons and putter (chrome, satin, black, copper, gold), paint fill, shaft and grip.
- **Bag:** stand bag, cart bag or tour staff bag, with colours and patterns (band, stripes, two-tone).
  - **Stand bag:** slim and a little flattened, with a padded two-strap harness, a hip pad, and legs that fold out when it's set down (it leans back on them).
  - **Cart bag:** rounder and wider, with lots of zipped pockets, a handle on the side, an umbrella loop, a towel over the top and a flat bottom.
  - **Tour staff bag:** big and glossy, with a tall logo panel down the front, one wide padded strap with FAIRWAY FRIENDS down it, its hood clipped to the side, a towel over the top, a name plate low on the front and little metal feet.
  - **Every bag** has the shape of a tour bag: a thick padded cuff in your trim colour with dividers, a body that tapers down to a dark moulded base. It has sewn-on pockets with zips (a ball pocket and a long clothing pocket), trim in your colours, the Fairway Friends logo, and your name stitched on the side (on the name plate of a staff bag).
  - **The clubs inside** are your own 14 (the bag settings): woods at the back with tall sock head covers shaped like wood heads (with a band and a tag), irons in the middle, wedges and the putter at the front, the putter in a cover shaped like your putter (blade or mallet). Other players' bags carry a standard set.
  - **The name and logo** are curved patches that follow the bag's oval body a few millimetres outside it (and outside the pattern bands), drawn after the bag so they never flicker into the fabric, and placed where no pocket, strap, handle or towel crosses them: the logo on the front above the ball pocket, the name on the side halfway up (below the line on a two-tone bag), and on a staff bag a plate low on the front side.
  - **On a cart:** every cart has a bag rack behind the rear wheels: a black tray about 28 cm off the ground with a raised lip, held by two arms, and a padded rest above the rear body. Two bags stand side by side on the tray (the driver's on the left seen from behind, the passenger's on the right; one bag alone stands in the middle), each with a black strap round it halfway up, leaning about 12° forward against the rest with the pockets facing back and the clubs and head covers sticking up. The rack is part of the cart's one merged mesh; the bags keep their own close-up and far-away versions.
  - **Where it goes:** on the rack of your cart, carried on your caddy's back with its own straps against them, or set down beside them.
  - **Detail:** close up a bag is about 2,000-2,350 triangles with the clubs; beyond 15 m it switches to a simple version of about 200-270.
- **Cart:** body, roof, seats, wheels, and a number plate (up to 8 characters).
- **Ball:** white, yellow, orange, pink, green, blue, matte red or panda, a size (regulation up to a beach ball, the physics always uses a regulation ball), an optional alignment line, and the colour of your shot trail. The marker over your ball and your dot on the map stay in your player colour.

Everything is free, almost all of it unlocked from the start (a few items are earned with achievements, see above), and **looks only**: every club model plays exactly the same. **Save** keeps your look in this browser; online, everyone sees it (and anything unknown is replaced with the default). The cap, shirt, bags, carts and clubhouse carry our own Fairway Friends logo; there are no real brands anywhere.

## Playing online with friends

1. On the title screen choose **Play online**, then **Host a game**. Pick the round (holes, tees, scoring and so on) and press **Create game**.
2. You get a link, like `https://<your-user>.github.io/WebLocalGolfgame/#join=K7QXP`. Press **Copy link** and send it to up to five friends (6 players in all). They can also choose **Play online**, then **Join with a code**, and type the five letters.
3. Your friends open the link, type their name and pick a colour, and appear in your lobby.
4. Press **Tee off**.

During the round:
- **Turns:** only the hitting is turn-based. You always control your own golfer: while someone else is hitting you can walk, run, drive your cart to your ball, use the rangefinder or check the scorecard. `F` at your ball just says who you're waiting for. When your turn comes, a **Your turn** banner and a chime tell you.
- **Watching:** press `Y`, or click the hitter's name in the players panel, to watch them; `Y` again comes back to your golfer. With **Watch other players' shots** on (in Options; on by default), the camera follows their ball until it stops, then comes back to you by itself.
- **Leaving:** **Leave game** is in the `Esc` menu and on the scorecard. A guest who leaves picks up on the remaining holes, and the host can end the game for everyone. Afterwards **Play online** can host or join a new game straight away, without reloading the page. At the end of a round the host can **Play again with the same players**. Online rounds aren't saved for **Resume round**, which is only for rounds on one computer.
- **Name tags and emotes:** names float over every player. Hold `B` for the emote wheel (pick with the mouse, let go), or press `1` to `8`: 👋 wave, 👍 thumbs up, 👏 clap (with clapping sounds), 🖕 middle finger, 😂 laugh, 🙌 celebrate, 🤦 facepalm, 🍺 cheers. The golfer acts each one out, and everyone sees it. A birdie or better celebrates by itself, water or out of bounds gets a facepalm. The middle finger can be switched off with **Cheeky emotes** in Options (online, the host's setting counts).
- **Jumping:** `Space` while walking makes a small hop.
- **Beer (a joke, harmless):** press `K` next to your cart's cooler or the beer cart to grab a can of Fairway Lager. The beer cart potters along the cart path and stops for you when you walk or drive towards it (the driver waves and beeps); press `J` to call it and it drives to the point of the path nearest you (off the path for the last 15 m if it's fairway or rough), shown on the map with "on its way (about 25 s)" in the HUD. It waits until everyone near it has a drink, and never moves in front of someone at address. Online, the host drives it, so it's in the same place on every screen. **Hold `K`** to drink (about 3 seconds a can), press `K` again to toss the empty, or press **`L` to drop** the can at any time, full, half-full or empty (it spills a little foam, rolls and is gone; online the others see it too). The buzz counts only what you actually drank, so the count goes in halves (🍺 2½). Two beers do nothing but the odd hiccup. From three, the screen gets a warm yellow-brown haze, a gentle wobble, the walk wanders, the cart pulls to one side and the swing sways a little; at four there's double vision. It wears off at about one beer every 3 minutes. The HUD shows your count and a Buzz meter, and online everyone sees a 🍺 count by your name. **Drunk screen effects** in Options can be On, Subtle or Off (Off keeps the tint but drops all wobble). The host can switch **Beer on the course** off in the round setup.
- **VOLT energy drink (a power-up):** press and **hold `I`** at the cooler or the beer cart: it grabs a can and, still held after 0.4 s, starts drinking (about 2 seconds). You hold one can at a time. A VOLT counts as soon as it's grabbed, so dropping it doesn't give you another (online the host says yes first). The host picks how many in the round setup under **VOLT energy drinks**: Off, 1, 2 (the default) or 3 per round, or Unlimited; the HUD shows ⚡ and how many are left (⚡ ∞ when unlimited), and the end-of-round screen says which it was. Once the can is finished you're **charged** for your next 3 full shots with the driver to the 9 iron: about 7% more carry, but the hands get a little jittery (slightly more random error). Wedges, chips and putts aren't affected and don't use up a charge. Charged golfers have blue sparks round their hands, the HUD counts the shots down, and the scorecard shows ⚡ on every hole where a player used one. A VOLT also halves the drunk wobble while it lasts. Finishing one while already charged sets you back to 3 charged shots (it never adds up).
- **Cart knockdowns:** drive into another golfer faster than about 12 km/h and they go flying as a ragdoll, then get back up a few seconds later ("Reed ran over Ethan!"). Golfers at their ball are never knocked over, just bumped. The round-end screen counts pedestrians hit. Switch it off with **Cart knockdowns** in Options (online, the host's setting counts).
- **The host:** the host's computer keeps the score and applies the rules, so everyone sees the same result. It moves the game on by the clock, not by its own animations, so the round carries on even when the host switches to another window (the others see a small "Host is away" note).
- **6 players:** up to 6 online, each in their own colour (white, yellow, red, blue, orange, purple). On one computer it's still up to 4.
- **Carts are shared:** there's one cart for every two players (at least 2), and anyone can drive any free cart. Press `E` by a cart: you take the driver's seat if it's free, otherwise the passenger seat, otherwise it says **Cart full**. `E` gets out; as a passenger, **hold `E`** to slide over into an empty driver's seat. Your bag goes onto whichever cart you get into and stays there when you walk off; `C` calls the cart with your bag. The map shows each cart with dots for the bags on it. Online, the host decides if two people grab the same seat at once.
- **Nobody is rushed:** there's no time limit on any shot. At the end of a hole everyone presses **Next hole**, and the next hole starts 3 seconds after the last one does. Players who've lost their connection, or whose game has been in the background for over a minute, are shown as away and don't hold anyone up. The host has **Start next hole now** for when someone has wandered off, and can turn on **Auto next hole** (after 60 or 120 seconds) in the round setup.
- **Lost connection:** if a friend's connection drops, their golfer fades out with "reconnecting..." over it, and their turn is skipped until they're back. If they refresh the page, or open the same link again, they go straight back into the round with their scores. After 5 minutes away they count as left. If the host's connection drops, the others' games keep trying to reconnect, then show **Waiting for the host to come back**.
- **Host refreshed or closed the page:** open the game again and the title screen offers **Resume hosting game ABCDE**. Everyone's games find the host again by themselves.
- **Fix game:** a safety net in the host's `Esc` menu that sends the game to everyone again. It shouldn't be needed.
- **Watching (`Y`):** follows the player who's hitting: from behind as they walk or drive, from behind and to the side at their ball, then their ball in the air like your own shots. `Y` again (or your turn) brings you back.
- **Rangefinder (`V`):** any time, walking, waiting, at your ball, in the cart (it stops the cart), except while swinging. It reads from where you stand, locks onto the flag, and shows uphill or downhill. Others see you holding it up to your eye.
- **Hole map:** scroll over the map to zoom in (up to 6x), drag to move, **Reset** for the whole hole. Hover for the distance from your ball and on to the pin; click to aim there. **`N`** opens a big map; `N` or `Esc` closes it. Zoomed in on the green, it shows the green-reading balls too.
- **For bug reports:** `F9` shows the network panel (who's host, the state number, whose turn, ping, the last messages) and `F8` shows performance (frame rate, draw calls, and time spent in physics, network, updates and drawing).
- **Graphics: Auto** (the default) lowers the detail step by step when the frame rate stays under 50, and raises it again above 58. Shadows follow the camera over about 120 m (off on Low).

**How it connects:** online play uses [PeerJS](https://peerjs.com) (MIT licence, included in `lib/peerjs/`). The browsers connect directly to each other, and the free public PeerJS service is only used to introduce them. A few things to know:
- **It needs the published site.** Use the GitHub Pages version (or `python -m http.server`), not a claude.ai artifact preview.
- **Strict networks:** on some strict networks, such as some offices and schools, a direct connection isn't allowed. The usual fix is to add a free TURN relay server.
- **Your own server:** you can point the game at your own PeerJS server by adding `?peer=yourhost:port` to the page address. Everyone has to use the same address; the join link keeps it automatically.

## Project layout

```
index.html              page, HUD markup, import map for three.js
src/style.css           HUD and menu styles
src/main.js             starts the game, the shared shot engine (aim, address, swing, flight) and the range
src/physics.js          ball flight (thinner air up a mountain too), bounce, roll, cup, trees, clubs (no rendering code; tested in Node)
src/range.js            driving range layout, height and surface functions
src/golfer.js           low-poly golfer, clubs and the swing pose
src/swing.js            mouse swing: live club with pointer lock, practice swings, click-to-swing
src/camera.js           camera modes: behind, address zoom, ball flight, landing, overview
src/ui.js               HUD, carry card, swing meters, bag, dispersion map, menus
src/audio.js            synthesised sounds
src/settings.js         saved options
src/tutorial.js         the tutorial's steps and checks, quick basics cards, beginner tips (no screen code; tests/tutorial.test.mjs)
src/tutorialUI.js       the coach box, the rings and the end screen
src/profiles.js         the players on this computer and their saved stats, the Tour matches, export and import
src/stats.js            career stats from rounds and shots (tests/stats.test.mjs)
src/statsUI.js          the Stats screen (and its Achievements tab) and the Players screen
src/achievements.js     the achievements, their checks, the unlocks per profile and their icons (tests/achievements.test.mjs)
src/handicap.js         handicap maths: playing handicap, strokes by stroke index, team allowances, differentials, the index (tests/teams.test.mjs)
src/units.js, bag.js    yards/metres, and the 14-club bag
src/course/holes.js     the 18 holes as data (layout, par, stroke index, hazards)
src/course/courses.js   the list of courses (id, name, holes, par, tee names, theme, altitude) and the small course map
src/course/shortNine.js the Short Nine: nine par 3s as data
src/course/plateau.js   Le Plateau, the alpine course: 18 holes in their own terms (doglegs, hazards by distance, green shapes), built into hole data
src/course/ctp.js       closest to the pin: measuring balls, the leaderboard, the standings, the records (pure, tested)
src/course/ctpPlay.js   closest to the pin on screen: the sign and balls, results, leaderboards, the ace celebration
src/course/hole.js      turns a hole into heights, surfaces, trees, water, tees, pins and cart paths
src/course/rules.js     scoring (stroke, Stableford, match), order of play, gimmes, penalty drops
src/course/collide.js   golfers, carts and tree trunks bumping into each other (ground plane only)
src/course/roundState.js the rules of a round as state: whose turn, every ball, the phase (the host owns it)
src/course/play.js      a round: builds the round's shared state, wires the parts below together, the frame and camera
src/course/players.js   the golfers, whose turn it is, who controls whom      (the parts of a round,
src/course/turns.js     starting a round, holes, the flyover, showing the state  each moved out of play.js
src/course/shots.js     a shot being struck and finishing, the end of a hole    and installed by it)
src/course/replays.js   shot replays: keeping the shots, P, automatic replays, the Replay buttons, filming them
src/replay.js           shot replays without pictures: the cameras, the timing from the path, great shots (tested)
src/course/courseNet.js online: hosting, joining, the messages, presence
src/course/cartsFrame.js walking, the carts and fast travel
src/course/drinks.js, emotes.js  the beer, the beer cart and VOLT; the emotes
src/course/tourFrame.js Tour Match Play each frame: crowd, caddies, the TV, the ceremony
src/course/hud.js, input.js  the HUD and hole map; the keys and the mouse
src/course/playShared.js constants the parts share (save keys, walking speeds, emotes)
src/course/showState.js what the screen shows after a shot: the result held back until the ball stops
src/course/beerCart.js  the beer cart's brain: pottering, stopping for players, calls, waiting (the host runs it)
src/course/cartDrive.js how a cart moves, and the self-driving: looking ahead, three-point turns, getting unstuck
src/course/h2h.js       Tour Match Play: each pair's head-to-head record (in this browser)
src/course/gallery.js   Tour Match Play: where the crowd, ropes, grandstands, staff, boards, booth and towers go
src/course/makeRoom.js  Tour Match Play: the gallery making room (the ring and lane, stepping aside, "Fore!", free-drop structures)
src/course/caddy.js     Tour Match Play: what your caddy says, from simulated shots (club, swing %, aim, lay-ups, putts in cups)
src/course/caddySpot.js Tour Match Play: where a caddy stands (at address, on the tee, on the green, out of the line)
src/course/commentary.js Tour Match Play: the commentary lines and who says them
src/course/teams.js     team formats and skins: the scramble pick and placement, minimum drives, alternate-shot turns, team scores, team match play (tests/teams.test.mjs)
src/course/statsRec.js  records each player's shots, holes and rounds, and the Tour matches
src/course/tourStats.js the Tour record, head-to-head, Order of Merit and TV lines (tests/tourStats.test.mjs)
src/course/kumsal.js    Kumsal Pines, the coast course (tests/kumsal.test.mjs)
src/course/coastLife.js the coast's drink huts and grounds staff
src/render/coastalProps.js the coast's sea, beach, pier, hotels, mountains, lily pads and ducks
src/course/teamPlay.js  teams on the screen: the scramble pick panel, the team line, picking up, team colours
src/course/tvTheme.js   the TV colours and the contrast check (tests/tvTheme.test.mjs)
src/course/tv.js        Tour Match Play: the TV graphics (commentary box, opening captions, winner's graphic) and the voice
src/course/tvGraphics.js Tour Match Play: the FF TV score bug, lower third, hole card, tracer numbers, replay wipe
src/course/tvStats.js   the lower third's stats and the tracer's live numbers (pure, tested)
src/render/alpineProps.js the alpine course's scenery: peaks, valley and lake, cable car, chalets, chapel, cows, walls, flowers
src/render/tvCrew.js    the TV crew (cameras, boom, reporter's mic, turning tower cameras), cables and TV trucks
src/render/crowd.js     the crowd: every spectator and staff member in one instanced mesh, posed in the shader
src/render/tourScene.js, tourProps.js, tourAtlas.js  the tour's props (boards, tent, booth, towers) and their shared texture
src/render/caddyLook.js, trophy.js  the caddy, and the cup and confetti
src/render/bagModel.js  the golf bags (stand, cart, staff), with the player's clubs, close-up and far-away versions
src/render/ctpMarkers.js closest to the pin: the sign on a stake and the players' balls on the green
src/render/commentators.js the two commentators at the booth's desk (baked into a few rigid pieces, lightly animated)
src/course/volt.js      VOLT energy drinks: the per-round setting, grabbing, finishing, charged shots
src/course/ui.js        setup screen, scorecard, hole map, players panel
src/shortGame.js        the range's short-game area: walking, dropping balls, picking holes
src/clubView.js         club inspection page, open index.html?clubview
src/cosmetics.js        every look: clothes, club heads, shafts, grips, bags, carts
src/net/net.js          online connection (PeerJS): host, join, reconnect, a game channel and a fast presence channel
src/net/lobby.js        online screens: host a game, the link, joining, the lobby
src/render/greenRead.js green reading: the rolling balls with tails (shared by the course and the range)
src/render/*.js         sky, terrain shader, grass, trees, range props, ball-picker, holes, golf cart, water, ball and tracer, aim lines
lib/three/              three.js r187 and the addons used (vendored, not loaded from a CDN)
lib/peerjs/             PeerJS 1.5.5 for online play (MIT)
tests/smoke/            (npm run smoke) the browser smoke test
tests/slow/             (npm run test:slow) the slow tests: the robot golfer's course difficulty test
tests/lib/              the robot golfer (robot.mjs, with robotWorker.mjs to run rounds side by side), the course ratings (ratings.mjs, npm run ratings) and a small PNG writer
tests/out/              pictures and reports the tests save (not kept in git)
tests/                  (npm test) physics, rules, swing, collision, beer cart, VOLT, self-driving cart, match play, tutorial and team tests
prototype/              the original single-file prototype
```

## Notes

- **Online play** uses PeerJS (peer to peer). It doesn't connect on some strict networks, such as some offices and schools; the fix would be a free TURN server or a small relay (Cloudflare Workers or PartyKit). Online play needs the GitHub Pages version, because it won't work inside a claude.ai artifact preview, which blocks WebRTC.
- The physics returns each shot as a list of sampled points plus events, which is what online play sends to the other players.
- three.js r18x removed `PCFSoftShadowMap`, so the game uses `PCFShadowMap` with a blur radius, which gives the same soft edges.
