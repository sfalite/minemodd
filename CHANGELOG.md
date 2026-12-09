Moddcraft Alpha 0.1.48 (C48) — higher-quality textures, entity shadows, and adaptive rendering


C48 changes:
- Manual G drops now launch items/blocks out in front of the player, away from the pickup radius; if a block obstructs the forward point, side-offset spawn points are checked first. Shift+G still drops the whole selected stack.
- Inventory drops on death are scattered around the death point and receive outward/upward impulses instead of spawning in one pile under the player. Ordinary mined-block drops still spawn at the block center.
- Expanded the optional Voxolith adapter to protocol v2: nearby modified chunk snapshots, chunk revisions/layout, an RGBA block palette, normalized day phase/weather, and player/mob/drop snapshots are passed to a separately bundled host. Host discovery retries periodically without blocking normal startup.

Validation in this environment: TypeScript syntax parser and JSON validation pass; a simple spatial check confirms the open-space G-drop candidates start outside the 1.55-unit pickup radius. The official modd.io build and a published multiplayer session were not run.


- Increased the texture atlas from 32px to 64px per cell and aligned atlas UVs, preserving nearest-neighbor pixel-art sampling and avoiding mipmap bleeding.
- Added deterministic fine surface detail across solid block textures: small material grain, stone fractures, wood grain/end rings, mineral flecks, sand grains, and leaf texture accents.
- Upgraded item icons and dropped-item textures to 64px and added crisp directional edge shading/outline to make all item icons read more clearly at inventory scale.
- Improved light/shadow response on the existing casting/receiving meshes for chunk blocks, player avatars, and animal meshes. New chunk/avatar/mob creation requests a shadow-map refresh. Shadow map resolution, blur radius, and update cadence follow the quality profile.
- Added dynamic quality tiers (eco/balanced/high) based on hardware estimates and frame-time samples. Sustained low FPS lowers pixel ratio and shadow-map resolution; sustained high FPS may raise quality on capable devices. Thresholds include hysteresis to avoid rapid toggling.
- Quality profile also adjusts chunk builds per frame. Graphics profile is client-only; authoritative simulation/determinism is unchanged.

Validation: TypeScript syntax checks, isolated textures.ts/item metadata type-check, JSON parsing, atlas size/UV consistency checks, and ZIP integrity. The official modd.io build and published-game visual test were not available in this environment.

Moddcraft Alpha 0.1.45 (C45) — performance pass

- Chunk meshing uses a compact typed-array neighborhood sampler shared by solid and water geometry, replacing repeated string-key coordinate Maps with indexed voxel reads.
- Immutable base chunk data is retained separately from edited chunk buffers; mining/placing only rebuilds an edited copy and no longer regenerates the procedural base for every update.
- Cold chunk generation avoids generating the same base twice for the mesh and IndexedDB cache.
- Desired/pending chunk collections are reused between frames to reduce garbage collection.
- Client-only navigation signature polling is throttled to 2 Hz.
- Rain collision sweeps run every other rendered frame and sweep skipped vertical motion, reducing block queries while retaining collision coverage.
- Touch / low-core devices use capped render resolution, lower-cost anti-aliasing, no SSAO pass, smaller shadow maps and fewer chunk mesh builds per frame.
- Rendering and postprocessing are skipped while the browser tab is hidden, while authoritative onFrame state/audio processing remains active.

Validation: TypeScript parser diagnostics, JSON structure, deterministic chunk sampler behavior and ZIP integrity were checked locally. The official modd.io SDK build and published multiplayer test were not run in this environment.
