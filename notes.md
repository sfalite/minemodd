Moddcraft Alpha 0.1.25. Inventory interactions, item/block texture atlas, matched water level, swimming, cactus damage, hurt flash, camera shake, and player/animal melee knockback. Preserve the C23 deterministic cache fixes and C24 Security Check-friendly project structure. No GitHub changes or publication performed.

Alpha 0.1.27: add air HUD, animated water, mining crack overlay, deterministic rain/storm/cloud darkening, offshore islands, stronger impulse, remove visible lower-left profiler. Official modd.io test still pending.


Alpha 0.1.28 dependency integration notes:
- fastnoise-lite 1.1.1 (MIT): shared deterministic world generation only; sample quantization reduces threshold drift across JS engines.
- three-mesh-bvh 0.9.18 (MIT): indexes large chunk mesh geometry for Three.js raycasts. Current block targeting remains authoritative server-side voxel DDA.
- yuka 0.7.8 (MIT): client-only steering used to visually smooth animal snapshots. It does not change simulation state.
- `npm/package-lock.json` includes exact versions, tarball URLs, integrity hashes, and the three.js peer range.


Alpha 0.1.30: Removed FastNoise Lite from the authoritative sim dependency graph and moved its use to client-only cloud visual variation. Stateless terrain noise reduces module-level mutable class state during replay. Official modd.io Security Check remains unverified because npm registry DNS resolution failed in the working environment.
