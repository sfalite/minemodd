Moddcraft Alpha 0.1.57 (C57) — black-screen handoff fix, atmosphere and bounded water flow

- WebGPU-to-WebGL renderer promotion is revalidated after the current GPU frame submission; invalid WGSL/pipelines, validation-scope errors, stale queue completions or missing visible chunks retain/restore the Three.js terrain and opaque sky. Promotion waits for consecutive completed queue frames, not just queue.submit().
- Added a WebGPU offscreen scene target, a full-screen Voxolith-style atmosphere pass (inverse-view-projection sky rays, time-of-day gradient, sun/moon, stars, clouds and weather haze), and a fullscreen highlight-bloom/contrast/vignette composite.
- Recreates depth and scene-color attachments after GPU loss even when viewport dimensions have not changed.
- Adds deterministic low-frequency domain warping to terrain heights and widens/softens river channels while keeping coordinate-based chunk continuity; bumps the IndexedDB terrain cache namespace to invalidate pre-C57 generated chunks.
- Water now falls in full-height columns and loses level horizontally, advances in bounded four-tick pulses (eight cells per pulse), and caps the frontier to 128 cells to limit runaway floods and multiplayer cost.
- Atmosphere shader is a WGSL adaptation of the Voxolith engine's `classicSky` behavior; the upstream raymarch renderer remains not vendored into this Modd.io package.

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
