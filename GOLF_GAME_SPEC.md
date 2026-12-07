# Golf Game v2: brief for Claude Code

## Context

`index.html` is a working prototype of a browser golf game: one HTML file using three.js r128 from a CDN. It works, but it looks very bare. The goal of v2 is to make it look and feel like a real, polished golf game, and to keep everything that already works.

The owner codes in Python and doesn't write JavaScript. Write all the code yourself, keep the project simple to run, and explain anything they need to do (deploying, for example) in plain steps.

**Keep from the prototype.** The physics and game logic are tuned and tested, so keep them unless this brief says otherwise:
- Ball flight: drag, lift, spin decay, sidespin curve and wind. Each club's launch speed is calibrated at startup so a full shot carries the target distance.
- Bounce and roll that depend on the surface: tee, fairway, green, rough, sand, water, out of bounds.
- Slopes on the green, catching the ball in the cup, and lip-outs.
- Tree canopies and trunks that the ball can hit.
- Rules: honours on the tee, then the player furthest from the hole plays. Water costs a penalty stroke and a drop. Out of bounds is stroke and distance. Optional gimme inside 1 m. A hole stops at 10 strokes.
- Local pass-the-mouse play for 1–4 players, with a "your turn" screen between players.
- HUD: wind arrow relative to the camera, club box, lie, distance to the pin, green slope readout, a minimap you can click to aim, a scorecard, and Space to fast-forward a shot.

## Look and feel target

The owner has played a commercial browser golf game and wants the **same kind of experience**, built from scratch for himself and his friends. Use it only as a reference for mood and genre. Write all code yourself, use only our own or CC0 assets, and don't copy that game's name, logo, character design, UI layout or text.

The experience we want:
- **Stylised low-poly world that still feels lush.** Faceted pine and broadleaf trees in several greens with a few autumn-orange ones. Layered blue-grey hills and mountains in the distance. Soft puffy clouds, a bright sun with bloom, light haze/fog towards the horizon, and long soft tree shadows across the grass.
- **Dense grass is the main thing that stops it looking bare.** The rough is thick instanced blades with some dry, tan ones mixed in, moving in the wind. The fairway is short and mown, with clear light/dark stripes and a crisp edge where it meets the rough. Scatter rocks, bushes and fallen leaves along the tree lines.
- **A chunky, friendly golfer** with a cap, polo shirt, trousers and white shoes, seen from behind in third person. Each player has their own shirt colour.
- **Walk or ride:** between shots you can walk to the ball, or drive a simple golf cart (with a bag on the back) and then auto-walk the last bit to the ball. A "Teleport to ball" key skips this for anyone who wants it quick.
- **Address view:** a top-down close-up of the ball and club head. It shows a dashed aim line ahead, the planned swing path behind the ball, a bar along the bottom labelled BACKSWING / DOWNSWING, and a tracer line from the club head as it moves.
- **Shot feedback:** a large card at the top centre showing the carry (big number), the peak height, and the total distance once the ball stops. The shot tracer stays drawn in the sky for a few seconds, coloured differently for each player.
- **Small control hints at the bottom** of the screen showing a key and what it does (e.g. `Space` Follow the ball, `F` Next ball, `R` Drop a ball).
- **Units:** yards or metres, switchable in settings.

## Driving range mode (build before the course)

A free practice area that also makes a good first milestone:
- A row of practice bays (artificial turf mats with tee markings), separated by low wooden dividers, each with a bay number sign.
- Target greens with coloured flags, and distance boards at 60, 100, 140, 180, 220 and 260 yards (or the metre equivalents). Tall net poles along the sides and a ball-picker cart driving around the range.
- **Unlimited balls**: `R` drops a ball, `F` gets the next one. Any club can be used. Every shot shows the carry card, and the last 10 shots are shown as a dispersion pattern on a small top-down map.
- Online, friends appear in the neighbouring bays.

## Project setup

- Plain ES modules with **no build step**, so it can go straight onto GitHub Pages.
- Pin **three.js** to a current version and vendor it in the repo under `/lib`, along with the addons you use (GLTFLoader, Sky, Water). Don't rely on a CDN at runtime.
- Suggested files: `index.html`, `src/main.js`, `src/physics.js`, `src/course.js` (hole data), `src/terrain.js`, `src/render/*.js`, `src/golfer.js`, `src/ui.js`, `src/audio.js`, `src/net.js`, `assets/`.
- Keep `physics.js` free of rendering code so it can be tested in Node. Add `tests/physics.test.mjs` to check carry distances for each club, roll on flat ground, putt distance and holing a putt.
- Any 3D models, textures or sounds must be **CC0** (Kenney, Quaternius, Poly Haven, ambientCG). Credit them in `CREDITS.md`. Generating things procedurally is fine as well.

## 1. Course: 9 or 18 holes

- 18 hand-designed holes, par 72: front nine 36, back nine 36. Use the usual mix of four par 3s, ten par 4s and four par 5s.
- In the setup screen, offer **Front 9, Back 9, or Full 18**.
- Give each hole a name, a par, tee positions, a fairway path, green shape and slope, a hole position, bunkers, water, trees and out-of-bounds lines. Keep it as data in `course.js`, the same way the prototype does.
- Vary the holes: doglegs both ways, carries over water, a creek crossing, an island or peninsula green, a short drivable par 4, uphill and downhill holes, fairway bunkers placed where a drive lands, and two-tier greens.
- Greens shouldn't be plain circles. Use blob or kidney shapes with a fringe around them, and give each green two or three possible hole positions, one picked at random each round.
- Use a different random seed for each hole's terrain, and make it hillier than the prototype. Add mounding along the edges of fairways.

## 2. Visuals: no longer bare

Aim for a clean, stylised, cartoon-ish look, not photorealism. It must run smoothly on a normal laptop.

- **Lighting:** sky with a sun (the three.js `Sky` addon), a directional sun with **soft shadows** (PCFSoft, with the shadow camera following the action), hemisphere fill light, and gentle tone mapping (ACES).
- **Terrain texturing:** replace flat vertex colours with a splat or blend shader that mixes tiling textures by surface type: fairway, rough, fringe, green, sand, dirt. Add mowing stripes on fairways and greens (a checkerboard on the green), a darker fringe or collar ring around each green, and soft blended edges between surfaces instead of jagged steps. Use a finer terrain mesh close to the play area.
- **Grass:** instanced grass tufts in the rough and along edges, swaying gently in a vertex shader. Use level of detail so far-away grass isn't drawn.
- **Bunkers:** sand texture, a raised lip, and a visible depression.
- **Water:** animated surface (`Water` addon or a simple normal-map shader) with reflections and a shoreline.
- **Trees and scenery:** two or three tree types (pine, oak, birch) drawn instanced, with some variation and shadows. Add bushes, rocks, flower beds near tees, a distant tree line or hills, and clouds.
- **Hole furniture:** tee box with coloured markers, a flagstick whose flag waves in the wind (it shows wind direction), a visible cup with a white rim, white out-of-bounds stakes, red or yellow hazard stakes by the water, and a 150 m marker post on par 4s and 5s.
- **Ball:** a dimpled-looking white ball with a shadow, a shot tracer line with a fading tail, and a small dust or sand puff on landing (a splash in water).
- **Putting:** optional slope grid on the green (toggle with `G`), drawn as a grid of moving dots or arrows showing which way the ground falls.

## 3. Golfer character and camera

- A low-poly golfer **standing at address over the ball**: a CC0 rigged character (e.g. Quaternius) or one built from primitives. Each player gets a clothing colour matching their ball colour.
- The golfer holds the selected club, and the club model changes with the selection (driver head, iron, wedge, putter). They stand further from the ball with long clubs and closer with short ones.
- **The swing animation follows the mouse live.** The backswing rotates the shoulders and club according to how far the mouse is pulled back, and the downswing plays as the mouse goes through, ending in a follow-through pose. Putting uses a small pendulum motion.
- Camera modes:
  - **Behind the golfer** (default): third-person view looking down the target line.
  - **Address zoom** (mouse wheel or `Z`): zooms smoothly down to a close-up of the club head behind the ball. Zoom back out the same way.
  - **Ball flight:** follows the ball; switches to a camera near where the ball will land once the ball comes down.
  - **Overview** (`V`): from above, showing the hole between the ball and the pin.
  - **Hole flyover** at the start of each hole: tee to green in about 4 seconds, skipped with a click.
- Fade out trees that sit between the camera and the golfer.

## 4. Swing: horizontal, right to left

The swing becomes horizontal and works like a pendulum, matching how the golfer is seen from behind.

- **Backswing:** hold the left mouse button and drag **right**. Distance dragged sets the power, and the meter fills.
- **Downswing:** drag back **left**, through the start point. The ball is struck when the mouse crosses the start point.
- **Accuracy:** vertical drift during the downswing sets the face angle and curve. Drifting up causes a hook or pull, drifting down a slice or push. Show this on a horizontal meter with a centre zone and a dot that follows the mouse path.
- **Tempo:** a downswing much faster than the backswing adds a little error, and a smooth tempo gives a small bonus. Keep this subtle.
- **Overswing:** going past 100% adds random error (keep the prototype's behaviour).
- Releasing the button mid-swing cancels it.
- Add a setting for **left-handed players**, which mirrors the directions and the golfer, and keep the old **vertical** swing (pull down, push up) as an option.
- **Putting:** the same gesture, but power maps to roll distance on a flat green, with 100% being about 30 m as in the prototype. While putting, show a short preview of the putt line that ignores slope.

## 5. Clubs: a full 14-club bag

Driver, 3 Wood, 5 Wood, 7 Wood, 3 Iron, 4 Iron, 5 Iron, 6 Iron, 7 Iron, 8 Iron, 9 Iron, PW, SW, LW, Putter. That's 15 clubs, one more than the 14 the rules allow, so make a 14-club bag and let players pick which clubs to carry (for example, the 7 Wood or the 3 Iron). The default bag leaves out the 3 Iron.

Starting carries in metres, then recalibrate: Driver 230, 3W 210, 5W 195, 7W 182, 3i 185, 4i 178, 5i 170, 6i 160, 7i 148, 8i 136, 9i 124, PW 110, SW 85, LW 60. Woods launch higher and curve more; the long irons launch lower and are harder to hit straight, so they get a larger accuracy penalty.

Club selection should keep working as in the prototype: up/down keys and the mouse wheel when the camera isn't zoomed, plus an automatic suggestion based on distance and lie. Add a small **bag panel** showing each club's carry.

## 6. Polish

- **Sound** (WebAudio, synthesised or CC0): the strike, with a different sound for a driver, an iron and a putter; the ball landing on different surfaces; a splash; hitting a tree; the ball dropping in the cup; birdsong ambience; wind that gets louder as the wind gets stronger. Add a mute button.
- **Menus:** a title screen, a player setup screen (names, colours, handedness), a course choice (9 or 18), options (gimmes, wind, swing style, slope grid, sound), and a How to Play page.
- **Hole intro card** (name, par, length) and a result banner after holing out ("Birdie!").
- **Scorecard:** the classic look, with circles for birdies and squares for bogeys, out/in/total columns, and running scores relative to par. Show the end-of-round results with a winner.
- **Shot info** after each shot: carry, total distance, and the surface it finished on.
- **Save in progress:** keep the round in localStorage so a page refresh resumes it, with a "New round" option.
- **Performance:** keep a steady 60 fps on a normal laptop. Provide a quality setting (low/medium/high) that changes shadows, grass density and pixel ratio.
- Works in Chrome, Edge, Firefox and Safari on desktop. On phones it's fine to show only "Best on a computer with a mouse".

## 7. Online play with a link, no accounts

The local pass-the-mouse mode stays. Add an online mode that works like this:

1. The host clicks **Play online**, and the game creates a room code and a link such as `https://<user>.github.io/<repo>/?room=K7QX`.
2. The host sends the link to a friend, by WhatsApp for example. The friend opens it, types a name and joins. There are no accounts, logins or sign-ups.
3. 2–4 players. Each plays on their own computer, and everyone sees every shot.

Implementation:
- Use **PeerJS** (WebRTC, peer to peer), vendored in `/lib`. Its free public broker sets up the connection, and after that the browsers talk directly. No server of our own is needed, so GitHub Pages hosting is enough.
- The **host is in charge** of whose turn it is and of the scores. When it's a player's turn, that player swings on their own computer. Their computer runs the physics and sends the shot inputs plus the resulting path of the ball (sampled points), where it finished, and what happened (holed, water, out of bounds). Everyone else replays that path. This avoids differences between browsers' calculations.
- Show who's connected, a "waiting for host" screen, and re-joining after a refresh (the room code is in the link). If the host leaves, show a clear message.
- Add a chat box (opened with `X`) and an emote/reaction button (`B`) that shows a short animation or icon above your golfer for everyone in the room. Each player sees the others' golfers and carts on the course.
- Known limits, to write in the README: peer-to-peer doesn't connect on some strict networks (some offices and schools). The fix later is a free TURN server or a small relay (Cloudflare Workers / PartyKit). Online play needs the GitHub Pages version; it won't work inside a claude.ai artifact preview, which blocks WebRTC.

## 8. Order of work

Work in phases, and check that the game still plays fully at the end of each one:

1. Restructure into modules, vendor three.js, move the physics into `physics.js` and add its tests.
2. **Driving range** with the full visual style (grass, trees, sky, hills, shadows), the golfer, the address view, the horizontal swing, the full bag and the carry card. This is where the look and the swing feel get right before any holes are built; stop here and let the owner try it.
3. The 18-hole course data and terrain, plus 9/18 selection, reusing the range's visual style.
4. Course details: greens, fringe, bunkers, water, hole furniture, walking/cart, camera modes and the flyover.
5. Sound, menus, scorecard, saving and the quality setting.
6. Online play with PeerJS (range and course), chat and emotes.
7. README with how to run it locally (`python -m http.server`) and how to deploy to GitHub Pages.

## Done when

- A full 18 holes can be played locally by 1–4 players with no console errors.
- Every hole shows textured ground, a properly drawn green with a fringe, a flag that waves, shadows, trees and grass. It shouldn't look like plain shapes.
- The golfer stands at the ball, swings with the mouse, and the camera can zoom down to the club head.
- A right-to-left mouse swing hits the ball, and accuracy works from the vertical drift.
- All 14 chosen clubs plus the putter work, with sensible distances (the physics tests pass).
- Two browsers on different computers can play a round together through a shared link with no accounts.
- The game runs from GitHub Pages with no build step.
