Moddcraft Alpha 0.1.51 (C51) — textured WebGPU terrain and fixed-world clouds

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
