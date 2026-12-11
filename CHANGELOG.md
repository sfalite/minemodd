## ALPHA.99 — PlayCanvas renderer, richer world ecology and fauna

- Added PlayCanvas Engine 2.24.4 as a fourth manually selected renderer beside Three.js WebGL, Three.js WebGPU and the Voxolith compatibility renderer. It mirrors the existing Three.js scene and reuses the current voxel geometry/texture atlas, with PBR materials, WebGPU-first device creation, WebGL2 fallback, directional PCF shadows, procedural environment lighting, HDR exposure/tone mapping and PlayCanvas CameraFrame bloom/SSAO where supported.
- Kept renderer selection manual. PlayCanvas is initialized only when chosen in Settings; failure logs a warning and returns to the existing Three.js path.
- Refined terrain macro-relief and ridge preservation so hills and mountains have clearer large-scale structure without changing world-generation settings or seed-driven determinism.
- Changed trees, flowers, short/tall grass, rocks and shrubs from near-uniform distributions to seed-deterministic density fields that form cleaner groves, clearings and natural patches. Added reed-like vegetation along compatible shorelines and increased small geomorphology detail in suitable biomes.
- Added ducks and turtles with deterministic biome-based spawning, custom voxel-style models, movement/collision parameters and drops. Added Turtle Shell, Duck Feather and Reed Seeds item definitions.
- Preserved original artwork, textures, sound and music files. The additions use the current asset/material pipeline and do not replace the original texture atlas.
- Kept the ALPHA.97 recovery manifest/entry-path structure and the root CLI pinned to modd.io 0.13.4.

Validation notes: TypeScript transpilation/syntax, JSON manifests, root and game-package dependency/lockfile consistency, local import targets, ZIP integrity and byte-for-byte media comparisons were checked. A real PlayCanvas WebGPU/WebGL2 run, gameplay balance, performance on the user's GPU/mobile devices, and the hosted modd.io Security Check were not executable from this workspace and still require confirmation after import.
