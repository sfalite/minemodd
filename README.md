## ALPHA.94 — Babylon.js restored as a truly on-demand third renderer

- Restored Babylon.js as a third choice alongside Three.js and the Voxolith WebGPU compatibility renderer.
- Unlike the earlier attempt, `renderer.ts` has no runtime top-level import of Babylon. The Babylon module and its WebGL engine are loaded only after Babylon.js is explicitly selected in **Settings → Renderer**; Three.js/Voxolith startup does not evaluate Babylon's engine module.
- Babylon reuses the existing voxel chunk geometry and the original block atlas, with PBR materials, directional shadow maps for nearby terrain chunks, FXAA and restrained optional bloom. The manual quality, shadow, reflection, texture and post-processing controls apply to Babylon too; its terrain radius is limited to 2/3/4 chunks in Eco/Balanced/High to reduce duplicate GPU geometry on integrated graphics.
- While Babylon initializes or if it fails, Three.js remains visible as the fallback. Renderer choice remains manual.
- Babylon 9.39.0 is declared only in the nested `npm/` renderer dependency manifest, not in the root modd.io manifest. No local Node.js installation is required merely to import the ZIP in the editor.
- Validation: TypeScript syntax/transpile, JSON parsing, manifest/lockfile consistency and ZIP integrity checked locally. A real published modd.io Security Check, GPU rendering session and mobile device test are not available from this environment, so Security Check restoration and visual performance must not be considered confirmed.

# Moddcraft V0.1 ALPHA.94

### Security Check recovery build (Babylon.js rollback)

- Removed the newly added `@babylonjs/core` dependency and `client/babylon-renderer.ts` adapter from the active project. This is a deliberate rollback to isolate the Security Check regression first reported after Babylon.js was introduced.
- Restored the explicit `sim`, `server`, and `client` entry-point fields in `moddio.json`; these were removed in ALPHA.92 even though they existed in the previous project manifest.
- Removed the root CLI dependency/scripts and Node engine declaration from this import package. No local Node.js installation or CLI command is required just to import the supplied project files into the editor.
- Preserved the Three.js and Voxolith renderers. Three.js retains PBR block materials, ACES tone mapping and stronger manually controlled shadow maps. Voxolith retains the dedicated local-player buffer and the interpolated player position/yaw needed to reduce third-person jitter.
- No original texture, image, audio or music files were changed.

**Validation limitation:** this environment cannot execute the hosted modd.io Security Check itself. This version removes the only added renderer dependency linked to the reported regression and restores the previous manifest entry points, but the actual hosted panel must be observed after importing this recovery build. Babylon.js is intentionally absent from this recovery package; it should be reintroduced only after the platform accepts the baseline again.

## ALPHA.91 — ruleset version and validation workflow alignment


### Ruleset / Security Check investigation

- Bumped `sim.ts` from the stale `0.1-alpha.56` ruleset identifier to `0.1-alpha.91`, so the current simulation revision is explicitly versioned. Kept `playersPerRoom` and `tickRate` in `moddio.json`, since the current publish-check documentation recognizes those metadata fields.
- Earlier ALPHA.91 had changed the root CLI devDependency to the `latest` dist tag; ALPHA.93 removes that CLI metadata from this import-oriented recovery package.
- Local audit: JSON and lockfile consistency, TypeScript syntax, local import resolution and runtime package declarations checked.
- Limitation: the official CLI and hosted Security Check/review could not be executed here because npm registry DNS resolution failed. The source cannot force a platform-owned panel to appear.


### Security/initialization audit

- Removed `FastNoiseLite` from `worldgen.ts`, which is imported by the authoritative `sim.ts`. Authoritative terrain now uses the project's stateless seed/coordinate hash-value noise. `fastnoise-lite` remains in `npm/` only for client-side decorative cloud variation in `client/visual-noise.ts`.
- Made Babylon.js a lazy-loaded optional renderer: its engine module is not evaluated during the default Three.js/Voxolith startup. It loads only after Babylon.js is explicitly selected in Settings. If the optional module fails to load, Three.js stays visible and a diagnostic status is retained.
- Audited `sim.ts`, `server.ts`, the world-generation import graph, `moddio.json`, root package metadata, `npm/package.json`, the lockfile, HTML module entry point, and third-party URL usage. No forbidden APIs were found in `sim.ts`/`server.ts`; client-only browser APIs remain guarded where storage may be unavailable.
- The world terrain output changes because the authoritative noise backend returns to stateless value noise. Worldgen remains deterministic for the same seed and coordinates; texture, image and audio assets are not changed.
- Static checks cannot force modd.io's platform-owned Security Check/review panel to appear. The official CLI could not be run here because `registry.npmjs.org` did not resolve, so the build/review must still be confirmed in the real modd.io editor or CLI.

## ALPHA.89 — smooth Voxolith third-person avatar, block shading and Babylon.js

### Renderer choices

Open **Settings → Renderer** to choose one of three independent backends: Three.js (default), Voxolith WebGPU (experimental compatibility renderer), or Babylon.js (experimental WebGL2/PBR renderer). The selected backend changes only when the player selects it. Babylon.js reuses existing voxel chunk geometry and the game's original block atlas; it currently uses simplified block-model characters/animals. If its initialization fails, Three.js remains the visible fallback. On an actual modd.io import, verify renderer switching and graphics settings on the target browser/GPU.

### ALPHA.89 — fixes and graphics updates

- Fixed the root cause of local-player shaking in Voxolith third person: the local avatar no longer stays inside the throttled 30 Hz aggregate entity buffer. A tiny dedicated vertex buffer tracks the same interpolated position and yaw as the camera on each submitted frame; the contact shadow follows that pose too.
- Strengthened voxel corner/ledge ambient occlusion in Voxolith so block joins and overhang undersides show clearer depth. This is low-cost local voxel shading plus contact shadows for characters/animals, not a complete sun-shadow map across every block.
- Improved Three.js block materials with physically based roughness/metalness, ACES filmic tone mapping, and refined directional shadow maps/bias.
- Added Babylon.js 9.39.0 as the third selectable renderer in Settings. It reuses the current chunk geometry and original block atlas, renders PBR voxel materials and directional block shadows, and supports optional FXAA/restrained bloom. Its first-pass player/animal models are simplified block models; Three.js remains the fallback if Babylon initialization fails.
- Original image, texture and audio assets remain unchanged.
- Static validation: renderer TypeScript transpilation, JSON and lockfile consistency, archive integrity, and asset comparison with ALPHA.88. A live published modd.io/WebGPU/Babylon/mobile visual test was not available.


## ALPHA.87 — renderer controls, mobile camera and shadows

- Removed F8 as a renderer-switch shortcut. The renderer can only be changed from Settings; the status text no longer instructs players to use F8.
- Added right-half touch dragging for mobile camera look while preserving the left-side movement stick and touch action buttons. Added safe-area spacing, more compact mobile header controls, and dynamic-height panel sizing.
- Improved Voxolith contact shadows with stronger soft falloff, a small ground offset and depth bias to reduce z-fighting against terrain.
- Improved Three.js directional shadow detail with larger shadow maps at each manually selected quality tier and adjusted bias to reduce shadow acne. The existing Settings switches remain authoritative.
- No texture or asset files were changed.

Validation in this package is static only; a published modd.io session and mobile device/GPU were not available for visual benchmarking.

## ALPHA.86 performance freeze fix

- Removed the detached, always-running profiler RAF callback. FPS is sampled from the existing game frame callback, with no second animation loop by default.
- The main renderer no longer repeatedly mutates canvas `display`/`opacity` styles when the active canvas has not changed, preventing needless style/layout/paint invalidations.
- Terrain generation now has a deterministic step generator. The modd.io simulation still drains it synchronously to preserve its exact world results; the client fallback yields in 5 ms slices if module Workers are blocked.
- Renderer lookups no longer synchronously generate missing terrain. Voxolith snapshots wait for a valid camera chunk, and the non-worker mesh fallback waits for the center plus neighbouring chunk data instead of generating them inside one frame.
- Voxolith dynamic scene geometry and GPU buffer uploads are capped at 30 Hz; camera frames continue to update on every normal game frame.

The supplied v83 report showed a 593 ms worst frame and 0.99 freezes/min. No browser/GPU runtime benchmark is included in this package, so the reduction must be checked in modd.io after import. Original texture and asset files were not edited.

## ALPHA.85 update

- Manual Settings stay authoritative in Voxolith, including after delayed host initialization or recreation; graphics are not changed from FPS or GPU timing.
- Stronger contact shadows and restrained color grading in the WebGPU-compatible Voxolith renderer.
- New quartz, copper, blue-ice blocks, iron pickaxe, goat horn and frog slime; goats and frogs can spawn in their matching biomes and have drops.
- Original texture/asset files remain unchanged.

Moddcraft Alpha 0.1.80 (C80) fixes the Voxolith day/night inversion. The world clock starts in daytime, while Voxolith expects phase 0 to mean midnight, so the adapter now converts the phase consistently for both world snapshots and live atmosphere frames. This keeps the sky, sun/moon directions, daylight and ground illumination aligned. No textures or assets were modified.

C78 fixes the Voxolith-compatible WebGPU mob facing direction and makes the player death animation play once, disappear, then show a short white particle burst. The simulation yaw is used directly for mobs, and the death start tick is retained until respawn to prevent the animation from restarting.

C77 restores full display-pixel resolution as the WebGPU default and makes automatic quality changes an emergency fallback: only sustained GPU queue stalls above 60 ms trigger small 4% reductions, while the Three.js quality-tier controller waits for less than 28 FPS for 8 seconds. Full voxel cube faces in the Voxolith-compatible shader are now explicitly opaque; only sprite-like geometry keeps alpha cutouts. The opaque fallback palette is derived from the atlas at runtime, and the original atlas plus all files in `assets/` remain unchanged.

C75 removes startup frame-cost rejection as a promotion blocker: slow warm-up frames trigger a more decisive low-resolution mode and continue validating real terrain instead of displaying a “not promoted” failure. Actual device loss, shader compilation errors and WebGPU validation failures still use the safe Three.js/WebGL fallback. Three.js shadow refresh now invalidates the renderer shadow map directly, making initial and newly-loaded terrain shadows appear promptly. World generation uses lower high-frequency relief, gentler ridges, quieter ravines and dunes, and a fresh C75 terrain cache; texture files and atlas sampling remain unchanged.

C73 targets the recurring WebGPU startup timeout on older integrated GPUs. The player-centred chunk is now checked for correctly-sized but all-zero cache data and regenerated; zero-filled chunk snapshots are rejected by the host, and a sparse top-surface safety mesh prevents a non-empty chunk from stalling on a zero-vertex culling result. The neutral atlas can render before the detailed atlas finishes uploading, camera frames continue flowing while the host requests snapshots, and the pre-promotion snapshot radius and GCN/Vega rendering scale are smaller to reduce GPU loss under startup load. The exact runtime behavior still needs validation inside modd.io because this package cannot exercise the user's real GPU/browser environment.

C71 fixes persistent snapshot starvation by separating the host snapshot-request gate from WebGPU adapter availability, forwarding initial chunks during device initialization, and checking the actual camera chunk in the emitted payload. Disabling the experimental renderer also clears stale “Waiting for world chunk snapshots” status. The underwater wall removal and low-device flat-color tile palette remain enabled; original texture assets are preserved.

Moddcraft Alpha 0.1.70 (C70) — WebGPU snapshot starvation fix

C70 fixes a persistent “Waiting for world chunk snapshots” state by bounding stalled IndexedDB reads and module-worker RPCs, disabling a cache that times out repeatedly, falling back to deterministic chunk generation, and prioritizing player-near snapshot warmup and using short per-chunk retry backoff so one failure cannot starve all neighbouring chunks. The WebGPU status now reports incoming/accepted/rejected chunk snapshot counts to distinguish a producer stall from malformed payloads. C69 adaptive quality behavior is retained.

Moddcraft Alpha 0.1.68 (C68) — WebGPU chunk snapshot delivery and bounded snapshot merging

Moddcraft Alpha 0.1.67 (C67) — opaque botanical meshes, conservative WebGPU chunk culling, render-loop optimization

- Keeps the validated WebGPU canvas selected during temporary chunk rebuilds and short frame-status gaps; only explicit disable or a fatal GPU/device/shader error returns to Three.js.
- Uploads the shared pixel-art mining-crack texture to WebGPU and reveals its crack mask progressively. Negative world X/Z coordinates are supported for mining overlays.
- Renders the hand/tool using a separate first-person geometry stream and isolated depth buffer, with articulated sleeve/cuff/palm/thumb/fingers/knuckle details and more readable held-item geometry.
- Expands the sky atmosphere with layered cloud fields, upper cirrus, a night nebula tint, sun rays and moon halo. Existing distance fog, emissive material response, animated water/lava and post-process remain enabled.
- Uses a local WebGPU compatibility renderer inspired by Voxolith features; this does not bundle the full upstream Voxolith raymarcher.

- Configures the WebGPU canvas with both COPY_DST and RENDER_ATTACHMENT usage to address Dawn's reported destination texture validation error; the offscreen scene texture also includes COPY_DST for copy-compatible presentation paths.
- Applies a deterministic weighted 5x5 height-field smoother to terrain while preserving the spawn platform and keeping wet columns below their water plane, reducing one-column spikes and abrupt joins without chunk seams.
- Reduces high-frequency height noise, sharp ravine depth, dune amplitude and ridge spikes; smooths volcanic/lake transitions and makes river/lake bed variation spatially coherent.
- Separates the base-height and smoothed-height caches and bumps the persisted terrain cache namespace to C63.

Moddcraft Alpha 0.1.63 (C63) — WebGPU texture usage and smoother terrain

- Adds COPY_DST and RENDER_ATTACHMENT to the external-image destination textures used by the GPU atlas upload path, matching the reported Dawn validation requirement.
- Uses a deterministic weighted 5x5 terrain-height smoother with separate base/smoothed caches; preserves the spawn platform and keeps wet columns below their water plane.
- Reduces high-frequency height noise, sharp ravine depth, dune amplitude and ridge spikes, and smooths volcanic/lake transitions and river/lake beds.

Moddcraft Alpha 0.1.62 (C62) — denser, higher cloud deck

- Streams a denser 19x19 cloud field with 72-block cell spacing and approximately 73% occupied cells, keeping clouds deterministic from absolute world coordinates.
- Raises the 3D cloud layer to Y=98–122, including persistent clouds around the spawn area, and increases the camera far plane to 190 so elevated cloud geometry can remain visible.
- Keeps cloud puffs batched in a single instanced mesh with a fixed 1,650-puff cap to limit draw calls and memory pressure.
- Increases clear-sky, rain and storm cloud coverage in the WebGPU/Voxolith-style atmosphere shader and adjusts projected sky-cloud placement.

Moddcraft Alpha 0.1.61 (C61) — WGSL shader fix and integrated procedural-generation pipeline

- Fixed the reported WGSL validation error by replacing divergent fragment-level `textureSample` calls with unconditional `textureSampleLevel` and selecting the sample only after the call. Explicit LOD does not require implicit derivative control flow.
- Integrated FastNoiseLite OpenSimplex2 into the shared deterministic terrain noise fields; the field cache is bounded and each field uses a seed/scale/salt-derived configuration.
- Added a deterministic tectonic-plate relief layer, climate fields (temperature, moisture, precipitation, aridity and windward/rain-shadow bias), and a stream-power hydraulic-erosion approximation with valley incision and alluvial deposition.
- Adapted heightfield surface classification to voxel columns for shorelines, submerged terrain, floodplains and rocky slopes, using a one-cell border so classification is continuous across chunk edges.
- Adapted Voxolith generator roles to existing voxel block IDs: biome-aware rocks and shrubs, clustered grass patches, rare compact stone ruins, and weighted wildlife species by biome.
- Applied the ProceduralTerrains-style slope/shoreline classification to actual block materials rather than adding an incompatible surface-only renderer. The original voxel/chunk system remains authoritative and destructible.
- Bumped the chunk cache namespace to C61 so previously generated terrain cannot mask the new generator.
- The upstream hydraulic erosion demo, TypeScript procedural-world app, ProceduralTerrains renderer and Voxolith role generators were not blindly bundled as standalone apps; their relevant generation ideas are adapted into the existing deterministic chunk pipeline to avoid replacing voxel simulation or adding competing renderers.

Moddcraft Alpha 0.1.60 (C60) — WebGPU iframe policy diagnosis and retry

- Audited the full project path from entry-point setup through the bridge, adapter/device acquisition, shaders, canvas context, and primary-renderer promotion.
- Added Permissions Policy inspection; when the embedding frame explicitly denies WebGPU, the in-game status now explains the required parent-iframe permission instead of making shader/terrain changes look like a fix.
- Added WebGPU Compatibility Mode adapter attempts in addition to default/high-performance/low-power options, with each failure retained in the error report.
- Allows snapshot and camera data to reach the host while GPU initialization is pending; visibility still requires completed, validated frames and real terrain.
- Added a clickable retry action that restarts failed GPU initialization from a user gesture while preserving the WebGL fallback.

Moddcraft Alpha 0.1.59 (C59) — extended vertical build and mining range

- Expands terrain world height from 40 to 96 voxel levels and elevates the original surface band by 24 blocks, increasing the space above hills/mountains and the depth down to bedrock.
- Lifts sea/lake levels and the historic ore layers alongside the landform band, preserving relative terrain/water/geology behavior.
- Normalizes biome thresholds after the elevation shift and adds sparse deep-stratum resources and volcanic pockets.
- Relocates the spawn platform/clearance to the new altitude and uses a C59 terrain cache namespace.

Moddcraft Alpha 0.1.58 (C58) — WebGPU adapter retries and advanced terrain generation

- Starts a WebGPU capability attempt by default (except `?webgpu=0`) so unsupported iframe/context states show a real diagnostic rather than remaining dormant.
- Tries high-performance, default, low-power and fallback adapters; validates the initial swapchain texture before building pipelines; logs precise initialization failures while preserving the WebGL fallback.
- Clarifies cases where `navigator.gpu` is missing or the context is insecure. If the modd.io parent frame blocks WebGPU, a child game script cannot grant its own permission.
- Creates more organic mountain chains and broken peaks with ridged multi-scale noise, gradual foothills, arid dunes, varied shallow ocean shelves and broader river valleys.
- Bumps the generated-world cache namespace to C58 to prevent old terrain data from masking the changes.

Moddcraft Alpha 0.1.57 (C57) — black-screen handoff, atmosphere and bounded water

- WebGPU promotion waits for multiple consecutive completed frames that contain valid visible terrain; a failed/stale frame restores the opaque Three.js fallback.
- Added the offscreen WebGPU scene, Voxolith-style directional sky/atmosphere and restrained post-processing.
- Recreates depth/color attachments after device loss and keeps the water frontier bounded to limit runaway simulation work.
- Added deterministic domain warping and improved channel shaping; changed terrain cache version to avoid stale generated chunks.
- The official Voxolith raymarcher remains outside this modd.io package; atmosphere behavior is an adaptation in the local compatibility host.

Moddcraft Alpha 0.1.56 (C56) — WebGPU camera stability, expanded block atlas and new world content

- WebGPU compatibility renderer uses the same 8×21 atlas as Three.js, including corrected UV row mapping for added blocks/items.
- Avoids false-negative culling when the camera looks sharply upward/downward; after a valid terrain frame, sky-only views remain visible instead of blanking the scene.
- Keeps the current chunk mesh visible while replacements are built; terrain, water, and entity streams remain separate and revisioned.
- Adds biome-aware wolf and deer mobs, redwood forest material, tuff/tuff bricks, dripstone, mangrove roots, glow lichen, sculk, suspicious sand, chiseled stone, copper grate, amethyst clusters, beetroot and seeds.
- Three.js/WebGL remains the recovery fallback. This is a Moddcraft WebGPU compatibility host following the Voxolith bridge protocol; upstream Voxolith source packages are not vendored into this bundle.

Moddcraft Alpha 0.1.56 (C56) — WebGPU camera stability, expanded block atlas and new world content

- WebGPU compatibility renderer uses the same 8×21 atlas as Three.js, including corrected UV row mapping for added blocks/items.
- Avoids false-negative culling when the camera looks sharply upward/downward; after a valid terrain frame, sky-only views remain visible instead of blanking the scene.
- Keeps the current chunk mesh visible while replacements are built; terrain, water, and entity streams remain separate and revisioned.
- Adds biome-aware wolf and deer mobs, redwood forest material, tuff/tuff bricks, dripstone, mangrove roots, glow lichen, sculk, suspicious sand, chiseled stone, copper grate, amethyst clusters, beetroot and seeds.
- Uses distinctive procedural pixel textures and special silhouettes for lichen, pointed dripstone, amethyst clusters, and the new redwood/tuff materials.
- Three.js/WebGL remains the recovery fallback. This is a Moddcraft WebGPU compatibility host following the Voxolith bridge protocol; upstream Voxolith source packages are not vendored into this bundle.

Moddcraft Alpha 0.1.53 (C53) — safe hybrid WebGPU/Voxolith and textured terrain fallback

- Fixed black/untextured map when the experimental WebGPU host is enabled.
- Added an explicit `isPrimaryRenderer()` contract; compatibility hosts cannot hide Three.js terrain.
- Kept Three.js block textures active while WebGPU supplies the underlay sky/cloud pass.
- Kept WebGPU/Voxolith chunks, palette, texture atlas, camera/frustum, clouds and environment snapshots integrated.
- Official Voxolith source package is still not fully embedded; do not describe the compatibility host as the upstream renderer.

Moddcraft Alpha 0.1.52 (C52) — WebGPU terrain visibility guard and black-screen fallback

- WebGPU no longer replaces Three.js terrain until a valid atlas and non-empty visible chunk geometry have been submitted.
- Empty, stale, invalid-camera, or out-of-frustum WebGPU frames leave Three.js/WebGL rendering terrain normally.
- The WebGPU status now reports visible chunk and vertex counts.
- Atlas upload failures do not blank the game.
- Frustum planes for the WebGPU host are refreshed from the current camera matrix every frame.
- The compatibility host remains opt-in; this does not claim to vendor the full upstream Voxolith renderer.

Moddcraft Alpha 0.1.52 (C52) — textured WebGPU terrain and fixed-world clouds

- WebGPU terrain now samples the same block atlas generated for Three.js using face-specific UVs, with special atlas mapping for grass tops/sides/bottoms, log ends, and flowing water.
- Added a bridge API to copy the block atlas to a WebGPU texture and provide the fixed-world cloud transforms to the optional WebGPU host.
- WebGPU clouds draw after terrain in the same depth pass, so solid blocks occlude clouds.
- Three.js clouds are anchored in absolute world coordinates and no longer translate or drift with the player. The clouds are also drawn after terrain with depth testing in WebGL mode.
- Three.js/WebGL remains the default and fallback. The experimental host remains WebGPU-compatible, but is not the complete upstream Voxolith renderer distribution.

Moddcraft Alpha 0.1.50 (C50) — stable chunk replacement and Voxolith/WebGPU bridge
- Preserved old chunk meshes until replacement geometry is prepared; swaps solid and water meshes atomically to avoid visual holes/flicker.
- Extended the Voxolith snapshot with entity movement, inventory item counts, falling sand, combat/death events, live camera matrix and frustum planes.
- Added an opt-in native WebGPU terrain compatibility host, with Three.js/WebGL fallback.

Moddcraft Alpha 0.1.49 (C49) — chunk culling and paced mesh installation
- Added camera frustum checks for chunk bounds, visible chunk job prioritization, paced mesh installation, delayed shadow refresh, adaptive render distance and exclusion of hidden chunks from targeting raycasts.

Moddcraft Alpha 0.1.48 (C48) — textures, entity shadows and adaptive rendering
- Improved atlas and item textures, adaptive graphics quality and shadow-map settings.
- Improved G drops and death-drop scattering.

Moddcraft Alpha 0.1.47 (C47) — workers and additional tooling
- Added worker-based chunk mesh generation, UI state management and instanced clouds.


### ALPHA.81 — Voxolith hand and mob deaths

The Voxolith/WebGPU compatibility renderer now animates the first-person hand and held item with a clearer swing arc and adds one-shot mob fall/fade plus colored pixel death particles. The project keeps the existing texture assets unchanged.


## ALPHA.82 graphics settings
Use **Settings** in the top bar to manually configure quality, internal resolution, shadows, water highlights/reflections, and post-processing. The game no longer changes graphics automatically based on FPS.

## ALPHA.83 — Texture toggle
The **Textures** checkbox in Settings switches between detailed pixel-art textures and flat per-block/item colors. Alpha masks remain in place for plants and cutout silhouettes; no source texture files are modified.
