# Phase 8: green reading, short-game practice area, flush club faces, dropping a beer

Four focused changes. After each, check local and online play, look at it in the browser, and run `node --test tests/`.

---

## 1. Green reading: the rolling balls must be easy to see

**How it is now** (`buildSlope()` / `updateSlope()` in `src/course/play.js`):
- The dots are spheres of **1.3 cm radius** (`SphereGeometry(0.013)`), so from the normal putting camera (2–4 m away) they're tiny and from further away almost invisible.
- They're nearly white, with only a light tint by slope.
- They only show while you're at your own ball on the green.

**Change:**
- **Bigger, and sized for the camera:** base radius about **3.5 cm**, scaled with distance from the camera so each ball is always at least about **6–8 pixels** across on screen (radius = max(0.035, distance × 0.004)). Keep the soft shadow under each ball, scaled the same way.
- **Trails:** each ball leaves a short fading **tail** behind it (the last 0.4–0.6 s of its path, as a thin line or 3–4 smaller trailing balls), so the direction reads instantly even when it's still. Use one shared `LineSegments`/`InstancedMesh` for all tails, not one object per ball.
- **Colour by steepness, stronger:** white on flat (under 1%), yellow at about 2%, orange at about 3%, red from 4%. Keep the colour on the tail too.
- **More balls along the putt:** put about **half** the balls in a strip about 1.5 m wide on each side of the line from your ball to the hole, and the rest spread over the green, so the area that matters is read best.
- **Speed:** keep the speed showing the steepness, but clamp it so even steep parts stay readable (at most about 0.6 m/s).
- **When it's shown:** `G` toggles it any time you're **on or next to a green**: walking on the green before your turn, waiting while someone else putts, at address before the swing, and on the range putting green. Hide it during your own stroke and while your ball is rolling, then bring it back.
- **Performance:** use one instanced mesh for the balls, one for the shadows and one for the tails. Up to 400 balls costs almost nothing.

Check it from the putting camera at 3 m, from 10 m, and from the approach (about 40 m): in all three it should be clear which way the green falls and where it's steeper.

---

## 2. Short-game practice area on the range: walk, drop a ball, pick a hole

**How it is now:** the range has a practice putting green (`PUTTING_GREEN` in `src/range.js`) with **one hole**. `G` walks you over, you can only use the putter, and `F` rolls the next putt from a set spot.

**What we want:** a real **short-game area**, as at a real club, where you walk around freely, drop a ball anywhere, and choose which hole to aim at.

**The area** (next to the first bays, where the putting green is now, made bigger):
- **A practice green** of about 25 × 18 m, with gentle but real slopes (a tier or a swale, so putts break both ways), and **5 holes**, each with a small flag on a short stick (practice-green style, numbered 1–5 and in different colours).
- **A fringe and some rough** around it, and **one practice bunker** beside the green for bunker shots.
- **A short chipping area** of fairway up to about 30 m from the green, so chips and pitches are possible.

**Moving and hitting:**
- Walk freely with **WASD** (Shift to run), the same as on the course.
- **`R` drops a ball where you're standing** (on the green, fringe, rough, bunker or chipping fairway). You can have up to **5 balls** lying around. A sixth removes the oldest one.
- **`F` steps up to the nearest ball within about 2 m**, and `F` again steps back.
- **Choosing the hole:** `Tab` cycles through the 5 holes, or **click a flag**. The chosen hole's flag gets a highlight and becomes the target: aim line, distance and green reading all use it. At address, the aim starts pointing at the chosen hole.
- **Clubs:** on the green the **putter** is chosen automatically. Off the green, in the short-game area, the **wedges, 9 iron, 8 iron and putter** are allowed (for chips and bump-and-runs). The rest of the bag is greyed out here.
- **Holing out:** the ball drops into the cup (the drop animation from phase 5), and there's a small cheer for a chip-in. The ball is then taken out, so it's gone.
- **`C` collects all your balls** (they disappear) if you want to start again.
- **`G` still switches between the mats and the short-game area.** It walks you over or teleports you with the short fade, as now.

**The main range stays as before:** full shots only from your **mat**, and no dropping balls there (the decision from phase 3). If the player presses `R` outside the short-game area, show "You can drop balls in the short-game area. Press G to go there."

**Online:** other players in the range see you walking around the short-game area, your balls and where they roll. Each player's balls are only theirs: you can't step up to someone else's ball.

**HUD in the short-game area:** at the top left, "Short-game area · Hole 3 · 7.4 m" (distance from your ball, or from you when not at a ball). Hints at the bottom for `R` drop, `F` step up, `Tab` next hole, `C` collect, `G` back to the mats.

---

## 3. Iron and wedge faces aren't flush

**The bug:** on irons and wedges, the face with the groove texture doesn't sit flush with the head: from some angles it looks like a separate sheet, with a visible step or gap at the edge.

**Causes found in `src/render/clubModels.js`, `ironHead()`:**
1. The face (`faceG`) is a separate flat piece placed **1.1 mm in front** of the head (`face.position.z = -0.0011`). At the size of a club head, that's a visible step.
2. Its outline is shrunk unevenly (`x × 0.98 + 0.001`, `y × 0.96 + 0.0008`), so it doesn't line up with the edge of the plate: the gap is wider at the top and toe than at the heel.
3. Its normals are forced to point straight forward (`nr.setXYZ(i, 0, 0, -1)` in `flatPiece`) **before** the loft shear, so it's lit as if it weren't lofted. The plate behind it is lit as lofted, so the two shade differently and the face looks pasted on.
4. The plate has a bevel (`bevelSize`) that makes its outline slightly bigger than the face outline, so the edges never match exactly.

**Fix:**
- **Don't use a separate floating face for irons and wedges.** Put the groove texture **on the head's own front surface**:
  - Build the plate with `ExtrudeGeometry`, which already splits it into two material groups: group 0 is the flat front and back caps, group 1 is the sides and bevel.
  - Give the front cap its own **UVs mapped from the outline** (x and y scaled to 0–1 over the face area). Use a **material array** (`[faceMaterial, metalMaterial]`) so the front cap shows the grooves and everything else is plain metal.
  - If the back cap also gets the groove material, split it off: the front cap faces −z and the back cap +z, so sort its triangles by normal direction before the shear into a third group.
- **If a separate face piece really has to stay** (for example for the driver, where it looks fine), it must:
  - use **exactly the same outline** as the surface it sits on, with no scaling;
  - sit **at the same position** (z = 0), using `polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1` to avoid flicker instead of moving it forward;
  - get its normals computed **after** the shear, so they're lofted like the head.
- **Make the grooves read as grooves:** add a matching **normal map** and slight roughness variation to the groove texture, so they look cut into the face rather than painted on. Keep a little milled texture between the grooves.
- **Check the wedge loft number** the same way: it must lie flat on the face at the same loft, not float.
- **Add a club inspection view** for checking this: open the page with `?clubview` to show a single club head on a neutral background, rotating, with buttons for each club and model and a light that can be moved. Use it to check every iron model (Muscle Back, Cavity Back, Game Improvement) and every wedge (PW, SW, LW, raw and chrome) from the front, at an angle, from the toe and from the address camera. There must be no gap, step, flicker or different shading where the face meets the edge.
- Also do a quick check of the putters and woods in the same view, and fix any similar gaps.

---

## 4. Drop a beer you don't want to finish

**How it is now:** hold `K` to drink. Once a can is empty, `K` tosses it. A half-full can can't be put away; you have to finish it.

**Change:**
- **Press `L` to drop the beer you're holding**, full, half-full or empty. The golfer lowers the can and lets go. It falls to the ground, **spills a little foam** (a few small particles and a short splash sound if it isn't empty), rolls a bit and disappears after a few seconds, like a tossed empty can.
- The **buzz only counts what you actually drank**: if you drank half a can, it adds half a beer's worth. (Check that the buzz is added per sip and not only when a can is finished; if it's per can now, change it to per sip.) The beer count in the HUD shows halves, e.g. "🍺 2½".
- After dropping one, `K` gets a fresh one from the cart cooler or the beer cart as before.
- **Online:** others see the drop, the spill and the can on the ground.
- Add the key to the hint bar while you're holding a can: "**K** drink · **L** drop".

---

## Done when
- The green-reading balls are big enough to see from the putting camera and from the approach, leave short tails, are clearly coloured by steepness, and can be shown whenever you're on or near a green.
- The range has a short-game area with a 5-hole practice green, a fringe, rough, a bunker and a chipping area. You can walk around, drop up to 5 balls anywhere in the area, step up to them, pick a hole by `Tab` or by clicking, and chip or putt. Holing out works with the drop animation. The main range still only allows shots from the mats.
- On every iron and wedge, the grooves sit **flush** on the face with no gap, step, flicker or different shading, checked in `?clubview` from every angle.
- `L` drops a beer at any point. The buzz only counts what was drunk.
- Local and online play still work, there are no console errors, and all tests pass.
