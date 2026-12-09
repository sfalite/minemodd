# Moddcraft Alpha 0.1.60 (C60)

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

- Deterministic world-height checks and generated terrain surface checks passed locally for representative coordinates and two adjacent chunks.
- The WebGPU browser runtime, official modd.io SDK build, Security Check and multiplayer rendering were not available in this local environment. Import this ZIP into the modd.io editor and run the Security Check before publishing; this ZIP has not been verified in a live game. Use `?webgpu=0` to force the Three.js/WebGL fallback.

## Previous version

C57 added the safer WebGPU black-screen handoff, atmosphere/post-processing and bounded water simulation.
