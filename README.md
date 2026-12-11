# Moddcraft V0.1 ALPHA.107

## ALPHA.107 — Fix NaN in dynamic irradiance probe

- Fixed the root bug introduced in ALPHA.102: dynamic LightProbe spherical-harmonic coefficients are THREE.Vector3 values, but the update routine was copying THREE.Color values directly into them. That can read undefined x/y/z components and propagate NaN into PBR block lighting, potentially turning the world black. Colors are now explicitly converted from r/g/b to x/y/z before SH math.
- Added a defensive finite-value guard for all nine SH coefficients.
- Preserved the full PBR block shader, atlas maps, vertex colors, foliage wind animation and weather wetness response.
- Manifest/simulation version bumped to ALPHA.107; original media preserved.

## ALPHA.105 — Whole-world black screen recovery

- Uses a fresh graphics-storage key and always boots on Three.js WebGL; previous saved Voxolith/WebGPU renderer selections are not reused. The experimental Voxolith canvas is hidden whenever stable WebGL is selected.
- Post-processing defaults to off for this recovery release. The full effects remain available through Settings after the base scene has been confirmed visible.
- Removed custom vertex-shader injection from the shared block material and restored a direct opaque WebGL fallback for the sky and terrain.
- The world generation, simulation, original media and item/mob data were not modified by this hotfix.

## ALPHA.104 — Black world hotfix

- Three.js can only yield the world canvas when Voxolith is explicitly selected.
- Old stored graphics settings are not restored; the new default is Medium / Three.js WebGL.
- Hybrid global illumination is opt-in, and voxel blocks use physically sensible low metalness.

## ALPHA.103 — Black-world recovery and stable renderer startup

- Fixed the upgrade startup path to use Three.js WebGL by default instead of silently restoring an experimental renderer choice from earlier versions.
- Graphics settings use a new storage key so old renderer selections cannot force a black/transparent canvas after importing this build.
- Removed automatic Voxolith selection from the `?webgpu=1` URL flag; WebGPU renderers remain available through Settings when explicitly selected.
- Existing terrain, textures, mobs, items, and graphics options are preserved.

## ALPHA.102 — Extended Three.js shader-style graphics

- Five manual quality presets: Low, Medium, High, Ultra and Extreme (experimental); default remains Medium for integrated graphics. Shadow-map resolution and distance coverage scale with the preset, and high-cost SSR/ cubemap resources are released when the player returns to lower tiers.
- Added a dynamic spherical-harmonic diffuse irradiance probe alongside the procedural HDR environment, direct sun, ACES tone mapping and screen-space ambient occlusion. This is hybrid PBR/IBL GI, not full path-traced global illumination. Leaves, small plants and grass also have a subtle vertex wind sway, with a lower-roughness wet-surface response during rain.
- Added actual procedural volumetric cloud ray marching in Three.js WebGL at Ultra/Extreme, with density variation, wind drift, weather coverage, absorption and approximate sun scattering; lower settings keep instanced cloud puffs for performance.
- Added an on-demand Three.js SSR + SSAO + bloom + SMAA pipeline at Ultra/Extreme, plus a low-frequency dynamic cubemap water probe for reflections from outside the current screen. Screen-space reflections naturally cannot reflect objects outside the camera view; the cubemap provides a broader fallback.
- Added individual settings for hybrid global illumination and volumetric clouds. All changes are manual, persisted, and can be disabled.
- PlayCanvas remains removed; Three.js WebGL remains the default. Original game textures and audio are preserved.

**Hardware note:** Medium is the default for integrated graphics. Ultra and Extreme can be expensive; Extreme uses a larger reflection capture and ray-marches more cloud samples, so test it on the target GPU before leaving it enabled.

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
