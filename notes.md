
## Alpha 0.1.41 (C41) — Renderer startup fix

Fixed the SSAOEffect constructor arguments: postprocessing requires a Camera and a NormalPass texture, not a Scene and Camera. Added a low-cost fallback effect chain and a direct Three.js rendering fallback if postprocessing initialization or rendering fails on a device.



## Alpha 0.1.41

This package adds third-person view (V), worker-based chunk prefetch with synchronous fallback, a persistent Dexie cache for base terrain chunks, meshoptimizer-compressed cache data, stronger postprocessing, ice sliding, lava/magma blocks, additional wood species/planks, rabbit and fox mobs, broader caves/ravines/biomes, and a procedural original ambient music loop. The central respawn platform is now maintained by simulation before spawn selection.
Moddcraft Alpha 0.1.25. Inventory interactions, item/block texture atlas, matched water level, swimming, cactus damage, hurt flash, camera shake, and player/animal melee knockback. Preserve the C23 deterministic cache fixes and C24 Security Check-friendly project structure. No GitHub changes or publication performed.

Alpha 0.1.27: add air HUD, animated water, mining crack overlay, deterministic rain/storm/cloud darkening, offshore islands, stronger impulse, remove visible lower-left profiler. Official modd.io test still pending.


Alpha 0.1.28 dependency integration notes:
- fastnoise-lite 1.1.1 (MIT): shared deterministic world generation only; sample quantization reduces threshold drift across JS engines.
- three-mesh-bvh 0.9.18 (MIT): indexes large chunk mesh geometry for Three.js raycasts. Current block targeting remains authoritative server-side voxel DDA.
- yuka 0.7.8 (MIT): client-only steering used to visually smooth animal snapshots. It does not change simulation state.
- `npm/package-lock.json` includes exact versions, tarball URLs, integrity hashes, and the three.js peer range.


Alpha 0.1.30: Removed FastNoise Lite from the authoritative sim dependency graph and moved its use to client-only cloud visual variation. Stateless terrain noise reduces module-level mutable class state during replay. Official modd.io Security Check remains unverified because npm registry DNS resolution failed in the working environment.

C38: rain collision/splashes, critical impact particles, MLG water impact handling, slower/narrower water flow, lower weather frequency, increased apple drops, smooth falling sand, and jump sound tied to actual simulated jump.

C38: Rain uses swept voxel collision checks so droplets cannot tunnel through block roofs; local death camera exits at respawn while remote corpse visuals continue; falling sand settles above conflicting edits rather than disappearing.


## Alpha 0.1.39

Respawn now uses the same central safe-spawn selector as joining and avoids occupied locations. Sand pillars collapse together in deterministic smooth steps when support is removed. Flowing water loses height progressively in horizontal and vertical flow. World generation adds mushroom fields, alpine terrain, tropical forest, salt flats, and 13 new blocks/items.

Alpha 0.1.41: Comlink worker fallback, Dexie chunk cache (raw/meshopt formats), greedy block-face meshing, third person, extra biomes and mobs, ice slide, ambient music, postprocessing/shadows. Needs real modd.io build and multiplayer smoke test.
