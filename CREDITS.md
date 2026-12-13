# Credits

## Code libraries
- **three.js r187** (`lib/three/`), MIT licence, © 2010-2025 three.js authors. Vendored unchanged from the npm package `three@0.187.0`: `three.module.js`, `three.core.js`, and the addons `Sky.js`, `Water.js`, `GLTFLoader.js`, `BufferGeometryUtils.js` and `SkeletonUtils.js`. The licence is in `lib/three/LICENSE`.
- **PeerJS 1.5.5** (`lib/peerjs/`, https://peerjs.com), MIT licence: online play.

## Art and sound
Everything else was made for this game and is generated in code when the page loads:
- Textures (grass and sand noise, practice mats, wood, signs, the dimpled ball, nets) are drawn in `src/render/textures.js`.
- Trees, bushes, rocks, the golfer, clubs, bays, flags, boards and the ball-picker cart are built from simple shapes in `src/render/*.js` and `src/golfer.js`.
- All sounds (strikes, landings, splash, birdsong, wind) are synthesised with WebAudio in `src/audio.js`.

The one image file is `assets/textures/green-grass.jpg`: the cut-grass photo the owner supplied for the greens, made into a seamless 1024 px tile (used in `src/render/terrainMesh.js`). No third-party images, models or sound files are used. If CC0 assets are added later (for example from Kenney, Quaternius, Poly Haven or ambientCG), list each one here with its source link.
