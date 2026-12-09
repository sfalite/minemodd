Moddcraft C50 engineering notes

The major FPS spikes after new chunks were associated with three forms of work arriving together: mesh generation for off-screen chunks, GPU installation of completed chunk geometries, and full shadow-map refreshes forced by each newly installed chunk.

C50 changes:
- Current camera view is converted to a reusable THREE.Frustum / projection matrix.
- Each chunk uses a reusable AABB test, with mesh.visible set for solid and water meshes before rendering.
- Offscreen chunk meshes beyond a two-chunk warm ring are deferred until visible.
- Completed mesh jobs are installed one per frame; if the preceding frame exceeds 27 ms, alternate upload frames are skipped.
- Chunk arrival no longer immediately invalidates the shadow map; the existing shadow refresh cadence updates it in batches.
- Low/medium/high tiers use chunk radii 5/7/8 and unload outer data based on that radius.

Culling is client-side only. Simulation authority, game ticks, network state and deterministic world generation are unchanged.

Not verified here: official modd.io SDK build, Security Check, GPU behavior across devices, and published multiplayer FPS.

C50 changes:
- Keep stale-but-visible chunk geometry during asynchronous rebuilds.
- Atomically replace old solid/water meshes after current geometry passes revision checks.
- Expanded Voxolith protocol fields and per-frame camera/frustum forwarding for WebGPU hosts.


C50 notes: WebGPU terrain can be toggled with F8 (or ?webgpu=1). The native host is experimental and terrain-only; current Three.js renders players, mobs, drops, particles, and water over the WebGPU canvas. If WebGPU is unavailable, Three.js/WebGL remains active. Chunk mesh updates retain the previous mesh until a revision-matching replacement is ready.
