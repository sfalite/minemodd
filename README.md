# Moddcraft V0.1 ALPHA.99

Multiplayer voxel-survival sandbox for the modd.io SDK. This ZIP contains the complete editable source project and original assets; it does not contain `node_modules` or a prebuilt bundle.

## Renderers

- **Three.js WebGL** — existing renderer with the PBR atlas maps, procedural HDR environment lighting, ACES tone mapping, ambient occlusion, shadows and post-processing.
- **Three.js WebGPU** — experimental manual option using Three.js r186 `WebGPURenderer` and TSL post-processing, with a WebGL fallback.
- **Voxolith WebGPU compatibility renderer** — experimental local snapshot renderer. It is not the upstream Voxolith raymarcher.
- **PlayCanvas Engine 2.24.4** — new manual option. It mirrors the currently visible Three.js scene geometry and materials into a separate canvas, requests WebGPU first and falls back to WebGL2, and uses PlayCanvas PBR materials, a procedural environment atlas, directional PCF shadows, ACES tone mapping, bloom and SSAO where supported. Select it in **Settings → Renderer**. Switching renderers is manual; if PlayCanvas fails to initialize or render, the client logs a warning and restores the existing Three.js display path.

PlayCanvas is an additional renderer, not a rewrite of the authoritative simulation. The game still uses the existing deterministic modd.io simulation, terrain collision and inventory systems. The extra mirrored scene may cost additional CPU/GPU memory when selected; start with the Balanced graphics quality on integrated graphics and check performance on the actual device.

## World generation and content

- Terrain macro-relief, mountain ridge preservation and deterministic biome-aware smoothing have been refined without adding world-generation settings or changing the seed-based approach.
- Forests and meadows use coherent density fields for trees, flowers, grasses, stones and shrubs, creating connected natural patches and clearings rather than uniform scatter.
- Added shoreline reed growth and richer small-scale rocks/shrub forms in suitable biomes.
- Added **Ducks** and **Turtles**, with custom models, biome-specific spawning and collectible drops. New items: **Turtle Shell**, **Duck Feather** and **Reed Seeds**.
- Existing image, texture, sound and music assets are preserved.

## SDK layout and packaging

- `moddio.json` retains the recovery build's explicit `sim.ts`, `server.ts`, and `client/index.html` paths.
- `sim.ts` remains the deterministic 20 Hz rules entry point; client renderer modules are not imported by the simulation/server.
- `npm/package.json` and `npm/package-lock.json` include `playcanvas@2.24.4` and its registry lockfile entries. The SDK installs `npm/node_modules` during its build/test workflow and bundles client imports.
- The root `package.json` pins the official modd.io CLI/SDK dependency to `0.13.4`.

## Validation status

Static TypeScript syntax/transpilation, JSON manifests, dependency-lock consistency, local import targets, ZIP integrity and original-media hashes were checked before delivery. A real WebGPU/WebGL2 session, gameplay tests and performance on the user's Vega 11/mobile devices were not run from this workspace. The hosted modd.io Security Check also cannot be invoked by editing the local ZIP, so its result after this graphics update is not guaranteed.
