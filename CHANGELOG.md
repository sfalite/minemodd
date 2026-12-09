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
