# Moddcraft V0.1 ALPHA.101

Multiplayer voxel-survival sandbox for the modd.io SDK. This ZIP contains the complete editable source project and original assets; it does not contain `node_modules` or a prebuilt bundle.

## ALPHA.101 — Three.js shader-pack style

- Kept PlayCanvas removed. Three.js WebGL remains the primary path, with WebGPU and Voxolith still manual alternatives.
- Added a lightweight shader-pack-style screen pass: subtle sun scattering when the sun is in view, cool shadow tint, warm sunlit highlights, controlled contrast and preserved voxel-edge sharpness.
- Switched to depth-based exponential atmospheric haze so distant terrain fades more naturally, and refined the dynamic sun/shadow direction so light stays aligned with the day cycle and the source remains stable near the horizon.
- Strengthened procedural environment lighting and water's dielectric response, with animated normal-map ripples, clearer specular highlights and an environment-reflection approximation. No external assets are required; original textures remain unchanged.
- Graphics remain manually controlled. Sun scattering is very restrained in Balanced quality and stronger in High; Eco continues to skip the full-screen effects to protect lower-end GPUs.
- These are screen-space/environment approximations, not path tracing or true real-time planar water reflections.

## Renderers

- **Three.js WebGL** — existing renderer with the PBR atlas maps, procedural HDR environment lighting, ACES tone mapping, ambient occlusion, shadows and post-processing.
- **Three.js WebGPU** — experimental manual option using Three.js r186 `WebGPURenderer` and TSL post-processing, with a WebGL fallback.
- **Voxolith WebGPU compatibility renderer** — experimental local snapshot renderer. It is not the upstream Voxolith raymarcher.


## World generation and content

- Terrain macro-relief, mountain ridge preservation and deterministic biome-aware smoothing have been refined without adding world-generation settings or changing the seed-based approach.
- Forests and meadows use coherent density fields for trees, flowers, grasses, stones and shrubs, creating connected natural patches and clearings rather than uniform scatter.
- Added shoreline reed growth and richer small-scale rocks/shrub forms in suitable biomes.
- Added **Ducks** and **Turtles**, with custom models, biome-specific spawning and collectible drops. New items: **Turtle Shell**, **Duck Feather** and **Reed Seeds**.
- Existing image, texture, sound and music assets are preserved.

## SDK layout and packaging

- `moddio.json` retains the recovery build's explicit `sim.ts`, `server.ts`, and `client/index.html` paths.
- `sim.ts` remains the deterministic 20 Hz rules entry point; client renderer modules are not imported by the simulation/server.
- `npm/package.json` and `npm/package-lock.json` keep the renderer dependency graph in sync; the modd.io SDK installs `npm/node_modules` during its build/test workflow and bundles client imports.
- The root `package.json` pins the official modd.io CLI/SDK dependency to `0.13.4`.

## Validation status

Static TypeScript syntax/transpilation, JSON manifests, dependency-lock consistency, local import targets, ZIP integrity and original-media hashes were checked before delivery. A real WebGPU/WebGL2 session, gameplay tests and performance on the user's Vega 11/mobile devices were not run from this workspace. The hosted modd.io Security Check also cannot be invoked by editing the local ZIP, so its result after this graphics update is not guaranteed.
