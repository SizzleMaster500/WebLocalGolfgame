# Phase 7: better clubs and clothes, a locker room, shared carts, no rushing

The game works well online now. This phase is mostly about **looks**:
- nicer club models, and different club models to choose from;
- skins for clubs, bags, carts and balls, plus coloured balls;
- a more lifelike cap with the Fairway Friends logo, and a proper polo shirt;
- a **Locker room** screen to choose all of this.

There are also two gameplay changes: **anyone can drive any cart**, and **nobody gets rushed** by the next-hole timer.

Keep the low-poly, friendly style: smoother and more detailed, not realistic. All looks stay data-driven through `src/cosmetics.js` (that's what it was set up for). After each section, check that local and online play work, check performance with 6 players (`F8`), and run `node --test tests/`.

> **No real brands.** The owner's friends asked for putters "like" well-known tour models. Use **generic shapes from golf in general** (a winged high-MOI mallet, a heel-shafted blade, and so on) with **our own names**, and no real brand names, logos, model names or exact copies of a real product's design. The only logo in the game is our own Fairway Friends logo (section 4).

---

## 1. Nobody gets rushed (do this first, it's small)

**How it is now:** there is **no shot clock**, which is right. Keep it that way: never add a time limit for hitting a ball.

The only timer is the move to the next hole: `NEXT_HOLE_WAIT = 20000` in `src/course/roundState.js`, shown as "Next hole in 14 s · waiting for …". The owner doesn't want anyone to feel rushed.

**Change:**
- **No automatic move to the next hole while every connected player is active.** The next hole starts when every **connected, active** player has pressed "Next hole".
- Players who are **disconnected**, or whose **tab has been hidden for over 60 s**, don't hold the group up. Show them as "away" in the list.
- Once everyone active is ready, wait **3 s** (with a short "Next hole…" banner) and go.
- **Host-only button: "Start next hole now"**, for when someone has wandered off.
- Replace the countdown text with **"Waiting for Ann, Ben"**, and no seconds unless the host has turned on an auto-advance.
- Add a host option in the game setup: **"Auto next hole: off (default) / after 60 s / after 120 s"**.
- The heartbeat, the `seq` state and the "away" detection from phase 6 stay as they are. They're there to keep everyone's screen right, not to hurry anyone.
- Update the `roundState` tests: the hole doesn't move on while an active player hasn't pressed "Next hole", it does move on when only away players are left, and the auto setting works.

---

## 2. Any cart, for anyone

**How it is now:** each player owns one cart (`p.cart` in `src/course/play.js`) and can only drive their own; others can only ride as a passenger.

**Change:** carts become **shared vehicles**.
- Carts are a list of their own on the hole (`C.carts`), no longer tied to players. Keep the number from phase 6: one cart per two players, rounded up, and at least 2.
- Each cart has a **driver seat** and a **passenger seat**. Press `E` near **any** cart: take the driver's seat if it's free, otherwise the passenger seat if that's free, otherwise show "Cart full". Press `E` again to get out. As a passenger, **hold `E`** to slide over into the driver's seat if it's empty. (Q and R already have other jobs.)
- **Who controls a cart online:**
  - The computer of whoever is driving moves it and sends its position (as now through presence).
  - When nobody drives it, the cart stays where it was left, and the last driver's computer sends a "parked at" message once.
  - If two players try to take the same driver's seat at the same moment, **the host decides**: ask with `cartClaim { cartId, seat }`, and the host answers with the new seat list in the next `state`. The loser automatically gets the passenger seat if it's free.
- **Bags:** the cart's back has two bag places. A player's bag moves onto the cart they get into (driver or passenger) and stays there when they walk off, until they get into another cart. When they walk, the bag doesn't need to be carried (they take the club). On the map, show each cart with a small icon and the colours of whose bags are on it.
- **Fast travel (`T`)** takes you to your ball on foot. If you were driving, the cart comes with you; if you were a passenger, you get out.
- **The cooler** works from any cart (beer, from phase 5).
- **Cart knockdowns** (phase 5): the driver who hit the golfer counts, whoever's cart it is.
- **Local play** (one computer): same rules. The current player can take any free cart.
- Tests: claiming seats (both free, driver taken, full, two claims at once), and bags moving with players.

---

## 3. Club models: they're on screen most, so they should look good

**How it is now:** `golfer.js` builds clubs from a few spheres and boxes (a sphere for wood heads, boxes for irons and the putter, a 6-sided shaft). From the address view, the club head fills the screen, so this is the most visible model in the game.

**Goal:** good-looking, still low-poly club models, built **once per model and shared** (one geometry and material set per model and skin, reused by every golfer), so they don't cost performance.

Build each head from a **2D outline extruded with bevels** (`THREE.Shape` + `ExtrudeGeometry` with `bevelEnabled`), plus `LatheGeometry` for round parts. Avoid plain boxes and spheres. Use about 300–1,500 triangles per head, and smooth normals except on the edges that should look sharp (face edges, sole lines).

**Parts every club has:**
- **Shaft:** 12 sides, tapering, with small steps on steel shafts (2–3 thin rings). A shiny metal material for steel and a satin one for graphite, with a small coloured band near the grip on graphite.
- **Grip:** 12–16 sides, tapering, with an end cap and a thin coloured stripe or band (from the skin).
- **Hosel or ferrule:** a short black ferrule where the shaft meets the head, and on irons a visible hosel coming out of the heel.

**Heads by type** (positioned so the face sits square behind the ball at address, as now):
- **Driver:** a big, rounded pear shape. A crown with a soft curve and a glossy dark finish; a slightly flat face with **score lines** (a normal map or thin lines) and a visible face edge; a sole with a few raised details. A small **alignment mark** on the crown. About 460 cc in proportion to the ball.
- **Fairway woods (3, 5, 7):** smaller and shallower than the driver, getting smaller from 3 to 7.
- **Irons (4–9):** a proper iron outline: a thin top line, a toe that rounds up, a straight leading edge and a heel running into the hosel. **Score lines** on the face (8–10 thin grooves) and a **cavity** on the back (depending on the model, section 5). The loft gets steeper and the blade taller from 4 to 9 iron.
- **Wedges (PW, SW, LW):** taller and more open, with a wider sole (bounce) and a clearly milled face. Show the loft number small on the toe (canvas texture: 46, 56, 60).
- **Putter:** depends on the model chosen (section 5): a blade or a mallet, each with a **sight line** on the top, a face insert or milled face, and the right neck (plumber's neck, short slant or centre shaft).

**Materials:**
- Use `MeshStandardMaterial` with metalness and roughness, and a small **environment map** made once from the sky (`PMREMGenerator` from the scene's sky), so chrome and steel actually shine.
- Finishes, set by the skin: **chrome** (polished), **satin** (brushed), **black** (dark PVD), **copper/raw**, and **gold**.

**Level of detail:** at address and in the golfer's own hands up close, use the full model. For other golfers more than about 15 m away, use a simple model (the current spheres and boxes are fine there). Clubs in the bag use the simple model.

Check it from the address view (zoomed in on the head with the driver, 7 iron, sand wedge and putter), from behind the golfer, and with 6 golfers on the tee (frame rate shouldn't drop noticeably).

---

## 4. Cap and polo: more lifelike, with our own logo

### The Fairway Friends logo
- Design our **own logo**: a **flag on a green, inside a circle**, with **"FF"** or "FAIRWAY FRIENDS" around it. Keep it to 2–3 colours. Store it as an SVG string in `src/render/logo.js`, and draw it to a canvas texture once at different sizes (64, 128 and 256 px).
- Use it on: the front of the cap, the left chest of the polo, the side of the bags, the front of the carts, the clubhouse sign, the title screen and the browser tab icon (favicon).

### Cap
**How it is now:** a half sphere plus a half disc for the brim.
- **Crown:** a rounded, slightly taller front, made of **6 panels** (a lathe shape with faint seams drawn as darker lines in a texture), a **button** on top, and small stitched **air holes**.
- **Brim:** a **curved brim**, bent like a real one, made from a bent plane or a thin extruded crescent. A slightly darker underside and a stitching line near the edge.
- **Back:** an adjustable strap with a small gap above it.
- The **logo** on the front panel, from the logo texture.
- It should sit on the head properly: slightly down at the front, and the hair showing a little at the back and sides.
- Skins: cap colour, brim colour, logo colour (light or dark logo).

### Polo shirt
**How it is now:** a capsule body with a torus collar, and spheres for shoulders. It looks blocky.
- **Body:** a smoother torso shape, a lathe or a slightly flattened capsule with more segments, a little narrower at the waist. Tuck it into the trousers at the belt (a small fold or line at the belt).
- **Collar:** a real **polo collar**, two flaps folding down, made from bent thin shapes, on a band around the neck, plus a **placket** (a short strip down the front) with **2–3 buttons**.
- **Sleeves:** short sleeves that widen slightly towards a **hem**, with the shoulder seams blending in (no visible ball joints, or balls hidden in the sleeve).
- **Detail:** a fine fabric texture (a light piqué knit made in a small tiling canvas texture), slight shading at the sides, and the **logo** on the left chest.
- Skins: the shirt colour follows the player colour as now, plus an optional **pattern** (plain, thin stripes, two-tone shoulders) and a collar colour.
- **Trousers:** a **belt with a buckle** at the front, a faint crease, and the hems sitting on the new shoes from phase 5.

These must work with **every animation** (swing, walking, emotes, ragdoll, drinking). Check that no shapes poke through each other in the swing and the follow-through. Keep the whole golfer under about 6,000 triangles.

---

## 5. Club models to choose (looks only)

Different **models** for some clubs, with different shapes. **Models are looks only**: every model of a club has exactly the same physics (carry, spin, accuracy), so nobody gets an advantage. Our own names, no brands.

### Putters (5 models)
| Id | Name | Shape |
|---|---|---|
| `blade` | **Classic Blade** | A heel-toe weighted blade with a plumber's neck and a milled face. One sight line. |
| `blade-flow` | **Flow Blade** | A slimmer blade with a short slant neck, a softer curved back and a small sight dot. |
| `wing` | **Wing Mallet** | A high-MOI mallet with two "wings" reaching back from the face, a gap in the middle, a long white sight line, and a little bar or sight line on each wing. |
| `fang` | **Fork Mallet** | A mallet with two prongs reaching back, an open middle, and two parallel lines. |
| `round` | **Half-Moon Mallet** | A rounded half-moon mallet with a single line and a centre-shafted neck. |

### Drivers (3 models)
| Id | Name | Shape |
|---|---|---|
| `classic` | **Classic** | A deep, rounded pear shape with a glossy black crown. |
| `carbon` | **Carbon** | A shallower and more triangular head, with a carbon weave pattern on the crown (texture) and a coloured sole plate. |
| `retro` | **Persimmon** | A small, deep, wooden-look head with a brown wood-grain texture and an insert on the face (a nod to old wooden drivers). |

Fairway woods use the same model as the driver, made smaller.

### Irons (3 models, applied to 4–9 and the wedges)
| Id | Name | Shape |
|---|---|---|
| `blade` | **Muscle Back** | A thin top line, a solid back with a raised "muscle" bar, little offset. |
| `cavity` | **Cavity Back** | Today's look, done properly: a medium top line and a clear cavity with a badge. |
| `wide` | **Game Improvement** | A thicker top line, a wide sole, a deep cavity and visible offset. |

Wedges can be the **Tour Wedge** (raw finish, which rusts slightly over the round, just as a texture) or match the irons.

Store the models in `cosmetics.js` under `putters`, `drivers` and `irons`, with ids, display names and a builder name. The builders live in a new `src/render/clubModels.js` that returns cached geometry and material sets.

---

## 6. Skins and coloured balls

All of these are **cosmetic only** and **all unlocked** from the start: no payments, no accounts, no loot boxes. (Optional later: a few extra skins unlocked by achievements such as a first birdie, a hole-in-one, or 10 rounds played.)

- **Club finishes:** set for the woods, irons and wedges, and putter, separately. Choose from chrome, satin, black, copper and gold, plus an accent colour for paint fill (the numbers and lines on the head) and the shaft (steel, graphite black, graphite colour) and grip (black, red, white, blue, two-tone).
- **Bags:** 3 bag **types**: a **stand bag** (slimmer, with two legs that fold out when it's put down), a **cart bag** (rounder, with more pockets) and a **tour staff bag** (big, shiny, with a large logo panel). Plus colours and patterns (plain, band, stripes, two-tone) and the logo on the side. The bag on the cart and next to the golfer must match the chosen bag.
- **Carts:** body colour, roof colour, seats, and wheels (standard or chrome). Plus a small **number plate** on the front showing the player's name or a short text (max 8 characters, typed in the locker room). Online, text typed by other players is drawn as text only and never as HTML.
- **Balls:** colours **white, yellow, orange, pink, green, blue, matte red, black and white "panda"**, plus an optional **coloured line** around the ball (an alignment stripe, which also shows the roll on putts). Each player's ball still needs to be easy to tell apart, so **the small ring or marker over the ball and the dot on the map stay in the player's colour**, whatever ball colour they pick. Keep the dimple texture on every colour.
- **Ball trail colour:** the shot tracer can be the player's colour (as now) or one picked in the locker room.

---

## 7. The Locker room

A new screen, reached from the title menu (**Locker room**) and the in-game menu (but not while it's your turn).
- **On the left:** a **3D preview** of your own golfer standing at address with the current club, slowly turning, which you can drag to rotate. Under it, buttons to preview: **Driver, 7 iron, Wedge, Putter, Bag, Cart, Ball**. The preview zooms to whichever is selected (the cart preview shows the cart).
- **On the right:** tabs for **Golfer** (shirt pattern and collar, cap and logo, trousers), **Clubs** (driver model, iron model, putter model, finishes, shafts, grips), **Bag**, **Cart**, **Ball**. Each shows small swatches or tiles with names.
- **Randomise** and **Reset** buttons.
- Changes show in the preview straight away. **Save** keeps them in `localStorage` as the player's `look`.
- **Online:** your `look` is sent when you join, and again when you change it in the locker room between holes. Everyone builds your golfer, clubs, bag, cart seat and ball with your look. Check every received look against the lists in `cosmetics.js`, and replace anything unknown with the default.
- **Local play:** each player in the setup screen gets a "Look" button that opens the locker room for that player.

---

## 8. Performance rules for this phase
- Build every club model, cap, logo texture and bag type **once** and share it. Golfers only hold references.
- Use the simple models (section 3) for anything further away than 15–20 m, and for clubs in bags.
- Make the environment map once per hole, not per frame.
- Keep it at the phase 6 target: about 55 FPS with 6 players on Auto quality. Compare `F8` before and after.

---

## Order of work
1. Section 1, no rushing (small).
2. Section 2, any cart for anyone.
3. Section 4's logo, then section 3, the club models (the biggest visual win).
4. Section 4, cap and polo.
5. Section 5, club model choices.
6. Section 6, skins and balls.
7. Section 7, the Locker room.

## Done when
- There's no time limit on any shot, and the next hole waits until everyone active is ready, unless the host turns on auto-advance or presses "Start next hole now".
- Anyone can drive any free cart, online and locally, with clear seats and bags that go with their owner.
- Club heads look properly made from the address view (driver, irons, wedges, putters), with shiny metal and score lines. Other players' clubs far away are simple, and the frame rate holds.
- The cap has a real curved brim, panels, a button and the **Fairway Friends logo**. The polo has a collar, placket, sleeves with hems and the logo. Nothing pokes through in any animation.
- 5 putter, 3 driver and 3 iron models can be chosen, all with identical physics.
- Club finishes, bags, carts and balls (including coloured balls) can be chosen in the Locker room, are saved, and everyone sees them online.
- No real brand names or logos anywhere.
- Local and online play still work, there are no console errors, and all tests pass.
