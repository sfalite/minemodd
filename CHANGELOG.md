Moddcraft Alpha 0.1.50 (C50) — stable chunk replacement and Voxolith/WebGPU bridge

- Frustum-cull whole chunk meshes for terrain and water after the first-/third-person camera is finalized.
- Defer far/off-screen chunk meshing until a chunk enters the view, retaining a small near-player warm ring.
- Prioritize visible chunk jobs and pace GPU geometry installation to reduce FPS drops.
- Stop forcing a shadow-map refresh for every chunk arrival; lower the scheduled shadow update cadence.
- Adapt loaded/rendered chunk radius to graphics quality and exclude hidden chunks from targeting raycasts.

Moddcraft Alpha 0.1.48 (C48) — higher-quality textures, entity shadows and adaptive rendering
- Increased atlas texture resolution and improved item/drop icon details.
- Added adaptive graphics quality tiers, shadow-map settings and the optional Voxolith protocol bridge.
- Improved G drops and death-drop scattering.

Moddcraft Alpha 0.1.47 (C47) — worker-based chunk mesh generation, UI state management, instanced clouds and extended tooling integrations.
Moddcraft Alpha 0.1.46 (C46) — improved textures, character/mob shadows and adaptive quality.
Moddcraft Alpha 0.1.45 (C45) — compact typed-array chunk sampling, cached terrain bases, throttled navigation checks and paced render workload.


C50:
- Preserve previous chunk meshes until replacement geometry is fully prepared; swap solid and water meshes in a single synchronous section to avoid visible holes/flicker.
- Extend the Voxolith snapshot with entity motion, item counts, falling-sand and combat/death events.
- Forward the live camera matrix converted to WebGPU depth convention, frustum planes, viewport, sky and daylight to a connected Voxolith host.
- Increase the streamed chunk window when an external host is available; default rendering remains Three.js/WebGL.
- The official Voxolith renderer is not vendored into the Modd.io package; a compatible external host is still required for native WebGPU rendering.


C50: preserves old chunk meshes until atomic replacement, integrates an opt-in experimental WebGPU terrain host (F8 or ?webgpu=1), supplies camera/frustum/environment snapshots to the bridge, keeps Three.js entity/effect rendering transparent over the WebGPU terrain, and falls back to WebGL if adapter/device setup fails. The bundled WebGPU host is a compatibility terrain renderer, not a vendored upstream Voxolith distribution. A depth-only Three.js terrain pass keeps overlay entities occluded properly, and the animated Three.js water layer remains above the simplified WebGPU water voxels.
