# Moddcraft Alpha 0.1.50 (C50)

Moddcraft is a modd.io voxel survival project with a Three.js client renderer and an authoritative deterministic simulation.

## C50: stable chunk swaps and WebGPU/Voxolith bridge

- Added explicit camera-frustum checks for chunk bounds, hiding solid and water chunk meshes that do not intersect the player's current view. Three.js' own mesh-level frustum culling remains enabled as a tighter second check.
- Distant off-screen chunks are no longer queued for mesh building until they enter view; a small two-chunk warm ring remains available for quick turns.
- Chunk mesh jobs prioritize chunks in the current camera frustum.
- Mesh installation is paced to one chunk per frame and can skip every other frame when the previous frame was already slow.
- Chunk arrivals no longer force an immediate full shadow-map update. Shadow refreshes use a lower cadence and larger movement threshold.
- Adaptive chunk distance: 5 chunks for eco quality, 7 for balanced and 8 for high quality; obsolete outer chunks and voxel buffers are unloaded using the tier-specific radius.
- Raycast candidates for block targeting exclude hidden chunks.

## Experimental WebGPU path

Press **F8** to enable/disable the optional WebGPU terrain compatibility renderer, or launch with `?webgpu=1`. Three.js/WebGL remains the default and fallback. The experimental path uses the included snapshot-driven native WebGPU terrain host and keeps players, mobs, drops, weather, and UI in the Three.js overlay. Water is simplified to opaque voxel surfaces in this experimental mode. The official upstream Voxolith renderer package itself is not vendored; it still requires a separate Bun/Vite workspace.

## Existing game systems

Includes infinite procedural terrain and biomes, chunk caching and worker meshing with synchronous fallback, water and weather, animals, items and inventory/crafting, drops, death/respawn, first- and third-person views, sounds, adaptive quality, Three.js postprocessing, Rapier, bitECS and the optional Voxolith bridge.

## Validation status

In this environment, all TypeScript files passed syntax-only parsing, JSON manifests parsed, and the ZIP passed its integrity test. The official modd.io SDK build, Security Check and live multiplayer/FPS test were not run here; they must be confirmed after importing the ZIP into modd.io.
