# Moddcraft Alpha 0.1.62 (C62)

## C62 — denser, higher cloud deck

- Increased the streamed cloud field from a 17x17 grid of 96-block cells to a 19x19 grid of 72-block cells, and raised per-cell occupancy from about 58% to about 73%.
- Raised the 3D cloud layer to Y=98–122 (with persistent spawn landmarks moved upward too); clouds remain streamed at absolute world-grid positions and deterministic between rebuilds.
- Expanded the camera far plane to 190 so the raised cloud deck is not clipped as aggressively. Clouds remain batched in one InstancedMesh, with a 1,650-puff cap to bound cost.
- Increased the WebGPU/Voxolith-style sky cloud coverage in clear, rainy and storm weather, and adjusted the projected atmosphere layer to complement the raised 3D cloud meshes.

## C61 — WGSL fix and integrated procedural generation

- The WebGPU voxel fragment shader now samples the atlas unconditionally with `textureSampleLevel(..., 0.0)` and selects the result afterward. This fixes the reported WGSL validation error about `textureSample` inside non-uniform fragment control flow.
- Terrain generation now combines seeded FastNoiseLite OpenSimplex2 fields with a tectonic-plate relief field, climate/windward fields, stream-power erosion/deposition, and heightfield-inspired surface classification.
- The voxel generator uses those fields for rocky cliffs, shore sand, wet floodplains, and biome-specific material transitions. A sampled border around each chunk keeps slope classification consistent across chunk boundaries.
- Adds deterministic low boulders, shrubs, dense grass patches, rare compact ruins, and fauna weighted by biome.
- All features remain in the existing voxel/chunk simulation and do not depend on WebGPU. The generator uses seeded absolute world coordinates, and the cache has been bumped to C61.
- Integration approach: FastNoiseLite is used as a real dependency; erosion, tectonics, climate, and surface classification are ported as CPU generation modules; Voxolith's terrain/prop/creature roles are adapted to Moddcraft block IDs. ProceduralTerrains' surface-mesh renderer and the standalone generation demos are not installed as competing engines because their output does not directly represent Moddcraft's destroyable voxel blocks.

## C60 — WebGPU iframe policy diagnosis and recovery

- Adds diagnostics for Permissions Policy denials that can cause embedded WebGPU adapter requests to return `null`. If the modd.io parent iframe does not grant `allow="webgpu"`, the game source cannot grant that permission to itself.
- Tries core and compatibility-mode WebGPU adapters and provides a visible retry button for a fresh user-initiated attempt.
- Sends camera/chunk snapshots while GPU initialization is pending; the experimental canvas is still hidden until validated GPU frames contain terrain.
- Keeps Three.js/WebGL active whenever WebGPU cannot initialize or render safely.

## C59 — expanded vertical world and deeper geology

- Expands the world’s vertical block range from 40 to 96 levels and moves the original landform band up by 24 blocks. This adds both substantially more space above high terrain and more mineable depth below the surface while keeping the engine’s non-negative Y coordinate model.
- Raises sea/lake level with the landform band, so coastlines, rivers and lakes remain aligned instead of being left at the old altitude.
- Keeps biome classification tied to the original local surface altitude, shifts the established ore strata upward with the terrain, and adds a sparse deep-rock band with rare diamond/crystal deposits, tuff and volcanic magma pockets.
- Moves the central spawn platform to the raised terrain and bumps the IndexedDB cache namespace to C59 so chunks generated with the old vertical layout are not reused.

## Previous version: C58

### C58 — WebGPU adapter recovery, clearer capability diagnostics and advanced terrain

- WebGPU is attempted automatically unless the URL includes `?webgpu=0`; the status panel now reports why it failed instead of silently leaving the optional renderer dormant.
- Initialization retries high-performance, default, low-power, then fallback adapters before declaring failure. It checks the first swapchain texture and reports adapter/pipeline failures while leaving Three.js/WebGL visible.
- Missing `navigator.gpu`, an insecure context, or a blocked embedded frame now get specific diagnostics. A game script cannot override a browser or parent-iframe policy that hides WebGPU; WebGL remains the safe fallback.
- Terrain generation now uses continuous multi-scale ridged mountain spines, softer foothills, more broken peaks, wind-shaped arid landforms, variable ocean shelves and wider alluvial valleys around rivers. All fields remain deterministic and world-coordinate-based across chunk boundaries.
- The IndexedDB terrain cache namespace is bumped to C58 so older generated terrain does not mask the updated generator.

## What is and is not integrated

This package still contains Moddcraft's **WebGPU compatibility host** and its Voxolith-style bridge, not the upstream `@voxolith/renderer` raymarcher. The original Voxolith renderer/engine workspace requires a Bun/Vite workspace and raw WESL shader bundling that the current modd.io project package does not provide. The atmosphere behavior has been ported into the host's WGSL passes; that must not be mistaken for the complete official renderer being vendored. Three.js/WebGL remains the fail-safe startup/recovery renderer.

## Validation limits

- The strict TypeScript check passed for `worldgen.ts` and the new geology, erosion, climate, surface and voxel-prop modules; all 28 TypeScript source files passed the syntax/transpilation scan.
- Determinism and chunk invariants passed for 8 chunks (49,152 voxels) and 4,225 sampled coordinates. That local test used a deterministic test implementation of the FastNoiseLite API because the actual npm tarball could not be fetched in this environment, so it validates the generator's logic and chunk invariants but not the final terrain appearance produced by the real noise library.
- Static shader review confirms the voxel WGSL no longer calls implicit-derivative `textureSample`; it uses explicit `textureSampleLevel` outside fragment-dependent branches. A real browser/GPU shader compilation was not available here.
- The official modd.io SDK build, Security Check, live game, and multiplayer rendering were not available in this local environment. Import the ZIP into the modd.io editor and run the Security Check before publishing. Use `?webgpu=0` to force the Three.js/WebGL fallback.

## Previous version

C57 added the safer WebGPU black-screen handoff, atmosphere/post-processing and bounded water simulation.
