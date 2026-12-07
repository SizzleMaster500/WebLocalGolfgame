# WebLocalGolfgame

Just a free local web golf game for me and my friends.

This is "Fairway Friends" (golf game v2): a browser golf game built with three.js. It's plain ES modules with no build step, so it runs straight from GitHub Pages.

**Status:** phases 1 and 2 of the brief are done, and so is Part A of the phase 3 brief (`PHASE_3_BRIEF.md`): range fixes. You swing only from the address view, the mouse moves the club as soon as you're at the ball, there are practice swings, the ball-picker has a driver, and distances default to metres outside the US. The 18-hole course (Part B) comes next. The original 6-hole prototype is still playable in `prototype/index.html`.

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

## Run the physics tests

You need Node.js 18 or newer (from nodejs.org). In this folder, run:
```
node --test tests/physics.test.mjs
```
The tests check every club's carry, roll on flat ground, rough and sand penalties, hooks and slices, wind, putt distance, holing a putt (plus lip-outs and misses), the break on a sloping green, water, trees, and that the same random seed always gives the same shot.

## Put it on GitHub Pages

The code lives at https://github.com/SizzleMaster500/WebLocalGolfgame.

1. On GitHub, open the repository's **Settings > Pages**.
2. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, then click **Save**.
3. After a minute or so the game is live at https://sizzlemaster500.github.io/WebLocalGolfgame/. Every new push to `main` updates it automatically.

Nothing needs building. Every file, including three.js in `lib/`, is served as it is.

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
| Overview (from behind the golfer) | `V` |
| Fast-forward the ball | `Space` |
| Follow the ball on/off | `T` |
| Metres / yards | `U`, or the **m / yd** button top right |
| Mute / Options / Menu | `M` / `O` / `Esc` |

Every range shot is hit from your mat. Distances are in metres unless your browser is set to US English; the quick **m / yd** button switches everything (boards, carry card, bag, wind, shot map).

In **Options** you can also set your name and shirt colour, play left-handed (which mirrors the swing and the golfer), switch to the old vertical swing (pull down, push up), set the graphics quality (low, medium or high), and pick which 14 clubs go in your bag. All 15 clubs are available; the default bag leaves out the 3 Iron.

## Project layout

```
index.html              page, HUD markup, import map for three.js
src/style.css           HUD and menu styles
src/main.js             starts the game and runs the driving range
src/physics.js          ball flight, bounce, roll, cup, trees, clubs (no rendering code; tested in Node)
src/range.js            driving range layout, height and surface functions
src/golfer.js           low-poly golfer, clubs and the swing pose
src/swing.js            mouse swing: live club with pointer lock, practice swings, click-to-swing
src/camera.js           camera modes: behind, address zoom, ball flight, landing, overview
src/ui.js               HUD, carry card, swing meters, bag, dispersion map, menus
src/audio.js            synthesised sounds
src/settings.js         saved options
src/units.js, bag.js    yards/metres, and the 14-club bag
src/render/*.js         sky, terrain shader, grass, trees, range props, ball-picker, ball and tracer, aim lines
lib/three/              three.js r187 and the addons used (vendored, not loaded from a CDN)
tests/                  physics tests
prototype/              the original single-file prototype
```

## Notes for later phases

- **Online play** (phase 6) will use PeerJS. Peer-to-peer doesn't connect on some strict networks, such as some offices and schools. The later fix is a free TURN server or a small relay (Cloudflare Workers or PartyKit). Online play needs the GitHub Pages version, because it won't work inside a claude.ai artifact preview, which blocks WebRTC.
- The physics already returns each shot as a list of sampled points plus events, which is the format online play will send to the other players.
- three.js r18x removed `PCFSoftShadowMap`, so the game uses `PCFShadowMap` with a blur radius, which gives the same soft edges.
