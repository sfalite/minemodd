# Moddcraft V0.1 ALPHA.100

Multiplayer voxel-survival sandbox for the modd.io SDK. This ZIP contains the complete editable source project and original assets; it does not contain `node_modules` or a prebuilt bundle.

## ALPHA.100 — Three.js visual overhaul

- Removed PlayCanvas completely: no renderer option, source module, runtime import, or npm dependency remains.
- Three.js WebGL adds a procedural atmospheric sky gradient with horizon glow and subtle night stars, a rounded lit cloud field, improved soft-shadow balance, stronger but restrained SSAO, selective bloom, ACES tone mapping, contrast tuning, SMAA and a light screen-space sharpening pass.
- Water keeps the original block art and receives a procedural normal map with animated wave direction, stronger dielectric highlights and an environment-based reflection approximation. It is not a full ray-traced reflection system.
- The existing Three.js WebGPU and Voxolith options remain manual choices. Graphics settings still apply only when the player changes them.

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
