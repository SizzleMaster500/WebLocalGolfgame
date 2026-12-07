# WebLocalGolfgame

Just a free local web golf game for me and my friends.

This is "Fairway Friends" (golf game v2): a browser golf game built with three.js. It's plain ES modules with no build step, so it runs straight from GitHub Pages.

**Status: phases 1 and 2 of the brief are done.** The driving range is playable, with the full visual style, the golfer, the address view, the horizontal swing, the full bag and the carry card. The 18-hole course comes next, in phase 3. The original 6-hole prototype is still playable in `prototype/index.html`.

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

| Action | Control |
|---|---|
| Swing (right-handed) | Hold the left mouse button and drag **right** for the backswing (further means more power), then drag back **left**. The ball is struck when the mouse crosses the start point. |
| Accuracy | Keep the mouse level on the way through. Drifting **up** hooks or pulls the ball; drifting **down** slices or pushes it. |
| Tempo | A smooth downswing, a bit quicker than the backswing, gives a small bonus. A very fast snatch adds a little error. Going past 100% (overswing) adds random error. |
| Cancel a swing | Let go of the button before you swing through |
| Aim | `←` `→` (hold `Shift` for fine aim) |
| Club | `↑` `↓`, `Shift` + mouse wheel, or click a club in the bag panel |
| Zoom to the club head | mouse wheel or `Z` |
| Overview | `V` |
| Fast-forward the ball | `Space` |
| Follow the ball on/off | `T` |
| Next ball on your mat | `F` |
| Drop a ball where the last shot finished (to chip or putt) | `R` |
| Mute / Options / Menu | `M` / `O` / `Esc` |

In **Options** you can set your name and shirt colour, play left-handed (which mirrors the swing and the golfer), switch to the old vertical swing (pull down, push up), choose yards or metres, set the graphics quality (low, medium or high), and pick which 14 clubs go in your bag. All 15 clubs are available; the default bag leaves out the 3 Iron.

## Project layout

```
index.html              page, HUD markup, import map for three.js
src/style.css           HUD and menu styles
src/main.js             starts the game and runs the driving range
src/physics.js          ball flight, bounce, roll, cup, trees, clubs (no rendering code; tested in Node)
src/range.js            driving range layout, height and surface functions
src/golfer.js           low-poly golfer, clubs and the swing pose
src/swing.js            mouse swing input (horizontal, vertical, left-handed)
src/camera.js           camera modes: behind, address zoom, ball flight, landing, overview
src/ui.js               HUD, carry card, swing meters, bag, dispersion map, menus
src/audio.js            synthesised sounds
src/settings.js         saved options
src/units.js, bag.js    yards/metres, and the 14-club bag
src/render/*.js         sky, terrain shader, grass, trees, range props, ball and tracer, aim lines
lib/three/              three.js r187 and the addons used (vendored, not loaded from a CDN)
tests/                  physics tests
prototype/              the original single-file prototype
```

## Notes for later phases

- **Online play** (phase 6) will use PeerJS. Peer-to-peer doesn't connect on some strict networks, such as some offices and schools. The later fix is a free TURN server or a small relay (Cloudflare Workers or PartyKit). Online play needs the GitHub Pages version, because it won't work inside a claude.ai artifact preview, which blocks WebRTC.
- The physics already returns each shot as a list of sampled points plus events, which is the format online play will send to the other players.
- three.js r18x removed `PCFSoftShadowMap`, so the game uses `PCFShadowMap` with a blur radius, which gives the same soft edges.
